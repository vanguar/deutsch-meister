// Звук заранее (js/tts.js, «Звук заранее»): что и в каком порядке качается до нажатия.
// Запуск: python -m http.server 8765 --bind 127.0.0.1  →  node --experimental-websocket tools/e2e/voice_ahead_flow.mjs
import { start } from './cdp.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:8765/';
const b = await start(9364, ['--autoplay-policy=no-user-gesture-required', '--disable-audio-output']);
let fails = 0;
const check = (name, ok, extra) => { if (!ok) fails++; console.log((ok ? '  ok   ' : '  FAIL ') + name + (ok ? '' : '  → ' + JSON.stringify(extra))); };
const until = async (x, ms = 15000) => { for (const t = Date.now(); Date.now() - t < ms; await b.wait(50)) if (await b.ev(x)) return true; return false; };
await b.send('Network.enable');
await b.send('Network.setBypassServiceWorker', { bypass: true });
await b.send('Network.setCacheDisabled', { cacheDisabled: true });
await b.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.T=[];const st=AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start=function(...a){T.push(performance.now());return st.apply(this,a)};` });
const net = latency => b.send('Network.emulateNetworkConditions', { offline: false, latency, downloadThroughput: -1, uploadThroughput: -1 });
const asked = () => b.events.filter(e => e.method === 'Network.requestWillBeSent').map(e => e.params.request.url).filter(u => /\/data\/audio\/.*\.mp3/.test(u)).map(u => u.split('/').pop());
const settle = async () => { for (let n = -1; n !== asked().length;) { n = asked().length; await b.wait(900); } return asked(); };
const go = async (page, ready) => { await b.go('about:blank', 50); b.events.length = 0; await b.go(BASE + page, 300); const ok = await until(ready); await b.ev('Voice.ready()'); return ok; };
const file = el => `(e=>{const c=TTS.clips(e.dataset.speech,e.dataset.speechWho)[0];return c&&c.url.split('/').pop()})(${el})`;
const seen = sel => b.ev(`[...document.querySelectorAll('${sel}')].filter(e=>{const r=e.getBoundingClientRect();return r.height&&r.bottom>0&&r.top<innerHeight}).map(e=>${file('e')}).filter(Boolean)`);
// От нажатия до звука
const tap = async (el, limit) => { await b.ev(`TTS.stop();T.length=0;window.T0=performance.now();${el}.click()`); await until('T.length>0', limit || 6000); return b.ev('T.length?Math.round(T[0]-T0):null'); };

const VOCAB = '#vocabTableBody .lesson-speak';
check('урок открыт', await go('lessons/a1/lesson-05/index.html?lang=ru', `document.querySelectorAll('${VOCAB}').length>10`));
await b.ev(`document.querySelector('${VOCAB}').scrollIntoView({block:'start',behavior:'instant'})`);
let got = await settle(), now = await seen('.lesson-speak');
check('урок: звук всего, что на экране, уже скачан', now.length > 3 && now.every(f => got.includes(f)), [now.length, got.length]);
check('урок: качаем с запасом, но не весь урок', got.length > now.length && got.length <= 70, got.length);
check('урок: ничего не качаем дважды', new Set(got).size === got.length, got.length);
check('урок: сама собой озвучка не включилась', await b.ev('T.length===0'));
await net(1500);
let ms = await tap(`document.querySelectorAll('${VOCAB}')[2]`);
check(`урок: медленная сеть, слово звучит сразу (${ms} мс)`, ms !== null && ms < 400, ms);

// Нажатая кнопка задаёт порядок: сперва соседи снизу
await net(0);
b.events.length = 0;
await b.ev(`(()=>{const e=document.querySelectorAll('.phrase-card .lesson-speak')[4];e.scrollIntoView({block:'center',behavior:'instant'});e.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));e.click()})()`);
got = await settle();
const near = await b.ev(`[4,5,6].map(i=>${file(`document.querySelectorAll('.phrase-card .lesson-speak')[i]`)})`);
const at = near.map(f => got.indexOf(f));
check('нажали фразу: первой качается она, следом соседние', at[0] === 0 && at[1] > 0 && at[2] > at[1] && at[2] <= 5, at);
await b.ev('TTS.stop()');

check('словарь открыт', await go('index.html?lang=ru#dict', `document.querySelectorAll('.v-say').length>10`));
got = await settle(); now = await seen('.v-say');
check('словарь: слова на экране скачаны', now.length > 3 && now.every(f => got.includes(f)), [now.length, got.length]);

check('диалог открыт', await go('dialogs.html?lang=ru#d=a1-02', `document.querySelectorAll('.dlg-line').length>3`));
got = await settle();
const lines = await b.ev(`[...document.querySelectorAll('.dlg-say')].slice(0,4).map(e=>${file('e')})`);
check('диалог: первые реплики скачаны голосами героев', lines.every(f => f && got.includes(f)), lines);

check('книга открыта', await go('books.html?lang=ru', `!!document.querySelector('.lib-card [data-book-id]')`));
await b.ev(`document.querySelector('.lib-card [data-book-id]').click()`);
check('книга: глава показана', await until(`!!document.querySelector('.bs .bw')&&Reader.state.pages>0`));
await b.ev('Voice.ready()');
got = await settle();
check('книга: первое предложение страницы готово, лишнего нет', got.length >= 1 && got.length <= 3, got.length);
const spot = await b.ev(`(()=>{const r=document.querySelectorAll('.bs .bw')[3].getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
for (const type of ['mousePressed', 'mouseReleased']) await b.send('Input.dispatchMouseEvent', { type, ...spot, button: 'left', clickCount: 1 });
await until(`!!document.querySelector('[data-act="speak-word"]')`);
got = await settle();
check('книга: нажали слово — скачаны слово и предложение', await b.ev(`TTS.clips(document.querySelectorAll('.bs .bw')[3].textContent)[0]?.url.split('/').pop()`).then(f => got.includes(f)), got);
await net(1500);
ms = await tap(`document.querySelector('[data-act="speak-word"]')`);
check(`книга: 🔊 в подсказке звучит сразу (${ms} мс)`, ms !== null && ms < 400, ms);
await net(0);

// Экономия трафика
await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(navigator,'connection',{value:{saveData:true,effectiveType:'4g'}})` });
await go('lessons/a1/lesson-05/index.html?lang=ru', `document.querySelectorAll('${VOCAB}').length>10`);
got = await settle();
check('экономия трафика: не больше четырёх файлов', got.length <= 4, got.length);

// Нет сети — ни запросов по кругу, ни ошибок
await b.send('Network.setBlockedURLs', { urls: ['*data/audio/*.mp3*'] });
await go('lessons/a1/lesson-06/index.html?lang=ru', `document.querySelectorAll('${VOCAB}').length>10`);
got = await settle();
check('звук недоступен: не долбим сервер', got.length <= 6, got.length);
check('ошибок JS нет', !b.errors().length, b.errors());
b.close();
console.log(fails ? `ПРОВАЛЕНО: ${fails}` : 'PASS voice_ahead_flow');
process.exit(fails ? 1 : 0);
