/* ═══════════════════════════════════════════════
   js/grammar-toon.js — мультики раздела «Грамматика»

   Один движок на все темы, без библиотек. Мультик — список кадров
   (tools/grammar/topics, раздел toon): { t: плашки, de: фраза, c: подпись }.
   Плашка { id, s — текст, r — роль (цвет), g — метка сверху, j — приклеена
   к предыдущей }. Между кадрами плашка с тем же id сама переезжает на новое
   место, отрывается, приклеивается или меняет текст (FLIP): движение никто
   не описывает.

   GrammarToon.mount(box, frames, { say, t, html, auto }) → { stop }
   Звук — только по кнопке. «Меньше движения» в системе — кадры просто
   сменяются.
   ═══════════════════════════════════════════════ */
const GrammarToon = (() => {
  const FRAME_MS = 2700, MOVE_MS = 650;
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const svg = d => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICO = {
    play: svg('<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>'), pause: svg('<path d="M8 5v14M16 5v14"/>'),
    back: svg('<path d="m15 18-6-6 6-6"/>'), next: svg('<path d="m9 18 6-6-6-6"/>'),
    again: svg('<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5"/><path d="M3.5 3.5v5h5"/>'),
    say: svg('<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/>')
  };
  const ART = ['der', 'die', 'das'];

  function mount(box, frames, { say, t = s => s, html, auto }) {
    let at = 0, timer = null;
    const nodes = new Map();   // id → плашка, живёт между кадрами
    const btn = (act, label) => `<button type="button" class="gt-btn" data-toon="${act}">${ICO[act]}<span>${t(label)}</span></button>`;
    box.classList.add('gt');
    box.innerHTML = `<div class="gt-stage" lang="de" dir="ltr"></div><p class="gt-text" role="status"></p>
      <div class="gt-dots" aria-hidden="true">${frames.map(() => '<i></i>').join('')}</div>
      <div class="gt-bar">${btn('back', 'Назад')}${btn('play', 'Пуск')}${btn('next', 'Вперёд')}${btn('say', 'Послушать')}</div>`;
    const $ = s => box.querySelector(s), stage = $('.gt-stage');

    function chip(x) {
      let el = nodes.get(x.id);
      const isNew = !el;
      if (isNew) {
        el = document.createElement('span');
        el.innerHTML = '<small></small><b></b>';
        nodes.set(x.id, el);
      }
      const b = el.lastChild, changed = !isNew && b.textContent !== x.s;
      b.textContent = x.s;
      // цвет рода всегда подписан; у самого артикля подпись — он сам
      const tag = x.g || (ART.includes(x.r) && !/^(der|die|das|den)$/i.test(x.s) ? x.r : '');
      el.firstChild.textContent = tag;
      el.className = `gt-chip${x.r ? ' is-' + x.r : ''}${tag === '?' ? ' is-bad' : ''}`;
      return { el, isNew, changed };
    }

    function draw(animate) {
      const f = frames[at], before = new Map();
      nodes.forEach((el, id) => before.set(id, el.getBoundingClientRect()));
      nodes.forEach((el, id) => { if (!f.t.some(x => x.id === id)) nodes.delete(id); });
      stage.textContent = '';
      let group = null;
      const drawn = f.t.map(x => {
        const c = chip(x);
        if (!x.j || !group) { group = document.createElement('span'); group.className = 'gt-word'; stage.append(group); }
        group.append(c.el);
        return { ...c, id: x.id };
      });
      if (animate && !calm() && stage.animate) for (const { el, id, isNew, changed } of drawn) {
        el.getAnimations().forEach(a => a.cancel());
        const now = el.getBoundingClientRect(), was = before.get(id);
        if (isNew || !was) el.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], { duration: MOVE_MS * .7, easing: 'ease-out' });
        else {
          const x = was.left - now.left, y = was.top - now.top;
          if (Math.abs(x) + Math.abs(y) > 1) el.animate([{ transform: `translate(${x}px,${y}px)` }, { transform: `translate(${x / 2}px,${y / 2 - 18}px)` }, { transform: 'none' }], { duration: MOVE_MS, easing: 'ease-in-out' });
          if (changed) el.lastChild.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: MOVE_MS });
        }
      }
      if (html) $('.gt-text').innerHTML = html(f.c); else $('.gt-text').textContent = f.c;
      box.querySelectorAll('.gt-dots i').forEach((d, i) => d.classList.toggle('on', i <= at));
      $('[data-toon="back"]').disabled = at === 0;
      $('[data-toon="next"]').disabled = at === frames.length - 1;
      $('[data-toon="say"]').disabled = !f.de;
      if (!timer) face(false);
    }

    // Одна кнопка на всё: «Пуск», «Пауза», в конце — «Ещё раз»
    function face(on) {
      const end = !on && at === frames.length - 1, b = $('[data-toon="play"]');
      b.innerHTML = `${ICO[on ? 'pause' : end ? 'again' : 'play']}<span>${t(on ? 'Пауза' : end ? 'Ещё раз' : 'Пуск')}</span>`;
    }

    function play(on) {
      clearInterval(timer);
      timer = on ? setInterval(() => { if (box.isConnected) { step(1); if (at === frames.length - 1) play(false); } else play(false); }, FRAME_MS) : null;
      face(on);
    }
    function step(by) {
      const to = Math.max(0, Math.min(frames.length - 1, at + by));
      if (to !== at) { at = to; draw(true); }
    }
    box.onclick = e => {
      const b = e.target.closest('[data-toon]'), act = b && b.dataset.toon;
      if (!act) return;
      if (act === 'play') {
        if (timer) return play(false);
        if (at === frames.length - 1) { at = 0; draw(true); } else step(1);
        play(true);
      } else if (act === 'say') { play(false); say(frames[at].de); }
      else {
        play(false);
        step(act === 'next' ? 1 : -1);
      }
    };
    draw(false);
    if (auto && !calm()) play(true);
    return { stop: () => play(false) };
  }
  return { mount };
})();
