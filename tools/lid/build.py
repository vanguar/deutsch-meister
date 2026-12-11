#!/usr/bin/env python3
"""
tools/lid/build.py — раздел «Leben in Deutschland» (lid.html).

Источники (всё в tools/lid/src/):
  catalog.json  — вопросы BAMF как есть (parse_catalog.py), немецкий не меняем;
  answers.json  — правильные варианты текстовых вопросов;
  tr/*.json     — переводы: { id: { ru|uk|ar: { q, o?[4] } } }.
Картинки: гербы и флаги — fetch_images.py (Commons, public domain);
карты и бюллетени рисует этот скрипт.

Выход:
  data/lid/index.json          — земли, счётчики, источники картинок;
  data/lid/questions.json      — вопросы с русским переводом;
  i18n/uk|ar/lid/questions.json — то же с переводом на uk / ar
                                  (js/i18n.js подменяет путь data/lid/).
В выход попадает только вопрос, переведённый на все три языка, —
непереведённого пользователь не увидит. Экзамен по земле открывается,
когда готовы все 300 общих и 10 её вопросов (index.json: ready).

Скрипт падает при любой несостыковке: нет ответа, ответ вне 0–3,
пустой перевод, числа в переводе не совпадают с оригиналом, нет файла
картинки, лишний ключ в переводах.

Запуск: python tools/lid/build.py [--check]
"""
import glob
import hashlib
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = os.path.dirname(os.path.dirname(HERE))
SRC = os.path.join(HERE, 'src')
OUT = os.path.join(BASE, 'data', 'lid')
IMG = os.path.join(OUT, 'img')
LANGS = ('ru', 'uk', 'ar')

LANDS = [  # код каталога, slug карты (data/laender/map.json), название
    ('bw', 'baden-wuerttemberg', 'Baden-Württemberg'), ('by', 'bayern', 'Bayern'),
    ('be', 'berlin', 'Berlin'), ('bb', 'brandenburg', 'Brandenburg'),
    ('hb', 'bremen', 'Bremen'), ('hh', 'hamburg', 'Hamburg'), ('he', 'hessen', 'Hessen'),
    ('mv', 'mecklenburg-vorpommern', 'Mecklenburg-Vorpommern'), ('ni', 'niedersachsen', 'Niedersachsen'),
    ('nw', 'nordrhein-westfalen', 'Nordrhein-Westfalen'), ('rp', 'rheinland-pfalz', 'Rheinland-Pfalz'),
    ('sl', 'saarland', 'Saarland'), ('sn', 'sachsen', 'Sachsen'), ('st', 'sachsen-anhalt', 'Sachsen-Anhalt'),
    ('sh', 'schleswig-holstein', 'Schleswig-Holstein'), ('th', 'thueringen', 'Thüringen'),
]
CODES = [c for c, _, _ in LANDS]
SLUG = {c: s for c, s, _ in LANDS}

# Гербы, похожие друг на друга, — хорошие отвлекающие варианты
COAT_DISTRACT = {
    'bw': ['by', 'he', 'rp'], 'by': ['bw', 'he', 'sn'], 'be': ['bb', 'hh', 'hb'], 'bb': ['be', 'st', 'mv'],
    'hb': ['hh', 'be', 'ni'], 'hh': ['hb', 'be', 'sh'], 'he': ['th', 'by', 'rp'], 'mv': ['bb', 'sh', 'ni'],
    'ni': ['nw', 'sh', 'he'], 'nw': ['ni', 'rp', 'sl'], 'rp': ['sl', 'nw', 'he'], 'sl': ['rp', 'bw', 'nw'],
    'sn': ['st', 'th', 'by'], 'st': ['sn', 'bb', 'th'], 'sh': ['mv', 'hh', 'ni'], 'th': ['he', 'sn', 'st'],
}
# Карта: три другие земли, не перекрывающие номер ответа (Берлин внутри Бранденбурга)
MAP_DISTRACT = {
    'bw': ['by', 'he', 'sl'], 'by': ['bw', 'th', 'sn'], 'be': ['mv', 'st', 'sn'], 'bb': ['mv', 'st', 'sn'],
    'hb': ['hh', 'sh', 'nw'], 'hh': ['hb', 'sh', 'mv'], 'he': ['rp', 'th', 'nw'], 'mv': ['sh', 'bb', 'ni'],
    'ni': ['nw', 'st', 'sh'], 'nw': ['ni', 'he', 'rp'], 'rp': ['sl', 'he', 'nw'], 'sl': ['rp', 'bw', 'he'],
    'sn': ['th', 'bb', 'by'], 'st': ['ni', 'sn', 'bb'], 'sh': ['mv', 'ni', 'hh'], 'th': ['he', 'sn', 'by'],
}
GENERAL_IMAGES = {   # вопрос → (верная картинка, отвлекающие)
    'g-021': ('coat-de', ['coat-at', 'coat-ddr', 'coat-pl']),
    'g-209': ('coat-ddr', ['coat-de', 'coat-pl', 'coat-at']),
    'g-226': ('flag-eu', ['flag-un', 'flag-nato', 'flag-de']),
}
PHOTOS = {  # фото к вопросу: файл data/lid/img/<имя>, нужен ли он для ответа
    'g-055': 'reichstag.jpg',
}
# Вопрос с картой оккупационных зон: варианты текстом «1=Großbritannien, …»,
# номера на нашей схеме — как в верном ответе каталога (1 GB, 2 UdSSR, 3 USA, 4 F)
ZONES_Q = 'g-176'
ZONES = {   # земля → номер зоны; Берлин — четыре сектора, рисуем отдельно
    'schleswig-holstein': 1, 'hamburg': 1, 'niedersachsen': 1, 'nordrhein-westfalen': 1,
    'mecklenburg-vorpommern': 2, 'brandenburg': 2, 'sachsen-anhalt': 2, 'sachsen': 2, 'thueringen': 2,
    'bayern': 3, 'hessen': 3, 'bremen': 3,          # Бремен — американский анклав
    'rheinland-pfalz': 4, 'saarland': 4,
}
ZONE_FILL = {1: '#bcd3f0', 2: '#f2c6c0', 3: '#c9e6c8', 4: '#f3e2b3'}
ZONE_LABEL = {1: (140, 175), 2: (285, 235), 3: (245, 405), 4: (70, 345)}
BW_SPLIT_Y = 434     # Баден-Вюртемберг: север — США, юг — Франция (схематично, по ~48,75° с. ш.)


def pos(key, n=4):
    """Место верного варианта: детерминированно и вразброс (не всегда первым)."""
    return int(hashlib.sha1(key.encode()).hexdigest(), 16) % n


def arrange(key, correct, others):
    p = pos(key)
    opts = others[:]
    opts.insert(p, correct)
    return opts, p


def load(path):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def dump(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    text = json.dumps(obj, ensure_ascii=False, separators=(',', ':')) + '\n'
    if CHECK:
        old = open(path, encoding='utf-8').read() if os.path.isfile(path) else None
        if old != text:
            raise SystemExit(f'устарел: {os.path.relpath(path, BASE)} — запустите python tools/lid/build.py')
        return
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)


def write_svg(name, svg):
    path = os.path.join(IMG, name)
    if CHECK:
        if not os.path.isfile(path) or open(path, encoding='utf-8').read() != svg:
            raise SystemExit(f'устарел: data/lid/img/{name}')
        return
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(svg)


# ── карты ──
def slim(d):
    """Контур для схемы 400 px: целые координаты, без повторов подряд.
    Карта тяжелеет на десятых долях, а на экране их не видно."""
    out, last = [], None
    for cmd, x, y in re.findall(r'([MLZ])\s*(-?[\d.]+)?\s*(-?[\d.]+)?', d):
        if cmd == 'Z':
            out.append('Z'); last = None
            continue
        pt = (round(float(x)), round(float(y)))
        if cmd == 'L' and pt == last:
            continue
        out.append(f'{cmd}{pt[0]} {pt[1]}')
        last = pt
    return ''.join(out)


def map_svg(lands_xy, numbered):
    vb = MAP['viewBox']
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{" ".join(map(str, vb))}" role="img">',
             '<rect width="100%" height="100%" fill="#f4f6f9"/>']
    for slug, land in MAP['lands'].items():
        on = slug in numbered
        parts.append(f'<path d="{slim(land["d"])}" fill="{"#c9d8ee" if on else "#e4e8ee"}" stroke="#7b8797" stroke-width="1.2" stroke-linejoin="round"/>')
    for i, slug in enumerate(numbered):
        x, y = lands_xy[slug]
        parts.append(f'<circle cx="{x}" cy="{y}" r="15" fill="#1f4f99" stroke="#fff" stroke-width="2.5"/>'
                     f'<text x="{x}" y="{y + 6.5}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" '
                     f'font-size="19" font-weight="700" fill="#fff">{i + 1}</text>')
    parts.append('</svg>\n')
    return ''.join(parts)


# ── бюллетени (по мотивам образца Bundeswahlordnung, Anlage 26; имена вымышленные) ──
def ballot_svg(left, right, note=False):
    """left/right — номера строк с крестиком (0–3) в колонке Erststimme / Zweitstimme."""
    w, h = 360, 300
    names = ['Muster, Anna', 'Beispiel, Jonas', 'Probe, Lea', 'Weber, Paul']
    parties = ['Partei A', 'Partei B', 'Partei C', 'Partei D']
    p = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" role="img" font-family="Arial, Helvetica, sans-serif">',
         f'<rect x="1" y="1" width="{w - 2}" height="{h - 2}" fill="#fff" stroke="#333" stroke-width="2"/>',
         '<text x="180" y="24" text-anchor="middle" font-size="15" font-weight="700" fill="#111">Stimmzettel</text>',
         '<text x="90" y="50" text-anchor="middle" font-size="12" font-weight="700" fill="#111">Erststimme</text>',
         '<text x="270" y="50" text-anchor="middle" font-size="12" font-weight="700" fill="#111">Zweitstimme</text>',
         '<line x1="180" y1="36" x2="180" y2="290" stroke="#333" stroke-width="2"/>',
         '<line x1="1" y1="60" x2="359" y2="60" stroke="#333" stroke-width="1.5"/>']
    for i in range(4):
        y = 60 + i * 57
        p.append(f'<line x1="1" y1="{y + 57}" x2="359" y2="{y + 57}" stroke="#999"/>')
        p.append(f'<text x="12" y="{y + 33}" font-size="13" fill="#111">{names[i]}</text>')
        p.append(f'<circle cx="155" cy="{y + 28}" r="12" fill="none" stroke="#111" stroke-width="1.6"/>')
        p.append(f'<circle cx="205" cy="{y + 28}" r="12" fill="none" stroke="#111" stroke-width="1.6"/>')
        p.append(f'<text x="226" y="{y + 33}" font-size="13" fill="#111">{parties[i]}</text>')
    def cross(cx, cy):
        return (f'<path d="M{cx - 11} {cy - 11}L{cx + 11} {cy + 11}M{cx + 11} {cy - 11}L{cx - 11} {cy + 11}" '
                f'stroke="#1a49c8" stroke-width="3.4" stroke-linecap="round"/>')
    for i in left:
        p.append(cross(155, 60 + i * 57 + 28))
    for i in right:
        p.append(cross(205, 60 + i * 57 + 28))
    if note:   # подпись на бюллетене делает его недействительным
        p.append('<text x="300" y="284" text-anchor="middle" font-size="17" font-style="italic" fill="#1a49c8" '
                 'transform="rotate(-6 300 284)">J. Schneider</text>')
    p.append('</svg>\n')
    return ''.join(p)


def zones_svg():
    vb = MAP['viewBox']
    p = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{" ".join(map(str, vb))}" role="img">',
         '<rect width="100%" height="100%" fill="#f4f6f9"/>',
         f'<defs><clipPath id="n"><rect x="0" y="0" width="{vb[2]}" height="{BW_SPLIT_Y}"/></clipPath>'
         f'<clipPath id="s"><rect x="0" y="{BW_SPLIT_Y}" width="{vb[2]}" height="{vb[3]}"/></clipPath></defs>']
    stroke = 'stroke="#7b8797" stroke-width="1.2" stroke-linejoin="round"'
    for slug, land in MAP['lands'].items():
        if slug == 'baden-wuerttemberg':
            p.append(f'<path d="{slim(land["d"])}" fill="{ZONE_FILL[3]}" clip-path="url(#n)"/>')
            p.append(f'<path d="{slim(land["d"])}" fill="{ZONE_FILL[4]}" clip-path="url(#s)"/>')
            p.append(f'<path d="{slim(land["d"])}" fill="none" {stroke}/>')
        elif slug == 'berlin':
            p.append(f'<path d="{slim(land["d"])}" fill="#ffffff" {stroke}/>')
        else:
            p.append(f'<path d="{slim(land["d"])}" fill="{ZONE_FILL[ZONES[slug]]}" {stroke}/>')
    for n, (x, y) in ZONE_LABEL.items():
        p.append(f'<circle cx="{x}" cy="{y}" r="17" fill="#1f4f99" stroke="#fff" stroke-width="2.5"/>'
                 f'<text x="{x}" y="{y + 7}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" '
                 f'font-size="21" font-weight="700" fill="#fff">{n}</text>')
    p.append('</svg>\n')
    return ''.join(p)


BALLOTS = [   # (Erststimme, Zweitstimme, подпись) — верный только один
    ([0, 2], [1, 3], False),   # по два крестика — обе части недействительны
    ([1], [2], False),         # действительный
    ([], [], False),           # пустой
    ([3], [0], True),          # с подписью — недействителен
]


def needs_o(rec):
    """Варианты переводим, если это текст. Чисто числовые («14», «1945», «3%»)
    и цифры карты не переводим: перевод только повторил бы цифры."""
    return 'o' in rec and not all(re.fullmatch(r'[\d\s%.,–-]+', o) for o in rec['o'])


def numbers(s):
    return re.findall(r'\d+', s)


def main():
    global MAP
    catalog = load(os.path.join(SRC, 'catalog.json'))
    answers = {k: v for k, v in load(os.path.join(SRC, 'answers.json')).items() if not k.startswith('_')}
    images_meta = load(os.path.join(HERE, 'images.json'))
    MAP = load(os.path.join(BASE, 'data', 'laender', 'map.json'))
    xy = {slug: (round(l['c'][0], 1), round(l['c'][1], 1)) for slug, l in MAP['lands'].items()}

    tr = {}
    for f in sorted(glob.glob(os.path.join(SRC, 'tr', '*.json'))):
        for k, v in load(f).items():
            if k in tr:
                raise SystemExit(f'{k}: перевод в двух файлах')
            tr[k] = v
    items = {it['id']: it for it in catalog['items']}
    extra = set(tr) - set(items)
    if extra:
        raise SystemExit(f'переводы без вопроса: {sorted(extra)}')

    os.makedirs(IMG, exist_ok=True)
    out = {lang: [] for lang in LANGS}
    ready = set()
    for it in catalog['items']:
        qid = it['id']
        rec = {'id': qid, 'q': it['q']}
        kind = it.get('image')
        if kind is None or kind == 'photo':
            if qid not in answers or answers[qid] not in (0, 1, 2, 3):
                raise SystemExit(f'{qid}: нет ответа')
            rec['o'], rec['a'] = it['options'], answers[qid]
            if qid == ZONES_Q:
                if rec['o'][rec['a']] != '1=Großbritannien, 2=Sowjetunion, 3=USA, 4=Frankreich':
                    raise SystemExit(f'{qid}: номера на схеме зон не совпадают с верным ответом')
                write_svg('zones.svg', zones_svg())
                rec['img'] = 'zones.svg'
            if kind == 'photo' and qid in PHOTOS:
                if not os.path.isfile(os.path.join(IMG, PHOTOS[qid])):
                    raise SystemExit(f'{qid}: нет фото {PHOTOS[qid]}')
                rec['img'] = PHOTOS[qid]
        elif kind == 'coat':
            if qid in GENERAL_IMAGES:
                right, others = GENERAL_IMAGES[qid]
            else:
                right, others = 'coat-' + it['land'], ['coat-' + c for c in COAT_DISTRACT[it['land']]]
            pics, a = arrange(qid, right, others)
            for p in pics:
                if p not in images_meta or not os.path.isfile(os.path.join(IMG, p + '.png')):
                    raise SystemExit(f'{qid}: нет картинки {p} (fetch_images.py)')
            rec['pics'], rec['a'] = [p + '.png' for p in pics], a
        elif kind == 'map':
            land = it['land']
            order, a = arrange(qid, SLUG[land], [SLUG[c] for c in MAP_DISTRACT[land]])
            name = f'map-{land}.svg'
            write_svg(name, map_svg(xy, order))
            rec['o'], rec['a'], rec['img'] = it['options'], a, name
        elif kind == 'ballot':
            names = []
            for i, (l, r, note) in enumerate(BALLOTS):
                names.append(f'ballot-{i + 1}.svg')
                write_svg(names[-1], ballot_svg(l, r, note))
            rec['pics'], rec['a'] = names, 1
        else:
            raise SystemExit(f'{qid}: неизвестный тип картинки {kind}')
        if it['part'] == 'land':
            rec['land'] = it['land']

        t = tr.get(qid)
        if not t:
            continue
        ok = True
        for lang in LANGS:
            x = t.get(lang) or {}
            if not x.get('q'):
                ok = False
                continue
            if numbers(x['q']) != numbers(it['q']) and not t.get('numbers_ok'):
                raise SystemExit(f'{qid}/{lang}: числа в вопросе не совпадают: {numbers(it["q"])} → {numbers(x["q"])}')
            if needs_o(rec):
                o = x.get('o')
                if not isinstance(o, list) or len(o) != 4 or not all(isinstance(s, str) and s.strip() for s in o):
                    raise SystemExit(f'{qid}/{lang}: нужно 4 перевода вариантов')
                for src, dst in zip(rec['o'], o):
                    if numbers(src) != numbers(dst) and not t.get('numbers_ok'):
                        raise SystemExit(f'{qid}/{lang}: числа в варианте «{src}» → «{dst}»')
        if not ok:
            continue
        ready.add(qid)
        for lang in LANGS:
            r = dict(rec)
            r['t'] = {'q': t[lang]['q']}
            if needs_o(rec):
                r['t']['o'] = t[lang]['o']
            out[lang].append(r)

    general = [i['id'] for i in catalog['items'] if i['part'] == 'g']
    land_ready = {}
    for c in CODES:
        ids = [i['id'] for i in catalog['items'] if i.get('land') == c]
        land_ready[c] = all(i in ready for i in general + ids)
    index = {
        'source': catalog['source'],
        'sourceUrl': 'https://www.bamf.de/SharedDocs/Anlagen/DE/Integration/Einbuergerung/gesamtfragenkatalog-lebenindeutschland.html',
        'total': {'general': len(general), 'land': 10},
        'ready': {'general': sum(1 for i in general if i in ready),
                  'lands': {c: sum(1 for i in ready if i.startswith(c + '-')) for c in CODES}},
        'exam': land_ready,
        'lands': [{'id': c, 'name': n} for c, _, n in LANDS],
        'credits': {k: {'title': v['title'], 'license': v['license'], 'source': v['source']} for k, v in sorted(images_meta.items())},
    }
    dump(os.path.join(OUT, 'index.json'), index)
    dump(os.path.join(OUT, 'questions.json'), {'items': out['ru']})
    for lang in ('uk', 'ar'):
        dump(os.path.join(BASE, 'i18n', lang, 'lid', 'questions.json'), {'items': out[lang]})
    print(f'готово вопросов: {len(ready)} из {len(catalog["items"])}'
          f' · общих {index["ready"]["general"]}/300 · экзамен открыт для: {[c for c, v in land_ready.items() if v] or "—"}')
    return 0


CHECK = '--check' in sys.argv
MAP = None
if __name__ == '__main__':
    sys.exit(main())
