/* ═══════════════════════════════════════════════
   js/access.js — платный доступ (этап 1, «мягкий пейвол»)

   Одна точка проверки на клиенте: Access.can(key) / Access.allow(key).
   Ключ контента — «<раздел>:<id>»: lesson:a1-01, dialog:a1-01, book:kafka,
   news:<slug>, history:<slug>, holiday:<slug>, land:<земля>, fs:<юнит>,
   lid:<режим>, idiom:<id>, grammar:<тема>, vocab, review. Правила бесплатного — data/access.json
   (тот же файл читает api/payments.py).

   Права и платежи — только на сервере (/api/access, /api/invoice): доступ
   выдаёт successful_payment, а не колбэк openInvoice. Здесь — замок в UI:
     • права приходят из /api/access (или поля access ответа /api/progress,
       см. js/cloud-sync.js) и кэшируются в localStorage только для офлайна;
       при каждом запуске в Telegram сверяемся с сервером заново;
     • вне Telegram (браузер, PWA с иконки) initData нет — там права
       спрашиваем по токену из Telegram (dm_access_token): «Открыть в
       браузере» передаёт его в #dmt=…; без токена сервер видит анонима,
       и legacy с покупателями получали замки;
     • iPhone-ярлык живёт отдельно от Safari, токен из адреса туда не
       доходит — там «Войти через Telegram»: код входа → бот → кнопка
       подтверждения → токен по коду (POST /api/access {login});
     • пока платный доступ не запущен (сервер: launched=false) — всё открыто;
     • прав ещё нет ни в кэше, ни от сервера — открыто (fail-open): старый
       пользователь (legacy) не должен увидеть замок «на всякий случай»;
     • замки на карточках — по DOM (как в js/ar-trial.js): ссылки на уроки,
       data-dialog, data-book-id, data-news, data-history-open, data-holiday,
       data-land, data-unit, data-mode (LiD); клики по закрытому перехватываем;
     • проверка стоит и в точках открытия (диалог, ридер, юнит автошколы,
       земля, режим LiD) и в каждом уроке — на случай прямой ссылки, закладки
       или урока из кэша Service Worker: решение принимается до показа.
   «Скоро по-арабски» (.ar-soon из ar-trial.js) важнее замка: такие элементы
   не трогаем, а клик, который уже обработал ar-trial, пропускаем.

   Этап 2 (контент с сервера) меняет только то, как здесь получается
   разрешение, — вызовы Access.can/allow в модулях остаются прежними.
   ═══════════════════════════════════════════════ */
(function () {
  'use strict';

  var API = 'https://deutsch-meister-puce.vercel.app/api/';
  var STORE = 'dm_access';            // {uid, s: состояние} — последнее, что сказал сервер
  var CFG_STORE = 'dm_access_cfg';    // {cfg, orders: {раздел: порядок id}}
  var TOKEN = 'dm_access_token';      // {uid, t}: токен прав для браузера и PWA
  var LOGIN = 'dm_access_login';      // {c, ts}: код входа через бота, ждём подтверждения
  var LOGIN_TTL = 600000, LOGIN_POLL = 2500;
  var CHECKED = 'dm_access_checked';  // sessionStorage: сверено с сервером в этом запуске
  var FRESH = 'dm_access_fresh';      // sessionStorage: конфиг и порядки обновлены
  var POLL_MS = 1500, POLL_MAX = 30000;
  // где лежит порядок для правила {"first": N}
  var INDEX = {
    book: ['books', 'books'], news: ['news', 'items'], history: ['history', 'chapters'],
    holiday: ['holidays', 'items'], land: ['laender', 'items'], fs: ['fahrschule', 'topics'],
    idiom: ['idioms', 'items']
  };
  var LESSON = /lessons\/(a1|a2|b1|b2)\/lesson-(\d+)\//;

  var me = document.currentScript;
  var src = me ? me.getAttribute('src') : 'js/access.js';
  var base = src.replace(/js\/access\.js.*$/, '');
  var path = location.pathname;
  var page = /\/(books|news|history|holidays|laender|fahrschule|dialogs|lid|idioms|grammar)\.html$/.exec(path);
  page = page ? page[1] : '';
  var READER = { books: 'book', news: 'news', history: 'history', holidays: 'holiday', laender: 'land' };

  /* ── хранилище ── */
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* приватный режим */ } }
  function ssGet(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function ssSet(k, v) { try { sessionStorage.setItem(k, v); } catch (e) { /* нет storage */ } }

  function t(s) { return window.I18N && I18N.t ? I18N.t(s) : s; }

  /* ── Telegram ── */
  function initData() {
    if (window.I18N && typeof I18N.initData === 'function') return I18N.initData();
    var wa = window.Telegram && window.Telegram.WebApp;
    return (wa && wa.initData) || '';
  }
  function userId() {
    try {
      var u = JSON.parse(new URLSearchParams(initData()).get('user') || 'null');
      return u && u.id ? String(u.id) : '0';
    } catch (e) { return '0'; }
  }
  var tgUid = userId();             // '0' — браузер вне Telegram
  function inTelegram() { return tgUid !== '0'; }

  // токен прав, пришедший из Telegram в адресе (#dmt=…), — в хранилище,
  // а из адреса убираем, чтобы не попал в закладку или скриншот
  (function () {
    try {
      var h = new URLSearchParams(location.hash.slice(1)), tok = h.get('dmt');
      if (!tok) return;
      if (/^\d+\.[0-9a-f]{32}$/.test(tok)) lsSet(TOKEN, { uid: tok.split('.')[0], t: tok });
      h.delete('dmt');
      var rest = h.toString();
      history.replaceState(history.state, '', location.pathname + location.search + (rest ? '#' + rest : ''));
    } catch (e) { /* старый браузер */ }
  })();
  var token = inTelegram() ? null : lsGet(TOKEN);
  var uid = inTelegram() ? tgUid : (token && token.uid) || '0';

  /* ── состояние ── */
  var saved = lsGet(STORE);
  var state = saved && saved.uid === uid ? saved.s : null;
  var cfgStore = lsGet(CFG_STORE) || {};
  var cfg = cfgStore.cfg || null;
  var orders = cfgStore.orders || {};
  var unreachable = {};               // раздел, чей index.json не загрузился (офлайн)

  function setState(res) {
    if (!res || typeof res.launched !== 'boolean') return;
    if (res.token && inTelegram()) lsSet(TOKEN, { uid: uid, t: res.token });
    var prev = JSON.stringify(state);
    state = {
      launched: res.launched, legacy: !!res.legacy, products: res.products || [],
      product: res.product, price: res.price, prices: res.prices || {},
      earlyBird: !!res.earlyBird, earlyBirdUntil: res.earlyBirdUntil || null, bot: res.bot
    };
    lsSet(STORE, { uid: uid, s: state });
    if (JSON.stringify(state) !== prev) apply();
  }

  function saveCfg() { lsSet(CFG_STORE, { cfg: cfg, orders: orders }); }

  function owns() {
    return !!(state && cfg && state.products && state.products.indexOf(cfg.product) >= 0);
  }

  /* ── правила (зеркало api/payments.py: is_free / has_access) ── */
  function glob(pattern, value) {
    var rx = String(pattern).split('*').map(function (p) {
      return p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }).join('.*');
    return new RegExp('^' + rx + '$').test(String(value));
  }
  function split(key) {
    var s = String(key || ''), i = s.indexOf(':');
    return i < 0 ? { section: s, id: '' } : { section: s.slice(0, i), id: s.slice(i + 1) };
  }
  function premium(key) {
    return (cfg.premium_for_all || []).some(function (p) { return glob(p, key); });
  }
  // true / false, или null — нужен порядок раздела, а его ещё нет
  function isFree(key) {
    var k = split(key);
    var rule = (cfg.free || {})[k.section];
    if (!rule) return false;
    if (Array.isArray(rule)) return rule.some(function (p) { return glob(p, k.id); });
    var n = Number(rule.first) || 0;
    if (n <= 0 || !INDEX[k.section]) return false;
    var ord = orders[k.section];
    if (!ord) return unreachable[k.section] ? true : null;
    var head = ord.slice(0, n);
    if (k.section === 'fs') return head.some(function (units) { return units.indexOf(k.id) >= 0; });
    return head.indexOf(k.id) >= 0;
  }

  // 'open' | 'locked' | 'wait' (нет порядка раздела — догружаем)
  function verdict(key) {
    if (!state || !state.launched || !cfg || !key) return 'open';
    if (owns()) return 'open';
    if (state.legacy && !premium(key)) return 'open';
    var free = isFree(key);
    if (free === null) return 'wait';
    return free ? 'open' : 'locked';
  }

  function can(key) { return verdict(key) !== 'locked'; }

  /* ── загрузка конфига и порядков ── */
  function getJson(url) {
    return fetch(base + url, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  function orderOf(section, data) {
    var items = (data && data[INDEX[section][1]]) || [];
    if (section === 'land') {
      var out = [];
      items.forEach(function (it) { if (it.land && out.indexOf(it.land) < 0) out.push(it.land); });
      return out;
    }
    if (section === 'fs') return items.map(function (tp) { return tp.units || []; });
    return items.map(function (it) { return it.id; }).filter(Boolean);
  }

  var loading = {};
  function loadOrder(section) {
    if (!INDEX[section]) return Promise.resolve();
    if (!loading[section]) {
      loading[section] = getJson('data/' + INDEX[section][0] + '/index.json').then(function (data) {
        orders[section] = orderOf(section, data);
        saveCfg();
        apply();
      }).catch(function () {
        // офлайн и порядка нет даже в кэше — не держим человека замком
        unreachable[section] = true;
        loading[section] = null;
      });
    }
    return loading[section];
  }

  function loadConfig() {
    return getJson('data/access.json').then(function (data) {
      cfg = data;
      // новости сменяются: порядок разделов обновляем раз за запуск
      if (ssGet(FRESH) !== '1') { orders = {}; ssSet(FRESH, '1'); }
      saveCfg();
      apply();
    }).catch(function () { /* офлайн — работаем по кэшу */ });
  }

  /* ── сервер ── */
  function post(route, body) {
    return fetch(API + route, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ initData: initData() }, body || {}))
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { j.status = r.status; return j; });
    });
  }

  function refresh(force) {
    if (!force && ssGet(CHECKED) === uid) return Promise.resolve(state);
    var anon = function () {
      return fetch(API + 'access', { cache: 'no-store' }).then(function (r) { return r.json(); });
    };
    var req = inTelegram() ? post('access')
      : token ? post('access', { token: token.t }).then(function (res) {
        if (res.status !== 401) return res;
        // токен не принят (сменился ключ) — забываем и спрашиваем как аноним
        try { localStorage.removeItem(TOKEN); } catch (e) { /* нет storage */ }
        token = null;
        return anon();
      })
      : anon();
    return req.then(function (res) {
      if (res && res.ok) { setState(res); ssSet(CHECKED, uid); }
      return state;
    }).catch(function () { return state; });
  }

  // ответ /api/progress уже несёт права — лишний запрос не нужен
  function ingest(access) {
    if (!access || typeof access.launched !== 'boolean') return;
    setState(access);
    ssSet(CHECKED, uid);
  }

  function track(event, key) {
    if (!inTelegram()) return;
    try {
      fetch(API + 'event', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
        body: JSON.stringify({ initData: initData(), event: event, section: split(key).section })
      }).catch(function () { /* статистика не важнее урока */ });
    } catch (e) { /* старый WebView без keepalive */ }
  }

  /* ── ключи по разметке ── */
  var SEL = 'a[href], [data-dialog], [data-book-id], [data-dict-id], [data-news], [data-history-open], ' +
    '[data-holiday], [data-land], [data-open], [data-unit], [data-mode]';

  function lessonKey(href) {
    var m = String(href || '').match(LESSON);
    return m ? 'lesson:' + m[1] + '-' + m[2] : null;
  }

  function keyOf(el) {
    var d = el.dataset || {};
    if (d.dialog) return 'dialog:' + d.dialog;
    if (d.bookId || d.dictId) return 'book:' + (d.bookId || d.dictId);
    if (d.news) return 'news:' + d.news;
    if (d.historyOpen) return 'history:' + d.historyOpen;
    if (d.holiday) return 'holiday:' + d.holiday;
    if (page === 'laender' && (d.land || d.open) && el.matches('.ld-card, [data-open]')) return 'land:' + (d.land || d.open);
    if (d.unit) return 'fs:' + d.unit;
    if (page === 'lid' && d.mode) return 'lid:' + d.mode;
    if (page === 'idioms' && /^#i=/.test(el.getAttribute('href') || '')) return 'idiom:' + el.getAttribute('href').slice(3);
    if (page === 'grammar' && /^#t=/.test(el.getAttribute('href') || '')) return 'grammar:' + el.getAttribute('href').slice(3);
    // el.href — уже разрешённый адрес: в меню урока ссылки своего уровня
    // относительные (../lesson-05/index.html), уровня в них нет
    if (el.tagName === 'A') return lessonKey(el.href);
    return null;
  }

  // ридер открывает книги, новости, главы истории, праздники и тексты земель
  function readerKey(id) {
    var section = READER[page];
    if (!section) return null;
    return section + ':' + (section === 'land' ? String(id).replace(/-b[12]$/, '') : id);
  }

  /* ── замки на карточках ── */
  function anyLocks() {
    return !!(state && state.launched && cfg && !owns() &&
      !(state.legacy && !(cfg.premium_for_all || []).length));
  }

  function markLocks() {
    var els = anyLocks() ? document.querySelectorAll(SEL) : [], want = [];
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.closest('.acc-modal') || el.hasAttribute('data-dict-id')) continue;
      var key = keyOf(el);
      if (!key) continue;
      var v = verdict(key);
      if (v === 'wait') { loadOrder(split(key).section); continue; }
      var host = el.closest('.lib-card') || el;
      if (v === 'locked' && !host.closest('.ar-soon')) want.push(host);
    }
    var had = document.querySelectorAll('.acc-locked');
    for (var j = 0; j < had.length; j++) {
      if (want.indexOf(had[j]) < 0) unlock(had[j]);
    }
    want.forEach(lock);
  }

  // Куда ставить значок, чтобы он не закрывал текст: на место стрелки «›»
  // или статуса строки; на обложку или фото; иначе — в угол карточки
  var SLOT = '.lesson-status, .dlg-item-go, .hi-status, .ld-go, .fs-row-state';
  var MEDIA = '.nc-media';
  var AFTER = '.lib-card [data-book-id]';   // книга: «Читать →» 🔒
  var SELF_AFTER = '.v-lesson, #vsLesson, .id-nav a';

  function lock(el) {
    if (el.classList.contains('acc-locked')) return;
    el.classList.add('acc-locked');
    // строчная ссылка и клетка календаря — без значка, клик всё равно перехватим
    if (getComputedStyle(el).display === 'inline' || el.classList.contains('hd-day')) return;
    var b = document.createElement('span');
    b.className = 'acc-lock';
    b.innerHTML = '<span aria-hidden="true">🔒</span><span class="sr-only">Полный доступ</span>';
    // кнопка («Начать экзамен») и маленькие ссылки на урок в словаре (чип «A2·01»,
    // «Открыть урок» в карточке слова) — значок в строку после надписи
    var after = (el.tagName === 'BUTTON' && !el.children.length) || el.matches(SELF_AFTER) ? el : el.querySelector(AFTER);
    if (after) {
      b.classList.add('acc-lock-inline', 'acc-lock-after');
      after.appendChild(b);
      return;
    }
    var slot = el.querySelector(SLOT);
    if (slot) {
      slot.classList.add('acc-slot');
      b.classList.add('acc-lock-inline');
      slot.appendChild(b);
      return;
    }
    var host = el.querySelector(MEDIA) || el;
    if (host !== el) b.classList.add('acc-lock-media');
    if (getComputedStyle(host).position === 'static') host.classList.add('acc-rel');
    host.appendChild(b);
  }

  function unlock(el) {
    el.classList.remove('acc-locked', 'acc-rel');
    var marks = el.querySelectorAll('.acc-lock, .acc-slot, .acc-rel');
    for (var i = 0; i < marks.length; i++) {
      if (marks[i].classList.contains('acc-lock')) marks[i].remove();
      else marks[i].classList.remove('acc-slot', 'acc-rel');
    }
  }

  var markQueued = false;
  function scheduleMarks() {
    if (markQueued) return;
    markQueued = true;
    requestAnimationFrame(function () { markQueued = false; markLocks(); });
  }

  /* ── урок по прямой ссылке ── */
  var pageKey = lessonKey(path);

  function gatePage() {
    if (!pageKey) return;
    var locked = verdict(pageKey) === 'locked';
    document.documentElement.classList.toggle('acc-page-locked', locked);
    if (locked && !(modal && modal.page)) showPaywall(pageKey, true);
    if (!locked && modal && modal.page) closeModal();
  }

  function apply() {
    if (!document.body) return;     // до разметки: init() вызовет ещё раз
    gatePage();
    scheduleMarks();
  }

  /* ── пейвол ── */
  var modal = null, lastFocus = null;

  function berlinDate(ms) {
    try {
      return new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric' })
        .format(new Date(ms));
    } catch (e) {
      var d = new Date(ms + 3600000);
      return ('0' + d.getUTCDate()).slice(-2) + '.' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '.' + d.getUTCFullYear();
    }
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function botUrl() { return 'https://t.me/' + ((state && state.bot) || (cfg && cfg.bot) || 'GermanMorningBot'); }

  function priceHtml() {
    var s = state || {}, pr = s.prices || {};
    var now = '<span class="acc-now" dir="ltr">' + esc(s.price) + ' ⭐</span>';
    if (!s.earlyBird || !s.earlyBirdUntil) return '<div class="acc-price">' + now + '</div>';
    return '<div class="acc-price">' + now +
      ' <s class="acc-old" dir="ltr">' + esc(pr.regular) + ' ⭐</s></div>' +
      '<p class="acc-until"><span>Цена со скидкой действует до</span> <b dir="ltr">' +
      esc(berlinDate(s.earlyBirdUntil)) + '</b>.<br><span>Потом —</span> <b dir="ltr">' + esc(pr.regular) + ' ⭐</b>.</p>';
  }

  function cardHtml(isPage) {
    var buy = inTelegram()
      ? '<button type="button" class="dm-btn stars acc-buy"><span>Купить</span> · <b dir="ltr">' +
        esc(state.price) + ' ⭐</b></button>'
      : token
        // уже вошли — этого материала в правах нет, купить можно только в Telegram
        ? '<p class="acc-outside">Откройте курс в Telegram, чтобы получить полный доступ.</p>' +
          '<a class="dm-btn stars acc-tg" href="' + esc(botUrl()) + '" target="_blank" rel="noopener">Открыть в Telegram</a>'
        : '<p class="acc-outside">Уже занимаетесь в Telegram или купили доступ? Войдите — и здесь откроется всё, что доступно вам там.</p>' +
          '<button type="button" class="dm-btn stars acc-login">Войти через Telegram</button>' +
          '<a class="dm-btn-ghost acc-tg" href="' + esc(botUrl()) + '" target="_blank" rel="noopener">Купить в Telegram</a>';
    return '<div class="dm-card acc-card">' +
      '<button type="button" class="dm-close acc-close" aria-label="Закрыть">✕</button>' +
      '<div class="dm-emoji" aria-hidden="true">🔓</div>' +
      '<div class="dm-title" id="accTitle">Полный доступ навсегда</div>' +
      '<p class="dm-text acc-lead">Этот материал входит в полный доступ. Один платёж — и открыт весь курс, включая всё, что появится позже.</p>' +
      '<ul class="acc-list">' +
        '<li><span aria-hidden="true">📚</span><span>Все уроки A1–B2 с упражнениями и озвучкой</span></li>' +
        '<li><span aria-hidden="true">💬</span><span>Все диалоги A2–B2 и все идиомы</span></li>' +
        '<li><span aria-hidden="true">📖</span><span>Книги, новости, история Германии и праздники</span></li>' +
        '<li><span aria-hidden="true">🗺️</span><span>Все 16 земель Германии</span></li>' +
        '<li><span aria-hidden="true">🚗</span><span>Автошкола и пробный экзамен</span></li>' +
        '<li><span aria-hidden="true">📝</span><span>Тест Leben in Deutschland: все вопросы и экзамен</span></li>' +
      '</ul>' +
      (inTelegram() ? priceHtml() : '') +
      buy +
      '<p class="dm-note acc-status" role="status" aria-live="polite"></p>' +
      '<button type="button" class="dm-btn-ghost acc-later">' + (isPage ? 'На главную' : 'Не сейчас') + '</button>' +
      (inTelegram() ? '<p class="dm-note acc-terms"><span>Оплата звёздами Telegram, один раз. Условия — в боте:</span> ' +
        '<bdi dir="ltr">/terms</bdi></p>' : '') +
    '</div>';
  }

  function showPaywall(key, isPage) {
    closeModal(true);
    lastFocus = document.activeElement;
    var box = document.createElement('div');
    box.className = 'dm-modal acc-modal' + (isPage ? ' acc-modal-page' : '');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-labelledby', 'accTitle');
    box.innerHTML = cardHtml(isPage);
    document.body.appendChild(box);
    modal = { el: box, key: key, page: !!isPage };
    box.addEventListener('click', function (e) {
      if (e.target === box && !isPage) { closeModal(); return; }
      if (e.target.closest('.acc-buy')) { buy(); return; }
      if (e.target.closest('.acc-login')) { login(); return; }
      if (e.target.closest('.acc-retry')) { pollPaid(Date.now()); return; }
      if (e.target.closest('.acc-tg')) { track('paywall_click', key); return; }
      if (e.target.closest('.acc-close, .acc-later')) {
        if (isPage) location.href = base + 'index.html';
        else closeModal();
      }
    });
    requestAnimationFrame(function () {
      box.classList.add('show');
      var f = box.querySelector('.acc-buy, .acc-login, .acc-tg, .acc-later');
      if (f) try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); }
    });
    track('paywall_view', key);
  }

  function closeModal(silent) {
    if (!modal) return;
    var box = modal.el;
    modal = null;
    box.classList.remove('show');
    setTimeout(function () { box.remove(); }, silent ? 0 : 300);
    if (!silent && lastFocus && lastFocus.focus) try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* узел уже убран */ }
  }

  function status(text, retry, cmd) {
    if (!modal) return;
    var el = modal.el.querySelector('.acc-status');
    el.innerHTML = '<span>' + esc(t(text)) + '</span>' +
      (cmd ? ' <bdi dir="ltr">' + esc(cmd) + '</bdi>' : '') +
      (retry ? ' <button type="button" class="acc-retry">' + esc(t('Проверить ещё раз')) + '</button>' : '');
  }

  function busy(on) {
    var b = modal && modal.el.querySelector('.acc-buy');
    if (b) { b.disabled = on; b.classList.toggle('is-busy', on); }
  }

  function haptic(kind) {
    try { window.Telegram.WebApp.HapticFeedback.notificationOccurred(kind); } catch (e) { /* не Telegram */ }
  }

  function buy() {
    if (!modal) return;
    var key = modal.key;
    track('paywall_click', key);
    busy(true);
    status('Готовим счёт…');
    var lang = window.I18N ? I18N.lang : 'ru';
    post('invoice', { lang: lang }).then(function (res) {
      if (res.ok && res.link) return openInvoice(res.link, key);
      if (res.error === 'already_owned') { if (res.access) setState(res.access); return refresh(true).then(done); }
      if (res.error === 'not_launched') { refresh(true); closeModal(); return; }
      busy(false);
      status('Не удалось открыть оплату. Проверьте интернет и попробуйте ещё раз.');
    }).catch(function () {
      busy(false);
      status('Не удалось открыть оплату. Проверьте интернет и попробуйте ещё раз.');
    });
  }

  function openInvoice(link, key) {
    var wa = window.Telegram && window.Telegram.WebApp;
    track('invoice_open', key);
    status('');
    if (!wa || typeof wa.openInvoice !== 'function') {
      // старый клиент: счёт откроется чатом с ботом
      if (wa && typeof wa.openTelegramLink === 'function') wa.openTelegramLink(link);
      else window.open(link, '_blank', 'noopener');
      busy(false);
      status('Оплатите счёт в Telegram и вернитесь сюда.', true);
      return;
    }
    wa.openInvoice(link, function (st) {
      busy(false);
      if (st === 'paid') { track('invoice_paid', key); pollPaid(Date.now()); }
      else if (st === 'failed') { track('invoice_failed', key); status('Оплата не прошла. Попробуйте ещё раз.'); haptic('error'); }
      else if (st === 'cancelled') { track('invoice_cancelled', key); status(''); }
    });
  }

  /* ── вход вне Telegram через бота ── */
  var loginTimer = null;

  // 24 случайных символа [A-Za-z0-9_-] — то, что пропускает параметр /start
  function newCode() {
    var a = new Uint8Array(24), abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', out = '';
    crypto.getRandomValues(a);
    for (var i = 0; i < a.length; i++) out += abc[a[i] & 63];
    return out;
  }

  function login() {
    var code = newCode();
    lsSet(LOGIN, { c: code, ts: Date.now() });
    var url = botUrl() + '?start=web_' + code;
    if (!window.open(url, '_blank')) location.href = url;
    status('Подтвердите вход в боте и вернитесь сюда.');
    pollLogin();
  }

  function pendingLogin() {
    var v = lsGet(LOGIN);
    return v && v.c && Date.now() - v.ts < LOGIN_TTL ? v : null;
  }

  function pollLogin() {
    clearTimeout(loginTimer);
    var p = pendingLogin();
    if (!p || inTelegram()) return;
    // в фоне (человек в Telegram) не спрашиваем — проверим при возвращении
    if (document.visibilityState === 'hidden') return;
    post('access', { login: p.c }).then(function (res) {
      if (res.status === 202) { loginTimer = setTimeout(pollLogin, LOGIN_POLL); return; }
      try { localStorage.removeItem(LOGIN); } catch (e) { /* нет storage */ }
      if (!res.ok || !res.token) { status('Не получилось войти. Попробуйте ещё раз.'); return; }
      var tuid = res.token.split('.')[0];
      lsSet(TOKEN, { uid: tuid, t: res.token });
      token = { uid: tuid, t: res.token };
      uid = tuid;
      setState(res);
      ssSet(CHECKED, uid);
      apply();
      if (modal && !modal.page && verdict(modal.key) === 'open') closeModal();
      else status('Вход выполнен, но этот материал входит в полный доступ.');
      toast(t('✅ Вы вошли через Telegram'));
    }).catch(function () { loginTimer = setTimeout(pollLogin, LOGIN_POLL * 2); });
  }

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && pendingLogin()) pollLogin();
  });

  // 'paid' от клиента — только сигнал «пора спросить сервер»: права выдаёт
  // successful_payment на сервере, и только он
  function pollPaid(startedAt) {
    busy(true);
    status('Оплата прошла. Открываем доступ…');
    refresh(true).then(function () {
      if (owns()) { done(); return; }
      if (Date.now() - startedAt > POLL_MAX) {
        busy(false);
        status('Оплата получена, доступ откроется в течение минуты. Если нет — напишите в бот:', true, '/paysupport');
        return;
      }
      setTimeout(function () { pollPaid(startedAt); }, POLL_MS);
    });
  }

  function done() {
    if (!owns()) return;
    haptic('success');
    closeModal();
    apply();
    toast(t('🎉 Полный доступ открыт. Приятной учёбы!'));
  }

  function toast(text) {
    var old = document.querySelectorAll('.dm-toast');
    for (var i = 0; i < old.length; i++) old[i].remove();
    var el = document.createElement('div');
    el.className = 'dm-toast';
    el.setAttribute('role', 'status');
    el.textContent = text;
    document.body.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('show'); });
    setTimeout(function () { el.classList.remove('show'); setTimeout(function () { el.remove(); }, 300); }, 3200);
  }

  /* ── проверка в точках открытия ── */
  // true — можно открывать. false — показан пейвол (или «проверяем доступ»):
  // если раздел ещё догружается, retry() вызовется сам, когда станет можно.
  // Самое первое открытие: прав и правил ещё нет, а список раздела уже пришёл
  // из памяти. Открывать закрытое нельзя — ждём ответа, но не дольше FIRST_MS:
  // без сети человек не должен упереться в пустоту.
  var FIRST_MS = 2500, settled = false, settle;
  var first = new Promise(function (r) { settle = r; });
  first.then(function () { settled = true; });

  function allow(key, retry) {
    if (retry && !settled && (!cfg || !state)) {
      first.then(function () { if (allow(key, retry)) retry(); });
      return false;
    }
    var v = verdict(key);
    if (v === 'open') return true;
    if (v === 'locked') { showPaywall(key); return false; }
    loadOrder(split(key).section).then(function () {
      if (verdict(key) === 'locked') showPaywall(key);
      else if (retry) retry();
    });
    return false;
  }

  /* ── старт ── */
  // урок, который точно закрыт по кэшу, прячем до первой отрисовки
  if (pageKey && verdict(pageKey) === 'locked') document.documentElement.classList.add('acc-page-locked');

  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || !state || !state.launched) return;
    var el = e.target && e.target.closest ? e.target.closest(SEL) : null;
    if (!el || el.closest('.ar-soon, .acc-modal')) return;
    var key = keyOf(el);
    if (!key || verdict(key) === 'open') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    allow(key, function () { el.click(); });
  }, true);

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && modal && !modal.page) closeModal();
  });

  function init() {
    apply();
    // На страницах с облачной синхронизацией права приходят в ответе
    // /api/progress (Access.ingest) — свой запрос, только если его не было.
    // Без кэша не ждём: новому пользователю замок нужен сразу.
    var viaSync = !!document.querySelector('script[src*="cloud-sync.js"]');
    setTimeout(function () { Promise.all([config, refresh(false)]).then(settle); }, viaSync && state ? 2500 : 0);
    setTimeout(settle, FIRST_MS);
    // вернулись из бота, а iOS успел перезапустить приложение
    if (pendingLogin()) pollLogin();
    new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) {
        if (list[i].addedNodes.length) { scheduleMarks(); return; }
      }
    }).observe(document.body, { childList: true, subtree: true });
  }

  var config = ssGet(FRESH) !== '1' || !cfg ? loadConfig() : null;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.Access = {
    can: can,
    allow: allow,
    readerKey: readerKey,
    ingest: ingest,
    refresh: function () { return refresh(true); },
    // для «Открыть в браузере» (js/install-app.js)
    token: function () { var v = lsGet(TOKEN); return v && v.uid === uid ? v.t : null; },
    state: function () { return state; },
    _verdict: verdict
  };
})();
