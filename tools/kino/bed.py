"""Звук без английских голосов, когда у фильма нет готовой дорожки.

  python tools/kino/bed.py sf-a 14.314     work/sf-a.webm + work/sf.srt → work/sf-a-me.wav

Голоса в фильме стоят ровно по центру. Там, где по субтитрам говорят, берём
только то, что слева и справа разное (музыка, лес), и подкладываем ровный шум
места, собранный из тихих кусков самого фильма. Где молчат — звук как был.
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


def main(piece, start):
    raw = subprocess.run(['ffmpeg', '-nostdin', '-v', 'quiet', '-i', os.path.join(WORK, piece + '.webm'), '-ac', '2', '-ar', str(RATE), '-f', 'f32le', '-'], capture_output=True).stdout
    x = np.frombuffer(raw, 'f4').reshape(-1, 2).astype('f8')
    n, talk = len(x), np.zeros(len(x))
    for a, z in spoken(piece.split('-')[0]):
        talk[max(0, int((a - start) * RATE)):max(0, int((z - start) * RATE))] = 1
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
    k = int(RATE * FADE)
    mask = np.convolve(np.pad(talk, k, mode='edge'), np.ones(k) / k, 'same')[k:-k][:, None]
    out = x * np.sqrt(1 - mask) + clean * np.sqrt(mask)

    # удары и музыка в паузах не громче голоса
    w = int(RATE * .2)
    loud = np.sqrt(np.convolve((out ** 2).mean(1), np.hanning(w) / np.hanning(w).sum(), 'same')) + 1e-9
    out *= np.minimum(1, 10 ** (LOUDEST / 20) / loud)[:, None]

    band = butter(4, [300, 3400], 'band', fs=RATE, output='sos')
    on = talk > 0
    print(f'{piece}: {n / RATE:.1f} с, речь {on.mean():.0%}; полоса голоса в речи: было {level(sosfiltfilt(band, mid)[on]):.1f}, '
          f'разница каналов до вычитания {level(sosfiltfilt(band, raw_side)[on]):.1f}, '
          f'после {level(sosfiltfilt(band, side)[on]):.1f}, шум места {level(sosfiltfilt(band, tone[:, 0])[on]):.1f} дБ')
    wavfile.write(os.path.join(WORK, piece + '-me.wav'), RATE, (np.clip(out, -1, 1) * 32767).astype('i2'))


main(sys.argv[1], float(sys.argv[2]))
