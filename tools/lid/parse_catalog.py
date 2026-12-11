"""Разбор официального каталога BAMF «Leben in Deutschland» в JSON.

Вход:  tools/sources/lid/gesamtfragenkatalog-2025-05-07.txt
       (pdftotext -layout -enc UTF-8 из PDF BAMF, Stand 07.05.2025)
Выход: tools/lid/src/catalog.json — 300 общих вопросов и 16 × 10 по землям:
       { id, part, land?, n, q, options[4], image? }
         image: "coat"  — варианты «Bild 1…4» (гербы и т. п.), картинки рисуем сами;
                "map"   — одна карта с цифрами 1–4, варианты — цифры.

Немецкий текст не меняем (условие § 5 Abs. 2 UrhG для амтлихер Werke):
склеиваем только переносы строк PDF. Скрипт падает, если структура
неожиданная (не 300 + 160 вопросов, не 4 варианта, дубли номеров).

Запуск: python tools/lid/parse_catalog.py
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, 'tools', 'sources', 'lid', 'gesamtfragenkatalog-2025-05-07.txt')
OUT = os.path.join(ROOT, 'tools', 'lid', 'src', 'catalog.json')

LANDS = {
    'Baden-Württemberg': 'bw', 'Bayern': 'by', 'Berlin': 'be', 'Brandenburg': 'bb',
    'Bremen': 'hb', 'Hamburg': 'hh', 'Hessen': 'he', 'Mecklenburg-Vorpommern': 'mv',
    'Niedersachsen': 'ni', 'Nordrhein-Westfalen': 'nw', 'Rheinland-Pfalz': 'rp',
    'Saarland': 'sl', 'Sachsen': 'sn', 'Sachsen-Anhalt': 'st', 'Schleswig-Holstein': 'sh',
    'Thüringen': 'th',
}

MARKS = '□'
NOISE = re.compile(r'^\s*(Seite \d+ von \d+|Teil I+|Allgemeine Fragen)\s*$')


def clean_lines(text):
    out = []
    for line in text.replace('\x0c', '\n').split('\n'):   # \x0c — разрыв страницы PDF
        line = re.sub(r'\s*Seite \d+ von \d+\s*$', '', line.rstrip())
        if NOISE.match(line):
            continue
        out.append(line)
    return out


def join(parts):
    s = ' '.join(p.strip() for p in parts if p.strip())
    s = re.sub(r'\s+', ' ', s)
    # перенос по дефису в PDF: «Bundes- tag» не встречается, но «Einwohnerinnen/ Einwohner» — да
    s = s.replace('/ ', '/')
    return s.strip()


def parse_block(lines, ident):
    """lines — строки после «Aufgabe N» до следующего заголовка."""
    body = [l for l in lines]
    while body and not body[0].strip():
        body.pop(0)
    # картинки: «Bild 1 … Bild 4» в одной строке + список Bild 1..4
    if any(re.match(r'^Bild 1\s+Bild 2', l) for l in body):
        q = join(l for l in body[:next(i for i, l in enumerate(body) if l.startswith('Bild 1'))])
        return q, ['Bild 1', 'Bild 2', 'Bild 3', 'Bild 4'], 'coat'
    # карта: варианты — голые цифры 1..4 у левого края
    nums = [l.strip() for l in body if re.fullmatch(r'[1-4]', l.strip())]
    if nums == ['1', '2', '3', '4']:
        q = join(l for l in body if not re.fullmatch(r'\s*[1-4]\s*', l))
        return q, ['1', '2', '3', '4'], 'map'
    # вариант начинается со значка-чекбокса (в PDF их два вида), перенос
    # варианта — следующая строка без значка; до первого значка — вопрос
    q_parts, options, credit = [], [], None
    for l in body:
        s = l.strip()
        if not s:
            continue
        if s.startswith('©'):            # подпись фото BAMF — фото не берём, рисуем/ищем своё
            credit = s
            continue
        if s[0] in MARKS:
            options.append([s[1:]])
        elif options:
            options[-1].append(s)
        else:
            q_parts.append(s)
    opts = [join(o) for o in options]
    if len(opts) != 4:
        raise ValueError(f'{ident}: {len(opts)} вариантов: {opts}')
    q = join(q_parts)
    # артефакт вёрстки PDF: «184. Auf welcher …» — номер задачи попал в текст вопроса
    q = re.sub(r'^' + re.escape(ident.split('-')[-1]) + r'\. ', '', q)
    if opts == ['Bild 1', 'Bild 2', 'Bild 3', 'Bild 4']:      # гербы в другой раскладке (Hessen)
        return re.sub(r'\s*Bild 1 Bild 2 Bild 3 Bild 4$', '', q), opts, 'coat'
    if q.endswith('In Anlehnung an Bundeswahlordnung (BWO), Anlage 26'):
        return q[:q.index(' In Anlehnung')], opts, 'ballot'       # четыре образца бюллетеня
    if credit:
        return q, opts, 'photo'
    # карта Германии с цифрами 1–4 на месте четырёх земель
    if opts == ['1', '2', '3', '4']:
        return q, opts, 'map'
    return q, opts, None


def main():
    text = open(SRC, encoding='utf-8').read()
    lines = clean_lines(text)
    items, land, part = [], None, 'g'
    cur, buf = None, []

    def flush():
        if cur is None:
            return
        n = cur
        ident = f'{land or "g"}-{n}'
        q, opts, image = parse_block(buf, ident)
        it = {'id': (f'{LANDS[land]}-{n:02d}' if land else f'g-{n:03d}'), 'part': part, 'n': n, 'q': q, 'options': opts}
        if land:
            it['land'] = LANDS[land]
        if image:
            it['image'] = image
        items.append(it)

    for l in lines:
        m = re.match(r'^\s*Fragen für das Bundesland (.+?)\s*$', l)
        if m:
            flush(); cur, buf = None, []
            land, part = m.group(1), 'land'
            if land not in LANDS:
                raise ValueError('неизвестная земля ' + land)
            continue
        m = re.match(r'^Aufgabe (\d+)\s*$', l)
        if m:
            flush()
            cur, buf = int(m.group(1)), []
            continue
        if cur is not None:
            buf.append(l)
    flush()

    general = [i for i in items if i['part'] == 'g']
    by_land = {}
    for i in items:
        if i['part'] == 'land':
            by_land.setdefault(i['land'], []).append(i['n'])
    assert [i['n'] for i in general] == list(range(1, 301)), 'общие вопросы не 1..300'
    assert len(by_land) == 16 and all(v == list(range(1, 11)) for v in by_land.values()), by_land
    for i in items:
        assert i['q'] and all(i['options']), i['id']
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        json.dump({'source': 'BAMF, Gesamtfragenkatalog zum Test „Leben in Deutschland“ und zum „Einbürgerungstest“, Stand: 07.05.2025',
                   'items': items}, f, ensure_ascii=False, indent=1)
        f.write('\n')
    print(f'{len(general)} общих, {sum(len(v) for v in by_land.values())} по землям, '
          f'с картинками: {sum(1 for i in items if i.get("image") == "coat")}, карт: {sum(1 for i in items if i.get("image") == "map")}')


if __name__ == '__main__':
    sys.exit(main())
