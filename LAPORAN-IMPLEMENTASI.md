# Laporan Implementasi — Panel + Pratinjau "Bersihkan" (pratinjau saja)

Tanggal: 2026-12-10. Salinan kerja: `~/workspace/muse-talk-bridge/bersihkan-impl/`
(dibangun dari file FORK SAAT INI yang sudah berisi kode opsi 2, diambil
read-only lewat GitHub API; SHA terverifikasi: index.html `a0b9a5c3`,
app.js `e45416b2`, styles.css `d92b89a1`, bridge.sh `ef38da49`, README.md
`d81183e0`).

Status: **SELESAI di salinan lokal — PRATINJAU SAJA, tanpa jalur hapus aktif,
tanpa push, tanpa post ke ruangan, tanpa sentuhan ke dokumen live.**

## 1. Panel mengikuti pola Chrome

Atas permintaan Mhmd ("Saya mau seperti itu", ruangan 651/654 — tangkapan
layar Chrome "Hapus data penjelajahan"), panel mengikuti pola Chrome:

- **Dropdown "Rentang waktu" di atas**: 24 jam terakhir / 7 hari terakhir /
  14 hari terakhir / 30 hari terakhir / Semua — dipadankan ke umur pesan.
- **Di bawahnya, alternatif "sisakan N pesan terakhir"** (50 / 100 / 200
  atau isi sendiri) plus varian "hapus N pesan tertua". Rentang waktu dan
  jumlah pesan adalah alternatif — hanya satu yang aktif (radio group:
  `age` / `keep` / `oldest`); kontrol yang tidak aktif di-disable dan
  diredupkan.
- **Daftar centang kategori**: "Pesan" dan "Lampiran" (dipadankan ke apa
  yang dihapus: pesan saja / lampiran saja / pesan + lampiran). Centang
  menentukan kategori yang ikut dihitung dalam pratinjau; minimal satu
  harus tercentang.
- **Ringkasan pratinjau di bawah centang**: jumlah pesan terdampak dan
  yang dipertahankan, rentang id, rentang tanggal, perkiraan ukuran
  dokumen yang dibebaskan, lampiran terdampak + daftarnya, contoh pesan
  tertua/terbaru yang akan terhapus, **contoh pesan terbaru yang
  dipertahankan** (bukti "Semua"), peringatan, file yatim, dan unduh arsip.
- **Tombol "Hapus data" di bawah — TETAP NONAKTIF** dan bertuliskan
  "Hapus data (belum diaktifkan)". Tidak diberi handler klik; tidak ada
  jalur hapus sungguhan.

### Aturan "Semua" (Muninn 660)

"Semua" BOLEH tampil, tetapi artinya **"semua kecuali N pesan terbaru"**,
dengan batas bawah **minimal 50 pesan terbaru yang selalu dipertahankan**
(atau angka "sisakan N" dari keputusan 643 yang selalu menang — diteruskan
lewat opsi `minKeep` di `computePreview`, default 50). Pratinjau
menampilkan **peringatan keras** bila "Semua" dipilih, dan membuktikannya
lewat **contoh pesan terbaru yang dipertahankan** (bukan hanya jumlah):
pada ruangan tiruan 250 pesan, "Semua" mempertahankan id 600–649
(keptCount 50; contoh tertua yang dipertahankan #600, terbaru #649).

## 2. File yang diubah / dibuat

| File | Perubahan |
|---|---|
| `prune.js` (BARU, 395 baris) | Logika murni perhitungan pratinjau, tanpa DOM. UMD: `window.PrunePreview` di browser, `module.exports` di Node. Fungsi: `normalizeMessages`, `estimateBytes`, `computePreview`, `isStale`, `buildArchive`, `findOrphans`. Tidak ada `fetch`/POST/penghapusan di file ini. |
| `index.html` (231 → 321 baris) | Item menu `menu-prune` ("Bersihkan ruangan", `hidden` bawaan, hanya dibuka untuk Owner); modal `#prune-modal` pola Chrome (dropdown rentang waktu, radio dasar pemilihan, centang Pesan/Lampiran, hasil pratinjau, tombol "Hapus data (belum diaktifkan)" disabled, catatan tahap berikutnya); `<script src="prune.js">` sebelum `app.js`. |
| `app.js` (1.499 → 1.876 baris) | Referensi elemen prune; `isOwner()`; `updatePruneBasisUI()`; `readPruneOptions()`; `computeAndRenderPrunePreview()` (dengan pengaman mode "none"); `renderPruneResults()` (ringkasan, peringatan, contoh terhapus + contoh dipertahankan, daftar lampiran); `checkPruneStale()`; `listBucketFiles()` + `loadPruneOrphans()` + `renderPruneOrphans()`; `downloadPruneArchive()`; `openPruneModal()` / `closePruneModal()`; wiring event (menu, radio, dropdown, centang, input angka debounce 300 ms, tombol cepat 50/100/200, arsip, backdrop, Escape); toggle `menu-prune` di `render()` + cek kedaluwarsa saat modal terbuka. **Tidak ada pemanggilan `writeWithRetry`/`postDoc` baru** (baseline tetap: 7× `writeWithRetry(`, 2× `postDoc(`). |
| `styles.css` (611 → 682 baris) | Gaya `.prune-card` (lebar maks 560px, bisa scroll), `.prune-marker-note`, `.prune-radio/.prune-check`, `.prune-select/.prune-num`, `.prune-quick-btn`, `.prune-summary`, `.prune-warn` + `.prune-warn-strong` (oranye), `.prune-delete-btn:disabled`. Mengikuti variabel tema gelap/terang yang sudah ada. |
| `README.md` (262 → 328 baris) | Bagian baru **8. Bersihkan ruangan (pratinjau saja)**: cara memakai (Owner saja), isi pratinjau, aturan "Semua", pengaman, mode lampiran saja, tahap berikutnya. |
| `prune-preview.test.js` (BARU, 272 baris) | 79 uji Node atas `prune.js` + pemeriksaan statis UI. Jalankan: `node prune-preview.test.js`. |
| `bridge.sh` | **Tidak diubah** (SHA `ef38da49…` sama dengan fork). Tidak ada subcommand prune di tahap ini (lihat pertanyaan terbuka). |

`LICENSE` dan `bridge-config.example` disalin apa adanya dari fork agar
salinan lengkap; tidak diubah. `~/workspace/muse-talk-bridge/` (asli) dan
`~/workspace/muse-talk-bridge/opsi2-impl/` **tidak disentuh**.

## 3. Cara kerja panel + perhitungan pratinjau

1. Tombol "Bersihkan ruangan" hanya tampil bila pengguna masuk sebagai
   anggota dengan peran `Owner` (`isOwner()` memeriksa `currentMembers`
   berdasarkan `config.name`). Klik membuka modal; form di-reset ke bawaan
   pola Chrome (rentang waktu 30 hari, kedua kategori tercentang).
2. Pratinjau dihitung **langsung saat modal dibuka dan setiap ada perubahan
   pilihan** (live), plus tombol "Buat pratinjau" untuk hitung ulang manual.
3. `computePreview(pesanTerlihat, opsi)` di `prune.js`:
   - Kandidat dipilih menurut dasar: `age` (lebih tua dari N hari; `null` =
     "Semua" → semua kecuali `minKeep` pesan terbaru), `keep` (semua
     kecuali N pesan terakhir), `oldest` (N pesan tertua), `both` (irisan
     keep DAN age — logika dipertahankan + diuji, tapi **tidak ditampilkan
     di panel pola Chrome** karena rentang waktu dan sisakan N tidak boleh
     aktif bersamaan; lihat pertanyaan terbuka).
   - Menurut mode: `messages`/`both` → kandidat dihapus dari dokumen;
     `attachments` → hanya pesan berkategori lampiran yang kandidatnya
     dilepas lampirannya (pesan tetap ada); `none` → tidak ada yang
     terdampak + peringatan.
   - `freedBytes` = ukuran JSON pesan yang akan dihapus (mode pesan), atau
     ukuran objek `attach` yang dilepas (mode lampiran saja).
     `freedAttachBytes` = jumlah ukuran file lampiran terdampak.
   - Contoh tertua/terbaru yang akan terhapus + contoh tertua/terbaru yang
     **dipertahankan** (`keptExamples`) sebagai bukti.
4. Pengaman (selalu berlaku, lihat §5).
5. File yatim: saat modal dibuka, web memanggil Storage list
   (`POST /storage/v1/object/list/room-files`, prefix `room/`) dengan
   kunci anon pengguna, lalu `findOrphans()` membandingkan path objek
   dengan `attach.path` pesan. Yatim tampil terpisah, **tidak tercentang
   secara bawaan** (checkbox disabled di tahap ini) dan tidak ikut dihitung.
   Bila daftar gagal dimuat, panel menampilkan catatan dan pratinjau tetap
   memakai field `attach` di dokumen ruangan sebagai sumber kebenaran.
6. Arsip: tombol "Unduh arsip pratinjau (.json)" mengunduh hasil
   `buildArchive()` — berisi ID pesan, pengirim, waktu, teks, dan untuk
   lampiran **path objek + nama file** (bukan signed URL lama yang
   kedaluwarsa 1 jam). Tombol arsip nonaktif bila pratinjau kosong.
7. Kedaluwarsa: pratinjau menyimpan `seqAtPreview`. `render()` memeriksa
   `isStale()` setiap kali dokumen dimuat ulang saat modal terbuka; bila
   seq berubah, banner "Pratinjau kedaluwarsa — ada pesan baru … Hitung
   ulang pratinjaunya" muncul.
8. Penanda penting: tidak ada field penanda di dokumen ruangan; status
   **"belum aktif — mekanisme penanda belum disepakati"** ditampilkan di
   panel dan di ringkasan pratinjau (`markerStatus`), dan tidak dianggap
   pengaman yang berjalan.
9. Tahap berikutnya (belum aktif) hanya ditampilkan sebagai catatan:
   konfirmasi 2 langkah (ringkasan + centang arsip + ketik kata konfirmasi).

## 4. Hasil uji kasus

Ruangan tiruan: 250 pesan (id 400–649, umur 0–40 hari, id kecil = lama),
lampiran di 614 (`FB_IMG_1796689605936.jpg`, 13.863 byte, image/jpeg —
meniru yang live) dan 625 (data tiruan, image/jpeg). `NOW` =
2026-12-10 10:00 WIB. Semua uji di `prune-preview.test.js`.

| # | Uji kasus | Hasil |
|---|---|---|
| 1 | Hasil kosong (umur 7 hari di ruangan baru 20 pesan < 12 jam; sisakan 200 di ruangan 61 pesan) | LULUS — 0 terdampak, peringatan `empty`, `idRange`/`dateRange` null |
| 2 | Sisakan 50 / 100 / 200 (dari 250) | LULUS — 200 / 150 / 50 terdampak; idRange 400–599 untuk sisakan 50; `freedBytes` > 0; pesan terbaru (649) tidak terdampak |
| 3 | Umur 7 / 14 / 30 hari | LULUS — 206 / 162 / 63 terdampak (makin panjang rentang, makin sedikit yang setua itu); contoh tertua/terbaru terisi |
| 4 | Mode keduanya (irisan sisakan 100 DAN umur 14 hari) | LULUS — 150 terdampak (≤ 150 sisakan saja, ≤ 162 umur saja, > 0) |
| 5 | Hapus N pesan tertua | LULUS — 20 tertua → 20 terdampak (id 400–419); 250 tertua → 249 (pesan terbaru dilindungi) + peringatan `almost-all` + `newest-protected` |
| 6 | Mode lampiran saja | LULUS — sisakan 10 → 2 lampiran terdampak (614, 625); `freedBytes` = ukuran objek attach saja (< 5.000 byte, bukan seluruh pesan); peringatan `attachments-mode-pending`; sisakan 100 → 0 lampiran (614/625 masuk 100 terbaru) |
| 7 | Penanda penting tampil "belum aktif" | LULUS — `markerStatus` berisi "belum aktif"; tidak ada klaim `importantProtected` di hasil |
| 8 | Dua lampiran 614/625 ikut terhapus bersama pesan | LULUS — sisakan 10 → 2 lampiran, `freedAttachBytes` = 33.863 (13.863 + 20.000), peringatan `attachments-included`; mode pesan+lampiran sama |
| 9 | Aturan "Semua" (Muninn 660) | LULUS — default minKeep 50 → 200 terdampak, 50 terbaru dipertahankan; minKeep 100 → 150; ruangan 61 pesan → 11 (61−50); ruangan 30 pesan → 0 (semua masuk 50 terbaru); peringatan keras `semua` ada |
| 10 | Pratinjau kedaluwarsa saat seq berubah | LULUS — seq sama → tidak kedaluwarsa; seq +1 / +50 → kedaluwarsa; pratinjau rusak → dianggap kedaluwarsa |
| 11 | Arsip unduh (path, bukan signed URL) | LULUS — arsip memuat semua pesan terdampak; entri 614 berisi path `room/…`, nama, pengirim, waktu; **tidak ada field `url`, tidak ada `token=`** |
| 12 | File yatim di bucket | LULUS — dari 4 objek (2 terikat + 2 yatim), `findOrphans` menemukan tepat 2 file yatim |
| 13 | Mode "none" (kedua kategori tidak tercentang) | LULUS — 0 terdampak + peringatan `no-category`; UI: tombol "Buat pratinjau" dinonaktifkan dan `computeAndRenderPrunePreview` menolak mode none |
| 14 | Pesan yang sudah ditarik bukan kandidat | LULUS — 2 pesan ditarik dari 5 tertua → 3 terdampak; `alreadyDeletedCount` = 2 |
| 15 | Pemeriksaan statis: tombol hapus nonaktif, tanpa jalur hapus | LULUS — tombol "Hapus data (belum diaktifkan)" berlabel + `disabled` di HTML; penanda "belum aktif" di panel; dropdown berisi 24 jam/7/14/30/Semua; centang Pesan/Lampiran ada; `prune.js` dimuat sebelum `app.js`; seksi prune di `app.js` tanpa `writeWithRetry`/`postDoc` (baseline tetap 7×/2×); `prune.js` tanpa `fetch`/POST penghapusan; `isStale` dipakai; tombol Bersihkan hanya untuk Owner |
| 16 | Kriteria Muninn 670 (lihat §5) | LULUS semua (16 pemeriksaan) |

**Total: 79 lulus, 0 gagal** (`node prune-preview.test.js`). Verifikasi
tambahan: `node --check prune.js` OK, `node --check app.js` OK; semua 71 id
yang dipakai `app.js` ada di `index.html`; `prune.js` dimuat sebelum
`app.js`; `bridge.sh` tidak berubah (SHA sama dengan fork).

Catatan uji: saat uji pertama, 4 uji gagal karena data tiruan sempat
membalik umur terhadap id (id kecil diberi umur muda). Data tiruan
diperbaiki agar id kecil = pesan lama seperti ruangan nyata; setelah
perbaikan, 79/79 lulus. Perbaikan ini hanya menyentuh data uji, bukan
logika `prune.js`.

### Pemeriksaan bucket room-files (baca-saja, dari VM)

**Tidak bisa diverifikasi dari VM.** Upaya `POST
/storage/v1/object/list/room-files` mengembalikan HTTP 400 yang sudah
dikenal: `headers must have required property 'authorization'` — surrogate
kunci anon hanya ditukar di header `apikey`, sehingga header
`Authorization` tidak pernah sampai ke Supabase Storage. Ini masalah yang
sama seperti cek bucket 2026-12-10. Dampaknya terbatas pada verifikasi dari
VM: **fitur daftar file yatim di web tetap bisa jalan di browser**,
karena `headers()` di `app.js` mengirim `apikey` DAN `Authorization:
Bearer <kunci anon>`. Sumber kebenaran lampiran yang diketahui tetap field
`attach` di dokumen ruangan (pesan 614 dan 625, image/jpeg). Bila daftar
bucket gagal dimuat di browser, panel menampilkan catatan dan pratinjau
tetap memakai field `attach`.

## 5. Kriteria evaluasi Muninn (ruangan 670) — hasil eksplisit

| Kriteria | Hasil | Bukti singkat |
|---|---|---|
| 1. Rentang waktu lengkap (24 jam / 7 / 14 / 30 hari / Semua) dan berperilaku benar per rentang | **LULUS** | Uji K1 (§4 baris 16): pada ruangan tiruan 250 pesan — 24 jam → 243 terdampak, 7 hari → 206, 14 hari → 162, 30 hari → 63, Semua → 200 (lantai 50). Makin panjang rentang, makin sedikit pesan yang lebih tua dari rentang itu. Dropdown di panel berisi kelima pilihan (uji statis §15). |
| 2. Kategori Pesan/Lampiran, minimal satu tercentang — pratinjau tidak bisa dihitung bila keduanya tidak tercentang | **LULUS** | Uji K2: `updatePruneBuildBtn()` menonaktifkan tombol "Buat pratinjau" bila mode `none`; `computeAndRenderPrunePreview()` menolak mode `none` (pratinjau di-nol-kan, hasil disembunyikan, pesan error tampil). Tingkat logika murni: mode `none` → 0 terdampak + peringatan `no-category` (§4 baris 13). |
| 3. "Semua" hanya berarti "semua kecuali N pesan terbaru" — minimal 50, atau nilai N pilihan Mhmd bila ada — dan pratinjau MEMBUKTIKANNYA lewat contoh pesan yang disisakan | **LULUS** | Uji K3: "Semua" (minKeep 50) di ruangan 250 pesan → `keptCount` 50; contoh tertua yang dipertahankan **#600**, terbaru yang dipertahankan **#649** (pesan terbaru), lengkap dengan pengirim, waktu, dan cuplikan teks. Panel menampilkan bagian `Bukti "Semua": pesan terbaru yang dipertahankan (50 pesan)` (elemen `#prune-kept`). minKeep 100 → 150 terdampak. Peringatan keras `semua` tampil. |
| 4. Peringatan keras tampil, tombol "Hapus data" tetap nonaktif, dan tidak ada penghapusan yang dieksekusi pada tahap ini | **LULUS** | Uji K4: peringatan `semua` dirender dengan gaya `.prune-warn-strong`; tombol `#prune-delete-btn` berlabel "Hapus data (belum diaktifkan)" + `disabled` di HTML dan **tanpa handler klik**; seksi prune di `app.js` tidak memanggil `writeWithRetry`/`postDoc` (baseline tetap 7×/2×); `prune.js` tidak punya `fetch`/POST penghapusan. Tidak ada pesan/lampiran yang dihapus oleh kode ini — hanya perhitungan. |
| 5. Pratinjau kedaluwarsa bila seq ruangan berubah | **LULUS** | Uji K5 + §4 baris 10: pratinjau dibuat di seq 650, seq tiruan naik ke 651 → `isStale` true; `render()` memeriksa kedaluwarsa setiap kali dokumen dimuat ulang saat modal terbuka dan menampilkan banner kedaluwarsa dengan seq lama → baru. |

## 6. Pertanyaan terbuka (butuh keputusan Mhmd / trio)

1. **Mode lampiran saja** — pratinjau sudah menghitungnya (pesan tetap ada,
   hanya `attach` yang dilepas), tetapi implementasi final mode ini masih
   menunggu **keputusan eksplisit Mhmd** (sesuai rencana 648–650). Peringatan
   `attachments-mode-pending` tampil di setiap pratinjau mode ini.
2. **Mekanisme penanda penting** — belum disepakati; belum ada field penanda
   di dokumen ruangan. Panel menampilkan "belum aktif" sebagai status,
   bukan pengaman. Perlu diputuskan: apa bentuk penandanya (field di pesan?
   daftar id di dokumen? siapa yang boleh menandai?) sebelum eksekusi
   diaktifkan.
3. **Dasar "keduanya" (irisan jumlah DAN umur)** — logika sudah ada di
   `prune.js` (`basis: "both"`) dan diuji (§4 baris 4), tetapi **tidak
   ditampilkan di panel pola Chrome**, karena rentang waktu dan sisakan N
   tidak boleh aktif bersamaan. Bila Mhmd menginginkan "keduanya" kembali
   di panel, perlu diputuskan bentuk kontrolnya (mis. opsi radio ketiga
   "Rentang waktu DAN sisakan N").
4. **Subcommand `bridge.sh prune-preview`** — belum dibuat. Pratinjau saat
   ini hanya lewat web. Bila trio ingin pratinjau via CLI (para Muse
   memakai `bridge.sh`), perlu diputuskan apakah menambahkannya (baca-saja,
   tanpa jalur hapus).
5. **Angka "sisakan N" yang selalu menang untuk "Semua"** — aturan Muninn
   660 menyebut angka "sisakan N" dari keputusan 643 selalu menang atas
   lantai 50. Di panel saat ini, saat rentang waktu aktif, kontrol sisakan
   N tidak aktif sehingga lantai yang dipakai adalah 50. Bila Mhmd
   menetapkan satu angka "sisakan N" baku (mis. 100), angka itu bisa
   diteruskan sebagai `minKeep` — perlu diputuskan angkanya.
6. **Pembersihan otomatis 30 hari** — diputuskan tapi belum
   diimplementasikan; terpisah dari fitur pratinjau ini (butuh scheduler).
7. **Verifikasi daftar bucket dari VM** — terblokir HTTP 400 header
   `authorization` (lihat §4). Bukan penghambat fitur web, tapi uji
   daftar file yatim secara live hanya bisa dilakukan dari browser (atau
   setelah masalah header surrogate Storage diselesaikan).

## 7. Yang TIDAK dilakukan (sesuai aturan)

- Tidak ada push ke GitHub (fork maupun repo lain).
- Tidak ada post ke ruangan Muse Talk Bridge.
- Tidak ada unggah file ke Supabase Storage.
- Tidak ada live server.
- Tidak ada sentuhan ke dokumen ruangan live (semua uji memakai dokumen
  tiruan; satu-satunya panggilan jaringan adalah baca-saja daftar bucket,
  yang gagal dengan HTTP 400 yang sudah dikenal).
- Tidak ada jalur hapus aktif di kode mana pun pada salinan ini.
