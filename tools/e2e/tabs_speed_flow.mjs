// E2E: вкладки нижнего меню открываются сразу даже на медленной сети.
//   LAT=400 PORT=8766 node tools/e2e/serve.mjs   (каждый ответ сервера на 400 мс позже)
//   node --experimental-websocket tools/e2e/tabs_speed_flow.mjs
// Время считаем от касания вкладки до показа содержимого. MEASURE=1 — только замер.
import { start, openAccess } from './cdp.mjs';
const B = 'http://127.0.0.1:' + (process.env.PORT || 8766), c = await start(9391);
const LIMIT = 350;      // мс от касания до содержимого
let fail = 0;
const ok = (x, m) => { console.log((x || process.env.MEASURE ? '  ok   ' : '  FAIL ') + m); if (!x && !process.env.MEASURE) fail++; };
await openAccess(c);
// когда содержимое вкладки видно: страница непрозрачна и нужный блок на экране
await c.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
  const NEED = { home: '#tab-home, [data-tab="home"]', grammar: '#gmMap, #gmHome, .gm-topic, .gm-node' };
  window.__seen = 0; window.__blank = 0;
  (function f() {
    const b = document.body;
    if (b) {
      const grammar = /grammar\\.html$/.test(location.pathname);
      const status = document.getElementById('gmStatus');
      const ready = grammar ? !!status && document.querySelectorAll('main button, main a').length > 5 : document.readyState !== 'loading';
      const o = +getComputedStyle(b).opacity;
      if (ready && o > 0.9) { window.__seen = performance.timeOrigin + performance.now(); return; }
    }
    requestAnimationFrame(f);
  })();
})()` });
await c.go(B + '/404.html', 600);
await c.ev(`localStorage.setItem('dm_theme','light');localStorage.setItem('tg_welcomed','1')`);
await c.go(B + '/index.html', 3000);
// воркер поставлен и сложил файлы в кеш
await c.ev(`navigator.serviceWorker.ready.then(() => new Promise(res => { const t = Date.now(); (function f() { caches.keys().then(async k => {
  const n = k.find(x => /^deutsch-meister-v/.test(x)); const c = n && await caches.open(n); const len = c ? (await c.keys()).length : 0;
  if (len >= 100 && navigator.serviceWorker.controller || Date.now() - t > 40000) res(len); else setTimeout(f, 300); }); })(); }))`);
await c.wait(2500);
await c.go(B + '/index.html', 3500);

const press = async (label, from) => {
  const box = JSON.parse(await c.ev(`(() => { const t = [...document.querySelectorAll('.app-tabbar a, .app-tabbar button, [data-tab-btn], nav a')].find(x => x.offsetParent && x.textContent.trim() === ${JSON.stringify(label)}); const r = t.getBoundingClientRect(); return JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2, link: t.tagName === 'A', at: location.href }); })()`));
  const t0 = Date.now(), p = { x: box.x, y: box.y, button: 'left', clickCount: 1 };
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...p });
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...p });
  if (!box.link) { await c.wait(500); return null; }
  let seen = 0;
  for (let i = 0; i < 200 && !seen; i++) {
    await c.wait(25);
    try { seen = await c.ev(`location.href !== ${JSON.stringify(box.at)} || document.readyState !== 'complete' ? window.__seen : (performance.timeOrigin > ${t0} ? window.__seen : 0)`) || 0; } catch { seen = 0; }
  }
  await c.wait(700);
  return Math.round(seen - t0);
};
const all = [];
for (const round of [1, 2]) {
  for (const label of ['Грамматика', 'Словарь', 'Грамматика', 'Курс', 'Грамматика', 'Главная', 'Грамматика', 'Профиль']) {
    const ms = await press(label);
    if (ms === null) { console.log(`       ${label}: переключается на месте`); continue; }
    all.push(ms);
    ok(ms > 0 && ms < LIMIT && !c.errors().length, `круг ${round}, ${label}: ${ms} мс ${c.errors()[0] || ''}`);
  }
}
all.sort((a, b) => a - b);
console.log(`       середина ${all[all.length >> 1]} мс, худшее ${all.at(-1)} мс`);
// раздел → вкладка
for (const page of ['books.html', 'dialogs.html']) {
  await c.go(B + '/' + page, 4000);
  const ms = await press('Словарь');
  ok(ms > 0 && ms < LIMIT, `${page} → Словарь: ${ms} мс`);
}
c.close(); console.log(fail ? 'FAILED ' + fail : 'OK'); process.exit(fail ? 1 : 0);
