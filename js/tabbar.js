/* ═══════════════════════════════════════════════
   js/tabbar.js — нижняя панель «Главная · Курс · Грамматика · Словарь · Профиль»
   в уроках и разделах (книги, новости, диалоги, земли…)

   Та же навигация, что на главной (index.html, js/home.js), но ссылками.
   Стили — css/base.css (.app-tabbar). В уроке подсвечен «Курс», в
   разделах — «Главная»: они открываются с неё. У «Грамматики» своя вкладка. В уроке на телефоне
   панель заменяет ☰ и выезжающее меню, на десктопе там остаётся колонка
   слева (css/sidebar.css). В ридере, тестах и экзаменах панель прячет CSS.
   Вставляется скриптом, а не в каждую оболочку: если он не отработал,
   остаются ☰ и ссылка «← Главная».
   ═══════════════════════════════════════════════ */
(function initTabbar() {
  if (document.querySelector('.app-tabbar')) return;
  const href = document.querySelector('link[rel="manifest"]')?.getAttribute('href') || '';
  const base = /manifest\.json/.test(href) ? href.replace(/manifest\.json(?:\?.*)?$/, '') : '';
  const current = document.querySelector('.sidebar-mobile-toggle') ? '#course' : /\/grammar\.html$/.test(location.pathname) ? 'grammar.html' : '';
  const ico = d => '<svg class="lt-ico" viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>';
  const tabs = [
    ['', 'Главная', ico('<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>')],
    ['#course', 'Курс', ico('<circle cx="6" cy="19" r="2.6"/><circle cx="18" cy="5" r="2.6"/><path d="M8.6 19h8.9a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7h8.9"/>')],
    ['grammar.html', 'Грамматика', ico('<path d="M3 5h7v5H3zM14 5h7v5h-7zM3 14h11v5H3zM18 14h3v5h-3z"/>')],
    ['#dict', 'Словарь', ico('<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/><path d="m8.5 13 3.5-7 3.5 7"/><path d="M9.6 11h4.8"/>')],
    ['#more', 'Профиль', ico('<circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/>')]
  ];
  const nav = document.createElement('nav');
  nav.className = 'app-tabbar';
  nav.setAttribute('aria-label', 'Разделы');
  nav.innerHTML = '<div class="lt-in">' + tabs.map(([to, label, svg]) =>
    `<a class="lt-tab${to === current ? ' on' : ''}" href="${base}${to.endsWith('.html') ? to : 'index.html' + to}"${to === current ? ' aria-current="true"' : ''}>${svg}<span>${label}</span></a>`
  ).join('') + '</div>';
  document.body.appendChild(nav);
  document.body.classList.add('tabbar-on');

  // Нажатая вкладка подсвечена сразу, не дожидаясь новой страницы
  const mark = tab => nav.querySelectorAll('.lt-tab').forEach(a => a.classList.toggle('on', a === tab));
  const own = nav.querySelector('.lt-tab.on');
  nav.addEventListener('click', e => {
    const tab = e.target.closest('.lt-tab');
    if (tab && !e.defaultPrevented && !e.ctrlKey && !e.metaKey && !e.shiftKey) mark(tab);
  });
  window.addEventListener('pageshow', e => { if (e.persisted) mark(own); });

  // Всплывает: листаем вниз — уезжает и не занимает экран, листаем вверх,
  // вернулись к началу или дошли до конца — выезжает. На главной панель
  // своя и закреплена.
  let lastY = window.scrollY, ticking = false;
  function update() {
    ticking = false;
    const y = Math.max(0, window.scrollY), dy = y - lastY;
    const edge = y < 80 || window.innerHeight + y >= document.documentElement.scrollHeight - 40;
    if (!edge && Math.abs(dy) < 8) return;   // дрожание пальца
    nav.classList.toggle('is-away', !edge && dy > 0);
    lastY = y;
  }
  window.addEventListener('scroll', () => {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }, { passive: true });
  window.addEventListener('resize', update);
})();
