/* ═══════════════════════════════════════════════
   js/idioms.js — «Немецкие идиомы» (idioms.html)

   Список картинок с буквальным смыслом → карточка: большая живая картинка,
   по кнопке — настоящее значение, похожее выражение и разговор с озвучкой.
   Тест: 10 вопросов, картинка → идиома и идиома → смысл по очереди.

   Данные — data/idioms/index.json (tools/idioms, там же рисунки art.js).
   В списке у картинки адрес с #still: она стоит на месте, движется только
   открытая. Экраны живут в адресе: #i=<id>, #quiz — работает «Назад».
   Без оплаты открыты первые 10 — тема «Про еду» (data/access.json, idiom):
   остальные закрывает js/access.js, в тест новичку они не попадают.
   Прогресс — dm_idioms { seen: {id: время}, best }, облако — ProgressModel.extra.
   ═══════════════════════════════════════════════ */
(function () {
  'use strict';

  const KEY = 'dm_idioms';
  const QUESTIONS = 10, XP_PER_DAY = 10;
  const THEMES = [['', 'Все темы'], ['essen', 'Про еду'], ['tiere', 'Про животных'], ['koerper', 'Про тело'],
    ['arbeit', 'Про дела'], ['geld', 'Про деньги'], ['leben', 'Про чувства и жизнь']];
  const $ = id => document.getElementById(id);
  const t = s => (window.I18N ? I18N.t(s) : s);
  const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  let items = null, theme = '', hubScroll = 0, last = null;
  let quiz = null;            // { list, pos, right, picked }

  /* ── прогресс ── */
  function progress() {
    let v = null;
    try { v = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { /* битая запись */ }
    v = v && typeof v === 'object' ? v : {};
    return { seen: v.seen && typeof v.seen === 'object' ? v.seen : {}, best: Number(v.best) || 0 };
  }
  function save(p) {
    try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) { /* приватный режим */ }
    if (typeof Progress !== 'undefined') Progress.notify();
  }

  /* ── доступ ── */
  const can = it => !window.Access || Access.can('idiom:' + it.id);
  // false — показана оплата; если права ещё не посчитаны, экран откроется сам
  const allowed = it => !window.Access || Access.allow('idiom:' + it.id, route);

  /* ── кирпичики ── */
  const art = (it, still) => `data/idioms/art/${it.id}.svg${still ? '#still' : ''}`;
  const de = text => `<span lang="de" dir="ltr">${esc(text)}</span>`;
  const SPEAKER = document.getElementById('idSpeaker')?.innerHTML || '';
  const say = (text, who) => `<button type="button" class="lesson-speak" data-speech="${esc(text)}"${who ? ` data-speech-who="${who}"` : ''} title="Послушать" aria-label="Послушать">${SPEAKER}</button>`;

  function show(id) {
    ['idHub', 'idOne', 'idQuiz'].forEach(x => { $(x).hidden = x !== id; });
    const back = $('idBack'), hub = id === 'idHub';
    back.setAttribute('href', hub ? 'index.html' : '#');
    back.textContent = t(hub ? '← Главная' : '← Все идиомы');
  }

  /* ── список ── */
  function renderHub() {
    const { seen } = progress(), done = items.filter(i => seen[i.id]).length;
    $('idCount').textContent = `Открыто ${done} из ${items.length}`;
    $('idBar').style.width = done / items.length * 100 + '%';
    $('idThemes').innerHTML = THEMES.map(([id, name]) =>
      `<button type="button" class="id-chip" data-theme-id="${id}" aria-pressed="${id === theme}">${name}</button>`).join('');
    $('idGrid').innerHTML = items.filter(i => !theme || i.t === theme).map(i => `<li><a class="id-card${seen[i.id] ? ' is-seen' : ''}" href="#i=${i.id}">
      <img src="${art(i, true)}" width="320" height="200" alt="" loading="lazy" decoding="async">
      <span class="id-card-de">${de(i.de)}</span><span class="id-card-lit">${esc(i.lit)}</span>
      <span class="id-lv" dir="ltr">${i.lv}</span>${seen[i.id] ? '<span class="id-seen" role="img" aria-label="Уже открыта">✓</span>' : ''}</a></li>`).join('');
    show('idHub');
    if (typeof ImageReveal !== 'undefined') ImageReveal.show($('idGrid'));
  }

  /* ── одна идиома ── */
  function line(it, who) {
    return `<li class="id-line is-${who}">${say(it[who].de, who)}<p>${de(it[who].de)}<span class="id-tr">${esc(it[who].ru)}</span></p></li>`;
  }
  function renderOne(it) {
    const list = items.filter(i => !theme || i.t === theme || i === it), at = list.indexOf(it);
    const prev = list[at - 1], next = list[at + 1], open = !!progress().seen[it.id];
    $('idOne').innerHTML = `
      <img class="id-big" src="${art(it)}" width="320" height="200" alt="${esc(it.lit)}">
      <div class="id-head">${say(it.de)}<h2 tabindex="-1">${de(it.de)}</h2></div>
      <p class="id-lit"><span>Буквально:</span> ${esc(it.lit)}</p>
      <button type="button" class="btn btn-primary id-open" id="idOpen"${open ? ' hidden' : ''}>Что это значит?</button>
      <div class="id-mean" id="idMean"${open ? '' : ' hidden'}>
        <p class="id-ru">${esc(it.ru)}</p>
        ${it.like ? `<p class="id-like"><span>Похоже на:</span> ${esc(it.like)}</p>` : ''}
        <h3>В разговоре</h3>
        <ul class="id-talk">${line(it, 'a')}${line(it, 'b')}</ul>
      </div>
      <nav class="id-nav" aria-label="Другие идиомы">
        ${prev ? `<a class="btn btn-ghost" href="#i=${prev.id}">Предыдущая</a>` : '<span></span>'}
        ${next ? `<a class="btn btn-ghost" href="#i=${next.id}">Следующая</a>` : '<a class="btn btn-ghost" href="#quiz">Пройти тест</a>'}
      </nav>`;
    show('idOne');
  }
  function reveal() {
    const it = items.find(i => '#i=' + i.id === location.hash);
    if (!it) return;
    const p = progress();
    p.seen[it.id] = Date.now();
    save(p);
    $('idOpen').hidden = true;
    const box = $('idMean');
    box.hidden = false;
    box.tabIndex = -1;
    box.focus({ preventScroll: true });
    const over = box.getBoundingClientRect().bottom - innerHeight + 90;
    if (over > 0) scrollBy({ top: over, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }

  /* ── тест ── */
  function shuffle(a) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  // Только доступное; сначала то, что человек уже открывал; похожие по смыслу рядом не ставим
  function makeQuiz() {
    const { seen } = progress();
    const list = shuffle(shuffle(items.filter(can)).sort((a, b) => !!seen[b.id] - !!seen[a.id]).slice(0, QUESTIONS));
    return { pos: 0, right: 0, picked: null, list: list.map((it, i) => {
      const wrong = [];
      for (const x of shuffle(items)) {
        if (wrong.length === 3) break;
        if (x !== it && ![it, ...wrong].some(y => (y.x || []).includes(x.id))) wrong.push(x);
      }
      return { it, byArt: i % 2 === 0, options: shuffle([it, ...wrong]) };
    }) };
  }
  function renderQuestion() {
    const q = quiz.list[quiz.pos], done = quiz.picked !== null;
    $('idQuiz').innerHTML = `
      <p class="id-step">Вопрос ${quiz.pos + 1} из ${quiz.list.length}</p>
      <h2 tabindex="-1">${q.byArt ? 'Какая это идиома?' : 'Что значит эта идиома?'}</h2>
      ${q.byArt ? '' : `<p class="id-ask">${de(q.it.de)}</p>`}
      ${q.byArt || done ? `<img class="id-big" src="${art(q.it)}" width="320" height="200" alt="${esc(q.it.lit)}">` : ''}
      <div class="id-options">${q.options.map((o, i) => {
        const mark = !done ? '' : o === q.it ? ' is-right' : i === quiz.picked ? ' is-wrong' : '';
        return `<button type="button" class="id-option${mark}" data-option="${i}"${done ? ' disabled' : ''}>${q.byArt ? de(o.de) : esc(o.ru)}</button>`;
      }).join('')}</div>
      <div class="id-answer" role="status">${done ? `<p><b>${q.options[quiz.picked] === q.it ? 'Верно!' : 'Не угадали.'}</b> ${de(q.it.de)} — ${esc(q.it.ru)}</p>
        <button type="button" class="btn btn-primary" id="idNext">${quiz.pos + 1 < quiz.list.length ? 'Дальше' : 'К результату'}</button>` : ''}</div>`;
    show('idQuiz');
  }
  function renderResult() {
    const p = progress(), record = quiz.right > p.best;
    if (record) { p.best = quiz.right; save(p); }
    let xp = 0;
    if (typeof Progress !== 'undefined') {
      const d = new Date(), before = Progress.getXP();
      Progress.addXP(XP_PER_DAY, 'idioms:' + [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'));
      xp = Progress.getXP() - before;
    }
    $('idQuiz').innerHTML = `<div class="id-result">
      <h2 tabindex="-1">Верных ответов: ${quiz.right} из ${quiz.list.length}</h2>
      <p>${record ? 'Это ваш лучший результат.' : `Лучший результат: ${p.best}`}</p>
      ${xp ? `<p class="id-xp" dir="ltr">+${xp} XP</p>` : ''}
      <button type="button" class="btn btn-primary" id="idAgain">Ещё раз</button>
      <a class="btn btn-ghost" href="#">К списку идиом</a></div>`;
    quiz = null;
  }

  /* ── озвучка: реплики разными голосами, если есть готовый звук ── */
  let active = null;
  function stopSpeech() {
    const btn = active;
    active = null;
    if (btn) btn.classList.remove('is-active', 'is-speaking');
    if (typeof TTS !== 'undefined') TTS.stop();
  }
  function speak(btn) {
    const again = btn === active;
    stopSpeech();
    if (again || typeof TTS === 'undefined') return;
    active = btn;
    btn.classList.add('is-active');
    const opts = {
      onStart() { if (active === btn) btn.classList.add('is-speaking'); },
      onEnd() { if (active === btn) { active = null; btn.classList.remove('is-active', 'is-speaking'); } }
    };
    const clip = TTS.clips(btn.dataset.speech, btn.dataset.speechWho)[0];
    if (clip) TTS.playClip(clip.url, Object.assign({ gain: clip.gain }, opts));
    else TTS.speak(btn.dataset.speech, opts);
  }

  /* ── экран по адресу ── */
  function focusHead(box) { box.querySelector('h2')?.focus({ preventScroll: true }); }
  let shownHash = null;
  function route() {
    if (!items) return;
    shownHash = location.hash;
    stopSpeech();
    if (!$('idHub').hidden) hubScroll = scrollY;
    const it = items.find(i => '#i=' + i.id === location.hash), test = location.hash === '#quiz';
    // прямая ссылка на платную идиому — список и оплата поверх. Первая идиома
    // бесплатна: для теста это способ дождаться, пока посчитаны права
    if ((it || test) && !allowed(it || items[0])) { renderHub(); return; }
    if (it) { last = it.id; renderOne(it); scrollTo({ top: 0, behavior: 'instant' }); focusHead($('idOne')); return; }
    if (test) { quiz = makeQuiz(); renderQuestion(); scrollTo({ top: 0, behavior: 'instant' }); focusHead($('idQuiz')); return; }
    renderHub();
    scrollTo({ top: hubScroll, behavior: 'instant' });
    if (last) document.querySelector(`.id-card[href="#i=${last}"]`)?.focus({ preventScroll: true });
    last = null;
  }

  function status(text) { $('idStatus').textContent = text; $('idStatus').hidden = !text; }
  function load() {
    status(t('Загружаем идиомы…'));
    $('idRetry').hidden = true;
    fetch('data/idioms/index.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(d => {
      items = d.items;
      status('');
      Voice.use([{ name: 'idioms/all', cast: false }, { name: 'idioms/lines', cast: true }]);
      route();
    }).catch(e => {
      console.warn('[Idioms]', e);
      status(t('Не удалось загрузить идиомы. Проверьте интернет и попробуйте ещё раз.'));
      $('idRetry').hidden = false;
    });
  }

  document.addEventListener('click', e => {
    const at = sel => e.target.closest(sel);
    let b;
    if ((b = at('.lesson-speak'))) speak(b);
    else if ((b = at('[data-theme-id]'))) { theme = b.dataset.themeId; renderHub(); document.querySelector(`[data-theme-id="${theme}"]`).focus({ preventScroll: true }); }
    else if (at('#idOpen')) reveal();
    else if ((b = at('[data-option]')) && quiz && quiz.picked === null) {
      const q = quiz.list[quiz.pos];
      quiz.picked = Number(b.dataset.option);
      if (q.options[quiz.picked] === q.it) quiz.right++;
      renderQuestion();
      $('idNext').focus({ preventScroll: true });
      $('idNext').scrollIntoView({ block: 'nearest', behavior: 'instant' });
    } else if (at('#idNext')) {
      quiz.picked = null;
      if (++quiz.pos < quiz.list.length) renderQuestion(); else renderResult();
      scrollTo({ top: 0, behavior: 'instant' });
      focusHead($('idQuiz'));
    } else if (at('#idAgain')) route();
    // адрес уже этот (пришли по ссылке, купили доступ) — hashchange не будет
    else if ((b = at('a[href^="#i="], a[href="#quiz"]')) && b.getAttribute('href') === location.hash) route();
    else if ((b = at('a[href="#"]'))) {
      // пустой якорь оставил бы «#» в адресе и прокрутил страницу
      e.preventDefault();
      history.pushState(null, '', location.pathname + location.search);
      route();
    }
  });
  // «Назад» шлёт и popstate, и hashchange — экран перерисовываем один раз
  const onNavigate = () => { if (location.hash !== shownHash) route(); };
  window.addEventListener('hashchange', onNavigate);
  window.addEventListener('popstate', onNavigate);
  // пришёл прогресс из облака: отметки в списке могли измениться
  window.addEventListener('dm:progress-import', () => { if (items && !$('idHub').hidden) renderHub(); });
  $('idRetry').addEventListener('click', load);
  document.title = t(document.title);
  load();
})();
