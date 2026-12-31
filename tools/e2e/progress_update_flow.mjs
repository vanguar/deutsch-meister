// Обновление приложения не стирает прогресс: заполненное хранилище, сброс
// воркера и кешей (как при выходе новой версии), обход всех страниц.
//   python -m http.server 8765   (из корня репо)
//   node --experimental-websocket tools/e2e/progress_update_flow.mjs
import { createRequire } from 'node:module';
import { start } from './cdp.mjs';

const { seed } = createRequire(import.meta.url)('../test_storage.js');
const B = process.env.BASE || 'http://127.0.0.1:8765';
const c = await start(9365);
let fail = 0;
const ok = (cond, msg, x) => { console.log((cond ? '  ok   ' : '  FAIL ') + msg + (cond || x === undefined ? '' : '  → ' + JSON.stringify(x))); if (!cond) fail++; };
const J = async expr => JSON.parse(await c.ev(`JSON.stringify(${expr})`));
const waitFor = async (expr, ms = 10000) => { for (let t = 0; t < ms; t += 100) { if (await c.ev(expr)) return true; await c.wait(100); } return false; };
const LESSON = '/lessons/a1/lesson-05/index.html';
const update = () => c.ev(`navigator.serviceWorker.getRegistrations().then(l => Promise.all(l.map(r => r.unregister()))).then(() => caches.keys()).then(k => Promise.all(k.map(x => caches.delete(x)))).then(() => 1)`);
await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });

await c.go(B + '/404.html', 500);
await c.ev(`(o => { localStorage.clear(); for (const k in o) localStorage.setItem(k, o[k]); localStorage.setItem('tg_welcomed', '1'); })(${JSON.stringify(seed)})`);

console.log('1. Всё накопленное');
for (const page of ['index', 'books', 'news', 'dialogs', 'fahrschule', 'laender', 'lid', 'review', 'holidays', 'history', 'grammar']) { await c.go(`${B}/${page}.html`, 1200); await update(); }
const now = await J(`({ ...localStorage })`);
const lost = Object.keys(seed).filter(k => !(k in now));
ok(!lost.length, 'ни один ключ не пропал', lost);
const p = JSON.parse(now.dm_progress), was = JSON.parse(seed.dm_progress);
ok(p.xp >= was.xp && was.completedLessons.every(l => p.completedLessons.includes(l)) && was.activeDays.every(d => p.activeDays.includes(d)), 'опыт, уроки и дни на месте', p);
ok(Object.keys(seed).filter(k => k !== 'dm_progress').every(k => JSON.stringify(now[k]) === JSON.stringify(seed[k])), 'остальное не изменилось', Object.keys(seed).filter(k => now[k] !== seed[k]));

console.log('2. Начатый урок');
const state = `({ pairs: document.querySelectorAll('.match-item.matched').length / 2, blank: document.querySelector('.blank-input').value,
  choice: document.querySelectorAll('.mc-question[data-answered]').length, dict: document.querySelector('.dictation-input').value })`;
const ready = `document.querySelectorAll('#matchLeft .match-item').length > 0 && document.querySelectorAll('.dictation-input').length > 0`;
const pair = n => c.ev(`[...document.querySelectorAll('#matchLeft .match-item:not(.matched)')].slice(0, ${n}).forEach(e => { e.click(); document.querySelector('#matchRight [data-pair-id="' + e.dataset.pairId + '"]').click(); })`);
await c.go(B + LESSON, 800); await waitFor(ready);
await pair(2);
await c.ev(`(() => { const put = (s, v) => { const i = document.querySelector(s); i.value = v; i.dispatchEvent(new Event('input')); }; put('.blank-input', 'Mon'); put('.dictation-input', 'Mo'); document.querySelector('.mc-option').click(); })()`);
const made = await J(state);
await update(); await c.go(B + LESSON, 800); await waitFor(ready);
const kept = await J(state);
ok(made.pairs === 2 && JSON.stringify(kept) === JSON.stringify(made), 'пары, пропуски, ответы и диктант на месте', { made, kept });
const xp = await c.ev('Progress.getXP()');
await pair(99); await c.wait(500);
ok(await c.ev(`Progress.getCompletionStatus().done.includes('match')`), 'после возврата пары можно дособрать, секция сдана');
const xp2 = await c.ev('Progress.getXP()');
await c.go(B + LESSON, 800); await waitFor(ready); await c.wait(300);
ok(xp2 > xp && await c.ev('Progress.getXP()') === xp2, 'опыт за пары не начисляется дважды', [xp, xp2]);
ok(await c.ev(`document.querySelectorAll('.match-item:not(.matched)').length === 0 && !!document.querySelector('#matchResult .exercise-retry')`), 'собранные пары видны, есть «Повторить упражнения»');
const errs = c.errors(); ok(!errs.length, 'нет ошибок JS', errs);
c.close();
console.log(fail ? `FAIL: ${fail}` : 'OK');
process.exit(fail ? 1 : 0);
