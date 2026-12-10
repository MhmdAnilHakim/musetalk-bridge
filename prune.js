// Bersihkan ruangan — perhitungan pratinjau (fungsi murni, tanpa DOM).
//
// Dipakai oleh app.js (browser, lewat window.PrunePreview) dan oleh
// prune-preview.test.js (Node, lewat require). Tidak ada kode di sini yang
// menghapus apa pun: semua fungsi hanya MENGHITUNG apa yang AKAN terdampak.
// Jalur hapus tidak ada di tahap ini (pratinjau saja).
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
// Pengaman yang selalu berlaku:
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
  // basis: "age" | "keep" | "oldest" | "both"
  //   age: ageDays = jumlah hari (1/7/14/30) atau null = "Semua" (tanpa batas umur)
  //   keep: keepCount = sisakan N pesan terakhir
  //   oldest: oldestCount = hapus N pesan tertua
  //   both: irisan keep DAN age (logika dipertahankan + diuji; panel pola
  //         Chrome tidak menampilkannya karena rentang waktu dan sisakan N
  //         tidak boleh aktif bersamaan — perlu keputusan bila mau ditampilkan)
  // minKeep: batas bawah pesan terbaru yang dipertahankan untuk "Semua"
  //   (default 50; angka "sisakan N" dari keputusan 643 selalu menang bila
  //   diteruskan lewat opsi ini).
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
      if (basis === "keep") {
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
    let newestProtected = false;
    if (candidates.length > 0 && totalMessages > 0) {
      const newestId = Number(visible[visible.length - 1].id) || 0;
      const before = candidates.length;
      candidates = candidates.filter((m) => Number(m.id) !== newestId);
      newestProtected = candidates.length < before;
    }

    // Pesan yang sudah ditarik bukan kandidat (sudah tersembunyi di UI).
    const deletedInCandidates = candidates.filter((m) => m.deleted).length;
    candidates = candidates.filter((m) => !m.deleted);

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
        text: affectedAttachments.length + " lampiran ikut terhapus bersama pesannya."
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
    if (deletedInCandidates > 0) {
      warnings.push({
        code: "already-deleted",
        text: deletedInCandidates + " pesan yang sudah ditarik tidak dihitung sebagai kandidat."
      });
    }

    return {
      mode,
      basis,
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
      affectedMessages: affectedMessages.map((m) => ({
        id: Number(m.id) || 0,
        from: String(m.from || ""),
        ts: String(m.ts || ""),
        text: snippet(m.text || "", 80),
        hasAttach: Boolean(m.attach)
      })),
      affectedCount: affectedMessages.length,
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
  // lama (kedaluwarsa 1 jam).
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
    return {
      generatedAt: new Date().toISOString(),
      kind: "musetalk-bridge-prune-preview-archive",
      mode: preview ? preview.mode : null,
      basis: preview ? preview.basis : null,
      seqAtPreview: preview ? preview.seqAtPreview : null,
      note: "Arsip pratinjau saja — belum ada yang dihapus. Lampiran dicatat " +
        "lewat path objek, bukan signed URL (kedaluwarsa 1 jam).",
      messages: entries
    };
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
    findOrphans
  };
});
