// Готовая озвучка книги: страница листается за звуком, выбор голоса, офлайн.
// Запуск: python -m http.server 8765  →  node --experimental-websocket tools/e2e/reader_audio_flow.mjs
import { start } from './cdp.mjs';
const BASE = process.env.BASE || 'http://localhost:8765/';
const b = await start(9347);
let fails = 0;
const check = (name, ok, extra) => { if (!ok) fails++; console.log((ok ? '  ok   ' : '  FAIL ') + name + (ok ? '' : '  → ' + JSON.stringify(extra))); };
const until = async (x, ms = 15000) => { for (const t = Date.now(); Date.now() - t < ms; await b.wait(60)) if (await b.ev(x)) return true; return false; };
// Жмём, только когда кнопку ничто не закрывает: шторка уезжает не мгновенно
const tap = async sel => {
  await until(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})()`, 3000);
  const p = await b.ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  for (const type of ['mousePressed', 'mouseReleased']) await b.send('Input.dispatchMouseEvent', { type, ...p, button: 'left', clickCount: 1 });
};
const spy = `addEventListener('DOMContentLoaded',()=>{window.L=[];const p=TTS.playClip,s=TTS.speak;
  TTS.playClip=(u,o)=>{L.push({u});return p(u,{...o,onProgress:t=>{L[L.length-1].t=t;o.onProgress&&o.onProgress(t)}})};
  TTS.speak=(t,o)=>{L.push({say:t});return s(t,o)}})`;
await b.send('Network.enable');
await b.send('Page.addScriptToEvaluateOnNewDocument', { source: spy });
const open = async (id, lang = 'ru') => { await b.go(`${BASE}books.html?lang=${lang}&x=${Date.now()}#book=${id}`, 300); return until(`typeof Reader!=='undefined'&&!!Reader.state.chapter&&Reader.state.pages>0`); };
const size = (width, height) => b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });

await size(360, 640);
check('книга открылась', await open('bremer'));

// Слов на странице столько же, сколько времён, в обоих видах текста
const counts = `(()=>{const bad=[];for(const bs of document.querySelectorAll('.bs')){const s=Reader.state.chapter.paragraphs[bs.dataset.p].s[bs.dataset.s];const c=ReaderAudio.clips(s.de)[0];if(!c||c.times.length!==bs.querySelectorAll('.bw').length)bad.push(s.de)}return bad})()`;
check('у каждого слова главы есть время', !(await b.ev(counts)).length, await b.ev(counts));
await b.ev(`Reader.toggleInterlinear()`);
check('и в подстрочнике', !(await b.ev(counts)).length, await b.ev(counts));
await b.ev(`Reader.toggleInterlinear()`);

// Предложение, разорванное страницей: один файл, лист ровно к первому слову новой страницы
await size(320, 440); await b.wait(500);
const split = await b.ev(`(()=>{for(let p=0;p<Reader.state.pages;p++){const f=Reader.sentencesFrom(p)[0];if(!f)continue;const parts=Reader.sentenceParts(f.el);if(parts.length>1&&parts[0].page===p)return{p,n:parts.length}}return null})()`);
check('есть разорванное предложение', !!split, split);
await b.ev(`Reader.goTo(${split.p},{animate:false})`); await b.wait(200);
await b.ev(`L.length=0`);
await tap('#rdSpeakBtn');
check('звук пошёл', await until(`L[0]&&L[0].t>0`));
const seen = await b.ev(`new Promise(done=>{const out=[];const bs=document.querySelector('.bs--playing');const w=[...bs.querySelectorAll('.bw')];
  const s=Reader.state.chapter.paragraphs[bs.dataset.p].s[bs.dataset.s];const c=ReaderAudio.clips(s.de)[0];const col=e=>Math.floor(e.offsetLeft/(Reader.state.width+Reader.state.gap));
  const id=setInterval(()=>{if(L.length>1||!L[0]){clearInterval(id);done(out);return}
    const i=ReaderAudio.wordAt(c.times,L[0].t),lit=[...document.querySelectorAll('.bw--speaking')];out.push([L[0].t,Reader.state.page,col(w[i]),c.times[i+1]===undefined?9:c.times[i+1]/100-L[0].t,lit.length>0&&lit.every(e=>col(e)===Reader.state.page)])},50)})`);
const wrong = seen.filter(x => x[1] !== x[2] && x[3] > 0.2);
check('страница всегда та, где звучит слово', seen.length > 10 && !wrong.length, wrong.slice(0, 3));
check('страница перевернулась посреди предложения', new Set(seen.map(x => x[1])).size === split.n, [...new Set(seen.map(x => x[1]))]);
check('подсвечена звучащая часть', seen.every(x => x[4]), seen.filter(x => !x[4]).slice(0, 3));
check('одно предложение — один файл, старый голос молчит', await b.ev(`L.length===2&&!L.some(x=>x.say)`), await b.ev('L'));
await b.shot('reader_audio_play.png');

// Стоп и ручное листание
await tap('#rdSpeakBtn'); await b.wait(400);
const n = await b.ev('L.length'); await b.wait(1500);
check('стоп останавливает', await b.ev(`L.length===${n}&&!ReaderSpeak.isPlaying()&&!document.querySelector('.bs--playing')`));
await tap('#rdSpeakBtn'); await until(`L[L.length-1].t>0`);
await b.ev('Reader.next()');
check('ручное листание останавливает', await b.ev('!ReaderSpeak.isPlaying()'));

// Голос
await size(390, 844); await b.wait(500);
await tap('#rdSpeakBtn'); await until(`L[L.length-1].t>0.3`);
const at = await b.ev(`document.querySelector('.bs--playing').textContent`);
check('выбор голоса на экране чтения, выбран женский', await b.ev(`(()=>{const r=document.querySelector('#rdVoice'),q=r.getBoundingClientRect();return q.height>40&&q.top>0&&q.right<=innerWidth&&r.querySelector('[aria-pressed=true]').textContent==='Женский'})()`));
await b.shot('reader_audio_voice.png');
await b.ev('L.length=0');
await tap('[data-pref=voice][data-value=m]');
check('мужской начал то же предложение заново', await until(`L[0]&&L[0].t>0&&document.querySelector('.bs--playing')?.textContent===${JSON.stringify(at)}`), await b.ev('L'));
check('файл — мужской', await b.ev(`(()=>{const bs=document.querySelector('.bs--playing');const s=Reader.state.chapter.paragraphs[bs.dataset.p].s[bs.dataset.s];return fetch('data/audio/books/bremer-m.json').then(r=>r.json()).then(l=>L[0].u.includes(ReaderAudio.clipHash(l.voice,s.de)))})()`));
check('кнопка показывает мужской', await b.ev(`document.querySelector('#rdVoice [aria-pressed=true]').textContent==='Мужской'`));
await tap('#rdSpeakBtn');

// Тот же выбор в «Aa»: чтение продолжается с того же предложения, кнопки согласованы
await tap('#rdSpeakBtn'); await until(`L[L.length-1].t>0.3&&!!document.querySelector('.bs--playing')`);
const at2 = await b.ev(`document.querySelector('.bs--playing').textContent`);
await tap('#rdPrefsBtn'); await b.wait(500);
await b.shot('reader_audio_sheet.png');
check('в «Aa» голос первой строкой, выбран мужской', await b.ev(`(()=>{const r=document.querySelector('#rdSheetBody .rd-row');return r.querySelector('.rd-row-label').textContent==='Голос'&&r.querySelector('[aria-pressed=true]').textContent==='Мужской'})()`));
await b.ev('L.length=0');
await tap('#rdSheetBody [data-value=f][data-pref=voice]');
check('смена в «Aa» начинает то же предложение заново', await until(`L[0]&&L[0].t>0&&document.querySelector('.bs--playing')?.textContent===${JSON.stringify(at2)}`), await b.ev('L'));
check('обе кнопки показывают женский', await b.ev(`[...document.querySelectorAll('[data-pref=voice][aria-pressed=true]')].map(e=>e.textContent).join()==='Женский,Женский'`));
await tap('#rdSheetClose');
await tap('#rdVoice [data-value=m]'); await until(`ReaderSpeak.isPlaying('page')`);
await tap('#rdSpeakBtn');

// Память и только один голос
b.events.length = 0;
await open('bremer');
await tap('#rdSpeakBtn'); await until(`L[0]&&L[0].t>0`);
const urls = b.events.filter(e => e.method === 'Network.requestWillBeSent').map(e => e.params.request.url).filter(u => u.includes('data/audio'));
check('после перезагрузки мужской, женский не качается', urls.some(u => u.endsWith('bremer-m.json')) && !urls.some(u => u.includes('bremer-f')), urls);
check('выбор запомнен и виден', await b.ev(`Reader.state.prefs.voice==='m'&&document.querySelector('#rdVoice [aria-pressed=true]').textContent==='Мужской'`));
await tap('#rdSpeakBtn');

// Файла нет: прежний голос, без тоста
await b.send('Network.setBlockedURLs', { urls: ['*data/audio/*.mp3*'] });
await open('bremer');
await tap('#rdSpeakBtn');
check('нет файла — читает прежний голос', await until(`L.some(x=>x.say)`), await b.ev('L'));
await b.ev('ReaderSpeak.stop()');
await b.send('Network.setBlockedURLs', { urls: ['*data/audio/books/*'] });
await open('bremer'); await tap('#rdSpeakBtn');
check('нет списка — читает прежний голос', await until(`L[0]&&!!L[0].say`), await b.ev('L'));
await b.ev('ReaderSpeak.stop()');
await b.send('Network.setBlockedURLs', { urls: [] });

// Офлайн: по http браузер разрешает его только на localhost
if (!await b.ev('isSecureContext')) console.log('  —    офлайн пропущен: адрес не https и не localhost');
else {
  await open('bremer');
  const label = `document.querySelector('.offline-button span:last-of-type').textContent`;
  await b.ev(`document.querySelector('.offline-button').click()`);
  check('скачано', await until(`${label}==='Скачано · удалить'`, 60000), await b.ev(`document.querySelector('.offline-note').textContent`));
  const packed = await b.ev(`(async()=>{let n=0,f=0;for(const k of await caches.keys())if(k.includes(':pack:'))for(const r of await(await caches.open(k)).keys()){if(r.url.includes('.mp3'))n++;if(r.url.includes('bremer-f'))f++}return[n,f]})()`);
  check('в наборе 45 файлов одного голоса', packed[0] === 45 && packed[1] === 0, packed);
  await b.ev(`Reader.setPref('voice','f')`);
  check('сменили голос — предлагает скачать его', await until(`${label}==='Скачать женский голос'`), await b.ev(label));
  const net = on => b.send('Network.emulateNetworkConditions', { offline: !on, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await net(false);
  check('без сети книга открылась', await open('bremer'));
  await b.ev('L.length=0'); await tap('#rdSpeakBtn');
  check('без сети играет скачанный голос', await until(`L.length&&L[L.length-1].t>0.2`) && await b.ev('!L.some(x=>x.say)'), await b.ev('[navigator.onLine,L]'));
  await b.ev('ReaderSpeak.stop()');
  await net(true);
}

// Другие книги и языки
await open('kafka');
check('у книги без озвучки выбора голоса нет', await b.ev(`document.querySelector('#rdVoice').offsetHeight===0`));
await b.ev('L.length=0'); await b.wait(300); await tap('#rdSpeakBtn');
check('книга без озвучки читается прежним голосом', await until(`L[0]&&!!L[0].say`), await b.ev('L'));
await b.ev('ReaderSpeak.stop()');
for (const [lang, word] of [['uk', 'Жіночий'], ['ar', 'صوت نسائي']]) {
  await open('bremer', lang);
  check('подписи ' + lang, await b.ev(`document.querySelector('[data-pref=voice][data-value=f]').textContent.trim()===${JSON.stringify(word)}`), await b.ev(`document.querySelector('[data-pref=voice]').textContent`));
  await b.shot(`reader_audio_${lang}.png`);
  await b.ev('L.length=0'); await b.wait(300); await tap('#rdSpeakBtn');
  check('готовый голос играет: ' + lang, await until(`L[0]&&L[0].t>0`), await b.ev('L'));
  await b.ev('ReaderSpeak.stop()');
}
check('ошибок JS нет', !b.errors().length, b.errors());
b.close();
console.log(fails ? `ПРОВАЛЕНО: ${fails}` : 'PASS reader_audio_flow');
process.exit(fails ? 1 : 0);
