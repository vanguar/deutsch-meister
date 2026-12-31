'use strict';
/* tools/audio: the spending guard, retries, key hygiene. No network. */
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const spend = require('./audio/spend.js'), azure = require('./audio/azure.js');
const { lists, spoken } = require('./audio/catalog.js'), { wanted, wrongSound } = require('./audio/make.js');
const { similar } = require('./audio/align.js');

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
const run = async (w, texts) => {
  for (const text of texts) await w.client.speak({ text, voice: 'v' }, w.ledger);
};
const sent = w => JSON.parse(fs.readFileSync(w.file, 'utf8')).sent;

(async () => {
  assert.deepEqual([spend.LIMIT, spend.TOTAL_USD], [1400000, 38], 'лимиты меняются только с разрешения владельца');

  let w = world(0, [200]);
  await run(w, ['Hallo', 'Danke']);
  assert.deepEqual(w.onAir, [5, 10], 'символы записаны до отправки');
  assert.equal(sent(w), 10);
  assert.throws(() => spend.open('second', w.file), /другая генерация/, 'две генерации сразу нельзя');
  w.ledger.close();
  const next = spend.open('next', w.file);
  assert.equal(next.sent, 10, 'счёт продолжается между запусками');
  next.close();

  w = world(0, [429, 'net', 200]);
  await run(w, ['Hallo']);
  assert.equal(sent(w), 15, 'повторы посчитаны');
  assert.deepEqual(w.waits, [2000, 4000]);
  w = world(0, [reply(429, '', { 'retry-after': '30' }), 200]);
  await run(w, ['Hallo']);
  assert.deepEqual(w.waits, [30000], 'Retry-After соблюдается');

  w = world(0, [503]);
  await assert.rejects(run(w, ['Hallo', 'Danke']), /попыток: 3/);
  assert.equal(w.onAir.length, azure.ATTEMPTS, 'после неудачи следующий текст не отправляется');
  for (const [r, requests] of [[401, 1], [400, 1], ['net', 3]]) {
    w = world(0, [r]);
    await assert.rejects(run(w, ['Hallo']), e => !e.message.includes(KEY), 'ключ не попадает в ошибку');
    assert.equal(w.onAir.length, requests);
  }
  w = world(0, [reply(200, 'oops'), 200]);
  await run(w, ['Hallo']);
  assert.equal(w.onAir.length, 2, 'не mp3 — повтор');

  w = world(spend.LIMIT - 8, [200]);
  await assert.rejects(run(w, ['Hallo', 'Danke']), /лимит/);
  assert.equal(w.onAir.length, 1, 'второй текст уже не помещается');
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

  // HD voices cost more; speech and recognition share one ceiling in dollars
  const f = ledgerFile(100), hd = spend.open('hd', f);
  hd.charge(40, spend.USD_PER_MILLION_HD);
  assert.equal(hd.run.usd, 0.00088);
  assert.equal(hd.usd.toFixed(5), (0.0015 + 0.00088).toFixed(5));
  hd.chargeSeconds((spend.TOTAL_USD - 0.172) / spend.USD_PER_HOUR * 3600);   // 17 cents below the ceiling
  assert.throws(() => hd.chargeSeconds(3600), /потолок/);
  assert.throws(() => hd.charge(10000, spend.USD_PER_MILLION_HD), /потолок/);
  hd.close();
  assert.deepEqual([spend.read(f).sent, spend.read(f).listen.requests], [140, 1], 'отказ не записан как трата');
  assert.equal(spend.open('again', f).usd.toFixed(2), (spend.TOTAL_USD - 0.17).toFixed(2), 'потолок общий для всех запусков');

  // What the app says
  const all = lists(), texts = new Map(all.map(l => [l.section + '/' + l.id, l]));
  assert.ok(['lessons/a1-01', 'vocab/a1', 'dialogs/a1-01', 'books/bremer', 'lid/questions'].every(k => texts.has(k)));
  for (const l of all.filter(l => l.cast)) {
    assert.equal(new Set(Object.values(l.cast)).size, Object.keys(l.cast).length, l.id + ': голоса не повторяются');
    assert.ok(l.clips.every(c => l.cast[c.who]), l.id + ': у каждой реплики есть голос');
  }
  const files = wanted(all, 5);
  assert.equal(new Set(files.map(x => x.hash)).size, files.length);
  assert.ok(files.every(x => x.say && !/[\u0400-\u04ff→()‹›+]/.test(x.say.replace(/[‹›()]/g, ''))), 'вслух не читаются пометы и стрелки');
  assert.deepEqual(['machen → gemacht', 'umziehen (sich)', 'ihr (её, их)', 'denken an (+A)', '50 km/h', 'statt / anstatt'].map(spoken),
    ['machen, gemacht', 'sich umziehen', 'ihr', 'denken an', '50 km/h', 'statt, anstatt']);

  // Recognition writes numbers in digits, and that is not a mistake
  for (const [a, b] of [['Es ist halb sieben', 'Es ist 6:30 Uhr.'], ['Das macht zehn Euro fünfzig', 'Das macht 10,50€.'], ['Heute ist der fünfzehnte Mai', 'Heute ist der 15. Mai.']]) assert.equal(similar(a, b), 1, a);
  assert.ok(similar('Ich gehe nach Hause', 'Ich gehe') < 0.7);
  assert.equal(wrongSound({ say: 'gehen', kind: 'word' }, { peak: 0.5, long: 0.4 }), '');
  assert.match(wrongSound({ say: 'gehen', kind: 'word' }, { peak: 0.01, long: 0.4 }), /пусто/);
  assert.match(wrongSound({ say: 'gehen', kind: 'word' }, { peak: 0.5, long: 0.05 }), /коротко/);
  assert.match(wrongSound({ say: 'gehen', kind: 'word' }, { peak: 0.5, long: 3 }), /длинно/);

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('PASS audio build: spending guard, retries, key hygiene, plans');
})().catch(e => { console.error(e); process.exitCode = 1; });
