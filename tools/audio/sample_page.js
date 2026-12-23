'use strict';
/* Local listening page for the voice samples (samples/ is not in git). */
function page(plan, candidates, voiceId) {
  const voices = ['f', 'm'].flatMap(g => candidates[g].map(name => ({
    name, g, files: plan.files.filter(f => f.voice === voiceId(name)).map(f => f.file)
  })));
  const data = JSON.stringify({ voices, texts: plan.texts }).replace(/</g, '\\u003c');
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
footer{position:fixed;inset:auto 0 0;background:var(--card);border-top:1px solid var(--line);padding:12px 16px}
footer .row{max-width:1088px;margin:auto}#now{min-width:100px}
#out{flex:1;min-width:240px;font:inherit;color:inherit;background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:8px 12px}
</style></head><body><main>
<h1>Образцы голосов</h1>
<p>Выбери один основной голос для уроков и не меньше трёх женских и трёх мужских для диалогов. Строку внизу скопируй в чат.</p>
<h2>Одна фраза всеми голосами</h2>
<div class="row"><select id="text" aria-label="Фраза"></select><button id="all-f">▶ Женские подряд</button><button id="all-m">▶ Мужские подряд</button></div>
<h2>Диалог двумя голосами</h2>
<div class="row"><select id="df" aria-label="Женский голос"></select><select id="dm" aria-label="Мужской голос"></select><button id="play-d">▶ Диалог</button></div>
<h2>Женские голоса</h2><div class="grid" id="f"></div>
<h2>Мужские голоса</h2><div class="grid" id="m"></div>
</main><footer><div class="row"><b id="now">Тишина</b><button id="stop">■ Стоп</button><input id="out" readonly aria-label="Мой выбор"><button id="copy">Скопировать</button></div></footer>
<script>
const D=${data};
const $=id=>document.getElementById(id),audio=new Audio();
let run=0,lit=null;
const el=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e};
const light=b=>{if(lit)lit.classList.remove('on');lit=b;if(b)b.classList.add('on')};
function stop(){run++;audio.pause();light(null);$('now').textContent='Тишина'}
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
  $('out').value='Основной: '+(m?m.value:'—')+'. Женские: '+names('f')+'. Мужские: '+names('m')+'.';
}
$('copy').onclick=()=>{$('out').select();document.execCommand('copy');$('copy').textContent='Скопировано';setTimeout(()=>$('copy').textContent='Скопировать',1500)};
pick();
</script></body></html>
`;
}
module.exports = { page };
