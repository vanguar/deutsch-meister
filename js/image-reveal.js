/* Картинки проявляются вместе, а не вразнобой.
   Каждая грузится со своей скоростью, поэтому готовые ждут остальные, видимые
   сейчас на экране, и показываются в одном кадре. Те, что за экраном, никого
   не держат. Одна медленная не должна прятать остальные: через MAX_WAIT после
   первой готовой показываем всё, что есть, а опоздавшие — следующей группой.

   Скрипт сам замечает каждую новую <img> на странице, поэтому разделам ничего
   вызывать не нужно; show() остаётся для групп, которые должны появиться разом.
   Уже показанную картинку второй раз не прячем. */
window.ImageReveal = (() => {
  const MAX_WAIT = 1500;
  const waiting = new Map();      // картинка → готова ли к показу
  const seen = new WeakMap();     // картинка → адрес, который уже показан или ждёт
  let timer = 0;

  function onScreen(img) {
    const r = img.getBoundingClientRect();
    return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight;
  }

  function flush(force) {
    const ready = [];
    let hold = false;
    waiting.forEach((ok, img) => {
      if (!img.isConnected) waiting.delete(img);     // список перерисовали
      else if (ok) ready.push(img);
      else if (!hold && onScreen(img)) hold = true;
    });
    if (!ready.length) return;
    if (hold && !force) {
      if (!timer) timer = setTimeout(() => { timer = 0; flush(true); }, MAX_WAIT);
      return;
    }
    clearTimeout(timer);
    timer = 0;
    ready.forEach(img => {
      waiting.delete(img);
      if (img.naturalWidth) img.classList.add('dm-image-reveal');
      if (img.naturalWidth || img.alt) img.classList.remove('dm-image-hidden');
    });
  }

  function track(img) {
    if (waiting.has(img) || (seen.has(img) && seen.get(img) === img.src)) return () => {};
    seen.set(img, img.src);
    img.classList.remove('dm-image-reveal');
    img.classList.add('dm-image-hidden');
    waiting.set(img, false);

    function ready() {
      if (!waiting.has(img)) return;
      waiting.set(img, true);
      flush(false);
    }

    function done() {
      img.removeEventListener('load', done);
      img.removeEventListener('error', done);
      if (img.naturalWidth && typeof img.decode === 'function') img.decode().then(ready, ready);
      else ready();
    }

    // Сначала в очередь встаёт вся группа (show), потом смотрим, что уже готово
    return () => {
      if (img.complete) done();
      else {
        img.addEventListener('load', done);
        img.addEventListener('error', done);
      }
    };
  }

  function show(container) {
    Array.from(container.querySelectorAll('img')).map(track).forEach(start => start());
  }

  // Готовая к этому моменту картинка появится вместе со своим экраном
  function notice(img) {
    if (!img.getAttribute('src') || waiting.has(img)) return null;
    if (img.complete && img.naturalWidth) { seen.set(img, img.src); return null; }
    return track(img);
  }
  if (typeof MutationObserver !== 'undefined' && window.document) {
    new MutationObserver(records => {
      const found = new Set();
      records.forEach(r => {
        if (r.type === 'attributes') { if (r.target.tagName === 'IMG') found.add(r.target); return; }
        r.addedNodes.forEach(n => {
          if (n.nodeType !== 1) return;
          if (n.tagName === 'IMG') found.add(n);
          else n.querySelectorAll('img').forEach(i => found.add(i));
        });
      });
      Array.from(found).filter(i => i.isConnected).map(notice).forEach(start => start && start());
    }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] });
  }

  return { show };
})();
