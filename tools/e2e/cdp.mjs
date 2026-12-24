// Мини-обвязка CDP: запуск headless Chrome + статический сервер
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
export const SP = process.env.SP || os.tmpdir();
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
// Пустой профиль Chrome сам качает модели и расширения — до 175 МБ на запуск.
// Поэтому интернет тестам закрыт: доступен только локальный сервер.
// E2E_ONLINE=1 открывает сеть, это нужно только для проверки живого сайта.
const OFFLINE = process.env.E2E_ONLINE === '1' ? [] : ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost', '--no-proxy-server'];
const QUIET = ['--disable-background-networking', '--disable-component-update', '--disable-default-apps', '--disable-extensions', '--disable-sync', '--no-first-run'];
export async function start(port = 9333, extra = []) {
  const profile = path.join(SP, `chr${Date.now()}-${port}`);
  const chrome = spawn(CHROME,
    ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--window-size=390,844', ...QUIET, ...OFFLINE, ...extra, 'about:blank'], { stdio: 'ignore' });
  // И после падения сценария: Chrome закрыть, его профиль удалить
  const cleanup = () => { chrome.kill(); try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 150 }); } catch {} };
  process.once('exit', cleanup);
  let list;
  for (let i = 0; i < 50; i++) { try { list = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (list.find(t => t.type === 'page')) break; } catch {} await new Promise(r => setTimeout(r, 200)); }
  const ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl);
  let id = 0; const pend = {}; const events = [];
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend[m.id]) { pend[m.id](m); delete pend[m.id]; } else if (m.method) events.push(m); };
  await new Promise(r => ws.onopen = r);
  const send = (method, params = {}) => new Promise(r => { pend[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const ev = async x => { const m = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (m.result?.exceptionDetails) throw new Error(JSON.stringify(m.result.exceptionDetails).slice(0, 400)); return m.result?.result?.value; };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  const go = async (url, ms = 1500) => { events.length = 0; await send('Page.navigate', { url }); await wait(ms);
    // под нагрузкой ms не хватает: ждём, пока страница загрузится целиком
    for (const t = Date.now(); Date.now() - t < 20000; await wait(100)) if (await ev(`document.readyState === 'complete'`)) break; };
  const errors = () => events.filter(e => e.method === 'Runtime.exceptionThrown').map(e => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text);
  const shot = async f => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(SP + '/' + f, Buffer.from(r.result.data, 'base64')); };
  const close = () => { try { ws.close(); } catch {} chrome.kill(); };
  return { send, ev, go, wait, errors, shot, close, events };
}

// Весь материал открыт: ответ сервера прав подменён на «платный доступ ещё не
// запущен». Для сценариев, которые проверяют сам материал, а не замки
// (замки — paywall_flow.mjs), и чтобы не зависеть от боевого сервера.
export const openAccess = c => c.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
  const real = window.fetch;
  window.fetch = (url, opts) => (/\\/api\\/access$/.test(String(url && url.url || url))
    ? Promise.resolve(new Response('{"ok":true,"launched":false}', { headers: { 'Content-Type': 'application/json' } }))
    : real(url, opts));
})()` });
