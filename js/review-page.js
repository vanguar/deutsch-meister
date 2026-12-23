/* ═══════════════════════════════════════════════
   js/review-page.js — страница «Повторение слов» (review.html)

   План дня считает js/review.js, карточки показывает js/flashcards.js
   в произвольном режиме (как карточки книги): здесь только склейка.

   • «Помню» / «Не помню» сразу пишут ответ (Review.answer) — закрыл
     страницу посреди сессии, отвеченное не пропало;
   • «Не помню» повторно в этой же сессии не повышает ступень: слово
     всё равно вернётся завтра;
   • после сессии — итог и, если остались слова, «Ещё N»;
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
      text = 'Здесь будут слова пройденных уроков. Пройдите карточки в любом уроке — и слова появятся в повторении.';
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
      de: it.de, ru: it.ru, ipa: it.ipa || '', a: it.a || '', w: it.w || it.de,
      fresh: !due.has(it.de)
    }));
    missed = new Set();
    stats = { done: 0, missed: 0, xp: 0 };
    status(p.total > deck.length
      ? `Сегодня ${p.total} ${word(p.total)} · эта порция — ${deck.length}`
      : `Сегодня ${p.total} ${word(p.total)} · около ${Review.minutes(p.total)} мин`);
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
      onFlip: (card, flipped) => { if (flipped) speak(card.de); },
      onAgain: card => {
        if (!missed.has(card.de)) { missed.add(card.de); stats.missed++; stats.done++; }
        Review.answer(card.de, false);
      },
      onGood: card => {
        // вспомнил со второго раза — ответ «Не помню» уже записан, слово завтра
        if (missed.has(card.de)) return;
        stats.done++;
        Review.answer(card.de, true);
      },
      onDone: finish
    });
    try { $('rvCard').focus({ preventScroll: true }); } catch (e) {}
  }

  // Лицо карточки: артикль цветом рода, как в словаре; пометка «новое»
  function paintCard(card) {
    const de = $('rvCardDE');
    de.textContent = '';
    if (card.a) {
      const art = document.createElement('span');
      art.className = 'rv-art art-' + card.a;
      art.textContent = card.a;
      de.append(art, ' ' + card.w);
    } else {
      de.textContent = card.de;
    }
    const kind = $('rvKind');
    kind.textContent = t(card.fresh ? 'Новое слово' : 'Повторение');
    kind.classList.toggle('is-new', card.fresh);
    stopSpeech();
  }

  function finish() {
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
    const btn = document.querySelector('#rvCard .lesson-speak');
    if (speaking && btn) paintSpeak(btn, false);
    speaking = null;
    if (typeof TTS !== 'undefined') TTS.stop();
  }
  function speak(text, btn) {
    if (typeof TTS === 'undefined' || !text) return;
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
        Voice.use(['a1', 'a2', 'b1', 'b2'].map(l => 'vocab/' + l));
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
    $('rvMore').addEventListener('click', start);
    $('rvRetry').addEventListener('click', load);
    // пришёл прогресс из облака (другое устройство): экран «пусто» или
    // «на сегодня всё» мог устареть. Идущую сессию и итог не трогаем.
    window.addEventListener('dm:progress-import', () => { if (items && (screen === 'empty' || screen === 'clear')) start(); });
    load();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
