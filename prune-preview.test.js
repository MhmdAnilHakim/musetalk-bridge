// Uji fungsi murni perhitungan pratinjau (prune.js) + pembantu hapus-semua
// + pemeriksaan statis UI/RPC — jalankan: node prune-preview.test.js
// Semua data ruangan di sini TIRUAN. Dua lampiran 614/625 meniru yang live
// (614 = FB_IMG_1796689605936.jpg, 13.863 byte, image/jpeg — terverifikasi
// dari ruangan; 625 = data tiruan ilustratif, hanya jenis image/jpeg yang
// diketahui dari ruangan).
// Bagian 17–22 adalah uji D12 khusus hapus-semua (rencana final 709):
// basis "all", gerbang arsip keras, pembantu race, catatan purge, kriteria
// lulus uji race (eksplisit, syarat Muninn 720), dan statis UI + SQL RPC
// (diperbarui 2026-12-10: jalur manual-only — RPC dicabut, SQL DEPRECATED).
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
check("app.js: jalur tulis hapus-semua hanya 2 pemanggilan (executeDeleteAll + postPurgeLog), baseline 9/2",
  (appJs.match(/writeWithRetry\(/g) || []).length === 9 &&
  (appJs.match(/postDoc\(/g) || []).length === 2 &&
  (function () {
    const start = appJs.indexOf("// ---- Bersihkan ruangan");
    const end = appJs.indexOf("async function connectAndRender");
    if (start < 0 || end < 0 || end <= start) return false;
    const section = appJs.slice(start, end);
    const calls = section.match(/writeWithRetry\s*\(/g) || [];
    const inExecute = /async function executeDeleteAll\(\)[\s\S]*?writeWithRetry\s*\(/.test(section);
    const inLog = /async function postPurgeLog\([\s\S]*?writeWithRetry\s*\(/.test(section);
    return calls.length === 2 && inExecute && inLog && !/postDoc\s*\(/.test(section);
  })());
check("app.js: tombol Hapus data (pembersihan sebagian) tetap tanpa handler; eksekusi hanya lewat #prune-execute-btn",
  !/pruneDeleteBtn\.addEventListener/.test(appJs) &&
  /pruneExecuteBtn\.addEventListener\("click", executeDeleteAll\)/.test(appJs));
check("app.js: TIDAK ada lagi RPC purge / tiket purgeAuth (manual-only)",
  !/PURGE_RPC_FUNCTION/.test(appJs) &&
  !/callPurgeRpc/.test(appJs) &&
  !/\/rest\/v1\/rpc\//.test(appJs) &&
  !/PURGE_TICKET_TTL_MS/.test(appJs) &&
  !/docToUpdate\.purgeAuth/.test(appJs) &&
  /PURGE_CONFIRM_PHRASE = "HAPUS SEMUA"/.test(appJs));
check("app.js: hasil eksekusi memakai manualAttachPaths + teks bersih manual",
  /manualAttachPaths/.test(appJs) &&
  /Dibersihkan MANUAL via dashboard/.test(appJs));
check("app.js: TIDAK ada lagi status SEBAGIAN/GAGAL untuk lampiran di jalur hapus-semua",
  !/SEBAGIAN — lampiran/.test(appJs) &&
  !/Lampiran terhapus \(RPC\)/.test(appJs) &&
  !/Penyebab gagal RPC/.test(appJs));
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

console.log("== 17. Basis 'all' — hapus semua tanpa pengecualian (D1/D2/D3/D10) ==");
pv = P.computePreview(room250, { mode: "both", basis: "all", nowMs: NOW, seq: 650 });
check("'all' mode both -> 250 terdampak (semua pesan)", pv.affectedCount === 250, "dapat " + pv.affectedCount);
check("'all' -> 0 dipertahankan", pv.keptCount === 0, "dapat " + pv.keptCount);
check("'all' -> pesan terbaru (id 649) IKUT terdampak", pv.affectedMessages.some((m) => m.id === 649));
check("'all' -> 2 lampiran terdampak", pv.affectedAttachCount === 2, "dapat " + pv.affectedAttachCount);
check("'all' -> peringatan manual lampiran ada (delete-all-attachments-manual)", pv.warnings.some((w) => w.code === "delete-all-attachments-manual"));
check("'all' -> peringatan attachments-included menyebut bersih manual via dashboard",
  pv.warnings.some((w) => w.code === "attachments-included" && /manual via dashboard/i.test(w.text)));
check("'all' -> deleteAll true", pv.deleteAll === true);
check("'all' -> peringatan keras 'delete-all' ada", pv.warnings.some((w) => w.code === "delete-all"));
check("'all' -> peringatan eksplisit pesan penting ada (3b)", pv.warnings.some((w) => w.code === "delete-all-important"));
check("'all' -> TIDAK ada peringatan 'semua' (itu untuk basis age)", !pv.warnings.some((w) => w.code === "semua"));
check("'all' -> TIDAK ada peringatan 'newest-protected'", !pv.warnings.some((w) => w.code === "newest-protected"));
pv = P.computePreview(room250, { mode: "both", basis: "all", minKeep: 0, nowMs: NOW, seq: 650 });
check("'all' minKeep 0 -> tetap 250 (jebakan minKeep:0 dilewati)", pv.affectedCount === 250, "dapat " + pv.affectedCount);
pv = P.computePreview(room250, { mode: "both", basis: "all", minKeep: 100, nowMs: NOW, seq: 650 });
check("'all' minKeep 100 -> tetap 250 (minKeep diabaikan)", pv.affectedCount === 250, "dapat " + pv.affectedCount);
pv = P.computePreview(room250, { mode: "messages", basis: "all", nowMs: NOW, seq: 650 });
check("'all' mode messages -> 250 terdampak", pv.affectedCount === 250, "dapat " + pv.affectedCount);
const roomDelAll = makeRoom({ count: 10, startId: 900, daysSpan: 40, attachIds: { 905: ATTACH_614 } });
roomDelAll[0].deleted = true; roomDelAll[1].deleted = true;
pv = P.computePreview(roomDelAll, { mode: "both", basis: "all", nowMs: NOW, seq: 910 });
check("'all' -> pesan deleted IKUT terdampak (3a): 10 dari 10", pv.affectedCount === 10, "dapat " + pv.affectedCount);
check("'all' -> deletedIncludedCount = 2", pv.deletedIncludedCount === 2, "dapat " + pv.deletedIncludedCount);
check("'all' -> peringatan 'delete-all-deleted' ada", pv.warnings.some((w) => w.code === "delete-all-deleted"));
check("'all' -> TIDAK ada peringatan 'already-deleted'", !pv.warnings.some((w) => w.code === "already-deleted"));
check("'all' -> lampiran pesan deleted tetap tercatat", pv.affectedAttachCount === 1, "dapat " + pv.affectedAttachCount);
pv = P.computePreview(room250, { mode: "messages", basis: "age", ageDays: null, nowMs: NOW, seq: 650 });
check("'Semua' (age null) BUKAN hapus-semua: 200 terdampak, 50 dipertahankan",
  pv.affectedCount === 200 && pv.keptCount === 50, pv.affectedCount + "/" + pv.keptCount);
pv = P.computePreview([], { mode: "both", basis: "all", nowMs: NOW, seq: 650 });
check("'all' di ruangan kosong -> 0 + peringatan empty", pv.affectedCount === 0 && pv.warnings.some((w) => w.code === "empty"));

console.log("== 18. Gerbang arsip keras (D6): checksum + verifyArchive ==");
pv = P.computePreview(room250, { mode: "both", basis: "all", nowMs: NOW, seq: 650 });
let arcAll = P.buildArchive(pv, room250);
check("arsip hapus-semua memuat 250 entri", arcAll.messages.length === 250, "dapat " + arcAll.messages.length);
check("arsip membawa checksum 8 heks", typeof arcAll.checksum === "string" && /^[0-9a-f]{8}$/.test(arcAll.checksum), arcAll.checksum);
check("verifyArchive lolos untuk arsip yang baru dibangun", P.verifyArchive(arcAll, pv).ok === true, JSON.stringify(P.verifyArchive(arcAll, pv)));
const arcAll2 = P.buildArchive(pv, room250);
check("checksum deterministik: dua arsip dari pratinjau sama -> checksum sama", arcAll2.checksum === arcAll.checksum, arcAll2.checksum + " vs " + arcAll.checksum);
let tamperedArc = JSON.parse(JSON.stringify(arcAll));
tamperedArc.messages.pop();
let vTamper = P.verifyArchive(tamperedArc, pv);
check("arsip kehilangan 1 entri -> verify GAGAL (jumlah + id hilang + checksum)", vTamper.ok === false &&
  vTamper.failures.some((f) => /jumlah entri/.test(f)) && vTamper.failures.some((f) => /checksum/.test(f)), JSON.stringify(vTamper.failures));
tamperedArc = JSON.parse(JSON.stringify(arcAll));
tamperedArc.messages[0].text = "teks diubah";
vTamper = P.verifyArchive(tamperedArc, pv);
check("arsip teks diubah -> verify GAGAL (checksum)", vTamper.ok === false && vTamper.failures.some((f) => /checksum/.test(f)), JSON.stringify(vTamper.failures));
tamperedArc = JSON.parse(JSON.stringify(arcAll));
const entry614 = tamperedArc.messages.find((e) => e.messageId === 614);
entry614.attach = null;
vTamper = P.verifyArchive(tamperedArc, pv);
check("manifest lampiran 614 dihapus dari arsip -> verify GAGAL (manifest)", vTamper.ok === false && vTamper.failures.some((f) => /manifest/.test(f)), JSON.stringify(vTamper.failures));
const pvSeqLain = P.computePreview(room250, { mode: "both", basis: "all", nowMs: NOW, seq: 651 });
vTamper = P.verifyArchive(arcAll, pvSeqLain);
check("arsip seq 650 vs pratinjau seq 651 -> verify GAGAL (seq)", vTamper.ok === false && vTamper.failures.some((f) => /seq/.test(f)), JSON.stringify(vTamper.failures));
check("verifyArchive(null) -> gagal", P.verifyArchive(null, pv).ok === false);
check("verifyArchive(arsip, null) -> gagal", P.verifyArchive(arcAll, null).ok === false);

console.log("== 19. Pembantu eksekusi hapus-semua (D9) ==");
const snap = new Set([400, 401, 402]);
let applied = P.applyDeleteAllMessages(room250.slice(0, 5).concat([{ id: 999, text: "pesan baru", kind: "chat", room: "umum" }]), snap);
check("applyDeleteAllMessages: hanya id snapshot yang hilang", applied.remaining.length === 3 && applied.deletedCount === 3, JSON.stringify(applied));
check("applyDeleteAllMessages: pesan baru (id 999, bukan snapshot) selamat", applied.remaining.some((m) => m.id === 999));
check("assertDeleteAllFresh: seq sama -> ok", P.assertDeleteAllFresh(650, 650).ok === true);
const freshFail = P.assertDeleteAllFresh(650, 651);
check("assertDeleteAllFresh: seq berubah -> tidak ok + alasan menyebut seq", freshFail.ok === false && /seq 650/.test(freshFail.reason), freshFail.reason);
check("verifyDeleteAllResult: semua id snapshot hilang -> ok", P.verifyDeleteAllResult([{ id: 999 }], snap).ok === true);
const vrFail = P.verifyDeleteAllResult([{ id: 400 }, { id: 999 }], snap);
check("verifyDeleteAllResult: 1 id snapshot tersisa -> tidak ok + remainingIds [400]", vrFail.ok === false && vrFail.remainingIds.length === 1 && vrFail.remainingIds[0] === 400, JSON.stringify(vrFail));

console.log("== 20. Catatan purge (D8) — manual-only ==");
const logOk = P.buildPurgeLogText({
  actor: "Mhmd", deletedMessageCount: 250, manualAttachPaths: [
    "room/e7a2b608-8048-47d5-b530-615f88118d0f.jpg",
    "room/aaaaaaaa-1111-2222-3333-444444444444.jpg"
  ],
  seqBefore: 650, archiveChecksum: "b3ba961d", archiveName: "musetalk-bridge-arsip-hapus-semua-seq650.json",
  executedAt: "2026-12-10T12:30:00+07:00"
});
check("log sukses: menyebut pelaku + jumlah aktual + checksum + nama arsip",
  /Pelaku: Mhmd/.test(logOk) && /250 pesan/.test(logOk) && /b3ba961d/.test(logOk) && /arsip-hapus-semua-seq650/.test(logOk));
check("log sukses: menyatakan pesan penting ikut terhapus (3b)", /pesan penting ikut terhapus/.test(logOk));
check("log sukses: menyatakan pesan ditarik ikut terhapus (3a)", /sudah ditarik ikut terhapus/.test(logOk));
check("log sukses: menyebut bersih MANUAL via dashboard + daftar path lampiran",
  /MANUAL via dashboard/.test(logOk) && /e7a2b608-8048-47d5-b530-615f88118d0f/.test(logOk) && /aaaaaaaa-1111-2222-3333-444444444444/.test(logOk));
check("log sukses: TIDAK menyebut RPC / SEBAGIAN / GAGAL untuk lampiran",
  !/RPC/.test(logOk) && !/SEBAGIAN/.test(logOk) && !/GAGAL/.test(logOk));
check("log sukses: seq sebelum hapus + tidak direset", /Seq sebelum hapus: 650/.test(logOk) && /tidak direset/.test(logOk));
const logNoAttach = P.buildPurgeLogText({
  actor: "Mhmd", deletedMessageCount: 250, manualAttachPaths: [],
  seqBefore: 650, archiveChecksum: "b3ba961d", archiveName: "arsip.json",
  executedAt: "2026-12-10T12:30:00+07:00"
});
check("log tanpa lampiran: menyatakan tidak ada lampiran yang perlu dibersihkan",
  /tidak ada lampiran yang perlu dibersihkan/.test(logNoAttach));

console.log("== 21. Kriteria lulus uji race D12 (EKSPLISIT — syarat Muninn 720) ==");
// Kriteria lulus uji race (ditulis eksplisit di sini, bukan tersirat):
//   R1. Pratinjau dibuat di seq N; bila seq naik ke N+1 SEBELUM eksekusi,
//       eksekusi WAJIB dibatalkan sebelum tulis apa pun (gerbang
//       assertDeleteAllFresh tidak ok; isStale true).
//   R2. Pesan yang masuk SETELAH pratinjau dibuat (id di luar himpunan
//       snapshot) TIDAK BOLEH ikut terhapus — apply hanya menghapus id
//       snapshot; pesan baru selamat.
//   R3. Pesan yang masuk SELAMA write (antara baca dan apply) TIDAK BOLEH
//       ikut terhapus: apply memeriksa ulang seq di dalam tulis dan
//       melempar bila seq berubah (bagian browser — diuji di sini lewat
//       gerbang murninya, assertDeleteAllFresh).
//   R4. Bila penghapusan tidak lengkap (satu id snapshot tersisa),
//       verify WAJIB melaporkan tidak ok beserta id yang tersisa.
//   LULUS = keempat kriteria di atas terpenuhi.
pv = P.computePreview(room250, { mode: "both", basis: "all", nowMs: NOW, seq: 650 });
check("R1 pratinjau seq 650, seq naik ke 651 -> isStale true (eksekusi harus batal)", P.isStale(pv, 651) === true);
check("R1 gerbang assertDeleteAllFresh(650, 651) -> tidak ok", P.assertDeleteAllFresh(650, 651).ok === false);
check("R1 seq sama 650 -> gerbang ok", P.assertDeleteAllFresh(650, 650).ok === true);
const roomPlusNew = room250.concat([{ id: 9999, from: "Huginn", text: "pesan baru sesudah pratinjau", ts: new Date(NOW).toISOString(), kind: "chat", room: "umum", cid: "cid-9999" }]);
const snapAll = new Set(pv.affectedIds);
applied = P.applyDeleteAllMessages(roomPlusNew, snapAll);
check("R2 pesan baru id 9999 selamat dari apply (hanya id snapshot yang hilang)",
  applied.remaining.length === 1 && applied.remaining[0].id === 9999 && applied.deletedCount === 250, "remaining=" + applied.remaining.length);
check("R3 seq berubah selama tulis -> gerbang melempar penolakan (assert tidak ok)",
  P.assertDeleteAllFresh(pv.seqAtPreview, 700).ok === false);
const vrIncomplete = P.verifyDeleteAllResult(roomPlusNew.slice(0, 3), snapAll);
check("R4 penghapusan tidak lengkap -> verify tidak ok + 3 id tersisa dilaporkan",
  vrIncomplete.ok === false && vrIncomplete.remainingIds.length === 3, JSON.stringify(vrIncomplete.remainingIds));

console.log("== 22. Pemeriksaan statis: UI hapus-semua + RPC SQL ==");
const sql = fs.readFileSync(path.join(__dirname, "rpc-purge-attachments.sql"), "utf8");
check("index.html: radio 'Hapus semua tanpa pengecualian' (value=all) ada",
  /name="prune-basis" value="all"/.test(html) && /Hapus semua tanpa pengecualian/.test(html));
check("index.html: bagian konfirmasi 2 langkah ada (centang arsip + frasa + tombol eksekusi)",
  /id="prune-confirm"/.test(html) && /id="prune-archive-check"/.test(html) &&
  /id="prune-confirm-phrase"/.test(html) && /id="prune-execute-btn"/.test(html) &&
  /id="prune-confirm-next"/.test(html) && /id="prune-confirm-cancel"/.test(html));
check("index.html: tombol eksekusi nonaktif secara bawaan (disabled)",
  /id="prune-execute-btn"[^>]*disabled/.test(html));
check("index.html: catatan eksplisit hapus-semua ada (pesan penting ikut terhapus)",
  /id="prune-deleteall-note"/.test(html) && /Pesan penting ikut terhapus/.test(html));
check("index.html: tombol Hapus data (pembersihan sebagian) tetap disabled + berlabel belum diaktifkan",
  /id="prune-delete-btn"[^>]*disabled/.test(html) && /Hapus data \(belum diaktifkan\)/.test(html));
check("app.js: executeDeleteAll + postPurgeLog terdefinisi; callPurgeRpc TIDAK ada (manual-only)",
  /async function executeDeleteAll\(\)/.test(appJs) &&
  /async function postPurgeLog\(/.test(appJs) &&
  !/async function callPurgeRpc\(/.test(appJs));
check("app.js: eksekusi memeriksa ulang arsip + seq sebelum tulis",
  /verifyArchive\(archiveNow, prunePreview\)/.test(appJs) &&
  /assertDeleteAllFresh\(/.test(appJs) &&
  /applyDeleteAllMessages\(/.test(appJs));
check("app.js: hasil sukses selalu ok=true + manualAttachPaths (tanpa rpcStatus)",
  /ok: true,\s*deletedMessageCount,\s*manualAttachPaths/.test(appJs) &&
  !/rpcStatus/.test(appJs));
check("prune.js: fungsi baru diekspor (checksum, verify, apply, fresh, log)",
  /archiveChecksum/.test(pruneJs) && /verifyArchive/.test(pruneJs) &&
  /applyDeleteAllMessages/.test(pruneJs) && /assertDeleteAllFresh/.test(pruneJs) &&
  /verifyDeleteAllResult/.test(pruneJs) && /buildPurgeLogText/.test(pruneJs));
check("SQL RPC: header DEPRECATED jelas + menyebut 42501 + manual via dashboard",
  /DEPRECATED/.test(sql) && /JANGAN DI-DEPLOY/.test(sql) &&
  /42501/.test(sql) && /Direct deletion from storage tables/.test(sql) &&
  /MANUAL-ONLY|manual via dashboard/i.test(sql));
check("SQL RPC: isi fungsi asli dipertahankan sebagai jejak audit (tidak dihapus)",
  /create or replace function public\.purge_room_attachments/.test(sql) &&
  /security definer/.test(sql));
check("SQL RPC: TIDAK ada policy DELETE anon yang luas",
  !/create policy/i.test(sql) && !/delete.*policy/i.test(sql));
check("SQL RPC: tidak ada kunci/token apa pun di file",
  !/prsa_|eyJ[A-Za-z0-9]|service_role/i.test(sql));
check("index.html: TIDAK ada lagi rujukan RPC purge / tiket di UI",
  !/RPC purge/i.test(html) && !/purgeAuth/i.test(html) && !/tiket/i.test(html));
check("index.html: UI menyebut bersih manual via dashboard",
  /dibersihkan manual via dashboard/i.test(html));

console.log("\n" + passed + " lulus, " + failed + " gagal");
process.exit(failed === 0 ? 0 : 1);
