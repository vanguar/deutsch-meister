'use strict';
/* Records everything the app says (tools/audio/catalog.js) into data/audio.
     node tools/audio/make.js 1            stage 1: what is missing and its price; sends nothing
     node tools/audio/make.js 1 --yes      records, checks, records bad clips again, writes the lists
     node tools/audio/make.js --lists      writes the lists from the files that are ready
     node tools/audio/make.js --check      files and lists agree; no network, no ffmpeg
   A clip is data/audio/<2 letters>/<hash of voice and text>.mp3. Recognised
   words and levels are in tools/audio/work/state.json (in git: the lists are made
   from it), raw recordings stay in work/raw (not in git); clips that still sound
   wrong after two retakes are named in tools/audio/bad.json. Needs ffmpeg. */
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const spend = require('./spend.js'), azure = require('./azure.js');
const { align, similar } = require('./align.js');
const { ROOT, clean } = require('./texts.js');
const { VOICES, MAIN, SAY, lists, spoken } = require('./catalog.js');
const Voice = require('../../js/voice.js');

const OUT = path.join(ROOT, 'data/audio'), WORK = path.join(__dirname, 'work');
const STATE = path.join(WORK, 'state.json'), BAD = path.join(__dirname, 'bad.json');
const PARALLEL = 10, TAKES = 3;
const FRAME = 144, IN_FRAME = 576, RATE = 24000;   // mp3 24 kHz, 48 kbit/s: every frame has one size
const LEVEL = -20.3;                               // dB of the sounding part, the same for all clips

const finger = mp3 => crypto.createHash('sha1').update(mp3).digest('hex').slice(0, 8);
const clipFile = hash => path.join(OUT, hash.slice(0, 2), hash + '.mp3');
const seconds = mp3 => mp3.length / FRAME * IN_FRAME / RATE;
const num = n => n.toLocaleString('ru-RU').replace(/\s/g, ' ');
const readJson = (f, none) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : none);
function writeFile(f, data) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f + '.tmp', data);
  fs.renameSync(f + '.tmp', f);
}

function decode(mp3) {
  return new Promise((ok, no) => {
    const p = spawn('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-f', 'f32le', '-ac', '1', '-ar', String(RATE), 'pipe:1']), out = [];
    p.stdout.on('data', d => out.push(d));
    p.on('error', no);
    p.on('close', code => {
      const b = Buffer.concat(out);
      if (code) no(new Error('ffmpeg: код ' + code)); else ok(new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)));
    });
    p.stdin.on('error', () => {});
    p.stdin.end(mp3);
  });
}

/* Azure leaves up to a second of silence. Whole frames are cut, so the sound is
   not encoded again. The end is found at −54 dB with 0.15 s to spare: a final
   -t, -ch or -s is quiet but far above that. Four frames stay in front: an mp3
   frame may borrow bytes from the ones before it. */
async function trim(mp3) {
  if (mp3.length % FRAME || mp3[0] !== 0xff) throw new Error('Неожиданный формат mp3');
  const pcm = await decode(mp3);
  let a = 0, z = pcm.length - 1;
  while (a < z && Math.abs(pcm[a]) < 0.003) a++;
  while (z > a && Math.abs(pcm[z]) < 0.002) z--;
  const first = Math.max(0, Math.floor(a / IN_FRAME) - 4);
  const last = Math.min(mp3.length / FRAME, Math.ceil((z + RATE * 0.15) / IN_FRAME) + 1);
  const part = pcm.subarray(a, z + 1);
  let peak = 0, sum = 0, n = 0;
  for (const x of part) { const v = Math.abs(x); if (v > peak) peak = v; if (v > 0.005) { sum += x * x; n++; } }
  const rms = n ? 10 * Math.log10(sum / n) : -99;
  const db = Math.min(LEVEL - rms, -1 - 20 * Math.log10(peak || 1));
  return { mp3: mp3.subarray(first * FRAME, last * FRAME), long: part.length / RATE, peak, db: Math.round(Math.max(-9, Math.min(9, db)) * 10) / 10 };
}

/* One word cannot be checked by recognition reliably, its length can. */
function wrongSound(clip, s) {
  if (s.peak < 0.05) return 'пусто';
  if (s.long < Math.max(0.12, clip.say.length * 0.022)) return `слишком коротко: ${s.long.toFixed(2)} с`;
  if (clip.kind === 'word' && s.long > 1.1 + clip.say.length * 0.12) return `слишком длинно: ${s.long.toFixed(2)} с`;
  return '';
}
const enough = text => (text.length > 25 ? 0.88 : 0.75);

/* Every «voice + text» once, up to the given stage */
function wanted(all, stage) {
  const out = new Map();
  for (const list of all) for (const c of list.clips) {
    if (c.stage > stage) continue;
    for (const voice of list.cast ? [list.cast[c.who]] : Object.values(MAIN)) {
      const hash = Voice.clipHash(voice, c.text), old = out.get(hash);
      if (old) {
        if (old.text !== c.text || old.voice !== voice) throw new Error('Совпали хеши: ' + c.text + ' / ' + old.text);
        if (c.kind === 'text') old.kind = 'text';
        old.times = old.times || c.times;
        continue;
      }
      const say = ((SAY[voice] || {})[c.text]) || spoken(c.text);
      out.set(hash, { hash, voice, text: c.text, say, kind: c.kind, times: c.times });
    }
  }
  return [...out.values()];
}

/* Recognition takes «Faustregel:» for the name of a speaker and leaves it out,
   so a clip that was checked by its beginning is marked fine by hand. */
function judge(c, s) {
  if (s.fine) { s.bad = ''; return; }
  const heard = s.heard.map(w => w.text).join(' ');
  s.score = similar(c.say, heard);
  s.bad = s.score < enough(c.say) ? 'услышано: ' + heard : '';
}

async function pool(items, work) {
  let i = 0, failed = 0, stop = null;
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    while (i < items.length && !stop) {
      const item = items[i++];
      try { await work(item); } catch (e) {
        if (/Стоп|лимит|потолок/i.test(e.message) || ++failed > 15) stop = e; else console.log('  ошибка:', item.text.slice(0, 40), e.message);
      }
    }
  }));
  if (stop) throw stop;
}

async function record(all, stage, send, log) {
  const state = readJson(STATE, {}), clips = wanted(all, stage);
  const item = c => ({ text: c.say, voice: VOICES[c.voice], price: spend.USD_PER_MILLION_HD });
  // The rules may have changed since the words were recognised
  for (const c of clips) if ((state[c.hash] || {}).heard && c.kind === 'text') judge(c, state[c.hash]);
  const missing = clips.filter(c => !fs.existsSync(clipFile(c.hash)) && !(state[c.hash] || {}).out);
  const chars = missing.reduce((n, c) => n + azure.billable(item(c)), 0), data = spend.read();
  log(`Этап ${stage}: ${num(clips.length)} записей, нет ${num(missing.length)}. Отправить ${num(chars)} символов, ${spend.money(chars * spend.USD_PER_MILLION_HD / 1e6)}.`);
  log(`За всё время: ${num(data.sent)} из ${num(spend.LIMIT)} символов, ${spend.money(spend.spentUsd(data))} из ${spend.money(spend.TOTAL_USD)} вместе с распознаванием.`);
  if (!send) return log('Это только план. Отправить: добавь --yes');

  const client = azure.client(), ledger = spend.open('stage ' + stage);
  let saved = Date.now();
  const save = () => { writeFile(STATE, JSON.stringify(state)); saved = Date.now(); };
  const take = async c => {
    const old = state[c.hash], raw = await client.speak(item(c), ledger), s = await trim(raw);
    const now = { v: finger(s.mp3), db: s.db, long: s.long, tries: ((old || {}).tries || 0) + 1, bad: wrongSound(c, s) };
    if (c.kind === 'text' && !now.bad) await hear(c, now, s.mp3);
    // A retake replaces the clip only if it is better
    if (!old || !now.bad || (old.bad && (now.score || 0) > (old.score || 0))) {
      writeFile(path.join(WORK, 'raw', c.hash + '.mp3'), raw);
      writeFile(clipFile(c.hash), s.mp3);
      state[c.hash] = now;
    } else old.tries = now.tries;
    if (Date.now() - saved > 20000) save();
  };
  const hear = async (c, s, mp3) => {
    s.heard = await client.listen(mp3, seconds(mp3), ledger).catch(e => { if (/не распознаны/.test(e.message)) return []; throw e; });
    judge(c, s);
  };
  try {
    let done = 0;
    await pool(missing, async c => { await take(c); if (++done % 200 === 0) log(`  ${done} из ${missing.length}`); });
    // Files that came without a state (made before this tool), or never heard
    await pool(clips.filter(c => { const s = state[c.hash]; return fs.existsSync(clipFile(c.hash)) && (!s || (c.kind === 'text' && !s.heard && !s.bad)); }), async c => {
      const mp3 = fs.readFileSync(clipFile(c.hash)), t = await trim(mp3);
      const s = state[c.hash] = { tries: 1, ...state[c.hash], v: finger(mp3), db: t.db, long: t.long, bad: wrongSound(c, t) };
      if (c.kind === 'text' && !s.bad) await hear(c, s, mp3);
    });
    for (let n = 2; n <= TAKES; n++) {
      const again = clips.filter(c => (state[c.hash] || {}).bad && state[c.hash].tries < n);
      if (again.length) log(`  перезаписываю ${again.length}, попытка ${n}`);
      await pool(again, take);
    }
  } finally {
    save();
    log(`Отправлено сейчас: ${num(ledger.run.chars)} символов, ${ledger.run.requests} запросов, ${spend.money(ledger.run.usd)}. За всё время: ${spend.money(ledger.usd)}.`);
    ledger.close();
  }
  // Silence, or a text that lost its words, is worse than the old voice
  const bad = clips.filter(c => (state[c.hash] || {}).bad);
  for (const c of bad) {
    const s = state[c.hash];
    s.out = s.bad === 'пусто' || (c.kind === 'text' && s.score < 0.7);
    if (s.out && fs.existsSync(clipFile(c.hash))) fs.unlinkSync(clipFile(c.hash));
  }
  save();
  writeFile(BAD, JSON.stringify(bad.map(c => ({ voice: c.voice, text: c.text, why: state[c.hash].bad, score: state[c.hash].score, out: state[c.hash].out || undefined })), null, 1) + '\n');
  log(`Под вопросом ${bad.length} (tools/audio/bad.json), из них без файла ${bad.filter(c => state[c.hash].out).length}.`);
  writeLists(all, log);
}

const names = list => (list.cast ? [''] : Object.keys(MAIN)).map(g => ({ g, file: path.join(OUT, list.section, list.id + (g && '-' + g) + '.json') }));

/* A list appears when its section is recorded: a few common words that other
   sections brought are not a voice of a book. */
function recorded(list, clips) {
  const main = list.clips.some(c => c.kind === 'text') ? list.clips.filter(c => c.kind === 'text') : list.clips;
  return main.filter(c => clips.has(c)).length >= main.length * 0.9;
}

function writeLists(all, log) {
  const state = readJson(STATE, {});
  let files = 0, rows = 0;
  for (const list of all) for (const { g, file } of names(list)) {
    const clips = {}, have = new Set();
    for (const c of list.clips) {
      const voice = g ? MAIN[g] : list.cast[c.who], hash = Voice.clipHash(voice, c.text), s = state[hash];
      if (!s || s.out || !fs.existsSync(clipFile(hash))) continue;
      clips[hash] = [s.v, s.db];
      if (c.times) clips[hash].push(align(c.text, s.heard || [], s.long).times);
      have.add(c);
    }
    if (!recorded(list, have)) { fs.rmSync(file, { force: true }); continue; }
    rows += have.size;
    writeFile(file, JSON.stringify(g ? { voice: MAIN[g], clips } : { cast: list.cast, clips }) + '\n');
    files++;
  }
  log(`Списков ${files}, строк ${num(rows)}.`);
}

function check(all, log) {
  const need = (ok, why) => { if (!ok) throw new Error('Готовая озвучка: ' + why); };
  const seen = new Map(), known = new Set();
  let without = 0;
  for (const list of all) for (const { g, file } of names(list)) {
    if (!fs.existsSync(file)) continue;
    known.add(path.relative(OUT, file));
    const data = JSON.parse(fs.readFileSync(file, 'utf8')), left = new Set(Object.keys(data.clips));
    need(g ? data.voice === MAIN[g] : JSON.stringify(data.cast) === JSON.stringify(list.cast), 'другие голоса: ' + file);
    for (const c of list.clips) {
      const hash = Voice.clipHash(g ? MAIN[g] : list.cast[c.who], c.text), row = data.clips[hash];
      if (!row) { without++; continue; }
      left.delete(hash);
      if (!seen.has(hash)) {
        const mp3 = fs.existsSync(clipFile(hash)) ? fs.readFileSync(clipFile(hash)) : Buffer.alloc(0);
        need(azure.isMp3(mp3), `пропал или испорчен файл ${hash}.mp3: ${c.text.slice(0, 50)}`);
        seen.set(hash, { v: finger(mp3), long: seconds(mp3) });
      }
      const mp3 = seen.get(hash);
      need(row[0] === mp3.v && Math.abs(row[1]) <= 9, `список не от того файла: ${c.text.slice(0, 50)}`);
      if (c.times) {
        const n = (clean(c.text).match(require('./align.js').WORD_RE) || []).length;
        need(row[2] && row[2].length === n && row[2].every((t, i) => t >= (row[2][i - 1] || 0) && t / 100 <= mp3.long), `время слов: ${c.text.slice(0, 50)}`);
      }
    }
    need(!left.size, `в списке ${path.basename(file)} есть звук к тексту, которого больше нет (${left.size}): запусти make.js --lists`);
  }
  for (const f of fs.readdirSync(OUT, { recursive: true }).map(String)) {
    // While a recording is going on, its files are not in the lists yet
    if (f.endsWith('.mp3')) need(seen.has(path.basename(f, '.mp3')) || fs.existsSync(spend.FILE + '.lock'), 'лишний файл: ' + f);
    else if (f.endsWith('.json')) need(known.has(f), 'лишний список: ' + f);
  }
  log(`PASS готовая озвучка: ${num(seen.size)} файлов, ${known.size} списков; строк без звука (читает прежний голос): ${num(without)}`);
}

if (require.main === module) {
  const args = process.argv.slice(2), stage = Number(args[0]);
  (async () => {
    if (args[0] === '--check') return check(lists(), console.log);
    if (args[0] === '--lists') return writeLists(lists(), console.log);
    if (!(stage >= 1 && stage <= 5) || args.slice(1).some(a => a !== '--yes')) throw new Error('make.js <этап 1–5> [--yes] | --lists | --check');
    await record(lists(), stage, args.includes('--yes'), console.log);
  })().catch(e => { console.error(e.message); process.exitCode = 1; });
}
module.exports = { trim, wrongSound, wanted, writeLists, check };
