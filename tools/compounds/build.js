'use strict';
/* Слово дня в повторении (js/review.js): длинные и «непереводимые» слова.
     node tools/compounds/build.js          data/compounds, i18n/uk|ar/compounds
     node tools/compounds/build.js --check  файлы свежие, слова складываются из частей */
const fs = require('node:fs'), path = require('node:path');
const { ROOT, LANGS, read, pick, output } = require('./common.js');
const need = (ok, why) => { if (!ok) throw new Error('Слово дня: ' + why); };

function parse(lang) {
  const text = read(path.join(__dirname, 'words.txt')).split('\n').filter(x => !x.startsWith('#')).join('\n');
  return text.split(/\n\n+/).filter(b => b.trim()).map(block => {
    const lines = block.trim().split('\n'), [de, ipa, k] = lines[0].split(' | ');
    need(lines.length === 4 && /^\[.+\]$/.test(ipa) && /^[ku]$/.test(k), 'строки блока ' + de);
    const [, a, w] = /^(der|die|das) (\S+)$/.exec(de) || need(false, 'артикль: ' + de);
    let joined = '';
    const split = [];
    const parts = lines[1].split(/ (?=\+)|(?<=\+) /).map(x => x.trim()).filter(x => x !== '+').map(x => {
      const joint = /^\+(\p{L}+)\+$/u.exec(x);
      if (joint) { joined += joint[1]; split[split.length - 1] += joint[1]; return { j: joint[1] }; }
      const [head, ...tr] = x.split('='), [shown, cut] = head.split('>');
      split.push(cut || shown.replace(/^(der|die|das) /, ''));
      joined += split.at(-1);
      return { de: shown, ru: pick(tr, lang, de) };
    });
    need(joined.toLowerCase() === w.toLowerCase(), `${de}: из частей выходит «${joined}»`);
    need(parts.at(-1).de.startsWith(a + ' '), `${de}: род даёт последняя часть, а там «${parts.at(-1).de}»`);
    const [ex, ...exTr] = lines[3].split(' | ');
    // cut — слово по швам: на карточке оно переносится только там
    return { de, w, a, ipa, k, cut: split.map((x, i) => (i ? x.toLowerCase() : x)).join('|'), ru: pick(lines[2].split(' | '), lang, de), parts, ex, exRu: pick(exTr, lang, de) };
  });
}

const words = parse('ru').map(i => i.de);
need(new Set(words).size === words.length, 'повтор слова');
// Ключ ответа в dm_review — само слово: с курсом оно совпасть не должно
const course = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, 'data/vocab/index.json'), 'utf8')).items.flatMap(i => [i.de, i.w]));
for (const w of words) need(!course.has(w) && !course.has(w.slice(4)), `${w} уже есть в курсе`);
const files = {};
for (const lang of LANGS) files[(lang === 'ru' ? 'data' : 'i18n/' + lang) + '/compounds/index.json'] = JSON.stringify({ items: parse(lang) }) + '\n';
output(files, `${words.length} слов дня`);
