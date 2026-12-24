'use strict';
/* Puts recognised words on the words of the book, in order. The book text is
   the truth: recognition only lends its times. Old forms («jappte», «ward»)
   come back misheard, so words are compared by likeness, and a word nobody
   recognised gets a time between its neighbours. */
const WORD_RE = /[\p{L}\p{M}]+(?:[-'’][\p{L}\p{M}]+)*/gu;   // the words of js/reader.js
const words = text => text.match(WORD_RE) || [];
const norm = w => w.toLowerCase().replace(/ß/g, 'ss').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/[^\p{L}\p{N}]/gu, '');

function likeness(a, b) {
  a = norm(a); b = norm(b);
  if (!a || !b) return 0;
  let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]));
    row = next;
  }
  return 1 - row[b.length] / Math.max(a.length, b.length);
}

/* heard: [{ text, start, end }] in seconds. Returns the pairs of the best
   alignment: [bookIndex | -1, heardIndex | -1]. */
function pair(book, heard) {
  const SKIP = -0.45;                       // price of a word without a partner
  const n = book.length, m = heard.length;
  const gain = (i, j) => likeness(book[i], heard[j].text) * 2 - 1;
  const best = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i && j ? 0 : (i + j) * SKIP)));
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    best[i][j] = Math.max(best[i - 1][j - 1] + gain(i - 1, j - 1), best[i - 1][j] + SKIP, best[i][j - 1] + SKIP);
  }
  const out = [];
  for (let i = n, j = m; i || j;) {
    if (i && j && Math.abs(best[i][j] - best[i - 1][j - 1] - gain(i - 1, j - 1)) < 1e-9) out.push([--i, --j]);
    else if (i && Math.abs(best[i][j] - best[i - 1][j] - SKIP) < 1e-9) out.push([--i, -1]);
    else out.push([-1, --j]);
  }
  return out.reverse();
}

/* Start of every book word in hundredths of a second, plus what needs a look:
   missing — book words nobody heard, extra — heard words that are not in the
   book, unlike — paired words that sound different. */
function align(text, heard, duration, from = 0) {
  const book = words(text), pairs = pair(book, heard);
  const start = Array(book.length).fill(null);
  const report = { missing: [], extra: [], unlike: [] };
  for (const [i, j] of pairs) {
    if (i < 0) report.extra.push(heard[j].text);
    else if (j < 0) report.missing.push(book[i]);
    else {
      start[i] = heard[j].start;
      if (likeness(book[i], heard[j].text) < 1) report.unlike.push(`${book[i]} → ${heard[j].text}`);
    }
  }
  // Unheard words share the gap between their neighbours by length
  for (let i = 0; i < start.length; i++) {
    if (start[i] !== null) continue;
    let z = i;
    while (z < start.length && start[z] === null) z++;
    const a = i ? i - 1 : 0;                // the word before starts the span
    const left = i ? start[i - 1] : from, right = z < start.length ? start[z] : duration;
    const size = book.slice(a, z).reduce((s, w) => s + w.length, 0);
    let done = 0;
    for (let k = a; k < z; k++) { if (start[k] === null) start[k] = left + (right - left) * done / size; done += book[k].length; }
  }
  for (let i = 1; i < start.length; i++) start[i] = Math.max(start[i], start[i - 1]);
  return { times: start.map(t => Math.round(t * 100)), ...report };
}

// 1952 and «neunzehnhundertzweiundfünfzig» are the same to the ear
const ONES = 'null ein zwei drei vier fünf sechs sieben acht neun zehn elf zwölf dreizehn vierzehn fünfzehn sechzehn siebzehn achtzehn neunzehn'.split(' ');
const TENS = ' zehn zwanzig dreißig vierzig fünfzig sechzig siebzig achtzig neunzig'.split(' ');
function number(n) {
  if (n < 20) return ONES[n];
  if (n < 100) return (n % 10 ? ONES[n % 10] + 'und' : '') + TENS[Math.floor(n / 10)];
  if (n < 1000 || (n >= 1100 && n < 2000)) return number(Math.floor(n / 100)) + 'hundert' + (n % 100 ? number(n % 100) : '');
  if (n >= 1e6 && n < 1e9) return (n < 2e6 ? 'eine Million' : number(Math.floor(n / 1e6)) + ' Millionen') + (n % 1e6 ? number(n % 1e6) : '');
  if (n < 1e6) return number(Math.floor(n / 1000)) + 'tausend' + (n % 1000 ? number(n % 1000) : '');
  return String(n);
}

const ordinal = n => (({ 1: 'erste', 3: 'dritte', 7: 'siebte', 8: 'achte' })[n] || number(n) + (n < 20 ? 'te' : 'ste'));
// Recognition writes numbers its own way: «halb sieben» comes back as 6:30 Uhr,
// «null eins sieben» as 017, «eins, zwei, drei» as 123. Every reading is tried.
function readings(text) {
  const base = text.replace(/(\d)[. ](?=\d{3}\b)/g, '$1').replace(/%/g, ' prozent').replace(/km\/h/g, ' kilometer pro stunde')
    .replace(/(\d+),(\d\d) ?(?:€|Euro)/g, '$1 euro $2').replace(/€/g, ' euro').replace(/\+/g, ' plus ').replace(/CO₂/g, 'CO2')
    .replace(/\bDr\./g, 'Doktor').replace(/(\d) ?cm\b/g, '$1 Zentimeter').replace(/(\d) ?km\b/g, '$1 Kilometer').replace(/(\d) ?mm\b/g, '$1 Millimeter').replace(/ I\.$/, ' der Erste');
  const clock = half => t => t.replace(/\b(\d{1,2}):(\d\d)( Uhr)?/g, (_, h, m, uhr) => {
    h = Number(h); m = Number(m);
    if (half && m === 30) return 'halb ' + number(h % 12 + 1);
    if (half && m === 15) return 'viertel nach ' + number(h % 12 || 12);
    if (half && m === 45) return 'viertel vor ' + number(h % 12 + 1);
    return (h === 1 ? 'ein' : number(h)) + ' uhr ' + (m ? number(m) : '');
  });
  const cardinal = t => t.replace(/\d+/g, n => number(Number(n)));
  const digits = t => t.replace(/\d+/g, n => [...n].map(d => ONES[d]).join(''));
  const ordinals = t => t.replace(/\b(\d{1,2})\.(?=\s+\p{L})/gu, (_, n) => ordinal(Number(n)));
  return [...new Set([clock(false), clock(true)].flatMap(c => [t => t, ordinals].flatMap(o => [cardinal, digits].map(d => norm(d(o(c(base))))))))];
}

/* How much of the text was heard, 0…1. Spaces do not count: recognition joins
   and splits compounds as it likes. */
function similar(text, heard) {
  let best = 0;
  for (const a of readings(text)) for (const b of readings(heard)) best = Math.max(best, likeness(a, b));
  return best;
}

module.exports = { WORD_RE, words, likeness, similar, align };
