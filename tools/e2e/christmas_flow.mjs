// E2E: рождественская шапка главной (js/home.js paintChristmas) и правки
// оформления: включается 24–26 декабря по Берлину и гаснет сама.
//   python -m http.server 8765   (из корня репо)
//   node --experimental-websocket tools/e2e/christmas_flow.mjs
import { start } from './cdp.mjs';

const B = process.env.BASE || 'http://127.0.0.1:8765';
const c = await start(9361);
let fail = 0;
const ok = (cond, msg, x) => { console.log((cond ? '  ok   ' : '  FAIL ') + msg + (cond || x === undefined ? '' : '  → ' + JSON.stringify(x))); if (!cond) fail++; };
const J = async expr => JSON.parse(await c.ev(`JSON.stringify(${expr})`));
const waitFor = async (expr, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await c.ev(expr)) return true; await c.wait(100); } return false; };

let script = null;
async function open({ now, width = 390, theme = 'dark', lang = 'ru', started = true }) {
  if (script) await c.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script });
  // часы страницы стоят на нужном моменте, хранилище — как у заданного пользователя
  const source = `(() => { const R = Date, T = R.parse('${now}');
    window.Date = class extends R { constructor(...a) { super(...(a.length ? a : [T])); } static now() { return T; } };
    try { localStorage.clear(); localStorage.setItem('dm_theme', '${theme}'); localStorage.setItem('dm_lang', JSON.stringify({ lang: '${lang}', ts: 1 }));
      localStorage.setItem('tg_welcomed', '1'); sessionStorage.setItem('dm_install_banner_hidden', '1');
      if (${started}) localStorage.setItem('dm_last_lesson', 'a1-05'); } catch (e) {} })()`;
  script = (await c.send('Page.addScriptToEvaluateOnNewDocument', { source })).result.identifier;
  await c.send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: true });
  await c.go('about:blank', 100);
  await c.go(B + '/index.html', 900);
  await waitFor(`document.querySelectorAll('.lesson-card[data-state]').length > 0`);
  await c.ev(`document.fonts.ready.then(() => 1)`);
  return J(`(() => {
    const q = id => document.getElementById(id), r = e => e.getBoundingClientRect();
    const vis = e => !!e && r(e).width > 0 && r(e).height > 0;
    const star = q('xmasStar'), note = q('xmasNote'), de = q('greetDe');
    const range = document.createRange(); range.selectNodeContents(de);
    const text = range.getBoundingClientRect(), s = r(star);
    return { star: vis(star), note: vis(note), de: de.textContent, day: q('xmasDay').textContent, noteText: note.innerText,
      href: note.getAttribute('href'), noteH: Math.round(r(note).height), lines: Math.round(text.height / parseFloat(getComputedStyle(de).lineHeight)),
      overlap: vis(star) && text.right > s.left && text.left < s.right && text.bottom > s.top && text.top < s.bottom,
      hscroll: document.documentElement.scrollWidth > innerWidth + 1,
      streak: q('streakNum').textContent, stat: q('statStreak').textContent };
  })()`);
}

console.log('1. Когда включается (время Берлина)');
for (const [now, day] of [['2026-12-23T22:59:00Z', ''], ['2026-12-23T23:01:00Z', 'Heiligabend'], ['2026-12-25T10:00:00Z', 'Erster Weihnachtstag'],
  ['2026-12-26T22:59:00Z', 'Zweiter Weihnachtstag'], ['2026-12-26T23:01:00Z', ''], ['2027-06-01T10:00:00Z', ''], ['2027-12-24T10:00:00Z', 'Heiligabend']]) {
  const s = await open({ now });
  ok(s.day === day && s.star === !!day && s.note === !!day && (s.de === 'Frohe Weihnachten!') === !!day, `${now}: ${day || 'обычная шапка'}`, s);
}

console.log('2. Новый пользователь: приветствие не теряется, серия — 0');
let s = await open({ now: '2026-12-24T10:00:00Z', started: false });
ok(s.de === 'Willkommen!' && s.star && s.note, `«${s.de}» и звезда`, s);
ok(s.streak === '0' && s.stat === '0', 'ещё ничего не пройдено — серия 0', s);

console.log('3. Вёрстка: языки, темы, ширины');
for (const lang of ['ru', 'uk', 'ar']) for (const theme of ['dark', 'light']) for (const width of [320, 390, 768]) {
  s = await open({ now: '2026-12-26T10:00:00Z', lang, theme, width });
  ok(s.star && s.note && !s.overlap && !s.hscroll && s.lines === 1 && s.noteH >= 44, `${lang} ${theme} ${width}px`, s);
  if (lang !== 'ru') ok(!/Праздники/.test(s.noteText), `${lang}: подпись переведена`, s.noteText);
  if (width !== 768) await c.shot(`xmas_${lang}_${theme}_${width}.png`);
}

console.log('4. Ссылка');
ok(s.href === 'holidays.html', 'ведёт в календарь, открытый всем');
await c.ev(`document.getElementById('xmasNote').click()`);
ok(await waitFor(`location.pathname.endsWith('/holidays.html') && document.querySelectorAll('.hd-days [data-holiday]').length > 0`), 'календарь открылся');

const errs = c.errors();
ok(errs.length === 0, 'нет ошибок JS', errs);
c.close();
console.log(fail ? `FAIL: ${fail}` : 'OK');
process.exit(fail ? 1 : 0);
