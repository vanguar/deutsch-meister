/* ═══════════════════════════════════════════════
   js/grammar.js — раздел «Грамматика» (grammar.html)

   Тренажёр фраз. Тема — шесть шагов: фраза и подсказка → повтори вслух →
   карусель → мультик → не перепутай → сам. «Разминка» — 12 фраз из
   пройденных тем. На экране одно главное действие, оно всегда внизу. Правила без экрана (порядок слов, выбор фраз, прогресс) —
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
  /* Немецкое внутри арабской строки — отдельным островом слева направо, вместе
     со своим дефисом и вопросительным знаком: «‑en», «ge‑», «Wo?» */
  const RTL = !!window.I18N && I18N.lang === 'ar';
  const RUN = /(?:\d+(?:[.:]\d+)?\s)?[-\u2011…]?[A-Za-zÄÖÜäöüß](?:[^\u0600-\u06ff():«»]*[A-Za-zÄÖÜäöüß])?(?:\([A-Za-zÄÖÜäöüß]+\))?[-\u2011…?!]*/g;
  const tx = s => (!RTL ? esc(s) : !/[\u0600-\u06ff]/.test(s) ? `<bdi dir="ltr">${esc(s)}</bdi>` : String(s).split(RUN).map((x, i, all) => esc(x) + (i < all.length - 1 ? `<bdi dir="ltr">${esc(s.match(RUN)[i])}</bdi>` : '')).join(''));
  const de = html => `<span lang="de" dir="ltr">${html}</span>`;
  const SPEAKER = $('gmSpeaker').innerHTML;
  const XP_TOPIC = 10, XP_WARM = 10;

  let index = null, run = null, toon = null, hubScroll = 0, last = null;
  const LEVELS = ['a1', 'a2', 'b1', 'b2'], levelOf = i => i.id.slice(0, 2);
  let level = '';         // открытая вкладка; пусто — уровень следующей темы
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
      return /[vez]/.test(r) ? `<b>${s}</b>` : s;
    });
    return de((x.pre ? esc(x.pre) + ' ' : '') + parts.join(' ') + x.end);
  }

  // Слова перевода, которых не было в прошлой фразе: меняется один кусок
  function marked(x, prev) {
    if (!prev || !prev.ru) return tx(x.ru);
    const old = new Set(prev.ru.toLowerCase().split(/[\s,.?!،؟؛]+/));
    return x.ru.split(' ').map(w => (old.has(w.toLowerCase().replace(/[,.?!،؟؛]/g, '')) ? esc(w) : `<mark>${esc(w)}</mark>`)).join(' ');
  }

  /* ── список тем: одна главная кнопка, под ней дорожка открытого уровня ── */
  function show(id) {
    ['gmHub', 'gmRun'].forEach(x => { $(x).hidden = x !== id; });
    const hub = id === 'gmHub';
    $('gmHead').hidden = !hub;
    // упражнение — на весь экран, без нижней панели (css/base.css)
    document.body.classList.toggle('ld-focus', !hub);
    tgBack();
  }

  const tiles = mark => `<span class="gm-tiles" lang="de" dir="ltr">${mark.replace(/,/g, '').split(' ').map(w => `<i>${esc(w)}</i>`).join('')}</span>`;

  function renderHub() {
    const prog = M.read(), today = Review.today(), st = i => prog.t[i.id] || {};
    const ready = index.items.filter(i => st(i).d), next = index.items.find(i => !st(i).d && can(i.id));
    const due = Object.keys(prog.p).some(k => prog.p[k].d <= today && ready.some(i => i.id === k.split(':')[0]));
    const topicCard = (i, main) => `<a class="${main ? 'gm-hero' : 'gm-second'}" href="#t=${i.id}">
      <small>${st(i).s ? 'Вы остановились здесь' : ready.length ? 'Следующая тема' : 'Начните отсюда'}</small><b>${tx(i.title)}</b>${main ? tiles(i.mark) : ''}
      <span class="gm-act">${st(i).s ? 'Продолжить' : 'Начать'}</span></a>`;
    const warmCard = main => `<a class="${main ? 'gm-hero' : 'gm-second'}" href="#warm">
      <small>${main ? 'Пора повторить' : 'Когда есть 3 минуты'}</small><b>Разминка</b>${main ? '<em>12 фраз из пройденных тем</em>' : ''}
      <span class="gm-act">${'Повторить фразы'}</span></a>`;
    const warmFirst = ready.length && (due || !next);
    $('gmMain').innerHTML = (warmFirst ? warmCard(true) : topicCard(next, true))
      + (warmFirst ? (next ? topicCard(next) : '') : ready.length ? warmCard() : '');
    if (!level) level = next ? levelOf(next) : LEVELS[0];
    renderLevel();
    show('gmHub');
  }

  /* Темы одного уровня: A1–B2 — вкладки в ряд, как в курсе */
  function renderLevel() {
    const prog = M.read(), st = i => prog.t[i.id] || {};
    const next = index.items.find(i => !st(i).d && can(i.id));
    const list = index.items.filter(i => levelOf(i) === level), ready = list.filter(i => st(i).d).length;
    const after = LEVELS[LEVELS.indexOf(level) + 1];
    document.querySelectorAll('[data-level]').forEach(b => {
      b.classList.toggle('on', b.dataset.level === level);
      b.setAttribute('aria-pressed', b.dataset.level === level ? 'true' : 'false');
    });
    $('gmCount').innerHTML = list.length ? `<span>${`Пройдено тем: ${ready} из ${list.length}`}</span><i><i style="width:${100 * ready / list.length}%"></i></i>`
      : '<span>Темы этого уровня готовятся.</span>';
    $('gmList').innerHTML = list.map((i, n) => {
      const p = st(i), now = i === next;
      return `<li class="${p.d ? 'is-done' : now ? 'is-now' : ''}${n === list.length - 1 ? ' is-end' : ''}"><a class="gm-card" href="#t=${i.id}"${now ? ' aria-current="step"' : ''}>
        <span class="gm-num" aria-hidden="true">${p.d ? '✓' : n + 1}</span>
        <span class="gm-name"><b>${tx(i.title)}</b>${de(esc(i.mark))}</span>
        <span class="gm-state">${p.d ? 'Пройдена' : now ? (p.s ? 'Продолжить' : 'Начать') : '<span aria-hidden="true">›</span>'}</span></a></li>`;
    }).join('');
    // конец списка — не тупик: дальше следующий уровень, если в нём есть темы
    $('gmAfter').innerHTML = after && index.items.some(i => levelOf(i) === after)
      ? `<button type="button" class="gm-after" data-level-go="${after}"><span>Перейти к уровню</span> <b>${after.toUpperCase()}</b></button>` : '';
  }
  function pickLevel(to, up) {
    level = to;
    renderLevel();
    if (!up) return;
    $('gmLevels').scrollIntoView({ block: 'start', behavior: 'instant' });
    document.querySelector(`[data-level="${to}"]`).focus({ preventScroll: true });
  }

  /* ── занятие ──
     run = { kind, topic, step, queue: [{ x, topic, ret }], pos, prev, used, bad, wrongs, right, total, … }
     У разминки шаг один — та же очередь фраз. */
  const PART = [null, null, 'carousel', null, 'mix', 'solo'];

  // Кому принадлежит узор: «a1-verb2:zeit» из прошлой темы — той теме
  const patKey = item => (item.x.p.includes(':') ? item.x.p : item.topic.id + ':' + item.x.p);

  function startTopic(topic) {
    const p = M.read().t[topic.id] || {};
    run = { kind: 'topic', topic, step: p.d ? 0 : Math.min(p.s || 0, M.STEPS - 1), used: new Set(), bad: new Set(), carry: [], right: 0, total: 0 };
    topic.repeat.forEach(x => run.used.add(x.de));
    enter(run.step);
  }

  function enter(step) {
    run.step = step;
    Object.assign(run, { pos: 0, prev: null, wrongs: 0 });
    run.queue = PART[step] ? run.topic[PART[step]].map(x => ({ x, topic: run.topic })) : [];
    run.plan = run.queue.length;
    // ошибки из конца прошлого шага
    if (run.plan) run.carry.splice(0).forEach((item, i) => run.queue.splice(Math.min(2 + 2 * i, run.queue.length - 1), 0, item));
    fresh();
    render(true);
  }
  // Самая первая фраза человека в разделе: каждую нужную плашку подсвечиваем
  const firstEver = () => run.kind === 'topic' && run.step === 2 && !run.pos && !Object.values(M.read().t).some(t => t.d);

  function fresh() {
    const item = run.queue[run.pos];
    Object.assign(run, { picked: [], cuts: [], verdict: null, choice: null, chips: null, hint: false, guide: false });
    if (!item) return;
    run.used.add(item.x.de);
    if (item.x.k === 'b') {
      const words = [...item.x.c.map(c => c[0]), ...(item.x.x || [])], own = words.join('|');
      do run.chips = shuffle(words); while (words.length > 2 && run.chips.join('|') === own);
      run.guide = firstEver();
    }
    if (item.x.k === 'f' || item.x.k === 'm') {
      // артикли — всегда в одном порядке, иначе глаз ищет их каждый раз
      const o = item.x.o.slice(), low = s => s.toLowerCase();
      const ORDER = ['der', 'den', 'dem', 'die', 'das', 'einem', 'einer', 'meinem', 'meiner', 'ein', 'einen', 'eine', 'kein', 'keinen', 'keine', 'nicht', 'mein', 'meinen', 'meine'];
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

  // Ответ на фразу: verdict = own | good | loose | wrong. С подсказкой фраза
  // засчитана, но узор вернётся завтра, как после ошибки
  function answered(verdict) {
    const item = run.queue[run.pos], good = verdict !== 'wrong', clean = good && !run.hint, key = patKey(item);
    run.verdict = verdict;
    if (!item.ret) { run.total++; if (clean) run.right++; }
    if (!clean) run.bad.add(key);
    if (good) run.wrongs = 0;
    else {
      run.wrongs++;
      bringBack(item);
    }
    if (run.kind === 'warm') savePattern(key, clean, true);
    else if (item.x.p.includes(':')) savePattern(key, clean, false);
    speak(item.x.de);
    render();
    $('gmNext').focus({ preventScroll: true });
  }

  // Через 2–3 фразы — тот же узор, другие слова
  function bringBack(item) {
    const pat = item.x.p.split(':').pop(), from = item.x.p.includes(':') ? null : item.topic;
    const x = from && M.another(from, pat, run.used);
    if (!x) return;
    const again = { x, topic: from, ret: true }, left = run.queue.length - run.pos - 1;
    // Последняя фраза шага — всегда из плана: дошёл до «12 из 12» — шаг окончен.
    // Поэтому ошибка у самого конца возвращается в следующем шаге
    if (left > 1) run.queue.splice(run.pos + 1 + Math.min(M.RETURN_AFTER - 1, left - 1), 0, again);
    else if (run.kind === 'topic' && run.step < M.STEPS - 1) run.carry.push(again);
    else return;     // конец занятия: узор вернётся завтра
    run.used.add(x.de);
  }

  // Подсказка: собираем — светится следующая плашка, выбираем — уходит один
  // неверный вариант; и всегда — одной фразой, в чём дело
  function hint() {
    const { x } = run.queue[run.pos];
    run.hint = true;
    if (x.k === 'b') {
      const own = x.c.map(c => c[0]);
      while (run.picked.some((i, n) => run.chips[i] !== own[n])) run.picked.pop();
      run.guide = true;
    }
    render();
    document.querySelector('.is-next, [data-option]:not(:disabled), [data-cut]')?.focus({ preventScroll: true });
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
    prog.t[id] = { s: Math.max(was.s || 0, run.step + 1), d: was.d || 0 };
    if (run.step + 1 < M.STEPS) { M.write(prog); enter(run.step + 1); return; }
    const now = Date.now();
    prog.t[id].d = was.d || now;
    if (!was.d) level = '';   // список откроется там, где следующая тема
    for (const pat of Object.keys(run.topic.why)) if (!pat.includes(':')) {
      const key = id + ':' + pat;
      // повторное прохождение темы срок не двигает: ступени растут от разминок
      if (!prog.p[key] || run.bad.has(key)) prog.p[key] = M.answer(prog.p[key], !run.bad.has(key), now);
    }
    M.write(prog);
    renderEnd();
  }

  /* ── экран занятия: сверху выход, полоса и «Правило», внизу одна кнопка ── */
  const topicNow = () => (run.queue[run.pos] || {}).topic || run.topic;
  const main = (label, attr) => `<button type="button" class="btn btn-primary gm-go" ${attr}>${label}</button>`;

  const lessons = tp => `<div class="gm-links"><span>Уроки по теме:</span>${tp.lessons.map(l => {
    const [lv, n] = l.id.split('-');
    return `<a href="lessons/${lv}/lesson-${n}/index.html"><b>${lv.toUpperCase()}·${n}</b> ${de(esc(l.t))}</a>`;
  }).join('')}</div>`;

  function render(moved) {
    if (toon) { toon.stop(); toon = null; }
    // Счёт — по плану: возврат после ошибки число фраз не увеличивает
    const warm = run.kind === 'warm', item = run.queue[run.pos], count = run.plan || (run.step === 1 ? run.topic.repeat.length : 1);
    const n = run.queue.length ? run.queue.slice(0, run.pos + 1).filter(q => !q.ret).length : run.pos + 1;
    const past = item && item.ret ? n : n - 1, share = warm ? past / count : (run.step + past / count) / M.STEPS;
    const phraseNo = item && item.ret ? 'Повторяем после ошибки' : count > 1 ? `Фраза ${n} из ${count}` : '';
    const v = !warm && run.step === 0 ? viewRule() : !warm && run.step === 1 ? viewRepeat() : !warm && run.step === 3 ? viewToon() : viewTask();
    $('gmRun').innerHTML = `<div class="gm-bar"><button type="button" class="gm-x" id="gmExit" aria-label="Закрыть" title="Закрыть">✕</button>
        <div class="gm-progress" role="progressbar" aria-label="Пройдено" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(100 * share)}"><i style="width:${Math.max(4, 100 * share)}%"></i></div>
        ${!warm && run.step === 0 ? '' : '<button type="button" class="gm-rule-btn" id="gmRule">Правило</button>'}</div>
      <p class="gm-where">${warm ? '' : `<span>${`Шаг ${run.step + 1} из ${M.STEPS}`}</span>`}${phraseNo ? `<span>${phraseNo}</span>` : ''}</p>
      <h2 tabindex="-1">${v.title}</h2>${v.help ? `<p class="gm-help">${v.help}</p>` : ''}
      <div class="gm-body">${v.body}</div>
      <div class="gm-foot${run.verdict ? (run.verdict === 'wrong' ? ' is-wrong' : ' is-right') : ''}">${v.foot}</div>`;
    show('gmRun');
    if ($('gmToon')) toon = GrammarToon.mount($('gmToon'), run.topic.toon, { say: speak, t, html: tx, auto: true });
    if (moved) {
      scrollTo({ top: 0, behavior: 'instant' });
      $('gmRun').querySelector('h2').focus({ preventScroll: true });
    }
  }

  const phrase = x => `<div class="gm-main">${say(x.de)}<p class="gm-de">${rich(x)}</p></div>`;

  function viewRule() {
    const tp = run.topic, x = tp.repeat[0];
    return {
      title: tx(tp.title), foot: main('Дальше', 'data-go'),
      body: `<div class="gm-sample">${phrase(x)}<p class="gm-ru">${tx(x.ru)}</p></div>
        <p class="gm-rule">${tx(tp.rule)}</p>${tp.note ? `<p class="gm-note">${tx(tp.note)}</p>` : ''}${more(tp)}`
    };
  }

  function viewRepeat() {
    const x = run.topic.repeat[run.pos];
    return {
      title: 'Повторите вслух', help: 'Нажмите на динамик, послушайте и скажите сами.', foot: main('Дальше', 'id="gmSaid"'),
      body: `<div class="gm-sample is-big">${say(x.de)}<p class="gm-de">${rich(x)}</p><p class="gm-ru">${tx(x.ru)}</p></div>`
    };
  }

  const viewToon = () => ({ title: 'Мультик', help: 'Смотрите, как двигаются слова. Можно пропустить.', body: '<div id="gmToon"></div>', foot: main('Дальше', 'data-go') });

  // Что делать на экране — по виду задания
  const TASK = {
    b: ['Соберите фразу', 'Нажимайте на слова по порядку.'],
    f: ['Какое слово подходит?', 'Нажмите на верный вариант.'],
    m: ['Что это значит?', 'Нажмите на верный ответ.'],
    c: ['Из каких слов оно сделано?', 'Нажмите на ножницы там, где слова сцеплены.']
  };

  function viewTask() {
    const { x, ret, topic } = run.queue[run.pos], over = !!run.verdict, solo = run.kind === 'topic' && run.step === 5, carousel = run.kind === 'topic' && run.step === 2;
    let body = '';
    if (x.k === 'm') {
      body = `<div class="gm-sample">${phrase(x)}</div><p class="gm-prompt">${tx(x.q)}</p><div class="gm-options is-wide">${options(x, over)}</div>`;
    } else if (x.k === 'c') {
      body = `<p class="gm-prompt">${tx(x.ru)}</p><div class="gm-cut" lang="de" dir="ltr">${x.w.map((w, i) => `<span>${esc(w)}</span>${i < x.w.length - 1
        ? `<button type="button" data-cut="${i}" aria-pressed="${run.cuts.includes(i)}" aria-label="Разрезать"${over ? ' disabled' : ''}>✂</button>` : ''}`).join('')}</div>`;
    } else {
      body = `${carousel && run.prev && run.prev.ru && !ret && !over ? `<p class="gm-prev"><span>Было:</span> ${de(esc(run.prev.de))}</p>` : ''}
        <p class="gm-prompt">${carousel && !ret ? marked(x, run.prev) : tx(x.ru)}</p>`;
      if (x.k === 'f') body += `${over ? '' : `<p class="gm-de gm-gap">${de(`${esc(x.a)}<u>…</u>${esc(x.z)}`)}</p>`}<div class="gm-options${x.o.every(o => o.length < 7) ? ' is-short' : ''}" lang="de" dir="ltr">${options(x, over)}</div>`;
      else if (!over) {
        const want = run.guide ? (x.c[run.picked.length] || [])[0] : null;
        body += `<div class="gm-line"${run.picked.length || x.pre ? ' dir="ltr"' : ''}>${x.pre ? `<span class="gm-pre" lang="de" dir="ltr">${esc(x.pre)}</span>` : ''}${run.picked.map((i, n) =>
          `<button type="button" class="gm-chip is-in" lang="de" data-unchip="${n}">${esc(run.chips[i])}</button>`).join('')}${run.picked.length ? '' : `<span class="gm-empty">Здесь появится фраза</span>`}</div>
          <div class="gm-bank" lang="de" dir="ltr">${run.chips.map((w, i) => (run.picked.includes(i) ? `<button type="button" class="gm-chip is-gone" disabled>${esc(w)}</button>`
            : `<button type="button" class="gm-chip${w === want ? ' is-next' : ''}" data-chip="${i}">${esc(w)}</button>`)).join('')}</div>
          ${run.guide && !run.hint ? '<p class="gm-tip">Нажмите на слово, которое светится.</p>' : ''}`;
      }
    }
    if (run.hint && !over) body += `<p class="gm-tip">${tx(topic.why[x.p])}</p>`;
    let foot;
    if (over) foot = viewVerdict(x, topic);
    else {
      const help = run.hint || (run.guide && !solo) ? '' : `<button type="button" class="gm-ask" id="${solo ? 'gmShow' : 'gmHint'}">${solo ? 'Не знаю, показать ответ' : 'Подсказать'}</button>`;
      foot = (x.k === 'c' ? main('Проверить', `id="gmCheck"${run.cuts.length ? '' : ' disabled'}`) : '') + help;
    }
    return { title: TASK[x.k][0], help: ret ? 'То же правило, другие слова.' : over ? '' : TASK[x.k][1], body, foot };
  }

  const options = (x, over) => {
    // подсказка убирает один неверный вариант, если останется из чего выбрать
    const out = run.hint && x.o.length > 2 ? x.o[x.o.length - 1] : null;
    return run.options.map((o, i) => {
      const mark = !over ? (o === out ? ' is-out' : '') : o === x.o[0] ? ' is-right' : i === run.choice ? ' is-wrong' : '';
      return `<button type="button" class="gm-option${mark}" data-option="${i}"${over || o === out ? ' disabled' : ''}>${tx(o)}</button>`;
    }).join('');
  };

  const VERDICT = { own: 'Верно!', good: 'Тоже верно! А по узору так:', loose: 'Вас поймут. Но обычно говорят так:', wrong: 'Правильно так:' };
  function viewVerdict(x, topic) {
    const wrong = run.verdict === 'wrong';
    return `<div role="status"><p class="gm-verdict">${VERDICT[run.verdict]}</p>${phrase(x)}
      ${x.k === 'c' ? `<p class="gm-ru">${de(esc(x.parts))}</p>` : x.ru ? '' : `<p class="gm-ru">${tx(x.o[0])}</p>`}
      ${wrong ? `<p class="gm-why">${tx(topic.why[x.p])}</p>` : ''}</div>
      ${wrong && run.wrongs >= 3 ? '<button type="button" class="gm-ask" id="gmWatch">Посмотреть мультик, 15 секунд</button>' : ''}
      ${main('Дальше', 'id="gmNext"')}`;
  }

  /* ── «Правило»: подсказка, мультик и «Подробнее» поверх любого экрана ── */
  // Немецкие фразы по столбцам читаются слева направо и на арабском экране
  const ltrTable = rows => rows.slice(1).every(r => !/[\u0600-\u06ff]/.test(r[0]));
  const more = tp => `<details class="gm-more"><summary>Подробнее</summary><div>
    <p class="gm-term">${tx(tp.term)}</p>${tp.more.map(m => `<p>${tx(m)}</p>`).join('')}
    <div class="gm-scroll"><table${RTL ? ` dir="${ltrTable(tp.table) ? 'ltr' : 'rtl'}"` : ''}>${tp.table.map((r, i) => `<tr>${r.map(c => (i ? `<td>${tx(c)}</td>` : `<th scope="col">${tx(c)}</th>`)).join('')}</tr>`).join('')}</table></div>${lessons(tp)}</div></details>`;
  let sheetToon = null, sheetFrom = null;
  function openSheet() {
    const tp = topicNow(), box = $('gmSheet');
    stopSpeech();
    if (toon) toon.stop();
    sheetFrom = document.activeElement && document.activeElement.id;
    box.innerHTML = `<div class="gm-sheet" role="dialog" aria-modal="true" aria-labelledby="gmSheetT"><h2 id="gmSheetT" tabindex="-1">${tx(tp.title)}</h2>
      <p class="gm-rule">${tx(tp.rule)}</p>${tp.note ? `<p class="gm-note">${tx(tp.note)}</p>` : ''}<div id="gmSheetToon"></div>${more(tp)}
      <div class="gm-foot">${main('Понятно, вернуться', 'id="gmSheetClose"')}</div></div>`;
    box.hidden = false;
    $('gmRun').inert = true;
    document.body.classList.add('gm-noscroll');
    sheetToon = GrammarToon.mount($('gmSheetToon'), tp.toon, { say: speak, t, html: tx, auto: true });
    $('gmSheetT').focus({ preventScroll: true });
  }
  function closeSheet() {
    if ($('gmSheet').hidden) return false;
    stopSpeech();
    sheetToon.stop();
    $('gmSheet').hidden = true;
    $('gmSheet').textContent = '';
    $('gmRun').inert = false;
    document.body.classList.remove('gm-noscroll');
    if (sheetFrom && $(sheetFrom)) $(sheetFrom).focus({ preventScroll: true });
    return true;
  }

  function xp(n, event) {
    if (typeof Progress === 'undefined') return 0;
    const before = Progress.getXP();
    Progress.addXP(n, event);
    return Progress.getXP() - before;
  }

  function renderEnd() {
    const warm = run.kind === 'warm', got = warm ? xp(XP_WARM, 'grammar-warm:' + Review.today()) : xp(XP_TOPIC, 'grammar:' + run.topic.id);
    const after = index.items.find(i => !done(i.id) && can(i.id));
    $('gmRun').innerHTML = `<div class="gm-final"><div class="gm-medal" aria-hidden="true">${'<i></i>'.repeat(8)}<b>✓</b></div>
      <h2 tabindex="-1">${warm ? 'Разминка готова' : 'Тема пройдена'}</h2>
      <p class="gm-score">${`С первого раза: ${run.right} из ${run.total}`}</p>${got ? `<p class="gm-xp" dir="ltr">+${got} XP</p>` : ''}
      <p class="gm-note">${run.bad.size ? 'Где было трудно, фразы вернутся завтра с новыми словами.' : 'Фразы вернутся в разминке с новыми словами.'}</p>
      ${warm ? '' : lessons(run.topic)}</div>
      <div class="gm-foot">${after ? `<a class="btn btn-primary gm-go" href="#t=${after.id}"><span>Следующая тема</span></a>` : ''}
      ${after ? '<a class="gm-ask" href="#">Все темы</a>' : '<a class="btn btn-primary gm-go" href="#">Все темы</a>'}</div>`;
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
    closeSheet();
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
      if (item) { last = item.id; level = levelOf(item); startTopic(list[0]); } else startWarmup(list);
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
    run = { kind: 'warm', queue, pos: 0, prev: null, used: new Set(queue.map(q => q.x.de)), bad: new Set(), carry: [], plan: queue.length, wrongs: 0, right: 0, total: 0 };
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
  function up() {
    if (closeSheet()) return;
    if (location.hash && !$('gmRun').hidden) open(''); else location.href = 'index.html';
  }

  let tgBound = false;
  function tgBack() {
    const w = window.Telegram && window.Telegram.WebApp;
    if (!w || !w.initData || !w.BackButton || !w.isVersionAtLeast || !w.isVersionAtLeast('6.1')) return;
    if (!tgBound) { w.BackButton.onClick(up); tgBound = true; }
    w.BackButton.show();
  }

  document.addEventListener('click', e => {
    const at = sel => e.target.closest(sel);
    let b;
    if ((b = at('.gm-say'))) return speak(b.dataset.speech, b);
    if ((b = at('a[href^="#"]'))) {
      e.preventDefault();
      const to = b.getAttribute('href').slice(1);
      if (!to) return open('');
      // из темы в тему — вместо, чтобы «Назад» вёл к списку
      if (run) { try { history.replaceState(history.state, '', location.pathname + location.search + '#' + to); } catch (err) { /* старый WebView */ } return route(); }
      return open('#' + to);
    }
    if ((b = at('[data-level]'))) return pickLevel(b.dataset.level);
    if ((b = at('[data-level-go]'))) return pickLevel(b.dataset.levelGo, true);
    if (!run) return;
    if (at('#gmExit')) return open('');
    if (at('#gmRule') || at('#gmWatch')) { run.wrongs = 0; return openSheet(); }
    if (at('#gmSheetClose') || e.target === $('gmSheet')) return closeSheet();
    const item = run.queue[run.pos];
    if (at('[data-go]')) finishStep();
    else if (at('#gmSaid')) { stopSpeech(); if (++run.pos < run.topic.repeat.length) render(true); else finishStep(); }
    else if (at('#gmNext')) next();
    else if (run.verdict || !item) return;
    else if ((b = at('[data-chip]'))) {
      run.picked.push(Number(b.dataset.chip));
      if (run.picked.length === item.x.c.length) return answered(M.judge(item.x, run.picked.map(i => run.chips[i])));
      render();
      document.querySelector('.gm-bank .is-next, .gm-bank [data-chip]')?.focus({ preventScroll: true });
    } else if ((b = at('[data-unchip]'))) { run.picked.splice(Number(b.dataset.unchip), 1); render(); }
    else if ((b = at('[data-option]'))) { run.choice = Number(b.dataset.option); answered(run.options[run.choice] === item.x.o[0] ? 'own' : 'wrong'); }
    else if ((b = at('[data-cut]'))) {
      const i = Number(b.dataset.cut);
      run.cuts = run.cuts.includes(i) ? run.cuts.filter(c => c !== i) : [...run.cuts, i];
      render();
      document.querySelector(`[data-cut="${i}"]`).focus({ preventScroll: true });
    } else if (at('#gmCheck')) answered(run.cuts.slice().sort((p, q) => p - q).join() === item.x.cut.join() ? 'own' : 'wrong');
    else if (at('#gmHint')) hint();
    else if (at('#gmShow')) answered('wrong');
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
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
  start();
})();
