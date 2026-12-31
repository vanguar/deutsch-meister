// E2E: при открытии страниц и вкладок ничего не прыгает.
//   node tools/e2e/serve.mjs   (только 127.0.0.1:8765)
//   node --experimental-websocket tools/e2e/no_jump_flow.mjs [страница…]
// Сдвиги считает сам Chrome (layout-shift), прокрутку — покадрово.
import { start, openAccess } from './cdp.mjs';
const B = 'http://127.0.0.1:8765', c = await start(9382);
let fail = 0;
const ok = (x, m) => { console.log((x ? '  ok   ' : '  FAIL ') + m); if (!x) fail++; };
await openAccess(c);
// LAT=250 — задержка каждого запроса, как в мобильной сети
if (process.env.LAT) { await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', { offline: false, latency: +process.env.LAT, downloadThroughput: 400e3, uploadThroughput: 100e3 }); }
await c.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
  window.__S = []; window.__open = 0;
  (function f() { if (document.body && getComputedStyle(document.body).opacity > 0) __open = performance.now(); else requestAnimationFrame(f); })();
  const name = n => n && n.nodeType === 1 ? n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (typeof n.className === 'string' && n.className ? '.' + n.className.trim().split(/\\s+/).join('.') : '') : String(n && n.nodeName);
  new PerformanceObserver(l => l.getEntries().forEach(e => __S.push({ t: Math.round(e.startTime), v: +e.value.toFixed(4),
    n: e.sources.slice(0, 3).map(s => name(s.node) + ' ' + s.previousRect.y + '→' + s.currentRect.y + ' h' + s.previousRect.height + '→' + s.currentRect.height).join('; ') })))
    .observe({ type: 'layout-shift', buffered: true }); })()` });
await c.go(B + '/404.html', 300);
await c.ev(`localStorage.setItem('dm_theme','light');localStorage.setItem('tg_welcomed','1');sessionStorage.setItem('dm_install_banner_hidden','1')`);
const only = process.argv.slice(2);
const PAGES = ['index.html', 'index.html#course', 'index.html#dict', 'index.html#more', 'lessons/a1/lesson-05/index.html', 'lessons/b2/lesson-04/index.html', 'books.html', 'news.html', 'dialogs.html', 'fahrschule.html', 'laender.html', 'history.html', 'holidays.html', 'idioms.html', 'grammar.html', 'kino.html', 'lid.html', 'review.html'];
for (const p of only.length ? only : PAGES) {
  await c.go(B + '/404.html', 100);
  await c.go(B + '/' + p, process.env.LAT ? 5000 : 2200);
  const r = JSON.parse(await c.ev(`JSON.stringify({ s: __S.filter(x => x.t >= __open), open: Math.round(__open) })`));
  const sum = r.s.reduce((a, x) => a + x.v, 0);
  ok(sum < 0.005 && !c.errors().length, `${p}: сдвиг ${sum.toFixed(4)}`);
  r.s.forEach(x => console.log(`         +${x.t - r.open} мс ${x.v}: ${x.n}`));
}
// вкладки главной: с прокрученной страницы — сразу на месте, без проезда
if (!only.length) {
  await c.go(B + '/404.html', 100); await c.go(B + '/index.html', 1500);
  for (const tab of ['course', 'dict', 'more', 'home', 'course']) {
    const ys = JSON.parse(await c.ev(`new Promise(res => { window.scrollTo({ top: 700, behavior: 'instant' }); requestAnimationFrame(() => {
      document.querySelector('[data-tab-btn="${tab}"]').click(); const Y = [], t0 = performance.now();
      (function f() { Y.push(Math.round(scrollY)); performance.now() - t0 < 600 ? requestAnimationFrame(f) : res(JSON.stringify(Y)); })(); }); })`));
    ok(new Set(ys).size === 1, `вкладка ${tab}: положение ${[...new Set(ys)].slice(0, 8).join(', ')}`);
  }
}
c.close(); console.log(fail ? 'FAILED ' + fail : 'OK'); process.exit(fail ? 1 : 0);
