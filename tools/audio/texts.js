'use strict';
/* Every German text the app hands to TTS.speak in lessons, dictations, the
   vocabulary, dialogs and scenes. Voice slots: «main» for lessons, f1/m1/f2…
   for the people of a dialog, in order of appearance. */
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ROOT = path.resolve(__dirname, '../..');
const LEVELS = ['a1', 'a2', 'b1', 'b2', 'sz'];
const json = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const clean = t => String(t || '').replace(/\s+/g, ' ').trim();   // cleanText in js/tts.js

function collect() {
  const rows = [];
  const add = (level, section, text, slot = 'main') => {
    text = clean(text);
    if (text) rows.push({ level, section, slot, text });
  };
  for (const level of LEVELS.slice(0, 4)) {
    for (const f of fs.readdirSync(path.join(ROOT, 'data', level)).filter(f => f.endsWith('.js'))) {
      const ctx = {};
      vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'data', level, f), 'utf8') + ';globalThis.d=LESSON_DATA', ctx);
      const d = ctx.d;
      for (const p of d.phrases || []) {
        add(level, 'фразы', p.audio || p.de);
        for (const w of p.de.match(/[A-Za-zÄäÖöÜüßÉé]+/g) || []) add(level, 'слова по тапу', w);
      }
      for (const w of d.vocabulary || []) add(level, 'слова', w.de);
      for (const g of d.grammar || []) for (const r of g.conjugation || []) add(level, 'спряжение', r.audio || r.form);
      const dict = d.exercises && d.exercises.dictation;
      const items = Array.isArray(dict) ? dict : ((dict && dict.sentences) || []).map(word => ({ word }));
      for (const i of items) add(level, 'диктант', i.audio || i.word);
    }
  }
  for (const w of json('data/vocab/index.json').items) add(w.l ? w.l.slice(0, 2) : w.lv, 'словарь', w.de);
  for (const it of json('data/dialogs/index.json').items) {
    const d = json(`data/dialogs/${it.id}.json`), n = { f: 0, m: 0 }, slot = {};
    for (const [id, s] of Object.entries(d.speakers)) slot[id] = s.g + ++n[s.g];
    for (const l of d.lines) add(it.level, it.level === 'sz' ? 'сцены' : 'диалоги', l.de, slot[l.s]);
  }
  return rows;
}

// One file per «voice + text».
function unique(rows) {
  const seen = new Map();
  for (const r of rows) {
    const key = r.slot + '|' + r.text;
    if (!seen.has(key)) seen.set(key, r);
  }
  return [...seen.values()];
}

module.exports = { ROOT, LEVELS, collect, unique, clean, json };
