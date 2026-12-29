// E2E: ролик на слабом интернете — сначала запас, потом показ без остановок. Сервер поднимает сам.
//   node --experimental-websocket tools/e2e/kino_slow_flow.mjs
import { spawn } from 'child_process';
import { start } from './cdp.mjs';
let fail = 0;
const ok = (cond, msg, x) => { console.log((cond ? '  ok   ' : '  FAIL ') + msg + (x === undefined ? '' : '  → ' + JSON.stringify(x))); if (!cond) fail++; };
const c = await start(9375, ['--autoplay-policy=no-user-gesture-required', '--mute-audio']);
for (const [port, kbps, scene, most] of [[8770, 400, 'ed-tuer', 13], [8771, 500, 'ed-tuer', 9], [8772, 700, 'tos-liebe', 7], [8773, 0, 'ed-tuer', 1]]) {
  const server = spawn(process.execPath, ['tools/e2e/serve.mjs'], { env: { ...process.env, KBPS: kbps, PORT: port }, stdio: 'ignore' });
  process.once('exit', () => server.kill());
  await c.wait(500);
  await c.go(`http://127.0.0.1:${port}/kino.html#s=${scene}`, 1200);
  await c.ev(`window.__r = { start: 0, stalls: 0, label: false }; window.__t0 = performance.now(); let was = 0, still = 0;
    setInterval(() => { const v = knVideo; if (!knLoad.hidden) __r.label = true;
      if (v.ended) return;
      if (v.currentTime > 0.05 && !__r.start) __r.start = +((performance.now() - __t0) / 1000).toFixed(1);
      if (__r.start && v.currentTime === was) { if (++still === 6) __r.stalls++; } else still = 0;
      was = v.currentTime; }, 50); knVideo.play(); 0`);
  await c.wait(1000);
  if (kbps) await c.shot(`kino-slow-${kbps}.png`);
  for (let i = 0; i < 600 && !await c.ev('knVideo.ended'); i++) await c.wait(100);
  const r = JSON.parse(await c.ev(`JSON.stringify({ ...__r, ended: knVideo.ended, fail: !knFail.hidden, hidden: knLoad.hidden, rate: knVideo.playbackRate })`));
  ok(r.ended && !r.stalls && r.start <= most && !r.fail && r.hidden && r.rate === 1 && (!kbps || r.label), `${kbps || 'без ограничения'} кбит/с, ${scene}: досмотрели без остановок`, r);
  if (kbps === 500) {
    await c.go(`http://127.0.0.1:${port}/kino.html#s=tos-herz`, 1200);
    await c.ev('knVideo.play()'); await c.wait(400); await c.ev('knVideo.pause()'); await c.wait(1500);
    ok(await c.ev('knVideo.paused && knLoad.hidden && knVideo.playbackRate === 1 && knVideo.currentTime < 0.2'), 'пауза во время загрузки отменяет показ');
  }
  ok(!c.errors().length, 'без ошибок JS', c.errors());
  server.kill();
}
c.close();
console.log(fail ? `FAIL: ${fail}` : 'PASS kino slow flow');
process.exit(fail ? 1 : 0);
