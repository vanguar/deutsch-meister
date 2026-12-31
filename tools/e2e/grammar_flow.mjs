// E2E: раздел «Грамматика» (grammar.html).
//   node tools/e2e/serve.mjs   (127.0.0.1:8765)
//   node --experimental-websocket tools/e2e/grammar_flow.mjs
// Тема целиком без «Подробнее», ошибка и возврат узора, разминка, «Назад»,
// размеры, темы оформления, языки, новый пользователь и legacy, Telegram.
import fs from 'node:fs';
import { start } from './cdp.mjs';
const B = process.env.BASE || 'http://127.0.0.1:8765';
const c = await start(9386);
let fail = 0;
const ok = (cond, msg, x) => { console.log((cond ? '  ok   ' : '  FAIL ') + msg + (cond || x === undefined ? '' : '  → ' + JSON.stringify(x))); if (!cond) fail++; };
const waitFor = async (expr, ms = 8000) => { for (let t = 0; t < ms; t += 50) { if (await c.ev(expr)) return true; await c.wait(50); } return false; };
const J = async expr => JSON.parse(await c.ev(`JSON.stringify(${expr})`));
const errors = [];
const size = (width, height = 844) => c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 700 });
// Права — свои: launched/legacy меняет сценарий; звук записывается, не играет
const stub = legacy => `(() => {
  const real = window.fetch;
  window.fetch = (u, o) => (/\\/api\\/access$/.test(String(u && u.url || u)) ? Promise.resolve(new Response(JSON.stringify({ ok: true, launched: true, legacy: ${legacy}, products: [] }), { headers: { 'Content-Type': 'application/json' } })) : real(u, o));
  window.__said = [];
  document.addEventListener('DOMContentLoaded', () => { if (typeof TTS === 'undefined') return;
    TTS.clips = () => []; TTS.stop = () => {}; TTS.speak = (x, o) => { __said.push(x); if (o && o.onEnd) setTimeout(o.onEnd, 5); }; });
})()`;
let script = null;
async function access(legacy) {
  if (script) await c.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script });
  script = (await c.send('Page.addScriptToEvaluateOnNewDocument', { source: stub(legacy) })).result.identifier;
}
async function fresh(url, storage = {}) {
  await c.go(B + '/404.html', 200);
  await c.ev(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem('tg_welcomed', '1'); ${Object.entries(storage).map(([k, v]) => `localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(typeof v === 'string' ? v : JSON.stringify(v))});`).join('')}`);
  await c.go(B + url, 500);
  return waitFor(`!document.querySelector('#gmStatus') || document.querySelector('#gmStatus').hidden`);
}
const topic = id => JSON.parse(fs.readFileSync(new URL(`../../data/grammar/${id}.json`, import.meta.url), 'utf8'));
const click = sel => c.ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('нет ' + ${JSON.stringify(sel)}); e.click(); })()`);
const step = () => c.ev(`document.querySelector('.gm-step h2')?.textContent`);
const noScroll = `document.documentElement.scrollWidth <= innerWidth + 1`;

// Какая фраза на экране: по переводу или вопросу
const all = {};
const facts = ids => ids.forEach(id => { const t = topic(id); ['repeat', 'carousel', 'mix', 'solo', 'extra'].forEach(p => t[p].forEach(x => { (all[x.ru || x.de] ??= []).push(x); })); });
async function current() {
  const s = await J(`({ prompt: document.querySelector('.gm-prompt')?.textContent, de: document.querySelector('.gm-body .gm-de')?.textContent || '', ret: /Ещё раз тот же узор/.test(document.querySelector('.gm-body').textContent),
    chips: [...document.querySelectorAll('[data-chip]')].map(b => b.textContent), options: [...document.querySelectorAll('[data-option]')].map(b => b.textContent), cut: !!document.querySelector('.gm-cut') })`);
  const list = all[s.prompt] || all[s.de] || [];
  const x = list.find(x => (x.k === 'b' ? [...x.c.map(c => c[0]), ...(x.x || [])].sort().join() === s.chips.slice().sort().join() : x.k === 'c' ? s.cut : x.o.slice().sort().join() === s.options.slice().sort().join()));
  if (!x) throw new Error('не узнал задание ' + JSON.stringify(s));
  return { x, ret: s.ret };
}
async function answer(x, right = true) {
  if (x.k === 'b') {
    const words = x.c.map(w => w[0]);
    // неверно: в утверждении глагол вперёд, в вопросе — назад
    const v = x.c.findIndex(w => w[1] === 'v'), order = right ? words : v === 0 ? [words[1], words[0], ...words.slice(2)] : [words[v], ...words.filter((_, i) => i !== v)];
    for (const w of order) await c.ev(`[...document.querySelectorAll('[data-chip]')].find(b => b.textContent === ${JSON.stringify(w)}).click()`);
  } else if (x.k === 'c') {
    for (const i of right ? x.cut : [x.cut[0] ? 0 : x.w.length - 2]) await click(`[data-cut="${i}"]`);
    await click('#gmCheck');
  } else await c.ev(`[...document.querySelectorAll('[data-option]')].find(b => b.textContent === ${JSON.stringify(right ? x.o[0] : x.o[1])}).click()`);
  return J(`({ v: document.querySelector('.gm-verdict')?.className, text: document.querySelector('.gm-verdict')?.textContent, de: document.querySelector('.gm-result .gm-de')?.textContent, why: document.querySelector('.gm-why')?.textContent, said: __said.at(-1), watch: !!document.querySelector('#gmWatch'), next: (r => r.top >= 0 && r.bottom <= innerHeight)(document.querySelector('#gmNext').getBoundingClientRect()) })`);
}
async function runTopic(id, { mistakes = [] } = {}) {
  const t = topic(id), log = { shown: [], bad: [], returned: [] };
  await waitFor(`document.querySelector('.gm-topic')?.textContent === ${JSON.stringify(t.title)}`);
  await click('[data-go]');
  for (let i = 0; i < 3; i++) await click('#gmSaid');
  for (const [name, wait] of [['Карусель', '[data-go]'], ['Не перепутай', null], ['Теперь сами', null]]) {
    for (let n = 0; await step() === name && n < 40; n++) {
      const { x, ret } = await current(), wrong = !ret && mistakes.includes(log.shown.length), s = await answer(x, !wrong);
      if (!/is-(right|wrong)/.test(s.v || '') || /is-wrong/.test(s.v) !== wrong || s.said !== x.de || !s.next) log.bad.push([name, x.de, wrong, s]);
      if (wrong && !s.why) log.bad.push(['нет объяснения', x.de]);
      log.shown.push(x.de);
      if (wrong) log.wrong = [...log.wrong || [], { p: x.p, at: log.shown.length }];
      if (ret) log.returned.push({ p: x.p, de: x.de, at: log.shown.length });
      await click('#gmNext');
    }
    if (wait) { log.toon = await step(); await click(wait); }
  }
  return log;
}

await access(false);
await size(390);
console.log('1. Новый пользователь: вкладка → первая тема целиком, без «Подробнее»');
await fresh('/index.html', { dm_theme: 'light' });
await c.shot('grammar-home.png');
await c.ev(`document.querySelector('.tabbar a[href="grammar.html"]').click()`);
ok(await waitFor(`location.pathname.endsWith('/grammar.html') && document.querySelectorAll('.gm-card').length > 0`), 'вкладка «Грамматика» открывает раздел');
let s = await J(`({ warm: document.querySelector('.gm-warm b').textContent, tabs: [...document.querySelectorAll('.gm-tab[data-group]')].map(e => e.textContent), locked: document.querySelectorAll('.acc-locked').length, count: gmCount.textContent, on: document.querySelector('.app-tabbar .on').textContent })`);
ok(s.warm === 'Начать первую тему' && s.tabs.join() === 'Порядок слов,Слова и артикли,Падежи и окончания,Глаголы' && !s.locked && s.on === 'Грамматика', 'список: подвкладки без пустой, темы A1 без замков', s);
await c.wait(300); await c.shot('grammar-hub.png');
await click('.gm-warm'); await waitFor(`!!document.querySelector('.gm-rule')`);
s = await J(`({ hash: location.hash, bar: document.querySelector('.app-tabbar').getClientRects().length, more: document.querySelector('.gm-more').open, term: document.querySelector('.gm-body').textContent.includes('Verbzweit'), links: document.querySelectorAll('.gm-links a').length, h: document.querySelector('[data-go]').getBoundingClientRect().bottom < innerHeight })`);
ok(s.hash === '#t=a1-verb2' && !s.bar && !s.more && !s.term && s.links === 3 && s.h, 'экран 1: подсказка, «Подробнее» закрыто, ссылки на уроки', s);
await c.shot('grammar-rule.png');
facts(['a1-verb2', 'a1-klammer', 'a1-trennbar', 'a1-artikel', 'a1-akkusativ', 'a1-komposita']);
let log = await runTopic('a1-verb2', { mistakes: [2, 14] });
ok(!log.bad.length, `все ${log.shown.length} фраз: верный ответ принят, ошибка объяснена, звучит правильное`, log.bad.slice(0, 3));
ok(log.toon === 'Мультик', 'мультик можно пропустить', log.toon);
ok(log.returned.length === 2 && log.returned.every((r, i) => r.p === log.wrong[i].p && r.at - log.wrong[i].at >= 1 && r.at - log.wrong[i].at <= 3), 'ошибка вернулась через 2–3 фразы другими словами', log);
ok(new Set(log.shown).size === log.shown.length, 'за тему ни одной повторной фразы');
s = await J(`({ end: document.querySelector('.gm-final')?.innerText, g: JSON.parse(localStorage.dm_grammar), review: localStorage.dm_review || null })`);
ok(/20 из 22/.test(s.end) && s.g.t['a1-verb2'].s === 6 && s.g.t['a1-verb2'].d > 0 && Object.keys(s.g.p).length === 5 && !s.review, 'итог темы, узоры записаны, dm_review не тронут', s);
await c.shot('grammar-end.png');

console.log('2. Разминка');
await click('a[href="#warm"]'); await waitFor(`!!document.querySelector('.gm-step') && document.querySelector('.gm-topic').textContent === 'Разминка'`);
async function warm(mistake) {
  const de = [], bad = []; let returned = 0;
  while (await c.ev(`!document.querySelector('.gm-final')`) && de.length < 20) {
    const { x, ret } = await current(), wrong = de.length === mistake, r = await answer(x, !wrong);
    if (/is-wrong/.test(r.v) !== wrong) bad.push([x.de, r]);
    if (ret) returned++;
    de.push(x.de); await click('#gmNext');
  }
  return { de, bad, returned };
}
const w1 = await warm(1);
ok(w1.de.length === 12 && !w1.bad.length && w1.returned === 1 && new Set(w1.de).size === 12, '12 фраз, ошибка вернулась внутри разминки', w1);
await click('#gmAgain'); await waitFor(`!!document.querySelector('.gm-step')`);
const w2 = await warm(-1);
ok(w2.de.length === 12 && w2.de.filter(x => !w1.de.includes(x)).length >= 8, `вторая разминка — другие фразы (новых ${w2.de.filter(x => !w1.de.includes(x)).length})`, w2);
s = await J(`({ d: Object.values(JSON.parse(localStorage.dm_grammar).p).map(p => p.d), tomorrow: Review.addDays(Review.today(), 1) })`);
ok(s.d.every(d => d === s.tomorrow), 'две разминки за день срок не отодвигают', s);
await c.ev(`history.back()`);
ok(await waitFor(`!gmHub.hidden && !location.hash`), '«Назад» — к списку');
ok(await c.ev(`document.querySelector('.gm-warm b').textContent === 'Разминка, 3 минуты' && !!document.querySelector('.gm-state.is-done')`), 'главная кнопка — разминка, тема отмечена');
await c.shot('grammar-hub-done.png');
errors.push(...c.errors());

console.log('3. Возврат на место, порядок слов, три ошибки, мультик');
await fresh('/grammar.html', { dm_theme: 'dark', dm_grammar: { t: { 'a1-verb2': { s: 2, d: 0 } }, p: {} } });
await click('.gm-card'); await waitFor(`!!document.querySelector('.gm-step')`);
ok(await step() === 'Карусель' && await c.ev(`document.querySelectorAll('.gm-steps button:not(:disabled)').length === 3`), 'продолжение с третьего шага');
const chips = async words => { for (const w of words) await c.ev(`[...document.querySelectorAll('[data-chip]')].find(b => b.textContent === ${JSON.stringify(w)}).click()`); return c.ev(`document.querySelector('.gm-verdict').textContent`); };
await c.ev(`[...document.querySelectorAll('[data-chip]')].find(b => b.textContent === 'Tee').click()`);
await click('[data-unchip="0"]');
ok(await c.ev(`document.querySelectorAll('[data-chip]').length === 4`), 'плашку можно вернуть');
ok(await chips(['ich', 'trinke', 'heute', 'Tee']) === 'Тоже верно! А по узору так:', 'Ich trinke heute Tee — тоже верно');
await click('#gmNext');
s = await J(`({ prev: document.querySelector('.gm-prev').textContent, mark: [...document.querySelectorAll('.gm-prompt mark')].map(e => e.textContent) })`);
ok(s.mark.join() === 'Завтра' && /Heute trinke ich Tee/.test(s.prev), 'карусель: видно, какой кусок сменился', s);
await c.shot('grammar-carousel.png');
await click('#gmAloud');
ok(await c.ev(`!!document.querySelector('#gmYes') && __said.at(-1) === 'Morgen trinke ich Tee.'`), 'сказать вслух → звучит правильное → самопроверка');
await click('#gmYes'); await click('#gmNext');
for (let i = 0; i < 3; i++) { const { x } = await current(); s = await answer(x, false); if (i === 0) await c.shot('grammar-wrong.png'); if (i < 2) await click('#gmNext'); }
ok(s.watch, 'после трёх ошибок подряд предложен мультик');
const beforeWatch = await c.ev(`document.querySelector('.gm-step span').textContent`);
await click('#gmWatch');
s = await J(`({ word: document.querySelector('.gt-stage').innerText, n: document.querySelectorAll('.gt-dots .on').length, back: document.querySelector('[data-toon="back"]').disabled })`);
ok(s.n === 1 && s.back, 'мультик стоит на первом кадре и сам не начинает', s);
await c.wait(300);
const said = await c.ev(`__said.length`);
await click('[data-toon="next"]'); await click('[data-toon="next"]'); await c.wait(800);
ok(await c.ev(`document.querySelectorAll('.gt-dots .on').length === 3 && __said.length === ${said}`), 'шаг вперёд, без звука');
await c.shot('grammar-toon.png');
await click('[data-toon="back"]'); await click('[data-toon="say"]');
ok(await c.ev(`document.querySelectorAll('.gt-dots .on').length === 2`), 'шаг назад');
await click('[data-toon="play"]'); await c.wait(100);
ok(await c.ev(`document.querySelector('[data-toon="play"]').getAttribute('aria-label') === 'Пауза'`), 'пуск → пауза');
await click('[data-toon="play"]');
await click('#gmWatched');
ok(await step() === 'Карусель' && await c.ev(`document.querySelector('.gm-step span').textContent`) !== beforeWatch, 'после мультика — следующая фраза');
await click('.gm-more summary');
ok(await c.ev(`document.querySelector('.gm-more').open && /Verbzweitstellung/.test(document.querySelector('.gm-more').innerText)`), '«Подробнее» открывается по нажатию, термин там');
await c.shot('grammar-more.png');
errors.push(...c.errors());

console.log('4. Остальные темы целиком');
for (const id of ['a1-klammer', 'a1-trennbar', 'a1-artikel', 'a1-akkusativ', 'a1-komposita']) {
  await fresh('/grammar.html#t=' + id, { dm_theme: 'light' });
  await waitFor(`!!document.querySelector('.gm-rule')`);
  log = await runTopic(id, { mistakes: [1, 9, 13] });
  ok(!log.bad.length && log.returned.length >= 2 && await c.ev(`!!document.querySelector('.gm-final')`), `${id}: ${log.shown.length} фраз`, [log.bad.slice(0, 2), log.returned]);
  errors.push(...c.errors());
}

console.log('5. Размеры, оформление, языки');
const done = { t: { 'a1-verb2': { s: 6, d: 1 }, 'a1-komposita': { s: 6, d: 1 }, 'a1-akkusativ': { s: 6, d: 1 } }, p: {} };
for (const lang of ['ru', 'uk']) for (const width of [320, 390, 1280]) {
  const theme = (width === 390) === (lang === 'ru') ? 'dark' : 'light', bad = [];
  await size(width, width === 320 ? 640 : 844);
  const check = async name => {
    const r = await J(`({ fit: ${noScroll}, small: [...document.querySelectorAll('main button, main a, main summary, .app-tabbar a')].filter(e => { const q = e.getBoundingClientRect(); return q.width && (q.height < 43.5 || q.width < 43.5) && !e.closest('.gm-steps'); }).map(e => e.outerHTML.slice(0, 80)),
      cut: [...document.querySelectorAll('.app-tabbar .lt-tab span, .gt-chip, .gm-option, .gm-tab')].filter(e => e.scrollWidth > e.clientWidth + 1 && e.clientWidth).map(e => e.textContent),
      ru: ${lang === 'uk'} ? [...document.querySelectorAll('main *')].filter(e => !e.children.length && /[ыэъё]/i.test(e.textContent)).map(e => e.textContent.trim()).slice(0, 4) : [] })`);
    if (!r.fit || r.small.length || r.cut.length || r.ru.length) bad.push([name, r]);
    await c.shot(`grammar-${lang}-${width}-${name}.png`);
  };
  await fresh('/grammar.html', { dm_theme: theme, dm_lang: { lang, ts: Date.now() }, dm_grammar: done });
  const bar = await J(`(() => { const t = [...document.querySelectorAll('.app-tabbar .lt-tab')].map(e => e.getBoundingClientRect()), l = [...document.querySelectorAll('.app-tabbar .lt-tab span')].map(e => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); }); return { n: t.length, in: l[0].left >= 0 && l.at(-1).right <= innerWidth, gap: Math.min(...l.slice(1).map((r, i) => Math.round(r.left - l[i].right))) }; })()`);
  if (bar.n !== 5 || !bar.in || bar.gap < 3) bad.push(['подписи вкладок', bar]);
  await check('hub');
  await c.go(B + '/404.html', 50); await c.go(B + '/grammar.html#t=a1-komposita', 500); await waitFor(`!!document.querySelector('.gm-rule')`);
  await check('rule');
  await click('[data-step="3"]'); await click('[data-toon="next"]'); await click('[data-toon="next"]'); await c.wait(800); await check('toon');
  await click('[data-step="2"]');
  for (let i = 0; i < 25; i++) { await click('[data-option]'); await click('#gmNext'); if (await c.ev(`!!document.querySelector('.gm-cut')`)) break; }
  await check('cut');
  if (!await c.ev(`!!document.querySelector('.gm-cut')`)) bad.push(['до ножниц не дошли']);
  await c.go(B + '/404.html', 50); await c.go(B + '/grammar.html#warm', 500); await waitFor(`!!document.querySelector('.gm-step')`); await check('warm');
  ok(!bad.length, `${lang} ${width} ${theme}: ничего не вылезает, кнопки от 44px, подписи вкладок (зазор ${bar.gap}px)`, bad);
  errors.push(...c.errors());
}
await size(390);
await fresh('/grammar.html', { dm_lang: { lang: 'ar', ts: Date.now() } }); await c.wait(500);
s = await J(`({ cards: document.querySelectorAll('.gm-card').length, dir: document.documentElement.dir, text: document.body.innerText.slice(0, 200) })`);
ok(!s.cards && s.dir === 'rtl' && !/[А-Яа-я]/.test(s.text), 'ar: «скоро» вместо раздела', s);
await c.shot('grammar-ar.png');

console.log('6. legacy, меньше движения, Telegram');
await access(true);
await c.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await fresh('/grammar.html', { dm_theme: 'dark', dm_grammar: done });
ok(await c.ev(`!document.querySelector('.acc-locked') && document.querySelectorAll('.gm-card').length === 2`), 'legacy: без замков');
await click('.gm-card'); await waitFor(`!!document.querySelector('.gm-rule')`); await click('[data-step="3"]'); await click('[data-toon="next"]');
ok(await c.ev(`document.querySelectorAll('.gt-dots .on').length === 2 && document.querySelector('.gt-stage').getAnimations({ subtree: true }).length === 0`), 'меньше движения: кадр сменился без анимации');
await c.send('Emulation.setEmulatedMedia', { features: [] });
await c.ev(`(() => { window.__back = null; window.Telegram = { WebApp: { initData: 'x', isVersionAtLeast: () => true, BackButton: { onClick(f) { __back = f; }, show() { window.__shown = true; }, hide() {} } } }; document.dispatchEvent(new Event('dm:tg-ready')); __back(); })()`);
ok(await waitFor(`!gmHub.hidden && !location.hash`), 'кнопка «Назад» Telegram ведёт к списку');
errors.push(...c.errors());
ok(!errors.length, 'нет ошибок JS', errors);
c.close();
console.log(fail ? `FAIL: ${fail}` : 'OK');
process.exit(fail ? 1 : 0);
