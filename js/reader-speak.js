/* ═══════════════════════════════════════════════
   reader-speak.js — озвучка в ридере
   Deutsch Meister Course

   Очередь построена на opts.onEnd из js/tts.js (этап 4A): следующий
   кусок стартует по событию завершения предыдущего, без оценки
   длительности и без таймеров.

   Прокси Google TTS обрезает текст до 200 символов, поэтому длинные
   предложения режутся chunkForTts() по границам клауз. Склейка чанков
   даёт исходную строку символ в символ — куски сохраняют свою
   пунктуацию и пробелы.

   Zero dependencies (нужен только TTS из js/tts.js).
   ═══════════════════════════════════════════════ */

const ReaderSpeak = (() => {

  const MAX  = 200;   // лимит прокси
  const CONJ = ['dass', 'weil', 'und', 'aber', 'denn', 'oder', 'sondern'];

  /* ── Нарезка под лимит прокси ── */

  // Длинное слово (> MAX) режем только в крайнем случае: в живом тексте
  // таких нет, но лучше отдать два куска, чем молча потерять хвост.
  function bySpace(piece) {
    if (piece.length <= MAX) return [piece];
    const out = [];
    let rest = piece;
    while (rest.length > MAX) {
      let cut = rest.lastIndexOf(' ', MAX - 1);
      if (cut <= 0) {
        console.warn('[ReaderSpeak] слово длиннее лимита, режем по ' + MAX);
        cut = MAX - 1;
      }
      out.push(rest.slice(0, cut + 1));   // пробел остаётся в левом куске
      rest = rest.slice(cut + 1);
    }
    if (rest) out.push(rest);
    return out;
  }

  function chunkForTts(text) {
    const src = String(text == null ? '' : text);
    if (!src.trim()) return [];
    if (src.length <= MAX) return [src];

    // 1) точки разреза: после , ; : — – и перед союзом
    const cuts = new Set();
    let m;

    const punct = /[,;:—–]\s+/g;
    while ((m = punct.exec(src)) !== null) cuts.add(m.index + m[0].length);

    const conj = new RegExp('\\s+(?:' + CONJ.join('|') + ')\\s+', 'gi');
    while ((m = conj.exec(src)) !== null) {
      const lead = (m[0].match(/^\s+/) || [''])[0].length;
      cuts.add(m.index + lead);           // пробел слева, союз начинает кусок
      conj.lastIndex = m.index + lead + 1;
    }

    const idx = [0].concat(Array.from(cuts).sort((a, b) => a - b), [src.length])
      .filter((v, i, a) => i === 0 || v !== a[i - 1]);

    // 2) куски, каждый не длиннее лимита
    let pieces = [];
    for (let i = 0; i + 1 < idx.length; i++) {
      pieces = pieces.concat(bySpace(src.slice(idx[i], idx[i + 1])));
    }

    // 3) жадная склейка до лимита
    const out = [];
    let buf = '';
    pieces.forEach(p => {
      if (!buf) { buf = p; return; }
      if (buf.length + p.length <= MAX) buf += p;
      else { out.push(buf); buf = p; }
    });
    if (buf) out.push(buf);
    return out;
  }

  /* ── Тост об ошибке (тихий, без alert и модалок) ── */

  function toast(msg) {
    try {
      let el = document.getElementById('rdToast');
      if (!el) {
        el = document.createElement('div');
        el.id = 'rdToast';
        el.className = 'dm-toast';        // вид уже есть в css/base.css
        document.body.appendChild(el);
      }
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(el._t);
      el._t = setTimeout(() => { try { el.classList.remove('show'); } catch (e) {} }, 2600);
    } catch (e) {
      console.warn('[ReaderSpeak] тост не показался', e);
    }
  }

  /* ── Очередь ── */

  // gen растёт на каждом старте и остановке: висящие onEnd от прерванной
  // озвучки сравнивают свой token с gen и молча выходят.
  let gen   = 0;
  let state = null;

  function isPlaying(kind) {
    if (!state) return false;
    return kind ? state.kind === kind : true;
  }

  function setSound(queue, item) {
    if (queue.sounding === item) return;
    const previous = queue.sounding;
    queue.sounding = item;
    try {
      if (previous) queue.onSound?.(previous, false);
      if (item) queue.onSound?.(item, true);
    } catch (e) {
      console.warn('[ReaderSpeak] onSound бросил исключение', e);
    }
  }

  function finish(ok, reason) {
    const prev = state;
    state = null;
    gen++;
    if (prev) setSound(prev, null);
    if (prev && typeof prev.onDone === 'function') {
      try { prev.onDone({ ok: !!ok, reason: reason || (ok ? 'end' : 'stopped') }); }
      catch (e) { console.warn('[ReaderSpeak] onDone бросил исключение', e); }
    }
  }

  function stop() {
    if (!state) { try { TTS.stop(); } catch (e) {} return; }
    gen++;                              // onEnd прерванного куска станет чужим
    try { TTS.stop(); } catch (e) {}
    finish(false, 'interrupted');
  }

  function step() {
    if (!state) return;
    const token = state.token;
    if (token !== gen) return;

    if (state.k >= state.q.length) { finish(true, 'end'); return; }

    const cur = state.q[state.k++];
    if (cur.first && typeof state.onItem === 'function') {
      try { state.onItem(cur.item, cur.idx); }
      catch (e) { console.warn('[ReaderSpeak] onItem бросил исключение', e); }
    }

    // Следующие куски качаем, пока звучит этот, — без паузы на сеть между
    // репликами. Готовых файлов берём несколько и после текущего, прежним
    // голосом — один (только аудио-путь, см. TTS.preload).
    const next = state.q[state.k];
    TTS.preloadClips(state.q.slice(state.k - 1).filter(p => p.clips).map(p => p.clips[0].url));
    if (state.preload && next && !next.clips && typeof TTS.preload === 'function') {
      try { TTS.preload(next.chunk); } catch (e) { /* не критично */ }
    }

    // opts.tts элемента (голос, высота, сдвиг тона) — поверх общей скорости
    // recorded: false — готовый звук здесь уже искали
    const ttsOpts = Object.assign({ rate: state.rate, recorded: false }, cur.item.tts || {});
    const isCurrent = () => state && state.token === token && token === gen;
    const play = cur.clips
      ? opts => TTS.playClip(cur.clips[0].url, Object.assign(opts, {
          gain: cur.clips[0].gain,
          onProgress: sec => { if (isCurrent()) state.onProgress?.(cur.item, sec, cur.clips[0]); }
        }))
      : opts => TTS.speak(cur.chunk, Object.assign(ttsOpts, opts));
    play({
      onStart: () => { if (isCurrent()) setSound(state, cur.item); },
      onEnd: res => {
        if (!isCurrent()) return;
        setSound(state, null);
        // Готовый файл не сыграл: берём запасной, а нет его — читаем то же
        // предложение прежним голосом и прежними кусками. Без тоста.
        if (res.reason === 'clip') {
          const rest = cur.clips.slice(1);
          state.q.splice(--state.k, 1, ...(rest.length
            ? [Object.assign({}, cur, { clips: rest, first: false })]
            : chunksOf(cur.item.fallback || [{ ...cur.item, clips: null }], cur.idx)));
          step();
          return;
        }
        if (res.reason === 'interrupted') { finish(false, res.reason); return; }
        if (res.reason === 'empty') { step(); return; }                 // нечего играть
        if (!res.ok) {
          console.warn('[ReaderSpeak] озвучка не удалась: ' + res.reason);
          if (res.reason !== 'offline') toast('Озвучка недоступна');
          finish(false, res.reason);
          return;
        }
        // Пауза между элементами (реплики диалога), не между кусками одной
        const nx = state.q[state.k];
        const gap = cur.item.gap === undefined ? state.gap : cur.item.gap;
        if (gap > 0 && nx && nx.first) {
          setTimeout(() => { if (state && state.token === token && token === gen) step(); }, gap);
          return;
        }
        step();
      }
    });
  }

  // Элементы → куски очереди. Готовый mp3 играет целиком, его не режем.
  function chunksOf(items, base) {
    const q = [];
    items.forEach((it, i) => {
      const idx = base === undefined ? i : base;
      const clips = it.clips === undefined ? TTS.clips(it.text, it.who) : it.clips;
      if (clips && clips.length) { q.push({ clips, item: it, idx, first: true }); return; }
      chunkForTts(it.text).forEach((chunk, ci) => q.push({ chunk, item: it, idx, first: ci === 0 }));
    });
    return q;
  }

  // items: [{ text, el, tts? }] — для предложения один элемент, для страницы
  // много. tts — опции TTS.speak для этого элемента (voiceName, pitch,
  // detune): так у реплик диалога разные голоса. opts.gap — пауза (мс)
  // между элементами, opts.preload — качать следующий кусок заранее.
  // Готовая озвучка ищется сама (item.who — кто говорит в диалоге); item.gap —
  // своя пауза после элемента, item.fallback — чем читать, если файл не сыграл.
  // opts.onProgress(item, секунда, файл) — где сейчас звук.
  function run(items, opts) {
    const o = opts || {};
    stop();                             // новый запрос прерывает прежний

    const list = (items || []).filter(it => it && String(it.text || '').trim());
    if (!list.length) return false;

    const q = chunksOf(list);
    if (!q.length) return false;

    state = {
      kind:   o.kind || 'text',
      token:  gen,
      q:      q,
      k:      0,
      rate:   typeof o.rate === 'number' ? o.rate : 0.9,
      gap:    typeof o.gap === 'number' ? o.gap : 0,
      preload: !!o.preload,
      onItem: o.onItem || null,
      onSound: o.onSound || null,
      onProgress: o.onProgress || null,
      sounding: null,
      onDone: o.onDone || null
    };
    step();
    return true;
  }

  /* ── Публичные сценарии ── */

  // Словоформа как в тексте, не лемма
  function word(text, opts) {
    return run([{ text: text, el: (opts && opts.el) || null }],
      Object.assign({ kind: 'word', rate: 0.9 }, opts || {}));
  }

  function sentence(text, opts) {
    return run([{ text: text, el: (opts && opts.el) || null }],
      Object.assign({ kind: 'sentence', rate: 0.9 }, opts || {}));
  }

  function page(items, opts) {
    return run(items, Object.assign({ kind: 'page', rate: 0.9 }, opts || {}));
  }

  return { chunkForTts, word, sentence, page, run, stop, isPlaying, toast };
})();
