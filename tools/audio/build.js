'use strict';
/* Recorded speech for the app (Azure Speech, tier S0).
     node tools/audio/build.js --dry-run [a1 a2 b1 b2 sz]   files, characters, MB; sends nothing
     node tools/audio/build.js --voices                     German voices of the region; free
     node tools/audio/build.js --samples                    plan of the voice samples; sends nothing
     node tools/audio/build.js --samples --yes              makes the missing samples
     node tools/audio/build.js --a1 [--yes]                 the same for the lesson voices on A1
     node tools/audio/build.js --book [--yes]               the same for the book trial
   --voices and --yes need AZURE_SPEECH_KEY and AZURE_SPEECH_REGION. */
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const spend = require('./spend.js');
const azure = require('./azure.js');
const { ROOT, LEVELS, collect, unique, clean, json } = require('./texts.js');

const SAMPLES = path.join(__dirname, 'samples');
const num = n => String(n).replace(/\B(?=(\d{3})+$)/g, ' ');
const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
// 48 kbit/s = 6000 bytes a second; pace measured on the voice samples, where
// a good part of the constant is the silence Azure adds at the end.
const bytes = text => 6000 * (1.53 + 0.05 * text.length);

// Adult voices of the plain Neural price. HD voices cost more, MAI ones are
// still previews, Gisela is a child.
const CANDIDATES = {
  f: ['Katja', 'Seraphina', 'Amala', 'Elke', 'Klarissa', 'Louisa', 'Maja', 'Tanja'],
  m: ['Conrad', 'Florian', 'Bernd', 'Christoph', 'Kasper', 'Killian', 'Klaus', 'Ralf']
};
const voiceId = name => `de-DE-${name}${/^(Seraphina|Florian)$/.test(name) ? 'Multilingual' : ''}Neural`;
const PHRASES = ['Wie heißt du?', 'Danke, gut! Und dir?', 'Entschuldigung, wo ist der Bahnhof?',
  'Ich möchte einen Kaffee, bitte', 'Herzlichen Glückwunsch zum Geburtstag!'];
const WORDS = ['Hallo', 'das Brötchen', 'das Frühstück', 'zwanzig', 'die Straße'];
const DIALOG = { id: 'a1-03', lines: 6 };
// The first book: every sentence is a file of its own, whole, whatever its length.
const HD = spend.USD_PER_MILLION_HD;
const BOOK = {
  id: 'bremer',
  maxUsd: 1,   // the owner's ceiling for one run
  // db: brings every voice to -22 LUFS on the page, or the loudest one would win.
  // chapters: how many to read. Speed «-10%» works for plain voices only.
  voices: [
    { key: 'Seraphina-HD', db: 2.1, label: 'Seraphina HD', g: 'f', voice: 'de-DE-Seraphina:DragonHDLatestNeural', price: HD, chapters: 4 },
    { key: 'Harper-MAI', db: -5.3, label: 'Harper HD (MAI)', g: 'f', voice: 'de-DE-Harper:MAI-Voice-2.1', style: 'audiobook', price: HD, chapters: 1 },
    { key: 'Seraphina', db: -0.7, label: 'Seraphina', g: 'f', voice: voiceId('Seraphina'), chapters: 1 },
    { key: 'Katja', db: -1, label: 'Katja', g: 'f', voice: voiceId('Katja'), chapters: 1 },
    { key: 'Katja-slow', db: -1, label: 'Katja −10%', g: 'f', voice: voiceId('Katja'), rate: '-10%', chapters: 4 },
    { key: 'Florian-HD', db: 0.9, label: 'Florian HD', g: 'm', voice: 'de-DE-Florian:DragonHDLatestNeural', price: HD, chapters: 4 },
    { key: 'Grant-MAI', db: -0.2, label: 'Grant HD (MAI)', g: 'm', voice: 'de-DE-Grant:MAI-Voice-2.1', style: 'audiobook', price: HD, chapters: 1 },
    { key: 'Florian', db: -0.8, label: 'Florian', g: 'm', voice: voiceId('Florian'), chapters: 1 },
    { key: 'Conrad', db: -1.3, label: 'Conrad', g: 'm', voice: voiceId('Conrad'), chapters: 1 },
    { key: 'Conrad-slow', db: -1.3, label: 'Conrad −10%', g: 'm', voice: voiceId('Conrad'), rate: '-10%', chapters: 4 }
  ]
};
// Lesson voices on A1 texts. An HD voice may read the same word differently,
// so its words are recorded twice. vol evens the loudness out (see BOOK.db).
const A1 = {
  maxUsd: 0.5,
  voices: [
    { key: 'Seraphina-HD', label: 'Seraphina HD', g: 'f', voice: 'de-DE-Seraphina:DragonHDLatestNeural', price: HD, takes: 2, vol: 1 },
    { key: 'Katja', label: 'Katja', g: 'f', voice: voiceId('Katja'), takes: 1, vol: 0.7 },
    { key: 'Louisa', label: 'Louisa', g: 'f', voice: voiceId('Louisa'), takes: 1, vol: 0.7 },
    { key: 'Florian-HD', label: 'Florian HD', g: 'm', voice: 'de-DE-Florian:DragonHDLatestNeural', price: HD, takes: 2, vol: 0.87 },
    { key: 'Conrad', label: 'Conrad', g: 'm', voice: voiceId('Conrad'), takes: 1, vol: 0.68 }
  ],
  words: ['das Brötchen', 'die Straße', 'der Freitag', 'die Geschwister', 'der Zucker', 'Hallo', 'zwanzig', 'übermorgen', 'fahren', 'links'],
  phrases: ['Wie heißt du?', 'Danke, gut! Und dir?', 'Um wie viel Uhr stehst du auf?', 'Zusammen oder getrennt?', 'Ich möchte einen Kaffee, bitte'],
  dialog: 'a1-05'
};
const fileName = (prefix, f) =>
  `${prefix}-${crypto.createHash('sha1').update([f.voice, f.rate, f.style, f.take > 1 && 'take ' + f.take, f.text].filter(Boolean).join('\n')).digest('hex').slice(0, 10)}.mp3`;
const chars = f => azure.billable(f);
const usd = f => chars(f) * (f.price || spend.USD_PER_MILLION) / 1e6;

function samplePlan() {
  const d = json(`data/dialogs/${DIALOG.id}.json`);
  const texts = [
    ...PHRASES.map(text => ({ kind: 'phrase', text })),
    ...WORDS.map(text => ({ kind: 'word', text })),
    ...d.lines.slice(0, DIALOG.lines).map(l => ({ kind: 'dialog', g: d.speakers[l.s].g, text: l.de }))
  ];
  // Every voice reads the whole dialog, so any two can be paired on the page.
  const files = [];
  for (const g of ['f', 'm']) for (const name of CANDIDATES[g]) for (const t of texts) {
    const f = { ...t, voice: voiceId(name) };
    files.push({ ...f, file: fileName(name, f) });
  }
  return { texts, files };
}

function a1Plan() {
  const d = json(`data/dialogs/${A1.dialog}.json`);
  const texts = [...A1.words.map(text => ({ kind: 'word', text })), ...A1.phrases.map(text => ({ kind: 'phrase', text })),
    ...d.lines.map(l => ({ kind: 'dialog', g: d.speakers[l.s].g, text: clean(l.de) }))];
  const files = A1.voices.flatMap(v => texts.flatMap(t => Array.from({ length: t.kind === 'word' ? v.takes : 1 }, (_, i) => {
    const f = { text: t.text, voice: v.voice, price: v.price, take: i + 1 };
    return { ...f, key: v.key, file: fileName('a1-' + v.key, f) };
  })));
  return { texts, files, voices: A1.voices };
}

function bookPlan() {
  const dir = `data/books/${BOOK.id}`;
  const chapters = fs.readdirSync(path.join(ROOT, dir)).filter(f => /^ch-\d+\.json$/.test(f)).sort().map(f => {
    const ch = json(`${dir}/${f}`);
    return { title: ch.title, paragraphs: ch.paragraphs.map(p => p.s.map(s => clean(s.de))) };
  });
  const files = BOOK.voices.flatMap(({ key, voice, rate, style, price, chapters: n }) =>
    chapters.slice(0, n).flatMap(ch => ch.paragraphs.flat()).map(text => {
      const f = { text, voice, rate, style, price };
      return { ...f, key, file: fileName(`${BOOK.id}-${key.replace('-slow', '')}`, f) };
    }));
  return { chapters, files };
}

function showCost(files, data, log) {
  const total = sum(files, chars);
  log(`Отправить: ${num(files.length)} файлов, ${num(total)} символов, ${spend.money(sum(files, usd))}`);
  for (const price of new Set(files.map(f => f.price || spend.USD_PER_MILLION))) {
    const own = files.filter(f => (f.price || spend.USD_PER_MILLION) === price);
    log(`  по $${price} за 1 млн: ${num(own.length)} файлов, ${num(sum(own, chars))} символов, ${spend.money(sum(own, usd))}`);
  }
  log(`Уже отправлено за всё время: ${num(data.sent)} из ${num(spend.LIMIT)} (${spend.money(spend.spentUsd(data))}). Будет ${num(data.sent + total)}, если без повторов.`);
}

/* Makes the files one by one. Stops at the first error that a retry did not
   cure; finished files stay, so the next run continues. */
async function generate({ files, dir, client, ledger, log, pause = 60 }) {
  const total = sum(files, chars);
  if (total > ledger.left) throw new Error(`Стоп: нужно ${num(total)} символов, до лимита осталось ${num(ledger.left)}. Ничего не отправлено.`);
  fs.mkdirSync(dir, { recursive: true });
  let done = 0;
  for (const f of files) {
    const mp3 = await client.speak(f, ledger);
    const target = path.join(dir, f.file);
    fs.writeFileSync(target + '.tmp', mp3);
    fs.renameSync(target + '.tmp', target);
    if (++done % 50 === 0 || done === files.length) log(`  ${done} из ${files.length}`);
    await new Promise(r => setTimeout(r, pause));
  }
}

function dryRun(levels, log) {
  const rows = collect().filter(r => levels.includes(r.level));
  const line = (name, list) => {
    const u = unique(list);
    const mb = (sum(u, r => bytes(r.text)) / 1e6).toFixed(1);
    log(`${name.padEnd(16)} ${num(u.length).padStart(6)} файлов ${num(sum(u, chars)).padStart(8)} символов ${mb.padStart(6)} МБ ${spend.money(sum(u, usd)).padStart(6)} / HD ${spend.money(sum(u, chars) * HD / 1e6)}`);
  };
  for (const level of levels) {
    const own = rows.filter(r => r.level === level);
    line(level.toUpperCase(), own);
    for (const s of new Set(own.map(r => r.section))) line('  ' + s, own.filter(r => r.section === s));
  }
  line('Без повторов', rows);
  log(`Уже отправлено за всё время: ${num(spend.read().sent)} из ${num(spend.LIMIT)}. Сейчас ничего не отправлено.`);
}

const ready = f => fs.existsSync(path.join(SAMPLES, f.file));

async function samples(what, send, log) {
  const plan = samplePlan(), book = bookPlan();
  const a1 = a1Plan();
  const files = { book, a1, samples: plan }[what].files;
  const missing = files.filter(f => !ready(f));
  if (what === 'a1') log(`Голоса для уроков: ${A1.voices.map(v => v.label).join(', ')}; готово ${files.length - missing.length} из ${files.length}.`);
  else log(what === 'book'
    ? `Книга ${BOOK.id}: ${BOOK.voices.map(v => v.label).join(', ')}; готово ${files.length - missing.length} из ${files.length}.`
    : `Образцы: ${CANDIDATES.f.length} женских и ${CANDIDATES.m.length} мужских голосов по ${plan.texts.length} текстов, готово ${files.length - missing.length} из ${files.length}.`);
  showCost(missing, spend.read(), log);
  if (!send) return log('Это только план. Отправить: node tools/audio/build.js --' + what + ' --yes');
  const maxUsd = { book: BOOK.maxUsd, a1: A1.maxUsd }[what] || Infinity;
  if (sum(missing, usd) > maxUsd) throw new Error(`Стоп: дороже потолка ${spend.money(maxUsd)}. Ничего не отправлено.`);
  if (missing.length) {
    const client = azure.client();
    const known = new Set((await client.voices()).map(v => v.ShortName));
    const gone = [...new Set(missing.map(f => f.voice))].filter(v => !known.has(v));
    if (gone.length) throw new Error('В этом регионе нет голосов: ' + gone.join(', '));
    const ledger = spend.open(what === 'book' ? 'book ' + BOOK.id : what, spend.FILE, maxUsd);
    try {
      await generate({ files: missing, dir: SAMPLES, client, ledger, log });
    } finally {
      log(`Отправлено сейчас: ${num(ledger.run.chars)} символов, ${ledger.run.requests} запросов, ${spend.money(ledger.run.usd)}. За всё время: ${num(ledger.sent)}.`);
      ledger.close();
    }
  }
  if (what === 'a1') {
    fs.writeFileSync(path.join(SAMPLES, 'a1.html'), require('./a1_page.js').page(a1));
    return log('Страница: ' + path.relative(ROOT, path.join(SAMPLES, 'a1.html')));
  }
  const page = path.join(SAMPLES, 'index.html');
  const withBook = book.files.every(ready);
  // A page opened from disk may not fetch files, so the book sound comes as a script.
  if (withBook) for (const { key } of BOOK.voices) {
    const sound = Object.fromEntries(book.files.filter(f => f.key === key)
      .map(f => [f.text, fs.readFileSync(path.join(SAMPLES, f.file)).toString('base64')]));
    fs.writeFileSync(path.join(SAMPLES, `book-${key}.js`), `(window.BOOK_SOUND=window.BOOK_SOUND||{})[${JSON.stringify(key)}]=${JSON.stringify(sound)};\n`);
  }
  fs.writeFileSync(page, require('./sample_page.js').page(plan, CANDIDATES, voiceId, withBook ? { chapters: book.chapters, voices: BOOK.voices.map(({ key, label, g, db, chapters }) => ({ key, label, g, db, chapters })) } : null));
  log('Страница: ' + path.relative(ROOT, page));
}

async function main(args, log = console.log) {
  const flags = args.filter(a => a.startsWith('--')), levels = args.filter(a => !a.startsWith('--'));
  const bad = [
    ...flags.filter(f => !['--dry-run', '--voices', '--samples', '--a1', '--book', '--yes'].includes(f)),
    ...levels.filter(l => !LEVELS.includes(l))
  ];
  if (bad.length) throw new Error('Не понимаю: ' + bad.join(' '));
  if (flags.includes('--dry-run')) return dryRun(levels.length ? levels : LEVELS, log);
  if (flags.includes('--voices')) {
    for (const v of await azure.client().voices()) log(`${v.ShortName} | ${v.Gender} | ${v.VoiceType} | ${v.Status}`);
    return;
  }
  for (const what of ['samples', 'a1', 'book']) if (flags.includes('--' + what)) return samples(what, flags.includes('--yes'), log);
  throw new Error('Режимы: --dry-run [уровни], --voices, --samples [--yes], --a1 [--yes], --book [--yes]');
}

if (require.main === module) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });
module.exports = { SAMPLES, main, generate, samplePlan, a1Plan, bookPlan, PHRASES, WORDS };
