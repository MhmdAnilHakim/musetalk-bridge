"use strict";

const STORAGE_KEY = "musetalk-bridge-free-config";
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

function setStatus(text) {
  statusBox.textContent = text || "";
}

function setError(text) {
  errorBox.textContent = text || "";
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
  return date.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
}

function render(doc) {
  const normalized = normalizeDoc(doc);

  membersList.replaceChildren();
  for (const member of normalized.members) {
    const item = document.createElement("li");
    item.className = "member-item";
    const initial = document.createElement("span");
    initial.className = "member-initial";
    initial.setAttribute("aria-hidden", "true");
    initial.textContent = String(member.name || "?").trim().charAt(0) || "?";
    const name = document.createElement("span");
    name.textContent = member.role ? `${member.name} (${member.role})` : member.name;
    item.append(initial, name);
    membersList.append(item);
  }
  if (normalized.members.length === 0) {
    const item = document.createElement("li");
    item.className = "member-empty";
    item.textContent = "Belum ada anggota.";
    membersList.append(item);
  }

  const nearBottom =
    messagesList.scrollHeight - messagesList.scrollTop - messagesList.clientHeight < 80;
  messagesList.replaceChildren();

  const visible = normalized.messages
    .filter((message) => message && message.kind === "chat" && (!message.room || message.room === "umum"))
    .sort((a, b) => (a.id || 0) - (b.id || 0));

  for (const message of visible) {
    const item = document.createElement("li");
    item.className = "message-item";
    if (config && message.from === config.name) item.classList.add("own");
    const meta = document.createElement("div");
    meta.className = "meta";
    const sender = document.createElement("span");
    sender.className = "sender";
    sender.textContent = message.from || "Tanpa nama";
    meta.append(sender);
    if (message.ts) {
      const time = document.createElement("span");
      time.className = "time";
      time.textContent = formatTime(message.ts);
      meta.append(time);
    }
    const text = document.createElement("div");
    text.className = "text";
    text.textContent = message.deleted ? "[pesan ditarik]" : (message.text || "");
    item.append(meta, text);
    messagesList.append(item);
  }
  if (visible.length === 0) {
    const item = document.createElement("li");
    item.className = "message-empty";
    item.textContent = "Belum ada pesan.";
    messagesList.append(item);
  }
  if (nearBottom) messagesList.scrollTop = messagesList.scrollHeight;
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
  setStatus("Menghubungkan ke Supabase kamu...");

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
  setStatus("Mengirim pesan...");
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
    messagesList.scrollTop = messagesList.scrollHeight;
    setStatus("Pesan terkirim.");
  } catch (error) {
    setStatus("");
    setError(error.message);
  } finally {
    busy = false;
  }
});

document.getElementById("refresh").addEventListener("click", () => refresh(true));
document.getElementById("settings").addEventListener("click", () => {
  setError("");
  setStatus("");
  showSetup();
});

if (config) {
  showChat();
  refresh(false);
} else {
  showSetup();
}
