// Озвучка на медленной сети: голос устройства через 3 с, потом сразу, а с хорошей сетью — снова записи.
// Запуск: python -m http.server 8765 --bind 127.0.0.1  →  node --experimental-websocket tools/e2e/slow_voice_flow.mjs
import { start } from './cdp.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:8765/';
const b = await start(9356, ['--autoplay-policy=no-user-gesture-required', '--disable-audio-output']);
let fails = 0;
const check = (name, ok, extra) => { if (!ok) fails++; console.log((ok ? '  ok   ' : '  FAIL ') + name + (ok ? '' : '  → ' + JSON.stringify(extra))); };
const until = async (x, ms = 12000) => { for (const t = Date.now(); Date.now() - t < ms; await b.wait(40)) if (await b.ev(x)) return true; return false; };
await b.send('Network.enable');
await b.send('Network.setBypassServiceWorker', { bypass: true });   // замедление страницы на его запросы не действует
// Немецкий голос устройства: говорит 60 мс и записывает, что и когда сказал
await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.LOG=[];
  const st=AudioBufferSourceNode.prototype.start;AudioBufferSourceNode.prototype.start=function(...a){LOG.push(['mp3',performance.now()]);return st.apply(this,a)};
  Object.defineProperty(speechSynthesis,'getVoices',{value:()=>[{name:'Deutsch',lang:'de-DE',localService:true}]});
  window.SpeechSynthesisUtterance=function(t){this.text=t};
  Object.defineProperty(speechSynthesis,'speak',{value:u=>{LOG.push(['device',performance.now(),u.text]);setTimeout(()=>{u.onstart&&u.onstart();u.onend&&u.onend()},60)}});` });
const net = latency => b.send('Network.emulateNetworkConditions', { offline: false, latency, downloadThroughput: -1, uploadThroughput: -1 });
const google = () => b.events.filter(e => e.method === 'Network.requestWillBeSent' && /api\/tts|translate_tts/.test(e.params.request.url)).length;
const open = async (page, ready) => { await net(0); await b.go(`${BASE}${page}`, 300); const ok = await until(ready); await b.ev('Voice.ready()'); await b.ev('LOG.length=0'); b.events.length = 0; return ok; };
// Нажать фразу и дождаться начала: чем и через сколько прозвучала
const say = async i => {
  await b.ev(`TTS.stop();LOG.length=0;window.T0=performance.now();document.querySelectorAll('.phrase-card .lesson-speak')[${i}].click()`);
  await until('LOG.length>0');
  return b.ev('LOG.length?{who:LOG[0][0],ms:Math.round(LOG[0][1]-T0),n:LOG.length}:null');
};

check('урок открыт', await open('lessons/a1/lesson-03/index.html?lang=ru', `document.querySelectorAll('.phrase-card .lesson-speak').length>5`));
let r = await say(0);
check('хорошая сеть: запись', r && r.who === 'mp3' && r.ms < 1500, r);
await net(6000);
r = await say(1);
check('медленная сеть: голос устройства примерно через 3 с', r && r.who === 'device' && r.ms > 2800 && r.ms < 3800, r);
r = await say(2);
check('вторая фраза — тоже', r && r.who === 'device' && r.ms < 3800, r);
r = await say(3);
check('третья — без ожидания', r && r.who === 'device' && r.ms < 900, r);
check('через Google по плохой сети не ходили', google() === 0, google());
await b.wait(6500);
r = await say(3);
check('запись докачалась и играет', r && r.who === 'mp3' && r.ms < 900, r);
await net(0);
await say(4); await b.wait(500);
r = await say(5);
check('сеть ожила: снова записи', r && r.who === 'mp3', r);

// Книга: очередь идёт дальше, голос меняется без остановки
check('книга открыта', await open('books.html?lang=ru#book=bremer', `typeof Reader!=='undefined'&&!!Reader.state.chapter&&Reader.state.pages>0`));
await net(6000);
await b.ev(`document.querySelector('#rdSpeakBtn').click()`);
check('книга на медленной сети читается дальше', await until('LOG.length>=3', 40000), await b.ev('LOG'));
await net(0);
await b.ev('ReaderSpeak.stop()');

// Telegram: голоса устройства там нет, запись дожидаемся
await b.send('Network.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36 Telegram-Android/11.2' });
// Последняя фраза другого урока: заранее её не скачали
await open('lessons/a1/lesson-09/index.html?lang=ru', `document.querySelectorAll('.phrase-card .lesson-speak').length>5`);
await net(5000);
r = await say(await b.ev(`document.querySelectorAll('.phrase-card .lesson-speak').length-1`));
check('Telegram: ждёт запись, а не молчит', r && r.who === 'mp3' && r.ms > 4500, r);
check('ошибок JS нет', !b.errors().length, b.errors());
b.close();
console.log(fails ? `ПРОВАЛЕНО: ${fails}` : 'PASS slow_voice_flow');
process.exit(fails ? 1 : 0);
