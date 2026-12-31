/* ═══════════════════════════════════════════════
   js/grammar.js — раздел «Грамматика» (grammar.html)

   Тренажёр фраз. Тема — шесть шагов: фраза и подсказка → повтори вслух →
   карусель → мультик → не перепутай → сам. «Разминка» — 12 фраз из
   пройденных тем. Правила без экрана (порядок слов, выбор фраз, прогресс) —
   js/grammar-model.js, мультики — js/grammar-toon.js, тексты —
   tools/grammar/topics → data/grammar.

   Экраны в адресе: #t=<тема>, #warm. «Назад» в браузере и в Telegram
   поднимает к списку. Шаг внутри темы в историю не пишется, место хранит
   dm_grammar.
   ═══════════════════════════════════════════════ */
(function () {
  'use strict';

  const M = GrammarModel;
  const $ = id => document.getElementById(id);
  const t = s => (window.I18N ? I18N.t(s) : s);
  const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const de = html => `<span lang="de" dir="ltr">${html}</span>`;
  const STEP_NAMES = ['Фраза', 'Повторите вслух', 'Карусель', 'Мультик', 'Не перепутай', 'Теперь сами'];
  const SPEAKER = $('gmSpeaker').innerHTML;
  const XP_TOPIC = 10, XP_WARM = 10;

  let index = null, group = '', run = null, toon = null, hubScroll = 0, last = null;
  const topics = {};      // загруженные темы

  const done = id => !!(M.read().t[id] || {}).d;
  const can = id => !window.Access || Access.can('grammar:' + id);
  const allowed = id => !window.Access || Access.allow('grammar:' + id, route);

  function load(id) {
    if (!topics[id]) {
      topics[id] = fetch(`data/grammar/${id}.json`).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .catch(e => { delete topics[id]; throw e; });
    }
    return topics[id];
  }

  /* ── звук ── */
  let active = null;
  function stopSpeech() {
    if (active) active.classList.remove('is-on');
    active = null;
    if (typeof TTS !== 'undefined') TTS.stop();
  }
  function speak(text, btn) {
    const again = btn && btn === active;
    stopSpeech();
    if (again || typeof TTS === 'undefined') return;
    active = btn || null;
    if (btn) btn.classList.add('is-on');
    const opts = { onEnd() { if (btn && active === btn) { active = null; btn.classList.remove('is-on'); } } };
    const clip = TTS.clips(text)[0];
    if (clip) TTS.playClip(clip.url, Object.assign({ gain: clip.gain }, opts)); else TTS.speak(text, opts);
  }
  const say = text => `<button type="button" class="gm-say" data-speech="${esc(text)}" title="Послушать" aria-label="Послушать">${SPEAKER}</button>`;

  /* ── фраза с подсветкой: глагол и всё, что решает узор ── */
  function rich(x) {
    if (x.k === 'f') return de(`${esc(x.a)}<b>${esc(x.o[0])}</b>${esc(x.z)}`);
    if (x.k === 'c') return de(`${esc(x.art)} ${x.w.map((w, i) => esc(w) + (x.cut.includes(i) ? '<i>|</i>' : '')).join('')}`);
    if (x.k !== 'b') return de(esc(x.de));
    const parts = x.c.map(([w, r], i) => {
      const s = esc(i || x.pre ? w : M.cap(w));
      return /[ve]/.test(r) ? `<b>${s}</b>` : s;
    });
    return de((x.pre ? esc(x.pre) + ' ' : '') + parts.join(' ') + x.end);
  }

  // Слова перевода, которых не было в прошлой фразе: меняется один кусок
  function marked(x, prev) {
    if (!prev || !prev.ru) return esc(x.ru);
    const old = new Set(prev.ru.toLowerCase().split(/[\s,.?!]+/));
    return x.ru.split(' ').map(w => (old.has(w.toLowerCase().replace(/[,.?!]/g, '')) ? esc(w) : `<mark>${esc(w)}</mark>`)).join(' ');
  }

  /* ── список тем ── */
  function show(id) {
    ['gmHub', 'gmRun'].forEach(x => { $(x).hidden = x !== id; });
    const hub = id === 'gmHub', back = $('gmBack');
    back.setAttribute('href', hub ? 'index.html' : '#');
    back.textContent = t(hub ? '← Главная' : '← Все темы');
    $('gmHead').hidden = !hub;
    // упражнение — на весь экран, без нижней панели (css/base.css)
    document.body.classList.toggle('ld-focus', !hub);
    tgBack();
  }

  function renderHub() {
    const prog = M.read(), ready = index.items.filter(i => (prog.t[i.id] || {}).d);
    const next = index.items.find(i => !(prog.t[i.id] || {}).d && can(i.id));
    if (!group) group = (next || index.items[0]).g;
    $('gmMain').innerHTML = ready.length
      ? `<a class="gm-warm" href="#warm"><b>Разминка, 3 минуты</b><span>12 фраз из пройденных тем</span></a>`
      : `<a class="gm-warm" href="#t=${next ? next.id : index.items[0].id}"><b>Начать первую тему</b><span>5–7 минут. Потом здесь появится разминка</span></a>`;
    $('gmCount').textContent = `Пройдено тем: ${ready.length} из ${index.items.length}`;
    $('gmGroups').innerHTML = index.groups.map(g => `<button type="button" class="gm-tab" data-group="${g.id}" aria-pressed="${g.id === group}">${esc(g.title)}</button>`).join('');
    $('gmList').innerHTML = index.items.filter(i => i.g === group).map(i => {
      const p = prog.t[i.id] || {}, state = p.d ? '<span class="gm-state is-done">✓ Пройдена</span>'
        : p.s ? `<span class="gm-state">Шаг ${p.s + 1} из ${M.STEPS}</span>` : '<span class="gm-state">Начать</span>';
      return `<li><a class="gm-card" href="#t=${i.id}"><b>${esc(i.title)}</b>${de(esc(i.de))}${state}</a></li>`;
    }).join('');
    show('gmHub');
  }

  /* ── занятие ──
     run = { kind, topic, step, queue: [{ x, topic, ret }], pos, prev, used, bad, wrongs, right, total, … }
     У разминки шаг один — та же очередь фраз. */
  const PART = [null, null, 'carousel', null, 'mix', 'solo'];

  // Кому принадлежит узор: «a1-verb2:zeit» из прошлой темы — той теме
  const patKey = item => (item.x.p.includes(':') ? item.x.p : item.topic.id + ':' + item.x.p);

  function startTopic(topic) {
    const p = M.read().t[topic.id] || {};
    run = { kind: 'topic', topic, step: p.d ? 0 : Math.min(p.s || 0, M.STEPS - 1), max: p.d ? M.STEPS : p.s || 0, used: new Set(), bad: new Set(), right: 0, total: 0 };
    topic.repeat.forEach(x => run.used.add(x.de));
    enter(run.step);
  }

  function enter(step) {
    run.step = step;
    Object.assign(run, { pos: 0, prev: null, wrongs: 0, watching: false });
    run.queue = PART[step] ? run.topic[PART[step]].map(x => ({ x, topic: run.topic })) : [];
    fresh();
    render(true);
  }
  function fresh() {
    const item = run.queue[run.pos];
    Object.assign(run, { picked: [], cuts: [], said: false, verdict: null, choice: null, chips: null });
    if (!item) return;
    run.used.add(item.x.de);
    if (item.x.k === 'b') {
      const words = [...item.x.c.map(c => c[0]), ...(item.x.x || [])], own = words.join('|');
      do run.chips = shuffle(words); while (words.length > 2 && run.chips.join('|') === own);
    }
    if (item.x.k === 'f' || item.x.k === 'm') {
      // артикли — всегда в одном порядке, иначе глаз ищет их каждый раз
      const o = item.x.o.slice(), low = s => s.toLowerCase();
      const ORDER = ['der', 'den', 'die', 'das', 'ein', 'einen', 'eine', 'kein', 'keinen', 'keine', 'mein', 'meinen', 'meine'];
      run.options = o.every(s => ORDER.includes(low(s))) ? o.sort((a, b) => ORDER.indexOf(low(a)) - ORDER.indexOf(low(b))) : shuffle(o);
    }
  }
  function shuffle(a) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  function savePattern(key, good, always) {
    const prog = M.read();
    if (!prog.p[key] && !always) return;     // узор ещё не пройден — запишется в конце темы
    prog.p[key] = M.answer(prog.p[key], good, Date.now());
    M.write(prog);
  }

  // Ответ на фразу: verdict = own | good | loose | wrong
  function answered(verdict) {
    const item = run.queue[run.pos], good = verdict !== 'wrong', key = patKey(item);
    run.verdict = verdict;
    if (!item.ret) { run.total++; if (good) run.right++; }
    if (good) run.wrongs = 0;
    else {
      run.wrongs++;
      run.bad.add(key);
      bringBack(item);
    }
    if (run.kind === 'warm') savePattern(key, good, true);
    else if (item.x.p.includes(':')) savePattern(key, good, false);
    speak(item.x.de);
    render();
    const next = $('gmNext');
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }

  // Через 2–3 фразы — тот же узор, другие слова
  function bringBack(item) {
    const pat = item.x.p.split(':').pop(), from = item.x.p.includes(':') ? null : item.topic;
    const x = from && M.another(from, pat, run.used);
    if (!x) return;
    run.used.add(x.de);
    const left = run.queue.length - run.pos - 1;
    run.queue.splice(run.pos + 1 + Math.min(M.RETURN_AFTER - 1, left), 0, { x, topic: from, ret: true });
    // в разминке всегда 12 фраз: возврат занимает место последней новой
    if (run.kind === 'warm' && run.queue.length > M.WARM) {
      for (let i = run.queue.length - 1; i > run.pos; i--) if (!run.queue[i].ret) { run.queue.splice(i, 1); break; }
    }
  }

  function next() {
    stopSpeech();
    run.prev = run.queue[run.pos].x;
    if (++run.pos < run.queue.length) { fresh(); render(true); } else finishStep();
  }

  function finishStep() {
    stopSpeech();
    if (run.kind === 'warm') return renderEnd();
    const prog = M.read(), id = run.topic.id, was = prog.t[id] || {};
    run.max = Math.max(run.max, run.step + 1);
    prog.t[id] = { s: Math.max(was.s || 0, run.step + 1), d: was.d || 0 };
    if (run.step + 1 < M.STEPS) { M.write(prog); enter(run.step + 1); return; }
    const now = Date.now();
    prog.t[id].d = was.d || now;
    for (const pat of Object.keys(run.topic.why)) if (!pat.includes(':')) {
      const key = id + ':' + pat;
      // повторное прохождение темы срок не двигает: ступени растут от разминок
      if (!prog.p[key] || run.bad.has(key)) prog.p[key] = M.answer(prog.p[key], !run.bad.has(key), now);
    }
    M.write(prog);
    renderEnd();
  }

  /* ── экран занятия ── */
  function stepBar() {
    if (run.kind === 'warm') return '';
    return `<nav class="gm-steps" aria-label="Шаги темы">${STEP_NAMES.map((name, i) =>
      `<button type="button" data-step="${i}" aria-label="${name}" title="${name}"${i === run.step ? ' aria-current="step"' : ''}${i > run.max ? ' disabled' : ''}><i class="${i < run.max ? 'on' : ''}"></i></button>`).join('')}</nav>`;
  }

  function details() {
    const tp = (run.queue[run.pos] || {}).topic || run.topic;
    return `<details class="gm-more"><summary>Подробнее</summary><div>
      <p class="gm-term">${esc(tp.term)}</p>${tp.more.map(m => `<p>${esc(m)}</p>`).join('')}
      <div class="gm-scroll"><table>${tp.table.map((r, i) => `<tr>${r.map(c => (i ? `<td>${esc(c)}</td>` : `<th scope="col">${esc(c)}</th>`)).join('')}</tr>`).join('')}</table></div></div></details>`;
  }

  const lessons = tp => `<div class="gm-links"><span>Уроки по теме:</span>${tp.lessons.map(l => {
    const [lv, n] = l.id.split('-');
    return `<a href="lessons/${lv}/lesson-${n}/index.html"><b>${lv.toUpperCase()}·${n}</b> ${de(esc(l.t))}</a>`;
  }).join('')}</div>`;

  function render(moved) {
    if (toon) { toon.stop(); toon = null; }
    const title = run.kind === 'warm' ? 'Разминка' : run.topic.title, count = run.queue.length;
    let body;
    if (run.watching) body = '<div id="gmToon"></div><button type="button" class="btn btn-primary gm-go" id="gmWatched">Вернуться к фразам</button>';
    else if (run.kind === 'topic' && run.step === 0) body = viewRule();
    else if (run.kind === 'topic' && run.step === 1) body = viewRepeat();
    else if (run.kind === 'topic' && run.step === 3) body = '<div id="gmToon"></div><button type="button" class="btn btn-primary gm-go" data-go>Дальше</button>';
    else body = viewTask();
    // «Подробнее», открытое человеком, при ответе не захлопывается
    const wasOpen = !moved && $('gmRun').querySelector('.gm-more[open]');
    $('gmRun').innerHTML = `<p class="gm-topic">${esc(title)}</p>${stepBar()}
      <div class="gm-step"><h2 tabindex="-1">${run.watching ? 'Мультик' : run.kind === 'warm' ? 'Скажите или соберите' : STEP_NAMES[run.step]}</h2>${count && !run.watching ? `<span>${run.pos + 1} из ${count}</span>` : ''}</div>
      <div class="gm-body">${body}</div>${details()}`;
    if (wasOpen) $('gmRun').querySelector('.gm-more').open = true;
    show('gmRun');
    if ($('gmToon')) {
      const tp = run.watching ? run.queue[run.pos].topic : run.topic;
      toon = GrammarToon.mount($('gmToon'), tp.toon, { say: speak, t });
    }
    if (moved) {
      scrollTo({ top: 0, behavior: 'instant' });
      $('gmRun').querySelector('h2').focus({ preventScroll: true });
    }
  }

  function viewRule() {
    const tp = run.topic, x = tp.repeat[0];
    return `<div class="gm-main">${say(x.de)}<p class="gm-de">${rich(x)}</p></div><p class="gm-ru">${esc(x.ru)}</p>
      <p class="gm-rule">${esc(tp.rule)}</p>${tp.note ? `<p class="gm-note">${esc(tp.note)}</p>` : ''}
      <button type="button" class="btn btn-primary gm-go" data-go>Дальше</button>${lessons(tp)}`;
  }

  function viewRepeat() {
    const x = run.topic.repeat[run.pos];
    return `<p class="gm-hint">Послушайте и повторите вслух.</p>
      <div class="gm-main">${say(x.de)}<p class="gm-de">${rich(x)}</p></div><p class="gm-ru">${esc(x.ru)}</p>
      <p class="gm-note">${run.pos + 1} из ${run.topic.repeat.length}</p>
      <button type="button" class="btn btn-primary gm-go" id="gmSaid">Сказано, дальше</button>`;
  }

  function viewTask() {
    const { x, ret } = run.queue[run.pos], over = !!run.verdict, carousel = run.kind === 'topic' && run.step === 2;
    let ask = '', work = '';
    if (x.k === 'm') {
      ask = `<div class="gm-main">${say(x.de)}<p class="gm-de">${rich(x)}</p></div><p class="gm-prompt">${esc(x.q)}</p>`;
      work = `<div class="gm-options is-wide">${run.options.map((o, i) => option(esc(o), o === x.o[0], i, over)).join('')}</div>`;
    } else if (x.k === 'c') {
      ask = `<p class="gm-prompt">${esc(x.ru)}</p><p class="gm-hint">${over ? '' : 'Разрежьте слово на вагоны: нажмите на ножницы между ними.'}</p>`;
      work = over ? '' : `<div class="gm-cut" lang="de" dir="ltr">${x.w.map((w, i) => `<span>${esc(w)}</span>${i < x.w.length - 1
        ? `<button type="button" data-cut="${i}" aria-pressed="${run.cuts.includes(i)}" aria-label="Разрезать">✂</button>` : ''}`).join('')}</div>
        <button type="button" class="btn btn-primary gm-go" id="gmCheck"${run.cuts.length ? '' : ' disabled'}>Проверить</button>`;
    } else {
      ask = `${carousel && run.prev ? `<p class="gm-prev"><span>Было:</span> ${de(esc(run.prev.de))}</p>` : ''}<p class="gm-prompt">${carousel && !ret ? marked(x, run.prev) : esc(x.ru)}</p>`;
      if (x.k === 'b' && !over && !run.said) {
        const left = run.chips.map((w, i) => (run.picked.includes(i) ? `<button type="button" class="gm-chip is-gone" disabled>${esc(w)}</button>` : `<button type="button" class="gm-chip" data-chip="${i}">${esc(w)}</button>`)).join('');
        work = `<div class="gm-line" lang="de" dir="ltr">${x.pre ? `<span class="gm-pre">${esc(x.pre)}</span>` : ''}${run.picked.map((i, n) => `<button type="button" class="gm-chip is-in" data-unchip="${n}">${esc(run.chips[i])}</button>`).join('')}<span class="gm-end">${x.end}</span></div>
          <div class="gm-bank" lang="de" dir="ltr">${left}</div>`;
      } else if (x.k === 'f' && !run.said) {
        work = `${over ? '' : `<p class="gm-de gm-gap">${de(`${esc(x.a)}<u>…</u>${esc(x.z)}`)}</p>`}
          <div class="gm-options" lang="de" dir="ltr">${run.options.map((o, i) => option(esc(o), o === x.o[0], i, over)).join('')}</div>`;
      }
      if (!over && !run.said) work += '<button type="button" class="btn btn-ghost gm-go" id="gmAloud">Сказать вслух и проверить</button>';
    }
    let res = '';
    if (run.said && !over) {
      res = `<div class="gm-main">${say(x.de)}<p class="gm-de">${rich(x)}</p></div><p class="gm-hint">У вас получилось так же?</p>
        <div class="gm-two"><button type="button" class="btn btn-primary" id="gmYes">Да, так же</button><button type="button" class="btn btn-ghost" id="gmNo">Не совсем</button></div>`;
    } else if (over) res = viewVerdict(x);
    return `${ret ? '<p class="gm-hint">Ещё раз тот же узор, другие слова.</p>' : ''}${ask}${work}<div class="gm-result" role="status">${res}</div>`;
  }

  function option(html, right, i, over) {
    const mark = !over ? '' : right ? ' is-right' : i === run.choice ? ' is-wrong' : '';
    return `<button type="button" class="gm-option${mark}" data-option="${i}"${over ? ' disabled' : ''}>${html}</button>`;
  }

  const VERDICT = { own: 'Верно!', good: 'Тоже верно! А по узору так:', loose: 'Вас поймут. Но обычно говорят так:', wrong: 'Правильно так:' };
  function viewVerdict(x) {
    const wrong = run.verdict === 'wrong', { topic } = run.queue[run.pos];
    const tired = wrong && run.wrongs >= 3;
    return `<p class="gm-verdict ${wrong ? 'is-wrong' : 'is-right'}">${VERDICT[run.verdict]}</p>
      <div class="gm-main">${say(x.de)}<p class="gm-de">${rich(x)}</p></div>
      ${x.k === 'c' ? `<p class="gm-ru">${de(esc(x.parts))}</p>` : ''}
      ${wrong ? `<p class="gm-why">${esc(topic.why[x.p])}</p>` : ''}
      ${tired ? '<button type="button" class="btn btn-ghost gm-go" id="gmWatch">Посмотреть мультик, 15 секунд</button>' : ''}
      <button type="button" class="btn btn-primary gm-go" id="gmNext">Дальше</button>`;
  }

  function xp(n, event) {
    if (typeof Progress === 'undefined') return 0;
    const before = Progress.getXP();
    Progress.addXP(n, event);
    return Progress.getXP() - before;
  }

  function renderEnd() {
    const warm = run.kind === 'warm', got = warm ? xp(XP_WARM, 'grammar-warm:' + Review.today()) : xp(XP_TOPIC, 'grammar:' + run.topic.id);
    const at = warm ? -1 : index.items.findIndex(i => i.id === run.topic.id), after = warm ? null : index.items.slice(at + 1).find(i => !done(i.id));
    $('gmRun').innerHTML = `<div class="gm-final"><h2 tabindex="-1">${warm ? 'Разминка готова' : 'Тема пройдена'}</h2>
      <p>${`С первого раза: ${run.right} из ${run.total}`}</p>${got ? `<p class="gm-xp" dir="ltr">+${got} XP</p>` : ''}
      <p class="gm-note">${run.bad.size ? 'Где были ошибки, узор вернётся завтра с новыми словами.' : 'Узоры вернутся в разминке с новыми словами.'}</p>
      ${after ? `<a class="btn btn-primary gm-go" href="#t=${after.id}">${'Следующая тема'}</a>` : ''}
      ${warm ? '<button type="button" class="btn btn-primary gm-go" id="gmAgain">Ещё разминка</button>' : `<a class="btn ${after ? 'btn-ghost' : 'btn-primary'} gm-go" href="#warm">Разминка, 3 минуты</a>`}
      <a class="btn btn-ghost gm-go" href="#">Все темы</a>${warm ? '' : lessons(run.topic)}</div>`;
    show('gmRun');
    scrollTo({ top: 0, behavior: 'instant' });
    $('gmRun').querySelector('h2').focus({ preventScroll: true });
  }

  /* ── экран по адресу ── */
  let shownHash = null, asked = 0;
  function status(text, retry) { $('gmStatus').textContent = text; $('gmStatus').hidden = !text; $('gmRetry').hidden = !retry; }
  const LOADING = 'Загружаем фразы…', FAILED = 'Не удалось загрузить. Проверьте интернет и попробуйте ещё раз.';

  function route() {
    if (!index) return;
    const hash = shownHash = location.hash, ask = ++asked;
    stopSpeech();
    if (toon) { toon.stop(); toon = null; }
    if (!$('gmHub').hidden) hubScroll = scrollY;
    status('');
    const item = index.items.find(i => '#t=' + i.id === hash);
    const ids = item ? [item.id] : hash === '#warm' ? index.items.filter(i => done(i.id) && can(i.id)).map(i => i.id) : [];
    // прямая ссылка на закрытую тему: список, поверх — оплата
    if (!ids.length || (item && !allowed(item.id))) return home();
    status(t(LOADING));
    Promise.all(ids.map(load)).then(list => {
      if (ask !== asked) return;
      status('');
      Voice.use(ids.map(id => ({ name: 'grammar/' + id, cast: false })));
      if (item) { last = item.id; group = item.g; startTopic(list[0]); } else startWarmup(list);
    }).catch(e => {
      if (ask !== asked) return;
      console.warn('[Grammar]', e);
      home();
      status(t(FAILED), true);
    });
  }
  function home() {
    run = null;
    renderHub();
    scrollTo({ top: hubScroll, behavior: 'instant' });
    if (last) document.querySelector(`.gm-card[href="#t=${last}"]`)?.focus({ preventScroll: true });
    last = null;
  }
  function startWarmup(list) {
    const by = Object.fromEntries(list.map(tp => [tp.id, tp]));
    const queue = M.warmup(list, M.read(), Review.today()).map(o => ({ x: o.x, topic: by[o.topic] }));
    run = { kind: 'warm', queue, pos: 0, prev: null, used: new Set(queue.map(q => q.x.de)), bad: new Set(), wrongs: 0, right: 0, total: 0 };
    fresh();
    render(true);
  }

  // Вглубь — запись в историю, наверх — назад по ней
  function open(hash) {
    try {
      if (hash) history.pushState({ gm: 1 }, '', location.pathname + location.search + hash);
      else if (history.state && history.state.gm) { history.back(); return; }
      else history.replaceState(null, '', location.pathname + location.search);
    } catch (e) { location.hash = hash; return; }
    route();
  }
  function up() { if (location.hash && !$('gmRun').hidden) open(''); else location.href = 'index.html'; }

  let tgBound = false;
  function tgBack() {
    const w = window.Telegram && window.Telegram.WebApp;
    if (!w || !w.initData || !w.BackButton || !w.isVersionAtLeast || !w.isVersionAtLeast('6.1')) return;
    if (!tgBound) { w.BackButton.onClick(up); tgBound = true; }
    w.BackButton.show();
  }

  function pick() {
    const { x } = run.queue[run.pos];
    if (run.picked.length === x.c.length) answered(M.judge(x, run.picked.map(i => run.chips[i])));
    else render();
  }

  document.addEventListener('click', e => {
    const at = sel => e.target.closest(sel);
    let b;
    if ((b = at('.gm-say'))) return speak(b.dataset.speech, b);
    if ((b = at('[data-group]'))) { group = b.dataset.group; renderHub(); document.querySelector(`[data-group="${group}"]`).focus({ preventScroll: true }); return; }
    if ((b = at('a[href^="#"]'))) {
      e.preventDefault();
      const to = b.getAttribute('href').slice(1);
      if (!to) return open('');
      // из темы в тему и в разминку — вместо, чтобы «Назад» вёл к списку
      if (run) { try { history.replaceState(history.state, '', location.pathname + location.search + '#' + to); } catch (err) { /* старый WebView */ } return route(); }
      return open('#' + to);
    }
    if (!run) return;
    if ((b = at('[data-step]'))) { stopSpeech(); enter(Number(b.dataset.step)); }
    else if (at('[data-go]')) finishStep();
    else if (at('#gmSaid')) { stopSpeech(); if (++run.pos < run.topic.repeat.length) render(true); else finishStep(); }
    else if (at('#gmNext')) next();
    else if (at('#gmAgain')) route();
    else if (at('#gmWatch')) { stopSpeech(); run.watching = true; run.wrongs = 0; render(true); }
    else if (at('#gmWatched')) { stopSpeech(); run.watching = false; next(); }
    else if (run.verdict || !run.queue[run.pos]) return;
    else if ((b = at('[data-chip]'))) {
      run.picked.push(Number(b.dataset.chip));
      pick();
      if (!run.verdict) document.querySelector('.gm-bank [data-chip]')?.focus({ preventScroll: true });
    } else if ((b = at('[data-unchip]'))) { run.picked.splice(Number(b.dataset.unchip), 1); render(); }
    else if ((b = at('[data-option]'))) { run.choice = Number(b.dataset.option); answered(run.options[run.choice] === run.queue[run.pos].x.o[0] ? 'own' : 'wrong'); }
    else if ((b = at('[data-cut]'))) {
      const i = Number(b.dataset.cut);
      run.cuts = run.cuts.includes(i) ? run.cuts.filter(c => c !== i) : [...run.cuts, i];
      render();
      document.querySelector(`[data-cut="${i}"]`).focus({ preventScroll: true });
    } else if (at('#gmCheck')) answered(run.cuts.slice().sort((p, q) => p - q).join() === run.queue[run.pos].x.cut.join() ? 'own' : 'wrong');
    else if (at('#gmAloud')) { run.said = true; speak(run.queue[run.pos].x.de); render(); $('gmYes').focus({ preventScroll: true }); $('gmYes').scrollIntoView({ block: 'nearest', behavior: 'instant' }); }
    else if (at('#gmYes')) answered('own');
    else if (at('#gmNo')) answered('wrong');
  });
  const onNavigate = () => { if (location.hash !== shownHash) route(); };
  window.addEventListener('hashchange', onNavigate);
  window.addEventListener('popstate', onNavigate);
  window.addEventListener('dm:progress-import', () => { if (index && !$('gmHub').hidden) renderHub(); });
  document.addEventListener('dm:tg-ready', tgBack);

  function start() {
    status(t(LOADING));
    fetch('data/grammar/index.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(d => { index = d; route(); })
      .catch(e => { console.warn('[Grammar]', e); status(t(FAILED), true); });
  }
  $('gmRetry').addEventListener('click', () => (index ? route() : start()));
  document.title = t(document.title);
  // По-арабски раздела ещё нет: «скоро» показывает js/ar-trial.js
  if (window.I18N && I18N.lang === 'ar') document.querySelector('main').hidden = true; else start();
})();
