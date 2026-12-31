/* ═══════════════════════════════════════════════
   js/review.js — повторение слов по интервалам (модель, без DOM)

   Колода «на сегодня» из слов курса (data/vocab/index.json — тот же
   файл, что у вкладки «Словарь»; js/i18n.js подменяет его переведённой
   копией). В колоду идут слова уроков, где пройдены карточки или урок
   засчитан целиком: человек их уже видел, повторение их закрепляет.

   Хранилище — localStorage dm_review, облако — поле review снимка
   (js/progress.js, правило слияния ProgressModel.review):
     { «der Montag»: { b, d, t, n, s } }
       b — ступень 0…6 (0 — после ошибки);
       d — день следующего показа, YYYY-MM-DD по местному времени;
       t — время последнего ответа, мс (для слияния устройств);
       n — сколько раз отвечали;
       s — день первого ответа (по нему считаем «новых сегодня»).

   Ответ «Знаю» поднимает ступень, интервал растёт: 1 → 3 → 7 → 16 →
   35 → 90 дней. «Не знаю» — ступень 0, слово вернётся завтра (а в этой
   же сессии ещё раз — это делает js/flashcards.js).

   Новых слов — не больше NEW_PER_DAY в день, сессия — не больше
   SESSION_MAX карточек: после недели перерыва человек не получает
   стену из сотни слов, а проходит её порциями.
   Слова, отмеченные «Знаю» во вкладке «Словарь», новыми не предлагаются.

   Умные слова (js/word-watch.js) — те, чей перевод человек открывает снова
   и снова в любом разделе. Среди новых слов дня им отдано до SMART.PER_DAY
   мест, сначала тем, что открывали чаще; остальное — словам уроков, а
   свободные места переходят друг к другу. Убранное слово не показывается,
   пока его снова не откроют несколько раз.

   Слово дня (data/compounds/index.json, tools/compounds) — длинное или
   «непереводимое» слово: одно новое в день, по порядку файла, сверх
   лимита новых слов и независимо от пройденных уроков. Дальше оно живёт
   по тем же интервалам и в том же dm_review. Признак — поле parts.
   ═══════════════════════════════════════════════ */

const Review = (() => {
  const KEY = 'dm_review';
  const NEW_PER_DAY = 10;
  const SESSION_MAX = 20;
  const MAX_BOX = 6;
  // интервал в днях после ответа «Знаю» — по новой ступени
  const INTERVALS = [1, 1, 3, 7, 16, 35, 90];
  const SECONDS_PER_CARD = 10;

  /* ── даты: местный день, арифметика через UTC (без сдвигов на DST) ── */
  function today(now) {
    const d = now instanceof Date ? now : new Date(now == null ? Date.now() : now);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  }
  function addDays(day, n) {
    const [y, m, d] = day.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
  }
  function daysBetween(a, b) {
    const t = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
    return Math.round((t(b) - t(a)) / 86400000);
  }

  /* ── хранилище ── */
  function readJson(key) {
    try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v && typeof v === 'object' ? v : null; }
    catch (e) { return null; }
  }
  function read() {
    const raw = readJson(KEY) || {};
    // та же чистка, что при слиянии с облаком: битые записи не доживают до расписания
    return typeof ProgressModel !== 'undefined' ? ProgressModel.review(raw) : raw;
  }
  function write(map) {
    try { localStorage.setItem(KEY, JSON.stringify(map)); } catch (e) {}
    if (typeof Progress !== 'undefined') { try { Progress.notify(); } catch (e) {} }
  }

  /* ── ответ ── */
  function schedule(prev, good, day, now) {
    const box = prev ? prev.b : 0;
    const b = good ? Math.min(box + 1, MAX_BOX) : 0;
    const rec = { b, d: addDays(day, good ? INTERVALS[b] : 1), t: now, n: (prev ? prev.n : 0) + 1 };
    rec.s = prev && prev.s ? prev.s : day;
    return rec;
  }
  function answer(de, good, now) {
    const t = now == null ? Date.now() : now;
    const map = read();
    const rec = schedule(map[de], !!good, today(t), t);
    map[de] = rec;
    write(map);
    return rec;
  }

  /* ── какие уроки «открыли» свои слова ── */
  function openedLessons() {
    const ids = new Set();
    const progress = readJson('dm_progress');
    (progress && Array.isArray(progress.completedLessons) ? progress.completedLessons : []).forEach(id => ids.add(id));
    try {
      Object.keys(localStorage).forEach(k => {
        if (!k.startsWith('dm_sections:')) return;
        const sec = readJson(k);
        if (sec && Array.isArray(sec.done) && sec.done.includes('flashcards')) ids.add(k.slice('dm_sections:'.length));
      });
    } catch (e) {}
    return ids;
  }
  function knownWords() {
    return readJson('dm_vocab_known') || {};
  }
  // Нужен ли словарь курса (~140 КБ): без пройденных карточек и без истории
  // повторений из него нечего взять, хватит слова дня
  function needsCourse(words) {
    if (openedLessons().size) return true;
    if (typeof WordWatch !== 'undefined' && WordWatch.hasReady()) return true;
    const own = new Set(words.map(it => it.de));
    return Object.keys(read()).some(de => !own.has(de));
  }

  /* ── план на день ──
     items — слова словаря в порядке курса ({ de, l, … }).
     Повторы: все слова с записью и днём показа ≤ сегодня (сначала самые
     просроченные, потом с меньшей ступенью). Новые: слова открытых уроков
     без записи, не отмеченные «Знаю», в порядке курса, сколько осталось
     от дневного лимита. word — новое слово дня, если сегодня его ещё не
     было.                                                                */
  function plan(items, opts) {
    opts = opts || {};
    const day = opts.day || today();
    const map = opts.map || read();
    const lessons = opts.lessons || openedLessons();
    const known = opts.known || knownWords();
    const course = Array.isArray(items) ? items : [];
    const smart = typeof WordWatch !== 'undefined' ? WordWatch.view(course, map) : { info: new Map(), items: [] };
    const list = course.concat(smart.items);
    const mark = de => smart.info.get(de) || {};

    const due = [];
    const fresh = [];
    let tomorrow = 0;
    let next = null;
    const nextDay = addDays(day, 1);
    let introduced = 0, introducedSmart = 0;
    const often = [];         // умные слова, которых ещё не было в повторении
    const words = list.filter(it => it && it.parts);
    const own = new Set(words.map(it => it.de));
    Object.entries(map).forEach(([de, r]) => {
      if (r.s !== day || own.has(de)) return;
      introduced++;
      if (mark(de).ready) introducedSmart++;
    });
    const unseen = words.filter(it => !map[it.de]);
    const word = words.some(it => map[it.de] && map[it.de].s === day) ? null : unseen[0] || null;
    const newLeft = Math.max(0, NEW_PER_DAY - introduced);
    let freshTotal = 0;

    list.forEach(it => {
      if (!it || !it.de || mark(it.de).hidden) return;
      const rec = map[it.de];
      if (rec) {
        if (rec.d <= day) due.push(it);
        else {
          if (rec.d === nextDay) tomorrow++;
          if (!next || rec.d < next) next = rec.d;
        }
        return;
      }
      if (!it.parts && mark(it.de).ready) { often.push(it); return; }
      if (it.parts || it.news || !lessons.has(it.l) || known[it.de]) return;
      freshTotal++;
      if (fresh.length < newLeft) fresh.push(it);
    });
    often.sort((a, b) => mark(b.de).n - mark(a.de).n || mark(b.de).last - mark(a.de).last || (a.de < b.de ? -1 : 1));
    const perDay = often.length ? ProgressModel.SMART.PER_DAY : 0;
    const oftenNow = Math.min(often.length, newLeft, Math.max(perDay - introducedSmart, newLeft - fresh.length, 0));
    fresh.length = Math.min(fresh.length, newLeft - oftenNow);
    fresh.unshift(...often.slice(0, oftenNow));
    freshTotal += often.length;
    due.sort((a, b) => (map[a.de].d < map[b.de].d ? -1 : map[a.de].d > map[b.de].d ? 1 : map[a.de].b - map[b.de].b));

    // завтра придут и новые слова, если они ещё остались в открытых уроках
    const freshLeft = freshTotal - fresh.length;
    const wordsLeft = unseen.length - (word ? 1 : 0);
    if (freshLeft > 0 || wordsLeft > 0) next = nextDay;      // раньше завтрашнего дня ничего не бывает
    return {
      day,
      due,
      fresh,
      word,
      total: due.length + fresh.length + (word ? 1 : 0),
      tomorrow: tomorrow + Math.min(NEW_PER_DAY, freshLeft) + (wordsLeft > 0 ? 1 : 0),
      next,
      tracked: Object.keys(map).length,
      opened: lessons.size,
      smart: smart.info        // подпись «Вы открывали это слово …» и «Убрать»
    };
  }

  // Колода одной сессии: слово дня, потом повторы, потом новые
  function session(p) {
    return (p.word ? [p.word] : []).concat(p.due, p.fresh).slice(0, SESSION_MAX);
  }

  function minutes(n) {
    return Math.max(1, Math.round(n * SECONDS_PER_CARD / 60));
  }

  /* ── данные ── */
  const loading = {};
  function getItems(name) {
    if (!loading[name]) {
      loading[name] = fetch('data/' + name + '/index.json')
        .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(d => d.items || [])
        .catch(e => { delete loading[name]; throw e; });
    }
    return loading[name];
  }
  // Слова дня + слова курса, если они нужны. Без файла слова дня повторение
  // работает как раньше.
  function load() {
    return getItems('compounds').catch(e => { if (needsCourse([])) return []; throw e; }).then(words => {
      if (!needsCourse(words)) return words;
      // на главной словарь уже может быть загружен вкладкой «Словарь»
      const course = typeof Vocab !== 'undefined' && Vocab.load ? Vocab.load() : getItems('vocab');
      return course.then(items => words.concat(items));
    });
  }
  // Список собран без курса, а он понадобился (прогресс пришёл из облака)
  function isStale(items) {
    return !items.some(it => !it.parts) && needsCourse(items);
  }

  return {
    KEY, NEW_PER_DAY, SESSION_MAX, INTERVALS,
    today, addDays, daysBetween,
    read, write, schedule, answer,
    openedLessons, needsCourse, plan, session, minutes, load, isStale
  };
})();
if (typeof module !== 'undefined') module.exports = Review;
