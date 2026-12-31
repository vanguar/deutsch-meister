/* ═══════════════════════════════════════════════
   reader.js — вид «Ридер»: рендер главы и пагинация
   Deutsch Meister Course

   Пагинация — CSS multi-column, без ручного замера высоты:
     .rd-viewport { overflow: hidden }
     .rd-content  { column-width: <ширина вьюпорта>; height: <высота> }
   Листание — transform: translateX(-page * (W + gap)), зазор считается в
   measure() и не меньше боковых полей: иначе соседняя страница видна в
   полосе padding, которую overflow:hidden не режет.

   Позиция — якорь { chapter, p, s, w }: первое видимое слово (p — абзац,
   s — предложение, w — слово в нём). Номер страницы как позиция не хранится
   никогда: при другой ширине экрана он означает другое место в тексте.
   Якорь именно по слову, а не по предложению: длинное предложение занимает
   несколько страниц, и «первое предложение страницы» на таких страницах
   указывало бы на колонку назад — каждая перепагинация отбрасывала бы
   читателя на страницу раньше.

   Жесты — делегирование на .rd-viewport в capture-фазе, только Pointer
   Events (иначе touch и click срабатывали бы дважды). Тап по слову отдаётся
   в ReaderTip (js/reader-tip.js) и перехватывает и боковые зоны, и центр.
   Тот же тап значит «не знаю»: лемма уходит в сборник (js/reader-words.js),
   и все её словоформы в главе получают .bw--seen. Перевод предложения
   раскрывается внутри тултипа — ru берётся из st.chapter по data-p/data-s.
   Озвучка (слово, предложение, «дальше») — js/reader-speak.js, очередь
   чанков идёт по onEnd из js/tts.js. «Дальше» читает подряд от текущей
   страницы до конца главы и сама листает. Предложение, разорванное между
   страницами, РЕЖЕТСЯ по границе колонок (sentenceParts) и читается
   частями: перед каждой частью ридер уходит на её страницу, поэтому
   звучит только то, что видно. Листает при этом goTo, а не next():
   next() — жест читателя и обязан обрывать чтение, а goTo перепагинации
   не вызывает.

   Zero dependencies. Перевод предложения — этап 3C, озвучка — 4.
   ═══════════════════════════════════════════════ */

const Reader = (() => {

  /* ── Константы ── */
  // Тот же ридер открывает и статьи раздела «Новости» (news.html): там у
  // <body> стоит data-reader-dir="data/news/". Статья — «книга» из одной
  // главы с абзацами-фото { fig }, у её meta.json kind: 'news'.
  const BODY_DIR  = document.body && document.body.dataset.readerDir;
  const BOOKS_DIR = BODY_DIR || 'data/books/';
  const IS_NEWS   = BOOKS_DIR.indexOf('news') >= 0;
  // «Земли Германии» (laender.html, data-reader-dir="data/laender/"): текст
  // земли — книга из нескольких глав, адрес #land=<земля>-<b1|b2>
  const IS_LAND   = BOOKS_DIR.indexOf('laender') >= 0;
  const IS_HISTORY = BOOKS_DIR.indexOf('history') >= 0;
  const IS_HOLIDAYS = BOOKS_DIR === 'data/holidays/';
  const IS_CULTURE = IS_HISTORY || IS_HOLIDAYS;
  const HASH_KEY  = IS_HOLIDAYS ? '#holiday=' : IS_HISTORY ? '#history=' : IS_LAND ? '#land=' : IS_NEWS ? '#news=' : '#book=';
  const POS_KEY   = 'dm_book_pos:';
  const GAP_MIN   = 32;    // px, минимальный зазор между колонками-страницами
  const ANIM_MS   = 180;   // длительность листания, синхронно с css

  /* ── Жесты ── */
  const EDGE      = 0.18;  // доля ширины вьюпорта под боковые зоны листания
  const SWIPE_MIN = 40;    // px, минимальный горизонтальный свайп
  const SWIPE_MS  = 300;   // мс, дольше — уже не свайп
  const TAP_SLOP  = 10;    // px, в пределах этого сдвига жест считается тапом

  /* ── Настройки чтения (dm_reader_prefs) ── */
  const PREFS_KEY = 'dm_reader_prefs';
  const FS_STEPS  = [15, 17, 19, 21, 23];          // px
  const LH_STEPS  = [1.5, 1.75, 2];
  const MARGIN_STEPS = [                            // поля и ширина колонки
    { pad: 12, measure: 860 },
    { pad: 22, measure: 720 },
    { pad: 38, measure: 580 }
  ];
  // 'system' наследует глобальную data-theme, остальные три жёстко задают
  // свой набор --rd-* в css/reader.css. Порядок важен только для сетки 2×2
  // в шторке; сохранённое старое значение ('system' / 'sepia' / 'dark')
  // остаётся валидным, поэтому dm_reader_prefs из прошлых версий не ломается.
  const THEMES = ['system', 'sepia', 'light', 'dark'];
  const FONTS  = {
    system: 'var(--font-body)',
    serif:  "Georgia, 'Iowan Old Style', 'Times New Roman', serif"
  };
  // Какой русский показывать по кнопке 🌐 («перевод»). 'plain' — дословный построчный,
  // он есть у всех книг и остаётся основным: по нему видно, какое немецкое
  // слово что значит. 'rhymed' — рифмованный, он есть только у стихов и
  // только там, где мы его написали (поле rv у предложения).
  const RU_STYLES = ['plain', 'rhymed'];
  // Язык перевода (для переносов и озвучки страницы): ru или uk из js/i18n.js
  const TR_LANG = (window.I18N && I18N.lang) || 'ru';
  // Перевод справа налево (ar): dir ставится на абзацы, а .rd-content
  // остаётся LTR (css/rtl.css) — колонки-страницы должны идти слева
  // направо, иначе листание translateX уводит в пустоту.
  const TR_RTL = document.documentElement.dir === 'rtl';

  const DEFAULT_PREFS = {
    fs: 1, lh: 1, theme: 'system', margin: 1, font: 'system', ruStyle: 'plain'
  };

  const SHEET_ROWS = [
    // Только у текста с готовой озвучкой. Выбор общий для приложения (js/voice.js)
    { key: 'voice',  label: 'Голос', when: () => hasRecorded(),
      opts: [{ v: 'f', text: 'Женский' }, { v: 'm', text: 'Мужской' }] },
    { key: 'rate',   label: 'Скорость озвучки', when: () => typeof Voice !== 'undefined',
      opts: [{ v: 0.7, text: '0,7×' }, { v: 0.85, text: '0,85×' }, { v: 1, text: '1×' }] },
    { key: 'fs',     label: 'Размер шрифта',
      opts: FS_STEPS.map((_, i) => ({ v: i, text: 'A', cls: 'fs-' + i })) },
    { key: 'lh',     label: 'Межстрочный интервал',
      opts: [{ v: 0, text: 'Плотно' }, { v: 1, text: 'Обычно' }, { v: 2, text: 'Свободно' }] },
    { key: 'theme',  label: 'Тема страницы', segCls: IS_CULTURE ? '' : 'rd-seg--grid',
      opts: [{ v: 'system', text: 'Как в приложении' }, { v: 'sepia', text: 'Сепия' },
             { v: 'light',  text: 'Светлая' },          { v: 'dark',  text: 'Тёмная' }]
        .filter(option => !IS_CULTURE || option.v !== 'sepia') },
    { key: 'margin', label: 'Поля',
      opts: [{ v: 0, text: 'Узкие' }, { v: 1, text: 'Средние' }, { v: 2, text: 'Широкие' }] },
    { key: 'font',   label: 'Шрифт',
      opts: [{ v: 'system', text: 'Системный' }, { v: 'serif', text: 'Serif', cls: 'ff-serif' }] },
    // Только у книги с рифмованным переводом: у остальных выбирать не из чего,
    // и лишняя строка в шторке врала бы, что выбор есть.
    { key: 'ruStyle', label: 'Русский перевод', when: hasRhymed,
      opts: [{ v: 'plain', text: 'Дословный' }, { v: 'rhymed', text: 'В рифму' }] }
  ];

  function hasRecorded() {
    return !!st.recorded;
  }

  function hasRhymed() {
    return !!(st.meta && st.meta.rhymed);
  }

  // Текст предложения для режима полного перевода. Рифмованный берём только
  // там, где он написан: книга может быть переведена в рифму не целиком, и
  // тогда строка молча остаётся дословной — это честнее пустой строки.
  function ruText(sent) {
    if (rhymeStyle() === 'rhymed' && sent && sent.rv) return sent.rv;
    return (sent && sent.ru) || (sent && sent.de) || '';
  }

  function rhymeStyle() {
    return (st.prefs && st.prefs.ruStyle) || 'plain';
  }

  // Пишем через prefs, а не отдельным полем состояния: кнопка в панели и
  // строка в шторке — два вида на одну настройку, разъехаться им нельзя.
  function setRhymeStyle(value) {
    if (!st.prefs || st.prefs.ruStyle === value) return;
    st.prefs.ruStyle = value;
    savePrefs();
    markSheet();
  }

  /* ── Состояние ── */
  const st = {
    bookId:  null,
    meta:    null,
    gloss:   null,   // глоссарий грузим заранее, используем в 2C
    chapters: [],    // ВСЕ главы книги: нужны для сквозной нумерации страниц
    chapter: null,   // данные текущей главы
    chIndex: 0,      // 0-based
    chTotal: 0,
    page:    0,
    pages:   1,      // страниц в текущей главе
    chPages: [],     // страниц в каждой главе при текущей геометрии
    bookPages: 0,    // страниц во всей книге
    pagesKey: null,  // подпись геометрии, под которую посчитан chPages
    gap:     GAP_MIN,  // фактический зазор, считается в measure()
    width:   0,
    height:  0,
    anchor:  null,   // { p, s } — первое видимое предложение
    open:    false,
    pushed:  false,  // мы добавили запись в history
    retry:   null,   // что повторить после ошибки
    prefs:   null,   // настройки чтения
    chromeHidden: false,
    sheet:   false,  // открыта шторка настроек
    // Режимы перевода живут только в текущем сеансе чтения. Они не входят в
    // dm_reader_prefs: новая книга всегда открывается с немецким оригиналом.
    interlinear: false,
    fullTranslation: false
  };

  /* ── DOM ── */
  let loadRequest = 0;
  let elLib, elView, elViewport, elContent, elState,
      elTitle, elSub, elPages, elBar, elPrev, elNext,
      elSheet, elSheetBack, elSheetBody,
      elCardsBtn, elCardsN,
      elSpeakBtn, elInterlinearBtn, elFullTranslationBtn, elRhymeBtn;

  /* ── Утилиты ── */

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function chapterFile(i) {
    return `${BOOKS_DIR}${st.bookId}/ch-${String(i + 1).padStart(2, '0')}.json`;
  }

  function getJson(url) {
    return fetch(url, { cache: 'no-cache' }).then(res => {
      if (!res.ok) throw new Error(`${url}: HTTP ${res.status} ${res.statusText}`);
      return res.json();
    });
  }

  /* ── Позиция в localStorage ── */

  function readPos() {
    let raw = null;
    try {
      raw = localStorage.getItem(POS_KEY + st.bookId);
    } catch (e) {
      console.warn('[Reader] localStorage недоступен для чтения позиции', e);
      return null;
    }
    if (!raw) return null;
    try {
      const pos = JSON.parse(raw);
      return (pos && typeof pos === 'object') ? pos : null;
    } catch (e) {
      console.warn('[Reader] повреждённая позиция → начинаем с начала', e);
      return null;
    }
  }

  // Формат из PROGRESS.md: { chapter, p, s, percent } + w (слово в предложении)
  // + ts (когда записали: по нему облачный merge выбирает свежую позицию).
  // percent — только для карточки в библиотеке; восстановление идёт по p/s/w.
  function savePos() {
    if (!st.anchor || st.chTotal <= 0) return;
    // Когда страницы книги посчитаны — процент по ним, он честнее оценки
    // «глава из четырёх». Фолбэк оставлен на случай, если пересчёт ещё не
    // прошёл (первый кадр после открытия).
    // Та же формула, что у счётчика в шапке ридера: первая страница — 0%,
    // последняя — 100%. Раньше было «страница / всего», и у текста из
    // четырёх коротких глав одно открытие давало 25%.
    const read    = st.page / Math.max(1, st.pages - 1);
    const total   = st.bookPages;
    const here    = total > 0
      ? (total > 1 ? ((bookPage() - 1) / (total - 1)) * 100 : 100)
      : ((st.chIndex + (st.pages > 1 ? read : 1)) / st.chTotal) * 100;
    // Прочитанное не убывает: вернулся к первой главе — процент остаётся.
    // pv:2 — процент уже по новой формуле; старый (завышенный) не берём.
    const prev    = readPos();
    const best    = prev && prev.pv === 2 && typeof prev.percent === 'number' ? prev.percent : 0;
    const data = {
      chapter: st.chIndex,
      p:       st.anchor.p,
      s:       st.anchor.s,
      w:       st.anchor.w || 0,
      percent: Math.round(Math.max(best, Math.max(0, Math.min(100, here)))),
      pv:      2,
      ts:      Date.now()
    };
    try {
      localStorage.setItem(POS_KEY + st.bookId, JSON.stringify(data));
    } catch (e) {
      console.warn('[Reader] не удалось сохранить позицию', e);
    }
  }

  /* ── Рендер текста ── */

  // Слово = только буквы (с дефисом и апострофом внутри). Пунктуация,
  // пробелы и цифры остаются голым текстом, без span.
  const WORD_RE = /[\p{L}\p{M}]+(?:[-'’][\p{L}\p{M}]+)*/gu;

  // Над словом нужен один короткий ориентир, а не полная словарная статья.
  // В частности, скобочные пометы и второе значение превращали строку в
  // нечитаемое облако мелкого текста. Полный ru с оттенками смысла остаётся
  // в тултипе и карточках; здесь — только первое простое значение.
  function compactWordRu(value) {
    // Скобки — до разреза по «;»: иначе от «Халзен (фамилия; физик)»
    // оставалось «Халзен (фамилия» с незакрытой скобкой
    const raw = String(value || '').replace(/\s*\([^)]*\)/g, '')
      .split(/[;,]/)[0]
      .replace(/\s+/g, ' ')
      .trim();
    const grammar = {
      'определённый артикль': 'этот',
      'неопределённый артикль': 'один'
    };
    return grammar[raw] || raw;
  }

  // Артикли, личные местоимения и самые частые предлоги над текстом не
  // подписываем (см. ReaderGloss.isQuiet): их перевод — по тапу.
  function wordRu(token) {
    if (typeof ReaderTip === 'undefined') return '';
    const info = ReaderTip.lookup(st.gloss, String(token || '').toLowerCase());
    if (!info || (typeof ReaderGloss !== 'undefined' && ReaderGloss.isQuiet(info.lemma))) return '';
    return compactWordRu(info.entry && info.entry.ru);
  }

  // В немецком режиме .bw остаётся плоским: это важно для тултипа, TTS и
  // сборника слов. Перевод лежит только в data-ru, а рисует его отдельный
  // слой js/reader-gloss.js. Разметка предложения (sent.g) уточняет перевод:
  // форма по контексту, сочетание целиком, отделяемая приставка.
  // В полном русском режиме используем отдельный .brw: он даёт пагинатору
  // точные якоря, но не притворяется немецким словом для словаря.
  function renderSentence(text, p, s, russian, g) {
    const ann = (!russian && g && typeof ReaderGloss !== 'undefined')
      ? ReaderGloss.sentenceGloss(g) : {};
    let out = '';
    let last = 0;
    let i = 0;
    let m;
    WORD_RE.lastIndex = 0;
    while ((m = WORD_RE.exec(text)) !== null) {
      if (m.index > last) out += esc(text.slice(last, m.index));
      const w = m[0];
      if (russian) {
        out += `<span class="brw" data-w="${i}">${esc(w)}</span>`;
      } else {
        const a = ann[i];
        const ru = a ? (a.ru || '') : wordRu(w);
        let attrs = ru ? ` data-ru="${esc(ru)}"` : '';
        if (a && a.to != null)   attrs += ` data-gl-to="${a.to}"`;
        if (a && a.link != null) attrs += ` data-gl-link="${a.link}"`;
        const cls = (a && (a.link != null || a.part)) ? 'bw bw--sep' : 'bw';
        out += `<span class="${cls}" role="button" tabindex="0" data-w="${i}" data-t="${esc(w.toLowerCase())}"${attrs}>${esc(w)}</span>`;
      }
      last = m.index + w.length;
      i++;
    }
    if (last < text.length) out += esc(text.slice(last));
    // Перевод предложения в DOM не кладём: он берётся из st.chapter по p/s (2C).
    return `<span class="bs" data-p="${p}" data-s="${s}">${out}</span>`;
  }

  // У каждой главы есть собственная заставка внутри текста. Она не только
  // делает длинное чтение похожим на книгу, но и даёт читателю ясный ориентир
  // после перехода между главами. Обложечный символ берём из meta: для другой
  // книги не потребуется зашивать здесь её оформление.
  // Рубрики новостей по-немецки: заставка статьи — часть немецкого текста
  const RUBRIC_DE = { astronomy: 'Astronomie', economy: 'Wirtschaft', events: 'Ereignisse' };

  // ГГГГ-ММ-ДД → ДД.ММ.ГГГГ (так даты пишут и в немецких, и в русских СМИ)
  function dateDots(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    return m ? `${m[3]}.${m[2]}.${m[1]}` : String(iso || '');
  }

  // Заставка статьи: рубрика и уровень, заголовок, перевод заголовка и обе
  // даты — публикации в источнике и появления у нас.
  function newsOpening(ch) {
    const m = st.meta || {};
    const russian = st.fullTranslation;
    const title = russian ? (ch.titleRu || ch.title || '') : (ch.title || ch.titleRu || '');
    const subtitle = russian ? '' : (ch.titleRu || '');
    const rubric = RUBRIC_DE[m.rubric] || 'Nachrichten';
    return `<header class="rd-news-opening">
      <div class="rd-news-kicker"><span>${esc(rubric)}</span>${m.level ? `<span class="rd-news-level">${esc(m.level)}</span>` : ''}</div>
      <h1 class="rd-news-heading">${esc(title)}</h1>
      ${subtitle ? `<p class="rd-chapter-translation">${esc(subtitle)}</p>` : ''}
      <dl class="rd-news-dates">
        <div><dt>Опубликовано</dt><dd>${esc(dateDots(m.published))}${m.source ? ` · ${m.sourceUrl
          ? `<a href="${esc(m.sourceUrl)}" target="_blank" rel="noopener">${esc(m.source)}</a>`
          : esc(m.source)}` : ''}</dd></div>
        <div><dt>В приложении</dt><dd>${esc(dateDots(m.added))}</dd></div>
      </dl>
    </header>`;
  }

  // Абзац-фото. width/height — настоящие размеры файла: место под снимок
  // резервируется до загрузки, и пагинация не прыгает. Высоту ограничивает
  // css (доля высоты страницы через --rd-page-h), поэтому фото всегда
  // целиком на одной странице. Тап по фото открывает его на весь экран.
  //
  // Ширину фото считает css из пропорций (--ar) и высоты страницы, а не
  // браузер по загруженному файлу: страницы считаются сразу после рендера,
  // когда картинка ещё грузится, и иначе её высота в замер не попадала —
  // хвост статьи уезжал за последнюю страницу. Первое фото (p = 0) —
  // главное: оно меньше и стоит прямо под заголовком.
  function figureHtml(fig, p) {
    if (!fig || !fig.src) return '';
    const w = Number(fig.w) || 0;
    const h = Number(fig.h) || 0;
    const size = w && h
      ? ` width="${w}" height="${h}" style="--ar:${(w / h).toFixed(4)};aspect-ratio:${w} / ${h}"`
      : '';
    const credit = fig.creditUrl && /^https:\/\//.test(fig.creditUrl)
      ? `<a data-reader-external href="${esc(fig.creditUrl)}" rel="noopener noreferrer">${esc(fig.credit)} <span aria-hidden="true">↗</span></a>` : esc(fig.credit || '');
    const license = fig.licenseUrl && /^https:\/\//.test(fig.licenseUrl)
      ? ` · <a data-reader-external href="${esc(fig.licenseUrl)}" rel="noopener noreferrer">${esc(fig.license || '')} <span aria-hidden="true">↗</span></a>` : '';
    return `<figure class="rd-fig${p === 0 ? ' rd-fig--lead' : ''}" data-p="${p}">
      <img src="${esc(fig.src)}" alt="${esc(fig.cap || '')}"${size} decoding="async">
      <figcaption${TR_RTL ? ' dir="rtl"' : ''}>${esc(fig.cap || '')}${fig.credit ? ` <span class="rd-fig-credit">${credit}${license}</span>` : ''}</figcaption>
    </figure>`;
  }

  function chapterOpening(ch, chapterIndex) {
    if (st.meta && st.meta.kind === 'news') return newsOpening(ch);
    const no = IS_HISTORY && st.meta && st.meta.number ? st.meta.number : Math.max(1, Number(chapterIndex) + 1);
    const russian = st.fullTranslation;
    const label = IS_HOLIDAYS ? st.meta.region : russian ? `Глава ${no}` : `Kapitel ${no}`;
    const title = russian
      ? (ch.titleRu || ch.title || '')
      : (ch.title || ch.titleRu || '');
    const subtitle = russian ? '' : (ch.titleRu || '');
    // у главы может быть свой значок (ch.icon), иначе — обложка книги
    const icon = ch.icon || (st.meta && st.meta.cover) || '✦';
    return `<header class="rd-chapter-opening"${russian && TR_RTL ? ' dir="rtl"' : ''}>
      <div class="rd-chapter-kicker"><span aria-hidden="true">✦</span><span>${esc(label)}</span><span aria-hidden="true">✦</span></div>
      <div class="rd-chapter-icon" aria-hidden="true">${esc(icon)}</div>
      <h1 class="rd-chapter-heading">${esc(title)}</h1>
      ${subtitle ? `<p class="rd-chapter-translation">${esc(subtitle)}</p>` : ''}
      <div class="rd-chapter-ornament" aria-hidden="true"><span></span><b>❦</b><span></span></div>
    </header>`;
  }

  function chapterHtml(ch, chapterIndex = st.chIndex) {
    const paras = Array.isArray(ch && ch.paragraphs) ? ch.paragraphs : [];
    // В стихах предложение — это СТРОКА (так их собрал build_book.py),
    // поэтому склеиваем их переносом, а не пробелом: иначе двустишия
    // Буша слиплись бы в прозу. Разметка .bs/.bw та же, так что тап по
    // слову, озвучка и сборник слов ничего не замечают.
    const verse = !!(st.meta && st.meta.verse);
    const glue = verse ? '<br>' : ' ';
    const cls = verse ? 'rd-p rd-p--verse' : 'rd-p';
    const dir = st.fullTranslation && TR_RTL ? ' dir="rtl"' : '';
    const prose = paras.map((para, p) => {
      if (para && para.fig) return figureHtml(para.fig, p);
      const sents = Array.isArray(para.s) ? para.s : [];
      const inner = sents.map((sent, s) => renderSentence(
        st.fullTranslation ? ruText(sent) : (sent.de || ''),
        p, s, st.fullTranslation, sent.g
      )).join(glue);
      return `<p class="${cls}"${dir}>${inner}</p>`;
    }).join('');
    const sources = Array.isArray(ch && ch.sources) ? ch.sources.filter(s => /^https:\/\//.test(s.url || '')) : [];
    const sourceBlock = sources.length ? `<aside class="rd-chapter-sources"${TR_RTL ? ' dir="rtl"' : ''}><h2>${esc(ch.sourceTitle || '')}</h2><ul>${sources.map((s, i) => `<li><a class="hi-source-link" data-reader-external data-source-index="${i}" href="${esc(s.url)}" rel="noopener noreferrer"><span class="hi-source-name">${esc(s.name)}</span><span class="hi-source-domain" dir="ltr">${esc(new URL(s.url).hostname.replace(/^www\./, ''))}${/\.pdf(?:$|[?#])/i.test(s.url) ? ' · PDF' : ''}</span><span class="hi-link-icon" aria-hidden="true">↗</span></a></li>`).join('')}</ul></aside>` : '';
    return chapterOpening(ch || {}, chapterIndex) + prose + sourceBlock;
  }

  // Страховка к расчёту размеров в css: когда фото догрузилось, страницы
  // пересчитываются (по якорю — читатель остаётся на своём месте).
  let figTimer = 0;
  function watchFigures() {
    elContent.querySelectorAll('.rd-fig img').forEach(img => {
      if (img.complete) return;
      const again = () => {
        clearTimeout(figTimer);
        figTimer = setTimeout(() => { if (st.open) repaginate(); }, 120);
      };
      img.addEventListener('load', again, { once: true });
      img.addEventListener('error', again, { once: true });
    });
  }

  function renderChapter(ch) {
    elContent.innerHTML = chapterHtml(ch, st.chIndex);
    watchFigures();
    ImageReveal.show(elContent);
    elContent.lang = st.fullTranslation ? TR_LANG : 'de';
    elContent.classList.toggle('rd-interlinear', st.interlinear && !st.fullTranslation);
    elContent.classList.toggle('rd-full-translation', st.fullTranslation);
    elTitle.textContent = st.fullTranslation ? (ch.titleRu || ch.title || '') : (ch.title || '');
    elSub.textContent   = st.fullTranslation ? '' : (ch.titleRu || '');
  }

  /* ── Пагинация ── */

  function measure() {
    // Ширину берём у самого .rd-content: у вьюпорта есть padding, и он
    // не должен попасть в шаг листания. Высоту — из вьюпорта минус padding.
    const cs = getComputedStyle(elViewport);
    const padL = parseFloat(cs.paddingLeft)  || 0;
    const padR = parseFloat(cs.paddingRight) || 0;
    const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);

    if (typeof ReaderGloss !== 'undefined') ReaderGloss.clear(elContent);
    st.width  = elContent.clientWidth;
    st.height = Math.max(0, elViewport.clientHeight - padY);

    // overflow:hidden режет по padding-box вьюпорта, а не по колонке. Если
    // зазор меньше боковых полей, левый край соседней страницы видно в полосе
    // padding — поэтому зазор всегда не меньше самого широкого поля плюс запас.
    st.gap = Math.max(GAP_MIN, Math.ceil(Math.max(padL, padR)) + 8);

    elContent.style.columnWidth = st.width + 'px';
    elContent.style.columnGap   = st.gap + 'px';
    elContent.style.height      = st.height + 'px';
    elContent.style.setProperty('--rd-page-h', st.height + 'px');

    // scrollWidth = pages * step - gap, поэтому делим (scrollWidth + gap):
    // при большом зазоре (широкие поля на десктопе) простое
    // round(scrollWidth / step) ошибается на страницу.
    const step = st.width + st.gap;
    st.pages = step > 0
      ? Math.max(1, Math.round((elContent.scrollWidth + st.gap) / step))
      : 1;

    // Подписи кладём ПОСЛЕ подсчёта страниц: слой абсолютный и на колонки
    // не влияет, но scrollWidth не должен его видеть.
    if (st.interlinear && !st.fullTranslation && typeof ReaderGloss !== 'undefined') {
      ReaderGloss.layout(elContent, { step, width: st.width });
    }
  }

  /* ── Сквозная нумерация страниц книги ── */

  // Счётчик «стр. N / M» считал страницы ТЕКУЩЕЙ ГЛАВЫ, и на каждой новой
  // главе знаменатель менялся: 1/2 → 1/4 → 1/3. Смена главы в счётчике
  // ничем не отмечена, поэтому со стороны это выглядит поломкой. Теперь
  // номер сквозной по всей книге.
  //
  // Цена: страницы считает CSS-вёрстка по ОТРЕНДЕРЕННОЙ главе, значит
  // «сколько всего» можно узнать, только отрисовав каждую. Поэтому главы
  // грузятся целиком при открытии книги (они маленькие, и это заодно
  // убирает задержку при переходе между главами), а считаются в скрытом
  // пробнике с той же геометрией колонок, что и у настоящего .rd-content.
  let elProbe = null;

  function probeEl() {
    if (elProbe) return elProbe;
    elProbe = document.createElement('div');
    elProbe.className = 'rd-content';
    elProbe.lang = 'de';
    elProbe.setAttribute('aria-hidden', 'true');
    // position: absolute — пробник не должен влиять на раскладку вьюпорта;
    // никаких transform и transition, иначе замер поедет за анимацией
    elProbe.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;'
      + 'pointer-events:none;transform:none;transition:none';
    elViewport.appendChild(elProbe);
    return elProbe;
  }

  // Та же формула, что в measure(): scrollWidth = pages * step - gap
  function pagesOfHtml(html) {
    const step = st.width + st.gap;
    if (step <= 0) return 1;
    const probe = probeEl();
    probe.lang = st.fullTranslation ? TR_LANG : 'de';
    probe.classList.toggle('rd-interlinear', st.interlinear && !st.fullTranslation);
    probe.classList.toggle('rd-full-translation', st.fullTranslation);
    probe.style.width       = st.width + 'px';
    probe.style.height      = st.height + 'px';
    probe.style.columnWidth = st.width + 'px';
    probe.style.columnGap   = st.gap + 'px';
    probe.style.setProperty('--rd-page-h', st.height + 'px');
    probe.innerHTML = html;
    const pages = Math.max(1, Math.round((probe.scrollWidth + st.gap) / step));
    probe.innerHTML = '';   // держать в DOM текст всей книги незачем
    return pages;
  }

  // Всё, от чего зависит разбивка на страницы. Совпала подпись — пересчитывать
  // остальные главы не нужно, хватит обновить текущую.
  function geometryKey() {
    const p = st.prefs || {};
    return [st.width, st.height, st.gap, p.fs, p.lh, p.margin, p.font,
            p.ruStyle, st.interlinear ? 1 : 0, st.fullTranslation ? 1 : 0].join('|');
  }

  // force: после repaginate() пересчитываем всегда. Геометрия могла остаться
  // прежней, а разбивка измениться — например, когда доехали шрифты Google
  // Fonts (document.fonts.ready) и строки стали другой ширины.
  function measureBook(force) {
    if (!st.chapters.length) { st.bookPages = st.pages; return; }
    const key = geometryKey();
    if (!force && st.pagesKey === key && st.chPages.length === st.chapters.length) {
      st.chPages[st.chIndex] = st.pages;
    } else {
      st.chPages = st.chapters.map((ch, i) =>
        i === st.chIndex ? st.pages : pagesOfHtml(chapterHtml(ch, i)));
      st.pagesKey = key;
    }
    st.bookPages = st.chPages.reduce((sum, n) => sum + (n || 1), 0);
  }

  function pagesBefore(index) {
    let n = 0;
    for (let i = 0; i < index; i++) n += st.chPages[i] || 1;
    return n;
  }

  // Номер текущей страницы в книге, 1-based
  function bookPage() {
    return pagesBefore(st.chIndex) + st.page + 1;
  }

  function colOf(el) {
    const step = st.width + st.gap;
    if (!el || step <= 0) return 0;
    return Math.floor(el.offsetLeft / step);
  }

  // Первое слово текущей страницы. Слово в колонку влезает целиком, поэтому
  // такой якорь указывает ровно на видимую страницу. Переносимые по слогам
  // слова могут быть разорваны колонкой — у них два client-прямоугольника,
  // такие пропускаем.
  function anchorFromPage() {
    const words = elContent.querySelectorAll(st.fullTranslation ? '.brw' : '.bw');
    let fallback = null;
    for (let i = 0; i < words.length; i++) {
      const col = colOf(words[i]);
      if (col === st.page) {
        if (words[i].getClientRects().length === 1) return words[i];
        if (!fallback) fallback = words[i];
      }
      if (col > st.page) break;
    }
    if (fallback) return fallback;
    // Sources and photographs can occupy a whole page without word spans.
    for (const item of elContent.querySelectorAll('.rd-chapter-sources [data-source-index], .rd-fig[data-p]')) {
      if (colOf(item) === st.page) return item;
    }
    return elContent.querySelector(st.fullTranslation ? '.brw' : '.bw');
  }

  function syncAnchor() {
    const el = anchorFromPage();
    if (el && el.hasAttribute('data-source-index')) {
      // Reserve the paragraph after the prose for source links. Numeric p/s/w
      // keep compatibility with existing local and cloud progress formats.
      st.anchor = { p: st.chapter.paragraphs.length, s: 0, w: Number(el.dataset.sourceIndex) || 0 };
      return;
    }
    if (el && el.matches('.rd-fig[data-p]')) {
      st.anchor = { p: Number(el.dataset.p), s: 0, w: 0 };
      return;
    }
    const bs = el ? el.closest('.bs') : null;
    st.anchor = bs
      ? { p: Number(bs.dataset.p), s: Number(bs.dataset.s), w: Number(el.dataset.w) || 0 }
      : { p: 0, s: 0, w: 0 };
  }

  // Ищем сохранённое слово; если его нет (позиция из старой версии, где
  // якорь был по предложению, или текст главы изменился) — берём предложение.
  function anchorEl(anchor) {
    if (!anchor) return null;
    if (st.chapter && anchor.p === st.chapter.paragraphs.length) {
      return elContent.querySelector(`.rd-chapter-sources [data-source-index="${Number(anchor.w) || 0}"]`)
        || elContent.querySelector('.rd-chapter-sources [data-source-index]');
    }
    const bs = elContent.querySelector(`.bs[data-p="${anchor.p}"][data-s="${anchor.s}"]`);
    if (!bs) return elContent.querySelector(`.rd-fig[data-p="${anchor.p}"]`);
    if (typeof anchor.w === 'number') {
      const word = bs.querySelector(`${st.fullTranslation ? '.brw' : '.bw'}[data-w="${anchor.w}"]`);
      if (word) return word;
    }
    return bs;
  }

  function pageOfAnchor(anchor) {
    const el = anchorEl(anchor);
    if (!el) return 0;
    return Math.max(0, Math.min(st.pages - 1, colOf(el)));
  }

  function applyTransform(animate) {
    elContent.style.transition = animate ? `transform ${ANIM_MS}ms ease` : 'none';
    elContent.style.transform  = `translateX(${-st.page * (st.width + st.gap)}px)`;
    if (!animate) {
      // Сбрасываем inline-none, чтобы следующее листание снова было плавным
      void elContent.offsetWidth;
      elContent.style.transition = '';
    }
  }

  // opts.anchor    — поставить именно этот якорь (восстановление позиции);
  // opts.keepAnchor — не трогать текущий: иначе при каждой перепагинации
  //                   якорь сползал бы на первое предложение страницы, и
  //                   позиция уезжала назад к началу главы;
  // по умолчанию якорь выводится из страницы (обычное листание).
  function goTo(page, opts) {
    const o = opts || {};
    tipClose();   // листание и перепагинация закрывают тултип
    // Озвучку здесь НЕ останавливаем: goTo вызывает и repaginate (resize,
    // смена настроек, поздняя загрузка шрифта), а это не действие читателя —
    // чтение не должно обрываться само. Стоп висит на next/prev и загрузке главы.
    st.page = Math.max(0, Math.min(st.pages - 1, page));
    applyTransform(o.animate !== false);

    if (o.anchor)         st.anchor = o.anchor;
    else if (!o.keepAnchor) syncAnchor();

    paint();
    savePos();
    // «🔊 дальше» начнёт с этого предложения
    const first = speakReady() && !st.fullTranslation && !ReaderSpeak.isPlaying() && sentencesFrom(st.page)[0];
    if (first) TTS.warm(sentenceDeOf(first.el));
  }

  /* ── Панели ── */

  function paint() {
    const total   = st.bookPages || st.pages;
    const current = st.bookPages ? bookPage() : st.page + 1;
    // Число страниц зависит от режима (над словами текста на странице
    // меньше): «стр. 1/17» → «1/12» сбивало ориентир. Глава и процент
    // от режима не зависят; номер страницы остаётся в подсказке.
    const pct = total > 1 ? Math.round(((current - 1) / (total - 1)) * 100) : 100;
    elPages.textContent = st.chTotal > 1
      ? `гл. ${st.chIndex + 1} / ${st.chTotal} · ${pct}%`
      : `${pct}%`;
    elPages.title = `стр. ${current} / ${total}`;

    // Полоса тоже по всей книге — иначе она спорила бы со счётчиком
    const done = total > 1 ? ((current - 1) / (total - 1)) * 100 : 100;
    elBar.style.width = done + '%';

    elPrev.disabled = (st.chIndex === 0 && st.page === 0);
    elNext.disabled = (st.chIndex >= st.chTotal - 1 && st.page >= st.pages - 1);
  }

  /* ── Состояния загрузки / ошибки ── */

  function lockNav() {
    elPrev.disabled = true;
    elNext.disabled = true;
  }

  function showLoading(text) {
    lockNav();
    elState.hidden = false;
    elState.innerHTML = `
      <div class="rd-state-box">
        <div class="rd-spinner"></div>
        <div class="rd-state-title">${esc(text || 'Загружаем')}</div>
      </div>`;
  }

  function showError(message, title) {
    lockNav();
    elState.hidden = false;
    elState.innerHTML = `
      <div class="rd-state-box error">
        <div class="rd-state-icon">📕</div>
        <div class="rd-state-title">${esc(title || 'Глава не загрузилась')}</div>
        <p class="rd-state-text">
          Проверьте соединение и попробуйте снова.
          <span class="rd-state-detail">${esc(message)}</span>
        </p>
        <div class="rd-state-actions">
          <button class="btn btn-primary" id="rdRetry">Повторить</button>
          <button class="btn btn-ghost" id="rdToLib">${IS_HOLIDAYS ? 'К календарю' : IS_LAND ? 'К землям' : IS_NEWS ? 'К новостям' : 'В библиотеку'}</button>
        </div>
      </div>`;
    const retry = document.getElementById('rdRetry');
    if (retry) retry.addEventListener('click', () => { if (st.retry) st.retry(); });
    const toLib = document.getElementById('rdToLib');
    if (toLib) toLib.addEventListener('click', () => close());
  }

  function hideState() {
    elState.hidden = true;
    elState.innerHTML = '';
  }

  /* ── Загрузка главы ── */

  // where: { anchor } | { atEnd: true } | ничего → первая страница
  // Главы лежат в памяти с момента открытия книги, поэтому сеть тут больше
  // не нужна и переход между главами мгновенный.
  function loadChapter(index, where) {
    speakStop();   // смена главы останавливает озвучку
    st.retry = () => loadChapter(index, where);

    const ch = st.chapters[index];
    if (!ch) {
      showError(`${chapterFile(index)}: глава не загружена`);
      return;
    }

    st.chapter = ch;
    st.chIndex = index;
    renderChapter(ch);
    applySeen();
    refreshCards();   // в новой главе свой набор собранных слов
    hideState();
    measure();
    measureBook();

    // Якорь восстанавливаем только если это предложение есть в главе
    const anchor = where && where.anchor && anchorEl(where.anchor) ? where.anchor : null;
    const page = anchor          ? pageOfAnchor(anchor)
               : where && where.atEnd ? st.pages - 1
               : 0;
    goTo(page, { animate: false, anchor });

    // Шрифты Google Fonts могут приехать после первой пагинации и изменить
    // количество страниц — пересчитываем по якорю, когда они готовы.
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => { if (st.open) repaginate(); });
    }
  }

  function loadBook(id, startPos) {
    const request = ++loadRequest;
    st.bookId = id;
    st.retry  = () => loadBook(id, startPos);
    showLoading(IS_LAND || IS_HOLIDAYS ? 'Открываем текст' : IS_NEWS ? 'Открываем статью' : 'Открываем книгу');

    // Глоссарий грузим здесь же — в 2C он понадобится сразу, без дозагрузки
    return Promise.all([
      getJson(`${BOOKS_DIR}${id}/meta.json`),
      getJson(`${BOOKS_DIR}${id}/glossary.json`)
    ])
      .then(([meta, gloss]) => {
        if (request !== loadRequest) return;
        st.meta    = meta;
        st.gloss   = gloss;
        st.chTotal = Number(meta.chapters) || 1;
        offlineControl();
        // Состав панели зависит от КНИГИ (кнопка «в рифму» есть не у всех),
        // а open() успел отрисовать её до загрузки meta.json — обновляем,
        // как только книга известна.
        updateTranslationControls();

        // Все главы сразу: без них не сказать, сколько страниц в книге, а
        // счётчик внутри главы врал про общий объём. Главы маленькие, и
        // переход между ними становится мгновенным.
        const files = [];
        for (let i = 0; i < st.chTotal; i++) files.push(getJson(chapterFile(i)));
        // Список готовой озвучки — заодно, чтобы «слушать» сразу знало о нём.
        // Но книга его не ждёт дольше полутора секунд: текст важнее звука.
        st.recorded = false;
        const sound = typeof Voice !== 'undefined' && Promise.race([
          Voice.use(BOOKS_DIR.split('/')[1] + '/' + id).then(ok => { if (request === loadRequest) st.recorded = ok; }),
          new Promise(done => setTimeout(done, 1500))]);
        return Promise.all([Promise.all(files), sound]).then(([chapters]) => {
          if (request !== loadRequest) return;
          st.chapters = chapters;
          st.chPages  = chapters.map(() => 1);
          st.pagesKey = null;

          let index  = 0;
          let where  = null;
          if (startPos && typeof startPos.chapter === 'number'
              && startPos.chapter >= 0 && startPos.chapter < st.chTotal) {
            index = startPos.chapter;
            if (typeof startPos.p === 'number' && typeof startPos.s === 'number') {
              where = { anchor: {
                p: startPos.p,
                s: startPos.s,
                w: typeof startPos.w === 'number' ? startPos.w : 0
              } };
            }
          }
          return loadChapter(index, where);
        });
      })
      .catch(err => {
        if (request !== loadRequest) return;
        console.error('[Reader] книга не открылась:', err);
        showError(err && err.message ? err.message : String(err),
          IS_LAND || IS_HOLIDAYS ? 'Текст не открылся' : IS_NEWS ? 'Статья не открылась' : 'Книга не открылась');
      });
  }

  /* ── Листание, включая границы глав ── */

  function next() {
    speakStop();   // листание читателем останавливает озвучку
    if (st.page < st.pages - 1) { goTo(st.page + 1); return; }
    if (st.chIndex < st.chTotal - 1) loadChapter(st.chIndex + 1, null);   // с первой страницы
  }

  function prev() {
    speakStop();
    if (st.page > 0) { goTo(st.page - 1); return; }
    if (st.chIndex > 0) loadChapter(st.chIndex - 1, { atEnd: true });     // с последней
  }

  /* ── Перепагинация ── */

  let resizeTimer = null;

  function repaginate() {
    if (!st.open || !st.chapter) return;
    const anchor = st.anchor;
    measure();
    measureBook(true);   // геометрия та же, а разбивка могла измениться
    // Без анимации и с сохранением якоря: читатель остаётся на своём предложении
    goTo(pageOfAnchor(anchor), { animate: false, keepAnchor: true });
  }

  function onResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(repaginate, 120);
  }

  /* ══ Настройки чтения ══ */

  function clampIdx(v, len, def) {
    const n = Number(v);
    return Number.isInteger(n) && n >= 0 && n < len ? n : def;
  }

  function readPrefs() {
    let raw = null;
    try {
      raw = localStorage.getItem(PREFS_KEY);
    } catch (e) {
      console.warn('[Reader] localStorage недоступен для настроек', e);
      return Object.assign({}, DEFAULT_PREFS);
    }
    if (!raw) return Object.assign({}, DEFAULT_PREFS);
    try {
      const p = JSON.parse(raw) || {};
      return {
        fs:     clampIdx(p.fs,     FS_STEPS.length,     DEFAULT_PREFS.fs),
        lh:     clampIdx(p.lh,     LH_STEPS.length,     DEFAULT_PREFS.lh),
        margin: clampIdx(p.margin, MARGIN_STEPS.length, DEFAULT_PREFS.margin),
        theme:  THEMES.indexOf(p.theme) >= 0 ? p.theme : DEFAULT_PREFS.theme,
        font:   FONTS[p.font] ? p.font : DEFAULT_PREFS.font,
        ruStyle: RU_STYLES.indexOf(p.ruStyle) >= 0 ? p.ruStyle : DEFAULT_PREFS.ruStyle
      };
    } catch (e) {
      console.warn('[Reader] повреждённые настройки → значения по умолчанию', e);
      return Object.assign({}, DEFAULT_PREFS);
    }
  }

  function savePrefs() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(st.prefs));
    } catch (e) {
      console.warn('[Reader] не удалось сохранить настройки', e);
    }
  }

  // Только CSS-переменные и data-rd-theme на .rd-view: тема ридера живёт
  // в своём слое --rd-* и с глобальной data-theme не конфликтует.
  function applyPrefs() {
    if (!elView || !st.prefs) return;
    const p = st.prefs;
    const m = MARGIN_STEPS[p.margin];
    elView.style.setProperty('--rd-fs', FS_STEPS[p.fs] + 'px');
    elView.style.setProperty('--rd-lh', String(LH_STEPS[p.lh]));
    elView.style.setProperty('--rd-font', FONTS[p.font]);
    elView.style.setProperty('--rd-pad-x', m.pad + 'px');
    elView.style.setProperty('--rd-measure', m.measure + 'px');
    elView.setAttribute('data-rd-theme', themeName());
  }

  // После смены настройки перепагинируем с сохранением якоря сразу же:
  // measure() читает clientWidth/scrollWidth, а чтение форсирует layout
  // с новыми переменными. Через requestAnimationFrame делать нельзя —
  // в невидимой вкладке кадры не идут, и пересчёт отставал на один шаг.
  // Второй проход — когда догрузится шрифт (смена на serif и обратно).
  function afterPrefChange() {
    if (!st.open || !st.chapter) return;
    repaginate();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => { if (st.open) repaginate(); });
    }
  }

  function setPref(key, value) {
    if (key === 'voice') { Voice.set(value); return; }
    if (key === 'rate') { Voice.setRate(value); markSheet(); return; }
    if (!st.prefs || !(key in st.prefs)) return;
    const strKey = (key === 'theme' || key === 'font' || key === 'ruStyle');
    const next = strKey ? String(value) : Number(value);
    if (displayedPref(key) === next) return;
    st.prefs[key] = next;
    savePrefs();
    applyPrefs();
    markSheet();
    // ruStyle меняет сам ТЕКСТ, а не геометрию: одной перепагинации мало,
    // главу нужно перерисовать — как при переключении режима перевода.
    if (key === 'ruStyle') {
      if (st.open && st.chapter) redrawTranslationMode(copyAnchor());
      // Кнопка «в рифму» показывает ту же настройку: переключили в шторке —
      // подпись и нажатость на панели обязаны догнать.
      updateTranslationControls();
      return;
    }
    afterPrefChange();
  }

  /* ── Режимы перевода ── */

  // Смена вида меняет высоту строк и число CSS-колонок. Поэтому не
  // ограничиваемся классом: перерисовываем текущую главу и пересчитываем
  // ВСЮ книгу, сохраняя якорь читателя.
  function copyAnchor() {
    return st.anchor ? {
      p: Number(st.anchor.p) || 0,
      s: Number(st.anchor.s) || 0,
      w: Number(st.anchor.w) || 0
    } : null;
  }

  function redrawTranslationMode(anchor) {
    if (!st.chapter) return;
    renderChapter(st.chapter);
    applySeen();
    measure();
    measureBook(true);
    const kept = anchor && anchorEl(anchor) ? anchor : null;
    goTo(kept ? pageOfAnchor(kept) : 0, { animate: false, anchor: kept });
    refreshCards();
  }

  function updateTranslationControls() {
    const interlinearOn = st.interlinear && !st.fullTranslation;

    if (elInterlinearBtn) {
      elInterlinearBtn.classList.toggle('is-active', interlinearOn);
      elInterlinearBtn.setAttribute('aria-pressed', interlinearOn ? 'true' : 'false');
      elInterlinearBtn.title = interlinearOn
        ? 'Скрыть перевод над словами' : 'Показать перевод над словами';
      elInterlinearBtn.setAttribute('aria-label', elInterlinearBtn.title);
    }

    if (elFullTranslationBtn) {
      elFullTranslationBtn.classList.toggle('is-active', st.fullTranslation);
      elFullTranslationBtn.setAttribute('aria-pressed', st.fullTranslation ? 'true' : 'false');
      elFullTranslationBtn.title = st.fullTranslation
        ? 'Показать немецкий текст' : IS_CULTURE ? 'Показать перевод главы' : 'Показать художественный перевод';
      elFullTranslationBtn.setAttribute('aria-label', elFullTranslationBtn.title);
      const icon = elFullTranslationBtn.querySelector('.rd-btn-icon');
      const label = elFullTranslationBtn.querySelector('.rd-btn-label');
      if (icon) icon.textContent = st.fullTranslation ? '🇩🇪' : '🌐';
      if (label) label.textContent = st.fullTranslation ? 'немецкий' : 'перевод';
    }

    if (elRhymeBtn) {
      // Кнопка есть только у книги с рифмованным переводом: у прозы ей
      // нечего показывать, а мёртвая кнопка в панели только путает.
      elRhymeBtn.hidden = !hasRhymed();
      const rhymeOn = st.fullTranslation && rhymeStyle() === 'rhymed';
      elRhymeBtn.classList.toggle('is-active', rhymeOn);
      elRhymeBtn.setAttribute('aria-pressed', rhymeOn ? 'true' : 'false');
      elRhymeBtn.title = rhymeOn
        ? 'Показать дословный перевод' : 'Показать перевод в рифму';
      elRhymeBtn.setAttribute('aria-label', elRhymeBtn.title);
      // Надпись не меняем: «рифма» — это ИМЯ кнопки, а не команда. Значок
      // эмодзи тут не годится вовсе — рифму не нарисовать так, чтобы
      // читатель понял без подписи, а на телефоне подписи скрыты.
      // Включено или нет, видно по нажатому состоянию, как у 🔤 и 🌐.
    }

    if (elSpeakBtn) {
      elSpeakBtn.disabled = st.fullTranslation;
      elSpeakBtn.title = st.fullTranslation
        ? 'Озвучка недоступна в режиме полного перевода' : 'Читать дальше вслух';
      elSpeakBtn.setAttribute('aria-label', elSpeakBtn.title);
    }
  }

  function toggleInterlinear() {
    if (!st.chapter) return;
    const anchor = copyAnchor();
    tipClose();
    speakStop();
    if (st.fullTranslation) {
      st.fullTranslation = false;
      st.interlinear = true;
    } else {
      st.interlinear = !st.interlinear;
    }
    redrawTranslationMode(anchor);
    updateTranslationControls();
  }

  function toggleFullTranslation() {
    if (!st.chapter) return;
    const anchor = copyAnchor();
    tipClose();
    speakStop();
    st.fullTranslation = !st.fullTranslation;
    if (st.fullTranslation) st.interlinear = false;
    redrawTranslationMode(anchor);
    updateTranslationControls();
  }

  // Кнопка «в рифму» делает ОДИН понятный шаг: показывает рифмованный
  // русский. Если читатель был на немецком, одной смены стиля мало — он бы
  // не увидел ничего, поэтому заодно включаем полный перевод. Повторное
  // нажатие возвращает дословный, не выкидывая из русского: выйти на
  // немецкий — это 🌐, и у каждой кнопки остаётся своё дело.
  function toggleRhyme() {
    if (!st.chapter || !hasRhymed()) return;
    const anchor = copyAnchor();
    tipClose();
    speakStop();
    const toRhymed = !(st.fullTranslation && rhymeStyle() === 'rhymed');
    setRhymeStyle(toRhymed ? 'rhymed' : 'plain');
    if (toRhymed && !st.fullTranslation) {
      st.fullTranslation = true;
      st.interlinear = false;
    }
    redrawTranslationMode(anchor);
    updateTranslationControls();
  }

  /* ── Шторка настроек ── */

  // Версия и аварийное обновление. Номер на виду, потому что иначе
  // «у меня старая версия» невозможно ни подтвердить, ни опровергнуть —
  // ровно на этом мы и застряли, когда телефон месяц держал старый
  // воркер. Кнопка снимает регистрации и сносит кеши: «очистить кэш»
  // в браузере этого не делает.
  function sheetFooterHtml() {
    const label = (typeof dmAppVersionLabel === 'function')
      ? dmAppVersionLabel() : 'версия неизвестна';
    return `
      <div class="rd-row rd-row--app">
        <div class="rd-app-ver" id="rdAppVer">German Morning · ${esc(label)}</div>
        <button type="button" class="rd-app-reset" id="rdAppReset">
          ⟳ Обновить приложение</button>
        <div class="rd-app-note">Снимет service worker и очистит кеш,
          затем перезагрузит страницу. Прогресс и собранные слова не
          затрагиваются — они в localStorage.</div>
      </div>`;
  }

  function buildSheet() {
    if (!elSheetBody) return;
    elSheetBody.innerHTML = SHEET_ROWS.filter(row => !row.when || row.when()).map(row => `
      <div class="rd-row">
        <div class="rd-row-label">${esc(row.label)}</div>
        <div class="rd-seg ${esc(row.segCls || '')}" role="group" aria-label="${esc(row.label)}">
          ${row.opts.map(o => `<button type="button" class="${esc(o.cls || '')}"
            data-pref="${esc(row.key)}" data-value="${esc(o.v)}"
            aria-pressed="${String(displayedPref(row.key)) === String(o.v)}"
            >${esc(o.text)}</button>`).join('')}
        </div>
      </div>`).join('') + sheetFooterHtml();
  }

  function appReset() {
    const btn = document.getElementById('rdAppReset');
    if (btn) { btn.disabled = true; btn.textContent = '⟳ Обновляем…'; }
    if (typeof dmHardReset === 'function') { dmHardReset(); return; }
    location.reload();
  }

  function markSheet() {
    if (!elSheetBody) return;
    elSheetBody.querySelectorAll('button[data-pref]').forEach(btn => {
      const same = String(displayedPref(btn.dataset.pref)) === String(btn.dataset.value);
      btn.setAttribute('aria-pressed', same ? 'true' : 'false');
    });
  }

  function displayedPref(key) {
    return key === 'theme' ? themeName() : key === 'voice' ? Voice.get() : key === 'rate' ? Voice.rate() : st.prefs[key];
  }

  function openSheet() {
    if (!elSheet) return;
    tipClose();
    st.voiceFrom = playingSentence();   // сменят голос — продолжим отсюда
    speakStop();
    buildSheet();
    st.sheet = true;
    elSheet.classList.add('show');
    elSheetBack.classList.add('show');
  }

  function closeSheet() {
    if (!elSheet) return;
    st.sheet = false;
    st.voiceFrom = null;
    sheetDragReset();
    elSheet.classList.remove('show');
    elSheetBack.classList.remove('show');
  }

  /* ── Шторку можно смахнуть вниз ──────────────────────────────────────
     Крестик остаётся, но тянуться до него на телефоне неудобно: шторка
     внизу, палец уже там. Жест начинаем только если список не прокручен
     (иначе свайп внутри длинного списка настроек закрывал бы шторку
     вместо прокрутки) и не с кнопки — тап по настройке должен остаться
     тапом. Сдвиг отдаём в CSS переменной: transform у шторки разный на
     узком и широком экране, и JS не должен про это знать. */

  const SHEET_DRAG_MIN  = 6;    // с какого сдвига это уже жест, а не дрожь
  const SHEET_CLOSE_DY  = 70;   // дальше этого отпускание закрывает
  let sheetDrag = null;

  function sheetDragReset() {
    sheetDrag = null;
    if (!elSheet) return;
    elSheet.classList.remove('is-dragging');
    elSheet.style.removeProperty('--rd-sheet-drag');
  }

  // Тянуть можно за ручку и шапку: у них touch-action: none, и браузер не
  // отнимает жест себе. По остальному телу шторки — только мышью и только
  // когда список не прокручен: на тач-экране вертикальный свайп по
  // прокручиваемой области принадлежит браузеру, он забирает его и присылает
  // pointercancel. Именно поэтому шторка раньше дёргалась и вставала назад.
  function sheetDragZone(target) {
    return !!(target && target.closest &&
      target.closest('.rd-sheet-grip, .rd-sheet-head'));
  }

  function sheetDragStart(e) {
    if (!st.sheet || !elSheet) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target.closest && e.target.closest('button')) return;
    if (!sheetDragZone(e.target) &&
        (e.pointerType !== 'mouse' || elSheet.scrollTop > 0)) return;
    sheetDrag = { id: e.pointerId, y0: e.clientY, dy: 0, on: false };
  }

  function sheetDragMove(e) {
    if (!sheetDrag || e.pointerId !== sheetDrag.id) return;
    const dy = e.clientY - sheetDrag.y0;
    if (!sheetDrag.on) {
      if (dy < SHEET_DRAG_MIN) return;   // вверх шторка не тянется
      sheetDrag.on = true;
      elSheet.classList.add('is-dragging');
      try { elSheet.setPointerCapture(e.pointerId); } catch (err) { /* не критично */ }
    }
    sheetDrag.dy = Math.max(0, dy);
    elSheet.style.setProperty('--rd-sheet-drag', sheetDrag.dy + 'px');
    if (e.cancelable) e.preventDefault();
  }

  function sheetDragEnd(e) {
    if (!sheetDrag || (e && e.pointerId !== sheetDrag.id)) return;
    const { dy, on } = sheetDrag;
    sheetDragReset();
    if (on && dy > SHEET_CLOSE_DY) closeSheet();
  }

  /* ── Тултип перевода (js/reader-tip.js) ── */

  // Перевод предложения лежит в уже загруженной главе, в DOM его не дублируем
  function sentenceRuOf(bs) {
    if (!bs || !st.chapter || !Array.isArray(st.chapter.paragraphs)) return '';
    const para = st.chapter.paragraphs[Number(bs.dataset.p)];
    const sent = para && Array.isArray(para.s) ? para.s[Number(bs.dataset.s)] : null;
    return (sent && sent.ru) || '';
  }

  function tipOpen(el) {
    if (typeof ReaderTip === 'undefined') return;
    const bs = el.closest('.bs');
    const opened = ReaderTip.open(el, {
      gloss: st.gloss,
      theme: themeName(),
      sentenceRu: sentenceRuOf(bs),
      bs: bs,
      onAct: tipAct
    });
    // Тап, который тултип закрыл, «не знаю» не значит — n не растёт
    if (opened) {
      collectWord(el);
      if (speakReady()) {                     // кнопки 🔊 в подсказке ответят сразу
        if (bs) TTS.warm(sentenceDeOf(bs));
        TTS.warm(el.textContent);
      }
    }
  }

  /* ── Сборник слов: тап = «не знаю» ── */

  // Слова без словарной записи («нет в словаре») в сборник не идут.
  function collectWord(el) {
    if (typeof ReaderWords === 'undefined' || typeof ReaderTip === 'undefined') return;

    const token = el.dataset.t || String(el.textContent).toLowerCase();
    const info  = ReaderTip.lookup(st.gloss, token);
    if (!info || !info.entry) return;

    if (typeof WordWatch !== 'undefined') {
      WordWatch.open({ de: info.lemma, a: info.entry.art, pos: info.entry.pos, ru: info.entry.ru, s: WordWatch.source(st.bookId) });
    }

    const bs = el.closest('.bs');
    const rec = ReaderWords.add(info, {
      form: el.textContent,
      ch:   (st.chapter && st.chapter.id) || '',
      p:    bs ? Number(bs.dataset.p) : -1
    });
    if (!rec) return;

    // Подсвечиваем сразу все формы этой леммы в главе, не только нажатую.
    // Счётчик карточек markLemma пересчитает сам.
    markLemma(info.lemma);
  }

  /* ── Подсветка собранных слов ── */

  // Форма → лемма через тот же glossary.w, что и тултип
  function lemmaOf(el) {
    if (typeof ReaderTip === 'undefined') return '';
    const info = ReaderTip.lookup(st.gloss, el.dataset.t || String(el.textContent).toLowerCase());
    return (info && info.lemma) || '';
  }

  // Пробегаем главу целиком: вызывается после рендера главы.
  // text-decoration метрики не меняет, поэтому порядок с measure() не важен.
  function applySeen() {
    if (st.fullTranslation || typeof ReaderWords === 'undefined' || !elContent) return;
    elContent.querySelectorAll('.bw').forEach(el => {
      const lemma = lemmaOf(el);
      el.classList.toggle('bw--seen', !!lemma && ReaderWords.isMarked(lemma));
    });
  }

  // Смена пометки у леммы всегда меняет и набор активных слов главы,
  // поэтому счётчик на кнопке карточек пересчитываем здесь же: иначе он
  // отставал бы на всю сессию карточек, где «Знаю» идёт одно за другим.
  function markLemma(lemma) {
    if (!lemma || typeof ReaderWords === 'undefined' || !elContent) return;
    if (st.fullTranslation) { refreshCards(); return; }
    const on = ReaderWords.isMarked(lemma);
    elContent.querySelectorAll('.bw').forEach(el => {
      if (lemmaOf(el) === lemma) el.classList.toggle('bw--seen', on);
    });
    refreshCards();
  }

  function tipClose() {
    if (typeof ReaderTip !== 'undefined') ReaderTip.close();
  }

  function tipIsOpen() {
    return typeof ReaderTip !== 'undefined' && ReaderTip.isOpen();
  }

  /* ── Озвучка (js/reader-speak.js) ── */

  function speakReady() { return typeof ReaderSpeak !== 'undefined'; }

  // Кнопка озвучки же становится кнопкой «стоп». Никаких плавающих плашек
  // поверх текста: читатель всегда видит подсвеченную фразу целиком.
  function speakStop() {
    if (speakReady()) ReaderSpeak.stop();
    setPlayingSentence(null);
    setPlayingPart(null);
    setSpeakBtn(false);
    tipRestore();
  }

  function tipCollapse() {
    if (typeof ReaderTip !== 'undefined') ReaderTip.collapse();
  }

  // Возвращает тултип только если сворачивали мы: если за время озвучки
  // читатель открыл другое слово, close() внутри open() уже снял флаг
  // и restore() молча ничего не делает.
  function tipRestore() {
    if (typeof ReaderTip !== 'undefined') ReaderTip.restore();
  }

  function sentenceDeOf(bs) {
    if (!bs || !st.chapter || !Array.isArray(st.chapter.paragraphs)) return '';
    const para = st.chapter.paragraphs[Number(bs.dataset.p)];
    const sent = para && Array.isArray(para.s) ? para.s[Number(bs.dataset.s)] : null;
    return (sent && sent.de) || '';
  }

  function setPlayingSentence(el) {
    if (!elContent) return;
    elContent.querySelectorAll('.bs--playing').forEach(n => n.classList.remove('bs--playing'));
    if (el) el.classList.add('bs--playing');
  }

  // Поверх .bs--playing (оно красит предложение целиком) отмечаем ту его
  // часть, что звучит сейчас: иначе на разорванном предложении подсвечено
  // всё видимое, а читается только половина. Ставится лишь когда частей
  // больше одной. Только цвет и фон, как у всех подсветок ридера, —
  // метрики строки не меняются, пагинация поехать не может.
  function setPlayingPart(bs, page) {
    if (!elContent) return;
    elContent.querySelectorAll('.bw--speaking').forEach(n => n.classList.remove('bw--speaking'));
    if (!bs) return;
    bs.querySelectorAll('.bw').forEach(w => {
      if (colOf(w) === page) w.classList.add('bw--speaking');
    });
  }

  function setSpeakBtn(on) {
    const btn = elSpeakBtn || document.getElementById('rdSpeakBtn');
    if (!btn) return;
    const playing = !!on && !st.fullTranslation;
    const label = btn.querySelector('.rd-btn-label');
    btn.classList.toggle('is-playing', playing);
    btn.setAttribute('aria-pressed', playing ? 'true' : 'false');
    if (label) label.textContent = playing ? 'стоп' : 'слушать';
    const title = st.fullTranslation
      ? 'Озвучка недоступна в режиме полного перевода'
      : (playing ? 'Остановить озвучку' : 'Читать дальше вслух');
    btn.title = title;
    btn.setAttribute('aria-label', title);
  }

  function tipSpeaking(kind) {
    if (typeof ReaderTip !== 'undefined') ReaderTip.setSpeaking(kind);
  }

  // Кнопки в тултипе: 🔊 слова и 🔊 раскрытого перевода
  function tipAct(act, ctx) {
    if (!speakReady()) return;

    if (act === 'speak-word') {
      if (ReaderSpeak.isPlaying('word')) { ReaderSpeak.stop(); return; }
      // озвучиваем словоформу как в тексте, не лемму
      ReaderSpeak.word(ctx.word, {
        onItem: () => tipSpeaking('word'),
        onDone: () => tipSpeaking(null)
      });
      return;
    }

    if (act === 'speak-sentence') {
      if (ReaderSpeak.isPlaying('sentence')) { ReaderSpeak.stop(); return; }
      // Предложение легко не помещается на странице целиком: хватает
      // крупного шрифта или узкого экрана, чтобы хвост уехал за границу
      // колонки. Поэтому читаем его ТЕМИ ЖЕ частями, что и кнопка
      // «дальше», и переходим на страницу каждой части. Иначе вторая
      // половина звучит на невидимой странице и вести текст глазами
      // нельзя. Неразорванное предложение даёт одну часть — и ведёт себя
      // ровно как раньше: ни перехода, ни лишней подсветки.
      // С готовым mp3 часть одна, а страницу по ходу звука листает followSound.
      const items = speakItems(ctx.bs);
      if (!items.length) return;

      // Предложение подсвечивается в тексте, а та же кнопка «дальше» на
      // нижней панели превращается в «стоп»: никаких слоёв над страницей.
      ReaderSpeak.run(items, {
        kind: 'sentence',
        onProgress: followSound,
        onItem: it => {
          tipSpeaking('sentence');
          // goTo, а не next(): листание читателем обязано обрывать
          // озвучку, а переход за звучащей частью — нет.
          if (it.page !== st.page) goTo(it.page);
          setPlayingSentence(ctx.bs);
          setPlayingPart(it.split ? ctx.bs : null, it.page);
          setSpeakBtn(true);
          tipCollapse();
        },
        onDone: () => {
          tipSpeaking(null);
          setPlayingSentence(null);
          setPlayingPart(null);
          setSpeakBtn(false);
          tipRestore();
        }
      });
    }
  }

  function clampPage(page) {
    return Math.max(0, Math.min(st.pages - 1, page));
  }

  // Разбивка предложения по границам страниц.
  //
  // Длинное предложение колонка рвёт между страницами. Читать его целиком,
  // стоя на одной из них, нельзя ни при каком выборе страницы: вторая
  // часть всё равно останется невидимой — «страница с большей частью»
  // проблему не решает, а только уменьшает. Поэтому режем сам ТЕКСТ по
  // границе колонок и читаем части подряд, переходя на страницу каждой.
  //
  // Смещения берём из DOM: .bs отрисован из того же sent.de, поэтому
  // bs.textContent совпадает с ним символ в символ, и склейка частей даёт
  // исходную строку. Если вдруг не совпало — отдаём одну часть целиком:
  // лучше прежнее поведение, чем потерянный кусок текста.
  function sentenceParts(bs) {
    const text = sentenceDeOf(bs);
    if (!bs || !text) return [];

    const whole = [{ page: clampPage(colOf(bs)), text: text }];
    if (bs.textContent !== text) return whole;

    // Колонка слова — по его началу (colOf → offsetLeft). Слово,
    // перенесённое по слогам через границу колонки, целиком уходит в ту,
    // где начинается: рвать слово нельзя.
    const words = [];
    let offset = 0;
    Array.prototype.forEach.call(bs.childNodes, node => {
      const len = (node.textContent || '').length;
      if (node.nodeType === 1 && node.classList && node.classList.contains('bw')) {
        words.push({ start: offset, col: colOf(node) });
      }
      offset += len;
    });
    if (!words.length) return whole;

    // Рез — ровно перед первым словом новой колонки. Всё, что между
    // словами (пробел и знаки препинания), остаётся с предыдущей частью,
    // а слово не рвётся никогда.
    const parts = [];
    let from = 0;
    let col  = words[0].col;
    for (let i = 1; i < words.length; i++) {
      if (words[i].col === col) continue;
      parts.push({ page: clampPage(col), text: text.slice(from, words[i].start) });
      from = words[i].start;
      col  = words[i].col;
    }
    parts.push({ page: clampPage(col), text: text.slice(from) });
    return parts;
  }

  // Очередь чтения: от первого предложения, начинающегося на странице
  // page, и до конца главы. Следующую главу не берём — по её концу
  // озвучка останавливается.
  function sentencesFrom(page) {
    const out = [];
    if (!elContent || !st.chapter) return out;

    const all = Array.from(elContent.querySelectorAll('.bs'));
    let start = all.findIndex(bs => colOf(bs.querySelector('.bw') || bs) >= page);
    if (start < 0) start = 0;

    all.slice(start).forEach(bs => {
      const text = sentenceDeOf(bs);
      if (text) out.push({ el: bs, text: text });
    });
    return out;
  }

  // Предложение → элементы очереди. Готовая озвучка: один файл на всё
  // предложение, сколько бы страниц оно ни занимало. Без неё — прежние
  // ЧАСТИ: на одной странице одна, разорванное — по части на страницу.
  function speakItems(bs) {
    const text = sentenceDeOf(bs);
    const parts = sentenceParts(bs).filter(part => part.text);
    const old = parts.map(part => ({ el: bs, text: part.text, page: part.page, split: parts.length > 1 }));
    const clips = TTS.clips(text);
    if (!clips.length || !old.length) return old;
    const next = bs.nextElementSibling;
    const last = !(next && next.classList.contains('bs'));   // конец абзаца
    return [{ el: bs, text, page: old[0].page, split: old.length > 1, clips, gap: last ? 900 : 400, fallback: old }];
  }

  // Звук идёт — страница за ним: листаем перед первым словом, которое уже
  // на другой странице. Колонку спрашиваем у слова каждый раз, поэтому
  // поворот экрана или другой шрифт посреди фразы ничего не ломает.
  function followSound(item, sec, clip) {
    const words = item.el.querySelectorAll('.bw');
    if (!clip.times || words.length !== clip.times.length) return;
    const page = clampPage(colOf(words[Voice.wordAt(clip.times, sec + 0.1)]));
    if (page === st.page) return;
    goTo(page);
    setPlayingPart(item.el, page);
  }

  function playingSentence() {
    return speakReady() && ReaderSpeak.isPlaying('page') ? elContent.querySelector('.bs--playing') : null;
  }

  // Другой голос: начатое чтение продолжится с того же предложения
  function changeVoice(voice) {
    if (!st.open) return;
    const from = playingSentence() || st.voiceFrom;
    speakStop();
    markSheet();
    Voice.ready().then(() => {
      if (from && st.open && Voice.get() === voice && from.isConnected) readFrom(from);
    });
  }

  function offlineControl() {
    if (IS_NEWS || IS_LAND || IS_CULTURE || !window.Offline) return;
    Offline.book(document.getElementById('rdOffline'), st.bookId, st.chTotal, st.meta.title || st.bookId);
  }

  // Кнопка «🔊 дальше»: читает подряд от текущей страницы и сама листает,
  // чтобы звучащее предложение всегда было на экране. Листаем через goTo,
  // а не через next(): next() — действие читателя и обязан обрывать
  // озвучку. goTo перепагинацию не запускает (DOM тот же) и заново выводит
  // якорь из новой страницы, поэтому позиция едет вместе с чтением.
  function speakOn() {
    if (st.fullTranslation || !speakReady()) return;
    if (ReaderSpeak.isPlaying()) { speakStop(); return; }
    readFrom((sentencesFrom(st.page)[0] || {}).el);
  }

  function readFrom(bs) {
    const all = Array.from(elContent.querySelectorAll('.bs'));
    const items = bs ? all.slice(all.indexOf(bs)).flatMap(speakItems) : [];
    if (!items.length) return;

    // Читаем подряд — подсказка по одному слову тут уже не нужна. Активная
    // фраза видна по подсветке, а остановка доступна той же кнопкой внизу.
    tipClose();

    const started = ReaderSpeak.page(items, {
      onProgress: followSound,
      onItem: it => {
        // Пауза на стыке страниц совпадает с перелистыванием — так и надо
        if (it.page !== st.page) goTo(it.page);
        setPlayingSentence(it.el);
        setPlayingPart(it.split ? it.el : null, it.page);
      },
      onDone: () => {
        setPlayingSentence(null);
        setPlayingPart(null);
        setSpeakBtn(false);
      }
    });
    setSpeakBtn(started);
  }

  /* ── Карточки главы и словарь книги ── */

  // Область — ГЛАВА, не страница. На 360×640 глава занимает две страницы,
  // а на десктопе умещается в одну («стр. 1 / 1»), и привязка к странице
  // означала бы на каждом устройстве своё: то три слова, то вся глава.
  // Глава от ширины экрана не зависит и совпадает с тем, что читатель
  // видит подсвеченным в тексте.
  function chapterLemmasFromGermanText() {
    const out = [];
    if (!st.chapter || typeof ReaderWords === 'undefined' || typeof ReaderTip === 'undefined') return out;
    const seen = Object.create(null);
    const paras = Array.isArray(st.chapter.paragraphs) ? st.chapter.paragraphs : [];

    paras.forEach(para => {
      const sents = Array.isArray(para && para.s) ? para.s : [];
      sents.forEach(sent => {
        const text = String((sent && sent.de) || '');
        WORD_RE.lastIndex = 0;
        let match;
        while ((match = WORD_RE.exec(text)) !== null) {
          const info = ReaderTip.lookup(st.gloss, match[0].toLowerCase());
          const lemma = (info && info.lemma) || '';
          if (!lemma || seen[lemma] || !ReaderWords.isMarked(lemma)) continue;
          seen[lemma] = true;
          out.push(lemma);
        }
      });
    });
    return out;
  }

  function chapterLemmas() {
    const out = [];
    if (!elContent || typeof ReaderWords === 'undefined') return out;
    // В полном русском тексте .bw намеренно отсутствуют, однако карточки
    // должны оставаться доступны. Берём те же немецкие формы из данных главы.
    if (st.fullTranslation) return chapterLemmasFromGermanText();
    const seen = Object.create(null);
    elContent.querySelectorAll('.bw').forEach(el => {
      const lemma = lemmaOf(el);
      if (!lemma || seen[lemma]) return;
      if (!ReaderWords.isMarked(lemma)) return;   // «знаю» из активных уходит
      seen[lemma] = true;
      out.push(lemma);
    });
    return out;
  }

  function chapterRecords() {
    if (typeof ReaderWords === 'undefined') return [];
    return chapterLemmas().map(l => ReaderWords.get(l)).filter(Boolean);
  }

  // Счётчик на кнопке: 0 — кнопка неактивна, тапать нечего
  function refreshCards() {
    if (!elCardsBtn) return;
    const n = chapterLemmas().length;
    if (elCardsN) {
      elCardsN.textContent = n;          // скобки рисует CSS на широком экране
      elCardsN.dataset.n = n;
    }
    elCardsBtn.disabled = n === 0;
  }

  function openCards() {
    if (typeof ReaderCards === 'undefined') return;
    const records = chapterRecords();
    if (!records.length) return;

    tipClose();
    speakStop();
    ReaderCards.open({
      records: records,
      subtitle: (st.chapter && st.chapter.title) || '',
      theme: themeName(),
      // Ридер под оверлеем живой: перепагинации не было, поэтому
      // возвращаться некуда — просто обновляем счётчик и подсветку.
      onClose: () => { applySeen(); refreshCards(); }
    });
  }

  function openDict() {
    if (typeof ReaderDict === 'undefined') return;
    tipClose();
    speakStop();
    ReaderDict.open({
      bookId: st.bookId,
      title:  (st.meta && st.meta.title) || '',
      theme:  themeName(),
      onClose: () => { applySeen(); refreshCards(); }
    });
  }

  function themeName() {
    const theme = (st.prefs && st.prefs.theme) || readPrefs().theme;
    return IS_CULTURE && theme === 'sepia' ? 'system' : theme;
  }

  /* ── Панели: скрыть / показать ── */

  // Только класс на .rd-view → opacity/transform/pointer-events. Размеры
  // .rd-viewport не меняются, поэтому перепагинации здесь нет и быть не должно.
  function toggleChrome(force) {
    const hide = (force === undefined) ? !st.chromeHidden : !!force;
    st.chromeHidden = hide;
    elView.classList.toggle('rd-chrome-hidden', hide);
  }

  /* ══ Жесты ══ */

  let gesture = null;

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!e.isPrimary) { gesture = null; return; }   // второй палец — отменяем жест
    gesture = { x: e.clientX, y: e.clientY, t: Date.now(), id: e.pointerId };
  }

  function onPointerUp(e) {
    const g = gesture;
    gesture = null;
    if (!g || e.pointerId !== g.id || st.sheet) return;

    // кнопки поверх текста (состояние загрузки/ошибки) — это не жест
    if (e.target.closest && e.target.closest('button, a, .rd-state')) return;

    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    const adx = Math.abs(dx);
    const ady = Math.abs(dy);

    // свайп: горизонтальный, быстрый и достаточно длинный
    if (adx > SWIPE_MIN && adx > ady && (Date.now() - g.t) < SWIPE_MS) {
      if (dx < 0) next(); else prev();
      return;
    }
    if (ady > adx && ady > SWIPE_MIN) return;        // вертикальный свайп — игнор
    if (adx > TAP_SLOP || ady > TAP_SLOP) return;    // перетаскивание, не тап

    const r = elViewport.getBoundingClientRect();
    const rel = r.width > 0 ? (e.clientX - r.left) / r.width : 0.5;
    const word = !st.fullTranslation && e.target.closest && e.target.closest('.bw');

    // Слово забирает тап в любой зоне: страница не листается и панели
    // не переключаются — открывается тултип перевода.
    if (word) { tipOpen(word); return; }

    // Фото статьи — тоже в любой зоне: открываем его на весь экран
    const fig = e.target.closest && e.target.closest('.rd-fig');
    if (fig) { tipClose(); openFig(fig); return; }

    // Русский художественный текст не притворяется немецкими словами: у него
    // нет словарного тултипа, и тап по слову не должен заодно скрывать панели.
    if (st.fullTranslation && e.target.closest && e.target.closest('.brw')) return;

    // Открытый тултип гасится первым тапом вне него, и этот тап больше
    // ничего не делает: иначе закрытие заодно листало бы страницу.
    if (tipIsOpen()) { tipClose(); return; }

    if (rel < EDGE)          prev();
    else if (rel > 1 - EDGE) next();
    else                     toggleChrome();
  }

  function onPointerCancel() { gesture = null; }

  /* ── Фото на весь экран ── */

  // Своя подложка, а не новая вкладка: в Telegram WebView вкладка вывела
  // бы из приложения. Закрывается тапом в любом месте и клавишей Esc.
  let elFig = null;

  function openFig(figEl) {
    const img = figEl.querySelector('img');
    if (!img || !img.naturalWidth || img.classList.contains('dm-image-hidden')) return;
    if (!elFig) {
      elFig = document.createElement('div');
      elFig.className = 'rd-lightbox';
      elFig.setAttribute('role', 'dialog');
      elFig.setAttribute('aria-modal', 'true');
      elFig.innerHTML = '<button class="rd-lightbox-close" type="button" aria-label="Закрыть">✕</button>'
        + '<img alt=""><div class="rd-lightbox-cap"></div>';
      elFig.addEventListener('click', closeFig);
      document.body.appendChild(elFig);
    }
    const big = elFig.querySelector('img');
    big.src = img.currentSrc || img.src;
    big.alt = img.alt;
    const cap = figEl.querySelector('figcaption');
    elFig.querySelector('.rd-lightbox-cap').innerHTML = cap ? cap.innerHTML : '';
    elFig.hidden = false;
  }

  function closeFig() {
    if (elFig) elFig.hidden = true;
  }

  /* ── Открыть / закрыть ── */

  function open(id, options = {}) {
    if (!elView || !id) return;
    // книга, новость, глава истории, праздник или текст земли (js/access.js)
    const key = window.Access && Access.readerKey(id);
    if (key && !Access.allow(key, () => open(id, options))) return;

    // readPos() ниже строит ключ через st.bookId. Раньше id ставился только
    // внутри loadBook(), и при холодном открытии читалась позиция "null".
    st.bookId = id;
    st.interlinear = false;
    st.fullTranslation = false;
    updateTranslationControls();
    st.open = true;
    elLib.hidden  = true;
    elView.hidden = false;
    document.body.classList.add('rd-open');

    // Настройки применяем до первой пагинации, иначе страницы посчитаются
    // по дефолтной типографике и тут же пересчитаются заново
    st.prefs = readPrefs();
    applyPrefs();
    toggleChrome(false);

    // Сборник слов книги: нужен до рендера главы, чтобы подсветка встала сразу
    if (typeof ReaderWords !== 'undefined') ReaderWords.load(id);

    try {
      if (!options.fromHistory) history.pushState({ view: 'reader', book: id }, '',
        HASH_KEY + encodeURIComponent(id));
      st.pushed = true;
    } catch (e) {
      st.pushed = false;
      console.warn('[Reader] history.pushState недоступен', e);
    }

    loadBook(id, readPos());
  }

  function close(fromHistory) {
    if (!elView) return;

    if (st.pushed && !fromHistory) {
      st.pushed = false;
      history.back();          // popstate закроет ридер
      return;
    }
    loadRequest++;
    st.pushed = false;
    st.open = false;
    st.chapter = null;
    st.chapters = [];
    st.chPages = [];
    st.bookPages = 0;
    st.pagesKey = null;
    st.interlinear = false;
    st.fullTranslation = false;
    closeSheet();
    tipClose();
    speakStop();
    elView.hidden = true;
    elLib.hidden  = false;
    document.body.classList.remove('rd-open');
    elContent.innerHTML = '';
    hideState();
    updateTranslationControls();

    closeFig();
    // Карточка книги должна показать свежий процент
    if (typeof Library !== 'undefined' && typeof Library.refresh === 'function') Library.refresh();
    // Лента новостей — отметку «прочитано»
    if (typeof NewsFeed !== 'undefined' && typeof NewsFeed.refresh === 'function') NewsFeed.refresh();
    // Земли — процент прочтения и закрашенная земля на карте
    if (typeof Laender !== 'undefined' && typeof Laender.refresh === 'function') Laender.refresh();
    if (typeof HistoryCourse !== 'undefined') HistoryCourse.refresh();
  }

  /* ── Инициализация ── */

  function init() {
    elLib      = document.getElementById('libView');
    elView     = document.getElementById('rdView');
    elViewport = document.getElementById('rdViewport');
    elContent  = document.getElementById('rdContent');
    elContent?.addEventListener('keydown', e => { const w = e.target.closest('.bw'); if (w && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); tipOpen(w); } });
    elState    = document.getElementById('rdState');
    elTitle    = document.getElementById('rdChapterTitle');
    elSub      = document.getElementById('rdChapterSub');
    elPages    = document.getElementById('rdPages');
    elBar      = document.getElementById('rdBarFill');
    elPrev     = document.getElementById('rdPrev');
    elNext     = document.getElementById('rdNext');
    elCardsBtn     = document.getElementById('rdCardsBtn');
    elCardsN       = document.getElementById('rdCardsN');
    elSpeakBtn     = document.getElementById('rdSpeakBtn');
    elInterlinearBtn = document.getElementById('rdInterlinearBtn');
    elFullTranslationBtn = document.getElementById('rdFullTranslationBtn');
    elRhymeBtn     = document.getElementById('rdRhymeBtn');
    elSheet     = document.getElementById('rdSheet');
    elSheetBack = document.getElementById('rdSheetBack');
    elSheetBody = document.getElementById('rdSheetBody');
    if (!elView || !elViewport || !elContent) return;

    document.getElementById('rdBack')?.addEventListener('click', () => close());
    // Кнопки листания оставлены специально: на десктопе мышью так удобнее
    elPrev.addEventListener('click', prev);
    elNext.addEventListener('click', next);

    document.getElementById('rdPrefsBtn')?.addEventListener('click', openSheet);
    elSpeakBtn?.addEventListener('click', speakOn);
    elCardsBtn?.addEventListener('click', openCards);
    elInterlinearBtn?.addEventListener('click', toggleInterlinear);
    elFullTranslationBtn?.addEventListener('click', toggleFullTranslation);
    elRhymeBtn?.addEventListener('click', toggleRhyme);
    document.getElementById('rdDictBtn')?.addEventListener('click', openDict);
    document.getElementById('rdSheetClose')?.addEventListener('click', closeSheet);
    elSheet?.addEventListener('pointerdown', sheetDragStart);
    elSheet?.addEventListener('pointermove', sheetDragMove, { passive: false });
    elSheet?.addEventListener('pointerup', sheetDragEnd);
    elSheet?.addEventListener('pointercancel', sheetDragEnd);
    // Пока тянем — гасим системную прокрутку. touch-action на ручке закрывает
    // основной случай, это страховка для краёв зоны захвата.
    elSheet?.addEventListener('touchmove', e => {
      if (sheetDrag && sheetDrag.on && e.cancelable) e.preventDefault();
    }, { passive: false });
    elSheetBack?.addEventListener('click', closeSheet);
    elSheetBody?.addEventListener('click', e => {
      const btn = e.target.closest('button[data-pref]');
      if (btn) { setPref(btn.dataset.pref, btn.dataset.value); return; }
      if (e.target.closest('#rdAppReset')) appReset();
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && st.sheet) closeSheet();
      if (e.key === 'Escape') closeFig();
    });

    // Жесты: делегирование на контейнер, capture-фаза, только pointer-события
    // (touch + click дали бы двойное срабатывание)
    elViewport.addEventListener('pointerdown', onPointerDown, true);
    elViewport.addEventListener('pointerup', onPointerUp, true);
    elViewport.addEventListener('pointercancel', onPointerCancel, true);

    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.addEventListener('popstate', e => {
      const isReader = e.state && e.state.view === 'reader';
      if (st.open && !isReader) close(true);
    });
    if (typeof Voice !== 'undefined') Voice.onChange(changeVoice);
    updateTranslationControls();
    // A downloaded book must open directly from the saved-materials list.
    if (!IS_NEWS && !IS_LAND && !IS_CULTURE && location.hash.startsWith('#book=')) {
      try {
        const id = decodeURIComponent(location.hash.slice(6));
        if (/^[a-z0-9-]+$/.test(id)) {
          history.replaceState(null, '', location.pathname + location.search);
          open(id);
        }
      } catch (_) {}
    }
  }

  return {
    init, open, close, next, prev, goTo, repaginate,
    setPref, openSheet, closeSheet, toggleChrome,
    applySeen, markLemma, speakOn, sentencesFrom, sentenceParts, state: st,
    refreshCards, openCards, openDict, toggleInterlinear, toggleFullTranslation,
    theme: themeName
  };
})();

document.addEventListener('DOMContentLoaded', () => Reader.init());
