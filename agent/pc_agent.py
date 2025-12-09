# pc_agent.py — Agent monitoring + remote action (Windows)
# Idealnya jalan sebagai Windows Service (NSSM). Perlu hak admin untuk shutdown/restart.

import os, sys, time, socket, json, threading, subprocess, platform, math
import requests, psutil
from configparser import ConfigParser
from collections import defaultdict
from pathlib import Path
from io import BytesIO

# ====== Optional untuk screen share ======
try:
    import mss
    from PIL import Image
except ImportError:
    mss = None
    Image = None

# ===================== Path & Config =====================
HERE = os.path.dirname(getattr(sys, 'frozen', False) and sys.executable or __file__)
CFG_PATH = os.path.join(HERE, "config.ini")

g_pc_id = ""
g_server_url = ""        # diisi di main()
g_share_running = False  # flag loop screen share
g_share_thread = None    # thread screen share


def load_config():
    """
    Baca config agent. Dukungan:
      SERVER_URL     : http://host:port  atau 'auto' (UDP discovery)
      PC_ID          : ID di dashboard (default HOSTNAME)
      INTERVAL       : detik, minimal 2
      TOKEN          : X-Agent-Token (opsional)
      DISCOVERY_PORT : port UDP discovery (default 50555)
    """
    global g_pc_id
    cfg = ConfigParser()
    if not os.path.exists(CFG_PATH):
        raise FileNotFoundError("config.ini tidak ditemukan di folder agent")

    cfg.read(CFG_PATH, encoding="utf-8")
    section = "AGENT"

    server_url = cfg.get(section, "SERVER_URL", fallback="http://127.0.0.1:5000").strip()
    pc_id      = cfg.get(section, "PC_ID",      fallback="HOSTNAME").strip()
    interval   = cfg.getint(section, "INTERVAL", fallback=5)
    token      = cfg.get(section, "TOKEN",      fallback="").strip()
    disc_port  = cfg.getint(section, "DISCOVERY_PORT", fallback=50555)

    if not pc_id or pc_id.upper() == "HOSTNAME":
        pc_id = socket.gethostname()

    if interval < 2:
        interval = 2

    g_pc_id = pc_id
    return server_url, interval, token, disc_port

# ===================== Discovery (optional) =====================
def discover_server(discovery_port=50555, tries=3, timeout=2.0):
    """
    Broadcast UDP tanya server.
    Server (lab_server.py) balas string yang mengandung 'http://...' atau 'https://...'
    Return url string atau None.
    """
    msg = b"LAB_DISCOVER?"
    url = None
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
        sock.settimeout(timeout)
    except Exception as e:
        print(f"[discover] init socket error: {e}")
        return None

    try:
        for _ in range(tries):
            try:
                sock.sendto(msg, ("255.255.255.255", discovery_port))
                data, addr = sock.recvfrom(1024)
                s = (data or b"").decode(errors="ignore")
                for part in s.split():
                    if part.startswith("http://") or part.startswith("https://"):
                        url = part.strip().rstrip("/")
                        break
                if url:
                    print(f"[discover] server: {url} (from {addr[0]})")
                    break
            except socket.timeout:
                continue
            except Exception as e:
                print(f"[discover] error: {e}")
                break
    finally:
        try:
            sock.close()
        except:
            pass

    return url

def resolve_server_url(cfg_url, discovery_port):
    if cfg_url and cfg_url.lower() != "auto":
        return cfg_url.rstrip("/")
    url = discover_server(discovery_port=discovery_port)
    if url:
        return url.rstrip("/")
    return "http://127.0.0.1:5000"

# ===================== OS name (akurat untuk Windows 11) =====================
def get_windows_product_name():
    try:
        import winreg
        key = winreg.OpenKey(
            winreg.HKEY_LOCAL_MACHINE,
            r"SOFTWARE\Microsoft\Windows NT\CurrentVersion"
        )
        name, _ = winreg.QueryValueEx(key, "ProductName")
        winreg.CloseKey(key)
        return name
    except Exception:
        # fallback
        try:
            is_win11 = getattr(sys.getwindowsversion(), "build", 0) >= 22000
            return f"Windows {'11' if is_win11 else platform.release()}"
        except Exception:
            return f"{platform.system()} {platform.release()}"

# ===================== Network metrics =====================
EXCLUDE_NIC_KEYWORDS = (
    "loopback", "bluetooth", "virtual", "vmware", "hyper-v",
    "vbox", "teredo", "isatap", "npf", "npcap", "docker", "hamachi"
)

def active_nics():
    try:
        stats = psutil.net_if_stats()
        names = []
        for n, s in stats.items():
            nl = n.lower()
            if not s.isup:
                continue
            if any(k in nl for k in EXCLUDE_NIC_KEYWORDS):
                continue
            names.append(n)
        return names
    except Exception:
        return []

def measure_net_bytes(interval=0.8):
    """Total bytes/s (sent, recv) dijumlahkan dari semua NIC aktif yang lolos filter."""
    try:
        nics = active_nics()
        if not nics:
            a = psutil.net_io_counters()
            time.sleep(interval)
            b = psutil.net_io_counters()
            up = max(0, b.bytes_sent - a.bytes_sent) / interval
            down = max(0, b.bytes_recv - a.bytes_recv) / interval
            return int(up), int(down)

        a = psutil.net_io_counters(pernic=True)
        time.sleep(interval)
        b = psutil.net_io_counters(pernic=True)
        up = down = 0
        for n in nics:
            if n in a and n in b:
                up   += max(0, b[n].bytes_sent - a[n].bytes_sent)
                down += max(0, b[n].bytes_recv - a[n].bytes_recv)
        return int(up / interval), int(down / interval)
    except Exception:
        return 0, 0

def get_dynamic_payload():
    up, down = measure_net_bytes(interval=0.8)
    try:
        cpu = psutil.cpu_percent(interval=None) or 0.0
    except Exception:
        cpu = 0.0
    try:
        ram = psutil.virtual_memory().percent or 0.0
    except Exception:
        ram = 0.0
    return {"cpu": float(cpu), "ram": float(ram), "net_up": int(up), "net_down": int(down)}

# ===================== Static specs =====================
def get_static_specs():
    parts = []
    try:
        for p in psutil.disk_partitions():
            if 'cdrom' in p.opts or p.fstype == '':
                continue
            try:
                u = psutil.disk_usage(p.mountpoint)
                parts.append({"device": p.device, "total": int(u.total), "used": int(u.used), "percent": int(u.percent)})
            except Exception:
                pass
    except Exception:
        parts = []

    cpu_brand = platform.processor() or "N/A"
    try:
        import cpuinfo  # optional
        info = cpuinfo.get_cpu_info()
        cpu_brand = info.get("brand_raw", cpu_brand) or cpu_brand
    except Exception:
        pass

    gpu_name = "N/A"
    try:
        from GPUtil import getGPUs  # optional
        g = getGPUs()
        if g:
            gpu_name = g[0].name
    except Exception:
        pass

    return {
        "os": get_windows_product_name(),
        "pc_name": socket.gethostname(),
        "cpu": cpu_brand,
        "gpu": gpu_name,
        "ram_total": int(psutil.virtual_memory().total),
        "partitions": parts,
    }

# ===================== Aktivitas aplikasi =====================
INTERESTING = {
    "chrome.exe": "Google Chrome",
    "msedge.exe": "Microsoft Edge",
    "firefox.exe": "Mozilla Firefox",
    "opera.exe": "Opera",
    "code.exe": "VS Code",
    "devenv.exe": "Visual Studio",
    "notepad.exe": "Notepad",
    "notepad++.exe": "Notepad++",
    "winword.exe": "Microsoft Word",
    "excel.exe": "Microsoft Excel",
    "powerpnt.exe": "Microsoft PowerPoint",
    "onenote.exe": "Microsoft OneNote",
    "acrord32.exe": "Adobe Reader",
    "acrobat.exe": "Adobe Acrobat",
    "wps.exe": "WPS Office",
    "vlc.exe": "VLC Player",
}

def _basename(p):
    try:
        return Path(p).name
    except Exception:
        return p

def _friendly_name(exe_name):
    key = (exe_name or "").lower()
    return INTERESTING.get(key) or (exe_name or "Unknown")

def _get_foreground_exe():
    """Coba ambil exe dari window aktif (butuh pywin32)."""
    try:
        import win32gui, win32process
        hwnd = win32gui.GetForegroundWindow()
        if not hwnd:
            return None
        _, pid = win32process.GetWindowThreadProcessId(hwnd)
        if not pid:
            return None
        p = psutil.Process(pid)
        exe = _basename(p.exe() or p.name())
        return {"pid": int(pid), "exe": exe, "name": _friendly_name(exe)}
    except Exception:
        return None

def get_running_apps(max_items=14):
    items = []
    seen = set()
    try:
        for proc in psutil.process_iter(attrs=["pid","name","exe","cpu_percent"]):
            try:
                exe = proc.info.get("exe") or proc.info.get("name") or ""
                exe_base = _basename(exe)
                key = exe_base.lower()
                if key in INTERESTING:
                    cpu = proc.info.get("cpu_percent") or 0.0
                    pid = int(proc.info.get("pid") or 0)
                    if (key, pid) in seen:
                        continue
                    seen.add((key, pid))
                    items.append({
                        "name": _friendly_name(exe_base),
                        "exe": exe_base,
                        "pid": pid,
                        "cpu": float(cpu)
                    })
            except (psutil.NoSuchProcess, psutil.AccessDenied):
                continue
            except Exception:
                continue
    except Exception:
        pass

    items.sort(key=lambda x: (-x.get("cpu", 0.0), x.get("name","")))
    if len(items) > max_items:
        items = items[:max_items]

    fg = _get_foreground_exe()
    return {"list": items, "foreground": fg}

# ===================== MATIKAN APLIKASI =====================
APPS_TO_CLOSE_NOW = [
    "winword.exe","excel.exe","powerpnt.exe","onenote.exe",
    "chrome.exe","msedge.exe","firefox.exe","opera.exe",
    "code.exe","devenv.exe","notepad.exe","notepad++.exe",
    "acrord32.exe","acrobat.exe","wps.exe","vlc.exe",
]

def _parent_names_lower():
    names = set()
    try:
        p = psutil.Process(os.getpid())
        for anc in p.parents():
            try:
                names.add((anc.name() or "").lower())
            except Exception:
                pass
    except Exception:
        pass
    names |= {"python.exe","pythonw.exe","cmd.exe","conhost.exe","powershell.exe","pwsh.exe","explorer.exe"}
    return names

def close_apps_immediately(app_names=APPS_TO_CLOSE_NOW):
    names = sorted(set(x.lower() for x in app_names))
    protect = _parent_names_lower()

    def _run(args):
        try:
            subprocess.run(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except Exception:
            pass

    for exe in names:
        if exe in protect: 
            continue
        _run(["taskkill", "/im", exe, "/t"])
    for exe in names:
        if exe in protect: 
            continue
        _run(["taskkill", "/im", exe, "/f", "/t"])

# ===================== Screen Share: capture & viewer =====================
def screen_share_loop():
    """
    Loop capture layar dan upload ke server.
    Dipakai kalau agent menerima command 'share_source_on'.
    Server harus punya endpoint:
      POST /api/screen/upload/<PC_ID>  (body = JPEG)
    """
    global g_share_running, g_pc_id, g_server_url

    if not mss or not Image:
        print("[share] mss/Pillow belum terpasang, tidak bisa share screen")
        g_share_running = False
        return

    if not g_server_url:
        print("[share] server URL kosong, stop")
        g_share_running = False
        return

    url = f"{g_server_url}/api/screen/upload/{g_pc_id}"
    session = requests.Session()
    interval = 1.0 / 3.0   # ~3 fps

    print(f"[share] start loop → {url}")

    try:
        with mss.mss() as sct:
            monitor = sct.monitors[1]   # monitor utama
            while g_share_running:
                try:
                    img = sct.grab(monitor)
                    im = Image.frombytes("RGB", img.size, img.bgra, "raw", "BGRX")
                    im = im.resize((1280, 720))

                    buf = BytesIO()
                    im.save(buf, format="JPEG", quality=60)
                    jpeg_bytes = buf.getvalue()

                    session.post(
                        url,
                        data=jpeg_bytes,
                        headers={"Content-Type": "image/jpeg"},
                        timeout=3
                    )
                except Exception as e:
                    print(f"[share] error: {e}")
                time.sleep(interval)
    finally:
        print("[share] loop stop")

def start_viewer(source_pc):
    """
    Untuk PC target: buka browser ke /viewer/<source_pc>.
    Server harus punya route:
      GET /viewer/<PC_ID>
    """
    global g_server_url
    if not g_server_url:
        print("[viewer] server URL kosong")
        return
    url = f"{g_server_url}/viewer/{source_pc}"
    try:
        os.startfile(url)  # Windows: buka browser default
        print(f"[viewer] open: {url}")
    except Exception as e:
        print(f"[viewer] gagal buka viewer: {e}")

def stop_viewer():
    """
    Versi simple: kita biarkan user/kelas yang tutup browser sendiri.
    Kalau mau brutal, bisa kill chrome/edge di sini, tapi riskan.
    """
    print("[viewer] stop_viewer dipanggil (no-op)")

# ===================== Remote commands =====================
def _spawn_shutdown(kind):
    args = ["shutdown", "/s" if kind == "shutdown" else "/r", "/t", "0", "/f"]
    DETACHED_PROCESS = 0x00000008
    CREATE_NO_WINDOW = 0x08000000
    try:
        subprocess.Popen(args, creationflags=DETACHED_PROCESS | CREATE_NO_WINDOW)
    except Exception as e:
        print(f"[agent] gagal spawn shutdown: {e}")

def execute_command(command):
    """
    command dari server (lab_server.py) dalam bentuk string:
      - "shutdown"
      - "restart"
      - "share_source_on"
      - "share_source_off"
      - "view_from:PC01"
      - "view_off"
    (server bisa saja kirim dict, tapi skenario utama pakai string)
    """
    global g_share_running, g_share_thread

    print(f"[agent] command: {command}")

    # Handle dict (jaga-jaga kalau server kirim JSON)
    if isinstance(command, dict):
        ctype = command.get("type")
        if ctype == "share_start":
            src = command.get("pc_id")
            print(f"[agent] share_start(dict) diabaikan, src={src}")
        elif ctype == "share_stop":
            g_share_running = False
        return

    # ---------- String command ----------
    if command in ("shutdown", "restart"):
        close_apps_immediately()
        _spawn_shutdown(command)

    elif command == "share_source_on":
        if not g_share_running:
            g_share_running = True
            t = threading.Thread(target=screen_share_loop, daemon=True)
            g_share_thread = t
            t.start()
        else:
            print("[agent] share sudah running")

    elif command == "share_source_off":
        g_share_running = False

    elif isinstance(command, str) and command.startswith("view_from:"):
        src = command.split(":", 1)[1].strip()
        if src:
            start_viewer(src)

    elif command == "view_off":
        stop_viewer()

    else:
        print(f"[agent] unknown command: {command}")

# ===================== Threads: poller & heartbeat =====================
def command_poller(server_url, interval, token):
    url = f"{server_url}/api/command/{g_pc_id}"
    session = requests.Session()
    headers = {"X-Agent-Token": token} if token else {}
    while True:
        try:
            r = session.get(url, headers=headers, timeout=10)
            if r.ok:
                data = r.json() or {}
                cmd = data.get("command")
                if cmd is not None:
                    execute_command(cmd)
            else:
                print(f"[poller] HTTP {r.status_code}")
        except requests.RequestException as e:
            print(f"[poller] conn error: {e}")
        except Exception as e:
            print(f"[poller] error: {e}")
        time.sleep(interval)

def heartbeat_sender(server_url, interval, token):
    url = f"{server_url}/heartbeat"
    session = requests.Session()
    headers = {"Content-Type": "application/json"}
    if token:
        headers["X-Agent-Token"] = token

    static_data = get_static_specs()
    static_data["pc_id"] = g_pc_id

    while True:
        try:
            payload = {
                "pc_id": g_pc_id,
                "status": "ON",
                "boot_time": psutil.boot_time()
            }
            payload.update(get_dynamic_payload())
            payload["apps"] = get_running_apps()
            payload["specs"] = static_data

            r = session.post(url, data=json.dumps(payload), headers=headers, timeout=8)
            if not r.ok:
                print(f"[heartbeat] HTTP {r.status_code}: {r.text[:120]}")
        except requests.RequestException as e:
            print(f"[heartbeat] conn error: {e}")
        except Exception as e:
            print(f"[heartbeat] error: {e}")

        time.sleep(max(1, interval - 1))

# ===================== Entry =====================
def main():
    global g_server_url
    try:
        cfg_url, interval, token, disc_port = load_config()
        server_url = resolve_server_url(cfg_url, disc_port)
        g_server_url = server_url

        print(f"[agent] Server : {server_url}")
        print(f"[agent] PC ID  : {g_pc_id}")
        print(f"[agent] Interval: {interval}s | Token: {'YES' if token else 'NO'}")

        t1 = threading.Thread(target=heartbeat_sender, args=(server_url, interval, token), daemon=True)
        t1.start()
        t2 = threading.Thread(target=command_poller, args=(server_url, interval, token), daemon=True)
        t2.start()

        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        print("\n[agent] stopped by user.")
    except Exception as e:
        print(f"[agent] fatal: {e}")

if __name__ == "__main__":
    main()
