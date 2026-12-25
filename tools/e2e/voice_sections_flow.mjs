// Готовая озвучка в автошколе, LiD, землях, истории, праздниках, новостях, идиомах и слове дня.
// Запуск: python -m http.server 8765 --bind 127.0.0.1  →  node --experimental-websocket tools/e2e/voice_sections_flow.mjs
import { start } from './cdp.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:8765/';
const b = await start(9352, ['--autoplay-policy=no-user-gesture-required']);
let fails = 0;
const check = (name, ok, extra) => { if (!ok) fails++; console.log((ok ? '  ok   ' : '  FAIL ') + name + (ok ? '' : '  → ' + JSON.stringify(extra))); };
const until = async (x, ms = 15000) => { for (const t = Date.now(); Date.now() - t < ms; await b.wait(60)) if (await b.ev(x)) return true; return false; };
await b.send('Network.enable');
await b.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.NEW=0;window.SAID=[];
  const start=AudioBufferSourceNode.prototype.start;AudioBufferSourceNode.prototype.start=function(...a){NEW++;return start.apply(this,a)};
  addEventListener('DOMContentLoaded',()=>{const s=TTS.speak;TTS.speak=(t,o)=>{if(o&&o.recorded===false)SAID.push(t);return s(t,o)}})` });
const go = async (page, ready) => { await b.go(`${BASE}${page.replace('#', '?lang=ru&x=' + Date.now() + '#')}`, 300); const ok = await until(ready); await b.ev('Voice.ready()'); return ok; };
const played = async (act, name) => { await b.ev('NEW=0;SAID=[]'); await b.ev(act); check(name, await until('NEW>0', 6000) && !(await b.ev('SAID.length')), await b.ev('[NEW,SAID]')); await b.ev('ReaderSpeak.stop()'); };

for (const page of ['books', 'laender', 'history', 'holidays', 'news', 'lid', 'fahrschule']) {
  await go(page + '.html#', `document.readyState==='complete'&&typeof Voice!=='undefined'`);
  await b.wait(500);
  check(page + ': переключателя голоса нет — он в профиле', await b.ev(`!document.querySelector('[data-voice]')`));
  await b.shot(`voice_${page}.png`);
}
const items = async f => (await (await fetch(BASE + f)).json());
const first = {
  laender: 'baden-wuerttemberg-b1',
  history: 'romer-und-germanen',
  holidays: 'holiday-dreikoenige',
  news: (await items('data/news/index.json')).items[0].id
};
const HASH = { laender: 'land', history: 'history', holidays: 'holiday', news: 'news' };
const bare = `(()=>{const bad=[];for(const bs of document.querySelectorAll('.bs')){const s=Reader.state.chapter.paragraphs[bs.dataset.p].s[bs.dataset.s];const c=Voice.clips(s.de.replace(/\\s+/g,' ').trim())[0];if(!c||c.times.length!==bs.querySelectorAll('.bw').length)bad.push(s.de)}return bad})()`;
for (const [page, id] of Object.entries(first)) {
  await go(`${page}.html#${HASH[page]}=${id}`, `typeof Reader!=='undefined'&&!!Reader.state.chapter&&Reader.state.pages>0`);
  check(page + ': у предложений есть звук и время слов', !(await b.ev(bare)).length, await b.ev(bare));
  await played(`document.getElementById('rdSpeakBtn').click()`, page + ': страница читается готовым голосом');
  const words = await b.ev(`[...new Set([...document.querySelectorAll('.bw')].map(e=>e.textContent))].filter(t=>!Voice.clips(t).length)`);
  check(page + ': у слов по нажатию есть звук', !words.length, words.slice(0, 10));
}

await go('lid.html#', `!!document.querySelector('[data-mode]')`);
check('LiD: у каждого вопроса есть звук', (await b.ev(`fetch('data/lid/questions.json').then(r=>r.json()).then(d=>d.items.map(q=>q.q.replace(/\\s+/g,' ').trim()).filter(t=>!Voice.clips(t).length).length)`)) === 0);

for (const [id, talk] of [['t-01', false], ['p-01', true], ['k-01', false]]) {
  await go(`fahrschule.html#u=${id}`, `!!document.querySelector('#fsHeading .fs-title')`);
  if (talk) check(id + ': у каждой реплики голос персонажа', await b.ev(`fetch('data/fahrschule/${id}.json').then(r=>r.json()).then(d=>d.lines.every(l=>Voice.clips(l.de,l.s).length)&&new Set(d.lines.map(l=>Voice.clips(l.de,l.s)[0].url)).size>1)`));
  if (await b.ev(`!!document.querySelector('.fs-say')`)) await played(`document.querySelector('.fs-say').click()`, id + ': фраза играет готовым голосом');
  if (await b.ev(`!!document.querySelector('.fs-avatar[data-say]')`)) await played(`document.querySelector('.fs-avatar[data-say]').click()`, id + ': реплика играет готовым голосом');
  await b.shot(`voice_fs_${id}.png`);
}
// Пробный экзамен закрыт платным доступом: сверяем его список с текстами
await b.ev(`Voice.use('fahrschule/x-01')`);
check('x-01: у вопросов экзамена есть звук', await b.ev(`fetch('data/fahrschule/x-01.json').then(r=>r.json()).then(d=>{const out=[];(function w(o){if(Array.isArray(o))return o.forEach(w);if(!o||typeof o!=='object')return;if(typeof o.de==='string')out.push(o.de);Object.values(o).forEach(w)})(d);return out.length>50&&out.every(t=>Voice.clips(t).length)})`));
// Идиомы: диалог двумя голосами; слово дня: слово и пример
const tap = async (act, name) => { await b.ev('NEW=0;SAID=[]'); await b.ev(act); check(name, await until('NEW>0', 6000) && !(await b.ev('SAID.length')), await b.ev('[NEW,SAID]')); await b.ev('TTS.stop()'); };
await go('idioms.html#i=butter', `!!document.querySelector('.id-line')`);
check('идиомы: звук есть у всех, реплики разными голосами', await b.ev(`fetch('data/idioms/index.json').then(r=>r.json()).then(d=>d.items.every(i=>{const [x,y]=['a','b'].map(w=>Voice.clips(i[w].de,w));return Voice.clips(i.de).length&&x.length&&y.length&&x[0].url!==y[0].url}))`));
await tap(`document.querySelector('.id-head .lesson-speak').click()`, 'идиома звучит готовым голосом');
await tap(`idOpen.click();document.querySelectorAll('.id-line .lesson-speak')[1].click()`, 'реплика звучит готовым голосом');
await b.ev(`localStorage.removeItem('dm_review')`);
await go('review.html#', `!!document.querySelector('#rvCard.is-word')`);
check('слово дня: звук есть у всех слов и примеров', await b.ev(`fetch('data/compounds/index.json').then(r=>r.json()).then(d=>d.items.every(i=>Voice.clips(i.de).length&&Voice.clips(i.ex).length))`));
await tap(`document.querySelector('.fc-listen').click()`, 'слово дня звучит готовым голосом');
await b.ev(`rvCard.click()`); await b.wait(300);
await tap(`rvExSay.click()`, 'пример звучит готовым голосом');
check('ошибок JS нет', !b.errors().length, b.errors());
b.close();
console.log(fails ? `ПРОВАЛЕНО: ${fails}` : 'PASS voice_sections_flow');
process.exit(fails ? 1 : 0);
