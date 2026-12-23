'use strict';
/* From the recorded sentences of a book to data/audio.
     node tools/audio/book.js           plan and cost of the word times; sends nothing
     node tools/audio/book.js --yes     trims, finds the word times, writes data/audio
     node tools/audio/book.js --check   files, lists and texts agree; no network, no ffmpeg
   The recordings come from build.js --book. Word times are taken from the final
   trimmed file by Azure fast transcription and kept by the fingerprint of the
   sound, so a new recording always gets new times. Needs ffmpeg in PATH. */
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { execFileSync, spawnSync } = require('node:child_process');
const spend = require('./spend.js');
const azure = require('./azure.js');
const { align, words } = require('./align.js');
const { bookPlan, SAMPLES } = require('./build.js');
const { ROOT } = require('./texts.js');
const ReaderAudio = require('../../js/reader-audio.js');

const ID = 'bremer';
const VOICES = { f: 'Seraphina-HD', m: 'Florian-HD' };
const OUT = path.join(ROOT, 'data/audio');
const HEARD = path.join(SAMPLES, 'heard.json');      // paid results, by fingerprint
const FRAME = 144, SAMPLES_IN_FRAME = 576, RATE = 24000;   // mp3 24 kHz, 48 kbit/s: every frame has one size
const LOUDNESS = -22;                                // LUFS both voices are brought to; higher would clip the peaks

const listFile = g => path.join(OUT, 'books', `${ID}-${g}.json`);
const readList = g => JSON.parse(fs.readFileSync(listFile(g), 'utf8'));
const clipFile = hash => path.join(OUT, hash.slice(0, 2), hash + '.mp3');
const finger = mp3 => crypto.createHash('sha1').update(mp3).digest('hex').slice(0, 8);

function decode(mp3) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-f', 'f32le', '-ac', '1', '-ar', String(RATE), 'pipe:1'],
    { input: mp3, maxBuffer: 1 << 28 });
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
}

/* Azure leaves up to a second of silence. Whole frames are cut, the sound is
   not encoded again. Four quiet frames stay in front: an mp3 frame may borrow
   bytes from the two before it. */
function trim(mp3) {
  if (mp3.length % FRAME || mp3[0] !== 0xff) throw new Error('Неожиданный формат mp3');
  const pcm = decode(mp3);
  let a = 0, z = pcm.length - 1;
  while (a < z && Math.abs(pcm[a]) < 0.003) a++;
  while (z > a && Math.abs(pcm[z]) < 0.003) z--;
  const first = Math.max(0, Math.floor(a / SAMPLES_IN_FRAME) - 4);
  const last = Math.min(mp3.length / FRAME, Math.ceil((z + RATE * 0.1) / SAMPLES_IN_FRAME) + 1);
  return mp3.subarray(first * FRAME, last * FRAME);
}

function loudness(files) {
  const list = path.join(SAMPLES, 'loudness.txt');
  fs.writeFileSync(list, files.map(f => `file '${f.replace(/\\/g, '/')}'`).join('\n'));
  const out = spawnSync('ffmpeg', ['-hide_banner', '-f', 'concat', '-safe', '0', '-i', list, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  fs.unlinkSync(list);
  const tail = out.slice(out.lastIndexOf('Summary:'));
  return { lufs: Number(/I:\s+(-?[\d.]+) LUFS/.exec(tail)[1]), peak: Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(tail)[1]) };
}

function clips() {
  const plan = bookPlan(), chapterOf = new Map();
  plan.chapters.forEach((c, i) => c.paragraphs.flat().forEach(t => chapterOf.set(t, i)));
  return Object.entries(VOICES).flatMap(([g, key]) => plan.files.filter(f => f.key === key).map(f => {
    const raw = path.join(SAMPLES, f.file);
    if (!fs.existsSync(raw)) throw new Error('Не записано: node tools/audio/build.js --book');
    const mp3 = trim(fs.readFileSync(raw));
    return { g, text: f.text, chapter: chapterOf.get(f.text), hash: ReaderAudio.clipHash(key, f.text), mp3, v: finger(mp3), seconds: mp3.length / FRAME * SAMPLES_IN_FRAME / RATE };
  }));
}

async function build(send, log) {
  const all = clips();
  const heard = fs.existsSync(HEARD) ? JSON.parse(fs.readFileSync(HEARD, 'utf8')) : {};
  const todo = all.filter(c => !heard[c.v]);
  const seconds = todo.reduce((n, c) => n + c.seconds, 0);
  log(`Время слов: ${todo.length} файлов, ${(seconds / 60).toFixed(1)} мин звука, ${spend.money(seconds * spend.USD_PER_HOUR / 3600)}. Потолок за всё время ${spend.money(spend.LISTEN_USD)}, потрачено ${spend.money((spend.read().listen || { usd: 0 }).usd)}.`);
  if (!send) return log('Это только план. Отправить: node tools/audio/book.js --yes');

  if (todo.length) {
    const client = azure.client(), ledger = spend.open('listen');
    try {
      for (const c of todo) {
        heard[c.v] = await client.listen(c.mp3, c.seconds, ledger);
        fs.writeFileSync(HEARD, JSON.stringify(heard));
      }
    } finally { ledger.close(); }
  }

  for (const c of all) {
    const file = clipFile(c.hash);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (!fs.existsSync(file) || finger(fs.readFileSync(file)) !== c.v) fs.writeFileSync(file, c.mp3);
  }
  fs.mkdirSync(path.join(OUT, 'books'), { recursive: true });
  for (const [g, key] of Object.entries(VOICES)) {
    const own = all.filter(c => c.g === g), { lufs, peak } = loudness(own.map(c => clipFile(c.hash)));
    const gain = Math.round((LOUDNESS - lufs) * 10) / 10;
    if (peak + gain > 0) throw new Error(`${key}: на такой громкости пики хрипят, снизь LOUDNESS`);
    const chapters = [...new Set(own.map(c => c.chapter))].map(n => loudness(own.filter(c => c.chapter === n).map(c => clipFile(c.hash))).lufs);
    log(`\n${key}: ${own.length} файлов, ${(own.reduce((n, c) => n + c.mp3.length, 0) / 1e6).toFixed(2)} МБ, ${(own.reduce((n, c) => n + c.seconds, 0) / 60).toFixed(1)} мин`);
    log(`  громкость по главам: ${chapters.join(', ')} LUFS; вся книга ${lufs}, пик ${peak}, усиление ${gain} дБ`);
    const list = {};
    for (const c of own) {
      const r = align(c.text, heard[c.v], c.seconds);
      list[c.hash] = [c.v, r.times];
      const note = [r.missing.length && 'не услышано: ' + r.missing.join(', '), r.extra.length && 'лишнее: ' + r.extra.join(', '), r.unlike.length && r.unlike.join('; ')].filter(Boolean).join(' | ');
      if (note) log(`  [${c.chapter + 1}] ${c.text.slice(0, 34)}… ${note}`);
    }
    fs.writeFileSync(listFile(g), JSON.stringify({ voice: key, gain, clips: list }) + '\n');
  }
  check(log);
}

function check(log) {
  const texts = bookPlan().chapters.flatMap(c => c.paragraphs.flat());
  const used = new Set();
  const need = (ok, why) => { if (!ok) throw new Error('Озвучка книги: ' + why); };
  need(ReaderAudio.BOOKS.join() === ID, 'список книг в js/reader-audio.js не совпадает');
  for (const g of Object.keys(VOICES)) {
    const list = readList(g);
    need(list.voice === VOICES[g], 'другой голос в списке ' + g);
    need(Object.keys(list.clips).length === texts.length, 'лишние или пропущенные предложения в списке ' + g);
    for (const text of texts) {
      const hash = ReaderAudio.clipHash(list.voice, text), row = list.clips[hash];
      need(row, `нет звука (${g}): ${text.slice(0, 50)}`);
      need(!used.has(hash), 'совпали хеши: ' + hash);
      used.add(hash);
      const mp3 = fs.existsSync(clipFile(hash)) ? fs.readFileSync(clipFile(hash)) : Buffer.alloc(0);
      need(azure.isMp3(mp3) && finger(mp3) === row[0], `файл ${hash}.mp3 пропал или не тот`);
      need(row[1].length === words(text).length, `время есть не у всех слов: ${text.slice(0, 50)}`);
      need(row[1].every((t, i) => t >= (row[1][i - 1] || 0) && t / 100 <= mp3.length / FRAME * SAMPLES_IN_FRAME / RATE), `время слов не по порядку: ${text.slice(0, 50)}`);
    }
  }
  const extra = fs.readdirSync(OUT, { recursive: true }).map(String).filter(f => f.endsWith('.mp3') && !used.has(path.basename(f, '.mp3')));
  need(!extra.length, 'файлы без предложения: ' + extra.slice(0, 5).join(', '));
  log(`PASS озвучка книги ${ID}: ${used.size} файлов, ${texts.length} предложений × ${Object.keys(VOICES).length} голоса`);
}

if (require.main === module) {
  const args = process.argv.slice(2);
  (async () => {
    if (args.some(a => !['--yes', '--check'].includes(a))) throw new Error('Режимы: без флагов — план, --yes, --check');
    if (args.includes('--check')) check(console.log); else await build(args.includes('--yes'), console.log);
  })().catch(e => { console.error(e.message); process.exitCode = 1; });
}
module.exports = { trim, check };
