// E2E: раздел «Грамматика» (grammar.html).
//   node tools/e2e/serve.mjs   (127.0.0.1:8765)
//   node --experimental-websocket tools/e2e/grammar_flow.mjs
// Тема целиком, счёт фраз, ошибка и возврат узора, подсказка, разминка, «Назад»,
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
  window.fetch = (u, o) => (/\\/api\\/access$/.test(String(u && u.url || u)) ? new Promise(r => setTimeout(r, localStorage.e2e_slow ? 1200 : 0)).then(() => new Response(JSON.stringify({ ok: true, launched: true, legacy: ${legacy}, products: [] }), { headers: { 'Content-Type': 'application/json' } })) : real(u, o));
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
// Палец, а не программный click: нажатие должно попасть в сам элемент
const touchable = sel => c.ev(`[...document.querySelectorAll(${JSON.stringify(sel)})].filter(e => { const r = e.getBoundingClientRect(); return r.height && r.top >= 0 && r.bottom <= innerHeight; }).every(e => { const r = e.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return at && e.contains(at); })`);
async function tap(sel) {
  const p = await J(`(r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 }))(document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect())`);
  for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, ...p, button: 'left', clickCount: 1 });
  await c.wait(80);
}
const noScroll = `document.documentElement.scrollWidth <= innerWidth + 1`;

// Какая фраза на экране: по переводу или вопросу
const all = {};
const facts = ids => ids.forEach(id => { const t = topic(id); ['repeat', 'carousel', 'mix', 'solo', 'extra'].forEach(p => t[p].forEach(x => { (all[x.ru || x.de] ??= []).push(x); })); });
async function current() {
  const s = await J(`({ prompt: document.querySelector('.gm-prompt')?.textContent, de: document.querySelector('.gm-body .gm-de')?.textContent || '', where: document.querySelector('.gm-where').innerText.replace(/\\s+/g, ' '), bar: Number(document.querySelector('.gm-progress').getAttribute('aria-valuenow')),
    chips: [...document.querySelectorAll('[data-chip]')].map(b => b.textContent), options: [...document.querySelectorAll('[data-option]')].map(b => b.textContent), cut: !!document.querySelector('.gm-cut') })`);
  const list = [...all[s.prompt] || [], ...all[s.de] || []];
  const x = list.find(x => (x.k === 'b' ? [...x.c.map(c => c[0]), ...(x.x || [])].sort().join() === s.chips.slice().sort().join() : x.k === 'c' ? s.cut : x.o.slice().sort().join() === s.options.slice().sort().join()));
  if (!x) throw new Error('не узнал задание ' + JSON.stringify(s));
  const no = /Фраза (\d+) из (\d+)/.exec(s.where);
  return { x, ret: /Повторяем после ошибки/.test(s.where), n: no && +no[1], of: no && +no[2], bar: s.bar, step: /Шаг (\d) из 6/.exec(s.where)?.[1] };
}
async function answer(x, right = true) {
  if (x.k === 'b') {
    const words = x.c.map(w => w[0]), v = x.c.findIndex(w => w[1] === 'v');
    // неверно: глагол не на своём месте
    const order = right ? words : v < 0 ? [words.at(-1), ...words.slice(0, -1)] : v === 0 ? [words[1], words[0], ...words.slice(2)] : [words[v], ...words.filter((_, i) => i !== v)];
    for (const w of order) await c.ev(`[...document.querySelectorAll('[data-chip]')].find(b => b.textContent === ${JSON.stringify(w)}).click()`);
  } else if (x.k === 'c') {
    for (const i of right ? x.cut : [x.cut[0] ? 0 : x.w.length - 2]) await click(`[data-cut="${i}"]`);
    await click('#gmCheck');
  } else await c.ev(`[...document.querySelectorAll('[data-option]')].find(b => b.textContent === ${JSON.stringify(right ? x.o[0] : x.o[1])}).click()`);
  return J(`({ v: document.querySelector('.gm-foot').className, text: document.querySelector('.gm-verdict')?.textContent, why: document.querySelector('.gm-why')?.textContent, said: __said.at(-1), watch: !!document.querySelector('#gmWatch'), next: (r => r.top >= 0 && r.bottom <= innerHeight)(document.querySelector('#gmNext').getBoundingClientRect()) })`);
}
// Счёт в одном шаге: «из N» не меняется, номера идут подряд, последним — N из N
function counted(list, plan) {
  const nums = list.filter(q => !q.ret);
  return nums.every((q, i) => q.n === i + 1 && q.of === plan) && nums.length === plan && !list.at(-1).ret && list.every((q, i) => !i || q.bar >= list[i - 1].bar);
}
async function runTopic(id, mistakes = []) {
  const t = topic(id), log = { shown: [], bad: [], returned: [], wrong: [], count: true };
  await waitFor(`document.querySelector('#gmRun h2')?.textContent === ${JSON.stringify(t.title)}`);
  await click('[data-go]');
  for (let i = 0; i < 3; i++) await click('#gmSaid');
  for (const [no, part] of [['3', 'carousel'], ['5', 'mix'], ['6', 'solo']]) {
    const list = [];
    while (await c.ev(`!!document.querySelector('.gm-prompt') && document.querySelector('.gm-where').innerText.includes('Шаг ${no} из 6')`) && list.length < 40) {
      const q = await current(), wrong = !q.ret && mistakes.includes(log.shown.length), s = await answer(q.x, !wrong);
      if (/is-wrong/.test(s.v) !== wrong || !/is-(right|wrong)/.test(s.v) || s.said !== q.x.de || !s.next || (wrong && !s.why)) log.bad.push([no, q.x.de, wrong, s]);
      list.push(q); log.shown.push(q.x.de);
      if (wrong) log.wrong.push(q.x.p);
      if (q.ret) log.returned.push(q.x.p);
      await click('#gmNext');
    }
    if (!counted(list, t[part].length)) { log.count = false; log.bad.push(['счёт', no, list.map(q => [q.n, q.of, q.ret, q.bar])]); }
    if (no === '3') { log.toon = await c.ev(`!!document.querySelector('.gt-stage')`); await click('[data-go]'); }
  }
  return log;
}
async function warm(mistakes) {
  const list = [], bad = [];
  while (await c.ev(`!document.querySelector('.gm-final')`) && list.length < 30) {
    const q = await current(), wrong = mistakes.includes(list.length), r = await answer(q.x, !wrong);
    if (/is-wrong/.test(r.v) !== wrong) bad.push([q.x.de, r]);
    list.push(q); await click('#gmNext');
  }
  return { de: list.map(q => q.x.de), bad, returned: list.filter(q => q.ret).length, count: counted(list, 12) };
}

const IDS = JSON.parse(fs.readFileSync(new URL('../../data/grammar/index.json', import.meta.url), 'utf8')).items.map(i => i.id);
const of = l => IDS.filter(i => i.startsWith(l)).length;
facts(IDS);
await access(false);
await size(390);
console.log('1. Новый пользователь: вкладка → первая тема целиком');
await fresh('/index.html', { dm_theme: 'light' });
await c.ev(`document.querySelector('.tabbar a[href="grammar.html"]').click()`);
ok(await waitFor(`location.pathname.endsWith('/grammar.html') && document.querySelectorAll('.gm-card').length > 0`), 'вкладка «Грамматика» открывает раздел');
let s = await J(`({ hero: document.querySelector('.gm-hero').innerText, y: document.querySelector('.gm-hero .gm-act').getBoundingClientRect().bottom, heroes: document.querySelectorAll('.gm-hero').length, now: document.querySelectorAll('.is-now').length, cards: document.querySelectorAll('.gm-card').length, second: document.querySelectorAll('.gm-second').length, locked: document.querySelectorAll('.acc-locked').length })`);
ok(/Начните отсюда/.test(s.hero) && /Начать/.test(s.hero) && s.y < 500 && s.heroes === 1 && s.now === 1 && s.cards === of('a1') && !s.second && !s.locked, 'список: одна большая кнопка, темы уровня A1', s);
const seen = [];
for (const l of ['a1', 'a2', 'b1', 'b2']) {
  await c.ev(`document.querySelector('[data-level="${l}"]').scrollIntoView({ block: 'center' })`); await tap(`[data-level="${l}"]`); await c.wait(200);
  s = await J(`({ on: [...document.querySelectorAll('[data-level][aria-pressed="true"]')].map(b => b.dataset.level).join(), ids: [...document.querySelectorAll('.gm-card')].map(a => a.getAttribute('href').slice(3)), locked: document.querySelectorAll('.gm-list .acc-locked').length, go: document.querySelector('[data-level-go]')?.dataset.levelGo || '', count: gmCount.innerText, row: new Set([...document.querySelectorAll('[data-level]')].map(b => Math.round(b.getBoundingClientRect().top))).size })`);
  ok(s.on === l && s.row === 1 && s.ids.length === of(l) && s.ids.every(i => i.startsWith(l)) && s.locked === (l === 'a1' ? 0 : of(l)) && (of(l) ? s.count.includes('0 из ' + of(l)) : /готовятся/.test(s.count)), `вкладка ${l.toUpperCase()}: только её темы (${s.ids.length})`, s);
  seen.push(...s.ids); await c.shot('g2-level-' + l + '.png');
}
ok(seen.join() === IDS.join(), 'на вкладках вместе все темы, по порядку');
await click('[data-level="a1"]'); await click('[data-level-go]');
ok(await c.ev(`document.querySelector('[data-level="a2"]').getAttribute('aria-pressed') === 'true' && (r => r.top >= 0 && r.bottom <= innerHeight)(gmLevels.getBoundingClientRect())`), 'в конце уровня — кнопка к следующему, вкладки снова на виду');
await c.ev(`scrollTo(0, 0)`);
await c.wait(300); await c.shot('g2-hub.png');
await tap('.gm-hero'); await waitFor(`!!document.querySelector('.gm-rule')`);
const oneMain = `[...document.querySelectorAll('#gmRun .btn-primary')].filter(e => e.getClientRects().length).length === 1 && (r => r.bottom <= innerHeight && r.bottom > innerHeight - 60)(document.querySelector('#gmRun .btn-primary').getBoundingClientRect())`;
s = await J(`({ hash: location.hash, bar: document.querySelector('.app-tabbar').getClientRects().length, more: document.querySelector('.gm-more').open, main: ${oneMain} })`);
ok(s.hash === '#t=a1-verb2' && !s.bar && !s.more && s.main, 'экран 1: одна главная кнопка внизу', s);
await c.shot('g2-rule.png');
await tap('[data-go]'); await c.wait(100); await c.shot('g2-repeat.png');
ok(await c.ev(oneMain), 'экран 2: та же кнопка на том же месте');
for (let i = 0; i < 3; i++) await tap('#gmSaid');
const first = await current();
let glow = [];
for (let i = 0; i < first.x.c.length; i++) { glow.push(await c.ev(`document.querySelectorAll('.is-next').length === 1 && document.querySelector('.is-next').textContent`)); if (!i) await c.shot('g2-first.png'); await tap('.is-next'); }
ok(glow.join() === first.x.c.map(w => w[0]).join() && await c.ev(`/Верно/.test(document.querySelector('.gm-verdict').textContent)`), 'самая первая фраза: нужное слово светится', glow);
await click('#gmNext');
ok(await c.ev(`!document.querySelector('.is-next')`), 'вторая фраза — уже без подсветки');
await fresh('/grammar.html#t=a1-verb2', { dm_theme: 'light' });
let log = await runTopic('a1-verb2', [2, 11, 17]);
ok(log.count, 'счёт: «из 12» не меняется, номера подряд, последняя фраза — 12 из 12', log.bad.filter(b => b[0] === 'счёт'));
ok(!log.bad.length && log.toon, `все ${log.shown.length} фраз: ответ принят, ошибка объяснена, звучит правильное`, log.bad.slice(0, 3));
ok(log.returned.join() === log.wrong.slice(0, log.returned.length).join() && log.returned.length >= 2, 'ошибки вернулись другими словами, ошибка в конце шага — в следующем', log);
ok(new Set(log.shown).size === log.shown.length, 'ни одной повторной фразы');
s = await J(`({ end: document.querySelector('.gm-final')?.innerText, g: JSON.parse(localStorage.dm_grammar), review: localStorage.dm_review || null, main: ${oneMain} })`);
ok(/19 из 22/.test(s.end) && s.g.t['a1-verb2'].s === 6 && Object.keys(s.g.p).length === 5 && !s.review, 'итог: верно с первого раза, узоры записаны', s);
await c.wait(600); await c.shot('g2-end.png');

console.log('2. Список после темы, разминка');
await click('.gm-foot a[href="#"]');
await waitFor(`!gmHub.hidden`);
s = await J(`({ hero: document.querySelector('.gm-hero').innerText, second: document.querySelector('.gm-second').innerText, done: document.querySelectorAll('.is-done').length, count: gmCount.innerText })`);
ok(/Следующая тема/.test(s.hero) && /Разминка/.test(s.second) && s.done === 1 && s.count.includes('1 из ' + of('a1')), 'сверху следующая тема, рядом разминка', s);
await c.wait(300); await c.shot('g2-hub-one.png');
await click('.gm-second'); await waitFor(`!!document.querySelector('.gm-prompt')`);
const w1 = await warm([1, 11]);
ok(!w1.bad.length && w1.count && w1.returned === 1 && new Set(w1.de).size === w1.de.length, 'разминка: 12 фраз, счёт ровный, ошибка вернулась внутри, финиш на 12 из 12', w1);
await c.go(B + '/404.html', 50); await c.go(B + '/grammar.html#warm', 500); await waitFor(`!!document.querySelector('.gm-prompt')`);
const w2 = await warm([]);
const news = w2.de.filter(x => !w1.de.includes(x)).length;
ok(w2.de.length === 12 && news >= 8, `вторая разминка — другие фразы (новых ${news})`, w2);
s = await J(`({ d: Object.values(JSON.parse(localStorage.dm_grammar).p).map(p => p.d), tomorrow: Review.addDays(Review.today(), 1) })`);
ok(s.d.every(d => d === s.tomorrow), 'две разминки за день срок не отодвигают', s);
await c.ev(`(() => { const g = JSON.parse(localStorage.dm_grammar); for (const k in g.p) g.p[k].d = '2026-01-01'; localStorage.dm_grammar = JSON.stringify(g); })()`);
await c.go(B + '/404.html', 50); await c.go(B + '/grammar.html', 500); await waitFor(`!!document.querySelector('.gm-hero')`);
ok(await c.ev(`/Пора повторить/.test(document.querySelector('.gm-hero').innerText) && /Следующая тема/.test(document.querySelector('.gm-second').innerText)`), 'подошёл срок — сверху разминка');
await c.shot('g2-hub-due.png');
await fresh('/grammar.html', { dm_theme: 'light', dm_grammar: { t: Object.fromEntries(IDS.filter(i => i.startsWith('a1')).slice(0, -1).map(i => [i, { s: 6, d: 1 }])), p: {} } });
await click('[data-level="b1"]'); await click('.gm-hero'); await waitFor(`!!document.querySelector('.gm-prompt, .gm-rule')`); await click('#gmExit'); await waitFor(`!gmHub.hidden`);
ok(await c.ev(`document.querySelector('[data-level="a1"]').classList.contains('on') && document.querySelectorAll('.gm-list .is-done').length === ${of('a1') - 1}`), 'из темы возвращает на её уровень');
errors.push(...c.errors());

console.log('3. Подсказка, правило, мультик, «Назад»');
await fresh('/grammar.html', { dm_theme: 'dark', dm_grammar: { t: { 'a1-endungen': { s: 6, d: 1 }, 'a1-verb2': { s: 2, d: 0 } }, p: {} } });
ok(await c.ev(`/Продолжить/.test(document.querySelector('.gm-hero').innerText)`), 'начатую тему предлагает продолжить');
await click('.gm-hero'); await waitFor(`!!document.querySelector('.gm-prompt')`);
ok(await c.ev(`document.querySelector('.gm-where').innerText.includes('Шаг 3 из 6') && /Здесь появится фраза/.test(document.querySelector('.gm-line').innerText)`), 'с третьего шага, пустая строка подписана');
await c.shot('g2-task.png');
const chips = async words => { for (const w of words) await c.ev(`[...document.querySelectorAll('[data-chip]')].find(b => b.textContent === ${JSON.stringify(w)}).click()`); return c.ev(`document.querySelector('.gm-verdict')?.textContent`); };
await chips(['Tee']); await click('[data-unchip="0"]');
ok(await c.ev(`document.querySelectorAll('[data-chip]').length === 4`), 'плашку можно вернуть');
ok(await chips(['ich', 'trinke', 'heute', 'Tee']) === 'Тоже верно! А по узору так:', 'Ich trinke heute Tee — тоже верно');
await click('#gmNext');
ok(await c.ev(`[...document.querySelectorAll('.gm-prompt mark')].map(e => e.textContent).join() === 'Завтра' && /Heute trinke ich Tee/.test(document.querySelector('.gm-prev').textContent)`), 'карусель: видно, какой кусок сменился');
await chips(['Tee']); await click('#gmHint');
s = await J(`({ next: document.querySelector('.is-next')?.textContent, picked: document.querySelectorAll('.is-in').length, tip: document.querySelector('.gm-tip').innerText, ask: !!document.querySelector('#gmHint') })`);
ok(s.next === 'morgen' && !s.picked && /глагол/.test(s.tip) && !s.ask, '«Подсказать»: лишнее убрано, нужное слово светится, правило рядом', s);
await c.shot('g2-hint.png');
await chips(['morgen', 'trinke', 'ich', 'Tee']); await click('#gmNext');
await tap('#gmRule'); await c.wait(800);
s = await J(`({ open: !gmSheet.hidden, rule: gmSheet.querySelector('.gm-rule').textContent, toon: !!gmSheet.querySelector('.gt-stage'), labels: [...gmSheet.querySelectorAll('.gt-btn')].map(b => b.innerText.trim()), inert: gmRun.inert, y: gmSheetClose.getBoundingClientRect().bottom <= innerHeight })`);
ok(s.open && /второй/.test(s.rule) && s.toon && s.labels.length === 4 && s.labels.every(Boolean) && s.inert && s.y, '«Правило» открывается поверх, кнопки мультика подписаны', s);
await c.shot('g2-sheet.png');
await click('#gmSheet .gm-more summary');
ok(await c.ev(`/Verbzweitstellung/.test(gmSheet.innerText) && gmSheet.querySelectorAll('.gm-links a').length === 3`), '«Подробнее» и ссылки на уроки — там же');
const said = await c.ev(`__said.length`);
await c.wait(2800);
ok(await c.ev(`gmSheet.querySelectorAll('.gt-dots .on').length > 1 && __said.length === ${said}`), 'мультик идёт сам, без звука');
await click('[data-toon="play"]');
ok(await c.ev(`document.querySelector('[data-toon="play"]').innerText.trim() === 'Пуск'`), 'пауза');
for (let i = 0; i < 6; i++) await c.ev(`(b => b.disabled || b.click())(document.querySelector('[data-toon="next"]'))`);
ok(await c.ev(`document.querySelector('[data-toon="play"]').innerText.trim() === 'Ещё раз'`), 'в конце — «Ещё раз»');
await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
ok(await c.ev(`gmSheet.hidden && !gmRun.inert && document.querySelector('.gm-where').innerText.includes('Фраза 3 из 12')`), 'закрыли — та же фраза на месте');
for (let i = 0; i < 3; i++) { const { x } = await current(); s = await answer(x, false); if (!i) await c.shot('g2-wrong.png'); if (i < 2) await click('#gmNext'); }
ok(s.watch, 'после трёх ошибок подряд предложен мультик');
await click('#gmWatch'); ok(await c.ev(`!gmSheet.hidden`), 'мультик открылся поверх'); await click('#gmSheetClose');
await click('#gmNext');
await c.ev(`history.back()`);
ok(await waitFor(`!gmHub.hidden && !location.hash`), '«Назад» — к списку');
await click('.gm-hero'); await waitFor(`!gmRun.hidden`); await click('#gmExit');
ok(await waitFor(`!gmHub.hidden && !location.hash`), 'крестик — тоже к списку');
errors.push(...c.errors());

console.log('4. Остальные темы целиком');
await fresh('/grammar.html#t=a2-perfekt', { dm_theme: 'light' });
ok(await waitFor(`!!document.querySelector('.dm-modal, .dm-card')`) && !await c.ev(`!!document.querySelector('.gm-rule')`), 'тема A2 без доступа: окно с предложением, а не занятие');
await fresh('/grammar.html#t=a2-perfekt', { e2e_slow: '1' });
ok(!await c.ev(`!!document.querySelector('.gm-rule')`) && await waitFor(`!!document.querySelector('.dm-modal, .dm-card')`) && !await c.ev(`!!document.querySelector('.gm-rule')`), 'права пришли с опозданием: закрытая тема не мелькнула');
await fresh('/grammar.html#t=a1-artikel', { e2e_slow: '1' });
ok(await waitFor(`!!document.querySelector('.gm-rule')`), 'права с опозданием: бесплатная тема открылась сама');
await c.shot('g3-paywall.png');
errors.push(...c.errors());
await access(true);
for (const id of IDS.slice(1)) {
  await fresh('/grammar.html#t=' + id, { dm_theme: 'light', dm_grammar: { t: { 'a1-verb2': { s: 6, d: 1 } }, p: {} } });
  log = await runTopic(id, [1, 9, 15]);
  ok(!log.bad.length && log.count && log.returned.length >= 2 && await c.ev(`!!document.querySelector('.gm-final')`), `${id}: ${log.shown.length} фраз, счёт ровный`, [log.bad.slice(0, 2), log.returned]);
  errors.push(...c.errors());
}

console.log('5. Размеры, оформление, языки');
const some = { t: { 'a1-verb2': { s: 6, d: 1 }, 'a1-komposita': { s: 6, d: 1 }, 'a1-plural': { s: 6, d: 1 } }, p: {} };
// по-арабски немецкий текст не перевёрнут: конец строки правее начала
const flipped = `(() => { const bad = [], w = document.createTreeWalker(document.querySelector('main'), 4); let n;
  while ((n = w.nextNode())) { const t = n.nodeValue, s = t.trim(); if (s.length < 2 || /[\u0600-\u06ff]/.test(s) || !/[A-Za-zÄÖÜäöüß]/.test(s) || !n.parentElement.getClientRects().length) continue;
    const at = i => { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1); return r.getBoundingClientRect(); }, a = at(t.indexOf(s[0])), b = at(t.lastIndexOf(s[s.length - 1]));
    if (a.width && b.width && Math.abs(a.top - b.top) <= 4 && b.left < a.left) bad.push(s.slice(0, 30)); }
  return bad.slice(0, 4); })()`;
for (const lang of (process.env.LANGS || 'ru,uk,ar').split(',')) for (const width of [320, 390, 1280]) {
  const theme = (width === 390) === (lang !== 'uk') ? 'dark' : 'light', bad = [];
  await size(width, width === 320 ? 568 : 844);
  const check = async name => {
    await waitFor(`!document.getAnimations().some(a => a.effect.target?.closest?.('.gt-stage'))`, 1500);
    const r = await J(`({ fit: ${noScroll}, small: [...document.querySelectorAll('main button, main a, main summary, .app-tabbar a')].filter(e => { const q = e.getBoundingClientRect(); return q.width && (q.height < 43.5 || q.width < 43.5); }).map(e => e.outerHTML.slice(0, 80)),
      cut: [...document.querySelectorAll('.app-tabbar .lt-tab span, .gt-chip, .gt-btn, .gm-option, .gm-act, .gm-chip, .gm-rule-btn, .gm-go')].filter(e => e.clientWidth && e.scrollWidth > e.clientWidth + 1).map(e => e.textContent),
      font: Math.min(...[...document.querySelectorAll('main *')].filter(e => !e.children.length && e.textContent.trim() && e.getClientRects().length && !e.closest('.acc-lock')).map(e => parseFloat(getComputedStyle(e).fontSize))),
      turned: ${lang === 'ar'} ? ${flipped} : [], ru: ${lang !== 'ru'} ? [...document.querySelectorAll('main *')].filter(e => !e.children.length && ${lang === 'ar' ? '/[а-яёіїєґ]/i' : '/[ыэъё]/i'}.test(e.textContent)).map(e => e.textContent.trim()).slice(0, 4) : [] })`);
    r.touch = /sheet|toon/.test(name) ? await touchable('#gmSheetClose') : await touchable('.gm-hero, .gm-levels button, .gm-option:not(:disabled), .gm-chip:not(.is-gone), .gm-foot button, .gm-foot a, .gm-bar button, .gm-cut button');
    if (!r.touch || !r.fit || r.small.length || r.cut.length || r.ru.length || r.turned.length || r.font < 13) bad.push([name, r]);
    await c.shot(`g2-${lang}-${width}-${name}.png`);
  };
  const goHash = async (h, ready) => { await c.go(B + '/404.html', 50); await c.go(B + '/grammar.html' + h, 500); await waitFor(ready); };
  await fresh('/grammar.html', { dm_theme: theme, dm_lang: { lang, ts: Date.now() }, dm_grammar: some });
  await check('hub');
  await goHash('#t=a1-komposita', `!!document.querySelector('.gm-rule')`); await check('rule');
  await click('[data-go]'); await check('repeat');
  for (let i = 0; i < 3; i++) await click('#gmSaid');
  await check('options');
  await click('.gm-option'); await check('answer');
  await click('#gmRule'); await c.wait(500); await check('sheet'); await click('#gmSheetClose');
  for (let i = 0; i < 25 && !await c.ev(`!!document.querySelector('.gm-cut')`); i++) { await click('#gmNext'); if (!await c.ev(`!!document.querySelector('.gm-cut')`)) await click('[data-option]'); }
  await check('cut');
  await goHash('#t=a1-klammer', `!!document.querySelector('.gm-rule')`);
  await click('[data-go]'); for (let i = 0; i < 3; i++) await click('#gmSaid');
  await check('chips');
  await goHash('#t=a1-bitte', `!!document.querySelector('.gm-rule')`); await check('rule2');
  for (const id of IDS.filter(i => !i.startsWith('a1-'))) {
    await goHash('#t=' + id, `!!document.querySelector('.gm-rule')`); await c.ev(`document.querySelector('.gm-more summary').click()`); await check(id);
    await click('[data-go]'); for (let i = 0; i < 3; i++) await click('#gmSaid'); await check(id + '-task');
    await click('#gmRule'); await c.wait(300);
    for (let i = 0; i < 6; i++) { await check(id + '-toon' + i); await c.ev(`(b => b.disabled || b.click())(document.querySelector('[data-toon="next"]'))`); await c.wait(120); }
  }
  ok(!bad.length, `${lang} ${width} ${theme}: ничего не вылезает, нажимать удобно, читать легко`, bad);
  errors.push(...c.errors());
}
await size(390);
await fresh('/index.html', { dm_lang: { lang: 'ar', ts: Date.now() } }); await c.wait(500);
await c.ev(`document.querySelector('.tabbar a[href="grammar.html"]').click()`);
await waitFor(`location.pathname.endsWith('/grammar.html') && document.querySelectorAll('.gm-card').length > 0`);
s = await J(`({ cards: document.querySelectorAll('.gm-card').length, dir: document.documentElement.dir, soon: document.querySelectorAll('.ar-soon, .ar-trial').length })`);
ok(s.cards === of('a1') && s.dir === 'rtl' && !s.soon, 'ar: вкладка открыта, темы на месте', s);

console.log('6. legacy, меньше движения, Telegram');
await access(true);
await c.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await fresh('/grammar.html', { dm_theme: 'dark', dm_grammar: { t: { 'a1-verb2': { s: 3, d: 0 } }, p: {} } });
ok(await c.ev(`!document.querySelector('.acc-locked')`), 'legacy: без замков');
await click('.gm-hero'); await waitFor(`!!document.querySelector('.gt-stage')`); await c.wait(3000);
ok(await c.ev(`document.querySelectorAll('.gt-dots .on').length === 1`), 'меньше движения: мультик сам не идёт');
await click('[data-toon="next"]');
ok(await c.ev(`document.querySelectorAll('.gt-dots .on').length === 2 && document.querySelector('.gt-stage').getAnimations({ subtree: true }).length === 0`), 'кадр сменился без анимации');
await c.send('Emulation.setEmulatedMedia', { features: [] });
await c.ev(`(() => { window.__back = null; window.Telegram = { WebApp: { initData: 'x', isVersionAtLeast: () => true, BackButton: { onClick(f) { __back = f; }, show() {}, hide() {} } } }; document.dispatchEvent(new Event('dm:tg-ready')); gmRule.click(); __back(); })()`);
ok(await c.ev(`gmSheet.hidden && !gmRun.hidden`), 'Telegram «Назад»: сначала закрывает «Правило»');
await c.ev(`__back()`);
ok(await waitFor(`!gmHub.hidden && !location.hash`), 'потом ведёт к списку');
errors.push(...c.errors());
ok(!errors.length, 'нет ошибок JS', errors);
c.close();
console.log(fail ? `FAIL: ${fail}` : 'OK');
process.exit(fail ? 1 : 0);
