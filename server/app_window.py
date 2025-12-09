# app_window.py
import threading, time, socket, requests
import webview

URL  = "http://127.0.0.1:5000/"
HOST = "127.0.0.1"
PORT = 5000

def port_open(host: str, port: int) -> bool:
    s = socket.socket()
    s.settimeout(0.4)
    try:
        s.connect((host, port))
        return True
    except Exception:
        return False
    finally:
        s.close()

def wait_api(url=URL, timeout=30):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            requests.get(url + "api/ping", timeout=0.7)
            return True
        except Exception:
            time.sleep(0.5)
    return False

def start_server_waitress():
    """Jalankan Flask app via Waitress (stabil untuk klik-and-go)."""
    from waitress import serve
    from lab_server import app       # pastikan lab_server.py ada di folder yang sama
    serve(app, host="0.0.0.0", port=PORT, threads=8)

# -- kalau mau mode dev (tanpa waitress), ganti ke function ini:
def start_server_dev():
    from lab_server import app
    app.run(host="0.0.0.0", port=PORT, debug=False)

def main():
    # 1) Nyalakan server kalau belum ada yang dengar di port 5000
    if not port_open(HOST, PORT):
        threading.Thread(target=start_server_waitress, daemon=True).start()

    # 2) Tunggu backend siap (atau lanjut aja kalau udah hidup)
    wait_api(URL, timeout=30)

    # 3) Buka window native (bukan Chrome)
    webview.create_window(
        title="Lab CBT Management",
        url=URL,
        width=1280, height=800,
        resizable=True, easy_drag=True, confirm_close=True
    )
    webview.start(debug=False)

if __name__ == "__main__":
    main()