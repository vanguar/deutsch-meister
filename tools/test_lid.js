'use strict';
/* Тест «Leben in Deutschland»: данные раздела (data/lid + i18n/uk|ar/lid),
   качество переводов и одинаковое слияние прогресса на клиенте и сервере.
   Запуск: node tools/test_lid.js                                          */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const json = f => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
const M = require('../js/progress-model.js');

const catalog = json('tools/lid/src/catalog.json').items;
const index = json('data/lid/index.json');
const langs = { ru: json('data/lid/questions.json').items, uk: json('i18n/uk/lid/questions.json').items, ar: json('i18n/ar/lid/questions.json').items };

/* ── полнота и структура ── */
assert.equal(catalog.length, 460, 'каталог: 300 общих + 16 × 10');
assert.equal(index.lands.length, 16);
assert.deepEqual(index.total, { general: 300, land: 10 });
for (const [lang, items] of Object.entries(langs)) {
  assert.equal(items.length, 460, `${lang}: все вопросы переведены`);
  const ids = items.map(q => q.id);
  assert.equal(new Set(ids).size, ids.length, `${lang}: без дублей`);
  assert.deepEqual(ids, catalog.map(q => q.id), `${lang}: порядок как в каталоге`);
}
const byId = Object.fromEntries(catalog.map(q => [q.id, q]));
for (const q of langs.ru) {
  const src = byId[q.id];
  assert.equal(q.q, src.q, `${q.id}: немецкий текст вопроса без изменений`);
  const opts = q.pics || q.o;
  assert.equal(opts.length, 4, `${q.id}: 4 варианта`);
  assert.ok(Number.isInteger(q.a) && q.a >= 0 && q.a < 4, `${q.id}: ответ 0–3`);
  if (q.o) assert.deepEqual(q.o, src.options, `${q.id}: немецкие варианты без изменений`);
  for (const f of [q.img, ...(q.pics || [])].filter(Boolean)) {
    assert.ok(fs.existsSync(path.join(root, 'data/lid/img', f)), `${q.id}: нет картинки ${f}`);
  }
  if (src.land) assert.equal(q.land, src.land);
}
// ответы одинаковы во всех языках, переводы на месте
for (const lang of ['uk', 'ar']) {
  langs[lang].forEach((q, i) => {
    const ru = langs.ru[i];
    assert.equal(q.a, ru.a, `${q.id}: ответ ${lang} = ru`);
    assert.deepEqual(q.pics || null, ru.pics || null);
    assert.ok(q.t && q.t.q, `${q.id}/${lang}: перевод вопроса`);
    assert.equal(!!q.t.o, !!ru.t.o, `${q.id}/${lang}: перевод вариантов там же, где в ru`);
  });
}

/* ── качество переводов ── */
const CYR = /[А-Яа-яЁёІіЇїЄєҐґ]/;
const RU_ONLY = /[ыЫэЭъЪёЁ]/;
const UK_ONLY = /[іІїЇєЄґҐ]/;
for (const q of langs.ar) {
  const texts = [q.t.q, ...(q.t.o || [])];
  texts.forEach(t => assert.ok(!CYR.test(t), `${q.id}/ar: кириллица в «${t}»`));
}
for (const q of langs.uk) {
  [q.t.q, ...(q.t.o || [])].forEach(t => assert.ok(!RU_ONLY.test(t), `${q.id}/uk: русская буква в «${t}»`));
}
for (const q of langs.ru) {
  [q.t.q, ...(q.t.o || [])].forEach(t => {
    assert.ok(CYR.test(t) || /^[\d\s%.,=–-]+$/.test(t), `${q.id}/ru: нет перевода «${t}»`);
    assert.ok(!UK_ONLY.test(t), `${q.id}/ru: украинская буква в «${t}»`);
  });
}

/* ── экзамен: каждая земля даёт 30 + 3 ── */
for (const { id } of index.lands) {
  assert.equal(index.exam[id], true, `экзамен открыт: ${id}`);
  assert.equal(langs.ru.filter(q => q.land === id).length, 10);
}
assert.equal(langs.ru.filter(q => !q.land).length, 300);

/* ── прогресс: слияние на клиенте и сервере одинаково ── */
const fixtures = [
  [{ q: { 'g-001': { c: 2, w: 1, l: 0, t: 5 }, bad: { c: 1 } }, x: { 100: { s: 20, n: 33, land: 'by' } } },
   { q: { 'g-001': { c: 1, w: 3, l: 1, t: 9 }, 'bw-02': { c: 1, w: 0, l: 1, t: 3 } }, x: { 200: { s: 30, n: 33, land: 'bw' }, x: {} } }],
  [{ q: { 'g-002': { c: '3', w: -1, l: 1, t: 4 } } }, null],
  [{}, { x: Object.fromEntries(Array.from({ length: 60 }, (_, i) => [String(1000 + i), { s: i % 34, n: 33, land: 'he' }])) }],
  [{ q: { 'g-003': { c: 1, w: 0, l: 1, t: 7 } } }, { q: { 'g-003': { c: 1, w: 1, l: 0, t: 7 } } }]
];
const py = spawnSync(process.env.PYTHON || 'python', ['-B', '-c',
  'import json,sys; from api.progress_state import merge_lid; print(json.dumps([merge_lid(*x) for x in json.load(sys.stdin)]))'],
  { cwd: root, input: JSON.stringify(fixtures), encoding: 'utf8' });
assert.equal(py.status, 0, py.stderr);
const js = fixtures.map(([a, b]) => M.lid(a || {}, b || {}));
assert.deepEqual(JSON.parse(py.stdout), JSON.parse(JSON.stringify(js)));
assert.equal(Object.keys(js[2].x).length, 50, 'экзаменов хранится не больше 50');
assert.ok(!js[0].q.bad, 'битый id отброшен');
assert.equal(js[0].q['g-001'].l, 1, 'последний ответ — по времени');
assert.equal(js[3].q['g-003'].l, 1, 'при равном времени остаётся первая запись');

console.log('PASS lid: 460 questions × ru/uk/ar, answers, images, translation hygiene, exam sets, merge parity');
