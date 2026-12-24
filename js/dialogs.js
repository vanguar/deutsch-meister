/* ═══════════════════════════════════════════════
   dialogs.js — раздел «Диалоги» (dialogs.html)

   Данные: data/dialogs/index.json + data/dialogs/<id>.json (собирает
   tools/dialogs/build.py). На украинском и арабском js/i18n.js подменяет
   запрос на переведённую копию i18n/<lang>/dialogs/… — так же, как у
   книг и новостей. Немецкие реплики одинаковы на всех языках.

   Три вида на одной странице, у каждого свой адрес:
     • уровни A1–B2          — dialogs.html
     • диалоги уровня         — dialogs.html#l=a1
     • диалог                 — dialogs.html#d=a1-03
   Отдельная плитка «Сцены» (#l=sz, #d=sz-01) — разговоры 3–5 персонажей
   разного уровня с режимами «Сыграть роль» и «Вопросы»: разметка реплик
   и оба режима — в js/scenes.js, здесь только роутинг и озвучка.
   Вглубь — запись в history: «назад» браузера, Telegram BackButton и
   кнопки «← …» поднимаются на уровень выше; с уровней — на главную.
   Соседние диалоги («‹ Предыдущий / Следующий ›») заменяют запись, чтобы
   «назад» вело к списку, а не по всем открытым диалогам.

   Озвучка — общая очередь ReaderSpeak (js/reader-speak.js) поверх TTS
   (js/tts.js), без своего синтеза:
     • в браузере — системные немецкие голоса: если их два и больше,
       персонажи говорят разными голосами (по полу, если его видно по
       имени голоса); если голос один — второй персонаж звучит с другой
       высотой тона;
     • в Telegram (и без немецкого голоса) — mp3 Google TTS, голос там
       один. Чтобы персонажей было легче различать, второму можно
       немного понизить тон (кнопка «🎭»); это честно подписано как
       сдвиг тона одного голоса, а не второй голос.
   Следующая реплика качается заранее (opts.preload), между репликами —
   короткая пауза. Озвучка останавливается при уходе с диалога, смене
   вкладки и запуске другой реплики.
   Zero dependencies (нужны TTS и ReaderSpeak).
   ═══════════════════════════════════════════════ */

const Dialogs = (() => {

  const INDEX_URL = 'data/dialogs/index.json';
  const DATA_DIR  = 'data/dialogs/';
  const TR_KEY    = 'dm_dlg_tr';     // показывать перевод: '1' / '0'
  const TONE_KEY  = 'dm_dlg_tone';   // сдвиг тона в аудио-режиме: '1' — вкл (по умолчанию выкл)
  const HOME_URL  = 'index.html';
  const GAP_MS    = 380;             // пауза между репликами

  const LEVELS = [
    { id: 'a1', code: 'A1', title: 'Начальный',     text: 'Простые бытовые разговоры: знакомство, покупки, дорога' },
    { id: 'a2', code: 'A2', title: 'Элементарный',  text: 'Повседневные ситуации: врач, транспорт, сервис, планы' },
    { id: 'b1', code: 'B1', title: 'Средний',       text: 'Работа, жильё, учреждения и решение проблем' },
    { id: 'b2', code: 'B2', title: 'Выше среднего', text: 'Аргументы, переговоры и сложные ситуации' }
  ];
  const SCENES = { id: 'sz', code: '👥', title: 'Сцены',
    text: 'Разговоры 3–4 человек, у каждого свой уровень немецкого — от A1 до B2' };
  const LEVEL = Object.fromEntries([...LEVELS, SCENES].map(l => [l.id, l]));
  // Скорость системного голоса: на A1 медленнее, на B2 почти обычная.
  // На mp3 Google TTS не влияет — там скорость своя.
  // Медленнее 0.85 системные голоса звучат «механически» — держим скорость
  // уроков (0.85) и книг (0.9).
  const RATE = { a1: 0.85, a2: 0.9, b1: 0.9, b2: 0.9, sz: 0.9 };
  const SCENE_ICONS = {
    'a1-01': 'bread', 'a1-02': 'door', 'a1-03': 'cart', 'a1-04': 'ticket', 'a1-05': 'coffee',
    'a1-06': 'route', 'a1-07': 'medical', 'a1-08': 'apple', 'a1-09': 'shirt', 'a1-10': 'book',
    'a2-01': 'medical', 'a2-02': 'pills', 'a2-03': 'utensils', 'a2-04': 'package', 'a2-05': 'train',
    'a2-06': 'scissors', 'a2-07': 'bank', 'a2-08': 'gift', 'a2-09': 'dumbbell', 'a2-10': 'phone',
    'b1-01': 'home', 'b1-02': 'briefcase', 'b1-03': 'office', 'b1-04': 'bank', 'b1-05': 'heat',
    'b1-06': 'neighbors', 'b1-07': 'medical', 'b1-08': 'toy', 'b1-09': 'wrench', 'b1-10': 'phone',
    'b2-01': 'euro', 'b2-02': 'receipt', 'b2-03': 'team', 'b2-04': 'cap', 'b2-05': 'laptop',
    'b2-06': 'shield', 'b2-07': 'compass', 'b2-08': 'school', 'b2-09': 'bike', 'b2-10': 'bed',
    'sz-01': 'office', 'sz-02': 'medical', 'sz-03': 'utensils', 'sz-04': 'neighbors', 'sz-05': 'briefcase',
    'sz-06': 'school'
  };

  let el = {};
  let items  = [];          // оглавление (index.json)
  let loaded = false;
  let view   = { name: 'hub' };
  let dialog = null;        // открытый диалог (полный JSON)
  let loadSeq = 0;          // защита от гонки: открыли другой диалог, пока грузился прежний
  let playing = null;       // 'all' | номер реплики | 'scene' (режим роли) | null
  let speakBox = null;      // где подсвечивать звучащую реплику: el.lines или чат роли
  const cache = {};

  /* ── Утилиты ── */

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function readStore(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  function writeStore(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { /* приватный режим */ }
  }

  // Русские и украинские числительные устроены одинаково: 1 / 2–4 / 5+
  function plural(n, forms) {
    const a = Math.abs(n) % 100;
    const b = a % 10;
    if (a > 10 && a < 20) return forms[2];
    if (b > 1 && b < 5)   return forms[1];
    if (b === 1)          return forms[0];
    return forms[2];
  }

  // Число и слово — в разных узлах: DOM-переводчик (js/i18n.js) переводит
  // слово, число остаётся как есть
  function countHtml(n) {
    return `<b>${n}</b> <span>${plural(n, ['диалог', 'диалога', 'диалогов'])}</span>`;
  }

  function linesHtml(n) {
    return `<span>${n}</span> <span>${plural(n, ['реплика', 'реплики', 'реплик'])}</span>`;
  }

  function isScene(d) { return !!d && d.level === SCENES.id; }

  function inLevel(lv) {
    return items.filter(it => it.level === lv).sort((a, b) => a.n - b.n);
  }

  function tg() {
    const w = window.Telegram && window.Telegram.WebApp;
    return w && w.initData && w.BackButton && w.isVersionAtLeast && w.isVersionAtLeast('6.1') ? w : null;
  }

  /* ── Адрес ↔ вид ── */

  function viewFromHash() {
    const h = location.hash || '';
    let m = /^#d=([a-z0-9-]+)/.exec(h);
    if (m) return { name: 'dialog', id: m[1] };
    m = /^#l=(a1|a2|b1|b2|sz)\b/.exec(h);
    if (m) return { name: 'level', level: m[1] };
    return { name: 'hub' };
  }

  function hashOf(v) {
    if (v.name === 'dialog') return '#d=' + v.id;
    if (v.name === 'level')  return '#l=' + v.level;
    return '';
  }

  function levelOfId(id) {
    const it = items.find(x => x.id === id);
    if (it) return it.level;
    const m = /^(a1|a2|b1|b2|sz)-/.exec(id || '');
    return m ? m[1] : null;
  }

  function parentOf(v) {
    if (v.name === 'dialog') {
      const lv = levelOfId(v.id);
      return lv ? { name: 'level', level: lv } : { name: 'hub' };
    }
    if (v.name === 'level') return { name: 'hub' };
    return null;   // выше уровней — главная
  }

  function setUrl(v, mode) {
    const url = location.pathname + location.search + hashOf(v);
    const st = { dlg: true, pushed: mode === 'push' || !!(history.state && history.state.pushed && mode === 'replace') };
    try {
      if (mode === 'push') history.pushState(st, '', url);
      else history.replaceState(st, '', url);
    } catch (e) { /* старый WebView */ }
  }

  // Вглубь — push; соседний диалог — replace; наверх — back(), если
  // родителя мы сами положили в history, иначе replace на родителя
  function go(v, mode) {
    setUrl(v, mode || 'push');
    show(v);
  }

  function up() {
    const parent = parentOf(view);
    if (!parent) { stopSpeech(); location.href = HOME_URL; return; }
    if (history.state && history.state.dlg && history.state.pushed) { history.back(); return; }
    setUrl(parent, 'replace');
    show(parent);
  }

  function onPopState() {
    show(viewFromHash());
  }

  /* ── Telegram BackButton: всегда «на уровень выше» ── */

  let tgBound = false;
  function syncTgBack() {
    const w = tg();
    if (!w) return;
    if (!tgBound) { w.BackButton.onClick(up); tgBound = true; }
    w.BackButton.show();
  }

  /* ── Показ вида ── */

  function show(v) {
    stopSpeech();
    if (typeof Scenes !== 'undefined') Scenes.stop();
    // диалога нет в оглавлении (старая ссылка) — к его уровню или к уровням
    if (loaded && v.name === 'dialog' && !items.some(it => it.id === v.id)) {
      const lv = levelOfId(v.id);
      v = lv && inLevel(lv).length ? { name: 'level', level: lv } : { name: 'hub' };
      setUrl(v, 'replace');
    }
    // платный диалог (js/access.js): пейвол, а под ним — уровень этого диалога
    if (loaded && v.name === 'dialog' && window.Access) {
      const want = v;
      if (!Access.allow('dialog:' + v.id, () => { setUrl(want, 'push'); show(want); })) {
        const lv = levelOfId(v.id);
        v = lv && inLevel(lv).length ? { name: 'level', level: lv } : { name: 'hub' };
        setUrl(v, 'replace');
      }
    }
    view = v;
    el.hub.hidden   = v.name !== 'hub';
    el.level.hidden = v.name !== 'level';
    el.view.hidden  = v.name !== 'dialog';
    syncTgBack();
    if (!loaded) return;
    if (v.name === 'hub') renderHub();
    else if (v.name === 'level') renderLevel(v.level);
    else openDialog(v.id);
    window.scrollTo(0, 0);
  }

  /* ── Уровни ── */

  function levelTileHtml(l) {
    const list = inLevel(l.id);
    if (!list.length) {
      return `<a class="news-tile is-soon dlg-tile" href="#l=${l.id}" data-level="${l.id}" aria-disabled="true">
        <span class="news-tile-badge soon">Скоро</span>
        <div class="news-tile-top">
          <div class="news-tile-ico dlg-lv-badge lv-${l.id}">${l.code}</div>
          <div class="news-tile-head">
            <div class="news-tile-title">${esc(l.title)}</div>
            <div class="news-tile-text">${esc(l.text)}</div>
          </div>
        </div>
        <div class="news-tile-foot"><span class="news-tile-count muted"><span>Диалоги готовятся</span></span></div>
      </a>`;
    }
    const first = list[0];
    return `<a class="news-tile is-live dlg-tile" href="#l=${l.id}" data-level="${l.id}">
      <div class="news-tile-top">
        <div class="news-tile-ico dlg-lv-badge lv-${l.id}">${l.code}</div>
        <div class="news-tile-head">
          <div class="news-tile-title">${esc(l.title)}</div>
          <div class="news-tile-text">${esc(l.text)}</div>
        </div>
      </div>
      <div class="dlg-tile-thumbs" aria-hidden="true">
        ${list.slice(0, 4).map(it => thumbHtml(it, 'dlg-tile-thumb')).join('')}
      </div>
      <div class="news-tile-foot">
        <span class="news-tile-count">${countHtml(list.length)}</span>
        <span class="dlg-tile-first" lang="de" dir="ltr">${esc(first.title)}…</span>
        <span class="news-tile-go">Открыть →</span>
      </div>
    </a>`;
  }

  // Плитка «Сцены» — шире уровней и с объяснением, что внутри: чем сцена
  // отличается от диалога и что в ней можно делать
  function scenesTileHtml() {
    const list = inLevel(SCENES.id);
    if (!list.length) return '';
    return `<a class="news-tile is-live dlg-tile scn-tile" href="#l=sz" data-level="sz">
      <span class="news-tile-badge fresh">Новое</span>
      <div class="news-tile-top">
        <div class="news-tile-ico dlg-lv-badge lv-sz" aria-hidden="true">👥</div>
        <div class="news-tile-head">
          <div class="news-tile-title">${esc(SCENES.title)}</div>
          <div class="news-tile-text">${esc(SCENES.text)}</div>
        </div>
      </div>
      <p class="scn-tile-about">Как в жизни: чиновница говорит официально, друг пересказывает попроще, а новичок отвечает короткими фразами. Слышно, как одно и то же звучит на разных уровнях.</p>
      <ul class="scn-tile-feats">
        <li><b>📖 Читать и слушать</b> <span>— как обычный диалог, у каждого героя свой цвет и уровень</span></li>
        <li><b>🎭 Сыграть роль</b> <span>— выбираешь героя и сам собираешь его реплики по-немецки</span></li>
        <li><b>✅ Вопросы</b> <span>— проверяешь, всё ли понял</span></li>
      </ul>
      <div class="dlg-tile-thumbs" aria-hidden="true">
        ${list.slice(0, 4).map(it => thumbHtml(it, 'dlg-tile-thumb')).join('')}
      </div>
      <div class="news-tile-foot">
        <span class="news-tile-count"><b>${list.length}</b> <span>${plural(list.length, ['сцена', 'сцены', 'сцен'])}</span></span>
        <span class="news-tile-go">Открыть →</span>
      </div>
    </a>`;
  }

  function renderHub() {
    el.levels.setAttribute('aria-busy', 'false');
    el.levels.innerHTML = LEVELS.map(levelTileHtml).join('') + scenesTileHtml();
    ImageReveal.show(el.levels);
  }

  /* ── Картинка: локальный файл, без сети — заглушка с эмодзи ── */

  function thumbHtml(it, cls) {
    const img = it.img || {};
    return `<span class="${cls} dlg-ph${img.thumb ? '' : ' is-fallback'}" data-emoji="${esc(it.emoji || '💬')}">${img.thumb
      ? `<img src="${esc(img.thumb)}" alt="" width="${img.tw || 320}" height="${img.th || 180}" loading="lazy" decoding="async">`
      : ''}</span>`;
  }

  // Не загрузилась картинка — остаётся градиент с эмодзи сцены
  function onImgError(e) {
    const t = e.target;
    if (!t || t.tagName !== 'IMG') return;
    const ph = t.closest('.dlg-ph');
    if (ph) { ph.classList.add('is-fallback'); t.remove(); }
  }

  /* ── Список диалогов уровня ── */

  function renderLevel(lv) {
    const l = LEVEL[lv];
    const list = inLevel(lv);
    el.levelBadge.textContent = l.code;
    el.levelBadge.className = 'news-rubric-ico dlg-lv-badge lv-' + lv;
    el.levelTitle.textContent = l.title;
    const scenes = lv === SCENES.id;
    el.levelSub.innerHTML = !list.length ? '' : scenes
      ? `<b>${list.length}</b> <span>${plural(list.length, ['сцена', 'сцены', 'сцен'])}</span>` : countHtml(list.length);
    el.levelIntro.hidden = !scenes;
    el.list.innerHTML = list.length ? list.map(it => `<li>
      <a class="dlg-item${scenes ? ' scn-item' : ''}" href="#d=${esc(it.id)}" data-dialog="${esc(it.id)}">
        ${thumbHtml(it, 'dlg-item-thumb')}
        <span class="dlg-item-body">
          <span class="dlg-item-n">${it.n}</span>
          <span class="dlg-item-title" lang="de" dir="ltr">${esc(it.title)}</span>
          <span class="dlg-item-tr">${esc(it.titleTr)}</span>
          ${scenes ? Scenes.metaHtml(it) : `<span class="dlg-item-meta">${linesHtml(it.lines)} · ${esc(it.speakers)}</span>`}
        </span>
        <span class="dlg-item-go" aria-hidden="true">›</span>
      </a></li>`).join('')
      : '<li class="news-empty">Диалоги этого уровня скоро появятся.</li>';
    ImageReveal.show(el.list);
  }

  /* ── Диалог ── */

  function fetchDialog(id) {
    if (cache[id]) return Promise.resolve(cache[id]);
    return fetch(DATA_DIR + id + '.json', { cache: 'no-cache' })
      .then(r => { if (!r.ok) throw new Error(id + '.json: HTTP ' + r.status); return r.json(); })
      .then(d => { cache[id] = d; return d; });
  }

  function openDialog(id) {
    const seq = ++loadSeq;
    dialog = null;
    el.lines.innerHTML = '<li class="news-loading"><span class="rd-spinner"></span><span>Загружаем диалог</span></li>';
    el.figure.innerHTML = '';
    el.title.textContent = '';
    el.titleTr.textContent = '';
    el.situation.textContent = '';
    fetchDialog(id).then(d => {
      if (seq !== loadSeq) return;
      dialog = d;
      renderDialog();
    }).catch(err => {
      if (seq !== loadSeq) return;
      console.error('[Dialogs] диалог не загрузился:', err);
      el.lines.innerHTML = `<li class="news-error"><b>Не удалось загрузить диалог.</b>
        <span>Проверьте соединение и попробуйте снова.</span>
        <button class="news-btn" type="button" data-retry>Повторить</button></li>`;
    });
  }

  function figureHtml(d) {
    const img = d.img || {};
    const pic = img.src
      ? `<img src="${esc(img.src)}" alt="" width="${img.w || 800}" height="${img.h || 450}" decoding="async">`
      : '';
    const credit = img.author
      ? `<figcaption class="dlg-credit"><span>Фото</span>: ${esc(img.author)} · ${img.licenseUrl
          ? `<a href="${esc(img.licenseUrl)}" target="_blank" rel="noopener">${esc(img.license)}</a>`
          : esc(img.license)}${img.source
          ? ` · <a href="${esc(img.source)}" target="_blank" rel="noopener">${esc(img.site || 'Источник')}</a>` : ''}</figcaption>`
      : '';
    return `<span class="dlg-hero dlg-ph${pic ? '' : ' is-fallback'}" data-emoji="${esc(d.emoji || '💬')}">${pic}</span>${credit}`;
  }

  function renderDialog() {
    const d = dialog;
    Voice.use('dialogs/' + d.id, { cast: true }).then(() => { if (dialog === d) paintVoiceNote(); });
    if (window.Offline) Offline.dialog(document.querySelector('.dlg-heading'), d.id, d.title, d.img?.src);
    const list = inLevel(d.level);
    const pos = list.findIndex(it => it.id === d.id);
    el.counter.textContent = (pos >= 0 ? pos + 1 : d.n) + ' / ' + (list.length || 10);
    el.figure.innerHTML = figureHtml(d);
    ImageReveal.show(el.figure);
    const scene = isScene(d);
    el.levelChip.textContent = scene ? Scenes.levelsLabel(d.levels) : LEVEL[d.level] ? LEVEL[d.level].code : d.level.toUpperCase();
    el.levelChip.className = 'dlg-level-chip lv-' + d.level;
    el.view.classList.toggle('is-scene', scene);
    el.scnTabs.hidden = !scene;
    el.cast.hidden = !scene;
    el.cast.innerHTML = scene ? Scenes.castHtml(d) : '';
    el.title.textContent = d.title;
    el.titleTr.textContent = d.titleTr || '';
    el.situation.textContent = d.situation || '';
    document.title = d.title + ' | German Morning';
    const sp = d.speakers || {};
    const sceneIcon = SCENE_ICONS[d.id] || 'chat';
    el.lines.innerHTML = scene ? d.lines.map((ln, i) => Scenes.lineHtml(d, ln, i, sceneIcon)).join('') : d.lines.map((ln, i) => {
      const who = sp[ln.s] || { name: ln.s };
      return `<li class="dlg-line side-${ln.s === 'A' ? 'a' : 'b'}" data-i="${i}">
        <div class="dlg-bubble" id="dlgLine-${i}">
          <div class="dlg-who" lang="de" dir="ltr">${esc(who.name)}</div>
          <div class="dlg-de" lang="de" dir="ltr">${esc(ln.de)}</div>
          <div class="dlg-tr" dir="auto">${esc(ln.tr || '')}</div>
        </div>
        <button class="dlg-say" type="button" data-say="${i}" data-speech="${esc(ln.de)}" data-speech-who="${esc(ln.s)}" aria-controls="dlgLine-${i}" title="Озвучить реплику" aria-label="Озвучить реплику">
          <svg class="dlg-icon dlg-say-scene" aria-hidden="true"><use href="#dlg-icon-${sceneIcon}"/></svg>
          <span class="speech-wave dlg-say-wave" aria-hidden="true"><span></span><span></span><span></span></span>
          <svg class="dlg-icon dlg-icon-solid dlg-say-badge" aria-hidden="true"><use href="#dlg-icon-play"/></svg>
        </button>
      </li>`;
    }).join('');
    el.prev.disabled = pos <= 0;
    el.next.disabled = pos < 0 || pos >= list.length - 1;
    paintVoiceNote();
    paintPlay();
    if (scene) {
      Scenes.mount({
        pane: el.scnPane, scene: d, icon: sceneIcon,
        speak: (idx, onDone, box) => speakLines(idx[0], idx[idx.length - 1] + 1, 'scene', onDone, box),
        stop: stopSpeech, trOn, onMode: paintSceneMode
      });
    } else {
      el.scnPane.innerHTML = '';
      paintSceneMode('read');
    }
  }

  // Режим сцены: «Читать» — обычные реплики и кнопки; роль и вопросы — своя панель
  function paintSceneMode(m) {
    const read = m === 'read';
    el.lines.hidden = !read;
    el.controls.hidden = !read;
    el.voiceNote.hidden = !read;
    el.scnPane.hidden = read;
    el.scnTabs.querySelectorAll('[data-scn-mode]').forEach(b => {
      const on = b.dataset.scnMode === m;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }

  function neighbour(step) {
    if (!dialog) return;
    const list = inLevel(dialog.level);
    const pos = list.findIndex(it => it.id === dialog.id);
    const it = list[pos + step];
    if (it) go({ name: 'dialog', id: it.id }, 'replace');
  }

  /* ── Перевод ── */

  function trOn() { return readStore(TR_KEY) === '1'; }

  function paintTr() {
    const on = trOn();
    el.view.classList.toggle('show-tr', on);
    el.trToggle.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  /* ── Голоса персонажей ── */

  // Сдвиг тона — ресемплинг, звук становится менее естественным, поэтому
  // по умолчанию выключен: звучит так же, как в уроках и книгах.
  function toneOn() { return readStore(TONE_KEY) === '1'; }

  // Сдвиг тона (центы) для аудио-пути: мужской персонаж ниже, при
  // одинаковом поле второй отличается от первого. Небольшой: это
  // ресемплинг, вместе с тоном меняется и темп (до ~9%).
  function detunePlan(sp) {
    const ga = (sp.A && sp.A.g) || 'f';
    const gb = (sp.B && sp.B.g) || 'm';
    if (ga !== gb) return { A: ga === 'm' ? -150 : 0, B: gb === 'm' ? -150 : 0 };
    return ga === 'm' ? { A: -150, B: -60 } : { A: 0, B: -100 };
  }

  // Системные голоса: два РАЗНЫХ голоса — только если оба «живые»
  // (нейронные Natural/Online, Premium, Google: voiceScore ≥ 50). Старые
  // синтезаторы (Hedda, Stefan, eSpeak) звучат механически и не делают
  // вопросительной интонации — тогда, как в уроках и книгах, оба персонажа
  // говорят одним лучшим голосом, без искажения высоты.
  function speechPlan(sp) {
    const voices = (TTS.germanVoices && TTS.germanVoices()) || [];
    const score = v => (TTS.voiceScore ? TTS.voiceScore(v) : 0);
    const gender = v => (TTS.voiceGender ? TTS.voiceGender(v) : '');
    const best = voices[0] || null;
    const good = voices.filter(v => score(v) >= 50);
    const ga = (sp.A && sp.A.g) || 'f';
    const gb = (sp.B && sp.B.g) || 'm';
    const va = good.find(v => gender(v) === ga);
    const vb = good.find(v => v !== va && gender(v) === gb);
    if (ga !== gb && va && vb) {
      return { two: true, names: [va.name, vb.name], A: { voiceName: va.name }, B: { voiceName: vb.name } };
    }
    const name = best ? best.name : null;
    return { two: false, names: name ? [name] : [], A: { voiceName: name }, B: { voiceName: name } };
  }

  // Сцена: каждому персонажу — свой «живой» голос его пола, пока такие
  // есть; не хватило — один лучший голос на всех (как в уроках)
  function sceneSpeechPlan(sp) {
    const voices = (TTS.germanVoices && TTS.germanVoices()) || [];
    const score = v => (TTS.voiceScore ? TTS.voiceScore(v) : 0);
    const gender = v => (TTS.voiceGender ? TTS.voiceGender(v) : '');
    const best = voices[0] || null;
    const good = voices.filter(v => score(v) >= 50);
    const used = new Set();
    const plan = { two: false, names: [] };
    let ok = good.length > 1;
    for (const k of Object.keys(sp)) {
      if (!ok) break;
      const v = good.find(x => !used.has(x) && gender(x) === sp[k].g) || good.find(x => gender(x) === sp[k].g);
      if (!v) { ok = false; break; }
      used.add(v);
      plan[k] = { voiceName: v.name };
    }
    if (ok && used.size > 1) {
      plan.two = true;
      plan.names = [...used].map(v => v.name);
      return plan;
    }
    const name = best ? best.name : null;
    const one = { two: false, names: name ? [name] : [] };
    for (const k of Object.keys(sp)) one[k] = { voiceName: name };
    return one;
  }

  // Сдвиг тона в аудио-пути (кнопка «🎭»): мужские ниже, одинаковые по полу — чуть по-разному
  function sceneDetune(sp) {
    const out = {};
    const seen = { f: 0, m: 0 };
    for (const k of Object.keys(sp)) {
      const g = sp[k].g === 'm' ? 'm' : 'f';
      const n = seen[g]++;
      out[k] = toneOn() ? (g === 'm' ? -150 : 0) - 60 * n : 0;
    }
    return out;
  }

  // Готовый звук диалога: у каждого персонажа свой голос (js/voice.js)
  function recorded() {
    return !!dialog && dialog.lines.some(ln => TTS.clips(ln.de, ln.s).length);
  }

  function voicePlan() {
    const sp = (dialog && dialog.speakers) || {};
    if (isScene(dialog)) {
      if (TTS.mode && TTS.mode() === 'speech') return Object.assign({ mode: 'speech' }, sceneSpeechPlan(sp));
      const dt = sceneDetune(sp);
      const plan = { mode: 'audio', two: false };
      for (const k of Object.keys(sp)) plan[k] = { detune: dt[k] };
      return plan;
    }
    if (TTS.mode && TTS.mode() === 'speech') return Object.assign({ mode: 'speech' }, speechPlan(sp));
    const dt = toneOn() ? detunePlan(sp) : { A: 0, B: 0 };
    return { mode: 'audio', two: false, A: { detune: dt.A }, B: { detune: dt.B } };
  }

  function paintVoiceNote() {
    if (!dialog || typeof TTS === 'undefined') return;
    if (recorded()) { el.tone.hidden = true; el.voiceNote.textContent = ''; return; }
    const plan = voicePlan();
    const sp = dialog.speakers || {};
    el.tone.hidden = plan.mode !== 'audio';
    el.tone.setAttribute('aria-pressed', toneOn() ? 'true' : 'false');
    if (isScene(dialog)) {
      if (plan.mode === 'speech' && plan.two) {
        el.voiceNote.innerHTML = `<span>Разные системные голоса</span>: ${plan.names.map(n => `<bdi dir="ltr">${esc(n)}</bdi>`).join(' · ')}`;
      } else if (plan.mode === 'speech') {
        el.voiceNote.innerHTML = '<span>Один голос для всех персонажей — как в уроках и книгах. Кто говорит, видно по цвету и имени.</span>';
      } else if (toneOn()) {
        el.voiceNote.innerHTML = '<span>Озвучка Google — один голос. Чтобы различать персонажей, у мужских тон немного ниже.</span>';
      } else {
        el.voiceNote.innerHTML = '<span>Озвучка Google — один голос для всех персонажей. Кто говорит, видно по цвету и имени.</span>';
      }
      return;
    }
    if (plan.mode === 'speech' && plan.two) {
      el.voiceNote.innerHTML = `<span>Два системных голоса</span>: <bdi dir="ltr">${esc(plan.names[0])}</bdi> · <bdi dir="ltr">${esc(plan.names[1])}</bdi>`;
    } else if (plan.mode === 'speech') {
      el.voiceNote.innerHTML = '<span>Один голос для обоих персонажей — как в уроках и книгах.</span>';
    } else if (toneOn()) {
      const lower = plan.A.detune < plan.B.detune ? sp.A : sp.B;
      el.voiceNote.innerHTML = `<span>Озвучка Google — один голос. Чтобы различать персонажей, у одного из них тон немного ниже</span>: <bdi dir="ltr" lang="de">${esc((lower && lower.name) || '')}</bdi>.`;
    } else {
      el.voiceNote.innerHTML = '<span>Озвучка Google — один голос для обоих персонажей.</span>';
    }
  }

  /* ── Озвучка ── */

  function paintSay(line) {
    const button = line.querySelector('.dlg-say');
    const canStop = line.classList.contains('is-speaking') || playing === Number(line.dataset.i);
    if (button.classList.contains('is-on') === canStop) return;
    button.classList.toggle('is-on', canStop);
    const label = canStop ? 'Остановить озвучку' : 'Озвучить реплику';
    button.setAttribute('aria-label', label);
    button.title = label;
    button.querySelector('.dlg-say-badge use').setAttribute('href', canStop ? '#dlg-icon-stop' : '#dlg-icon-play');
  }

  function markSound(item, audible) {
    const line = (speakBox || el.lines).querySelector(`.dlg-line[data-i="${item.idx}"]`);
    if (!line) return;
    line.classList.toggle('is-speaking', audible);
    paintSay(line);
    if (audible && line.scrollIntoView) {
      const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      try { line.scrollIntoView({ block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth' }); }
      catch (e) { line.scrollIntoView(false); }
    }
  }

  function paintPlay() {
    const on = playing === 'all';
    el.play.classList.toggle('is-on', on);
    el.playIco.setAttribute('href', on ? '#dlg-icon-stop' : '#dlg-icon-play');
    el.playLabel.textContent = on ? 'Стоп' : 'Слушать диалог';
    el.lines.querySelectorAll('.dlg-line').forEach(paintSay);
    if (speakBox && speakBox !== el.lines && speakBox.isConnected) speakBox.querySelectorAll('.dlg-line').forEach(paintSay);
  }

  function stopSpeech() {
    if (playing === null) return;
    playing = null;
    try { ReaderSpeak.stop(); } catch (e) {}
    paintPlay();
  }

  // kind: 'all' | номер реплики | 'scene'; onDone — для режима роли
  // (js/scenes.js ждёт конца реплики); box — где подсвечивать. true — запустилось
  function speakLines(from, to, kind, onDone, box) {
    if (!dialog || typeof ReaderSpeak === 'undefined') return false;
    const plan = voicePlan();
    const seq = dialog.lines.slice(from, to).map((ln, k) => ({
      text: ln.de,
      idx: from + k,
      who: ln.s,
      tts: Object.assign({}, plan[ln.s] || (ln.s === 'A' ? plan.A : plan.B))
    }));
    try { ReaderSpeak.stop(); } catch (e) {}
    speakBox = box || el.lines;
    playing = kind;
    paintPlay();
    paintVoiceNote();
    const started = ReaderSpeak.run(seq, {
      kind: 'dialog',
      rate: RATE[dialog.level] || 0.9,
      gap: GAP_MS,
      preload: true,
      onSound: markSound,
      onDone: () => {
        // onDone приходит и при остановке; чужую очередь (уже новую) не трогаем
        if (playing !== kind) return;
        playing = null;
        paintPlay();
        if (onDone) onDone();
      }
    });
    if (!started) { playing = null; paintPlay(); }
    return !!started;
  }

  function togglePlay() {
    if (playing === 'all') { stopSpeech(); return; }
    speakLines(0, dialog ? dialog.lines.length : 0, 'all');
  }

  function sayLine(i, box) {
    if (playing === i || (box || el.lines).querySelector(`.dlg-line.is-speaking[data-i="${i}"]`)) { stopSpeech(); return; }
    speakLines(i, i + 1, i, null, box);
  }

  /* ── События ── */

  function onClick(e) {
    const retry = e.target.closest('[data-retry]');
    if (retry) { e.preventDefault(); if (view.name === 'dialog') openDialog(view.id); else load(); return; }
    const lv = e.target.closest('[data-level]');
    if (lv) {
      e.preventDefault();
      if (lv.classList.contains('is-soon')) { toast('Диалоги этого уровня скоро появятся'); return; }
      go({ name: 'level', level: lv.dataset.level });
      return;
    }
    const dl = e.target.closest('[data-dialog]');
    if (dl) { e.preventDefault(); go({ name: 'dialog', id: dl.dataset.dialog }); return; }
    const say = e.target.closest('[data-say]');
    if (say) {
      e.preventDefault();
      // в чате роли, пока звучит очередь сцены, повтор не перебивает её
      const chat = say.closest('.scn-chat');
      if (chat && playing === 'scene') return;
      sayLine(Number(say.dataset.say), chat || null);
      return;
    }
    if (view.name === 'dialog' && isScene(dialog) && typeof Scenes !== 'undefined' && Scenes.onClick(e)) {
      e.preventDefault();
      return;
    }
    // нажатие на реплику открывает её перевод (когда общий перевод скрыт)
    const bubble = e.target.closest('.dlg-bubble');
    if (bubble && !e.target.closest('a')) bubble.parentNode.classList.toggle('tr-open');
  }

  function toast(msg) {
    if (typeof ReaderSpeak !== 'undefined' && ReaderSpeak.toast) ReaderSpeak.toast(msg);
  }

  function showStatus(html) {
    const box = view.name === 'level' ? el.list : view.name === 'dialog' ? el.lines : el.levels;
    el.levels.setAttribute('aria-busy', 'false');
    box.innerHTML = html;
  }

  function load() {
    showStatus('<div class="news-loading"><span class="rd-spinner"></span><span>Загружаем диалоги</span></div>');
    return fetch(INDEX_URL, { cache: 'no-cache' })
      .then(r => { if (!r.ok) throw new Error(INDEX_URL + ': HTTP ' + r.status); return r.json(); })
      .then(data => {
        items = (data && Array.isArray(data.items) ? data.items : []).filter(it => it && it.id && LEVEL[it.level]
          && (it.level !== SCENES.id || typeof Scenes !== 'undefined'));
        loaded = true;
        show(view);
      })
      .catch(err => {
        console.error('[Dialogs] оглавление не загрузилось:', err);
        showStatus(`<div class="news-error"><b>Не удалось загрузить диалоги.</b>
          <span>Проверьте соединение и попробуйте снова.</span>
          <button class="news-btn" type="button" data-retry>Повторить</button>
          <small>${esc(err && err.message ? err.message : String(err))}</small></div>`);
      });
  }

  function init() {
    const $ = id => document.getElementById(id);
    el = {
      hub: $('dlgHub'), levels: $('dlgLevels'),
      level: $('dlgLevel'), list: $('dlgList'),
      levelBadge: $('dlgLevelBadge'), levelTitle: $('dlgLevelTitle'), levelSub: $('dlgLevelSub'), levelIntro: $('dlgLevelIntro'),
      cast: $('scnCast'), scnTabs: $('scnTabs'), scnPane: $('scnPane'), controls: $('dlgControls'),
      view: $('dlgView'), counter: $('dlgCounter'), figure: $('dlgFigure'),
      levelChip: $('dlgLevelChip'), title: $('dlgTitle'), titleTr: $('dlgTitleTr'), situation: $('dlgSituation'),
      play: $('dlgPlay'), trToggle: $('dlgTrToggle'), tone: $('dlgTone'), voiceNote: $('dlgVoiceNote'),
      lines: $('dlgLines'), prev: $('dlgPrev'), next: $('dlgNext')
    };
    if (!el.hub || !el.view) return;
    el.playIco = el.play.querySelector('use');
    el.playLabel = el.play.querySelector('.dlg-play-label');

    const app = $('dlgApp');
    app.addEventListener('click', onClick);
    app.addEventListener('error', onImgError, true);   // error картинок не всплывает
    $('dlgToHub').addEventListener('click', up);
    $('dlgToLevel').addEventListener('click', up);
    el.play.addEventListener('click', togglePlay);
    el.prev.addEventListener('click', () => neighbour(-1));
    el.next.addEventListener('click', () => neighbour(1));
    el.trToggle.addEventListener('click', () => {
      writeStore(TR_KEY, trOn() ? '0' : '1');
      el.lines.querySelectorAll('.tr-open').forEach(li => li.classList.remove('tr-open'));
      paintTr();
    });
    el.tone.addEventListener('click', () => {
      writeStore(TONE_KEY, toneOn() ? '0' : '1');
      stopSpeech();
      paintVoiceNote();
    });
    paintTr();

    window.addEventListener('popstate', onPopState);
    // ушли со страницы или свернули приложение — замолкаем
    window.addEventListener('pagehide', stopSpeech);
    document.addEventListener('visibilitychange', () => { if (document.hidden) stopSpeech(); });
    // голоса браузера приходят асинхронно — подпись обновляем
    try {
      if (window.speechSynthesis && window.speechSynthesis.addEventListener) {
        window.speechSynthesis.addEventListener('voiceschanged', () => { if (playing === null) paintVoiceNote(); });
      }
    } catch (e) { /* старый движок */ }
    // SDK Telegram подгружается асинхронно (js/telegram.js)
    document.addEventListener('dm:tg-ready', syncTgBack);

    view = viewFromHash();
    setUrl(view, 'replace');
    show(view);
    load();
  }

  return {
    init, up, go, stop: stopSpeech,
    get view() { return view; }, get dialog() { return dialog; }, get playing() { return playing; },
    voicePlan, levels: LEVELS, scenes: SCENES
  };
})();

document.addEventListener('DOMContentLoaded', () => Dialogs.init());
