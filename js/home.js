/* ═══════════════════════════════════════════════
   js/home.js — главная: вкладки «Главная · Курс · Словарь · Профиль»

   Только отрисовка. Логика прогресса остаётся в js/progress.js:
   renderHomeProgress() по-прежнему ставит .done / .continue на
   .lesson-card[href] и href у #continueBtn (куда «Продолжить»),
   ar-trial.js по-прежнему помечает непереведённое .ar-soon и
   правит #continueBtn. Этот модуль читает получившееся состояние
   и рисует поверх: карточку текущего урока, уровень и серию,
   путь уроков, профиль.

   Вкладка хранится в hash (#course, #dict, #more) через replaceState —
   новых записей в истории нет, а «назад» из урока возвращает
   на ту же вкладку.

   Тексты — по-русски: js/i18n.js переводит их в DOM. Числа
   стоят либо отдельным узлом, либо в шаблоне `… ${n} …`, чтобы
   ключ перевода совпал с тем, что видит DOM-переводчик.
   ═══════════════════════════════════════════════ */

const Home = (() => {
  const TOTAL = 68;
  const XP_PER_LEVEL = 200;
  const SECTIONS = ['flashcards', 'fill', 'choice', 'match', 'dict'];
  // Шаги полосы над «Продолжить урок» — в порядке страницы урока:
  // теория (фразы, словарь, грамматика), четыре упражнения, флэшкарты
  const STEPS = ['theory', 'fill', 'choice', 'match', 'dict', 'flashcards'];
  const STEP_NAMES = { theory: 'Теория', fill: 'Пропуски', choice: 'Выбор', match: 'Пары', dict: 'Диктант', flashcards: 'Карточки' };
  const LEVEL_NAMES = { a1: 'Начинающий', a2: 'Элементарный', b1: 'Средний', b2: 'Выше среднего' };
  const TABS = ['home', 'course', 'dict', 'more'];

  let level = null;          // выбранный уровень на вкладке «Курс»

  const $ = id => document.getElementById(id);

  function idFromHref(href) {
    const m = /lessons\/([a-z0-9]+)\/lesson-(\d+)/i.exec(href || '');
    return m ? `${m[1].toLowerCase()}-${m[2]}` : null;
  }

  function cards() { return Array.from(document.querySelectorAll('.lesson-card[href]')); }

  // Меняем узел, только если текст другой: лишние мутации будят
  // наблюдатели i18n.js и ar-trial.js
  function setText(el, text) {
    if (el && el.textContent !== String(text)) el.textContent = text;
  }

  function sectionsDone(id) {
    try {
      const raw = JSON.parse(localStorage.getItem('dm_sections:' + id) || 'null');
      const done = (raw && Array.isArray(raw.done)) ? raw.done : [];
      return SECTIONS.filter(s => done.includes(s));
    } catch (e) { return []; }
  }

  /* Сколько пройдено в уроке, по шагам STEPS: 0…1 у каждого. Теория —
     доля прочитанного (js/lesson-render.js, initLessonResume); если уже
     сдано хоть одно упражнение, теория позади — они ниже на странице
     (и у прогресса, накопленного до этого счётчика, теория не нулевая). */
  function lessonSteps(id, isDone) {
    if (isDone) return STEPS.map(() => 1);
    const secs = sectionsDone(id);
    let read = 0;
    try { read = (Progress.getLessonPos(id) || {}).read || 0; } catch (e) {}
    if (secs.length) read = 1;
    return STEPS.map(s => s === 'theory' ? read : (secs.includes(s) ? 1 : 0));
  }

  // Процент урока; 100 — только у пройденного (все упражнения сданы)
  function lessonPct(steps, isDone) {
    if (isDone) return 100;
    return Math.min(99, Math.round(steps.reduce((a, b) => a + b, 0) / steps.length * 100));
  }

  function plural(n, one, few, many) {
    const a = n % 10, b = n % 100;
    if (a === 1 && b !== 11) return one;
    if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return few;
    return many;
  }

  /* ── вкладки ── */
  function showTab(tab, keepScroll) {
    if (!TABS.includes(tab)) tab = 'home';
    document.querySelectorAll('[data-tab]').forEach(s => { s.hidden = s.dataset.tab !== tab; });
    document.querySelectorAll('[data-tab-btn]').forEach(b => {
      const on = b.dataset.tabBtn === tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    // Чужой hash не трогаем: в мини-аппе там #tgWebAppData=… — подпись
    // Telegram, по которой работают облачный прогресс и язык из бота
    try { sessionStorage.setItem('dm_home_tab', tab); } catch (e) {}
    const h = location.hash.slice(1);
    if (!h || TABS.includes(h)) {
      try {
        const url = location.pathname + location.search + (tab === 'home' ? '' : '#' + tab);
        history.replaceState(history.state, '', url);
      } catch (e) { /* без history API */ }
    }
    if (!keepScroll) window.scrollTo(0, 0);
    if (tab === 'course') scrollToCurrent();
    if (tab === 'home') fitBg();
    if (tab === 'dict' && typeof Vocab !== 'undefined') Vocab.show(((($('nowLvl') || {}).textContent) || 'a1').toLowerCase());
  }

  // Вкладка — из hash; в мини-аппе hash занят подписью Telegram, тогда
  // из sessionStorage (так «назад» из урока возвращает на ту же вкладку)
  function tabFromHash() {
    const h = (location.hash || '').slice(1);
    if (TABS.includes(h)) return h;
    if (h) { try { const t = sessionStorage.getItem('dm_home_tab'); if (TABS.includes(t)) return t; } catch (e) {} }
    return 'home';
  }

  function go(tab) {
    try { window.Telegram?.WebApp?.HapticFeedback?.selectionChanged?.(); } catch (e) {}
    showTab(tab);
  }

  /* ── уровень на вкладке «Курс» ── */
  function pickLevel(lv) {
    if (!LEVEL_NAMES[lv]) lv = 'a1';
    level = lv;
    document.querySelectorAll('.path[data-level]').forEach(p => { p.hidden = p.dataset.level !== lv; });
    document.querySelectorAll('[data-level-btn]').forEach(b => {
      const on = b.dataset.levelBtn === lv;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    renderLevelHead();
  }

  function renderLevelHead() {
    const lv = level || 'a1';
    const list = cards().filter(c => idFromHref(c.getAttribute('href'))?.startsWith(lv + '-'));
    const done = list.filter(c => c.classList.contains('done')).length;
    setText($('lvlCode'), lv.toUpperCase());
    setText($('lvlName'), LEVEL_NAMES[lv]);
    setText($('lvlCount'), `${done} / ${list.length}`);
    const bar = $('lvlBar');
    if (bar) bar.style.width = (list.length ? Math.round(done / list.length * 100) : 0) + '%';
    const nx = document.querySelector(`.path[data-level="${lv}"] .lvl-next`);
    if (nx) nx.classList.toggle('is-ready', list.length > 0 && done === list.length);
  }

  /* ── «Дальше — следующий уровень» в конце пути уровня ──
     Без него после A1-20 путь просто обрывается: что уровни
     переключаются сегментом наверху, видно не всем. */
  const LEVEL_ORDER = ['a1', 'a2', 'b1', 'b2'];
  const LEVEL_TEASER = {
    a2: 'Präteritum, сравнение, планы на будущее — и жизненные темы: врач, работа, жильё',
    b1: 'Konjunktiv II, пассив, придаточные — и тексты о работе, СМИ и экологии',
    b2: 'Причастия, номинализация, научный стиль и деловое общение'
  };
  function buildLevelNext() {
    document.querySelectorAll('.path[data-level]').forEach(path => {
      if (path.querySelector('.lvl-next')) return;
      const lv = path.dataset.level;
      const nx = LEVEL_ORDER[LEVEL_ORDER.indexOf(lv) + 1];
      const el = document.createElement('div');
      el.className = 'lvl-next' + (nx ? '' : ' is-final');
      el.innerHTML = nx
        ? `<span class="ln-dot" aria-hidden="true"><svg class="ico"><use href="#i-flag"/></svg></span>
           <div class="ln-body">
             <div class="ln-kicker"><span>Конец уровня</span> <b>${lv.toUpperCase()}</b></div>
             <div class="ln-title"><span>Дальше —</span> <b>${nx.toUpperCase()}</b> · <span>${LEVEL_NAMES[nx]}</span></div>
             <div class="ln-sub">${LEVEL_TEASER[nx]}</div>
             <button type="button" class="ln-btn" data-level-go="${nx}"><span>Перейти к уровню</span> <b>${nx.toUpperCase()}</b><svg class="ico sm flip"><use href="#i-arrow"/></svg></button>
           </div>`
        : `<span class="ln-dot" aria-hidden="true"><svg class="ico"><use href="#i-check"/></svg></span>
           <div class="ln-body">
             <div class="ln-kicker"><span>Конец курса</span></div>
             <div class="ln-title">Это последний уровень</div>
             <div class="ln-sub">Закрепляйте немецкий на живом материале: диалоги, книги, новости, земли Германии и автошкола</div>
             <button type="button" class="ln-btn" data-tab-go="home">Читать и слушать</button>
           </div>`;
      path.appendChild(el);
    });
    document.querySelectorAll('[data-level-go]').forEach(b => b.addEventListener('click', () => {
      try { window.Telegram?.WebApp?.HapticFeedback?.selectionChanged?.(); } catch (e) {}
      pickLevel(b.dataset.levelGo);
      window.scrollTo(0, 0);
    }));
    document.querySelectorAll('[data-tab-go]').forEach(b => b.addEventListener('click', () => go(b.dataset.tabGo)));
  }

  function scrollToCurrent() {
    const cur = document.querySelector('.path:not([hidden]) .lesson-card.continue');
    if (!cur) return;
    const r = cur.getBoundingClientRect();
    if (r.top > window.innerHeight * 0.7) window.scrollTo(0, window.scrollY + r.top - window.innerHeight / 3);
  }

  /* ── Праздник сегодня ──
     Дни, картинки и приветствия — js/feasts.js, даты считает HolidayDates
     (js/holidays.js, время Берлина). Совпали два праздника (31 октября) —
     рядом и названия, и картинки. */
  function feastsToday() {
    if (typeof HolidayDates === 'undefined' || typeof FEASTS === 'undefined') return [];
    const now = HolidayDates.today(), day = HolidayDates.key(now);
    return FEASTS.filter(f => HolidayDates.key(HolidayDates.occurrence(f.rule, now.getUTCFullYear())) === day);
  }

  function paintFeast(feasts) {
    const note = $('feastNote'), art = $('feastArt');
    if (!note || !art) return;
    const on = feasts.length > 0;
    note.closest('.home-head').classList.toggle('is-feast', on);
    note.toggleAttribute('hidden', !on);
    art.toggleAttribute('hidden', !on);
    setText($('feastDay'), feasts.map(f => f.title).join(' · '));
    if (!on) return;
    const names = feasts.map(f => f.art).join(' ');
    if (art.dataset.art === names) return;
    art.dataset.art = names;
    art.setAttribute('viewBox', `0 0 ${64 * feasts.length} 64`);
    art.classList.toggle('is-pair', feasts.length > 1);
    art.innerHTML = feasts.map((f, i) => `<use href="icons/holidays.svg#${f.art}" x="${64 * i}" width="64" height="64"/>`).join('');
  }

  /* ── всё, что зависит от прогресса ── */
  function render() {
    const all = cards();
    const btn = $('continueBtn');
    const cid = idFromHref(btn && btn.getAttribute('href'));
    const card = all.find(c => idFromHref(c.getAttribute('href')) === cid) || all[0];
    const doneCount = all.filter(c => c.classList.contains('done')).length;
    let last = null;
    try { last = (typeof Progress !== 'undefined') ? Progress.getLastLesson() : null; } catch (e) {}
    const started = doneCount > 0 || !!last;

    // приветствие по времени суток
    const h = new Date().getHours();
    const greet = !started ? ['Добро пожаловать', 'Willkommen!']
      : h < 5 ? ['Добрый вечер', 'Guten Abend!']
      : h < 11 ? ['Доброе утро', 'Guten Morgen!']
      : h < 18 ? ['Добрый день', 'Guten Tag!']
      : ['Добрый вечер', 'Guten Abend!'];
    setText($('greetSub'), greet[0]);
    const feasts = feastsToday();
    setText($('greetDe'), started && feasts.find(f => f.greet)?.greet || greet[1]);
    paintFeast(feasts);

    // карточка текущего урока
    if (card) {
      const id = idFromHref(card.getAttribute('href')) || 'a1-01';
      const isDone = card.classList.contains('done');
      const steps = lessonSteps(id, isDone);
      setText($('nowLvl'), id.slice(0, 2).toUpperCase());
      setText($('nowNum'), id.slice(3));
      setText($('nowTitle'), (card.querySelector('.lc-title')?.textContent || '').trim());
      setText($('nowBg'), card.dataset.de || '');
      fitBg();
      const nowCard = $('nowCard');
      if (nowCard) nowCard.classList.toggle('is-new', !started);
      setText($('nowSub'), started
        ? (isDone ? 'Урок пройден' : `Пройдено ${lessonPct(steps, false)}%`)
        : `${TOTAL} уроков — от нуля до B2`);
      const nextI = steps.findIndex(v => v < 1);
      document.querySelectorAll('#nowSteps .step').forEach((st, i) => {
        const v = steps[i] || 0;
        st.classList.toggle('on', v >= 1);
        st.classList.toggle('next', i === nextI);
        const w = Math.round(v * 100) + '%';
        if (st.style.getPropertyValue('--p') !== w) st.style.setProperty('--p', w);
      });
      setText($('nowNextName'), nextI < 0 ? '' : STEP_NAMES[STEPS[nextI]]);
      const cap = $('nowNext');
      if (cap) cap.hidden = nextI < 0;
    }
    // progress.js и ar-trial.js пишут в кнопку свой текст — у новой
    // карточки название урока стоит выше, на кнопке только действие
    if (btn && !btn.classList.contains('ar-soon')) setText(btn, started ? 'Продолжить урок' : 'Начать курс');

    // уровень и серия
    let xp = 0, streak = 0;
    try { xp = Progress.getXP() || 0; streak = Progress.getStreak() || 0; } catch (e) {}
    setText($('xpLevel'), Math.floor(xp / XP_PER_LEVEL) + 1);
    setText($('xpNow'), xp % XP_PER_LEVEL);
    const fill = $('xpBar');
    if (fill) fill.style.width = Math.min((xp % XP_PER_LEVEL) / XP_PER_LEVEL * 100, 100) + '%';
    // Первый заход progress.js уже считает днём серии. Пока человек ничего
    // не сделал, показываем 0 — иначе «1 день подряд» спорит с «Начните сегодня»
    if (!started && !xp && streak <= 1) streak = 0;
    setText($('streakNum'), streak);
    setText($('streakWord'), plural(streak, 'день подряд', 'дня подряд', 'дней подряд'));
    setText($('streakHint'), streak ? 'Зайдите и завтра' : 'Начните сегодня');

    // путь уроков
    all.forEach(c => {
      const id = idFromHref(c.getAttribute('href'));
      const isDone = c.classList.contains('done');
      const isCur = c.classList.contains('continue');
      const st = c.querySelector('.lc-state');
      let state = '', text = '';
      if (isCur) {
        const pct = lessonPct(lessonSteps(id, isDone), isDone);
        state = 'cur';
        text = isDone ? 'Пройден' : (pct ? `Пройдено ${pct}%` : '');
      } else if (isDone) {
        state = 'done';
        text = 'Пройден';
      }
      if (c.dataset.state !== state) c.dataset.state = state;
      setText(st, text);
      setText(c.querySelector('.lc-go'), started ? 'Дальше' : 'Начать');
    });
    setText($('courseCount'), `${doneCount} из ${TOTAL} уроков`);
    if (!level) pickLevel((cid || 'a1-01').slice(0, 2));
    else renderLevelHead();

    // профиль
    setText($('statStreak'), streak);
    setText($('statXp'), xp);
    setText($('statDone'), doneCount);
    renderReview();
  }

  /* Плашка «Повторение слов» (review.html, план — js/review.js).
     Новичку она предлагает слово дня; словарь курса (~140 КБ) Review.load
     берёт, только когда пройдены первые карточки. Грузим, когда страница
     уже отрисована, дальше план считается из памяти за доли мс.     */
  let reviewItems = null, reviewWait = false;
  function renderReview() {
    const el = $('reviewCard');
    if (!el || typeof Review === 'undefined') return;
    if (!reviewItems || Review.isStale(reviewItems)) {
      if (reviewWait) return;
      reviewWait = true;
      const run = () => Review.load()
        .then(items => { reviewItems = items; renderReview(); })
        .catch(() => { /* без сети плашка просто не появится */ })
        .finally(() => { reviewWait = false; });
      if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 2000 }); else setTimeout(run, 600);
      return;
    }
    const p = Review.plan(reviewItems);
    if (!p.total && !p.tracked) { if (!el.hidden) { el.hidden = true; layoutGrid(); } return; }
    const count = $('reviewCount');
    if (p.total) {
      setText($('reviewSub'), p.word && p.total === 1 ? 'Слово дня: ' + p.word.w : `около ${Review.minutes(p.total)} мин на сегодня`);
      setText(count, p.total);
    } else {
      setText($('reviewSub'), p.tomorrow ? `На сегодня всё · завтра ${p.tomorrow} ${plural(p.tomorrow, 'слово', 'слова', 'слов')}` : 'На сегодня всё');
    }
    count.hidden = !p.total;
    el.classList.toggle('is-clear', !p.total);
    if (el.hidden) { el.hidden = false; layoutGrid(); }
  }

  /* Плитки идут парами. Число видимых меняется (история приходит из
     сети, «Повторение» — после первых карточек): при нечётном последняя
     плитка встаёт на всю ширину, чтобы в сетке не было дыры. */
  function layoutGrid() {
    const grid = $('readGrid');
    if (!grid) return;
    const tiles = Array.from(grid.children).filter(t => !t.hidden);
    tiles.forEach(t => t.classList.remove('is-wide'));
    if (tiles.length % 2) tiles[tiles.length - 1].classList.add('is-wide');
  }

  /* Водяной знак — слово урока целиком: уменьшаем кегль, пока оно не
     влезет в карточку (76px — для коротких «Hallo», «Familie»). */
  const BG_MAX = 76, BG_MIN = 28;
  function fitBg() {
    const el = $('nowBg'), cardEl = $('nowCard');
    if (!el || !cardEl) return;
    const room = cardEl.clientWidth - 28;
    if (room <= 0) return;                 // вкладка скрыта — подгоним при показе
    el.style.fontSize = BG_MAX + 'px';
    const w = el.scrollWidth;
    if (w > room && w > 0) el.style.fontSize = Math.max(BG_MIN, Math.floor(BG_MAX * room / w)) + 'px';
    // название урока: длинное слово не рвём посередине, а уменьшаем
    const t = $('nowTitle');
    if (!t) return;
    t.style.fontSize = '';
    const full = parseFloat(getComputedStyle(t).fontSize) || 30;
    for (let fs = full; t.scrollWidth > t.clientWidth + 1 && fs > 18; fs -= 1) t.style.fontSize = (fs - 1) + 'px';
  }

  /* ── «Свежее» у новостей: то же правило, что у ленты и меню ── */
  function newsBadge() {
    const b = $('newsFresh');
    if (!b || typeof fetch !== 'function' || typeof dmNewsAgeDays !== 'function') return;
    const days = (typeof DM_NEWS_FRESH_DAYS === 'number') ? DM_NEWS_FRESH_DAYS : 3;
    fetch('data/news/index.json')
      .then(r => (r.ok ? r.json() : null))
      .then(idx => {
        const items = (idx && idx.items) || [];
        b.hidden = !items.some(it => dmNewsAgeDays(it.published) <= days);
      })
      .catch(() => {});
  }

  /* ── язык и тема в профиле ── */
  function paintSettings() {
    const lang = (window.I18N && I18N.lang) || 'ru';
    document.querySelectorAll('[data-set-lang]').forEach(b => {
      const on = b.dataset.setLang === lang;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const theme = document.documentElement.getAttribute('data-theme') || 'dark';
    document.querySelectorAll('[data-set-theme]').forEach(b => {
      const on = b.dataset.setTheme === theme;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function setLang(lang) {
    if (!window.I18N || lang === I18N.lang) return;
    I18N.setLang(lang);
  }

  function setTheme(theme) {
    const cur = document.documentElement.getAttribute('data-theme') || 'dark';
    if (theme !== cur && typeof toggleTheme === 'function') toggleTheme();
    // выбор запоминаем, даже если тема уже такая: иначе схема Telegram
    // (js/telegram.js) на следующей странице считала бы, что выбора не было
    try { localStorage.setItem('dm_theme', theme); } catch (e) { /* приватный режим */ }
    paintSettings();
  }

  /* ar-trial.js подменяет openBooksModal / openNewsPage тостом «скоро»,
     пока раздел не переведён, и гасит плашки меню (.side-action) —
     плитки главной гасим так же */
  function markLocked() {
    [['openBooksModal', 'readBooks'], ['openNewsPage', 'readNews'], ['openDialogsPage', 'readDialogs'], ['openFahrschulePage', 'readFahrschule'], ['openLaenderPage', 'readLaender']].forEach(([fn, id]) => {
      const el = $(id);
      if (el) el.classList.toggle('ar-soon', !!(window[fn] && window[fn].__arLocked));
    });
  }

  function initShare() {
    const button = $('shareCourseBtn');
    const canonical = document.querySelector('link[rel="canonical"]')?.href;
    if (!button || !canonical) return;

    const icon = button.querySelector('svg');
    const spinner = button.querySelector('.ui-spinner');
    const status = $('shareCourseStatus');
    const fallback = $('shareCourseFallback');
    const link = fallback.querySelector('input');
    const t = text => window.I18N ? I18N.t(text) : text;
    let toastTimer;

    button.addEventListener('click', async () => {
      if (button.getAttribute('aria-busy') === 'true') return;
      button.setAttribute('aria-busy', 'true');
      icon.setAttribute('hidden', '');
      spinner.hidden = false;
      fallback.hidden = true;
      try {
        const telegram = window.Telegram?.WebApp;
        if (telegram?.openTelegramLink && isTelegramWebView()) {
          const shareLink = new URL('https://t.me/share/url');
          shareLink.searchParams.set('url', canonical);
          shareLink.searchParams.set('text', 'German Morning');
          try { telegram.openTelegramLink(shareLink.href); return; } catch (_) {}
        }
        const data = { title: 'German Morning', url: canonical };
        if (typeof navigator.share === 'function') {
          try { await navigator.share(data); return; }
          catch (error) { if (error?.name === 'AbortError') return; }
        }
        if (navigator.clipboard?.writeText) {
          try {
            await navigator.clipboard.writeText(canonical);
            status.textContent = t('Ссылка скопирована');
            status.classList.add('show');
            clearTimeout(toastTimer);
            toastTimer = setTimeout(() => status.classList.remove('show'), 2600);
            return;
          } catch (_) {}
        }
        link.value = canonical;
        fallback.hidden = false;
        link.focus();
        link.select();
      } finally {
        button.removeAttribute('aria-busy');
        icon.removeAttribute('hidden');
        spinner.hidden = true;
      }
    });
  }

  // The fetch wrapper selects the catalog for the current interface language.
  function initHistory() {
    const template = $('historyHomeTemplate');
    const anchor = $('readLaender');
    if (!template || !anchor) return;
    fetch('data/history/index.json', { cache: 'no-cache' }).then(r => {
      if (!r.ok) throw new Error('History catalog: HTTP ' + r.status);
      return r.json();
    }).then(data => {
      if (!data.titleRu || !data.teaserRu || $('readHistory')) return;
      const tile = template.content.firstElementChild.cloneNode(true);
      tile.querySelector('.read-title').textContent = data.titleRu;
      tile.querySelector('.read-sub').textContent = data.teaserRu;
      anchor.after(tile);
      layoutGrid();
    }).catch(err => console.warn('[History]', err));
  }

  function init() {
    initShare();
    initHistory();
    layoutGrid();
    document.querySelectorAll('[data-tab-btn]').forEach(b => b.addEventListener('click', () => go(b.dataset.tabBtn)));
    document.querySelectorAll('[data-level-btn]').forEach(b => b.addEventListener('click', () => pickLevel(b.dataset.levelBtn)));
    buildLevelNext();
    document.querySelectorAll('[data-set-lang]').forEach(b => b.addEventListener('click', () => setLang(b.dataset.setLang)));
    document.querySelectorAll('[data-set-theme]').forEach(b => b.addEventListener('click', () => setTheme(b.dataset.setTheme)));
    // «Продолжить урок» возвращает на место, где остановились: урок
    // прокрутится сам, если увидит свой id (js/lesson-render.js,
    // initLessonResume). href читаем в момент нажатия — его правят
    // progress.js и ar-trial.js
    $('continueBtn')?.addEventListener('click', e => {
      const id = idFromHref(e.currentTarget.getAttribute('href'));
      try { if (id) sessionStorage.setItem('dm_resume', id); } catch (err) {}
    });

    // cloud-sync.js после слияния облака зовёт Progress.renderHomeProgress() —
    // дорисовываем и свою часть
    if (typeof Progress !== 'undefined' && !Progress.renderHomeProgress.__home) {
      const orig = Progress.renderHomeProgress;
      const wrapped = function () { const r = orig.apply(this, arguments); render(); return r; };
      wrapped.__home = true;
      Progress.renderHomeProgress = wrapped;
    }
    // ссылка или закладка на #course / #more при уже открытой главной
    window.addEventListener('hashchange', () => showTab(tabFromHash()));
    // возврат из урока кнопкой «назад» может поднять страницу из bfcache
    window.addEventListener('pageshow', e => {
      if (e.persisted && typeof Progress !== 'undefined') Progress.renderHomeProgress();
    });
    // telegram.js может переключить тему после загрузки SDK
    // цвета темы Telegram ставит js/tg-theme.js (общий для всех страниц)
    new MutationObserver(paintSettings)
      .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    // шрифт Unbounded догружается позже — после него ширина слова другая
    try { document.fonts && document.fonts.ready.then(fitBg); } catch (e) {}
    window.addEventListener('resize', fitBg);
    render();
    paintSettings();
    markLocked();
    newsBadge();
    showTab(tabFromHash(), true);
  }

  return { init, render, showTab, pickLevel };
})();
