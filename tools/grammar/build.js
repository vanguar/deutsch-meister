'use strict';
/* Грамматика (grammar.html): темы — topics/<id>.txt, порядок и подвкладки — ниже.
     node tools/grammar/build.js          data/grammar, i18n/uk/grammar и i18n/ar/grammar
     node tools/grammar/build.js --check  файлы свежие
   Формат файла темы описан в tools/grammar/PLAN.md. Русский и украинский — в
   самой теме, арабский — ar/<id>.json: { русская строка: арабская }. */
const fs = require('node:fs'), path = require('node:path');
const { ROOT, read, output } = require('../compounds/common.js');
const M = require('../../js/grammar-model.js');

const LANGS = ['ru', 'uk'], AR = 'ar';
const GROUPS_AR = { order: 'ترتيب الكلمات', words: 'الكلمات والأدوات', cases: 'الحالات والنهايات', verbs: 'الأفعال', complex: 'الجمل المركّبة' };
const GROUPS = [['order', 'Порядок слов', 'Порядок слів'], ['words', 'Слова и артикли', 'Слова й артиклі'],
  ['cases', 'Падежи и окончания', 'Відмінки й закінчення'], ['verbs', 'Глаголы', 'Дієслова'], ['complex', 'Сложные предложения', 'Складні речення']];
// Порядок тем: так их и проходят
const TOPICS = ['a1-verb2', 'a1-endungen', 'a1-seinhaben', 'a1-wfragen', 'a1-klammer', 'a1-trennbar', 'a1-artikel', 'a1-plural', 'a1-akkusativ', 'a1-nicht', 'a1-komposita', 'a1-bitte', 'a1-vokal', 'a1-uhr',
  'a2-perfekt', 'a2-perfektsein', 'a2-dativ', 'a2-mirmich', 'a2-wowohin', 'a2-weildass',
  'a2-modal', 'a2-warhatte', 'a2-mein', 'a2-fuerohne', 'a2-wenn', 'a2-adjektiv',
  'a2-adjein', 'a2-sich', 'a2-wannwo', 'a2-ob', 'a2-deshalb', 'a2-vergleich', 'a2-futur', 'a2-dieser',
  'b1-relativ', 'b1-zuinf', 'b1-umzu', 'b1-praep', 'b1-wuerde', 'b1-passiv',
  'b1-genitiv', 'b1-ndekl', 'b1-ohneart', 'b1-woerter', 'b1-zeit', 'b1-praet', 'b1-waswo',
  'b2-je', 'b2-partizip', 'b2-laesst', 'b2-nomenverb',
  'b2-haette', 'b2-konj1', 'b2-partikel', 'b2-vermutung', 'b2-indem', 'b2-nominal',
  'b2-zustand', 'b2-trotz', 'b2-stolz'];
const PARTS = ['repeat', 'carousel', 'mix', 'solo', 'extra'];
const WRONG = { ru: /[іїєґ]/i, uk: /[ыэъё]/i };

const need = (ok, why) => { if (!ok) throw new Error('Грамматика: ' + why); };
const ROLE = { '*': 'v', '^': 's', '+': 'e', '&': 'c', '!': 'q', '~': 'f', _: 'n', $: 'z' };

function pick(pair, lang, where) {
  need(pair.length === 2 && pair.every(s => s && s.trim()), `${where}: нужны русский и украинский — ${pair.join(' | ')}`);
  // «-sten» не рвётся на переносе строки: неразрывный дефис
  const s = pair[LANGS.indexOf(lang)].trim().replace(/(^|[\s(«])-(?=\p{L})/gu, '$1\u2011');
  need(!WRONG[lang].test(s), `${where}: это не ${lang}: ${s}`);
  return s;
}

function phrase(line, lang, where) {
  const [p, src, ru, uk, opts] = line.split(' | '), x = { p };
  if (src.startsWith('? ')) {
    const [q, ...o] = pick([ru, uk], lang, where).split(' ; ');
    need(o.length >= 2, `${where}: мало ответов — ${line}`);
    return { ...x, k: 'm', de: src.slice(2), q, o };
  }
  x.ru = pick([ru, uk], lang, where);
  const gap = /^(.*?)\{(.+?)\}(.*)$/.exec(src);
  if (gap) {
    const o = gap[2].split('|');
    need(o.length >= 2 && new Set(o).size === o.length, `${where}: варианты — ${line}`);
    return { ...x, k: 'f', de: gap[1] + o[0] + gap[3], a: gap[1], o, z: gap[3] };
  }
  const word = /^(der|die|das) (\S*\/\S*)$/.exec(src);
  if (word) {
    const w = word[2].split(/[·/]/), marks = word[2].match(/[·/]/g);
    need(opts && opts.startsWith('parts='), `${where}: из чего слово — ${line}`);
    return { ...x, k: 'c', de: word[1] + ' ' + w.join(''), art: word[1], w, cut: marks.flatMap((m, i) => (m === '/' ? [i] : [])), parts: opts.slice(6) };
  }
  // «/» между плашками, «>>» отделяет готовое начало
  const [body, pre] = src.split(' >> ').reverse(), end = body.slice(-1);
  need(/[.?!]/.test(end), `${where}: нет знака в конце — ${line}`);
  x.k = 'b';
  x.c = body.slice(0, -1).split(' / ').map(s => (ROLE[s[0]] ? [s.slice(1), ROLE[s[0]]] : [s, 'm']));
  x.end = end;
  if (pre) x.pre = pre;
  if (opts) { need(opts.startsWith('x='), `${where}: ${opts}`); x.x = opts.slice(2).split(','); }
  x.de = M.join(x, x.c.map(c => c[0]));
  // «…, um hier zu arbeiten» — без «кто», зато с zu
  const zu = x.c.some(c => c[0] === 'zu' && c[1] === 'e') && x.c.at(-1)[1] === 'z';
  need(x.c.filter(c => /[vz]/.test(c[1])).length === 1 && (x.c.filter(c => c[1] === 's').length === 1 || ((zu || x.end === '!') && !x.c.some(c => c[1] === 's'))), `${where}: глагол и «кто» — по одному: ${line}`);
  need(M.orders(x).good.has(M.own(x)), `${where}: образец не проходит собственную проверку: ${x.de}`);
  return x;
}

// Кадр мультика: «id.роль:метка=текст», «+» приклеивает к предыдущему, «_» — пробел
function frame(line, lang, where) {
  const [tokens, de, ru, uk] = line.split(' | ');
  const t = tokens.split(' ').map(s => {
    const m = /^(\+?)([a-z]+)(?:\.([a-z]+))?(?::([^=]+))?=(.+)$/.exec(s);
    need(m, `${where}: плашка «${s}»`);
    const tag = m[4] && m[4].includes('/') ? m[4].split('/')[LANGS.indexOf(lang)] : m[4];
    return { id: m[2], s: m[5].replace(/_/g, ' '), ...(m[3] && { r: m[3] }), ...(tag && { g: tag.replace(/_/g, ' ') }), ...(m[1] && { j: 1 }) };
  });
  need(new Set(t.map(x => x.id)).size === t.length, `${where}: плашки с одним id`);
  return { t, ...(de !== '-' && { de }), c: pick([ru, uk], lang, where) };
}

const previews = lang => JSON.parse(read(path.join(ROOT, lang === 'ru' ? 'data/course/previews.json' : `i18n/${lang}/course/previews.json`)));

function topic(id, lang) {
  const [head, ...rest] = read(path.join(__dirname, 'topics', id + '.txt')).split(/^== /m);
  const out = { id, why: {}, more: [], table: [] };
  for (const line of head.trim().split('\n')) {
    const m = /^([a-z]+)(?: ([a-z]+))?: (.+)$/.exec(line);
    need(m, `${id}: ${line}`);
    const [, name, arg, value] = m, tr = () => pick(value.split(' | '), lang, `${id} ${name}`);
    if (name === 'group') out.g = value;
    else if (name === 'mark') out.mark = value;
    else if (name === 'lessons') out.lessons = value.split(' ').map(l => { need(previews(lang)[l], `${id}: урок ${l}`); return { id: l, t: previews(lang)[l].title }; });
    else if (name === 'more') out.more.push(tr());
    else if (name === 'table') out.table.push(tr().split(' ; '));
    else if (name === 'pat') out.why[arg] = tr();
    else out[name] = tr();
  }
  for (const part of rest) {
    const [name, ...lines] = part.trim().split('\n');
    need(name === 'toon' || PARTS.includes(name), `${id}: раздел ${name}`);
    out[name] = lines.filter(Boolean).map(l => (name === 'toon' ? frame(l, lang, `${id} мультик`) : phrase(l, lang, `${id} ${name}`)));
  }
  return out;
}

function all(lang) {
  const list = TOPICS.map(id => topic(id, lang)), by = Object.fromEntries(list.map(t => [t.id, t]));
  // Задания из прошлых тем приносят с собой своё объяснение
  for (const t of list) for (const x of t.mix) if (x.p.includes(':')) {
    const [id, pat] = x.p.split(':');
    need(by[id] && by[id].why[pat] && TOPICS.indexOf(id) < TOPICS.indexOf(t.id), `${t.id}: ${x.p} — не прошлая тема`);
    t.why[x.p] = by[id].why[pat];
  }
  return list;
}

/* Арабская тема — русская, где каждая строка с кириллицей заменена переводом.
   Правка русской строки требует нового перевода: без него сборка встаёт. */
function arabic(list) {
  return list.map(t => {
    const file = id => JSON.parse(read(path.join(__dirname, 'ar', id + '.json'))), own = file(t.id), used = new Set();
    const tr = (s, dict) => {
      if (!/[а-яё]/i.test(s)) return s;
      const a = dict[s.replace(/\u2011/g, '-')] || dict[s];
      need(a, `${t.id}: нет арабского — ${s}`);
      need(!/[а-яёіїєґ]/i.test(a) && /[؀-ۿ]/.test(a), `${t.id}: это не арабский — ${a}`);
      if (dict === own) used.add(s);
      return a.replace(/(^|[\s(«])-(?=\p{L})/gu, '$1\u2011');
    };
    const walk = v => (typeof v === 'string' ? tr(v, own) : Array.isArray(v) ? v.map(walk) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v);
    const { why, lessons, ...rest } = t, out = { id: t.id, why: {}, ...walk(rest) };
    for (const [k, s] of Object.entries(why)) out.why[k] = tr(s, k.includes(':') ? file(k.split(':')[0]) : own);
    out.lessons = lessons.map(l => ({ id: l.id, t: previews(AR)[l.id].title }));
    const extra = Object.keys(own).filter(s => !used.has(s) && !used.has(s.replace(/(^|[\s(«])-(?=\p{L})/gu, '$1\u2011')) && !Object.values(why).includes(s));
    need(!extra.length, `${t.id}: лишний арабский перевод — ${extra[0]}`);
    return out;
  });
}

function files() {
  const out = {};
  for (const lang of [...LANGS, AR]) {
    const list = lang === AR ? arabic(all('ru')) : all(lang), dir = (lang === 'ru' ? 'data' : 'i18n/' + lang) + '/grammar/';
    out[dir + 'index.json'] = JSON.stringify({
      groups: GROUPS.filter(g => list.some(t => t.g === g[0])).map(g => ({ id: g[0], title: lang === AR ? GROUPS_AR[g[0]] : g[1 + LANGS.indexOf(lang)] })),
      items: list.map(t => ({ id: t.id, g: t.g, title: t.title, mark: t.mark }))
    }) + '\n';
    for (const t of list) out[dir + t.id + '.json'] = JSON.stringify(t) + '\n';
  }
  return out;
}

module.exports = { TOPICS, GROUPS, PARTS, all };
if (require.main === module) {
  const list = all('ru'), out = files();
  const dir = path.join(ROOT, 'data/grammar');
  const extra = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => !out['data/grammar/' + f]) : [];
  need(!extra.length, 'лишние файлы: ' + extra);
  output(out, `${list.length} тем, ${list.reduce((n, t) => n + PARTS.reduce((k, p) => k + t[p].length, 0), 0)} фраз`);
}
