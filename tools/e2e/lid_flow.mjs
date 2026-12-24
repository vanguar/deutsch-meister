// E2E: тест «Leben in Deutschland» (lid.html).
//   python -m http.server 8765   (из корня репо)
//   node --experimental-websocket tools/e2e/lid_flow.mjs
// 1. Плитка на главной → раздел; без земли экзамен ждёт выбора.
// 2. Земля: герб, «Моя земля», кольцо прогресса.
// 3. Тренировка: верный/неверный ответ, отметки, «Мои ошибки».
// 4. Вопросы с картинками: гербы (4 картинки), карта, бюллетени, схема зон, фото.
// 5. Пробный экзамен: 30 общих + 3 своей земли, таймер, итог 15/17, история попыток.
// 6. Перевод вкл./выкл., uk/ar без русских строк, 320 px, светлая тема, без ошибок JS.
import { start, openAccess } from './cdp.mjs';

const B = process.env.BASE || 'http://127.0.0.1:8765';
const c = await start(9373);
await openAccess(c);
let fail = 0;
const ok = (cond, msg, x) => { console.log((cond ? '  ok   ' : '  FAIL ') + msg + (cond || x === undefined ? '' : '  → ' + JSON.stringify(x))); if (!cond) fail++; };
const waitFor = async (expr, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await c.ev(expr)) return true; await c.wait(100); } return false; };
const J = async expr => JSON.parse(await c.ev(`JSON.stringify(${expr})`));
const errors = [];
const collect = () => errors.push(...c.errors());

async function fresh(url, storage = {}) {
  await c.go(B + '/404.html', 400);
  await c.ev(`localStorage.clear(); sessionStorage.clear(); ${Object.entries(storage).map(([k, v]) => `localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(typeof v === 'string' ? v : JSON.stringify(v))});`).join('')}`);
  await c.go(B + url, 1500);
}
const data = await (async () => { await c.go(B + '/404.html', 300); return c.ev(`fetch('/data/lid/questions.json', { cache: 'no-store' }).then(r => r.json())`); })();
const Q = Object.fromEntries(data.items.map(q => [q.id, q]));
// ответить на текущий вопрос: верно (true) / неверно (false).
// Ищем вопрос по тексту И вариантам: в каталоге есть одинаковые формулировки
// с разными вариантами (g-107 / g-110, «… gehörte früher zum Gebiet der DDR?»).
const answer = async right => {
  const cur = await J(`({ q: document.querySelector('.ld-q').textContent,
    o: [...document.querySelectorAll('.ld-opt')].map(b => b.querySelector('img')?.getAttribute('src')?.split('/').pop() || b.querySelector('.ld-opt-de').textContent) })`);
  const q = data.items.find(x => x.q === cur.q && JSON.stringify(x.pics || x.o) === JSON.stringify(cur.o));
  if (!q) throw new Error('вопрос не найден: ' + cur.q);
  const pick = right ? q.a : (q.a + 1) % 4;
  await c.ev(`document.querySelector('[data-opt="${pick}"]').click()`);
  await c.wait(60);
  return { q, pick };
};

/* ── 1. главная → раздел ── */
console.log('1. Главная и раздел без земли');
await fresh('/index.html', { dm_theme: 'dark' });
ok(await c.ev(`document.getElementById('readLid').getAttribute('href') === 'lid.html'`), 'плитка «Тест «Жизнь в Германии»» ведёт в раздел');
await c.ev(`document.getElementById('readLid').click()`);
ok(await waitFor(`location.pathname.endsWith('/lid.html') && document.getElementById('ldHub')?.hidden === false`), 'раздел открыт');
let s = await J(`({ status: ldStatus.textContent, exam: ldExamCard.textContent, coat: ldLandCoat.hidden, land: !!document.querySelector('[data-mode="land"]'),
  blocks: document.querySelectorAll('[data-mode^="b"]').length, done: ldDone.textContent, pct: ldPct.textContent })`);
ok(/Выберите свою федеральную землю/.test(s.status) && /Сначала выберите/.test(s.exam), 'без земли: подсказка и экзамен закрыт', s);
ok(s.coat && !s.land && s.blocks === 10 && s.done === '0 из 300' && s.pct === '0%', '10 блоков по 30, без земли — 0 из 300', s);
await c.shot('lid-hub-empty.png');

/* ── 2. земля ── */
console.log('2. Выбор земли');
await c.ev(`ldLand.value = 'by'; ldLand.dispatchEvent(new Event('change'))`); await c.wait(400);
s = await J(`({ coat: !ldLandCoat.hidden && ldLandCoat.getAttribute('src'), land: document.querySelector('[data-mode="land"]')?.textContent,
  exam: !!document.querySelector('#ldExamCard [data-mode="exam"]'), done: ldDone.textContent, stored: localStorage.dm_lid_land })`);
ok(s.coat === 'data/lid/img/coat-by.png' && /Bayern/.test(s.land) && s.exam && s.done === '0 из 310' && s.stored === 'by', 'Бавария: герб, «Моя земля», экзамен открыт', s);
ok(await waitFor(`ldLandCoat.complete && ldLandCoat.naturalWidth > 0`), 'герб земли загрузился');
await c.shot('lid-hub-by.png');

/* ── 3. тренировка ── */
console.log('3. Тренировка');
await c.ev(`document.querySelector('[data-mode="b0"]').click()`); await c.wait(300);
s = await J(`({ counter: ldCounter.textContent, focus: document.body.classList.contains('ld-focus'), titles: getComputedStyle(document.querySelector('.news-titles')).display, next: ldNext.hidden })`);
ok(s.counter === 'Тренировка · 1 из 30' && s.focus && s.titles === 'none' && s.next, 'вопрос 1 из 30, шапка спрятана, «Дальше» ждёт ответа', s);
// озвучка: кнопка меняется, как в уроках (стоп / волны), второе нажатие — тишина
await c.ev(`document.querySelector('.ld-say').click()`); await c.wait(150);
s = await J(`({ on: document.querySelector('.ld-say').classList.contains('is-active'), label: document.querySelector('.ld-say').getAttribute('aria-label') })`);
ok(s.on && s.label === 'Остановить озвучку', 'динамик: нажатие включает «стоп»', s);
await c.ev(`document.querySelector('.ld-say').click()`); await c.wait(150);
ok(!(await c.ev(`document.querySelector('.ld-say').classList.contains('is-active')`)), 'динамик: повторное нажатие останавливает');
let r = await answer(true);
s = await J(`({ right: document.querySelectorAll('.ld-opt.is-right').length, wrong: document.querySelectorAll('.ld-opt.is-wrong').length, verdict: document.querySelector('.ld-verdict')?.textContent, next: !ldNext.hidden, dis: [...document.querySelectorAll('.ld-opt')].every(b => b.disabled) })`);
ok(s.right === 1 && !s.wrong && s.verdict === 'Верно!' && s.next && s.dis, 'верный ответ: зелёный, «Верно!», варианты заблокированы', s);
await c.ev(`ldNext.click()`); await c.wait(200);
r = await answer(false);
s = await J(`({ right: document.querySelector('.ld-opt.is-right')?.dataset.opt, wrong: document.querySelector('.ld-opt.is-wrong')?.dataset.opt, verdict: document.querySelector('.ld-verdict')?.textContent })`);
ok(s.right === String(r.q.a) && s.wrong === String(r.pick) && /Неверно/.test(s.verdict), 'неверный ответ: красный + верный подсвечен', s);
await c.shot('lid-practice-wrong.png');
await c.ev(`ldExit.click()`); await c.wait(300);
s = await J(`({ done: ldDone.textContent, miss: document.querySelector('[data-mode="miss"]').textContent, missDis: document.querySelector('[data-mode="miss"]').disabled, b0: document.querySelector('[data-mode="b0"] .ld-mode-s').textContent, lid: JSON.parse(localStorage.dm_lid) })`);
ok(s.done === '1 из 310' && /1/.test(s.miss) && !s.missDis && s.b0 === '1 из 30', 'прогресс сохранён: 1 верный, 1 ошибка', s);
ok(Object.keys(s.lid.q).length === 2 && s.lid.q['g-001'].l === 1 && s.lid.q['g-002'].l === 0, 'dm_lid: ответы по вопросам');
await c.ev(`document.querySelector('[data-mode="miss"]').click()`); await c.wait(200);
ok((await c.ev(`ldCounter.textContent`)) === 'Мои ошибки · 1 из 1', 'режим «Мои ошибки» — тот самый вопрос');
await answer(true); await c.ev(`ldNext.click()`); await c.wait(300);
ok(await c.ev(`document.getElementById('ldResult')?.hidden === false && /1 из 1/.test(document.querySelector('.ld-result-title').textContent)`), 'итог тренировки');
await c.ev(`document.querySelector('[data-act="hub"]').click()`); await c.wait(300);
ok(await c.ev(`document.querySelector('[data-mode="miss"]').disabled`), 'ошибок больше нет');
collect();

/* ── 4. картинки ── */
console.log('4. Вопросы с картинками');
await c.ev(`document.querySelector('[data-mode="land"]').click()`); await c.wait(400);
s = await J(`({ pics: document.querySelectorAll('.ld-opts.is-pics img').length, counter: ldCounter.textContent })`);
ok(s.pics === 4 && s.counter === 'Моя земля · 1 из 10', 'герб: 4 картинки-варианта', s);
ok(await waitFor(`[...document.querySelectorAll('.ld-opts.is-pics img')].every(i => i.complete && i.naturalWidth > 0)`), 'гербы загрузились');
await c.shot('lid-coat.png');
for (let i = 0; i < 7; i++) { await answer(true); await c.ev(`ldNext.click()`); await c.wait(120); }
ok(await waitFor(`(() => { const i = document.querySelector('.ld-fig.is-map img'); return i && i.complete && i.naturalWidth > 0; })()`), 'вопрос 8: карта с номерами загрузилась');
await c.shot('lid-map.png');
// бюллетень, схема зон, фото — по прямым картинкам вопросов
for (const f of ['ballot-1.svg', 'ballot-2.svg', 'zones.svg', 'reichstag.jpg', 'flag-eu.png', 'coat-ddr.png']) {
  ok(await c.ev(`new Promise(res => { const i = new Image(); i.onload = () => res(i.naturalWidth > 0); i.onerror = () => res(false); i.src = 'data/lid/img/${f}'; })`), `картинка ${f}`);
}
ok(Q['g-130'].pics.length === 4 && Q['g-176'].img === 'zones.svg' && Q['g-055'].img === 'reichstag.jpg', 'бюллетени, зоны и фото привязаны к вопросам');
await c.ev(`ldExit.click()`); await c.wait(300);
collect();

/* ── 5. экзамен ── */
console.log('5. Пробный экзамен');
await c.ev(`document.querySelector('#ldExamCard [data-mode="exam"]').click()`); await c.wait(300);
s = await J(`({ counter: ldCounter.textContent, timer: !ldTimer.hidden && ldTimer.textContent, next: ldNext.textContent, prev: ldPrev.hidden })`);
ok(s.counter === 'Экзамен · 1 из 33' && /^(60:00|59:5\d)$/.test(s.timer) && s.next === 'Дальше' && s.prev, 'экзамен: 33 вопроса, таймер 60 минут', s);
const seen = [];
let hints = 0;
for (let i = 0; i < 33; i++) {
  const a = await answer(true);
  seen.push(a.q.id);
  if (await c.ev(`!!document.querySelector('.ld-opt.is-right, .ld-verdict:not([hidden])')`)) hints++;   // на экзамене подсказок нет
  await c.ev(`ldNext.click()`); await c.wait(60);
}
ok(hints === 0, 'на экзамене ответ не подсвечивается', hints);
const general = seen.filter(id => id.startsWith('g-')).length, land = seen.filter(id => id.startsWith('by-')).length;
ok(general === 30 && land === 3 && new Set(seen).size === 33, `состав: ${general} общих + ${land} баварских, без повторов`);
ok(await waitFor(`document.getElementById('ldResult')?.hidden === false`), 'итог экзамена');
s = await J(`({ title: document.querySelector('.ld-result-title').textContent, pass: [...document.querySelectorAll('.ld-pass')].map(p => p.className + ':' + p.textContent), x: Object.values(JSON.parse(localStorage.dm_lid).x) })`);
await c.wait(900);
ok((await c.ev(`document.querySelector('.ld-result-title').textContent`)) === '33 из 33', 'счёт 33 из 33 (после отсчёта)');
ok(s.pass.every(p => /is-ok/.test(p)) && s.pass.length === 2, 'сдано и для гражданства, и для курса', s.pass);
ok(s.x.length === 1 && s.x[0].s === 33 && s.x[0].land === 'by', 'попытка записана', s.x);
await c.shot('lid-exam-pass.png');
// второй экзамен: сразу «Завершить» без ответов
await c.ev(`document.querySelector('[data-mode="exam"]').click()`); await c.wait(200);
await c.ev(`window.confirm = () => true; for (let i = 0; i < 32; i++) ldNext.click(); ldNext.click();`); await c.wait(300);
s = await J(`({ title: document.querySelector('.ld-result-title').textContent, pass: [...document.querySelectorAll('.ld-pass.is-bad')].length, none: document.querySelectorAll('.ld-w-none').length })`);
ok(/^\d+ из 33$/.test(s.title) && s.pass === 2 && s.none === 33, 'без ответов: не сдано, 33 «без ответа»', s);
await c.ev(`document.querySelector('[data-act="hub"]').click()`); await c.wait(300);
ok(/Попыток: 2 · лучший результат: 33 из 33/.test(await c.ev(`ldExamCard.textContent.replace(/\\s+/g, ' ')`)), 'история попыток на карточке экзамена');
collect();

/* ── 6. перевод, языки, экран ── */
console.log('6. Перевод, языки, экран');
await c.ev(`document.querySelector('[data-mode="b1"]').click()`); await c.wait(200);
ok(await c.ev(`!!document.querySelector('.ld-q-tr') && document.querySelectorAll('.ld-opt-tr').length === 4`), 'перевод показан');
await c.ev(`ldTrBtn.click()`); await c.wait(100);
ok(await c.ev(`!document.querySelector('.ld-q-tr') && !document.querySelector('.ld-opt-tr') && localStorage.dm_lid_tr === '0'`), 'перевод выключен и запомнен');
await c.ev(`ldTrBtn.click()`);
await c.ev(`ldExit.click()`); await c.wait(200);
for (const lang of ['uk', 'ar']) {
  await fresh('/lid.html', { dm_lid_land: 'be', dm_lang: { lang, ts: Date.now() } });
  await waitFor(`document.getElementById('ldHub')?.hidden === false`);
  await c.wait(500);
  const bad = lang === 'ar' ? '/[А-Яа-яЁёІіЇїЄєҐґ]/' : '/[ЫыЭэЁёЪъ]|(?<![А-Яа-яІіЇїЄєҐґ\'’])(и|что|это|вопрос|Тренировка)(?![А-Яа-яІіЇїЄєҐґ])/';
  const scan = `(() => { const re = ${bad}; const texts = [document.title, ...[...document.querySelectorAll('body *')].filter(e => !e.children.length && !e.closest('script,style,option') && e.textContent.trim()).map(e => e.textContent.trim())]; return texts.filter(t => re.test(t)); })()`;
  let left = await J(scan);
  ok(left.length === 0, `${lang}: раздел без русских строк`, left);
  await c.ev(`document.querySelector('[data-mode="b0"]').click()`); await c.wait(400);
  left = await J(scan);
  ok(left.length === 0, `${lang}: вопрос без русских строк`, left);
  if (lang === 'ar') ok(await c.ev(`document.documentElement.dir === 'rtl' && document.querySelector('.ld-q').dir === 'ltr'`), 'ar: страница RTL, немецкий текст LTR');
  await c.shot(`lid-${lang}.png`);
  collect();
}
await fresh('/lid.html', { dm_lid_land: 'hb', dm_theme: 'light' });
await waitFor(`document.getElementById('ldHub')?.hidden === false`);
await c.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 1, mobile: true });
await c.wait(400);
ok(!(await c.ev(`document.documentElement.scrollWidth > innerWidth + 1`)), '320 px: раздел без горизонтальной прокрутки');
await c.shot('lid-light-320.png');
await c.ev(`document.querySelector('[data-mode="land"]').click()`); await c.wait(400);
ok(!(await c.ev(`document.documentElement.scrollWidth > innerWidth + 1`)), '320 px: вопрос с гербами без горизонтальной прокрутки');
await c.shot('lid-light-320-coat.png');
collect();

ok(errors.length === 0, 'без ошибок JS', errors);
c.close();
console.log(fail ? `FAIL: ${fail}` : 'PASS lid flow');
process.exit(fail ? 1 : 0);
