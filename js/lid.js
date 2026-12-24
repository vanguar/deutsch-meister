/* ═══════════════════════════════════════════════
   js/lid.js — тест «Leben in Deutschland» (lid.html)

   Данные: data/lid/index.json и data/lid/questions.json (собирает
   tools/lid/build.py; js/i18n.js подменяет questions.json копией с
   переводом на язык интерфейса). Немецкий текст — как в каталоге BAMF.

   Режимы:
   • тренировка — блоки по 30 общих вопросов, 10 вопросов своей земли,
     «мои ошибки» (последний ответ неверный). Ответ сразу проверяется;
   • пробный экзамен — как настоящий: 30 случайных общих + 3 своей земли,
     60 минут, без подсказок; итог — 15 верных для курса интеграции,
     17 — для гражданства. Открывается, когда переведены все вопросы
     земли (index.exam[land]).

   Прогресс — localStorage dm_lid, в облаке поле lid снимка
   (ProgressModel.lid): { q: { id: { c, w, l, t } }, x: { время: { s, n, land } } }.
   Земля — dm_lid_land, перевод вкл./выкл. — dm_lid_tr.
   ═══════════════════════════════════════════════ */

(function () {
  'use strict';

  const KEY = 'dm_lid', LAND_KEY = 'dm_lid_land', TR_KEY = 'dm_lid_tr';
  const BLOCK = 30, EXAM_GENERAL = 30, EXAM_LAND = 3, EXAM_MINUTES = 60;
  const PASS_COURSE = 15, PASS_CITIZEN = 17;
  const $ = id => document.getElementById(id);
  const t = s => (window.I18N ? I18N.t(s) : s);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  let index = null;
  let items = [];             // готовые (переведённые) вопросы
  let byId = {};
  let land = null;
  let showTr = true;

  // текущая сессия
  let mode = null;            // 'practice' | 'exam'
  let list = [];              // id вопросов
  let pos = 0;
  let picked = [];            // выбранный вариант по позиции (экзамен) / проверенный (тренировка)
  let deadline = 0;
  let timer = null;
  let label = '';

  /* ── хранилище ── */
  function readJson(k) {
    try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v && typeof v === 'object' ? v : null; }
    catch (e) { return null; }
  }
  function readState() {
    const raw = readJson(KEY) || {};
    return typeof ProgressModel !== 'undefined' ? ProgressModel.lid(raw) : { q: raw.q || {}, x: raw.x || {} };
  }
  function writeState(s) {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
    if (typeof Progress !== 'undefined') { try { Progress.notify(); } catch (e) {} }
  }
  function record(answers) {
    // answers: [[id, верно?], …] — одна запись на сессию/вопрос
    const s = readState();
    const now = Date.now();
    answers.forEach(([id, ok], i) => {
      const r = s.q[id] || { c: 0, w: 0, l: 0, t: 0 };
      s.q[id] = { c: r.c + (ok ? 1 : 0), w: r.w + (ok ? 0 : 1), l: ok ? 1 : 0, t: now + i };
    });
    writeState(s);
  }
  function getLand() {
    try { const v = localStorage.getItem(LAND_KEY); if (v && /^[a-z]{2}$/.test(v)) return v; } catch (e) {}
    return null;
  }
  function setLand(v) {
    land = v;
    try { localStorage.setItem(LAND_KEY, v); } catch (e) {}
  }

  /* ── наборы вопросов ── */
  const general = () => items.filter(q => !q.land);
  const ofLand = () => (land ? items.filter(q => q.land === land) : []);
  function mySet() { return general().concat(ofLand()); }
  function mistakes() {
    const s = readState();
    return mySet().filter(q => s.q[q.id] && s.q[q.id].l === 0);
  }
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const num = q => (q.land ? q.id.slice(3) : String(Number(q.id.slice(2))));

  /* ── раздел ── */
  function status(text) {
    const el = $('ldStatus');
    el.textContent = text || '';
    el.hidden = !text;
  }
  function show(id) {
    ['ldHub', 'ldQuiz', 'ldResult'].forEach(x => { $(x).hidden = x !== id; });
    // в вопросах и итоге большая шапка не нужна — экран целиком под задачу
    document.body.classList.toggle('ld-focus', id !== 'ldHub');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  const calm = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };

  function renderHub() {
    stopTimer();
    stopSpeech();
    mode = null;
    const s = readState();
    const set = mySet();
    const totalSet = index.total.general + (land ? index.total.land : 0);
    const done = set.filter(q => s.q[q.id] && s.q[q.id].l === 1).length;
    $('ldDone').textContent = `${done} из ${totalSet}`;
    const pct = Math.round(done / totalSet * 100);
    $('ldPct').textContent = pct + '%';
    // кольцо дорисовывается плавно (transition в css/lid.css)
    requestAnimationFrame(() => { $('ldRing').style.strokeDashoffset = String(100 - pct); });
    $('ldRing').classList.toggle('is-zero', !pct);   // иначе круглый конец линии виден точкой
    const coat = $('ldLandCoat');
    coat.hidden = !land;
    if (land && coat.getAttribute('src') !== `data/lid/img/coat-${land}.png`) {
      coat.src = `data/lid/img/coat-${land}.png`;
      if (typeof ImageReveal !== 'undefined') ImageReveal.show(coat.parentNode);
    }
    const readyCount = set.length;
    const note = $('ldReadyNote');
    note.hidden = readyCount >= totalSet;
    note.textContent = `Переведено ${readyCount} из ${totalSet} вопросов — остальные появятся в ближайших обновлениях.`;

    // тренировка
    const g = general();
    const blocks = [];
    for (let i = 0; i < g.length; i += BLOCK) blocks.push(g.slice(i, i + BLOCK));
    const html = blocks.map((b, i) => {
      const ok = b.filter(q => s.q[q.id] && s.q[q.id].l === 1).length;
      return `<button type="button" class="ld-mode${ok === b.length ? ' is-done' : ''}" data-mode="b${i}" style="--d:${i * 40}ms">` +
        `<span class="ld-mode-t">Вопросы ${num(b[0])}–${num(b[b.length - 1])}</span>` +
        `<span class="ld-mode-s">${ok} из ${b.length}</span>` +
        `<span class="ld-mode-bar" aria-hidden="true"><i style="--p:${Math.round(ok / b.length * 100)}%"></i></span></button>`;
    });
    const l = ofLand();
    const landName = (index.lands.find(x => x.id === land) || {}).name || '';
    if (l.length) {
      const ok = l.filter(q => s.q[q.id] && s.q[q.id].l === 1).length;
      html.push(`<button type="button" class="ld-mode is-land${ok === l.length ? ' is-done' : ''}" data-mode="land">` +
        `<img class="ld-mode-coat" src="data/lid/img/coat-${land}.png" alt="">` +
        `<span class="ld-mode-t">Моя земля: <span lang="de" dir="ltr">${esc(landName)}</span></span>` +
        `<span class="ld-mode-s">${ok} из ${l.length}</span>` +
        `<span class="ld-mode-bar" aria-hidden="true"><i style="--p:${Math.round(ok / l.length * 100)}%"></i></span></button>`);
    }
    const m = mistakes().length;
    html.push(`<button type="button" class="ld-mode is-miss" data-mode="miss"${m ? '' : ' disabled'}>` +
      `<span class="ld-mode-t">Мои ошибки</span>` +
      `<span class="ld-mode-s">${m ? m : 'пока нет'}</span></button>`);
    $('ldModes').innerHTML = html.join('');
    if (typeof ImageReveal !== 'undefined') ImageReveal.show($('ldModes'));

    // экзамен
    const open = !!(land && index.exam && index.exam[land]);
    const runs = Object.entries(s.x).filter(([, r]) => r.land === land).sort((a, b) => Number(b[0]) - Number(a[0]));
    const best = runs.reduce((m2, [, r]) => Math.max(m2, r.s), 0);
    let examHtml = '<p>33 вопроса, 60 минут, без подсказок — как на настоящем тесте.</p>';
    if (runs.length) {
      examHtml += `<p class="ld-exam-stat">Попыток: <b>${runs.length}</b> · лучший результат: <b>${best} из 33</b></p>`;
    }
    examHtml += !land
      ? '<p class="ld-note">Сначала выберите свою федеральную землю.</p>'
      : open
        ? '<button type="button" class="btn btn-primary" data-mode="exam">Начать экзамен</button>'
        : '<p class="ld-note">Экзамен откроется, когда будут переведены все вопросы для вашей земли.</p>';
    $('ldExamCard').innerHTML = examHtml;
    show('ldHub');
  }

  function start(kind) {
    // первый блок и «Мои ошибки» — бесплатно, остальное — полный доступ (js/access.js)
    if (window.Access && !Access.allow('lid:' + kind, () => start(kind))) return;
    let qs = [];
    if (kind === 'exam') {
      const g = shuffle(general().slice()).slice(0, EXAM_GENERAL);
      const l = shuffle(ofLand().slice()).slice(0, EXAM_LAND);
      qs = g.concat(l);
      mode = 'exam';
      label = 'Экзамен';
    } else {
      mode = 'practice';
      if (kind === 'land') { qs = ofLand(); label = 'Моя земля'; }
      else if (kind === 'miss') { qs = mistakes(); label = 'Мои ошибки'; }
      else {
        const i = Number(kind.slice(1));
        qs = general().slice(i * BLOCK, i * BLOCK + BLOCK);
        label = 'Тренировка';
      }
    }
    if (!qs.length) return;
    list = qs.map(q => q.id);
    pos = 0;
    shownPos = -1;
    picked = list.map(() => null);
    if (mode === 'exam') {
      deadline = Date.now() + EXAM_MINUTES * 60000;
      startTimer();
    }
    show('ldQuiz');
    renderQuestion();
  }

  /* ── вопрос ── */
  // Кнопка озвучки ведёт себя как в уроках (.lesson-speak): нажал — динамик
  // сменяется «стопом», пошёл звук — волны, повторное нажатие — тишина
  const SPEAK = '<span class="ld-say-icon">' +
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>' +
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg>' +
    '<span class="speech-wave" aria-hidden="true"><span></span><span></span><span></span></span></span>';
  let speaking = null;
  function paintSay(btn, on) {
    if (!btn) return;
    btn.classList.toggle('is-active', on);
    if (!on) btn.classList.remove('is-speaking');
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    const label = t(on ? 'Остановить озвучку' : 'Послушать');
    btn.title = label;
    btn.setAttribute('aria-label', label);
  }
  function stopSpeech() {
    if (speaking) { const b = speaking.btn; speaking = null; paintSay(b, false); }
    if (typeof ReaderSpeak !== 'undefined') ReaderSpeak.stop();
  }
  function say(btn, text) {
    if (typeof ReaderSpeak === 'undefined' || !text) return;
    if (speaking && speaking.btn === btn) { stopSpeech(); return; }
    stopSpeech();
    const mine = { btn };
    speaking = mine;
    paintSay(btn, true);
    // Через очередь: прокси озвучки берёт не больше 200 символов, длинный
    // вопрос она читает частями (chunkForTts в js/reader-speak.js)
    ReaderSpeak.run([{ text, tts: { noticeHost: btn.closest('.ld-question') } }], {
      kind: 'lid', rate: 0.85, preload: true,
      onSound(item, on) { if (speaking === mine) btn.classList.toggle('is-speaking', on); },
      onDone() { if (speaking === mine) { speaking = null; paintSay(btn, false); } }
    });
  }

  // размеры картинок вопросов: место резервируется заранее, вёрстка не прыгает
  const IMG_SIZE = { map: [400, 536], 'zones.svg': [400, 536], 'reichstag.jpg': [960, 363] };
  function sizeAttr(name) {
    const wh = IMG_SIZE[name] || (/^map-/.test(name) ? IMG_SIZE.map : null);
    return wh ? ` width="${wh[0]}" height="${wh[1]}"` : '';
  }
  const imgsOf = q => [q.img, ...(q.pics || [])].filter(Boolean);
  const preloaded = new Set();
  function preload(q) {
    if (!q) return;
    imgsOf(q).forEach(f => {
      if (preloaded.has(f)) return;
      preloaded.add(f);
      const im = new Image();
      im.decoding = 'async';
      im.src = 'data/lid/img/' + f;
    });
  }

  /* Вопрос рисуется один раз; ответ только перекрашивает (paintState),
     иначе картинки пересоздавались и заново грузились на каждом нажатии. */
  let shownPos = -1;
  function renderQuestion() {
    stopSpeech();
    const q = byId[list[pos]];
    const tr = q.t || {};
    let h = `<div class="ld-qnum">${q.land ? `<span lang="de" dir="ltr">${esc((index.lands.find(x => x.id === q.land) || {}).name || '')}</span> · ` : ''}<span>Вопрос ${num(q)}</span></div>`;
    h += `<div class="ld-qrow"><p class="ld-q" lang="de" dir="ltr">${esc(q.q)}</p>` +
      `<button type="button" class="ld-say" data-say="q" data-speech="${esc(q.q)}" title="Послушать" aria-label="Послушать">${SPEAK}</button></div>`;
    if (showTr && tr.q) h += `<p class="ld-q-tr" dir="auto">${esc(tr.q)}</p>`;
    if (q.img) {
      const credit = q.img === 'reichstag.jpg' ? creditOf('reichstag') : '';
      h += `<figure class="ld-fig${/^map-|zones/.test(q.img) ? ' is-map' : ''}"><img src="data/lid/img/${esc(q.img)}" alt=""${sizeAttr(q.img)} decoding="async">` +
        (credit ? `<figcaption>${credit}</figcaption>` : '') + '</figure>';
    }
    h += `<div class="ld-opts${q.pics ? ' is-pics' : ''}" role="group">`;
    (q.pics || q.o).forEach((o, i) => {
      if (q.pics) {
        h += `<button type="button" class="ld-opt" data-opt="${i}"><span class="ld-pic"><img src="data/lid/img/${esc(o)}" alt="Bild ${i + 1}" decoding="async"></span>` +
          `<span class="ld-opt-de" lang="de" dir="ltr">Bild ${i + 1}</span></button>`;
      } else {
        const otr = showTr && tr.o ? `<span class="ld-opt-tr" dir="auto">${esc(tr.o[i])}</span>` : '';
        h += `<button type="button" class="ld-opt" data-opt="${i}"><span class="ld-opt-mark" aria-hidden="true">${'ABCD'[i]}</span>` +
          `<span class="ld-opt-txt"><span class="ld-opt-de" lang="de" dir="ltr">${esc(o)}</span>${otr}</span></button>`;
      }
    });
    h += '</div><p class="ld-verdict" role="status" hidden></p>';
    const card = $('ldQuestion');
    card.innerHTML = h;
    if (typeof ImageReveal !== 'undefined') ImageReveal.show(card);   // плавно, как в других разделах
    if (shownPos !== pos && !calm()) {
      card.classList.remove('is-enter');
      void card.offsetWidth;            // перезапуск анимации
      card.classList.add('is-enter');
    }
    shownPos = pos;
    paintState(false);
    preload(byId[list[pos + 1]]);
  }

  function paintState(answeredNow) {
    const q = byId[list[pos]];
    const answered = picked[pos] !== null;
    const reveal = mode === 'practice' && answered;
    // отдельными узлами: каждую часть переводит i18n.js по своему ключу
    $('ldCounter').innerHTML = `<span>${label}</span> · <span>${pos + 1} из ${list.length}</span>`;
    $('ldQuizBar').style.width = Math.round((pos + (answered ? 1 : 0)) / list.length * 100) + '%';
    const card = $('ldQuestion');
    card.querySelectorAll('.ld-opt').forEach((b, i) => {
      b.classList.toggle('is-picked', picked[pos] === i);
      b.classList.toggle('is-right', reveal && i === q.a);
      b.classList.toggle('is-wrong', reveal && i !== q.a && picked[pos] === i);
      b.disabled = reveal;
      b.setAttribute('aria-pressed', picked[pos] === i ? 'true' : 'false');
    });
    const verdict = card.querySelector('.ld-verdict');
    verdict.hidden = !reveal;
    if (reveal) {
      const ok = picked[pos] === q.a;
      verdict.className = `ld-verdict ${ok ? 'is-ok' : 'is-bad'}`;
      verdict.textContent = ok ? 'Верно!' : 'Неверно. Правильный ответ отмечен.';
    }
    if (answeredNow && reveal) {
      const hit = card.querySelector(picked[pos] === q.a ? '.ld-opt.is-right' : '.ld-opt.is-wrong');
      if (hit) hit.classList.add('is-anim');
    }

    const last = pos === list.length - 1;
    const next = $('ldNext');
    if (mode === 'exam') {
      next.hidden = false;
      next.disabled = false;
      next.textContent = t(last ? 'Завершить экзамен' : 'Дальше');
      $('ldPrev').hidden = pos === 0;
    } else {
      next.hidden = !reveal;
      next.textContent = t(last ? 'Результат' : 'Дальше');
      $('ldPrev').hidden = true;
    }
  }

  function creditOf(name) {
    const c = index.credits && index.credits[name];
    if (!c) return '';
    return `Фото: <a href="${esc(c.source)}" target="_blank" rel="noopener">${esc(c.title)}</a> · ${esc(c.license)}`;
  }

  function choose(i) {
    if (mode === 'practice') {
      if (picked[pos] !== null) return;
      picked[pos] = i;
      const q = byId[list[pos]];
      record([[q.id, i === q.a]]);
      haptic(i === q.a ? 'success' : 'error');
    } else {
      picked[pos] = i;
      haptic();
    }
    paintState(true);
    if (mode === 'practice') { try { $('ldNext').focus({ preventScroll: true }); } catch (e) {} }
  }

  function next() {
    if (pos < list.length - 1) { pos++; renderQuestion(); window.scrollTo({ top: 0, behavior: 'instant' }); return; }
    if (mode === 'exam') {
      const open = picked.filter(p => p === null).length;
      if (open && !window.confirm(t(`Без ответа: ${open}. Завершить экзамен?`))) return;
    }
    finish();
  }

  function finish() {
    stopTimer();
    stopSpeech();
    const right = list.filter((id, i) => picked[i] === byId[id].a).length;
    let h = '';
    if (mode === 'exam') {
      record(list.map((id, i) => [id, picked[i] === byId[id].a]));
      const s = readState();
      s.x[String(Date.now())] = { s: right, n: list.length, land };
      writeState(ProgressModel.lid(s));
      const citizen = right >= PASS_CITIZEN, course = right >= PASS_COURSE;
      h += `<div class="ld-result-ico ${course ? 'is-ok' : 'is-bad'}" aria-hidden="true">${course ? '✓' : '!'}</div>`;
      h += `<h2 class="ld-result-title" tabindex="-1">${right} из ${list.length}</h2>`;
      h += `<p class="ld-pass ${citizen ? 'is-ok' : 'is-bad'}">${citizen ? 'Сдано для гражданства (нужно 17)' : 'Для гражданства не хватает (нужно 17)'}</p>`;
      h += `<p class="ld-pass ${course ? 'is-ok' : 'is-bad'}">${course ? 'Сдано для курса интеграции (нужно 15)' : 'Для курса интеграции не хватает (нужно 15)'}</p>`;
    } else {
      h += `<div class="ld-result-ico is-ok" aria-hidden="true">✓</div>`;
      h += `<h2 class="ld-result-title" tabindex="-1">${right} из ${list.length}</h2>`;
      h += '<p class="ld-pass">верных ответов</p>';
    }
    const wrong = list.map((id, i) => [byId[id], picked[i]]).filter(([q, p]) => p !== q.a);
    if (wrong.length) {
      h += '<h3 class="ld-h3">Ошибки</h3><ol class="ld-wrong">';
      wrong.forEach(([q, p]) => {
        const right2 = q.pics ? `Bild ${q.a + 1}` : q.o[q.a];
        const tr = q.t && q.t.o ? q.t.o[q.a] : '';
        h += `<li><p class="ld-w-q" lang="de" dir="ltr">${esc(q.q)}</p>` +
          (showTr && q.t && q.t.q ? `<p class="ld-w-tr" dir="auto">${esc(q.t.q)}</p>` : '') +
          `<p class="ld-w-a"><b>✓</b> <span lang="de" dir="ltr">${esc(right2)}</span>${tr && showTr ? ` <span class="ld-w-tr" dir="auto">— ${esc(tr)}</span>` : ''}</p>` +
          (p === null ? '<p class="ld-w-none">без ответа</p>' : '') + '</li>';
      });
      h += '</ol>';
    }
    h += '<div class="ld-result-actions">';
    if (wrong.length && mode === 'practice') h += '<button type="button" class="btn btn-primary" data-mode="miss">Повторить ошибки</button>';
    if (mode === 'exam') h += '<button type="button" class="btn btn-primary" data-mode="exam">Ещё один экзамен</button>';
    h += '<button type="button" class="btn btn-ghost" data-act="hub">К разделу</button></div>';
    $('ldResult').innerHTML = h;
    mode = null;
    show('ldResult');
    countUp($('ldResult').querySelector('.ld-result-title'), right);
    try { $('ldResult').querySelector('.ld-result-title').focus({ preventScroll: true }); } catch (e) {}
  }

  // «0 из 33» → «24 из 33» за ~0,7 с; без анимации — сразу итог
  function countUp(el, to) {
    if (!el || calm() || to < 2) return;
    const text = el.textContent, t0 = performance.now(), dur = 700;
    const step = now => {
      const k = Math.min(1, (now - t0) / dur);
      el.textContent = text.replace(/^\d+/, String(Math.round(to * (1 - Math.pow(1 - k, 3)))));
      if (k < 1) requestAnimationFrame(step); else el.textContent = text;
    };
    requestAnimationFrame(step);
  }

  /* ── таймер экзамена ── */
  function startTimer() {
    stopTimer();
    $('ldTimer').hidden = false;
    const tick = () => {
      const left = Math.max(0, deadline - Date.now());
      const m = Math.floor(left / 60000), s = Math.floor(left % 60000 / 1000);
      $('ldTimer').textContent = `${m}:${String(s).padStart(2, '0')}`;
      $('ldTimer').classList.toggle('is-low', left < 5 * 60000);
      if (!left) { finish(); }
    };
    tick();
    timer = setInterval(tick, 1000);
  }
  function stopTimer() {
    if (timer) clearInterval(timer);
    timer = null;
    $('ldTimer').hidden = true;
  }

  function haptic(kind) {
    try {
      const h = window.Telegram && Telegram.WebApp && Telegram.WebApp.HapticFeedback;
      if (!h) return;
      if (kind) h.notificationOccurred(kind); else h.selectionChanged();
    } catch (e) {}
  }

  function exit() {
    if (mode === 'exam' && !window.confirm(t('Прервать экзамен? Результат не сохранится.'))) return;
    // в тренировке ответы записаны сразу — просто выходим
    renderHub();
  }

  function paintTrBtn() {
    const b = $('ldTrBtn');
    b.setAttribute('aria-pressed', showTr ? 'true' : 'false');
    b.classList.toggle('on', showTr);
  }

  /* ── запуск ── */
  function fillLands() {
    const sel = $('ldLand');
    sel.innerHTML = '<option value="" disabled>Выберите землю</option>' +
      index.lands.map(l => `<option value="${l.id}" lang="de">${esc(l.name)}</option>`).join('');
    sel.value = land || '';
    if (!land || sel.value !== land) { land = null; sel.selectedIndex = 0; }
  }

  function credits() {
    const ul = $('ldCredits');
    ul.innerHTML = Object.entries(index.credits || {}).map(([, c]) =>
      `<li><a href="${esc(c.source)}" target="_blank" rel="noopener" lang="en" dir="ltr">${esc(c.title)}</a> · ${esc(c.license)}</li>`).join('');
  }

  function load() {
    status(t('Загружаем вопросы…'));
    $('ldRetry').hidden = true;
    Promise.all(['data/lid/index.json', 'data/lid/questions.json'].map(u =>
      fetch(u).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })))
      .then(([ix, qs]) => {
        index = ix;
        items = qs.items || [];
        if (typeof Voice !== 'undefined') Voice.use('lid/questions');
        byId = Object.fromEntries(items.map(q => [q.id, q]));
        land = getLand();
        fillLands();
        credits();
        status('');
        if (!land) status(t('Выберите свою федеральную землю — от неё зависят 3 вопроса теста.'));
        renderHub();
      })
      .catch(() => {
        status(t('Не удалось загрузить вопросы. Проверьте интернет и попробуйте ещё раз.'));
        $('ldRetry').hidden = false;
      });
  }

  function init() {
    document.title = t(document.title);
    try { showTr = localStorage.getItem(TR_KEY) !== '0'; } catch (e) {}
    paintTrBtn();
    document.addEventListener('click', e => {
      const m = e.target.closest('[data-mode]');
      if (m && !m.disabled) { start(m.dataset.mode); return; }
      const o = e.target.closest('[data-opt]');
      if (o && !o.disabled) { choose(Number(o.dataset.opt)); return; }
      const sayBtn = e.target.closest('[data-say]');
      if (sayBtn) { say(sayBtn, byId[list[pos]].q); return; }
      if (e.target.closest('[data-act="hub"]')) renderHub();
    });
    $('ldNext').addEventListener('click', next);
    $('ldPrev').addEventListener('click', () => { if (pos > 0) { pos--; renderQuestion(); } });
    $('ldExit').addEventListener('click', exit);
    $('ldRetry').addEventListener('click', load);
    $('ldTrBtn').addEventListener('click', () => {
      showTr = !showTr;
      try { localStorage.setItem(TR_KEY, showTr ? '1' : '0'); } catch (e) {}
      paintTrBtn();
      if (mode) renderQuestion();
    });
    $('ldLand').addEventListener('change', e => {
      setLand(e.target.value);
      status('');
      renderHub();
      if (!calm()) { const c = $('ldLandCoat'); c.classList.remove('is-pop'); void c.offsetWidth; c.classList.add('is-pop'); }
    });
    // прогресс пришёл из облака — обновить раздел, если не идёт сессия
    window.addEventListener('dm:progress-import', () => { if (index && !mode && !$('ldHub').hidden) renderHub(); });
    load();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
