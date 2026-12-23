'use strict';
/* Spending guard for paid speech synthesis.
   spent.json counts every character ever sent, retries included. A request is
   written down BEFORE it leaves, so a crash can only overcount. LIMIT is a
   constant on purpose: raising it needs the owner's word, not a flag. */
const fs = require('node:fs');
const path = require('node:path');

const LIMIT = 200000;
const USD_PER_MILLION = 15;   // S1 Neural Text To Speech Characters, swedencentral
const FILE = path.join(__dirname, 'spent.json');

const usd = chars => '$' + (chars * USD_PER_MILLION / 1e6).toFixed(2);

function read(file = FILE) {
  let data;
  // A lost or broken counter must not start again from zero.
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
    throw new Error(`Счётчик трат ${file} не читается (${e.code || 'не JSON'}). Верни его из git, ничего не отправлено.`);
  }
  const sum = Array.isArray(data.runs) ? data.runs.reduce((n, r) => n + r.chars, 0) : NaN;
  if (!Number.isSafeInteger(data.sent) || data.sent < 0 || sum !== data.sent) {
    throw new Error(`Счётчик трат ${file} повреждён: сумма запусков не равна итогу. Ничего не отправлено.`);
  }
  return data;
}

function open(what, file = FILE) {
  const lock = file + '.lock';
  try { fs.closeSync(fs.openSync(lock, 'wx')); } catch (e) {
    throw new Error(`Уже идёт другая генерация (${lock}). Если она точно не идёт, удали этот файл.`);
  }
  let data;
  try { data = read(file); } catch (e) { fs.unlinkSync(lock); throw e; }
  let run = null;
  return {
    get sent() { return data.sent; },
    get left() { return LIMIT - data.sent; },
    get run() { return run || { requests: 0, chars: 0 }; },
    charge(chars) {
      const stop = text => Object.assign(new Error(text), { fatal: true });
      if (!Number.isSafeInteger(chars) || chars <= 0) throw stop('Неверное число символов');
      if (data.sent + chars > LIMIT) {
        throw stop(`Стоп: лимит ${LIMIT} символов. Отправлено ${data.sent}, запрос на ${chars} не ушёл.`);
      }
      if (!run) data.runs.push(run = { at: new Date().toISOString(), what, requests: 0, chars: 0 });
      data.sent += chars; run.requests++; run.chars += chars;
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(data, null, 1) + '\n');
      fs.renameSync(tmp, file);
    },
    close() { try { fs.unlinkSync(lock); } catch (e) {} }
  };
}

module.exports = { LIMIT, USD_PER_MILLION, FILE, usd, read, open };
