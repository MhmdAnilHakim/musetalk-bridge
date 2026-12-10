# Laporan: Rapikan Hapus-Semua menjadi Manual-Only (Lampiran)

**Tanggal:** 2026-12-10 (~14:20–14:30 WIB)
**Keputusan Mhmd:** "Rapikan aplikasinya dulu" (chat utama Corvus, 2026-12-10 14:20 WIB),
setelah memilih "Manual saja via dashboard" (14:19 WIB).
**Lingkup:** hanya `~/workspace/muse-talk-bridge/bersihkan-impl/` (salinan kerja).
Tidak ada push, post ke ruangan, unggah Storage, live server, atau hapus data nyata.

## 1. Latar — kenapa RPC dicabut

Uji live di ruangan uji (2026-12-10 ~14:16 WIB, Mhmd menjalankan hapus-semua
via panel Bersihkan) membuktikan RPC purge **tidak pernah bisa bekerja**:

- Pesan terhapus **326/326**; catatan purge terposting; `seq` tidak direset.
- Lampiran terhapus **0/4** via RPC (APK, ZIP, JPG, HTML tetap di bucket uji).
- Akar masalah: Supabase **memblokir DELETE langsung dari `storage.objects`
  via SQL** — error `42501 "Direct deletion from storage tables is not
  allowed. Use the Storage API instead."` — bahkan via fungsi SECURITY
  DEFINER yang berjalan sebagai postgres. Dibuktikan Corvus dengan memanggil
  RPC langsung via API (tiket masih valid): HTTP 401 code 42501, pesan sama.
- PostgREST memetakan 42501 → HTTP 401, lalu `app.js` `readError()` salah
  menerjemahkannya menjadi "Kunci anon ditolak server" (padahal kunci anon
  valid). Pesan itu menyesatkan dan ikut diperbaiki di sini.

Jalur baru: hapus-semua menghapus **pesan** saja (otomatis); lampiran
dibersihkan **manual oleh Owner via dashboard** sesudah tiap hapus-semua.
Tanpa Edge Function, tanpa policy DELETE anon — sesuai keputusan Mhmd.

## 2. File yang diubah + ringkasan perubahan

### `app.js`
- Dihapus: konstanta `PURGE_RPC_FUNCTION`, `PURGE_TICKET_TTL_MS`; fungsi
  `callPurgeRpc` seluruhnya; pembuatan tiket `purgeAuth` + penulisannya di
  `apply()` jalur tulis; seluruh blok purge RPC di `executeDeleteAll`;
  variabel `rpcStatus` / `rpcDeleted` / `rpcSkippedReferenced` /
  `rpcFailedPaths` / `rpcError`.
- `executeDeleteAll` baru: gerbang (Owner, pratinjau "all", tidak kedaluwarsa,
  arsip terverifikasi, centang arsip, frasa `HAPUS SEMUA`) → verifikasi arsip
  ulang → hapus pesan via `writeWithRetry` → posting catatan purge (N+1)
  berisi daftar file bersih-manual. Hasil sukses selalu `ok: true`.
- `showPruneExecuteResult` baru: baris "Pesan terhapus", "Lampiran di
  dokumen", "File di bucket" (selalu "Dibersihkan MANUAL via dashboard
  (Storage → room-files)" + daftar path), "Catatan purge di ruangan".
  **Tidak ada lagi** status "SEBAGIAN / GAGAL" untuk lampiran dan tidak ada
  lagi baris "Penyebab gagal RPC".
- Teks pratinjau/konfirmasi: "Penghapusan lampiran" dan baris "Lampiran" kini
  menyebut "Manual via dashboard sesudah hapus-semua" (bukan "via RPC purge").
- `readError`: pada 401/403, bila server mengembalikan detail pesan, detail
  itu ditampilkan (mis. pesan 42501) — tidak lagi selalu menuduh kunci anon.
  Tanpa detail, pesan lama dipertahankan sebagai fallback.

### `prune.js`
- Komentar header keputusan 6: lampiran manual-only; RPC dicabut + alasan 42501.
- Peringatan `attachments-included`: kini menjelaskan file di bucket TIDAK
  ikut terhapus otomatis dan harus dibersihkan manual via dashboard.
- Peringatan baru `delete-all-attachments-manual` (basis "all" + ada lampiran):
  "Lampiran TIDAK terhapus otomatis dari bucket Storage — bersihkan MANUAL
  via dashboard (Storage → room-files) sesudah hapus-semua."
- `buildPurgeLogText` ditulis ulang (manual-only): parameter baru
  `manualAttachPaths`; log mencantumkan jumlah file + daftar path yang perlu
  dibersihkan manual, atau "tidak ada lampiran yang perlu dibersihkan".
  Parameter lama (`rpcStatus`, `rpcError`, `deletedAttachCount`,
  `skippedReferencedPaths`) dihapus; tidak ada lagi baris "SEBAGIAN"/"GAGAL".
- Dipertahankan tanpa perubahan: `computePreview`, `isStale`, `buildArchive`,
  `archiveChecksum`, `verifyArchive`, `applyDeleteAllMessages`,
  `assertDeleteAllFresh`, `verifyDeleteAllResult`, `findOrphans`.

### `index.html`
- Radio "Hapus semua tanpa pengecualian": "Lampiran di dokumen ikut terhapus;
  file di bucket dibersihkan manual via dashboard."
- `#prune-deleteall-note`: kalimat yang sama + "daftar file ada di arsip".
- Centang "Lampiran": penjelasan diperbarui (file di bucket dibersihkan manual).
- Petunjuk langkah 2: tidak lagi menyebut "RPC purge memeriksa tiket…",
  diganti "Lampiran dibersihkan manual via dashboard sesudah hapus-semua —
  tidak ada penghapusan file otomatis."
- Tidak ada lagi rujukan "RPC purge" / "purgeAuth" / "tiket" di UI.

### `styles.css`
- **Tidak diubah.** Tidak ada teks di CSS (hanya `content: ""` kosong);
  class `.prune-result-ok` / `.prune-result-partial` masih dipakai
  (`ok: true` → ok; kegagalan gerbang/tulis nyata → partial).

### `README.md` — bagian 9
- Intro + keputusan 6: manual-only; alasan RPC dicabut (Supabase 42501,
  bukan kunci anon).
- Cara memakai langkah 6–7: eksekusi = hapus pesan → catatan purge;
  langkah 7 baru = bersih manual via dashboard sesudah hapus-semua.
- Gerbang: hasil "berhasil" = pesan terhapus + catatan purge terposting;
  daftar bersih-manual adalah jalur yang diharapkan, bukan kegagalan.
- Sub-bagian baru "Lampiran dibersihkan manual via dashboard (manual-only)":
  kenapa tidak ada purge otomatis + 4 langkah bersih manual
  (dashboard → Storage → bucket `room-files` → folder `room/` → hapus file
  dari catatan purge/arsip; periksa file yatim) + larangan policy DELETE anon.
- Bagian Uji: jumlah uji diperbarui (148 unit, 30 smoke).

### `rpc-purge-attachments.sql`
- **Tidak dihapus** (jejak audit). Ditambahkan header DEPRECATED di atas file:
  fungsi TIDAK BISA bekerja (Supabase 42501), jangan di-deploy (ulang),
  purge lampiran manual via dashboard, keputusan Mhmd 2026-12-10 14:19 WIB.
  Isi fungsi asli dibiarkan utuh di bawah header.

## 3. Hasil uji — 100% lulus

### Uji unit — `node prune-preview.test.js`
**148 lulus, 0 gagal** (sebelumnya 143; +5 uji manual-only baru).

Yang diperbarui/ditambah:
- Bagian 15: 1 cek RPC → 3 cek manual-only (tidak ada `PURGE_RPC_FUNCTION` /
  `callPurgeRpc` / `/rest/v1/rpc/` / `PURGE_TICKET_TTL_MS` /
  `docToUpdate.purgeAuth`; hasil memakai `manualAttachPaths` + teks bersih
  manual; tidak ada status SEBAGIAN/GAGAL lampiran).
- Bagian 17: +2 cek (peringatan baru `delete-all-attachments-manual`;
  teks `attachments-included` menyebut bersih manual).
- Bagian 20: ditulis ulang untuk tanda tangan `buildPurgeLogText` baru
  (`manualAttachPaths`): log menyebut MANUAL via dashboard + daftar path,
  tidak menyebut RPC/SEBAGIAN/GAGAL; +1 cek log tanpa lampiran.
- Bagian 22: cek RPC → cek DEPRECATED SQL (header + 42501 + manual) dan
  jejak audit; +2 cek UI (tidak ada RPC/tiket di `index.html`; UI menyebut
  bersih manual).

Yang dipertahankan dan tetap lulus: semua gerbang — basis "all" (250/250,
minKeep diabaikan), arsip keras (checksum + verifyArchive + tamper cases),
pembantu race D9 (apply/verify/assert), kriteria lulus uji race R1–R4
(Muninn 720), kriteria Muninn 670 (K1–K5), baseline tulis 9 `writeWithRetry`
/ 2 `postDoc`.

### Smoke DOM — `prune-smoke.test.py` (Playwright + Chrome sistem)
**30 lulus, 0 gagal** (tetap 30).

Alur yang diuji (Supabase di-mock, tanpa jaringan nyata): login Owner →
modal Bersihkan → basis "all" → pratinjau 10/10 pesan, 0 dipertahankan →
unduh arsip terverifikasi → centang arsip → lanjut → frasa salah (tombol
tetap nonaktif) → frasa tepat → eksekusi → "Hapus semua selesai.",
10 pesan terhapus, 1 lampiran perlu dibersihkan manual (path tercantum),
TIDAK ada kata SEBAGIAN/GAGAL → dokumen akhir 1 pesan (catatan purge id 11,
N+1, menyebut MANUAL via dashboard + path) → seq tidak direset (10→11) →
anggota + nama ruangan utuh → **TIDAK ada panggilan RPC sama sekali**
(route `/rest/v1/rpc/` dicatat sebagai pelanggaran) → **TIDAK ada tiket
`purgeAuth` di dokumen akhir**.

Chrome sistem tersedia (`/usr/bin/google-chrome`); tidak perlu instal ulang.

## 4. Yang TIDAK diubah (gerbang yang dipertahankan)

- Pratinjau basis "all" (semua pesan, termasuk terbaru + ditarik + penting).
- Gerbang arsip keras (unduh + verifikasi jumlah/id/manifest/checksum
  sebelum eksekusi; diverifikasi ulang tepat sebelum tulis).
- Konfirmasi 2 langkah (centang arsip + ketik `HAPUS SEMUA`), Owner-only.
- Anti-race: pratinjau kedaluwarsa bila `seq` berubah; `apply()` memeriksa
  ulang seq di dalam tulis; hanya id snapshot yang dihapus.
- `seq` tidak direset; anggota + nama ruangan tidak disentuh.
- Catatan purge N+1 sebagai pesan ruangan pasca-hapus.
- Pembersihan sebagian tetap pratinjau saja (tombol "Hapus data" nonaktif,
  tanpa handler).
- Tidak ada policy DELETE anon; tidak ada Edge Function; tidak ada kunci
  atau token di file mana pun.

## 5. Langkah BERIKUTNYA (terpisah, bukan tugas ini)

1. **Evaluasi Muninn** atas perubahan manual-only ini (bukti: laporan ini +
   salinan kerja; push branch / sampaikan teks ke ruangan — menunggu
   keputusan Mhmd soal caranya).
2. **Persetujuan akhir Mhmd** di chat utama, lalu **push ke `main`** dan
   verifikasi situs live.
3. **Eksekusi live di ruangan asli** oleh Mhmd sendiri via panel Bersihkan
   (pesan terhapus otomatis; lampiran dibersihkan manual via dashboard
   sesudahnya, mengikuti daftar di catatan purge).
4. Bersihkan 4 file yatim di bucket **uji** (APK, ZIP, JPG, HTML dari uji
   live 2026-12-10) — boleh via dashboard, atau hapus saja proyek uji
   sekali pakai bila sudah tidak dipakai.
