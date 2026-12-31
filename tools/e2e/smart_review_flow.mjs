// E2E: умное повторение (js/word-watch.js). Слово открыли три раза — в книге
// и в уроке, — и оно само пришло в «Повторение слов».
//   python -m http.server 8765   (из корня репо)
//   node --experimental-websocket tools/e2e/smart_review_flow.mjs
// 1. Книга и урок: три касания слова, звук и закрытие не считаются →
//    повторение: перевод, подпись, источник → «Убрать» → «Вернуть».
//    320 и 390 px, тёмная и светлая тема, ru и uk; ar — одна проверка.
// 2. Остальные разделы: карточка урока, словарь, автошкола, словарь книги.
// Часы страницы двигает сам сценарий (__shift), минуту между касаниями не ждём.
import { start, openAccess } from './cdp.mjs';

const B = process.env.BASE || 'http://127.0.0.1:8765';
const c = await start(9391);
await openAccess(c);
await c.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const real = Date.now.bind(Date);
  window.__shift = Number(sessionStorage.getItem('__shift')) || 0; Date.now = () => real() + window.__shift; })()` });
await c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
let fail = 0;
const ok = (cond, msg, x) => { console.log((cond ? '  ok   ' : '  FAIL ') + msg + (cond || x === undefined ? '' : '  → ' + JSON.stringify(x))); if (!cond) fail++; };
const J = async expr => JSON.parse(await c.ev(`JSON.stringify(${expr})`));
const waitFor = async (expr, ms = 10000) => { for (let t = 0; t < ms; t += 100) { if (await c.ev(expr)) return true; await c.wait(100); } return false; };
const later = () => c.ev(`sessionStorage.setItem('__shift', window.__shift += 120000)`);
const allErrors = [];
const collect = () => allErrors.push(...c.errors());
const size = width => c.send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: true });

async function fresh(url, storage) {
  await c.go(B + '/404.html', 300);
  await c.ev(`localStorage.clear(); sessionStorage.clear(); ${Object.entries(storage).map(([k, v]) => `localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(typeof v === 'string' ? v : JSON.stringify(v))});`).join('')}`);
  await c.go(B + url, 800);
}
async function tap(find) {
  const p = await J(`(() => { const e = ${find}; const r = e.getClientRects()[0]; return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] });
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await c.wait(350);
}
const smart = () => J(`(WordWatch.flush(), JSON.parse(localStorage.dm_smart_words || '{"w":{}}').w)`);
const count = w => Object.fromEntries(Object.entries(w).map(([k, r]) => [k, r.o.length]));
const TIP = `document.querySelector('.word-tip.word-tip-visible')`;

// Три открытия; между ними подсказку закрывают вторым касанием
async function open3(find, msg, close) {
  for (let i = 0; i < 3; i++) {
    await tap(find);
    if (!i) ok(await waitFor(`!!${TIP}`, 3000), msg + ': подсказка открыта');
    await later();
    await tap(find);          // в книге закрывает, в уроке оставляет — это не открытие
    if (close) await c.ev(close);
    await later();
  }
}

const LANGS = {
  ru: { book: ['осёл', 'Вы открывали это слово 3 раза', 'Книга'], remove: 'Убрать', restore: 'Вернуть', gone: 'Убрано:', note: 'Слова, которые вы часто открываете, приходят сюда сами.', lesson: 'Урок A1·01', three: 'Вы открывали это слово 3 раза' },
  uk: { book: [null, 'Ви відкривали це слово 3 рази', 'Книжка'], remove: 'Прибрати', restore: 'Повернути', gone: 'Прибрано:', note: 'Слова, які ви часто відкриваєте, приходять сюди самі.', lesson: 'Урок A1·01', three: 'Ви відкривали це слово 3 рази' }
};
const seen = await (async () => {      // слово дня уже пройдено — считаем только умные
  await c.go(B + '/404.html', 300);
  const w = await c.ev(`fetch('/data/compounds/index.json').then(r => r.json()).then(d => d.items[0].de)`);
  const d = new Date(), s = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  return { [w]: { b: 1, d: '2099-01-01', t: 1, n: 1, s } };
})();
const shown = () => J(`({ de: rvCardDE.textContent.replace(/\\u00ad/g, ''), ru: rvCardRU.textContent, smart: !rvSmart.hidden, text: rvSmartText.textContent,
  from: rvSmartFrom.textContent, href: rvSmartFrom.getAttribute('href'), remove: rvRemove.textContent, note: document.querySelector('.rv-note').textContent,
  dots: [...rvDots.children].filter(d => !d.hidden).length, fits: document.documentElement.scrollWidth <= innerWidth + 1 })`);
const openReview = async () => { await c.go(B + '/review.html', 800); return waitFor(`!document.getElementById('rvSession').hidden || !document.getElementById('rvResult').hidden`); };

for (const [width, theme, lang] of [[320, 'dark', 'ru'], [390, 'light', 'uk'], [320, 'light', 'uk'], [390, 'dark', 'ru']]) {
  const L = LANGS[lang], tag = `${width}-${theme}-${lang}`;
  console.log(`1. ${width} px, ${theme}, ${lang}`);
  await size(width);
  await fresh('/books.html#book=bremer', { dm_theme: theme, dm_lang: { lang, ts: 1 }, dm_review: seen });
  await waitFor(`typeof Reader !== 'undefined' && !!Reader.state.chapter && Reader.state.pages > 0`);
  await c.wait(500);
  const esel = `[...document.querySelectorAll('.bw')].find(e => /^Esels?$/.test(e.textContent) && (r => r.left >= 0 && r.right <= innerWidth && r.top > 60 && r.bottom < innerHeight - 90)(e.getBoundingClientRect()))`;
  if (!await waitFor(`!!${esel}`, 4000)) { ok(false, 'слово Esel видно на странице'); continue; }
  await open3(esel, 'книга');
  let w = await smart();
  ok(JSON.stringify(count(w)) === '{"der Esel":3}', 'книга: ровно три открытия одного слова', count(w));
  collect();

  await c.go(B + '/lessons/a1/lesson-01/index.html', 1200);
  // первое неслужебное слово фраз
  await c.ev(`window.__w = [...document.querySelectorAll('#phraseGrid .word-has-tip')].find(e => { const r = LessonRender.wordRef(e.dataset.speech); return !ReaderWords.isFunctionWord(r.pos, r.de) && r.de.length > 3; }); __w.scrollIntoView({ block: 'center', behavior: 'instant' }); 1`);
  const ref = await J(`LessonRender.wordRef(__w.dataset.speech)`);
  await open3('__w', 'урок', `document.querySelector('h1').click()`);
  w = await smart();
  const key = Object.keys(w).find(k => k !== 'der Esel');
  ok(Object.keys(w).length === 2 && w[key].o.length === 3 && w[key].s === 'lesson:a1-01', `урок: слово «${key}»`, w);
  collect();

  await openReview();
  let s = await shown();
  ok(s.dots === 2 && s.smart, 'в повторении два слова', s);
  const cards = {};
  for (let i = 0; i < 2; i++) {
    s = await shown(); cards[s.de] = s;
    if (i) break;
    await c.shot(`smart-${tag}.png`);
    await c.ev(`rvCard.click()`); await c.wait(600);
    await c.shot(`smart-${tag}-back.png`);
    await c.ev(`rvRemove.click()`); await c.wait(300);      // «Убрать» на обороте
    const g = await J(`({ undo: !rvUndo.hidden, text: rvUndo.textContent.replace(/\\s+/g, ' ').trim(), dots: [...rvDots.children].filter(d => !d.hidden).length, de: rvCardDE.textContent, flipped: rvCard.classList.contains('flipped'), fits: document.documentElement.scrollWidth <= innerWidth + 1 })`);
    ok(g.undo && g.text === `${L.gone} ${s.de} ${L.restore}` && g.dots === 1 && g.de !== s.de && !g.flipped && g.fits, '«Убрать»: карточки нет, есть «Вернуть»', g);
    await c.shot(`smart-${tag}-removed.png`);
    cards[g.de] = await shown();
  }
  const book = cards['der Esel'], les = Object.values(cards).find(x => x.de !== 'der Esel');
  ok(book && (!L.book[0] || book.ru === L.book[0]) && book.ru && book.text === L.book[1] && book.from === L.book[2] && book.href === 'books.html#book=bremer', 'слово книги: перевод, подпись, источник', book);
  ok(les && les.ru && les.text === L.three && les.from === L.lesson && les.href === 'lessons/a1/lesson-01/index.html', `слово урока: «${les?.de}» — ${les?.ru}`, [les, ref]);
  ok(Object.values(cards).every(x => x.fits && x.remove === L.remove && x.note === L.note), 'кнопка, строка-пояснение, без прокрутки вбок');
  // убранное не возвращается само
  const gone = (await J(`[...document.querySelectorAll('#rvUndoWord')].map(e => e.textContent)`))[0];
  await c.ev(`rvRestore.click()`); await c.wait(300);
  s = await shown();
  ok(s.de === gone && s.dots === 2 && await c.ev(`rvUndo.hidden`), '«Вернуть»: карточка снова здесь', s);
  await later();
  await c.ev(`rvRemove.click()`); await c.wait(300);
  await openReview();
  s = await shown();
  ok(s.de !== gone && s.dots === 1, 'после перезагрузки убранного слова нет', s);
  await later();
  await c.ev(`rvRemove.click()`); await c.wait(500);          // последняя карточка
  const end = await J(`({ result: !rvResult.hidden, undo: !rvUndo.hidden, xp: Progress.getXP(), title: rvResultTitle.textContent })`);
  ok(end.result && end.undo && end.xp === 0 && end.title === (lang === "uk" ? "На сьогодні все" : "На сегодня всё"), 'убрали всё: «На сегодня всё», без XP, «Вернуть» на месте', end);
  await c.shot(`smart-${tag}-empty.png`);
  await later();
  await c.ev(`rvRestore.click()`);
  ok(await waitFor(`!rvSession.hidden`), '«Вернуть» после последней карточки начинает сессию');
  // число на главной то же, что на странице
  await c.go(B + '/index.html', 1200);
  ok(await waitFor(`reviewCount.textContent === '1' && !reviewCard.hidden`), 'главная: то же число', await c.ev(`reviewCount.textContent`));
  collect();
}

console.log('2. Остальные разделы');
await size(390);
await fresh('/lessons/a1/lesson-01/index.html', { dm_theme: 'dark', dm_review: seen });
await c.wait(500);
await c.ev(`document.querySelector('#flashcard, .flashcard').scrollIntoView({ block: 'center', behavior: 'instant' })`);
for (let i = 0; i < 4; i++) { await c.ev(`document.querySelector('.flashcard').click()`); await c.wait(200); await later(); }
let w = await smart();
ok(Object.values(w).length <= 1, 'карточка урока: переворот считается один раз из двух', count(w));
await c.ev(`(() => { const i = LESSON_DATA.vocabulary.findIndex(v => !LessonRender.cardRef(v).pos); window.__card = LESSON_DATA.vocabulary[i]; })()`);
collect();

await c.go(B + '/index.html#dict', 1500);
await waitFor(`!!document.querySelector('[data-i]')`);
await c.ev(`localStorage.removeItem('dm_smart_words')`);
const dict = await c.ev(`(() => { const el = [...document.querySelectorAll('[data-i]')].find(e => /der Vater|das Haus|die Familie|kommen|heißen/.test(e.textContent)) || document.querySelector('[data-i]'); (el.matches('button') ? el : el.querySelector('button') || el).click(); return el.textContent.trim().slice(0, 60); })()`);
await c.wait(500);
w = await smart();
ok(Object.values(w).length === 1 && Object.values(w)[0].s === 'dict', `словарь: «${dict}»`, w);
collect();

await c.go(B + '/fahrschule.html#u=k-01', 1500);
if (!await waitFor(`!!document.querySelector('.fs-w')`, 5000)) ok(false, 'автошкола открылась');
else {
  await c.ev(`localStorage.removeItem('dm_smart_words')`);
  await c.ev(`window.__w = [...document.querySelectorAll('.fs-w')].find(e => /^[A-ZÄÖÜ]?[a-zäöüß]{6,}$/.test(e.textContent)); __w.scrollIntoView({ block: 'center', behavior: 'instant' }); 1`);
  await tap('__w'); await later(); await tap('__w');
  w = await smart();
  ok(Object.values(w).length === 1 && Object.values(w)[0].o.length === 1 && /^drive:/.test(Object.values(w)[0].s), 'автошкола: тап считается, закрытие нет', w);
}
collect();

console.log('3. Арабский');
const now = Date.now();
await fresh('/review.html', { dm_theme: 'dark', dm_lang: { lang: 'ar', ts: 1 }, dm_review: seen,
  dm_smart_words: { m: 1, w: { 'der Esel': { o: [now - 9e6, now - 6e6, now - 3e6, now - 2e6, now - 1e6], ru: 'حمار', s: 'book:bremer' } } } });
await waitFor(`!rvSession.hidden`);
let s = await shown();
ok(![s.text, s.from, s.remove, s.note].some(t => /[а-яё]/i.test(t)) && /5/.test(s.text) && s.ru === 'حمار' && s.fits, 'подписи переведены', s);
await c.shot('smart-390-ar.png');
collect();

ok(allErrors.length === 0, 'без ошибок JS', allErrors);
c.close();
console.log(fail ? `FAIL: ${fail}` : 'PASS smart review flow');
process.exit(fail ? 1 : 0);
