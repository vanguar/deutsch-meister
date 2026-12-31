// Первая отрисовка сразу правильная: тема стоит до стилей, плитки главной
// не вставляются и не появляются позже.   node tools/test_first_paint.js
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert/strict');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

// 1. на каждой странице тема ставится до первого файла стилей
const pages = fs.readdirSync(root).filter(f => f.endsWith('.html') && f !== '404.html' && f !== 'gen_template.html');
for (const lv of fs.readdirSync(path.join(root, 'lessons'))) {
  for (const l of fs.readdirSync(path.join(root, 'lessons', lv))) {
    const f = `lessons/${lv}/${l}/index.html`;
    if (fs.existsSync(path.join(root, f))) pages.push(f);
  }
}
assert.ok(pages.length > 68, 'уроки найдены');
for (const f of pages) {
  const html = read(f);
  const tag = html.match(/<script\b[^>]*js\/tg-theme\.js[^>]*>/);
  assert.ok(tag && !/\b(defer|async)\b/.test(tag[0]), `${f}: js/tg-theme.js без defer/async`);
  assert.ok(tag.index < html.search(/<link[^>]+rel="stylesheet"/), `${f}: js/tg-theme.js должен стоять до стилей`);
}

// 2. сам скрипт ставит нужную тему синхронно, без SDK Telegram
function boot({ saved, hash = '', cache } = {}) {
  const attrs = {}, css = {}, written = [];
  const el = {
    getAttribute: k => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = v; },
    style: { setProperty: (k, v) => { css[k] = v; }, removeProperty: k => { delete css[k]; } },
    classList: { add() {}, remove() {} }
  };
  const ctx = {
    document: { documentElement: el, readyState: 'loading', addEventListener() {}, querySelector: () => null },
    location: { hash }, URLSearchParams,
    localStorage: { getItem: k => (k === 'dm_theme' && saved) || null, setItem: k => written.push(k) },
    sessionStorage: { getItem: () => (cache ? JSON.stringify(cache) : null), setItem() {} },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),      // стили ещё не загружены
    MutationObserver: class { observe() {} }
  };
  ctx.window = ctx;
  vm.runInNewContext(read('js/tg-theme.js'), ctx);
  assert.deepEqual(written, [], 'тема при загрузке не записывается как выбор человека');
  return { theme: attrs['data-theme'], bg: css['--bg'] };
}
const tg = bg => '#tgWebAppData=x&tgWebAppVersion=8.0&tgWebAppThemeParams=' +
  encodeURIComponent(JSON.stringify({ bg_color: bg, text_color: bg === '#ffffff' ? '#000000' : '#ffffff' }));
const light = { scheme: 'light', vals: { '--bg': '#fafafa' } };
assert.deepEqual(boot(), { theme: 'dark', bg: undefined });
assert.deepEqual(boot({ saved: 'light' }), { theme: 'light', bg: undefined });
assert.deepEqual(boot({ hash: tg('#ffffff') }), { theme: 'light', bg: '#ffffff' });
assert.deepEqual(boot({ hash: tg('#212d3b') }), { theme: 'dark', bg: '#212d3b' });
assert.deepEqual(boot({ saved: 'dark', hash: tg('#ffffff') }), { theme: 'dark', bg: undefined });
assert.deepEqual(boot({ cache: light }), { theme: 'light', bg: '#fafafa' });
assert.deepEqual(boot({ saved: 'dark', cache: light }), { theme: 'dark', bg: undefined });
assert.deepEqual(boot({ hash: '#tgWebAppThemeParams=%7Bbad' }), { theme: 'dark', bg: undefined });

// 2а. переключение темы: одним кадром, выбор записан сразу, класс снимается
(async () => {
  for (const vt of [true, false]) {
    const attrs = { 'data-theme': 'light' }, cls = new Set(), store = {}, frames = [];
    let update, finish;
    const ctx = {
      document: {
        documentElement: { getAttribute: k => attrs[k], setAttribute: (k, v) => { attrs[k] = v; },
          classList: { add: c => cls.add(c), remove: c => cls.delete(c) } },
        readyState: 'complete', querySelectorAll: () => []
      },
      localStorage: { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; } },
      requestAnimationFrame: f => frames.push(f)
    };
    ctx.window = ctx;
    if (vt) ctx.document.startViewTransition = f => { update = f; return { ready: Promise.resolve(), finished: new Promise(r => { finish = r; }) }; };
    vm.runInNewContext(read('js/theme.js'), ctx);
    ctx.toggleTheme();
    assert.equal(store.dm_theme, 'dark');
    assert.ok(cls.has('theme-switching'), 'на время смены transition выключены');
    if (vt) { update(); finish(); await new Promise(setImmediate); }
    else while (frames.length) frames.shift()();
    assert.equal(attrs['data-theme'], 'dark');
    assert.equal(cls.size, 0, 'класс снят после смены');
  }
  // 2б. страница открывается, даже если DOMContentLoaded так и не пришёл
  const cls = new Set(), timers = [];
  const ctx = {
    document: { readyState: 'loading', body: {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
      documentElement: { classList: { add: c => cls.add(c), remove: c => cls.delete(c) } } },
    setTimeout: (f, ms) => timers.push({ f, ms }), clearTimeout() {}
  };
  ctx.window = ctx;
  vm.runInNewContext(read('js/theme.js'), ctx);
  assert.ok(cls.has('page-wait') && timers.length === 1 && timers[0].ms <= 1500, 'предел ожидания стоит сразу');
  timers[0].f();
  assert.equal(cls.size, 0, 'по пределу страница открыта');
  assert.match(read('css/base.css'), /html\.theme-switching \*[^{]*\{ transition: none !important; \}/s);
})().catch(e => { console.error(e); process.exitCode = 1; });

// 3. сетка главной: все плитки в разметке, видимы, при нечётном числе последняя широкая
const home = read('index.html');
const grid = home.slice(home.indexOf('id="readGrid"'), home.indexOf('<div class="pair">'));
const tiles = grid.match(/<(?:a|button)\b[^>]*class="read[ "][^>]*>/g);
assert.ok(tiles.length >= 11 && /reviewCard/.test(tiles[0]) && tiles.some(t => /readHistory/.test(t)));
tiles.forEach((t, i) => {
  assert.ok(!/\shidden\b/.test(t), 'плитка скрыта в разметке: ' + t);
  assert.equal(/is-wide/.test(t), tiles.length % 2 === 1 && i === tiles.length - 1, 'is-wide только у последней при нечётном числе: ' + t);
});
// подпись «Истории» в разметке — та же, что в каталоге на каждом языке
const cat = JSON.parse(read('data/history/index.json'));
for (const k of ['titleRu', 'teaserRu']) {
  assert.ok(grid.includes(`>${cat[k]}<`), 'плитка «История»: ' + cat[k]);
  for (const lang of ['uk', 'ar']) {
    assert.equal(JSON.parse(read(`i18n/${lang}/src/ui.json`))[cat[k]], JSON.parse(read(`i18n/${lang}/history/index.json`))[k], `${lang}: ${k}`);
  }
}
console.log(`first paint: ${pages.length} страниц, ${tiles.length} плиток — ок`);
