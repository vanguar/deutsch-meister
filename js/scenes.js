/* ═══════════════════════════════════════════════
   scenes.js — «Сцены» в разделе «Диалоги» (dialogs.html#l=sz)

   Сцена — разговор 3–5 персонажей, у каждого свой уровень речи (A1–B2):
   начальница говорит канцеляритом, друг пересказывает попроще, новичок
   отвечает короткими фразами. Данные — data/dialogs/sz-NN.json
   (tools/dialogs/build.py): speakers {A..E: name, g, lv, role}, lines,
   quiz [{q, qTr, options — первый верный}].

   Здесь только то, чего нет у обычных диалогов:
     • реплики с цветом персонажа и значком его уровня;
     • «Сыграть роль»: выбираешь персонажа, его реплики скрыты; на своём
       ходу видишь перевод и собираешь немецкую фразу из слов (короткие)
       или выбираешь её из трёх (длинные). Остальные говорят сами;
     • «Вопросы»: понимание сцены, ответы — по-немецки.
   Роутинг, озвучка и переключатель перевода — в js/dialogs.js; озвучку
   он передаёт сюда через ctx.speak (та же очередь ReaderSpeak).
   Прогресс (сыгранные роли, лучший результат вопросов) — localStorage
   dm_scn_done, только для значков в списке.
   ═══════════════════════════════════════════════ */

const Scenes = (() => {

  const DONE_KEY = 'dm_scn_done';
  const KEYS = ['A', 'B', 'C', 'D', 'E'];
  const LV = { a1: 'A1', a2: 'A2', b1: 'B1', b2: 'B2' };
  const ASSEMBLE_MAX = 10;   // слов в реплике: до стольких — собрать из слов, длиннее — выбрать из трёх

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function shuffle(a) {
    const r = a.slice();
    for (let i = r.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [r[i], r[j]] = [r[j], r[i]];
    }
    return r;
  }

  function readDone() {
    try { return JSON.parse(localStorage.getItem(DONE_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function writeDone(v) {
    try { localStorage.setItem(DONE_KEY, JSON.stringify(v)); } catch (e) { /* приватный режим */ }
  }
  function saveDone(id, patch) {
    const all = readDone();
    const cur = all[id] || {};
    if (patch.role) cur.roles = Object.assign({}, cur.roles, patch.role);
    // результат — строка «верно / всего»; храним лучший
    if (patch.quiz && (!cur.quiz || parseInt(cur.quiz, 10) <= parseInt(patch.quiz, 10))) cur.quiz = patch.quiz;
    all[id] = cur;
    writeDone(all);
  }
  function doneOf(id) { return readDone()[id] || {}; }

  function whoIdx(k) { return Math.max(0, KEYS.indexOf(k)); }

  function lvChip(lv) {
    return `<span class="scn-lv lv-${esc(lv)}">${LV[lv] || esc(lv)}</span>`;
  }

  function levelsLabel(lvs) {
    const a = (lvs || []).map(l => LV[l] || l);
    return a.length > 1 ? a[0] + '–' + a[a.length - 1] : (a[0] || '');
  }

  function avatar(sp, k) {
    const name = (sp[k] && sp[k].name) || k;
    const letter = name.replace(/^(Frau|Herr|Dr\.|Oma|Opa)\s+/, '').charAt(0);
    return `<span class="scn-ava who-${whoIdx(k)}" aria-hidden="true">${esc(letter)}</span>`;
  }

  /* ── Реплика сцены (режим чтения и чат роли) ── */

  function lineHtml(d, ln, i, icon, opts) {
    const sp = d.speakers || {};
    const who = sp[ln.s] || { name: ln.s };
    const mine = opts && opts.mine;
    return `<li class="dlg-line scn-line who-${whoIdx(ln.s)}${mine ? ' is-mine' : ''}" data-i="${i}" data-who="${esc(ln.s)}">
      ${avatar(sp, ln.s)}
      <div class="dlg-bubble" id="dlgLine-${i}${opts && opts.suffix || ''}">
        <div class="dlg-who"><span lang="de" dir="ltr">${esc(who.name)}</span>${who.lv ? lvChip(who.lv) : ''}</div>
        <div class="dlg-de" lang="de" dir="ltr">${esc(ln.de)}</div>
        <div class="dlg-tr" dir="auto">${esc(ln.tr || '')}</div>
      </div>
      <button class="dlg-say" type="button" data-say="${i}" data-speech="${esc(ln.de)}" data-speech-who="${esc(ln.s)}" title="Озвучить реплику" aria-label="Озвучить реплику">
        <svg class="dlg-icon dlg-say-scene" aria-hidden="true"><use href="#dlg-icon-${icon}"/></svg>
        <span class="speech-wave dlg-say-wave" aria-hidden="true"><span></span><span></span><span></span></span>
        <svg class="dlg-icon dlg-icon-solid dlg-say-badge" aria-hidden="true"><use href="#dlg-icon-play"/></svg>
      </button>
    </li>`;
  }

  function castHtml(d) {
    const sp = d.speakers || {};
    return Object.keys(sp).map(k => `<li class="scn-cast-item who-${whoIdx(k)}">
      ${avatar(sp, k)}
      <span class="scn-cast-body">
        <span class="scn-cast-name"><span lang="de" dir="ltr">${esc(sp[k].name)}</span>${lvChip(sp[k].lv)}</span>
        <span class="scn-cast-role">${esc(sp[k].role || '')}</span>
      </span>
    </li>`).join('');
  }

  /* ── Плитка в списке сцен: состав, уровни, отметки ── */

  function metaHtml(it) {
    const done = doneOf(it.id);
    const roles = Object.keys(done.roles || {}).length;
    const marks = [];
    if (roles) marks.push(`<span class="scn-mark">🎭 <span>Ролей сыграно</span>: ${roles}</span>`);
    if (done.quiz) marks.push(`<span class="scn-mark">✅ <span>Вопросы</span>: ${done.quiz}</span>`);
    return `<span class="scn-item-levels">${(it.levels || []).map(lvChip).join('')}</span>
      <span class="dlg-item-meta"><span>Участников</span>: ${it.cast || 0} · ${esc(it.speakers)}</span>
      ${marks.length ? `<span class="scn-item-marks">${marks.join('')}</span>` : ''}`;
  }

  /* ══ Режимы внутри сцены ══ */

  let ctx = null;      // { pane, scene, icon, speak(list, onDone), stop(), trOn() }
  let mode = 'read';
  let role = null;     // { key, step, clean, total, hints, task }
  let quiz = null;     // { order, answers }
  let runSeq = 0;      // защита от устаревших колбэков озвучки и таймеров

  function mount(c) {
    ctx = c;
    role = null;
    quiz = null;
    runSeq++;
    setMode('read');
  }

  function setMode(m) {
    if (!ctx) return;
    mode = m;
    runSeq++;
    ctx.stop();
    ctx.onMode(m);
    if (m === 'role') renderRolePick();
    else if (m === 'quiz') startQuiz();
    else ctx.pane.innerHTML = '';
  }

  /* ── Сыграть роль ── */

  function renderRolePick() {
    const d = ctx.scene;
    const sp = d.speakers || {};
    const done = (doneOf(d.id).roles) || {};
    ctx.pane.innerHTML = `<div class="scn-card">
      <h3 class="scn-h">Выбери, за кого будешь говорить</h3>
      <p class="scn-p">Реплики своего героя ты произносишь сам: видишь перевод и собираешь фразу по-немецки. Остальные говорят сами. Начни с героя своего уровня.</p>
      <div class="scn-roles">${Object.keys(sp).map(k => {
        const n = d.lines.filter(l => l.s === k).length;
        const res = done[k];
        return `<button class="scn-role who-${whoIdx(k)}" type="button" data-role="${esc(k)}">
          ${avatar(sp, k)}
          <span class="scn-role-body">
            <span class="scn-cast-name"><span lang="de" dir="ltr">${esc(sp[k].name)}</span>${lvChip(sp[k].lv)}</span>
            <span class="scn-cast-role">${esc(sp[k].role || '')}</span>
            <span class="scn-role-n">${n} <span>реплик</span>${res ? ` · <span>лучший результат</span> ${esc(res)}` : ''}</span>
          </span>
        </button>`;
      }).join('')}</div>
    </div>`;
  }

  function startRole(key) {
    const d = ctx.scene;
    const total = d.lines.filter(l => l.s === key).length;
    role = { key, step: 0, clean: 0, total, mistakes: 0, task: null };
    const who = d.speakers[key];
    ctx.pane.innerHTML = `<div class="scn-role-head">
        <span class="scn-you">${avatar(d.speakers, key)}<span><span>Ты играешь</span>: <b lang="de" dir="ltr">${esc(who.name)}</b></span>${lvChip(who.lv)}</span>
        <span class="scn-progress" id="scnProgress">0 / ${total}</span>
        <button class="news-chip" type="button" data-scn-repick>Другая роль</button>
      </div>
      <ol class="dlg-lines scn-chat" id="scnChat"></ol>
      <div class="scn-task" id="scnTask" aria-live="polite"></div>`;
    runSeq++;
    advance(runSeq);
  }

  function chatBox() { return ctx.pane.querySelector('#scnChat'); }

  function appendLine(i, mine) {
    const d = ctx.scene;
    const box = chatBox();
    if (!box) return null;
    box.insertAdjacentHTML('beforeend', lineHtml(d, d.lines[i], i, ctx.icon, { mine, suffix: '-r' }));
    const li = box.lastElementChild;
    if (ctx.trOn()) li.classList.add('tr-open');
    try { li.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* старый WebView */ }
    return li;
  }

  // Следующий шаг: реплики других — показать и озвучить; своя — задание
  function advance(seq) {
    if (seq !== runSeq || mode !== 'role' || !role) return;
    const d = ctx.scene;
    if (role.step >= d.lines.length) { finishRole(); return; }
    const i = role.step;
    const ln = d.lines[i];
    if (ln.s === role.key) { showTask(i); return; }
    appendLine(i, false);
    role.step++;
    const next = () => setTimeout(() => advance(seq), 250);
    if (!ctx.speak([i], next, chatBox())) {
      // без звука — пауза по длине реплики, чтобы успеть прочитать
      setTimeout(() => advance(seq), Math.min(4000, 900 + ln.de.length * 22));
    }
  }

  function tokens(de) { return de.split(/\s+/).filter(Boolean); }

  function distractors(i) {
    const d = ctx.scene;
    const want = d.lines[i].de;
    const pool = d.lines.map((l, k) => ({ k, de: l.de }))
      .filter(x => x.k !== i && x.de !== want && x.k > i - 1)
      .sort((a, b) => Math.abs(a.de.length - want.length) - Math.abs(b.de.length - want.length))
      .slice(0, 5);
    const extra = d.lines.map((l, k) => ({ k, de: l.de })).filter(x => x.k < i && x.de !== want);
    const picked = shuffle(pool).slice(0, 2);
    while (picked.length < 2 && extra.length) picked.push(extra.splice(Math.floor(Math.random() * extra.length), 1)[0]);
    return picked.map(x => x.de);
  }

  function showTask(i) {
    const ln = ctx.scene.lines[i];
    const words = tokens(ln.de);
    const kind = words.length <= ASSEMBLE_MAX ? 'build' : 'choose';
    role.task = { i, kind, words, placed: [], pool: shuffle(words.map((w, k) => ({ w, k }))), wrong: 0, hint: false };
    // перемешанное совпало с правильным — переставим, иначе задание без задания
    if (kind === 'build' && words.length > 1 && role.task.pool.map(x => x.w).join(' ') === ln.de) role.task.pool.push(role.task.pool.shift());
    if (kind === 'choose') role.task.options = shuffle([ln.de, ...distractors(i)]);
    paintTask();
  }

  function paintTask() {
    const box = ctx.pane.querySelector('#scnTask');
    const t = role.task;
    if (!box || !t) return;
    const ln = ctx.scene.lines[t.i];
    const head = `<div class="scn-task-head"><span>Твоя реплика. Скажи по-немецки</span>:</div>
      <div class="scn-task-tr" dir="auto">${esc(ln.tr || '')}</div>`;
    if (t.kind === 'choose') {
      box.innerHTML = `<div class="scn-card scn-task-card">${head}
        <div class="scn-hint">Выбери правильную фразу</div>
        <div class="scn-options">${t.options.map((o, k) => `<button class="scn-option" type="button" data-opt="${k}" lang="de" dir="ltr">${esc(o)}</button>`).join('')}</div>
      </div>`;
      return;
    }
    const placedIdx = new Set(t.placed.map(x => x.k));
    box.innerHTML = `<div class="scn-card scn-task-card">${head}
      <div class="scn-hint">Нажимай на слова по порядку</div>
      <div class="scn-answer${t.bad ? ' is-bad' : ''}" lang="de" dir="ltr">${t.placed.length
        ? t.placed.map((x, n) => `<button class="scn-word is-placed" type="button" data-unplace="${n}">${esc(x.w)}</button>`).join('')
        : '<span class="scn-answer-ph">…</span>'}</div>
      <div class="scn-words" lang="de" dir="ltr">${t.pool.map(x => placedIdx.has(x.k)
        ? `<span class="scn-word is-used" aria-hidden="true">${esc(x.w)}</span>`
        : `<button class="scn-word" type="button" data-place="${x.k}">${esc(x.w)}</button>`).join('')}</div>
      <div class="scn-task-actions">
        <button class="news-chip" type="button" data-scn-hint>Подсказка</button>
        <button class="news-chip" type="button" data-scn-reset${t.placed.length ? '' : ' disabled'}>Сбросить</button>
        <button class="scn-check" type="button" data-scn-check${t.placed.length === t.words.length ? '' : ' disabled'}>Проверить</button>
      </div>
    </div>`;
  }

  function taskDone(clean) {
    const t = role.task;
    role.task = null;
    if (clean) role.clean++;
    else role.mistakes++;
    const box = ctx.pane.querySelector('#scnTask');
    if (box) box.innerHTML = '';
    const li = appendLine(t.i, true);
    if (li) li.classList.add('is-fresh');
    role.step = t.i + 1;
    const said = ctx.scene.lines.slice(0, role.step).filter(l => l.s === role.key).length;
    const pr = ctx.pane.querySelector('#scnProgress');
    if (pr) pr.textContent = said + ' / ' + role.total;
    const seq = runSeq;
    const next = () => setTimeout(() => advance(seq), 300);
    if (!ctx.speak([t.i], next, chatBox())) setTimeout(() => advance(seq), 700);
  }

  function checkBuild() {
    const t = role.task;
    const ln = ctx.scene.lines[t.i];
    if (t.placed.map(x => x.w).join(' ') === ln.de) { taskDone(!t.wrong && !t.hint); return; }
    t.wrong++;
    // оставляем верное начало, остальное возвращаем в слова
    let keep = 0;
    while (keep < t.placed.length && t.placed[keep].w === t.words[keep]) keep++;
    t.placed = t.placed.slice(0, keep);
    t.bad = true;
    paintTask();
    toast('Почти! Верное начало оставили — продолжай');
    setTimeout(() => { if (role && role.task === t) { t.bad = false; const a = ctx.pane.querySelector('.scn-answer'); if (a) a.classList.remove('is-bad'); } }, 700);
  }

  function hintBuild() {
    const t = role.task;
    let keep = 0;
    while (keep < t.placed.length && t.placed[keep].w === t.words[keep]) keep++;
    t.placed = t.placed.slice(0, keep);
    if (keep < t.words.length) {
      const used = new Set(t.placed.map(x => x.k));
      const next = t.pool.find(x => !used.has(x.k) && x.w === t.words[keep]);
      if (next) t.placed.push(next);
    }
    t.hint = true;
    paintTask();
  }

  function finishRole() {
    const d = ctx.scene;
    const res = role.clean + ' / ' + role.total;
    const prev = ((doneOf(d.id).roles) || {})[role.key];
    const better = !prev || Number(prev.split('/')[0]) <= role.clean;
    if (better) saveDone(d.id, { role: { [role.key]: res } });
    const perfect = role.clean === role.total;
    const box = ctx.pane.querySelector('#scnTask');
    if (!box) return;
    box.innerHTML = `<div class="scn-card scn-result">
      <div class="scn-result-ico" aria-hidden="true">${perfect ? '🏆' : '🎭'}</div>
      <h3 class="scn-h">${perfect ? 'Сыграно без единой ошибки!' : 'Сцена сыграна!'}</h3>
      <p class="scn-p">Без ошибок и подсказок: ${role.clean} из ${role.total}</p>
      <div class="scn-task-actions">
        <button class="news-chip" type="button" data-role="${esc(role.key)}">Сыграть ещё раз</button>
        <button class="news-chip" type="button" data-scn-repick>Другая роль</button>
        <button class="scn-check" type="button" data-scn-mode="quiz">К вопросам</button>
      </div>
    </div>`;
  }

  /* ── Вопросы ── */

  function startQuiz() {
    const q = ctx.scene.quiz || [];
    quiz = { items: q.map((x, n) => ({ n, q: x, order: shuffle(x.options.map((o, k) => k)), pick: null })) };
    paintQuiz();
  }

  function paintQuiz() {
    const answered = quiz.items.filter(x => x.pick !== null);
    const right = answered.filter(x => x.pick === 0).length;
    const all = answered.length === quiz.items.length;
    ctx.pane.innerHTML = `<div class="scn-card">
      <h3 class="scn-h">Проверь, что понял</h3>
      <p class="scn-p">Вопросы и ответы — по-немецки. Перевод вопроса откроется по нажатию 🌐.</p>
    </div>
    <ol class="scn-quiz">${quiz.items.map(x => `<li class="scn-q${x.pick === null ? '' : x.pick === 0 ? ' is-right' : ' is-wrong'}" data-q="${x.n}">
      <div class="scn-q-head">
        <span class="scn-q-n">${x.n + 1}</span>
        <span class="scn-q-text" lang="de" dir="ltr">${esc(x.q.q)}</span>
        <button class="scn-q-tr-btn" type="button" data-qtr="${x.n}" title="Перевод вопроса" aria-label="Перевод вопроса">🌐</button>
      </div>
      <div class="scn-q-tr" dir="auto"${ctx.trOn() ? '' : ' hidden'}>${esc(x.q.qTr || '')}</div>
      <div class="scn-options">${x.order.map(k => {
        let cls = '';
        if (x.pick !== null) cls = k === 0 ? ' is-right' : k === x.pick ? ' is-wrong' : ' is-off';
        return `<button class="scn-option${cls}" type="button" data-ans="${x.n}:${k}" lang="de" dir="ltr"${x.pick !== null ? ' disabled' : ''}>${esc(x.q.options[k])}</button>`;
      }).join('')}</div>
    </li>`).join('')}</ol>
    ${all ? `<div class="scn-card scn-result">
      <div class="scn-result-ico" aria-hidden="true">${right === quiz.items.length ? '🏆' : '✅'}</div>
      <h3 class="scn-h">Верно: ${right} из ${quiz.items.length}</h3>
      <div class="scn-task-actions">
        <button class="news-chip" type="button" data-scn-quiz-again>Ещё раз</button>
        <button class="scn-check" type="button" data-scn-mode="role">Сыграть роль</button>
      </div>
    </div>` : ''}`;
  }

  function answer(n, k) {
    const x = quiz.items[n];
    if (!x || x.pick !== null) return;
    x.pick = k;
    const done = quiz.items.every(i => i.pick !== null);
    if (done) saveDone(ctx.scene.id, { quiz: quiz.items.filter(i => i.pick === 0).length + ' / ' + quiz.items.length });
    const y = window.scrollY;
    paintQuiz();
    window.scrollTo(0, y);
    if (done) {
      const r = ctx.pane.querySelector('.scn-result');
      try { r && r.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* старый WebView */ }
    }
  }

  /* ── События (делегирование из dialogs.js) ── */

  function toast(msg) {
    if (typeof ReaderSpeak !== 'undefined' && ReaderSpeak.toast) ReaderSpeak.toast(msg);
  }

  // true — нажатие обработано здесь
  function onClick(e) {
    if (!ctx) return false;
    const m = e.target.closest('[data-scn-mode]');
    if (m) { setMode(m.dataset.scnMode); return true; }
    if (mode === 'role') {
      const r = e.target.closest('[data-role]');
      if (r) { runSeq++; ctx.stop(); startRole(r.dataset.role); return true; }
      if (e.target.closest('[data-scn-repick]')) { runSeq++; ctx.stop(); role = null; renderRolePick(); return true; }
      const t = role && role.task;
      if (t) {
        const p = e.target.closest('[data-place]');
        if (p) { t.placed.push(t.pool.find(x => x.k === Number(p.dataset.place))); paintTask(); return true; }
        const u = e.target.closest('[data-unplace]');
        if (u) { t.placed.splice(Number(u.dataset.unplace), 1); paintTask(); return true; }
        if (e.target.closest('[data-scn-reset]')) { t.placed = []; paintTask(); return true; }
        if (e.target.closest('[data-scn-hint]')) { hintBuild(); return true; }
        if (e.target.closest('[data-scn-check]')) { checkBuild(); return true; }
        const o = e.target.closest('[data-opt]');
        if (o) {
          if (t.options[Number(o.dataset.opt)] === ctx.scene.lines[t.i].de) { taskDone(!t.wrong); return true; }
          t.wrong++;
          o.classList.add('is-wrong');
          o.disabled = true;
          toast('Не та фраза — попробуй ещё');
          return true;
        }
      }
    }
    if (mode === 'quiz') {
      const a = e.target.closest('[data-ans]');
      if (a) { const [n, k] = a.dataset.ans.split(':').map(Number); answer(n, k); return true; }
      const q = e.target.closest('[data-qtr]');
      if (q) {
        const tr = ctx.pane.querySelector(`.scn-q[data-q="${q.dataset.qtr}"] .scn-q-tr`);
        if (tr) tr.hidden = !tr.hidden;
        return true;
      }
      if (e.target.closest('[data-scn-quiz-again]')) { startQuiz(); window.scrollTo(0, 0); return true; }
    }
    return false;
  }

  function stop() {
    runSeq++;
  }

  return {
    lineHtml, castHtml, metaHtml, levelsLabel, lvChip, mount, setMode, onClick, stop,
    get mode() { return mode; }, get role() { return role; }, get quiz() { return quiz; }
  };
})();
