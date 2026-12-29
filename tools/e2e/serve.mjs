// Сервер для сценариев с видео: отдаёт файл кусками (Range), как GitHub Pages,
// а python -m http.server так не умеет. Только 127.0.0.1.  node tools/e2e/serve.mjs
import http from 'http'; import fs from 'fs'; import path from 'path';
const root = path.resolve(process.argv[2] || "."), T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.webp': 'image/webp' };
http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!f.startsWith(root + path.sep) || /\.env|\.git/.test(f) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404, { 'Content-Type': 'text/html' }); return r.end('404'); }
  const n = fs.statSync(f).size, h = { 'Content-Type': T[path.extname(f)] || 'application/octet-stream', 'Accept-Ranges': 'bytes' }, m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
  if (m) { const a = +m[1], z = m[2] ? +m[2] : n - 1; r.writeHead(206, { ...h, 'Content-Range': `bytes ${a}-${z}/${n}`, 'Content-Length': z - a + 1 }); fs.createReadStream(f, { start: a, end: z }).pipe(r); }
  else { r.writeHead(200, { ...h, 'Content-Length': n }); fs.createReadStream(f).pipe(r); }
}).listen(8765, '127.0.0.1');
