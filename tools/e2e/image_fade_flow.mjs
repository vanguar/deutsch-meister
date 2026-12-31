// E2E: любая картинка проявляется плавно и только целиком загруженной.
//   LAT=400 PORT=8766 node tools/e2e/serve.mjs
//   node --experimental-websocket tools/e2e/image_fade_flow.mjs
import { start, openAccess } from './cdp.mjs';
const B = 'http://127.0.0.1:' + (process.env.PORT || 8766), c = await start(9392);
let fail = 0;
const ok = (x, m) => { console.log((x ? '  ok   ' : '  FAIL ') + m); if (!x) fail++; };
await openAccess(c);
// покадрово: картинка на экране не видна, пока не загрузилась; потом проявляется
await c.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
  const S = window.__I = { early: [], sharp: [], soft: 0, hidden: 0 }, known = new Map();
  (function f() {
    if (document.body) { S.hidden = 0; document.querySelectorAll('img[src]').forEach(i => {
      const r = i.getBoundingClientRect(); if (!r.width || r.bottom < 0 || r.top > innerHeight) return;
      const cs = getComputedStyle(i), vis = cs.visibility !== 'hidden', src = i.getAttribute('src'), was = known.get(i);
      const now = { src, vis, loaded: i.complete && i.naturalWidth > 0 };
      if (vis && !now.loaded && !i.complete) S.early.push(src);
      if (!vis) S.hidden++;
      if (was && was.src === src && !was.vis && vis) (i.classList.contains('dm-image-reveal') ? S.soft++ : S.sharp.push(src));
      known.set(i, now);
    }); }
    requestAnimationFrame(f);
  })(); })()` });
await c.go(B + '/404.html', 600);
await c.ev(`localStorage.setItem('dm_theme','light');localStorage.setItem('tg_welcomed','1')`);
let soft = 0;
const look = async name => {
  const r = JSON.parse(await c.ev('JSON.stringify(__I)'));
  soft += r.soft;
  ok(!r.early.length && !r.sharp.length && !r.hidden && !c.errors().length, `${name}: плавно ${r.soft}, рано ${[...new Set(r.early)].slice(0, 3)}, рывком ${r.sharp.slice(0, 3)}, скрытых ${r.hidden} ${c.errors()[0] || ''}`);
};
const PAGES = ['index.html', 'index.html#dict', 'books.html', 'books.html#book=bremer', 'news.html', 'dialogs.html', 'fahrschule.html', 'laender.html', 'history.html', 'holidays.html', 'idioms.html', 'kino.html', 'lid.html', 'review.html', 'grammar.html', 'lessons/a1/lesson-05/index.html'];
for (const p of PAGES) {
  await c.go(B + '/404.html', 200);
  await c.go(B + '/' + p, 5500);
  await look(p);
}
// новая картинка и смена адреса у старой — без вызова ImageReveal
await c.go(B + '/grammar.html', 4000);
const own = JSON.parse(await c.ev(`new Promise(res => {
  const i = document.createElement('img'); i.style.cssText = 'position:fixed;top:0;left:0;width:90px;height:90px;z-index:9999'; i.alt = '';
  i.src = 'icons/icon-192.png?1'; document.body.appendChild(i);
  const st = () => getComputedStyle(i).visibility + ' ' + i.classList.contains('dm-image-reveal');
  setTimeout(() => { const a = st(); setTimeout(() => { const b = st(); i.src = 'icons/icon-192.png?2';
    setTimeout(() => { const d = st(); setTimeout(() => res(JSON.stringify([a, b, d, st()])), 1500); }, 60); }, 1500); }, 60); })`));
ok(own.join('|') === 'hidden false|visible true|hidden false|visible true', 'добавленная и сменённая картинка: ' + own.join(' | '));
// меньше движения — без проявления, но всё видно
await c.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await c.go(B + '/idioms.html', 5000);
ok(await c.ev(`[...document.querySelectorAll('img[src]')].filter(i => i.complete).every(i => getComputedStyle(i).visibility === 'visible' && getComputedStyle(i).animationName === 'none')`), 'меньше движения: картинки сразу на месте');
ok(soft > 10, 'всего проявилось плавно: ' + soft);
c.close(); console.log(fail ? 'FAILED ' + fail : 'OK'); process.exit(fail ? 1 : 0);
