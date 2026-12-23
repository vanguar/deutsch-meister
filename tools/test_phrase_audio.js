'use strict';
const assert = require('node:assert/strict');
const { matches, keepsMarks, keepsCommas } = require('./check_phrase_audio');

for (const phrase of [
  { de: 'Ich kündige meinen Job, weil ich eine bessere Stelle gefunden habe.', audio: 'Ich kündige meinen Job' },
  { de: 'Hätte ich gewusst, dass…', audio: 'Hätte ich gewusst' },
  { de: 'Wir haben einen Museum besichtigt.', audio: 'Wir haben ein Museum besichtigt' },
  { de: 'Ich bin 25.', audio: 'Ich bin' },
  { de: 'Ich arbeite in Vollzeit / Teilzeit.', audio: 'Ich arbeite in Vollzeit' },
]) {
  assert.equal(matches(phrase), false, `must reject omitted/changed words: ${phrase.de}`);
}

for (const phrase of [
  { de: 'Eine vollständige Phrase.' },
  { de: 'Eine vollständige Phrase.', audio: '' },
  { de: 'Hätte ich gewusst, dass…', audio: 'Hätte ich gewusst, dass' },
  { de: 'Ich bin 25.', audio: 'Ich bin fünfundzwanzig' },
  { de: 'Heute ist der 15. Mai.', audio: 'Heute ist der fünfzehnte Mai' },
  { de: 'Sehr geehrte Frau Dr. Schmidt,', audio: 'Sehr geehrte Frau Doktor Schmidt' },
  { de: 'Ich arbeite in Vollzeit / Teilzeit.', audio: 'Ich arbeite in Vollzeit oder Teilzeit' },
]) {
  assert.equal(matches(phrase), true, `must accept full text or reviewed reading: ${phrase.de}`);
}
for (const [de, audio, ok] of [
  ['Wie heißt du?', 'Wie heißt du', false],
  ['Hallo!', 'Hallo', false],
  ['Danke, gut! Und dir?', 'Danke gut Und dir?', false],
  ['Wie heißt du?', 'Wie heißt du!', false],
  ['Das Auto ist rot.', 'Das Auto ist rot?', false],
  ['Wie heißt du?', 'Wie heißt du?', true],
  ['Das Auto ist rot.', 'Das Auto ist rot', true],
  ['Worauf wartest du? — Auf eine Antwort.', 'Worauf wartest du? Auf eine Antwort', true],
  ['Bist du 25?', 'Bist du fünfundzwanzig?', true],
  ['Bist du müde?', '', true],
]) {
  assert.equal(keepsMarks({ de, audio }), ok, `intonation marks: ${de} / ${audio}`);
}
for (const [de, audio, ok] of [
  ['Die Speisekarte, bitte.', 'Die Speisekarte bitte', false],
  ['Danke, gut! Und dir?', 'Danke gut! Und dir?', false],
  ['Soweit ich weiß,…', 'Soweit ich weiß', false],
  ['Die Speisekarte, bitte.', 'Die Speisekarte, bitte', true],
  ['Soweit ich weiß,…', 'Soweit ich weiß,', true],
  ['Das kostet 2,50 Euro.', 'Das kostet zwei Euro fünfzig', true],
  ['Ohne, bitte.', '', true],
]) {
  assert.equal(keepsCommas({ de, audio }), ok, `pauses: ${de} / ${audio}`);
}
console.log('Phrase audio regression checks passed');
