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

module.exports = { WORD_RE, words, likeness, align };
