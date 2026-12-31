/* Shared theme helpers for all static shells.
   dm_theme пишется только при явном выборе (☀️/🌙, профиль). При загрузке
   тема лишь применяется: иначе «тёмная по умолчанию» попадала в dm_theme как
   выбор человека, и js/telegram.js больше не включал светлую схему Telegram
   (как в уроках, где initTheme тоже ничего не сохраняет). */
function applyTheme(theme, persist) {
  theme = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', theme);
  if (persist !== false) { try { localStorage.setItem('dm_theme', theme); } catch (_) {} }
  document.querySelectorAll('#themeToggle,#themeToggle2').forEach(btn => { btn.textContent = theme === 'dark' ? '☀️' : '🌙'; });
}
function initTheme() {
  let saved = null;
  try { saved = localStorage.getItem('dm_theme'); } catch (_) {}
  // без выбора не трогаем то, что уже поставила схема Telegram (js/telegram.js)
  applyTheme(saved || document.documentElement.getAttribute('data-theme') || 'dark', false);
}
/* Все цвета меняются разом: плавно всем экраном (View Transitions), а где их
   нет или движение отключено в системе — мгновенно (css/base.css) */
let themeSwitches = 0;
function switchTheme(theme) {
  const root = document.documentElement;
  // выбор пишем сразу: сама смена цветов случится в следующем кадре
  try { localStorage.setItem('dm_theme', theme); } catch (_) {}
  const id = ++themeSwitches;
  const done = () => { if (id === themeSwitches) root.classList.remove('theme-switching'); };
  root.classList.add('theme-switching');
  const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (document.startViewTransition && !calm) {
    const vt = document.startViewTransition(() => applyTheme(theme));
    if (vt.ready) vt.ready.catch(() => {});       // прервана следующим нажатием
    vt.finished.then(done, done);
  } else {
    applyTheme(theme);
    requestAnimationFrame(() => requestAnimationFrame(done));
  }
}
function toggleTheme() { switchTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'); }

/* ── Плавное появление ──
   Страница рисовалась раньше, чем скрипты подставят данные человека, а списки
   разделов приходят ещё позже — всё выскакивало рывками. Теперь сразу виден
   фон, а содержимое проступает разом, когда готово. Ждём недолго: что не
   успело, проявится само на своём месте. Скрывает только этот скрипт — если
   он не загрузился, страница видна как обычно. */
function appear(el) {
  if (!el || !el.animate) return;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
}
(function pageIn() {
  const FONTS_MS = 250;     // столько ждём шрифты после готовности разметки
  const DATA_MS = 600;      // и столько — список раздела
  const MAX_MS = 1500;      // а это предел от начала загрузки, что бы ни случилось
  const root = document.documentElement;
  if (document.readyState !== 'loading') return;
  const shown = el => el.getClientRects().length > 0;
  // что ещё загружается: списки с aria-busy и разделы за строкой «Загружаем…»
  // (за ней кнопка «Повторить» и скрытые до загрузки блоки); новости и диалоги
  // кладут строку .news-loading внутрь самого списка
  const LOADING = '.news-loading,.hi-loading';
  const busy = el => el.getAttribute('aria-busy') === 'true' || Array.from(el.children).some(c => c.matches(LOADING));
  function pending() {
    const list = Array.from(document.querySelectorAll('[aria-busy="true"]'));
    document.querySelectorAll(LOADING).forEach(c => { if (!list.includes(c.parentNode)) list.push(c.parentNode); });
    list.splice(0, list.length, ...list.filter(shown));
    const status = document.querySelector('#idStatus,#gmStatus,#knStatus,#ldStatus,#rvStatus');
    if (status && !opened(status)) list.push(status);
    return list;
  }
  function opened(status) {
    for (let el = status.nextElementSibling; el; el = el.nextElementSibling) if (shown(el)) return el;
    return null;
  }
  // не успевшее к показу страницы проявляем, когда придёт
  function watch(list) {
    if (!list.length || typeof MutationObserver === 'undefined') return;
    const mo = new MutationObserver(() => {
      list = list.filter(el => {
        const ready = /Status$/.test(el.id) ? opened(el) : (!busy(el) && el);
        if (ready) appear(ready);
        return !ready;
      });
      if (!list.length) mo.disconnect();
    });
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-busy', 'hidden'] });
    setTimeout(() => mo.disconnect(), 20000);
  }
  let open = false;
  function reveal() {
    if (open || !document.body) return;
    open = true;
    clearTimeout(limit);
    root.classList.remove('page-wait');
    appear(document.body);
    watch(pending());
  }
  root.classList.add('page-wait');
  const limit = setTimeout(reveal, MAX_MS);
  document.addEventListener('DOMContentLoaded', () => {
    const t0 = Date.now();
    // этот обработчик первый; шаг через таймер — после всех остальных
    setTimeout(function step() {
      if (open) return;
      const t = Date.now() - t0;
      const fonts = t < FONTS_MS && document.fonts && document.fonts.status === 'loading';
      if (fonts || (t < DATA_MS && pending().length)) setTimeout(step, 16);
      else reveal();
    }, 0);
  });
})();
