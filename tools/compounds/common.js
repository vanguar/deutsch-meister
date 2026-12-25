'use strict';
/* Общее для сборки идиом и слова дня: три языка в одной строке, запись файлов */
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.resolve(__dirname, '../..'), LANGS = ['ru', 'uk', 'ar'];
const read = f => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const SCRIPT = { ru: /[а-яё]/i, uk: /[а-яіїєґ]/i, ar: /[\u0600-\u06ff]/ };
// Чужие буквы выдают перепутанные столбцы
const WRONG = { ru: /[іїєґ\u0600-\u06ff]/i, uk: /[ыэъё\u0600-\u06ff]/i, ar: /[а-яёіїєґ]/i };

function pick(tr, lang, where) {
  if (tr.length !== 3) throw new Error(`${where}: переводов ${tr.length}, нужно 3 — ${tr.join(' | ')}`);
  const s = tr[LANGS.indexOf(lang)].trim();
  if (s !== '-' && (!SCRIPT[lang].test(s) || WRONG[lang].test(s))) throw new Error(`${where}: это не ${lang}: ${s}`);
  return s;
}

function output(files, note) {
  const check = process.argv.includes('--check'), stale = [];
  for (const [f, text] of Object.entries(files)) {
    const file = path.join(ROOT, f);
    if (check) { if (!fs.existsSync(file) || read(file) !== text) stale.push(f); continue; }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  if (stale.length) { console.error('Устарело, запусти сборку: ' + stale.slice(0, 5).join(', ')); process.exitCode = 1; } else console.log((check ? 'PASS ' : 'Собрано: ') + note);
}
module.exports = { ROOT, LANGS, read, pick, output };
