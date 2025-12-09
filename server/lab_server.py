# lab_server.py
# Flask server untuk Lab Management: monitor PC + kontrol AC + UDP discovery + Screen Share

from flask import Flask, request, jsonify, send_from_directory, Response
import os, time, datetime, threading, socket, json
import psutil

# ---------- Flask ----------
app = Flask(__name__, static_folder='static')

# ---------- PC monitor state ----------
# pc_status: "PC01": {last_seen, boot_time, cpu, ram, net_down, net_up, specs, apps}
pc_status = {}
# command_queue: "PC01": "shutdown"|"restart"|"share_source_on"|"view_from:PC01"|...
command_queue = {}
# agent_tokens: "PC01": "secret-token"
agent_tokens = {}

HEARTBEAT_TIMEOUT = 10   # detik
DELAY_THRESHOLD   = 5    # detik
ADMIN_PIN = os.environ.get("ADMIN_PIN", "24434")
LOG_PATH  = "actions.log"

# ==== Screen Share state ====
# CURRENT_SHARE menyimpan sharing aktif saat ini
CURRENT_SHARE = {
    "source": None,      # PC sumber (dosen)
    "targets": [],       # list PC tujuan
    "started_at": 0.0,
}

# Simpan frame JPEG terakhir dari tiap PC yang share
SCREEN_FRAMES = {}  # "PC01": {"ts": time.time(), "data": b"...jpeg..."}

# (kalau nanti mau pakai WS/JSMpeg, ini masih bisa dipakai)
SCREEN_RELAY_WS = os.environ.get("SCREEN_WS", "ws://127.0.0.1:9001")

# ---------- AC (dummy state + persist) ----------
AC_STATE_PATH = "ac_state.json"
AC_UNITS = ["AC01", "AC02", "AC03", "AC04"]
AC_MIN_TEMP = 16
AC_MAX_TEMP = 30

_ac_state = {
    "setpoint": 23,
    "swing": False,
    "fan": "auto",        # "auto" | "on"
    "units": {u: {"power": "OFF", "temp": 24, "mode": "cool"} for u in AC_UNITS},
    "updated_at": time.time()
}

# ---------- Discovery (UDP) ----------
DISCOVERY_PORT = 50555


# =========================================
# Util
# =========================================
def now_mono() -> float:
    return time.monotonic()

def log_action(who, action, target, status):
    ts = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    with open(LOG_PATH, "a", encoding="utf-8") as f:
        f.write(f"{ts} | {who} | {action} | {target} | {status}\n")

def _get_lan_ip() -> str:
    """
    Pilih IPv4 'terbaik' dari interface yang UP:
    - prefer 192.168.x.x, 10.x.x.x, 172.16-31.x.x
    - hindari 169.254.x.x (APIPA), 127.x.x.x dan adapter virtual
    """
    bad_if_keywords = ("loopback", "bluetooth", "vmware", "vbox", "hyper-v",
                       "npcap", "docker", "hamachi", "virtual")
    prefer, fallback = [], []
    try:
        stats = psutil.net_if_stats()
        addrs = psutil.net_if_addrs()
        for ifname, infos in addrs.items():
            st = stats.get(ifname)
            if not (st and st.isup):
                continue
            lname = ifname.lower()
            if any(k in lname for k in bad_if_keywords):
                continue
            for a in infos:
                if a.family != socket.AF_INET:
                    continue
                ip = a.address
                if ip.startswith("127.") or ip.startswith("169.254."):
                    continue
                # RFC1918 preference
                if (ip.startswith("192.168.") or
                    ip.startswith("10.") or
                    (ip.startswith("172.") and 16 <= int(ip.split(".")[1]) <= 31)):
                    prefer.append(ip)
                else:
                    fallback.append(ip)
    except Exception:
        pass
    if prefer:
        return prefer[0]
    if fallback:
        return fallback[0]
    return "127.0.0.1"

def _load_ac_state():
    global _ac_state
    if os.path.exists(AC_STATE_PATH):
        try:
            with open(AC_STATE_PATH, "r", encoding="utf-8") as f:
                data = json.load(f)
            if "units" in data and isinstance(data["units"], dict):
                for u in AC_UNITS:
                    data["units"].setdefault(u, {"power": "OFF", "temp": 24, "mode": "cool"})
                _ac_state = data
        except Exception:
            pass

def _save_ac_state():
    try:
        tmp = dict(_ac_state)
        with open(AC_STATE_PATH, "w", encoding="utf-8") as f:
            json.dump(tmp, f, ensure_ascii=False, indent=2)
    except Exception:
        pass

def clamp_temp(t):
    try:
        t = int(t)
    except Exception:
        t = _ac_state.get("setpoint", 23)
    return max(AC_MIN_TEMP, min(AC_MAX_TEMP, t))

def check_agent_token(pc_id: str) -> bool:
    """
    Validasi token agent dari header X-Agent-Token.
    Untuk lab/testing: auto-register token pertama kali heartbeat masuk.
    Untuk produksi: matikan auto-register dan pre-populate agent_tokens.
    """
    token = (request.headers.get("X-Agent-Token") or "").strip()
    if pc_id in agent_tokens:
        return token and token == agent_tokens[pc_id]
    # Auto-register (TEST MODE)
    if token:
        agent_tokens[pc_id] = token
        log_action("server", "register-token", pc_id, "OK")
        return True
    return False


# =========================================
# Frontend
# =========================================
@app.route("/")
def dashboard():
    return send_from_directory('.', 'dashboard.html')

# Health ping
@app.get("/api/ping")
def api_ping():
    return jsonify({"ok": True, "ts": time.time()})


# =========================================
# API: PC status / action / heartbeat / command
# =========================================
@app.get("/api/status")
def api_status():
    now = now_mono()
    data = []
    for pc_id, info in pc_status.items():
        t = now - info.get('last_seen', 0)
        if t < DELAY_THRESHOLD:
            status = "ON"
        elif t < HEARTBEAT_TIMEOUT:
            status = "DELAY"
        else:
            status = "OFF"

        data.append({
            "pc_id": pc_id,
            "status": status,
            "boot_time": info.get("boot_time", 0),
            "cpu": info.get("cpu", 0),
            "ram": info.get("ram", 0),
            "net_down": info.get("net_down", 0),
            "net_up": info.get("net_up", 0),
            "specs": info.get("specs", {}) or {},
            "apps": info.get("apps", {}) or {},
        })

    return jsonify(sorted(data, key=lambda x: x['pc_id']))

@app.post("/api/action")
def api_action():
    data = request.json or {}
    pc_id = data.get('pc_id')
    action = data.get('action')
    pin = (data.get('pin') or "").strip()

    if not pc_id or action not in ['shutdown', 'restart']:
        return "PC_ID dan action (shutdown/restart) dibutuhkan", 400

    if pin != ADMIN_PIN:
        log_action(request.remote_addr, f"{action} [PIN_FAIL]", pc_id, "403")
        return "PIN salah", 403

    command_queue[pc_id] = action  # string command (kompat lama)
    log_action(request.remote_addr, action, pc_id, "OK")
    print(f"[server] Queue '{action}' for '{pc_id}'")
    return jsonify({"message": f"Perintah '{action}' untuk '{pc_id}' ditambahkan."}), 200

@app.post("/heartbeat")
def heartbeat():
    data = request.json or {}
    pc_id = data.get("pc_id")
    if not pc_id:
        return "PC_ID dibutuhkan", 400

    if not check_agent_token(pc_id):
        log_action(request.remote_addr, "heartbeat [TOKEN_FAIL]", pc_id or "-", "401")
        return "Token agent tidak valid", 401

    st = pc_status.setdefault(pc_id, {})
    st.update({
        "last_seen": now_mono(),
        "boot_time": data.get("boot_time"),
        "cpu": data.get("cpu"),
        "ram": data.get("ram"),
        "net_down": data.get("net_down"),
        "net_up": data.get("net_up"),
        "specs": data.get("specs"),
        "apps": data.get("apps") or {},
    })
    return jsonify({"message": f"Heartbeat {pc_id} OK"}), 200

@app.get("/api/command/<pc_id>")
def get_command(pc_id):
    if not check_agent_token(pc_id):
        log_action(request.remote_addr, "get_command [TOKEN_FAIL]", pc_id, "401")
        return "Token agent tidak valid", 401

    cmd = command_queue.pop(pc_id, None)
    if cmd is not None:
        log_action("server", f"push:{cmd}", pc_id, "OK")
        print(f"[server] Push '{cmd}' to '{pc_id}'")
        return jsonify({"command": cmd})

    return jsonify({"command": None})


# =========================================
# API: Screen Share (sinkron sama pc_agent.py)
# =========================================

def _do_screen_share_start(source_pc, target_pcs):
    # bikin list target yang bersih & unik
    targets = sorted({t.strip() for t in (target_pcs or []) if isinstance(t, str) and t.strip()})

    # perintah ke PC sumber: mulai capture layar
    command_queue[source_pc] = "share_source_on"

    # perintah ke PC tujuan: buka viewer sumber
    for t in targets:
        if t == source_pc:
            continue
        command_queue[t] = f"view_from:{source_pc}"

    CURRENT_SHARE["source"] = source_pc
    CURRENT_SHARE["targets"] = targets
    CURRENT_SHARE["started_at"] = time.time()

    log_action("screen", "share_start", f"{source_pc}->{','.join(targets) or '-'}", "OK")

    return {
        "ok": True,
        "source_pc": source_pc,
        "targets": targets,
        "started_at": CURRENT_SHARE["started_at"],
    }

def _do_screen_share_stop():
    source_pc = CURRENT_SHARE.get("source")
    targets = CURRENT_SHARE.get("targets") or []

    if source_pc:
        command_queue[source_pc] = "share_source_off"
    for t in targets:
        command_queue[t] = "view_off"

    log_action("screen", "share_stop",
               f"{source_pc or '-'}->{','.join(targets) or '-'}", "OK")

    CURRENT_SHARE["source"] = None
    CURRENT_SHARE["targets"] = []
    CURRENT_SHARE["started_at"] = 0.0

    return {"ok": True}


# Versi baru (dipakai share.js)
@app.post("/api/screen/share")
def api_screen_share():
    data = request.json or {}
    source_pc = (data.get("source_pc") or data.get("pc_id") or "").strip()
    target_pcs = data.get("target_pcs") or data.get("targets") or []
    if not source_pc:
        return jsonify({"ok": False, "error": "source_pc / pc_id wajib"}), 400
    return jsonify(_do_screen_share_start(source_pc, target_pcs))

@app.post("/api/screen/share/stop")
def api_screen_share_stop():
    return jsonify(_do_screen_share_stop())

@app.get("/api/screen/share/status")
def api_screen_share_status():
    return jsonify({
        "ok": True,
        "source": CURRENT_SHARE.get("source"),
        "targets": CURRENT_SHARE.get("targets") or [],
        "started_at": CURRENT_SHARE.get("started_at", 0.0),
    })


# Alias buat versi lama (kalau front-end masih pakai /api/screen/start/stop/status)
@app.post("/api/screen/start")
def api_screen_start_legacy():
    data = request.json or {}
    source_pc = (data.get("pc_id") or data.get("source") or "").strip()
    target_pcs = data.get("targets") or []
    if not source_pc:
        return "pc_id / source wajib", 400
    return jsonify(_do_screen_share_start(source_pc, target_pcs))

@app.post("/api/screen/stop")
def api_screen_stop_legacy():
    return jsonify(_do_screen_share_stop())

@app.get("/api/screen/status")
def api_screen_status_legacy():
    # untuk kompat, kembalikan pc_id + ws_url juga
    src = CURRENT_SHARE.get("source")
    return jsonify({
        "ok": True,
        "pc_id": src,
        "targets": CURRENT_SHARE.get("targets") or [],
        "ws_url": f"{SCREEN_RELAY_WS}/stream/{src}" if src else None
    })


# ========== Upload frame dari PC sumber ==========
@app.post("/api/screen/upload/<pc_id>")
def api_screen_upload(pc_id):
    """
    Dipanggil oleh pc_agent.py (screen_share_loop).
    Body = JPEG bytes.
    """
    raw = request.data or b""
    if not raw:
        return "no data", 400

    SCREEN_FRAMES[pc_id] = {
        "ts": time.time(),
        "data": raw,
    }
    return "OK", 200


@app.get("/api/screen/frame/<pc_id>")
def api_screen_frame(pc_id):
    """
    Viewer ambil frame terakhir.
    """
    frame = SCREEN_FRAMES.get(pc_id)
    if not frame:
        return "NO FRAME", 404
    return Response(frame["data"], mimetype="image/jpeg")


# ========== Halaman viewer ==========
@app.get("/viewer/<pc_id>")
def viewer_page(pc_id):
    """
    Dibuka di PC target (oleh agent via start_viewer()).
    Tugasnya cuma nampilin <img> yang di-refresh tiap 200 ms.
    """
    html = f"""<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8"/>
  <title>Viewer {pc_id}</title>
  <style>
    body {{
      margin:0;
      background:#000;
      display:flex;
      align-items:center;
      justify-content:center;
      height:100vh;
      overflow:hidden;
    }}
    img {{
      max-width:100%;
      max-height:100%;
      object-fit:contain;
    }}
  </style>
</head>
<body>
  <img id="screen" src="/api/screen/frame/{pc_id}?t={int(time.time())}" />
  <script>
    const img = document.getElementById('screen');
    function tick(){{
      const base = '/api/screen/frame/{pc_id}';
      img.src = base + '?t=' + Date.now();
    }}
    setInterval(tick, 200);
  </script>
</body>
</html>"""
    return html

# alias untuk /view/<pc_id> (versi lama)
@app.get("/view/<pc_id>")
def view_alias(pc_id):
    return viewer_page(pc_id)


# =========================================
# API: AC controls (dummy state + persist)
# =========================================
def send_ir_command(unit_id: str, command: str, **kwargs):
    """
    Stub: nanti sambungkan ke perangkat IR (ESP32/Broadlink).
    Sekarang cuma log ke file.
    """
    meta = {"unit": unit_id, "cmd": command, "args": kwargs}
    log_action("ac", json.dumps(meta, ensure_ascii=False), unit_id or "-", "OK")

@app.get("/api/ac/state")
@app.get("/api/ac/status")  # kompatibel dengan JS lama
def ac_state():
    _ac_state["updated_at"] = time.time()
    units = []
    for uid in AC_UNITS:
        u = _ac_state["units"].get(uid, {"power": "OFF", "temp": 24, "mode": "cool"})
        units.append({"id": uid, **u})
    return jsonify({
        "ok": True,
        "setpoint": _ac_state.get("setpoint", 23),
        "swing": _ac_state.get("swing", False),
        "fan": _ac_state.get("fan", "auto"),
        "units": units,
        "updated_at": _ac_state["updated_at"]
    })

@app.post("/api/ac/action")
def ac_action():
    data = request.json or {}
    cmd = (data.get("cmd") or "").lower()
    unit = data.get("unit")  # optional
    changed = False

    if cmd == "power_on_all":
        for uid in AC_UNITS:
            _ac_state["units"][uid]["power"] = "ON"
            send_ir_command(uid, "power_on")
        changed = True

    elif cmd == "power_off_all":
        for uid in AC_UNITS:
            _ac_state["units"][uid]["power"] = "OFF"
            send_ir_command(uid, "power_off")
        changed = True

    elif cmd == "power_on" and unit in AC_UNITS:
        _ac_state["units"][unit]["power"] = "ON"
        send_ir_command(unit, "power_on")
        changed = True

    elif cmd == "power_off" and unit in AC_UNITS:
        _ac_state["units"][unit]["power"] = "OFF"
        send_ir_command(unit, "power_off")
        changed = True

    elif cmd == "set_temp":
        t = clamp_temp(data.get("temp"))
        _ac_state["setpoint"] = t
        for uid in AC_UNITS:
            if _ac_state["units"][uid]["power"] == "ON":
                _ac_state["units"][uid]["temp"] = t
                send_ir_command(uid, "set_temp", temp=t)
        changed = True

    elif cmd == "temp_up":
        t = clamp_temp(_ac_state.get("setpoint", 23) + 1)
        _ac_state["setpoint"] = t
        for uid in AC_UNITS:
            if _ac_state["units"][uid]["power"] == "ON":
                _ac_state["units"][uid]["temp"] = t
                send_ir_command(uid, "set_temp", temp=t)
        changed = True

    elif cmd == "temp_down":
        t = clamp_temp(_ac_state.get("setpoint", 23) - 1)
        _ac_state["setpoint"] = t
        for uid in AC_UNITS:
            if _ac_state["units"][uid]["power"] == "ON":
                _ac_state["units"][uid]["temp"] = t
                send_ir_command(uid, "set_temp", temp=t)
        changed = True

    elif cmd == "swing_toggle":
        _ac_state["swing"] = not _ac_state.get("swing", False)
        for uid in AC_UNITS:
            if _ac_state["units"][uid]["power"] == "ON":
                send_ir_command(uid, "swing", state=_ac_state["swing"])
        changed = True

    elif cmd == "fan_on":
        _ac_state["fan"] = "on"
        for uid in AC_UNITS:
            if _ac_state["units"][uid]["power"] == "ON":
                send_ir_command(uid, "fan", state="on")
        changed = True

    elif cmd == "fan_off":
        _ac_state["fan"] = "auto"
        for uid in AC_UNITS:
            if _ac_state["units"][uid]["power"] == "ON":
                send_ir_command(uid, "fan", state="auto")
        changed = True

    else:
        return jsonify({"ok": False, "error": "Perintah AC tidak dikenal / unit invalid"}), 400

    if changed:
        _ac_state["updated_at"] = time.time()
        _save_ac_state()

    return ac_state()

# (opsional) endpoint bulk yang dipakai versi JS lama
@app.post("/api/ac/action/bulk")
def ac_action_bulk():
    data = request.json or {}
    action = (data.get("action") or "").lower()

    if action in ("on", "power_on_all"):
        return ac_action_override({"cmd": "power_on_all"})
    if action in ("off", "power_off_all"):
        return ac_action_override({"cmd": "power_off_all"})
    if action == "set":
        t = clamp_temp(data.get("temp"))
        return ac_action_override({"cmd": "set_temp", "temp": t})

    return jsonify({"ok": False, "error": "bulk action tidak dikenal"}), 400

def ac_action_override(payload):
    with app.test_request_context(json=payload):
        return ac_action()


# =========================================
# UDP discovery listener
# =========================================
def _udp_discovery_server():
    """
    Listener UDP: balas 'LABDISCOVER?'/'LAB_DISCOVER?' dengan 'http://<LAN_IP>:5000'
    IP dihitung setiap menerima paket supaya selalu akurat.
    """
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    try:
        sock.bind(("0.0.0.0", DISCOVERY_PORT))
    except Exception as e:
        print(f"[discover] bind error: {e}")
        return
    print(f"[discover] UDP listening on 0.0.0.0:{DISCOVERY_PORT}")

    while True:
        try:
            data, addr = sock.recvfrom(1024)
            if not data:
                continue
            msg = data.decode("utf-8", "ignore").strip().upper()
            if msg in ("LABDISCOVER?", "LAB_DISCOVER?"):
                ip = _get_lan_ip()
                url = f"http://{ip}:5000"
                # balas URL mentah (tanpa "URL=") supaya agent auto-parse
                sock.sendto(url.encode(), addr)
        except Exception:
            time.sleep(0.05)


# =========================================
# Main
# =========================================
if __name__ == "__main__":
    _load_ac_state()
    threading.Thread(target=_udp_discovery_server, daemon=True).start()
    # Jalankan di semua interface; pilih IP terbaik untuk discovery
    app.run(host="0.0.0.0", port=5000, debug=True)
