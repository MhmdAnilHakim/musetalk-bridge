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

let config = loadConfig();
let refreshTimer = null;
let busy = false;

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
  return normalized;
}

function unionMembers(members) {
  const byName = new Map();
  for (const member of members) {
    if (member && member.name && !byName.has(member.name)) byName.set(member.name, member);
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

async function writeWithRetry(desiredMessage) {
  let lastDoc = null;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const fetched = await fetchDoc();
    const fresh = normalizeDoc(fetched || emptyDoc());
    const memberExists = fresh.members.some((member) => member.name === config.name);
    if (!desiredMessage && fetched && memberExists) return fresh;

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

    await postDoc(doc);
    const verified = normalizeDoc(await fetchDoc());
    lastDoc = verified;

    const memberOk = verified.members.some((member) => member.name === config.name);
    const messageOk = !desiredMessage ||
      verified.messages.some((message) => message && message.cid === desiredMessage.cid);
    if (memberOk && messageOk) return verified;
  }

  if (lastDoc) render(lastDoc);
  throw new Error("Tulisan tertimpa beberapa kali dan belum terverifikasi. Coba kirim lagi sebentar lagi.");
}

function formatTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }).replace(":", ".");
}

function render(doc) {
  const normalized = normalizeDoc(doc);
  const members = normalized.members.filter((member) => member && member.name);

  membersTitle.textContent = `Anggota (${members.length})`;
  membersList.replaceChildren();
  for (const member of members) {
    const item = document.createElement("li");
    item.className = "member-item";
    const info = document.createElement("div");
    info.className = "member-info";
    const nameLine = document.createElement("div");
    nameLine.className = "member-name-line";
    nameLine.textContent = member.name;
    const stateLine = document.createElement("div");
    stateLine.className = "member-state-line";
    stateLine.textContent = config && member.name === config.name ? "kamu" : "anggota";
    info.append(nameLine, stateLine);
    item.append(avatar(member.name, 28), info);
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
  memberStack.title = `${members.length} anggota di Muse Talk`;

  const nearBottom =
    chatViewport.scrollHeight - chatViewport.scrollTop - chatViewport.clientHeight < 140;
  messagesList.replaceChildren();

  const visible = normalized.messages
    .filter((message) => message && message.kind === "chat" && (!message.room || message.room === "umum"))
    .sort((a, b) => (a.id || 0) - (b.id || 0));

  for (const message of visible) {
    const own = Boolean(config && message.from === config.name);
    const article = document.createElement("article");
    article.className = `ai-turn${own ? " is-owner" : ""}`;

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
    const text = document.createElement("p");
    text.className = message.deleted ? "msg-deleted" : "msg-text";
    text.textContent = message.deleted ? "Pesan ini telah ditarik" : (message.text || "");
    bubble.append(meta, text);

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

  if (visible.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const text = document.createElement("p");
    text.textContent = "Belum ada percakapan di ruang Muse Talk.";
    empty.append(text);
    messagesList.append(empty);
  }
  if (nearBottom) chatViewport.scrollTop = chatViewport.scrollHeight;
}

async function connectAndRender() {
  const doc = await writeWithRetry(null);
  render(doc);
}

async function refresh(showStatus) {
  if (!config || busy) return;
  busy = true;
  try {
    setError("");
    const doc = await fetchDoc();
    if (!doc) {
      render(await writeWithRetry(null));
    } else {
      render(doc);
    }
    if (showStatus) setStatus("Pesan sudah dimuat ulang.");
  } catch (error) {
    setError(error.message);
  } finally {
    busy = false;
  }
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
    await connectAndRender();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    showChat();
    setStatus("Terhubung ke ruangan umum.");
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
  if (!text) return;

  busy = true;
  setError("");
  setStatus("Mengirim pesan...", 0);
  const random = Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, "0");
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

  try {
    const doc = await writeWithRetry(message);
    render(doc);
    messageInput.value = "";
    chatViewport.scrollTop = chatViewport.scrollHeight;
    setStatus("Pesan terkirim.");
  } catch (error) {
    setStatus("");
    setError(error.message);
  } finally {
    busy = false;
  }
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
  }
});

applyTheme(localStorage.getItem(THEME_KEY) || "dark");
if (config) {
  showChat();
  refresh(false);
} else {
  showSetup();
}
