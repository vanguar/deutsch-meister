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
