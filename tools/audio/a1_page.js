'use strict';
/* Local page to compare the lesson voices on A1 texts (samples/ is not in git). */
function page(plan) {
  const data = JSON.stringify({ voices: plan.voices, texts: plan.texts, files: plan.files.map(f => [f.key, f.text, f.take, f.file]) }).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Голоса для уроков A1</title>
<style>
:root{color-scheme:light dark;--bg:light-dark(#f4f6fa,#10141c);--card:light-dark(#fff,#1a202c);--line:light-dark(#d5dbe6,#323b4c);--text:light-dark(#182033,#e8ecf4);--dim:light-dark(#566078,#a3adc0);--on:#2f62d6}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.45 system-ui,sans-serif}
main{max-width:900px;margin:auto;padding:20px 16px 60px}h1{font-size:24px;margin:0 0 4px}h2{font-size:19px;margin:28px 0 8px}p{margin:0 0 10px;color:var(--dim)}
button{font:inherit;color:inherit;background:var(--card);border:1px solid var(--line);border-radius:8px;padding:8px 12px;min-height:42px;cursor:pointer}
button:hover{border-color:var(--on)}button.on{background:var(--on);border-color:var(--on);color:#fff}button[aria-pressed=true]{border-color:var(--on);box-shadow:inset 0 0 0 1px var(--on);font-weight:600}
:focus-visible{outline:2px solid var(--on);outline-offset:2px}
.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:8px}.row b{min-width:84px}
.item{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px;margin-bottom:10px}.item b{display:block;margin-bottom:8px;font-size:18px}.item .row{margin:0}
#bar{position:sticky;top:0;background:var(--bg);padding:8px 0;z-index:1}
#lines{list-style:none;margin:10px 0 0;padding:0}#lines li{padding:4px 8px;border-radius:6px}#lines li.on{background:var(--on);color:#fff}
</style></head><body><main>
<h1>Голоса для уроков A1</h1>
<p>Слушай один и тот же текст разными голосами. У HD каждое слово записано дважды: 1 и 2. Если они звучат по-разному, голос читает неровно. Громкость выровнена.</p>
<div id="bar" class="row"><button id="stop">■ Стоп</button><span id="now">Тишина</span></div>
<h2>Слова</h2><div id="word"></div>
<h2>Фразы</h2><div id="phrase"></div>
<h2>Диалог «Im Café»</h2>
<div class="row" id="df"><b>Женский</b></div><div class="row" id="dm"><b>Мужской</b></div>
<button id="play">▶ Весь диалог</button><ul id="lines" lang="de"></ul>
</main><script>
const D=${data},$=id=>document.getElementById(id),audio=new Audio();let run=0,lit=null;
const el=(t,x)=>{const e=document.createElement(t);if(x)e.textContent=x;return e},file=(k,t,n)=>D.files.find(f=>f[0]===k&&f[1]===t&&f[2]===n)[3];
const light=b=>{if(lit)lit.classList.remove('on');lit=b;if(b)b.classList.add('on')};
function stop(){run++;audio.pause();light(null);$('now').textContent='Тишина'}
async function play(list){stop();const mine=run;for(const x of list){light(x.b);$('now').textContent=x.label;
  const ok=await new Promise(r=>{audio.onended=()=>r(1);audio.onerror=()=>r(0);audio.src=x.src;audio.volume=x.vol;audio.play().catch(()=>r(0))});
  if(mine!==run)return;if(!ok){light(null);$('now').textContent='Не играет: '+x.label;return}}stop()}
for(const t of D.texts){if(t.kind==='dialog'){const li=el('li',t.text);t.el=li;$('lines').append(li);continue}
  const box=el('div'),row=el('div'),h=el('b',t.text);h.lang='de';box.className='item';row.className='row';
  for(const v of D.voices)for(let n=1;n<=(t.kind==='word'?v.takes:1);n++){const b=el('button',v.label+(t.kind==='word'&&v.takes>1?' '+n:''));b.onclick=()=>play([{src:file(v.key,t.text,n),vol:v.vol,label:b.textContent+': '+t.text,b}]);row.append(b)}
  box.append(h,row);$(t.kind).append(box)}
const pair={};
for(const v of D.voices){const b=el('button',v.label);v.b=b;b.onclick=()=>{pair[v.g]=v;for(const o of D.voices)if(o.b&&o.g===v.g)o.b.setAttribute('aria-pressed',o===v)};b.setAttribute('aria-pressed',false);$('d'+v.g).append(b);if(!pair[v.g])b.onclick()}
$('play').onclick=()=>play(D.texts.filter(t=>t.kind==='dialog').map(t=>({src:file(pair[t.g].key,t.text,1),vol:pair[t.g].vol,label:pair[t.g].label,b:t.el})));
$('stop').onclick=stop;
</script></body></html>
`;
}
module.exports = { page };
