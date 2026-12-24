// E2E: «Сцены» в разделе «Диалоги» (dialogs.html#l=sz). Нужны Chrome и сервер:
//   python -m http.server 8765   (из корня репо)
//   node --experimental-websocket tools/e2e/scenes_flow.mjs
// Проверяет: плитку «Сцены» с объяснением, список сцен (уровни, состав),
// каждую сцену (персонажи, цвета, значки уровня, вкладки), озвучку по
// персонажам, режим «Сыграть роль» (сборка из слов, выбор из трёх, ошибки,
// подсказка, результат и отметка в списке), «Вопросы», что у обычных
// диалогов вкладок нет, телефон 320/390 без горизонтальной прокрутки,
// uk и ar (RTL, без кириллицы), отсутствие ошибок JS.
// Озвучку подменяем заглушкой TTS.speak (звука в headless нет).
import { start } from './cdp.mjs';
import { readFileSync } from 'fs';

const B = 'http://127.0.0.1:8765';
const IDX = JSON.parse(readFileSync(new URL('../../data/dialogs/index.json', import.meta.url), 'utf8')).items;
const SCENES = IDX.filter(i => i.level === 'sz').sort((a, b) => a.n - b.n);
const c = await start();
let fail = 0;
const ok = (cond, msg) => { console.log((cond ? '  ok   ' : '  FAIL ') + msg); if (!cond) fail++; };

// Платный доступ (js/access.js) в проде запущен, а сцены — не A1, то есть
// под замком. Здесь проверяется сам раздел: сервер доступа подменяем
// ответом «пейвол не запущен» (замки проверяет tools/e2e/paywall_flow.mjs)
await c.send('Fetch.enable', { patterns: [{ urlPattern: '*deutsch-meister-puce.vercel.app/api/*' }] });
const apiTimer = setInterval(async () => {
  while (c.events.some(e => e.method === 'Fetch.requestPaused')) {
    const i = c.events.findIndex(e => e.method === 'Fetch.requestPaused');
    const ev = c.events.splice(i, 1)[0].params;
    const out = /\/api\/access/.test(ev.request.url) ? { ok: true, launched: false, launchTs: null, product: 'full_forever', products: [] } : { ok: true };
    await c.send('Fetch.fulfillRequest', { requestId: ev.requestId, responseCode: ev.request.method === 'OPTIONS' ? 204 : 200,
      responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' },
        { name: 'Access-Control-Allow-Headers', value: 'Content-Type' }],
      body: Buffer.from(ev.request.method === 'OPTIONS' ? '' : JSON.stringify(out)).toString('base64') }).catch(() => {});
  }
}, 30);

async function waitFor(expr, ms = 6000) {
  for (let t = 0; t < ms; t += 100) { if (await c.ev(expr)) return true; await c.wait(100); }
  return false;
}

const STUB = `(() => { window.__said = []; TTS.clips = () => []; TTS.speak = (text, o) => { o = o || {};
  window.__said.push({ text, voiceName: o.voiceName || null, detune: o.detune || 0 });
  window.__sayStart = setTimeout(() => o.onStart?.(), 30);
  window.__sayEnd = setTimeout(() => o.onEnd?.({ ok: true, reason: 'end' }), 90); };
  TTS.stop = () => { clearTimeout(window.__sayStart); clearTimeout(window.__sayEnd); }; return true; })()`;

let nav = 0;
const _go = c.go;
c.go = (url, ms) => _go(url.replace(/(\.html)(#|$)/, `$1?n=${++nav}$2`), ms);
const NO_HSCROLL = `document.documentElement.scrollWidth <= window.innerWidth + 1`;
const setLang = lang => c.ev(`localStorage.setItem('dm_lang', JSON.stringify({ lang: '${lang}', ts: Date.now() }))`);

// Решить текущее задание роли: верно или (wrong) сначала с ошибкой
const SOLVE = wrong => `(() => {
  const t = Scenes.role && Scenes.role.task; if (!t) return 'none';
  const want = Dialogs.dialog.lines[t.i].de;
  if (t.kind === 'choose') {
    const opts = () => [...document.querySelectorAll('#scnTask [data-opt]')];
    if (${wrong}) opts().find(b => b.textContent !== want).click();
    opts().find(b => b.textContent === want).click();
    return 'choose';
  }
  const words = ${wrong} && t.words.length > 1 ? [...t.words.slice(1), t.words[0]] : t.words;
  for (const w of words) [...document.querySelectorAll('#scnTask [data-place]')].find(b => b.textContent === w).click();
  document.querySelector('#scnTask [data-scn-check]').click();
  if (${wrong} && Scenes.role.task === t) {
    for (const w of t.words.slice(t.placed.length)) [...document.querySelectorAll('#scnTask [data-place]')].find(b => b.textContent === w).click();
    document.querySelector('#scnTask [data-scn-check]').click();
  }
  return 'build';
})()`;

async function playRole(key, wrongAt = -1) {
  await c.ev(`document.querySelector('[data-scn-mode="role"]').click()`);
  await waitFor(`document.querySelectorAll('#scnPane [data-role]').length > 0`);
  await c.ev(`document.querySelector('#scnPane [data-role="${key}"]').click()`);
  const kinds = [];
  for (let n = 0; n < 40; n++) {
    if (!await waitFor(`!!(Scenes.role && Scenes.role.task) || !!document.querySelector('#scnTask .scn-result')`, 15000)) break;
    if (await c.ev(`!!document.querySelector('#scnTask .scn-result')`)) break;
    kinds.push(await c.ev(SOLVE(kinds.length === wrongAt)));
    await c.wait(50);
  }
  return kinds;
}

await c.go(B + '/dialogs.html', 800);
await c.ev(`localStorage.clear(); localStorage.setItem('dm_theme', 'dark')`);
await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });

// ── Плитка «Сцены» ──
await c.go(B + '/dialogs.html', 1500);
ok(await waitFor(`!!document.querySelector('.scn-tile')`), 'плитка «Сцены» есть');
const tile = JSON.parse(await c.ev(`JSON.stringify((() => { const t = document.querySelector('.scn-tile'), g = t.parentElement;
  return { about: t.querySelector('.scn-tile-about').textContent, feats: t.querySelectorAll('.scn-tile-feats li').length,
    n: t.querySelector('.news-tile-count b').textContent, text: t.querySelector('.news-tile-text').textContent,
    wide: t.getBoundingClientRect().width >= g.getBoundingClientRect().width - 2, last: g.lastElementChild === t }; })())`));
ok(tile.about.length > 60 && /официально/.test(tile.about), 'плитка объясняет, что внутри: ' + tile.about.slice(0, 60) + '…');
ok(tile.feats === 3, 'на плитке три режима: читать, роль, вопросы');
ok(/A1/.test(tile.text) && /B2/.test(tile.text), 'подзаголовок про уровни A1–B2');
ok(tile.n === String(SCENES.length), `счётчик сцен: ${tile.n}`);
ok(tile.wide && tile.last, 'плитка — последней и во всю ширину');
ok(await c.ev(NO_HSCROLL), 'уровни со сценами: нет горизонтальной прокрутки');
await c.shot('scn_hub_390.png');

// ── Список сцен ──
await c.ev(`document.querySelector('.scn-tile').click()`);
ok(await waitFor(`location.hash === '#l=sz' && document.querySelectorAll('.dlg-item.scn-item').length === ${SCENES.length}`), `список из ${SCENES.length} сцен (#l=sz)`);
const list = JSON.parse(await c.ev(`JSON.stringify({ intro: !document.getElementById('dlgLevelIntro').hidden,
  badge: document.getElementById('dlgLevelBadge').textContent, title: document.getElementById('dlgLevelTitle').textContent,
  items: [...document.querySelectorAll('.scn-item')].map(a => ({ id: a.dataset.dialog, lv: a.querySelectorAll('.scn-lv').length,
    meta: a.querySelector('.dlg-item-meta').textContent })) })`));
ok(list.intro && list.title === 'Сцены', 'вводный текст и заголовок «Сцены»');
ok(list.items.map(i => i.id).join(',') === SCENES.map(s => s.id).join(','), 'порядок сцен');
ok(list.items.every(i => i.lv >= 2 && /Участников/.test(i.meta)), 'у каждой сцены значки уровней и число участников');
await c.shot('scn_list_390.png');
// у обычного уровня вводной про сцены нет
await c.go(B + '/dialogs.html#l=a1', 1200);
ok(await waitFor(`document.querySelectorAll('.dlg-item').length === 10 && document.getElementById('dlgLevelIntro').hidden`), 'у A1 вводной про сцены нет');

// ── Каждая сцена ──
for (const s of SCENES) {
  await c.go(`${B}/dialogs.html#d=${s.id}`, 1200);
  ok(await waitFor(`Dialogs.dialog && Dialogs.dialog.id === '${s.id}' && document.querySelectorAll('#dlgLines .scn-line').length > 0`), `${s.id}: открыта`);
  const d = JSON.parse(await c.ev(`JSON.stringify({
    lines: document.querySelectorAll('#dlgLines .scn-line').length, want: Dialogs.dialog.lines.length,
    cast: document.querySelectorAll('#scnCast .scn-cast-item').length, sp: Object.keys(Dialogs.dialog.speakers).length,
    tabs: !document.getElementById('scnTabs').hidden, chip: document.getElementById('dlgLevelChip').textContent,
    ava: [...document.querySelectorAll('#dlgLines .scn-line')].every(l => l.querySelector('.scn-ava') && l.querySelector('.scn-lv')),
    colors: new Set([...document.querySelectorAll('#scnCast .scn-ava')].map(a => getComputedStyle(a).backgroundColor)).size,
    roles: [...document.querySelectorAll('#scnCast .scn-cast-role')].every(r => r.textContent.trim().length > 2),
    counter: document.getElementById('dlgCounter').textContent, hs: ${NO_HSCROLL} })`));
  ok(d.lines === d.want && d.lines >= 16, `${s.id}: реплик ${d.lines}`);
  ok(d.cast === d.sp && d.cast >= 3 && d.roles, `${s.id}: персонажей ${d.cast}, у каждого роль`);
  ok(d.colors === d.cast, `${s.id}: у каждого персонажа свой цвет`);
  ok(d.ava, `${s.id}: у реплик аватар и значок уровня`);
  ok(d.tabs && /–/.test(d.chip), `${s.id}: вкладки режимов, уровень ${d.chip}`);
  ok(d.counter === `${s.n} / ${SCENES.length}`, `${s.id}: счётчик ${d.counter}`);
  ok(d.hs, `${s.id}: нет горизонтальной прокрутки`);
  if (s.n === 1) await c.shot(`scn_${s.id}_read.png`);
}
// у обычного диалога вкладок и состава нет
await c.go(`${B}/dialogs.html#d=a1-01`, 1200);
await waitFor(`Dialogs.dialog && document.querySelectorAll('.dlg-line').length > 0`);
ok(await c.ev(`document.getElementById('scnTabs').hidden && document.getElementById('scnCast').hidden && !document.querySelector('.scn-line') && !document.getElementById('dlgControls').hidden`),
  'обычный диалог: без вкладок, состава и цветов сцен');

// ── Озвучка по персонажам ──
const first = SCENES[0].id;
await c.go(`${B}/dialogs.html#d=${first}`, 1200);
await waitFor(`Dialogs.dialog && document.querySelectorAll('.scn-line').length > 0`);
await c.ev(STUB);
await c.ev(`document.getElementById('dlgPlay').click()`);
ok(await waitFor(`Dialogs.playing === null && window.__said.length === Dialogs.dialog.lines.length`, 20000), 'сцена звучит целиком');
const plan = JSON.parse(await c.ev(`JSON.stringify(Dialogs.voicePlan())`));
const sp = JSON.parse(await c.ev(`JSON.stringify(Object.keys(Dialogs.dialog.speakers))`));
ok(sp.every(k => plan[k]), `план голоса у каждого персонажа (${plan.mode}: ${JSON.stringify(plan)})`);
ok(await c.ev(`window.__said.map(s => s.text).join('|') === Dialogs.dialog.lines.map(l => l.de).join('|')`), 'реплики по порядку');
ok(await c.ev(`window.__said.every((s, i) => { const p = Dialogs.voicePlan()[Dialogs.dialog.lines[i].s]; return (p.voiceName || null) === s.voiceName && (p.detune || 0) === s.detune; })`),
  'у реплики — параметры голоса её персонажа');
ok((await c.ev(`document.getElementById('dlgVoiceNote').textContent`)).includes('персонаж'), 'подпись о голосах — про персонажей');

// ── Роль: A1 (сборка из слов), без ошибок ──
const sz1 = JSON.parse(readFileSync(new URL(`../../data/dialogs/${first}.json`, import.meta.url), 'utf8'));
const a1Key = Object.keys(sz1.speakers).find(k => sz1.speakers[k].lv === 'a1');
const b2Key = Object.keys(sz1.speakers).find(k => sz1.speakers[k].lv === 'b2');
await c.ev(`document.querySelector('[data-scn-mode="role"]').click()`);
ok(await waitFor(`document.querySelectorAll('#scnPane [data-role]').length === ${sp.length}`), 'роль: выбор из всех персонажей');
ok(await c.ev(`document.getElementById('dlgLines').hidden && document.getElementById('dlgControls').hidden && !document.getElementById('scnPane').hidden`),
  'роль: обычные реплики и кнопки скрыты');
await c.shot('scn_role_pick.png');
await c.ev(`document.querySelector('[data-scn-mode="read"]').click()`);
const kinds = await playRole(a1Key);
const mine = sz1.lines.filter(l => l.s === a1Key).length;
ok(kinds.length === mine, `роль ${sz1.speakers[a1Key].name}: заданий ${kinds.length} из ${mine}`);
ok(kinds.every(k => k === 'build'), 'A1: все реплики собираются из слов');
ok(await waitFor(`!!document.querySelector('#scnTask .scn-result')`), 'роль доиграна до результата');
ok(await c.ev(`document.querySelectorAll('#scnChat .scn-line').length === Dialogs.dialog.lines.length`), 'в чате все реплики сцены');
ok(await c.ev(`[...document.querySelectorAll('#scnChat .scn-line')].every(l => l.classList.contains('is-mine') === (l.dataset.who === '${a1Key}'))`), 'свои реплики — справа (is-mine)');
ok(await c.ev(`/${mine} из ${mine}/.test(document.querySelector('#scnTask .scn-result').textContent)`), `результат ${mine} из ${mine}`);
ok(await c.ev(`JSON.parse(localStorage.getItem('dm_scn_done'))['${first}'].roles['${a1Key}'] === '${mine} / ${mine}'`), 'результат сохранён');
ok(await c.ev(`document.getElementById('scnProgress').textContent === '${mine} / ${mine}'`), 'счётчик реплик роли');
await c.shot('scn_role_done.png');

// ── Роль: B2 (выбор из трёх), с ошибкой ──
await c.ev(`document.querySelector('#scnTask [data-scn-repick]').click()`);
await c.ev(`document.querySelector('[data-scn-mode="read"]').click()`);
const kindsB2 = await playRole(b2Key, 0);
const mineB2 = sz1.lines.filter(l => l.s === b2Key).length;
ok(kindsB2.length === mineB2 && kindsB2.includes('choose'), `роль ${sz1.speakers[b2Key].name}: длинные реплики — выбор из трёх (${kindsB2.join(',')})`);
ok(await c.ev(`new RegExp('${mineB2 - 1} из ${mineB2}').test(document.querySelector('#scnTask .scn-result').textContent)`), 'ошибка учтена в результате');

// ── Сборка: неверный порядок, подсказка, сброс ──
await c.ev(`document.querySelector('#scnTask [data-scn-repick]').click()`);
await c.ev(`document.querySelector('#scnPane [data-role="${a1Key}"]').click()`);
await waitFor(`!!(Scenes.role && Scenes.role.task && Scenes.role.task.kind === 'build')`, 15000);
const bad = await c.ev(`(() => { const t = Scenes.role.task; if (t.words.length < 3) return 'short';
  const order = [t.words[0], ...t.words.slice(1).reverse()];
  for (const w of order) [...document.querySelectorAll('#scnTask [data-place]')].find(b => b.textContent === w).click();
  document.querySelector('#scnTask [data-scn-check]').click();
  return Scenes.role.task === t && t.placed.length >= 1 && t.placed.length < t.words.length && t.placed[0].w === t.words[0] ? 'kept' : 'bad'; })()`);
ok(bad === 'kept' || bad === 'short', `неверный порядок: задание не закрыто, верное начало оставлено (${bad})`);
const hinted = await c.ev(`(() => { const t = Scenes.role.task; const n = t.placed.length;
  document.querySelector('#scnTask [data-scn-hint]').click(); return t.placed.length === n + 1 && t.placed[n].w === t.words[n]; })()`);
ok(hinted, 'подсказка ставит следующее верное слово');
ok(await c.ev(`(() => { document.querySelector('#scnTask [data-scn-reset]').click(); return Scenes.role.task.placed.length === 0 &&
  document.querySelector('#scnTask [data-scn-check]').disabled; })()`), '«Сбросить» очищает ответ, «Проверить» неактивна');
await c.shot('scn_role_task.png');
// смена режима посреди роли — озвучка и очередь останавливаются
await c.ev(`document.querySelector('[data-scn-mode="read"]').click()`);
await c.wait(300);
ok(await c.ev(`Dialogs.playing === null && !document.getElementById('dlgLines').hidden && document.getElementById('scnPane').innerHTML === ''`), 'переход в «Читать» останавливает роль');

// ── Вопросы ──
await c.ev(`document.querySelector('[data-scn-mode="quiz"]').click()`);
ok(await waitFor(`document.querySelectorAll('#scnPane .scn-q').length === ${sz1.quiz.length}`), `вопросов ${sz1.quiz.length}`);
ok(await c.ev(`[...document.querySelectorAll('.scn-q-tr')].every(e => e.hidden)`), 'перевод вопроса скрыт');
await c.ev(`document.querySelector('[data-qtr="0"]').click()`);
ok(await c.ev(`!document.querySelector('.scn-q[data-q="0"] .scn-q-tr').hidden`), '🌐 открывает перевод вопроса');
await c.ev(`(() => { const q = Dialogs.dialog.quiz; q.forEach((x, n) => { const want = n === 1 ? x.options[1] : x.options[0];
  [...document.querySelectorAll('.scn-q[data-q="' + n + '"] [data-ans]')].find(b => b.textContent === want).click(); }); })()`);
const qr = JSON.parse(await c.ev(`JSON.stringify({ right: document.querySelectorAll('.scn-q.is-right').length, wrong: document.querySelectorAll('.scn-q.is-wrong').length,
  shown: document.querySelectorAll('.scn-option.is-right').length, res: (document.querySelector('#scnPane .scn-result') || {}).textContent || '' })`));
ok(qr.right === sz1.quiz.length - 1 && qr.wrong === 1, `ответы отмечены: верно ${qr.right}, неверно ${qr.wrong}`);
ok(qr.shown === sz1.quiz.length, 'у каждого вопроса показан правильный ответ');
ok(new RegExp(`${sz1.quiz.length - 1} из ${sz1.quiz.length}`).test(qr.res), 'итог: ' + qr.res.trim().replace(/\s+/g, ' '));
await c.shot('scn_quiz.png');
await c.ev(`document.querySelector('[data-scn-quiz-again]').click()`);
ok(await c.ev(`document.querySelectorAll('.scn-q.is-right, .scn-q.is-wrong').length === 0`), '«Ещё раз» сбрасывает ответы');

// отметки в списке
await c.go(`${B}/dialogs.html#l=sz`, 1200);
await waitFor(`document.querySelectorAll('.scn-item').length > 0`);
ok(await c.ev(`/Ролей сыграно/.test(document.querySelector('.scn-item[data-dialog="${first}"]').textContent) && /Вопросы/.test(document.querySelector('.scn-item[data-dialog="${first}"]').textContent)`), 'в списке отметки: роли и вопросы');

// ── Соседние сцены и уход ──
await c.go(`${B}/dialogs.html#d=${first}`, 1200);
await waitFor(`Dialogs.dialog && Dialogs.dialog.id === '${first}'`);
await c.ev(`document.querySelector('[data-scn-mode="role"]').click()`);
await c.ev(`document.getElementById('dlgNext').click()`);
ok(await waitFor(`Dialogs.dialog && Dialogs.dialog.id === '${SCENES[1].id}' && Scenes.mode === 'read' && !document.getElementById('dlgLines').hidden`), 'следующая сцена открывается в режиме «Читать»');
await c.ev(`Dialogs.up()`);
ok(await waitFor(`location.hash === '#l=sz'`), '«вверх» со сцены — к списку сцен');

// ── Узкий экран: роль и вопросы ──
await c.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 1, mobile: true });
await c.go(`${B}/dialogs.html#d=${SCENES[3].id}`, 1200);
await waitFor(`Dialogs.dialog && document.querySelectorAll('.scn-line').length > 0`);
ok(await c.ev(NO_HSCROLL), '320px: сцена без горизонтальной прокрутки');
await c.ev(STUB);
await c.ev(`document.querySelector('[data-scn-mode="role"]').click()`);
await c.ev(`document.querySelector('#scnPane [data-role="C"]').click()`);
await waitFor(`!!(Scenes.role && Scenes.role.task)`, 15000);
ok(await c.ev(NO_HSCROLL), '320px: задание роли без горизонтальной прокрутки');
await c.shot('scn_role_320.png');
await c.ev(`document.querySelector('[data-scn-mode="quiz"]').click()`);
ok(await c.ev(NO_HSCROLL), '320px: вопросы без горизонтальной прокрутки');
await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });

// ── Светлая тема ──
await c.ev(`localStorage.setItem('dm_theme', 'light')`);
await c.go(`${B}/dialogs.html#d=${first}`, 1200);
await waitFor(`document.querySelectorAll('.scn-line').length > 0`);
await c.shot('scn_light.png');
await c.ev(`localStorage.setItem('dm_theme', 'dark')`);

// ── Украинский ──
const visibleText = re => `(() => { const w = document.createTreeWalker(document.body, 4); const out = []; let n;
  while ((n = w.nextNode())) { if (${re}.test(n.nodeValue) && n.parentElement.offsetParent !== null) out.push(n.nodeValue.trim()); } return out.slice(0, 6); })()`;
await setLang('uk');
await c.go(`${B}/dialogs.html`, 1500);
await waitFor(`!!document.querySelector('.scn-tile')`);
ok(/Сцени/.test(await c.ev(`document.querySelector('.scn-tile').textContent`)), 'uk: плитка «Сцени»');
ok(!(await c.ev(visibleText('/[ЫыЭэЪъЁё]/'))).length, 'uk: на уровнях нет русских букв');
await c.go(`${B}/dialogs.html#d=${first}`, 1500);
await waitFor(`Dialogs.dialog && document.querySelectorAll('.scn-line').length > 0`);
const ukData = JSON.parse(await c.ev(`fetch('i18n/uk/dialogs/${first}.json').then(r => r.text())`));
ok(await c.ev(`[...document.querySelectorAll('#dlgLines .dlg-tr')].map(e => e.textContent).join('|')`) === ukData.lines.map(l => l.tr).join('|'), 'uk: переводы реплик украинские');
ok(await c.ev(`document.querySelector('#scnCast .scn-cast-role').textContent`) === ukData.speakers.A.role, 'uk: роли персонажей по-украински');
await c.ev(`document.querySelector('[data-scn-mode="quiz"]').click()`);
await c.ev(`document.querySelectorAll('[data-qtr]').forEach(b => b.click())`);
ok(!(await c.ev(visibleText('/[ЫыЭэЪъЁё]/'))).length, 'uk: в вопросах нет русских букв');
await c.ev(`document.querySelector('[data-scn-mode="role"]').click()`);
ok(!(await c.ev(visibleText('/[ЫыЭэЪъЁё]/'))).length, 'uk: в выборе роли нет русских букв');
await c.shot('scn_uk_role.png');

// ── Арабский ──
await setLang('ar');
await c.go(`${B}/dialogs.html`, 1500);
await waitFor(`!!document.querySelector('.scn-tile')`);
ok(!(await c.ev(visibleText('/[А-Яа-яЁёІіЇїЄєҐґ]/'))).length, 'ar: на уровнях нет кириллицы');
await c.shot('scn_ar_hub.png');
await c.go(`${B}/dialogs.html#d=${first}`, 1500);
await waitFor(`Dialogs.dialog && document.querySelectorAll('.scn-line').length > 0`);
ok(await c.ev(`document.documentElement.dir === 'rtl' && [...document.querySelectorAll('.dlg-de')].every(e => getComputedStyle(e).direction === 'ltr')`), 'ar: RTL, немецкий — LTR');
ok(!(await c.ev(visibleText('/[А-Яа-яЁёІіЇїЄєҐґ]/'))).length, 'ar: в сцене нет кириллицы');
await c.ev(STUB);
await c.ev(`document.querySelector('[data-scn-mode="role"]').click()`);
await c.ev(`document.querySelector('#scnPane [data-role="${a1Key}"]').click()`);
await waitFor(`!!(Scenes.role && Scenes.role.task)`, 15000);
const arRole = await c.ev(visibleText('/[А-Яа-яЁёІіЇїЄєҐґ]/'));
ok(!arRole.length, 'ar: в задании роли нет кириллицы' + (arRole.length ? ' — ' + arRole.join(' | ') : ''));
ok(await c.ev(NO_HSCROLL), 'ar: нет горизонтальной прокрутки');
await c.shot('scn_ar_role.png');
await c.ev(`document.querySelector('[data-scn-mode="quiz"]').click()`);
await c.ev(`document.querySelectorAll('[data-qtr]').forEach(b => b.click())`);
ok(!(await c.ev(visibleText('/[А-Яа-яЁёІіЇїЄєҐґ]/'))).length, 'ar: в вопросах нет кириллицы');

await setLang('ru');
const errs = c.errors();
ok(!errs.length, 'ошибок JS в консоли нет' + (errs.length ? ': ' + errs.join(' | ').slice(0, 300) : ''));
clearInterval(apiTimer);
c.close();
console.log(fail ? `\nПРОВАЛЕНО: ${fail}` : '\nВсе проверки пройдены');
process.exit(fail ? 1 : 0);
