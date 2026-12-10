// Uji fungsi murni perhitungan pratinjau (prune.js) — jalankan: node prune-preview.test.js
// Semua data ruangan di sini TIRUAN. Dua lampiran 614/625 meniru yang live
// (614 = FB_IMG_1796689605936.jpg, 13.863 byte, image/jpeg — terverifikasi
// dari ruangan; 625 = data tiruan ilustratif, hanya jenis image/jpeg yang
// diketahui dari ruangan).
"use strict";
const fs = require("fs");
const path = require("path");
const P = require("./prune.js");

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-12-10T10:00:00+07:00");

let passed = 0;
let failed = 0;
function check(name, cond, extra) {
  if (cond) { passed += 1; console.log("PASS  " + name); }
  else { failed += 1; console.log("FAIL  " + name + (extra ? " — " + extra : "")); }
}

// Bangun ruangan tiruan: id berurutan, ts tersebar, lampiran di id tertentu.
function makeRoom({ count, startId, attachIds, daysSpan, fromName }) {
  const msgs = [];
  for (let i = 0; i < count; i += 1) {
    const id = startId + i;
    // Umur menurun seiring id naik (id kecil = pesan lama), seperti ruangan nyata.
    const ageDays = daysSpan ? ((count - 1 - i) / Math.max(1, count - 1)) * daysSpan : 0;
    const m = {
      id,
      from: fromName || (i % 3 === 0 ? "Mhmd" : i % 3 === 1 ? "Corvus" : "Huginn"),
      text: "Pesan tiruan nomor " + id,
      ts: new Date(NOW - ageDays * DAY).toISOString(),
      kind: "chat",
      room: "umum",
      cid: "cid-" + id
    };
    if (attachIds && attachIds[id]) m.attach = attachIds[id];
    msgs.push(m);
  }
  return msgs;
}

const ATTACH_614 = {
  type: "image", url: "https://contoh.invalid/sign/room-files/room/e7a2b608-8048-47d5-b530-615f88118d0f.jpg?token=x",
  path: "room/e7a2b608-8048-47d5-b530-615f88118d0f.jpg",
  name: "FB_IMG_1796689605936.jpg", size: 13863, mime: "image/jpeg"
};
const ATTACH_625 = {
  type: "image", url: "https://contoh.invalid/sign/room-files/room/aaaaaaaa-1111-2222-3333-444444444444.jpg?token=x",
  path: "room/aaaaaaaa-1111-2222-3333-444444444444.jpg",
  name: "foto-625.jpg", size: 20000, mime: "image/jpeg"
};

// Ruangan 250 pesan (id 400..649), umur 0..40 hari, lampiran di 614 dan 625.
const room250 = makeRoom({ count: 250, startId: 400, daysSpan: 40, attachIds: { 614: ATTACH_614, 625: ATTACH_625 } });
// Ruangan kecil 61 pesan (id 600..660), umur 0..40 hari, lampiran di 614 dan 625.
const room61 = makeRoom({ count: 61, startId: 600, daysSpan: 40, attachIds: { 614: ATTACH_614, 625: ATTACH_625 } });
// Ruangan baru: semua pesan < 12 jam.
const roomFresh = makeRoom({ count: 20, startId: 700, daysSpan: 0.5 });

console.log("== 1. Hasil kosong ==");
let pv = P.computePreview(roomFresh, { mode: "messages", basis: "age", ageDays: 7, nowMs: NOW, seq: 720 });
check("umur 7 hari di ruangan baru -> 0 terdampak", pv.affectedCount === 0, "dapat " + pv.affectedCount);
check("peringatan empty ada", pv.warnings.some((w) => w.code === "empty"));
check("idRange null saat kosong", pv.idRange === null);
check("dateRange null saat kosong", pv.dateRange === null);
pv = P.computePreview(room61, { mode: "messages", basis: "keep", keepCount: 200, nowMs: NOW, seq: 661 });
check("sisakan 200 di ruangan 61 pesan -> 0 terdampak", pv.affectedCount === 0, "dapat " + pv.affectedCount);

console.log("== 2. Sisakan 50 / 100 / 200 ==");
pv = P.computePreview(room250, { mode: "messages", basis: "keep", keepCount: 50, nowMs: NOW, seq: 650 });
check("sisakan 50 dari 250 -> 200 terdampak", pv.affectedCount === 200, "dapat " + pv.affectedCount);
check("idRange 400..599", pv.idRange && pv.idRange.min === 400 && pv.idRange.max === 599, JSON.stringify(pv.idRange));
pv = P.computePreview(room250, { mode: "messages", basis: "keep", keepCount: 100, nowMs: NOW, seq: 650 });
check("sisakan 100 dari 250 -> 150 terdampak", pv.affectedCount === 150, "dapat " + pv.affectedCount);
pv = P.computePreview(room250, { mode: "messages", basis: "keep", keepCount: 200, nowMs: NOW, seq: 650 });
check("sisakan 200 dari 250 -> 50 terdampak", pv.affectedCount === 50, "dapat " + pv.affectedCount);
check("freedBytes > 0", pv.freedBytes > 0, "freedBytes=" + pv.freedBytes);
check("pesan terbaru (id 649) tidak terdampak", !pv.affectedMessages.some((m) => m.id === 649));

console.log("== 3. Umur 7 / 14 / 30 hari ==");
pv = P.computePreview(room250, { mode: "messages", basis: "age", ageDays: 7, nowMs: NOW, seq: 650 });
const n7 = pv.affectedCount;
check("umur 7 hari -> sebagian terdampak", n7 > 0 && n7 < 250, "dapat " + n7);
pv = P.computePreview(room250, { mode: "messages", basis: "age", ageDays: 14, nowMs: NOW, seq: 650 });
const n14 = pv.affectedCount;
check("umur 14 hari -> lebih sedikit dari 7 hari (lebih sedikit pesan yang setua itu)", n14 < n7, n14 + " vs " + n7);
pv = P.computePreview(room250, { mode: "messages", basis: "age", ageDays: 30, nowMs: NOW, seq: 650 });
const n30 = pv.affectedCount;
check("umur 30 hari -> lebih sedikit dari 14 hari", n30 < n14, n30 + " vs " + n14);
check("contoh tertua/terbaru terisi", pv.examples.oldest && pv.examples.newest, JSON.stringify(pv.examples));

console.log("== 4. Mode keduanya (irisan jumlah DAN umur) ==");
pv = P.computePreview(room250, { mode: "messages", basis: "both", keepCount: 100, ageDays: 14, nowMs: NOW, seq: 650 });
const bothN = pv.affectedCount;
const keepOnly = P.computePreview(room250, { mode: "messages", basis: "keep", keepCount: 100, nowMs: NOW, seq: 650 }).affectedCount;
const ageOnly = P.computePreview(room250, { mode: "messages", basis: "age", ageDays: 14, nowMs: NOW, seq: 650 }).affectedCount;
check("keduanya <= sisakan 100 saja", bothN <= keepOnly, bothN + " vs " + keepOnly);
check("keduanya <= umur 14 saja", bothN <= ageOnly, bothN + " vs " + ageOnly);
check("keduanya > 0", bothN > 0, "dapat " + bothN);

console.log("== 5. Hapus N pesan tertua ==");
pv = P.computePreview(room250, { mode: "messages", basis: "oldest", oldestCount: 20, nowMs: NOW, seq: 650 });
check("hapus 20 tertua -> 20 terdampak", pv.affectedCount === 20, "dapat " + pv.affectedCount);
check("idRange 400..419", pv.idRange && pv.idRange.min === 400 && pv.idRange.max === 419, JSON.stringify(pv.idRange));
pv = P.computePreview(room250, { mode: "messages", basis: "oldest", oldestCount: 250, nowMs: NOW, seq: 650 });
check("hapus 250 tertua -> 249 (pesan terbaru dilindungi)", pv.affectedCount === 249, "dapat " + pv.affectedCount);
check("peringatan almost-all ada", pv.warnings.some((w) => w.code === "almost-all"));
check("peringatan newest-protected ada", pv.warnings.some((w) => w.code === "newest-protected"));

console.log("== 6. Mode lampiran saja ==");
pv = P.computePreview(room250, { mode: "attachments", basis: "keep", keepCount: 10, nowMs: NOW, seq: 650 });
check("lampiran saja, sisakan 10 -> 2 lampiran terdampak", pv.affectedAttachCount === 2, "dapat " + pv.affectedAttachCount);
check("pesan TIDAK ikut dihitung terhapus (daftar pesan = pesan yang dilepas lampirannya)", pv.affectedCount === 2, "dapat " + pv.affectedCount);
check("freedBytes = ukuran objek attach saja (bukan seluruh pesan)", pv.freedBytes > 0 && pv.freedBytes < 5000, "freedBytes=" + pv.freedBytes);
check("peringatan mode lampiran saja ada", pv.warnings.some((w) => w.code === "attachments-mode-pending"));
check("daftar lampiran memuat id 614 dan 625",
  pv.affectedAttachments.some((a) => a.messageId === 614) && pv.affectedAttachments.some((a) => a.messageId === 625));
check("lampiran 614: nama + path + ukuran benar",
  (function () { const a = pv.affectedAttachments.find((x) => x.messageId === 614);
    return a && a.name === "FB_IMG_1796689605936.jpg" && a.size === 13863 && a.path.indexOf("room/") === 0; })());
pv = P.computePreview(room250, { mode: "attachments", basis: "keep", keepCount: 100, nowMs: NOW, seq: 650 });
check("lampiran saja, sisakan 100 -> 0 lampiran (614/625 masuk 100 terbaru)", pv.affectedAttachCount === 0, "dapat " + pv.affectedAttachCount);

console.log("== 7. Penanda penting tampil 'belum aktif' ==");
pv = P.computePreview(room250, { mode: "messages", basis: "keep", keepCount: 50, nowMs: NOW, seq: 650 });
check("markerStatus berisi 'belum aktif'", /belum aktif/.test(pv.markerStatus), pv.markerStatus);
check("tidak ada klaim perlindungan penanda di hasil", !("importantProtected" in pv));

console.log("== 8. Dua lampiran 614/625 ikut terhapus bersama pesan ==");
pv = P.computePreview(room250, { mode: "messages", basis: "keep", keepCount: 10, nowMs: NOW, seq: 650 });
check("sisakan 10 -> 2 lampiran ikut terhapus", pv.affectedAttachCount === 2, "dapat " + pv.affectedAttachCount);
check("peringatan attachments-included ada", pv.warnings.some((w) => w.code === "attachments-included"));
check("freedAttachBytes = 13863 + 20000", pv.freedAttachBytes === 33863, "dapat " + pv.freedAttachBytes);
pv = P.computePreview(room250, { mode: "both", basis: "keep", keepCount: 10, nowMs: NOW, seq: 650 });
check("mode pesan+lampiran -> 2 lampiran terdampak", pv.affectedAttachCount === 2, "dapat " + pv.affectedAttachCount);

console.log("== 9. Aturan 'Semua' (Muninn 660) ==");
pv = P.computePreview(room250, { mode: "messages", basis: "age", ageDays: null, nowMs: NOW, seq: 650 });
check("'Semua' default minKeep 50 -> 200 terdampak", pv.affectedCount === 200, "dapat " + pv.affectedCount);
check("semuaSelected true", pv.semuaSelected === true);
check("peringatan keras 'semua' ada", pv.warnings.some((w) => w.code === "semua"));
check("50 pesan terbaru dipertahankan", !pv.affectedMessages.some((m) => m.id >= 600));
pv = P.computePreview(room250, { mode: "messages", basis: "age", ageDays: null, minKeep: 100, nowMs: NOW, seq: 650 });
check("'Semua' minKeep 100 -> 150 terdampak", pv.affectedCount === 150, "dapat " + pv.affectedCount);
pv = P.computePreview(room61, { mode: "messages", basis: "age", ageDays: null, nowMs: NOW, seq: 661 });
check("'Semua' di ruangan 61 pesan -> 11 terdampak (61-50)", pv.affectedCount === 11, "dapat " + pv.affectedCount);
const roomSmall = makeRoom({ count: 30, startId: 800, daysSpan: 40 });
pv = P.computePreview(roomSmall, { mode: "messages", basis: "age", ageDays: null, nowMs: NOW, seq: 830 });
check("'Semua' di ruangan 30 pesan -> 0 (semua masuk 50 terbaru)", pv.affectedCount === 0, "dapat " + pv.affectedCount);

console.log("== 10. Pratinjau kedaluwarsa saat seq berubah ==");
pv = P.computePreview(room250, { mode: "messages", basis: "keep", keepCount: 50, nowMs: NOW, seq: 650 });
check("seq sama -> tidak kedaluwarsa", P.isStale(pv, 650) === false);
check("seq naik 1 -> kedaluwarsa", P.isStale(pv, 651) === true);
check("seq naik banyak -> kedaluwarsa", P.isStale(pv, 700) === true);
check("pratinjau rusak -> dianggap kedaluwarsa", P.isStale(null, 650) === true);

console.log("== 11. Arsip unduh (path, bukan signed URL) ==");
pv = P.computePreview(room250, { mode: "messages", basis: "keep", keepCount: 10, nowMs: NOW, seq: 650 });
const arc = P.buildArchive(pv, room250);
check("arsip memuat pesan terdampak", arc.messages.length === pv.affectedCount, arc.messages.length + " vs " + pv.affectedCount);
const arc614 = arc.messages.find((e) => e.messageId === 614);
check("arsip 614: path + nama + pengirim + waktu ada, tanpa URL",
  arc614 && arc614.attach && arc614.attach.path.indexOf("room/") === 0 &&
  arc614.attach.name === "FB_IMG_1796689605936.jpg" && arc614.from && arc614.ts &&
  !("url" in arc614.attach) && JSON.stringify(arc614).indexOf("token=") === -1);

console.log("== 12. File yatim di bucket ==");
const orphans = P.findOrphans(
  ["room/e7a2b608-8048-47d5-b530-615f88118d0f.jpg", "room/aaaaaaaa-1111-2222-3333-444444444444.jpg"],
  [
    { path: "room/e7a2b608-8048-47d5-b530-615f88118d0f.jpg", size: 13863 },
    { path: "room/aaaaaaaa-1111-2222-3333-444444444444.jpg", size: 20000 },
    { path: "room/yatim-11111111-2222-3333-4444-555555555555.png", size: 5000 },
    { path: "room/yatim-22222222-3333-4444-5555-666666666666.pdf", size: 9000 }
  ]);
check("2 file yatim ditemukan", orphans.length === 2, "dapat " + orphans.length);
check("file yatim = yang tidak dirujuk pesan", orphans.every((o) => o.path.indexOf("yatim-") === 5));

console.log("== 13. Mode 'none' (tidak ada kategori dicentang) ==");
pv = P.computePreview(room250, { mode: "none", basis: "keep", keepCount: 50, nowMs: NOW, seq: 650 });
check("mode none -> 0 terdampak", pv.affectedCount === 0, "dapat " + pv.affectedCount);
check("peringatan no-category ada", pv.warnings.some((w) => w.code === "no-category"));

console.log("== 14. Pesan yang sudah ditarik bukan kandidat ==");
const roomDel = makeRoom({ count: 10, startId: 900, daysSpan: 40 });
roomDel[0].deleted = true; roomDel[1].deleted = true;
pv = P.computePreview(roomDel, { mode: "messages", basis: "oldest", oldestCount: 5, nowMs: NOW, seq: 910 });
check("2 pesan ditarik dari 5 tertua -> 3 terdampak", pv.affectedCount === 3, "dapat " + pv.affectedCount);
check("alreadyDeletedCount = 2", pv.alreadyDeletedCount === 2, "dapat " + pv.alreadyDeletedCount);

console.log("== 15. Pemeriksaan statis: tombol hapus nonaktif, tanpa jalur hapus ==");
const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const appJs = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
const pruneJs = fs.readFileSync(path.join(__dirname, "prune.js"), "utf8");
check("index.html: tombol Hapus data berlabel 'belum diaktifkan' + disabled",
  /id="prune-delete-btn"[^>]*disabled/.test(html) && /Hapus data \(belum diaktifkan\)/.test(html));
check("index.html: penanda penting 'belum aktif' tampil di panel",
  /Penanda penting:.*belum aktif/.test(html));
check("index.html: dropdown Rentang waktu berisi 24 jam/7/14/30/Semua",
  /24 jam terakhir/.test(html) && /7 hari terakhir/.test(html) && /14 hari terakhir/.test(html) &&
  /30 hari terakhir/.test(html) && /Semua/.test(html));
check("index.html: centang Pesan dan Lampiran ada",
  /id="prune-cat-messages"/.test(html) && /id="prune-cat-attachments"/.test(html));
check("index.html: prune.js dimuat sebelum app.js",
  html.indexOf('src="prune.js"') > -1 && html.indexOf('src="prune.js"') < html.indexOf('src="app.js"'));
check("app.js: kode prune tidak menambah pemanggilan tulis/hapus (baseline tetap)",
  (appJs.match(/writeWithRetry\(/g) || []).length === 7 &&
  (appJs.match(/postDoc\(/g) || []).length === 2 &&
  (function () {
    const start = appJs.indexOf("// ---- Bersihkan ruangan");
    const end = appJs.indexOf("async function connectAndRender");
    if (start < 0 || end < 0 || end <= start) return false;
    const section = appJs.slice(start, end);
    return !/writeWithRetry\s*\(/.test(section) && !/postDoc\s*\(/.test(section);
  })());
check("prune.js: tidak ada fetch/POST penghapusan (hanya data pratinjau)",
  !/fetch\s*\(/.test(pruneJs) && !/postDoc|writeWithRetry/.test(pruneJs) &&
  !/\.delete\s*\(|\.remove\s*\(|method:\s*["']DELETE["']/.test(pruneJs));
check("app.js: pengecekan kedaluwarsa pratinjau memakai isStale",
  /PrunePreview\.isStale/.test(appJs));
check("app.js: tombol Bersihkan hanya tampil untuk Owner",
  /isOwner\(\)/.test(appJs) && /menu-prune/.test(appJs));

console.log("== 16. Kriteria Muninn 670 (daftar periksa evaluasi) ==");
// K1 — Rentang waktu lengkap, tiap rentang berperilaku benar.
// Makin panjang rentang waktu, makin sedikit pesan yang lebih tua dari
// rentang itu (24 jam menghapus hampir semua yang lebih tua dari 1 hari;
// 30 hari hanya menghapus yang lebih tua dari 30 hari). "Semua" bukan
// rentang umur melainkan kasus lantai (floor 50 pesan terbaru).
const r1 = P.computePreview(room250, { mode: "messages", basis: "age", ageDays: 1, nowMs: NOW, seq: 650 }).affectedCount;
const r7 = P.computePreview(room250, { mode: "messages", basis: "age", ageDays: 7, nowMs: NOW, seq: 650 }).affectedCount;
const r14 = P.computePreview(room250, { mode: "messages", basis: "age", ageDays: 14, nowMs: NOW, seq: 650 }).affectedCount;
const r30 = P.computePreview(room250, { mode: "messages", basis: "age", ageDays: 30, nowMs: NOW, seq: 650 }).affectedCount;
const rAll = P.computePreview(room250, { mode: "messages", basis: "age", ageDays: null, nowMs: NOW, seq: 650 }).affectedCount;
check("K1 24 jam >= 7 hari >= 14 hari >= 30 hari (rentang makin panjang, terdampak makin sedikit)",
  r1 >= r7 && r7 >= r14 && r14 >= r30, [r1, r7, r14, r30].join("/"));
check("K1 24 jam -> paling banyak terdampak di antara rentang umur", r1 > r7 && r1 > 200, "dapat " + r1);
check("K1 30 hari -> paling sedikit terdampak di antara rentang umur", r30 < r14 && r30 > 0, "dapat " + r30);
check("K1 'Semua' -> 200 terdampak (lantai 50 pesan terbaru)", rAll === 200, "dapat " + rAll);
// K2 — Kategori: pratinjau tidak bisa dihitung bila keduanya tidak tercentang.
check("K2 UI: tombol Buat pratinjau dinonaktifkan bila mode none",
  /updatePruneBuildBtn/.test(appJs) && /pruneBuildBtn\.disabled = readPruneOptions\(\)\.mode === "none"/.test(appJs));
check("K2 UI: computeAndRenderPrunePreview menolak mode none",
  /if \(opts\.mode === "none"\)/.test(appJs) && /prunePreview = null;/.test(appJs));
// K3 — "Semua" dibuktikan lewat contoh pesan yang dipertahankan.
pv = P.computePreview(room250, { mode: "messages", basis: "age", ageDays: null, nowMs: NOW, seq: 650 });
check("K3 'Semua': keptCount = 50", pv.keptCount === 50, "dapat " + pv.keptCount);
check("K3 'Semua': contoh tertua yang dipertahankan = id 600",
  pv.keptExamples.oldest && pv.keptExamples.oldest.id === 600, JSON.stringify(pv.keptExamples.oldest));
check("K3 'Semua': contoh terbaru yang dipertahankan = id 649 (pesan terbaru)",
  pv.keptExamples.newest && pv.keptExamples.newest.id === 649, JSON.stringify(pv.keptExamples.newest));
check("K3 'Semua': contoh dipertahankan berisi teks + pengirim + waktu",
  pv.keptExamples.oldest && pv.keptExamples.oldest.text && pv.keptExamples.oldest.from && pv.keptExamples.oldest.ts);
check("K3 UI: panel menampilkan contoh pesan yang dipertahankan",
  /prune-kept/.test(html) && /Bukti "Semua"/.test(appJs));
// K4 — Peringatan keras + tombol Hapus data nonaktif + tanpa eksekusi hapus.
check("K4 peringatan keras 'semua' dirender dengan gaya strong",
  /warning\.code === "semua"[^;]*prune-warn-strong/.test(appJs) || /"semua" \|\| warning\.code === "almost-all"/.test(appJs));
check("K4 tombol Hapus data disabled + tanpa handler klik",
  /id="prune-delete-btn"[^>]*disabled/.test(html) && !/prune-delete-btn\.addEventListener/.test(appJs) &&
  !/pruneDeleteBtn\.addEventListener/.test(appJs));
// K5 — Pratinjau kedaluwarsa bila seq berubah (skenario: pesan baru masuk).
pv = P.computePreview(room250, { mode: "messages", basis: "keep", keepCount: 50, nowMs: NOW, seq: 650 });
check("K5 pratinjau dibuat di seq 650, lalu seq tiruan naik ke 651 -> kedaluwarsa",
  P.isStale(pv, 651) === true);
check("K5 UI: render() memeriksa kedaluwarsa saat modal terbuka",
  /if \(!pruneModal\.hidden && prunePreview\) checkPruneStale\(\)/.test(appJs));

console.log("\n" + passed + " lulus, " + failed + " gagal");
process.exit(failed === 0 ? 0 : 1);
