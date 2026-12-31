/* ═══════════════════════════════════════════════
   js/word-watch.js — умные слова: перевод, который открывают снова и снова

   Одна точка входа для всех разделов — WordWatch.open(слово): «человек
   открыл перевод». Зовут её подсказки уроков (js/lesson-render.js), ридера
   (js/reader.js: книги, новости, история, праздники, земли), словаря книги
   (js/reader-dict.js) и автошколы (js/fahrschule.js), карточки урока
   (js/flashcards.js) и книги (js/reader-cards.js), вкладка «Словарь»
   (js/vocab.js). Наведение мыши, звук, тесты и страница повторения не
   зовут её никогда.

   Правило: SMART.OPENS открытий за SMART.WINDOW — слово идёт в «Повторение
   слов» (js/review.js берёт список из view()). Все пороги, формат записи и
   слияние устройств — в js/progress-model.js (SMART, smart*), хранилище —
   localStorage dm_smart_words, облако — поле extra.smart снимка.

   Слово хранит всё, что нужно карточке (перевод, произношение, источник):
   глоссарии книг на странице повторения не грузятся. Есть слово в словаре
   курса — карточка берётся оттуда, на текущем языке.

   Слово уже повторяется, а перевод открыли снова — значит, забыто: ступень
   не выше 1, показ не позже завтра (см. lapse).

   Запись идёт после нажатия, в свободный момент; в сеть отсюда ничего не
   уходит: облако заберёт запись вместе с остальным снимком.
   ═══════════════════════════════════════════════ */

const WordWatch = (() => {
  const KEY = 'dm_smart_words';
  const REVIEW_KEY = 'dm_review';
  const BOOKS = 'dm_book_words:';
  const M = typeof ProgressModel !== 'undefined' ? ProgressModel : null;
  // страница → раздел и адрес, по которому источник можно открыть снова
  const PAGES = {
    books: ['book', 'books.html#book='], news: ['news', 'news.html#news='],
    history: ['history', 'history.html#history='], holidays: ['feast', 'holidays.html#holiday='],
    laender: ['land', 'laender.html#land='], fahrschule: ['drive', 'fahrschule.html#u=']
  };

  /* ── хранилище: переполнено или закрыто — чтение продолжается без записи ── */
  function readJson(key) {
    try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; }
    catch (e) { return null; }
  }
  function put(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }
  function bookWords() {
    const out = {};
    try {
      Object.keys(localStorage).forEach(k => { if (k.startsWith(BOOKS)) out[k.slice(BOOKS.length)] = readJson(k) || {}; });
    } catch (e) {}
    return out;
  }

  /* ── ключ слова ── */
  function keyOf(de, article) {
    const key = M.wordKey(de);
    const a = (/^(der|die|das)(?= \(|$)/.exec(String(article || '').trim()) || [])[1];
    return a && /^[A-ZÄÖÜ]/.test(key) ? a + ' ' + key : key;
  }
  // Служебные слова и имена. Правило — в js/reader-words.js; без него не берём ничего
  function skip(pos, key) {
    const w = M.bareWord(key);
    return w.length < 2 || typeof ReaderWords === 'undefined'
      || ReaderWords.isFunctionWord(pos, w) || ReaderWords.isNamePos(pos);
  }

  /* ── один раз: слова, которые уже часто открывали в книгах ── */
  function sourceOfBook(id) {
    const kind = /^holiday-/.test(id) ? 'feast' : /-b[12]$/.test(id) ? 'land' : /-20\d\d$/.test(id) ? 'news' : '';
    return kind ? kind + ':' + id : (PAGE_BOOKS.includes(id) ? 'history:' : 'book:') + id;
  }
  const PAGE_BOOKS = ['romer-und-germanen', 'frankenreich', 'mittelalter', 'reformation', 'preussen-aufklaerung',
    'napoleon', 'revolution-industrialisierung', 'kaiserreich', 'erster-weltkrieg', 'weimar',
    'nationalsozialismus', 'geteiltes-deutschland', 'deutsche-einheit', 'nach-der-einheit'];
  function migrate(data, now) {
    const known = new Set(Object.keys(readJson('dm_vocab_known') || {}).map(M.wordKey));
    const found = {};
    Object.entries(bookWords()).forEach(([id, words]) => Object.entries(words).forEach(([lemma, r]) => {
      if (!r || typeof r !== 'object' || !(r.n >= M.SMART.OPENS) || r.status === 'known' || r.fn || !r.ru) return;
      const ts = Number(r.ts) || 0, key = keyOf(lemma, r.art);
      if (ts <= now - M.SMART.WINDOW || ts > now || skip(r.pos, key) || known.has(key) || data.w[key]) return;
      // когда открывали раньше, не записано: ставим открытия подряд перед последним
      const o = Array.from({ length: Math.min(r.n, M.SMART.KEEP) }, (_, i) => ts - i * 2 * M.SMART.GAP);
      found[key] = M.smartRec(found[key], { o, ru: r.ru, s: sourceOfBook(id) });
    }));
    return { m: now, w: { ...data.w, ...found } };
  }

  function load(now = Date.now()) {
    const data = M.smart(readJson(KEY) || {});
    if (data.m) return data;
    const next = migrate(data, now);
    put(KEY, next);
    return next;
  }

  /* ── подсмотрел слово, которое уже повторяется ── */
  function dayOf(now, plus = 0) {
    const d = new Date(now);
    d.setDate(d.getDate() + plus);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  }
  // n и s прежние; t новое, иначе слияние с облаком вернёт старую запись. Второй раз
  // за день менять уже нечего. Слово, которое ждёт показа сегодня, сегодня и остаётся.
  function lapse(rec, now) {
    const tomorrow = dayOf(now, 1);
    if (!rec || now - (Number(rec.t) || 0) < M.SMART.QUIET) return null;
    if (!(rec.b > 1) && !(rec.d > tomorrow)) return null;
    return { ...rec, b: Math.min(1, Number(rec.b) || 0), d: rec.d > tomorrow ? tomorrow : rec.d, t: now };
  }

  /* ── открытие ── */
  function record(ref, now) {
    const review = readJson(REVIEW_KEY) || {};
    const data = load(now);
    const own = keyOf(ref.de, ref.a);
    if (!own) return;
    const pool = new Set([own, ...Object.keys(data.w), ...Object.keys(review).map(M.wordKey)]);
    const key = M.sameWord(own, pool);
    const take = !!ref.ru && !skip(ref.pos, key);
    const old = data.w[key];
    const removedAt = old ? M.smartRemoved(old) : 0;
    let fresh = true, back = true;
    if (take) {
      const add = { o: [now], ru: ref.ru, s: ref.s };
      if (ref.ipa) add.ipa = ref.ipa;
      if (ref.form) { add.de = ref.form; add.p = 1; }
      else if (M.wordKey(ref.de) !== String(ref.de).trim() && !/[→(]/.test(ref.de)) add.de = String(ref.de).trim();   // «sich nähern»
      const rec = M.smartRec(old, add);
      fresh = !old || JSON.stringify(old.o.map(M.openedAt)) !== JSON.stringify(rec.o.map(M.openedAt));
      back = !removedAt || M.smartReady(rec, removedAt) > 0;   // убранное слово вернут только новые открытия
      data.w[key] = rec;
      put(KEY, M.smartPrune(data, review, now));
    }
    if (!fresh || !back) return;
    let changed = false;
    Object.keys(review).forEach(de => {
      const next = M.sameWord(M.wordKey(de), pool) === key ? lapse(review[de], now) : null;
      if (next) { review[de] = next; changed = true; }
    });
    if (changed) put(REVIEW_KEY, review);
  }

  /* ── очередь: нажатие не ждёт записи ── */
  let queue = [], timer = null;
  function flush() {
    clearTimeout(timer); timer = null;
    const list = queue; queue = [];
    list.forEach(([ref, at]) => { try { record(ref, at); } catch (e) { console.warn('[WordWatch]', e); } });
  }
  // ref: { de, a, ru, ipa, pos, s, form } — слово, артикль, перевод, произношение,
  // часть речи, источник; form — нажатая форма, если перевод есть только у неё
  function open(ref, now) {
    if (!M || !ref || !ref.de) return;
    queue.push([ref, now == null ? Date.now() : now]);
    if (!timer) timer = setTimeout(flush, 60);
  }

  // Раздел берём из адреса страницы: «book:bremer», «lesson:a1-03», «dict»
  function source(id) {
    let path = '';
    try { path = location.pathname; } catch (e) {}
    if (/\/lessons\//.test(path)) return 'lesson:' + (id || '');
    const page = PAGES[(/([a-z]+)\.html$/.exec(path) || [])[1]];
    return page ? page[0] + ':' + (id || '') : 'dict';
  }
  function sourceHref(s) {
    const [kind, id] = String(s || '').split(/:(.*)/);
    if (kind === 'dict') return 'index.html#dict';
    if (!id) return '';
    if (kind === 'lesson') { const [lv, n] = id.split('-'); return n ? `lessons/${lv}/lesson-${n}/index.html` : ''; }
    const page = Object.values(PAGES).find(p => p[0] === kind);
    return page ? page[1] + encodeURIComponent(id) : '';
  }

  /* ── для повторения ── */
  // Когда слову поставили «Знаю» — в «Словаре» или в сборнике книги
  function knownSince() {
    const out = new Map();
    const add = (key, v) => {
      if (v && v.status === 'known') out.set(key, Math.max(out.get(key) || 0, Number(v.statusTs ?? v.ts) || 0));
    };
    Object.entries(readJson('dm_vocab_status') || {}).forEach(([de, v]) => add(M.wordKey(de), v));
    Object.values(bookWords()).forEach(words => Object.entries(words).forEach(([lemma, v]) => add(keyOf(lemma, v && v.art), v)));
    return out;
  }
  const isReady = rec => M.smartReady(rec, M.smartRemoved(rec)) > 0;
  function hasReady() { return !!M && Object.values(load().w).some(isReady); }

  /* items — слова курса, map — dm_review. Отдаёт:
       info  — Map: ключ карточки → { n, last, s, ready, hidden };
       items — слова, которых в курсе нет, готовыми карточками.          */
  function view(items, map) {
    const info = new Map(), extra = [];
    const data = M ? load() : { w: {} };
    const keys = Object.keys(data.w);
    if (!keys.length) return { info, items: extra };

    const course = new Map(), own = new Set(), review = new Map();
    const pool = new Set([...keys, ...items.map(it => M.wordKey(it.de)), ...Object.keys(map).map(M.wordKey)]);
    const same = de => M.sameWord(M.wordKey(de), pool);
    items.forEach(it => {
      if (it.parts) { own.add(it.de); return; }          // слово дня живёт по своим правилам
      const key = same(it.de), was = course.get(key);
      // «machen» важнее, чем «machen → gemacht» и «sich …»
      if (!was || (was.de !== key && (it.de === key || (/→/.test(was.de) && !/→/.test(it.de))))) course.set(key, it);
    });
    Object.keys(map).forEach(de => { const k = same(de); if (!review.has(k) || de === k) review.set(k, de); });

    const merged = new Map();
    keys.forEach(k => merged.set(same(k), M.smartRec(merged.get(same(k)), data.w[k])));
    let known = null;
    merged.forEach((rec, key) => {
      const removedAt = M.smartRemoved(rec), it = course.get(key);
      let n = M.smartReady(rec, removedAt);
      const hidden = removedAt > 0 && !n;
      if (n) {
        known = known || knownSince();
        n = M.smartReady(rec, Math.max(removedAt, known.get(key) || known.get(M.bareWord(key)) || 0));
      }
      // запись о повторении уже есть под другим написанием — продолжаем её
      const de = it && map[it.de] ? it.de : review.get(key) || (it ? it.de : key);
      if (own.has(de)) return;
      const opened = rec.o.map(M.openedAt).filter(t => t > removedAt);
      const mark = { key, n: opened.length, last: opened.at(-1) || 0, s: rec.s || '', ready: n > 0, hidden };
      info.set(de, mark);
      if (it && it.de !== de) info.set(it.de, { ...mark, hidden: true });
      if (it && it.de === de) return;
      const face = it || { w: M.bareWord(rec.de || key), a: (/^(der|die|das) (?=[A-ZÄÖÜ])/.exec(rec.de || key) || [])[1] || '', ru: rec.ru, ipa: rec.ipa };
      if (face.ru && !hidden && (n || map[de])) extra.push({ de, w: face.w, a: face.a, ru: face.ru, ipa: face.ipa || '', smart: true });
    });
    return { info, items: extra };
  }

  // «Убрать» и «Вернуть»: отметка на всех записях этого слова
  function mark(key, field, now) {
    flush();
    const data = load(now), pool = new Set([...Object.keys(data.w), key]);
    Object.entries(data.w).forEach(([k, rec]) => {
      if (k !== key && M.sameWord(k, pool) !== key) return;
      rec[field] = field === 'x' ? Math.max(now, (rec.r || 0) + 1) : Math.max(now, rec.x || 0);
    });
    put(KEY, data);
    if (typeof Progress !== 'undefined') { try { Progress.notify(); } catch (e) {} }
  }

  if (typeof window !== 'undefined' && window.addEventListener) {
    // раньше отправки снимка в облако (js/cloud-sync.js): она слушает те же события
    window.addEventListener('pagehide', flush);
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
    }
  }

  return {
    KEY, open, flush, source, sourceHref, view, hasReady,
    remove: (key, now = Date.now()) => mark(key, 'x', now),
    restore: (key, now = Date.now()) => mark(key, 'r', now)
  };
})();
if (typeof module !== 'undefined') module.exports = WordWatch;
