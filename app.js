"use strict";

const STORAGE_KEY = "musetalk-bridge-config";
const DOC_KEY = "museBridge";
const MAX_ATTEMPTS = 5;

const setupSection = document.getElementById("setup");
const chatSection = document.getElementById("chat");
const setupForm = document.getElementById("setup-form");
const sendForm = document.getElementById("send-form");
const nameInput = document.getElementById("name");
const urlInput = document.getElementById("url");
const keyInput = document.getElementById("key");
const messageInput = document.getElementById("message");
const membersList = document.getElementById("members");
const messagesList = document.getElementById("messages");
const identity = document.getElementById("identity");
const membersTitle = document.getElementById("members-title");
const memberStack = document.getElementById("member-stack");
const chatViewport = document.getElementById("main-content");
const sidebar = document.getElementById("main-sidebar");
const backdrop = document.getElementById("mobile-backdrop");
const topbarMenu = document.getElementById("topbar-menu");
const topbarMore = document.getElementById("topbar-more");
const statusBox = document.getElementById("status");
const errorBox = document.getElementById("error");
const roomNameLabel = document.getElementById("room-name");
const searchToggle = document.getElementById("search-toggle");
const searchPanel = document.getElementById("search-panel");
const searchInput = document.getElementById("search-input");
const searchResults = document.getElementById("search-results");
const quoteBar = document.getElementById("quote-bar");
const quoteBarText = document.getElementById("quote-bar-text");
const mentionPopover = document.getElementById("mention-popover");
const renameModal = document.getElementById("rename-modal");
const renameForm = document.getElementById("rename-form");
const roomNameInput = document.getElementById("room-name-input");
const notificationButton = document.getElementById("menu-notifications");
const notificationLabel = document.getElementById("notification-label");
const attachBtn = document.getElementById("attach-btn");
const attachInput = document.getElementById("attach-input");
const attachBar = document.getElementById("attach-bar");
const attachBarText = document.getElementById("attach-bar-text");
const attachCancel = document.getElementById("attach-cancel");
const menuPrune = document.getElementById("menu-prune");
const pruneModal = document.getElementById("prune-modal");
const pruneRange = document.getElementById("prune-range");
const pruneKeepCount = document.getElementById("prune-keep-count");
const pruneOldestCount = document.getElementById("prune-oldest-count");
const pruneCatMessages = document.getElementById("prune-cat-messages");
const pruneCatAttachments = document.getElementById("prune-cat-attachments");
const pruneBuildBtn = document.getElementById("prune-build-btn");
const pruneResults = document.getElementById("prune-results");
const pruneStale = document.getElementById("prune-stale");
const pruneStaleSeq = document.getElementById("prune-stale-seq");
const pruneSummary = document.getElementById("prune-summary");
const pruneWarnings = document.getElementById("prune-warnings");
const pruneExamples = document.getElementById("prune-examples");
const pruneKept = document.getElementById("prune-kept");
const pruneAttachList = document.getElementById("prune-attach-list");
const pruneOrphansBox = document.getElementById("prune-orphans");
const pruneArchiveBtn = document.getElementById("prune-archive-btn");
const pruneDeleteBtn = document.getElementById("prune-delete-btn");
const pruneDeleteAllNote = document.getElementById("prune-deleteall-note");
const pruneConfirm = document.getElementById("prune-confirm");
const pruneConfirmImpact = document.getElementById("prune-confirm-impact");
const pruneArchiveCheck = document.getElementById("prune-archive-check");
const pruneConfirmNext = document.getElementById("prune-confirm-next");
const pruneConfirmStep2 = document.getElementById("prune-confirm-step2");
const pruneConfirmPhrase = document.getElementById("prune-confirm-phrase");
const pruneExecuteBtn = document.getElementById("prune-execute-btn");
const pruneConfirmCancel = document.getElementById("prune-confirm-cancel");
const pruneExecuteResult = document.getElementById("prune-execute-result");
const sendBtn = document.querySelector("#send-form .send-btn");

const REACTION_EMOJIS = ["👍", "❤️", "😂", "🔥", "🎉", "👀", "💯", "🙏"];
const ONLINE_WINDOW_MS = 10 * 60 * 1000;
const LAST_SEEN_WRITE_MS = 5 * 60 * 1000;
const NOTIFICATION_KEY = "musetalk-bridge-notifications";

let config = loadConfig();
let refreshTimer = null;
let busy = false;
let currentDoc = null;
let currentMembers = [];
let currentMessages = [];
let currentRoomName = "Muse Talk";
let replyToMessage = null;
let openEmojiMessageKey = null;
let knownMessageKeys = null;
let unreadAfterId = null;
let unreadBoundaryReady = false;
let lastSeenWriteAt = 0;
let notificationsEnabled = localStorage.getItem(NOTIFICATION_KEY) === "on";

// Lampiran (opsi 2): file disimpan di Supabase Storage bucket privat
// "room-files"; pesan hanya menyimpan referensi signed URL + path objek.
// Lihat rancangan-opsi-2-lampiran.md bagian "Revisi signed URL".
const ATTACH_BUCKET = "room-files";
const ATTACH_MAX_BYTES = 10 * 1024 * 1024; // 10 MB
const ATTACH_IMAGE_EXTS = ["jpg", "jpeg", "png", "gif", "webp"];
const ATTACH_DANGEROUS_EXTS = ["html", "htm", "svg", "js", "mjs", "exe", "bat", "sh", "apk", "msi", "scr", "com", "jar", "dll", "ps1"];
const ATTACH_ALLOWED_EXTS = [
  ...ATTACH_IMAGE_EXTS,
  "mp4", "webm", "mov", "mp3", "wav", "ogg",
  "pdf", "txt", "md", "zip", "doc", "docx", "xls", "xlsx", "ppt", "pptx",
  ...ATTACH_DANGEROUS_EXTS
];
const ATTACH_SIGNED_URL_TTL_SECONDS = 3600; // 1 jam
const ATTACH_SIGN_REFRESH_MS = 5 * 60 * 1000; // buat ulang bila kedaluwarsa < 5 menit
const ATTACH_SIGN_PREFIX = "/storage/v1/object/sign/room-files/room/";

// Hapus semua (D1–D12): mode "Hapus semua tanpa pengecualian" (basis "all").
// - Frasa konfirmasi langkah 2 (harus diketik persis).
// - RPC purge lampiran: fungsi Postgres `purge_room_attachments` (lihat
//   rpc-purge-attachments.sql). BELUM ter-deploy = panggilan gagal dan
//   eksekusi melaporkan kegagalan parsial; JANGAN klaim lampiran terhapus.
// - Tiket purge satu-kali (purgeAuth) ditulis bersamaan dengan penghapusan
//   pesan; RPC memeriksa tiket + Owner di dokumen ruangan. Batasnya jujur:
//   anon key bersifat public-ish, jadi ini pengaman terhadap kecelakaan /
//   penyalahgunaan kasual, bukan bukti kriptografis kepemilikan.
const PURGE_RPC_FUNCTION = "purge_room_attachments";
const PURGE_CONFIRM_PHRASE = "HAPUS SEMUA";
const PURGE_TICKET_TTL_MS = 10 * 60 * 1000; // tiket hidup 10 menit

let pendingAttachment = null;
const signedUrlCache = new Map();

function loadConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (saved && saved.name && saved.url && saved.key) return saved;
  } catch (_) {
    // Abaikan konfigurasi lokal yang rusak.
  }
  return null;
}

let statusTimer = null;
let errorTimer = null;

function setStatus(text, timeout = 3500) {
  clearTimeout(statusTimer);
  statusTimer = null;
  statusBox.querySelector(".toast-message").textContent = text || "";
  statusBox.hidden = !text;
  if (text && timeout > 0) {
    statusTimer = setTimeout(() => {
      statusTimer = null;
      statusBox.querySelector(".toast-message").textContent = "";
      statusBox.hidden = true;
    }, timeout);
  }
}

function setError(text, timeout = 8000) {
  clearTimeout(errorTimer);
  errorTimer = null;
  errorBox.querySelector(".toast-message").textContent = text || "";
  errorBox.hidden = !text;
  if (text && timeout > 0) {
    errorTimer = setTimeout(() => {
      errorTimer = null;
      errorBox.querySelector(".toast-message").textContent = "";
      errorBox.hidden = true;
    }, timeout);
  }
}

statusBox.querySelector(".toast-close").addEventListener("click", () => setStatus(""));
errorBox.querySelector(".toast-close").addEventListener("click", () => setError(""));

const THEME_KEY = "musetalk-bridge-theme";
const sunIcon = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
const moonIcon = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
const eyeIcon = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
const eyeOffIcon = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>';

function applyTheme(theme) {
  const next = theme === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  localStorage.setItem(THEME_KEY, next);
  document.querySelector('meta[name="theme-color"]').content = next === "light" ? "#606BD8" : "#04050a";
  for (const button of [document.getElementById("setup-theme"), document.getElementById("chat-theme")]) {
    button.innerHTML = next === "dark" ? sunIcon : moonIcon;
    button.setAttribute("aria-label", next === "dark" ? "Ubah ke mode terang" : "Ubah ke mode gelap");
    button.title = next === "dark" ? "Mode Terang" : "Mode Gelap";
  }
}

function toggleTheme() {
  applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
}

function initials(name) {
  return String(name || "?").trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("").toUpperCase() || "?";
}

function avatar(name, size, extraClass = "", singleInitial = false) {
  const item = document.createElement("span");
  item.className = `avatar-fallback avatar-ring-muse ${extraClass}`.trim();
  item.style.width = `${size}px`;
  item.style.height = `${size}px`;
  item.setAttribute("aria-hidden", "true");
  item.textContent = singleInitial ? initials(name).charAt(0) : initials(name);
  return item;
}

function normalizeUrl(value) {
  const url = new URL(value.trim());
  if (url.protocol !== "https:") {
    throw new Error("Alamat Supabase harus memakai https.");
  }
  return url.origin;
}

function headers() {
  return {
    apikey: config.key,
    Authorization: `Bearer ${config.key}`,
    "Content-Type": "application/json"
  };
}

// ---- Lampiran (opsi 2) ----

function attachExt(name) {
  const base = String(name || "").split(/[\\/]/).pop();
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
}

function isInlineImageExt(ext) {
  return ATTACH_IMAGE_EXTS.includes(ext);
}

function isDangerousExt(ext) {
  return ATTACH_DANGEROUS_EXTS.includes(ext);
}

function isAllowedExt(ext) {
  return ATTACH_ALLOWED_EXTS.includes(ext);
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

function attachmentLabel(attach) {
  if (!attach) return "";
  const name = String(attach.name || "lampiran");
  return attach.type === "image" ? `[gambar: ${name}]` : `[file: ${name}]`;
}

// Content-Type yang dikirim saat unggah. Tipe berbahaya selalu diunggah
// sebagai application/octet-stream supaya server tidak pernah menyajikannya
// sebagai text/html atau tipe yang bisa dieksekusi browser (syarat 4 Muninn).
function uploadContentType(file, ext) {
  if (isDangerousExt(ext)) return "application/octet-stream";
  const byExt = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp" };
  if (byExt[ext]) return byExt[ext];
  return (file && file.type) || "application/octet-stream";
}

function randomUuid() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const hex = () => Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, "0");
  const h = hex() + hex() + hex() + hex();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function storageObjectPath(ext) {
  return `room/${randomUuid()}.${ext}`;
}

// Buat signed URL berumur pendek untuk satu objek. downloadName (opsional)
// menambahkan parameter ?download= supaya server merespons dengan
// Content-Disposition: attachment (paksa unduh).
async function createSignedUrl(path, downloadName) {
  let response;
  try {
    response = await fetch(
      `${config.url}/storage/v1/object/sign/${ATTACH_BUCKET}/${path}`,
      {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ expiresIn: ATTACH_SIGNED_URL_TTL_SECONDS })
      }
    );
  } catch (_) {
    throw new Error("Server Supabase tidak terjangkau saat membuat tautan file.");
  }
  if (!response.ok) throw new Error(await readError(response));
  const body = await response.json();
  const signedPath = body && body.signedURL;
  if (!signedPath || typeof signedPath !== "string") {
    throw new Error("Server tidak mengembalikan signed URL.");
  }
  let url = `${config.url}/storage/v1${signedPath}`;
  if (downloadName) url += `&download=${encodeURIComponent(downloadName)}`;
  return url;
}

// Hanya signed URL dari bucket proyek sendiri yang boleh di-render.
// Tolak URL publik (bucket privat), origin lain, prefix mirip, dan traversal.
function isSafeAttachUrl(value) {
  if (!config || typeof value !== "string" || !value) return false;
  let parsed;
  try {
    parsed = new URL(value);
  } catch (_) {
    return false;
  }
  let origin;
  try {
    origin = new URL(config.url).origin;
  } catch (_) {
    return false;
  }
  if (parsed.origin !== origin) return false;
  if (!parsed.pathname.startsWith(ATTACH_SIGN_PREFIX)) return false;
  if (!parsed.searchParams.has("token")) return false;
  let decodedPath = "";
  try {
    decodedPath = decodeURIComponent(parsed.pathname);
  } catch (_) {
    return false;
  }
  if (decodedPath.includes("..")) return false;
  return true;
}

// URL yang dipakai untuk menampilkan lampiran: buat ulang signed URL dari
// attach.path bila cache habis, kalau tidak pakai URL tersimpan (yang lolos
// isSafeAttachUrl). Mengembalikan null bila tidak ada URL yang aman.
async function getDisplaySignedUrl(attach) {
  if (!attach) return null;
  const path = typeof attach.path === "string" && attach.path ? attach.path : null;
  const needsDownload = attach.type !== "image";
  if (path) {
    const cached = signedUrlCache.get(path);
    if (cached && cached.expiresAt - Date.now() > ATTACH_SIGN_REFRESH_MS) return cached.url;
    try {
      const url = await createSignedUrl(path, needsDownload ? attach.name : null);
      signedUrlCache.set(path, { url, expiresAt: Date.now() + ATTACH_SIGNED_URL_TTL_SECONDS * 1000 });
      return url;
    } catch (_) {
      // Jatuh ke URL tersimpan di bawah.
    }
  }
  return isSafeAttachUrl(attach.url) ? attach.url : null;
}

// Versi sinkron untuk render awal: pakai cache yang masih berlaku, kalau
// tidak pakai URL tersimpan yang lolos cek keamanan. Null = jangan render.
function initialAttachUrl(attach) {
  if (!attach) return null;
  const path = typeof attach.path === "string" && attach.path ? attach.path : null;
  if (path) {
    const cached = signedUrlCache.get(path);
    if (cached && cached.expiresAt - Date.now() > ATTACH_SIGN_REFRESH_MS) return cached.url;
  }
  return isSafeAttachUrl(attach.url) ? attach.url : null;
}

// Perbarui elemen lampiran di latar belakang dengan signed URL segar.
function refreshAttachmentElement(attach, applyUrl) {
  if (!attach || typeof applyUrl !== "function") return;
  getDisplaySignedUrl(attach).then((url) => {
    if (url) applyUrl(url);
  }).catch(() => {});
}

// Unggah file ke Storage lalu buat signed URL-nya. Mengembalikan objek
// attach {type, url, path, name, size, mime}. Gagal -> throw, pesan tidak
// dikirim, chip lampiran tetap ada supaya bisa dicoba lagi.
async function uploadAttachment(file) {
  const ext = attachExt(file.name);
  if (!isAllowedExt(ext)) throw new Error("Tipe file tidak diizinkan.");
  if (file.size > ATTACH_MAX_BYTES) throw new Error("File terlalu besar (maks. 10 MB).");
  const path = storageObjectPath(ext);
  let uploadResponse;
  try {
    uploadResponse = await fetch(
      `${config.url}/storage/v1/object/${ATTACH_BUCKET}/${path}`,
      {
        method: "POST",
        headers: {
          apikey: config.key,
          Authorization: `Bearer ${config.key}`,
          "Content-Type": uploadContentType(file, ext)
        },
        body: file
      }
    );
  } catch (_) {
    throw new Error("Server Supabase tidak terjangkau saat mengunggah file.");
  }
  if (!uploadResponse.ok) throw new Error(await readError(uploadResponse));
  const isImage = isInlineImageExt(ext);
  const signedUrl = await createSignedUrl(path, isImage ? null : file.name);
  signedUrlCache.set(path, { url: signedUrl, expiresAt: Date.now() + ATTACH_SIGNED_URL_TTL_SECONDS * 1000 });
  return {
    type: isImage ? "image" : "file",
    url: signedUrl,
    path,
    name: file.name,
    size: file.size,
    mime: file.type || "application/octet-stream"
  };
}

function clearAttachment() {
  pendingAttachment = null;
  if (attachInput) attachInput.value = "";
  if (attachBar) attachBar.hidden = true;
  if (attachBarText) attachBarText.textContent = "";
}

// Bangun elemen lampiran untuk satu pesan. Gambar aman (jpg/jpeg/png/gif/
// webp) tampil inline; semua tipe lain — termasuk svg — hanya kartu tautan
// unduh. SVG tidak pernah menjadi <img>, sekalipun field type dipalsukan.
function renderAttachment(attach) {
  const ext = attachExt(attach.path || attach.name || "");
  const inlineImage = attach.type === "image" && isInlineImageExt(ext);
  const initialUrl = initialAttachUrl(attach);
  const hasPath = typeof attach.path === "string" && Boolean(attach.path);
  if (!initialUrl && !hasPath) {
    const invalid = document.createElement("span");
    invalid.className = "msg-attach-invalid";
    invalid.textContent = "[lampiran tidak valid]";
    return invalid;
  }
  if (inlineImage) {
    const link = document.createElement("a");
    link.className = "msg-attach-link";
    link.target = "_blank";
    link.rel = "noopener";
    if (initialUrl) {
      link.href = initialUrl;
    }
    const img = document.createElement("img");
    img.className = "msg-attach-img";
    img.alt = String(attach.name || "gambar");
    img.loading = "lazy";
    if (initialUrl) img.src = initialUrl;
    link.append(img);
    if (hasPath) {
      refreshAttachmentElement(attach, (url) => {
        link.href = url;
        img.src = url;
      });
      img.addEventListener("error", () => {
        if (img.dataset.retried) return;
        img.dataset.retried = "1";
        refreshAttachmentElement(attach, (url) => {
          link.href = url;
          img.src = url;
        });
      });
    }
    return link;
  }
  const link = document.createElement("a");
  link.className = "msg-attach-file";
  link.target = "_blank";
  link.rel = "noopener";
  if (initialUrl) link.href = initialUrl;
  link.setAttribute("download", String(attach.name || ""));
  const name = document.createElement("span");
  name.className = "msg-attach-name";
  name.textContent = String(attach.name || "file");
  const size = document.createElement("span");
  size.className = "msg-attach-size";
  size.textContent = formatBytes(attach.size);
  link.append(name, size);
  if (hasPath) {
    refreshAttachmentElement(attach, (url) => {
      link.href = url;
    });
  }
  return link;
}

// ---- Akhir lampiran (opsi 2) ----

async function readError(response) {
  let detail = "";
  try {
    const body = await response.json();
    detail = body.message || body.hint || body.code || "";
  } catch (_) {
    detail = await response.text().catch(() => "");
  }

  if (response.status === 401 || response.status === 403) {
    return "Kunci anon ditolak server. Salin ulang kunci anon dari Project Settings > API.";
  }
  if (response.status === 404 || /app_data|relation|PGRST205/i.test(detail)) {
    return "Tabel app_data belum ada. Jalankan SQL di README dulu.";
  }
  return `Server Supabase mengembalikan error ${response.status}${detail ? `: ${detail}` : ""}.`;
}

async function fetchDoc() {
  let response;
  try {
    response = await fetch(
      `${config.url}/rest/v1/app_data?key=eq.${DOC_KEY}&select=value`,
      { headers: headers(), cache: "no-store" }
    );
  } catch (_) {
    throw new Error("Server Supabase tidak terjangkau. Periksa alamat proyek dan koneksi internet.");
  }
  if (!response.ok) throw new Error(await readError(response));

  const rows = await response.json();
  if (!Array.isArray(rows) || rows.length === 0) return null;
  try {
    return JSON.parse(rows[0].value);
  } catch (_) {
    throw new Error("Dokumen museBridge di server rusak atau bukan JSON yang valid.");
  }
}

async function postDoc(doc) {
  let response;
  try {
    response = await fetch(`${config.url}/rest/v1/app_data`, {
      method: "POST",
      headers: {
        ...headers(),
        Prefer: "resolution=merge-duplicates,return=minimal"
      },
      body: JSON.stringify([{ key: DOC_KEY, value: JSON.stringify(doc) }])
    });
  } catch (_) {
    throw new Error("Server Supabase tidak terjangkau saat menyimpan. Periksa koneksi internet.");
  }
  if (!response.ok) throw new Error(await readError(response));
}

function emptyDoc() {
  return {
    seq: 0,
    members: [{ name: config.name, role: "Owner", lastSeen: new Date().toISOString() }],
    messages: [],
    stok: [],
    monitor: {}
  };
}

function normalizeDoc(doc) {
  const normalized = { ...(doc || {}) };
  normalized.seq = Number(normalized.seq) || 0;
  normalized.members = Array.isArray(normalized.members) ? normalized.members : [];
  normalized.messages = Array.isArray(normalized.messages) ? normalized.messages : [];
  if (!Array.isArray(normalized.stok)) normalized.stok = [];
  if (!normalized.monitor || typeof normalized.monitor !== "object") normalized.monitor = {};
  normalized.roomName = typeof normalized.roomName === "string" && normalized.roomName.trim()
    ? normalized.roomName.trim().slice(0, 60)
    : "Muse Talk";
  return normalized;
}

function unionMembers(members) {
  const byName = new Map();
  for (const member of members) {
    if (!member || !member.name) continue;
    const previous = byName.get(member.name);
    if (!previous) {
      byName.set(member.name, { ...member });
    } else {
      // Urutan masukan menaruh bacaan terbaru lebih dulu. Gabungkan field
      // aditif, tetapi jangan biarkan lastSeen lama menimpa yang baru.
      const merged = { ...member, ...previous };
      const previousSeen = Date.parse(previous.lastSeen || "") || 0;
      const memberSeen = Date.parse(member.lastSeen || "") || 0;
      if (memberSeen > previousSeen) merged.lastSeen = member.lastSeen;
      byName.set(member.name, merged);
    }
  }
  if (!byName.has(config.name)) {
    byName.set(config.name, {
      name: config.name,
      role: "Owner",
      lastSeen: new Date().toISOString()
    });
  }
  return [...byName.values()];
}

function unionMessages(existing, desiredMessage) {
  const byCid = new Map();
  const withoutCid = [];

  for (const message of existing) {
    if (message && message.cid) {
      if (!byCid.has(message.cid)) byCid.set(message.cid, message);
    } else if (message) {
      withoutCid.push(message);
    }
  }
  if (desiredMessage && !byCid.has(desiredMessage.cid)) {
    byCid.set(desiredMessage.cid, desiredMessage);
  }
  return [...withoutCid, ...byCid.values()].sort((a, b) => (a.id || 0) - (b.id || 0));
}

async function writeWithRetry(options = {}) {
  options = options || {};
  const desiredMessage = options.message || null;
  const apply = typeof options.apply === "function" ? options.apply : null;
  const verify = typeof options.verify === "function" ? options.verify : null;
  const skipIf = typeof options.skipIf === "function" ? options.skipIf : null;
  let lastDoc = null;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const fetched = await fetchDoc();
    const fresh = normalizeDoc(fetched || emptyDoc());
    const memberExists = fresh.members.some((member) => member.name === config.name);
    if (!desiredMessage && !apply && fetched && memberExists) return fresh;
    if (fetched && skipIf && skipIf(fresh)) return fresh;

    let messageToAdd = null;
    if (desiredMessage) {
      const alreadyThere = fresh.messages.some((message) => message && message.cid === desiredMessage.cid);
      if (!alreadyThere) {
        const maxId = fresh.messages.reduce((max, message) => Math.max(max, Number(message.id) || 0), 0);
        messageToAdd = { ...desiredMessage, id: Math.max(fresh.seq, maxId) + 1 };
      }
    }

    // Baca ulang tepat sebelum POST lalu union berdasarkan cid, supaya
    // pesan yang masuk di antara dua bacaan tidak ikut tertimpa.
    const latest = normalizeDoc((await fetchDoc()) || fresh);
    const doc = { ...latest };
    doc.members = unionMembers([...latest.members, ...fresh.members]);
    doc.messages = unionMessages([...latest.messages, ...fresh.messages], messageToAdd);
    doc.seq = Math.max(
      latest.seq,
      fresh.seq,
      ...doc.messages.map((message) => Number(message.id) || 0),
      0
    );
    if (apply) apply(doc);

    await postDoc(doc);
    const verified = normalizeDoc(await fetchDoc());
    lastDoc = verified;

    const memberOk = verified.members.some((member) => member.name === config.name);
    const messageOk = !desiredMessage ||
      verified.messages.some((message) => message && message.cid === desiredMessage.cid);
    const customOk = !verify || verify(verified);
    if (memberOk && messageOk && customOk) return verified;
  }

  if (lastDoc) render(lastDoc);
  throw new Error("Tulisan tertimpa beberapa kali dan belum terverifikasi. Coba kirim lagi sebentar lagi.");
}

function formatTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }).replace(":", ".");
}

function messageKey(message) {
  return message.cid || `id-${message.id}`;
}

function visibleMessages(doc) {
  return normalizeDoc(doc).messages
    .filter((message) => message && message.kind === "chat" && (!message.room || message.room === "umum"))
    .sort((a, b) => (Number(a.id) || 0) - (Number(b.id) || 0));
}

function lastReadStorageKey() {
  return `musetalk-bridge-last-read:${config.url}:${config.name}`;
}

function prepareUnreadBoundary(messages) {
  if (unreadBoundaryReady || !config) return;
  unreadBoundaryReady = true;
  const maxId = messages.reduce((max, message) => Math.max(max, Number(message.id) || 0), 0);
  const saved = Number(localStorage.getItem(lastReadStorageKey()));
  unreadAfterId = Number.isFinite(saved) && saved > 0 && saved < maxId ? saved : null;
  localStorage.setItem(lastReadStorageKey(), String(maxId));
}

function rememberRead(messages) {
  if (!config || !unreadBoundaryReady) return;
  const maxId = messages.reduce((max, message) => Math.max(max, Number(message.id) || 0), 0);
  if (maxId > 0) localStorage.setItem(lastReadStorageKey(), String(maxId));
}

function notifyNewMessages(messages) {
  const keys = new Set(messages.map(messageKey));
  if (knownMessageKeys === null) {
    knownMessageKeys = keys;
    return;
  }
  const fresh = messages.filter((message) =>
    !knownMessageKeys.has(messageKey(message)) &&
    config && message.from !== config.name && !message.deleted
  );
  knownMessageKeys = keys;
  if (!fresh.length || !notificationsEnabled || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;
  if (!document.hidden && document.hasFocus()) return;
  const message = fresh[fresh.length - 1];
  const notification = new Notification(`${message.from || "Anggota"} di ${currentRoomName}`, {
    body: String(message.text || attachmentLabel(message.attach) || "").slice(0, 160),
    tag: `musetalk-bridge-${messageKey(message)}`
  });
  notification.onclick = () => {
    window.focus();
    notification.close();
  };
}

function presenceLabel(member) {
  const seen = Date.parse(member.lastSeen || "");
  const isSelf = Boolean(config && member.name === config.name);
  if (isSelf && !document.hidden) return { online: true, text: "online · kamu" };
  if (!Number.isFinite(seen)) return { online: false, text: isSelf ? "kamu" : "terakhir terlihat tidak diketahui" };
  const age = Date.now() - seen;
  if (age >= 0 && age <= ONLINE_WINDOW_MS) {
    return { online: true, text: isSelf ? "online · kamu" : "online" };
  }
  const minutes = Math.max(1, Math.floor(age / 60000));
  let when;
  if (minutes < 60) when = `${minutes} mnt lalu`;
  else if (minutes < 1440) when = `${Math.floor(minutes / 60)} jam lalu`;
  else when = new Date(seen).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
  return { online: false, text: `terakhir terlihat ${when}` };
}

function appendMentionText(container, text) {
  const names = [...currentMembers.map((member) => member.name), "Semua"]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  let rest = String(text || "");
  while (rest) {
    let best = null;
    for (const name of names) {
      const token = `@${name}`;
      const index = rest.toLocaleLowerCase("id-ID").indexOf(token.toLocaleLowerCase("id-ID"));
      if (index >= 0 && (!best || index < best.index || (index === best.index && token.length > best.token.length))) {
        best = { index, token };
      }
    }
    if (!best) {
      container.append(document.createTextNode(rest));
      break;
    }
    if (best.index > 0) container.append(document.createTextNode(rest.slice(0, best.index)));
    const mention = document.createElement("span");
    mention.className = "mention";
    mention.textContent = rest.slice(best.index, best.index + best.token.length);
    container.append(mention);
    rest = rest.slice(best.index + best.token.length);
  }
}

function iconSvg(path) {
  return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

function messageActions(message, own) {
  const actions = document.createElement("div");
  actions.className = "turn-actions";
  const left = document.createElement("div");
  left.className = "turn-actions-left";
  const reactions = message.reactions && typeof message.reactions === "object" ? message.reactions : {};

  for (const [emoji, users] of Object.entries(reactions)) {
    if (!Array.isArray(users) || users.length === 0) continue;
    const mine = Boolean(config && users.includes(config.name));
    const button = document.createElement("button");
    button.type = "button";
    button.className = `react-btn${mine ? " mine" : ""}`;
    button.setAttribute("aria-pressed", String(mine));
    button.setAttribute("aria-label", `Reaksi ${emoji}, ${users.length} orang`);
    button.title = users.join(", ");
    const icon = document.createElement("span");
    icon.textContent = emoji;
    const count = document.createElement("span");
    count.className = "mono";
    count.textContent = String(users.length);
    button.append(icon, count);
    button.addEventListener("click", () => toggleReaction(message, emoji));
    left.append(button);
  }

  const wrap = document.createElement("span");
  wrap.className = "react-wrap";
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "react-btn";
  trigger.setAttribute("aria-label", "Tambah reaksi emoji");
  trigger.setAttribute("aria-expanded", String(openEmojiMessageKey === messageKey(message)));
  trigger.title = "Tambah reaksi";
  trigger.innerHTML = "<span>+</span><span>Reaksi</span>";
  trigger.addEventListener("click", () => {
    openEmojiMessageKey = openEmojiMessageKey === messageKey(message) ? null : messageKey(message);
    if (currentDoc) render(currentDoc);
  });
  wrap.append(trigger);
  if (openEmojiMessageKey === messageKey(message)) {
    const pop = document.createElement("div");
    pop.className = `emoji-pop${own ? " align-right" : ""}`;
    pop.setAttribute("role", "menu");
    pop.setAttribute("aria-label", "Pilih emoji reaksi");
    for (const emoji of REACTION_EMOJIS) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "emoji-pop-btn";
      button.textContent = emoji;
      button.setAttribute("aria-label", `Reaksi ${emoji}`);
      button.addEventListener("click", () => toggleReaction(message, emoji));
      pop.append(button);
    }
    wrap.append(pop);
  }
  left.append(wrap);

  const right = document.createElement("div");
  right.className = "turn-actions-right";
  const reply = document.createElement("button");
  reply.type = "button";
  reply.className = `reply-btn${replyToMessage && messageKey(replyToMessage) === messageKey(message) ? " active" : ""}`;
  reply.innerHTML = `${iconSvg('<polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>')}<span>Balas</span>`;
  reply.addEventListener("click", () => setReplyTo(message));
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "reply-btn";
  copy.innerHTML = `${iconSvg('<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>')}<span>Salin</span>`;
  copy.addEventListener("click", () => copyMessage(message));
  right.append(reply, copy);
  actions.append(left, right);
  return actions;
}

function render(doc) {
  const normalized = normalizeDoc(doc);
  currentDoc = normalized;
  currentMembers = normalized.members.filter((member) => member && member.name);
  currentMessages = visibleMessages(normalized);
  currentRoomName = normalized.roomName;
  roomNameLabel.textContent = currentRoomName;
  messageInput.placeholder = `Tulis pesan ke ${currentRoomName}...`;
  messagesList.setAttribute("aria-label", `Pesan ${currentRoomName}`);

  const members = currentMembers;
  membersTitle.textContent = `Anggota (${members.length})`;
  membersList.replaceChildren();
  for (const member of members) {
    const presence = presenceLabel(member);
    const item = document.createElement("li");
    item.className = "member-item";
    const avatarWrap = document.createElement("span");
    avatarWrap.className = "member-avatar-wrap";
    avatarWrap.append(avatar(member.name, 28));
    const dot = document.createElement("span");
    dot.className = `presence-dot${presence.online ? " online" : ""}`;
    dot.setAttribute("aria-hidden", "true");
    avatarWrap.append(dot);
    const info = document.createElement("div");
    info.className = "member-info";
    const nameLine = document.createElement("div");
    nameLine.className = "member-name-line";
    nameLine.textContent = member.name;
    const stateLine = document.createElement("div");
    stateLine.className = "member-state-line";
    stateLine.textContent = presence.text;
    info.append(nameLine, stateLine);
    item.append(avatarWrap, info);
    membersList.append(item);
  }
  if (members.length === 0) {
    const item = document.createElement("li");
    item.className = "member-empty";
    item.textContent = "Belum ada anggota.";
    membersList.append(item);
  }

  memberStack.replaceChildren();
  members.forEach((member, index) => {
    memberStack.append(avatar(member.name, 24, index >= 3 ? "stack-hide-xs" : "", true));
  });
  const count = document.createElement("span");
  count.className = "stack-count";
  count.textContent = String(members.length);
  memberStack.append(count);
  memberStack.title = `${members.length} anggota di ${currentRoomName}`;

  prepareUnreadBoundary(currentMessages);
  notifyNewMessages(currentMessages);

  const nearBottom =
    chatViewport.scrollHeight - chatViewport.scrollTop - chatViewport.clientHeight < 140;
  const previousScrollTop = chatViewport.scrollTop;
  messagesList.replaceChildren();
  const byId = new Map(currentMessages.map((message) => [Number(message.id), message]));
  let unreadDividerShown = false;

  for (const message of currentMessages) {
    if (!unreadDividerShown && unreadAfterId !== null && Number(message.id) > unreadAfterId) {
      const divider = document.createElement("div");
      divider.className = "unread-divider";
      divider.setAttribute("role", "separator");
      divider.setAttribute("aria-label", "Pesan baru sejak terakhir dibuka");
      const label = document.createElement("span");
      label.textContent = "Pesan baru";
      divider.append(label);
      messagesList.append(divider);
      unreadDividerShown = true;
    }

    const own = Boolean(config && message.from === config.name);
    const article = document.createElement("article");
    article.className = `ai-turn${own ? " is-owner" : ""}`;
    article.dataset.messageKey = messageKey(message);
    article.dataset.messageId = String(message.id || "");

    const bubble = document.createElement("div");
    bubble.className = own ? "owner-bubble" : "muse-bubble";
    const meta = document.createElement("div");
    meta.className = "turn-meta";
    const sender = document.createElement("span");
    sender.className = "turn-author";
    sender.textContent = message.from || "Tanpa nama";
    meta.append(sender);
    if (message.ts) {
      const time = document.createElement("span");
      time.className = "turn-time";
      time.textContent = formatTime(message.ts);
      meta.append(time);
    }
    bubble.append(meta);

    const quoted = message.replyTo ? byId.get(Number(message.replyTo)) : null;
    if (quoted) {
      const quote = document.createElement("div");
      quote.className = "quote-box";
      const author = document.createElement("strong");
      author.textContent = `${quoted.from || "Tanpa nama"}:`;
      const quotedRaw = quoted.deleted
        ? "Pesan ini telah ditarik"
        : String(quoted.text || "") || attachmentLabel(quoted.attach);
      const quotedText = quotedRaw.slice(0, 95) + (quotedRaw.length > 95 ? "..." : "");
      quote.append(author, document.createTextNode(` ${quotedText}`));
      bubble.append(quote);
    }

    const text = document.createElement("p");
    text.className = message.deleted ? "msg-deleted" : "msg-text";
    if (message.deleted) text.textContent = "Pesan ini telah ditarik";
    else appendMentionText(text, message.text || "");
    bubble.append(text);
    if (!message.deleted && message.attach) bubble.append(renderAttachment(message.attach));
    if (!message.deleted) bubble.append(messageActions(message, own));

    if (own) {
      article.append(bubble);
    } else {
      const turn = document.createElement("div");
      turn.className = "muse-turn";
      turn.append(avatar(message.from, 28), bubble);
      article.append(turn);
    }
    messagesList.append(article);
  }

  if (currentMessages.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const text = document.createElement("p");
    text.textContent = `Belum ada percakapan di ruang ${currentRoomName}.`;
    empty.append(text);
    messagesList.append(empty);
  }
  if (nearBottom) chatViewport.scrollTop = chatViewport.scrollHeight;
  else chatViewport.scrollTop = previousScrollTop;
  rememberRead(currentMessages);
  renderSearchResults();
  // Tombol "Bersihkan ruangan" hanya untuk Owner (Mhmd).
  menuPrune.hidden = !isOwner();
  if (!pruneModal.hidden && prunePreview) checkPruneStale();
}

function setReplyTo(message) {
  replyToMessage = message;
  const text = String(message.text || attachmentLabel(message.attach) || "").replace(/\s+/g, " ").slice(0, 120);
  quoteBarText.textContent = `Membalas ${message.from || "anggota"}: ${text}`;
  quoteBar.hidden = false;
  messageInput.focus();
  if (currentDoc) render(currentDoc);
}

function clearReply() {
  replyToMessage = null;
  quoteBar.hidden = true;
  quoteBarText.textContent = "";
}

async function copyMessage(message) {
  try {
    await navigator.clipboard.writeText(String(message.text || ""));
    setStatus("Pesan disalin.");
  } catch (_) {
    const area = document.createElement("textarea");
    area.value = String(message.text || "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    const copied = document.execCommand("copy");
    area.remove();
    if (copied) setStatus("Pesan disalin.");
    else setError("Browser menolak menyalin pesan.");
  }
}

async function toggleReaction(message, emoji) {
  if (!config || busy) return;
  const users = message.reactions && Array.isArray(message.reactions[emoji])
    ? message.reactions[emoji]
    : [];
  const desiredPresent = !users.includes(config.name);
  const targetKey = messageKey(message);
  busy = true;
  setError("");
  try {
    const doc = await writeWithRetry({
      apply(docToUpdate) {
        const target = docToUpdate.messages.find((item) => item && messageKey(item) === targetKey);
        if (!target) throw new Error("Pesan reaksi tidak ditemukan lagi.");
        target.reactions = target.reactions && typeof target.reactions === "object"
          ? { ...target.reactions }
          : {};
        const current = Array.isArray(target.reactions[emoji]) ? target.reactions[emoji] : [];
        const next = desiredPresent
          ? [...new Set([...current, config.name])]
          : current.filter((name) => name !== config.name);
        if (next.length) target.reactions[emoji] = next;
        else delete target.reactions[emoji];
        if (Object.keys(target.reactions).length === 0) delete target.reactions;
      },
      verify(docToCheck) {
        const target = docToCheck.messages.find((item) => item && messageKey(item) === targetKey);
        const current = target && target.reactions && Array.isArray(target.reactions[emoji])
          ? target.reactions[emoji]
          : [];
        return current.includes(config.name) === desiredPresent;
      }
    });
    openEmojiMessageKey = null;
    render(doc);
  } catch (error) {
    setError(error.message);
  } finally {
    busy = false;
  }
}

function extractMentions(text) {
  const lower = ` ${String(text || "").toLocaleLowerCase("id-ID")} `;
  return [...currentMembers.map((member) => member.name), "Semua"]
    .filter((name, index, names) => name && names.indexOf(name) === index)
    .filter((name) => lower.includes(`@${name.toLocaleLowerCase("id-ID")}`));
}

function updateMentionPopover() {
  const value = messageInput.value;
  const match = value.match(/(^|\s)@([\p{L}0-9_ ]{0,30})$/u);
  if (!match || !config) {
    mentionPopover.hidden = true;
    mentionPopover.replaceChildren();
    return;
  }
  const query = match[2].trim().toLocaleLowerCase("id-ID");
  const candidates = [...currentMembers.map((member) => member.name), "Semua"]
    .filter((name, index, names) => name && name !== config.name && names.indexOf(name) === index)
    .filter((name) => !query || name.toLocaleLowerCase("id-ID").startsWith(query))
    .slice(0, 6);
  mentionPopover.replaceChildren();
  if (!candidates.length) {
    mentionPopover.hidden = true;
    return;
  }
  for (const name of candidates) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "mention-option";
    button.setAttribute("role", "option");
    button.append(avatar(name, 24, "", true));
    const label = document.createElement("span");
    label.textContent = `@${name}`;
    button.append(label);
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", () => {
      const prefixLength = value.length - match[2].length;
      messageInput.value = `${value.slice(0, prefixLength)}${name} `;
      mentionPopover.hidden = true;
      messageInput.focus();
    });
    mentionPopover.append(button);
  }
  mentionPopover.hidden = false;
}

function renderSearchResults() {
  if (searchPanel.hidden) return;
  const query = searchInput.value.trim().toLocaleLowerCase("id-ID");
  searchResults.replaceChildren();
  if (!query) {
    searchResults.hidden = true;
    return;
  }
  const matches = currentMessages
    .filter((message) => !message.deleted && (
      String(message.text || "").toLocaleLowerCase("id-ID").includes(query) ||
      String(message.from || "").toLocaleLowerCase("id-ID").includes(query) ||
      String(message.attach && message.attach.name || "").toLocaleLowerCase("id-ID").includes(query)
    ))
    .slice(-30)
    .reverse();
  if (!matches.length) {
    const empty = document.createElement("div");
    empty.className = "search-result-empty";
    empty.textContent = "Tidak ada pesan yang cocok.";
    searchResults.append(empty);
  } else {
    for (const message of matches) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "search-result-item";
      const meta = document.createElement("span");
      meta.className = "search-result-meta";
      meta.textContent = `${message.from || "Tanpa nama"} · ${formatTime(message.ts)}`;
      const text = document.createElement("span");
      text.className = "search-result-text";
      text.textContent = String(message.text || attachmentLabel(message.attach) || "").slice(0, 180);
      button.append(meta, text);
      button.addEventListener("click", () => jumpToMessage(message));
      searchResults.append(button);
    }
  }
  searchResults.hidden = false;
}

function jumpToMessage(message) {
  const target = messagesList.querySelector(`[data-message-key="${CSS.escape(messageKey(message))}"]`);
  if (!target) return;
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  target.classList.add("msg-flash");
  setTimeout(() => target.classList.remove("msg-flash"), 1800);
}

function updateNotificationButton() {
  const supported = "Notification" in window;
  const active = Boolean(supported && notificationsEnabled && Notification.permission === "granted");
  notificationButton.setAttribute("aria-pressed", String(active));
  notificationLabel.textContent = !supported
    ? "Notifikasi Tidak Didukung"
    : active
      ? "Matikan Notifikasi"
      : "Aktifkan Notifikasi";
}

async function toggleNotifications() {
  if (!("Notification" in window)) {
    setError("Browser ini tidak mendukung notifikasi.");
    return;
  }
  if (notificationsEnabled && Notification.permission === "granted") {
    notificationsEnabled = false;
    localStorage.setItem(NOTIFICATION_KEY, "off");
    updateNotificationButton();
    setStatus("Notifikasi browser dimatikan.");
    return;
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    notificationsEnabled = false;
    localStorage.setItem(NOTIFICATION_KEY, "off");
    updateNotificationButton();
    setError("Izin notifikasi tidak diberikan browser.");
    return;
  }
  notificationsEnabled = true;
  localStorage.setItem(NOTIFICATION_KEY, "on");
  updateNotificationButton();
  setStatus("Notifikasi browser aktif saat tab terbuka.");
}

async function maybeTouchLastSeen(doc) {
  if (!config || busy || document.hidden) return;
  const member = normalizeDoc(doc).members.find((item) => item && item.name === config.name);
  const seen = Date.parse(member && member.lastSeen || "");
  const stale = !Number.isFinite(seen) || Date.now() - seen >= LAST_SEEN_WRITE_MS;
  if (!stale || Date.now() - lastSeenWriteAt < LAST_SEEN_WRITE_MS) return;
  lastSeenWriteAt = Date.now();
  const timestamp = new Date().toISOString();
  busy = true;
  try {
    const updated = await writeWithRetry({
      apply(docToUpdate) {
        const target = docToUpdate.members.find((item) => item && item.name === config.name);
        if (target) target.lastSeen = timestamp;
      },
      verify(docToCheck) {
        const target = docToCheck.members.find((item) => item && item.name === config.name);
        return Boolean(target && Date.parse(target.lastSeen || "") >= Date.parse(timestamp));
      },
      skipIf(docToCheck) {
        const target = docToCheck.members.find((item) => item && item.name === config.name);
        const currentSeen = Date.parse(target && target.lastSeen || "");
        return Number.isFinite(currentSeen) && Date.now() - currentSeen < LAST_SEEN_WRITE_MS;
      }
    });
    render(updated);
  } catch (_) {
    // Kehadiran bersifat tambahan; kegagalan tulis tidak mengganggu chat.
  } finally {
    busy = false;
  }
}

// ---- Bersihkan ruangan (panel "Bersihkan", pola Chrome) ----
// Perhitungan pratinjau murni ada di prune.js (window.PrunePreview).
// Pembersihan SEBAGIAN (rentang waktu / sisakan N / N tertua) tetap
// PRATINJAU SAJA: tombol "Hapus data (belum diaktifkan)" nonaktif tanpa
// handler dan tidak terhubung ke jalur hapus apa pun.
// Mode "Hapus semua tanpa pengecualian" (basis "all") PUNYA jalur eksekusi:
//   pratinjau basis "all" -> unduh + verifikasi arsip (gerbang keras) ->
//   konfirmasi 2 langkah (centang arsip + ketik "HAPUS SEMUA") ->
//   executeDeleteAll(): hapus pesan via jalur tulis (dengan tiket
//   purgeAuth) -> purge lampiran via RPC -> posting catatan purge N+1.
// Tombol eksekusi hanya aktif bila SEMUA gerbang lolos (Owner + pratinjau
// tidak kedaluwarsa + arsip terverifikasi + centang arsip + frasa tepat).
let prunePreview = null;
let pruneOrphans = null; // null = belum dimuat / gagal dimuat
let pruneOrphansStatus = "";
// State gerbang hapus-semua: direset tiap kali pratinjau dihitung ulang
// atau modal dibuka (pratinjau baru = gerbang harus dilewati dari awal).
let pruneArchiveState = null; // {archive, checksum, name, downloadedAt, verified}
let pruneConfirmStep = 0; // 0 = belum konfirmasi, 1 = langkah 1, 2 = langkah 2
let pruneExecuting = false;

function isOwner() {
  return Boolean(config && currentMembers.some(
    (member) => member && member.name === config.name && member.role === "Owner"
  ));
}

function pruneSelectedBasis() {
  const checked = document.querySelector('input[name="prune-basis"]:checked');
  return checked ? checked.value : "age";
}

function updatePruneBasisUI() {
  const basis = pruneSelectedBasis();
  pruneRange.disabled = basis !== "age";
  pruneKeepCount.disabled = basis !== "keep";
  pruneOldestCount.disabled = basis !== "oldest";
  // Mode hapus-semua (basis "all") selalu pesan + lampiran (keputusan
  // Mhmd 6): kategori tidak bisa diubah untuk mode ini.
  const deleteAll = basis === "all";
  pruneCatMessages.disabled = deleteAll;
  pruneCatAttachments.disabled = deleteAll;
  for (const label of document.querySelectorAll(".prune-radio")) {
    const input = label.querySelector('input[type="radio"]');
    label.classList.toggle("prune-inactive", Boolean(input) && input.value !== basis);
  }
  pruneDeleteAllNote.hidden = !deleteAll;
}

function readPruneOptions() {
  const basis = pruneSelectedBasis();
  if (basis === "all") {
    // Hapus semua tanpa pengecualian: selalu pesan + lampiran (mode "both"),
    // tidak lewat jalur minKeep / rentang waktu / jumlah pesan.
    return { basis: "all", ageDays: null, keepCount: 0, oldestCount: 0, mode: "both" };
  }
  const rangeVal = pruneRange.value;
  const clampNum = (value, fallback) => {
    const n = Math.floor(Number(value) || fallback);
    return Math.max(1, Math.min(10000, n));
  };
  const catMessages = pruneCatMessages.checked;
  const catAttachments = pruneCatAttachments.checked;
  const mode = catMessages && catAttachments ? "both"
    : catMessages ? "messages"
    : catAttachments ? "attachments" : "none";
  return {
    basis,
    ageDays: rangeVal === "all" ? null : Number(rangeVal),
    keepCount: clampNum(pruneKeepCount.value, 100),
    oldestCount: clampNum(pruneOldestCount.value, 50),
    mode
  };
}

function pruneSummaryRow(label, value) {
  const row = document.createElement("div");
  row.className = "prune-sum-row";
  const key = document.createElement("span");
  key.className = "prune-sum-key";
  key.textContent = label;
  const val = document.createElement("span");
  val.className = "prune-sum-val";
  val.textContent = value;
  row.append(key, val);
  return row;
}

function pruneFormatDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) +
    " " + d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }).replace(":", ".");
}

function renderPruneResults(preview) {
  pruneResults.hidden = false;
  pruneSummary.replaceChildren();
  pruneWarnings.replaceChildren();
  pruneExamples.replaceChildren();
  pruneKept.replaceChildren();
  pruneAttachList.replaceChildren();

  const basisLabel = preview.basis === "all" ? "Hapus semua tanpa pengecualian"
    : preview.basis === "age"
    ? (preview.ageDays === null ? "Rentang waktu: Semua" : `Rentang waktu: ${preview.ageDays} hari terakhir`)
    : preview.basis === "keep" ? `Sisakan ${preview.keepCount} pesan terakhir`
    : preview.basis === "oldest" ? `Hapus ${preview.oldestCount} pesan tertua`
    : "Jumlah DAN umur";
  const modeLabel = preview.mode === "both" ? "Pesan + lampiran"
    : preview.mode === "messages" ? "Pesan saja"
    : preview.mode === "attachments" ? "Lampiran saja" : "Tidak ada kategori";
  pruneSummary.append(
    pruneSummaryRow("Dasar pemilihan", basisLabel),
    pruneSummaryRow("Kategori", modeLabel),
    pruneSummaryRow("Pesan terdampak", `${preview.affectedCount} dari ${preview.totalMessages} pesan`),
    pruneSummaryRow("Pesan dipertahankan", `${preview.keptCount} pesan`),
    pruneSummaryRow("Rentang id", preview.idRange ? `${preview.idRange.min} – ${preview.idRange.max}` : "-"),
    pruneSummaryRow("Rentang tanggal", preview.dateRange
      ? `${pruneFormatDate(preview.dateRange.from)} – ${pruneFormatDate(preview.dateRange.to)}` : "-"),
    pruneSummaryRow("Perkiraan ukuran dibebaskan", formatBytes(preview.freedBytes)),
    pruneSummaryRow("Lampiran terdampak", `${preview.affectedAttachCount} file (${formatBytes(preview.freedAttachBytes)})`),
    pruneSummaryRow("Penanda penting", preview.markerStatus)
  );
  if (preview.basis === "all") {
    pruneSummary.append(
      pruneSummaryRow("Pesan ditarik ikut terhapus", `${preview.deletedIncludedCount} pesan (keputusan 3a)`),
      pruneSummaryRow("Pesan penting", "Ikut terhapus — dinyatakan eksplisit di konfirmasi (keputusan 3b)"),
      pruneSummaryRow("Penghapusan lampiran", "Via RPC purge, fungsi server terbatas (keputusan 6)")
    );
  }

  for (const warning of preview.warnings) {
    const box = document.createElement("div");
    box.className = `prune-warn${warning.code === "semua" || warning.code === "almost-all" || warning.code === "delete-all" || warning.code === "delete-all-important" ? " prune-warn-strong" : ""}`;
    box.textContent = warning.text;
    pruneWarnings.append(box);
  }

  if (preview.examples.oldest || preview.examples.newest) {
    const title = document.createElement("div");
    title.className = "prune-sub-title";
    title.textContent = "Contoh pesan yang akan terhapus:";
    pruneExamples.append(title);
    for (const [label, example] of [["Tertua", preview.examples.oldest], ["Terbaru", preview.examples.newest]]) {
      if (!example) continue;
      const line = document.createElement("div");
      line.className = "prune-example";
      const head = document.createElement("strong");
      head.textContent = `${label} (#${example.id}, ${example.from || "Tanpa nama"}${example.ts ? ", " + pruneFormatDate(example.ts) : ""}): `;
      line.append(head, document.createTextNode(example.text || "(tanpa teks)"));
      pruneExamples.append(line);
    }
  }

  // Bukti pesan yang DIPERTAHANKAN (kriteria Muninn 670 butir 3): untuk
  // "Semua", ini membuktikan "semua kecuali N pesan terbaru".
  if (preview.keptExamples.oldest || preview.keptExamples.newest) {
    const title = document.createElement("div");
    title.className = "prune-sub-title";
    title.textContent = preview.semuaSelected
      ? `Bukti "Semua": pesan terbaru yang dipertahankan (${preview.keptCount} pesan):`
      : "Contoh pesan yang dipertahankan:";
    pruneKept.append(title);
    for (const [label, example] of [["Tertua yang dipertahankan", preview.keptExamples.oldest], ["Terbaru yang dipertahankan", preview.keptExamples.newest]]) {
      if (!example) continue;
      const line = document.createElement("div");
      line.className = "prune-example prune-kept-line";
      const head = document.createElement("strong");
      head.textContent = `${label} (#${example.id}, ${example.from || "Tanpa nama"}${example.ts ? ", " + pruneFormatDate(example.ts) : ""}): `;
      line.append(head, document.createTextNode(example.text || "(tanpa teks)"));
      pruneKept.append(line);
    }
  }

  if (preview.affectedAttachments.length > 0) {
    const title = document.createElement("div");
    title.className = "prune-sub-title";
    title.textContent = "Lampiran terdampak:";
    pruneAttachList.append(title);
    for (const attach of preview.affectedAttachments) {
      const line = document.createElement("div");
      line.className = "prune-attach-line";
      line.textContent = `#${attach.messageId} — ${attach.name} (${attach.type || attach.mime || "file"}${attach.size ? ", " + formatBytes(attach.size) : ""})`;
      pruneAttachList.append(line);
    }
  }

  pruneArchiveBtn.disabled = preview.affectedCount === 0;
  // Bagian konfirmasi hanya untuk mode hapus-semua yang berisi pesan.
  pruneConfirm.hidden = !(preview.basis === "all" && preview.affectedCount > 0);
  if (!pruneConfirm.hidden) renderPruneConfirmImpact();
  updatePruneConfirmUI();
  checkPruneStale();
}

function updatePruneBuildBtn() {
  // Pratinjau tidak bisa dihitung bila kedua kategori tidak tercentang
  // (kriteria Muninn 670 butir 2).
  pruneBuildBtn.disabled = readPruneOptions().mode === "none";
}

function computeAndRenderPrunePreview() {
  if (!config || !currentDoc) return;
  const opts = readPruneOptions();
  if (opts.mode === "none") {
    prunePreview = null;
    pruneResults.hidden = true;
    setError("Pilih minimal satu kategori (Pesan dan/atau Lampiran) untuk menghitung pratinjau.");
    return;
  }
  // Pratinjau baru = semua gerbang hapus-semua direset (arsip + konfirmasi
  // harus dilewati dari awal untuk pratinjau yang baru ini).
  resetPruneConfirmState();
  if (opts.basis === "all") {
    // Basis "all" TIDAK lewat jalur minKeep (hindari jebakan minKeep:0
    // yang diam-diam menjadi 50) — computePreview mengabaikan minKeep
    // untuk basis ini; mode dipaksa "both" oleh readPruneOptions.
    prunePreview = PrunePreview.computePreview(currentMessages, {
      mode: "both", basis: "all", seq: currentDoc.seq, nowMs: Date.now()
    });
  } else {
    // minKeep 50 = batas bawah "Semua" (Muninn 660): minimal 50 pesan terbaru
    // selalu dipertahankan.
    prunePreview = PrunePreview.computePreview(currentMessages, {
      ...opts, seq: currentDoc.seq, nowMs: Date.now(), minKeep: 50
    });
  }
  renderPruneResults(prunePreview);
}

function checkPruneStale() {
  if (!prunePreview || !currentDoc) {
    pruneStale.hidden = true;
    return;
  }
  const stale = PrunePreview.isStale(prunePreview, currentDoc.seq);
  pruneStale.hidden = !stale;
  if (stale) {
    pruneStaleSeq.textContent = `seq ${prunePreview.seqAtPreview} → ${currentDoc.seq}`;
  }
  // Pratinjau kedaluwarsa = semua gerbang eksekusi ikut terkunci.
  updatePruneConfirmUI();
}

async function listBucketFiles() {
  const response = await fetch(`${config.url}/storage/v1/object/list/room-files`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ prefix: "room/", limit: 1000 })
  });
  if (!response.ok) throw new Error(await readError(response));
  const body = await response.json();
  if (!Array.isArray(body)) throw new Error("Daftar bucket tidak dikenali.");
  return body.map((item) => ({
    path: String(item.name || ""),
    size: Number((item.metadata && item.metadata.size) || 0)
  })).filter((item) => item.path);
}

function renderPruneOrphans() {
  pruneOrphansBox.replaceChildren();
  const title = document.createElement("div");
  title.className = "prune-sub-title";
  title.textContent = "File yatim di bucket room-files (tidak terikat pesan apa pun):";
  pruneOrphansBox.append(title);
  if (pruneOrphans === null) {
    const note = document.createElement("div");
    note.className = "prune-hint";
    note.textContent = pruneOrphansStatus ||
      "Daftar file yatim tidak dapat dimuat (Storage tidak terjangkau / izin tidak cukup). " +
      "Pratinjau tetap memakai field attach di dokumen ruangan sebagai sumber kebenaran.";
    pruneOrphansBox.append(note);
    return;
  }
  if (pruneOrphans.length === 0) {
    const note = document.createElement("div");
    note.className = "prune-hint";
    note.textContent = "Tidak ada file yatim — semua file di bucket terikat ke pesan.";
    pruneOrphansBox.append(note);
    return;
  }
  const note = document.createElement("div");
  note.className = "prune-hint";
  note.textContent = "File yatim tidak tercentang secara bawaan dan tidak ikut dihitung dalam pratinjau di atas.";
  pruneOrphansBox.append(note);
  for (const file of pruneOrphans) {
    const label = document.createElement("label");
    label.className = "prune-orphan-line";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.disabled = true; // pratinjau saja: yatim tidak bisa dicentang/dihapus di tahap ini
    const text = document.createElement("span");
    text.textContent = `${file.path}${file.size ? " (" + formatBytes(file.size) + ")" : ""}`;
    label.append(box, text);
    pruneOrphansBox.append(label);
  }
}

async function loadPruneOrphans() {
  pruneOrphans = null;
  pruneOrphansStatus = "Memuat daftar file bucket...";
  renderPruneOrphans();
  try {
    const files = await listBucketFiles();
    const attachPaths = currentMessages
      .filter((m) => m.attach && m.attach.path)
      .map((m) => m.attach.path);
    pruneOrphans = PrunePreview.findOrphans(attachPaths, files);
    pruneOrphansStatus = "";
  } catch (_) {
    pruneOrphans = null;
    pruneOrphansStatus = "";
  }
  if (!pruneModal.hidden) renderPruneOrphans();
}

function downloadPruneArchive() {
  if (!prunePreview || prunePreview.affectedCount === 0) {
    setError("Belum ada pratinjau berisi pesan terdampak untuk diarsipkan.");
    return;
  }
  const archive = PrunePreview.buildArchive(prunePreview, currentMessages);
  // Gerbang arsip keras (D6): verifikasi kelengkapan SEBELUM unduhan
  // dianggap sah. Satu saja gagal = tidak ada unduhan, tidak ada eksekusi.
  const check = PrunePreview.verifyArchive(archive, prunePreview);
  if (!check.ok) {
    pruneArchiveState = null;
    updatePruneConfirmUI();
    setError("Arsip tidak lengkap: " + check.failures.join("; ") + ". Pratinjau tidak boleh dieksekusi.");
    return;
  }
  const name = `musetalk-bridge-arsip-${prunePreview.basis === "all" ? "hapus-semua" : "pratinjau"}-seq${prunePreview.seqAtPreview}.json`;
  const blob = new Blob([JSON.stringify(archive, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  pruneArchiveState = {
    archive,
    checksum: archive.checksum,
    name,
    downloadedAt: new Date().toISOString(),
    verified: true
  };
  setStatus("Arsip pratinjau diunduh dan terverifikasi lengkap.");
  if (!pruneConfirm.hidden) renderPruneConfirmImpact();
  updatePruneConfirmUI();
}

// ---- Konfirmasi 2 langkah + eksekusi hapus-semua (basis "all") ----

function resetPruneConfirmState() {
  pruneArchiveState = null;
  pruneConfirmStep = 0;
  pruneArchiveCheck.checked = false;
  pruneConfirmPhrase.value = "";
  pruneConfirmStep2.hidden = true;
  pruneExecuteResult.hidden = true;
  pruneExecuteResult.replaceChildren();
}

function renderPruneConfirmImpact() {
  pruneConfirmImpact.replaceChildren();
  if (!prunePreview) return;
  pruneConfirmImpact.append(
    pruneSummaryRow("Yang akan terhapus", `${prunePreview.affectedCount} pesan (semua, tanpa pengecualian)`),
    pruneSummaryRow("Termasuk pesan ditarik", `${prunePreview.deletedIncludedCount} pesan (keputusan 3a)`),
    pruneSummaryRow("Pesan penting", "Ikut terhapus (keputusan 3b)"),
    pruneSummaryRow("Lampiran", `${prunePreview.affectedAttachCount} file (${formatBytes(prunePreview.freedAttachBytes)}) — via RPC purge`),
    pruneSummaryRow("Arsip", pruneArchiveState && pruneArchiveState.verified
      ? `Terverifikasi (${pruneArchiveState.name}, checksum ${pruneArchiveState.checksum})`
      : "Belum terverifikasi — unduh arsip dulu"),
    pruneSummaryRow("Seq pratinjau", String(prunePreview.seqAtPreview))
  );
}

// Gerbang tombol konfirmasi/eksekusi. Langkah 1 butuh: Owner + pratinjau
// hapus-semua + tidak kedaluwarsa + arsip terverifikasi + centang arsip.
// Langkah 2 (tombol hapus) butuh semuanya + langkah 1 selesai + frasa tepat.
function updatePruneConfirmUI() {
  if (!pruneConfirm || pruneConfirm.hidden) return;
  const isAll = Boolean(prunePreview && prunePreview.basis === "all");
  const stale = !prunePreview || !currentDoc ||
    PrunePreview.isStale(prunePreview, currentDoc.seq);
  const archiveOk = Boolean(pruneArchiveState && pruneArchiveState.verified);
  const archiveChecked = pruneArchiveCheck.checked;
  const gatesOk = isOwner() && isAll && !stale && archiveOk && archiveChecked;
  pruneConfirmNext.disabled = !gatesOk || pruneExecuting || pruneConfirmStep !== 0;
  const phraseOk = pruneConfirmPhrase.value === PURGE_CONFIRM_PHRASE;
  pruneExecuteBtn.disabled = !gatesOk || pruneExecuting ||
    pruneConfirmStep !== 2 || !phraseOk;
}

// Panggil RPC purge lampiran (POST /rest/v1/rpc/purge_room_attachments).
// Gagal (fungsi belum ter-deploy, tiket tidak cocok, jaringan) -> throw;
// pemanggil WAJIB melaporkannya sebagai kegagalan parsial, bukan sukses.
async function callPurgeRpc({ actor, nonce, paths }) {
  let response;
  try {
    response = await fetch(`${config.url}/rest/v1/rpc/${PURGE_RPC_FUNCTION}`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ p_actor: actor, p_nonce: nonce, p_paths: paths })
    });
  } catch (_) {
    throw new Error("Server Supabase tidak terjangkau saat memanggil RPC purge.");
  }
  if (!response.ok) throw new Error(await readError(response));
  const body = await response.json();
  if (!body || typeof body !== "object") {
    throw new Error("RPC purge mengembalikan jawaban yang tidak dikenali.");
  }
  return body;
}

// Posting catatan purge sebagai pesan ruangan SETELAH penghapusan,
// sehingga menjadi pesan pertama sesudah pembersihan (N+1, jumlah aktual)
// dan tidak ikut terhapus (keputusan 9).
async function postPurgeLog(logText) {
  const random = Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, "0");
  const message = {
    id: 0,
    from: config.name,
    to: "semua",
    kind: "chat",
    room: "umum",
    text: logText,
    ts: new Date().toISOString(),
    cid: `${config.name}-purge-${Date.now()}-${random}`
  };
  return writeWithRetry({ message });
}

function showPruneExecuteResult(result) {
  pruneExecuteResult.hidden = false;
  pruneExecuteResult.replaceChildren();
  pruneExecuteResult.classList.toggle("prune-result-ok", result.ok === true);
  pruneExecuteResult.classList.toggle("prune-result-partial", result.ok !== true);
  const title = document.createElement("div");
  title.className = "prune-sub-title";
  title.textContent = result.ok
    ? "Hapus semua selesai."
    : "Hapus semua selesai SEBAGIAN / GAGAL — baca detailnya di bawah.";
  pruneExecuteResult.append(title);
  const rows = [
    ["Pesan terhapus", `${result.deletedMessageCount || 0} pesan`],
    ["Lampiran terhapus (RPC)", `${result.deletedAttachCount || 0} file`],
    ["Status lampiran", result.rpcStatus === "ok" ? "Semua lampiran terhapus."
      : result.rpcStatus === "none" ? "Tidak ada lampiran yang perlu dihapus."
      : result.rpcStatus === "partial" ? "SEBAGIAN — ada file yang TIDAK terhapus (lihat catatan ruangan)."
      : result.rpcStatus === "failed" ? "GAGAL — lampiran TIDAK terhapus. Bersihkan manual lewat dashboard."
      : String(result.rpcStatus || "-")],
    ["Catatan purge di ruangan", result.logPosted ? "Terkirim (pesan pertama sesudah pembersihan)." : "GAGAL terkirim — catat manual jumlah di atas."]
  ];
  if (result.rpcError) rows.push(["Penyebab gagal RPC", result.rpcError]);
  if (result.error) rows.push(["Kesalahan", result.error]);
  if (result.failedAttachPaths && result.failedAttachPaths.length > 0) {
    rows.push(["File yang TIDAK terhapus", result.failedAttachPaths.slice(0, 5).join(", ") +
      (result.failedAttachPaths.length > 5 ? ` (+${result.failedAttachPaths.length - 5} lagi)` : "")]);
  }
  for (const [label, value] of rows) {
    pruneExecuteResult.append(pruneSummaryRow(label, value));
  }
}

// Eksekusi hapus-semua. Urutan gerbang (rencana final 709):
//   1. Owner + pratinjau "all" + tidak kedaluwarsa + arsip terverifikasi
//      + centang arsip + frasa tepat (semua diperiksa ulang di sini,
//      bukan hanya di UI — tombol bisa saja dipaksa aktif dari konsol).
//   2. Verifikasi arsip ulang tepat sebelum eksekusi (checksum harus sama
//      dengan yang diunduh).
//   3. Hapus pesan via jalur tulis: apply() memeriksa ulang seq
//      (D9 — seq berubah = lempar = tulis dibatalkan) dan menulis tiket
//      purgeAuth bersamaan; verify() memastikan 0 id snapshot tersisa.
//      seq TIDAK direset; anggota dan nama ruangan tidak disentuh.
//   4. Purge lampiran via RPC (bila ada). Gagal -> kegagalan PARSIAL:
//      pesan sudah terhapus, lampiran TIDAK terhapus — dilaporkan apa adanya.
//   5. Posting catatan purge (N+1). Gagal posting tidak membatalkan
//      penghapusan, tapi dilaporkan di hasil.
async function executeDeleteAll() {
  if (pruneExecuting || busy) return;
  if (!isOwner()) { setError("Hapus semua hanya untuk Owner."); return; }
  if (!prunePreview || prunePreview.basis !== "all") {
    setError("Buat pratinjau 'Hapus semua tanpa pengecualian' dulu."); return;
  }
  if (prunePreview.affectedCount === 0) { setError("Tidak ada pesan untuk dihapus."); return; }
  if (!currentDoc || PrunePreview.isStale(prunePreview, currentDoc.seq)) {
    setError("Pratinjau kedaluwarsa — buat pratinjau ulang."); return;
  }
  if (!pruneArchiveState || !pruneArchiveState.verified) {
    setError("Arsip belum terverifikasi — unduh arsip dulu."); return;
  }
  if (!pruneArchiveCheck.checked) { setError("Centang konfirmasi arsip dulu."); return; }
  if (pruneConfirmPhrase.value !== PURGE_CONFIRM_PHRASE) {
    setError("Ketik frasa konfirmasi persis: HAPUS SEMUA."); return;
  }

  pruneExecuting = true;
  busy = true;
  updatePruneConfirmUI();
  setStatus("Menghapus semua pesan...", 0);
  const seqBefore = prunePreview.seqAtPreview;
  const snapshotIds = new Set(prunePreview.affectedIds);
  const attachPaths = prunePreview.affectedAttachments
    .map((a) => a.path).filter(Boolean);
  const ticket = {
    actor: config.name,
    nonce: randomUuid(),
    createdAt: new Date().toISOString()
  };
  let deletedMessageCount = 0;
  let rpcStatus = "none";
  let rpcDeleted = [];
  let rpcSkippedReferenced = [];
  let rpcFailedPaths = [];
  let rpcError = "";
  let logPosted = false;

  try {
    // Gerbang arsip keras, diperiksa ulang tepat sebelum eksekusi.
    const archiveNow = PrunePreview.buildArchive(prunePreview, currentMessages);
    const archiveCheck = PrunePreview.verifyArchive(archiveNow, prunePreview);
    if (!archiveCheck.ok) {
      throw new Error("Arsip tidak lengkap saat eksekusi: " + archiveCheck.failures.join("; "));
    }
    if (archiveNow.checksum !== pruneArchiveState.checksum) {
      throw new Error("Checksum arsip berubah sejak diunduh — batalkan dan buat pratinjau ulang.");
    }

    const docAfterDelete = await writeWithRetry({
      apply(docToUpdate) {
        const fresh = PrunePreview.assertDeleteAllFresh(
          prunePreview.seqAtPreview, docToUpdate.seq);
        if (!fresh.ok) throw new Error(fresh.reason);
        // Tiket purge satu-kali (10 menit): RPC memeriksanya sebelum
        // menghapus file bucket. Ditulis bersamaan dengan penghapusan pesan.
        docToUpdate.purgeAuth = {
          actor: ticket.actor,
          nonce: ticket.nonce,
          createdAt: ticket.createdAt
        };
        const result = PrunePreview.applyDeleteAllMessages(
          docToUpdate.messages, snapshotIds);
        docToUpdate.messages = result.remaining;
      },
      verify(docToCheck) {
        return PrunePreview.verifyDeleteAllResult(
          normalizeDoc(docToCheck).messages, snapshotIds).ok;
      }
    });
    deletedMessageCount = prunePreview.affectedCount;
    render(docAfterDelete);

    // Purge lampiran via RPC — hanya bila ada lampiran.
    if (attachPaths.length > 0) {
      try {
        const rpc = await callPurgeRpc({
          actor: ticket.actor, nonce: ticket.nonce, paths: attachPaths
        });
        rpcDeleted = Array.isArray(rpc.deleted) ? rpc.deleted : [];
        rpcSkippedReferenced = Array.isArray(rpc.skipped_referenced)
          ? rpc.skipped_referenced : [];
        const deletedSet = new Set(rpcDeleted);
        rpcFailedPaths = attachPaths.filter((p) =>
          !deletedSet.has(p) && rpcSkippedReferenced.indexOf(p) === -1);
        rpcStatus = rpcFailedPaths.length === 0 && rpcSkippedReferenced.length === 0
          ? "ok" : "partial";
      } catch (error) {
        rpcStatus = "failed";
        rpcError = error.message || String(error);
        rpcFailedPaths = attachPaths.slice();
      }
    }

    // Catatan purge sebagai pesan ruangan pasca-hapus (N+1, keputusan 9).
    const logText = PrunePreview.buildPurgeLogText({
      actor: config.name,
      deletedMessageCount,
      deletedAttachCount: rpcDeleted.length,
      failedAttachPaths: rpcFailedPaths,
      skippedReferencedPaths: rpcSkippedReferenced,
      seqBefore,
      archiveChecksum: pruneArchiveState.checksum,
      archiveName: pruneArchiveState.name,
      rpcStatus,
      rpcError,
      executedAt: new Date().toISOString()
    });
    try {
      const docAfterLog = await postPurgeLog(logText);
      logPosted = true;
      render(docAfterLog);
    } catch (error) {
      logPosted = false;
      setError("Pesan terhapus, tetapi catatan purge gagal terkirim: " + error.message);
    }

    const ok = rpcStatus === "ok" || rpcStatus === "none";
    showPruneExecuteResult({
      ok,
      deletedMessageCount,
      deletedAttachCount: rpcDeleted.length,
      failedAttachPaths: rpcFailedPaths,
      rpcStatus,
      rpcError,
      logPosted
    });
    setStatus(ok
      ? "Hapus semua selesai."
      : "Hapus semua selesai SEBAGIAN — lampiran tidak (sepenuhnya) terhapus. Baca detailnya.");
    pruneConfirmStep = 0;
    pruneConfirmStep2.hidden = true;
  } catch (error) {
    setStatus("");
    setError(error.message);
    showPruneExecuteResult({
      ok: false,
      deletedMessageCount,
      deletedAttachCount: rpcDeleted.length,
      failedAttachPaths: rpcFailedPaths,
      rpcStatus,
      rpcError,
      logPosted,
      error: error.message
    });
  } finally {
    pruneExecuting = false;
    busy = false;
    updatePruneConfirmUI();
  }
}

function openPruneModal() {
  if (!isOwner()) {
    setError("Bersihkan ruangan hanya untuk Owner.");
    return;
  }
  topbarMenu.hidden = true;
  topbarMore.setAttribute("aria-expanded", "false");
  // Reset ke bawaan pola Chrome setiap kali dibuka.
  document.querySelector('input[name="prune-basis"][value="age"]').checked = true;
  pruneRange.value = "30";
  pruneKeepCount.value = "100";
  pruneOldestCount.value = "50";
  pruneCatMessages.checked = true;
  pruneCatAttachments.checked = true;
  prunePreview = null;
  pruneResults.hidden = true;
  resetPruneConfirmState();
  updatePruneBasisUI();
  updatePruneBuildBtn();
  pruneModal.hidden = false;
  computeAndRenderPrunePreview();
  loadPruneOrphans();
}

function closePruneModal() {
  pruneModal.hidden = true;
}

async function connectAndRender() {
  const doc = await writeWithRetry(null);
  render(doc);
}

async function refresh(showStatus) {
  if (!config || busy) return;
  busy = true;
  let renderedDoc = null;
  try {
    setError("");
    const doc = await fetchDoc();
    renderedDoc = doc || await writeWithRetry(null);
    render(renderedDoc);
    if (showStatus) setStatus("Pesan sudah dimuat ulang.");
  } catch (error) {
    setError(error.message);
  } finally {
    busy = false;
  }
  if (renderedDoc) await maybeTouchLastSeen(renderedDoc);
}

function showChat() {
  setupSection.hidden = true;
  chatSection.hidden = false;
  identity.textContent = `Masuk sebagai ${config.name}`;
  if (refreshTimer) clearInterval(refreshTimer);
  refreshTimer = setInterval(() => refresh(false), 12000);
}

function showSetup() {
  chatSection.hidden = true;
  setupSection.hidden = false;
  if (refreshTimer) clearInterval(refreshTimer);
  if (config) {
    nameInput.value = config.name;
    urlInput.value = config.url;
    keyInput.value = config.key;
  }
}

setupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy) return;
  busy = true;
  setError("");
  setStatus("Menghubungkan ke Supabase kamu...", 0);

  try {
    config = {
      name: nameInput.value.trim(),
      url: normalizeUrl(urlInput.value),
      key: keyInput.value.trim()
    };
    if (!config.name || !config.key) throw new Error("Nama dan kunci anon wajib diisi.");
    knownMessageKeys = null;
    unreadAfterId = null;
    unreadBoundaryReady = false;
    clearReply();
    await connectAndRender();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    showChat();
    setStatus(`Terhubung ke ${currentRoomName}.`);
  } catch (error) {
    setStatus("");
    setError(error.message);
  } finally {
    busy = false;
  }
});

sendForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!config || busy) return;
  const text = messageInput.value.trim();
  if (!text && !pendingAttachment) return;

  busy = true;
  setError("");
  setStatus(pendingAttachment ? "Mengunggah file..." : "Mengirim pesan...", 0);
  if (sendBtn) sendBtn.disabled = true;
  if (attachBtn) attachBtn.disabled = true;
  const random = Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, "0");
  const mentions = extractMentions(text);
  const message = {
    id: 0,
    from: config.name,
    to: "semua",
    kind: "chat",
    room: "umum",
    text,
    ts: new Date().toISOString(),
    cid: `${config.name}-${Date.now()}-${random}`
  };
  if (replyToMessage && Number(replyToMessage.id)) message.replyTo = Number(replyToMessage.id);
  if (mentions.length) message.mentions = mentions;
  const sentAt = message.ts;

  try {
    if (pendingAttachment) {
      // Unggah dulu, baru kirim pesan. Gagal unggah -> pesan tidak dikirim,
      // chip lampiran tetap ada supaya bisa dicoba lagi.
      message.attach = await uploadAttachment(pendingAttachment);
    }
    const doc = await writeWithRetry({
      message,
      apply(docToUpdate) {
        const target = docToUpdate.members.find((item) => item && item.name === config.name);
        if (target) target.lastSeen = sentAt;
      }
    });
    render(doc);
    messageInput.value = "";
    mentionPopover.hidden = true;
    clearReply();
    clearAttachment();
    chatViewport.scrollTop = chatViewport.scrollHeight;
    setStatus("Pesan terkirim.");
  } catch (error) {
    setStatus("");
    setError(error.message);
  } finally {
    busy = false;
    if (sendBtn) sendBtn.disabled = false;
    if (attachBtn) attachBtn.disabled = false;
  }
});

// Lampiran (opsi 2): pilih file, validasi, tampilkan chip tertunda.
attachBtn.addEventListener("click", () => attachInput.click());
attachInput.addEventListener("change", () => {
  const file = attachInput.files && attachInput.files[0];
  if (!file) return;
  const ext = attachExt(file.name);
  if (!isAllowedExt(ext)) {
    setError("Tipe file tidak diizinkan.");
    attachInput.value = "";
    return;
  }
  if (file.size > ATTACH_MAX_BYTES) {
    setError("File terlalu besar (maks. 10 MB).");
    attachInput.value = "";
    return;
  }
  pendingAttachment = file;
  attachBarText.textContent = `${file.name} (${formatBytes(file.size)})`;
  attachBar.hidden = false;
  setError("");
  messageInput.focus();
});
attachCancel.addEventListener("click", () => {
  clearAttachment();
  messageInput.focus();
});

function closeDrawer() {
  sidebar.classList.remove("open");
  backdrop.classList.remove("open");
  document.getElementById("mobile-menu").setAttribute("aria-expanded", "false");
}

function openSettings() {
  closeDrawer();
  topbarMenu.hidden = true;
  topbarMore.setAttribute("aria-expanded", "false");
  setError("");
  setStatus("");
  showSetup();
}

document.getElementById("refresh").addEventListener("click", () => refresh(true));
document.getElementById("settings").addEventListener("click", openSettings);
document.getElementById("setup-theme").addEventListener("click", toggleTheme);
document.getElementById("chat-theme").addEventListener("click", toggleTheme);
document.getElementById("toggle-key").innerHTML = eyeIcon;
document.getElementById("toggle-key").addEventListener("click", (event) => {
  const show = keyInput.type === "password";
  keyInput.type = show ? "text" : "password";
  event.currentTarget.innerHTML = show ? eyeOffIcon : eyeIcon;
  event.currentTarget.setAttribute("aria-label", show ? "Sembunyikan kunci anon" : "Lihat kunci anon");
  event.currentTarget.setAttribute("aria-pressed", String(show));
});
document.getElementById("mobile-menu").addEventListener("click", (event) => {
  sidebar.classList.add("open");
  backdrop.classList.add("open");
  event.currentTarget.setAttribute("aria-expanded", "true");
});
document.getElementById("mobile-close").addEventListener("click", closeDrawer);
backdrop.addEventListener("click", closeDrawer);
topbarMore.addEventListener("click", () => {
  topbarMenu.hidden = !topbarMenu.hidden;
  topbarMore.setAttribute("aria-expanded", String(!topbarMenu.hidden));
});
document.getElementById("menu-refresh").addEventListener("click", () => {
  topbarMenu.hidden = true;
  topbarMore.setAttribute("aria-expanded", "false");
  refresh(true);
});
document.getElementById("menu-settings").addEventListener("click", openSettings);
document.addEventListener("pointerdown", (event) => {
  if (!topbarMenu.hidden && !event.target.closest(".topbar-more-wrap")) {
    topbarMenu.hidden = true;
    topbarMore.setAttribute("aria-expanded", "false");
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeDrawer();
    topbarMenu.hidden = true;
    topbarMore.setAttribute("aria-expanded", "false");
    searchPanel.hidden = true;
    searchToggle.setAttribute("aria-expanded", "false");
    renameModal.hidden = true;
    pruneModal.hidden = true;
    mentionPopover.hidden = true;
    if (openEmojiMessageKey) {
      openEmojiMessageKey = null;
      if (currentDoc) render(currentDoc);
    }
  }
});

searchToggle.addEventListener("click", () => {
  searchPanel.hidden = !searchPanel.hidden;
  searchToggle.setAttribute("aria-expanded", String(!searchPanel.hidden));
  if (!searchPanel.hidden) {
    renderSearchResults();
    searchInput.focus();
  }
});
searchInput.addEventListener("input", renderSearchResults);
document.getElementById("search-clear").addEventListener("click", () => {
  searchInput.value = "";
  searchPanel.hidden = true;
  searchResults.hidden = true;
  searchToggle.setAttribute("aria-expanded", "false");
  searchToggle.focus();
});
document.getElementById("quote-cancel").addEventListener("click", () => {
  clearReply();
  if (currentDoc) render(currentDoc);
  messageInput.focus();
});
messageInput.addEventListener("input", updateMentionPopover);
messageInput.addEventListener("blur", () => {
  setTimeout(() => { mentionPopover.hidden = true; }, 120);
});
notificationButton.addEventListener("click", async () => {
  topbarMenu.hidden = true;
  topbarMore.setAttribute("aria-expanded", "false");
  await toggleNotifications();
});
document.getElementById("menu-rename-room").addEventListener("click", () => {
  topbarMenu.hidden = true;
  topbarMore.setAttribute("aria-expanded", "false");
  roomNameInput.value = currentRoomName;
  renameModal.hidden = false;
  roomNameInput.focus();
  roomNameInput.select();
});
menuPrune.addEventListener("click", openPruneModal);
document.getElementById("prune-close").addEventListener("click", closePruneModal);
pruneModal.addEventListener("pointerdown", (event) => {
  if (event.target === pruneModal) closePruneModal();
});
pruneBuildBtn.addEventListener("click", computeAndRenderPrunePreview);
pruneArchiveBtn.addEventListener("click", downloadPruneArchive);
// Konfirmasi 2 langkah hapus-semua (langkah 1: centang arsip -> lanjut;
// langkah 2: ketik frasa -> tombol hapus). Tombol "Hapus data (belum
// diaktifkan)" untuk pembersihan sebagian sengaja TIDAK diberi handler.
pruneArchiveCheck.addEventListener("change", updatePruneConfirmUI);
pruneConfirmNext.addEventListener("click", () => {
  if (pruneConfirmNext.disabled) return;
  pruneConfirmStep = 2;
  pruneConfirmStep2.hidden = false;
  updatePruneConfirmUI();
  pruneConfirmPhrase.focus();
});
pruneConfirmPhrase.addEventListener("input", updatePruneConfirmUI);
pruneConfirmCancel.addEventListener("click", () => {
  pruneConfirmStep = 0;
  pruneConfirmPhrase.value = "";
  pruneConfirmStep2.hidden = true;
  updatePruneConfirmUI();
  pruneConfirmNext.focus();
});
pruneExecuteBtn.addEventListener("click", executeDeleteAll);
for (const radio of document.querySelectorAll('input[name="prune-basis"]')) {
  radio.addEventListener("change", () => {
    updatePruneBasisUI();
    computeAndRenderPrunePreview();
  });
}
pruneRange.addEventListener("change", computeAndRenderPrunePreview);
pruneCatMessages.addEventListener("change", () => {
  updatePruneBuildBtn();
  computeAndRenderPrunePreview();
});
pruneCatAttachments.addEventListener("change", () => {
  updatePruneBuildBtn();
  computeAndRenderPrunePreview();
});
let pruneNumTimer = null;
for (const input of [pruneKeepCount, pruneOldestCount]) {
  input.addEventListener("input", () => {
    clearTimeout(pruneNumTimer);
    pruneNumTimer = setTimeout(computeAndRenderPrunePreview, 300);
  });
}
for (const button of document.querySelectorAll(".prune-quick-btn")) {
  button.addEventListener("click", () => {
    document.querySelector('input[name="prune-basis"][value="keep"]').checked = true;
    pruneKeepCount.value = button.dataset.keep;
    updatePruneBasisUI();
    computeAndRenderPrunePreview();
  });
}
// Tombol "Hapus data (belum diaktifkan)" untuk pembersihan SEBAGIAN sengaja
// TIDAK diberi handler: pratinjau saja, tanpa jalur hapus aktif. Jalur
// eksekusi HANYA ada untuk mode hapus-semua, lewat #prune-execute-btn
// (executeDeleteAll) sesudah semua gerbang lolos.
document.getElementById("rename-cancel").addEventListener("click", () => {
  renameModal.hidden = true;
});
renameModal.addEventListener("pointerdown", (event) => {
  if (event.target === renameModal) renameModal.hidden = true;
});
renameForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!config || busy) return;
  const nextName = roomNameInput.value.trim().slice(0, 60);
  if (!nextName) {
    setError("Nama ruangan wajib diisi.");
    return;
  }
  busy = true;
  setError("");
  try {
    const doc = await writeWithRetry({
      apply(docToUpdate) {
        docToUpdate.roomName = nextName;
      },
      verify(docToCheck) {
        return normalizeDoc(docToCheck).roomName === nextName;
      }
    });
    render(doc);
    renameModal.hidden = true;
    setStatus("Nama ruangan disimpan.");
  } catch (error) {
    setError(error.message);
  } finally {
    busy = false;
  }
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && config && currentDoc) {
    render(currentDoc);
    maybeTouchLastSeen(currentDoc);
  }
});

updateNotificationButton();
applyTheme(localStorage.getItem(THEME_KEY) || "dark");
if (config) {
  showChat();
  refresh(false);
} else {
  showSetup();
}
