'use strict';
/* Обновление не должно терять прогресс: у каждого ключа localStorage есть
   запись ниже, а всё, что помечено cloud, переживает потерю телефона
   (exportAll → пустое устройство → importAll). Правило — в CLAUDE.md. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

const now = Date.now();   // умные слова старше 30 дней чистятся
// Ключ → пример значения. Ключ с «:» — префикс, пример — { хвост: значение }.
const CLOUD = {
  'dm_progress': { schema: 2, xp: 118, xpBase: 100, xpEvents: { 'a1-01:fill:x': 18 }, activeDays: ['2026-12-23', '2026-12-24'], lastActive: '2026-12-24', streak: 2, completedLessons: ['a1-01'], lessonScores: { 'a1-01': 87 } },
  'dm_sections:': { 'a1-02': { done: ['fill', 'match'], scores: { fill: 90, match: 100 } } },
  'dm_lesson_pos:': { 'a1-02': { read: 0.5, ts: now, i: 3, f: 0.2, tab: 'match' } },
  'dm_last_lesson': 'a1-02',
  'dm_book_pos:': { bremer: { ch: 'ch-02', ts: now } },
  'dm_book_words:': { bremer: { Esel: { de: 'Esel', ru: 'осёл', n: 2, ts: now, status: 'known', statusTs: now, seen: ['Esel'] } } },
  'dm_vocab_status': { Haus: { status: 'known', statusTs: now } },
  'dm_vocab_known': { Haus: 1 },
  'dm_review': { Haus: { b: 2, d: '2026-12-30', t: now, n: 3, s: '2026-12-01' } },
  'dm_lid': { q: { 'q-001': { c: 2, w: 1, l: 1, t: now } }, x: { [now]: { s: 30, n: 33, land: 'by' } } },
  'dm_fs_progress': { 't-01': { n: 2, done: true, seen: [0, 1] } },
  'dm_fs_exam': { base: { tries: 0, passed: 0, best: 4 }, records: { r1: { points: 4, passed: true, ts: now } }, tries: 1, passed: 1, best: 4, last: { points: 4, passed: true, ts: now } },
  'dm_fs_last_pos': { id: 't-01', ts: now },
  'dm_fs_last': 't-01',
  'dm_scn_done': { 'sz-01': { roles: { A: 1 }, quiz: '4 / 5' } },
  'dm_news_seen:': { '2026-11-10-koeln': String(now) },
  'dm_land_quiz:': { bayern: '7' },
  'dm_land_game': '12',
  'dm_lid_land': 'by',
  'dm_idioms': { seen: { wurst: now }, best: 8 },
  'dm_kino': { seen: { 'tos-herz': now } },
  'dm_grammar': { t: { 'a1-verb2': { s: 6, d: now }, 'a1-klammer': { s: 2, d: 0 } }, p: { 'a1-verb2:zeit': { b: 1, d: '2026-12-30', t: now, n: 4, s: '2026-12-29' } } },
  'dm_smart_words': { m: now, w: { 'der See': { o: [now - 900000, [now - 600000, 20000], now], ru: 'озеро', s: 'book:storm' }, gehen: { o: [now], x: now, r: now, ru: 'шёл', de: 'ging', p: 1, s: 'lesson:a1-18' } } }
};
const DEVICE = {
  'dm_exercise:': 'начатые упражнения урока; сданные секции — в облаке',
  'dm_cards:': 'место в колоде карточек; сданная секция — в облаке',
  'dm_theme': 'тема', 'dm_lang': 'язык; у бота своя копия', 'dm_lang_synced': 'что отправлено боту',
  'dm_voice': 'голос', 'dm_voice_rate': 'скорость голоса', 'dm_reader_prefs': 'вид ридера', 'dm_tg_palette': 'цвета Telegram',
  'dm_lid_tr': 'показ перевода', 'dm_fs_tr': 'показ перевода', 'dm_dlg_tr': 'показ перевода', 'dm_dlg_tone': 'тон голосов',
  'dm_fs_open': 'раскрытые темы', 'dm_land_level': 'уровень текста', 'dm_home_tab': 'вкладка (sessionStorage)',
  'dm_resume': 'переход из «Продолжить» (sessionStorage)', 'dm_install_banner_hidden': 'баннер закрыт', 'tg_welcomed': 'приветствие показано',
  'dm_support_reminder': 'когда напоминали', 'dm_tts_debug': 'отладка', 'dm_tts_offline_notice': 'подсказка показана (sessionStorage)',
  'dm_sync': 'префикс служебных ключей', 'dm_sync_dirty': 'есть неотправленное', 'dm_sync_last': 'время синхронизации',
  'dm_access': 'права: сервер', 'dm_access_token': 'вход', 'dm_access_login': 'вход', 'dm_access_fresh': 'права', 'dm_access_checked': 'права', 'dm_access_cfg': 'цены'
};

/* ── Каждый ключ учтён, ни один не пропал ── */
const used = new Set();
for (const f of fs.readdirSync(path.join(root, 'js')).filter(f => f.endsWith('.js')).map(f => 'js/' + f).concat('index.html')) {
  const src = read(f);
  assert(!/localStorage\.clear\(/.test(src), f + ': localStorage.clear() стирает прогресс');
  for (const m of src.matchAll(/['"`]((?:dm|tg)_[a-z_]+:?)(?=['"`])/g)) used.add(m[1]);
}
const listed = { ...CLOUD, ...DEVICE };
assert.deepEqual([...used].filter(k => !(k in listed)), [], 'новый ключ: добавьте его в CLOUD или DEVICE (CLAUDE.md)');
assert.deepEqual(Object.keys(listed).filter(k => !used.has(k)), [], 'ключ исчез из кода: старые данные пользователей больше не читаются');
console.log(`PASS ${used.size} storage keys are accounted for`);

/* ── Облако возвращает всё ── */
function device(seed) {
  const s = {};
  Object.defineProperties(s, {
    getItem: { value: k => (Object.hasOwn(s, k) ? s[k] : null) },
    setItem: { value: (k, v) => { s[k] = String(v); } },
    removeItem: { value: k => { delete s[k]; } }
  });
  Object.assign(s, seed);
  const ctx = vm.createContext({ localStorage: s, console, Event, window: { dispatchEvent() {}, addEventListener() {} },
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] } });
  vm.runInContext(read('js/progress-model.js') + '\n' + read('js/progress.js') + '\nthis.P = Progress;', ctx);
  return { s, P: ctx.P };
}
const text = v => (typeof v === 'string' ? v : JSON.stringify(v));
const seed = {};
for (const [k, v] of Object.entries(CLOUD)) {
  if (k.endsWith(':')) for (const [tail, one] of Object.entries(v)) seed[k + tail] = text(one);
  else seed[k] = text(v);
}
module.exports = { seed };   // для tools/e2e/progress_update_flow.mjs
const value = v => { try { return JSON.parse(v); } catch { return v; } };
const old = device(seed), cloud = JSON.parse(JSON.stringify(old.P.exportAll()));
const fresh = device({});
fresh.P.importAll(cloud);
for (const k of Object.keys(seed)) assert.deepEqual(value(fresh.s[k] ?? null), value(seed[k]), k + ' не вернулся из облака');
// Повторное слияние и снимок старого клиента (без extra) ничего не отнимают
fresh.P.importAll(cloud);
const { extra, ...older } = cloud;
fresh.P.importAll(older);
for (const k of Object.keys(seed)) assert.deepEqual(value(fresh.s[k] ?? null), value(seed[k]), k + ' потерялся при повторном слиянии');
console.log(`PASS ${Object.keys(CLOUD).length} kinds of progress return from the cloud to an empty device`);

// Два устройства: лучшее из обоих
const M = require('../js/progress-model.js');
const a = { scenes: { x: { roles: { A: 1 }, quiz: '2 / 5' } }, news: { n: 5 }, landQuiz: { by: 3 }, landGame: 4, lidLand: 'by' };
const b = { scenes: { x: { roles: { B: 1 }, quiz: '4 / 5' } }, news: { n: 2, m: 1 }, landQuiz: { by: 8 }, landGame: 1 };
assert.deepEqual(M.extra({ idioms: { seen: { a: 5 }, best: 3 } }, { idioms: { seen: { a: 2, b: 1 }, best: 9 } }).idioms, { seen: { a: 5, b: 1 }, best: 9 });
{
  const rec = (b, t, n) => ({ b, d: '2027-01-0' + (b + 1), t, n, s: '2026-12-31' });
  assert.deepEqual(M.extra({ grammar: { t: { x: { s: 6, d: 5 } }, p: { 'x:a': rec(2, 10, 3) } } }, { grammar: { t: { x: { s: 2, d: 0 }, y: { s: 1, d: 0 } }, p: { 'x:a': rec(0, 20, 4) } } }).grammar,
    { t: { x: { s: 6, d: 5 }, y: { s: 1, d: 0 } }, p: { 'x:a': rec(0, 20, 4) } }, 'грамматика: шаги — максимум, узор — последний ответ');
}
assert.deepEqual(M.extra(a, b), { scenes: { x: { roles: { A: 1, B: 1 }, quiz: '4 / 5' } }, news: { m: 1, n: 5 }, landQuiz: { by: 8 }, landGame: 4, lidLand: 'by' });
assert.deepEqual(M.extra(M.extra(a, b), b), M.extra(b, a));
console.log('PASS best results of two devices are kept');

/* ── Начатые упражнения переживают правку текста ── */
const lesson = word => ({ id: 't-01', exercises: {
  fillBlanks: [{ before: word, blank: 'x' }], dictation: [{ word: 'x' }],
  multipleChoice: [{ question: word, options: ['1', '2'], correctIndex: 1 }], matching: [{ id: 1, de: 'a', ru: word }] } });
function openLesson(store, data) {
  const ctx = vm.createContext({ console, window: { innerWidth: 1000 }, LESSON_DATA: data, Progress: {}, setTimeout,
    localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    document: { getElementById: () => null, querySelectorAll: () => [] } });
  vm.runInContext(read('js/exercises.js').replace('return { init,', 'return { session, init,') + '\nthis.S = Exercises.session;', ctx);
  return JSON.parse(JSON.stringify(ctx.S.answers));
}
const before = lesson('опечатка'), answers = { blank: 'x', 'choice:0': 1, 'match:1': true };
const stored = { 'dm_exercise:t-01': JSON.stringify({ signature: JSON.stringify(before.exercises), answers, order: {}, steps: {} }) };
assert.deepEqual(openLesson(stored, before), answers, 'формат до 2026-12-24 читается');
assert.deepEqual(openLesson(stored, lesson('исправлено')), answers, 'правка текста не стирает ответы');
const changed = lesson('x'); changed.exercises.multipleChoice[0].options.push('3');
assert.deepEqual(openLesson(stored, changed), {}, 'другие задания — начинаем заново');
console.log('PASS wording fixes keep unfinished exercises');
