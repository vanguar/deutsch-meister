"""Звук без английских голосов, когда у фильма нет готовой дорожки.

  python tools/kino/bed.py sf-a 14.314       work/sf-a.webm + work/sf.srt → work/sf-a-me.wav
  python tools/kino/bed.py ed-a 45 26        звук 5.1 из work/ed-sound.webm: с 45-й секунды, 26 секунд

Голоса в фильме стоят ровно по центру. Там, где по субтитрам говорят, берём
только то, что слева и справа разное (музыка, лес), и подкладываем ровный шум
места, собранный из тихих кусков самого фильма. Где молчат — звук как был.
У звука 5.1 голос лежит в среднем канале: в речи его просто не берём.
"""
import os
import re
import subprocess
import sys

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, istft, sosfiltfilt, stft

RATE = 48000
WORK = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'work')
PAD, GLUE, FADE = .2, .6, .12     # секунды: запас вокруг речи, слить паузы, переход
LOUDEST = -21                     # дБ


def spoken(film):
    sec = lambda h, m, s, ms: int(h) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000
    rows = re.findall(r'(\d+):(\d+):(\d+),(\d+) --> (\d+):(\d+):(\d+),(\d+)', open(os.path.join(WORK, film + '.srt'), encoding='utf-8-sig').read())
    out = []
    for r in rows:
        a, z = sec(*r[:4]) - PAD, sec(*r[4:]) + PAD
        if out and a - out[-1][1] < GLUE:
            out[-1][1] = max(z, out[-1][1])
        else:
            out.append([a, z])
    return out


def level(x):
    return 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9)


def surround(piece, start, length):
    path = os.path.join(WORK, piece.split('-')[0] + '-sound.webm')
    raw = subprocess.run(['ffmpeg', '-nostdin', '-v', 'quiet', '-i', path, '-vn', '-ss', str(start), '-t', str(length), '-ar', str(RATE), '-f', 'f32le', '-'], capture_output=True).stdout
    l, r, c, low, bl, br = np.frombuffer(raw, 'f4').reshape(-1, 6).astype('f8').T
    talk = speech(piece, start, len(l))
    sides = np.stack([l + .7 * bl, r + .7 * br], 1) + .5 * low[:, None]
    # отголосок голоса в боковых каналах считаем по среднему и вычитаем
    _, _, C = stft(c, RATE, nperseg=4096)
    on = np.interp(np.arange(C.shape[1]) * 2048, np.arange(len(c)), talk) > .5
    clean = []
    for x in sides.T:
        _, _, X = stft(x, RATE, nperseg=4096)
        H = (X[:, on] * C[:, on].conj()).sum(1) / ((np.abs(C[:, on]) ** 2).sum(1) + 1e-12)
        y = istft(X - H[:, None] * C, RATE, nperseg=4096)[1][:len(c)]
        clean.append(np.pad(y, (0, len(c) - len(y))))
    mask = smooth(talk)
    band = butter(4, [300, 3400], 'band', fs=RATE, output='sos')
    k = talk > 0
    print(f'{piece}: {len(c) / RATE:.1f} с, речь {k.mean():.0%}; полоса голоса в речи: средний канал {level(sosfiltfilt(band, c)[k]):.1f}, '
          f'бока до {level(sosfiltfilt(band, sides[:, 0])[k]):.1f}, после {level(sosfiltfilt(band, clean[0])[k]):.1f} дБ')
    save(piece, 1.6 * (sides * np.sqrt(1 - mask) + np.stack(clean, 1) * np.sqrt(mask) + .7 * c[:, None] * (1 - mask)))


def speech(piece, start, n):
    talk = np.zeros(n)
    for a, z in spoken(piece.split('-')[0]):
        talk[max(0, int((a - start) * RATE)):max(0, int((z - start) * RATE))] = 1
    return talk


def smooth(talk):
    k = int(RATE * FADE)
    return np.convolve(np.pad(talk, k, mode='edge'), np.ones(k) / k, 'same')[k:-k][:, None]


def save(piece, out):
    # удары и музыка в паузах не громче голоса
    w = int(RATE * .2)
    loud = np.sqrt(np.convolve((out ** 2).mean(1), np.hanning(w) / np.hanning(w).sum(), 'same')) + 1e-9
    out = out * np.minimum(1, 10 ** (LOUDEST / 20) / loud)[:, None]
    wavfile.write(os.path.join(WORK, piece + '-me.wav'), RATE, (np.clip(out, -1, 1) * 32767).astype('i2'))


def main(piece, start):
    raw = subprocess.run(['ffmpeg', '-nostdin', '-v', 'quiet', '-i', os.path.join(WORK, piece + '.webm'), '-ac', '2', '-ar', str(RATE), '-f', 'f32le', '-'], capture_output=True).stdout
    x = np.frombuffer(raw, 'f4').reshape(-1, 2).astype('f8')
    n = len(x)
    talk = speech(piece, start, n)
    mid, side = x.mean(1), (x[:, 0] - x[:, 1]) / 2

    # часть голоса, которая всё же попала в разницу каналов, вычитаем: считаем её по центру
    _, _, A = stft(mid, RATE, nperseg=4096)
    _, _, B = stft(side, RATE, nperseg=4096)
    speech = np.interp(np.arange(A.shape[1]) * 2048, np.arange(n), talk) > .5
    H = (B[:, speech] * A[:, speech].conj()).sum(1) / ((np.abs(A[:, speech]) ** 2).sum(1) + 1e-12)
    raw_side, side = side, istft(B - H[:, None] * A, RATE, nperseg=4096)[1][:n]
    side = np.pad(side, (0, n - len(side)))

    # шум места: спектр самых тихих окон без речи, случайная фаза
    _, _, M = stft(mid, RATE, nperseg=4096)
    quiet = np.interp(np.arange(M.shape[1]) * 2048, np.arange(n), talk) == 0
    power = np.abs(M[:, quiet])
    low = power[:, np.argsort((power ** 2).sum(0))[:max(4, power.shape[1] // 5)]]
    rng, tone = np.random.default_rng(1), []
    for _ in range(2):
        P = np.median(low, 1)[:, None] * np.exp(2j * np.pi * rng.random(M.shape))
        y = istft(P, RATE, nperseg=4096)[1]
        tone.append(np.resize(y, n) * 1.4)
    tone = np.stack(tone, 1)

    # разница каналов — в оба канала одинаково, иначе на телефоне с одним динамиком она пропадёт
    bass = sosfiltfilt(butter(4, 110, 'low', fs=RATE, output='sos'), mid)
    clean = (side * 1.6 + bass * .8)[:, None] + tone
    mask = smooth(talk)
    out = x * np.sqrt(1 - mask) + clean * np.sqrt(mask)

    band = butter(4, [300, 3400], 'band', fs=RATE, output='sos')
    on = talk > 0
    print(f'{piece}: {n / RATE:.1f} с, речь {on.mean():.0%}; полоса голоса в речи: было {level(sosfiltfilt(band, mid)[on]):.1f}, '
          f'разница каналов до вычитания {level(sosfiltfilt(band, raw_side)[on]):.1f}, '
          f'после {level(sosfiltfilt(band, side)[on]):.1f}, шум места {level(sosfiltfilt(band, tone[:, 0])[on]):.1f} дБ')
    save(piece, out)


if len(sys.argv) > 3:
    surround(sys.argv[1], float(sys.argv[2]), float(sys.argv[3]))
else:
    main(sys.argv[1], float(sys.argv[2]))
