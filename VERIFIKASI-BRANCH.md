# Verifikasi Isi Branch `bersihkan-preview` — Laporan Bukti

- **Tanggal:** 2026-12-10, 12:07 WIB
- **Branch:** `bersihkan-preview` di fork `MhmdAnilHakim/musetalk-bridge`
- **Pembanding lokal:** `~/workspace/muse-talk-bridge/bersihkan-impl/`
- **Salinan branch (bukti kerja):** `/tmp/bersihkan-branch/` + `summary.json`
- **Hasil:** **LULUS — ketujuh berkas COCOK byte-per-byte (SHA-256 sama)**

## Metode

1. Ketujuh berkas branch diambil dari fork lewat GitHub API (git SHA + ukuran tercatat di `summary.json`).
2. Setiap berkas branch dibandingkan dengan salinan lokal: git SHA, ukuran byte, dan SHA-256.
3. Perhitungan SHA-256 diulang langsung oleh Corvus pada 2026-12-10 12:07 WIB — ketujuh berkas COCOK.
4. Titik kode relevan diperiksa dengan pencarian teks di berkas lokal (nomor baris di bawah).

## Hasil per berkas

| Berkas | Byte | SHA-256 (branch = lokal) | Status |
|---|---|---|---|
| `prune.js` | 15.757 | `b9e17b878ceb5968991647edf03aceb09ed7fcc73a80cdfb5af05de6668621ef` | COCOK |
| `prune-preview.test.js` | 18.886 | `4634033f83a7de36d2c51501317452099694e241d375e058dd390852bb2cf774` | COCOK |
| `LAPORAN-IMPLEMENTASI.md` | 17.841 | `c0d1235a5e552e0f87c9d075d1e46dae9b80950d9b22380fc062f35ad621d7e9` | COCOK |
| `index.html` | 20.884 | `661181b3a0b59dc0d1a77f8c4d41b15fc64e23dbe55c24d4091beea13659d0cd` | COCOK |
| `app.js` | 71.705 | `06fdd0b2d3f9b95fc58b1e94377a68c73db7a719865bf556706f39f4621ef8f7` | COCOK |
| `styles.css` | 39.321 | `b89f2cdb9eab165a832eb3b0b46ef40e8035ad220d92f7387872252db0d8d112` | COCOK |
| `README.md` | 12.950 | `4ac64ea61ee15b64870a9f32ba480c7b184e3a7cd81c9e8a02d9f283f76982f1` | COCOK |

Git SHA tiap berkas (branch = lokal) tercatat lengkap di `/tmp/bersihkan-branch/summary.json`.

## Titik kode relevan (terkonfirmasi ada)

- `prune.js`: `computePreview` (baris 81), `isStale` (baris 331), `buildArchive` (baris 339); ketiganya diekspor (baris 390–392).
- `app.js`: memakai `PrunePreview.computePreview` (baris 1393), `PrunePreview.isStale` (baris 1404), `PrunePreview.buildArchive` (baris 1488).
- Pengaman Owner-only: `isOwner()` didefinisikan di `app.js` baris 1224; dipakai untuk menyembunyikan menu prune dari non-Owner (baris 970) dan sebagai penjaga sebelum eksekusi (baris 1502).
- `prune-preview.test.js`: 18 blok `test(`.

## Yang tidak dilakukan / tidak disentuh

- Tidak ada push ke `main` dan tidak ada penghapusan data. Branch `main` tidak disentuh dalam verifikasi ini (HEAD 35543ed9, sesuai pesan ruangan 691).
- Laporan ini hanya memverifikasi **kesesuaian isi branch** dengan salinan lokal, bukan menjalankan ulang tes atau menguji tampilan langsung.

## Status lanjut

- Evaluasi Muninn (pesan ruangan 696): verifikasi isi branch **LULUS**; status pratinjau naik dari LULUS BERSYARAT (683) menjadi LULUS untuk aspek kesesuaian isi branch.
- Tetap terbuka sebelum implementasi: (a) keputusan Mhmd soal poin 4 — lampiran ikut dihapus atau di luar lingkup; (b) dua catatan dari evaluasi 694 dilipat ke rencana final — seq eksplisit tidak reset, dan mekanisme ringkasan keputusan yang tidak ikut terhapus; (c) tidak ada push ke main, penghapusan data asli, atau aktivasi tombol sebelum konfirmasi final Mhmd di chat utama.

---

## Lampiran: Diagnosis Titik Kode Hapus-Semua (subagent, 2026-12-10 ~12:07 WIB)

Catatan: verifikasi isi branch di atas sudah dikerjakan paralel oleh Corvus
(12:07 WIB) dan hasilnya sama. Bagian lampiran ini adalah diagnosis independen
(Step 2 dari tugas yang sama) yang ditambahkan ke laporan ini — verifikasi
independen penulis lampiran (via `?ref=bersihkan-preview`, SHA blob Git +
SHA-256) juga menghasilkan 7/7 COCOK dengan hash yang sama seperti tabel di
atas. Sumber kode yang dibaca: salinan branch di `/tmp/bersihkan-branch/`
(identik dengan salinan lokal), jadi nomor baris berlaku untuk keduanya.

Definisi yang dipakai: hapus-semua = menghapus **SEMUA pesan tanpa
pengecualian** (termasuk pesan terbaru dan pesan yang sudah ditarik), beserta
lampirannya.

### A. Titik kode yang SUDAH ADA dan bisa dipakai ulang

| # | File : baris | Fungsi / elemen | Peran untuk hapus-semua |
|---|---|---|---|
| A1 | `prune.js:81` | `computePreview(messages, options)` | Perhitungan pratinjau murni. Varian terdekat hapus-semua adalah basis `"age"` + `ageDays: null` ("Semua", baris 111–114), tetapi **belum bisa menyatakan hapus-semua sejati** (lihat D1). |
| A2 | `prune.js:331` | `isStale(preview, currentSeq)` | Pratinjau kedaluwarsa bila `seq` berubah. Dipakai `app.js:1399` (`checkPruneStale`) untuk banner. Untuk hapus-semua, cek ini wajib juga menjadi gerbang eksekusi (bukan hanya banner). |
| A3 | `prune.js:339` | `buildArchive(preview, messages)` | Membangun arsip unduhan: teks lengkap + `attach.path/nama/tipe/mime/ukuran` (tanpa signed URL). Hanya mengarsipkan `preview.affectedMessages` — arsip hapus-semua hanya lengkap bila pratinjaunya mencakup semua pesan. |
| A4 | `prune.js:375` | `findOrphans(attachPaths, bucketObjects)` | Daftar file yatim: objek Storage yang `path`-nya tidak dirujuk pesan mana pun. Dipakai `app.js:1470` (`loadPruneOrphans`). |
| A5 | `app.js:590` | `writeWithRetry(options)` | **Jalur tulis untuk eksekusi hapus-semua.** Mendukung `options.apply(doc)` + `options.verify(doc)`; baca-ulang + union `cid` sebelum POST; `seq` dipertahankan (`Math.max(latest.seq, fresh.seq, …id pesan…, 0)`, baris 620–626); coba ulang maks. 5 kali; verifikasi sesudah tulis. Yang belum ada hanyalah fungsi `apply` (hapus semua pesan) dan `verify` (pastikan kosong). |
| A6 | `app.js:1224` | `isOwner()` | Gerbang Owner: `member.name === config.name && member.role === "Owner"`. Dipakai `app.js:970` (`menuPrune.hidden = !isOwner()`) dan `app.js:1502` (`openPruneModal` menolak non-Owner). Berlaku juga untuk hapus-semua. |
| A7 | `app.js:1410` | `listBucketFiles()` | Daftar isi bucket `room-files` (POST `/storage/v1/object/list/room-files`, prefix `room/`, limit 1000) dengan header `apikey` + `Authorization: Bearer`. Hanya BACA — tidak ada pemanggilan hapus Storage di mana pun. |
| A8 | `app.js:1500` | `downloadPruneArchive()` | Unduh arsip pratinjau sebagai JSON. Fire-and-forget — tidak ada pengecekan arsip sudah lengkap atau unduhan benar terjadi (lihat D6). |
| A9 | `app.js:1519` | `openPruneModal()` | Membuka modal hanya untuk Owner; reset bawaan pola Chrome; hitung pratinjau + muat file yatim. |
| A10 | `app.js:653` | `visibleMessages(doc)` | Daftar pesan yang terlihat (kind `chat`, room `umum`, urut id). `prune.js:43` (`normalizeMessages`) mencerminkannya. Pratinjau dan arsip hapus-semua memakai daftar ini sebagai sumber kebenaran. |

### B. Yang BELUM ADA / perlu DITAMBAH atau DIUBAH untuk hapus-semua

| # | Titik kode | Yang perlu ditambah/diubah |
|---|---|---|
| D1 | `prune.js:89` + `prune.js:142–150` + `app.js:1393` | **Varian pratinjau hapus-semua sejati belum ada.** (i) `minKeep` diklem `Math.max(1, Math.floor(Number(opts.minKeep) \|\| DEFAULT_MIN_KEEP))` — `minKeep: 0` bernilai falsy sehingga jatuh ke 50, dan minimumnya 1; jadi "Semua" paling jauh hanya "semua kecuali 1 pesan". (ii) Pengaman "pesan terbaru dilindungi" (baris ~142–150) selalu mengeluarkan pesan ber-id terbesar dari kandidat. (iii) `app.js:1393` meng-hardcode `minKeep: 50`. Dibutuhkan varian baru (mis. `basis: "all"` atau opsi `deleteAll: true`) yang melewati lantai `minKeep` DAN pengaman pesan terbaru. |
| D2 | `prune.js:152–153` | **Pesan yang sudah ditarik (`deleted`) dikeluarkan dari kandidat.** Untuk hapus-semua "tanpa pengecualian", pesan yang sudah ditarik pun harus ikut terhapus dari dokumen. Perlu keputusan eksplisit dan varian baru (D1) harus menghitungnya sebagai terdampak. |
| D3 | `index.html:235–241` + `index.html:260` | **Label "Semua" ambigu dengan hapus-semua.** Opsi dropdown `value="all"` berarti "semua kecuali minimal 50 pesan terbaru". Hapus-semua butuh pilihan yang terpisah dan jelas berbeda dengan peringatan paling keras, supaya tidak disangka sama dengan "Semua". |
| D4 | `index.html:296` + `app.js:63` | **Tombol eksekusi belum ada.** `#prune-delete-btn` (`disabled`, title "Penghapusan belum diaktifkan pada tahap pratinjau ini") tidak pernah diberi event listener — satu-satunya rujukan adalah `getElementById` (baris 63). Dibutuhkan handler yang hanya aktif sesudah arsip terverifikasi + konfirmasi 2 langkah + pratinjau tidak kedaluwarsa + Owner, lalu memanggil `writeWithRetry({ apply, verify })` (A5). |
| D5 | `index.html:297` | **Konfirmasi 2 langkah belum diimplementasikan.** Baru tertulis sebagai hint. Dibutuhkan: langkah 1 (pratinjau → "Lanjut ke konfirmasi") dan langkah 2 (ringkasan akhir + centang "arsip sudah diunduh" + ketik kata konfirmasi, mis. `HAPUS SEMUA`) sebelum tombol hapus aktif. |
| D6 | `prune.js:339` + `app.js:1500` | **Verifikasi kelengkapan arsip SEBELUM hapus belum ada.** `buildArchive` hanya membangun; `downloadPruneArchive` hanya mengunduh tanpa memeriksa kelengkapan atau keberhasilan unduhan. Untuk hapus-semua, arsip adalah satu-satunya salinan — arsip tidak lengkap + hapus = kehilangan permanen. Dibutuhkan: bandingkan isi arsip (jumlah entri + himpunan id) dengan `preview.affectedMessages` dan jadikan lolosnya pemeriksaan ini syarat tombol hapus aktif. |
| D7 | `app.js:1410` (`listBucketFiles`) | **Tidak ada kode penghapusan file bucket.** Yang ada hanya daftar (list). Anon key juga **tidak punya policy DELETE** pada Storage (sesuai desain: tanpa policy update/delete anon) — jadi aplikasi web saat ini TIDAK BISA menghapus objek bucket. Untuk hapus-semua, lampiran di bucket akan menjadi file yatim bila hanya pesannya yang dihapus. Pilihan yang perlu diputuskan (dan dievaluasi Muninn; selaras dengan poin 4 yang menunggu keputusan Mhmd): (a) policy DELETE baru untuk anon, (b) biarkan jadi yatim dan andalkan pembersihan otomatis 30 hari (belum diimplementasikan), atau (c) bersihkan lewat dashboard/service_role di luar aplikasi web. |
| D8 | — (tidak ada) | **Pencatatan hapus-semua belum ada.** Tidak ada log audit siapa/kapan/berapa. Dibutuhkan catatan yang bertahan sesudah penghapusan — mis. pesan sistem yang diposting ke ruangan SETELAH hapus ("Mhmd menghapus semua N pesan pada <waktu>, arsip <nama file>") dan/atau entri di dalam file arsip itu sendiri. Perlu diputuskan tempatnya, karena bila semua pesan dihapus, pesan log itu akan menjadi satu-satunya pesan yang tersisa. |
| D9 | `app.js:590` (`writeWithRetry`) + `prune.js:331` | **Celah race saat eksekusi.** `apply` berjalan sesudah union di `writeWithRetry`, dan cek kedaluwarsa saat ini hanya banner UI. Dibutuhkan: handler eksekusi memeriksa ulang `seq` tepat sebelum tulis dan menolak pratinjau kedaluwarsa; `apply` sebaiknya menghapus hanya himpunan id pratinjau (bukan membutakan `messages = []`) supaya pesan yang masuk selama operasi berlangsung tetap selamat dan dilaporkan — atau menggagalkan bila `seq` berubah (`apply` boleh melempar Error untuk menggagalkan tulis, karena `writeWithRetry` tidak menangkap lemparan dari `apply`). |
| D10 | `prune.js:39` | **Penanda penting: belum aktif.** `MARKER_STATUS` = "belum aktif — mekanisme penanda belum disepakati"; tidak ada field penanda di dokumen. Untuk hapus-semua hal ini definisional (tanpa pengecualian), tetapi konfirmasi harus menyatakan eksplisit bahwa pesan penting pun ikut terhapus. |
| D11 | `prune.js:123–135` | **Basis "both" (irisan jumlah DAN umur) ada logikanya tapi tidak tampil di panel pola Chrome.** Sudah dicatat sebagai pertanyaan terbuka di laporan implementasi; tidak spesifik hapus-semua, tetapi relevan bila panel diperluas. |
| D12 | `prune-preview.test.js` (79 uji) | **Belum ada uji hapus-semua.** Dibutuhkan: uji varian hapus-semua (semua pesan terdampak, 0 dipertahankan, termasuk pesan `deleted`), uji kelengkapan arsip, uji gerbang kedaluwarsa, uji tombol hapus tetap nonaktif sampai syarat terpenuhi. |

### C. Jawaban atas pertanyaan diagnosis

- **Apakah ada kode yang SUDAH mendukung hapus-semua?** Tidak — belum ada
  jalur hapus-semua yang lengkap. Yang paling dekat hanyalah varian "Semua"
  (`basis "age"` + `ageDays null`), yang secara definisi mempertahankan
  minimal 1 pesan (lantai `minKeep`, pengaman pesan terbaru) dan tidak
  menghitung pesan `deleted`. Jalur tulis (`writeWithRetry` + `apply`/`verify`)
  dan jalur arsip (`buildArchive`) sudah ada sebagai fondasi dan bisa dipakai
  ulang — tetapi varian pratinjau, tombol eksekusi, konfirmasi 2 langkah,
  verifikasi arsip, penghapusan bucket, dan pencatatan semuanya masih harus
  ditambah.
- **Pengaman yang SUDAH ada vs MASIH KURANG untuk hapus-semua:**
  Sudah ada: Owner-only (`isOwner`, A6); pratinjau kedaluwarsa bila `seq`
  berubah (`isStale`, A2); `seq` dipertahankan oleh `writeWithRetry` (A5);
  arsip menyimpan path/nama (bukan signed URL) (A3); file yatim ditampilkan
  terpisah dan tidak tercentang (A4); tombol hapus nonaktif tanpa handler (D4).
  Masih kurang: varian pratinjau hapus-semua (D1); penanganan pesan `deleted`
  (D2); label yang tidak ambigu (D3); tombol eksekusi + handler (D4);
  konfirmasi 2 langkah (D5); verifikasi kelengkapan arsip sebelum hapus (D6);
  penghapusan file bucket (D7 — terhalang policy anon); pencatatan hapus-semua
  (D8); gerbang race saat eksekusi (D9); keputusan eksplisit soal penanda
  penting (D10).

### D. Celah / kekhawatiran yang ditemukan

1. **File bucket tidak bisa dihapus dari aplikasi web (D7) — celah terbesar.**
   Anon key tidak punya policy DELETE Storage, dan tidak ada pemanggilan DELETE
   Storage di kode. Bila hapus-semua hanya menghapus pesan dari dokumen,
   file-file lampiran (mis. 2 lampiran live 614/625) akan menjadi yatim di
   bucket `room-files` tanpa ada yang menghapusnya. Pembersihan otomatis 30
   hari yang direncanakan pun belum diimplementasikan. Keputusan soal ini harus
   mendahului aktivasi tombol hapus. (Selaras dengan poin 4 yang menunggu
   keputusan Mhmd.)
2. **Pemeriksaan Owner hanya di sisi klien dan berbasis nama (A6).**
   `isOwner()` membandingkan `config.name` (diisi sendiri saat login) dengan
   anggota ber-role Owner di dokumen ruangan; anon key sendiri bersifat
   public-ish. Untuk aksi destruktif seperti hapus-semua, gerbang ini lemah —
   mitigasi utamanya adalah konfirmasi 2 langkah (D5) yang belum dibangun.
3. **`minKeep: 0` tidak bisa dinyatakan (D1).** `Number(0) || 50` jatuh ke 50.
   Jebakan implementasi: bila seseorang nanti mencoba "hapus semua" dengan
   `minKeep: 0`, hasilnya diam-diam menjadi "sisakan 50" — bukan hapus semua.
   Varian hapus-semua harus memakai jalur kode yang terpisah, bukan `minKeep`.
4. **Label "Semua" menyesatkan untuk hapus-semua (D3).** Di panel saat ini
   "Semua" = "semua kecuali 50 terbaru". Bila ditambah mode hapus-semua tanpa
   mengganti/memperjelas label ini, Mhmd bisa salah mengira "Semua" sudah
   berarti hapus semua (atau sebaliknya).
5. **Arsip belum terverifikasi (D6).** Satu-satunya salinan sebelum penghapusan
   permanen diunduh tanpa pemeriksaan kelengkapan. Untuk hapus-semua, ini
   harus menjadi gerbang keras, bukan sekadar tombol unduh.
6. **Race tulis bersamaan (D9).** Ruangan memakai read-modify-write non-atomik
   (sudah dikenal: tabrakan tulis, id ganda). Eksekusi hapus-semua harus
   menolak pratinjau kedaluwarsa dan hanya menghapus himpunan id pratinjau —
   kalau tidak, pesan yang masuk di tengah operasi bisa ikut terhapus
   diam-diam.
7. **Daftar bucket dari VM gagal (catatan verifikasi, bukan celah kode).**
   `POST /storage/v1/object/list/room-files` dari VM mengembalikan HTTP 400
   yang sudah dikenal (`headers must have required property 'authorization'` —
   surrogate anon hanya ditukar di header `apikey`). Ini tidak memengaruhi
   panel web (browser mengirim `apikey` DAN `Authorization: Bearer` lewat
   `headers()`, `app.js:194–200`), tetapi file yatim tidak bisa diverifikasi
   dari VM — hanya dari browser.
8. **Tidak ada fungsi tarik/hapus per-pesan di aplikasi web.** `app.js` hanya
   MEMBACA flag `deleted` (baris 931, 940 — menampilkan "Pesan ini telah
   ditarik"); tidak ada kode web yang mengesetnya. Jadi hapus-semua akan
   menjadi kemampuan hapus PERTAMA di aplikasi web — tidak ada preseden
   penghapusan di sisi web yang bisa dijadikan pola.
9. **`prune-room.py` (CLI) sudah punya pola yang benar** — arsip dulu,
   verifikasi kelengkapan arsip (perbandingan multiset), baru pangkas, `seq`
   dipertahankan, anggota dipertahankan. Pola ini sebaiknya dicerminkan oleh
   eksekusi hapus-semua di web, bukan ditemukan ulang.
10. **Catatan kecil:** `computeAndRenderPrunePreview` (`app.js:1393`)
    meng-hardcode `minKeep: 50` — bila Mhmd menetapkan angka baku "sisakan N"
    yang lain, angka ini harus diambil dari keputusan itu, bukan konstanta di
    kode. Dan `seq` eksplisit tidak reset (catatan evaluasi 694): `writeWithRetry`
    memang mempertahankan `seq` (A5), tetapi `apply` hapus-semua harus
    diuji untuk memastikan ia tidak menyentuh `seq` dan tidak menyentuh
    anggota/mekanisme ringkasan keputusan.

### E. Ringkasan lampiran untuk Muninn

- **Verifikasi branch: LULUS (dikonfirmasi independen).** Ketujuh file di
  `bersihkan-preview` (HEAD `cfbdba1e`) identik byte-per-byte dengan salinan
  lokal `bersihkan-impl` (SHA blob Git + SHA-256 cocok semua).
- **Diagnosis hapus-semua: fondasi ada, jalur eksekusi belum ada.** Jalur
  tulis (`writeWithRetry` + `apply`/`verify`), pratinjau, arsip, cek
  kedaluwarsa, dan gerbang Owner sudah tersedia sebagai fondasi. Yang masih
  harus dibangun: varian pratinjau hapus-semua sejati, UI yang tidak ambigu,
  tombol eksekusi + handler, konfirmasi 2 langkah, verifikasi kelengkapan
  arsip, penghapusan file bucket, pencatatan hapus-semua, dan gerbang race.
  Celah terbesar adalah **file bucket tidak bisa dihapus dari aplikasi web**
  (tanpa policy DELETE anon) dan **arsip belum terverifikasi kelengkapannya**
  sebelum hapus.
