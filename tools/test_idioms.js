'use strict';
/* Идиомы: три языка одной формы, рисунки безопасны и малы, в тесте всегда
   один верный ответ. Запуск: node tools/test_idioms.js */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const items = f => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')).items;

const ru = items('data/idioms/index.json');
const shape = list => list.map(i => [i.id, i.t, i.lv, i.de, i.a.de, i.b.de]);
for (const lang of ['uk', 'ar']) assert.deepEqual(shape(items(`i18n/${lang}/idioms/index.json`)), shape(ru), lang);
for (const theme of ['essen', 'tiere', 'koerper', 'arbeit', 'geld', 'leben']) assert.equal(ru.filter(i => i.t === theme).length, 10, theme);

for (const i of ru) {
  const svg = fs.readFileSync(path.join(root, `data/idioms/art/${i.id}.svg`), 'utf8');
  assert(svg.length < 16000, i.id + ': рисунок тяжёлый');
  assert(!/<script|<image|https?:(?!\/\/www\.w3\.org\/2000\/svg)|\son\w+=/i.test(svg), i.id + ': в рисунке чужое');
  assert(/id="still"/.test(svg) && /prefers-reduced-motion/.test(svg), i.id + ': рисунок нельзя остановить');
  for (const name of [...svg.matchAll(/animation:([a-z]+) /g)].map(m => m[1])) assert(svg.includes('@keyframes ' + name + '{'), `${i.id}: нет движения ${name}`);
  // хватает непохожих ответов: три неверных, и друг на друга они не похожи
  const free = ru.filter(x => x !== i && !(i.x || []).includes(x.id));
  assert(free.length > 40, i.id);
  for (const x of i.x || []) assert(ru.find(y => y.id === x).x.includes(i.id), `${i.id} и ${x}: похожесть взаимна`);
}
// Своё движение у каждой картинки: неподвижных нет
assert.deepEqual(ru.filter(i => !/@keyframes/.test(fs.readFileSync(path.join(root, `data/idioms/art/${i.id}.svg`), 'utf8'))).map(i => i.id), []);
console.log(`PASS ${ru.length} idioms: translations, drawings, quiz answers`);
