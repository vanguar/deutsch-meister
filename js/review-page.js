/* ═══════════════════════════════════════════════
   js/review-page.js — страница «Повторение слов» (review.html)

   План дня считает js/review.js, карточки показывает js/flashcards.js
   в произвольном режиме (как карточки книги): здесь только склейка.

   • «Помню» / «Не помню» сразу пишут ответ (Review.answer) — закрыл
     страницу посреди сессии, отвеченное не пропало;
   • «Не помню» повторно в этой же сессии не повышает ступень: слово
     всё равно вернётся завтра;
   • после сессии — итог и, если остались слова, «Ещё N»;
   • слово дня (поле parts) — особая карточка: на обороте слово
     разъезжается на части, под ними перевод и пример с озвучкой;
   • умное слово (js/word-watch.js) — под карточкой видно, сколько раз его
     открывали и где; «Убрать» снимает его с повторения, «Вернуть» отменяет;
   • +10 XP за первую завершённую сессию дня (событие review:<день>,
     повтор не начисляет второй раз).
   ═══════════════════════════════════════════════ */

(function () {
  'use strict';

  const XP_PER_DAY = 10;
  const $ = id => document.getElementById(id);
  const t = s => (window.I18N ? I18N.t(s) : s);

  let items = null;
  let deck = [];
  let missed = new Set();     // «Не помню» в этой сессии
  let stats = null;
  let left = 0;               // сколько слов было на сегодня в начале сессии
  let removed = null;         // последнее убранное слово, пока его можно вернуть
  let screen = 'loading';     // loading | session | empty | clear | done

  function plural(n, one, few, many) {
    const a = n % 10, b = n % 100;
    if (a === 1 && b !== 11) return one;
    if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return few;
    return many;
  }
  const word = n => plural(n, 'слово', 'слова', 'слов');

  function status(text) {
    const el = $('rvStatus');
    el.textContent = text || '';
    el.hidden = !text;
  }

  function whenText(next, day) {
    if (!next) return 'Новые слова появятся после следующих уроков.';
    const n = Review.daysBetween(day, next);
    if (n <= 1) return 'Следующее повторение — завтра.';
    // фразы целиком: голое «день» в словаре интерфейса перебило бы перевод уроков
    return plural(n, `Следующее повторение — через ${n} день.`,
      `Следующее повторение — через ${n} дня.`, `Следующее повторение — через ${n} дней.`);
  }

  function totals() {
    const map = Review.read();
    const all = Object.values(map);
    return { tracked: all.length, strong: all.filter(r => r.b >= 5).length };
  }

  function statsHtml(lines) {
    return lines.map(([label, value]) =>
      `<li><b>${value}</b><span>${label}</span></li>`).join('');
  }

  /* ── экраны ── */
  function showResult(kind, p) {
    screen = kind;
    $('rvSession').hidden = true;
    const box = $('rvResult');
    const more = $('rvMore');
    const course = $('rvCourse');
    more.hidden = true;
    course.hidden = true;
    let ico = '✓', title = '', text = '', lines = [];
    const sum = totals();

    if (kind === 'empty') {
      ico = '🃏';
      title = 'Пока нечего повторять';
      text = 'Здесь будут слова пройденных уроков и слова, перевод которых вы часто открываете. Пройдите карточки в любом уроке — и слова появятся в повторении.';
      course.hidden = false;
    } else if (kind === 'clear') {
      title = 'На сегодня всё';
      text = whenText(p.next, p.day);
      lines = [['в повторении', sum.tracked], ['слов запомнено прочно', sum.strong]];
    } else {
      // итог сессии
      title = 'Готово!';
      text = p.total ? `Осталось на сегодня: ${p.total} ${word(p.total)}.` : whenText(p.next, p.day);
      lines = [['повторено', stats.done], ['сразу вспомнили', stats.done - stats.missed]];
      if (stats.missed) lines.push(['вернутся завтра', stats.missed]);
      if (stats.xp) lines.push(['XP', '+' + stats.xp]);
      if (p.total) {
        const n = Math.min(p.total, Review.SESSION_MAX);
        more.textContent = `Ещё ${n} ${word(n)}`;
        more.hidden = false;
      }
    }
    $('rvResultIco').textContent = ico;
    $('rvResultTitle').textContent = title;
    $('rvResultText').textContent = text;
    $('rvResultStats').innerHTML = statsHtml(lines);
    $('rvResultStats').hidden = !lines.length;
    box.hidden = false;
  }

  function start() {
    const p = Review.plan(items);
    if (!p.total) {
      showResult(p.opened || p.tracked ? 'clear' : 'empty', p);
      status('');
      return;
    }
    const due = new Set(p.due.map(it => it.de));
    deck = Review.session(p).map(it => ({
      // key — ключ в dm_review, de — что на карточке и что звучит
      key: it.de, smart: smartOf(p, it), de: it.smart ? (it.a ? it.a + ' ' : '') + it.w : it.de, ru: it.ru, ipa: it.ipa || '', a: it.a || '', w: it.w || it.de,
      fresh: !due.has(it.de),
      parts: it.parts, cut: it.cut, k: it.k, ex: it.ex, exRu: it.exRu
    }));
    missed = new Set();
    stats = { done: 0, missed: 0, xp: 0 };
    left = p.total;
    paintToday();
    screen = 'session';
    $('rvResult').hidden = true;
    $('rvSession').hidden = false;

    Flashcards.init({
      cards: deck,
      ids: {
        card: 'rvCard', de: 'rvCardDE', ru: 'rvCardRU', ipa: 'rvCardIPA',
        actions: 'rvActions', counter: 'rvCounter', dots: 'rvDots', complete: null, finish: null
      },
      onShow: paintCard,
      onFlip: (card, flipped) => { $('rvCard').classList.toggle('is-open', flipped); if (flipped) speak(card.de); },
      onAgain: card => {
        if (!missed.has(card.key)) { missed.add(card.key); stats.missed++; stats.done++; }
        forgetRemoved();
        Review.answer(card.key, false);
      },
      onGood: card => {
        // вспомнил со второго раза — ответ «Не помню» уже записан, слово завтра
        forgetRemoved();
        if (missed.has(card.key)) return;
        stats.done++;
        Review.answer(card.key, true);
      },
      onDone: finish
    });
    try { $('rvCard').focus({ preventScroll: true }); } catch (e) {}
  }

  function paintToday() {
    status(left > deck.length
      ? `Сегодня ${left} ${word(left)} · эта порция — ${deck.length}`
      : `Сегодня ${left} ${word(left)} · около ${Review.minutes(left)} мин`);
  }

  /* ── умное слово: сколько раз открывали, где, «Убрать» и «Вернуть» ── */
  const SOURCES = { book: 'Книга', news: 'Новости', history: 'История Германии', feast: 'Праздники', land: 'Земли Германии',
    drive: 'Автошкола', lesson: 'Урок', dict: 'Словарь' };

  function smartOf(p, it) {
    const m = p.smart.get(it.de);
    return m && (it.smart || m.ready) && m.n ? { key: m.key, n: m.n, s: m.s } : null;
  }

  function paintSmart(card) {
    const s = card.smart;
    $('rvSmart').hidden = !s;
    if (!s) return;
    $('rvSmartText').textContent = s.n >= ProgressModel.SMART.KEEP
      ? `Вы открывали это слово ${s.n} раз или больше`
      : plural(s.n, `Вы открывали это слово ${s.n} раз`, `Вы открывали это слово ${s.n} раза`, `Вы открывали это слово ${s.n} раз`);
    const [kind, id] = s.s.split(/:(.*)/), link = $('rvSmartFrom');
    link.replaceChildren();
    link.hidden = !SOURCES[kind];
    if (link.hidden) return;
    link.href = WordWatch.sourceHref(s.s) || 'index.html';
    link.append(el('span', '', SOURCES[kind]));
    if (kind === 'lesson' && id) {
      const n = el('b', '', id.replace('-', '·').toUpperCase());
      n.dir = 'ltr';
      link.append(' ', n);
    }
  }

  function paintRemoved() {
    $('rvUndo').hidden = !removed;
    if (removed) $('rvUndoWord').textContent = removed.de;
  }
  function forgetRemoved() { removed = null; paintRemoved(); }

  function removeWord() {
    // сначала отметка, потом карточка: последняя карточка сразу считает итог
    const card = shown;
    if (!card || !card.smart) return;
    stopSpeech();
    WordWatch.remove(card.smart.key);
    removed = card;
    left = Math.max(0, left - 1);
    if (missed.delete(card.key)) { stats.missed--; stats.done--; }
    deck = deck.filter(c => c.key !== card.key);
    if (deck.length) paintToday();
    paintRemoved();
    Flashcards.drop();
    if (screen === 'session') $('rvCard').focus({ preventScroll: true });
  }

  function restoreWord() {
    const card = removed;
    if (!card) return;
    WordWatch.restore(card.smart.key);
    forgetRemoved();
    if (screen === 'session' && Flashcards.restore(card)) {
      left++;
      deck.push(card);
      paintToday();
      $('rvCard').focus({ preventScroll: true });
    } else start();
  }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }

  // Артикль цветом рода, как в словаре
  function withArticle(node, text) {
    const m = /^(der|die|das) (.+)$/.exec(text);
    if (m) node.append(el('span', 'rv-art art-' + m[1], m[1]), ' ' + m[2]);
    else node.textContent = text;
    return node;
  }

  // Длинное слово переносится по швам между частями
  const softCut = card => (card.cut ? card.cut.replace(/\|/g, '\u00ad') : card.w);

  // Оборот слова дня: части с переводом, откуда род, пример
  function paintWord(card) {
    const on = !!card.parts;
    $('rvCard').classList.toggle('is-word', on);
    $('rvCard').classList.remove('is-open');
    $('rvWord').hidden = $('rvParts').hidden = !on;
    $('rvBackKind').textContent = t(!on ? 'Перевод' : card.k === 'u' ? 'Одним словом не перевести' : 'Слово из частей');
    $('rvHint').textContent = t(on ? 'Из каких слов оно собрано? Нажмите на карточку' : 'Вспомните перевод и нажмите на карточку');
    if (!on) return;
    $('rvParts').replaceChildren(...card.parts.map(p => {
      if (p.j) { const j = el('span', 'rv-joint', p.j); j.lang = 'de'; return j; }
      const box = el('span', 'rv-part'), de = withArticle(el('b'), p.de);
      de.lang = 'de';
      de.dir = 'ltr';
      box.append(de, el('span', '', p.ru));
      return box;
    }));
    const last = card.parts[card.parts.length - 1].de;
    $('rvGender').replaceChildren(el('span', '', 'Род — по последней части:'), ' ', withArticle(el('bdi'), last));
    $('rvEx').textContent = card.ex.replace(card.w, softCut(card));
    $('rvExRu').textContent = card.exRu;
    $('rvExSay').dataset.speech = card.ex;
  }

  // Лицо карточки; пометка «новое»
  let shown = null;
  function paintCard(card) {
    stopSpeech();
    shown = card;
    paintWord(card);
    paintSmart(card);
    const de = $('rvCardDE');
    de.textContent = '';
    const w = softCut(card);
    de.classList.toggle('is-long', Math.max(...w.split('\u00ad').map(x => x.length)) > 13);
    if (card.a) {
      de.append(el('span', 'rv-art art-' + card.a, card.a), ' ' + w);
    } else {
      de.textContent = card.de;
    }
    const kind = $('rvKind');
    kind.textContent = t(!card.fresh ? 'Повторение' : card.parts ? 'Слово дня' : 'Новое слово');
    kind.classList.toggle('is-new', card.fresh);
  }

  function finish() {
    // все карточки сессии убраны: повторять было нечего, итога и опыта нет
    if (!stats.done) { start(); return; }
    if (stats.done && typeof Progress !== 'undefined') {
      const before = Progress.getXP();
      Progress.addXP(XP_PER_DAY, 'review:' + Review.today());
      stats.xp = Progress.getXP() - before;
    }
    status('');
    showResult('done', Review.plan(items));
    try { $('rvResultTitle').focus({ preventScroll: true }); } catch (e) {}
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  /* ── озвучка: та же кнопка, что в уроках (.lesson-speak) ── */
  let speaking = null;
  function paintSpeak(btn, on) {
    btn.classList.toggle('is-active', on);
    if (!on) btn.classList.remove('is-speaking');
    const label = t(on ? 'Остановить озвучку' : 'Послушать');
    btn.title = label;
    btn.setAttribute('aria-label', label);
  }
  function stopSpeech() {
    document.querySelectorAll('#rvCard .lesson-speak.is-active').forEach(btn => paintSpeak(btn, false));
    speaking = null;
    if (typeof TTS !== 'undefined') TTS.stop();
  }
  function speak(text, btn) {
    if (typeof TTS === 'undefined' || !text) return;
    stopSpeech();
    const mine = {};
    speaking = mine;
    if (btn) paintSpeak(btn, true);
    TTS.speak(text, {
      onStart() { if (btn && speaking === mine) btn.classList.add('is-speaking'); },
      onEnd() { if (speaking === mine) { speaking = null; if (btn) paintSpeak(btn, false); } }
    });
  }
  document.addEventListener('click', e => {
    const btn = e.target.closest && e.target.closest('#rvCard .lesson-speak');
    if (!btn) return;
    if (btn.classList.contains('is-active')) { stopSpeech(); return; }
    speak(btn.dataset.speech, btn);
  });

  /* ── запуск ── */
  function load() {
    status(t('Загружаем слова…'));
    $('rvRetry').hidden = true;
    Review.load()
      .then(list => {
        items = list;
        Voice.use((list.some(it => !it.parts) ? ['a1', 'a2', 'b1', 'b2'].map(l => 'vocab/' + l) : []).concat('compounds/all'));
        start();
      })
      .catch(() => {
        status(t('Не удалось загрузить слова. Проверьте интернет и попробуйте ещё раз.'));
        $('rvRetry').hidden = false;
      });
  }

  function init() {
    document.title = t(document.title);
    $('rvAgain').addEventListener('click', () => Flashcards.handleAgain());
    $('rvGood').addEventListener('click', () => Flashcards.handleGood());
    $('rvRemove').addEventListener('click', removeWord);
    $('rvRestore').addEventListener('click', restoreWord);
    $('rvMore').addEventListener('click', () => { forgetRemoved(); start(); });
    $('rvRetry').addEventListener('click', load);
    // пришёл прогресс из облака (другое устройство): экран «пусто» или
    // «на сегодня всё» мог устареть. Идущую сессию и итог не трогаем.
    window.addEventListener('dm:progress-import', () => { if (!items || (screen !== 'empty' && screen !== 'clear')) return;
      if (Review.isStale(items)) load(); else start();
    });
    load();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
