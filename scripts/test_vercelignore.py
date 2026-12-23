#!/usr/bin/env python3
"""
test_vercelignore.py — на Vercel уходит ровно то, что нужно бэкенду.

Запуск:  python scripts/test_vercelignore.py

Не хватает data/access.json или data/<раздел>/index.json — payments.py молча
получит пустой список и сломает доступ; лишнее (data/audio, promo) — упрёмся в
лимит загрузки 100 МБ. Правила .vercelignore применяет сам git: синтаксис тот же.
"""
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from api import payments  # noqa: E402


def git_files(*args):
    out = subprocess.run(['git', 'ls-files', '-z', *args], cwd=ROOT, check=True, capture_output=True)
    return set(filter(None, out.stdout.decode('utf-8').split('\0')))


uploaded = git_files() - git_files('-c', '-i', '--exclude-from=.vercelignore')
required = {'pyproject.toml', 'data/access.json'}
required |= {p.relative_to(ROOT).as_posix() for p in (ROOT / 'api').glob('*.py')}
required |= {f'data/{folder}/index.json' for folder, _ in payments.INDEX.values()}

missing, extra = sorted(required - uploaded), sorted(uploaded - required)
if missing or extra:
    print('Не попадёт на Vercel, а нужно:', missing)
    print('Уйдёт на Vercel зря:', extra[:20], f'(всего {len(extra)})')
    sys.exit(1)
size = sum((ROOT / f).stat().st_size for f in uploaded)
print(f'.vercelignore: {len(uploaded)} files, {size / 1024:.0f} KB')
