'use strict';
/* Recorded speech for the app (Azure Speech, tier S0).
     node tools/audio/build.js --dry-run [a1 a2 b1 b2 sz]   files, characters, MB; sends nothing
     node tools/audio/build.js --voices                     German voices of the region; free
     node tools/audio/build.js --samples                    plan of the voice samples; sends nothing
     node tools/audio/build.js --samples --yes              makes the missing samples
   --voices and --yes need AZURE_SPEECH_KEY and AZURE_SPEECH_REGION. */
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const spend = require('./spend.js');
const azure = require('./azure.js');
const { ROOT, LEVELS, collect, unique, json } = require('./texts.js');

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
    const hash = crypto.createHash('sha1').update(voiceId(name) + '\n' + t.text).digest('hex').slice(0, 10);
    files.push({ ...t, voice: voiceId(name), file: `${name}-${hash}.mp3` });
  }
  return { texts, files };
}

function showCost(files, sent, log) {
  const chars = sum(files, f => azure.billable(f.text));
  log(`Отправить: ${num(files.length)} файлов, ${num(chars)} символов, ${spend.usd(chars)}`);
  log(`Уже отправлено за всё время: ${num(sent)} из ${num(spend.LIMIT)} (${spend.usd(sent)}). Будет ${num(sent + chars)}, если без повторов.`);
}

/* Makes the files one by one. Stops at the first error that a retry did not
   cure; finished files stay, so the next run continues. */
async function generate({ files, dir, client, ledger, log, pause = 60 }) {
  const chars = sum(files, f => azure.billable(f.text));
  if (chars > ledger.left) throw new Error(`Стоп: нужно ${num(chars)} символов, до лимита осталось ${num(ledger.left)}. Ничего не отправлено.`);
  fs.mkdirSync(dir, { recursive: true });
  let done = 0;
  for (const f of files) {
    const mp3 = await client.speak(f.voice, f.text, ledger);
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
    const u = unique(list), chars = sum(u, r => azure.billable(r.text));
    const mb = (sum(u, r => bytes(r.text)) / 1e6).toFixed(1);
    log(`${name.padEnd(16)} ${num(u.length).padStart(6)} файлов ${num(chars).padStart(8)} символов ${mb.padStart(6)} МБ ${spend.usd(chars).padStart(6)}`);
  };
  for (const level of levels) {
    const own = rows.filter(r => r.level === level);
    line(level.toUpperCase(), own);
    for (const s of new Set(own.map(r => r.section))) line('  ' + s, own.filter(r => r.section === s));
  }
  line('Без повторов', rows);
  log(`Уже отправлено за всё время: ${num(spend.read().sent)} из ${num(spend.LIMIT)}. Сейчас ничего не отправлено.`);
}

async function samples(send, log) {
  const plan = samplePlan();
  const missing = plan.files.filter(f => !fs.existsSync(path.join(SAMPLES, f.file)));
  log(`Образцы: ${CANDIDATES.f.length} женских и ${CANDIDATES.m.length} мужских голосов по ${plan.texts.length} текстов, готово ${plan.files.length - missing.length} из ${plan.files.length}.`);
  showCost(missing, spend.read().sent, log);
  if (!send) return log('Это только план. Отправить: node tools/audio/build.js --samples --yes');
  if (missing.length) {
    const client = azure.client();
    const known = new Set((await client.voices()).map(v => v.ShortName));
    const gone = [...new Set(missing.map(f => f.voice))].filter(v => !known.has(v));
    if (gone.length) throw new Error('В этом регионе нет голосов: ' + gone.join(', '));
    const ledger = spend.open('samples');
    try {
      await generate({ files: missing, dir: SAMPLES, client, ledger, log });
    } finally {
      log(`Отправлено сейчас: ${num(ledger.run.chars)} символов, ${ledger.run.requests} запросов, ${spend.usd(ledger.run.chars)}. За всё время: ${num(ledger.sent)}.`);
      ledger.close();
    }
  }
  const page = path.join(SAMPLES, 'index.html');
  fs.writeFileSync(page, require('./sample_page.js').page(plan, CANDIDATES, voiceId));
  log('Страница: ' + path.relative(ROOT, page));
}

async function main(args, log = console.log) {
  const flags = args.filter(a => a.startsWith('--')), levels = args.filter(a => !a.startsWith('--'));
  const bad = [
    ...flags.filter(f => !['--dry-run', '--voices', '--samples', '--yes'].includes(f)),
    ...levels.filter(l => !LEVELS.includes(l))
  ];
  if (bad.length) throw new Error('Не понимаю: ' + bad.join(' '));
  if (flags.includes('--dry-run')) return dryRun(levels.length ? levels : LEVELS, log);
  if (flags.includes('--voices')) {
    for (const v of await azure.client().voices()) log(`${v.ShortName} | ${v.Gender} | ${v.VoiceType} | ${v.Status}`);
    return;
  }
  if (flags.includes('--samples')) return samples(flags.includes('--yes'), log);
  throw new Error('Режимы: --dry-run [уровни], --voices, --samples [--yes]');
}

if (require.main === module) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });
module.exports = { main, generate, samplePlan, PHRASES, WORDS };
