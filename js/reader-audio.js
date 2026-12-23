/* ═══════════════════════════════════════════════════════
   READER-AUDIO.JS — готовая озвучка книг

   Одно предложение — один mp3 в data/audio. Рядом со звуком лежит список
   data/audio/books/<книга>-<f|m>.json: какой файл у какого предложения и
   на какой сотой секунды начинается каждое его слово (по этому времени
   ридер листает страницу посреди предложения).

   Ищем по хешу ТЕКСТА, а не по номеру: исправили предложение в книге —
   старый звук к нему больше не подойдёт, и ридер прочтёт его прежним
   голосом. Файлы делает tools/audio/book.js, он же берёт отсюда clipHash.
   ═══════════════════════════════════════════════════════ */

const ReaderAudio = (() => {
  // Книги с готовой озвучкой. Проверка: node tools/audio/book.js --check
  const BOOKS = ['bremer'];
  const VOICES = ['f', 'm'];
  const DIR = 'data/audio/';

  // cyrb53, 64 бита: синхронный и одинаковый в браузере и в Node
  function clipHash(voice, text) {
    const s = voice + '\n' + text;
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    const hex = n => (n >>> 0).toString(16).padStart(8, '0');
    return hex(b) + hex(a);
  }

  const has = book => BOOKS.indexOf(book) >= 0;
  const listUrl = (book, voice) => DIR + 'books/' + book + '-' + voice + '.json';
  // v — отпечаток самого звука: переозвученный файл не возьмётся из кеша
  const clipUrl = (hash, v) => DIR + hash.slice(0, 2) + '/' + hash + '.mp3?v=' + v;

  const lists = Object.create(null);     // удачные списки, по адресу
  let current = null;                    // { book, voice, main, spare }

  function fetchList(book, voice) {
    const url = listUrl(book, voice);
    if (!lists[url]) {
      lists[url] = fetch(url)
        .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .catch(e => { delete lists[url]; throw e; });
    }
    return lists[url];
  }

  // Голос выбран (или сменён): готовим его список. Второй голос нужен
  // только без сети — вдруг скачан именно он.
  function use(book, voice) {
    if (!has(book)) { current = null; return Promise.resolve(false); }
    const same = current && current.book === book && current.voice === voice;
    const own = current = { book, voice, main: same ? current.main : null, spare: null };
    const other = VOICES.find(v => v !== voice);
    const spare = () => (navigator.onLine === false
      ? fetchList(book, other).then(l => { own.spare = l; }, () => {}) : Promise.resolve());
    return fetchList(book, voice)
      .then(l => { own.main = l; }, () => {})
      .then(spare)
      .then(() => !!(own.main || own.spare));
  }

  // Сеть пропала посреди чтения — самое время вспомнить про второй голос
  if (typeof window !== 'undefined') {
    window.addEventListener('offline', () => { if (current) use(current.book, current.voice); });
  }

  function find(list, text) {
    const hash = list && clipHash(list.voice, text);
    const row = hash && list.clips[hash];
    return row ? { url: clipUrl(hash, row[0]), times: row[1], gain: list.gain } : null;
  }

  // Звук предложения в порядке предпочтения; пусто — читаем прежним путём
  function clips(text) {
    if (!current) return [];
    return [find(current.main, text), find(current.spare, text)].filter(Boolean);
  }

  // Всё, что нужно скачать для книги выбранным голосом
  function files(book, voice) {
    if (!has(book)) return Promise.resolve([]);
    return fetchList(book, voice).then(l => [listUrl(book, voice)]
      .concat(Object.keys(l.clips).map(hash => clipUrl(hash, l.clips[hash][0]))));
  }

  // Какое слово звучит на секунде sec: номер последнего начавшегося
  function wordAt(times, sec) {
    let i = 0;
    while (i + 1 < times.length && times[i + 1] / 100 <= sec) i++;
    return i;
  }

  return { BOOKS, VOICES, clipHash, has, use, clips, files, wordAt };
})();

if (typeof module !== 'undefined') module.exports = ReaderAudio;
