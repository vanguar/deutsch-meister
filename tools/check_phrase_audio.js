/* Check every course phrase: speech must contain the displayed German text.
   Run: node tools/check_phrase_audio.js [data/.../lesson.js ...]
   Only reviewed number/date/abbreviation readings may differ from the text.
   Question and exclamation marks must survive: they carry the intonation. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const normalize = text => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const readings = new Map([
  ['Ich bin 25.', 'Ich bin fünfundzwanzig'],
  ['Meine Nummer ist 0176 …', 'Meine Nummer ist null eins sieben sechs'],
  ['Ich wohne in Goethestraße 14.', 'Ich wohne in Goethestraße vierzehn'],
  ['Heute ist der 15. Mai.', 'Heute ist der fünfzehnte Mai'],
  ['Ich habe Größe 38.', 'Ich habe Größe achtunddreißig'],
  ['Das macht 49,90 Euro.', 'Das macht neunundvierzig Euro neunzig'],
  ['Die Miete kostet 800 Euro.', 'Die Miete kostet achthundert Euro'],
  ['Ich verdiene 2500 Euro im Monat.', 'Ich verdiene zweitausendfünfhundert Euro im Monat'],
  ['Es sind 25 Grad im Schatten.', 'Es sind fünfundzwanzig Grad im Schatten'],
  ['Sehr geehrte Frau Dr. Schmidt,', 'Sehr geehrte Frau Doktor Schmidt'],
  ['Ich beziehe mich auf Ihr Schreiben vom 12. März.', 'Ich beziehe mich auf Ihr Schreiben vom zwölften März'],
]);

function matches(phrase) {
  // The renderer falls back to de if audio is absent or empty.
  const audio = phrase.audio || phrase.de;
  const expected = readings.get(phrase.de) || phrase.de.replace(/\s*\/\s*/g, ' oder ');
  return normalize(audio) === normalize(expected);
}

// Which words are followed by «?» or «!»: without the mark a voice reads
// a question as a statement. The final mark is compared on its own, because
// the last word may be a reviewed reading (25 -> fünfundzwanzig).
function marks(text) {
  const inner = [...text.trim().matchAll(/([\p{L}\p{N}]+)[^\p{L}\p{N}?!]*([?!]+)(?=.)/gu)]
    .map(m => m[1].toLowerCase() + m[2]);
  return JSON.stringify([inner, (/[?!]+$/.exec(text.trim()) || [''])[0]]);
}

function keepsMarks(phrase) {
  return marks(phrase.audio || phrase.de) === marks(phrase.de);
}

// A comma is a pause: the same word of the audio must be followed by a pause
// mark too. A reviewed reading may have other words (2,50 -> zwei Euro fünfzig),
// then only the number of pauses is compared. A comma that closes the phrase
// counts only before an ellipsis («Soweit ich weiß,…»), where the voice hangs.
const PAUSE = /[,.;:?!…—–]/;
function gaps(text) {
  const words = [...text.matchAll(/[\p{L}\p{N}]+(?:[-'’.,][\p{L}\p{N}]+)*/gu)];
  return words.map((w, i) => text.slice(w.index + w[0].length, words[i + 1]?.index));
}

function keepsCommas(phrase) {
  const de = gaps(phrase.de);
  const audio = gaps(phrase.audio || phrase.de);
  const last = de.length - 1;
  if (/,\s*(…|\.{3})/.test(de[last]) && !PAUSE.test(audio.at(-1))) return false;
  if (de.length === audio.length) {
    return de.every((gap, i) => i === last || !gap.includes(',') || PAUSE.test(audio[i]));
  }
  return audio.slice(0, -1).filter(gap => PAUSE.test(gap)).length
    >= de.slice(0, -1).filter(gap => gap.includes(',')).length;
}

if (require.main === module) {
  const files = process.argv.slice(2);
  if (!files.length) {
    for (const level of ['a1', 'a2', 'b1', 'b2']) {
      for (const name of fs.readdirSync(path.join(ROOT, 'data', level)).sort()) {
        if (name.endsWith('.js')) files.push(path.join(ROOT, 'data', level, name));
      }
    }
  }
  let count = 0, failures = 0;
  for (const file of files) {
    const context = {};
    vm.runInNewContext(fs.readFileSync(file, 'utf8') + ';globalThis.data = LESSON_DATA;', context);
    for (const [index, phrase] of context.data.phrases.entries()) {
      count++;
      if (!matches(phrase) || !keepsMarks(phrase) || !keepsCommas(phrase)) {
        failures++;
        console.error(`${path.relative(ROOT, file)} phrase ${index + 1}:\n  text:  ${phrase.de}\n  audio: ${phrase.audio}`);
      }
    }
  }
  console.log(`Phrase audio: ${count} phrases in ${files.length} lessons, ${failures} mismatches`);
  process.exitCode = failures ? 1 : 0;
}

module.exports = { matches, keepsMarks, keepsCommas };
