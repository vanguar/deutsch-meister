"""Дубляж сцен: кадры фильма + музыка и шумы без голосов + наши немецкие реплики.

  python tools/kino/media.py            все сцены
  python tools/kino/media.py tos-herz   одна

Нужны ffmpeg и куски фильма в tools/kino/work (не в git): <кусок>.webm (внутри
время всего фильма) и <кусок>-me.wav (дорожка без голосов, начинается с секунды
«from»). Сеть скрипт не трогает. Пишет data/kino/<id>.mp4, .jpg и times.json —
когда в ролике звучит каждая реплика.
"""
import json
import os
import subprocess
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
HERE = os.path.join(ROOT, 'tools', 'kino')
OUT = os.path.join(ROOT, 'data', 'kino')
TIMES = os.path.join(HERE, 'times.json')
RATE = 48000
FASTEST = 1.2     # быстрее реплику не гоним: лучше сократить текст
VOICE_DB, DUCK_DB = 1.5, -7
# Слабый мобильный интернет: ролик не должен требовать больше, чем успевает
# прийти. Потолок держит и пёстрые места, иначе видео встаёт посреди реплики.
CRF, PEAK, BUFFER = 28, '450k', '900k'


def ff(args, data=None):
    r = subprocess.run(['ffmpeg', '-nostdin' if data is None else '-hide_banner', '-v', 'error', '-y', *args], input=data, capture_output=True)
    if r.returncode:
        raise SystemExit(r.stderr.decode('utf-8', 'replace'))
    return r.stdout


def sound(path, channels, filters='anull'):
    raw = ff(['-i', path, '-af', filters, '-ac', str(channels), '-ar', str(RATE), '-f', 'f32le', '-'])
    return np.frombuffer(raw, 'f4').reshape(-1, channels).astype('f8')


def edges(x):
    """Где в записи начинается и кончается речь."""
    loud = np.flatnonzero(np.abs(x[:, 0]) > 0.012)
    return loud[0], loud[-1]


def plan():
    code = ("const {parse,CAST}=require('./tools/kino/build.js'),V=require('./js/voice.js'),{lists}=require('./tools/audio/catalog.js');"
            "const cast=Object.fromEntries(lists().filter(l=>l.section==='kino'&&l.cast).map(l=>[l.id,l.cast]));"
            "console.log(JSON.stringify(parse().map(s=>({...s,lines:s.lines.map(l=>({...l,hash:V.clipHash(cast[s.id][l.who],l.de)}))}))))")
    return json.loads(subprocess.run(['node', '-e', code], cwd=ROOT, check=True, capture_output=True).stdout)


def make(s, gains):
    n = int(round((s['z'] - s['a']) * RATE))
    first = int(round((s['a'] - s['from']) * RATE))
    bed = sound(os.path.join(HERE, 'work', s['src'] + '-me.wav'), 2)[first:first + n]
    voice, duck, times = np.zeros((n, 2)), np.ones(n), []
    for l in s['lines']:
        path = os.path.join(ROOT, 'data', 'audio', l['hash'][:2], l['hash'] + '.mp3')
        x = sound(path, 1)
        a, z = edges(x)
        speed = max(1.0, (z - a) / RATE / (l['till'] - l['t']))
        if speed > FASTEST:
            raise SystemExit(f"{s['id']}: «{l['de']}» не влезает: {(z - a) / RATE:.2f} с, есть {l['till'] - l['t']:.2f}")
        if speed > 1:
            x = sound(path, 1, f'atempo={speed:.4f}')
            a, z = edges(x)
        x = x[max(0, a - 480):z + int(RATE * .12)] * 10 ** ((gains[l['hash']] + VOICE_DB) / 20)
        tail = min(len(x), int(RATE * .06))
        x[-tail:] *= np.linspace(1, 0, tail)[:, None]
        at = int(round((l['t'] - s['a']) * RATE))
        x = x[:n - at]
        voice[at:at + len(x)] += x
        duck[max(0, at - 4000):at + len(x)] = 10 ** (DUCK_DB / 20)
        times.append([round(at / RATE, 2), round(min(n, at + len(x)) / RATE, 2)])
        print(f"  {times[-1][0]:5.2f}–{times[-1][1]:5.2f}  ×{speed:.2f}  {l['de']}")
    k = int(RATE * .15)      # музыка уходит под голос плавно
    duck = np.convolve(np.pad(duck, k, mode='edge'), np.ones(k) / k, 'same')[k:-k]
    # общий отзвук места, чтобы голос не звучал отдельно от картинки
    room = voice.copy()
    for ms, db in ((23, -17), (41, -20), (67, -24)):
        d = int(RATE * ms / 1000)
        room[d:] += voice[:-d] * 10 ** (db / 20)
    mix = bed * duck[:, None] + room
    f = int(RATE * .35)
    mix[:f] *= np.linspace(0, 1, f)[:, None]
    mix[-f:] *= np.linspace(1, 0, f)[:, None]
    mix = np.tanh(mix * 1.05) * .95      # без перегруза на громкой музыке
    video = os.path.join(HERE, 'work', s['src'] + '.webm')
    mp4 = os.path.join(OUT, s['id'] + '.mp4')
    length = s['z'] - s['a']
    ff(['-f', 'f32le', '-ar', str(RATE), '-ac', '2', '-i', 'pipe:0', '-copyts', '-i', video,
        '-filter_complex', f"[1:v]trim=start={s['a']}:end={s['z']},setpts=PTS-STARTPTS,fade=t=in:d=0.3,fade=t=out:st={length - .35:.3f}:d=0.35,format=yuv420p[v]",
        '-map', '[v]', '-map', '0:a', '-t', str(length), '-c:v', 'libx264', '-profile:v', 'main', '-preset', 'veryslow',
        '-crf', str(CRF), '-maxrate', PEAK, '-bufsize', BUFFER, '-g', '48',
        '-c:a', 'aac', '-b:a', '64k', '-movflags', '+faststart', '-map_metadata', '-1', mp4], mix.astype('f4').tobytes())
    ff(['-ss', str(s['poster'] - s['a']), '-i', mp4, '-frames:v', '1', '-q:v', '4', os.path.join(OUT, s['id'] + '.jpg')])
    mb = os.path.getsize(mp4) / 1e6
    print(f"{s['id']}: {length:.1f} с, {mb:.2f} МБ, пик {np.abs(mix).max():.2f}")
    return {'mb': round(mb, 1), 'lines': times}


def main():
    want = sys.argv[1:]
    times = json.load(open(TIMES, encoding='utf-8')) if os.path.exists(TIMES) else {}
    for s in plan():
        if want and s['id'] not in want:
            continue
        clips = json.load(open(os.path.join(ROOT, 'data', 'audio', 'kino', s['id'] + '.json'), encoding='utf-8'))['clips']
        times[s['id']] = make(s, {h: row[1] for h, row in clips.items()})
        with open(TIMES, 'w', encoding='utf-8', newline='\n') as f:
            json.dump(times, f, indent=1)
            f.write('\n')


main()
