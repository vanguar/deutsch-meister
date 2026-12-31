const CACHE = 'deutsch-meister-v322';
const SCOPE_PATH = new URL(self.registration.scope).pathname.replace(/\/$/, '');
const BASE = SCOPE_PATH === '' ? '' : SCOPE_PATH;

// Only pre-cache the shell — lesson files are cached on first visit
const STATIC = [
  BASE + '/',
  BASE + '/index.html',
  BASE + '/manifest.json',
  BASE + '/css/base.css?v=322',
  BASE + '/css/sidebar.css?v=322',
  BASE + '/css/home.css?v=322',
  BASE + '/css/lesson.css?v=322',
  BASE + '/css/exercises.css?v=322',
  BASE + '/js/i18n.js?v=322',
  BASE + '/js/access.js?v=322',
  BASE + '/i18n/uk/ui.js?v=322',
  BASE + '/i18n/ar/ui.js?v=322',
  BASE + '/js/tg-theme.js?v=322',
  BASE + '/js/theme.js?v=322',
  BASE + '/js/progress-model.js?v=322',
  BASE + '/js/progress.js?v=322',
  BASE + '/js/word-watch.js?v=322',
  BASE + '/js/offline.js?v=322',
  BASE + '/css/offline.css?v=322',
  BASE + '/js/tabbar.js?v=322',
  BASE + '/js/lesson-render.js?v=322',
  BASE + '/data/course/previews.json',
  BASE + '/i18n/uk/course/previews.json',
  BASE + '/i18n/ar/course/previews.json',
  BASE + '/js/exercises.js?v=322',
  BASE + '/js/flashcards.js?v=322',
  BASE + '/js/tts.js?v=322',
  BASE + '/js/telegram.js?v=322',
  BASE + '/js/cloud-sync.js?v=322',
  BASE + '/js/install-app.js?v=322',
  BASE + '/js/support.js?v=322',
  BASE + '/js/feasts.js?v=322',
  BASE + '/js/home.js?v=322',
  BASE + '/js/referral.js?v=322',
  BASE + '/js/vocab.js?v=322',
  BASE + '/js/sw-register.js?v=322',
  // Читалка: оболочка библиотеки и её движок. Каталог книг — маленький
  // и нужен сразу, поэтому он в прекеше; ?v= у .json нет намеренно:
  // bump_version.py версионирует только .js/.css, а запросы всё равно
  // идут network-first, так что свежее приходит из сети.
  BASE + '/books.html',
  BASE + '/news.html',
  BASE + '/css/reader.css?v=322',
  BASE + '/js/image-reveal.js?v=322',
  BASE + '/js/library.js?v=322',
  BASE + '/js/reader.js?v=322',
  BASE + '/js/tip-swipe.js?v=322',
  BASE + '/js/reader-tip.js?v=322',
  BASE + '/js/reader-gloss.js?v=322',
  BASE + '/js/reader-words.js?v=322',
  BASE + '/js/reader-speak.js?v=322',
  BASE + '/js/voice.js?v=322',
  BASE + '/js/reader-cards.js?v=322',
  BASE + '/js/reader-dict.js?v=322',
  BASE + '/css/news.css?v=322',
  BASE + '/js/news.js?v=322',
  // Диалоги: оболочка, движок и оглавление; сами диалоги (data/dialogs/*.json)
  // и фото кладутся в кеш при первом открытии, как главы книг
  BASE + '/dialogs.html',
  BASE + '/css/dialogs.css?v=322',
  BASE + '/js/scenes.js?v=322',
  BASE + '/js/dialogs.js?v=322',
  // Автошкола: оболочка, движок и оглавление; уроки и знаки — при открытии
  BASE + '/fahrschule.html',
  BASE + '/css/fahrschule.css?v=322',
  BASE + '/js/fahrschule.js?v=322',
  // Земли Германии: оболочка, движок, витрина и карта; тексты — при открытии
  BASE + '/history.html',
  BASE + '/css/history.css?v=322',
  BASE + '/js/history.js?v=322',
  BASE + '/data/history/index.json',
  BASE + '/js/reader-shell.js?v=322',
  BASE + '/holidays.html',
  BASE + '/css/holidays.css?v=322',
  BASE + '/js/holidays.js?v=322',
  BASE + '/icons/holidays.svg',
  BASE + '/data/holidays/index.json',
  BASE + '/i18n/uk/holidays/index.json',
  BASE + '/i18n/ar/holidays/index.json',
  // Повторение слов: оболочка и движок; словарь — data/vocab/index.json ниже
  BASE + '/review.html',
  BASE + '/css/review.css?v=322',
  BASE + '/js/review.js?v=322',
  BASE + '/js/review-page.js?v=322',
  BASE + '/data/compounds/index.json',
  // Идиомы: оболочка, движок и тексты; рисунки — при открытии
  BASE + '/idioms.html',
  BASE + '/css/idioms.css?v=322',
  BASE + '/js/idioms.js?v=322',
  BASE + '/data/idioms/index.json',
  // Грамматика: оболочка, движок и оглавление; темы — при открытии
  BASE + '/grammar.html',
  BASE + '/css/grammar.css?v=322',
  BASE + '/js/grammar-model.js?v=322',
  BASE + '/js/grammar-toon.js?v=322',
  BASE + '/js/grammar.js?v=322',
  BASE + '/data/grammar/index.json',
  BASE + '/kino.html',
  BASE + '/css/kino.css?v=322',
  BASE + '/js/kino.js?v=322',
  BASE + '/data/kino/index.json',
  // Leben in Deutschland: оболочка, движок, оглавление; вопросы и картинки — при открытии
  BASE + '/lid.html',
  BASE + '/css/lid.css?v=322',
  BASE + '/js/lid.js?v=322',
  BASE + '/data/lid/index.json',
  BASE + '/laender.html',
  BASE + '/css/laender.css?v=322',
  BASE + '/js/laender.js?v=322',
  BASE + '/data/laender/lands.json',
  BASE + '/data/laender/map.json',
  BASE + '/data/books/index.json',
  BASE + '/data/news/index.json',
  BASE + '/data/dialogs/index.json',
  BASE + '/data/fahrschule/index.json',
  // словарь курса (вкладка «Словарь»): ~130 КБ, нужен и офлайн
  BASE + '/data/vocab/index.json',
  BASE + '/icons/icon.svg',
  BASE + '/icons/icon-192.png',
];
const SHARED_ASSETS = new Map();
for (const asset of STATIC) {
  const versioned = /^(.*\.(?:js|css))\?v=(\d+)$/.exec(asset);
  if (versioned) SHARED_ASSETS.set(versioned[1], { url: asset, version: Number(versioned[2]) });
}

// Прекеш — цельный выпуск: страницы, скрипты и списки одной версии. Новый
// выпуск ставит новый воркер с новым CACHE, поэтому внутри версии эти файлы
// не меняются и идут из памяти сразу, без сети. Новости обновляются чаще.
const PRECACHED = new Set(STATIC.map(asset => new URL(asset, self.location.origin).href));
const LIVE = new Set([BASE + '/data/news/index.json']);
// Переведённые списки слов и тем нужны не всем: в кеш выпуска — при первом чтении
const RELEASE_LIST = new RegExp('^' + BASE + '/i18n/(?:uk|ar)/(?:grammar|vocab)/index\\.json$');

// Первое открытие и перезагрузка берут страницу из сети, чтобы выпуск был
// свежим; переход внутри приложения (вкладки, «назад») — из памяти.
async function released(req, u) {
  if (['no-cache', 'reload', 'no-store'].includes(req.cache) || LIVE.has(u.pathname)) return null;
  if (req.mode === 'navigate' && !(req.referrer || '').startsWith(self.location.origin + BASE + '/')) return null;
  if (!PRECACHED.has(ownedUrl(req.url)) && !RELEASE_LIST.test(u.pathname)) return null;
  const hit = await caches.match(ownedUrl(req.url), { cacheName: CACHE }).catch(() => null);
  if (!hit || req.mode !== 'navigate') return hit || null;
  // Сеть доставки могла при установке отдать страницу прошлого выпуска: такую не берём
  const own = /js\/theme\.js\?v=(\d+)/.exec(await hit.clone().text());
  return own && 'deutsch-meister-v' + own[1] === CACHE ? hit : null;
}

// Главы (data/books/*/ch-NN.json) и glossary.json НЕ прекешируются:
// библиотека будет расти, и складывать её целиком в кеш не масштабируется.
// Они попадают в кеш на первом успешном чтении (обычная ветка fetch ниже)
// и оттуда же отдаются без сети.
// Исходники книг в кеш не кладём вообще: это материалы сборки, не рантайм.
const NO_STORE = [
  /\/data\/books\/[^/]+\/raw\.txt$/,
  /\/tools\/sources\//
];

function isNoStore(url) {
  const path = new URL(url).pathname;
  return NO_STORE.some(re => re.test(path));
}

// skipWaiting() зовём ПЕРВЫМ делом, до прекеша. Раньше он висел на
// .then() после addAll — а addAll отклоняется целиком, если хотя бы один
// URL не отдался. Один битый адрес в списке (или моргнувшая сеть) означал
// проваленную установку: новый воркер не активировался НИКОГДА, старый
// продолжал отдавать старые файлы, и пользователь не мог это починить
// ни удалением PWA, ни очисткой кэша. Поэтому теперь каждый файл кладётся
// отдельно и его неудача не роняет остальные: прекеш — оптимизация для
// офлайна, а не условие работы.
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE).then(c => Promise.all(
      STATIC.map(url => c.add(new Request(new URL(url, self.location.origin), { cache: 'reload' })).catch(err => {
        console.warn('[SW] не удалось прекешировать ' + url, err);
      }))
    )).catch(err => console.warn('[SW] прекеш недоступен', err))
  );
});

// Own namespace only: other GitHub Pages apps share this origin.
const PREFIX = 'deutsch-meister:' + (BASE || '/') + ':';
const RUNTIME = PREFIX + 'runtime';
const PACK_PREFIX = PREFIX + 'pack:';
const META = new URL(BASE + '/__offline_pack__', self.location.origin).href;
const busyPacks = new Set();
// Recorded speech that was listened to: two caches of up to 50 MB. When the
// newer one is full, the older one goes and a new one starts, so about 100 MB
// of the latest speech stay. Downloaded packs are not touched.
const SPEECH_PREFIX = PREFIX + 'speech:';
const SPEECH_HALF = 50 * 1024 * 1024;
const SPEECH_SIZE = new URL(BASE + '/__speech_size__', self.location.origin).href;
let speechQueue = Promise.resolve();

async function packs() {
  const out = [];
  for (const key of await caches.keys()) {
    if (!key.startsWith(PACK_PREFIX)) continue;
    const cache = await caches.open(key), meta = await cache.match(META);
    if (meta) out.push({ key, meta: await meta.json(), cache });
  }
  return out;
}

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const runtime = await caches.open(RUNTIME);
    for (const key of await caches.keys()) {
      if (!/^deutsch-meister-v\d+$/.test(key) || key === CACHE) continue;
      const old = await caches.open(key);
      for (const req of await old.keys()) {
        const u = new URL(req.url);
        if (u.origin === self.location.origin && u.pathname.startsWith(BASE + '/') && !(await runtime.match(req))) {
          await runtime.put(req, await old.match(req));
        }
      }
      await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

function ownedUrl(raw) {
  const u = new URL(raw, self.registration.scope);
  if (u.origin !== self.location.origin || !u.pathname.startsWith(BASE + '/') || isNoStore(u.href)) throw new Error('Invalid offline resource');
  u.hash = '';
  // Never persist Telegram initData or other navigation query parameters.
  if (u.pathname.endsWith('.html') || u.pathname.endsWith('/')) u.search = '';
  return u.href;
}

async function savePack(pack, rawUrls, progress) {
  if (!pack || typeof pack.id !== 'string' || !Array.isArray(rawUrls) || rawUrls.length > 500) throw new Error('Invalid offline pack');
  if (busyPacks.has(pack.id)) throw new Error('Download already running');
  busyPacks.add(pack.id);
  const key = PACK_PREFIX + encodeURIComponent(pack.id) + ':' + Date.now();
  const cache = await caches.open(key);
  try {
    const urls = [...new Set(rawUrls.map(ownedUrl))];
    const page = ownedUrl(pack.page), href = new URL(pack.href, self.registration.scope);
    ownedUrl(href.href);
    if (!urls.includes(page)) throw new Error('Missing page');
    let next = 0, done = 0, failed = false;
    // A book with speech is hundreds of small files: eight at a time
    const worker = async () => { while (next < urls.length && !failed) await save(urls[next++]); };
    const save = async raw => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      let res;
      try { res = await fetch(raw, { cache: 'reload', signal: controller.signal }); }
      finally { clearTimeout(timer); }
      if (!res.ok || res.type === 'opaque') throw new Error('HTTP ' + res.status);
      if (/\.css(?:\?|$)/.test(raw)) {
        const css = await res.clone().text();
        for (const m of css.matchAll(/url\(\s*['"]?([^)'"\s]+)['"]?\s*\)/g)) {
          try { const url = ownedUrl(new URL(m[1], raw).href); if (!urls.includes(url)) urls.push(url); } catch (_) { /* external font: use fallback */ }
        }
      }
      await cache.put(raw, res);
      progress({ done: ++done, total: urls.length });
    };
    // Wait for every worker, so that nothing is written after a failure
    const ends = await Promise.allSettled(Array.from({ length: 8 }, () => worker().catch(e => { failed = true; throw e; })));
    const broken = ends.find(e => e.status === 'rejected');
    if (broken) throw broken.reason;
    // Commit marker LAST. A failed/quota-exceeded download is never advertised.
    await cache.put(META, new Response(JSON.stringify({ id: pack.id, lang: ['ru', 'uk', 'ar'].includes(pack.lang) ? pack.lang : 'ru', voice: ['f', 'm'].includes(pack.voice) ? pack.voice : undefined, title: String(pack.title || pack.id), page, href: href.href, savedAt: Date.now(), count: urls.length }), { headers: { 'Content-Type': 'application/json' } }));
    for (const old of await packs()) if (old.meta.id === pack.id && old.key !== key) await caches.delete(old.key);
    return true;
  } catch (err) { await caches.delete(key); throw err; }
  finally { busyPacks.delete(pack.id); }
}

self.addEventListener('message', e => {
  const d = e.data;
  if (d === 'SKIP_WAITING' || d?.type === 'SKIP_WAITING') { self.skipWaiting(); return; }
  const port = e.ports && e.ports[0]; if (!port) return;
  e.waitUntil((async () => {
    try {
      let result;
      if (d.type === 'OFFLINE_LIST') result = (await packs()).map(p => p.meta);
      else if (d.type === 'OFFLINE_REMOVE') {
        if (busyPacks.has(d.id)) throw new Error('Download already running');
        for (const p of await packs()) if (p.meta.id === d.id) await caches.delete(p.key);
        result = true;
      } else if (d.type === 'OFFLINE_SAVE') result = await savePack(d.pack, d.urls, progress => port.postMessage({ progress }));
      else throw new Error('Unknown offline request');
      port.postMessage({ result });
    } catch (err) { port.postMessage({ error: err.message }); }
  })());
});

async function cached(req) {
  const url = ownedUrl(req.url);
  const names = [CACHE, RUNTIME, ...(await packs()).sort((a,b) => b.meta.savedAt - a.meta.savedAt).map(p => p.key)];
  for (const name of names) {
    const cache = await caches.open(name);
    const found = await cache.match(url); if (found) return found;
  }
  // Keep downloaded resources readable if they only exist under another version.
  for (const name of names) {
    const found = await (await caches.open(name)).match(url, { ignoreSearch: true });
    if (found) return found;
  }
  return null;
}

async function speechCaches() {
  const number = key => Number(key.slice(SPEECH_PREFIX.length));
  return (await caches.keys()).filter(key => key.startsWith(SPEECH_PREFIX)).sort((a, b) => number(b) - number(a));
}

// One at a time: the size of the cache is a counter
function rememberSpeech(url, response) {
  speechQueue = speechQueue.then(async () => {
    const size = (await response.clone().blob()).size;
    let [key = SPEECH_PREFIX + 1] = await speechCaches(), cache = await caches.open(key);
    let total = Number(await (await cache.match(SPEECH_SIZE))?.text() || 0);
    if (total + size > SPEECH_HALF) {
      key = SPEECH_PREFIX + (Number(key.slice(SPEECH_PREFIX.length)) + 1);
      cache = await caches.open(key);
      total = 0;
      for (const old of (await speechCaches()).slice(2)) await caches.delete(old);
    }
    if (await cache.match(url)) return;
    await cache.put(url, response);
    await cache.put(SPEECH_SIZE, new Response(String(total + size)));
  }).catch(() => { /* Storage failures must not break the sound. */ });
  return speechQueue;
}

async function savedSpeech(url, waitUntil) {
  const [now, before] = await speechCaches();
  const fresh = now && await caches.match(url, { cacheName: now });
  if (fresh) return fresh;
  const older = before && await caches.match(url, { cacheName: before });
  if (older) { waitUntil(rememberSpeech(url, older.clone())); return older; }   // still in use: keep it
  return caches.match(url);
}

async function rememberResponse(req, response) {
  try {
    if (RELEASE_LIST.test(new URL(req.url).pathname)) { await (await caches.open(CACHE)).put(ownedUrl(req.url), response); return; }
    const cache = await caches.open(RUNTIME);
    await cache.put(ownedUrl(req.url), response);
    const entries = await cache.keys();
    for (const old of entries.slice(0, Math.max(0, entries.length - 400))) await cache.delete(old);
  } catch (_) { /* Storage/quota failures must not break an online page. */ }
}

self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET' || u.origin !== self.location.origin || !u.pathname.startsWith(BASE + '/') || isNoStore(req.url)) return;
  // Ролики браузер берёт кусками (Range) сам; в кеш мегабайты видео не кладём
  if (u.pathname.endsWith('.mp4')) return;
  const speech = u.pathname.startsWith(BASE + '/data/audio/') && u.pathname.endsWith('.mp3') && !!u.search;
  e.respondWith((async () => {
    try {
      // Recorded speech: ?v= is the fingerprint of the sound, so a cached
      // file is always the right one and is never downloaded twice.
      if (speech) {
        const own = await savedSpeech(req.url, job => e.waitUntil(job)).catch(() => null);
        if (own) return own;
      }
      // A saved page may still link to retired shared assets. Prefer this
      // release's precache over both the HTTP cache and the old saved copy.
      const requested = /^\?v=(\d+)$/.exec(u.search);
      const current = SHARED_ASSETS.get(u.pathname);
      if (current && requested && Number(requested[1]) < current.version) {
        const fresh = await caches.match(current.url, { cacheName: CACHE }).catch(() => null);
        if (fresh) return fresh;
      }
      const ready = !speech && await released(req, u);
      if (ready) return ready;
      // The host caches HTML for ten minutes. Revalidate it on navigation so
      // an online reopen gets the latest versioned scripts along with the page.
      const res = await fetch(req, req.mode === 'navigate' || RELEASE_LIST.test(u.pathname) ? { cache: 'no-cache' } : undefined);
      // Keep the worker alive for persistence without holding the response
      // behind disk writes and a full runtime-cache enumeration.
      // Speech has its own cache: it would push visited pages out of this one
      if (res.ok) e.waitUntil(speech ? rememberSpeech(req.url, res.clone()) : rememberResponse(req, res.clone()));
      return res;
    } catch (_) {
      const hit = await cached(req); if (hit) return hit;
      if (req.mode === 'navigate') return new Response('<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Офлайн</title><body><h1>Материал не скачан</h1><p>Подключитесь к интернету и скачайте этот материал.</p><a href="' + BASE + '/index.html#more">Открыть скачанные материалы</a></body></html>', { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      return new Response('Offline: resource not downloaded', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  })());
});
