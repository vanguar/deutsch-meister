'use strict';
/* Every German text the app says aloud, as lists: one list per lesson, dialog,
   book… The app loads only the list of the page that is open.
   A list is { section, id, stage, cast?, clips: [{ text, who?, kind, times? }] }.
     cast   — people of a dialog; without it both voices say everything
     kind   — «word» or «text»; the texts are checked by recognition
     times  — the reader turns pages by the time of every word */
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { ROOT, clean, json } = require('./texts.js');
const { WORD_RE } = require('./align.js');

const VOICES = {
  'Seraphina-HD': 'de-DE-Seraphina:DragonHDLatestNeural',
  'Florian-HD': 'de-DE-Florian:DragonHDLatestNeural',
  // Second and third people of one sex in a dialog
  'Harper-HD': 'de-DE-Harper:MAI-Voice-2.1',
  'Mia-HD': 'de-DE-Mia:MAI-Voice-2.1',
  'Grant-HD': 'de-DE-Grant:MAI-Voice-2.1',
  'Klaus-HD': 'de-DE-Klaus:MAI-Voice-2.1'
};
const MAIN = { f: 'Seraphina-HD', m: 'Florian-HD' };
const CAST = { f: ['Seraphina-HD', 'Harper-HD', 'Mia-HD'], m: ['Florian-HD', 'Grant-HD', 'Klaus-HD'] };
// Spelling for the voice only, where it misreads a text: { voice: { text: spelling } }
const SAY = {
  'Seraphina-HD': {
    y: 'Ypsilon', j: 'Jot',
    // Left out «und da ich frage»
    'Dieser Kerl, sprach der Wirt, sprengte, ganz von Staub bedeckt, vor meinen Gasthof, und rief: »Herr Wirt!« und da ich frage: was gibt’s?':
      'Dieser Kerl, sprach der Wirt, sprengte, ganz von Staub bedeckt, vor meinen Gasthof, und rief: Herr Wirt, und da ich frage, was gibt’s?'
  },
  'Florian-HD': {
    // «spie» came out as English «spy»
    'Aber die Katze verstand keinen Spaß, sprang ihm ins Gesicht, spie und kratzte.': 'Aber die Katze verstand keinen Spaß, sprang ihm ins Gesicht, spiee und kratzte.',
    'Eins, zwei, drei! – Eh’ man’s gedacht,': 'Eins, zwei, drei! – Eh mans gedacht,',
    'Mahl’ er das, so schnell er kann!«': 'Mahle er das, so schnell er kann!',
    'Dachte: »Wat geiht meck dat an?!« –': 'Dachte: »Watt geit meck datt an?!«'
  },
  // This voice swallows a short first sentence
  'Mia-HD': { 'Tschüss! Danke!': 'Tschüss, danke!', 'Juhu! Mama, ich darf Eis essen!': 'Juhu, Mama! Ich darf Eis essen!' }
};
const LEVELS = ['a1', 'a2', 'b1', 'b2'];
const READER = { books: 'data/books', laender: 'data/laender', history: 'data/history', holidays: 'data/holidays', news: 'data/news' };

/* What the voice gets where the text on the screen is not meant to be read
   aloud as it stands: arrows, slashes, grammar notes. */
function spoken(text) {
  return clean(text
    .replace(/^(\p{Ll}+) \(sich\)$/u, 'sich $1')
    .replace(/\((?:\+[A-Z]|[^)]*(?:[Ѐ-ӿ]|Pron\.)[^)]*)\)/g, '')
    .replace(/ → /g, ', ')
    .replace(/(^|[\s/])-(?=\p{Ll})/gu, '$1')
    .replace(/(?<=\p{L}) ?\/ ?(?=\p{L})(?!h\b)/gu, ', ')
    .replace(/ \+ /g, ' plus ').replace(/(?<=[A-Z])\+(?=[A-Z])/g, ' ')
    .replace(/CO₂/g, 'CO2'));
}

function cast(speakers) {
  const n = { f: 0, m: 0 };
  return Object.fromEntries(Object.entries(speakers).map(([id, s]) => [id, CAST[s.g][n[s.g]++]]));
}
const dirs = d => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name);

function lessons() {
  const out = [];
  for (const level of LEVELS) for (const f of fs.readdirSync(path.join(ROOT, 'data', level)).filter(f => f.endsWith('.js'))) {
    const ctx = {};
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'data', level, f), 'utf8') + ';globalThis.d=LESSON_DATA', ctx);
    const d = ctx.d, clips = [], taps = [];
    for (const p of d.phrases || []) {
      clips.push({ text: p.audio || p.de, kind: 'text' });
      for (const w of p.de.match(/[A-Za-zÄäÖöÜüßÉé]+/g) || []) taps.push({ text: w, kind: 'word', stage: 3 });
    }
    for (const w of d.vocabulary || []) clips.push({ text: w.de, kind: 'word' });
    for (const g of d.grammar || []) for (const r of g.conjugation || []) clips.push({ text: r.audio || r.form, kind: 'word' });
    const dict = d.exercises && d.exercises.dictation;
    for (const i of Array.isArray(dict) ? dict : ((dict && dict.sentences) || []).map(word => ({ word }))) {
      const text = i.audio || i.word;
      clips.push({ text, kind: /\s\S+\s/.test(text) ? 'text' : 'word' });
    }
    out.push({ section: 'lessons', id: d.id, stage: level === 'a1' ? 1 : 2, clips: [...clips, ...taps] });
  }
  return out;
}

function vocab() {
  const lists = Object.fromEntries(LEVELS.map(id => [id, { section: 'vocab', id, stage: 1, clips: [] }]));
  for (const w of json('data/vocab/index.json').items) lists[(w.l || w.lv).slice(0, 2)].clips.push({ text: w.de, kind: 'word' });
  return Object.values(lists);
}

function dialogs() {
  return json('data/dialogs/index.json').items.map(it => {
    const d = json(`data/dialogs/${it.id}.json`);
    return { section: 'dialogs', id: it.id, stage: it.level === 'a1' ? 1 : 2, cast: cast(d.speakers), clips: d.lines.map(l => ({ text: l.de, who: l.s, kind: 'text' })) };
  });
}

function reader(section, dir) {
  return dirs(dir).filter(id => fs.existsSync(path.join(ROOT, dir, id, 'ch-01.json'))).map(id => {
    const texts = [], taps = [];
    for (const f of fs.readdirSync(path.join(ROOT, dir, id)).filter(f => /^ch-\d+\.json$/.test(f)).sort()) {
      for (const p of json(`${dir}/${id}/${f}`).paragraphs || []) for (const s of p.s || []) {
        texts.push({ text: s.de, kind: 'text', times: true });
        for (const w of clean(s.de).match(WORD_RE) || []) taps.push({ text: w, kind: 'word' });
      }
    }
    // Cards and the book dictionary say the dictionary form
    for (const v of Object.values(json(`${dir}/${id}/glossary.json`).w || {})) taps.push({ text: typeof v === 'string' ? v : v.l, kind: 'word' });
    return { section, id, stage: section === 'books' ? 4 : 5, clips: [...texts, ...taps] };
  });
}

function fahrschule() {
  const out = [];
  for (const f of fs.readdirSync(path.join(ROOT, 'data/fahrschule')).filter(f => /^[a-z]-\d+\.json$/.test(f))) {
    const d = json('data/fahrschule/' + f), lines = [], clips = [], taps = [];
    (function walk(o) {
      if (Array.isArray(o)) return o.forEach(walk);
      if (!o || typeof o !== 'object') return;
      if (typeof o.de === 'string') {
        (d.speakers && d.speakers[o.s] ? lines : clips).push({ text: o.de, kind: 'text', who: o.s });
        for (const w of o.de.match(/km\/h|[A-Za-zÄÖÜäöüßÉé]+(?:-[A-Za-zÄÖÜäöüßÉé]+)*/g) || []) taps.push({ text: w, kind: 'word' });
      }
      Object.values(o).forEach(walk);
    })(d);
    clips.unshift({ text: d.title, kind: 'text' });
    if (lines.length) out.push({ section: 'fahrschule', id: d.id + '-lines', stage: 5, cast: cast(d.speakers), clips: lines });
    out.push({ section: 'fahrschule', id: d.id, stage: 5, clips: [...clips.map(c => ({ ...c, who: undefined })), ...taps] });
  }
  return out;
}

const lid = () => [{ section: 'lid', id: 'questions', stage: 5, clips: json('data/lid/questions.json').items.map(q => ({ text: q.q, kind: 'text' })) }];

function compounds() {
  const items = json('data/compounds/index.json').items;
  return [{ section: 'compounds', id: 'all', stage: 5, clips: [...items.map(i => ({ text: i.ex, kind: 'text' })), ...items.map(i => ({ text: i.de, kind: 'word' }))] }];
}

// Сама идиома — обоими голосами, реплики примера — по одному на человека
function idioms() {
  const items = json('data/idioms/index.json').items;
  return [{ section: 'idioms', id: 'all', stage: 5, clips: items.map(i => ({ text: i.de, kind: 'text' })) },
    { section: 'idioms', id: 'lines', stage: 5, cast: cast({ a: { g: 'f' }, b: { g: 'm' } }), clips: items.flatMap(i => ['a', 'b'].map(who => ({ text: i[who].de, who, kind: 'text' }))) }];
}

// Грамматика: каждая тема — свой список, фразу говорят оба голоса
function grammar() {
  return json('data/grammar/index.json').items.map(({ id }) => {
    const t = json(`data/grammar/${id}.json`), xs = [t.repeat, t.carousel, t.mix, t.solo, t.extra].flat();
    return { section: 'grammar', id, stage: 5, clips: [...xs.map(x => ({ text: x.de, kind: x.k === 'c' ? 'word' : 'text' })), ...t.toon.filter(f => f.de).map(f => ({ text: f.de, kind: /[.?]$/.test(f.de) ? 'text' : 'word' }))] };
  });
}

// Реплики фильма — голосом своего героя (из них же media.py делает дубляж), слова — обоими
function kino() {
  const items = json('data/kino/index.json').items;
  return [...items.map(s => ({ section: 'kino', id: s.id, stage: 5, cast: Object.fromEntries(Object.entries(s.speakers).map(([who, p]) => [who, CAST[p.g][p.v]])), clips: s.lines.map(l => ({ text: l.de, who: l.s, kind: 'text' })) })),
    { section: 'kino', id: 'words', stage: 5, clips: items.flatMap(s => s.lines.flatMap(l => l.de.match(/[A-Za-zÄÖÜäöüß]+/g).map(text => ({ text, kind: 'word' })))) }];
}

function lists() {
  const all = [...lessons(), ...vocab(), ...dialogs(), ...Object.entries(READER).flatMap(([s, d]) => reader(s, d)), ...fahrschule(), ...lid(), ...compounds(), ...idioms(), ...grammar(), ...kino()];
  for (const list of all) {
    const seen = new Set();
    list.clips = list.clips.map(c => ({ ...c, text: clean(c.text), stage: c.stage || list.stage }))
      .filter(c => { const k = (c.who || '') + '|' + c.text; return /[\p{L}\d]/u.test(c.text) && !seen.has(k) && seen.add(k); });
  }
  return all;
}

module.exports = { VOICES, MAIN, SAY, lists, spoken };
