'use strict';
/* Recorded speech without a browser: js/tts.js + js/reader-speak.js in a vm with
   a fake network and Web Audio, the word alignment, and the files themselves. */
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const RA = require('../js/voice.js');
const { align } = require('./audio/align.js');
const { check } = require('./audio/make.js');
const { lists } = require('./audio/catalog.js');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));

// files: url → 'ok' | 'missing' | 'broken' | 'slow' | 'cut' (no connection) | milliseconds.
// The old voice is speechSynthesis.
function boot(files = {}, recorded = () => [], userAgent = 'Chrome') {
  const log = { fetch: [], played: [], spoken: [], toasts: 0, stopped: 0 };
  const t0 = Date.now();
  class Ctx {
    constructor() { this.state = 'running'; this.destination = {}; }
    get currentTime() { return (Date.now() - t0) / 1000; }
    resume() {}
    createGain() { return { gain: { value: 1 }, connect() {} }; }
    decodeAudioData(ab, ok, no) { if (ab.url && files[ab.url] === 'broken') no(new Error('decode')); else ok({ duration: 0.2, url: ab.url }); }
    createBufferSource() {
      const s = { playbackRate: { value: 1 }, connect(to) { s.vol = to.gain; }, stop() { s.off = true; log.stopped++; },
        start() { log.played.push({ url: s.buffer.url, gain: s.vol && s.vol.value }); setTimeout(() => { if (!s.off && s.onended) s.onended(); }, 200); } };
      return s;
    }
  }
  const voices = [{ name: 'Anna', lang: 'de-DE', localService: true }];
  const w = {
    navigator: { userAgent, onLine: true }, addEventListener() {}, console: { log() {}, warn() {} },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} }, localStorage: { getItem: () => null, setItem() {} },
    document: { addEventListener() {}, getElementById: () => null, createElement: () => ({ setAttribute() {}, classList: { add() {}, remove() {} } }), body: { appendChild() { log.toasts++; } } },
    speechSynthesis: { getVoices: () => voices, cancel() {}, speak(u) { log.spoken.push(u.text); setTimeout(() => { u.onstart(); u.onend(); }, 1); } },
    SpeechSynthesisUtterance: class { constructor(t) { this.text = t; } },
    AudioContext: Ctx, Audio: class { play() { return Promise.resolve(); } pause() {} addEventListener() {} removeEventListener() {} },
    fetch: async url => { log.fetch.push(url); await sleep(files[url] === 'slow' ? 60 : files[url] > 0 ? files[url] : 2); if (files[url] === 'cut') throw new TypeError('Failed to fetch'); return { ok: files[url] !== 'missing', status: 404, arrayBuffer: async () => ({ url, slice: () => ({ url }) }) }; },
    setTimeout, clearTimeout, setInterval, clearInterval, isFinite, encodeURIComponent
  };
  w.Voice = { clips: recorded };
  w.window = w;
  vm.createContext(w);
  vm.runInContext(read('js/tts.js') + read('js/reader-speak.js') + ';this.TTS=TTS;this.RS=ReaderSpeak;', w);
  return { log, TTS: w.TTS, RS: w.RS, w };
}
const clip = (url, gain = 0) => ({ url, gain, times: [0, 5, 10] });
const run = (RS, items, opts = {}) => new Promise(done => { RS.run(items, { kind: 'page', ...opts, onDone: done }); });

(async () => {
  // A long sentence plays as one file, evened out, and its clock runs forward
  {
    const { log, RS } = boot(), seconds = [], shown = [];
    const long = 'Wort '.repeat(80);
    const r = await run(RS, [{ text: long, clips: [clip('a', 6)] }, { text: 'zwei', clips: [clip('b')] }],
      { onProgress: (it, sec, c) => seconds.push([c.url, sec]), onItem: it => shown.push(it.text) });
    assert(r.ok);
    assert.deepEqual(log.played.map(p => p.url), ['a', 'b']);
    assert(Math.abs(log.played[0].gain - 1.995) < 0.01, '6 дБ = вдвое');
    assert.equal(log.spoken.length, 0);
    assert.deepEqual(shown, [long, 'zwei']);
    const own = seconds.filter(s => s[0] === 'a').map(s => s[1]);
    assert(own.length > 1 && own.every((s, i) => s >= (own[i - 1] || 0)));
    assert.equal(new Set(log.fetch).size, log.fetch.length, 'следующий файл качается один раз');
  }
  // Missing or broken file: spare voice, then the old voice with the old parts; no toast
  for (const state of ['missing', 'broken']) {
    const { log, RS } = boot({ a: state, b: state }), parts = [];
    const fallback = [{ text: 'erster Teil', page: 1 }, { text: 'zweiter Teil', page: 2 }];
    const r = await run(RS, [{ text: 'erster Teil zweiter Teil', clips: [clip('a'), clip('b')], fallback }, { text: 'danach', clips: [clip('c')] }],
      { onItem: it => parts.push(it.page) });
    assert(r.ok, state);
    assert.deepEqual(log.spoken, ['erster Teil', 'zweiter Teil']);
    assert.deepEqual(parts, [undefined, 1, 2, undefined]);
    assert.deepEqual(log.played.map(p => p.url), ['c']);
    assert.equal(log.toasts, 0);
  }
  {
    const { log, RS } = boot({ a: 'missing' });
    await run(RS, [{ text: 'eins', clips: [clip('a'), clip('b')] }]);
    assert.deepEqual([log.played.map(p => p.url), log.spoken], [['b'], []], 'играет запасной голос');
  }
  // stop() while the file is on its way: silence, and onEnd / onDone exactly once
  {
    const { log, RS, TTS } = boot({ a: 'slow' }), ends = [], done = [];
    TTS.playClip('a', { onEnd: r => ends.push(r.reason) });
    TTS.stop(); TTS.stop();
    RS.run([{ text: 'eins', clips: [clip('a')] }], { onDone: r => done.push(r.ok) });
    RS.stop();
    await sleep(120);
    assert.deepEqual([ends, done, log.played.length, log.spoken.length], [['interrupted'], [false], 0, 0]);
    TTS.playClip('b', { onEnd: r => ends.push(r.reason) });
    await sleep(50); TTS.stop(); await sleep(250);
    assert.deepEqual(ends, ['interrupted', 'interrupted']);
    assert.equal(log.stopped, 1);
    TTS.playClip('b', { onEnd: r => ends.push(r.reason) });
    TTS.speak('neu'); await sleep(50);
    assert.deepEqual([ends.length, log.spoken], [3, ['neu']], 'старый голос прерывает файл');
  }

  // Word times: misheard and lost words get a place, extra ones are reported
  const heard = (...w) => w.map(([text, start]) => ({ text, start, end: start + 0.3 }));
  let r = align("Da ward's still, und er jappte.", heard(['Da', 0.1], ['war', 0.5], ['es', 0.7], ['still,', 0.9], ['und', 1.5], ['jappte.', 2.1]), 2.6);
  assert.deepEqual([r.times.length, r.times[0], r.times[2], r.times[3], r.times[5]], [6, 10, 90, 150, 210]);
  assert(r.times[4] > 150 && r.times[4] < 210);
  assert.deepEqual([r.missing, r.extra], [['er'], ['es']]);
  r = align('eins zwei drei', [], 3);
  assert(r.times.every((t, i) => t >= (r.times[i - 1] || 0) && t <= 300), 'ничего не услышано — время всё равно по порядку');
  assert.deepEqual([RA.wordAt([10, 50, 90], 0), RA.wordAt([10, 50, 90], 0.5), RA.wordAt([10, 50, 90], 9)], [0, 1, 2]);
  assert.notEqual(RA.clipHash('a', 'Hallo'), RA.clipHash('b', 'Hallo'));

  // TTS.speak finds the recorded sound itself; a lost file gives way to the old voice
  {
    const { log, TTS } = boot({}, text => (text === 'Hallo' ? [clip('a')] : [])), ends = [];
    const say = (t, o) => new Promise(done => TTS.speak(t, { ...o, onEnd: x => { ends.push(x.ok); done(); } }));
    await say('Hallo'); await say('Neu'); await say('Hallo', { recorded: false });
    assert.deepEqual([log.played.map(p => p.url), log.spoken, ends], [['a'], ['Neu', 'Hallo'], [true, true, true]]);
  }
  {
    const { log, TTS } = boot({ a: 'missing' }, () => [clip('a')]), ends = [];
    await new Promise(done => TTS.speak('Hallo', { onEnd: x => { ends.push(x.ok); done(); } }));
    await sleep(30);
    assert.deepEqual([log.played.length, log.spoken, ends, log.toasts], [0, ['Hallo'], [true], 0]);
  }

  // Slow network. The device voice steps in after 3 s, after two late files at
  // once; what is ready still plays, and a quick file brings the recordings back.
  {
    const files = { a: 3600, b: 3600, c: 3600, d: 2 }, { log, TTS } = boot(files, text => [clip(text)]);
    const say = async (t, o) => { const t0 = Date.now(); let on; await new Promise(done => TTS.speak(t, { ...o, onStart: () => { on = Date.now() - t0; }, onEnd: done })); return on; };
    const span = { textContent: 'a', style: {} };
    const first = await say('a', { spans: [span] });
    assert(first >= 2900 && first < 3500, 'первый раз ждём 3 с: ' + first);
    assert.deepEqual([log.spoken, log.fetch], [['a'], ['a']], 'фраза с подсветкой: голос устройства, а не mp3 через ту же сеть');
    await say('b');
    const third = await say('c');
    assert(third < 700, 'третий раз не ждём: ' + third);
    await say('a');
    assert.deepEqual([log.played.map(p => p.url), log.spoken], [['a'], ['a', 'b', 'c']], 'докачанный файл играет и на плохой сети');
    await say('d');
    files.e = 1000;
    await say('e');
    assert.deepEqual([log.played.map(p => p.url), log.spoken.length, log.toasts], [['a', 'd', 'e'], 3, 0], 'сеть ожила — снова записи');
  }
  // The connection breaks: no waiting at all. A lost file is not a bad network
  {
    const { log, TTS } = boot({ a: 'cut' }, () => [clip('a')]), t0 = Date.now();
    await new Promise(done => TTS.speak('Hallo', { spans: [{ textContent: 'Hallo', style: {} }], onEnd: done }));
    assert(Date.now() - t0 < 500);
    assert.deepEqual([log.spoken, log.fetch], [['Hallo'], ['a']]);
  }
  {
    const { log, TTS } = boot({ a: 'missing' }, () => [clip('a')]);
    await new Promise(done => TTS.speak('Hallo', { spans: [{ textContent: 'Hallo', style: {} }], onEnd: done }));
    assert.deepEqual([log.spoken.length, log.played.length, log.fetch.length], [0, 1, 2], 'сеть хорошая: mp3 с подсветкой, как раньше');
  }
  // Telegram has no device voice: it waits for the recording
  {
    const { log, TTS } = boot({ a: 3600 }, () => [clip('a')], 'Telegram-Android');
    await new Promise(done => TTS.speak('Hallo', { onEnd: done }));
    assert.deepEqual([log.played.map(p => p.url), log.spoken, log.fetch], [['a'], [], ['a']]);
  }
  // Stop while waiting: nobody speaks later
  {
    const { log, TTS } = boot({ a: 3600 }, () => [clip('a')]), ends = [];
    TTS.speak('Hallo', { onEnd: r => ends.push(r.reason) });
    await sleep(100); TTS.stop(); await sleep(3900);
    assert.deepEqual([ends, log.spoken, log.played], [['interrupted'], [], []]);
  }
  // Stopped before the device voice began: its late timer must not cut off the next phrase
  {
    const { log, TTS, w } = boot(), cancels = [];
    w.speechSynthesis.speak = u => { log.spoken.push(u.text); if (u.text === 'zwei') setTimeout(() => u.onstart(), 1); };
    TTS.speak('eins'); TTS.speak('zwei');
    w.speechSynthesis.cancel = () => cancels.push(1);
    await sleep(900);
    assert.deepEqual([log.spoken, cancels.length, log.fetch], [['eins', 'zwei'], 0, []]);
  }
  // A queue loads three files ahead, in order, each once
  {
    const { log, RS } = boot(), ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    const all = run(RS, ids.map(u => ({ text: u, clips: [clip(u)] })));
    await sleep(120);
    assert.deepEqual(log.fetch, ['a', 'b', 'c', 'd']);
    await all;
    assert.deepEqual([log.fetch, log.played.map(p => p.url)], [ids, ids]);
  }

  check(lists(), () => {});     // every list agrees with its files
  console.log('PASS recorded books: queue, fallbacks, stop, word times, files');
})().catch(e => { console.error(e); process.exitCode = 1; });
