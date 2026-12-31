// E2E: картинки списков проявляются группой, хотя грузятся с разной скоростью.
//   node --experimental-websocket tools/e2e/image_group_flow.mjs
// Свой сервер на 127.0.0.1:8771 задерживает каждую картинку на 100–900 мс.
import http from 'http'; import fs from 'fs'; import path from 'path';
import { start, openAccess } from './cdp.mjs';
const root = path.resolve('.'), T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
let n = 0;
const server = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)), ext = path.extname(f);
  if (!f.startsWith(root + path.sep) || /\.env|\.git/.test(f) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  const send = () => { r.writeHead(200, { 'Content-Type': T[ext] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); };
  if (/\.(jpg|png|webp)$/.test(ext) || /data\/idioms/.test(f) && ext === '.svg') setTimeout(send, 100 + (n++ * 370) % 800); else send();
}).listen(8771, '127.0.0.1');
const c = await start(9381); await openAccess(c);
let fail = 0;
const ok = (x, m) => { console.log((x ? '  ok   ' : '  FAIL ') + m); if (!x) fail++; };
await c.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__A = [];
  document.addEventListener('load', e => { if (e.target.tagName === 'IMG') e.target.__l = Math.round(performance.now()); }, true);
  document.addEventListener('animationstart', e => { if (e.animationName === 'dm-image-reveal') { const r = e.target.getBoundingClientRect();
    __A.push({ t: Math.round(performance.now()), l: e.target.__l, on: r.top < innerHeight && r.bottom > 0 }); } }, true);` });
for (const p of ['dialogs.html', 'news.html', 'idioms.html', 'kino.html']) {
  await c.go('http://127.0.0.1:8771/' + p, 3200);
  const A = JSON.parse(await c.ev('JSON.stringify(__A)')).filter(x => x.on);
  const span = k => A.length ? Math.max(...A.map(x => x[k])) - Math.min(...A.map(x => x[k])) : -1;
  ok(A.length > 1 && span('t') <= 20 && !c.errors().length, `${p}: на экране ${A.length}, загрузились с разбросом ${span('l')} мс, проявились с разбросом ${span('t')} мс`);
}
c.close(); server.close(); console.log(fail ? 'FAILED ' + fail : 'OK'); process.exit(fail ? 1 : 0);
