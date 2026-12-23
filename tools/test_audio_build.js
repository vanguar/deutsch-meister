'use strict';
/* tools/audio: the spending guard, retries, key hygiene. No network. */
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const spend = require('./audio/spend.js'), azure = require('./audio/azure.js'), build = require('./audio/build.js');
const { collect, unique } = require('./audio/texts.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'audio-test-'));
const KEY = 'secret-key-123', env = { AZURE_SPEECH_KEY: KEY, AZURE_SPEECH_REGION: 'swedencentral' };
const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(600)]);
let n = 0;
const ledgerFile = sent => {
  const f = path.join(tmp, `spent-${n++}.json`);
  fs.writeFileSync(f, JSON.stringify({ sent, runs: sent ? [{ chars: sent }] : [] }));
  return f;
};
const reply = (status, body, headers = {}) => new Response(body, { status, headers });

// replies: statuses, Responses or 'net'; the last one repeats.
// onAir: what the counter file said while each request was in the air.
function world(sent, replies) {
  const file = ledgerFile(sent), onAir = [], waits = [];
  const fetchFn = async (url, opts) => {
    onAir.push(JSON.parse(fs.readFileSync(file, 'utf8')).sent);
    assert.equal(url, 'https://swedencentral.tts.speech.microsoft.com/cognitiveservices/v1');
    assert.equal(opts.headers['X-Microsoft-OutputFormat'], 'audio-24khz-48kbitrate-mono-mp3');
    const r = replies.length > 1 ? replies.shift() : replies[0];
    if (r === 'net') throw new TypeError('fetch failed ' + KEY);
    return typeof r === 'number' ? reply(r, r === 200 ? mp3 : 'denied for ' + KEY) : r;
  };
  const client = azure.client(env, fetchFn, async ms => { waits.push(ms); });
  return { file, onAir, waits, client, ledger: spend.open('test', file) };
}
const run = (w, texts) => build.generate({
  files: texts.map((text, i) => ({ text, voice: 'de-DE-KatjaNeural', file: `${n}-${i}.mp3` })),
  dir: tmp, client: w.client, ledger: w.ledger, log() {}, pause: 0
});
const sent = w => JSON.parse(fs.readFileSync(w.file, 'utf8')).sent;

(async () => {
  assert.equal(spend.LIMIT, 200000, 'лимит меняется только с разрешения владельца');

  let w = world(0, [200]);
  await run(w, ['Hallo', 'Danke']);
  assert.deepEqual(w.onAir, [5, 10], 'символы записаны до отправки');
  assert.equal(sent(w), 10);
  assert.throws(() => spend.open('second', w.file), /другая генерация/, 'две генерации сразу нельзя');
  w.ledger.close();
  const next = spend.open('next', w.file);
  assert.equal(next.sent, 10, 'счёт продолжается между запусками');
  next.close();

  w = world(0, [429, 'net', 503, 200]);
  await run(w, ['Hallo']);
  assert.equal(sent(w), 20, 'повторы посчитаны');
  assert.deepEqual(w.waits, [2000, 4000, 8000]);
  w = world(0, [reply(429, '', { 'retry-after': '30' }), 200]);
  await run(w, ['Hallo']);
  assert.deepEqual(w.waits, [30000], 'Retry-After соблюдается');

  w = world(0, [503]);
  await assert.rejects(run(w, ['Hallo', 'Danke']), /попыток: 4/);
  assert.equal(w.onAir.length, azure.ATTEMPTS, 'после неудачи следующий текст не отправляется');
  for (const [r, requests] of [[401, 1], [400, 1], ['net', 4]]) {
    w = world(0, [r]);
    await assert.rejects(run(w, ['Hallo']), e => !e.message.includes(KEY), 'ключ не попадает в ошибку');
    assert.equal(w.onAir.length, requests);
  }
  w = world(0, [reply(200, 'oops'), 200]);
  await run(w, ['Hallo']);
  assert.equal(w.onAir.length, 2, 'не mp3 — повтор');

  w = world(spend.LIMIT - 8, [200]);
  await assert.rejects(run(w, ['Hallo', 'Danke']), /Ничего не отправлено/);
  assert.equal(w.onAir.length, 0, 'план больше остатка не начинается');
  w = world(spend.LIMIT - 8, [503, 200]);
  await assert.rejects(run(w, ['Hallo']), /лимит/);
  assert.equal(w.onAir.length, 1, 'повтор тоже упирается в лимит');
  assert.equal(sent(w), spend.LIMIT - 3);
  w = world(spend.LIMIT - 5, [200]);
  await run(w, ['Hallo']);
  assert.equal(sent(w), spend.LIMIT, 'ровно до лимита можно');

  assert.throws(() => spend.open('x', path.join(tmp, 'none.json')), /не читается/, 'пропавший счётчик — не ноль');
  const broken = path.join(tmp, 'broken.json');
  fs.writeFileSync(broken, JSON.stringify({ sent: 5, runs: [{ chars: 100 }] }));
  assert.throws(() => spend.open('x', broken), /повреждён/);
  spend.read();

  assert.equal(azure.billable({ text: 'a & b' }), 9);
  assert.match(azure.ssml({ voice: 'v', text: 'a < b' }), /<voice name="v">a &lt; b<\/voice>/);
  assert.throws(() => azure.client({}), /Нет AZURE/);

  // The tag that slows the voice down is billed and counted too
  assert.match(azure.ssml({ voice: 'v', text: 'Hallo', rate: '-10%' }), /<voice name="v"><prosody rate="-10%">Hallo<\/prosody><\/voice>/);
  assert.equal(azure.billable({ text: 'Hallo', rate: '-10%' }), 5 + '<prosody rate="-10%"></prosody>'.length);
  w = world(0, [200]);
  await w.client.speak({ voice: 'v', text: 'Hallo', rate: '-10%' }, w.ledger);
  assert.equal(sent(w), azure.billable({ text: 'Hallo', rate: '-10%' }));
  assert.match(azure.ssml({ voice: 'v', text: 'Hallo', style: 'audiobook' }), /<mstts:express-as style="audiobook">Hallo<\/mstts:express-as>/);

  // HD voices cost more; a run may have its own ceiling in dollars
  const f = ledgerFile(100), hd = spend.open('hd', f, 0.001);
  hd.charge(40, spend.USD_PER_MILLION_HD);
  assert.throws(() => hd.charge(10, spend.USD_PER_MILLION_HD), /потолок/);
  hd.close();
  assert.equal(hd.run.usd, 0.00088);
  assert.equal(spend.read(f).sent, 140);
  assert.equal(spend.spentUsd(spend.read(f)).toFixed(5), (0.0015 + 0.00088).toFixed(5));

  {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dm-listen-')), 'spent.json');
    fs.writeFileSync(file, '{"sent":0,"runs":[]}');
    const l = spend.open('listen', file);
    l.chargeSeconds(9000);                                   // $0.90
    assert.throws(() => l.chargeSeconds(1100), /потолок/, 'распознавание не дороже $1 за всё время');
    l.close();
    assert.deepEqual([spend.read(file).listen.requests, spend.read(file).sent], [1, 0]);
  }
  const a1Trial = build.a1Plan();
  assert.equal(new Set(a1Trial.files.map(f => f.file)).size, a1Trial.files.length, 'второй дубль слова — отдельный файл');

  const book = build.bookPlan();
  assert.equal(book.chapters.length, 4);
  const size = n => book.chapters.slice(0, n).flatMap(c => c.paragraphs.flat()).length;
  assert.equal(book.files.length, 4 * size(4) + 6 * size(1), 'предложение — один файл');
  assert.equal(new Set(book.files.map(f => f.file)).size, book.files.length);
  assert.ok(book.files.some(f => f.text.length > 400), 'длинные предложения не режутся');

  // Plans never touch the network
  const realFetch = globalThis.fetch, out = [];
  globalThis.fetch = () => { throw new Error('план полез в сеть'); };
  await build.main(['--dry-run', 'a1'], s => out.push(s));
  await build.main(['--samples'], s => out.push(s));
  await build.main(['--book'], s => out.push(s));
  globalThis.fetch = realFetch;
  assert.match(out.join('\n'), /Отправить: .*символов, \$/);
  await assert.rejects(build.main(['--sample']), /Не понимаю/);

  const rows = collect();
  const a1 = new Set(rows.filter(r => r.level === 'a1').map(r => r.text));
  for (const t of [...build.PHRASES, ...build.WORDS, ...a1Trial.texts.map(t => t.text)]) assert.ok(a1.has(t), `образец не из A1: ${t}`);
  assert.deepEqual([...new Set(rows.map(r => r.level))].sort(), ['a1', 'a2', 'b1', 'b2', 'sz']);
  assert.ok(unique(rows).some(r => r.slot === 'f3'), 'в сценах до трёх женщин');
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('PASS audio build: spending guard, retries, key hygiene, plans');
})().catch(e => { console.error(e); process.exitCode = 1; });
