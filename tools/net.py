"""
tools/net.py — единственный способ скачать что-то из скриптов репозитория.

  * не больше 3 попыток на адрес;
  * после обрыва докачка с места остановки, если сервер её поддерживает;
  * уже скачанный с того же адреса файл повторно не качается;
  * не больше 500 МБ за запуск, неудачные попытки тоже считаются.
"""

import atexit
import http.client
import io
import json
import os
import sys
import time
import urllib.error
import urllib.request

TRIES = 3
LIMIT = 500 * 1000 * 1000
CHUNK = 64 * 1024
RETRY = {408, 429, 500, 502, 503, 504}
MAX_WAIT = 60

used = 0
retries = 0


class TrafficLimit(SystemExit):
    """Не Exception: общий `except Exception` не должен продолжить загрузку."""


def _read(r, f):
    global used
    while True:
        if used >= LIMIT:
            raise TrafficLimit(f'Лимит трафика за запуск: {LIMIT // 1000000} МБ. Загрузка остановлена.')
        # read1 отдаёт пришедшее сразу: при обрыве принятая часть не теряется
        block = r.read1(min(CHUNK, LIMIT - used))
        if not block:
            break
        used += len(block)
        f.write(block)
    if r.length:
        raise http.client.IncompleteRead(b'', r.length)


def _fetch(url, ua, f, tag=None, save_tag=None):
    global retries
    for k in range(TRIES):
        wait = 2 * 2 ** k
        done = f.seek(0, io.SEEK_END)
        headers = {'User-Agent': ua}
        if done and tag:
            headers.update({'Range': f'bytes={done}-', 'If-Range': tag})
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=60) as r:
                resumed = r.status == 206 and (r.headers.get('Content-Range') or '').startswith(f'bytes {done}-')
                if not resumed:
                    f.seek(0)
                    f.truncate()
                    etag = r.headers.get('ETag') or ''
                    # слабая метка (W/) для докачки не годится
                    tag = etag if etag.startswith('"') else r.headers.get('Last-Modified')
                    if save_tag:
                        save_tag(tag)
                _read(r, f)
                return
        except urllib.error.HTTPError as e:
            if e.code == 416:      # кусок длиннее файла: начать заново
                f.seek(0)
                f.truncate()
            elif e.code not in RETRY:
                raise
            after = e.headers.get('Retry-After') or ''
            wait = int(after) if after.isdigit() else wait
            err = e
        except (OSError, http.client.HTTPException) as e:
            err = e
        if k == TRIES - 1:
            raise err
        retries += 1
        print(f'  повтор {k + 2} из {TRIES}: {err}', file=sys.stderr)
        time.sleep(min(MAX_WAIT, wait))


def get(url, ua):
    f = io.BytesIO()
    _fetch(url, ua, f)
    return f.getvalue()


def download(url, path, ua):
    """Скачать в файл. Рядом лежит <path>.src — адрес, чтобы не спутать файлы."""
    part, src = path + '.part', path + '.src'
    try:
        with open(src, encoding='utf-8') as s:
            meta = json.load(s)
    except (OSError, ValueError):
        meta = {}
    same = meta.get('url') == url
    if same and meta.get('done') and os.path.isfile(path):
        return False

    def note(tag, done=False):
        with open(src, 'w', encoding='utf-8') as s:
            json.dump({'url': url, 'tag': tag, 'done': done}, s)

    with open(part, 'r+b' if same and os.path.isfile(part) else 'w+b') as f:
        _fetch(url, ua, f, meta.get('tag') if same else None, note)
    os.replace(part, path)
    note(None, True)
    return True


@atexit.register
def _report():
    if used:
        print(f'Скачано за запуск: {used / 1e6:.1f} МБ, повторов: {retries}', file=sys.stderr)
