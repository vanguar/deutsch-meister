'use strict';
/* Умные слова (js/word-watch.js): подсчёт открытий, одно слово из разных
   форм, служебные слова, «забыл», «Убрать», план дня, перенос из книг,
   слияние устройств. Время подставляется, ничего не ждём.
   Запуск: node tools/test_word_watch.js                              */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const plain = x => JSON.parse(JSON.stringify(x));
const deq = (a, b, msg) => assert.deepStrictEqual(plain(a), plain(b), msg);
const M = require('../js/progress-model.js');

const MIN = 60000, DAY = 86400000;
const T0 = new Date(2027, 0, 10, 12).getTime();

function storage(init, limit = Infinity) {
  const s = {};
  Object.defineProperties(s, {
    getItem: { value: k => (Object.hasOwn(s, k) ? s[k] : null) },
    setItem: { value: (k, v) => { if (String(v).length > limit) throw new Error('QuotaExceededError'); s[k] = String(v); } },
    removeItem: { value: k => { delete s[k]; } }
  });
  Object.entries(init || {}).forEach(([k, v]) => { s[k] = typeof v === 'string' ? v : JSON.stringify(v); });
  return s;
}

// Устройство: часы под управлением теста (d.now), модули — настоящие
function device(init, opts = {}) {
  const clock = { now: opts.now || T0 };
  class FakeDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(clock.now); }
    static now() { return clock.now; }
  }
  const localStorage = opts.storage || storage(init);
  const document = { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, documentElement: { dataset: {} } };
  const quiet = { ...console, warn() {} };
  const ctx = vm.createContext({ localStorage, document, window: { addEventListener() {}, dispatchEvent() {} }, Event, console: quiet, Date: FakeDate,
    location: { pathname: opts.page || '/books.html' }, setTimeout: () => 1, clearTimeout() {}, LESSON_DATA: opts.lesson || {} });
  const files = ['progress-model', 'progress', 'reader-words', 'word-watch', 'review'].concat(opts.lesson ? ['lesson-render'] : []);
  vm.runInContext(files.map(f => read(`js/${f}.js`)).join('\n') + '\nthis.P = Progress; this.W = WordWatch; this.R = Review; this.RW = ReaderWords;' +
    (opts.lesson ? 'this.L = LessonRender;' : ''), ctx);
  const d = { ls: localStorage, clock, P: ctx.P, W: ctx.W, R: ctx.R, RW: ctx.RW, L: ctx.L };
  d.open = (ref, at = clock.now) => { clock.now = at; ctx.W.open({ ru: 'перевод', s: 'book:bremer', ...ref }); ctx.W.flush(); };
  d.times = (ref, n = 3, at = clock.now) => { for (let i = 0; i < n; i++) d.open(ref, at + i * 2 * MIN); };
  d.smart = () => JSON.parse(localStorage.getItem('dm_smart_words') || '{"w":{}}');
  d.review = () => JSON.parse(localStorage.getItem('dm_review') || '{}');
  d.plan = (items = [], day) => ctx.R.plan(items, day ? { day } : undefined);
  d.fresh = (items, day) => plain(d.plan(items, day).fresh.map(i => i.de));
  return d;
}
const sync = (a, b) => { const x = plain(a.P.exportAll()), y = plain(b.P.exportAll()); a.P.importAll(y); b.P.importAll(x); };
const verb = { de: 'gehen', pos: 'гл.', ru: 'идти' };
const noun = (de, a, ru = de) => ({ de, a, ru, pos: 'сущ.' });

/* ── сколько это открытий ── */
{
  const d = device();
  [0, 4000, 10000].forEach(ms => d.open(verb, T0 + ms));
  assert.equal(d.smart().w.gehen.o.length, 1, '3 нажатия за 10 секунд — одно открытие');
  assert.deepEqual(d.fresh(), []);
  const chain = device();
  [0, 40, 80, 120].forEach(s => chain.open(verb, T0 + s * 1000));
  assert.equal(chain.smart().w.gehen.o.length, 1, 'каждый перерыв короче минуты — одно открытие');
  const e = device();
  e.times(verb, 2);
  assert.deepEqual(e.fresh(), [], 'двух мало');
  e.open(verb, T0 + 10 * MIN);
  assert.deepEqual(e.fresh(), ['gehen'], '3 с перерывами — в повторении');
  assert.equal(e.R.needsCourse([]), true, 'словарь курса нужен: карточка может быть в нём');
  const p = e.plan();
  deq([p.fresh[0].ru, p.smart.get('gehen').n, p.smart.get('gehen').s], ['идти', 3, 'book:bremer'], 'перевод и источник хранит само слово');
}
{
  const d = device();
  d.times(verb, 2);
  d.open(verb, T0 + 31 * DAY);
  assert.deepEqual(d.fresh(), [], '2 открытия сегодня и 1 через 31 день — не попало');
  d.open(verb, T0 + 32 * DAY); d.open(verb, T0 + 33 * DAY);
  assert.deepEqual(d.fresh(), ['gehen'], 'а 3 за последние дни — да');
  const many = device();
  many.times(verb, 9);
  assert.equal(many.smart().w.gehen.o.length, M.SMART.KEEP, 'храним последние открытия');
}

/* ── одно слово и разные слова ── */
{
  const d = device();
  // как в книге: форма приводится к лемме глоссарием (ReaderTip.lookup)
  const g = JSON.parse(read('data/books/hauff/glossary.json'));
  assert.equal(g.w.ging, 'gehen');
  d.open({ ...verb, de: g.w.ging }, T0);
  // как в уроке: по словарю подсказок
  const lesson = device({}, { lesson: { id: 'a1-18' }, page: '/lessons/a1/lesson-18/index.html' });
  deq([lesson.L.wordRef('gegangen').de, lesson.L.wordRef('ging').de, lesson.L.wordRef('gehen').de], ['gehen', 'gehen', 'gehen']);
  assert.equal(lesson.L.wordRef('ging').ru, 'идти', 'перевод — словарной формы');
  d.open({ ...lesson.L.wordRef('gegangen'), s: 'lesson:a1-18' }, T0 + 5 * MIN);
  d.open({ ...lesson.L.wordRef('gehen'), s: 'lesson:a1-18' }, T0 + 9 * MIN);
  assert.deepEqual(Object.keys(d.smart().w), ['gehen'], 'ging + gegangen + gehen — одно слово');
  assert.deepEqual(d.fresh(), ['gehen']);
  assert.equal(lesson.W.source('a1-18'), 'lesson:a1-18');

  const see = device();
  see.times(noun('See', 'der', 'озеро')); see.times(noun('See', 'die', 'море'));
  assert.deepEqual(see.fresh().sort(), ['der See', 'die See'], 'der See и die See — разные');
  const mon = device();
  mon.open(noun('Montag', '')); mon.open(noun('Montag', 'der'), T0 + 5 * MIN); mon.open(noun('Montag', ''), T0 + 9 * MIN);
  assert.deepEqual(mon.fresh(), ['der Montag'], 'Montag и der Montag — одно слово');
  const bare = device({ dm_review: { Montag: { b: 4, d: '2027-02-01', t: 1, n: 5, s: '2026-12-01' } } });
  bare.times(noun('Montag', 'der'));
  assert.equal(bare.review().Montag.b, 1, 'запись о повторении без артикля — то же слово');
  assert.equal(bare.plan([{ de: 'Montag', w: 'Montag', a: '', ru: 'понедельник' }]).smart.get('Montag').n, 3);
  const self = device();
  self.open({ de: 'sich nähern', ru: 'приближаться' }); self.open({ de: 'nähern', ru: 'приближать' }, T0 + 5 * MIN); self.open({ de: 'sich nähern', ru: 'приближаться' }, T0 + 9 * MIN);
  const item = self.plan().fresh[0];
  deq([item.de, item.w, item.ru], ['nähern', 'sich nähern', 'приближаться'], 'возвратный глагол на карточке — с sich');

  // форма без надёжной словарной формы считается сама по себе
  deq([lesson.L.wordRef('Reise', false).de, lesson.L.wordRef('unbekanntes').de], ['Reise', 'unbekanntes']);
  // таблица форм урока не спорит с глоссариями
  const known = {};
  (function walk(dir) {
    for (const f of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      if (f.isDirectory()) walk(dir + '/' + f.name);
      else if (/gloss/.test(f.name) || /fahrschule$/.test(dir) && /^[a-z]-\d+\.json$/.test(f.name)) {
        const file = JSON.parse(read(dir + '/' + f.name)), { w, l } = /gloss/.test(f.name) ? file : file.gloss || {};
        for (const [form, v] of Object.entries(w || {})) { const lemma = v.l || v, e = l[lemma] || {}; (known[form] ||= new Set()).add(M.wordKey(lemma)).add((e.art || '') + '_' + M.wordKey(lemma)); }
      }
    }
  })('data');
  const table = /const LEMMAS = `([^`]*)`/.exec(read('js/lesson-render.js'))[1].trim().split(/\s+/);
  assert.ok(table.length > 200);
  for (const line of table) { const [lemma, forms] = line.split(':'); for (const f of forms.split(',')) assert.ok(known[f.toLowerCase()]?.has(lemma), `${f} → ${lemma} нет в глоссариях`); }
}

/* ── служебные слова и имена ── */
{
  const d = device();
  [['und', 'союз'], ['der/die/das', 'артикль'], ['aber', 'спол.'], ['nicht', 'أداة'], ['noch', 'нареч.'], ['Bremen', 'геогр.'], ['Karl', 'имя собств.'], ['trotz', 'предлог']]
    .forEach(([de, pos], i) => d.times({ de, pos }, 3, T0 + i * 10 * MIN));
  assert.deepEqual(d.smart().w, {}, 'und, der, aber, nicht и имена не берём');
  const l = device({}, { lesson: { id: 'a1-01' } });
  ['und', 'der', 'nicht', 'Und'].forEach(w => assert.ok(l.RW.isFunctionWord(l.L.wordRef(w).pos, w), w + ' — служебное и в подсказке урока'));
  assert.ok(!l.RW.isFunctionWord(l.L.wordRef('Haus').pos, 'Haus'));
  assert.ok(l.L.cardRef({ de: 'um … zu', ru: 'чтобы' }).pos && !l.L.cardRef({ de: 'zu Fuß', ru: 'пешком' }).pos);
  const fn = JSON.parse(read('data/vocab/index.json')).items.filter(i => i.fn).map(i => i.de);
  assert.ok(fn.includes('weil') && fn.includes('zwei') && !fn.includes('gehen') && !fn.includes('laut (+D)') && fn.length < 90, 'пометка в словаре курса');
}

/* ── отметка «Знаю»: нужны 3 открытия после неё ── */
for (const where of ['dm_vocab_status', 'dm_book_words:bremer']) {
  const at = T0 + 10 * MIN;
  const d = device({ [where]: { gehen: { status: 'known', statusTs: at, n: 1, ts: at, pos: 'гл.', ru: 'идти' } } });
  d.times(verb, 3);
  assert.deepEqual(d.fresh(), [], where + ': открытия до отметки не считаются');
  d.times(verb, 2, at + 5 * MIN);
  assert.deepEqual(d.fresh(), []);
  d.open(verb, at + 60 * MIN);
  assert.deepEqual(d.fresh(), ['gehen'], where + ': 3 открытия после отметки');
}

/* ── уже повторяется, а перевод открыли снова ── */
{
  const today = '2027-01-10', tomorrow = '2027-01-11';
  const strong = { b: 4, d: '2027-01-20', t: T0 - DAY, n: 5, s: '2026-12-01' };
  const d = device({ dm_review: { 'gehen → gegangen': strong } }), phone = device({ dm_review: { 'gehen → gegangen': strong } });
  d.open(verb);
  deq(d.review()['gehen → gegangen'], { b: 1, d: tomorrow, t: T0, n: 5, s: '2026-12-01' }, '«Помню», потом подглядел: показ завтра');
  sync(d, phone);
  deq([d.review()['gehen → gegangen'].d, phone.review()['gehen → gegangen'].d], [tomorrow, tomorrow], 'слияние это не отменяет');
  d.open(verb, T0 + 3 * 60 * MIN);
  assert.equal(d.review()['gehen → gegangen'].t, T0, 'второй раз за день не меняем');
  const soon = device({ dm_review: { gehen: { ...strong, t: T0 - 5 * MIN } } });
  soon.open(verb);
  assert.equal(soon.review().gehen.b, 4, 'первые 10 минут после ответа не считаются');
  const due = device({ dm_review: { gehen: { ...strong, d: today } } });
  due.open(verb);
  deq([due.review().gehen.b, due.review().gehen.d], [1, today], 'ждёт показа сегодня — сегодня и покажем');
  const one = device({ dm_review: { gehen: strong } });
  one.open(verb); one.open(verb, T0 + 5000);
  assert.equal(one.smart().w.gehen.o.length, 1);
}

/* ── «Убрать» и «Вернуть» ── */
{
  const a = device(), b = device();
  a.times(verb); sync(a, b);
  assert.deepEqual(b.fresh(), ['gehen'], 'второе устройство видит слово');
  a.clock.now = b.clock.now = T0 + 60 * MIN;
  a.W.remove('gehen');
  assert.deepEqual(a.fresh(), []);
  sync(b, a); sync(a, b);
  assert.deepEqual([a.fresh(), b.fresh()], [[], []], '«Убрать» и слияние — слово не вернулось');
  a.clock.now += MIN; a.W.restore('gehen');
  sync(a, b);
  assert.deepEqual([a.fresh(), b.fresh()], [['gehen'], ['gehen']], '«Вернуть»');
  a.clock.now += MIN; a.W.remove('gehen');
  a.times(verb, 2, a.clock.now + 5 * MIN);
  assert.deepEqual(a.fresh(), [], 'два новых открытия — ещё рано');
  a.open(verb, a.clock.now + 5 * MIN);
  assert.deepEqual(a.fresh(), ['gehen'], 'три новых — слово снова здесь');

  // уже повторялось: убранное не показывается, хотя запись о повторении цела
  const old = { b: 5, d: '2027-01-01', t: 1, n: 5, s: '2026-12-01' };
  const r = device({ dm_review: { gehen: old } });
  r.times(verb);
  assert.equal(r.plan().due.length, 1);
  r.clock.now += MIN; r.W.remove('gehen');
  assert.equal(r.plan().total, 0);
  deq(r.review().gehen.n, 5);
  const course = [{ de: 'gehen', w: 'gehen', a: '', ru: 'идти', l: 'a1-07' }];
  assert.equal(r.plan(course).total, 0, 'и как слово урока тоже');
}

/* ── план дня: 7 умных и 3 из урока ── */
{
  const items = Array.from({ length: 15 }, (_, i) => ({ de: 'урок' + i, w: 'урок' + i, ru: 'x', l: 'a1-01' }));
  const d = device({ 'dm_sections:a1-01': { done: ['flashcards'] } });
  for (let i = 0; i < 15; i++) d.times({ de: 'wort' + String.fromCharCode(97 + i) }, i === 14 ? 5 : 3, T0 - DAY + i * 20 * MIN);
  d.clock.now = T0;
  const kinds = list => [list.filter(x => /^wort/.test(x)).length, list.filter(x => /^урок/.test(x)).length];
  let fresh = d.fresh(items);
  assert.deepEqual(kinds(fresh), [7, 3], '15 умных слов и 15 слов урока = 7 и 3');
  assert.equal(fresh[0], 'worto', 'сначала то, что открывали чаще');
  assert.equal(d.plan(items).total, 10);
  fresh.slice(0, 4).forEach(de => d.R.answer(de, true, T0));
  assert.deepEqual(kinds(d.fresh(items)), [3, 3], 'посреди дня доли те же');
  d.fresh(items).forEach(de => d.R.answer(de, true, T0));
  assert.equal(d.plan(items).total, 0, 'не больше 10 новых в день');
  d.clock.now = T0 + DAY;
  assert.deepEqual(kinds(d.fresh(items)), [7, 3], 'завтра снова');
  assert.equal(d.plan(items).due.length, 10);
  assert.deepEqual(kinds(d.fresh([])), [8, 0], 'мест урока никто не занял — их берут умные');
  const few = device({ 'dm_sections:a1-01': { done: ['flashcards'] } });
  few.times({ de: 'worta' });
  assert.deepEqual(kinds(few.fresh(items)), [1, 9], 'и наоборот');
  // слово курса: карточка оттуда, одна
  const both = device({ 'dm_sections:a1-01': { done: ['flashcards'] } });
  both.times({ de: 'gehen', ru: 'старый перевод' });
  const p = both.plan([{ de: 'gehen → gegangen', w: 'gehen → gegangen', ru: 'йти', l: 'a1-18' }, { de: 'gehen', w: 'gehen', ru: 'йти', l: 'a1-01' }]);
  deq(p.fresh.map(i => [i.de, i.ru]), [['gehen', 'йти']], 'перевод из словаря курса, на языке интерфейса');
}

/* ── перенос из книг: один раз ── */
{
  const w = (de, more) => ({ [de]: { de, ru: de, pos: 'сущ.', art: 'der', n: 4, ts: T0 - 5 * DAY, status: 'new', seen: [de], ...more } });
  const words = { ...w('Esel'), ...w('Alt', { ts: T0 - 40 * DAY }), ...w('Zwei', { n: 2 }), ...w('Kenn', { status: 'known' }), ...w('und', { pos: 'союз', art: '' }), ...w('Bremen', { pos: 'геогр.', art: '' }) };
  const d = device({ 'dm_book_words:bremer': words });
  const before = d.ls.getItem('dm_book_words:bremer');
  assert.deepEqual(d.fresh(), ['der Esel'], 'n ≥ 3, свежее, без «Знаю», не служебное и не имя');
  deq([d.plan().smart.get('der Esel').n, d.plan().smart.get('der Esel').s], [4, 'book:bremer']);
  assert.equal(d.ls.getItem('dm_book_words:bremer'), before, 'сборник книги не тронут');
  d.ls.setItem('dm_book_words:kafka', JSON.stringify(w('Käfer')));
  assert.deepEqual(d.fresh(), ['der Esel'], 'второй раз не переносим');
  // новый телефон пуст, книги приходят из облака старой версии — их слова тоже нужны
  const old = device({ 'dm_book_words:bremer': words }).P.exportAll();
  delete old.extra.smart;
  const phone = device();
  assert.deepEqual(phone.fresh(), []);
  phone.P.importAll(plain(old));
  assert.deepEqual(phone.fresh(), ['der Esel']);
}

/* ── слияние: ничего не теряет, не считает дважды, порядок не важен ── */
{
  const a = device(), b = device();
  a.open(verb, T0); b.open(verb, T0 + 10 * MIN);
  sync(a, b); sync(a, b); sync(b, a);
  deq([a.smart(), b.smart().w.gehen.o], [b.smart(), [T0, T0 + 10 * MIN]], 'одинаково на обоих, без повторов');
  b.open(verb, T0 + 20 * MIN); sync(a, b);
  assert.deepEqual([a.fresh(), b.fresh()], [['gehen'], ['gehen']], 'открытия двух устройств складываются');
  // псевдослучайные записи: коммутативность и повторное слияние
  let seed = 7;
  const rnd = n => (seed = (seed * 16807) % 2147483647) % n;
  const rec = () => ({ o: Array.from({ length: rnd(6) }, () => (rnd(2) ? T0 + rnd(20) * 30000 : [T0 + rnd(20) * 30000, rnd(50000)])),
    ...(rnd(2) && { x: rnd(9) }), ...(rnd(2) && { r: rnd(9) }), ...(rnd(3) && { ru: 'п' + rnd(3), s: 'book:' + rnd(3) }), ...(rnd(4) === 0 && { p: 1, de: 'f' }) });
  for (let i = 0; i < 500; i++) {
    const x = { m: rnd(3), w: { k: rec() } }, y = { m: rnd(3), w: { k: rec(), z: rec() } }, xy = M.smart(x, y);
    deq(xy, M.smart(y, x)); deq(M.smart(xy, xy), xy); deq(M.smart(xy, {}), xy);
  }
  deq(M.smart({ w: { a: null, b: 'x', c: { o: 'no' }, '': { o: [1] } } }), { m: 0, w: {} }, 'мусор отбрасывается');
}

/* ── чистка: старое без порога уходит и не возвращается из облака ── */
{
  const cloud = device(), d = device();
  cloud.open({ de: 'alt' }, T0 - 40 * DAY); cloud.times({ de: 'neu' }, 3, T0 - 40 * DAY);
  cloud.times({ de: 'lernen' }, 1, T0 - 40 * DAY);
  d.ls.setItem('dm_review', JSON.stringify({ lernen: { b: 1, d: '2027-01-01', t: 1, n: 1, s: '2026-12-01' } }));
  d.P.importAll(plain(cloud.P.exportAll()));
  d.open(verb, T0);
  assert.deepEqual(Object.keys(d.smart().w), ['gehen', 'lernen', 'neu'], 'порог не набран за 30 дней — удалено; то, что повторяется, осталось');
  const w = {}, review = {};
  for (let i = 0; i < 700; i++) w['w' + i] = { o: [T0 - i * MIN], ru: 'x' };
  for (let i = 0; i < 30; i++) review['w' + (650 + i)] = {};
  const kept = M.smartPrune({ m: 1, w }, review, T0).w;
  assert.equal(Object.keys(kept).length, M.SMART.MAX + 30);
  assert.ok(kept.w0 && kept.w660 && !kept.w600);
  assert.ok(JSON.stringify(kept).length < 60000, 'снимок остаётся небольшим');
}

/* ── переполненное хранилище и приватный режим чтению не мешают ── */
{
  const full = device({}, { storage: storage({}, 5) });
  full.times(verb);
  assert.deepEqual(full.fresh(), []);
  const closed = {}; ['getItem', 'setItem'].forEach(k => { closed[k] = () => { throw new Error('denied'); }; });
  const priv = device({}, { storage: closed });
  priv.times(verb);
  assert.equal(priv.W.hasReady(), false);
  const broken = device({ dm_smart_words: '{oops' });
  broken.times(verb);
  assert.deepEqual(broken.fresh(), ['gehen']);
}

/* ── нажатие не тормозит: 500 слов ждут, 1300 повторяются ── */
{
  const w = {}, review = {};
  for (let i = 0; i < 500; i++) w['wort' + i] = { o: [T0 - 3 * DAY, T0 - 2 * DAY, T0 - DAY], ru: 'перевод слова', s: 'book:bremer' };
  for (let i = 0; i < 1300; i++) review['w' + i] = { b: 2, d: '2027-02-01', t: 1, n: 2, s: '2026-12-01' };
  const d = device({ dm_smart_words: { m: 1, w }, dm_review: review });
  const t = process.hrtime.bigint();
  for (let i = 0; i < 20; i++) d.open(verb, T0 + i * 2 * MIN);
  const ms = Number(process.hrtime.bigint() - t) / 1e6 / 20;
  assert.ok(ms < 40, `запись открытия: ${ms.toFixed(1)} мс`);
  console.log(`  запись одного открытия — ${ms.toFixed(1)} мс`);
}

/* ── каждый раздел с переводом слов сообщает об открытии ── */
for (const page of ['books', 'news', 'history', 'holidays', 'laender', 'fahrschule', 'index', 'review', 'lessons/a1/lesson-01/index', 'lessons/b2/lesson-14/index']) {
  const html = read(page + '.html'), at = f => html.indexOf(`js/${f}.js?v=`);
  assert.ok(at('progress-model') > 0 && at('word-watch') > at('progress-model') && at('reader-words') > 0, page + ': js/word-watch.js подключён');
}
for (const f of ['lesson-render', 'flashcards', 'reader', 'reader-dict', 'reader-cards', 'fahrschule', 'vocab']) assert.ok(/WordWatch\.open\(/.test(read(`js/${f}.js`)), f);
assert.ok(!/WordWatch\.open\(/.test(read('js/review-page.js')), 'карточки повторения не считаются');

console.log('PASS word watch: counting, lemmas, function words, known, lapse, remove/restore, daily plan, books, merge, prune, quota');
