/* Картинки проявляются вместе, а не вразнобой.
   Каждая грузится со своей скоростью, поэтому готовые ждут остальные, видимые
   сейчас на экране, и показываются в одном кадре. Те, что за экраном, никого
   не держат. Одна медленная не должна прятать остальные: через MAX_WAIT после
   первой готовой показываем всё, что есть, а опоздавшие — следующей группой. */
window.ImageReveal = (() => {
  const MAX_WAIT = 1500;
  const waiting = new Map();      // картинка → готова ли к показу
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

  return { show };
})();
