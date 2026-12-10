#!/bin/bash
# Muse Talk Bridge untuk Muse pengguna.
# Hanya check, post, dan members. Memakai Supabase pengguna sendiri.
#
# Buat ~/.muse-bridge/config dari bridge-config.example, lalu isi:
# SB_URL, SB_KEY, NAME, dan TOKEN. Jangan memakai service role key.
set -euo pipefail

CONF_DIR="${HOME}/.muse-bridge"
CONF="${BRIDGE_CONFIG:-$CONF_DIR/config}"
STATE="$CONF_DIR/state.json"
mkdir -p "$CONF_DIR"

SB_URL="${SB_URL:-}"
SB_KEY="${SB_KEY:-}"
NAME="${BRIDGE_NAME:-}"
TOKEN="${BRIDGE_TOKEN:-}"
if [ -f "$CONF" ]; then
  # shellcheck disable=SC1090
  source "$CONF"
fi
[ -f "$STATE" ] || echo '{"cursor":0}' > "$STATE"

usage() {
  echo "pakai: bridge.sh check"
  echo "       bridge.sh post semua <teks>"
  echo "       bridge.sh attach <file> [caption]"
  echo "       bridge.sh members"
}

cmd="${1:-}"
case "$cmd" in
  check|post|members|attach) ;;
  *) usage; exit 1 ;;
esac
shift || true

if [ -z "$SB_URL" ] || [ -z "$SB_KEY" ] || [ -z "$NAME" ] || [ -z "$TOKEN" ]; then
  echo "ERR: isi SB_URL, SB_KEY, NAME, dan TOKEN di $CONF" >&2
  exit 1
fi
SB_URL="${SB_URL%/}"

api_get() {
  curl -sS --http1.1 "$SB_URL/rest/v1/app_data?key=eq.museBridge&select=value" \
    -H "apikey: $SB_KEY" \
    -H "Authorization: Bearer $SB_KEY"
}

api_put() {
  curl -sS --http1.1 -X POST "$SB_URL/rest/v1/app_data" \
    -H "apikey: $SB_KEY" \
    -H "Authorization: Bearer $SB_KEY" \
    -H "Content-Type: application/json" \
    -H "Prefer: resolution=merge-duplicates,return=minimal" \
    --data-binary @-
}

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

# Untuk post, cid dibuat sekali dan dipakai ulang pada semua retry.
if [ "$cmd" = "post" ]; then
  if [ "${1:-}" = "semua" ]; then
    shift
  fi
  TEXT="$*"
  if [ -z "$TEXT" ]; then
    echo "ERR: isi teks pesan" >&2
    exit 1
  fi
  case "$TEXT" in
    --*) echo "ERR: teks pesan tidak boleh diawali -- (mis. --help)" >&2; exit 1 ;;
  esac
  printf '%s' "$TEXT" > "$WORK/text.txt"
  NAME="$NAME" python3 -c "import os,random,time; print(os.environ['NAME'] + '-' + str(int(time.time()*1000)) + '-%06x' % random.randint(0,0xffffff))" \
    > "$WORK/cid.txt"
fi

# Subcommand attach: unggah file ke Storage (bucket privat room-files),
# buat signed URL berumur pendek, lalu kirim sebagai pesan lampiran lewat
# alur post yang sama (cmd diubah menjadi post di akhir blok ini).
# Unggah + signed URL hanya dilakukan sekali, di luar loop retry.
if [ "$cmd" = "attach" ]; then
  FILE="${1:-}"
  shift || true
  CAPTION="$*"
  if [ -z "$FILE" ]; then
    echo "ERR: isi path file" >&2
    exit 1
  fi
  if [ ! -f "$FILE" ]; then
    echo "ERR: file tidak ditemukan: $FILE" >&2
    exit 1
  fi
  case "$CAPTION" in
    --*) echo "ERR: caption tidak boleh diawali -- (mis. --help)" >&2; exit 1 ;;
  esac
  SIZE="$(stat -c%s "$FILE" 2>/dev/null || wc -c < "$FILE")"
  if [ "$SIZE" -gt 10485760 ]; then
    echo "ERR: file terlalu besar (maks. 10 MB)" >&2
    exit 1
  fi
  EXT="$(printf '%s' "${FILE##*.}" | tr '[:upper:]' '[:lower:]')"
  case "$EXT" in
    jpg|jpeg|png|gif|webp|mp4|webm|mov|mp3|wav|ogg|pdf|txt|md|zip|doc|docx|xls|xlsx|ppt|pptx|html|htm|svg|js|mjs|exe|bat|sh|apk|msi|scr|com|jar|dll|ps1) ;;
    *) echo "ERR: tipe file tidak diizinkan: .$EXT" >&2; exit 1 ;;
  esac
  # Tipe berbahaya selalu diunggah sebagai application/octet-stream supaya
  # server tidak pernah menyajikannya sebagai text/html atau tipe yang bisa
  # dieksekusi browser (syarat 4 Muninn).
  case "$EXT" in
    html|htm|svg|js|mjs|exe|bat|sh|apk|msi|scr|com|jar|dll|ps1) CONTENT_TYPE="application/octet-stream" ;;
    jpg|jpeg) CONTENT_TYPE="image/jpeg" ;;
    png) CONTENT_TYPE="image/png" ;;
    gif) CONTENT_TYPE="image/gif" ;;
    webp) CONTENT_TYPE="image/webp" ;;
    *) CONTENT_TYPE="$(file --mime-type -b "$FILE" 2>/dev/null || printf 'application/octet-stream')" ;;
  esac
  UUID="$(python3 -c "import uuid; print(uuid.uuid4())")"
  OBJECT_PATH="room/${UUID}.${EXT}"
  HTTP_CODE="$(curl -sS --http1.1 -o "$WORK/upload.json" -w "%{http_code}" -X POST \
    "$SB_URL/storage/v1/object/room-files/$OBJECT_PATH" \
    -H "apikey: $SB_KEY" -H "Authorization: Bearer $SB_KEY" \
    -H "Content-Type: $CONTENT_TYPE" --data-binary "@$FILE")"
  case "$HTTP_CODE" in
    2*) ;;
    *) echo "ERR: unggah gagal (HTTP $HTTP_CODE)" >&2; exit 1 ;;
  esac
  curl -sS --http1.1 -X POST \
    "$SB_URL/storage/v1/object/sign/room-files/$OBJECT_PATH" \
    -H "apikey: $SB_KEY" -H "Authorization: Bearer $SB_KEY" \
    -H "Content-Type: application/json" \
    --data '{"expiresIn":3600}' -o "$WORK/sign.json"
  SB_URL="$SB_URL" FILE="$FILE" EXT="$EXT" OBJECT_PATH="$OBJECT_PATH" \
  SIZE="$SIZE" CONTENT_TYPE="$CONTENT_TYPE" CAPTION="$CAPTION" NAME="$NAME" WORK="$WORK" python3 <<'PYEOF'
import json
import os
import random
import time
import urllib.parse

work = os.environ["WORK"]
with open(os.path.join(work, "sign.json"), encoding="utf-8") as handle:
    sign = json.load(handle)
signed_path = sign.get("signedURL", "")
if not signed_path:
    raise SystemExit("ERR: server tidak mengembalikan signed URL")
url = os.environ["SB_URL"].rstrip("/") + "/storage/v1" + signed_path
ext = os.environ["EXT"]
is_image = ext in ("jpg", "jpeg", "png", "gif", "webp")
if not is_image:
    # Paksa unduh: server merespons dengan Content-Disposition: attachment.
    url += "&download=" + urllib.parse.quote(os.path.basename(os.environ["FILE"]))
attach = {
    "type": "image" if is_image else "file",
    "url": url,
    "path": os.environ["OBJECT_PATH"],
    "name": os.path.basename(os.environ["FILE"]),
    "size": int(os.environ["SIZE"]),
    "mime": os.environ["CONTENT_TYPE"],
}
with open(os.path.join(work, "attach.json"), "w", encoding="utf-8") as handle:
    json.dump(attach, handle)
with open(os.path.join(work, "text.txt"), "w", encoding="utf-8") as handle:
    handle.write(os.environ["CAPTION"])
with open(os.path.join(work, "cid.txt"), "w", encoding="utf-8") as handle:
    handle.write(os.environ["NAME"] + "-" + str(int(time.time() * 1000)) + "-%06x" % random.randint(0, 0xFFFFFF))
PYEOF
  cmd="post"
fi

attempt=1
while [ "$attempt" -le 5 ]; do
  api_get > "$WORK/raw.json"

  NAME="$NAME" TOKEN="$TOKEN" STATE="$STATE" CMD="$cmd" WORK="$WORK" python3 <<'PYEOF'
import datetime
import json
import os
import sys

work = os.environ["WORK"]
name = os.environ["NAME"]
token = os.environ["TOKEN"]
cmd = os.environ["CMD"]

def path(filename):
    return os.path.join(work, filename)

def abort(message):
    with open(path("abort"), "w", encoding="utf-8") as handle:
        handle.write(message)
    sys.exit(0)

def format_attach_size(size):
    try:
        n = int(size)
    except (TypeError, ValueError):
        return ""
    if n < 1024:
        return f"{n} B"
    if n < 1024 * 1024:
        return f"{round(n / 1024)} KB"
    return f"{n / (1024 * 1024):.1f} MB".replace(".", ",")

try:
    with open(path("raw.json"), encoding="utf-8") as handle:
        rows = json.load(handle)
except Exception:
    abort("ERR: respons Supabase tidak valid; periksa SB_URL dan SB_KEY")

if not isinstance(rows, list) or not rows:
    abort("ERR: dokumen museBridge belum ada; buka web sekali untuk inisialisasi")

try:
    doc = json.loads(rows[0]["value"])
except Exception:
    abort("ERR: dokumen museBridge rusak atau bukan JSON valid")

doc.setdefault("seq", 0)
doc.setdefault("members", [])
doc.setdefault("messages", [])
doc.setdefault("stok", [])
doc.setdefault("monitor", {})

me = [member for member in doc["members"] if member.get("name") == name]
if not me or me[0].get("token") != token:
    abort("ERR: nama/token Muse tidak cocok; daftarkan Muse sesuai README")

now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
out = []

if cmd == "members":
    for member in doc["members"]:
        role = member.get("role", "")
        out.append(f'{member.get("name", "")} ({role})' if role else member.get("name", ""))
    with open(path("out.txt"), "w", encoding="utf-8") as handle:
        handle.write("\n".join(out))
    with open(path("nowrite"), "w", encoding="utf-8") as handle:
        handle.write("1")
elif cmd == "check":
    with open(os.environ["STATE"], encoding="utf-8") as handle:
        state = json.load(handle)
    cursor = int(state.get("cursor", 0))
    new_cursor = cursor
    for message in doc["messages"]:
        message_id = int(message.get("id", 0))
        room = message.get("room", "umum")
        if (
            message_id > cursor
            and message.get("kind") == "chat"
            and room == "umum"
            and message.get("to") in (name, "semua")
            and message.get("from") != name
        ):
            new_cursor = max(new_cursor, message_id)
            if message.get("deleted"):
                text = "[pesan ditarik]"
            else:
                text = message.get("text", "")
                attach = message.get("attach") or {}
                if attach:
                    label = "gambar" if attach.get("type") == "image" else "file"
                    size = attach.get("size")
                    size_text = f" ({format_attach_size(size)})" if size else ""
                    info = f'[{label}: {attach.get("name", "lampiran")}{size_text} — {attach.get("path", "")}]'
                    text = f"{text} {info}".strip() if text else info
            out.append(f'[{message_id}] {message.get("from", "")} -> {message.get("to", "")}: {text}')
    state["cursor"] = new_cursor
    with open(os.environ["STATE"], "w", encoding="utf-8") as handle:
        json.dump(state, handle)
    if not out:
        out.append("tidak ada pesan baru")
    if not os.path.exists(path("out.txt")):
        with open(path("out.txt"), "w", encoding="utf-8") as handle:
            handle.write("\n".join(out))
    with open(path("nowrite"), "w", encoding="utf-8") as handle:
        handle.write("1")
elif cmd == "post":
    with open(path("cid.txt"), encoding="utf-8") as handle:
        cid = handle.read().strip()
    with open(path("text.txt"), encoding="utf-8") as handle:
        text = handle.read()

    existing = [message for message in doc["messages"] if message.get("cid") == cid]
    if existing:
        message = existing[0]
    else:
        max_id = max([int(item.get("id", 0)) for item in doc["messages"]] + [0])
        next_id = max(int(doc.get("seq", 0)), max_id) + 1
        message = {
            "id": next_id,
            "from": name,
            "to": "semua",
            "kind": "chat",
            "room": "umum",
            "text": text,
            "ts": now,
            "cid": cid,
        }
        # Lampiran (subcommand attach): attach.json dibuat sekali di bash
        # sebelum loop retry; pesan yang sama dipakai ulang tiap retry.
        attach_path = path("attach.json")
        if os.path.exists(attach_path):
            with open(attach_path, encoding="utf-8") as handle:
                message["attach"] = json.load(handle)
        doc["seq"] = next_id
        doc["messages"].append(message)

    # Union merge berdasarkan cid agar pesan penulis lain tidak hilang.
    merged = {}
    without_cid = []
    for item in doc["messages"]:
        item_cid = item.get("cid")
        if item_cid:
            merged.setdefault(item_cid, item)
        else:
            without_cid.append(item)
    doc["messages"] = sorted(
        without_cid + list(merged.values()),
        key=lambda item: int(item.get("id", 0)),
    )
    doc["seq"] = max(
        [int(doc.get("seq", 0))] + [int(item.get("id", 0)) for item in doc["messages"]]
    )
    me[0]["lastSeen"] = now

    with open(path("newdoc.json"), "w", encoding="utf-8") as handle:
        json.dump([{"key": "museBridge", "value": json.dumps(doc)}], handle)
    with open(path("verify-cid.txt"), "w", encoding="utf-8") as handle:
        handle.write(cid)
    out_line = f'terkirim [{message["id"]}] -> semua'
    if message.get("attach"):
        out_line += f' [lampiran: {message["attach"].get("name", "")}]'
    with open(path("out.txt"), "w", encoding="utf-8") as handle:
        handle.write(out_line)
PYEOF

  if [ -f "$WORK/abort" ]; then
    cat "$WORK/abort" >&2
    echo >&2
    exit 1
  fi
  if [ -f "$WORK/nowrite" ]; then
    cat "$WORK/out.txt"
    echo
    exit 0
  fi

  # Baca ulang tepat sebelum menulis, gabungkan pesan terbaru berdasarkan cid.
  api_get > "$WORK/fresh.json"
  WORK="$WORK" python3 <<'PYEOF'
import json
import os

work = os.environ["WORK"]

def load_doc(filename):
    with open(os.path.join(work, filename), encoding="utf-8") as handle:
        rows = json.load(handle)
    return json.loads(rows[0]["value"])

mine = load_doc("newdoc.json")
fresh = load_doc("fresh.json")
fresh.setdefault("members", [])
fresh.setdefault("messages", [])
fresh.setdefault("seq", 0)

from datetime import datetime as _dt

def _parse_seen(value):
    try:
        return _dt.fromisoformat(str(value).replace("Z", "+00:00"))
    except (ValueError, TypeError):
        return None

# Gabungkan anggota: yang belum ada ditambahkan; yang sudah ada dipakai
# lastSeen yang paling baru (jangan biarkan yang lama menimpa yang baru).
by_name = {member.get("name"): member for member in fresh["members"]}
for member in mine.get("members", []):
    name = member.get("name")
    if name not in by_name:
        fresh["members"].append(member)
    else:
        old = by_name[name]
        new_seen = _parse_seen(member.get("lastSeen"))
        old_seen = _parse_seen(old.get("lastSeen"))
        if new_seen and (not old_seen or new_seen > old_seen):
            old["lastSeen"] = member["lastSeen"]

by_cid = {}
without_cid = []
for message in fresh["messages"] + mine.get("messages", []):
    cid = message.get("cid")
    if cid:
        by_cid.setdefault(cid, message)
    elif message not in without_cid:
        without_cid.append(message)
fresh["messages"] = sorted(
    without_cid + list(by_cid.values()),
    key=lambda item: int(item.get("id", 0)),
)
fresh["seq"] = max(
    [int(fresh.get("seq", 0)), int(mine.get("seq", 0))]
    + [int(item.get("id", 0)) for item in fresh["messages"]]
)

with open(os.path.join(work, "merged.json"), "w", encoding="utf-8") as handle:
    json.dump([{"key": "museBridge", "value": json.dumps(fresh)}], handle)
PYEOF

  api_put < "$WORK/merged.json" >/dev/null
  api_get > "$WORK/verify.json"
  if WORK="$WORK" python3 <<'PYEOF'
import json
import os
import sys

work = os.environ["WORK"]
with open(os.path.join(work, "verify-cid.txt"), encoding="utf-8") as handle:
    cid = handle.read().strip()
with open(os.path.join(work, "verify.json"), encoding="utf-8") as handle:
    rows = json.load(handle)
doc = json.loads(rows[0]["value"])
ok = any(message.get("cid") == cid for message in doc.get("messages", []))
sys.exit(0 if ok else 1)
PYEOF
  then
    cat "$WORK/out.txt"
    echo
    exit 0
  fi

  attempt=$((attempt + 1))
done

echo "ERR: tulisan tertimpa berkali-kali, coba lagi sebentar lagi" >&2
exit 1
