'use strict';
/* Платный доступ: правила js/access.js и api/payments.py совпадают.
   Один и тот же data/access.json, одни и те же index.json разделов —
   для каждого ключа контента (все уроки, диалоги, книги, новости, главы,
   праздники, земли, юниты автошколы, режимы LiD) клиент и сервер должны
   ответить одинаково при каждом состоянии пользователя.
   Плюс: офлайн без порядка раздела — не замок (fail-open), до запуска —
   всё открыто.
   Запуск: node tools/test_access.js                                       */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const json = f => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
const CFG = json('data/access.json');
const SRC = fs.readFileSync(path.join(root, 'js/access.js'), 'utf8');

/* ── все ключи контента ── */
const keys = ['vocab', 'review', 'unknown:x'];
for (const [lv, n] of [['a1', 20], ['a2', 20], ['b1', 14], ['b2', 14]]) {
  for (let i = 1; i <= n; i++) keys.push(`lesson:${lv}-${String(i).padStart(2, '0')}`);
}
json('data/dialogs/index.json').items.forEach(it => keys.push('dialog:' + it.id));
json('data/books/index.json').books.forEach(it => keys.push('book:' + it.id));
json('data/news/index.json').items.forEach(it => keys.push('news:' + it.id));
json('data/history/index.json').chapters.forEach(it => keys.push('history:' + it.id));
json('data/idioms/index.json').items.forEach(it => keys.push('idiom:' + it.id));
json('data/grammar/index.json').items.forEach(it => keys.push('grammar:' + it.id));
keys.push('grammar:a2-probe');
json('data/holidays/index.json').items.forEach(it => keys.push('holiday:' + it.id));
[...new Set(json('data/laender/index.json').items.map(it => it.land))].forEach(l => keys.push('land:' + l));
const fsIndex = json('data/fahrschule/index.json');
fsIndex.topics.forEach(t => t.units.forEach(u => keys.push('fs:' + u)));
keys.push('fs:x-01');
for (let i = 0; i < 10; i++) keys.push('lid:b' + i);
keys.push('lid:land', 'lid:exam', 'lid:miss');

/* ── клиент: js/access.js в песочнице ── */
const INDEX = {
  book: ['books', 'books'], news: ['news', 'items'], history: ['history', 'chapters'],
  holiday: ['holidays', 'items'], land: ['laender', 'items'], fs: ['fahrschule', 'topics'],
  idiom: ['idioms', 'items']
};
function orders() {
  const out = {};
  for (const [section, [dir, field]] of Object.entries(INDEX)) {
    const items = json(`data/${dir}/index.json`)[field];
    if (section === 'land') out[section] = [...new Set(items.map(i => i.land))];
    else if (section === 'fs') out[section] = items.map(t => t.units);
    else out[section] = items.map(i => i.id);
  }
  return out;
}

function client(state, cfg, { withOrders = true, fetchFails = false } = {}) {
  const ls = new Map([['dm_access', JSON.stringify({ uid: '0', s: state })],
    ['dm_access_cfg', JSON.stringify({ cfg, orders: withOrders ? orders() : {} })]]);
  const ss = new Map([['dm_access_fresh', '1'], ['dm_access_checked', '0']]);
  const store = m => ({ getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) });
  const classes = new Set();
  const win = {
    localStorage: store(ls), sessionStorage: store(ss), URLSearchParams,
    location: { pathname: '/deutsch-meister/index.html' },
    requestAnimationFrame: f => f(), setTimeout: () => 0,
    fetch: () => (fetchFails ? Promise.reject(new Error('offline')) : Promise.reject(new Error('no network in test'))),
    document: {
      currentScript: null, readyState: 'loading', body: null,
      documentElement: { classList: { add: c => classes.add(c), toggle: () => {} } },
      addEventListener: () => {}, querySelector: () => null, querySelectorAll: () => []
    }
  };
  win.window = win;
  vm.runInNewContext(SRC, win);
  return { A: win.Access, classes };
}

/* ── сервер: api/payments.py ── */
function server(cases) {
  const py = process.env.PYTHON || 'python';
  const code = [
    'import json, sys',
    "sys.path.insert(0, 'api')",
    'import payments as P',
    'out = []',
    'for c in json.load(sys.stdin):',
    "    out.append([P.has_access(c['state'], k, c['cfg']) for k in c['keys']])",
    'print(json.dumps(out))'
  ].join('\n');
  const r = spawnSync(py, ['-X', 'utf8', '-c', code], { cwd: root, input: JSON.stringify(cases), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

const product = CFG.product;
const STATES = {
  'до запуска': { launched: false, legacy: false, products: [] },
  'новый': { launched: true, legacy: false, products: [] },
  'legacy': { launched: true, legacy: true, products: [] },
  'купил': { launched: true, legacy: false, products: [product] },
  'legacy + купил': { launched: true, legacy: true, products: [product] }
};
const PREMIUM = Object.assign({}, CFG, { premium_for_all: ['book:kafka', 'news:*'] });
const cases = [];
for (const [name, st] of Object.entries(STATES)) {
  cases.push({ name, state: st, cfg: CFG, keys });
  cases.push({ name: name + ' (premium_for_all)', state: st, cfg: PREMIUM, keys });
}
const srv = server(cases);
cases.forEach((c, i) => {
  const { A } = client(c.state, c.cfg);
  const cli = c.keys.map(k => A.can(k));
  const diff = c.keys.filter((k, j) => cli[j] !== srv[i][j]);
  assert.deepEqual(diff, [], `${c.name}: клиент и сервер расходятся на ${diff.join(', ')}`);
});

/* ── смысл правил ── */
const { A: fresh } = client(STATES['новый'], CFG);
const open = keys.filter(k => fresh.can(k));
assert.deepEqual(open.filter(k => k.startsWith('lesson:')).length, 20, 'новый: открыт ровно A1 (20 уроков)');
const freeIdioms = json('data/idioms/index.json').items.filter(i => fresh.can('idiom:' + i.id));
assert.deepEqual([freeIdioms.length, [...new Set(freeIdioms.map(i => i.t))].join()], [10, 'essen'], 'новый: открыта ровно тема «Про еду»');
const grammar = keys.filter(k => k.startsWith('grammar:'));
assert.deepEqual(grammar.filter(k => !fresh.can(k)), grammar.filter(k => !k.startsWith('grammar:a1-')), 'грамматика: A1 бесплатно, дальше — полный доступ');
assert.ok(fresh.can('lesson:a1-20') && !fresh.can('lesson:a2-01'));
assert.equal(open.filter(k => k.startsWith('dialog:')).length, 11, 'новый: 10 диалогов A1 и первая сцена');
assert.ok(fresh.can('dialog:sz-01') && !fresh.can('dialog:sz-02'), 'сцены: первая — для пробы, остальные платные');
for (const s of ['book', 'news', 'history', 'holiday', 'land']) {
  assert.equal(open.filter(k => k.startsWith(s + ':')).length, 2, `новый: первые 2 в разделе ${s}`);
}
assert.deepEqual(open.filter(k => k.startsWith('fs:')), fsIndex.topics[0].units.map(u => 'fs:' + u), 'автошкола: первая тема');
assert.ok(!fresh.can('fs:x-01'), 'пробный экзамен — платный');
assert.deepEqual(open.filter(k => k.startsWith('lid:')), ['lid:b0', 'lid:miss'], 'LiD: первый блок и ошибки');
assert.ok(fresh.can('vocab') && fresh.can('review'), 'словарь и повторение бесплатны');
assert.ok(fresh.can('land:baden-wuerttemberg') && fresh.can('land:bayern') && !fresh.can('land:berlin'));

const { A: pre } = client(STATES['до запуска'], CFG);
assert.ok(keys.every(k => pre.can(k)), 'до запуска открыто всё');
const { A: noState } = client(null, CFG);
assert.ok(keys.every(k => noState.can(k)), 'прав ещё нет (первый запуск) — не замок');

/* ── офлайн: порядка раздела нет — ждём, потом fail-open ── */
const { A: off } = client(STATES['новый'], CFG, { withOrders: false, fetchFails: true });
assert.equal(off._verdict('book:hebel'), 'wait', 'нет порядка — сначала догружаем');
assert.equal(off._verdict('lesson:b2-01'), 'locked', 'урокам порядок не нужен');
let retried = false;
assert.equal(off.allow('book:hebel', () => { retried = true; }), false);
setTimeout(() => {
  assert.ok(retried, 'офлайн без порядка — книга открывается (fail-open), не вечное ожидание');
  assert.equal(off._verdict('book:hebel'), 'open');

  /* ── урок по прямой ссылке прячется до отрисовки, если закрыт по кэшу ── */
  const lesson = st => {
    const ls = new Map([['dm_access', JSON.stringify({ uid: '0', s: st })], ['dm_access_cfg', JSON.stringify({ cfg: CFG, orders: {} })]]);
    const classes = new Set();
    const store = m => ({ getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) });
    const win = {
      localStorage: store(ls), sessionStorage: store(new Map([['dm_access_fresh', '1'], ['dm_access_checked', '0']])),
      URLSearchParams, location: { pathname: '/deutsch-meister/lessons/b1/lesson-03/index.html' },
      requestAnimationFrame: f => f(), setTimeout: () => 0, fetch: () => Promise.reject(new Error('x')),
      document: { currentScript: null, readyState: 'loading', body: null,
        documentElement: { classList: { add: c => classes.add(c), toggle: () => {} } },
        addEventListener: () => {}, querySelector: () => null, querySelectorAll: () => [] }
    };
    win.window = win;
    vm.runInNewContext(SRC, win);
    return classes.has('acc-page-locked');
  };
  assert.ok(lesson(STATES['новый']), 'B1 для нового — скрыт до отрисовки');
  assert.ok(!lesson(STATES['legacy']), 'legacy — урок виден');
  assert.ok(!lesson(STATES['до запуска']), 'до запуска — урок виден');
  assert.ok(!lesson(null), 'нет данных — урок виден');

  console.log(`access: ${keys.length} ключей × ${cases.length} состояний — клиент и сервер согласны; правила и fail-open в порядке`);
}, 20);
