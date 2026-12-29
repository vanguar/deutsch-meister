// E2E: «Кино» (kino.html), скорость озвучки и мягкие концовки. Сервер — node tools/e2e/serve.mjs (нужен Range).
//   node --experimental-websocket tools/e2e/kino_flow.mjs
import { start } from './cdp.mjs';
const B = process.env.BASE || 'http://127.0.0.1:8765';
const c = await start(9374, ['--autoplay-policy=no-user-gesture-required', '--mute-audio']);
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

console.log('1. Главная → список → сцена');
await fresh('/index.html', { dm_theme: 'dark' });
await c.ev(`readKino.scrollIntoView({ block: 'center', behavior: 'instant' })`); await c.wait(400);
await c.shot('kino-home.png');
await c.ev(`readKino.click()`);
ok(await waitFor(`location.pathname.endsWith('/kino.html') && document.querySelectorAll('.kn-card').length >= 5`), 'плитка открывает сцены');
await c.wait(600); await c.shot('kino-hub.png');
ok(await c.ev(`!performance.getEntriesByType('resource').some(r => r.name.endsWith('.mp4'))`), 'ролики сами не качаются');
ok(await waitFor(`(p => p.classList.contains('dm-image-reveal') && !p.classList.contains('dm-image-hidden'))(document.querySelector('.kn-pic img'))`), 'обложки списка проявляются плавно');
await c.ev(`document.querySelector('.kn-card[href="#s=tos-herz"]').click()`); await c.wait(500);
let s = await J(`({ lines: document.querySelectorAll('.kn-line').length, tr: getComputedStyle(document.querySelector('.kn-tr')).display, net: performance.getEntriesByType('resource').some(r => r.name.endsWith('.mp4')) })`);
ok(await waitFor(`getComputedStyle(knVideo).opacity === '1'`), 'обложка сцены проявилась');
ok(s.lines === 7 && s.tr === 'none' && !s.net, 'реплики есть, перевод скрыт, ролик ещё не качается', s);
await c.shot('kino-scene.png');

console.log('2. Просмотр');
await c.ev(`document.querySelector('[data-from="2"]').click()`);
ok(await waitFor(`!knVideo.paused && document.querySelector('.kn-line.is-on')?.dataset.line === '2'`), 'реплика играет и подсвечена');
await c.wait(300); await c.shot('kino-line.png');
ok(await waitFor(`knVideo.paused`, 5000), 'после реплики ролик остановился');
s = await J(`({ at: knVideo.currentTime, w: knVideo.videoWidth, err: !knFail.hidden })`);
ok(s.at > 6 && s.at < 6.6 && s.w === 854 && !s.err, 'остановился вовремя', s);
await c.ev(`knVideo.currentTime = knVideo.duration - 1; knVideo.play()`);
ok(await waitFor(`!!(JSON.parse(localStorage.dm_kino || 'null') || { seen: {} }).seen['tos-herz']`), 'досмотрели — отметка сохранена');
ok(await c.ev(`!!Progress.exportAll().extra.kino.seen['tos-herz']`), 'отметка уходит в облако');

console.log('3. Перевод, пословно, голос');
await c.ev(`document.querySelector('[data-open="0"]').click()`);
s = await J(`[...document.querySelectorAll('.kn-tr')].filter(e => e.getClientRects().length).map(e => e.textContent)`);
ok(s.length === 1 && s[0] === 'Ты разбил мне сердце!', 'нажатие открывает перевод одной реплики', s);
await c.ev(`knWords.click(); knAll.click()`); await c.wait(200);
s = await J(`({ tr: [...document.querySelectorAll('.kn-tr')].filter(e => e.getClientRects().length).length, w: document.querySelectorAll('.kn-line[data-line="0"] .kn-word').length })`);
ok(s.tr === 7 && s.w === 6, 'весь перевод и слова видны', s);
await c.ev(`knLines.scrollIntoView({ behavior: 'instant' }); scrollBy({ top: -170, behavior: 'instant' })`); await c.wait(300);
await c.shot('kino-words.png');
await c.ev(`window.__tails = 0; const make = BaseAudioContext.prototype.createConvolver; BaseAudioContext.prototype.createConvolver = function () { __tails++; return make.call(this); };
  window.__len = []; const go = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { if (this.buffer.duration > .1) __len.push(this.buffer.duration); return go.apply(this, a); }; 0`);
const listen = async () => { await c.ev(`__len.length = 0; document.querySelector('.kn-line[data-line="0"] .lesson-speak').click()`); await waitFor(`__len.length`); await waitFor(`!document.querySelector('.is-active')`); return c.ev(`__len[0]`); };
const normal = await listen();
ok(normal > 1 && await c.ev(`__tails === 1`), 'голос героя звучит, конец смягчён', normal);
await c.ev(`Voice.setRate(0.7)`);
const slow = await listen();
ok(Math.abs(slow / normal - 1 / 0.7) < 0.05, 'скорость 0,7×: дольше ровно во столько раз', [normal, slow]);
await c.ev(`document.querySelector('[data-word="Herz"]').click()`);
ok(await waitFor(`document.querySelector('[data-word="Herz"].is-speaking')`), 'слово звучит');
await c.ev(`knVideo.currentTime = 0; knVideo.play()`); await c.wait(300);
ok(await c.ev(`knVideo.playbackRate === 0.7`), 'ролик тоже медленнее');
await c.ev(`history.back()`); await c.wait(400);
ok(await c.ev(`!knHub.hidden && document.querySelectorAll('.kn-seen').length === 1`), '«Назад»: список, сцена отмечена ✓');
errors.push(...c.errors());

console.log('3б. Сцена целиком: звучащая реплика всегда видна');
for (const [scene, width, height, wide] of [['tos-bruecke', 390, 844, false], ['tos-liebe', 390, 660, false], ['tos-bruecke', 390, 740, true], ['sf-plan', 390, 740, false], ['sf-tee', 390, 660, false], ['ed-tuer', 390, 740, false], ['ed-augen', 320, 640, false]]) {
  await size(width, height);
  await fresh('/kino.html#s=' + scene, { dm_theme: 'dark' });
  await waitFor(`window.knVideo`);
  if (wide) await c.ev(`knWords.click(); knAll.click()`);
  await c.ev(`window.__bad = []; window.__seen = new Set(); let was = -1, since = 0; setInterval(() => {
    const li = document.querySelector('.kn-line.is-on'); if (!li || knVideo.paused) return;
    const n = +li.dataset.line; if (n !== was) { was = n; since = Date.now(); }
    __seen.add(n);
    if (Date.now() - since < 600) return;      // плавная прокрутка
    const r = li.getBoundingClientRect(), top = document.querySelector('.kn-screen').getBoundingClientRect().bottom, floor = innerHeight - (document.querySelector('.app-tabbar.is-away') ? 0 : 64);
    if (r.top < top - 1 || r.bottom > floor + 1) __bad.push([n, Math.round(r.top), Math.round(r.bottom), Math.round(top), floor]);
  }, 50); knVideo.play(); 0`);
  await c.wait(12000); await c.shot(`kino-follow-${scene}-${height}.png`);
  await waitFor(`knVideo.ended`, 25000);
  s = await J(`({ bad: __bad.slice(0, 4), seen: __seen.size, all: document.querySelectorAll('.kn-line').length, video: Math.round(document.querySelector('.kn-screen').getBoundingClientRect().top) })`);
  ok(!s.bad.length && s.seen === s.all && s.video >= 0, `${scene} ${width}×${height}${wide ? ' с переводом' : ''}: все реплики и ролик на экране`, s);
}
await size(390);
errors.push(...c.errors());

console.log('4. Скорость в профиле и в «Aa»');
await fresh('/index.html#more', { dm_theme: 'light' });
await waitFor(`document.querySelector('[data-tab="more"]:not([hidden]) [data-rate]')`);
ok(await c.ev(`document.querySelector('[data-rate][aria-pressed=true]').dataset.rate === '1'`), 'сначала обычная');
await c.ev(`document.querySelector('[data-rate="0.85"]').click(); document.querySelector('[data-rate="0.85"]').scrollIntoView({ block: 'center', behavior: 'instant' })`); await c.wait(200);
ok(await c.ev(`Voice.rate() === 0.85 && document.querySelector('[data-rate][aria-pressed=true]').dataset.rate === '0.85' && localStorage.dm_voice_rate === '0.85'`), 'выбор запомнен');
await c.shot('kino-speed.png');
const book = await c.ev(`fetch('data/books/index.json').then(r => r.json()).then(d => d.books[0].id)`);
await c.go(`${B}/books.html#book=${book}`, 2500);
await c.ev(`rdPrefsBtn.click()`); await c.wait(500);
ok(await c.ev(`document.querySelector('[data-pref="rate"][aria-pressed=true]')?.dataset.value === '0.85'`), 'в «Aa» тот же выбор');
await c.shot('kino-reader.png');
errors.push(...c.errors());

console.log('5. Языки и ширина');
for (const [lang, width] of [['uk', 320], ['ar', 390], ['ru', 1200]]) {
  await size(width);
  for (const [url, name] of [['/kino.html', 'hub'], ['/kino.html#s=ed-schoen', 'wide'], ['/kino.html#s=tos-bruecke', 'scene'], ['/index.html#more', 'more']]) {
    await fresh(url, { dm_theme: 'light', dm_lang: { lang, ts: Date.now() } }); await c.wait(300);
    if (name === 'scene') { await c.ev(`knWords.click(); knAll.click()`); await c.wait(200); }
    ok(await c.ev(`document.documentElement.scrollWidth <= innerWidth + 1`), `${lang} ${width} px ${name}: нет прокрутки вбок`);
    if (name !== 'more') {
      const bad = lang === 'ar' ? '/[а-яёіїєґ]/i' : lang === 'uk' ? '/[ыэъё]/i' : '/undefined/';
      const left = await J(`[document.title, ...[...document.querySelectorAll('main *')].filter(e => !e.children.length && e.getClientRects().length).map(e => e.textContent), ...[...document.querySelectorAll('main [aria-label]:not([data-lang-toggle])')].map(e => e.getAttribute('aria-label'))].filter(x => ${bad}.test(x))`);
      ok(!left.length, `${lang} ${name}: всё переведено`, left);
    } else await c.ev(`document.querySelector('[data-rate]').scrollIntoView({ block: 'center', behavior: 'instant' })`);
    await c.wait(200); await c.shot(`kino-${lang}-${name}.png`);
  }
  errors.push(...c.errors());
}
ok(!errors.length, 'без ошибок JS', errors);
c.close();
console.log(fail ? `FAIL: ${fail}` : 'PASS kino flow');
process.exit(fail ? 1 : 0);
