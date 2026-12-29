'use strict';
/* Кино: ролики на месте и лёгкие, время реплик по порядку, языки одной формы;
   замедление голоса не меняет высоту. Запуск: node tools/test_kino.js */
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { stretch, RATES } = require('../js/voice.js');
const { parse } = require('./kino/build.js');
const root = path.resolve(__dirname, '..');
const load = f => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));

const ru = load('data/kino/index.json'), src = parse();
const shape = d => d.items.map(s => [s.id, s.lv, s.de, s.mb, s.lines.map(l => [l.s, l.t, l.de, l.w.length])]);
for (const lang of ['uk', 'ar']) assert.deepEqual(shape(load(`i18n/${lang}/kino/index.json`)), shape(ru), lang);
ru.items.forEach((s, n) => {
  const mp4 = fs.readFileSync(path.join(root, `data/kino/${s.id}.mp4`));
  assert.equal(mp4.toString('latin1', 4, 8), 'ftyp', s.id);
  assert(mp4.length * 8 / s.sec < 6e5, s.id + ': ролик тяжелее 600 кбит/с, на слабой связи встанет');
  assert(mp4.indexOf('moov') < mp4.indexOf('mdat'), s.id + ': ролик не начнёт играть, пока не скачается весь');
  assert(fs.statSync(path.join(root, `data/kino/${s.id}.jpg`)).size < 90000, s.id + ': обложка');
  s.lines.forEach((l, i) => {
    assert(l.t && l.t[0] < l.t[1] && l.t[1] <= s.sec + 1, `${s.id}: нет времени реплики, запусти media.py`);
    assert(Math.abs(l.t[0] - (src[n].lines[i].t - src[n].a)) < 0.05, `${s.id}: ролик старее текста, запусти media.py: ${l.de}`);
  });
  const film = ru.films[s.film];
  assert(film.by && film.license && film.url && film.music, s.film + ': автор и лицензия обязательны');
});

// Тон 200 Гц: длиннее ровно во столько раз, высота та же, без провалов
const hz = 24000, tone = Float32Array.from({ length: hz * 2 }, (_, i) => 0.5 * Math.sin(2 * Math.PI * 200 * i / hz));
for (const r of RATES) {
  const y = stretch(tone, hz, r), long = y.length / hz;
  assert(Math.abs(long - 2 / r) < 0.06, `скорость ${r}: ${long} с`);
  let up = 0;
  for (let i = 1; i < y.length; i++) if (y[i - 1] < 0 && y[i] >= 0) up++;
  assert(Math.abs(up / long - 200) < 4, `скорость ${r}: высота ${up / long} Гц`);
  for (let i = hz / 10; i + 480 < y.length - hz / 10; i += 480) {
    const loud = Math.sqrt(y.subarray(i, i + 480).reduce((s, v) => s + v * v, 0) / 480);
    assert(loud > 0.3 && loud < 0.4, `скорость ${r}: громкость ${loud} на ${i / hz} с`);
  }
}
console.log(`PASS ${ru.items.length} film scenes, ${ru.items.reduce((n, s) => n + s.mb, 0).toFixed(1)} MB; slow speech keeps its pitch`);
