'use strict';
/* Local listening page for the voice samples (samples/ is not in git). */
function page(plan, candidates, voiceId, book) {
  const voices = ['f', 'm'].flatMap(g => candidates[g].map(name => ({
    name, g, files: plan.files.filter(f => f.voice === voiceId(name)).map(f => f.file)
  })));
  const data = JSON.stringify({ voices, texts: plan.texts, book }).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Образцы голосов</title>
<style>
:root{color-scheme:light dark;--bg:light-dark(#f4f6fa,#10141c);--card:light-dark(#fff,#1a202c);--line:light-dark(#d5dbe6,#323b4c);--text:light-dark(#182033,#e8ecf4);--dim:light-dark(#566078,#a3adc0);--on:#2f62d6}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.45 system-ui,sans-serif}
main{max-width:1120px;margin:auto;padding:24px 16px 200px}
h1{font-size:26px;margin:0 0 4px}h2{font-size:20px;margin:32px 0 10px}p{margin:0;color:var(--dim)}
button,select{font:inherit;color:inherit;background:var(--card);border:1px solid var(--line);border-radius:8px;padding:8px 12px;min-height:40px;cursor:pointer;max-width:100%}
button:hover{border-color:var(--on)}
button.on{background:var(--on);border-color:var(--on);color:#fff}
:focus-visible{outline:2px solid var(--on);outline-offset:2px}
.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(330px,100%),1fr));gap:12px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px}
.card h3{margin:0;font-size:18px;flex:1}.card .row{margin-bottom:10px}
.card ul{list-style:none;margin:0;padding:0}
.card li button{width:100%;text-align:left;border:0;padding:6px 8px;min-height:36px;background:none}
.card li button:hover{background:var(--bg)}.card li button.on{background:var(--on)}
.pick{display:flex;gap:16px;border-top:1px solid var(--line);margin-top:10px;padding-top:10px}label{cursor:pointer}
#book{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:8px 20px;margin-top:12px;max-width:760px;font:19px/1.7 Georgia,serif}
.bv{margin-top:10px}.bv b{min-width:84px}button:disabled{opacity:.45;cursor:default}button[aria-pressed=true]{border-color:var(--on);box-shadow:inset 0 0 0 1px var(--on);font-weight:600}
#book span{cursor:pointer;border-radius:4px;padding:2px 0;-webkit-box-decoration-break:clone;box-decoration-break:clone}
#book span:hover{text-decoration:underline;text-decoration-color:var(--dim);text-underline-offset:5px}
#book span.on{background:var(--on);color:#fff;box-shadow:0 0 0 3px var(--on);text-decoration:none}
footer{position:fixed;inset:auto 0 0;background:var(--card);border-top:1px solid var(--line);padding:12px 16px}
footer .row{max-width:1088px;margin:auto}#now{min-width:100px}
#out{flex:1;min-width:240px;font:inherit;color:inherit;background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:8px 12px}
/* In a low window the fixed bar would cover the whole page. */
@media(max-height:560px){footer{position:static}main{padding-bottom:24px}}
</style></head><body><main>
<h1>Образцы голосов</h1>
<p>Выбери один основной голос для уроков и не меньше трёх женских и трёх мужских для диалогов. Строку внизу скопируй в чат.</p>
${book ? `<h2>Книга «Die Bremer Stadtmusikanten»</h2>
<div class="row"><select id="chapter" aria-label="Глава"></select><button id="play-b">▶ Глава подряд</button><button id="take"></button></div>
<div class="row bv" id="bf" role="group" aria-label="Женские голоса книги"><b>Женские</b></div>
<div class="row bv" id="bm" role="group" aria-label="Мужские голоса книги"><b>Мужские</b></div>
<p style="margin-top:10px">Нажми на предложение, чтобы слушать с него. Голос можно менять на ходу: предложение начнётся заново. Всю книгу читают Seraphina HD, Florian HD и голоса «−10%», остальные только первую главу.</p>
<div id="book" lang="de"></div>
` : ''}<h2>Одна фраза всеми голосами</h2>
<div class="row"><select id="text" aria-label="Фраза"></select><button id="all-f">▶ Женские подряд</button><button id="all-m">▶ Мужские подряд</button></div>
<h2>Диалог двумя голосами</h2>
<div class="row"><select id="df" aria-label="Женский голос"></select><select id="dm" aria-label="Мужской голос"></select><button id="play-d">▶ Диалог</button></div>
<h2>Женские голоса</h2><div class="grid" id="f"></div>
<h2>Мужские голоса</h2><div class="grid" id="m"></div>
</main><footer><div class="row"><b id="now">Тишина</b><button id="stop">■ Стоп</button><input id="out" readonly aria-label="Мой выбор"><button id="copy">Скопировать</button></div></footer>
${book ? book.voices.map(v => `<script src="book-${v.key}.js"></script>
`).join('') : ''}<script>
const D=${data};
const $=id=>document.getElementById(id),audio=new Audio();
let run=0,lit=null,src=null,at=-1;
const el=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e};
const light=b=>{if(lit)lit.classList.remove('on');lit=b;if(b)b.classList.add('on')};
function stop(){run++;audio.pause();if(src){src.onended=null;src.stop();src=null}at=-1;light(null);$('now').textContent='Тишина'}
async function play(list){
  stop();const mine=run;
  for(const x of list){
    light(x.v.b[x.i]);$('now').textContent=x.v.name;
    const ok=await new Promise(r=>{audio.onended=()=>r(true);audio.onerror=()=>r(false);audio.src=x.v.files[x.i];audio.play().catch(()=>r(false))});
    if(mine!==run)return;
    if(!ok){light(null);$('now').textContent='Не играет: '+x.v.name;return}
    await new Promise(r=>setTimeout(r,350));
    if(mine!==run)return;
  }
  stop();
}
D.texts.forEach((t,i)=>$('text').add(new Option(t.text,i)));
for(const v of D.voices){
  v.b=[];
  const c=el('div'),h=el('div'),a=el('button','▶ Всё подряд'),u=el('ul'),p=el('div');
  c.className='card';h.className='row';p.className='pick';
  a.onclick=()=>play(D.texts.map((t,i)=>({v,i})));h.append(el('h3',v.name),a);
  D.texts.forEach((t,i)=>{const li=el('li'),b=el('button','▶ '+t.text);b.onclick=()=>play([{v,i}]);v.b[i]=b;li.append(b);u.append(li)});
  for(const [type,name,text] of [['radio','main','Основной'],['checkbox','dlg','Для диалогов']]){
    const l=el('label'),n=el('input');n.type=type;n.name=name;n.value=v.name;n.autocomplete='off';n.onchange=pick;l.append(n,' '+text);p.append(l);
  }
  c.append(h,u,p);$(v.g).append(c);$('d'+v.g).add(new Option(v.name,v.name));
}
const by=n=>D.voices.find(v=>v.name===n);
for(const g of ['f','m'])$('all-'+g).onclick=()=>{const i=+$('text').value;play(D.voices.filter(v=>v.g===g).map(v=>({v,i})))};
$('play-d').onclick=()=>play(D.texts.map((t,i)=>i).filter(i=>D.texts[i].kind==='dialog').map(i=>({v:by($('d'+D.texts[i].g).value),i})));
$('stop').onclick=stop;
function pick(){
  const m=document.querySelector('[name=main]:checked'),d=[...document.querySelectorAll('[name=dlg]:checked')].map(x=>by(x.value));
  const names=g=>d.filter(v=>v.g===g).map(v=>v.name).join(', ')||'—';
  $('out').value=(D.book?'Книга: женский '+(taken.f||'—')+', мужской '+(taken.m||'—')+'. ':'')+'Основной: '+(m?m.value:'—')+'. Женские: '+names('f')+'. Мужские: '+names('m')+'.';
}
/* Книга: каждое предложение — свой файл. Azure оставляет в конце до секунды
   тишины; отрезаем её и ставим свои паузы, после абзаца длиннее. */
const GAP=.5,GAP_P=1;const taken={f:'',m:''};let voice=null,ctx=null;const cache=new Map();
if(D.book){
  const spans=[];
  const load=async(name,text)=>{
    const key=name+'|'+text;
    if(!cache.has(key))cache.set(key,(async()=>{
      const raw=atob(BOOK_SOUND[name][text]),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
      const buf=await ctx.decodeAudioData(bytes.buffer),d=buf.getChannelData(0),r=buf.sampleRate;
      let a=0,z=d.length-1;while(a<z&&Math.abs(d[a])<.003)a++;while(z>a&&Math.abs(d[z])<.003)z--;
      const from=Math.max(0,a/r-.03);return{buf,from,len:Math.min(buf.duration,z/r+.08)-from};
    })());
    return cache.get(key);
  };
  async function read(i){
    stop();const mine=run;ctx=ctx||new AudioContext();ctx.resume();
    const list=[...spans];let when=0;
    for(;i<list.length;i++){
      const s=await load(voice.key,list[i].text);if(mine!==run)return;
      if(list[i+1])load(voice.key,list[i+1].text);
      const t=Math.max(when,ctx.currentTime+.02);
      src=ctx.createBufferSource();src.buffer=s.buf;const vol=ctx.createGain();vol.gain.value=10**(voice.db/20);src.connect(vol).connect(ctx.destination);
      const ended=new Promise(r=>src.onended=r);src.start(t,s.from,s.len);
      setTimeout(()=>{if(mine!==run)return;at=i;light(list[i].el);$('now').textContent=voice.label;list[i].el.scrollIntoView({block:'nearest',behavior:'smooth'})},(t-ctx.currentTime)*1000);
      await ended;if(mine!==run)return;
      when=ctx.currentTime+(list[i].last?GAP_P:GAP);
    }
    stop();
  }
  const show=n=>{stop();for(const v of D.book.voices)v.b.disabled=n>=v.chapters;if(voice.b.disabled)set(D.book.voices.find(v=>v.g===voice.g&&!v.b.disabled));spans.length=0;$('book').textContent='';
    D.book.chapters[n].paragraphs.forEach(p=>{const e=el('p');e.style.cssText='margin:14px 0;color:inherit';
      p.forEach((text,j)=>{const s=el('span',text),i=spans.length;s.onclick=()=>read(i);spans.push({text,el:s,last:j===p.length-1});e.append(s,' ')});$('book').append(e)})};
  D.book.chapters.forEach((c,i)=>$('chapter').add(new Option((i+1)+'. '+c.title,i)));
  $('chapter').onchange=()=>show(+$('chapter').value);
  const paint=()=>{for(const v of D.book.voices)v.b.setAttribute('aria-pressed',v===voice),v.b.textContent=(taken[v.g]===v.label?'★ ':'')+v.label;
    $('take').textContent=taken[voice.g]===voice.label?'★ Выбран: '+voice.label:'☆ Беру '+voice.label};
  const set=v=>{voice=v;paint()};
  for(const v of D.book.voices){v.b=el('button');v.b.onclick=()=>{const i=at;set(v);if(i>=0)read(i)};$('b'+v.g).append(v.b)}
  $('take').onclick=()=>{taken[voice.g]=taken[voice.g]===voice.label?'':voice.label;paint();pick()};
  $('play-b').onclick=()=>read(0);
  set(D.book.voices[0]);show(0);
}
$('copy').onclick=()=>{$('out').select();document.execCommand('copy');$('copy').textContent='Скопировано';setTimeout(()=>$('copy').textContent='Скопировать',1500)};
pick();
</script></body></html>
`;
}
module.exports = { page };
