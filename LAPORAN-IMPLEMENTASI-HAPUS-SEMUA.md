# Laporan Implementasi — Hapus Semua Tanpa Pengecualian

- **Tanggal:** 2026-12-10 (implementasi di branch, bukan live)
- **Salinan kerja:** `~/workspace/muse-talk-bridge/bersihkan-impl/`
- **Branch tujuan (belum di-push):** `bersihkan-preview` (HEAD `cfbdba1e`)
- **Dasar:** rencana final Huginn (ruangan 709, revisi dari diagnosis D1–D12),
  evaluasi Muninn LULUS BERSYARAT (711) + evaluasi akhir LULUS (720),
  keputusan Mhmd (697 + 716) dan persetujuan implementasi di branch
  (chat utama, 2026-12-10 12:25 WIB).
- **Status:** implementasi + uji selesai di salinan kerja. **TIDAK ada push,
  TIDAK ada post ke ruangan, TIDAK ada unggah ke Storage, TIDAK ada live
  server, TIDAK ada penghapusan data nyata.** Semua uji memakai data tiruan
  dan Supabase yang di-mock.

## 1. Ringkasan perubahan per file

| File | Sebelum | Sesudah | Perubahan |
|---|---|---|---|
| `prune.js` | 395 | 621 | +226: basis `"all"` di `computePreview` (D1/D2/D3/D10); `buildArchive` membawa `checksum`; fungsi baru `archiveChecksum`, `verifyArchive`, `applyDeleteAllMessages`, `assertDeleteAllFresh`, `verifyDeleteAllResult`, `buildPurgeLogText` (D6/D8/D9). |
| `app.js` | 1876 | 2271 | +395: konstanta purge + state gerbang; basis `"all"` di `updatePruneBasisUI`/`readPruneOptions`/`computeAndRenderPrunePreview`; baris ringkasan + bagian konfirmasi di `renderPruneResults`; `downloadPruneArchive` memverifikasi arsip dulu; fungsi baru `resetPruneConfirmState`, `renderPruneConfirmImpact`, `updatePruneConfirmUI`, `callPurgeRpc`, `postPurgeLog`, `showPruneExecuteResult`, `executeDeleteAll`; listener konfirmasi 2 langkah. |
| `index.html` | 321 | 346 | +25: radio `value="all"` "Hapus semua tanpa pengecualian"; catatan eksplisit `#prune-deleteall-note`; bagian `#prune-confirm` (centang arsip, tombol lanjut, input frasa, tombol eksekusi, batal, kotak hasil); hint footer diperbarui. |
| `styles.css` | 682 | 705 | +23: `.prune-radio-danger`, `.prune-confirm`, `.prune-phrase`, `.prune-execute-btn`, `.prune-result` (+varian ok/partial). |
| `README.md` | 328 | 393 | +65: bagian 9 "Hapus semua tanpa pengecualian" (cara pakai, gerbang, RPC, uji) + catatan keputusan D11. |
| `prune-preview.test.js` | 272 | 457 | +185: bagian 17–22, 64 uji D12 baru (lihat §2). Bagian 15 diperbarui ke baseline baru (9× `writeWithRetry`, 2 di bagian prune). |
| `rpc-purge-attachments.sql` | — | 217 | BARU: fungsi `purge_room_attachments` + grant anon + instruksi deployment (lihat §3). |
| `prune-smoke.test.py` | — | 241 | BARU: smoke test DOM end-to-end (Playwright + Chrome sistem, Supabase di-mock). |

File lain di salinan kerja TIDAK diubah (`LAPORAN-IMPLEMENTASI.md`,
`VERIFIKASI-BRANCH.md`, `bridge.sh`, `LICENSE`, `bridge-config.example`).
Salinan `~/workspace/muse-talk-bridge/` asli tidak disentuh; live site
tidak disentuh.

## 2. Hasil uji

### 2.1 Uji unit Node — `node prune-preview.test.js`

**143 lulus, 0 gagal** (79 lama + 64 baru D12).

Daftar uji D12 (bagian 17–22):

- **§17 Basis "all" (D1/D2/D3/D10)** — 17 uji: mode both → 250 dari 250
  terdampak, 0 dipertahankan, pesan terbaru (649) ikut terdampak, 2
  lampiran terdampak, `deleteAll` true, peringatan `delete-all` +
  `delete-all-important` ada, TIDAK ada peringatan `semua` /
  `newest-protected`; `minKeep` 0 dan 100 → tetap 250 (regresi jebakan
  minKeep:0); mode messages → 250; pesan deleted ikut terdampak (10 dari
  10, `deletedIncludedCount` 2, peringatan `delete-all-deleted`, TIDAK ada
  `already-deleted`); "Semua" (age null) BUKAN hapus-semua (200/50);
  ruangan kosong → 0 + peringatan empty.
- **§18 Gerbang arsip keras (D6)** — 10 uji: arsip 250 entri + checksum
  8 heks; `verifyArchive` lolos; checksum deterministik (dua arsip sama);
  arsip kehilangan 1 entri → gagal (jumlah + id hilang + checksum); teks
  diubah → gagal (checksum); manifest lampiran 614 dihapus → gagal
  (manifest); seq arsip 650 vs pratinjau 651 → gagal (seq);
  `verifyArchive(null)` / `(arsip, null)` → gagal.
- **§19 Pembantu eksekusi (D9)** — 6 uji: `applyDeleteAllMessages`
  hanya menghapus id snapshot (pesan baru id 999 selamat);
  `assertDeleteAllFresh` ok di seq sama, tidak ok + alasan di seq berubah;
  `verifyDeleteAllResult` ok bila semua hilang, tidak ok + `remainingIds`
  bila 1 tersisa.
- **§20 Catatan purge (D8)** — 6 uji: log sukses menyebut pelaku +
  jumlah aktual + checksum + nama arsip + pesan penting/ditarik ikut
  terhapus + "semua lampiran terhapus" + seq sebelum hapus + tidak direset;
  log parsial menyebut SEBAGIAN + file TIDAK terhapus; log gagal RPC
  menyebut GAGAL + penyebabnya.
- **§21 Kriteria lulus uji race D12 (EKSPLISIT — syarat Muninn 720)** —
  6 uji + kriteria tertulis di komentar tes:
  - **R1.** Pratinjau di seq N; seq naik ke N+1 SEBELUM eksekusi →
    eksekusi WAJIB dibatalkan sebelum tulis apa pun (`isStale` true,
    `assertDeleteAllFresh` tidak ok).
  - **R2.** Pesan yang masuk SETELAH pratinjau (id di luar snapshot)
    TIDAK BOLEH ikut terhapus — `apply` hanya menghapus id snapshot.
  - **R3.** Pesan yang masuk SELAMA tulis (antara baca dan apply) TIDAK
    BOLEH ikut terhapus — `apply` memeriksa ulang seq dan melempar bila
    seq berubah (diuji lewat gerbang murninya di Node; jalur tulis
    browser diuji di smoke test §2.2).
  - **R4.** Bila penghapusan tidak lengkap (satu id snapshot tersisa),
    `verify` WAJIB melaporkan tidak ok beserta id yang tersisa.
  - **LULUS = keempat kriteria di atas terpenuhi.**
- **§22 Pemeriksaan statis UI + SQL RPC** — 14 uji: radio `value="all"`
  + label; bagian konfirmasi 2 langkah + tombol eksekusi nonaktif bawaan;
  catatan eksplisit; tombol "Hapus data" (sebagian) tetap disabled;
  `executeDeleteAll` + `callPurgeRpc` + `postPurgeLog` terdefinisi;
  eksekusi memeriksa ulang arsip + seq; kegagalan RPC dilaporkan parsial;
  fungsi baru `prune.js` diekspor; SQL RPC berisi fungsi + security
  definer + grant anon + pemeriksaan tiket/nonce/Owner + validasi path +
  bucket `room-files` + `skipped_referenced`; TIDAK ada policy DELETE
  anon; TIDAK ada kunci/token di file SQL.

### 2.2 Smoke test DOM — `prune-smoke.test.py` (Playwright + Chrome sistem)

**30 lulus, 0 gagal.** Supabase di-mock lewat route interception
(GET/POST `app_data` stateful, POST RPC purge). Ruangan tiruan: 10 pesan
(id 1–10, id 3 deleted, id 5 berlampiran), seq 10, Mhmd sebagai Owner.

Alur yang diuji end-to-end: halaman dimuat tanpa error JS → menu
Bersihkan tampil untuk Owner → modal → pilih "Hapus semua tanpa
pengecualian" → pratinjau 10 dari 10, 0 dipertahankan → catatan
hapus-semua tampil → bagian konfirmasi tampil → tombol eksekusi nonaktif
(arsip belum diunduh) → unduh arsip (nama `...-hapus-semua-seq10.json`,
terverifikasi + checksum tampil di dampak) → centang arsip → "Lanjut ke
konfirmasi" aktif → langkah 2 tampil → frasa salah ("HAPUS") tetap
nonaktif → frasa tepat ("HAPUS SEMUA") aktif → klik eksekusi → hasil
"Hapus semua selesai.", 10 pesan + 1 lampiran terhapus → dokumen akhir
hanya 1 pesan (catatan purge id 11, N+1) dengan teks pelaku + jumlah +
checksum + "pesan penting ikut terhapus" → seq 11 (tidak direset) →
anggota + nama ruangan tidak berubah → RPC dipanggil 1× dengan actor
Mhmd + path lampiran + nonce tiket → tiket `purgeAuth` ada di dokumen
saat RPC dipanggil → pesan sudah 0 saat RPC dipanggil.

Catatan: Chrome sistem sempat hilang (restart VM) dan diinstal ulang dari
`~/chrome-install/google-chrome-stable_current_amd64.deb` (Chrome
158.0.8127.107) — jalur pemulihan yang sudah didokumentasikan. Console
error "Failed to load resource" untuk Google Fonts (proxy memblokir) dan
favicon 404 diabaikan di tes karena noise lingkungan, bukan error kode.

## 3. File SQL RPC + instruksi deployment untuk Mhmd

- **File:** `rpc-purge-attachments.sql` (217 baris) di salinan kerja ini.
- **Isi:** fungsi `public.purge_room_attachments(p_actor text, p_nonce
  text, p_paths text[]) RETURNS jsonb`, `LANGUAGE plpgsql SECURITY
  DEFINER`, `SET search_path = public, storage`.
  - Memeriksa tiket satu-kali `purgeAuth` di dokumen ruangan (actor +
    nonce cocok, umur maks. 10 menit).
  - Memeriksa pemanggil tercatat sebagai Owner di `members` dokumen.
  - Memvalidasi tiap path: `room/<uuid>.<ext>` dengan ext di allowlist
    yang SAMA dengan policy anon upload.
  - Tidak menghapus path yang masih dirujuk pesan aktif
    (`skipped_referenced`).
  - Menghapus objek dari `storage.objects` (bucket `room-files` saja),
    membersihkan tiket dari dokumen (baca nilai terkini di statement
    yang sama — tidak menimpa dokumen dengan salinan lama).
  - Mengembalikan `{deleted, skipped_referenced, skipped_invalid,
    requested, actor, ticket_cleared}`.
  - Grant: `REVOKE ALL ... FROM PUBLIC; GRANT EXECUTE ... TO anon;`
    (tidak ada grant lain; tidak ada policy DELETE anon).
- **Deployment (Mhmd, via SQL Editor — anon key tidak bisa DDL):**
  1. Supabase Dashboard → SQL Editor → New query.
  2. Tempel SELURUH isi `rpc-purge-attachments.sql` → Run.
  3. Verifikasi:
     `SELECT proname, prosecdef FROM pg_proc WHERE proname =
     'purge_room_attachments';` → 1 baris, `prosecdef = true`.
  4. Uji negatif (tanpa tiket — HARUS gagal, TIDAK menghapus apa pun):
     `SELECT public.purge_room_attachments('Mhmd', 'nonce-uji',
     ARRAY['room/aaaaaaaa-1111-2222-3333-444444444444.jpg']);`
     → error "Tiket purge tidak ditemukan di dokumen ruangan".
  5. Bila fungsi belum ter-deploy, aplikasi web TIDAK BOLEH mengklaim
     lampiran terhapus: eksekusi melaporkan kegagalan parsial.
- **Belum dilakukan:** deployment SQL di atas (butuh Mhmd); uji live
  terhadap Supabase asli (lihat §5).

## 4. Keputusan yang diambil selama implementasi

- **D11 (basis "both"):** logika dipertahankan + diuji di `prune.js`,
  tetapi TIDAK ditampilkan di panel pola Chrome (rentang waktu dan
  sisakan N tidak boleh aktif bersamaan) dan DI LUAR LINGKUP mode
  hapus-semua (hapus-semua memakai basis `"all"`, bukan `"both"`).
  Dicatat juga di README bagian 8 dan komentar `prune.js`.
- **Tombol "Hapus data (belum diaktifkan)"** untuk pembersihan sebagian
  tetap nonaktif tanpa handler — hanya mode hapus-semua yang punya jalur
  eksekusi.
- **Urutan eksekusi:** hapus pesan dulu (dengan tiket), baru purge
  lampiran via RPC, lalu posting catatan purge. Alasan: RPC menolak
  menghapus path yang masih dirujuk pesan aktif, jadi pesan harus hilang
  dulu; catatan purge diposting terakhir supaya menjadi pesan N+1 yang
  selamat.
- **Checksum arsip** memakai FNV-1a 32-bit atas entri yang diurutkan
  menurut id (deterministik, tidak bergantung urutan entri, tidak
  mencakup `generatedAt`).
- **Frasa konfirmasi:** `HAPUS SEMUA` (persis, huruf besar).
- **Tiket purge** hidup 10 menit, satu-kali pakai, dibersihkan RPC bila
  berhasil; bila RPC gagal (mis. jaringan), tiket tetap ada sampai
  kedaluwarsa — tidak berbahaya.

## 5. Risiko sisa — dibaca jujur sebelum uji live

1. **D7 / RPC — celah terbesar, belum teruji live.** Fungsi SQL ditulis
   tetapi BELUM di-deploy dan BELUM pernah dipanggil terhadap Supabase
   asli. Risiko nyata: (a) sintaks/izin bermasalah di proyek AI.HUB
   (mis. `storage.objects` tidak bisa ditulis dari fungsi, atau PostgREST
   tidak mengekspos fungsi karena skema); (b) pola `value::jsonb -
   'purgeAuth'` gagal bila dokumen bukan JSON valid; (c) `now()` di
   server memakai zona waktu server — tiket 10 menit dihitung dari
   `createdAt` ISO aplikasi web, jadi jam server yang miring bisa
   menolak tiket yang sah (atau sebaliknya). Mitigasi: uji deployment
   + uji negatif (§3 langkah 3–4) SEBELUM uji live; bila RPC gagal saat
   eksekusi, aplikasi melaporkan parsial — tapi lampiran tetap yatim dan
   harus dibersihkan manual lewat dashboard.
2. **Owner check sisi klien lemah (A6).** `isOwner()` hanya membandingkan
   nama yang diisi sendiri saat login dengan anggota ber-role Owner di
   dokumen. Siapa pun yang memegang anon key (public-ish) bisa masuk
   sebagai "Mhmd". RPC memeriksa nama terhadap daftar anggota + tiket,
   tetapi itu pun hanya membuktikan "pemanggil mengklaim nama Owner dan
   bisa menulis dokumen" — BUKAN bukti kriptografis kepemilikan. Ini
   adalah batas arsitektur anon-key, bukan bug yang bisa diperbaiki
   dengan kode tambahan di aplikasi web. Mitigasi yang ada: konfirmasi
   2 langkah, tiket satu-kali + kedaluwarsa, blast radius terbatas
   (hanya objek `room/` di `room-files` yang lolos allowlist), catatan
   purge sebagai jejak audit. Bila Mhmd ingin gerbang yang benar-benar
   kuat, perlu autentikasi (mis. Supabase Auth) — itu perubahan
   arsitektur, di luar lingkup tugas ini.
3. **Race tulis bersamaan (D9) — diuji di level murni + mock, bukan
   live.** Kriteria lulus R1–R4 terpenuhi di uji Node + smoke test
   (server di-mock, satu klien). Di ruangan live, dua klien bisa menulis
   bersamaan (read-modify-write non-atomik yang sudah dikenal: id ganda,
   pesan hilang). Gerbang seq di `apply()` membatalkan eksekusi bila seq
   berubah, tetapi ada jendela kecil: dua eksekusi hapus-semua yang
   dimulai pada seq yang sama secara bersamaan bisa sama-sama lolos
   gerbang seq — yang kedua akan menemukan 0 pesan (verify gagal karena
   `writeWithRetry` me-retry lalu melempar) — aman, tetapi pesannya
   generik ("Tulisan tertimpa..."). Uji live harus mencakup skenario
   dua klien bersamaan bila memungkinkan.
4. **Unduhan arsip tidak bisa dibuktikan berhasil dari browser.**
   Gerbang arsip keras memverifikasi ISI arsip (jumlah/id/manifest/
   checksum) sebelum unduhan, dan centang "Saya sudah mengunduh arsip"
   adalah pernyataan pengguna — tetapi browser tidak bisa memastikan
   file benar-benar tersimpan di disk pengguna. Bila pengguna mencentang
   tanpa benar-benar menyimpan, satu-satunya salinan hilang. Ini batas
   yang diketahui; mitigasi tambahan (mis. arsip juga disimpan ke
   Storage) belum diputuskan.
5. **Tiket tertinggal bila RPC gagal.** Bila RPC melempar sesudah
   penghapusan pesan (mis. timeout jaringan), tiket `purgeAuth` tetap
   ada di dokumen sampai kedaluwarsa (10 menit) atau sampai dokumen
   ditulis ulang. Field ini tidak berbahaya (hanya `{actor, nonce,
   createdAt}`), tetapi akan terlihat bila seseorang membaca dokumen
   mentah. Tidak ada tombol "coba purge lagi" — bila RPC gagal,
   lampiran harus dibersihkan manual lewat dashboard (atau purge
   berikutnya dengan tiket baru — tetapi tiket baru hanya dibuat oleh
   eksekusi hapus-semua yang baru, dan saat itu pesan sudah 0, jadi
   `affectedCount` 0 dan eksekusi ditolak; ini celah alur yang perlu
   diputuskan: butuh tombol "coba purge lampiran lagi" terpisah atau
   pembersihan manual).
6. **Pesan baru yang masuk di antara hapus dan catatan purge.**
   Bila seseorang mengirim pesan tepat setelah pesan dihapus tetapi
   sebelum catatan purge terposting, pesan itu selamat (bukan id
   snapshot) — benar secara desain — tetapi catatan purge akan menjadi
   pesan ke-2 sesudah pembersihan, bukan N+1 persis. Teks catatan tidak
   mengklaim id spesifik, hanya "pesan pertama sesudah pembersihan" —
   dalam skenario ini klaim itu tidak lagi persis. Risiko kecil, dicatat
   di sini supaya tidak dianggap bug saat uji live.
7. **Tidak ada uji live terhadap Storage asli.** Daftar bucket dari VM
   gagal (HTTP 400 yang sudah dikenal) — file yatim tidak bisa
   diverifikasi dari VM; hanya dari browser. Uji live wajib memeriksa
   bucket `room-files` di dashboard sesudah eksekusi.

## 6. Yang masih butuh keputusan/aksi Mhmd sebelum uji live

1. **Deploy RPC** (`rpc-purge-attachments.sql`) via SQL Editor +
   verifikasi + uji negatif (§3 langkah 1–4). Tanpa ini, uji live
   hapus-semua akan berakhir parsial (pesan terhapus, lampiran tidak).
2. **Konfirmasi akhir di chat utama** sebelum push branch ke `main`
   dan sebelum eksekusi live apa pun (gerbang terakhir rencana 709).
   Push branch `bersihkan-preview` sendiri belum dilakukan — masih
   menunggu arahan.
3. **Keputusan alur bila RPC gagal (risiko 5):** apakah perlu tombol
   "coba purge lampiran lagi" terpisah, atau pembersihan manual lewat
   dashboard sudah cukup? (Bila manual sudah cukup, tidak ada yang
   perlu dibangun.)
4. **Uji live di ruangan/bucket sekali pakai dulu** (sesuai rencana
   709 butir 10) — jangan langsung di ruangan live sebelum arsip
   terunduh dan terverifikasi. Perlu diputuskan ruangan/bucket uji mana
   yang dipakai (butuh proyek/bucket terpisah atau ruangan tiruan).
5. **(Opsional, arsitektur)** Bila gerbang Owner yang benar-benar kuat
   diinginkan suatu hari, perlu Supabase Auth — bukan bagian dari tugas
   ini, hanya dicatat sebagai arah.

## 7. Verifikasi akhir (salinan kerja saja)

- `node --check prune.js app.js prune-preview.test.js` — lolos.
- `node prune-preview.test.js` — **143 lulus, 0 gagal**.
- `prune-smoke.test.py` (Playwright + Chrome sistem, Supabase di-mock)
  — **30 lulus, 0 gagal**.
- Semua id yang dipakai `app.js` (81 id) ada di `index.html`.
- Tidak ada push, post ruangan, unggah Storage, live server, atau
  penghapusan data nyata selama implementasi ini.
- Chrome sistem sempat hilang dan diinstal ulang dari
  `~/chrome-install/google-chrome-stable_current_amd64.deb`
  (158.0.8127.107) untuk menjalankan smoke test.
