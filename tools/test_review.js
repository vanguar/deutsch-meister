'use strict';
/* Повторение слов (js/review.js): расписание, план дня, лимиты,
   облачный снимок и одинаковое слияние на клиенте и сервере.
   Запуск: node tools/test_review.js                              */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const M = require('../js/progress-model.js');
// значения из vm-контекста — другие прототипы; сравниваем как JSON
const plain = x => JSON.parse(JSON.stringify(x));
const deq = (a, b, msg) => assert.deepStrictEqual(plain(a), plain(b), msg);

function storage(init) {
  const s = {};
  Object.defineProperties(s, {
    getItem: { value: k => (Object.prototype.hasOwnProperty.call(s, k) ? s[k] : null) },
    setItem: { value: (k, v) => { s[k] = String(v); } },
    removeItem: { value: k => { delete s[k]; } }
  });
  Object.entries(init || {}).forEach(([k, v]) => s.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)));
  return s;
}
function events() { const map = {}; return { addEventListener(k, fn) { (map[k] ||= []).push(fn); }, dispatchEvent(e) { (map[e.type] || []).forEach(fn => fn(e)); } }; }

function env(init) {
  const localStorage = storage(init);
  const document = { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
  const ctx = vm.createContext({ localStorage, document, window: events(), Event, console, Date, JSON, Math, Object, Array, Set, Number, String });
  vm.runInContext(read('js/progress-model.js') + '\n' + read('js/progress.js') + '\n' + read('js/review.js') +
    '\nthis.P = Progress; this.R = Review;', ctx);
  return { ls: localStorage, P: ctx.P, R: ctx.R };
}

// словарь: 3 урока по 6 слов + слово из новостей
const items = [];
['a1-01', 'a1-02', 'a1-03'].forEach(l => { for (let i = 0; i < 6; i++) items.push({ de: `${l}-w${i}`, ru: 'x', l }); });
items.push({ de: 'news-word', ru: 'x', lv: 'b1', news: 'n1' });

/* ── даты ── */
{
  const { R } = env();
  assert.equal(R.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(R.addDays('2026-03-28', 2), '2026-03-30', 'DST не сдвигает день');
  assert.equal(R.daysBetween('2026-12-11', '2027-01-10'), 30);
  assert.equal(R.today(new Date(2026, 0, 5, 23, 59)), '2026-01-05', 'местный день, не UTC');
}

/* ── расписание ── */
{
  const { R } = env();
  const day = '2026-12-11';
  let rec = R.schedule(undefined, true, day, 1);
  deq({ b: rec.b, d: rec.d, n: rec.n, s: rec.s }, { b: 1, d: '2026-12-12', n: 1, s: day });
  const ladder = [];
  for (let i = 0; i < 7; i++) { rec = R.schedule(rec, true, day, i + 2); ladder.push(R.daysBetween(day, rec.d)); }
  deq(ladder, [3, 7, 16, 35, 90, 90, 90], 'интервалы растут и упираются в 90 дней');
  const lapse = R.schedule(rec, false, '2027-02-01', 99);
  deq({ b: lapse.b, d: lapse.d, s: lapse.s, n: lapse.n }, { b: 0, d: '2027-02-02', s: day, n: 9 }, 'ошибка — ступень 0, завтра; день первого ответа сохраняется');
}

/* ── пустая колода: без пройденных карточек ничего не предлагается ── */
{
  const { R } = env();
  assert.equal(R.needsCourse([]), false);
  const p = R.plan(items, { day: '2026-12-11' });
  assert.equal(p.total, 0);
  assert.equal(p.opened, 0);
}

/* ── слова открываются уроками: карточки пройдены или урок засчитан ── */
{
  const { R } = env({
    'dm_sections:a1-01': { done: ['flashcards'], scores: {} },
    'dm_sections:a1-02': { done: ['fill', 'choice'], scores: {} },   // карточки не пройдены
    dm_progress: { completedLessons: ['a1-03'], lessonScores: {} }
  });
  assert.equal(R.needsCourse([]), true);
  const p = R.plan(items, { day: '2026-12-11' });
  deq(p.fresh.map(i => i.de), [...items.slice(0, 6), ...items.slice(12, 16)].map(i => i.de),
    'новые — по порядку курса, только открытые уроки, не больше 10 в день');
  assert.equal(p.fresh.some(i => i.news), false, 'слова новостей в повторение не идут');
  assert.equal(p.tomorrow, 2, 'остаток новых придёт завтра');
  assert.equal(p.next, '2026-12-12');
}

/* ── «Знаю» в словаре: новым не предлагается ── */
{
  const { R } = env({ 'dm_sections:a1-01': { done: ['flashcards'] }, dm_vocab_known: { 'a1-01-w0': 1, 'a1-01-w1': 1 } });
  const p = R.plan(items, { day: '2026-12-11' });
  deq(p.fresh.map(i => i.de), ['a1-01-w2', 'a1-01-w3', 'a1-01-w4', 'a1-01-w5']);
}

/* ── дневной лимит новых считается по дню первого ответа ── */
{
  const { R, ls } = env({ 'dm_sections:a1-01': { done: ['flashcards'] }, 'dm_sections:a1-02': { done: ['flashcards'] } });
  const t0 = new Date(2026, 11, 11, 9).getTime();
  for (let i = 0; i < 8; i++) R.answer(items[i].de, true, t0 + i);
  let p = R.plan(items, { day: '2026-12-11' });
  assert.equal(p.fresh.length, 2, '8 новых уже начаты сегодня — осталось 2 из 10');
  assert.equal(p.due.length, 0, 'отвеченные сегодня до завтра не показываются');
  p = R.plan(items, { day: '2026-12-12' });
  assert.equal(p.due.length, 8, 'завтра они к повторению');
  assert.equal(p.fresh.length, 4, 'и новые снова доступны (осталось 4 в открытых уроках)');
  assert.ok(JSON.parse(ls.getItem('dm_review'))['a1-01-w0'], 'ответ записан сразу');
}

/* ── порядок повторов: сначала самые просроченные, потом с меньшей ступенью ── */
{
  const map = {
    'a1-01-w0': { b: 3, d: '2026-12-10', t: 1, n: 3 },
    'a1-01-w1': { b: 1, d: '2026-12-10', t: 1, n: 1 },
    'a1-01-w2': { b: 0, d: '2026-12-01', t: 1, n: 2 },
    'a1-01-w3': { b: 2, d: '2026-12-20', t: 1, n: 2 }
  };
  const { R } = env({ dm_review: map });
  const p = R.plan(items, { day: '2026-12-11' });
  deq(p.due.map(i => i.de), ['a1-01-w2', 'a1-01-w1', 'a1-01-w0']);
  assert.equal(p.next, '2026-12-20');
}

/* ── сессия: не больше 20 карточек, повторы раньше новых ── */
{
  const big = [];
  for (let i = 0; i < 40; i++) big.push({ de: 'w' + i, l: 'a1-01' });
  const map = {};
  for (let i = 0; i < 25; i++) map['w' + i] = { b: 1, d: '2026-12-01', t: 1, n: 1 };
  const { R } = env({ dm_review: map, 'dm_sections:a1-01': { done: ['flashcards'] } });
  const p = R.plan(big, { day: '2026-12-11' });
  assert.equal(p.total, 35);
  const s = R.session(p);
  assert.equal(s.length, 20);
  assert.ok(s.every(it => map[it.de]), 'при 25 просроченных новые не вклиниваются');
}

/* ── масштаб: 1300 слов и 1300 записей — план считается быстро ── */
{
  const big = [];
  const map = {};
  for (let i = 0; i < 1300; i++) {
    big.push({ de: 'w' + i, l: 'a1-' + String(1 + (i % 20)).padStart(2, '0') });
    map['w' + i] = { b: i % 7, d: '2026-12-' + String(1 + (i % 28)).padStart(2, '0'), t: i, n: 1 };
  }
  const { R } = env({ dm_review: map });
  const t = process.hrtime.bigint();
  for (let i = 0; i < 50; i++) R.plan(big, { day: '2026-12-11' });
  const ms = Number(process.hrtime.bigint() - t) / 1e6 / 50;
  assert.ok(ms < 20, `план на 1300 слов: ${ms.toFixed(2)} мс`);
  const size = JSON.stringify(M.review(map)).length;
  assert.ok(size < 80000, `снимок повторения на весь словарь компактный: ${size} байт`);
}

/* ── слово дня: одно в день, сверх лимита, без уроков, потом обычные повторы ── */
{
  const words = ['A', 'B'].map(x => ({ de: 'die ' + x, ru: 'x', parts: [{ de: 'x', ru: 'x' }] }));
  const all = words.concat(items);
  const t0 = new Date(2026, 11, 11, 9).getTime();
  const { R } = env();
  let p = R.plan(all, { day: '2026-12-11' });
  assert.equal(p.word.de, 'die A', 'новичок без уроков получает первое слово');
  assert.equal(p.total, 1);
  R.answer('die A', true, t0);
  assert.equal(R.needsCourse(words), false, 'ради слова дня словарь курса не грузим');
  p = R.plan(all, { day: '2026-12-11' });
  deq([p.word, p.total, p.next, p.tomorrow], [null, 0, '2026-12-12', 2], 'второе — только завтра, вместе с повтором первого');
  p = R.plan(all, { day: '2026-12-12' });
  deq(R.session(p).map(i => i.de), ['die B', 'die A'], 'завтра: новое слово и повтор вчерашнего');
  p = R.plan(all, { day: '2026-12-20', map: Object.fromEntries(words.map(w => [w.de, { b: 3, d: '2027-01-05', t: 1, n: 3, s: '2026-12-01' }])) });
  deq([p.word, p.total, p.next], [null, 0, '2027-01-05'], 'слова кончились — остаются повторы');

  const course = env({ 'dm_sections:a1-01': { done: ['flashcards'] }, 'dm_sections:a1-02': { done: ['flashcards'] } });
  p = course.R.plan(all, { day: '2026-12-11' });
  deq([p.fresh.length, p.total, course.R.session(p)[0].de], [10, 11, 'die A'], 'слово дня не отнимает место у новых');
  course.R.answer('die A', false, t0);
  p = course.R.plan(all, { day: '2026-12-11' });
  deq([p.fresh.length, p.word], [10, null], 'и не тратит дневной лимит');
  assert.equal(course.R.isStale(words), true, 'пришёл прогресс уроков — нужен словарь');
  assert.equal(course.R.isStale(all), false);

  // Настоящие слова: оба вида, перевод на трёх языках той же формы
  const load = f => JSON.parse(read(f)).items;
  const ru = load('data/compounds/index.json');
  assert.equal(ru.length, 60);
  deq([...new Set(ru.map(w => w.k))].sort(), ['k', 'u']);
  for (const lang of ['uk', 'ar']) deq(load(`i18n/${lang}/compounds/index.json`).map(w => [w.de, w.parts.length, w.ex]), ru.map(w => [w.de, w.parts.length, w.ex]));
}

/* ── битые данные не ломают расписание ── */
{
  const { R } = env({ dm_review: '{"a":{"b":"x","d":"nope"},"b":null,"c":{"b":2,"d":"2026-12-01","t":5,"n":2}}' });
  deq(Object.keys(R.read()), ['c']);
  const broken = env({ dm_review: '{not json' });
  deq(broken.R.read(), {});
}

/* ── облако: снимок несёт review, слияние по каждому слову ── */
{
  const { P, ls } = env({ dm_review: { a: { b: 2, d: '2026-12-15', t: 100, n: 2, s: '2026-12-01' }, b: { b: 1, d: '2026-12-12', t: 50, n: 1, s: '2026-12-10' } } });
  deq(Object.keys(P.exportAll().review).sort(), ['a', 'b']);
  P.importAll({ review: {
    a: { b: 0, d: '2026-12-12', t: 90, n: 3, s: '2026-11-30' },   // старее по t: локальный ответ остаётся
    b: { b: 2, d: '2026-12-14', t: 70, n: 2, s: '2026-12-10' },   // новее: берём облачный
    c: { b: 1, d: '2026-12-12', t: 10, n: 1, s: '2026-12-11' }    // только в облаке
  } });
  const r = JSON.parse(ls.getItem('dm_review'));
  deq(r.a, { b: 2, d: '2026-12-15', t: 100, n: 3, s: '2026-11-30' });
  deq(r.b, { b: 2, d: '2026-12-14', t: 70, n: 2, s: '2026-12-10' });
  assert.ok(r.c);
  P.importAll({ progress: {} });
  assert.equal(Object.keys(JSON.parse(ls.getItem('dm_review'))).length, 3, 'снимок старого клиента без review ничего не стирает');
}

/* ── клиент и сервер сливают одинаково ── */
const fixtures = [
  [{ a: { b: 1, d: '2026-12-12', t: 5, n: 1, s: '2026-12-11' } }, { a: { b: 3, d: '2026-12-20', t: 9, n: 4, s: '2026-12-01' } }],
  [{ a: { b: 1, d: '2026-12-12', t: 5, n: 1 } }, { a: { b: 2, d: '2026-12-13', t: 5, n: 2 } }],
  [{ a: { b: 9, d: '2026-12-12', t: 5, n: 1 }, z: 'junk' }, { a: { b: 1, d: 'bad', t: 1, n: 1 }, y: { b: '2', d: '2026-01-01', t: '7', n: 1.9 } }],
  [null, { q: { b: 0, d: '2026-12-12', t: 1, n: 1, s: 'x' } }],
  [{}, {}]
];
const py = spawnSync(process.env.PYTHON || 'python', ['-B', '-c',
  'import json,sys; from api.progress_state import merge_review; print(json.dumps([merge_review(*x) for x in json.load(sys.stdin)]))'],
  { cwd: root, input: JSON.stringify(fixtures), encoding: 'utf8' });
assert.equal(py.status, 0, py.stderr);
deq(JSON.parse(py.stdout), fixtures.map(([a, b]) => M.review(a || {}, b || {})));

console.log('PASS review: schedule, daily plan, limits, ordering, scale, corrupt data, cloud merge parity');
