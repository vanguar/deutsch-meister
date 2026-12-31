const TTS = (() => {
  const VERSION = 'v24';
  const PROXY = 'https://deutsch-meister-puce.vercel.app/api/tts';

  // Сколько ждём САМ звук до его начала: загрузку mp3 с прокси. Длина текста
  // тут ни при чём — короткая фраза грузится столько же, сколько длинная, а
  // на холодном прокси первый запрос доходил и за 3.4 с. Страховка из длины
  // текста эту фазу покрывать не должна (см. newSession).
  const NET_GRACE = 15000;

  /* ── Плохая сеть ──
     Есть немецкий голос на устройстве — тишину дольше DEVICE_WAIT не держим:
     читает он, а mp3 докачивается и в следующий раз сыграет сам. После двух
     опозданий подряд ждём только то, что уже скачано (READY_WAIT). Первая же
     быстрая загрузка возвращает обычный порядок. Нет голоса (Telegram) —
     заменить нечем: запасному mp3 нужна та же сеть, поэтому ждём CLIP_WAIT. */
  const DEVICE_WAIT = 3000, READY_WAIT = 300, CLIP_WAIT = 8000, CLIP_ABORT = 30000;
  let late = 0;   // опоздания и обрывы подряд
  const poorNet = () => navigator.onLine === false || late > 0;

  // Промис загрузки, но не дольше, чем есть смысл ждать
  function inTime(loading) {
    const wait = mode() !== 'speech' ? CLIP_WAIT : late > 1 ? READY_WAIT : DEVICE_WAIT;
    return new Promise((ok, no) => {
      const timer = setTimeout(() => { late++; no(new Error('late: ' + wait + ' ms')); }, wait);
      loading.then(x => { clearTimeout(timer); ok(x); }, e => {
        clearTimeout(timer);
        if (e && e.net) late++;
        no(e);
      });
    });
  }

  let preferredVoice = null;
  let audio = null;
  let actx = null;
  let currentSource = null;
  let unlocked = false;
  const BUFS_KEPT = 12;         // раскодированный звук — мегабайты на фразу, все хранить нельзя
  const bufCache = new Map();   // текст → AudioBuffer, старые вытесняются
  const bufPending = {};   // текст → промис загрузки (предзагрузка и игра не качают дважды)

  // Короткий "тихий" WAV (data URI, тот же origin) — разблокировка аудиоканала.
  const SILENT = 'data:audio/wav;base64,UklGRqQCAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YYACAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8AAP8A';

  /* ── Экранная диагностика (по умолчанию выключена; включить: в консоли
     localStorage.setItem('dm_tts_debug','1')) ── */
  function diag(msg) {
    try {
      let on = false;
      try { on = localStorage.getItem('dm_tts_debug') === '1'; } catch (e) {}
      if (!on) return;
      let box = document.getElementById('ttsDiag');
      if (!box) {
        box = document.createElement('div');
        box.id = 'ttsDiag';
        box.style.cssText =
          'position:fixed;top:6px;left:6px;right:6px;z-index:100000;' +
          'background:rgba(0,0,0,.86);color:#7dff7d;font:11px/1.45 monospace;' +
          'padding:7px 9px;border-radius:8px;max-height:44vh;overflow:auto;' +
          'white-space:pre-wrap;word-break:break-word;pointer-events:none';
        (document.body || document.documentElement).appendChild(box);
      }
      box.textContent = '[TTS ' + VERSION + '] ' + msg + '\n' + box.textContent;
      clearTimeout(box._t);
      box._t = setTimeout(() => { try { box.remove(); } catch (e) {} }, 10000);
    } catch (e) {}
  }

  const hasSpeech = () => {
    if (!window.speechSynthesis) return false;
    return window.speechSynthesis.getVoices().length > 0;
  };

  function platform() {
    const wa = window.Telegram && window.Telegram.WebApp;
    return (wa && wa.platform) || '';
  }

  function inTelegram() {
    const wa = window.Telegram && window.Telegram.WebApp;
    if (wa && wa.platform && wa.platform !== 'unknown') return true;
    if (typeof window.TelegramWebviewProxy !== 'undefined') return true;
    if (typeof window.TelegramWebviewProxyProto !== 'undefined') return true;
    if (typeof isTelegramWebView === 'function' && isTelegramWebView()) return true;
    return /Telegram/i.test(navigator.userAgent || '');
  }

  function getCtx() {
    if (!actx) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (C) { try { actx = new C(); } catch (e) {} }
    }
    return actx;
  }

  // Скорость речи из профиля: 1, 0.85 или 0.7
  function pace() {
    return typeof Voice !== 'undefined' && Voice.rate ? Voice.rate() : 1;
  }

  // Тот же звук медленнее, высота голоса прежняя
  function slowed(c, buf, speed) {
    if (speed === 1 || !c.createBuffer) return buf;
    const x = Voice.stretch(buf.getChannelData(0), buf.sampleRate, speed);
    const out = c.createBuffer(1, x.length, buf.sampleRate);
    out.getChannelData(0).set(x);
    return out;
  }

  /* Мягкая концовка. Голос Azure местами обрывает последний звук за сотые
     доли секунды, без отзвука комнаты, и это слышно как обрубленный конец.
     Последние 0,35 с тихо уходят в короткий отзвук: он гаснет уже после
     конца файла. Сами файлы не трогаем. */
  const TAIL_SEC = 0.28, TAIL_FROM = 0.35, TAIL_GAIN = 0.16;
  let tailWave = null;
  function softEnd(c, s, dur, to) {
    if (!c.createConvolver || !c.createBuffer) return;
    if (!tailWave) {
      const n = Math.round(c.sampleRate * TAIL_SEC), wave = c.createBuffer(1, n, c.sampleRate), d = wave.getChannelData(0);
      let low = 0, pow = 0;
      for (let i = 0; i < n; i++) {
        low += 0.25 * (Math.random() * 2 - 1 - low);      // без шипения: верх приглушён
        d[i] = low * Math.exp(-6.9 * i / n) * Math.min(1, i / (n * 0.03));
        pow += d[i] * d[i];
      }
      for (let i = 0; i < n; i++) d[i] /= Math.sqrt(pow);
      tailWave = wave;
    }
    const room = c.createConvolver(), send = c.createGain();
    room.normalize = false;
    room.buffer = tailWave;
    const from = c.currentTime + Math.max(0, dur - TAIL_FROM);
    send.gain.setValueAtTime(0, c.currentTime);
    send.gain.setValueAtTime(0, from);
    send.gain.linearRampToValueAtTime(TAIL_GAIN, from + 0.1);
    s.connect(send);
    send.connect(room);
    room.connect(to);
  }

  function getAudio() {
    if (!audio) {
      audio = new Audio();
      audio.preload = 'auto';
      audio.playsInline = true;
      try { audio.setAttribute('playsinline', ''); } catch (e) {}
    }
    return audio;
  }

  function cleanText(text) {
    return String(text || '').replace(/\s+/g, ' ').trim();
  }

  /* ── Синхронная подсветка слов ────────────────────────────────
     spans — массив DOM-элементов слов в порядке фразы.            */
  let hlSpans = null;
  let hlTimers = [];

  // Визуал задаём inline-стилями (не CSS-классом) — чтобы не зависеть от кэша
  // base.css, особенно в Telegram WebView. Только мягкое свечение (тень),
  // БЕЗ смены цвета текста — иначе слова «рябят» при быстром переключении.
  // Длинный transition даёт плавную волну: свечение соседних слов перетекает.
  const HL_TRANS = 'text-shadow .38s ease';
  function hlOn(el) {
    el.style.transition = HL_TRANS;
    el.style.textShadow = '0 0 16px var(--accent, #e8c547), 0 0 7px var(--accent, #e8c547)';
  }
  function hlOff(el) {
    el.style.transition = HL_TRANS;
    el.style.textShadow = '0 0 0 rgba(0,0,0,0)';
  }

  function hlClear() {
    hlTimers.forEach(t => clearTimeout(t));
    hlTimers = [];
    if (hlSpans) { hlSpans.forEach(hlOff); }
    hlSpans = null;
  }

  // Раскладка по длительности аудио, пропорционально длине слов.
  // Если длительность неизвестна (в TG <audio> она часто не готова к старту) —
  // оцениваем по буквам, чтобы подсветка запускалась в любом случае.
  function hlByDuration(spans, durSec) {
    hlClear();
    if (!spans || !spans.length) return;
    hlSpans = spans;
    const letters = s => Math.max(1, (s.textContent.match(/[A-Za-zÄäÖöÜüßÉé]/g) || []).length);
    const weights = spans.map(letters);
    const total = weights.reduce((a, b) => a + b, 0) || 1;
    let ms = durSec * 1000;
    let estimated = false;
    if (!ms || !isFinite(ms) || ms <= 0) { ms = 300 + total * 70; estimated = true; }
    // У Google TTS есть небольшая пауза в начале/конце — чуть поджимаем.
    const lead = Math.min(120, ms * 0.04);
    const usable = ms * 0.92;
    let acc = 0;
    spans.forEach((el, i) => {
      const startAt = lead + (acc / total) * usable;
      acc += weights[i];
      const endAt = lead + (acc / total) * usable;
      hlTimers.push(setTimeout(() => hlOn(el), startAt));
      hlTimers.push(setTimeout(() => hlOff(el), endAt));
    });
    hlTimers.push(setTimeout(hlClear, ms + 250));
    diag('highlight: ' + spans.length + ' слов за ' + (ms / 1000).toFixed(2) + 'с' +
         (estimated ? ' (оценка)' : ''));
  }

  function wordCount(text) {
    return (cleanText(text).match(/[A-Za-zÄäÖöÜüß]+/g) || []).length;
  }

  function letterCount(text) {
    return (String(text || '').match(/[A-Za-zÄäÖöÜüßÉé]/g) || []).length;
  }

  /* ── Сессия озвучки ───────────────────────────────────────────
     Один вызов speak() = одна сессия. Она гарантирует, что
     opts.onEnd будет вызван РОВНО ОДИН РАЗ: при нормальном
     завершении, при ошибке и при прерывании. Каскад
     speechSynthesis → Web Audio → <audio> сессию не закрывает:
     onEnd отдаётся на итоговом исходе, а не на каждом шаге.

     Без onEnd сессия ничего не делает: ни таймеров, ни работы —
     старые вызовы (68 уроков) идут прежним путём.               */

  let activeSession = null;
  // Ссылку на говорящий SpeechSynthesisUtterance держим снаружи: в Chrome
  // собранный сборщиком мусора utterance обрывает речь на полуслове (объект
  // ссылается только на свои же обработчики — цикл, и он собираем).
  let activeUtterance = null;
  let endedHandler  = null;   // слушатель 'ended' на singleton <audio>

  const EXT_MAX = 20;   // максимум секунд, которые страховка уступает звуку

  // Играет ли звук ПРЯМО СЕЙЧАС — любым из трёх путей. Нужна только
  // страховке: ей нельзя закрывать сессию под ещё звучащим словом.
  function stillPlaying() {
    try { if (window.speechSynthesis && window.speechSynthesis.speaking) return true; } catch (e) {}
    if (currentSource) return true;   // Web Audio: обнуляется в onended/stop
    try {
      if (audio && audio.src && !audio.paused && !audio.ended) return true;
    } catch (e) {}
    return false;
  }

  // На <audio> держим не больше одного нашего слушателя.
  // ses === null — снять любой, иначе снять только слушатель этой сессии.
  function clearEnded(ses) {
    if (!endedHandler || !audio) return;
    if (ses && endedHandler.ses !== ses) return;
    try { audio.removeEventListener('ended', endedHandler); } catch (e) {}
    endedHandler = null;
  }

  // Без onEnd слушатель не нужен: у старых вызовов путь остаётся прежним
  function attachEnded(ses) {
    if (!ses || !ses.onEnd) return;
    clearEnded(null);
    endedHandler = () => ses.finish(true, 'end');
    endedHandler.ses = ses;
    getAudio().addEventListener('ended', endedHandler);
  }

  function newSession(text, onEnd, onStart) {
    const ses = {
      onEnd: (typeof onEnd === 'function') ? onEnd : null,
      detune: 0,     // центы; только аудио-путь (см. speak, opts.detune)
      // Базовая страховка из длины текста; ветки уточняют её по реальной
      // длительности, когда та известна (буфер Web Audio, <audio>.duration).
      //
      // Замеры Google TTS (de): 9 букв → 1.58 с, 27 → 2.4 с, 159 → 14.4 с,
      // то есть ≈200 мс + 92 мс на букву. Прежние 70 мс × 1.6 давали на
      // коротких фразах отрицательный запас (9 букв: страховка 1.49 с против
      // 1.58 с звука) — таймер срабатывал посреди слова, очередь ридера шла
      // дальше и обрывала фразу на полуслове. Берём 100 мс на букву × 2:
      // запас ≈1.8× и на самой короткой фразе, и на самой длинной.
      base: (500 + letterCount(text) * 100) * 2,
      done: false,
      started: false,
      timer: null,
      ext: 0,        // сколько раз страховка уступила живому звуку

      start() {
        if (ses.done || ses.started) return;
        ses.started = true;
        if (typeof onStart === 'function') {
          try { onStart(); } catch (e) { diag('onStart: ' + (e && e.message)); }
        }
      },

      finish(ok, reason) {
        if (ses.done) return;
        ses.done = true;
        if (ses.timer) { clearTimeout(ses.timer); ses.timer = null; }
        clearEnded(ses);
        if (activeSession === ses) activeSession = null;
        if (!ses.onEnd) return;
        try {
          ses.onEnd({ ok: !!ok, reason: reason || (ok ? 'end' : 'error') });
        } catch (e) {
          diag('onEnd бросил исключение: ' + (e && e.message));
        }
      },

      // Аварийная страховка, а не основной механизм: если событие
      // завершения не пришло, сессию закрываем сами.
      arm(ms) {
        if (!ses.onEnd || ses.done) return;
        const wait = Math.max(ses.base, ms || 0);
        if (ses.timer) clearTimeout(ses.timer);
        const tick = () => {
          // Обрывать ЖИВОЙ звук страховка не имеет права: в очереди ридера
          // это ровно та осечка, из-за которой слово не доозвучивалось —
          // следующий кусок стартовал и глушил ещё играющий. Пока источник
          // играет, ждём дальше; но не бесконечно (EXT_MAX), иначе
          // потерянное событие завершения подвесило бы очередь навсегда.
          if (stillPlaying() && ses.ext < EXT_MAX) {
            ses.ext++;
            ses.timer = setTimeout(tick, 1000);
            return;
          }
          diag('⏱ событие завершения не пришло за ' + Math.round(wait) +
               'мс (+' + ses.ext + 'с) → страховка');
          ses.finish(true, 'timeout');
        };
        ses.timer = setTimeout(tick, wait);
      }
    };
    return ses;
  }

  function stopCurrent(reason) {
    const prev = activeSession;
    activeSession = null;
    hlClear();
    try { window.speechSynthesis?.cancel(); } catch (e) {}
    activeUtterance = null;   // речь уже отменена — держать нечего
    try {
      if (currentSource) {
        currentSource.onended = null;
        currentSource.stop(0);
      }
    } catch (e) {}
    currentSource = null;
    try {
      if (audio) {
        audio.pause();
        audio.currentTime = 0;
      }
    } catch (e) {}
    clearEnded(null);
    // onEnd прерванной озвучки отдаём уже после фактической остановки
    if (prev) prev.finish(false, reason || 'interrupted');
  }

  // Остановить текущую озвучку: onEnd приходит с признаком прерывания.
  function stop() { stopCurrent('interrupted'); }

  // Разблокировка на квалифицирующем жесте (click/touchend). touchstart на iOS
  // НЕ считается активацией — поэтому его не используем.
  function unlock() {
    if (!unlocked) {
      const el = getAudio();
      try {
        el.muted = true;
        el.src = SILENT;
        const p = el.play();
        const done = () => {
          try { el.pause(); el.currentTime = 0; } catch (e) {}
          el.muted = false;
          unlocked = true;
        };
        if (p && typeof p.then === 'function') p.then(done).catch(() => { el.muted = false; });
        else done();
      } catch (e) {}
    }
    const c = getCtx();
    if (c && c.state === 'suspended') { try { c.resume(); } catch (e) {} }
  }

  function gUrl(host, text) {
    return 'https://' + host + '/translate_tts?ie=UTF-8&client=tw-ob&tl=de&q=' +
           encodeURIComponent(String(text).slice(0, 200));
  }
  function proxyUrl(text) {
    return PROXY + '?tl=de&text=' + encodeURIComponent(String(text).slice(0, 200));
  }

  // Сдвиг тона в центах → скорость проигрывания. Это ресемплинг: вместе с
  // тоном меняется и темп (−150 центов ≈ на 8% ниже и медленнее), поэтому
  // сдвиг держим небольшим и ограничиваем ±400.
  function detuneRate(cents) {
    const c = Math.max(-400, Math.min(400, Number(cents) || 0));
    return Math.pow(2, c / 1200);
  }

  // mp3 с прокси → AudioBuffer. Кэш по тексту; параллельный запрос той же
  // фразы (предзагрузка + игра) ждёт уже идущую загрузку.
  function loadBuffer(text) {
    const c = getCtx();
    if (!c) return Promise.reject(new Error('no AudioContext'));
    const key = text;
    const kept = bufCache.get(key);
    if (kept) {
      bufCache.delete(key); bufCache.set(key, kept);   // спросили снова — в конец очереди на выброс
      return Promise.resolve(kept);
    }
    if (bufPending[key]) return bufPending[key];
    const p = fetch(proxyUrl(text))
      .then(r => { if (!r.ok) throw new Error('proxy HTTP ' + r.status); return r.arrayBuffer(); })
      .then(ab => new Promise((res, rej) => { c.decodeAudioData(ab, res, rej); }))
      .then(buf => {
              bufCache.set(key, buf);
              if (bufCache.size > BUFS_KEPT) bufCache.delete(bufCache.keys().next().value);
              delete bufPending[key];
              return buf;
            },
            err => { delete bufPending[key]; throw err; });
    bufPending[key] = p;
    return p;
  }

  /* ── Путь 1: Web Audio (надёжнее в WebView) ── */
  function playWebAudio(text, spans, ses) {
    const c = getCtx();
    if (!c) return Promise.reject(new Error('no AudioContext'));
    return loadBuffer(text).then(buf => {
      // Сессию уже закрыли (stop(), новый speak() или страховка), пока mp3
      // ехал с прокси. Играть его теперь нельзя: звук лёг бы ПОВЕРХ уже
      // начавшегося следующего куска, а ближайший stopCurrent() оборвал бы
      // один из двух на полуслове. Буфер в кэше остался — второй раз эта
      // фраза сыграет сразу.
      if (ses && ses.done) { diag('буфер пришёл на закрытую сессию → не играем'); return; }
      if (c.state === 'suspended') { try { c.resume(); } catch (e) {} }
      const s = c.createBufferSource();
      currentSource = s;
      buf = slowed(c, buf, pace());
      s.buffer = buf;
      const pr = ses && ses.detune ? detuneRate(ses.detune) : 1;
      if (pr !== 1) { try { s.playbackRate.value = pr; } catch (e) {} }
      s.connect(c.destination);
      s.onended = () => {
        if (currentSource === s) currentSource = null;
        if (ses) ses.finish(true, 'end');
      };
      s.start(0);
      if (ses) ses.start();
      const dur = buf.duration / pr;
      hlByDuration(spans, dur);   // точная длительность из буфера
      if (ses) ses.arm(dur * 1000 * 1.6 + 500);
    });
  }

  /* ── Путь 2: <audio> с перебором источников ──
     Живая попытка ровно одна, её номер — me. Смена el.src обрывает
     предыдущую загрузку, и её play() реджектится с AbortError уже ПОСЛЕ
     того, как перебор ушёл к следующему источнику. Реагировать на такой
     отказ нельзя: счётчик перескакивает через живой источник, список
     «кончается» — и сессия закрывается с no-audio ровно в тот момент,
     когда звук как раз пошёл. Отсюда и брался ложный тост «Озвучка
     недоступна» при работающей озвучке. Событие устаревшей попытки
     игнорируем молча, а на закрытой сессии (stop() делает audio.pause()
     — тот же AbortError) следующий источник не запускаем вовсе. */
  function playAudioEl(text, spans, ses) {
    const urls = [proxyUrl(text), gUrl('translate.google.com', text), gUrl('translate.googleapis.com', text)];
    const el = getAudio();
    try { el.pause(); el.currentTime = 0; } catch (e) {}
    el.muted = false;
    // Сдвиг тона для <audio> — только если браузер умеет НЕ сохранять
    // высоту при смене скорости, иначе вышло бы просто замедление речи.
    // Без opts.detune скорость и высота сбрасываются к обычным.
    const canDetune = 'preservesPitch' in el || 'webkitPreservesPitch' in el || 'mozPreservesPitch' in el;
    const tone = (ses && ses.detune && canDetune) ? detuneRate(ses.detune) : 1;
    const pr = tone === 1 ? pace() : tone;
    const applyRate = () => {
      try {
        const keep = tone === 1;
        if ('preservesPitch' in el) el.preservesPitch = keep;
        if ('webkitPreservesPitch' in el) el.webkitPreservesPitch = keep;
        if ('mozPreservesPitch' in el) el.mozPreservesPitch = keep;
        el.defaultPlaybackRate = pr;
        el.playbackRate = pr;
      } catch (e) {}
    };
    attachEnded(ses);
    let i = 0;
    let attempt = 0;
    const stale = me => me !== attempt || !!(ses && ses.done);
    const tryNext = me => {
      if (me !== undefined && stale(me)) return;
      if (ses && ses.done) return;
      if (i >= urls.length) {
        diag('❌ audio: все источники молчат');
        el.onerror = null;
        el.onplaying = null;
        if (ses) ses.finish(false, 'no-audio');
        return;
      }
      const my = ++attempt;
      const url = urls[i++];
      el.onerror = () => {
        if (stale(my)) return;
        diag('audio error code=' + (el.error && el.error.code) + ' на #' + my + ' → next');
        tryNext(my);
      };
      el.onplaying = () => {
        if (stale(my)) return;
        if (ses) ses.start();
        diag('▶ PLAYING (audio) #' + my);
        hlByDuration(spans, el.duration / pr);
        // Переармируем ВСЕГДА: в WebView el.duration к старту часто ещё NaN,
        // и без этого страховка продолжала тикать с момента запроса, вместе с
        // загрузкой, — звук обрывался в конце. Без длительности берём базовую
        // оценку, но уже от начала звука.
        if (ses) ses.arm(isFinite(el.duration) ? el.duration / pr * 1000 * 1.6 + 500 : 0);
      };
      el.src = url;
      el.load();
      applyRate();   // load() сбрасывает playbackRate к defaultPlaybackRate
      const p = el.play();
      if (p && typeof p.then === 'function') {
        p.then(() => diag('play() ok (audio) #' + my)).catch(e => {
          if (stale(my)) { diag('play() reject на устаревшей #' + my + ': ' + e.name); return; }
          // Воспроизведение оборвали pause() или новая загрузка — это не
          // отказ источника, следующий пробовать не за что.
          if (e && e.name === 'AbortError') { diag('play() abort #' + my); return; }
          diag('play() reject: ' + e.name + ' → next');
          tryNext(my);
        });
      }
    };
    tryNext();
  }

  function speakAudio(text, spans, ses) {
    playWebAudio(text, spans, ses)
      .then(() => diag('✅ WebAudio сыграл'))
      .catch(e => { diag('WebAudio не смог: ' + (e && e.message) + ' → <audio>'); playAudioEl(text, spans, ses); });
  }

  /* ── Готовый mp3 (js/voice.js) ──
     Тот же договор, что у speak(): onEnd ровно один раз, stop() обрывает.
     Файл не успел, не загрузился или не раскодировался — reason 'clip', и вызвавший
     сам решает, чем его заменить. gain — в децибелах, onProgress(секунды)
     идёт по часам звука, а не по таймеру: остановился звук — стоит и он. */
  const AHEAD = 3;                 // сколько следующих файлов очереди качать заранее
  const clipBuffers = new Map();   // последние шесть: минута звука — это мегабайты

  // Обрыв сети (e.net) отличаем от потерянного файла: 503 отдаёт service
  // worker, когда сеть не ответила. Зависший запрос бросаем, иначе повторное
  // нажатие ждало бы его же.
  function fetchClip(url) {
    const t0 = Date.now(), abort = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(() => { if (abort) abort.abort(); }, CLIP_ABORT);
    const lost = e => { throw Object.assign(new Error('clip: ' + (e && e.message)), { net: true }); };
    return fetch(url, abort ? { signal: abort.signal } : undefined).then(r => {
      if (r.status === 503) lost(new Error('HTTP 503'));
      if (!r.ok) throw new Error('clip HTTP ' + r.status);
      return r.arrayBuffer().catch(lost);
    }, lost).then(
      ab => { clearTimeout(timer); if (Date.now() - t0 < DEVICE_WAIT) late = 0; return ab; },
      e => { clearTimeout(timer); throw e; });
  }

  // Скачанные файлы — сжатые, по несколько килобайт, поэтому их держим много
  const FILES_KEPT = 150;
  const clipFiles = new Map();   // адрес → промис ArrayBuffer

  function clipFile(url) {
    let p = clipFiles.get(url);
    if (p) clipFiles.delete(url);          // спросили снова — переезжает в конец очереди на выброс
    else {
      p = fetchClip(url);
      p.catch(() => { if (clipFiles.get(url) === p) clipFiles.delete(url); });
    }
    clipFiles.set(url, p);
    if (clipFiles.size > FILES_KEPT) clipFiles.delete(clipFiles.keys().next().value);
    return p;
  }

  function loadClip(url) {
    const c = getCtx();
    if (!c) return Promise.reject(new Error('no AudioContext'));
    if (!clipBuffers.has(url)) {
      const p = clipFile(url)
        // копия: decodeAudioData забирает буфер себе
        .then(ab => new Promise((res, rej) => { c.decodeAudioData(ab.slice(0), res, rej); }));
      p.catch(() => { if (clipBuffers.get(url) === p) clipBuffers.delete(url); });
      clipBuffers.set(url, p);
      if (clipBuffers.size > 6) clipBuffers.delete(clipBuffers.keys().next().value);
    }
    return clipBuffers.get(url);
  }

  // По одному и по порядку: на слабой сети ближайший файл важнее остальных
  async function preloadClips(urls) {
    for (const url of urls.slice(0, AHEAD + 1)) await loadClip(url).catch(() => {});
  }

  function playClip(url, { gain = 0, spans = null, onStart = null, onEnd = null, onProgress = null } = {}) {
    stopCurrent();
    const ses = newSession('', onEnd, onStart);
    activeSession = ses;
    unlock();
    const loading = loadClip(url);
    tapped++;
    const free = () => { tapped--; pump(); };
    loading.then(free, free);
    inTime(loading).then(buf => {
      if (ses.done) return;            // остановили, пока файл ехал
      const c = getCtx();
      if (c.state === 'suspended') { try { c.resume(); } catch (e) {} }
      const s = c.createBufferSource(), vol = c.createGain(), speed = pace();
      buf = slowed(c, buf, speed);
      s.buffer = buf;
      vol.gain.value = Math.pow(10, gain / 20);
      s.connect(vol);
      vol.connect(c.destination);
      s.onended = () => {
        if (currentSource === s) currentSource = null;
        ses.finish(true, 'end');
      };
      s.start(0);
      softEnd(c, s, buf.duration, vol);
      currentSource = s;
      const t0 = c.currentTime;
      ses.start();
      hlByDuration(spans, buf.duration);
      ses.arm(buf.duration * 1000 * 1.6 + 500);
      if (onProgress) {
        const timer = setInterval(() => {
          if (ses.done) { clearInterval(timer); return; }
          onProgress((c.currentTime - t0) * speed);   // время слов — от обычной скорости
        }, 60);
      }
    }).catch(e => {
      diag('clip failed: ' + (e && e.message));
      ses.finish(false, 'clip');
    });
  }

  /* ── Звук заранее ──
     Чтобы динамик отвечал сразу, файлы качаются до нажатия. Текст кнопки
     лежит в её data-speech (в диалоге ещё data-speech-who), больше страницам
     делать ничего не нужно. Сначала то, что на экране, — от последней
     нажатой кнопки к дальним, вниз раньше, чем вверх; потом несколько
     следующих за экраном; потом отдельные слова (data-speech-minor).
     Прокрутили, нажали, сменили экран — очередь строится заново. Нажатие
     всегда важнее: пока грузится его файл, новые фоновые не начинаются. */
  const AHEAD_NEXT = 8, AHEAD_MAX = 40, AHEAD_WEAK = 4, AHEAD_JOBS = 2;
  const missing = new Set();     // файла нет на сервере — заново не просим
  let queue = [], jobs = 0, tapped = 0, touched = null, scanTimer = null;

  function pump() {
    while (jobs < AHEAD_JOBS && !tapped && queue.length) {
      const url = queue.shift();
      if (clipFiles.has(url) || missing.has(url)) continue;
      jobs++;
      clipFile(url).catch(e => {
        if (e && e.net) queue = [];        // сети нет — не долбим, начнём со следующего действия
        else missing.add(url);
      }).then(() => { jobs--; pump(); });
    }
  }

  // Кнопки по важности; скрытые (другая вкладка, свёрнутый блок) не в счёт
  function speechAhead(weak) {
    const all = [...document.querySelectorAll('[data-speech]')]
      .map(el => ({ el, r: el.getBoundingClientRect() })).filter(x => x.r.width && x.r.height);
    const seen = x => x.r.bottom > 0 && x.r.top < innerHeight && x.r.right > 0 && x.r.left < innerWidth;
    const main = all.filter(x => !('speechMinor' in x.el.dataset));
    let from = main.findIndex(x => x.el === touched && seen(x));
    if (from < 0) from = main.findIndex(seen);
    if (from < 0) from = main.findIndex(x => x.r.top >= 0);
    const far = i => (i >= from ? i - from : (from - i) * 2);
    const near = main.map((x, i) => ({ el: x.el, on: seen(x), i })).sort((a, b) => far(a.i) - far(b.i));
    const next = near.filter(x => !x.on && from >= 0 && x.i > from).slice(0, AHEAD_NEXT);
    const minor = weak ? [] : all.filter(x => 'speechMinor' in x.el.dataset && seen(x));
    return [...near.filter(x => x.on), ...next, ...minor].slice(0, weak ? AHEAD_WEAK : AHEAD_MAX).map(x => x.el);
  }

  function scan() {
    if (document.hidden || navigator.onLine === false) return;
    const net = navigator.connection || {};
    const weak = poorNet() || net.saveData || /2g/.test(net.effectiveType || '');
    queue = speechAhead(weak).map(el => clips(el.dataset.speech, el.dataset.speechWho)[0])
      .filter(Boolean).map(c => c.url);
    pump();
  }

  function scanSoon() {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(scan, 150);
  }

  // Звук, который вот-вот попросят, а кнопки на странице нет: первым в очередь
  function warm(text, who) {
    if (typeof Voice === 'undefined') return;
    Voice.ready().then(() => {
      const found = clips(text, who);
      if (found.length) { queue.unshift(found[0].url); pump(); }
    });
  }

  function initAhead() {
    if (typeof MutationObserver !== 'function' || !document.body) return;
    // Палец лёг на кнопку: файл пойдёт в расшифровку, не дожидаясь click
    document.addEventListener('pointerdown', e => {
      const el = e.target.closest && e.target.closest('[data-speech]');
      if (!el) return;
      touched = el;
      const found = clips(el.dataset.speech, el.dataset.speechWho);
      if (found.length) loadClip(found[0].url).catch(() => {});
    }, { passive: true });
    ['click', 'keyup', 'voice-ready', 'visibilitychange'].forEach(t => document.addEventListener(t, scanSoon));
    document.addEventListener('scroll', scanSoon, { passive: true, capture: true });
    ['resize', 'online'].forEach(t => window.addEventListener(t, scanSoon));
    new MutationObserver(scanSoon).observe(document.body,
      { subtree: true, childList: true, attributes: true, attributeFilter: ['data-speech', 'hidden'] });
    scanSoon();
  }

  // Готовый звук текста; who — кто говорит (в диалоге)
  function clips(text, who) {
    return typeof Voice === 'undefined' ? [] : Voice.clips(cleanText(text), who);
  }

  // Файлы по порядку предпочтения, а не сыграл ни один — прежний голос
  function playRecorded(found, text, opts) {
    const [clip, ...rest] = found;
    playClip(clip.url, {
      gain: clip.gain, spans: opts.spans, onStart: opts.onStart,
      onEnd: res => {
        if (res.reason === 'clip') {
          if (rest.length) playRecorded(rest, text, opts);
          else speak(text, Object.assign({}, opts, { recorded: false }));
        } else if (typeof opts.onEnd === 'function') opts.onEnd(res);
      }
    });
  }

  /* Выбор самого «живого» немецкого голоса из тех, что есть в системе.
     Раньше брали первый попавшийся de-DE — чаще всего это старый
     синтезатор (Microsoft Hedda, eSpeak), отсюда «механический» звук.
     Бесплатные нейроголоса уже есть у многих: Edge — «Microsoft Katja/
     Conrad/Amala Online (Natural)», Chrome — «Google Deutsch»,
     iOS/macOS — «Anna (Erweitert/Premium)», Android — сетевые голоса. */
  function voiceScore(v) {
    const name = (v.name || '') + ' ' + (v.voiceURI || '');
    let sc = 0;
    if (/natural|neural/i.test(name)) sc += 100;
    else if (/online/i.test(name)) sc += 70;
    if (/premium/i.test(name)) sc += 90;
    else if (/enhanced|erweitert|siri/i.test(name)) sc += 75;
    if (/^Google\b/i.test(v.name || '')) sc += 50;
    if (/network/i.test(name)) sc += 40;
    if (/espeak|compact|hedda|stefan/i.test(name)) sc -= 40;
    if (v.lang === 'de-DE' || v.lang === 'de_DE') sc += 10;
    return sc;
  }

  // Немецкие голоса системы, лучшие первыми
  function germanVoices() {
    const v = (window.speechSynthesis?.getVoices() || [])
      .filter(x => /^de([-_]|$)/i.test(x.lang || ''));
    if (!v.length) return [];
    // Сетевые нейроголоса без интернета молчат, а на плохом опаздывают —
    // берём только локальные, если они есть.
    const pool = poorNet() && v.some(x => x.localService) ? v.filter(x => x.localService) : v;
    return pool.slice().sort((a, b) => voiceScore(b) - voiceScore(a));
  }

  function pickBestVoice() {
    return germanVoices()[0] || null;
  }

  // Голос по имени (opts.voiceName) — только из немецких
  function findVoice(name) {
    if (!name) return null;
    return germanVoices().find(v => v.name === name || v.voiceURI === name) || null;
  }

  /* Пол голоса по имени — эвристика для диалогов (два персонажа):
     'f' / 'm' / '' (неизвестно). Имена — голоса Windows/Edge, Chrome,
     macOS/iOS и Android. */
  const VOICE_F = /\b(katja|amala|seraphina|louisa|tanja|elke|gisela|klarissa|maja|ingrid|anna|hedda|helena|petra|marlene|vicki|sabine|yara|anke|helga|lena|sarah|eva|female|weiblich)\b/i;
  const VOICE_M = /\b(conrad|killian|florian|kasper|bernd|christoph|ralf|klaus|jonas|stefan|markus|yannick|hans|viktor|martin|male|männlich)\b/i;
  function voiceGender(v) {
    const name = ((v && v.name) || '') + ' ' + ((v && v.voiceURI) || '');
    if (VOICE_F.test(name)) return 'f';
    if (VOICE_M.test(name)) return 'm';
    if (/^Google Deutsch$/i.test((v && v.name) || '')) return 'f';
    return '';
  }

  // Каким путём озвучка пойдёт на этом устройстве: 'speech' — системный
  // голос, 'audio' — mp3 Google TTS (Telegram или нет немецкого голоса).
  function mode() {
    if (inTelegram()) return 'audio';
    return hasSpeech() && pickBestVoice() ? 'speech' : 'audio';
  }

  // Заранее скачать и декодировать фразу (только аудио-путь): следующая
  // реплика очереди стартует без паузы на сеть. Ошибки молча глотаем —
  // при игре фраза загрузится обычным путём.
  function preload(text) {
    text = cleanText(text);
    const found = clips(text);
    if (found.length) { preloadClips([found[0].url]); return; }
    if (!text || mode() !== 'audio' || !getCtx()) return;
    loadBuffer(text).catch(() => {});
  }

  const OFFLINE_NOTICE_KEY = 'dm_tts_offline_notice';
  let offlineNoticeShown = false;

  function resetOfflineNotice() {
    offlineNoticeShown = false;
    try { window.sessionStorage.removeItem(OFFLINE_NOTICE_KEY); } catch (_) {}
    const note = document.getElementById('ttsOfflineNotice');
    if (note) {
      clearTimeout(note._timer);
      note.classList.remove('show');
    }
  }

  function showOfflineNotice(host) {
    if (offlineNoticeShown) return;
    offlineNoticeShown = true;
    try {
      if (window.sessionStorage.getItem(OFFLINE_NOTICE_KEY)) return;
      window.sessionStorage.setItem(OFFLINE_NOTICE_KEY, '1');
    } catch (_) {}

    const message = inTelegram()
      ? 'Без интернета озвучка в Telegram недоступна. Текст и перевод остаются доступны.'
      : 'Озвучка без интернета работает только с установленным немецким голосом. Воспроизведение не гарантируется.';
    let note = document.getElementById('ttsOfflineNotice');
    if (!note) {
      note = document.createElement('div');
      note.id = 'ttsOfflineNotice';
      note.setAttribute('role', 'status');
    }
    note.className = 'dm-toast' + (host ? ' dm-toast-inline' : '');
    // Flashcard notices go after the answer buttons. Grid hosts put them on a new row.
    const actions = host?.querySelector('.card-actions');
    if (actions) actions.after(note);
    else (host || document.body).appendChild(note);
    note.textContent = window.I18N ? I18N.t(message) : message;
    note.classList.add('show');
    note._timer = setTimeout(() => note.classList.remove('show'), 7000);
  }

  /* opts.voiceName — имя системного голоса (speechSynthesis), opts.detune —
     сдвиг тона в центах для аудио-пути (mp3 Google TTS). Оба необязательны:
     без них поведение прежнее. Сначала играем готовый звук, если он есть;
     opts.recorded: false — сразу прежним голосом. */
  function speak(text, opts = {}) {
    const { rate = 0.85, pitch = 1, fallbackDelay = null, spans = null, onEnd = null,
            voiceName = null, detune = 0, onStart = null, noticeHost = null, recorded = true } = opts;
    text = cleanText(text);
    const found = recorded && text ? clips(text) : [];
    if (found.length) { playRecorded(found, text, opts); return; }
    if (!text) {
      // Озвучивать нечего, но ждущий onEnd не должен зависнуть
      if (typeof onEnd === 'function') setTimeout(() => onEnd({ ok: false, reason: 'empty' }), 0);
      return;
    }
    if (navigator.onLine === false) {
      const host = noticeHost || document.activeElement?.closest?.('.vocab-item, .phrase-card, .grammar-box, .flashcard-section');
      showOfflineNotice(host);
      if (mode() === 'audio') {
        stopCurrent();
        if (typeof onEnd === 'function') setTimeout(() => onEnd({ ok: false, reason: 'offline' }), 0);
        return;
      }
    }
    const words = wordCount(text);
    const delay = fallbackDelay ?? (words > 1 ? 1800 : 700);

    stopCurrent();   // прерывает предыдущую озвучку и отдаёт её onEnd

    const ses = newSession(text, onEnd, onStart);
    ses.detune = Number(detune) || 0;
    activeSession = ses;
    // До старта звука ждём загрузку, а не «длину текста»: иначе медленный
    // ответ прокси съедал страховку ещё до первого звука. Настоящий отказ
    // источников закрывает сессию сам (no-audio), таймер тут — только от
    // зависшего запроса. С началом звука ветки переармируют по длительности.
    ses.arm(NET_GRACE);
    unlock();   // мы внутри пользовательского жеста (onclick) — разблокируем тут же
    diag('speak "' + text + '"\nplatform=' + platform() + ' inTG=' + inTelegram() +
         ' ctx=' + ((getCtx() || {}).state) + ' words=' + words + ' fb=' + delay);

    // Фразы с подсветкой всегда идём через аудио-путь: там известна точная
    // длительность MP3, поэтому подсветка синхронна и в браузере, и в Telegram.
    // (speechSynthesis.onboundary ненадёжен — на многих голосах не срабатывает.)
    // Без сети или на плохой mp3 не дождаться: в браузере говорит системный
    // голос, без подсветки.
    const bestVoice = mode() === 'speech' ? pickBestVoice() : null;
    const highlight = spans && spans.length && !poorNet();
    if (!bestVoice) speakAudio(text, spans, ses);
    else if (!highlight || !getCtx()) speakDevice();
    else inTime(loadBuffer(text)).then(() => speakAudio(text, spans, ses),
      () => { if (!ses.done) { if (poorNet()) speakDevice(); else speakAudio(text, spans, ses); } });

    function speakDevice() {
      const u = new SpeechSynthesisUtterance(text);
      u.lang  = 'de-DE';
      u.rate  = Math.max(0.5, rate * pace());
      u.pitch = pitch;
      u.voice = findVoice(voiceName) || pickBestVoice() || preferredVoice || bestVoice;
      ses.arm(NET_GRACE);
      // Сетевому голосу (Edge «Online (Natural)», «Google Deutsch») нужно
      // время на первый ответ сервера — не уходим на фолбэк раньше срока.
      // На плохой сети фолбэк (mp3) хуже медленного движка: ждём дольше.
      const waitStart = Math.max(poorNet() ? 2500 : 0, (u.voice && u.voice.localService === false) ? delay + 800 : delay);
      let settled = false;
      let abandoned = false;   // ушли на аудио-путь: onend этой фразы не наш
      const fb = () => {
        if (settled || ses.done) return;   // остановили раньше, чем голос начал
        settled = true;
        abandoned = true;
        try { window.speechSynthesis.cancel(); } catch (e) {}
        speakAudio(text, spans, ses);
      };
      // Речь пошла — страховку считаем от этого момента, а не от вызова:
      // ожидание голоса в неё больше не входит.
      u.onstart = () => {
        if (abandoned || ses.done) return;
        settled = true;
        ses.arm(0);
        ses.start();
      };
      u.onend   = () => { if (!abandoned) ses.finish(true, 'end'); };
      u.onerror = (e) => {
        // Мы уже ушли на аудио-путь: этот error — эхо нашего же cancel()
        // внутри fb(). Закрывать здесь сессию значило бы сказать «озвучка
        // недоступна» ровно в тот момент, когда Google TTS начинает играть.
        if (abandoned) return;
        // cancel() снаружи (новый speak() или stop()) — прерывание, а не
        // поломка: сессию уже закрыл stopCurrent(), фолбэк не нужен.
        const err = (e && e.error) || '';
        if (err === 'canceled' || err === 'interrupted') return;
        // Уже говорил и сломался — фолбэк не поможет, закрываем сессию
        if (settled) { ses.finish(false, 'error'); return; }
        fb();
      };
      activeUtterance = u;   // держим ссылку, пока говорит (см. выше)
      window.speechSynthesis.speak(u);
      setTimeout(fb, waitStart);
    }
  }

  function speakPhrase(text, spans, opts) {
    speak(text, Object.assign(
      { rate: 0.82, fallbackDelay: 2200, spans: spans || null },
      opts || {}
    ));
  }

  function speakSlow(text, opts) {
    speak(text, Object.assign({ rate: 0.65, recorded: false }, opts || {}));
  }

  function init() {
    window.addEventListener('online', () => { late = 0; resetOfflineNotice(); });
    if (navigator.onLine !== false) resetOfflineNotice();
    const g = () => unlock();
    document.addEventListener('touchend', g, { passive: true });
    document.addEventListener('click',    g, { passive: true });

    if (window.speechSynthesis) {
      const update = () => { preferredVoice = pickBestVoice(); };
      window.speechSynthesis.onvoiceschanged = update;
      update();
    }
    // Не load: его держат чужие медленные адреса (шрифты, telegram.org)
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAhead); else initAhead();
  }

  return { init, speak, speakPhrase, speakSlow, stop, preload, warm, clips, playClip, preloadClips, mode, germanVoices, voiceGender, voiceScore, inTelegram };
})();

TTS.init();
function speak(text, opts) { TTS.speak(text, opts); }
function speakPhrase(text) { TTS.speakPhrase(text); }
function speakSlow(text) { TTS.speakSlow(text); }

// Озвучка фразы с синхронной подсветкой слов внутри её карточки.
function speakPhraseEl(btn, text, opts) {
  const card = btn.closest('.phrase-card');
  const spans = card ? Array.from(card.querySelectorAll('.phrase-de .word-speak')) : [];
  TTS.speakPhrase(text, spans, { noticeHost: card, ...opts });
}
