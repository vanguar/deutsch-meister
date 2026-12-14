#!/usr/bin/env python3
"""
tools/access/inject.py — подключить js/access.js на всех страницах.

access.js (платный доступ) должен стоять сразу после js/i18n.js: так он
выполняется в <head> до данных урока и первой отрисовки и может спрятать
закрытый урок, открытый по прямой ссылке или из кэша Service Worker.
Скрипт ставит тег с тем же префиксом пути и той же ?v=, что у i18n.js,
во все страницы корня, во все оболочки уроков и в gen_template.html.
Повторный запуск ничего не меняет.

  python tools/access/inject.py           # вставить, где нет
  python tools/access/inject.py --check   # только проверить (exit 1, если где-то нет)
"""
import glob
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
I18N = re.compile(r'(?P<indent>[ \t]*)<script src="(?P<prefix>[^"]*?)js/i18n\.js(?P<ver>\?v=\d+)?"></script>[^\n]*\n')


def pages():
    files = sorted(glob.glob(os.path.join(ROOT, '*.html')))
    files += sorted(glob.glob(os.path.join(ROOT, 'lessons', '*', '*', 'index.html')))
    return files


def inject(text):
    """(новый текст, статус): 'ok' — уже есть, 'added', 'skip' — нет i18n.js."""
    if 'js/access.js' in text:
        return text, 'ok'
    m = I18N.search(text)
    if not m:
        return text, 'skip'
    tag = '{indent}<!-- платный доступ: сразу после языка, до данных и первой отрисовки -->\n' \
          '{indent}<script src="{prefix}js/access.js{ver}"></script>\n'.format(
              indent=m.group('indent'), prefix=m.group('prefix'), ver=m.group('ver') or '')
    return text[:m.end()] + tag + text[m.end():], 'added'


def main():
    check = '--check' in sys.argv
    missing, added = [], 0
    for path in pages():
        with open(path, encoding='utf-8', newline='') as f:
            text = f.read()
        new, status = inject(text)
        rel = os.path.relpath(path, ROOT).replace(os.sep, '/')
        if status == 'skip':
            continue
        if status == 'added':
            if check:
                missing.append(rel)
                continue
            with open(path, 'w', encoding='utf-8', newline='') as f:
                f.write(new)
            added += 1
    if check:
        if missing:
            print('access.js не подключён: ' + ', '.join(missing))
            print('Запустите: python tools/access/inject.py')
            return 1
        print('access.js подключён на всех страницах с i18n.js')
        return 0
    print(f'access.js: добавлен в {added} файл(ов)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
