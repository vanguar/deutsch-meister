/* ═══════════════════════════════════════════════
   js/progress.js — XP, Streak, Lesson Progress
                    Uses localStorage for persistence

   ✦ v2 changes:
     • Section completion persists across sessions
       (per-lesson, in localStorage).
     • UI badge "✅ N/5 секций" auto-injected into
       the lesson header.
     • Lesson-complete banner re-shown automatically
       when reopening an already-finished lesson;
       XP reward never granted twice.
   ═══════════════════════════════════════════════ */

const Progress = (() => {
  const STORAGE_KEY            = 'dm_progress';
  const SECTIONS_KEY_PREFIX    = 'dm_sections:';   // dm_sections:a1-01
  const LAST_LESSON_KEY        = 'dm_last_lesson'; // id последнего открытого урока
  const BOOK_POS_PREFIX        = 'dm_book_pos:';   // dm_book_pos:bremer
  const BOOK_WORDS_PREFIX      = 'dm_book_words:'; // dm_book_words:bremer
  const LESSON_POS_PREFIX      = 'dm_lesson_pos:'; // dm_lesson_pos:a1-01
  const XP_PER_LEVEL           = 200;

  /* Подписчики на изменение прогресса (для облачной синхронизации) */
  const _subs = [];
  function subscribe(fn) { if (typeof fn === 'function') _subs.push(fn); }
  function _notify() { _subs.forEach(fn => { try { fn(); } catch (e) {} }); }

  /* All sections that must be finished before a lesson counts as done */
  const REQUIRED_SECTIONS = ['flashcards', 'fill', 'choice', 'match', 'dict'];

  const SECTION_LABELS = {
    flashcards: 'Карточки',
    fill:       'Заполни пропуски',
    choice:     'Выбор ответа',
    match:      'Соединение пар',
    dict:       'Диктант'
  };

  /* In-memory tracker for the lesson currently on screen */
  let _currentLessonId = null;
  let _doneSections    = new Set();
  let _sectionScores   = {};

  /* Default global state */
  const defaults = {
    xp: 0,
    streak: 0,
    lastActive: null,          // ISO date string
    completedLessons: [],      // e.g. ['a1-01', 'a1-02']
    lessonScores: {}           // e.g. { 'a1-01': 87 }
  };

  /* ════════════════════════════════════
     Load / Save  —  global state
     ════════════════════════════════════ */
  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return ProgressModel.global({ ...defaults }, raw ? JSON.parse(raw) : {});
    } catch {
      return ProgressModel.global({ ...defaults });
    }
  }

  function save(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      console.warn('Progress: localStorage not available.');
    }
    _notify();
  }

  /* ════════════════════════════════════
     Последний открытый урок
     ════════════════════════════════════ */
  function setLastLesson(id) {
    if (!id) return;
    try { localStorage.setItem(LAST_LESSON_KEY, id); } catch {}
    _notify();
  }
  function getLastLesson() {
    try { return localStorage.getItem(LAST_LESSON_KEY) || null; } catch { return null; }
  }

  /* ════════════════════════════════════
     Место в уроке (для «Продолжить урок»)
     { i, f, tab, read, ts }: i — номер блока-якоря у верха экрана
     (js/lesson-render.js, initLessonResume), f — доля его высоты над
     верхом экрана, tab — открытая вкладка упражнений, read — какая доля
     теории (фразы, словарь, грамматика) прочитана, 0…1, только растёт.
     Подписчиков не будим: позиция меняется на каждой прокрутке, в облако
     она уходит вместе с остальным снимком (и при уходе со страницы).
     ════════════════════════════════════ */
  function _cleanPos(p) {
    if (!p || typeof p !== 'object') return null;
    const out = {
      read: Math.max(0, Math.min(1, Number(p.read) || 0)),
      ts:   Number(p.ts) || 0
    };
    if (Number.isInteger(p.i) && p.i >= 0) {
      out.i = p.i;
      out.f = Math.max(0, Math.min(1, Number(p.f) || 0));
    }
    if (typeof p.tab === 'string' && /^[a-z]{1,20}$/.test(p.tab)) out.tab = p.tab;
    return out;
  }

  function getLessonPos(lessonId) {
    return lessonId ? _cleanPos(_readJson(LESSON_POS_PREFIX + lessonId)) : null;
  }

  function saveLessonPos(lessonId, pos) {
    if (!lessonId) return;
    const prev = getLessonPos(lessonId);
    const next = _cleanPos({ ...pos, ts: Date.now() });
    if (!next) return;
    next.read = Math.max(next.read, prev ? prev.read : 0);
    try { localStorage.setItem(LESSON_POS_PREFIX + lessonId, JSON.stringify(next)); } catch {}
  }

  function _loadLessonPos() {
    const out = {};
    try {
      Object.keys(localStorage).forEach(k => {
        if (!k.startsWith(LESSON_POS_PREFIX)) return;
        const pos = getLessonPos(k.slice(LESSON_POS_PREFIX.length));
        if (pos) out[k.slice(LESSON_POS_PREFIX.length)] = pos;
      });
    } catch {}
    return out;
  }

  // Место — по свежести (ts), прочитанная доля — максимум
  function _mergeLessonPos(a, b) {
    a = _cleanPos(a); b = _cleanPos(b);
    if (!a || !b) return a || b;
    const rec = { ...(b.ts > a.ts ? b : a) };
    rec.read = Math.max(a.read, b.read);
    return rec;
  }

  /* ════════════════════════════════════
     Load / Save  —  per-lesson sections
     ════════════════════════════════════ */
  function _loadSections(lessonId) {
    try {
      const raw = localStorage.getItem(SECTIONS_KEY_PREFIX + lessonId);
      if (!raw) return { done: [], scores: {} };
      const parsed = JSON.parse(raw);
      return {
        done:   Array.isArray(parsed.done) ? parsed.done : [],
        scores: parsed.scores && typeof parsed.scores === 'object' ? parsed.scores : {}
      };
    } catch {
      return { done: [], scores: {} };
    }
  }

  function _saveSections(lessonId) {
    try {
      localStorage.setItem(
        SECTIONS_KEY_PREFIX + lessonId,
        JSON.stringify({ done: [..._doneSections], scores: _sectionScores })
      );
    } catch { /* quota or disabled — silently ignore */ }
  }

  /* ════════════════════════════════════
     Streak logic
     ════════════════════════════════════ */
  function updateStreak(state) {
    const now = new Date();
    const today = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
    state.activeDays = [...new Set([...(state.activeDays || []), today])];
    Object.assign(state, ProgressModel.global(state));
    return state;
  }

  /* ════════════════════════════════════
     Section tracking
     ════════════════════════════════════ */

  /**
   * Detect lesson change and reload section state from storage.
   */
  function _ensureLessonContext() {
    const id = (typeof LESSON_DATA !== 'undefined') ? LESSON_DATA?.id : null;
    if (id && _currentLessonId !== id) {
      _currentLessonId = id;
      const stored = _loadSections(id);
      _doneSections  = new Set(stored.done.filter(s => REQUIRED_SECTIONS.includes(s)));
      _sectionScores = { ...stored.scores };
    }
  }

  /**
   * Mark one section of the current lesson as completed.
   * @param {'flashcards'|'fill'|'choice'|'match'|'dict'} name
   * @param {number} [scorePct]  optional 0–100 score
   */
  function markSectionDone(name, scorePct) {
    _ensureLessonContext();
    if (!REQUIRED_SECTIONS.includes(name)) return;

    _doneSections.add(name);
    if (typeof scorePct === 'number' && !Number.isNaN(scorePct)) {
      _sectionScores[name] = Math.max(_sectionScores[name] || 0, Math.min(100, Math.round(scorePct)));
    }
    if (_currentLessonId) _saveSections(_currentLessonId);

    renderSectionProgress();
    tryFinishLesson(true);
    _notify();   // сданная секция — сразу в облако, не дожидаясь XP
  }

  function isLessonFullyDone() {
    _ensureLessonContext();
    return REQUIRED_SECTIONS.every(s => _doneSections.has(s));
  }

  /**
   * Принудительно перечитать секции текущего урока из localStorage и обновить
   * UI. Нужно после слияния облачного прогресса на странице урока.
   */
  function reloadSections() {
    _currentLessonId = null;
    _ensureLessonContext();
    renderSectionProgress();
    tryFinishLesson();
  }

  function getCompletionStatus() {
    _ensureLessonContext();
    return {
      done:      [..._doneSections],
      pending:   REQUIRED_SECTIONS.filter(s => !_doneSections.has(s)),
      total:     REQUIRED_SECTIONS.length,
      completed: _doneSections.size,
      scores:    { ..._sectionScores }
    };
  }

  /**
   * Wipe progress for a specific lesson (or all lessons if no id given).
   * Useful for "Restart lesson" buttons or debugging.
   */
  function resetLessonProgress(lessonId) {
    if (lessonId) {
      try { localStorage.removeItem(SECTIONS_KEY_PREFIX + lessonId); } catch {}
      try { localStorage.removeItem(LESSON_POS_PREFIX + lessonId); } catch {}
      try { localStorage.removeItem('dm_cards:' + lessonId); } catch {}
      const state = load();
      state.completedLessons = state.completedLessons.filter(id => id !== lessonId);
      delete state.lessonScores[lessonId];
      save(state);
      if (_currentLessonId !== lessonId) return;
    } else {
      // Reset everything (use with care)
      try {
        Object.keys(localStorage)
          .filter(k => k === STORAGE_KEY || k.startsWith(SECTIONS_KEY_PREFIX) ||
            k.startsWith(LESSON_POS_PREFIX) || k.startsWith('dm_cards:'))
          .forEach(k => localStorage.removeItem(k));
      } catch {}
    }
    _doneSections  = new Set();
    _sectionScores = {};
    renderSectionProgress();
    tryFinishLesson();
  }

  function _averageScore() {
    const vals = Object.values(_sectionScores);
    if (!vals.length) return 100;
    return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  }

  /**
   * If all required sections are done: show banner, award reward XP
   * the first time only, persist completion. Idempotent.
   */
  function tryFinishLesson(fromExercise = false) {
    const finished = isLessonFullyDone();
    const banner = document.getElementById('lessonComplete');
    banner?.classList.toggle('show', finished);
    // Финиш урока (lesson-render.js) следит за секциями по этому событию
    window.dispatchEvent(new Event('dm:lesson-sections'));
    if (!finished) return;
    const id = (typeof LESSON_DATA !== 'undefined') ? LESSON_DATA?.id : null;
    if (!id) return;

    const alreadyCompleted = isCompleted(id);
    const reward = (typeof LESSON_DATA !== 'undefined' && LESSON_DATA?.meta?.xpReward) || 100;

    // Update the XP label inside the banner so it matches reality
    const xpLabel = banner?.querySelector('.xp-earned');
    if (xpLabel) {
      xpLabel.textContent = alreadyCompleted
        ? '✅ Урок уже пройден ранее'
        : `⚡ +${reward} XP получено!`;
    }

    if (!alreadyCompleted) {
      addXP(reward, 'complete:' + id);
    }
    completeLesson(id, _averageScore());
    if (fromExercise && !alreadyCompleted && banner && typeof dmSupportReminder !== 'undefined') {
      dmSupportReminder.show(banner, id, load().completedLessons.length);
    }
  }

  /* ════════════════════════════════════
     Public XP / completion API
     ════════════════════════════════════ */

  function addXP(amount, eventId) {
    const state = load();
    updateStreak(state);
    if (!Number.isFinite(amount) || amount <= 0) return;
    const id = eventId || 'activity:' + Date.now() + ':' + Math.random().toString(36).slice(2);
    state.xpEvents[id] = Math.max(state.xpEvents[id] || 0, amount);
    state.xp = state.xpBase + Object.values(state.xpEvents).reduce((a, b) => a + b, 0);
    save(state);
    renderXP(state.xp);
    renderStreak(state.streak);
  }

  function completeLesson(lessonId, score) {
    const state = load();
    if (!state.completedLessons.includes(lessonId)) {
      state.completedLessons.push(lessonId);
    }
    state.lessonScores[lessonId] = Math.max(state.lessonScores[lessonId] || 0, score);
    save(state);
  }

  function isCompleted(lessonId) {
    return load().completedLessons.includes(lessonId);
  }

  function getScore(lessonId) {
    return load().lessonScores[lessonId] ?? null;
  }

  function getXP()     { return load().xp; }
  function getStreak() { return load().streak; }

  /* ════════════════════════════════════
     DOM rendering helpers
     ════════════════════════════════════ */

  function renderXP(xp) {
    const fill  = document.getElementById('xpFill');
    const label = document.getElementById('xpText');
    if (!fill || !label) return;
    const pct = Math.min((xp % XP_PER_LEVEL) / XP_PER_LEVEL * 100, 100);
    fill.style.width = pct + '%';
    label.textContent = `${xp % XP_PER_LEVEL} / ${XP_PER_LEVEL} XP`;
  }

  function renderStreak(streak) {
    const el = document.getElementById('streakCount');
    if (el) el.textContent = streak;
  }

  function renderLessonProgress(pct) {
    const bar = document.getElementById('lessonProgressFill');
    if (bar) bar.style.width = Math.min(pct, 100) + '%';
  }

  /**
   * Insert (or update) the "N/5 секций" badge in the lesson header.
   */
  function _ensureSectionBadge() {
    if (document.getElementById('sectionProgressBadge')) return;

    const meta = document.querySelector('.lesson-meta');
    if (!meta) return;   // not on a lesson page

    const badge = document.createElement('span');
    badge.className = 'meta-chip section-progress-badge';
    badge.id = 'sectionProgressBadge';
    badge.title = 'Кликни, чтобы посмотреть прогресс по урокам';

    // Insert before the theme-toggle button (which is pushed to the right)
    const themeBtn = meta.querySelector('#themeToggle,#themeToggle2');
    if (themeBtn) meta.insertBefore(badge, themeBtn);
    else          meta.appendChild(badge);

    // Tooltip on click — shows what's done / what's left
    badge.addEventListener('click', () => {
      const status = getCompletionStatus();
      const doneList    = status.done.map(s => '✓ ' + (SECTION_LABELS[s] || s)).join('\n');
      const pendingList = status.pending.map(s => '○ ' + (SECTION_LABELS[s] || s)).join('\n');
      const text = [
        `Прогресс урока: ${status.completed} из ${status.total}`,
        doneList    ? '\nПройдено:\n' + doneList    : '',
        pendingList ? '\nОсталось:\n' + pendingList : ''
      ].filter(Boolean).join('\n');
      alert(text);
    });
  }

  function renderSectionProgress() {
    _ensureSectionBadge();
    const el = document.getElementById('sectionProgressBadge');
    if (!el) return;

    const done  = _doneSections.size;
    const total = REQUIRED_SECTIONS.length;
    // Мини-кольцо прогресса: длина окружности r=8 ≈ 50.27
    const C = 50.27;
    const dash = total ? (C * done / total).toFixed(2) : 0;
    el.innerHTML =
      '<svg class="ico ring" viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">' +
        '<circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="2.5" opacity=".22"/>' +
        '<circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"' +
        ' stroke-dasharray="' + dash + ' ' + C + '" transform="rotate(-90 10 10)"/>' +
      '</svg>' + done + '/' + total + '<small>секций</small>';
    el.classList.toggle('is-done', done === total);
    el.classList.toggle('is-progress', done > 0 && done < total);
  }

  /* ════════════════════════════════════
     Home page — рендер реального прогресса
     ════════════════════════════════════ */

  /* href='lessons/a1/lesson-03/index.html?v=15' -> 'a1-03' */
  function _lessonIdFromHref(href) {
    const m = /lessons\/([a-z0-9]+)\/lesson-(\d+)/i.exec(href || '');
    return m ? `${m[1].toLowerCase()}-${m[2]}` : null;
  }

  /**
   * Пробегает по карточкам/пунктам меню на главной и приводит их состояние
   * (пройден / текущий) в соответствие с реальным прогрессом. Подсвечивает
   * урок, на котором пользователь остановился, и настраивает кнопку «Продолжить».
   */
  function renderHomeProgress() {
    const cards = Array.from(document.querySelectorAll('.lesson-card[href]'));
    const items = Array.from(document.querySelectorAll('.lesson-item[href]'));
    if (!cards.length && !items.length) return;   // не главная страница

    const completed = load().completedLessons || [];
    const last      = getLastLesson();

    // Куда ведёт «Продолжить»: последний открытый → иначе первый непройденный
    let continueId = null;
    if (last && cards.some(c => _lessonIdFromHref(c.getAttribute('href')) === last)) {
      continueId = last;
    }
    if (!continueId) {
      for (const c of cards) {
        const id = _lessonIdFromHref(c.getAttribute('href'));
        if (id && !completed.includes(id)) { continueId = id; break; }
      }
    }
    if (!continueId && cards.length) {
      continueId = _lessonIdFromHref(cards[0].getAttribute('href'));
    }

    // Карточки на главной
    cards.forEach(card => {
      const id = _lessonIdFromHref(card.getAttribute('href'));
      if (!id) return;
      const done   = completed.includes(id);
      const status = card.querySelector('.lc-status');

      card.classList.toggle('done', done);
      card.classList.remove('continue');
      card.style.outline   = '';
      card.style.boxShadow = '';

      if (status) {
        status.classList.remove('done', 'open');
        if (done) { status.classList.add('done'); status.textContent = '✓ Пройден'; }
        else      { status.classList.add('open'); status.textContent = '→ Начать'; }
      }

      if (id === continueId) {
        card.classList.add('continue');
        card.style.outline   = '2px solid var(--accent2)';
        card.style.boxShadow = '0 0 0 4px rgba(47,109,181,.18)';
        if (status) {
          status.classList.remove('done');
          status.classList.add('open');
          status.textContent = '▶ Продолжить';
        }
      }
    });

    // Пункты бокового меню
    items.forEach(item => {
      const id = _lessonIdFromHref(item.getAttribute('href'));
      if (!id) return;
      const done = completed.includes(id);
      item.classList.toggle('done', done);
      item.classList.toggle('current', id === continueId);

      let st = item.querySelector('.lesson-status');
      if (done) {
        if (!st) { st = document.createElement('span'); item.appendChild(st); }
        st.className = 'lesson-status done';
        st.textContent = '✓';
      } else if (st) {
        st.remove();
      }
    });

    // Кнопка «Продолжить» в hero
    const btn = document.getElementById('continueBtn');
    if (btn && continueId) {
      const card  = cards.find(c => _lessonIdFromHref(c.getAttribute('href')) === continueId);
      const title = card?.querySelector('.lc-title')?.textContent?.trim() || '';
      const num   = card?.querySelector('.lc-num')?.textContent?.trim()   || '';
      if (card) btn.setAttribute('href', card.getAttribute('href'));
      const started = completed.length || last;
      btn.textContent = started
        ? `▶ Продолжить: ${num ? num + ' — ' : ''}${title}`
        : '🚀 Начать урок 1';
    }

    // Прокручиваем сайдбар к уроку, на котором остановились
    // (только сам сайдбар, не страницу)
    const curItem = items.find(i => i.classList.contains('current'));
    const sidebar = document.getElementById('sidebar');
    if (curItem && sidebar) {
      const group = curItem.closest('.level-group');
      if (group) group.classList.remove('collapsed');
      sidebar.scrollTop = Math.max(0, curItem.offsetTop - sidebar.clientHeight / 2);
    }
  }

  /* ════════════════════════════════════
     Экспорт / импорт / слияние (облако)
     ════════════════════════════════════ */

  function lessonReward(id) { return ({"a1-01": 100, "a1-02": 100, "a1-03": 100, "a1-04": 100, "a1-05": 100, "a1-06": 100, "a1-07": 100, "a1-08": 100, "a1-09": 100, "a1-10": 100, "a1-11": 100, "a1-12": 100, "a1-13": 100, "a1-14": 100, "a1-15": 100, "a1-16": 100, "a1-17": 100, "a1-18": 100, "a1-19": 100, "a1-20": 100, "a2-01": 120, "a2-02": 120, "a2-03": 120, "a2-04": 130, "a2-05": 120, "a2-06": 130, "a2-07": 130, "a2-08": 130, "a2-09": 120, "a2-10": 120, "a2-11": 120, "a2-12": 120, "a2-13": 120, "a2-14": 120, "a2-15": 120, "a2-16": 120, "a2-17": 120, "a2-18": 120, "a2-19": 120, "a2-20": 120, "b1-01": 150, "b1-02": 150, "b1-03": 150, "b1-04": 150, "b1-05": 150, "b1-06": 150, "b1-07": 150, "b1-08": 150, "b1-09": 150, "b1-10": 150, "b1-11": 150, "b1-12": 150, "b1-13": 150, "b1-14": 150, "b2-01": 200, "b2-02": 200, "b2-03": 200, "b2-04": 200, "b2-05": 200, "b2-06": 200, "b2-07": 200, "b2-08": 200, "b2-09": 200, "b2-10": 200, "b2-11": 200, "b2-12": 200, "b2-13": 200, "b2-14": 200})[id] || 100; }

  function exportAll() {
    const out = { progress: load(), sections: {}, lastLesson: getLastLesson() };
    try {
      Object.keys(localStorage).forEach(k => {
        if (k.startsWith(SECTIONS_KEY_PREFIX)) {
          out.sections[k.slice(SECTIONS_KEY_PREFIX.length)] = JSON.parse(localStorage.getItem(k) || 'null');
        }
      });
    } catch {}
    // Читалка: собственное поле верхнего уровня, dm_progress не трогаем
    out.books = _loadBooks();
    out.lessonPos = _loadLessonPos();
    out.schema = 2;
    out.vocab = ProgressModel.vocab(_readJson('dm_vocab_known') || {}, _readJson('dm_vocab_status') || {});
    out.driving = _readJson('dm_fs_progress') || {};
    out.exam = ProgressModel.exam(_readJson('dm_fs_exam') || {});
    out.drivingLast = _readJson('dm_fs_last_pos');
    out.review = ProgressModel.review(_readJson('dm_review') || {});
    out.lid = ProgressModel.lid(_readJson('dm_lid') || {});
    out.extra = _loadExtra();
    return out;
  }

  /* ── Сцены, новости, земли: см. ProgressModel.extra ── */
  function _loadExtra() {
    const out = { scenes: _readJson('dm_scn_done') || {}, news: {}, landQuiz: {} };
    try {
      Object.keys(localStorage).forEach(k => {
        if (k.startsWith('dm_news_seen:')) out.news[k.slice('dm_news_seen:'.length)] = localStorage.getItem(k);
        if (k.startsWith('dm_land_quiz:')) out.landQuiz[k.slice('dm_land_quiz:'.length)] = localStorage.getItem(k);
      });
      out.landGame = localStorage.getItem('dm_land_game');
      out.lidLand = localStorage.getItem('dm_lid_land');
      out.idioms = _readJson('dm_idioms');
      out.kino = _readJson('dm_kino');
      out.grammar = _readJson('dm_grammar');
      out.smart = _readJson('dm_smart_words');
    } catch {}
    return ProgressModel.extra(out);
  }

  function _saveExtra(x) {
    if (Object.keys(x.scenes).length) localStorage.setItem('dm_scn_done', JSON.stringify(x.scenes));
    Object.entries(x.news).forEach(([id, ts]) => localStorage.setItem('dm_news_seen:' + id, String(ts)));
    Object.entries(x.landQuiz).forEach(([id, n]) => localStorage.setItem('dm_land_quiz:' + id, String(n)));
    if (x.landGame) localStorage.setItem('dm_land_game', String(x.landGame));
    if (x.lidLand) localStorage.setItem('dm_lid_land', x.lidLand);
    if (x.idioms) localStorage.setItem('dm_idioms', JSON.stringify(x.idioms));
    if (x.kino) localStorage.setItem('dm_kino', JSON.stringify(x.kino));
    if (x.grammar) localStorage.setItem('dm_grammar', JSON.stringify(x.grammar));
    // последним: если место кончилось, остальное уже записано
    if (x.smart) localStorage.setItem('dm_smart_words', JSON.stringify(x.smart));
  }

  /* ── Читалка: позиции и сборники слов ──────────────────────────
     Формат books: { <bookId>: { pos: {...}, words: { <лемма>: {...} } } }
     pos — из dm_book_pos:<id>, words — из dm_book_words:<id>.        */

  function _readJson(key) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const val = JSON.parse(raw);
      return (val && typeof val === 'object') ? val : null;
    } catch {
      return null;   // битое значение — как будто его нет
    }
  }

  function _loadBooks() {
    const books = {};
    try {
      Object.keys(localStorage).forEach(k => {
        if (k.startsWith(BOOK_POS_PREFIX)) {
          const id = k.slice(BOOK_POS_PREFIX.length);
          const pos = _readJson(k);
          if (pos) (books[id] = books[id] || {}).pos = pos;
        } else if (k.startsWith(BOOK_WORDS_PREFIX)) {
          const id = k.slice(BOOK_WORDS_PREFIX.length);
          const words = _readJson(k);
          if (words) (books[id] = books[id] || {}).words = words;
        }
      });
    } catch {}
    return books;
  }

  // Позиция: last-write-wins по ts. Без ts запись считается самой старой —
  // так позиция из новой версии клиента не проигрывает записи без метки.
  function _mergePos(a, b) {
    if (!a || typeof a !== 'object') return (b && typeof b === 'object') ? b : null;
    if (!b || typeof b !== 'object') return a;
    return (Number(b.ts) || 0) > (Number(a.ts) || 0) ? b : a;
  }

  // Слово: n — максимум, seen — объединение форм, «known» побеждает «new».
  // Словарные поля (de/ru/pos/art/pl/forms/decl/old) в обеих копиях одинаковы,
  // ch/p — «где встретилось впервые», поэтому локальные в приоритете.
  function _mergeWordRec(a, b) {
    const rec = Object.assign({}, b, a);
    rec.n  = Math.max(Number(a.n)  || 0, Number(b.n)  || 0);
    rec.ts = Math.max(Number(a.ts) || 0, Number(b.ts) || 0);
    Object.assign(rec, ProgressModel.status(a, b));

    const seen = [];
    const seenKeys = new Set();
    [].concat(Array.isArray(a.seen) ? a.seen : [], Array.isArray(b.seen) ? b.seen : [])
      .forEach(form => {
        const key = String(form).toLowerCase();
        if (seenKeys.has(key)) return;
        seenKeys.add(key);
        seen.push(form);
      });
    rec.seen = seen;
    return rec;
  }

  function _mergeWords(a, b) {
    const out = {};
    const ids = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
    ids.forEach(lemma => {
      const ra = (a || {})[lemma];
      const rb = (b || {})[lemma];
      if (ra && rb) out[lemma] = _mergeWordRec(ra, rb);
      else out[lemma] = ra || rb;
    });
    return out;
  }

  // Снимок без поля books (старый клиент) merge не ломает: считаем его пустым
  function _mergeBooks(a, b) {
    a = (a && typeof a === 'object') ? a : {};
    b = (b && typeof b === 'object') ? b : {};
    const out = {};
    const ids = new Set([...Object.keys(a), ...Object.keys(b)]);
    ids.forEach(id => {
      const la = a[id] || {};
      const lb = b[id] || {};
      const rec = {};
      const pos = _mergePos(la.pos, lb.pos);
      if (pos) rec.pos = pos;
      const words = _mergeWords(la.words, lb.words);
      if (Object.keys(words).length) rec.words = words;
      if (Object.keys(rec).length) out[id] = rec;
    });
    return out;
  }

  function _saveBooks(books) {
    Object.entries(books || {}).forEach(([id, rec]) => {
      try {
        if (rec && rec.pos)   localStorage.setItem(BOOK_POS_PREFIX + id, JSON.stringify(rec.pos));
        if (rec && rec.words) localStorage.setItem(BOOK_WORDS_PREFIX + id, JSON.stringify(rec.words));
      } catch {}
    });
  }

  function _mergeGlobal(a, b) {
    return ProgressModel.global(a || {}, b || {});
  }

  /**
   * Влить облачный снимок в localStorage (берём максимум/объединение по полям,
   * чтобы прогресс с разных устройств не затирался). Возвращает true, если
   * что-то реально изменилось.
   */
  function importAll(cloud) {
    if (!cloud || typeof cloud !== 'object') return false;

    const before = JSON.stringify(exportAll());
    const beforeDone = load().completedLessons.slice();

    save(_mergeGlobal(load(), cloud.progress));

    const cs = cloud.sections || {};
    Object.entries(cs).forEach(([id, val]) => {
      if (!val) return;
      const localRaw = _loadSections(id);
      const done   = Array.from(new Set([...(localRaw.done || []), ...(val.done || [])]));
      const scores = { ...(val.scores || {}) };
      Object.entries(localRaw.scores || {}).forEach(([k, v]) => {
        scores[k] = Math.max(v, scores[k] || 0);
      });
      try { localStorage.setItem(SECTIONS_KEY_PREFIX + id, JSON.stringify({ done, scores })); } catch {}
    });

    // Все секции сданы (может быть, на разных устройствах), а урок не
    // засчитан — засчитываем: иначе на главной он висит недоделанным,
    // пока его снова не откроешь
    const st = load();
    let finished = false;
    Object.keys(localStorage).forEach(k => {
      if (!k.startsWith(SECTIONS_KEY_PREFIX)) return;
      const id = k.slice(SECTIONS_KEY_PREFIX.length);
      if (st.completedLessons.includes(id)) return;
      const sec = _loadSections(id);
      if (!REQUIRED_SECTIONS.every(s => sec.done.includes(s))) return;
      st.completedLessons.push(id);
      const vals = REQUIRED_SECTIONS.map(s => sec.scores[s]).filter(v => typeof v === 'number');
      st.lessonScores[id] = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : 100;
      finished = true;
    });
    if (finished) {
      save(st);
      st.completedLessons.filter(id => !beforeDone.includes(id)).forEach(id => addXP(lessonReward(id), 'complete:' + id));
    }

    if (cloud.lastLesson && !getLastLesson()) setLastLesson(cloud.lastLesson);

    // Читалка: снимок без books ничего не меняет — _mergeBooks вернёт локальное
    const books = _loadBooks();
    const newWords = Object.entries(cloud.books || {}).some(([id, b]) =>
      Object.keys((b && b.words) || {}).some(lemma => !(books[id] && books[id].words && books[id].words[lemma])));
    _saveBooks(_mergeBooks(books, cloud.books));

    // Место в уроках: снимок без lessonPos (старый клиент) ничего не меняет
    const lp = (cloud.lessonPos && typeof cloud.lessonPos === 'object') ? cloud.lessonPos : {};
    Object.entries(lp).forEach(([id, val]) => {
      if (!/^[a-z0-9]+-\d+$/.test(id)) return;
      const rec = _mergeLessonPos(getLessonPos(id), val);
      if (rec) { try { localStorage.setItem(LESSON_POS_PREFIX + id, JSON.stringify(rec)); } catch {} }
    });

    const vocab = ProgressModel.vocab(exportAll().vocab, cloud.vocab || {});
    const driving = ProgressModel.driving(_readJson('dm_fs_progress') || {}, cloud.driving || {});
    const exam = ProgressModel.exam(_readJson('dm_fs_exam') || {}, cloud.exam || {});
    // Повторение слов: снимок без review (старый клиент) ничего не меняет
    const review = ProgressModel.review(_readJson('dm_review') || {}, cloud.review || {});
    const lid = ProgressModel.lid(_readJson('dm_lid') || {}, cloud.lid || {});
    const extra = ProgressModel.extra(_loadExtra(), cloud.extra);
    if (extra.smart) {
      extra.smart = ProgressModel.smartPrune(extra.smart, review);
      // новые слова книг пришли с устройства, где умных слов ещё не было: перенести и их
      if (newWords && !cloud.extra?.smart) extra.smart.m = 0;
    }
    try {
      localStorage.setItem('dm_vocab_status', JSON.stringify(vocab));
      localStorage.setItem('dm_vocab_known', JSON.stringify(Object.fromEntries(Object.entries(vocab).filter(([,v]) => v.status === 'known').map(([k]) => [k, 1]))));
      localStorage.setItem('dm_fs_progress', JSON.stringify(driving));
      localStorage.setItem('dm_fs_exam', JSON.stringify(exam));
      localStorage.setItem('dm_review', JSON.stringify(review));
      localStorage.setItem('dm_lid', JSON.stringify(lid));
      const last = _mergePos(_readJson('dm_fs_last_pos'), cloud.drivingLast);
      if (last) { localStorage.setItem('dm_fs_last_pos', JSON.stringify(last)); localStorage.setItem('dm_fs_last', last.id); }
      _saveExtra(extra);
    } catch {}
    const changed = JSON.stringify(exportAll()) !== before;
    if (changed) window.dispatchEvent(new Event('dm:progress-import'));
    return changed;
  }

  /* ════════════════════════════════════
     Init
     ════════════════════════════════════ */

  /**
   * Call once on page load to sync UI with stored state.
   */
  function init() {
    const state = load();
    updateStreak(state);
    save(state);
    renderXP(state.xp);
    renderStreak(state.streak);

    // Запоминаем последний открытый урок (для «Продолжить» на главной)
    const lid = (typeof LESSON_DATA !== 'undefined') ? LESSON_DATA?.id : null;
    if (lid) setLastLesson(lid);

    // Per-lesson section state
    _ensureLessonContext();
    renderSectionProgress();

    // Реальный прогресс на главной странице
    renderHomeProgress();

    // If the lesson was already fully completed in a previous session,
    // re-show the completion banner (no XP awarded again).
    tryFinishLesson();
  }

  return {
    init,
    addXP,
    completeLesson,
    isCompleted,
    getScore,
    getXP,
    getStreak,
    renderLessonProgress,

    // ✦ Section-completion API
    markSectionDone,
    isLessonFullyDone,
    getCompletionStatus,
    tryFinishLesson,
    renderSectionProgress,
    resetLessonProgress,

    // ✦ «Продолжить» + главная
    getLessonPos,
    saveLessonPos,
    setLastLesson,
    getLastLesson,
    renderHomeProgress,
    reloadSections,

    // ✦ Облачная синхронизация
    subscribe,
    notify: _notify,
    exportAll,
    importAll
  };
})();
