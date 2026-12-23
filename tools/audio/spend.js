'use strict';
/* Spending guard for paid speech synthesis.
   spent.json counts every character ever sent, retries included. A request is
   written down BEFORE it leaves, so a crash can only overcount. LIMIT is a
   constant on purpose: raising it needs the owner's word, not a flag. */
const fs = require('node:fs');
const path = require('node:path');

const LIMIT = 200000;
// Prices of swedencentral, USD per million characters.
const USD_PER_MILLION = 15;      // Neural
const USD_PER_MILLION_HD = 22;   // Neural HD and MAI-Voice
// Speech recognition is billed by time and has its own ceiling, for good.
const USD_PER_HOUR = 0.36;       // Fast Transcription
const LISTEN_USD = 1;
const FILE = path.join(__dirname, 'spent.json');

const money = dollars => '$' + dollars.toFixed(2);
// Runs made before HD voices have no price of their own: plain Neural.
const spentUsd = data => data.runs.reduce((n, r) => n + (r.usd ?? r.chars * USD_PER_MILLION / 1e6), 0);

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

// maxUsd: a ceiling for this run only, retries included.
function open(what, file = FILE, maxUsd = Infinity) {
  const lock = file + '.lock';
  try { fs.closeSync(fs.openSync(lock, 'wx')); } catch (e) {
    throw new Error(`Уже идёт другая генерация (${lock}). Если она точно не идёт, удали этот файл.`);
  }
  let data;
  try { data = read(file); } catch (e) { fs.unlinkSync(lock); throw e; }
  let run = null;
  const save = () => {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 1) + '\n');
    fs.renameSync(tmp, file);
  };
  return {
    get sent() { return data.sent; },
    get left() { return LIMIT - data.sent; },
    get run() { return run || { requests: 0, chars: 0, usd: 0 }; },
    charge(chars, price = USD_PER_MILLION) {
      const stop = text => Object.assign(new Error(text), { fatal: true });
      if (!Number.isSafeInteger(chars) || chars <= 0) throw stop('Неверное число символов');
      if (data.sent + chars > LIMIT) {
        throw stop(`Стоп: лимит ${LIMIT} символов. Отправлено ${data.sent}, запрос на ${chars} не ушёл.`);
      }
      const cost = chars * price / 1e6;
      if ((run ? run.usd : 0) + cost > maxUsd) throw stop(`Стоп: потолок запуска ${money(maxUsd)}, запрос не ушёл.`);
      if (!run) data.runs.push(run = { at: new Date().toISOString(), what, requests: 0, chars: 0, usd: 0 });
      data.sent += chars; run.requests++; run.chars += chars;
      run.usd = Number((run.usd + cost).toFixed(6));
      save();
    },
    chargeSeconds(seconds) {
      const l = data.listen || (data.listen = { requests: 0, seconds: 0, usd: 0 });
      const cost = seconds * USD_PER_HOUR / 3600;
      if (!(seconds > 0) || l.usd + cost > LISTEN_USD) throw Object.assign(new Error(`Стоп: потолок распознавания ${money(LISTEN_USD)}, запрос не ушёл.`), { fatal: true });
      l.requests++; l.seconds = Number((l.seconds + seconds).toFixed(3)); l.usd = Number((l.usd + cost).toFixed(6));
      save();
    },
    close() { try { fs.unlinkSync(lock); } catch (e) {} }
  };
}

module.exports = { LIMIT, USD_PER_MILLION, USD_PER_MILLION_HD, USD_PER_HOUR, LISTEN_USD, FILE, money, spentUsd, read, open };
