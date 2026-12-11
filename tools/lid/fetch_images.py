#!/usr/bin/env python3
"""
tools/lid/fetch_images.py — гербы и флаги для вопросов «Leben in Deutschland».

Картинки из PDF BAMF не берём (права на изображения — у BAMF и третьих
лиц). Гербы и флаги — официальные символы (§ 5 UrhG), на Wikimedia
Commons лежат в общественном достоянии. Имя файла берём из Wikidata
(P94 — герб, P41 — флаг), поэтому оно точное, а не угаданное.

Скрипт качает SVG, отказывается от несвободной лицензии и от SVG со
скриптами/внешними ссылками, рисует PNG высотой 160 px (ImageMagick:
тяжёлые SVG не все WebView показывают в <img>) и пишет источник и
лицензию в tools/lid/images.json — их показывает страница.

Запуск: python tools/lid/fetch_images.py [--force]
"""
import json
import os
import re
import subprocess
import sys
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(BASE, 'tools', 'fahrschule'))
from fetch_signs import UNSAFE, EXTERNAL, get, info   # noqa: E402

OUT_DIR = os.path.join(BASE, 'data', 'lid', 'img')
SVG_DIR = os.path.join(HERE, 'img_svg')
META = os.path.join(HERE, 'images.json')

# имя картинки → (элемент Wikidata, свойство)
IMAGES = {
    'coat-bw': ('Q985', 'P94'), 'coat-by': ('Q980', 'P94'), 'coat-be': ('Q64', 'P94'),
    'coat-bb': ('Q1208', 'P94'), 'coat-hb': ('Q1209', 'P94'), 'coat-hh': ('Q1055', 'P94'),
    'coat-he': ('Q1199', 'P94'), 'coat-mv': ('Q1196', 'P94'), 'coat-ni': ('Q1197', 'P94'),
    'coat-nw': ('Q1198', 'P94'), 'coat-rp': ('Q1200', 'P94'), 'coat-sl': ('Q1201', 'P94'),
    'coat-sn': ('Q1202', 'P94'), 'coat-st': ('Q1206', 'P94'), 'coat-sh': ('Q1194', 'P94'),
    'coat-th': ('Q1205', 'P94'),
    'coat-de': ('Q183', 'P94'),       # Bundeswappen
    'coat-ddr': ('Q16957', 'P94'),    # Staatswappen der DDR
    'coat-at': ('Q40', 'P94'),        # Österreich
    'coat-pl': ('Q36', 'P94'),        # Polen
    'flag-eu': ('Q458', 'P41'),
    'flag-un': ('Q1065', 'P41'),
    'flag-nato': ('Q7184', 'P41'),
    'flag-de': ('Q183', 'P41'),
}
API_WD = 'https://www.wikidata.org/w/api.php'
# Фото вместо снимков BAMF: только CC BY / BY-SA / CC0, автор в подписи
PHOTOS = {
    'reichstag': 'File:Reichstag building Berlin view from west before sunset.jpg',
}


def commons_title(qid, prop):
    q = urllib.parse.urlencode({'action': 'wbgetclaims', 'entity': qid, 'property': prop, 'format': 'json'})
    claims = json.loads(get(API_WD + '?' + q))['claims'].get(prop) or []
    # предпочтительный ранг, иначе первый нормальный
    claims.sort(key=lambda c: {'preferred': 0, 'normal': 1}.get(c.get('rank'), 2))
    for c in claims:
        v = c.get('mainsnak', {}).get('datavalue', {}).get('value')
        if isinstance(v, str) and v.lower().endswith('.svg'):
            return 'File:' + v
    raise RuntimeError(f'{qid} {prop}: нет SVG в Wikidata')


def to_png(svg, png):
    subprocess.run(['magick', '-background', 'none', '-density', '300', svg, '-resize', 'x160', '-strip', png], check=True)


def main(argv):
    force = '--force' in argv
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(SVG_DIR, exist_ok=True)
    meta = json.load(open(META, encoding='utf-8')) if os.path.isfile(META) else {}
    for name, (qid, prop) in IMAGES.items():
        svg_path = os.path.join(SVG_DIR, name + '.svg')
        png = os.path.join(OUT_DIR, name + '.png')
        if name in meta and os.path.isfile(svg_path) and not force:
            if not os.path.isfile(png):
                to_png(svg_path, png)
            continue
        title = commons_title(qid, prop)
        i = info(title)
        if i['mime'] != 'image/svg+xml':
            raise RuntimeError(f'{name}: не SVG ({i["mime"]})')
        if not re.search(r'public domain|^pd|cc0', i['license'], re.I):
            raise RuntimeError(f'{name}: лицензия не свободная: {i["license"]!r} ({title})')
        svg = get(i['url']).decode('utf-8')
        if UNSAFE.search(svg) or EXTERNAL.search(svg):
            raise RuntimeError(f'{name}: в SVG скрипт или внешняя ссылка — не берём')
        with open(svg_path, 'w', encoding='utf-8', newline='\n') as f:
            f.write(svg)
        to_png(svg_path, png)
        meta[name] = {'title': title[5:], 'license': i['license'], 'author': i['author'], 'source': i['source']}
        print(f'{name}: {title[5:]} · {i["license"]}')
        with open(META, 'w', encoding='utf-8', newline='\n') as f:
            json.dump(meta, f, ensure_ascii=False, indent=1)
            f.write('\n')
    for name, title in PHOTOS.items():
        jpg = os.path.join(OUT_DIR, name + '.jpg')
        if name in meta and os.path.isfile(jpg) and not force:
            continue
        i = info(title)
        if not re.search(r'^(cc by(-sa)? [\d.]+|cc0|public domain)$', i['license'], re.I):
            raise RuntimeError(f'{name}: лицензия не подходит: {i["license"]!r}')
        raw = os.path.join(SVG_DIR, name + '.orig')
        with open(raw, 'wb') as f:
            f.write(get(i['url']))
        subprocess.run(['magick', raw, '-auto-orient', '-resize', '960x>', '-strip', '-quality', '80', jpg], check=True)
        os.remove(raw)
        meta[name] = {'title': title[5:], 'license': i['license'], 'author': i['author'], 'source': i['source']}
        print(f'{name}: {title[5:]} · {i["license"]} · {i["author"]}')
        with open(META, 'w', encoding='utf-8', newline='\n') as f:
            json.dump(meta, f, ensure_ascii=False, indent=1)
            f.write('\n')
    print(f'картинок: {len(meta)}')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
