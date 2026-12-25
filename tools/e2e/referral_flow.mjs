// E2E: приглашение друга на главной (js/referral.js). Сервер — localhost:8765.
//   node --experimental-websocket tools/e2e/referral_flow.mjs
import { start } from './cdp.mjs';
const B = process.env.BASE || 'http://127.0.0.1:8765';
const c = await start(9387);
let fail = 0;
const ok = (cond, msg, x) => { console.log((cond ? '  ok   ' : '  FAIL ') + msg + (cond || x === undefined ? '' : '  → ' + JSON.stringify(x))); if (!cond) fail++; };
const J = async expr => JSON.parse(await c.ev(`JSON.stringify(${expr})`));
// ответ сервера прав — свой: цена нужна для примера, боевой сервер не трогаем
await c.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
  const real = window.fetch;
  window.fetch = (url, opts) => (/\\/api\\/access$/.test(String(url && url.url || url))
    ? Promise.resolve(new Response('{"ok":true,"launched":true,"legacy":false,"products":[],"product":"full_forever","price":150,"prices":{"earlyBird":150,"regular":250}}', { headers: { 'Content-Type': 'application/json' } }))
    : real(url, opts));
})()` });

const shots = [['ru', 'dark', 390, 844], ['uk', 'light', 390, 844], ['ar', 'dark', 390, 844], ['ru', 'light', 320, 568]];
for (const [lang, theme, width, height] of shots) {
  const tag = `${lang}-${theme}-${width}`;
  console.log(tag);
  await c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
  await c.go(B + '/404.html', 300);
  await c.ev(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem('dm_lang', JSON.stringify({ lang: '${lang}', ts: Date.now() })); localStorage.setItem('dm_theme', '${theme}')`);
  await c.go(B + '/index.html', 1500);
  // программа выключена в js/referral.js — строки не видно; дальше включаем сами
  const active = /const ACTIVE = true/.test(await (await fetch(B + '/js/referral.js')).text());
  ok(await c.ev(`(referralBtn.offsetHeight > 0) === ${active}`), 'видимость строки = ACTIVE');
  await c.ev(`Referral.init(true); referralBtn.scrollIntoView({ block: 'center', behavior: 'instant' })`); await c.wait(600);
  let s = await J(`({ h: referralBtn.offsetHeight, over: document.documentElement.scrollWidth - innerWidth, title: referralBtn.querySelector('.ref-title').textContent, clip: [...referralBtn.querySelectorAll('span')].some(e => e.scrollWidth > e.clientWidth + 1) })`);
  ok(s.h >= 44 && s.over <= 1 && !s.clip, 'строка целиком, без прокрутки вбок', s);
  ok((lang === 'ru') === /Приведите/.test(s.title), 'строка переведена', s);
  await c.shot(`ref-row-${tag}.png`);
  await c.ev(`referralBtn.click()`); await c.wait(700);
  s = await J(`(() => { const k = document.querySelector('#dmModal .dm-card'), r = k.getBoundingClientRect(); return { text: k.innerText, steps: k.querySelectorAll('.ref-steps li').length, marker: getComputedStyle(k.querySelector('.ref-steps li')).listStyleType, top: r.top, bottom: innerHeight - r.bottom, over: k.scrollWidth - k.clientWidth, scroll: k.scrollHeight - k.clientHeight }; })()`);
  ok(s.steps === 3 && s.marker === 'decimal' && s.top >= 0 && s.bottom >= 0 && s.over <= 1, 'окно на экране', s);
  ok(/150 ⭐/.test(s.text) && /30 ⭐/.test(s.text), 'пример: 150 ⭐ → 30 ⭐', s.text);
  ok(lang === 'ru' || !/Приведите|Друг впервые|Вступите|Получить мою|Бонус приходит|При цене/.test(s.text), 'окно переведено', s.text);
  await c.shot(`ref-modal-${tag}.png`);
  const url = await c.ev(`(() => { let u; window.open = x => { u = x; }; document.querySelector('#dmModal .dm-btn').click(); return u; })()`);
  ok(url === 'https://t.me/GermanMorningBot?profile', 'кнопка ведёт в профиль бота', url);
  await c.ev(`document.querySelector('#dmModal .dm-close').click()`); await c.wait(400);
  ok(await c.ev(`!document.getElementById('dmModal')`), 'окно закрывается');
  ok(!c.errors().length, 'без ошибок JS', c.errors());
}
c.close();
console.log(fail ? `FAIL: ${fail}` : 'PASS referral_flow');
process.exit(fail ? 1 : 0);
