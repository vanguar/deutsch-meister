// E2E: идиомы (idioms.html + плитка на главной). Сервер — localhost:8765.
//   node --experimental-websocket tools/e2e/idioms_flow.mjs
import { start } from './cdp.mjs';
const B = process.env.BASE || 'http://127.0.0.1:8765';
const c = await start(9371);
let fail = 0;
const ok = (cond, msg, x) => { console.log((cond ? '  ok   ' : '  FAIL ') + msg + (cond || x === undefined ? '' : '  → ' + JSON.stringify(x))); if (!cond) fail++; };
const waitFor = async (expr, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await c.ev(expr)) return true; await c.wait(100); } return false; };
const J = async expr => JSON.parse(await c.ev(`JSON.stringify(${expr})`));
const errors = [];
const size = (width, height = 844) => c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
async function fresh(url, storage = {}) {
  await c.go(B + '/404.html', 300);
  await c.ev(`localStorage.clear(); sessionStorage.clear(); ${Object.entries(storage).map(([k, v]) => `localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(typeof v === 'string' ? v : JSON.stringify(v))});`).join('')}`);
  await c.go(B + url, 900);
}
const noScroll = `document.documentElement.scrollWidth <= innerWidth + 1`;

console.log('1. Главная → список → карточка');
await fresh('/index.html', { dm_theme: 'dark' });
await c.ev(`readIdioms.scrollIntoView({ block: 'center', behavior: 'instant' })`); await c.wait(500);
await c.shot('idioms-home.png');
await c.ev(`readIdioms.click()`);
ok(await waitFor(`location.pathname.endsWith('/idioms.html') && document.querySelectorAll('.id-card').length === 60`), 'плитка открывает 60 идиом');
await c.wait(700);
let s = await J(`({ count: idCount.textContent, shown: [...document.querySelectorAll('.id-card img')].filter(i => i.complete && i.naturalWidth).length, still: [...document.querySelectorAll('.id-card img')].every(i => i.src.endsWith('#still')) })`);
ok(s.count === 'Открыто 0 из 60' && s.shown > 3 && s.still, 'картинки есть и стоят на месте', s);
ok(s.shown < 60, `грузятся по мере прокрутки: ${s.shown} из 60`);
await c.shot('idioms-hub.png');
await c.ev(`document.querySelector('[data-theme-id="tiere"]').click()`);
ok(await c.ev(`document.querySelectorAll('.id-card').length === 10`), 'тема «Про животных»: 10');
await c.ev(`scrollTo({ top: 400, behavior: 'instant' })`); await c.wait(200);
const y = await c.ev(`scrollY`);
await c.ev(`document.querySelector('.id-card[href="#i=muecke"]').click()`); await c.wait(500);
s = await J(`({ hub: idHub.hidden, h2: document.querySelector('#idOne h2').textContent, mean: idMean.hidden, src: document.querySelector('.id-big').getAttribute('src'), y: scrollY })`);
ok(s.hub && s.h2 === 'aus einer Mücke einen Elefanten machen' && s.mean && !s.src.includes('#') && s.y === 0, 'карточка: живая картинка, смысл пока скрыт', s);
await c.shot('idioms-one.png');
await c.ev(`idOpen.click()`); await c.wait(700);
s = await J(`({ mean: !idMean.hidden, ru: document.querySelector('.id-ru').textContent, lines: document.querySelectorAll('.id-line').length, saved: JSON.parse(localStorage.dm_idioms) })`);
ok(s.mean && s.ru === 'Сильно преувеличивать.' && s.lines === 2 && s.saved.seen.muecke, 'смысл открыт и запомнен', s);
await c.shot('idioms-open.png');
await c.ev(`window.__said = []; TTS.clips = () => []; TTS.speak = (x, o) => { __said.push(x); o.onStart(); }; document.querySelectorAll('.id-line .lesson-speak')[1].click()`);
ok(await c.ev(`__said[0] === 'Mach aus einer Mücke keinen Elefanten.' && document.querySelectorAll('.lesson-speak.is-active').length === 1`), 'реплика звучит');
await c.ev(`history.back()`); await c.wait(500);
s = await J(`({ hub: !idHub.hidden, y: scrollY, focus: document.activeElement.getAttribute('href'), seen: document.querySelectorAll('.id-seen').length })`);
ok(s.hub && Math.abs(s.y - y) < 3 && s.focus === '#i=muecke' && s.seen === 1, '«Назад»: то же место, отметка ✓', s);
errors.push(...c.errors());

console.log('2. Тест');
await fresh('/idioms.html#quiz', { dm_theme: 'light' });
await waitFor(`!idQuiz.hidden`);
let right = 0;
for (let i = 0; i < 10; i++) {
  s = await J(`({ step: document.querySelector('.id-step').textContent, n: document.querySelectorAll('.id-option').length, art: !!document.querySelector('.id-big') })`);
  if (s.step !== `Вопрос ${i + 1} из 10` || s.n !== 4 || s.art !== (i % 2 === 0)) ok(false, 'вопрос ' + (i + 1), s);
  if (i === 1) await c.shot('idioms-quiz-text.png');
  // верный ответ узнаём из данных: по картинке или по немецкому тексту
  const pick = await c.ev(`fetch('data/idioms/index.json').then(r => r.json()).then(({ items }) => {
    const img = document.querySelector('.id-big'), it = items.find(x => img ? img.src.includes('/' + x.id + '.svg') : x.de === document.querySelector('.id-ask').textContent);
    return [...document.querySelectorAll('.id-option')].findIndex(b => b.textContent === (img ? it.de : it.ru)); })`);
  const good = i !== 3;
  if (good) right++;
  await c.ev(`document.querySelectorAll('.id-option')[${good ? pick : (pick + 1) % 4}].click()`); await c.wait(60);
  if (i === 3) { ok(await c.ev(`document.querySelectorAll('.id-option.is-right, .id-option.is-wrong').length === 2`), 'ошибка: видно и свой, и верный ответ'); await c.wait(300); await c.shot('idioms-quiz-wrong.png'); }
  if (i === 0) await c.shot('idioms-quiz.png');
  await c.ev(`idNext.click()`); await c.wait(60);
}
s = await J(`({ h: document.querySelector('.id-result h2').textContent, best: JSON.parse(localStorage.dm_idioms).best, xp: Progress.getXP(), cloud: Progress.exportAll().extra.idioms.best })`);
ok(s.h === 'Верных ответов: 9 из 10' && s.best === 9 && s.cloud === 9 && s.xp === 10, 'итог, рекорд в облачном снимке, +10 XP', s);
await c.shot('idioms-result.png');
await c.ev(`idAgain.click()`); await c.wait(200);
ok(await c.ev(`document.querySelector('.id-step').textContent === 'Вопрос 1 из 10'`), '«Ещё раз» начинает новый тест');
await c.ev(`idBack.click()`); await c.wait(200);
ok(await c.ev(`!idHub.hidden && location.hash === ''`), '«Все идиомы» возвращает к списку');
errors.push(...c.errors());

console.log('3. Языки и ширина');
for (const [lang, width] of [['uk', 320], ['ar', 390], ['ru', 1200]]) {
  await size(width);
  for (const [hash, name] of [['', 'hub'], ['#i=apfel', 'one'], ['#quiz', 'quiz']]) {
    await fresh('/idioms.html' + hash, { dm_theme: 'light', dm_lang: { lang, ts: Date.now() }, dm_idioms: { seen: { apfel: 1 }, best: 0 } });
    await waitFor(`idStatus.hidden`); await c.wait(300);
    ok(await c.ev(noScroll), `${lang} ${width} px ${name}: нет прокрутки вбок`);
    const bad = lang === 'ar' ? '/[а-яёіїєґ]/i' : lang === 'uk' ? '/[ыэъё]/i' : '/undefined/';
    const left = await J(`[document.title, ...[...document.querySelectorAll('main *')].filter(e => !e.children.length && e.getClientRects().length).map(e => e.textContent), ...[...document.querySelectorAll('main [aria-label]:not([data-lang-toggle]), main [alt]')].map(e => e.getAttribute('aria-label') || e.alt)].filter(x => ${bad}.test(x))`);
    ok(!left.length, `${lang} ${name}: всё переведено`, left);
    await c.shot(`idioms-${lang}-${name}.png`);
  }
  errors.push(...c.errors());
}
ok(!errors.length, 'без ошибок JS', errors);
c.close();
console.log(fail ? `FAIL: ${fail}` : 'PASS idioms flow');
process.exit(fail ? 1 : 0);
