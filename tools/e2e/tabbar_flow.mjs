// E2E: нижняя панель во всех разделах (js/tabbar.js).
//   python -m http.server 8765   (из корня репо)
//   node --experimental-websocket tools/e2e/tabbar_flow.mjs
import { start } from './cdp.mjs';

const B = process.env.BASE || 'http://127.0.0.1:8765';
const c = await start(9362);
let fail = 0;
const ok = (cond, msg, x) => { console.log((cond ? '  ok   ' : '  FAIL ') + msg + (cond || x === undefined ? '' : '  → ' + JSON.stringify(x))); if (!cond) fail++; };
const J = async expr => JSON.parse(await c.ev(`JSON.stringify(${expr})`));
const waitFor = async (expr, ms = 10000) => { for (let t = 0; t < ms; t += 100) { if (await c.ev(expr)) return true; await c.wait(100); } return false; };
const size = (width, height = 844) => c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 700 });
const shown = `(() => { const b = document.querySelector('.app-tabbar'); return !!b && b.getClientRects().length > 0 && !b.classList.contains('is-away'); })()`;
const errors = [];
const open = async (url, ready) => { await c.go('about:blank', 50); await c.go(B + url, 500); const r = await waitFor(ready); await c.wait(300); return r; };

const PAGES = [
  ['books', `document.querySelectorAll('.lib-card').length > 0`], ['news', `document.querySelectorAll('.news-tile').length > 0`],
  ['dialogs', `document.querySelectorAll('.dlg-tile').length > 0`], ['fahrschule', `!!document.querySelector('[data-unit="x-01"]')`],
  ['laender', `document.querySelectorAll('.ld-card').length === 16`], ['lid', `!document.getElementById('ldHub').hidden`],
  ['review', `!!document.querySelector('.app-tabbar')`], ['holidays', `document.querySelectorAll('.hd-days [data-holiday]').length > 0`],
  ['history', `document.querySelectorAll('[data-history-open]').length > 0`], ['grammar', `document.querySelectorAll('.gm-card').length > 0`]
];
await open('/404.html', 'true');
await c.ev(`localStorage.setItem('dm_theme', 'dark'); localStorage.setItem('tg_welcomed', '1')`);

for (const [page, ready] of PAGES) for (const width of [320, 390, 1280]) {
  await size(width);
  ok(await open(`/${page}.html`, ready), `${page} ${width}: страница загрузилась`);
  await c.ev(`scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })`); await c.wait(200);
  const s = await J(`(() => {
    const bar = document.querySelector('.app-tabbar'), r = bar.getBoundingClientRect();
    // самый нижний видимый текст страницы — он не должен уходить под панель
    let low = 0; const w = document.createTreeWalker(document.body, 4); let n;
    while ((n = w.nextNode())) { const e = n.parentElement; if (!n.data.trim() || bar.contains(e) || /SCRIPT|STYLE|TEMPLATE/.test(e.tagName)) continue;
      if (getComputedStyle(e).visibility === 'hidden' || e.closest('.news-toast, .dm-toast, details:not([open])')) continue;
      const g = document.createRange(); g.selectNodeContents(n); const q = g.getBoundingClientRect(); if (q.height) low = Math.max(low, q.bottom); }
    return { shown: ${shown}, bottom: Math.round(r.bottom) === innerHeight, gap: Math.round(r.top - low), hscroll: document.documentElement.scrollWidth > innerWidth + 1,
      count: document.querySelectorAll('.app-tabbar').length, on: bar.querySelector('.on').textContent,
      tabs: [...bar.querySelectorAll('a')].map(a => a.getAttribute('href')).join(), hit: bar.contains(document.elementFromPoint(innerWidth / 2, r.top + 30)) };
  })()`);
  ok(s.shown && s.bottom && s.hit && s.count === 1 && !s.hscroll && s.on === (page === 'grammar' ? 'Грамматика' : 'Главная') && s.gap >= 0
    && s.tabs === 'index.html,index.html#course,grammar.html,index.html#dict,index.html#more', `${page} ${width}: панель внизу, текст над ней (зазор ${s.gap}px)`, s);
  if (width === 390) await c.shot(`tabbar_${page}.png`);
  errors.push(...c.errors());
}

console.log('Всплывает при прокрутке');
const to = async y => { await c.ev(`scrollTo({ top: ${y}, behavior: 'instant' })`); await c.wait(400); };
const away = `(() => { const b = document.querySelector('.app-tabbar'); return getComputedStyle(b).visibility === 'hidden' && b.getBoundingClientRect().top >= innerHeight - 1; })()`;
await size(390);
for (const url of ['/books.html', '/lessons/a1/lesson-05/index.html']) {
  await open(url, `document.documentElement.scrollHeight > 3000`);
  ok(await c.ev(shown), `${url}: вверху страницы видна`);
  await to(900); ok(await c.ev(away), 'листаем вниз — уехала');
  await to(904); ok(await c.ev(away), 'дрожание на 4px не возвращает');
  await to(700); ok(await c.ev(shown), 'листаем вверх — выехала');
  await to(1200); await to(999999); ok(await c.ev(shown), 'в конце страницы видна');
}

console.log('Где панель прячется');
await size(390);
await open('/books.html', PAGES[0][1]);
await c.ev(`document.querySelector('.lib-card [data-book-id]').click()`);
ok(await waitFor(`!!document.querySelector('.rd-view:not([hidden]) .rd-p')`) && !(await c.ev(shown)), 'в ридере книги панели нет');
await c.ev(`history.back()`);
ok(await waitFor(`document.getElementById('rdView').hidden && ${shown}`), 'закрыли книгу — панель вернулась');
await open('/lid.html', PAGES[5][1]);
await c.ev(`document.querySelector('[data-mode="b0"]').click()`);
ok(await waitFor(`document.body.classList.contains('ld-focus')`) && !(await c.ev(shown)), 'в тесте «Жизнь в Германии» панели нет');
await open('/fahrschule.html', PAGES[3][1]);
await c.ev(`Access.allow = () => true; location.hash = '#u=x-01'`);   // экзамен входит в платный доступ
await waitFor(`!!document.querySelector('[data-exam-start]')`);
ok(await c.ev(shown), 'автошкола: до начала экзамена панель есть');
await c.ev(`document.querySelector('[data-exam-start]').click()`);
ok(await waitFor(`!!document.querySelector('.fs-exam-nav')`) && !(await c.ev(shown)), 'автошкола: во время экзамена панели нет');

console.log('Языки и переход');
for (const lang of ['uk', 'ar']) {
  await c.ev(`localStorage.setItem('dm_lang', JSON.stringify({ lang: '${lang}', ts: 1 }))`);
  await open('/dialogs.html', PAGES[2][1]);
  const labels = await c.ev(`document.querySelector('.app-tabbar').innerText`);
  ok(!/Главная|Словарь|Профиль/.test(labels) && await c.ev(`document.documentElement.scrollWidth <= innerWidth + 1`), `${lang}: ${labels.replace(/\s+/g, ' ')}`);
}
await c.ev(`localStorage.setItem('dm_lang', JSON.stringify({ lang: 'ru', ts: 1 }))`);
await open('/news.html', PAGES[1][1]);
await c.ev(`document.querySelectorAll('.lt-tab')[3].click()`);
ok(await waitFor(`location.pathname.endsWith('/index.html') && document.querySelector('[data-tab="dict"]')?.hidden === false`), '«Словарь» из новостей открывает словарь');
errors.push(...c.errors());
ok(errors.length === 0, 'нет ошибок JS', errors);
c.close();
console.log(fail ? `FAIL: ${fail}` : 'OK');
process.exit(fail ? 1 : 0);
