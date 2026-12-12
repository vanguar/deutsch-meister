// E2E: повторение слов (review.html + плашка на главной).
//   python -m http.server 8765   (из корня репо)
//   node --experimental-websocket tools/e2e/review_flow.mjs
// 1. Новичок: плашки нет, страница объясняет, откуда берутся слова.
// 2. Карточки урока A1-01 пройдены: плашка с числом слов → сессия →
//    «Не помню» повторяется в конце → итог, +10 XP один раз в день →
//    «На сегодня всё» и на странице, и на главной.
// 3. Вчерашние ответы: слова приходят как «Повторение», раньше новых.
// 4. uk / ar: без русских строк; светлая тема и 320 px без прокрутки вбок.
import { start } from './cdp.mjs';

const B = process.env.BASE || 'http://127.0.0.1:8765';
const c = await start(9367);
let fail = 0;
const ok = (cond, msg, x) => { console.log((cond ? '  ok   ' : '  FAIL ') + msg + (cond || x === undefined ? '' : '  → ' + JSON.stringify(x))); if (!cond) fail++; };
const waitFor = async (expr, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await c.ev(expr)) return true; await c.wait(100); } return false; };
const J = async expr => JSON.parse(await c.ev(`JSON.stringify(${expr})`));
const local = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
const today = local(new Date());
const yesterday = local(new Date(Date.now() - 86400000));
const allErrors = [];

async function fresh(url, storage = {}) {
  await c.go(B + '/404.html', 400);
  await c.ev(`localStorage.clear(); sessionStorage.clear(); ${Object.entries(storage).map(([k, v]) => `localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(typeof v === 'string' ? v : JSON.stringify(v))});`).join('')}`);
  await c.go(B + url, 1500);
}
const collect = () => allErrors.push(...c.errors());

// слова урока A1-01 в словаре курса — столько должно прийти новыми (≤ 10)
await c.go(B + '/404.html', 400);
const lesson = await c.ev(`fetch('/data/vocab/index.json', { cache: 'no-store' }).then(r => r.json()).then(d => d.items.filter(i => i.l === 'a1-01').map(i => i.de))`);
const expectNew = Math.min(10, lesson.length);
ok(lesson.length > 0, `в A1-01 ${lesson.length} слов`);

/* ── 1. новичок ── */
console.log('1. Новичок');
await fresh('/index.html', { dm_theme: 'dark' });
await c.wait(2500);
ok(await c.ev(`document.getElementById('reviewCard').hidden`), 'на главной плашки нет');
await c.go(B + '/review.html', 1500);
await waitFor(`!document.getElementById('rvResult').hidden`);
let s = await J(`({ title: rvResultTitle.textContent, course: !rvCourse.hidden, session: !rvSession.hidden })`);
ok(s.title === 'Пока нечего повторять' && s.course && !s.session, 'страница: «Пока нечего повторять» и ссылка на уроки', s);
collect();

/* ── 2. первая сессия ── */
console.log('2. Сессия после карточек A1-01');
const opened = { dm_theme: 'dark', 'dm_sections:a1-01': { done: ['flashcards'], scores: { flashcards: 100 } },
  dm_progress: { xp: 40, streak: 1, lastActive: today, completedLessons: [], lessonScores: {} } };
await fresh('/index.html', opened);
ok(await waitFor(`!document.getElementById('reviewCard').hidden`), 'плашка появилась');
s = await J(`({ count: reviewCount.textContent, sub: reviewSub.textContent, href: reviewCard.getAttribute('href'),
  first: document.getElementById('readGrid').firstElementChild === reviewCard,
  pair: reviewCard.getBoundingClientRect().top === readDialogs.getBoundingClientRect().top,
  lidLast: document.getElementById('readGrid').lastElementChild === readLid })`);
ok(s.count === String(expectNew) && s.href === 'review.html' && s.first && s.pair && s.lidLast, 'плитка: число слов, первая в сетке, тест — последним', s);
ok(/^около \d+ мин на сегодня$/.test(s.sub), `подпись: «${s.sub}»`);
await c.ev(`reviewCard.scrollIntoView({ block: 'center', behavior: 'instant' })`); await c.wait(200);
await c.shot('review-home.png');
await c.ev(`reviewCard.click()`);
ok(await waitFor(`location.pathname.endsWith('/review.html') && !document.getElementById('rvSession').hidden`), 'тап → review.html, сессия открыта');
s = await J(`({ status: rvStatus.textContent, kind: rvKind.textContent, de: rvCardDE.textContent, counter: rvCounter.textContent, dots: rvDots.children.length })`);
ok(s.kind === 'Новое слово' && s.de === lesson[0], 'первая карточка — первое слово урока, «Новое слово»', s);
ok(s.dots === expectNew && s.counter === `Карточка 1 из ${expectNew}`, 'точки и счётчик', s);
ok(await c.ev(`getComputedStyle(rvActions).visibility === 'hidden'`), 'до переворота оценок нет');
await c.shot('review-front.png');
await c.ev(`rvCard.click()`); await c.wait(700);
ok(await c.ev(`rvCard.classList.contains('flipped') && getComputedStyle(rvActions).visibility === 'visible'`), 'тап переворачивает, появляются «Помню / Не помню»');
await c.shot('review-back.png');
// первое слово — «Не помню», остальные — «Помню»; потом первое ещё раз
await c.ev(`rvAgain.click()`); await c.wait(150);
for (let i = 1; i < expectNew; i++) { await c.ev(`rvCard.click()`); await c.wait(80); await c.ev(`rvGood.click()`); await c.wait(80); }
s = await J(`({ counter: rvCounter.textContent, de: rvCardDE.textContent, session: !rvSession.hidden })`);
ok(s.session && s.counter === `Карточка ${expectNew + 1} из ${expectNew + 1}`, '«Не помню» вернулось в конец сессии', s);
await c.ev(`rvCard.click()`); await c.wait(80); await c.ev(`rvGood.click()`);
ok(await waitFor(`!document.getElementById('rvResult').hidden`), 'итог сессии');
s = await J(`({ title: rvResultTitle.textContent, text: rvResultText.textContent,
  stats: [...rvResultStats.children].map(li => li.textContent), more: !rvMore.hidden,
  review: JSON.parse(localStorage.dm_review), xp: Progress.getXP() })`);
const first = lesson[0];
ok(s.title === 'Готово!' && s.stats.join('|') === `${expectNew}повторено|${expectNew - 1}сразу вспомнили|1вернутся завтра|+10XP`, 'итог: статистика и +10 XP', s.stats);
ok(Object.keys(s.review).length === expectNew, `записано ${expectNew} слов`);
ok(s.review[first].b === 0 && s.review[lesson[1]].b === 1, '«Не помню» → ступень 0, даже если вспомнил со второго раза', s.review[first]);
ok(Object.values(s.review).every(r => r.s === today && r.d > today), 'все вернутся не раньше завтра');
ok(s.xp === 50, `XP: 40 → ${s.xp}`);
await c.shot('review-done.png');

if (lesson.length > 10) ok(s.more === false && /^Следующее повторение — завтра\.$/.test(s.text), 'дневной лимит новых исчерпан', s.text);

// повторный заход сегодня: «На сегодня всё», XP второй раз не начисляется
await c.go(B + '/review.html', 1500);
await waitFor(`!document.getElementById('rvResult').hidden`);
s = await J(`({ title: rvResultTitle.textContent, text: rvResultText.textContent, xp: Progress.getXP() })`);
ok(s.title === 'На сегодня всё' && s.text === 'Следующее повторение — завтра.' && s.xp === 50, 'повторный заход: «На сегодня всё»', s);
await c.go(B + '/index.html', 1500);
await waitFor(`!document.getElementById('reviewCard').hidden`);
s = await J(`({ sub: reviewSub.textContent, count: !reviewCount.hidden, clear: reviewCard.classList.contains('is-clear') })`);
ok(s.clear && !s.count && /^На сегодня всё( · завтра \d+ слов(о|а)?)?$/.test(s.sub), 'главная: «На сегодня всё»', s);
collect();

/* ── 3. вчерашние ответы ── */
console.log('3. Повторы приходят раньше новых');
const rev = {};
lesson.slice(0, 3).forEach((de, i) => { rev[de] = { b: 1 + i, d: yesterday, t: 1, n: 1, s: yesterday }; });
await fresh('/review.html', { ...opened, dm_review: rev });
await waitFor(`!document.getElementById('rvSession').hidden`);
s = await J(`({ kind: rvKind.textContent, status: rvStatus.textContent })`);
ok(s.kind === 'Повторение', 'первая карточка — повторение', s);
const total = 3 + Math.min(10, lesson.length - 3);
ok(s.status === `Сегодня ${total} ${total % 10 === 1 && total !== 11 ? 'слово' : (total % 10 >= 2 && total % 10 <= 4 && (total < 12 || total > 14)) ? 'слова' : 'слов'} · около ${Math.max(1, Math.round(total * 10 / 60))} мин`, `статус: «${s.status}»`);
collect();

/* ── 4. языки, тема, узкий экран ── */
console.log('4. uk / ar, светлая тема, 320 px');
for (const lang of ['uk', 'ar']) {
  await fresh('/review.html', { ...opened, dm_review: rev, dm_lang: { lang, ts: Date.now() } });
  await waitFor(`!document.getElementById('rvSession').hidden`);
  await c.wait(600);
  const ru = await c.ev(`(() => {
    const bad = lang => lang === 'ar' ? /[А-Яа-яЁёІіЇїЄєҐґ]/ : /[ЫыЭэЁёЪъ]|(?<![А-Яа-яІіЇїЄєҐґ'’])(и|что|это|слов|Повторение|Помню)(?![А-Яа-яІіЇїЄєҐґ])/;
    const re = bad(${JSON.stringify(lang)});
    const texts = [document.title, ...[...document.querySelectorAll('body *')].filter(e => e.children.length === 0 && !e.closest('script,style') && e.textContent.trim()).map(e => e.textContent.trim()),
      ...[...document.querySelectorAll('[title],[aria-label]')].filter(e => !e.matches('[data-lang-toggle]')).map(e => (e.title || '') + ' ' + (e.getAttribute('aria-label') || ''))];
    return texts.filter(t => re.test(t));
  })()`);
  ok(ru.length === 0, `${lang}: нет непереведённых строк`, ru);
  const st = await c.ev(`rvStatus.textContent`);
  ok(lang === 'uk' ? /^Сьогодні \d+ слів?(а|о)? · близько \d+ хв$/.test(st) : /^اليوم \d+ /.test(st), `${lang}: статус «${st}»`);
  await c.shot(`review-${lang}.png`);
  collect();
}
await fresh('/review.html', { ...opened, dm_theme: 'light' });
await waitFor(`!document.getElementById('rvSession').hidden`);
await c.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 1, mobile: true });
await c.wait(400);
ok(!(await c.ev(`document.documentElement.scrollWidth > innerWidth + 1`)), '320 px: нет горизонтальной прокрутки');
await c.shot('review-light-320.png');
await c.ev(`rvCard.click()`); await c.wait(600);
ok(!(await c.ev(`document.documentElement.scrollWidth > innerWidth + 1`)), '320 px, оборот: нет горизонтальной прокрутки');
collect();

ok(allErrors.length === 0, 'без ошибок JS', allErrors);
c.close();
console.log(fail ? `FAIL: ${fail}` : 'PASS review flow');
process.exit(fail ? 1 : 0);
