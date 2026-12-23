"""Open the app on a phone in the same Wi-Fi:  python tools/phone.py

Unlike `python -m http.server`, it serves only the app itself (see APP), so
.env.local, .git and everything else in the folder stay on the computer.
Stop with Ctrl+C.
"""
import socket
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PORT = 8080
APP = ("css", "js", "data", "i18n", "icons", "lessons", "tools/audio/samples")
FILES = ("manifest.json", "service-worker.js")


def allowed(target):
    """target is a resolved path, so %2e, .. and links are already followed"""
    if target == ROOT or target.parent == ROOT and (target.suffix == ".html" or target.name in FILES):
        return True
    return any(ROOT / d in target.parents for d in APP) and \
        not any(p.startswith(".") for p in target.relative_to(ROOT).parts)


class Handler(SimpleHTTPRequestHandler):
    def send_head(self):
        if not allowed(Path(self.translate_path(self.path)).resolve()):
            self.send_error(404)
            return None
        return super().send_head()

    def list_directory(self, path):
        self.send_error(404)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *args):
        pass


def address():
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.connect(("192.0.2.1", 9))  # sends nothing, only picks the network card
        return s.getsockname()[0]


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    server = ThreadingHTTPServer(("0.0.0.0", PORT), partial(Handler, directory=str(ROOT)))
    base = f"http://{address()}:{PORT}/"
    print("Открой на телефоне (та же сеть Wi-Fi):")
    print("  Книга:             " + base + "books.html#book=bremer")
    print("  Голоса для уроков: " + base + "tools/audio/samples/a1.html")
    print("Остановить: Ctrl+C", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
