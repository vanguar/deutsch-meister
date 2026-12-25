// E2E: платный доступ (js/access.js) в браузере. Нужны Chrome и сервер:
//   python -m http.server 8765   (из корня репо)
//   node --experimental-websocket tools/e2e/paywall_flow.mjs
// /api/* подменяется через CDP Fetch (сеть, токен бота и Redis не нужны),
// Telegram — tools/e2e/tg-stub.js + initData в адресе + openInvoice-заглушка.
// Проверяет:
//  * до запуска (launched=false) — ни одного замка, платный урок открыт;
//  * новый пользователь: замки ровно на платном во всех разделах, бесплатное
//    открыто, клик по закрытому — пейвол, а не переход; прямая ссылка на
//    платный урок/диалог/юнит/книгу — пейвол до показа контента;
//  * покупка: счёт → «paid» → опрос /api/access → замки снимаются без
//    перезагрузки; события пейвола уходят на сервер;
//  * legacy — ни одного замка; браузер вне Telegram — «Войти через Telegram»:
//    код входа → бот → права по коду; токен из #dmt= и повторный запуск
//    с иконки (PWA) — права по токену, без замков у legacy;
//  * ru/uk/ar (RTL), светлая и тёмная тема, 360/390/1280 px: пейвол целиком
//    в экране, значок замка внутри карточки, нет горизонтальной прокрутки.
// Скриншоты — в $SP (по умолчанию временная папка).
import { start, SP } from './cdp.mjs';
import { readFileSync } from 'fs';

const B = process.env.BASE || 'http://127.0.0.1:8765';
const c = await start(9361);
let fail = 0;
const ok = (cond, msg, x) => { console.log((cond ? '  ok   ' : '  FAIL ') + msg + (cond || x === undefined ? '' : '  → ' + JSON.stringify(x))); if (!cond) fail++; };
const waitFor = async (expr, ms = 8000) => { for (let t = 0; t < ms; t += 100) { try { if (await c.ev(expr)) return true; } catch { /* страница грузится */ } await c.wait(100); } return false; };
const J = async expr => JSON.parse(await c.ev(`JSON.stringify(${expr})`));
const view = (w, h) => c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 });

/* ── подменный сервер ── */
const UNTIL = Date.UTC(2027, 0, 13, 22, 59, 59, 999);
let srv;
const reset = over => { srv = Object.assign({ launched: true, legacy: false, products: [], grantOnPay: true }, over); };
reset();
const events = [], invoices = [], accessBodies = [];
const TOKEN = '4242.' + 'f'.repeat(32);
const accessJson = () => ({
  ok: true, launched: srv.launched, launchTs: srv.launched ? 1 : null, product: 'full_forever', bot: 'GermanMorningBot',
  legacy: srv.legacy, products: srv.products, price: 150, earlyBird: true, earlyBirdUntil: UNTIL,
  prices: { earlyBird: 150, regular: 250 }
});
await c.send('Fetch.enable', { patterns: [{ urlPattern: '*deutsch-meister-puce.vercel.app/api/*' }, { urlPattern: '*telegram.org*' }, { urlPattern: '*fonts.g*' }] });
setInterval(async () => {
  while (c.events.some(e => e.method === 'Fetch.requestPaused')) {
    const i = c.events.findIndex(e => e.method === 'Fetch.requestPaused');
    const ev = c.events.splice(i, 1)[0].params;
    const url = ev.request.url;
    if (!/vercel\.app\/api\//.test(url)) { await c.send('Fetch.failRequest', { requestId: ev.requestId, errorReason: 'Failed' }).catch(() => {}); continue; }
    let body = {};
    try { body = JSON.parse(ev.request.postData || '{}'); } catch { /* GET */ }
    let out = { ok: true }, code = 200;
    if (ev.request.method === 'OPTIONS') out = null;
    else if (/\/api\/access/.test(url) && body.login) {
      accessBodies.push(body);
      if (srv.loginOk) out = { ...accessJson(), token: TOKEN };
      else { out = { ok: false, error: 'login_pending' }; code = 202; }
    } else if (/\/api\/access/.test(url)) {
      if (ev.request.method === 'POST') accessBodies.push(body);
      out = body.token && body.token !== TOKEN ? { ok: false, error: 'unauthorized' } : accessJson();
      // аноним (браузер без initData и токена): сервер не знает, кто это
      if (ev.request.method === 'GET') out = { ...out, legacy: false, products: [] };
      if (body.token && body.token !== TOKEN) code = 401;
    }
    else if (/\/api\/event/.test(url)) events.push(body.event + ':' + body.section);
    else if (/\/api\/invoice/.test(url)) {
      invoices.push(body);
      out = srv.products.length ? { ok: false, error: 'already_owned' } : { ok: true, link: 'https://t.me/$test-invoice', price: 150 };
    } else if (/\/api\/progress/.test(url)) out = { ok: true, saved: !!body.data, data: null, access: accessJson() };
    else if (/\/api\/lang/.test(url)) out = { ok: true, lang: null, ts: 0 };
    await c.send('Fetch.fulfillRequest', { requestId: ev.requestId, responseCode: ev.request.method === 'OPTIONS' ? 204 : code,
      responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' },
        { name: 'Access-Control-Allow-Headers', value: 'Content-Type' }],
      body: Buffer.from(out ? JSON.stringify(out) : '').toString('base64') }).catch(() => {});
  }
}, 30);

/* ── Telegram: SDK-заглушка + openInvoice ── */
await c.send('Page.addScriptToEvaluateOnNewDocument', { source: readFileSync(new URL('./tg-stub.js', import.meta.url), 'utf8') + `
  (function () {
    var t = setInterval(function () {
      var wa = window.Telegram && window.Telegram.WebApp;
      if (!wa) return;
      clearInterval(t);
      wa.HapticFeedback = { notificationOccurred: function () {}, impactOccurred: function () {} };
      wa.openInvoice = function (link, cb) { window.__invoice = link; setTimeout(function () { cb(window.__payResult || 'paid'); }, 300); };
    }, 20);
  })();` });
await c.send('Network.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/128 Mobile Telegram-Android/11.0' });

const TG = (lang = 'ru', id = 4242) => '#tgWebAppData=' + encodeURIComponent('user=' + encodeURIComponent(JSON.stringify({ id, language_code: lang })) +
  '&auth_date=1&hash=x') + '&tgWebAppVersion=7.0';
let nav = 0;
// страница «в Telegram»: hash страницы (#d=…) ставим после initData-загрузки
async function open(path, { tg = true, lang = 'ru', theme = 'dark', clear = false, hash = '', urlHash = '' } = {}) {
  if (clear) {
    await c.go(`${B}/404.html`, 300);
    await c.ev(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem('dm_theme', '${theme}');` +
      `localStorage.setItem('dm_lang', JSON.stringify({lang:'${lang}', ts: Date.now()}));`);
  }
  const url = `${B}/${path}?n=${++nav}${tg ? TG(lang) : urlHash}`;
  await c.go(url, 900);
  await waitFor(`document.readyState === 'complete' && !!window.Access`, 20000);
  if (hash) { await c.ev(`location.hash = ${JSON.stringify(hash)}`); await c.wait(600); }
  await waitFor(`!!Access.state()`, 6000);
  await c.wait(500);
}
const locks = () => J(`[...document.querySelectorAll('.acc-locked')].map(e => e.getAttribute('href') || e.dataset.dialog || e.dataset.unit || e.dataset.mode || e.dataset.land || e.dataset.news || e.dataset.historyOpen || (e.querySelector('[data-book-id]') || {}).dataset?.bookId || e.className)`);
const paywall = () => J(`(() => { const m = document.querySelector('.acc-modal'); if (!m) return null;
  const card = m.querySelector('.dm-card').getBoundingClientRect();
  return { page: m.classList.contains('acc-modal-page'), text: m.innerText, buy: !!m.querySelector('.acc-buy'), tg: !!m.querySelector('.acc-tg'),
    card: { l: card.left, r: card.right, t: card.top, b: card.bottom, w: card.width }, vw: innerWidth, vh: innerHeight,
    dir: getComputedStyle(m.querySelector('.dm-card')).direction }; })()`);
const noHScroll = () => c.ev(`document.documentElement.scrollWidth <= innerWidth + 1`);
// значок замка внутри своей карточки и не закрывает ни одной строки её текста
const badgesInside = async () => {
  const bad = await J(`[...document.querySelectorAll('.acc-lock')].filter(b => b.offsetParent).map(b => {
    const r = b.getBoundingClientRect(), card = b.closest('.acc-locked'), p = card.getBoundingClientRect();
    if (!(r.left >= p.left - 1 && r.right <= p.right + 1 && r.top >= p.top - 1 && r.bottom <= p.bottom + 1)) return 'вне карточки: ' + card.className;
    const w = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) {
      if (!n.nodeValue.trim() || b.contains(n) || n.parentElement.closest('.sr-only')) continue;
      const range = document.createRange(); range.selectNodeContents(n);
      for (const t of range.getClientRects()) {
        if (t.width < 1 || t.height < 1) continue;
        const x = Math.min(r.right, t.right) - Math.max(r.left, t.left), y = Math.min(r.bottom, t.bottom) - Math.max(r.top, t.top);
        if (x > 1 && y > 1) return 'закрывает текст «' + n.nodeValue.trim().slice(0, 30) + '» в ' + card.className;
      }
    }
    return null;
  }).filter(Boolean)`);
  if (bad.length) console.log('       ', bad.slice(0, 3));
  return !bad.length;
};
const click = sel => c.ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const closeModal = () => c.ev(`document.querySelector('.acc-modal .acc-later')?.click()`);

/* ════════ 1. До запуска ════════ */
console.log('1. До запуска (launched=false): ни одного замка');
reset({ launched: false });
await view(390, 844);
await open('index.html', { clear: true });
ok((await locks()).length === 0, 'главная: замков нет');
await open('lessons/b2/lesson-14/index.html');
ok(!(await c.ev(`document.documentElement.classList.contains('acc-page-locked')`)) && !(await paywall()), 'урок B2 по прямой ссылке открыт');
await open('dialogs.html', { hash: '#d=b1-01' });
ok(await waitFor(`!document.getElementById('dlgView')?.hidden || !!document.querySelector('.dlg-line, .dlg-lines li')`, 4000) && !(await paywall()), 'платный диалог открылся');
ok(!events.length, 'событий пейвола нет', events);

/* ════════ 2. Новый пользователь после запуска ════════ */
console.log('2. Новый пользователь: замки, клики, прямые ссылки (тёмная, 390px)');
reset();
await open('index.html', { clear: true });
await waitFor(`document.querySelectorAll('.lesson-card.acc-locked').length > 0`, 6000);
const cards = await J(`[...document.querySelectorAll('.lesson-card[href]')].map(a => [a.getAttribute('href').match(/(a1|a2|b1|b2)\\/lesson-(\\d+)/).slice(1).join('-'), a.classList.contains('acc-locked')])`);
ok(cards.length >= 68 && cards.every(([id, l]) => l === !id.startsWith('a1')), 'главная: замок у всех уроков, кроме A1', cards.filter(([id, l]) => l === id.startsWith('a1')).slice(0, 5));
ok(await noHScroll(), 'главная: нет горизонтальной прокрутки');
await c.ev(`window.closeTgWelcome && closeTgWelcome(); document.querySelector('[data-tab-btn="course"]')?.click()`);
await c.wait(600);
await c.ev(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'A2')?.click()`);
await c.wait(600);
ok(await badgesInside(), 'уроки на главной: значки не закрывают текст');
events.length = 0;
await c.shot('paywall-home-cards.png');
await click('.lesson-card.acc-locked');
await c.wait(500);
let pw = await paywall();
ok(pw && !pw.page && /Полный доступ навсегда/.test(pw.text) && /150 ⭐/.test(pw.text) && /250 ⭐/.test(pw.text) && /13\.01\.2027/.test(pw.text),
  'клик по уроку A2 → пейвол: цена 150, потом 250, скидка до 13.01.2027', pw && pw.text);
ok(/lessons\/|index\.html/.test(await c.ev('location.pathname')) && !/lesson-/.test(await c.ev('location.pathname')), 'перехода в урок не было');
ok(pw && pw.card.l >= 0 && pw.card.r <= pw.vw && pw.card.t >= 0 && pw.card.b <= pw.vh, 'пейвол целиком в экране 390×844', pw && pw.card);
ok(pw && pw.buy, 'в Telegram — кнопка «Купить»');
await c.shot('paywall-modal-ru-dark-390.png');
await c.wait(300);
ok(events.includes('paywall_view:lesson'), 'событие paywall_view:lesson ушло', events);
await c.ev(`document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}))`);
await c.wait(400);
ok(!(await paywall()), 'Esc закрывает пейвол');
await click('.lesson-card:not(.acc-locked)');
await c.wait(1200);
ok(/a1\/lesson-01/.test(await c.ev('location.pathname')), 'урок A1 открывается как обычно');

console.log('   словарь: ссылки на платные уроки (чип «A2·01», карточка слова)');
// ar первым: следующие шаги теста идут по-русски
for (const lang of ['ar', 'ru']) {
  await open('index.html', { clear: true, lang });
  await c.ev(`window.closeTgWelcome && closeTgWelcome(); document.querySelector('[data-tab-btn="dict"]')?.click()`);
  await waitFor(`document.querySelectorAll('.v-item').length > 0`, 8000);
  await c.ev(`document.querySelector('[data-vlevel="a2"]').click()`);
  await waitFor(`document.querySelectorAll('.v-lesson.acc-locked').length > 0`, 6000);
  ok(await c.ev(`[...document.querySelectorAll('.v-lesson')].every(a => a.classList.contains('acc-locked') === !/\\/a1\\//.test(a.href))`),
    `[${lang}] словарь A2: замок у ссылок на платные уроки`);
  ok(await badgesInside(), `[${lang}] словарь: значок не закрывает «A2·01»`);
  ok(await noHScroll(), `[${lang}] словарь: нет горизонтальной прокрутки`);
  await c.shot(`paywall-vocab-${lang}.png`);
  await c.ev(`document.querySelector('.v-item .v-main').click()`);
  await waitFor(`!document.getElementById('vsLesson')?.closest('[hidden]')`, 3000);
  ok(await c.ev(`document.getElementById('vsLesson').classList.contains('acc-locked')`) && await badgesInside(),
    `[${lang}] карточка слова: «Открыть урок» с замком, текст не закрыт`);
  await c.shot(`paywall-vocab-sheet-${lang}.png`);
  await c.ev(`document.getElementById('vsLesson').click()`);
  await c.wait(500);
  ok(!!(await paywall()) && !/lesson-/.test(await c.ev('location.pathname')), `[${lang}] «Открыть урок» A2 → пейвол, без перехода`);
}

console.log('   прямая ссылка на платный урок');
await open('lessons/b1/lesson-03/index.html');
pw = await paywall();
ok(await c.ev(`document.documentElement.classList.contains('acc-page-locked') && getComputedStyle(document.querySelector('.app')).visibility === 'hidden'`),
  'урок B1 спрятан под пейволом');
ok(pw && pw.page && /На главную/.test(pw.text), 'пейвол урока: «На главную» вместо «Не сейчас»', pw && pw.text);
await c.shot('paywall-lesson-gate.png');
// второй заход: права уже в кэше — урок прячется до первой отрисовки
await c.send('Page.navigate', { url: `${B}/lessons/b1/lesson-04/index.html?n=${++nav}${TG()}` });
await c.wait(120);
ok(await c.ev(`document.documentElement.classList.contains('acc-page-locked')`), 'из кэша прав урок спрятан сразу, до ответа сервера');
await waitFor(`!!document.querySelector('.acc-modal')`, 6000);
await open('lessons/a1/lesson-05/index.html');
ok(!(await paywall()) && !(await c.ev(`document.documentElement.classList.contains('acc-page-locked')`)), 'урок A1 по прямой ссылке открыт');
const navLocks = await J(`[...document.querySelectorAll('.acc-locked')].map(a => a.getAttribute('href'))`);
ok(navLocks.length === 48, 'меню урока: замки ровно у 48 уроков A2–B2', navLocks.length);
await view(1280, 800);
await open('lessons/a1/lesson-05/index.html');   // на телефоне вместо меню — нижняя панель
// раскрыть уровень A2, если он свёрнут
await c.ev(`(() => { const vis = () => [...document.querySelectorAll('.lesson-item.acc-locked')].find(e => e.offsetParent);
  const g = document.getElementById('lvl-a2'); if (!vis() && g && g.classList.contains('collapsed')) toggleLevel('lvl-a2'); })()`);
await c.wait(400);
await c.ev(`[...document.querySelectorAll('.lesson-item.acc-locked')].find(e => e.offsetParent)?.scrollIntoView({block:'center'})`);
await c.wait(300);
ok(await c.ev(`[...document.querySelectorAll('.lesson-item.acc-locked')].filter(e => e.offsetParent).every(e => !!e.querySelector('.acc-lock')?.offsetParent)`)
  && await c.ev(`[...document.querySelectorAll('.lesson-item.acc-locked')].some(e => e.offsetParent)`), 'меню урока (десктоп): значок у развёрнутого уровня',
  await J(`({w: innerWidth, items: document.querySelectorAll('.lesson-item.acc-locked').length, vis: [...document.querySelectorAll('.lesson-item.acc-locked')].filter(e => e.offsetParent).length,
    groups: [...document.querySelectorAll('.level-group')].map(g => g.className), body: document.body.className, side: getComputedStyle(document.querySelector('.sidebar')).display})`));
ok(await badgesInside(), 'меню урока: значки не закрывают названия');
await c.shot('paywall-lesson-nav-1280.png');
await view(390, 844);

console.log('   диалоги');
await open('dialogs.html', { hash: '#l=a2' });
await waitFor(`document.querySelectorAll('[data-dialog]').length > 0`);
ok((await J(`[...document.querySelectorAll('[data-dialog]')].every(e => e.classList.contains('acc-locked'))`)), 'диалоги A2 — под замком');
ok(await badgesInside(), 'диалоги: значки не закрывают текст');
await c.shot('paywall-dialogs-a2.png');
await open('dialogs.html', { hash: '#l=a1' });
await waitFor(`document.querySelectorAll('[data-dialog]').length > 0`);
ok(!(await c.ev(`document.querySelectorAll('.acc-locked').length`)), 'диалоги A1 — открыты');
await open('dialogs.html', { hash: '#d=b2-03' });
pw = await paywall();
ok(pw && /Полный доступ/.test(pw.text), 'прямая ссылка на диалог B2 → пейвол');
ok(await c.ev(`!/#d=/.test(location.hash)`), 'под пейволом — уровень, а не пустой диалог', await c.ev('location.hash'));

console.log('   книги, новости, история, земли');
await open('books.html');
await waitFor(`document.querySelectorAll('[data-book-id]').length > 2`);
const books = await J(`[...document.querySelectorAll('.lib-card')].map(c => c.classList.contains('acc-locked'))`);
ok(books.slice(0, 2).every(l => !l) && books.slice(2).every(Boolean), 'книги: первые 2 открыты, остальные под замком', books);
ok(await badgesInside(), 'книги: значки не закрывают текст');
await c.ev(`document.querySelector('.lib-card.acc-locked')?.scrollIntoView({block:'start'})`);
await c.wait(300);
await c.shot('paywall-books.png');
await click('.lib-card.acc-locked [data-book-id]');
await c.wait(500);
ok((await paywall()) && !(await c.ev(`document.body.classList.contains('rd-open')`)), 'книга №3 → пейвол, ридер не открылся');
await closeModal();
await open('books.html', { hash: '#book=hebel' });
ok(!(await c.ev(`document.body.classList.contains('rd-open')`)), 'ссылка #book= на платную книгу — ридер не открылся');
await open('history.html');
await waitFor(`document.querySelectorAll('[data-history-open]').length > 2`);
const hist = await J(`Object.fromEntries([...document.querySelectorAll('#hiToc [data-history-open]')].map(e => [e.dataset.historyOpen, e.classList.contains('acc-locked')]))`);
const histIds = Object.keys(hist);
ok(histIds.length === 14 && histIds.slice(0, 2).every(id => !hist[id]) && histIds.slice(2).every(id => hist[id]), 'история: первые 2 главы открыты, остальные под замком', hist);
ok(await badgesInside(), 'история: значки не закрывают текст');
await c.ev(`document.querySelector('#hiToc .acc-locked')?.scrollIntoView({block:'center'})`);
await c.wait(300);
await c.shot('paywall-history.png');
await open('laender.html');
await waitFor(`document.querySelectorAll('.ld-card[data-land]').length > 2`);
const lands = await J(`Object.fromEntries([...document.querySelectorAll('.ld-card[data-land]')].map(e => [e.dataset.land, e.classList.contains('acc-locked')]))`);
ok(lands['baden-wuerttemberg'] === false && lands.bayern === false && lands.berlin === true, 'земли: БВ и Бавария открыты, Берлин под замком', lands);
ok(await badgesInside(), 'земли: значки не закрывают текст');
await c.ev(`document.querySelector('.ld-card.acc-locked')?.scrollIntoView({block:'center'})`);
await c.wait(300);
await c.shot('paywall-laender.png');
await open('news.html', { hash: '#r=economy' });
await waitFor(`document.querySelectorAll('[data-news]').length > 0`);
ok(await noHScroll(), 'новости: нет горизонтальной прокрутки');
ok(await badgesInside(), 'новости: значки не закрывают текст');
await c.ev(`document.querySelector('.acc-locked [data-news], [data-news].acc-locked')?.scrollIntoView({block:'start'})`);
await c.wait(300);
await c.shot('paywall-news.png');

console.log('   автошкола и LiD');
await open('fahrschule.html');
await waitFor(`document.querySelectorAll('[data-unit]').length > 3`);
const units = await J(`Object.fromEntries([...document.querySelectorAll('[data-unit]')].map(e => [e.dataset.unit, e.classList.contains('acc-locked')]))`);
ok(units['t-01'] === false && units['k-01'] === false && units['t-02'] === true && units['x-01'] === true, 'автошкола: первая тема открыта, тема 2 и экзамен — нет', units);
await c.ev(`document.querySelectorAll('.fs-topic')[1]?.querySelector('button, .fs-topic-head')?.click()`);
await c.wait(500);
ok(await badgesInside(), 'автошкола: значки не закрывают текст');
await c.ev(`document.querySelector('.fs-row.acc-locked')?.scrollIntoView({block:'center'})`);
await c.wait(300);
await c.shot('paywall-fahrschule.png');
await open('fahrschule.html', { hash: '#u=x-01' });
ok(!!(await paywall()) && await c.ev(`!/#u=/.test(location.hash)`), 'ссылка на пробный экзамен → пейвол над списком тем');
await open('lid.html');
await waitFor(`document.querySelectorAll('[data-mode]').length > 2`);
const modes = await J(`Object.fromEntries([...document.querySelectorAll('[data-mode]')].map(e => [e.dataset.mode, e.classList.contains('acc-locked')]))`);
ok(modes.b0 === false && modes.miss === false && Object.keys(modes).filter(m => /^b[1-9]/.test(m)).every(m => modes[m]),
  'LiD: первый блок и «Мои ошибки» открыты, блоки 2–10 под замком', modes);
await c.ev(`localStorage.setItem('dm_lid_land', 'by')`);
await open('lid.html');
await waitFor(`document.querySelectorAll('[data-mode]').length > 2`);
const modes2 = await J(`Object.fromEntries([...document.querySelectorAll('[data-mode]')].map(e => [e.dataset.mode, e.classList.contains('acc-locked')]))`);
ok((modes2.land === undefined || modes2.land === true) && (modes2.exam === undefined || modes2.exam === true), 'LiD: «Моя земля» и экзамен — под замком', modes2);
ok(await badgesInside(), 'LiD: значки не закрывают текст');
await c.shot('paywall-lid.png');
await click('[data-mode="b1"]');
await c.wait(400);
ok(!!(await paywall()) && await c.ev(`document.getElementById('ldQuiz')?.hidden !== false`), 'LiD блок 2 → пейвол, тренировка не началась');

await open('idioms.html');
ok(await waitFor(`document.querySelectorAll('.id-card.acc-locked').length === 50`), 'идиомы: 50 под замком');
ok(await c.ev(`[...document.querySelectorAll('.id-card')].slice(0, 10).every(a => !a.classList.contains('acc-locked'))`), 'идиомы: «Про еду» открыта');
ok(await badgesInside(), 'идиомы: значки не закрывают текст');
await c.ev(`document.querySelector('.id-card.acc-locked').scrollIntoView({ block: 'center', behavior: 'instant' })`); await c.wait(500);
await c.shot('paywall-idioms.png');
await click('.id-card.acc-locked'); await c.wait(400);
ok(!!(await paywall()) && await c.ev(`!idHub.hidden && !/#i=/.test(location.hash)`), 'закрытая идиома → пейвол, карточка не открылась');
await c.shot('paywall-idioms-modal.png');
await open('idioms.html', { hash: '#i=kirschen', clear: true });
ok(await waitFor(`!idOne.hidden && document.querySelectorAll('.id-nav .acc-locked').length === 1`) && !(await paywall()), '10-я идиома открыта, «Следующая» с замком');
await c.shot('paywall-idioms-next.png');
await open('idioms.html', { hash: '#i=muecke' });
ok(await waitFor(`!!document.querySelector('.acc-modal')`) && await c.ev(`idOne.hidden && !document.querySelector('.id-ru')`), 'ссылка на платную идиому → пейвол над списком');
srv.products = ['full_forever'];
await c.ev(`Access.refresh()`); await waitFor(`!document.querySelector('.id-card.acc-locked')`);
await closeModal(); await c.wait(400);
await click('.id-card[href="#i=muecke"]');
ok(await waitFor(`!idOne.hidden && !!document.querySelector('.id-ru')`), 'купили — та же карточка открывается без перезагрузки');
reset();
await open('idioms.html', { clear: true });
await open('idioms.html', { hash: '#quiz' });
await waitFor(`!!document.querySelector('.id-option')`);
const quizArt = [];
for (let i = 0; i < 10; i++) {
  await c.ev(`document.querySelector('.id-option').click()`); await c.wait(60);
  quizArt.push(await c.ev(`document.querySelector('.id-big').src.match(/art\\/(\\w+)/)[1]`));
  await c.ev(`idNext.click()`); await c.wait(60);
}
ok(new Set(quizArt).size === 10 && await c.ev(`fetch('data/idioms/index.json').then(r => r.json()).then(d => ${JSON.stringify(quizArt)}.every(id => d.items.find(i => i.id === id).t === 'essen'))`), 'тест новичку — только из открытых идиом', quizArt);

/* ════════ 3. Покупка ════════ */
console.log('3. Покупка: счёт → paid → опрос → замки сняты без перезагрузки');
await open('lessons/b1/lesson-03/index.html');
events.length = 0;
const marker = await c.ev(`window.__noReload = 1`);
await click('.acc-modal .acc-buy');
await waitFor(`!!window.__invoice`, 4000);
ok(invoices.length === 1 && invoices[0].lang === 'ru' && !!invoices[0].initData, 'счёт запрошен с initData и языком', invoices[0]);
srv.products = ['full_forever'];          // сервер получил successful_payment
ok(await waitFor(`!document.querySelector('.acc-modal') && !document.documentElement.classList.contains('acc-page-locked')`, 8000), 'пейвол закрылся, урок показан');
ok(await c.ev(`window.__noReload === 1`), 'без перезагрузки страницы', marker);
ok(await waitFor(`!!document.querySelector('.dm-toast')`, 2000), 'тост «Полный доступ открыт»');
ok(['paywall_click:lesson', 'invoice_open:lesson', 'invoice_paid:lesson'].every(e => events.includes(e)), 'события: клик, счёт, оплата', events);
await open('index.html');
ok((await locks()).length === 0, 'после покупки на главной замков нет');

console.log('   оплата прошла, а сервер ещё не выдал права');
reset({ grantOnPay: false });
await open('lessons/b2/lesson-01/index.html', { clear: true });
await c.ev(`window.__payResult = 'paid'`);
await click('.acc-modal .acc-buy');
ok(await waitFor(`/Открываем доступ/.test(document.querySelector('.acc-status')?.textContent || '')`, 4000), '«Оплата прошла. Открываем доступ…»');
ok(await c.ev(`document.documentElement.classList.contains('acc-page-locked')`), 'клиентский «paid» сам по себе доступ не даёт');
srv.products = ['full_forever'];
ok(await waitFor(`!document.documentElement.classList.contains('acc-page-locked')`, 6000), 'права пришли — урок открылся');
console.log('   отмена оплаты');
reset();
await open('lessons/b2/lesson-02/index.html', { clear: true });
await c.ev(`window.__payResult = 'cancelled'`);
await click('.acc-modal .acc-buy');
await c.wait(900);
ok(!!(await paywall()) && await c.ev(`!document.querySelector('.acc-buy').disabled`), 'отмена — пейвол остаётся, кнопка снова активна');

/* ════════ 4. Legacy ════════ */
console.log('4. Legacy: замков нет нигде');
reset({ legacy: true });
for (const p of ['index.html', 'books.html', 'fahrschule.html', 'lid.html', 'idioms.html', 'lessons/b2/lesson-14/index.html']) {
  await open(p, { clear: true });
  ok((await locks()).length === 0 && !(await paywall()), `${p}: замков нет`);
}

/* ════════ 5. Браузер вне Telegram ════════ */
console.log('5. Браузер / ярлык вне Telegram: вход через бота, токен');
reset({ legacy: true });
await open('index.html', { clear: true, tg: false });
await waitFor(`document.querySelectorAll('.lesson-card.acc-locked').length > 0`, 6000);
ok((await locks()).length > 0, 'без входа сервер видит анонима — замки (так было у legacy на ярлыке)');
await c.ev(`window.open = function (u) { window.__opened = u; return {}; }`);
await click('.lesson-card.acc-locked');
await c.wait(500);
pw = await paywall();
ok(pw && pw.tg && !pw.buy && /Войти через Telegram/.test(pw.text) && /Купить в Telegram/.test(pw.text), 'вне Telegram — «Войти через Telegram» и «Купить в Telegram»', pw && pw.text);
ok(await c.ev(`document.querySelector('.acc-tg').href === 'https://t.me/GermanMorningBot'`), '«Купить» ведёт на @GermanMorningBot');
await c.shot('paywall-browser.png');
await click('.acc-login');
await c.wait(400);
const opened = await c.ev(`window.__opened || ''`);
ok(/^https:\/\/t\.me\/GermanMorningBot\?start=web_[A-Za-z0-9_-]{24}$/.test(opened), 'открыт бот с кодом входа', opened);
ok(/Подтвердите вход в боте/.test((await paywall() || {}).text || ''), 'подсказка «подтвердите в боте»');
await c.wait(3000);
ok(accessBodies.filter(b => b.login).length >= 1 && (await locks()).length > 0, 'до подтверждения — ждём, замки на месте');
srv.loginOk = true;
ok(await waitFor(`!document.querySelector('.acc-modal') && document.querySelectorAll('.acc-locked').length === 0`, 6000), 'подтвердил в боте — пейвол закрылся, замков нет');
ok(await c.ev(`JSON.parse(localStorage.getItem('dm_access_token')).t === '${TOKEN}' && !localStorage.getItem('dm_access_login')`), 'токен сохранён, код входа забыт');
await c.shot('browser-after-login.png');
srv.loginOk = false;
accessBodies.length = 0;
await c.ev(`sessionStorage.clear()`);   // новый запуск с иконки — новая сессия
await open('index.html', { tg: false });
await c.wait(3000);   // на главной права сверяются через 2,5 с (ждут облачную синхронизацию)
ok(accessBodies.some(b => b.token === TOKEN) && (await locks()).length === 0, 'повторный запуск с иконки: права по токену, замков нет', accessBodies);
await open('index.html', { clear: true, tg: false, urlHash: '#dmt=' + TOKEN });
ok((await locks()).length === 0 && !(await c.ev(`location.hash.includes('dmt')`)), '«Открыть в браузере» (#dmt=…): замков нет, токен убран из адреса');
await open('index.html', { clear: true, tg: false, urlHash: '#dmt=4242.' + '0'.repeat(32) });
await waitFor(`document.querySelectorAll('.lesson-card.acc-locked').length > 0`, 6000);
ok((await locks()).length > 0 && !(await c.ev(`localStorage.getItem('dm_access_token')`)), 'чужой токен отвергнут и забыт — как аноним');
for (const [lang, w] of [['uk', 360], ['ar', 390]]) {
  await view(w, 740);
  await open('lessons/b1/lesson-05/index.html', { clear: true, lang, tg: false });
  pw = await paywall();
  const RU = ['Войти через', 'Купить в', 'Уже занимаетесь'];
  ok(pw && !RU.some(r => pw.text.includes(r)) && pw.card.r <= pw.vw + 0.5, `[${lang} ${w}px] пейвол вне Telegram переведён и влезает`, pw && pw.text.slice(0, 200));
  await c.shot(`paywall-browser-${lang}-${w}.png`);
}
await view(390, 844);

/* ════════ 6. Языки, темы, ширины ════════ */
console.log('6. uk / ar, светлая тема, 360 и 1280 px');
reset();
for (const [lang, title, theme, w, h] of [['uk', 'Повний доступ назавжди', 'light', 360, 640], ['ru', 'Полный доступ навсегда', 'dark', 375, 667], ['ar', 'وصول كامل مدى الحياة', 'dark', 390, 844],
  ['ru', 'Полный доступ навсегда', 'light', 1280, 800]]) {
  await view(w, h);
  await open('lessons/b1/lesson-05/index.html', { clear: true, lang, theme });
  pw = await paywall();
  ok(pw && pw.text.includes(title), `[${lang} ${theme} ${w}px] заголовок пейвола переведён`, pw && pw.text.slice(0, 80));
  const RU = ['Полный доступ', 'Купить', 'Не сейчас', 'На главную', 'Этот материал', 'Все уроки', 'Цена со скидкой', 'Оплата звёздами'];
  if (lang !== 'ru') ok(pw && !RU.some(r => pw.text.includes(r)), `[${lang}] в пейволе нет русских строк`, pw && RU.filter(r => pw.text.includes(r)));
  if (lang === 'ar') ok(pw && !/[А-Яа-яЁёІіЇїЄєҐґ]/.test(pw.text), '[ar] в пейволе нет кириллицы');
  if (lang === 'ar') ok(pw && pw.dir === 'rtl', '[ar] пейвол справа налево');
  ok(pw && pw.card.l >= 0 && pw.card.r <= pw.vw + 0.5, `[${lang} ${w}px] карточка по ширине экрана`, pw && pw.card);
  ok(await c.ev(`(() => { const c = document.querySelector('.acc-modal .dm-card'); return c.scrollHeight <= c.clientHeight + 1 || getComputedStyle(c).overflowY === 'auto'; })()`),
    `[${lang} ${w}px] длинный пейвол прокручивается внутри карточки`);
  ok(await c.ev(`(() => { const card = document.querySelector('.acc-modal .dm-card').getBoundingClientRect();
    const b = document.querySelector('.acc-modal .acc-buy, .acc-modal .acc-tg').getBoundingClientRect(); return b.bottom <= card.bottom && b.bottom <= innerHeight; })()`),
    `[${lang} ${w}×${h}] цена и «Купить» видны без прокрутки`);
  await c.shot(`paywall-${lang}-${theme}-${w}.png`);
}
await view(390, 844);

const errs = c.errors();
ok(!errs.length, 'ошибок JS на страницах нет', errs.slice(0, 3));
console.log(fail ? `\nПРОВАЛЕНО: ${fail}` : '\nВСЕ ПРОВЕРКИ ПРОЙДЕНЫ', `(скриншоты: ${SP})`);
c.close();
process.exit(fail ? 1 : 0);
