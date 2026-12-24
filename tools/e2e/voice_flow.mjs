// Готовая озвучка в уроках, словаре, повторении и диалогах: кнопка голоса, общий выбор, запасной путь.
// Запуск: python -m http.server 8765 --bind 127.0.0.1  →  node --experimental-websocket tools/e2e/voice_flow.mjs
import { start } from './cdp.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:8765/';
const b = await start(9351, ['--autoplay-policy=no-user-gesture-required']);
let fails = 0;
const check = (name, ok, extra) => { if (!ok) fails++; console.log((ok ? '  ok   ' : '  FAIL ') + name + (ok ? '' : '  → ' + JSON.stringify(extra))); };
const until = async (x, ms = 12000) => { for (const t = Date.now(); Date.now() - t < ms; await b.wait(60)) if (await b.ev(x)) return true; return false; };
await b.send('Network.enable');
await b.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
// Что звучит: сыгранные до конца готовые файлы и слова, ушедшие прежнему голосу
await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.OLD=[];window.NEW=0;
  const start=AudioBufferSourceNode.prototype.start;AudioBufferSourceNode.prototype.start=function(...a){NEW++;return start.apply(this,a)};
  if(window.speechSynthesis){const say=u=>{OLD.push(u.text);setTimeout(()=>{u.onstart&&u.onstart();u.onend&&u.onend()},30)};Object.defineProperty(speechSynthesis,'speak',{value:say})}
  addEventListener('DOMContentLoaded',()=>{TTS.mode&&(window.MODE=TTS.mode())})` });
const mp3 = () => b.events.filter(e => e.method === 'Network.requestWillBeSent').map(e => e.params.request.url).filter(u => /data\/audio\/.*\.mp3/.test(u));
const lists = () => b.events.filter(e => e.method === 'Network.requestWillBeSent').map(e => e.params.request.url).filter(u => /data\/audio\/.*\.json/.test(u)).map(u => u.split('data/audio/')[1]);
const go = async (page, ready) => { b.events.length = 0; await b.go(`${BASE}${page.replace('#', (page.includes('?') ? '&' : '?') + 'x=' + Date.now() + '#')}`, 300); return until(ready); };
const has = (text, who) => `Voice.clips(${JSON.stringify(text)},${JSON.stringify(who)}).length===1`;
const played = async (act, name) => { await b.ev('NEW=0'); await b.ev(act); check(name, await until('NEW>0', 5000) && !(await b.ev('OLD.length')) && mp3().length > 0, [await b.ev('[NEW,OLD]'), mp3().length]); await b.ev('TTS.stop();OLD.length=0'); };
const pressed = `document.querySelector('[data-voice][aria-pressed=true]').dataset.voice`;

await go('lessons/a1/lesson-01/index.html?lang=ru#', `typeof Voice!=='undefined'&&!!document.querySelector('.lesson-speak')`);
await b.ev('Voice.ready()');
check('урок: загружен только свой список, женский', JSON.stringify(lists()) === '["lessons/a1-01-f.json"]', lists());
check('урок: переключателя голоса нет — он в профиле', await b.ev(`!document.querySelector('[data-voice]')`));
const missing = `[...document.querySelectorAll('[data-speech]')].map(e=>e.dataset.speech).filter(t=>t&&!Voice.clips(t.replace(/\\s+/g,' ').trim()).length)`;
check('урок: у каждой кнопки есть звук', !(await b.ev(missing)).length, await b.ev(missing));
check('урок: у каждого диктанта есть звук', await b.ev(`(()=>{const d=LESSON_DATA.exercises.dictation;return (Array.isArray(d)?d.map(i=>i.audio||i.word):d.sentences).every(t=>Voice.clips(t).length)})()`));
await played(`document.querySelector('.lesson-speak').click()`, 'урок: фраза играет готовым голосом');
await b.shot('voice_lesson.png');
await go('index.html?lang=ru#more', `!!document.querySelector('[data-tab="more"]:not([hidden]) [data-voice][aria-pressed=true]')`);
check('профиль: кнопки на виду, выбран женский', await b.ev(`(()=>{const r=document.querySelector('[data-voice=m]').getBoundingClientRect();return r.height>=40&&${pressed}==='f'&&r.right<=innerWidth&&r.left>=0})()`));
await b.ev(`document.querySelector('[data-voice=m]').click()`);
check('профиль: выбран мужской', await b.ev(`${pressed}==='m'&&Voice.get()==='m'`));
await b.shot('voice_profile.png');
await go('lessons/a1/lesson-01/index.html?lang=ru#', `!!document.querySelector('.lesson-speak')`); await b.ev('Voice.ready()');
check('урок: сменили на мужской', lists().includes('lessons/a1-01-m.json'), lists());
await played(`document.querySelector('.lesson-speak').click()`, 'урок: мужской играет');

await go('index.html?lang=ru#dict', `!!document.querySelector('#vocabList .v-item')`);
await b.ev('Voice.ready()');
check('словарь: мужской запомнен, четыре списка', await b.ev(`${pressed}==='m'`) && lists().length === 4 && lists().every(l => /^vocab\/.*-m/.test(l)), lists());
const bare = `(async()=>(await fetch('data/vocab/index.json').then(r=>r.json())).items.map(i=>i.de).filter(t=>!Voice.clips(t.replace(/\\s+/g,' ').trim()).length))()`;
check('словарь: у каждого слова есть звук', (await b.ev(bare)).length <= 5, (await b.ev(bare)).slice(0, 8));
await played(`document.querySelector('.v-say').click()`, 'словарь: слово играет');
await b.shot('voice_vocab.png');

await go('dialogs.html?lang=ru#d=a1-02', `!!document.querySelector('.dlg-line')`);
await b.ev('Voice.ready()'); await b.wait(100);
check('диалог: кнопки голоса, 🎭 и подписи Google нет', await b.ev(`!document.querySelector('[data-voice]')&&document.getElementById('dlgTone').hidden&&!document.getElementById('dlgVoiceNote').textContent.trim()`), await b.ev(`document.getElementById('dlgVoiceNote').textContent`));
await played(`document.getElementById('dlgPlay').click()`, 'диалог: играет готовым');
const voices = await b.ev(`fetch('data/audio/dialogs/a1-02.json').then(r=>r.json()).then(l=>Object.values(l.cast))`);
check('диалог: голоса разные', voices.length === new Set(voices).size, voices);
await b.shot('voice_dialog.png');

// Файла нет — читает прежний голос
await b.send('Network.setBlockedURLs', { urls: ['*data/audio/*.mp3*'] });
await go('lessons/a1/lesson-02/index.html?lang=ru#', `!!document.querySelector('.lesson-speak')`);
await b.ev('Voice.ready()');
await b.ev(`document.querySelector('.lesson-speak').click()`);
const oldVoice = () => b.events.some(e => e.method === 'Network.requestWillBeSent' && e.params.request.url.includes('/api/tts'));
let old = false;
for (let i = 0; i < 100 && !old; i++) { await b.wait(60); old = oldVoice() || await b.ev('OLD.length===1'); }
check('нет файла — прежний голос', old);
await b.send('Network.setBlockedURLs', { urls: [] });

for (const [lang, word] of [['uk', 'Жіночий'], ['ar', 'نسائي']]) {
  await go(`index.html?lang=${lang}#more`, `!!document.querySelector('[data-tab="more"]:not([hidden]) [data-voice=f]')`);
  check('подписи ' + lang, (await b.ev(`document.querySelector('[data-voice=f]').textContent`)).includes(word), await b.ev(`document.querySelector('[data-voice=f]').parentNode.textContent`));
  await b.shot(`voice_profile_${lang}.png`);
}
if (await b.ev('isSecureContext')) {
  await go('lessons/a1/lesson-01/index.html?lang=ru#', `!!document.querySelector('.offline-button')`);
  const label = `document.querySelector('.offline-button span:last-of-type').textContent`;
  await until(`${label}.length>0`); await b.wait(800);
  await b.ev(`document.querySelector('.offline-button').click()`);
  check('офлайн: урок скачан', await until(`${label}==='Скачано · удалить'`, 60000), await b.ev(label));
  const net = on => b.send('Network.emulateNetworkConditions', { offline: !on, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await net(false);
  await go('lessons/a1/lesson-01/index.html?lang=ru#', `!!document.querySelector('.lesson-speak')`);
  await b.ev('Voice.ready()'); await b.ev(`window.ENDED=null;TTS.speak(document.querySelector('.lesson-speak').dataset.speech,{onEnd:r=>{ENDED=r}})`);
  check('офлайн: играет скачанный звук', await until('ENDED&&ENDED.ok') && !(await b.ev('OLD.length')), await b.ev('[ENDED,OLD]'));
  await net(true);
}
check('ошибок JS нет', !b.errors().length, b.errors());
b.close();
console.log(fails ? `ПРОВАЛЕНО: ${fails}` : 'PASS voice_flow');
process.exit(fails ? 1 : 0);
