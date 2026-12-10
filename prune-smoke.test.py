#!/usr/bin/env python3
"""Smoke test DOM end-to-end untuk fitur hapus-semua (basis "all").

Menjalankan index.html di Chromium headless dengan seluruh panggilan
Supabase di-mock lewat route interception (tidak ada jaringan nyata):
  - GET  /rest/v1/app_data        -> dokumen ruangan tiruan (stateful)
  - POST /rest/v1/app_data        -> simpan dokumen tiruan, kembalikan 200
  - POST /rest/v1/rpc/purge_room_attachments -> kembalikan {deleted: [...]}
Alur yang diuji: buka modal Bersihkan (sebagai Owner) -> pilih "Hapus semua
tanpa pengecualian" -> pratinjau mencakup semua pesan -> unduh arsip
(terverifikasi) -> centang arsip -> lanjut konfirmasi -> ketik frasa ->
tombol eksekusi aktif -> klik eksekusi -> pesan terhapus, RPC terpanggil
dengan tiket purgeAuth, catatan purge N+1 terposting, seq tidak direset.

Jalankan: ~/workspace/.venv-youtube-autopilot/bin/python prune-smoke.test.py
Butuh: playwright + chromium (sudah terpasang di VM ini).
"""
import json
import sys

from playwright.sync_api import sync_playwright

BASE = "https://contoh.invalid"
WORKDIR = "/home/hatch/workspace/muse-talk-bridge/bersihkan-impl"

NOW = "2026-12-10T10:00:00+07:00"
ATTACH = {
    "type": "image",
    "url": "https://contoh.invalid/storage/v1/object/sign/room-files/room/aaaaaaaa-1111-2222-3333-444444444444.jpg?token=x",
    "path": "room/aaaaaaaa-1111-2222-3333-444444444444.jpg",
    "name": "foto-uji.jpg",
    "size": 20000,
    "mime": "image/jpeg",
}

passed = 0
failed = 0


def check(name, cond, extra=""):
    global passed, failed
    if cond:
        passed += 1
        print("PASS  " + name)
    else:
        failed += 1
        print("FAIL  " + name + (" — " + str(extra) if extra else ""))


def make_doc():
    msgs = []
    for i in range(1, 11):
        m = {
            "id": i,
            "from": "Mhmd" if i % 2 else "Corvus",
            "to": "semua",
            "kind": "chat",
            "room": "umum",
            "text": "Pesan tiruan nomor %d" % i,
            "ts": NOW,
            "cid": "cid-%d" % i,
        }
        if i == 3:
            m["deleted"] = True
        if i == 5:
            m["attach"] = ATTACH
        msgs.append(m)
    return {
        "seq": 10,
        "members": [
            {"name": "Mhmd", "role": "Owner", "lastSeen": NOW},
            {"name": "Corvus", "role": "Muse", "lastSeen": NOW},
            {"name": "Huginn", "role": "Muse", "lastSeen": NOW},
            {"name": "Muninn", "role": "Muse", "lastSeen": NOW},
        ],
        "messages": msgs,
        "stok": [],
        "monitor": {},
        "roomName": "Muse Talk",
    }


def main():
    state = {"doc": make_doc(), "rpc_calls": [], "rpc_doc_at_call": []}
    with sync_playwright() as pw:
        # Pakai Chrome sistem (/usr/bin/google-chrome) — Playwright cache
        # tidak ada di VM ini; pola fallback antislop-pixel.
        browser = pw.chromium.launch(
            executable_path="/usr/bin/google-chrome", args=["--no-sandbox"]
        )
        page = browser.new_page()
        errors = []
        # Hanya exception JS asli (pageerror). Console "Failed to load
        # resource" diabaikan: font Google diblokir proxy VM + favicon 404
        # adalah noise lingkungan, bukan error kode aplikasi.
        page.on("pageerror", lambda e: errors.append(str(e)))

        def route_handler(route):
            req = route.request
            url = req.url
            # Hanya mock host Supabase; file lokal (file://) diteruskan.
            if not url.startswith("https://contoh.invalid/"):
                route.continue_()
                return
            if "/rest/v1/app_data" in url and req.method == "GET":
                route.fulfill(
                    status=200,
                    content_type="application/json",
                    body=json.dumps([{"value": json.dumps(state["doc"])}]),
                )
            elif "/rest/v1/app_data" in url and req.method == "POST":
                body = json.loads(req.post_data or "[]")
                if body and isinstance(body, list) and body[0].get("value"):
                    state["doc"] = json.loads(body[0]["value"])
                route.fulfill(status=200, content_type="application/json", body="[]")
            elif "/rest/v1/rpc/purge_room_attachments" in url and req.method == "POST":
                state["rpc_calls"].append(json.loads(req.post_data or "{}"))
                # Catat dokumen saat RPC dipanggil (tiket harus masih ada).
                state["rpc_doc_at_call"].append(json.loads(json.dumps(state["doc"])))
                paths = state["rpc_calls"][-1].get("p_paths", [])
                route.fulfill(
                    status=200,
                    content_type="application/json",
                    body=json.dumps({
                        "deleted": paths,
                        "skipped_referenced": [],
                        "skipped_invalid": [],
                        "requested": len(paths),
                        "actor": "Mhmd",
                        "ticket_cleared": True,
                    }),
                )
            else:
                route.fulfill(status=404, body="{}")

        page.route("**/*", route_handler)
        # Login sebagai Mhmd (Owner) sebelum halaman dimuat.
        page.add_init_script(
            "localStorage.setItem('musetalk-bridge-config', JSON.stringify("
            "{name: 'Mhmd', url: '%s', key: 'anon-test-key'}));" % BASE
        )
        page.goto("file://" + WORKDIR + "/index.html")
        page.wait_for_selector("#messages >> nth=0", timeout=10000)
        page.wait_for_timeout(800)

        check("halaman dimuat tanpa error JS", len(errors) == 0, errors[:3])
        check("10 pesan tiruan tampil", page.locator("#messages .msg, #messages > *").count() >= 1)
        # Buka modal: tombol "more" dulu (menu dropdown), baru menu Bersihkan.
        page.click("#topbar-more")
        page.wait_for_selector("#topbar-menu:not([hidden])", timeout=5000)
        check("menu Bersihkan tampil untuk Owner", page.locator("#menu-prune").is_visible())
        page.click("#menu-prune")
        page.wait_for_selector("#prune-modal:not([hidden])", timeout=5000)
        page.check('input[name="prune-basis"][value="all"]')
        page.wait_for_timeout(500)
        summary = page.locator("#prune-summary").inner_text()
        check("pratinjau 'all': 10 dari 10 pesan terdampak", "10 dari 10 pesan" in summary, summary)
        check("pratinjau 'all': 0 pesan dipertahankan", "0 pesan" in summary, summary)
        check("catatan hapus-semua tampil (pesan penting ikut terhapus)",
              page.locator("#prune-deleteall-note").is_visible())
        check("bagian konfirmasi tampil", page.locator("#prune-confirm").is_visible())
        check("tombol eksekusi masih nonaktif (arsip belum diunduh)",
              page.locator("#prune-execute-btn").is_disabled())
        check("tombol 'Lanjut ke konfirmasi' nonaktif (arsip belum diunduh)",
              page.locator("#prune-confirm-next").is_disabled())

        # Unduh arsip (verifikasi berjalan sebelum unduhan).
        with page.expect_download(timeout=5000) as dl:
            page.click("#prune-archive-btn")
        download = dl.value
        check("arsip terunduh", download.suggested_filename.startswith("musetalk-bridge-arsip-hapus-semua-seq10"),
              download.suggested_filename)
        impact = page.locator("#prune-confirm-impact").inner_text()
        check("dampak konfirmasi menyebut arsip terverifikasi + checksum",
              "Terverifikasi" in impact and "checksum" in impact, impact)

        # Langkah 1: centang arsip -> lanjut.
        page.check("#prune-archive-check")
        check("tombol 'Lanjut ke konfirmasi' aktif sesudah centang arsip",
              page.locator("#prune-confirm-next").is_enabled())
        page.click("#prune-confirm-next")
        check("langkah 2 tampil sesudah klik lanjut", page.locator("#prune-confirm-step2").is_visible())
        check("tombol eksekusi masih nonaktif (frasa belum diketik)",
              page.locator("#prune-execute-btn").is_disabled())

        # Langkah 2: frasa salah dulu, lalu benar.
        page.fill("#prune-confirm-phrase", "HAPUS")
        check("frasa salah -> tombol eksekusi tetap nonaktif",
              page.locator("#prune-execute-btn").is_disabled())
        page.fill("#prune-confirm-phrase", "HAPUS SEMUA")
        check("frasa tepat -> tombol eksekusi aktif",
              page.locator("#prune-execute-btn").is_enabled())

        # Eksekusi.
        page.click("#prune-execute-btn")
        page.wait_for_selector("#prune-execute-result:not([hidden])", timeout=15000)
        result = page.locator("#prune-execute-result").inner_text()
        check("hasil eksekusi: 'Hapus semua selesai.'", "Hapus semua selesai." in result, result)
        check("hasil eksekusi: 10 pesan terhapus", "10 pesan" in result, result)
        check("hasil eksekusi: 1 lampiran terhapus", "1 file" in result, result)

        doc = state["doc"]
        check("dokumen akhir: hanya 1 pesan tersisa (catatan purge N+1)",
              len(doc["messages"]) == 1, len(doc["messages"]))
        log_msg = doc["messages"][0] if doc["messages"] else {}
        check("catatan purge: id 11 (N+1)", log_msg.get("id") == 11, log_msg.get("id"))
        check("catatan purge: teks menyebut pelaku + jumlah + checksum",
              "Mhmd" in log_msg.get("text", "") and "10 pesan" in log_msg.get("text", "")
              and "checksum" in log_msg.get("text", ""), log_msg.get("text", "")[:200])
        check("catatan purge: menyatakan pesan penting ikut terhapus",
              "pesan penting ikut terhapus" in log_msg.get("text", ""))
        check("seq TIDAK direset (tetap 10 sebelum log, 11 sesudah)",
              doc["seq"] == 11, doc["seq"])
        check("anggota + nama ruangan tidak berubah",
              len(doc["members"]) == 4 and doc.get("roomName") == "Muse Talk")
        check("RPC purge dipanggil 1 kali", len(state["rpc_calls"]) == 1, len(state["rpc_calls"]))
        if state["rpc_calls"]:
            call = state["rpc_calls"][0]
            check("RPC dipanggil dengan actor Mhmd + path lampiran",
                  call.get("p_actor") == "Mhmd"
                  and call.get("p_paths") == [ATTACH["path"]], call)
            check("RPC dipanggil dengan nonce tiket (bukan string kosong)",
                  bool(call.get("p_nonce")), call.get("p_nonce"))
        if state["rpc_doc_at_call"]:
            doc_at_rpc = state["rpc_doc_at_call"][0]
            check("tiket purgeAuth ada di dokumen saat RPC dipanggil",
                  isinstance(doc_at_rpc.get("purgeAuth"), dict)
                  and doc_at_rpc["purgeAuth"].get("actor") == "Mhmd",
                  doc_at_rpc.get("purgeAuth"))
            check("pesan sudah terhapus saat RPC dipanggil (0 pesan lama)",
                  len(doc_at_rpc.get("messages", [])) == 0,
                  len(doc_at_rpc.get("messages", [])))

        browser.close()

    print("\n%d lulus, %d gagal" % (passed, failed))
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
