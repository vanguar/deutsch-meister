// E2E: вёрстка на экранах Android, iPhone и iPad в обеих ориентациях.
//   node tools/e2e/serve.mjs   (только 127.0.0.1:8765)
//   node --experimental-websocket tools/e2e/sizes_flow.mjs
// Нет горизонтальной прокрутки, сдвигов после показа и дыр в сетке плиток.
// Это размеры и плотность экрана в Chrome, а не сам движок Safari.
import { start, openAccess } from './cdp.mjs';
const B = 'http://127.0.0.1:8765', c = await start(9383);
let fail = 0;
const ok = (x, m) => { if (!x) { fail++; console.log('  FAIL ' + m); } };
await openAccess(c);
await c.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { window.__S = []; window.__open = 0;
  (function f() { if (document.body && getComputedStyle(document.body).opacity > 0) __open = performance.now(); else requestAnimationFrame(f); })();
  new PerformanceObserver(l => l.getEntries().forEach(e => __S.push([e.startTime, e.value, e.sources.map(s => s.node && (s.node.id || s.node.className)).join()]))).observe({ type: 'layout-shift', buffered: true }); })()` });
await c.go(B + '/404.html', 300);
await c.ev(`localStorage.setItem('dm_theme','light');localStorage.setItem('tg_welcomed','1');sessionStorage.setItem('dm_install_banner_hidden','1')`);
const SIZES = [['Android малый', 320, 640], ['Android', 360, 800], ['Android большой', 412, 915], ['iPhone SE', 375, 667], ['iPhone', 393, 852], ['iPhone Pro Max', 440, 956], ['iPhone боком', 852, 393], ['iPad mini', 744, 1133], ['iPad', 820, 1180], ['iPad Pro', 1024, 1366], ['iPad боком', 1180, 820]];
const PAGES = ['index.html', 'index.html#course', 'index.html#dict', 'index.html#more', 'lessons/a1/lesson-05/index.html', 'books.html', 'news.html', 'dialogs.html', 'fahrschule.html', 'laender.html', 'history.html', 'holidays.html', 'idioms.html', 'grammar.html', 'kino.html', 'lid.html', 'review.html'];
for (const [name, width, height] of SIZES) {
  const was = fail;
  await c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
  for (const p of PAGES) {
    await c.go(B + '/404.html', 50);
    await c.go(B + '/' + p, 900);
    const r = JSON.parse(await c.ev(`(() => { const g = document.getElementById('readGrid'), G = g && g.getClientRects().length ? g : null;
      const rows = {}; if (G) [...G.children].forEach(t => { const b = t.getBoundingClientRect(); rows[Math.round(b.top)] = Math.max(rows[Math.round(b.top)] || 0, b.right); });
      return JSON.stringify({ over: document.documentElement.scrollWidth - innerWidth, s: __S.filter(x => x[0] >= __open),
        holes: G ? Object.values(rows).filter(x => G.getBoundingClientRect().right - x > 2).length : 0 }); })()`));
    const sum = r.s.reduce((a, x) => a + x[1], 0), at = `${name} ${width}×${height} ${p}: `;
    ok(r.over <= 0, at + `шире экрана на ${r.over}px`);
    ok(sum < 0.005, at + `сдвиг ${sum.toFixed(4)} ${r.s.map(x => x[2]).join(' | ').slice(0, 200)}`);
    ok(!r.holes, at + `дыр в сетке ${r.holes}`);
    ok(!c.errors().length, at + c.errors()[0]);
  }
  console.log(`  ${fail === was ? 'ok  ' : 'FAIL'} ${name} ${width}×${height}`);
}
c.close(); console.log(fail ? 'FAILED ' + fail : 'OK'); process.exit(fail ? 1 : 0);
