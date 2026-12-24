"""Правила загрузки из tools/net.py на локальном сервере, без интернета."""
import http.server
import os
import re
import sys
import tempfile
import threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import net  # noqa: E402

BODY = bytes(range(256)) * 2000
log = []


class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        rng = self.headers.get('Range')
        log.append((self.path, rng))
        n = sum(p == self.path for p, _ in log)
        if self.path == '/busy' or self.path == '/missing':
            self.send_response(503 if self.path == '/busy' else 404)
            self.send_header('Content-Length', '0')
            self.end_headers()
            return
        start = int(rng[6:-1]) if rng and self.path != '/norange' else 0
        self.send_response(206 if start else 200)
        if start:
            self.send_header('Content-Range', f'bytes {start}-{len(BODY) - 1}/{len(BODY)}')
        self.send_header('ETag', '"v1"')
        self.send_header('Content-Length', str(len(BODY) - start))
        self.end_headers()
        broken = self.path in ('/cut', '/norange') and n == 1
        self.wfile.write(BODY[start:len(BODY) // 2] if broken else BODY[start:])

    def log_message(self, *a):
        pass


def fails(kind, fn):
    try:
        fn()
    except kind as e:
        return e
    raise AssertionError(f'ожидалась ошибка {kind.__name__}')


srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
B = f'http://127.0.0.1:{srv.server_port}'
net.time.sleep = lambda s: None

with tempfile.TemporaryDirectory() as d:
    p = os.path.join(d, 'a.jpg')
    read = lambda: open(p, 'rb').read()  # noqa: E731

    fails(net.urllib.error.HTTPError, lambda: net.get(B + '/busy', 't'))
    assert len(log) == 3, 'не больше трёх попыток'
    log.clear()
    fails(net.urllib.error.HTTPError, lambda: net.get(B + '/missing', 't'))
    assert len(log) == 1, '404 не повторяется'

    log.clear()
    assert net.download(B + '/cut', p, 't') and read() == BODY
    assert log[1][1] == f'bytes={len(BODY) // 2}-', f'докачка с места обрыва: {log}'
    log.clear()
    assert not net.download(B + '/cut', p, 't') and not log, 'готовый файл не качается'
    assert net.download(B + '/other', p, 't') and len(log) == 1, 'другой адрес — другой файл'
    log.clear()
    assert net.download(B + '/norange', p, 't') and read() == BODY, 'без докачки файл цел'

    net.LIMIT = net.used + 1000
    before = net.used
    fails(net.TrafficLimit, lambda: net.download(B + '/big', os.path.join(d, 'b'), 't'))
    assert net.used - before == 1000, 'лимит соблюдается точно'
    assert not os.path.exists(os.path.join(d, 'b')), 'неполный файл не выдаётся за готовый'

# Обойти правила нельзя: в tools сеть открывает только net.py
direct = []
for base, _, files in os.walk(os.path.join(ROOT, 'tools')):
    for name in files:
        if name.endswith('.py') and name != 'net.py':
            with open(os.path.join(base, name), encoding='utf-8') as f:
                if re.search(r'urlopen|urlretrieve|requests\.get', f.read()):
                    direct.append(name)
assert not direct, f'качают в обход tools/net.py: {direct}'
print('PASS tools/net.py: 3 попытки, докачка, пропуск готового, лимит')
