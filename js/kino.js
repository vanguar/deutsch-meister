/* ═══════════════════════════════════════════════
   js/kino.js — «Кино» (kino.html): короткие сцены с немецким дубляжом

   Список сцен → сцена: ролик, под ним реплики. Человек слушает, переводит в
   уме и открывает перевод нажатием на реплику; «Пословно» показывает перевод
   под каждым словом. ▶ у реплики играет её кусок фильма, динамик — чистый голос.

   Данные — data/kino/index.json (tools/kino: scenes.txt, build.js, media.py).
   Ролик не качается, пока его не включили (preload="none"): трафик людей.
   Включили — сначала копим запас в несколько секунд, потом показываем.
   Экраны живут в адресе: #s=<id>. Скорость — общая, Voice.rate().
   Прогресс — dm_kino { seen: {id: время} }, облако — ProgressModel.extra.
   ═══════════════════════════════════════════════ */
(function () {
  'use strict';

  const KEY = 'dm_kino';
  const $ = id => document.getElementById(id);
  const t = s => (window.I18N ? I18N.t(s) : s);
  const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const de = text => `<span lang="de" dir="ltr">${esc(text)}</span>`;
  const SPEAKER = $('knSpeaker').innerHTML;
  const PLAY = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z"/></svg>';

  let data = null, scene = null, hubScroll = 0, last = null;
  let words = false, all = false;      // «Пословно» и «Весь перевод»
  let stopAt = 0, frame = 0;           // играем одну реплику — до этой секунды
  let followed = -1;                   // к этой реплике экран уже подъехал

  /* ── прогресс ── */
  function seen() {
    try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && v.seen && typeof v.seen === 'object' ? v.seen : {}; } catch (e) { return {}; }
  }
  function markSeen() {
    const s = seen();
    if (!scene || s[scene.id]) return;
    s[scene.id] = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify({ seen: s })); } catch (e) { /* приватный режим */ }
    if (typeof Progress !== 'undefined') Progress.notify();
  }

  function show(id) {
    ['knHub', 'knScene'].forEach(x => { $(x).hidden = x !== id; });
    const hub = id === 'knHub', back = $('knBack');
    back.setAttribute('href', hub ? 'index.html' : '#');
    back.textContent = t(hub ? '← Главная' : '← Все сцены');
  }

  /* ── список ── */
  function renderHub() {
    const done = seen();
    $('knGrid').innerHTML = data.items.map(s => `<li><a class="kn-card" href="#s=${s.id}">
      <span class="kn-pic"><img src="data/kino/${s.id}.jpg" width="854" height="356" alt="" loading="lazy" decoding="async"><span class="kn-play">${PLAY}</span>
        <span class="kn-lv" dir="ltr">${s.lv}</span>${done[s.id] ? '<span class="kn-seen" role="img" aria-label="Уже смотрели">✓</span>' : ''}</span>
      <span class="kn-card-de">${de(s.de)}</span>
      <span class="kn-card-tr">${esc(s.title)}</span>
      <span class="kn-card-meta">${de(data.films[s.film].title)} · ${s.sec} <span>сек.</span></span></a></li>`).join('');
    show('knHub');
    ImageReveal.show($('knGrid'));
  }

  /* ── сцена ── */
  function lineHtml(l, i) {
    const who = scene.speakers[l.s];
    return `<li class="kn-line" data-line="${i}">
      <button type="button" class="kn-from" data-from="${i}" title="Реплика в фильме" aria-label="Реплика в фильме">${PLAY}</button>
      <div class="kn-body">
        <span class="kn-who">${esc(who.name)}</span>
        <button type="button" class="kn-de" data-open="${i}" aria-expanded="false" lang="de" dir="ltr">${esc(l.de)}</button>
        <div class="kn-words" dir="ltr">${l.de.split(' ').map((x, k) => {
          const bare = x.replace(/[^A-Za-zÄÖÜäöüß]/g, '');
          return `<button type="button" class="kn-word"${bare ? ` data-word="${bare}"` : ' disabled'}><span lang="de">${esc(x)}</span><small dir="auto">${esc(l.w[k])}</small></button>`;
        }).join('')}</div>
        <p class="kn-tr" dir="auto">${esc(l.tr)}</p>
      </div>
      <button type="button" class="lesson-speak" data-speech="${esc(l.de)}" data-speech-who="${l.s}" title="Послушать без музыки" aria-label="Послушать без музыки">${SPEAKER}</button>
    </li>`;
  }

  function renderScene() {
    const next = data.items[data.items.indexOf(scene) + 1], film = data.films[scene.film];
    all = false;
    $('knScene').innerHTML = `
      <div class="kn-screen"><video id="knVideo" src="data/kino/${scene.id}.mp4" poster="data/kino/${scene.id}.jpg" width="854" height="${film.h || 356}" style="aspect-ratio:854/${film.h || 356}" preload="none" controls playsinline controlslist="nodownload noremoteplayback" disablepictureinpicture></video><p class="kn-load" id="knLoad" role="status" hidden>Загружаем…</p></div>
      <p class="kn-fail" id="knFail" role="status" hidden>Ролик не загрузился. Проверьте интернет и нажмите ▶ ещё раз.</p>
      <h2 tabindex="-1">${de(scene.de)}</h2>
      <p class="kn-sub"><span>${esc(scene.title)}</span> · <span dir="ltr">${scene.lv}</span> · ${String(scene.mb).replace('.', ',')} <span>МБ</span></p>
      <p class="kn-about">${esc(scene.about)}</p>
      <p class="kn-how">Слушайте и переводите в уме. Нажмите на реплику, чтобы проверить себя.</p>
      <div class="kn-tools">
        <button type="button" class="id-chip" id="knAll" aria-pressed="false">Весь перевод</button>
        <button type="button" class="id-chip" id="knWords" aria-pressed="${words}">Пословно</button>
      </div>
      <ol class="kn-lines${words ? ' is-words' : ''}" id="knLines">${scene.lines.map(lineHtml).join('')}</ol>
      <div class="kn-note"><h3>Обратите внимание</h3><p dir="auto">${esc(scene.note)}</p></div>
      <nav class="id-nav" aria-label="Другие сцены">
        <a class="btn btn-ghost" href="#">Все сцены</a>${next ? `<a class="btn btn-primary" href="#s=${next.id}">Следующая сцена</a>` : ''}
      </nav>
      <p class="kn-credit"><span>Фрагмент фильма</span> <a href="${film.home}" target="_blank" rel="noopener" dir="ltr">${esc(film.title)}</a> (${film.year}), <span dir="ltr">${esc(film.by)}</span>. <span>Музыка</span>: <span dir="ltr">${esc(film.music)}</span>. <a href="${film.url}" target="_blank" rel="noopener" dir="ltr">${esc(film.license)}</a>. <span>Фрагмент сокращён, немецкие реплики и озвучка — German Morning.</span></p>`;
    show('knScene');
    const v = $('knVideo');
    revealPoster(v);
    v.addEventListener('play', () => { followed = -1; stopSpeech(); $('knFail').hidden = true; hold(2); watch(); });
    // данные кончились посреди сцены — копим запас побольше, а не дёргаемся каждую секунду
    v.addEventListener('waiting', () => { if (!v.paused && !holding) hold(v.seeking ? 2 : 6); });
    v.addEventListener('seeked', () => { followed = -1; paint(); });
    // остановили сами — одиночная реплика больше не держит ролик
    v.addEventListener('pause', () => { release(); stopAt = 0; paint(); });
    v.addEventListener('ended', () => { markSeen(); paint(); });
    v.addEventListener('error', () => { release(); $('knFail').hidden = false; });
  }

  /* ── запас перед показом ──
     Ждём, пока загрузится столько, чтобы досмотреть без остановок: на быстрой
     связи это доли секунды, на медленной — до 8 секунд фильма. Ролик при этом
     «играет» со скоростью 0, а не стоит на паузе: снять с паузы без нажатия
     телефон может не дать. Дольше HOLD_MS не держим: вдруг браузер сам решил
     больше не качать. */
  const HOLD_MS = 12000;
  let holding = 0;
  function ahead(v) {
    const now = v.currentTime;
    for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= now + 0.1 && v.buffered.end(i) > now) return v.buffered.end(i) - now;
    return 0;
  }
  function release() {
    clearInterval(holding);
    holding = 0;
    const v = $('knVideo');
    if (!v) return;
    $('knLoad').hidden = true;
    v.playbackRate = Voice.rate();
  }
  function hold(least) {
    clearInterval(holding);
    const v = $('knVideo'), began = Date.now();
    let from = -1, since = 0;
    const check = () => {
      const have = ahead(v), waited = Date.now() - began;
      if (from < 0 && have) { from = have; since = Date.now(); }
      const left = Math.max(0, Math.min(stopAt || Infinity, v.duration || Infinity) - v.currentTime);
      const speed = Date.now() > since + 400 && from >= 0 ? (have - from) / ((Date.now() - since) / 1000) : 0;   // секунд фильма за секунду; 0,85 — связь может просесть
      const need = Math.min(left - 0.2, Math.max(least, Math.min(8, left * (1 - 0.85 * speed / Voice.rate()))));
      if ((v.readyState >= 3 && have >= need) || waited > HOLD_MS) { release(); return; }
      if (waited > 300) $('knLoad').hidden = false;      // на быстрой связи надпись не мигает
    };
    v.playbackRate = 0;
    holding = setInterval(check, 100);
    check();
  }

  /* Обложка ролика проявляется плавно, когда готова. Ждём недолго: без
     картинки человеку всё равно нужны кнопки ролика. */
  function revealPoster(v) {
    const ready = () => v.classList.remove('is-waiting');
    const img = new Image();
    v.classList.add('is-waiting');
    img.src = v.poster;
    img.decode().then(ready, ready);
    setTimeout(ready, 1500);
    v.addEventListener('play', ready);
  }

  function paint() {
    const v = $('knVideo');
    if (!v || !scene) return;
    const now = v.currentTime, i = v.ended || !now ? -1 : scene.lines.findIndex(l => now >= l.t[0] - 0.15 && now < l.t[1] + 0.2);
    document.querySelectorAll('.kn-line').forEach((li, k) => li.classList.toggle('is-on', k === i));
    if (i >= 0 && i !== followed && !v.paused) { followed = i; follow(i); }
  }

  /* Как в «Диалогах»: звучащая реплика сама остаётся на экране. Видно её
     между закреплённым роликом и нижней панелью; если не помещается она сама
     или начало следующей — поднимаем её под ролик, чтобы читать дальше. Двигаем
     один раз на реплику, поэтому листать самому во время сцены можно. */
  function follow(i) {
    const li = document.querySelectorAll('.kn-line')[i], next = li.nextElementSibling;
    const screen = document.querySelector('.kn-screen'), bar = document.querySelector('.app-tabbar');
    const box = li.getBoundingClientRect(), top = screen.getBoundingClientRect().bottom;
    const floor = innerHeight - (bar ? bar.offsetHeight : 0);
    const need = next && !stopAt ? next.getBoundingClientRect().top + 60 : box.bottom;
    if (box.top >= top && need <= floor) return;
    const pinned = getComputedStyle(screen).position === 'sticky' ? screen.offsetHeight : 0;
    scrollTo({ top: scrollY + box.top - pinned - 10, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }
  // Точнее, чем timeupdate: он приходит раз в четверть секунды
  function watch() {
    cancelAnimationFrame(frame);
    const v = $('knVideo');
    if (!v || v.paused) return;
    if (stopAt && v.currentTime >= stopAt) { v.pause(); return; }
    paint();
    frame = requestAnimationFrame(watch);
  }

  function playLine(i) {
    const v = $('knVideo'), [a, z] = scene.lines[i].t, next = scene.lines[i + 1];
    const go = () => {
      v.currentTime = Math.max(0, a - 0.12);
      stopAt = Math.min(z + 0.15, next ? Math.max(z, next.t[0]) : Infinity);
      watch();
    };
    if (!v.paused) { go(); return; }
    // play() — прямо в нажатии: иначе телефон не даст включить звук
    const p = v.play();
    if (v.readyState >= 1) go(); else v.addEventListener('loadedmetadata', go, { once: true });
    if (p) p.catch(e => { if (e.name !== 'AbortError') $('knFail').hidden = false; });
  }

  function open(li, on) {
    li.classList.toggle('is-open', on);
    li.querySelector('.kn-de').setAttribute('aria-expanded', String(on));
  }

  /* ── чистый голос ── */
  let active = null;
  function stopSpeech() {
    const btn = active;
    active = null;
    if (btn) btn.classList.remove('is-active', 'is-speaking');
    if (typeof TTS !== 'undefined') TTS.stop();
  }
  function speak(btn, text, who) {
    const again = btn === active;
    stopSpeech();
    $('knVideo').pause();
    if (again || typeof TTS === 'undefined') return;
    active = btn;
    btn.classList.add('is-active');
    const opts = {
      onStart() { if (active === btn) btn.classList.add('is-speaking'); },
      onEnd() { if (active === btn) { active = null; btn.classList.remove('is-active', 'is-speaking'); } }
    };
    const clip = TTS.clips(text, who)[0];
    if (clip) TTS.playClip(clip.url, Object.assign({ gain: clip.gain }, opts));
    else TTS.speak(text, opts);
  }

  /* ── экран по адресу ── */
  let shownHash = null;
  function route() {
    if (!data) return;
    shownHash = location.hash;
    stopSpeech();
    cancelAnimationFrame(frame);
    release();
    if ($('knVideo')) { $('knVideo').pause(); $('knScene').innerHTML = ''; }
    stopAt = 0;
    if (!$('knHub').hidden) hubScroll = scrollY;
    scene = data.items.find(s => '#s=' + s.id === location.hash) || null;
    if (scene) {
      last = scene.id;
      Voice.use([{ name: 'kino/' + scene.id, cast: true }, { name: 'kino/words', cast: false }]);
      renderScene();
      scrollTo({ top: 0, behavior: 'instant' });
      $('knScene').querySelector('h2').focus({ preventScroll: true });
      return;
    }
    renderHub();
    scrollTo({ top: hubScroll, behavior: 'instant' });
    if (last) document.querySelector(`.kn-card[href="#s=${last}"]`)?.focus({ preventScroll: true });
    last = null;
  }

  function status(text) { $('knStatus').textContent = text; $('knStatus').hidden = !text; }
  function load() {
    status(t('Загружаем сцены…'));
    $('knRetry').hidden = true;
    fetch('data/kino/index.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(d => {
      data = d;
      status('');
      route();
    }).catch(e => {
      console.warn('[Kino]', e);
      status(t('Не удалось загрузить сцены. Проверьте интернет и попробуйте ещё раз.'));
      $('knRetry').hidden = false;
    });
  }

  document.addEventListener('click', e => {
    const at = sel => e.target.closest(sel);
    let b;
    if ((b = at('.lesson-speak'))) speak(b, b.dataset.speech, b.dataset.speechWho);
    else if ((b = at('[data-word]'))) speak(b, b.dataset.word);
    else if ((b = at('[data-from]'))) playLine(Number(b.dataset.from));
    else if ((b = at('[data-open]'))) { const li = b.closest('.kn-line'); open(li, !li.classList.contains('is-open')); }
    else if ((b = at('#knAll'))) {
      all = !all;
      b.setAttribute('aria-pressed', String(all));
      document.querySelectorAll('.kn-line').forEach(li => open(li, all));
    } else if ((b = at('#knWords'))) {
      words = !words;
      b.setAttribute('aria-pressed', String(words));
      $('knLines').classList.toggle('is-words', words);
    } else if ((b = at('a[href="#"]'))) {
      // пустой якорь оставил бы «#» в адресе и прокрутил страницу
      e.preventDefault();
      history.pushState(null, '', location.pathname + location.search);
      route();
    }
  });
  Voice.onRate(() => { const v = $('knVideo'); if (v && !holding) v.playbackRate = Voice.rate(); });
  // «Назад» шлёт и popstate, и hashchange — экран перерисовываем один раз
  const onNavigate = () => { if (location.hash !== shownHash) route(); };
  window.addEventListener('hashchange', onNavigate);
  window.addEventListener('popstate', onNavigate);
  // пришёл прогресс из облака: отметки в списке могли измениться
  window.addEventListener('dm:progress-import', () => { if (data && !$('knHub').hidden) renderHub(); });
  $('knRetry').addEventListener('click', load);
  document.title = t(document.title);
  load();
})();
