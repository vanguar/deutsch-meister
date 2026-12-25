'use strict';
/* Идиомы (idioms.html): текст — idioms.txt, рисунки — art.js.
     node tools/idioms/build.js          data/idioms, i18n/uk|ar/idioms и рисунки
     node tools/idioms/build.js --check  файлы свежие, тексты полные */
const fs = require('node:fs'), path = require('node:path');
const { SCENES, draw } = require('./art.js');
const { ROOT, LANGS, read, pick, output } = require('../compounds/common.js');

const THEMES = ['essen', 'tiere', 'koerper', 'arbeit', 'geld', 'leben'];
// Похожи по смыслу: в тесте не ставим рядом, иначе верных ответов два
const ALIKE = [['heu', 'stein', 'schwimmen', 'fuss'], ['vogel', 'tassen'], ['brett', 'schlauch', 'bahnhof'], ['cent', 'guertel', 'trocken'],
  ['fett', 'porzellan'], ['nagel', 'hund'], ['fenster', 'tasche'], ['wurst', 'bier'], ['kirche', 'teppich', 'muecke'], ['salat', 'regen'],
  ['schwein', 'beinbruch', 'daumen'], ['arm', 'baer'], ['schmetterlinge', 'himmel'], ['tisch', 'sack', 'arm', 'baer'], ['leberwurst', 'bett', 'nase'], ['kopf', 'faden'], ['kirschen', 'zaehne'], ['brei', 'bank', 'wein']];

function parse(lang) {
  const items = [];
  for (const block of read(path.join(__dirname, 'idioms.txt')).split(/\n\n+/).filter(b => !b.startsWith('#') && b.trim())) {
    const [top, ...rest] = block.trim().split('\n'), [id, theme, lv, de] = top.split(' | ');
    const row = mark => {
      const line = rest.find(x => x.startsWith(mark + ' '));
      if (!line) throw new Error(`${id}: нет строки «${mark}»`);
      return line.slice(2).split(' | ').map(x => x.trim());
    };
    if (rest.length !== 5 || !THEMES.includes(theme) || !/^(A2|B1|B2)$/.test(lv) || !de) throw new Error('idioms.txt: ' + top);
    const talk = mark => { const [text, ...tr] = row(mark); return { de: text, ru: pick(tr, lang, id) }; };
    const like = row('~'), item = { id, t: theme, lv, de, lit: pick(row('='), lang, id), ru: pick(row('!'), lang, id) };
    if (like[LANGS.indexOf(lang)] !== '-') item.like = pick(like, lang, id);
    item.a = talk('A');
    item.b = talk('B');
    const near = [...new Set(ALIKE.filter(s => s.includes(id)).flat())].filter(x => x !== id);
    if (near.length) item.x = near;
    items.push(item);
  }
  return items;
}

const ru = parse('ru'), ids = ru.map(i => i.id);
const need = (ok, why) => { if (!ok) throw new Error('Идиомы: ' + why); };
need(new Set(ids).size === ids.length, 'повтор id');
need(JSON.stringify(ids.slice().sort()) === JSON.stringify(Object.keys(SCENES).sort()), 'рисунки и тексты не совпадают: ' + [...ids.filter(i => !SCENES[i]), ...Object.keys(SCENES).filter(i => !ids.includes(i))]);
ALIKE.flat().forEach(id => need(ids.includes(id), 'нет такой: ' + id));
for (const lang of LANGS) need(new Set(parse(lang).map(i => i.ru)).size === ids.length, 'одинаковый смысл у двух идиом, ' + lang);

const files = {};
for (const lang of LANGS) files[(lang === 'ru' ? 'data' : 'i18n/' + lang) + '/idioms/index.json'] = JSON.stringify({ items: parse(lang) }) + '\n';
for (const i of ru) files[`data/idioms/art/${i.id}.svg`] = draw(i.id, i.t);
const art = path.join(ROOT, 'data/idioms/art');
const extra = fs.existsSync(art) ? fs.readdirSync(art).filter(f => !files['data/idioms/art/' + f]) : [];
need(!extra.length, 'лишние рисунки: ' + extra);
output(files, `${ids.length} идиом, рисунки ${Math.round(ru.reduce((s, i) => s + files[`data/idioms/art/${i.id}.svg`].length, 0) / 1024)} КБ`);
