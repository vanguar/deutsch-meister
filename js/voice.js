/* ═══════════════════════════════════════════════════════
   VOICE.JS — готовая озвучка: какой mp3 у какого текста

   Звук лежит в data/audio, один файл на «голос + текст». К каждой странице
   (урок, диалог, книга, статья…) есть свой маленький список, грузится
   только он:
     data/audio/<раздел>/<id>-<f|m>.json   — женский или мужской голос
     data/audio/<раздел>/<id>.json         — диалог: у каждого свой голос
   Строка списка: хеш → [отпечаток звука, громкость в дБ, время слов].

   Ищем по хешу ТЕКСТА, а не по номеру: исправили предложение — старый звук
   к нему больше не подойдёт, и его прочтёт прежний голос. Играет js/tts.js,
   он сам спрашивает Voice.clips(). Файлы делает tools/audio/make.js, он же
   берёт отсюда clipHash.

   Скорость речи (dm_voice_rate) — тоже одна на всё: кнопки [data-rate] в
   профиле и строка в «Aa». Замедляет stretch(), высота голоса не меняется.

   Выбор «Женский | Мужской» один на всё приложение (dm_voice). Кнопки
   [data-voice] — в профиле на главной; в ридере выбор есть и в его
   настройках «Aa».
   ═══════════════════════════════════════════════════════ */

const Voice = (() => {
  const VOICES = ['f', 'm'];
  const KEY = 'dm_voice', RATE_KEY = 'dm_voice_rate';
  const RATES = [0.7, 0.85, 1];
  const inBrowser = typeof document !== 'undefined';
  // Корень сайта: уроки лежат на три папки глубже
  const ROOT = inBrowser && document.currentScript ? new URL('../', document.currentScript.src).href : '';
  const DIR = ROOT + 'data/audio/';

  // cyrb53, 64 бита: синхронный и одинаковый в браузере и в Node
  function clipHash(voice, text) {
    const s = voice + '\n' + text;
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    const hex = n => (n >>> 0).toString(16).padStart(8, '0');
    return hex(b) + hex(a);
  }

  const listUrl = (name, g) => DIR + name + (g ? '-' + g : '') + '.json';
  // v — отпечаток самого звука: переозвученный файл не возьмётся из кеша
  const clipUrl = (hash, v) => DIR + hash.slice(0, 2) + '/' + hash + '.mp3?v=' + v;

  /* ── Выбор голоса ── */

  function get() {
    try { return localStorage.getItem(KEY) === 'm' ? 'm' : 'f'; } catch (e) { return 'f'; }
  }

  // Выбор, сделанный раньше в читалке, переезжает один раз
  try {
    const old = !localStorage.getItem(KEY) && JSON.parse(localStorage.getItem('dm_reader_prefs'));
    if (old && old.voice === 'm') localStorage.setItem(KEY, 'm');
  } catch (e) { /* нет хранилища — будет женский */ }

  const listeners = [];
  const onChange = fn => { listeners.push(fn); };

  function set(g) {
    g = g === 'm' ? 'm' : 'f';
    if (g === get()) return;
    try { localStorage.setItem(KEY, g); } catch (e) { /* выбор проживёт до перезагрузки */ }
    chosen = g;
    paint();
    ready = load();
    listeners.forEach(fn => fn(g));
  }

  /* ── Скорость ── */

  let pace = null;   // выбор, если localStorage недоступен
  function rate() {
    if (pace) return pace;
    try { const r = Number(localStorage.getItem(RATE_KEY)); return RATES.includes(r) ? r : 1; } catch (e) { return 1; }
  }
  const rateListeners = [];
  const onRate = fn => { rateListeners.push(fn); };
  function setRate(r) {
    r = Number(r);
    if (!RATES.includes(r) || r === rate()) return;
    pace = r;
    try { localStorage.setItem(RATE_KEY, String(r)); } catch (e) { /* выбор проживёт до перезагрузки */ }
    paint();
    rateListeners.forEach(fn => fn(r));
  }

  /* Медленнее, но тем же голосом: звук режется на кусочки по 40 мс, и они
     складываются внахлёст реже, чем шли. Место каждого следующего подбирается
     так, чтобы волна продолжалась без скачка (WSOLA). */
  function stretch(x, hz, speed) {
    const H = Math.round(hz * 0.02), N = 2 * H, S = Math.round(hz * 0.008);
    if (speed === 1 || x.length < 2 * N) return x;
    const out = new Float32Array(Math.ceil(x.length / speed) + 2 * N), fade = new Float32Array(H);
    for (let i = 0; i < H; i++) fade[i] = 0.5 - 0.5 * Math.cos(Math.PI * i / H);
    out.set(x.subarray(0, H));
    let was = 0, at = H;
    for (; ; at += H) {
      const want = Math.round(at * speed), next = was + H;   // next — естественное продолжение
      if (want + S + N >= x.length || next + H >= x.length) break;
      let best = want, top = -Infinity;
      for (let p = Math.max(0, want - S); p <= want + S; p += 2) {
        let sum = 0, pow = 1e-6;
        for (let i = 0; i < H; i += 4) { sum += x[p + i] * x[next + i]; pow += x[p + i] * x[p + i]; }
        const like = sum / Math.sqrt(pow);
        if (like > top) { top = like; best = p; }
      }
      for (let i = 0; i < H; i++) out[at + i] = x[next + i] * (1 - fade[i]) + x[best + i] * fade[i];
      was = best;
    }
    // Хвост — как есть
    const rest = x.subarray(was + H, Math.min(x.length, was + H + out.length - at));
    out.set(rest, at);
    return out.subarray(0, at + rest.length);
  }

  /* ── Списки открытой страницы ── */

  const lists = Object.create(null);   // удачные загрузки, по адресу
  let chosen = null;                   // выбор, если localStorage недоступен
  let names = [];                      // что открыто: ['lessons/a1-01']
  let open = [];                       // загруженные списки: сначала выбранный голос
  let ready = Promise.resolve(false);
  const current = () => chosen || get();

  function fetchList(name, g) {
    const url = listUrl(name, g);
    if (!lists[url]) {
      lists[url] = fetch(url)
        .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .catch(e => { delete lists[url]; throw e; });
    }
    return lists[url];
  }

  // Второй голос нужен только без сети — вдруг скачан именно он
  function load() {
    const mine = names, g = current();
    const voices = navigator.onLine === false ? [g, VOICES.find(v => v !== g)] : [g];
    const jobs = mine.flatMap(n => (n.cast ? [fetchList(n.name, '')] : voices.map(v => fetchList(n.name, v))));
    return Promise.allSettled(jobs).then(done => {
      if (mine !== names || g !== current()) return ready;
      open = done.filter(r => r.status === 'fulfilled').map(r => r.value);
      if (inBrowser && open.length) document.dispatchEvent(new Event('voice-ready'));   // js/tts.js качает звук заранее
      return open.length > 0;
    });
  }

  // use('lessons/a1-01') или use('dialogs/a1-03', {cast: true}); несколько —
  // use([...]). Прежние списки забываются. Ждать не обязательно: пока
  // списка нет, читает прежний голос.
  function use(what, opts) {
    names = [].concat(what || []).map(n => (typeof n === 'string' ? { name: n, cast: !!(opts && opts.cast) } : n));
    open = [];
    ready = load();
    return ready;
  }

  // Звук текста в порядке предпочтения; пусто — читаем прежним путём.
  // who — кто говорит (в диалоге).
  function clips(text, who) {
    const out = [];
    for (const list of open) {
      const voice = list.cast ? list.cast[who] : list.voice;
      const hash = voice && clipHash(voice, text), row = hash && list.clips[hash];
      if (!row) continue;
      const url = clipUrl(hash, row[0]);   // одно слово бывает в двух открытых списках
      if (!out.some(c => c.url === url)) out.push({ url, gain: row[1], times: row[2] || null });
    }
    return out;
  }

  // Что скачать для офлайна: список и звук выбранного голоса, не больше room
  // адресов. Предложения идут раньше отдельных слов (так лежит в списке).
  function files(name, opts, room) {
    const g = opts && opts.cast ? '' : current();
    return fetchList(name, g).then(l => [listUrl(name, g)]
      .concat(Object.keys(l.clips).map(h => clipUrl(h, l.clips[h][0]))).slice(0, Math.max(0, room)), () => []);
  }

  // Какое слово звучит на секунде sec: номер последнего начавшегося
  function wordAt(times, sec) {
    let i = 0;
    while (i + 1 < times.length && times[i + 1] / 100 <= sec) i++;
    return i;
  }

  /* ── Кнопка «Женский | Мужской» ── */

  function paint() {
    if (!inBrowser) return;
    document.querySelectorAll('[data-voice]').forEach(b =>
      b.setAttribute('aria-pressed', String(b.dataset.voice === current())));
    document.querySelectorAll('[data-rate]').forEach(b =>
      b.setAttribute('aria-pressed', String(Number(b.dataset.rate) === rate())));
  }

  if (inBrowser) {
    document.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest('[data-voice]');
      if (b) set(b.dataset.voice);
      const r = e.target.closest && e.target.closest('[data-rate]');
      if (r) setRate(r.dataset.rate);
    });
    const start = () => {
      // Урок открывает свой список сам: в 68 оболочках звать Voice.use некому
      if (typeof LESSON_DATA !== 'undefined' && document.querySelector('.lesson-meta')) use('lessons/' + LESSON_DATA.id);
      paint();
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
    // Сеть пропала — самое время вспомнить про второй голос; выбор сменили
    // в другой вкладке — догоняем
    window.addEventListener('offline', () => { if (names.length) ready = load(); });
    window.addEventListener('storage', e => {
      if (e.key === KEY) { chosen = null; paint(); ready = load(); }
      if (e.key === RATE_KEY) { pace = null; paint(); rateListeners.forEach(fn => fn(rate())); }
    });
  }

  return { VOICES, clipHash, get: current, set, onChange, RATES, rate, setRate, onRate, stretch, use, ready: () => ready, clips, files, wordAt };
})();

if (typeof module !== 'undefined') module.exports = Voice;
