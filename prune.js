// Bersihkan ruangan — perhitungan pratinjau (fungsi murni, tanpa DOM).
//
// Dipakai oleh app.js (browser, lewat window.PrunePreview) dan oleh
// prune-preview.test.js (Node, lewat require). Tidak ada kode di sini yang
// menghapus apa pun: semua fungsi hanya MENGHITUNG / MEMVERIFIKASI /
// MEMBANGUN DATA untuk jalur hapus. Eksekusi hapus sendiri (tulis dokumen)
// ada di app.js, bukan di sini.
//
// Pola panel mengikuti Chrome "Hapus data penjelajahan" (keputusan Mhmd,
// ruangan 651/654): dropdown "Rentang waktu" di atas, daftar centang
// kategori ("Pesan", "Lampiran") di bawahnya, ringkasan pratinjau di bawah
// centang, tombol "Hapus data" di bawah — tetap nonaktif.
//
// Aturan "Semua" (Muninn 660): pilihan rentang waktu "Semua" BOLEH tampil,
// tetapi artinya "semua kecuali N pesan terbaru", dengan batas bawah minimal
// 50 pesan terbaru yang selalu dipertahankan (atau angka "sisakan N" dari
// keputusan 643 yang selalu menang — diteruskan lewat opsi minKeep).
// Pratinjau wajib menampilkan peringatan keras bila "Semua" dipilih.
//
// Mode "Hapus semua tanpa pengecualian" (basis "all", keputusan Mhmd
// 2026-12-10: poin 4 + 3a + 3b + 6 + 9): basis TERPISAH dari "Semua".
// Basis "all" TIDAK lewat jalur minKeep (hindari jebakan minKeep:0 yang
// diam-diam menjadi 50), TIDAK melindungi pesan terbaru, dan MENGHITUNG
// pesan yang sudah ditarik sebagai terdampak. Keputusan cakupan:
//  - 3a: pesan berstatus deleted IKUT terhapus.
//  - 3b: pesan penting IKUT terhapus; konfirmasi wajib menyatakan ini
//    eksplisit (tidak ada field penanda di dokumen — penanda "belum aktif").
//  - 6: lampiran dibersihkan MANUAL via dashboard sesudah hapus-semua
//    (keputusan Mhmd 2026-12-10 14:19 WIB). Dulu direncanakan lewat RPC
//    purge (fungsi server terbatas) — DICABUT karena TIDAK BISA bekerja:
//    Supabase memblokir DELETE langsung dari storage.objects via SQL
//    (error 42501), bahkan via fungsi SECURITY DEFINER sebagai postgres.
//    Terbukti uji live ruangan uji 2026-12-10 (326/326 pesan terhapus,
//    0/4 lampiran terpurge). Pratinjau tetap menampilkan daftar lampiran
//    agar Owner tahu file apa yang harus dibersihkan manual.
//  - 9: catatan purge tinggal di ruangan sebagai pesan ringkasan N+1.
// Basis "both" (irisan jumlah DAN umur) logikanya dipertahankan + diuji,
// tetapi TIDAK ditampilkan di panel pola Chrome (rentang waktu dan sisakan
// N tidak boleh aktif bersamaan) dan DI LUAR LINGKUP mode hapus-semua
// (hapus-semua memakai basis "all", bukan "both").
//
// Pengaman yang selalu berlaku (KECUALI basis "all", yang memang definisinya
// tanpa pengecualian):
// - Pesan terbaru (id terbesar) tidak pernah masuk daftar terdampak.
// - Pesan yang sudah ditarik (deleted) tidak dihitung sebagai kandidat;
//   dicatat terpisah sebagai alreadyDeletedCount.
// - Pesan tanpa ts yang valid tidak ikut seleksi berdasarkan umur (umurnya
//   tidak bisa dibuktikan), dicatat sebagai noTsCount.
// - seq tidak pernah mundur/reset: pratinjau hanya menyimpan seq saat
//   dibuat; isStale() melaporkan bila seq sudah berubah.
// - Penanda penting: TIDAK ADA field penanda di dokumen ruangan, jadi
//   markerStatus selalu "belum aktif — mekanisme penanda belum disepakati"
//   dan tidak boleh dianggap pengaman yang sudah berjalan.
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PrunePreview = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const DAY_MS = 24 * 60 * 60 * 1000;
  const MARKER_STATUS = "belum aktif \u2014 mekanisme penanda belum disepakati";
  const DEFAULT_MIN_KEEP = 50;

  // Pesan yang terlihat di ruangan (cerminan visibleMessages di app.js).
  function normalizeMessages(messages) {
    return (Array.isArray(messages) ? messages : [])
      .filter((m) => m && m.kind === "chat" && (!m.room || m.room === "umum"))
      .slice()
      .sort((a, b) => (Number(a.id) || 0) - (Number(b.id) || 0));
  }

  function messageTsMs(message) {
    const t = Date.parse(message && message.ts ? message.ts : "");
    return Number.isFinite(t) ? t : null;
  }

  function estimateBytes(value) {
    const text = JSON.stringify(value);
    if (typeof TextEncoder !== "undefined") {
      return new TextEncoder().encode(text).length;
    }
    if (typeof Buffer !== "undefined") return Buffer.byteLength(text, "utf8");
    return text.length;
  }

  function snippet(text, maxLen) {
    const s = String(text || "").replace(/\s+/g, " ").trim();
    if (s.length <= maxLen) return s;
    return s.slice(0, maxLen) + "\u2026";
  }

  // mode: "messages" | "attachments" | "both" | "none"
  // basis: "age" | "keep" | "oldest" | "both" | "all"
  //   age: ageDays = jumlah hari (1/7/14/30) atau null = "Semua" (tanpa batas umur)
  //   keep: keepCount = sisakan N pesan terakhir
  //   oldest: oldestCount = hapus N pesan tertua
  //   both: irisan keep DAN age (logika dipertahankan + diuji; panel pola
  //         Chrome tidak menampilkannya karena rentang waktu dan sisakan N
  //         tidak boleh aktif bersamaan — perlu keputusan bila mau ditampilkan)
  //   all: "Hapus semua tanpa pengecualian" — SELURUH pesan terlihat jadi
  //         kandidat, termasuk pesan terbaru dan pesan yang sudah ditarik.
  //         TIDAK lewat jalur minKeep (hindari jebakan minKeep:0 menjadi 50),
  //         TIDAK ada pengaman pesan terbaru, TIDAK ada penyaringan deleted.
  //         Hanya dipakai dengan mode "messages" atau "both" (UI memaksa
  //         mode "both" untuk basis ini: pesan + lampiran).
  // minKeep: batas bawah pesan terbaru yang dipertahankan untuk "Semua"
  //   (default 50; angka "sisakan N" dari keputusan 643 selalu menang bila
  //   diteruskan lewat opsi ini). TIDAK BERLAKU untuk basis "all".
  function computePreview(messages, options) {
    const opts = options || {};
    const nowMs = Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
    const mode = opts.mode || "messages";
    const basis = opts.basis || "age";
    const ageDays = opts.ageDays === undefined ? 30 : opts.ageDays; // null = Semua
    const keepCount = Math.max(0, Math.floor(Number(opts.keepCount) || 0));
    const oldestCount = Math.max(0, Math.floor(Number(opts.oldestCount) || 0));
    const minKeep = Math.max(1, Math.floor(Number(opts.minKeep) || DEFAULT_MIN_KEEP));
    const seqAtPreview = Number(opts.seq) || 0;

    const visible = normalizeMessages(messages);
    const totalMessages = visible.length;
    const totalAttachments = visible.filter((m) => m.attach).length;
    const totalBytes = estimateBytes(visible);
    const alreadyDeleted = visible.filter((m) => m.deleted);
    const alreadyDeletedCount = alreadyDeleted.length;

    const warnings = [];
    const semuaSelected = basis === "age" && ageDays === null;

    // --- Pilih kandidat menurut dasar pemilihan (belum termasuk pengaman).
    let candidates = [];
    if (totalMessages > 0) {
      if (basis === "all") {
        // Hapus semua tanpa pengecualian: seluruh pesan terlihat, tanpa
        // batas umur, tanpa lantai minKeep, tanpa pengecualian apa pun.
        candidates = visible.slice();
      } else if (basis === "keep") {
        const keep = Math.min(keepCount, totalMessages);
        candidates = visible.slice(0, Math.max(0, totalMessages - keep));
      } else if (basis === "oldest") {
        candidates = visible.slice(0, Math.min(oldestCount, totalMessages));
      } else if (basis === "age") {
        if (ageDays === null) {
          // "Semua": semua pesan KECUALI N pesan terbaru (batas bawah minKeep).
          const floor = Math.min(minKeep, totalMessages);
          candidates = visible.slice(0, Math.max(0, totalMessages - floor));
        } else {
          const cutoff = nowMs - ageDays * DAY_MS;
          candidates = visible.filter((m) => {
            const t = messageTsMs(m);
            return t !== null && t < cutoff;
          });
        }
      } else if (basis === "both") {
        const keep = Math.min(keepCount, totalMessages);
        const byCount = new Set(
          visible.slice(0, Math.max(0, totalMessages - keep)).map((m) => m.id)
        );
        const cutoff = ageDays === null ? null : nowMs - ageDays * DAY_MS;
        candidates = visible.filter((m) => {
          if (!byCount.has(m.id)) return false;
          if (cutoff === null) return true;
          const t = messageTsMs(m);
          return t !== null && t < cutoff;
        });
      }
    }

    // Pesan tanpa ts valid tidak ikut seleksi umur (dicatat, bukan dihapus).
    const noTsCount = (basis === "age" || basis === "both")
      ? visible.filter((m) => messageTsMs(m) === null && !m.deleted).length
      : 0;

    // --- Pengaman: pesan terbaru (id terbesar) tidak pernah terhapus.
    //     TIDAK berlaku untuk basis "all" (hapus semua tanpa pengecualian).
    let newestProtected = false;
    if (basis !== "all" && candidates.length > 0 && totalMessages > 0) {
      const newestId = Number(visible[visible.length - 1].id) || 0;
      const before = candidates.length;
      candidates = candidates.filter((m) => Number(m.id) !== newestId);
      newestProtected = candidates.length < before;
    }

    // Pesan yang sudah ditarik bukan kandidat (sudah tersembunyi di UI) —
    // KECUALI basis "all": keputusan Mhmd 3a, pesan deleted IKUT terhapus.
    const deletedInCandidates = candidates.filter((m) => m.deleted).length;
    if (basis !== "all") {
      candidates = candidates.filter((m) => !m.deleted);
    }
    // Jumlah pesan ditarik yang IKUT terhapus (hanya basis "all" yang > 0).
    const deletedIncludedCount = basis === "all" ? deletedInCandidates : 0;

    // --- Bagi hasil menurut mode (apa yang dihapus).
    let deleteMessages = [];
    let detachMessages = [];
    if (mode === "messages" || mode === "both") {
      deleteMessages = candidates;
    } else if (mode === "attachments") {
      detachMessages = candidates.filter((m) => m.attach);
    }
    // mode "none": tidak ada kategori dicentang -> tidak ada yang terdampak.

    const affectedMessages = mode === "attachments" ? detachMessages : deleteMessages;
    const affectedAttachments = affectedMessages
      .filter((m) => m.attach)
      .map((m) => ({
        messageId: Number(m.id) || 0,
        name: String((m.attach && m.attach.name) || "lampiran"),
        type: String((m.attach && m.attach.type) || ""),
        mime: String((m.attach && m.attach.mime) || ""),
        size: Number((m.attach && m.attach.size) || 0),
        path: String((m.attach && m.attach.path) || ""),
        from: String(m.from || ""),
        ts: String(m.ts || "")
      }));

    const affectedIds = affectedMessages.map((m) => Number(m.id) || 0);
    const affectedTs = affectedMessages
      .map((m) => messageTsMs(m))
      .filter((t) => t !== null);

    // Perkiraan ukuran dokumen yang dibebaskan (byte JSON).
    let freedBytes = 0;
    if (mode === "messages" || mode === "both") {
      freedBytes = estimateBytes(deleteMessages);
    } else if (mode === "attachments") {
      freedBytes = detachMessages.reduce(
        (sum, m) => sum + estimateBytes(m.attach), 0
      );
    }
    const freedAttachBytes = affectedAttachments.reduce(
      (sum, a) => sum + (Number(a.size) || 0), 0
    );

    const examples = { oldest: null, newest: null };
    if (affectedMessages.length > 0) {
      const first = affectedMessages[0];
      const last = affectedMessages[affectedMessages.length - 1];
      const toExample = (m) => ({
        id: Number(m.id) || 0,
        from: String(m.from || ""),
        ts: String(m.ts || ""),
        text: snippet(m.text || "", 80)
      });
      examples.oldest = toExample(first);
      examples.newest = toExample(last);
    }

    // Bukti pesan yang DIPERTAHANKAN (kriteria Muninn 670 butir 3): untuk
    // "Semua", ini membuktikan "semua kecuali N pesan terbaru" — contoh
    // pesan terbaru yang dipertahankan, bukan hanya jumlahnya.
    const affectedIdSet = new Set(affectedMessages.map((m) => Number(m.id) || 0));
    const keptMessages = visible.filter(
      (m) => !m.deleted && !affectedIdSet.has(Number(m.id) || 0)
    );
    const keptExamples = { oldest: null, newest: null };
    if (keptMessages.length > 0) {
      const toExample = (m) => ({
        id: Number(m.id) || 0,
        from: String(m.from || ""),
        ts: String(m.ts || ""),
        text: snippet(m.text || "", 80)
      });
      keptExamples.oldest = toExample(keptMessages[0]);
      keptExamples.newest = toExample(keptMessages[keptMessages.length - 1]);
    }

    // --- Peringatan.
    if (mode === "none") {
      warnings.push({
        code: "no-category",
        text: "Pilih minimal satu kategori (Pesan dan/atau Lampiran) untuk menghitung pratinjau."
      });
    }
    if (affectedMessages.length === 0 && mode !== "none") {
      warnings.push({
        code: "empty",
        text: "Tidak ada pesan yang cocok dengan kriteria — pratinjau kosong, tidak ada yang akan terhapus."
      });
    }
    if (semuaSelected) {
      warnings.push({
        code: "semua",
        text: "PERINGATAN: rentang waktu \u201cSemua\u201d dipilih — hampir seluruh ruangan akan terdampak. Minimal " +
          minKeep + " pesan terbaru selalu dipertahankan dan tidak ikut terhapus."
      });
    }
    if (basis === "all") {
      warnings.push({
        code: "delete-all",
        text: "PERINGATAN KERAS: mode \u201cHapus semua tanpa pengecualian\u201d — SEMUA " +
          totalMessages + " pesan akan terhapus, termasuk pesan terbaru dan pesan yang sudah ditarik. " +
          "Tidak ada pesan yang dipertahankan."
      });
      warnings.push({
        code: "delete-all-important",
        text: "Pesan penting ikut terhapus — tidak ada penanda penting yang melindunginya " +
          "(penanda \u201cbelum aktif\u201d, keputusan 3b). Konfirmasi wajib menyatakan ini secara eksplisit."
      });
    }
    if (affectedMessages.length > 0 && totalMessages > 0 &&
        affectedMessages.length >= Math.ceil(totalMessages * 0.9)) {
      warnings.push({
        code: "almost-all",
        text: "Hampir semua pesan terdampak (" + affectedMessages.length + " dari " +
          totalMessages + " pesan). Periksa lagi kriterianya sebelum melanjutkan."
      });
    }
    if (newestProtected) {
      warnings.push({
        code: "newest-protected",
        text: "Pesan terbaru dipertahankan sebagai pengaman dan tidak ikut terhapus."
      });
    }
    if ((mode === "messages" || mode === "both") && affectedAttachments.length > 0) {
      warnings.push({
        code: "attachments-included",
        text: affectedAttachments.length + " lampiran ikut terhapus dari dokumen bersama pesannya. " +
          "File di bucket Storage TIDAK ikut terhapus otomatis — bersihkan manual via dashboard " +
          "(Storage → room-files) sesudah hapus-semua; daftar file ada di arsip pratinjau."
      });
    }
    if (basis === "all" && affectedAttachments.length > 0) {
      warnings.push({
        code: "delete-all-attachments-manual",
        text: "Lampiran TIDAK terhapus otomatis dari bucket Storage — bersihkan MANUAL via dashboard " +
          "(Storage → room-files) sesudah hapus-semua. " + affectedAttachments.length +
          " file perlu dibersihkan; daftarnya ada di arsip pratinjau."
      });
    }
    if (mode === "attachments") {
      warnings.push({
        code: "attachments-mode-pending",
        text: "Mode lampiran saja: pesan tetap ada, hanya lampirannya yang dilepas. " +
          "Mode ini masih menunggu keputusan eksplisit Mhmd sebelum implementasi final."
      });
    }
    if (noTsCount > 0) {
      warnings.push({
        code: "no-ts",
        text: noTsCount + " pesan tanpa waktu yang valid tidak ikut seleksi umur (tidak dihapus)."
      });
    }
    if (deletedInCandidates > 0 && basis === "all") {
      warnings.push({
        code: "delete-all-deleted",
        text: deletedInCandidates + " pesan yang sudah ditarik ikut terhapus (keputusan 3a)."
      });
    }
    if (deletedInCandidates > 0 && basis !== "all") {
      warnings.push({
        code: "already-deleted",
        text: deletedInCandidates + " pesan yang sudah ditarik tidak dihitung sebagai kandidat."
      });
    }

    return {
      mode,
      basis,
      deleteAll: basis === "all",
      ageDays: ageDays === null ? null : ageDays,
      keepCount,
      oldestCount,
      minKeep,
      semuaSelected,
      seqAtPreview,
      markerStatus: MARKER_STATUS,
      totalMessages,
      totalAttachments,
      totalBytes,
      alreadyDeletedCount,
      deletedIncludedCount,
      affectedMessages: affectedMessages.map((m) => ({
        id: Number(m.id) || 0,
        from: String(m.from || ""),
        ts: String(m.ts || ""),
        text: snippet(m.text || "", 80),
        hasAttach: Boolean(m.attach),
        deleted: Boolean(m.deleted)
      })),
      affectedCount: affectedMessages.length,
      affectedIds,
      affectedAttachments,
      affectedAttachCount: affectedAttachments.length,
      idRange: affectedIds.length > 0
        ? { min: Math.min.apply(null, affectedIds), max: Math.max.apply(null, affectedIds) }
        : null,
      dateRange: affectedTs.length > 0
        ? { from: new Date(Math.min.apply(null, affectedTs)).toISOString(),
            to: new Date(Math.max.apply(null, affectedTs)).toISOString() }
        : null,
      freedBytes,
      freedAttachBytes,
      examples,
      keptCount: keptMessages.length,
      keptExamples,
      warnings
    };
  }

  // Pratinjau kedaluwarsa bila seq berubah (ada pesan baru setelah pratinjau dibuat).
  function isStale(preview, currentSeq) {
    if (!preview || typeof preview.seqAtPreview !== "number") return true;
    return preview.seqAtPreview !== (Number(currentSeq) || 0);
  }

  // Data arsip untuk diunduh sebelum penghapusan permanen. Arsip menyimpan
  // path objek, nama file, ID pesan, pengirim, dan waktu — BUKAN signed URL
  // lama (kedaluwarsa 1 jam). Arsip membawa `checksum` (FNV-1a atas entri
  // yang diurutkan menurut id) supaya kelengkapannya bisa diverifikasi
  // sebelum tombol eksekusi aktif (gerbang arsip keras, D6).
  function buildArchive(preview, messages) {
    const byId = new Map(
      normalizeMessages(messages).map((m) => [Number(m.id) || 0, m])
    );
    const entries = (preview && Array.isArray(preview.affectedMessages)
      ? preview.affectedMessages : []).map((summary) => {
      const m = byId.get(summary.id) || {};
      const attach = m.attach || null;
      return {
        messageId: summary.id,
        from: summary.from,
        ts: summary.ts,
        text: typeof m.text === "string" ? m.text : "",
        attach: attach ? {
          path: String(attach.path || ""),
          name: String(attach.name || ""),
          type: String(attach.type || ""),
          mime: String(attach.mime || ""),
          size: Number(attach.size) || 0
        } : null
      };
    });
    const archive = {
      generatedAt: new Date().toISOString(),
      kind: "musetalk-bridge-prune-preview-archive",
      mode: preview ? preview.mode : null,
      basis: preview ? preview.basis : null,
      seqAtPreview: preview ? preview.seqAtPreview : null,
      note: "Arsip pratinjau saja — belum ada yang dihapus. Lampiran dicatat " +
        "lewat path objek, bukan signed URL (kedaluwarsa 1 jam).",
      messages: entries
    };
    archive.checksum = archiveChecksum(archive);
    return archive;
  }

  // Checksum FNV-1a 32-bit atas entri arsip yang diurutkan menurut
  // messageId. Deterministik dan tidak bergantung urutan entri di arsip.
  // generatedAt TIDAK masuk checksum (berubah tiap pembangunan arsip).
  function archiveChecksum(archive) {
    const entries = (archive && Array.isArray(archive.messages)
      ? archive.messages.slice() : [])
      .sort((a, b) => (Number(a.messageId) || 0) - (Number(b.messageId) || 0));
    let hash = 0x811c9dc5;
    const feed = (s) => {
      const str = String(s);
      for (let i = 0; i < str.length; i += 1) {
        hash ^= str.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193) >>> 0;
      }
      hash ^= 0x1f;
      hash = Math.imul(hash, 0x01000193) >>> 0;
    };
    feed(entries.length);
    for (const e of entries) {
      feed(e.messageId);
      feed(e.from || "");
      feed(e.ts || "");
      feed(e.text || "");
      if (e.attach) {
        feed(e.attach.path || "");
        feed(e.attach.name || "");
        feed(e.attach.type || "");
        feed(e.attach.mime || "");
        feed(e.attach.size || 0);
      } else {
        feed("no-attach");
      }
    }
    return ("0000000" + hash.toString(16)).slice(-8);
  }

  // Verifikasi kelengkapan arsip terhadap pratinjau (gerbang arsip keras,
  // D6). Satu saja gagal = eksekusi terkunci. Mengembalikan
  // { ok: boolean, failures: string[] }.
  function verifyArchive(archive, preview) {
    const failures = [];
    if (!archive || typeof archive !== "object") {
      return { ok: false, failures: ["arsip tidak ada / bukan objek"] };
    }
    if (!preview || typeof preview !== "object") {
      return { ok: false, failures: ["pratinjau tidak ada / bukan objek"] };
    }
    if (archive.kind !== "musetalk-bridge-prune-preview-archive") {
      failures.push("jenis arsip tidak dikenali");
    }
    if (archive.seqAtPreview !== preview.seqAtPreview) {
      failures.push("seq arsip (" + archive.seqAtPreview + ") tidak sama dengan seq pratinjau (" + preview.seqAtPreview + ")");
    }
    if (archive.mode !== preview.mode || archive.basis !== preview.basis) {
      failures.push("mode/basis arsip tidak sama dengan pratinjau");
    }
    const entries = Array.isArray(archive.messages) ? archive.messages : [];
    const previewIds = (Array.isArray(preview.affectedMessages) ? preview.affectedMessages : [])
      .map((m) => Number(m.id) || 0);
    if (entries.length !== previewIds.length) {
      failures.push("jumlah entri arsip (" + entries.length + ") tidak sama dengan jumlah pesan terdampak pratinjau (" + previewIds.length + ")");
    }
    const archiveIds = new Set(entries.map((e) => Number(e.messageId) || 0));
    const missing = previewIds.filter((id) => !archiveIds.has(id));
    if (missing.length > 0) {
      failures.push("id pesan hilang dari arsip: " + missing.slice(0, 10).join(", ") + (missing.length > 10 ? " (+ " + (missing.length - 10) + " lagi)" : ""));
    }
    const extra = entries.map((e) => Number(e.messageId) || 0).filter((id) => previewIds.indexOf(id) === -1);
    if (extra.length > 0) {
      failures.push("arsip memuat id yang tidak ada di pratinjau: " + extra.slice(0, 10).join(", "));
    }
    // Manifest lampiran lengkap: tiap pesan terdampak yang punya lampiran
    // wajib tercatat di arsip dengan path + nama.
    const byId = new Map(entries.map((e) => [Number(e.messageId) || 0, e]));
    for (const summary of (Array.isArray(preview.affectedMessages) ? preview.affectedMessages : [])) {
      if (!summary.hasAttach) continue;
      const entry = byId.get(Number(summary.id) || 0);
      if (!entry || !entry.attach || !entry.attach.path || !entry.attach.name) {
        failures.push("manifest lampiran tidak lengkap untuk pesan #" + summary.id);
      }
    }
    if (typeof archive.checksum !== "string" || archive.checksum.length === 0) {
      failures.push("arsip tidak membawa checksum");
    } else if (archiveChecksum(archive) !== archive.checksum) {
      failures.push("checksum arsip tidak cocok (arsip berubah/rusak)");
    }
    return { ok: failures.length === 0, failures };
  }

  // Terapkan hapus-semua pada daftar pesan: hanya id snapshot pratinjau
  // yang dihapus; pesan lain (mis. yang masuk selama operasi) selamat.
  // Murni — dipakai app.js di dalam apply() jalur tulis dan diuji di Node.
  function applyDeleteAllMessages(messages, snapshotIds) {
    const ids = snapshotIds instanceof Set
      ? snapshotIds
      : new Set((Array.isArray(snapshotIds) ? snapshotIds : []).map((id) => Number(id) || 0));
    const list = Array.isArray(messages) ? messages : [];
    const remaining = list.filter((m) => !m || !ids.has(Number(m.id) || 0));
    return { remaining, deletedCount: list.length - remaining.length };
  }

  // Gerbang race (D9): pratinjau hanya boleh dieksekusi bila seq ruangan
  // masih sama dengan seq saat pratinjau dibuat. Mengembalikan
  // { ok: boolean, reason: string|null } — app.js melempar reason bila
  // tidak ok, supaya jalur tulis membatalkan tulis.
  function assertDeleteAllFresh(previewSeq, currentSeq) {
    const p = Number(previewSeq) || 0;
    const c = Number(currentSeq) || 0;
    if (p === c) return { ok: true, reason: null };
    return {
      ok: false,
      reason: "Ruangan berubah sejak pratinjau dibuat (seq " + p + " \u2192 " + c + "). " +
        "Eksekusi dibatalkan — buat pratinjau ulang."
    };
  }

  // Verifikasi hasil hapus: tidak satu pun id snapshot boleh tersisa.
  function verifyDeleteAllResult(messages, snapshotIds) {
    const ids = snapshotIds instanceof Set
      ? snapshotIds
      : new Set((Array.isArray(snapshotIds) ? snapshotIds : []).map((id) => Number(id) || 0));
    const remainingIds = (Array.isArray(messages) ? messages : [])
      .filter((m) => m && ids.has(Number(m.id) || 0))
      .map((m) => Number(m.id) || 0);
    return { ok: remainingIds.length === 0, remainingIds };
  }

  // Teks catatan purge (keputusan 9): diposting sebagai pesan ruangan
  // SETELAH penghapusan, sehingga menjadi pesan pertama sesudah
  // pembersihan (N+1) dan tidak ikut terhapus. Mencatat cakupan yang
  // diputuskan Mhmd (3a/3b), jumlah AKTUAL, daftar file yang perlu
  // dibersihkan MANUAL via dashboard, dan checksum arsip. TIDAK ada lagi
  // status RPC — purge lampiran manual-only (keputusan Mhmd 2026-12-10).
  function buildPurgeLogText(params) {
    const p = params || {};
    const manualPaths = Array.isArray(p.manualAttachPaths) ? p.manualAttachPaths : [];
    const lines = [];
    lines.push("\u{1F9F9} Pembersihan ruangan (hapus semua) selesai.");
    lines.push("Pelaku: " + String(p.actor || "?"));
    lines.push("Waktu: " + String(p.executedAt || new Date().toISOString()));
    lines.push("Pesan terhapus: " + (Number(p.deletedMessageCount) || 0) + " pesan (semua, tanpa pengecualian).");
    lines.push("Cakupan: pesan yang sudah ditarik ikut terhapus (3a); pesan penting ikut terhapus (3b).");
    if (manualPaths.length === 0) {
      lines.push("Lampiran: tidak ada lampiran yang perlu dibersihkan.");
    } else {
      lines.push("Lampiran: " + manualPaths.length + " file di dokumen ikut terhapus bersama pesannya. " +
        "File di bucket TIDAK terhapus otomatis — bersihkan MANUAL via dashboard (Storage → room-files):");
      lines.push(manualPaths.slice(0, 10).join(", ") +
        (manualPaths.length > 10 ? " (+" + (manualPaths.length - 10) + " lagi — lihat arsip)" : ""));
    }
    lines.push("Seq sebelum hapus: " + (Number(p.seqBefore) || 0) + " (tidak direset; pesan ini adalah pesan pertama sesudah pembersihan).");
    lines.push("Arsip: " + String(p.archiveName || "-") + " (checksum " + String(p.archiveChecksum || "-") + ").");
    return lines.join("\n");
  }

  // File yatim di bucket: objek Storage yang path-nya tidak dirujuk oleh
  // attach.path pesan mana pun. bucketObjects: [{path, size}].
  function findOrphans(attachPaths, bucketObjects) {
    const known = new Set(
      (Array.isArray(attachPaths) ? attachPaths : []).filter(Boolean).map(String)
    );
    return (Array.isArray(bucketObjects) ? bucketObjects : [])
      .filter((o) => o && o.path && !known.has(String(o.path)))
      .map((o) => ({ path: String(o.path), size: Number(o.size) || 0 }));
  }

  return {
    DAY_MS,
    MARKER_STATUS,
    DEFAULT_MIN_KEEP,
    normalizeMessages,
    estimateBytes,
    computePreview,
    isStale,
    buildArchive,
    archiveChecksum,
    verifyArchive,
    applyDeleteAllMessages,
    assertDeleteAllFresh,
    verifyDeleteAllResult,
    buildPurgeLogText,
    findOrphans
  };
});
