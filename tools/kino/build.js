'use strict';
/* Раздел «Кино» (kino.html): тексты — scenes.txt, ролики — media.py.
     node tools/kino/build.js          data/kino/index.json и копии i18n/uk|ar
     node tools/kino/build.js --check  файлы свежие, тексты полные
   Порядок для новой сцены: scenes.txt → build.js → tools/audio/make.js 5 --yes
   → (нет дорожки без голосов: tools/kino/bed.py) → python tools/kino/media.py → build.js ещё раз (время реплик из times.json). */
const fs = require('node:fs'), path = require('node:path');
const { ROOT, LANGS, read, pick, output } = require('../compounds/common.js');

// v — который из голосов этого пола (CAST в tools/audio/catalog.js)
const CAST = {
  celia: { g: 'f', v: 0, name: ['Селия', 'Селія', 'سيليا'], de: 'Celia' },
  thom: { g: 'm', v: 0, name: ['Том', 'Том', 'توم'], de: 'Thom' },
  barley: { g: 'm', v: 1, name: ['Барли', 'Барлі', 'بارلي'], de: 'Barley' },
  captain: { g: 'm', v: 2, name: ['Капитан', 'Капітан', 'القبطان'], de: 'Kapitän' },
  ellie: { g: 'f', v: 0, name: ['Элли', 'Еллі', 'إيلي'], de: 'Ellie' },
  victoria: { g: 'f', v: 1, name: ['Виктория', 'Вікторія', 'فيكتوريا'], de: 'Victoria' },
  rex: { g: 'm', v: 0, name: ['Рекс', 'Рекс', 'ريكس'], de: 'Rex' },
  phil: { g: 'm', v: 1, name: ['Фил', 'Філ', 'فيل'], de: 'Phil' },
  jay: { g: 'm', v: 2, name: ['Джей', 'Джей', 'جاي'], de: 'Jay' },
  elder: { g: 'm', v: 2, name: ['Старейшина', 'Старійшина', 'الشيخ'], de: 'Ältester' },
  emo: { g: 'm', v: 0, name: ['Эмо', 'Емо', 'إيمو'], de: 'Emo' },
  proog: { g: 'm', v: 2, name: ['Пруг', 'Пруг', 'بروغ'], de: 'Proog' }
};
const FILMS = {
  tos: { title: 'Tears of Steel', year: 2012, by: '© Blender Foundation | mango.blender.org', music: 'Joram Letwory', license: 'CC BY 3.0', url: 'https://creativecommons.org/licenses/by/3.0/', home: 'https://mango.blender.org/' },
  sf: { title: 'Sprite Fright', year: 2021, by: '© Blender Foundation | studio.blender.org', music: 'Ben J. Lee', license: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/', home: 'https://studio.blender.org/projects/sprite-fright/' },
  // h — высота кадра при ширине 854, если не как у остальных (356)
  ed: { title: 'Elephants Dream', year: 2006, by: '© 2006 Blender Foundation / Netherlands Media Art Institute / www.elephantsdream.org', music: 'Jan Morgenstern', license: 'CC BY 2.5', url: 'https://creativecommons.org/licenses/by/2.5/', home: 'https://orange.blender.org/', h: 480 }
};
const need = (ok, why) => { if (!ok) throw new Error('Кино: ' + why); };

function parse() {
  const scenes = [];
  let s, l;
  for (const row of read(path.join(__dirname, 'scenes.txt')).split('\n').map(x => x.trim()).filter(x => x && !x.startsWith('#'))) {
    const mark = row[0], f = row.slice(2).split(' | ').map(x => x.trim());
    if (mark === '@') {
      const [id, lv, src, from, a, z, poster] = f;
      scenes.push(s = { id, lv, src, from: +from, a: +a, z: +z, poster: +poster, lines: [] });
      need(/^[a-z]+-[a-z]+$/.test(id) && FILMS[id.split('-')[0]] && /^(A1|A2|B1|B2)$/.test(lv) && s.from <= s.a && s.a < s.z && s.poster >= s.a && s.poster < s.z, 'заголовок ' + row);
    } else if (mark === 'T') { s.de = f[0]; s.title = f.slice(1); }
    else if (mark === 'S') s.about = f;
    else if (mark === 'N') s.note = f;
    else if (mark === '>') { s.lines.push(l = { who: f[0], t: +f[1], till: +f[2], de: f[3], words: [] }); need(CAST[l.who] && l.t >= s.a && l.till <= s.z && l.till > l.t, 'реплика ' + row); }
    else if (mark === '=') l.tr = f;
    else if (mark === '+') l.words.push(row.slice(2).split(' / ').map(x => x.trim()));
    else need(false, 'непонятная строка ' + row);
  }
  for (const x of scenes) {
    x.lines.forEach((l, i) => {
      need(!i || l.t >= x.lines[i - 1].till, `${x.id}: реплики перекрываются, «${l.de}»`);
      const n = l.de.split(' ').length;
      need(l.words.length === 3 && l.words.every(w => w.length === n && w.every(Boolean)), `${x.id}: пословно ${l.words.map(w => w.length)}, а слов ${n}: ${l.de}`);
    });
  }
  need(new Set(scenes.map(x => x.id)).size === scenes.length, 'повтор id');
  return scenes;
}

function data(lang) {
  const n = LANGS.indexOf(lang), file = path.join(__dirname, 'times.json');
  const times = fs.existsSync(file) ? JSON.parse(read(file)) : {};
  return { films: FILMS, items: parse().map(x => ({
    id: x.id, film: x.id.split('-')[0], lv: x.lv, de: x.de, title: pick(x.title, lang, x.id), about: pick(x.about, lang, x.id), note: pick(x.note, lang, x.id),
    sec: Math.round(x.z - x.a), mb: (times[x.id] || {}).mb,
    speakers: Object.fromEntries([...new Set(x.lines.map(l => l.who))].map(w => [w, { g: CAST[w].g, v: CAST[w].v, de: CAST[w].de, name: CAST[w].name[n] }])),
    lines: x.lines.map((l, i) => ({ s: l.who, t: ((times[x.id] || {}).lines || [])[i], de: l.de, tr: pick(l.tr, lang, l.de), w: l.words[n] }))
  })) };
}

module.exports = { parse, CAST };
if (require.main === module) {
  const files = {};
  for (const lang of LANGS) files[(lang === 'ru' ? 'data' : 'i18n/' + lang) + '/kino/index.json'] = JSON.stringify(data(lang)) + '\n';
  output(files, parse().length + ' сцен');
}
