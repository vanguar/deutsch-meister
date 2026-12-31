// E2E: страницы проявляются плавно и быстро, ничего не остаётся скрытым.
//   node tools/e2e/serve.mjs   (только 127.0.0.1:8765)
//   node --experimental-websocket tools/e2e/page_in_flow.mjs
import { start, openAccess } from './cdp.mjs';
const B = 'http://127.0.0.1:8765', c = await start(9378);
let fail = 0;
const ok = (x, m) => { console.log((x ? '  ok   ' : '  FAIL ') + m); if (!x) fail++; };
await openAccess(c);
// покадровый журнал: прозрачность страницы и места плиток с первого кадра
await c.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
  const L = window.__L = []; (function f() {
    if (document.body) { const g = document.getElementById('readGrid');
      L.push({ t: Math.round(performance.now()), o: +getComputedStyle(document.body).opacity, h: document.body.scrollHeight,
        g: g ? [...g.children].map(e => e.id + ':' + e.offsetLeft + ',' + (e.offsetTop - g.offsetTop)).join(' ') : '' }); }
    if (performance.now() < 3000) requestAnimationFrame(f); })(); })()` });
await c.go(B + '/404.html', 300);
await c.ev(`localStorage.setItem('dm_theme','light');localStorage.setItem('tg_welcomed','1')`);
for (const p of ['index.html', 'lessons/a1/lesson-05/index.html', 'books.html', 'news.html', 'dialogs.html', 'fahrschule.html', 'laender.html', 'history.html', 'holidays.html', 'idioms.html', 'grammar.html', 'kino.html', 'lid.html', 'review.html']) {
  await c.go(B + '/' + p, 1500);                 // первый заход наполняет кэш
  c.events.length = 0;
  await c.send('Page.reload'); await c.wait(3300);
  const r = JSON.parse(await c.ev(`JSON.stringify({ L: __L, wait: document.documentElement.classList.contains('page-wait'), dcl: Math.round(performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd) })`));
  const first = r.L.find(x => x.o > 0), full = r.L.find(x => x.o === 1), mid = r.L.filter(x => x.o > 0 && x.o < 1).length;
  const vis = r.L.filter(x => x.o > 0);
  ok(!r.wait && full && r.L.at(-1).o === 1 && r.L[0].o === 0 && mid >= 3 && full.t - r.dcl < 1000 && !c.errors().length && Math.abs(vis[0].h - vis.at(-1).h) < 60,
    `${p}: DCL ${r.dcl}, видно с ${first?.t} по ${full?.t} мс, кадров проявления ${mid}, высота ${vis[0]?.h} → ${vis.at(-1)?.h}${c.errors()[0] || ''}`);
  if (p === 'index.html') ok(new Set(vis.map(x => x.g)).size === 1, 'главная: плитки с первого видимого кадра на своих местах');
}
c.close(); console.log(fail ? 'FAILED ' + fail : 'OK'); process.exit(fail ? 1 : 0);
