/* ═══════════════════════════════════════════════
   js/lesson-render.js
   Universal renderer — works for ALL lessons.
   Reads LESSON_DATA and CURRENT_LESSON_NUM globals.
   ═══════════════════════════════════════════════ */

// Не-русский интерфейс: строки урока переводим до любой отрисовки
// (упражнения, карточки и подсказки читают уже переведённые данные).
if (typeof LESSON_DATA !== 'undefined' && window.I18N) I18N.data(LESSON_DATA);

const LessonRender = (() => {

  /* ── A1 nav config ── */
  const A1_LESSONS = [
    { num: 1,  title: 'Приветствия',    icon: '👋' },
    { num: 2,  title: 'Числа 1–20',     icon: '🔢' },
    { num: 3,  title: 'Цвета',          icon: '🎨' },
    { num: 4,  title: 'Семья',          icon: '👨‍👩‍👧' },
    { num: 5,  title: 'Дни недели',     icon: '📅' },
    { num: 6,  title: 'Еда и напитки',  icon: '☕' },
    { num: 7,  title: 'В городе',       icon: '🏙️' },
    { num: 8,  title: 'Время',          icon: '⏰' },
    { num: 9,  title: 'Части тела',     icon: '💪' },
    { num: 10, title: 'Месяцы и сезоны', icon: '🍂' },
    { num: 11, title: 'Животные',       icon: '🐾' },
    { num: 12, title: 'Профессии',      icon: '🧑‍🍳' },
    { num: 13, title: 'В супермаркете', icon: '🛒' },
    { num: 14, title: 'Транспорт',      icon: '🚌' },
    { num: 15, title: 'В кафе',         icon: '🥐' },
    { num: 16, title: 'Числа до 100',   icon: '💶' },
    { num: 17, title: 'Модальные глаголы', icon: '🎯' },
    { num: 18, title: 'Perfekt',        icon: '⏪' },
    { num: 19, title: 'Праздники',      icon: '🎉' },
    { num: 20, title: 'Итоговый урок',  icon: '✅' }
  ];

  /* ── A2 nav config ── */
  const A2_LESSONS = [
    { num: 1, title: 'Распорядок дня',   icon: '⏰' },
    { num: 2, title: 'Хобби и досуг',    icon: '🎨' },
    { num: 3, title: 'У врача',          icon: '🩺' },
    { num: 4, title: 'Путешествия',      icon: '✈️' },
    { num: 5, title: 'Покупки и одежда', icon: '🛍️' },
    { num: 6, title: 'Жильё и мебель',   icon: '🏠' },
    { num: 7, title: 'Работа',           icon: '💼' },
    { num: 8, title: 'Погода',           icon: '☀️' },
    { num: 9,  title: 'В ресторане',     icon: '🍽️' },
    { num: 10, title: 'Праздники и традиции', icon: '🎄' },
    { num: 11, title: 'Медиа и смартфон', icon: '📱' },
    { num: 12, title: 'Чувства',         icon: '😊' },
    { num: 13, title: 'Спорт и фитнес',  icon: '⚽' },
    { num: 14, title: 'Как пройти?',     icon: '🗺️' },
    { num: 15, title: 'Дружба',          icon: '🤝' },
    { num: 16, title: 'Природа',         icon: '🏞️' },
    { num: 17, title: 'Präteritum',      icon: '📜' },
    { num: 18, title: 'Сравнение',       icon: '📊' },
    { num: 19, title: 'Планы на будущее', icon: '🚀' },
    { num: 20, title: 'Итоговый урок',   icon: '✅' }
  ];

  /* ── B1 nav config ── */
  const B1_LESSONS = [
    { num: 1, title: 'Konjunktiv II',    icon: '💭' },
    { num: 2, title: 'Пассивный залог',  icon: '🔄' },
    { num: 3, title: 'Придаточные',      icon: '🔗' },
    { num: 4, title: 'Союзы weil/dass',  icon: '📎' },
    { num: 5, title: 'Инфинитив (zu)',   icon: '∞'  },
    { num: 6, title: 'Работа и резюме',  icon: '💼' },
    { num: 7, title: 'Аргументация',     icon: '🗣️' },
    { num: 8, title: 'Окружающая среда', icon: '🌿' },
    { num: 9,  title: 'Склонение прилагательных', icon: '🧩' },
    { num: 10, title: 'Генитив и предлоги', icon: '🗝️' },
    { num: 11, title: 'Временные придаточные', icon: '⏳' },
    { num: 12, title: 'Глаголы с предлогами', icon: '🧲' },
    { num: 13, title: 'СМИ и новости',   icon: '📰' },
    { num: 14, title: 'Итоговый урок',   icon: '✅' }
  ];

  /* ── B2 nav config ── */
  const B2_LESSONS = [
    { num: 1, title: 'Причастия',        icon: '📝' },
    { num: 2, title: 'Модальные части.', icon: '💬' },
    { num: 3, title: 'Коннекторы',       icon: '⛓️' },
    { num: 4, title: 'Номинализация',    icon: '🔤' },
    { num: 5, title: 'Научный стиль',    icon: '🔬' },
    { num: 6, title: 'Экономика',        icon: '💹' },
    { num: 7, title: 'Дискуссия',        icon: '⚖️' },
    { num: 8, title: 'Сложные тексты',   icon: '📚' },
    { num: 9,  title: 'Субъективные модальные', icon: '🕵️' },
    { num: 10, title: 'Устойчивые сочетания', icon: '🧱' },
    { num: 11, title: 'Идиомы',          icon: '🦊' },
    { num: 12, title: 'Деловая коммуникация', icon: '✉️' },
    { num: 13, title: 'Политика и СМИ',  icon: '🏛️' },
    { num: 14, title: 'Итоговый урок',   icon: '✅' }
  ];

  const ALL_LEVELS = [
    { key: 'a1', label: 'A1', name: 'Начинающий',    lessons: A1_LESSONS },
    { key: 'a2', label: 'A2', name: 'Элементарный',  lessons: A2_LESSONS },
    { key: 'b1', label: 'B1', name: 'Средний',        lessons: B1_LESSONS },
    { key: 'b2', label: 'B2', name: 'Выше среднего',  lessons: B2_LESSONS }
  ];

  /* ── Helpers ── */
  /* Линейные SVG-иконки (цвет = currentColor) для шапки урока и подсказок */
  const svg = body => `<svg class="ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  const ICONS = {
    level:   svg('<path d="M5 20v-5M12 20V10M19 20V4"/>'),
    clock:   svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    book:    svg('<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>'),
    speaker: svg('<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/>'),
    stop:    svg('<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>'),
  };

  function pluralRu(n, one, few, many) {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  }

  function esc(str) {
    return String(str)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;')
      .replace(/>/g,'&gt;').replace(/"/g,'&quot;')
      .replace(/'/g,'&#39;');
  }

  function jsStr(str) {
    return String(str)
      .replace(/\\/g, '\\\\')
      .replace(/'/g, "\\'")
      .replace(/\r?\n/g, ' ');
  }

  let activeSpeech = null;

  function speechLabel(action, text) {
    const title = window.I18N ? I18N.t(action) : action;
    return { title, name: `${title} — ${text}` };
  }

  function speechButton(text, action, kind, form = '') {
    const { title, name } = speechLabel(action, form || text);
    return `<button class="lesson-speak ${kind}" type="button" data-speech="${esc(text)}"
        data-speech-action="${esc(action)}" title="${esc(title)}" aria-label="${esc(name)}">
      ${form ? `<strong class="conj-form" lang="de" dir="ltr">${esc(form)}</strong>` : ''}
      <span class="lesson-speak-icon">
        ${ICONS.speaker}${ICONS.stop}
        <span class="speech-wave lesson-speak-wave" aria-hidden="true"><span></span><span></span><span></span></span>
      </span>
    </button>`;
  }

  function paintSpeechButton(button, active) {
    const action = active ? 'Остановить озвучку' : button.dataset.speechAction;
    const text = button.querySelector('.conj-form')?.textContent || button.dataset.speech;
    const { title, name } = speechLabel(action, text);
    button.classList.toggle('is-active', active);
    if (!active) button.classList.remove('is-speaking');
    button.title = title;
    button.setAttribute('aria-label', name);
  }

  document.addEventListener('click', event => {
    const button = event.target.closest?.('.lesson-speak');
    if (!button) return;

    const stop = activeSpeech?.button === button;
    activeSpeech?.finish();
    if (stop) {
      TTS.stop();
      return;
    }

    const speech = {
      button,
      finish() {
        if (activeSpeech !== speech) return;
        activeSpeech = null;
        paintSpeechButton(button, false);
      }
    };
    activeSpeech = speech;
    paintSpeechButton(button, true);
    const text = button.dataset.speech;
    const events = {
      onStart() {
        if (activeSpeech === speech) button.classList.add('is-speaking');
      },
      onEnd: speech.finish
    };
    if (button.classList.contains('speak-btn')) {
      speakPhraseEl(button, text, events);
    } else {
      TTS.speak(text, {
        noticeHost: button.closest('.vocab-item, .grammar-box'),
        ...events
      });
    }
  });

  const BASIC_WORDS = {
    der: { ru: 'артикль мужского рода / форма родительного или дательного падежа', kind: 'Артикль' },
    die: { ru: 'артикль женского рода или множественного числа', kind: 'Артикль' },
    das: { ru: 'артикль среднего рода / это', kind: 'Артикль' },
    den: { ru: 'артикль мужского рода в Akkusativ или форма Dativ plural', kind: 'Артикль' },
    dem: { ru: 'артикль в Dativ: мужской или средний род', kind: 'Артикль' },
    des: { ru: 'артикль в Genitiv: мужской или средний род', kind: 'Артикль' },
    ein: { ru: 'один / неопределённый артикль', kind: 'Артикль' },
    eine: { ru: 'одна / неопределённый артикль женского рода', kind: 'Артикль' },
    einen: { ru: 'неопределённый артикль мужского рода в Akkusativ', kind: 'Артикль' },
    einem: { ru: 'неопределённый артикль в Dativ', kind: 'Артикль' },
    sich: { ru: 'себя; возвратное местоимение', kind: 'Местоимение' },
    ich: { ru: 'я', kind: 'Местоимение' },
    du: { ru: 'ты', kind: 'Местоимение' },
    er: { ru: 'он', kind: 'Местоимение' },
    sie: { ru: 'она / они / Вы', kind: 'Местоимение' },
    wir: { ru: 'мы', kind: 'Местоимение' },
    ihr: { ru: 'вы / её / их / ваш', kind: 'Местоимение' },
    es: { ru: 'оно / это', kind: 'Местоимение' },
    mein: { ru: 'мой', kind: 'Притяжательное' },
    meine: { ru: 'моя / мои', kind: 'Притяжательное' },
    meiner: { ru: 'моей / моего', kind: 'Притяжательное' },
    dein: { ru: 'твой', kind: 'Притяжательное' },
    deine: { ru: 'твоя / твои', kind: 'Притяжательное' },
    deiner: { ru: 'твоей / твоего', kind: 'Притяжательное' },
    sein: { ru: 'его / свой', kind: 'Притяжательное' },
    seine: { ru: 'его / свои', kind: 'Притяжательное' },
    ihre: { ru: 'её / их / ваши', kind: 'Притяжательное' },
    ist: { ru: 'есть, является; форма sein', kind: 'Глагол' },
    sind: { ru: 'есть, являются; форма sein', kind: 'Глагол' },
    bin: { ru: 'есть; форма sein для ich', kind: 'Глагол' },
    bist: { ru: 'есть; форма sein для du', kind: 'Глагол' },
    auf: { ru: 'на; также часть отделяемых глаголов', kind: 'Предлог' },
    an: { ru: 'на, у, к; часто о днях и контакте', kind: 'Предлог' },
    in: { ru: 'в', kind: 'Предлог' },
    im: { ru: 'в; слитно in + dem', kind: 'Предлог' },
    am: { ru: 'в/на; слитно an + dem', kind: 'Предлог' },
    um: { ru: 'вокруг; в точное время', kind: 'Предлог' },
    mit: { ru: 'с; при помощи', kind: 'Предлог' },
    zu: { ru: 'к, в; инфинитивная частица zu', kind: 'Предлог' },
    zum: { ru: 'к/в; слитно zu + dem', kind: 'Предлог' },
    zur: { ru: 'к/в; слитно zu + der', kind: 'Предлог' },
    vor: { ru: 'перед / до', kind: 'Предлог' },
    nach: { ru: 'после / в направлении', kind: 'Предлог' },
    aus: { ru: 'из', kind: 'Предлог' },
    von: { ru: 'от / о происхождении или исполнителе', kind: 'Предлог' },
    für: { ru: 'для / за', kind: 'Предлог' },
    ohne: { ru: 'без', kind: 'Предлог' },
    und: { ru: 'и', kind: 'Союз' },
    oder: { ru: 'или', kind: 'Союз' },
    aber: { ru: 'но', kind: 'Союз' },
    weil: { ru: 'потому что', kind: 'Союз' },
    dass: { ru: 'что; союз придаточного предложения', kind: 'Союз' },
    wenn: { ru: 'если / когда', kind: 'Союз' },
    nicht: { ru: 'не', kind: 'Отрицание' },
    kein: { ru: 'никакой / не один', kind: 'Отрицание' },
    keine: { ru: 'никакая / никакие', kind: 'Отрицание' }
  };

  const EXTRA_WORDS = {
    // Question and pointing words
    wie: { ru: 'как', kind: 'Вопросительное слово' },
    was: { ru: 'что', kind: 'Вопросительное слово' },
    wer: { ru: 'кто', kind: 'Вопросительное слово' },
    wen: { ru: 'кого', kind: 'Вопросительное слово' },
    wem: { ru: 'кому', kind: 'Вопросительное слово' },
    wo: { ru: 'где', kind: 'Вопросительное слово' },
    wohin: { ru: 'куда', kind: 'Вопросительное слово' },
    woher: { ru: 'откуда', kind: 'Вопросительное слово' },
    wann: { ru: 'когда', kind: 'Вопросительное слово' },
    warum: { ru: 'почему', kind: 'Вопросительное слово' },
    welcher: { ru: 'какой / который', kind: 'Вопросительное слово' },
    welche: { ru: 'какая / какие / которые', kind: 'Вопросительное слово' },
    welches: { ru: 'какое / которое', kind: 'Вопросительное слово' },
    welchen: { ru: 'какого / который (Akk.)', kind: 'Вопросительное слово' },
    wessen: { ru: 'чей / чья / чьё', kind: 'Вопросительное слово' },
    zwischen: { ru: 'между', kind: 'Предлог' },
    diese: { ru: 'эта / эти', kind: 'Указательное' },
    dieser: { ru: 'этот / этой', kind: 'Указательное' },
    dieses: { ru: 'это', kind: 'Указательное' },
    diesen: { ru: 'этого / этот (Akk.)', kind: 'Указательное' },
    diesem: { ru: 'этому / этим', kind: 'Указательное' },
    andere: { ru: 'другие / другая', kind: 'Прилагательное' },
    anderen: { ru: 'других / другому', kind: 'Прилагательное' },
    jeder: { ru: 'каждый', kind: 'Местоимение' },
    jeden: { ru: 'каждый / каждого', kind: 'Местоимение' },
    alles: { ru: 'всё', kind: 'Местоимение' },
    etwas: { ru: 'что-то / немного', kind: 'Местоимение' },

    // Pronoun cases and polite forms
    mich: { ru: 'меня / себя', kind: 'Местоимение' },
    mir: { ru: 'мне', kind: 'Местоимение' },
    dich: { ru: 'тебя / себя', kind: 'Местоимение' },
    dir: { ru: 'тебе', kind: 'Местоимение' },
    uns: { ru: 'нас / нам', kind: 'Местоимение' },
    euch: { ru: 'вас / вам', kind: 'Местоимение' },
    ihnen: { ru: 'им / Вам', kind: 'Местоимение' },

    // Common adverbs and particles
    ja: { ru: 'да', kind: 'Частица' },
    nein: { ru: 'нет', kind: 'Частица' },
    bitte: { ru: 'пожалуйста', kind: 'Частица' },
    danke: { ru: 'спасибо', kind: 'Частица' },
    sehr: { ru: 'очень', kind: 'Наречие' },
    gut: { ru: 'хорошо / хороший', kind: 'Наречие / прилагательное' },
    schlecht: { ru: 'плохо / плохой', kind: 'Наречие / прилагательное' },
    so: { ru: 'так / такой', kind: 'Наречие' },
    auch: { ru: 'тоже / также', kind: 'Наречие' },
    nur: { ru: 'только', kind: 'Наречие' },
    schon: { ru: 'уже', kind: 'Наречие' },
    noch: { ru: 'ещё', kind: 'Наречие' },
    wieder: { ru: 'снова / опять', kind: 'Наречие' },
    hier: { ru: 'здесь', kind: 'Наречие' },
    dort: { ru: 'там', kind: 'Наречие' },
    da: { ru: 'там / тут', kind: 'Наречие' },
    heute: { ru: 'сегодня', kind: 'Наречие времени' },
    morgen: { ru: 'завтра / утро', kind: 'Наречие / существительное' },
    gestern: { ru: 'вчера', kind: 'Наречие времени' },
    jetzt: { ru: 'сейчас', kind: 'Наречие времени' },
    oft: { ru: 'часто', kind: 'Наречие' },
    immer: { ru: 'всегда', kind: 'Наречие' },
    manchmal: { ru: 'иногда', kind: 'Наречие' },
    nie: { ru: 'никогда', kind: 'Наречие' },
    viel: { ru: 'много', kind: 'Наречие / местоимение' },
    viele: { ru: 'многие / много', kind: 'Местоимение' },
    mehr: { ru: 'больше', kind: 'Наречие' },
    wenig: { ru: 'мало', kind: 'Наречие' },
    bisschen: { ru: 'немного', kind: 'Наречие' },
    zweimal: { ru: 'два раза', kind: 'Наречие' },
    dreimal: { ru: 'три раза', kind: 'Наречие' },
    ins: { ru: 'в; слитно in + das', kind: 'Предлог' },
    pro: { ru: 'за / в расчёте на', kind: 'Предлог' },
    etwa: { ru: 'примерно / около', kind: 'Наречие' },
    kurz: { ru: 'коротко / ненадолго', kind: 'Наречие / прилагательное' },
    zusammen: { ru: 'вместе', kind: 'Наречие' },

    // Common adjectives and nouns that recur across lessons
    groß: { ru: 'большой', kind: 'Прилагательное' },
    klein: { ru: 'маленький', kind: 'Прилагательное' },
    alt: { ru: 'старый', kind: 'Прилагательное' },
    neu: { ru: 'новый', kind: 'Прилагательное' },
    schön: { ru: 'красивый / хороший', kind: 'Прилагательное' },
    wichtig: { ru: 'важный', kind: 'Прилагательное' },
    richtig: { ru: 'правильный', kind: 'Прилагательное' },
    falsch: { ru: 'неправильный', kind: 'Прилагательное' },
    lecker: { ru: 'вкусный', kind: 'Прилагательное' },
    teuer: { ru: 'дорогой', kind: 'Прилагательное' },
    billig: { ru: 'дешёвый', kind: 'Прилагательное' },
    krank: { ru: 'больной', kind: 'Прилагательное' },
    fertig: { ru: 'готовый / законченный', kind: 'Прилагательное' },
    reich: { ru: 'богатый', kind: 'Прилагательное' },
    arm: { ru: 'бедный', kind: 'Прилагательное' },
    glücklich: { ru: 'счастливый', kind: 'Прилагательное' },
    einfach: { ru: 'простой / просто', kind: 'Прилагательное / наречие' },
    schwer: { ru: 'тяжёлый / сложный', kind: 'Прилагательное' },
    möglich: { ru: 'возможный', kind: 'Прилагательное' },
    pünktlich: { ru: 'пунктуальный / вовремя', kind: 'Прилагательное / наречие' },
    deutsch: { ru: 'немецкий / по-немецки', kind: 'Слово' },
    Deutsch: { ru: 'немецкий язык / по-немецки', kind: 'Слово' },
    Spanisch: { ru: 'испанский язык / по-испански', kind: 'Слово' },
    Abend: { ru: 'вечер', kind: 'Существительное' },
    Tag: { ru: 'день', kind: 'Существительное' },
    Nacht: { ru: 'ночь', kind: 'Существительное' },
    Woche: { ru: 'неделя', kind: 'Существительное' },
    Wochenende: { ru: 'выходные', kind: 'Существительное' },
    Monat: { ru: 'месяц', kind: 'Существительное' },
    Jahr: { ru: 'год', kind: 'Существительное' },
    Projekt: { ru: 'проект', kind: 'Существительное' },
    Instrument: { ru: 'инструмент', kind: 'Существительное' },
    Kino: { ru: 'кино / кинотеатр', kind: 'Существительное' },
    Kaffee: { ru: 'кофе', kind: 'Существительное' },
    Lust: { ru: 'желание / охота', kind: 'Существительное' },
    Pizza: { ru: 'пицца', kind: 'Существительное' },
    Tisch: { ru: 'стол', kind: 'Существительное' },
    Spaß: { ru: 'удовольствие / веселье', kind: 'Существительное' },
    Text: { ru: 'текст', kind: 'Существительное' },
    Faden: { ru: 'нить / ход мысли', kind: 'Существительное' },
    Aussagen: { ru: 'высказывания / утверждения', kind: 'Существительное' },
    Hauptthese: { ru: 'главный тезис', kind: 'Существительное' },
    Zeilen: { ru: 'строки', kind: 'Существительное' },
    Kontext: { ru: 'контекст', kind: 'Существительное' },
    Argument: { ru: 'аргумент', kind: 'Существительное' },
    Schlussfolgerung: { ru: 'вывод / заключение', kind: 'Существительное' },
    Struktur: { ru: 'структура', kind: 'Существительное' },
    Autor: { ru: 'автор', kind: 'Существительное' },
    Einwand: { ru: 'возражение', kind: 'Существительное' },
    Kernaussage: { ru: 'ключевая мысль', kind: 'Существительное' },
    Haltung: { ru: 'позиция / отношение', kind: 'Существительное' },
    Widersprüche: { ru: 'противоречия', kind: 'Существительное' },
    Standpunkt: { ru: 'точка зрения / позиция', kind: 'Существительное' },
    Textbelege: { ru: 'текстовые доказательства', kind: 'Существительное' },
    Fazit: { ru: 'итог / вывод', kind: 'Существительное' },
    Hypothese: { ru: 'гипотеза', kind: 'Существительное' },
    Relevanz: { ru: 'релевантность / значимость', kind: 'Существительное' },
    Querverweise: { ru: 'перекрёстные ссылки', kind: 'Существительное' },
    Textzusammenhang: { ru: 'связность текста / контекст', kind: 'Существительное' },
    Nuancen: { ru: 'нюансы', kind: 'Существительное' },
    Synthese: { ru: 'синтез / обобщение', kind: 'Существительное' },
    Stilmittel: { ru: 'стилистическое средство', kind: 'Существительное' },
    roten: { ru: 'красную / красный (склонённая форма)', kind: 'Прилагательное' },
    Implizite: { ru: 'скрытые / подразумеваемые', kind: 'Прилагательное' },
    kritische: { ru: 'критическая / критические', kind: 'Прилагательное' },
    Subtile: { ru: 'тонкие / едва уловимые', kind: 'Прилагательное' },
    zusammenfassen: { ru: 'резюмировать / кратко изложить', kind: 'Глагол' },
    verfolgen: { ru: 'следить / отслеживать', kind: 'Глагол' },
    erschließen: { ru: 'извлекать смысл / делать вывод', kind: 'Глагол' },
    identifizieren: { ru: 'идентифицировать / определить', kind: 'Глагол' },
    berücksichtigen: { ru: 'учитывать', kind: 'Глагол' },
    entkräften: { ru: 'опровергать / ослаблять аргумент', kind: 'Глагол' },
    ziehen: { ru: 'тянуть; делать вывод', kind: 'Глагол' },
    analysieren: { ru: 'анализировать', kind: 'Глагол' },
    zitieren: { ru: 'цитировать', kind: 'Глагол' },
    eingehen: { ru: 'реагировать / подробно рассматривать', kind: 'Глагол' },
    herausarbeiten: { ru: 'выделять / прорабатывать', kind: 'Глагол' },
    einnehmen: { ru: 'занимать позицию / принимать', kind: 'Глагол' },
    aufzeigen: { ru: 'указывать / показывать', kind: 'Глагол' },
    vertreten: { ru: 'представлять / отстаивать', kind: 'Глагол' },
    anführen: { ru: 'приводить / указывать', kind: 'Глагол' },
    formulieren: { ru: 'формулировать', kind: 'Глагол' },
    aufstellen: { ru: 'выдвигать / устанавливать', kind: 'Глагол' },
    begründen: { ru: 'обосновывать', kind: 'Глагол' },
    herstellen: { ru: 'устанавливать / создавать', kind: 'Глагол' },
    verstehen: { ru: 'понимать', kind: 'Глагол' },
    erkennen: { ru: 'распознавать / узнавать', kind: 'Глагол' },
    erstellen: { ru: 'создавать / составлять', kind: 'Глагол' },
    Regierung: { ru: 'правительство', kind: 'Существительное' },
    Maßnahmen: { ru: 'меры / мероприятия', kind: 'Существительное' },
    Mindestlohn: { ru: 'минимальная зарплата', kind: 'Существительное' },
    Fachkräftemangel: { ru: 'дефицит квалифицированных кадров', kind: 'Существительное' },
    Problem: { ru: 'проблема', kind: 'Существительное' },
    Konsum: { ru: 'потребление', kind: 'Существительное' },
    Vorweihnachtszeit: { ru: 'предрождественский период', kind: 'Существительное' },
    Maßnahmenpaket: { ru: 'пакет мер', kind: 'Существительное' },
    Inflation: { ru: 'инфляция', kind: 'Существительное' },
    Nachfrage: { ru: 'спрос', kind: 'Существительное' },
    Angebot: { ru: 'предложение', kind: 'Существительное' },
    Ungleichheit: { ru: 'неравенство', kind: 'Существительное' },
    Digitalisierung: { ru: 'цифровизация', kind: 'Существительное' },
    Konjunktur: { ru: 'экономическая конъюнктура', kind: 'Существительное' },
    Aufschwung: { ru: 'подъём / рост', kind: 'Существительное' },
    Defizit: { ru: 'дефицит', kind: 'Существительное' },
    Migranten: { ru: 'мигранты', kind: 'Существительное' },
    Bildung: { ru: 'образование', kind: 'Существительное' },
    Arbeitswelt: { ru: 'мир труда / рабочая сфера', kind: 'Существительное' },
    Bruttoinlandsprodukt: { ru: 'валовой внутренний продукт', kind: 'Существительное' },
    Tiefstand: { ru: 'низшая точка / минимум', kind: 'Существительное' },
    Nachteile: { ru: 'недостатки / минусы', kind: 'Существительное' },
    Prozent: { ru: 'процент', kind: 'Существительное' },
    Sicherungsnetz: { ru: 'социальная защита / страховочная сеть', kind: 'Существительное' },
    Steuern: { ru: 'налоги', kind: 'Существительное' },
    Leistungen: { ru: 'услуги / выплаты / достижения', kind: 'Существительное' },
    Schere: { ru: 'разрыв / ножницы', kind: 'Существительное' },
    großes: { ru: 'большая / большое (склонённая форма)', kind: 'Прилагательное' },
    soziale: { ru: 'социальная / социальные', kind: 'Прилагательное' },
    öffentlichen: { ru: 'общественные / публичные', kind: 'Прилагательное' },
    gestiegen: { ru: 'вырос / выросший', kind: 'Форма глагола' },
    gesunken: { ru: 'снизился / снизившийся', kind: 'Форма глагола' },
    verbessert: { ru: 'улучшен / улучшился', kind: 'Форма глагола' },
    ergriffen: { ru: 'приняты / предприняты', kind: 'Форма глагола' },
    erhöht: { ru: 'повышен / повышенный', kind: 'Форма глагола' },
    verändert: { ru: 'изменяет / изменённый', kind: 'Форма глагола' },
    schützt: { ru: 'защищает', kind: 'Форма глагола' },
    finanzieren: { ru: 'финансировать', kind: 'Глагол' },
    steigt: { ru: 'растёт / повышается', kind: 'Форма глагола' },

    // Numbers
    null: { ru: 'ноль', kind: 'Числительное' },
    eins: { ru: 'один', kind: 'Числительное' },
    zwei: { ru: 'два', kind: 'Числительное' },
    drei: { ru: 'три', kind: 'Числительное' },
    vier: { ru: 'четыре', kind: 'Числительное' },
    fünf: { ru: 'пять', kind: 'Числительное' },
    sechs: { ru: 'шесть', kind: 'Числительное' },
    sieben: { ru: 'семь', kind: 'Числительное' },
    acht: { ru: 'восемь', kind: 'Числительное' },
    neun: { ru: 'девять', kind: 'Числительное' },
    zehn: { ru: 'десять', kind: 'Числительное' },
    elf: { ru: 'одиннадцать', kind: 'Числительное' },
    zwölf: { ru: 'двенадцать', kind: 'Числительное' }
  };

  const COMMON_VERB_FORMS = [
    ['haben', 'иметь / у кого-то есть', 'Infinitiv'],
    ['habe', 'имею / у меня есть', 'ich habe'],
    ['hast', 'имеешь / у тебя есть', 'du hast'],
    ['hat', 'имеет / у него есть', 'er/sie/es hat'],
    ['hatte', 'имел / было', 'Präteritum'],
    ['hatten', 'имели / было', 'Präteritum Plural'],
    ['war', 'был / была / было', 'sein: Präteritum'],
    ['waren', 'были', 'sein: Präteritum Plural'],
    ['wäre', 'был бы / была бы', 'sein: Konjunktiv II'],
    ['wären', 'были бы', 'sein: Konjunktiv II Plural'],
    ['werden', 'становиться / вспомогательный глагол', 'Infinitiv'],
    ['werde', 'становлюсь / буду', 'ich werde'],
    ['wirst', 'становишься / будешь', 'du wirst'],
    ['wird', 'становится / будет', 'er/sie/es wird'],
    ['wurde', 'стал / был сделан', 'werden: Präteritum'],
    ['wurden', 'стали / были сделаны', 'werden: Präteritum Plural'],
    ['gehen', 'идти', 'Infinitiv'],
    ['gehe', 'иду', 'ich gehe'],
    ['gehst', 'идёшь', 'du gehst'],
    ['geht', 'идёт / идёте', 'er/sie/es geht · ihr geht'],
    ['ging', 'шёл / пошёл', 'gehen: Präteritum'],
    ['machen', 'делать', 'Infinitiv'],
    ['mache', 'делаю', 'ich mache'],
    ['machst', 'делаешь', 'du machst'],
    ['macht', 'делает / делаете', 'er/sie/es macht · ihr macht'],
    ['gemacht', 'сделанный / сделал', 'Partizip II'],
    ['tun', 'делать', 'Infinitiv'],
    ['tue', 'делаю', 'ich tue'],
    ['tust', 'делаешь', 'du tust'],
    ['tut', 'делает / болит', 'er/sie/es tut'],
    ['kommen', 'приходить / приезжать', 'Infinitiv'],
    ['komme', 'прихожу', 'ich komme'],
    ['kommst', 'приходишь', 'du kommst'],
    ['kommt', 'приходит / придёт', 'er/sie/es kommt'],
    ['kam', 'пришёл / пришла', 'kommen: Präteritum'],
    ['sagen', 'сказать / говорить', 'Infinitiv'],
    ['sage', 'говорю / скажу', 'ich sage'],
    ['sagst', 'говоришь', 'du sagst'],
    ['sagt', 'говорит', 'er/sie/es sagt'],
    ['wissen', 'знать', 'Infinitiv'],
    ['weiß', 'знаю / знает', 'ich weiß · er/sie/es weiß'],
    ['weißt', 'знаешь', 'du weißt'],
    ['wusste', 'знал', 'wissen: Präteritum'],
    ['finden', 'находить / считать', 'Infinitiv'],
    ['finde', 'нахожу / считаю', 'ich finde'],
    ['findest', 'находишь / считаешь', 'du findest'],
    ['findet', 'находит / считает', 'er/sie/es findet'],
    ['stehen', 'стоять', 'Infinitiv'],
    ['stehe', 'стою', 'ich stehe'],
    ['stehst', 'стоишь', 'du stehst'],
    ['steht', 'стоит', 'er/sie/es steht'],
    ['wohnen', 'жить / проживать', 'Infinitiv'],
    ['wohne', 'живу', 'ich wohne'],
    ['wohnst', 'живёшь', 'du wohnst'],
    ['wohnt', 'живёт', 'er/sie/es wohnt'],
    ['arbeiten', 'работать', 'Infinitiv'],
    ['arbeite', 'работаю', 'ich arbeite'],
    ['arbeitest', 'работаешь', 'du arbeitest'],
    ['arbeitet', 'работает', 'er/sie/es arbeitet'],
    ['warten', 'ждать', 'Infinitiv'],
    ['warte', 'жду', 'ich warte'],
    ['wartest', 'ждёшь', 'du wartest'],
    ['wartet', 'ждёт', 'er/sie/es wartet'],
    ['sehen', 'видеть / смотреть', 'Infinitiv'],
    ['sehe', 'вижу / смотрю', 'ich sehe'],
    ['siehst', 'видишь', 'du siehst'],
    ['sieht', 'видит', 'er/sie/es sieht'],
    ['helfen', 'помогать', 'Infinitiv'],
    ['helfe', 'помогаю', 'ich helfe'],
    ['hilfst', 'помогаешь', 'du hilfst'],
    ['hilft', 'помогает', 'er/sie/es hilft'],
    ['nehmen', 'брать / принимать', 'Infinitiv'],
    ['nehme', 'беру / принимаю', 'ich nehme'],
    ['nimmst', 'берёшь / принимаешь', 'du nimmst'],
    ['nimmt', 'берёт / принимает', 'er/sie/es nimmt'],
    ['geben', 'давать', 'Infinitiv'],
    ['gebe', 'даю', 'ich gebe'],
    ['gibst', 'даёшь', 'du gibst'],
    ['gibt', 'даёт / есть', 'er/sie/es gibt'],
    ['lesen', 'читать', 'Infinitiv'],
    ['lese', 'читаю', 'ich lese'],
    ['liest', 'читаешь / читает', 'du liest · er/sie/es liest'],
    ['lest', 'читаете', 'ihr lest'],
    ['müssen', 'быть должным / нужно', 'Infinitiv'],
    ['muss', 'должен / должна / нужно', 'ich muss · er/sie/es muss'],
    ['musst', 'должен / должна', 'du musst'],
    ['müssen', 'должны', 'wir/Sie/sie müssen'],
    ['können', 'мочь / уметь', 'Infinitiv'],
    ['kann', 'могу / может', 'ich kann · er/sie/es kann'],
    ['kannst', 'можешь', 'du kannst'],
    ['wollen', 'хотеть', 'Infinitiv'],
    ['will', 'хочу / хочет', 'ich will · er/sie/es will'],
    ['willst', 'хочешь', 'du willst'],
    ['möchten', 'хотел бы / хотели бы', 'Konjunktiv II'],
    ['möchte', 'хотел бы / хотела бы', 'ich möchte · er/sie/es möchte'],
    ['möchtest', 'хотел бы ты', 'du möchtest'],
    ['hören', 'слушать / слышать', 'Infinitiv'],
    ['höre', 'слушаю / слышу', 'ich höre'],
    ['hörst', 'слушаешь / слышишь', 'du hörst'],
    ['hört', 'слушает / слышит', 'er/sie/es hört'],
    ['reisen', 'путешествовать', 'Infinitiv'],
    ['reise', 'путешествую', 'ich reise'],
    ['reist', 'путешествует / путешествуешь', 'du reist · er/sie/es reist'],
    ['rauchen', 'курить', 'Infinitiv'],
    ['rauche', 'курю', 'ich rauche'],
    ['rauchst', 'куришь', 'du rauchst'],
    ['raucht', 'курит', 'er/sie/es raucht']
  ];

  const COURSE_WORDS_RAW = `
ab|от / с / начиная с|Предлог
abgebaut|сокращён / уменьшен|Форма глагола
abgeschlossen|завершён / законченный|Форма глагола
abwechslungsreiche|разнообразная / насыщенная|Прилагательное
abzunehmen|похудеть / уменьшить|Инфинитив с zu
aktuellen|текущих / актуальных|Прилагательное
alle|все|Местоимение
aller|всех / всякого|Местоимение
als|как / чем / когда|Союз
ältere|старшая / пожилая|Прилагательное
Analyse|анализ|Существительное
anderer|другой / другого|Местоимение
andererseits|с другой стороны|Наречие
anderes|другое|Местоимение
anders|иначе / по-другому|Наречие
angefangen|начал / начатый|Форма глагола
angekommen|прибыл / приехал|Форма глагола
angekommene|прибывшая / приехавшая|Причастие
angestellt|трудоустроен / нанят|Форма глагола
ankommt|зависит / прибывает|Форма глагола
Anna|Анна|Имя
ans|к / на; слитно an + das|Предлог
Ansatz|подход / метод|Существительное
Ansicht|мнение / взгляд|Существительное
Anstatt|вместо того чтобы|Союз
antwortet|отвечает|Форма глагола
Arbeit|работа|Существительное
arbeitete|работал / работала|Форма глагола
Arguments|аргумента|Форма Genitiv
Arzt|врач|Существительное
Ärztin|врач-женщина|Существительное
Aspekt|аспект|Существительное
Aufgabe|задача / задание|Существительное
Aufgaben|задачи / задания|Существительное
aufgebaut|построен / создан|Форма глагола
Aufgeben|сдача / отказ продолжать|Существительное
aufmachen|открывать|Глагол
aufstehen|вставать|Глагол
August|август|Существительное
ausgewählt|выбран / отобран|Форма глагола
ausgewogenen|сбалансированного / взвешенного|Прилагательное
auszugehen|исходить / предполагать|Инфинитив с zu
Auto|машина / автомобиль|Существительное
Automaten|автоматы / терминалы|Существительное
bald|скоро|Наречие
basiert|основан / основывается|Форма глагола|basieren auf + Dativ — основываться на
Bäume|деревья|Форма мн. числа
befindet|находится|Форма глагола
Befunde|данные / результаты исследования|Существительное
begeistert|воодушевлён / восхищён|Прилагательное
beginne|начинаю|Форма глагола
beginnen|начинать|Глагол
beginnt|начинает / начинается|Форма глагола
bei|у / при / около|Предлог
Beispiel|пример|Существительное
Beitrag|вклад / статья|Существительное
bekannter|более известный|Прилагательное
Belege|доказательства / подтверждения|Существительное
bellt|лает|Форма глагола
Bereich|область / сфера|Существительное
Bericht|отчёт / доклад|Существительное
Berichts|отчёта / доклада|Форма Genitiv
Berlin|Берлин|Название
Berücksichtigung|учёт / принятие во внимание|Существительное
Berufserfahrung|опыт работы|Существительное
beschlossen|решил / постановил|Форма глагола
besetzen|занимать / закрывать вакансию|Глагол
besser|лучше|Наречие / прилагательное
bessere|лучшая / лучшие|Прилагательное
bestätigt|подтверждает / подтверждён|Форма глагола
bestellt|заказан / заказал|Форма глагола
besten|лучшие / лучшим образом|Прилагательное
besuchen|посещать / навещать|Глагол
betrachtet|рассматривает / рассмотренный|Форма глагола
beträgt|составляет|Форма глагола
beworben|подал заявку / претендовал|Форма глагола
bezahlte|оплаченная / оплаченный|Причастие
Bezug|отношение / связь|Существительное
Biegen|поворачивать|Глагол
Bier|пиво|Существительное
bieten|предлагать|Глагол
Bild|картина / изображение|Существительное
Billigeres|что-то более дешёвое|Существительное
billigsten|самый дешёвый / дешевле всего|Прилагательное
bis|до / пока|Предлог / союз
Blau|синий цвет|Существительное
Bleib|оставайся|Императив
bleibe|остаюсь|Форма глагола
bleiben|оставаться|Глагол
bleibst|остаёшься|Форма глагола
blühen|цвести|Глагол
Blumen|цветы|Существительное
brauche|нуждаюсь / мне нужно|Форма глагола
brauchen|нуждаться / требоваться|Глагол
braucht|нуждается / нужно|Форма глагола
Brief|письмо|Существительное
Brot|хлеб|Существительное
Buch|книга|Существительное
Bücher|книги|Форма мн. числа
CO|CO₂ / часть формулы углекислого газа|Сокращение
Dach|крыша|Существительное
Dank|спасибо / благодарность|Существительное
darauf|на это / об этом|Наречие
darf|можно / имеет право|Форма глагола
Daten|данные|Существительное
Datum|дата|Существительное
dauert|длится / занимает время|Форма глагола
dauerte|длился / занимал время|Форма глагола
davon|от этого / об этом / из этого|Наречие
dazu|к этому / для этого / вдобавок|Наречие
denke|думаю|Форма глагола
denkst|думаешь|Форма глагола|du denkst; denken an + Akk. — думать о
denkt|думает|Форма глагола|er/sie/es denkt; denken an + Akk. — думать о
Denken|мышление|Существительное
deshalb|поэтому|Наречие
desto|тем; часть конструкции je ... desto|Союз
deuten|указывать / толковать|Глагол
deutsches|немецкое|Прилагательное
Deutschland|Германия|Название
dicht|плотный / густой / герметичный|Прилагательное
Diskussion|дискуссия|Существительное
drückt|выражает / нажимает|Форма глагола
dunkel|тёмный|Прилагательное
dunkelgrau|тёмно-серый|Прилагательное
durch|через / посредством|Предлог
durchaus|вполне / безусловно|Наречие
durchzuhalten|выдержать / продержаться|Инфинитив с zu
dürfte|вероятно / мог бы|Форма глагола
Dürren|засухи|Существительное
E|буква E / часть E-Mail|Буква
Ecke|угол|Существительное
eigentlichen|собственный / настоящий|Прилагательное
einer|одной / одному / некой|Артикль / местоимение
Einerseits|с одной стороны|Наречие
eingeladen|приглашён|Форма глагола
Einzelkind|единственный ребёнок|Существительное
Eis|мороженое / лёд|Существительное
empfiehlt|рекомендует|Форма глагола
empirischen|эмпирических|Прилагательное
Energien|энергии|Существительное
Englisch|английский язык|Существительное
Entschuldigung|извините / извинение|Существительное
Entweder|либо / или|Союз
Erde|земля / Земля|Существительное
erfahrenen|опытного|Прилагательное
Erfolg|успех|Существительное
ergab|дал / показал|Форма глагола
Ergebnis|результат|Существительное
Ergebnisse|результаты|Существительное
erholen|отдыхать / восстанавливаться|Глагол
Erlauben|позвольте|Глагол
erläutert|объясняет / поясняет|Форма глагола
Erneuerbare|возобновляемые|Прилагательное
erschöpft|измученный / исчерпанный|Прилагательное
ersten|первый / первые|Числительное
erzählt|рассказывает|Форма глагола|er/sie/es erzählt; erzählen von + Dativ — рассказывать о
erteilt|выдан / предоставлен|Форма глагола
erwärmt|нагревается / согревает|Форма глагола
esse|ем|Форма глагола
Essen|еда|Существительное
est|окончание формы du в Konjunktiv II|Грамматическая часть
Euro|евро|Существительное
fahre|еду|Форма глагола
fahren|ехать / ездить|Глагол
fahrend|едущий|Причастие
Fahrrad|велосипед|Существительное
fährt|едет / ходит транспорт|Форма глагола
Farben|цвета|Существительное
FCKW|фреоны / хлорфторуглероды|Сокращение
Fenster|окно|Существительное
fern|далеко / часть выражения fernsehen|Наречие
Film|фильм|Существительное
finanzierte|финансировал / финансируемый|Форма глагола
Firma|фирма / компания|Существительное
Flagge|флаг|Существительное
fleißig|прилежный / усердный|Прилагательное
fliegen|летать|Глагол
Folgenden|следующем / последующем|Прилагательное
folgendes|следующее|Прилагательное
folgt|следует / вытекает|Форма глагола
fördert|способствует / поддерживает|Форма глагола
Foto|фото|Существительное
Fotos|фотографии|Существительное
frage|спрашиваю|Форма глагола
fragen|спрашивать|Глагол
Fragestellung|постановка вопроса / исследовательский вопрос|Существительное
Frau|женщина / госпожа|Существительное
frei|свободный|Прилагательное
freue|радуюсь|Форма глагола
Freunde|друзья|Существительное
Freunden|друзьям / с друзьями|Форма Dativ
freut|радует / приятно|Форма глагола
froh|рад / довольный|Прилагательное
früh|рано / ранний|Наречие / прилагательное
früher|раньше / более ранний|Наречие / прилагательное
früheren|прежних / более ранних|Прилагательное
fühle|чувствую|Форма глагола
führt|ведёт / приводит|Форма глагола
gab|дал / было / имелось|Форма глагола
Ganzen|целом|Существительное
Garten|сад|Существительное
gearbeitet|работал / отработанный|Форма глагола
gebacken|испечён / пёк|Форма глагола
gebaut|построен / построил|Форма глагола
gebucht|забронирован / заказан|Форма глагола
Gedicht|стихотворение|Существительное
gefällt|нравится|Форма глагола
geflogen|летал / прилетел|Форма глагола
gefragt|спрошен / спросил|Форма глагола
gefunden|найден / нашёл|Форма глагола
gegen|против / около|Предлог
gegessen|съеден / ел|Форма глагола
Geh|иди|Императив
gehandelt|торговали / рассматривалось|Форма глагола
geholfen|помог / помогли|Форма глагола
gekaufte|купленный|Причастие
gelaufen|шёл / прошёл / бегал|Форма глагола
Geld|деньги|Существительное
gelegen|расположен / лежал|Форма глагола
gelehrt|преподавал / научил|Форма глагола
gelesen|прочитан / читал|Форма глагола
geliefert|доставлен / поставлен|Форма глагола
gelöst|решён|Форма глагола
geöffnet|открыт|Форма глагола
geplant|запланирован|Форма глагола
gern|охотно / с удовольствием|Наречие
gesagt|сказал / сказано|Форма глагола
geschädigt|повреждён / нанесён ущерб|Форма глагола
geschafft|смог / справился|Форма глагола
geschlossen|закрыт|Форма глагола
geschrieben|написан / писал|Форма глагола
geschriebene|написанное|Причастие
Geschwister|братья и сёстры|Существительное
geschwommen|плавал / поплавал|Форма глагола
gesehen|увиден / видел|Форма глагола
Gesetze|законы|Существительное
gesprochen|говорил / сказанный|Форма глагола
getroffen|встретил / принято|Форма глагола
getrunken|выпил / пил|Форма глагола
gewesen|был / была / было|Форма глагола
gewusst|знал|Форма глагола
gingen|шли / пошли|Форма глагола
Gitarre|гитара|Существительное
Glas|стекло / стакан|Существительное
glaube|думаю / верю|Форма глагола
Gleichheit|равенство|Существительное
globale|глобальная / глобальные|Прилагательное
Goethestraße|улица Гёте|Название
Grau|серый цвет|Существительное
Großen|большом|Прилагательное
Grundsatz|принцип|Существительное
günstig|выгодный / недорогой|Прилагательное
Gute|хорошее / доброго|Прилагательное
Guten|добрый / хорошего|Прилагательное
guter|хороший / хорошего|Прилагательное
hab|имею / есть; разговорно habe|Форма глагола
half|помогал / помог|Форма глагола
Hamburg|Гамбург|Название
handelt|речь идёт / торгует|Форма глагола
hart|тяжёлый / жёсткий|Прилагательное
hätte|имел бы / было бы|Форма глагола
Hauptargument|главный аргумент|Существительное
Haus|дом|Существительное
Hause|дома; в выражении zu Hause|Существительное
Häuser|дома|Форма мн. числа
Haushaltsdefizit|бюджетный дефицит|Существительное
Hausnummer|номер дома|Существительное
heißt|называется / значит|Форма глагола
Heizung|отопление / батарея|Существительное
hell|светлый / яркий|Прилагательное
Herausforderung|вызов / сложная задача|Существительное
Hilfe|помощь|Существительное
Himmel|небо|Существительное
hinaus|наружу / вовне|Наречие
hingewiesen|указано / обращено внимание|Форма глагола
hinter|за / позади|Предлог
Hinzu|к тому же / добавляется|Наречие
hohes|высокое|Прилагательное
Hund|собака|Существительное
ihm|ему / ему самому|Местоимение
ihn|его / него|Местоимение
II|два / второй; римская цифра II|Числительное
informiert|информированный / сообщил|Форма глагола
Ingenieur|инженер|Существительное
interessant|интересный|Прилагательное
Investitionen|инвестиции|Существительное
Italien|Италия|Название
Jacke|куртка|Существительное
Jahre|годы|Существительное
Jahreszeit|время года|Существительное
Je|чем; часть конструкции je ... desto|Союз
jedoch|однако|Наречие
Job|работа / должность|Существительное
jung|молодой|Прилагательное
kalt|холодный|Прилагательное
käm|пришёл бы / приехал бы|Форма глагола
Karte|карта / банковская карта|Существительное
Kassenbon|чек|Существительное
Katze|кошка|Существительное
kaufe|покупаю|Форма глагола
kaufen|покупать|Глагол
kaufte|купил / покупал|Форма глагола
kenne|знаю / знаком|Форма глагола
Kind|ребёнок|Существительное
Kinder|дети|Форма мн. числа
klar|ясный / понятно|Прилагательное
Klaus|Клаус|Имя
Klavier|пианино / фортепиано|Существительное
klug|умный|Прилагательное
koche|готовлю / варю|Форма глагола
Kollege|коллега|Существительное
Komm|иди / приходи|Императив
komplexes|сложное|Прилагательное
konnte|мог / смог|Форма глагола
Könntest|мог бы ты|Форма глагола
Kopfschmerzen|головная боль|Существительное
kostet|стоит|Форма глагола
Kuchen|пирог / торт|Существительное
Kulturen|культуры|Существительное
lächelte|улыбался / улыбнулась|Форма глагола
Laden|магазин|Существительное
Ländern|странах / странам|Форма Dativ
lange|долго / длинный|Наречие / прилагательное
langsam|медленно / медленный|Наречие / прилагательное
längst|давно / уже давно|Наречие
las|читал / прочитал|Форма глагола
Lassen|давайте / позволять|Глагол
lässt|позволяет / оставляет|Форма глагола
läuft|идёт / бежит / работает|Форма глагола
lautet|звучит / гласит|Форма глагола
leer|пустой|Прилагательное
legen|класть / положить|Глагол
Lehrerin|учительница|Существительное
lehrt|учит / преподаёт|Форма глагола
lerne|учусь / учу|Форма глагола
lernen|учить / учиться|Глагол
lernst|учишь / учишься|Форма глагола
lernt|учит / учится|Форма глагола
lernte|учил / учился|Форма глагола
Leute|люди|Существительное
Lieblingsfarbe|любимый цвет|Существительное
liebsten|любимее всего / охотнее всего|Наречие
liegende|лежащая / расположенная|Причастие
liegt|лежит / находится|Форма глагола
los|начинается / вперёд / свободный|Наречие
Lösungen|решения|Существительное
Mach|сделай|Императив
mag|любит / нравится|Форма глагола
magst|любишь / нравится тебе|Форма глагола
Mai|май|Существительное
Mail|электронное письмо|Существительное
man|неопределённо-личное: кто-то / люди|Местоимение
Mann|мужчина / муж|Существительное
Medikamente|лекарства|Существительное
Meer|море|Существительное
Meere|моря|Существительное
Meeresspiegel|уровень моря|Существительное
meinem|моему / моим|Притяжательное
meinen|мой / мои / думать|Притяжательное / глагол
meines|моего|Притяжательное
Mensch|человек|Существительное
Menschen|люди / человека|Существительное
Metall|металл|Существительное
Minuten|минуты|Существительное
Montag|понедельник|Существительное
müde|усталый|Прилагательное
Müller|Мюллер|Имя
mussten|должны были|Форма глагола
Mutter|мама / мать|Существительное
Mütze|шапка|Существительное
Nachhaltiges|устойчивое / экологичное|Прилагательное
nächsten|следующий / ближайший|Прилагательное
nachzudenken|обдумать / задуматься|Инфинитив с zu
nahe|близко / близкий|Наречие / прилагательное
Natur|природа|Существительное
neben|рядом с / возле|Предлог
nett|милый / приятный|Прилагательное
neue|новая / новые|Прилагательное
neuen|новый / новых|Прилагательное
neuer|новый / более новый|Прилагательное
nichts|ничего|Местоимение
nötig|нужный / необходимый|Прилагательное
notwendig|необходимый|Прилагательное
nun|теперь / сейчас|Наречие
ob|ли / если|Союз
öffentliche|общественная / общественные|Прилагательное
Option|вариант / опция|Существительное
Papier|бумага|Существительное
Partizip|причастие|Существительное
Party|вечеринка|Существительное
Passagiere|пассажиры|Существительное
passt|подходит / сидит по размеру|Форма глагола
per|по / через / посредством|Предлог
perfekt|идеальный / отлично|Прилагательное
Peter|Петер|Имя
Plans|плана|Форма Genitiv
Plastik|пластик|Существительное
plädiere|выступаю за / ратую|Форма глагола|ich plädiere; plädieren für — выступать за
plus|плюс|Слово
Probleme|проблемы|Существительное
Problems|проблемы / проблема в Genitiv|Форма Genitiv
Produkt|продукт / товар|Существительное
Punkt|пункт / точка|Существительное
putze|чищу|Форма глагола
Qualifikationen|квалификации / навыки|Существительное
Rat|совет|Существительное
räume|убираю / освобождаю|Форма глагола
Recht|право / правота|Существительное
rechten|правой / правый|Прилагательное
regnet|идёт дождь|Форма глагола
regnete|шёл дождь|Форма глагола
reparierte|отремонтировал / ремонтировал|Форма глагола
Restaurant|ресторан|Существительное
rot|красный|Прилагательное
ruf|позвони / зови|Императив
rufe|звоню / зову|Форма глагола
ruhe|отдыхаю|Форма глагола
ruhig|спокойный / спокойно|Прилагательное
Russisch|русский язык|Существительное
sauber|чистый|Прилагательное
Schal|шарф|Существительное
scheiterte|потерпел неудачу|Форма глагола
schicken|посылать / отправлять|Глагол
schlafen|спать|Глагол
schläft|спит|Форма глагола
schlagendes|убедительное / разительное|Прилагательное
schließen|закрывать|Глагол
schlug|ударил / предложил|Форма глагола
Schlüssel|ключ|Существительное
Schmeckt|вкусно / имеет вкус|Форма глагола
schnell|быстро / быстрый|Наречие / прилагательное
Schreiben|письмо / написание|Существительное
Schule|школа|Существительное
Schutz|защита|Существительное
Schwäche|слабость|Существительное
Schwächere|более слабые / слабые люди|Существительное
Schwarz|чёрный цвет|Существительное
sei|будь / является якобы|Форма глагола
seid|вы есть|Форма глагола
seinem|своему / его|Притяжательное
seit|с / уже с какого-то времени|Предлог
Service|обслуживание / сервис|Существительное
setze|ставлю / сажусь|Форма глагола
Shirt|рубашка / футболка|Существительное
siebzehn|семнадцать|Числительное
sitzt|сидит|Форма глагола
Smartphones|смартфоны|Существительное
sollte|должен был бы / следовало бы|Форма глагола
sollten|должны были бы / следовало бы|Форма глагола
sondern|а / но именно|Союз
Sonntag|воскресенье|Существительное
sozialen|социального / социальных|Прилагательное
Spanien|Испания|Название
sparen|экономить / беречь|Глагол
spät|поздно / поздний|Наречие / прилагательное
spazieren|гулять / прогуливаться|Глагол
spielen|играть|Глагол
spielte|играл / играла|Форма глагола
Sprache|язык / речь|Существительное
spreche|говорю|Форма глагола
sprechen|говорить|Глагол
Sprichst|говоришь|Форма глагола
spricht|говорит|Форма глагола
Staat|государство|Существительное
Stadt|город|Существительное
stand|стоял / находился|Форма глагола
Stärke|сила / сильная сторона|Существительное
Stärken|сильные стороны|Существительное
starker|сильный / сильного|Прилагательное
starkes|сильное|Прилагательное
statt|вместо / состоится|Предлог / наречие
steigen|расти / подниматься|Глагол
steigende|растущий / повышающийся|Причастие
Stelle|место / должность|Существительное
stimme|соглашаюсь / голос|Форма глагола
stimmt|верно / соответствует|Форма глагола
Studentin|студентка|Существительное
Studie|исследование|Существительное
Studien|исследования / учёба|Существительное
Stühlen|стульям / стульях|Форма Dativ
Stunde|час / урок|Существительное
Stunden|часы / уроки|Существительное
Sturm|буря / шторм|Существительное
suche|ищу|Форма глагола
sucht|ищет|Форма глагола
Systems|системы|Форма Genitiv
T|буква T / часть T-Shirt|Буква
Tabletten|таблетки|Существительное
Tage|дни|Существительное
täte|сделал бы|Форма глагола
Team|команда|Существительное
Teamarbeit|командная работа|Существительное
Technologie|технология|Существительное
teile|разделяю / делю|Форма глагола
Telefonnummer|номер телефона|Существительное
Temperaturen|температуры|Существительное
Thema|тема|Существительное
Ticket|билет|Существительное
Tierarten|виды животных|Существительное
Tochter|дочь|Существительное
Trinken|питьё / пить|Существительное
Tür|дверь|Существительное
Türen|двери|Существительное
U|буква U / часть U-Bahn|Буква
üben|тренироваться / упражняться|Глагол
über|над / о / через|Предлог
überraschend|удивительный / неожиданно|Прилагательное
Überschwemmungen|наводнения|Существительное
übersieht|упускает из виду|Форма глагола
Überzeugung|убеждение|Существительное
übte|тренировался / упражнялся|Форма глагола
Uhr|час / часы / время|Существительное
Ukraine|Украина|Название
Umkleidekabine|примерочная|Существительное
umweltschonend|экологичный / щадящий окружающую среду|Прилагательное
Umweltschutz|защита окружающей среды|Существительное
unseren|наш / нашего / нашим|Притяжательное
Unter|при / с учётом / под|Предлог
Untersuchung|исследование / обследование|Существительное
Urlaubstage|дни отпуска|Существительное
Veränderung|изменение|Существительное
verbesserte|улучшил / улучшенный|Форма глагола
vergessen|забыть / забытый|Глагол
vergessene|забытое / забытый|Причастие
Vergiss|забудь|Императив
vergisst|забывает|Форма глагола
Vergleich|сравнение|Существительное
verkaufte|продавал / проданный|Форма глагола
Versagen|провал / неудача|Существительное
verschreibt|выписывает / назначает|Форма глагола
Verspätung|опоздание / задержка|Существительное
verstehe|понимаю|Форма глагола
versteht|понимает|Форма глагола
Vielen|большое / многих|Прилагательное
viert|четверть / четвёртый|Числительное
vollständig|полностью / полный|Прилагательное
vom|от / о; слитно von + dem|Предлог
vorbei|мимо / закончено|Наречие
vorliegende|данная / рассматриваемая|Прилагательное
wache|просыпаюсь / бодрствую|Форма глагола
Wagen|автомобиль / повозка|Существительное
Wälder|леса|Существительное
Wand|стена|Существительное
warme|тёплая / тёплые|Прилагательное
wärmer|теплее|Прилагательное
warst|был / была|Форма глагола
wartenden|ожидающие / ожидающих|Причастие
Wasser|вода|Существительное
weg|прочь / далеко / weg как приставка|Наречие
weh|больно|Наречие
weiter|дальше / далее|Наречие
Weitere|дальнейшие / другие|Прилагательное
weniger|меньше|Наречие
Wetter|погода|Существительное
wichtigen|важный / важного|Прилагательное
Wiedersehen|встреча снова / прощание|Существительное
Wien|Вена|Название
Wirtschaften|ведение хозяйства / хозяйствование|Существительное
Wort|слово|Существительное
wunderschön|чудесный / прекрасный|Прилагательное
würde|бы; форма Konjunktiv II|Форма глагола
Würdest|ты бы; форма Konjunktiv II|Форма глагола
wüsste|знал бы|Форма глагола
Zähl|считай|Императив
Zahle|плачу / заплати|Форма глагола
Zahlen|числа / платить|Существительное / глагол
Zeichen|знак / признак|Существительное
Zeig|покажи|Императив
zeigt|показывает|Форма глагола
Zeit|время|Существительное
Zeitarbeit|временная занятость|Существительное
Zeitung|газета|Существительное
Zentrum|центр|Существительное
zerstört|разрушен / разрушает|Форма глагола
ziehe|тяну / надеваю / переезжаю|Форма глагола
Ziel|цель|Существительное
zubereitet|приготовлен|Форма глагола
Zug|поезд|Существительное
Züge|поезда|Существительное
Zukunft|будущее|Существительное
zukunftsweisend|перспективный / указывающий путь в будущее|Прилагательное
zunächst|сначала / прежде всего|Наречие
zurückgekommen|вернулся / вернулись|Форма глагола
zurückzukommen|вернуться / возвращаться|Инфинитив с zu
zurzeit|в настоящее время|Наречие
Zusammenarbeit|сотрудничество|Существительное
Zusammenfassend|подводя итог|Наречие
zwanzig|двадцать|Числительное
Zwar|хотя / правда|Наречие
Abschied|прощание|Существительное|der Abschied; Abschied nehmen — прощаться
Abschluss|завершение|Существительное|der Abschluss; zum Abschluss kommen — завершиться
achtes|восьмое|Числительное|порядковое от acht
achtzehn|восемнадцать|Числительное
allein|один / в одиночку|Наречие
allen|всем / всех|Местоимение|склонённая форма alle
älter|старше|Прилагательное|сравнительная степень от alt
anfängt|начинает / начинается|Форма глагола|er/sie/es fängt an (anfangen); в придаточном — anfängt
Angriff|атака / нападение|Существительное|etwas in Angriff nehmen — взяться за дело
Angst|страх|Существительное|die Angst; Angst haben vor — бояться
ankommen|прибывать|Глагол
Anmerkungen|замечания / примечания|Форма мн. числа|die Anmerkung → die Anmerkungen
Antwort|ответ|Существительное|die Antwort
aufgestanden|встал / встала|Форма глагола|Partizip II от aufstehen
aufwärmen|разогреваться / разминаться|Глагол|sich aufwärmen
Augen|глаза|Форма мн. числа|das Auge → die Augen
auswirken|сказываться / влиять|Глагол|sich auswirken auf — влиять на
Autos|машины / автомобили|Форма мн. числа|das Auto → die Autos
B|уровень языка B1/B2|Сокращение|европейская шкала уровней CEFR
Baby|младенец / малыш|Существительное|das Baby
Bahn|железная дорога / поезд|Существительное|die Bahn
Balkon|балкон|Существительное|der Balkon
Bank|банк; также скамейка|Существительное|auf die lange Bank schieben — откладывать в долгий ящик
bar|наличными|Наречие|bar bezahlen — платить наличными
bedanke|благодарю|Форма глагола|ich bedanke mich für — я благодарю за
behauptet|утверждает / утверждается|Форма глагола|behaupten — утверждать
Beim|при / во время|Предлог|слитно bei + dem
Bein|нога|Существительное|das Bein
Beinbruch|перелом ноги|Существительное|Hals- und Beinbruch! — ни пуха ни пера!
Beine|ноги|Форма мн. числа|das Bein → die Beine
bekannte|известная / знакомая|Прилагательное|склонённая форма bekannt
bekomme|получаю|Форма глагола|ich bekomme (bekommen)
bekommen|получать / получил|Глагол|Partizip II совпадает с инфинитивом
belasten|обременять / нагружать|Глагол
Berg|гора|Существительное|der Berg
Bergen|горах|Форма слова|in den Bergen — в горах (der Berg)
berichtet|сообщает / сообщил|Форма глагола|berichten über — сообщать о
Beruhige|успокойся|Форма глагола|императив: Beruhige dich! (sich beruhigen)
beschäftige|занимаюсь|Форма глагола|ich beschäftige mich mit — я занимаюсь чем-либо
besonders|особенно|Наречие
bestanden|сдал / выдержал (экзамен)|Форма глагола|Partizip II от bestehen
bestandenen|сданного / сданному|Причастие|zum bestandenen Examen — со сданным экзаменом
besteht|состоит / существует|Форма глагола|bestehen aus — состоять из
bester|лучший|Прилагательное|превосходная степень от gut
besucht|посещает / посетил|Форма глагола|besuchen; Partizip II — besucht
beteiligen|участвовать|Глагол|sich beteiligen an — принимать участие в
betonte|подчеркнул / подчеркнула|Форма глагола|Präteritum от betonen
Betracht|рассмотрение|Существительное|in Betracht ziehen — принимать во внимание
beziehe|ссылаюсь|Форма глагола|ich beziehe mich auf — я ссылаюсь на
billiger|дешевле|Прилагательное|сравнительная степень от billig
blaue|синяя / голубые|Прилагательное|склонённая форма blau
Blätter|листья|Форма мн. числа|das Blatt → die Blätter
brachte|принёс / принесла|Форма глагола|Präteritum от bringen
braun|коричневый / карий|Прилагательное
braune|коричневые / карие|Прилагательное|склонённая форма braun
brennen|гореть|Глагол
brennt|горит|Форма глагола|es brennt (brennen)
bringen|приносить|Глагол
Bruder|брат|Существительное|der Bruder
Brüder|братья|Форма мн. числа|der Bruder → die Brüder
Buches|книги|Форма Genitiv|das Buch → des Buches
Bundestagswahl|выборы в Бундестаг|Существительное|die Bundestagswahl
bunte|разноцветные / пёстрые|Прилагательное|склонённая форма bunt
ärgert|злит / сердит|Форма глагола|sich ärgern über — злиться на
später|позже / позднее|Наречие
Freund|друг|Существительное|der Freund
Deutschkurs|курс немецкого языка|Существительное|der Deutschkurs
Büro|офис / бюро|Существительное|das Büro
Bus|автобус|Существительное|der Bus
Café|кафе|Существительное|das Café
Campingplatz|кемпинг|Существительное|der Campingplatz
dachte|думал / думала|Форма глагола|Präteritum от denken
Damen|дамы|Форма мн. числа|Sehr geehrte Damen und Herren — уважаемые дамы и господа
dann|потом / затем / тогда|Наречие
daran|об этом / на этом|Местоименное наречие|denken an → daran; Übung macht den Meister
Debatte|дебаты / дискуссия|Существительное|die Debatte
deins|твоё|Притяжательное|местоимение без существительного
Demokratie|демократия|Существительное|die Demokratie
denn|же (в вопросе) / так как|Частица / союз
deutsche|немецкая / немецкие|Прилагательное|склонённая форма deutsch
deutschen|немецких / немецкой|Прилагательное|die Deutschen — немцы
diskutiert|обсуждается / обсуждали|Форма глагола|diskutieren — обсуждать
doch|же / всё-таки / ведь|Частица
Donnerstag|четверг|Существительное|der Donnerstag
Dr|доктор (сокращение Dr.)|Сокращение
dran|на очереди (разг.)|Наречие|du bist dran — твоя очередь; сокращение от daran
dreißig|тридцать|Числительное
Drück|жми / держи|Форма глагола|Drück mir die Daumen! — Пожелай мне удачи!
drücke|жму / давлю|Форма глагола|ich drücke die Daumen — держу кулачки (желаю удачи)
Druck|давление|Существительное|der Druck; unter Druck setzen — оказывать давление
drüben|там / на той стороне|Наречие|da drüben — вон там
durchgehalten|выдержал / продержался|Форма глагола|Partizip II от durchhalten
durften|могли / имели разрешение|Форма глагола|Präteritum от dürfen
Echte|настоящие / истинные|Прилагательное|склонённая форма echt
eigenen|собственного / собственной|Прилагательное|склонённая форма eigen
eigentlich|собственно / вообще-то|Наречие
Eier|яйца|Форма мн. числа|das Ei → die Eier
Einfluss|влияние|Существительное|der Einfluss
eingekauft|сделал покупки|Форма глагола|Partizip II от einkaufen
einige|некоторые / несколько|Местоимение
einmal|один раз / однажды|Наречие|noch einmal — ещё раз
eines|одного (Genitiv)|Артикль|ein в Genitiv
Eltern|родители|Существительное|die Eltern (только мн. число)
Ende|конец|Существительное|das Ende; Ende November — в конце ноября
endlich|наконец|Наречие
Engagement|активная позиция / участие|Существительное|das Engagement
Entscheidung|решение|Существительное|die Entscheidung; eine Entscheidung treffen — принять решение
erinnere|вспоминаю / помню|Форма глагола|ich erinnere mich an — я помню о
erklärte|заявил / объяснил|Форма глагола|Präteritum от erklären
erschüttert|потрясает / потрясён|Форма глагола|erschüttern — потрясать
erschwert|затрудняет / затруднён|Форма глагола|erschweren — затруднять
Erstaunen|изумление|Существительное|in Erstaunen versetzen — изумлять
Essens|еды|Форма Genitiv|das Essen → des Essens; während des Essens — во время еды
Everest|Эверест|Название|Mount Everest — высочайшая гора мира
Examen|экзамен|Существительное|das Examen
Fachkräften|квалифицированных кадрах|Форма слова|die Fachkraft → den Fachkräften
Fährst|едешь|Форма глагола|du fährst (fahren)
Fall|случай / дело|Существительное|der Fall; auf jeden Fall — в любом случае
fallen|падать|Глагол
Familie|семья|Существительное|die Familie
Familien|семьи|Форма мн. числа|die Familie → die Familien
fand|нашёл / счёл|Форма глагола|Präteritum от finden
fasse|подытоживаю / формулирую|Форма глагола|ich fasse zusammen — я подытоживаю
Februar|февраль|Существительное|der Februar
feiert|празднует|Форма глагола|er/sie/es feiert (feiern)
feste|прочные / крепкие|Прилагательное|feste Schuhe — крепкая обувь
Films|фильма|Форма Genitiv|der Film → des Films
Fische|рыбы|Форма мн. числа|der Fisch → die Fische
Fleisch|мясо|Существительное|das Fleisch
fotografiert|сфотографировал / фотографирует|Форма глагола|fotografieren
freuen|радоваться|Глагол|sich freuen auf/über — радоваться чему-либо
freundlichen|дружеским / любезным|Прилагательное|Mit freundlichen Grüßen — с уважением
frische|свежая / свежие|Прилагательное|склонённая форма frisch
frischer|свежий / более свежий|Прилагательное|склонённая форма frisch
Frisches|свежее|Прилагательное|Frisches Obst — свежие фрукты
Frohe|радостного / весёлого|Прилагательное|Frohe Weihnachten! — С Рождеством!
frohes|радостного / счастливого|Прилагательное|Frohes neues Jahr! — С Новым годом!
Frühling|весна|Существительное|der Frühling
fühlst|чувствуешь|Форма глагола|du fühlst dich (sich fühlen)
fühlt|чувствует|Форма глагола|er/sie/es fühlt sich (sich fühlen)
fünfundvierzig|сорок пять|Числительное
fünfzig|пятьдесят|Числительное
Fuß|нога / стопа|Существительное|der Fuß; zu Fuß — пешком
Fußball|футбол|Существительное|der Fußball
ganze|целая / вся|Прилагательное|склонённая форма ganz
Gästen|гостям / гостей|Форма слова|der Gast → den Gästen (Dativ)
gebracht|принёс / принесённый|Форма глагола|Partizip II от bringen
Gebrauch|использование / употребление|Существительное|der Gebrauch
Geburtstag|день рождения|Существительное|der Geburtstag
Geburtstagslied|песня на день рождения|Существительное|das Geburtstagslied
gefahren|поехал / ездил|Форма глагола|Partizip II от fahren
gefeiert|отпраздновал / отмеченный|Форма глагола|Partizip II от feiern
gegangen|пошёл / ушёл|Форма глагола|Partizip II от gehen
gegeben|дал / данный|Форма глагола|Partizip II от geben
gegenüber|напротив|Предлог
geblieben|остался|Форма глагола|Partizip II от bleiben
gekommen|пришёл / приехал|Форма глагола|Partizip II от kommen
gelacht|смеялся|Форма глагола|Partizip II от lachen
gemeldet|сообщено / сообщил|Форма глагола|Partizip II от melden
Gemüse|овощи|Существительное|das Gemüse
genau|точно / именно|Наречие
genommen|взял / взятый|Форма глагола|Partizip II от nehmen
gerade|как раз / сейчас / прямо|Наречие
geradeaus|прямо (о направлении)|Наречие
gerne|охотно / с удовольствием|Наречие
geschützt|защищён|Форма глагола|Partizip II от schützen
Geschenk|подарок|Существительное|das Geschenk
Geschenks|подарка|Форма Genitiv|das Geschenk → des Geschenks
Geschichte|история|Существительное|die Geschichte
gesetzt|поставлен / поставил|Форма глагола|Partizip II от setzen
gespielt|играл / сыгранный|Форма глагола|Partizip II от spielen
Gespräch|разговор / беседа|Существительное|das Gespräch
gestiegenen|выросшие / возросших|Причастие|Partizip II от steigen как прилагательное
gestoßen|натолкнулся / столкнулся|Форма глагола|auf Kritik stoßen — встретить критику
getreten|наступил / вступил|Форма глагола|ins Fettnäpfchen treten — попасть впросак
gewandert|ходил в поход|Форма глагола|Partizip II от wandern
geworden|стал / стала|Форма глагола|Partizip II от werden
gewonnen|выиграл / выигранный|Форма глагола|Partizip II от gewinnen
gewünschten|желаемый / запрошенный|Причастие|склонённая форма gewünscht
glaub|думаю / верю (разг.)|Форма глагола|ich glaub = ich glaube (glauben)
glauben|верить / полагать|Глагол
Glückwunsch|поздравление|Существительное|Herzlichen Glückwunsch! — Поздравляю!
gratuliere|поздравляю|Форма глагола|ich gratuliere zu (gratulieren)
Großmutter|бабушка|Существительное|die Großmutter
Grund|причина / основание|Существительное|kein Grund zur Sorge — нет повода для беспокойства
grünes|зелёное|Прилагательное|склонённая форма grün
günstige|выгодная / недорогая|Прилагательное|склонённая форма günstig
gutes|хорошего|Прилагательное|Ein gutes neues Jahr! — Хорошего нового года!
Haare|волосы|Форма мн. числа|das Haar → die Haare
halb|половина / пол-|Числительное|halb drei — половина третьего
Hals|шея / горло|Существительное|Hals- und Beinbruch! — ни пуха ни пера!
halte|держу / считаю|Форма глагола|ich halte; halten für + Akk. — считать чем-то
halten|держать|Глагол|die Ohren steif halten — не вешать нос
Hallo|привет|Приветствие
Hände|руки / кисти рук|Форма мн. числа|die Hand → die Hände
hängt|висит / зависит|Форма глагола|hängt ab von — зависит от
Hausaufgaben|домашние задания|Существительное|die Hausaufgabe → die Hausaufgaben
heftig|бурно / ожесточённо|Прилагательное / наречие
Herbst|осень|Существительное|der Herbst
Herren|господа|Форма мн. числа|der Herr → die Herren
Herrn|господина / господину|Форма слова|der Herr → Herrn (Akk./Dat./Gen.)
herzlich|сердечно / сердечный|Наречие / прилагательное
Herzlichen|сердечный (склонённая форма)|Прилагательное|Herzlichen Glückwunsch! — Поздравляю!
Hiermit|настоящим / этим|Наречие|деловой стиль: Hiermit bestätige ich…
hoch|высокий / высоко|Прилагательное
höchste|высочайший / самый высокий|Прилагательное|превосходная степень от hoch
hundert|сто|Числительное
Idee|идея|Существительное|die Idee
ihrer|её / их (склонённая форма)|Притяжательное
informieren|информировать / узнавать|Глагол|sich informieren über — узнавать о
interessanten|интересной / интересных|Прилагательное|склонённая форма interessant
interessanter|интереснее|Прилагательное|сравнительная степень от interessant
interessantes|интересное|Прилагательное|склонённая форма interessant
interessiere|интересуюсь|Форма глагола|ich interessiere mich für — я интересуюсь
Internet|интернет|Существительное|das Internet
interviewt|берёт интервью / проинтервьюировал|Форма глагола|interviewen
irre|ошибаюсь|Форма глагола|wenn ich mich nicht irre — если я не ошибаюсь (sich irren)
isst|ешь / ест|Форма глагола|du isst · er/sie/es isst (essen)
Jahren|годах / годам|Форма слова|seit zwei Jahren — уже два года (das Jahr)
Journalistin|журналистка|Существительное|die Journalistin
Jugendliche|молодёжь / подростки|Существительное|der/die Jugendliche
junge|молодая / молодые|Прилагательное|склонённая форма jung
kaltes|холодное|Прилагательное|склонённая форма kalt
kälter|холоднее|Прилагательное|сравнительная степень от kalt
Kanzlerin|канцлер (женщина)|Существительное|die Kanzlerin
Käse|сыр|Существительное|der Käse
keinen|никакого / ни одного|Отрицание|kein в Akkusativ мужского рода
kennen|знать (быть знакомым)|Глагол
Kerzen|свечи|Форма мн. числа|die Kerze → die Kerzen
Kilo|килограмм|Существительное|das Kilo
Klimaschutz|защита климата|Существительное|der Klimaschutz
kleine|маленькая / маленькие|Прилагательное|склонённая форма klein
Koalition|коалиция|Существительное|die Koalition
kochen|готовить / варить|Глагол
kocht|готовит / варит|Форма глагола|er/sie/es kocht (kochen)
Kollegen|коллеги / коллег|Форма слова|der Kollege → die Kollegen
komplexer|сложных / более сложный|Прилагательное|форма от komplex
komplizierter|сложнее|Прилагательное|сравнительная степень от kompliziert
König|король|Существительное|der König
Kontakt|контакт / связь|Существительное|der Kontakt
Konzert|концерт|Существительное|das Konzert
Kopf|голова|Существительное|der Kopf; Kopf hoch! — выше нос!
Könnten|могли бы (вежливая просьба)|Форма глагола|Konjunktiv II от können: Könnten Sie…?
Kowal|Коваль|Фамилия
Kritik|критика|Существительное|die Kritik; auf Kritik stoßen — встретить критику
kühl|прохладный / прохладно|Прилагательное
kümmere|забочусь|Форма глагола|ich kümmere mich um — я забочусь о
Kunden|клиенты / клиента|Форма слова|der Kunde → die Kunden
Küche|кухня|Существительное|die Küche
lade|приглашаю / загружаю|Форма глагола|ich lade ein (einladen) · ich lade herunter (herunterladen)
lag|лежал / составлял|Форма глагола|Präteritum от liegen
Lage|положение / ситуация|Существительное|die Lage
Land|страна; сельская местность|Существительное|das Land; auf dem Land — в деревне
landet|приземляется|Форма глагола|das Flugzeug landet (landen)
lang|длинный / долго|Прилагательное
langweilig|скучный / скучно|Прилагательное
laufe|бегаю / хожу|Форма глагола|ich laufe (laufen)
laut|громко / громкий; согласно|Наречие / предлог|laut + Dativ — согласно чему-либо
lebe|живу|Форма глагола|ich lebe (leben)
Lebens|жизни|Форма Genitiv|das Leben → des Lebens
lebt|живёт|Форма глагола|er/sie/es lebt (leben)
letzte|последний / последняя|Прилагательное
letzten|последние / прошлых|Прилагательное|in den letzten Jahren — в последние годы
Letztes|прошлый / в прошлом|Прилагательное|letztes Jahr — в прошлом году
Licht|свет|Существительное|das Licht
lieber|охотнее / лучше|Наречие|сравнительная степень от gern
Lieblingsmonat|любимый месяц|Существительное|der Lieblingsmonat
liegen|лежать / находиться|Глагол
linke|левая|Прилагательное|zwei linke Hände haben — иметь руки-крюки
links|налево / слева|Наречие
Lotto|лото / лотерея|Существительное|im Lotto gewinnen — выиграть в лотерею
Lösung|решение (задачи)|Существительное|die Lösung
Luft|воздух|Существительное|die Luft
lustige|весёлые / смешные|Прилагательное|склонённая форма lustig
mal|раз / -ка (частица)|Частица|sag mal — скажи-ка
manipuliert|манипулируют / сманипулирован|Форма глагола|manipulieren
März|март|Существительное|der März
Medien|СМИ / медиа|Существительное|die Medien (мн. число)
Medizin|медицина|Существительное|die Medizin
mehreren|нескольких / нескольким|Местоимение|склонённая форма mehrere
Meinung|мнение|Существительное|meiner Meinung nach — по моему мнению
meins|моё|Притяжательное|местоимение без существительного
Meister|мастер|Существительное|Übung macht den Meister — повторение — мать учения
melde|сообщаю / отзовусь|Форма глагола|ich melde mich — я дам о себе знать
Milch|молоко|Существительное|die Milch
Mimi|Мими|Имя|кличка кошки
Minister|министр|Существительное|der Minister
Ministerpräsident|премьер-министр (федеральной земли)|Существительное|der Ministerpräsident
Moderator|ведущий (передачи)|Существительное|der Moderator
Moment|момент / мгновение|Существительное|im Moment — сейчас
Monaten|месяцах / месяцам|Форма слова|seit drei Monaten — уже три месяца
Monats|месяца|Форма Genitiv|der Monat → des Monats
Mount|гора (англ.)|Название|Mount Everest — Эверест
Mund|рот|Существительное|der Mund
Museen|музеи|Форма мн. числа|das Museum → die Museen
Museum|музей|Существительное|das Museum
Musik|музыка|Существительное|die Musik
müsste|должен был бы|Форма глагола|Konjunktiv II от müssen
München|Мюнхен|Название|город в Германии
nächstes|следующее|Прилагательное|nächstes Jahr — в следующем году
Nächste|следующий / следующая|Прилагательное
Nachricht|новость / сообщение|Существительное|die Nachricht
Nachrichten|новости / сообщения|Форма мн. числа|die Nachricht → die Nachrichten
Näheres|подробности|Существительное|Näheres besprechen — обсудить детали
Nase|нос|Существительное|die Nase voll haben — быть сытым по горло
negativ|негативно / отрицательный|Прилагательное
Nerven|нервы|Форма мн. числа|der Nerv → die Nerven
neues|новое / нового|Прилагательное|склонённая форма neu
neunzehn|девятнадцать|Числительное
November|ноябрь|Существительное|der November
Obst|фрукты|Существительное|das Obst
öffnet|открывает|Форма глагола|er/sie/es öffnet (öffnen)
Ohren|уши|Форма мн. числа|die Ohren steif halten — не вешать нос
Oktoberfest|Октоберфест|Существительное|праздник пива в Мюнхене
online|онлайн / в интернете|Наречие
Ostern|Пасха|Существительное|das Ostern
Parlament|парламент|Существительное|das Parlament
Park|парк|Существительное|der Park
Parteien|партии|Форма мн. числа|die Partei → die Parteien
Patienten|пациенты / пациента|Форма слова|der Patient → die Patienten
Personen|люди / персоны|Форма мн. числа|die Person → die Personen
Picknick|пикник|Существительное|das Picknick
Pilot|пилот / лётчик|Существительное|der Pilot
Pilze|грибы|Форма мн. числа|der Pilz → die Pilze
Plan|план|Существительное|der Plan
Pläne|планы|Форма мн. числа|der Plan → die Pläne
Podcast|подкаст|Существительное|der Podcast
Podcasts|подкасты|Форма мн. числа|der Podcast → die Podcasts
Politikerin|политик (женщина)|Существительное|die Politikerin
Polizei|полиция|Существительное|die Polizei
prägt|формирует / определяет|Форма глагола|er/sie/es prägt (prägen)
Preise|цены|Форма мн. числа|der Preis → die Preise
prüfen|проверять|Глагол
Prüfung|экзамен|Существительное|die Prüfung
Punkte|пункты / точки|Форма мн. числа|der Punkt → die Punkte
Quellen|источники|Форма мн. числа|die Quelle → die Quellen
Rad|велосипед / колесо|Существительное|Rad fahren — кататься на велосипеде
Radio|радио|Существительное|das Radio
Rande|краю|Форма слова|am Rande + Genitiv — на краю / окраине
Rechnung|счёт|Существительное|die Rechnung
reden|говорить / разговаривать|Глагол
Reform|реформа|Существительное|die Reform
Regens|дождя|Форма Genitiv|wegen des Regens — из-за дождя
reinkommen|входить (разг.)|Глагол|= hereinkommen
Reporterin|репортёр (женщина)|Существительное|die Reporterin
Rücken|спина|Существительное|der Rücken
Rücksicht|внимание / уважение|Существительное|Rücksicht nehmen auf — считаться с
sagte|сказал / сказала|Форма глагола|Präteritum от sagen
Samstag|суббота|Существительное|der Samstag
Schalte|выключи / переключи|Форма глагола|императив: Schalte das Handy aus! (schalten)
scharf|резкий / острый|Прилагательное|scharf kritisieren — резко критиковать
schaue|смотрю|Форма глагола|ich schaue (schauen)
Schlaf|сон|Существительное|der Schlaf
Schlagzeilen|заголовки (газет)|Форма мн. числа|die Schlagzeile → die Schlagzeilen
schlechte|плохая / плохие|Прилагательное|склонённая форма schlecht
schlechten|плохого / плохой|Прилагательное|склонённая форма schlecht
schließ|закрой|Форма глагола|императив от schließen: Schließ das Fenster!
Schmidt|Шмидт|Фамилия|распространённая немецкая фамилия
schneit|идёт снег|Форма глагола|es schneit (schneien)
schnelle|быстрая / быстрый|Прилагательное|склонённая форма schnell
schöner|красивее|Прилагательное|сравнительная степень от schön
schönen|красивого / прекрасным|Прилагательное|склонённая форма schön
schönste|красивейший / самый красивый|Прилагательное|превосходная степень от schön
Schuhe|обувь / ботинки|Форма мн. числа|der Schuh → die Schuhe
Schwarzen|Чёрном|Прилагательное|am Schwarzen Meer — на Чёрном море
schwerer|тяжелее / труднее|Прилагательное|сравнительная степень от schwer
Schwester|сестра|Существительное|die Schwester
Schwierigkeiten|трудности|Форма мн. числа|die Schwierigkeit → die Schwierigkeiten
schwimmen|плавать|Глагол
seien|(якобы) являются|Форма глагола|Konjunktiv I от sein — косвенная речь
seinen|его / своего|Притяжательное|склонённая форма sein
seiner|его / своей|Притяжательное|склонённая форма sein
selben|том же самом|Местоимение|im selben Boot sitzen — быть в одной лодке
sicher|уверенный / наверняка|Прилагательное / наречие
siebzig|семьдесят|Числительное
Silvester|канун Нового года (31 декабря)|Существительное|das Silvester
singen|петь|Глагол
sitzen|сидеть|Глагол|im selben Boot sitzen — быть в одной лодке
Skandal|скандал|Существительное|der Skandal
sobald|как только|Союз
Sofa|диван|Существительное|das Sofa
Solaris|«Соларис»|Название|название фирмы в примере
Soll|должен ли|Форма глагола|Soll ich…? — Мне…? (sollen)
Sommer|лето|Существительное|der Sommer
Sonnencreme|солнцезащитный крем|Существительное|die Sonnencreme
Sonst|ещё / иначе|Наречие|Sonst noch etwas? — Что-нибудь ещё?
Sorge|забота / беспокойство|Существительное|die Sorge
spart|экономит|Форма глагола|das spart Zeit und Nerven — это экономит время и нервы
Speisekarte|меню|Существительное|die Speisekarte
spielt|играет|Форма глагола|er/sie/es spielt (spielen); eine Rolle spielen — играть роль
Spinnen|пауки|Форма мн. числа|die Spinne → die Spinnen
Sport|спорт|Существительное|der Sport; Sport treiben — заниматься спортом
Sprachkurs|языковой курс|Существительное|der Sprachkurs
Sprecher|представитель / спикер|Существительное|der Sprecher
Städte|города|Форма мн. числа|die Stadt → die Städte
stark|сильный / сильно|Прилагательное
starke|сильная / сильные|Прилагательное|склонённая форма stark
starken|сильного / сильное|Прилагательное|склонённая форма stark
Station|станция / остановка|Существительное|die Station
stattgefunden|состоялся|Форма глагола|Partizip II от stattfinden
Stau|пробка (на дороге)|Существительное|der Stau; im Stau stehen — стоять в пробке
Staus|пробки (Genitiv)|Форма Genitiv|der Stau → des Staus
steif|жёсткий / неподвижный|Прилагательное|die Ohren steif halten — держаться бодро
steige|сажусь / выхожу / пересаживаюсь|Форма глагола|ich steige ein/aus/um (ein-, aus-, umsteigen)
stellt|ставит / задаёт|Форма глагола|Fragen stellen — задавать вопросы
Steuerreform|налоговая реформа|Существительное|die Steuerreform
stolz|гордый / горд|Прилагательное|stolz auf — гордиться чем-либо
stoßen|чокаться / толкать|Глагол|anstoßen auf — чокаться за
streikt|бастует|Форма глагола|er/sie/es streikt (streiken)
Streiks|забастовки|Форма мн. числа|der Streik → die Streiks
Studenten|студенты / студента|Форма слова|der Student → die Studenten
super|супер / отлично|Разговорное
Supermarkt|супермаркет|Существительное|der Supermarkt
Talkshow|ток-шоу|Существительное|die Talkshow
Tasche|сумка|Существительное|die Tasche
Tee|чай|Существительное|der Tee
teil|часть (отделяемая приставка)|Приставка|teilnehmen an — участвовать: ich nehme teil
telefonieren|звонить / говорить по телефону|Глагол
telefoniert|звонил / разговаривал по телефону|Форма глагола|Partizip II от telefonieren
teurer|дороже|Прилагательное|сравнительная степень от teuer
Texte|тексты|Форма мн. числа|der Text → die Texte
tief|глубокий / глубоко|Прилагательное
Tiere|животные|Форма мн. числа|das Tier → die Tiere
Tipps|советы|Форма мн. числа|der Tipp → die Tipps
tolle|отличная / классные|Прилагательное|склонённая форма toll
Tomaten|помидоры|Форма мн. числа|die Tomate → die Tomaten
traditionelles|традиционное|Прилагательное|склонённая форма traditionell
tragen|носить / нести|Глагол
trägt|носит / несёт|Форма глагола|er/sie/es trägt (tragen)
träume|мечтаю|Форма глагола|ich träume; träumen von + Dativ — мечтать о
treten|ступать / вступать|Глагол|in Kraft treten — вступать в силу
trinke|пью|Форма глагола|ich trinke (trinken)
Trinkgeld|чаевые|Существительное|das Trinkgeld
Trotz|несмотря на|Предлог|trotz + Genitiv
Übung|упражнение / практика|Существительное|Übung macht den Meister — повторение — мать учения
Umwelt|окружающая среда|Существительное|die Umwelt
unser|наш|Притяжательное
Unsere|наша / наши|Притяжательное
unserer|нашей / наших|Притяжательное|склонённая форма unser
Urlaub|отпуск|Существительное|der Urlaub
Urlaubs|отпуска|Форма Genitiv|der Urlaub → des Urlaubs
Vater|отец|Существительное|der Vater
Vaters|отца|Форма Genitiv|der Vater → des Vaters
verbinden|соединять|Глагол|Ich verbinde Sie — я вас соединяю (по телефону)
verbringt|проводит (время)|Форма глагола|er/sie/es verbringt (verbringen)
verfehlen|пропустить / не заметить|Глагол|Sie können es nicht verfehlen — Вы не пройдёте мимо
vergleichen|сравнивать|Глагол
Verhandlungen|переговоры|Форма мн. числа|die Verhandlung → die Verhandlungen
Verkäuferin|продавщица|Существительное|die Verkäuferin
verlassen|покидать / оставлять|Глагол
verletzt|травмирован / ранен|Форма глагола|Partizip II от verletzen
versetzt|приводит (в состояние)|Форма глагола|in Erstaunen versetzen — изумлять
vertragen|ладить / переносить|Глагол|sich vertragen — ладить друг с другом
vertritt|представляет / отстаивает|Форма глагола|er/sie/es vertritt (vertreten)
vierzehn|четырнадцать|Числительное
vierzig|сорок|Числительное
Videos|видео (мн. число)|Форма мн. числа|das Video → die Videos
Vögel|птицы|Форма мн. числа|der Vogel → die Vögel
vollem|полным|Прилагательное|mit vollem Mund — с полным ртом
vorliegenden|данном / рассматриваемом|Причастие|im vorliegenden Text — в данном тексте
Vorschlag|предложение|Существительное|der Vorschlag
Vorstellungsgespräch|собеседование|Существительное|das Vorstellungsgespräch
wahlberechtigt|имеющий право голоса|Прилагательное
Wahlbeteiligung|явка на выборах|Существительное|die Wahlbeteiligung
Wahlen|выборы|Форма мн. числа|die Wahl → die Wahlen
wahr|правдивый / верный|Прилагательное|nicht wahr? — не так ли?
warm|тёплый / тепло|Прилагательное
Warnung|предупреждение|Существительное|die Warnung
Wasch|мой / помой|Форма глагола|императив от waschen: Wasch dir die Hände!
Weber|Вебер|Фамилия|распространённая немецкая фамилия
Weihnachten|Рождество|Существительное|das Weihnachten
Wetters|погоды|Форма Genitiv|trotz des schlechten Wetters — несмотря на плохую погоду
wichtige|важная / важные|Прилагательное|склонённая форма wichtig
wichtigste|важнейший / самый важный|Прилагательное|превосходная степень от wichtig
wichtigsten|важнейшие / самых важных|Прилагательное|превосходная степень от wichtig
Wiederholung|повторение|Существительное|die Wiederholung
wiederzusehen|увидеть снова|Инфинитив с zu|wiedersehen → dich wiederzusehen
WLAN|Wi-Fi / беспроводная сеть|Сокращение|das WLAN
wohnte|жил / жила|Форма глагола|Präteritum от wohnen
Wohnung|квартира|Существительное|die Wohnung
Woran|о чём / над чем|Вопросительное слово|Woran denkst du? — О чём ты думаешь?
worden|был / были (пассив)|Форма глагола|Partizip II от werden в пассиве Perfekt
Worte|слова|Форма мн. числа|das Wort → die Worte (связная речь)
Worum|о чём|Вопросительное слово|Worum geht es? — О чём идёт речь?
wunderbaren|чудесный / чудесного|Прилагательное|склонённая форма wunderbar
Wünsche|пожелания / желания|Форма мн. числа|der Wunsch → die Wünsche
Yoga|йога|Существительное|das Yoga
Zähne|зубы|Форма мн. числа|der Zahn → die Zähne
Zitrone|лимон|Существительное|die Zitrone
Zucker|сахар|Существительное|der Zucker
zweite|вторая / второй|Числительное|порядковое от zwei
zweiundzwanzig|двадцать два|Числительное
Mittag|полдень|Существительное|der Mittag — полдень
Mitternacht|полночь|Существительное|die Mitternacht — полночь
Arme|руки|Форма мн. числа|der Arm → die Arme
Monate|месяцы|Форма мн. числа|der Monat → die Monate
gelernt|учил / выучил|Форма глагола|Partizip II от lernen
geschlafen|спал|Форма глагола|Partizip II от schlafen
gekauft|купил|Форма глагола|Partizip II от kaufen
Tagen|дням / дней|Форма слова|Dativ Pl.: der Tag → den Tagen
geschmeckt|понравилось (на вкус)|Форма глагола|Partizip II от schmecken
Kostüme|костюмы|Форма мн. числа|das Kostüm → die Kostüme
Sorgen|заботы / тревоги|Существительное|sich Sorgen machen — беспокоиться
Treibst|занимаешься|Форма глагола|Sport treiben — заниматься спортом
verloren|проиграл / потерянный|Форма глагола|Partizip II от verlieren
Ski|лыжи|Существительное|Ski fahren — кататься на лыжах
treffen|встречать / принимать (решение)|Глагол|sich treffen — встречаться; eine Entscheidung treffen — принять решение
gestritten|поссорился|Форма глагола|Partizip II от streiten
entschuldigt|извинился|Форма глагола|sich entschuldigen — извиняться
beste|лучший|Форма слова|превосходная степень от gut
schnellsten|быстрее всех|Форма слова|am schnellsten — быстрее всего
unterzeichnet|подписан|Форма глагола|Partizip II от unterzeichnen
gedeckt|накрыт|Форма глагола|Partizip II от decken
geraucht|курил|Форма глагола|Partizip II от rauchen
bereit|готов|Прилагательное|bereit sein zu — быть готовым к
eingestellt|принят (на работу)|Форма глагола|Partizip II от einstellen
abgeholzt|вырублен|Форма глагола|Partizip II от abholzen
leisten|совершать / вносить|Глагол|einen Beitrag leisten — вносить вклад
nachhaltige|устойчивые|Форма слова|склонённая форма nachhaltig — устойчивый
Falschmeldung|фейковая новость|Существительное|die Falschmeldung — дезинформация
schlafende|спящий|Форма слова|Partizip I от schlafen
gelesene|прочитанный|Форма слова|Partizip II от lesen
ankommenden|прибывающие|Форма слова|Partizip I от ankommen
wachsendes|растущее|Форма слова|Partizip I от wachsen
gemeinte|подразумеваемый|Форма слова|Partizip II от meinen
zerstörten|разрушенные|Форма слова|Partizip II от zerstören
eröffnete|открытый|Форма слова|Partizip II от eröffnen
festgestellt|установлено|Форма глагола|Partizip II от feststellen
Rahmen|рамки|Существительное|im Rahmen — в рамках
hin|указывать (частица)|Наречие|hindeuten auf — указывать на
Verfügung|распоряжение|Существительное|zur Verfügung stehen — быть в распоряжении
Platz|место|Существительное|Platz nehmen — садиться
Rolle|роль|Существительное|eine Rolle spielen — играть роль
stellen|ставить / задавать|Глагол|eine Frage stellen — задавать вопрос
Bahnhof|вокзал|Существительное|nur Bahnhof verstehen — ничего не понимать
voll|полный|Прилагательное|die Nase voll haben — быть сытым по горло
Boot|лодка|Существительное|im selben Boot sitzen — быть в одной лодке
Elefanten|слон|Форма слова|aus einer Mücke einen Elefanten machen — делать из мухи слона
Kraft|сила|Существительное|in Kraft treten — вступать в силу
`;

  const NOUN_FORM_OVERRIDES = {
    buch: [
      { word: 'Bücher', ru: 'книги', kind: 'Форма мн. числа', detail: 'das Buch → die Bücher' }
    ],
    film: [
      { word: 'Filme', ru: 'фильмы', kind: 'Форма мн. числа', detail: 'der Film → die Filme' }
    ],
    hobby: [
      { word: 'Hobbys', ru: 'хобби', kind: 'Форма мн. числа', detail: 'das Hobby → die Hobbys' }
    ],
    baum: [
      { word: 'Bäume', ru: 'деревья', kind: 'Форма мн. числа', detail: 'der Baum → die Bäume' }
    ],
    haus: [
      { word: 'Häuser', ru: 'дома', kind: 'Форма мн. числа', detail: 'das Haus → die Häuser' }
    ],
    tag: [
      { word: 'Tage', ru: 'дни', kind: 'Форма мн. числа', detail: 'der Tag → die Tage' }
    ],
    stunde: [
      { word: 'Stunden', ru: 'часы', kind: 'Форма мн. числа', detail: 'die Stunde → die Stunden' }
    ],
    kind: [
      { word: 'Kinder', ru: 'дети', kind: 'Форма мн. числа', detail: 'das Kind → die Kinder' }
    ],
    sohn: [
      { word: 'Söhne', ru: 'сыновья', kind: 'Форма мн. числа', detail: 'der Sohn → die Söhne' }
    ],
    wort: [
      { word: 'Wörter', ru: 'слова', kind: 'Форма мн. числа', detail: 'das Wort → die Wörter' }
    ]
  };

  const VERB_FORM_OVERRIDES = {
    lesen: [
      { word: 'lese', ru: 'читаю', detail: 'ich lese' },
      { word: 'liest', ru: 'читаешь / читает', detail: 'du liest · er/sie/es liest' },
      { word: 'lest', ru: 'читаете', detail: 'ihr lest' }
    ],
    sprechen: [
      { word: 'spreche', ru: 'говорю', detail: 'ich spreche' },
      { word: 'sprichst', ru: 'говоришь', detail: 'du sprichst' },
      { word: 'spricht', ru: 'говорит', detail: 'er/sie/es spricht' },
      { word: 'sprecht', ru: 'говорите', detail: 'ihr sprecht' }
    ],
    sehen: [
      { word: 'sehe', ru: 'вижу', detail: 'ich sehe' },
      { word: 'siehst', ru: 'видишь', detail: 'du siehst' },
      { word: 'sieht', ru: 'видит', detail: 'er/sie/es sieht' },
      { word: 'seht', ru: 'видите', detail: 'ihr seht' }
    ]
  };

  let wordLexicon = null;
  let wordTipCloseTimer = null;
  let activeWordTip = null;
  let wordTipPinned = false;

  function keyOf(str) {
    const m = String(str || '').match(/[A-Za-zÄäÖöÜüßÉé]+/);
    return m ? m[0].toLowerCase() : '';
  }

  function wordsOf(str) {
    return String(str || '').match(/[A-Za-zÄäÖöÜüßÉé]+/g) || [];
  }

  /* ── Словарная форма слова из подсказки ──
     «ging», «gegangen» и «gehen» — одно слово для js/word-watch.js. Форму
     приводим, только если это прямо сказано в словаре подсказок («Partizip II
     от kaufen», «der Baum → die Bäume»), в таблицах форм урока или в LEMMAS
     (сверено с глоссариями книг и новостей: tools/test_word_watch.js).
     Не сказано — слово считается само по себе, без догадок.            */
  const LEMMAS = `
ankommen:angekommen antworten:antwortet arbeiten:arbeitete,gearbeitet backen:gebacken bauen:gebaut beginnen:beginnt bekannt:bekannter bellen:bellt
beschließen:beschlossen bestehen:besteht bestellen:bestellt bestätigen:bestätigt betrachten:betrachtet betragen:beträgt bezahlen:bezahlte
bleiben:bleibst brauchen:braucht das_Angebot:Angebot das_Auto:Auto das_Beispiel:Beispiel das_Bier:Bier das_Bild:Bild das_Blau:Blau das_Boot:Boot
das_Brot:Brot das_Bruttoinlandsprodukt:Bruttoinlandsprodukt das_Buch:Buch,Bücher das_Dach:Dach das_Datum:Datum das_Deutsch:Deutsch das_Eis:Eis
das_Ende:Ende das_Englisch:Englisch das_Ergebnis:Ergebnis,Ergebnisse das_Erstaunen:Erstaunen das_Fahrrad:Fahrrad das_Fenster:Fenster
das_Foto:Foto,Fotos das_Gedicht:Gedicht das_Geld:Geld das_Gesetz:Gesetze das_Glas:Glas das_Haus:Haus,Hause,Häuser das_Instrument:Instrument
das_Jahr:Jahr,Jahre das_Kind:Kind,Kinder das_Land:Ländern,Land das_Medikament:Medikamente das_Meer:Meer,Meere das_Metall:Metall das_Ohr:Ohren
das_Oktoberfest:Oktoberfest das_Papier:Papier das_Plastik:Plastik das_Problem:Problem,Probleme das_Projekt:Projekt das_Prozent:Prozent das_Team:Team
das_Thema:Thema das_Ticket:Ticket das_Wasser:Wasser das_Wetter:Wetter das_Wochenende:Wochenende das_Wort:Wort das_Zeichen:Zeichen das_Zentrum:Zentrum
das_Ziel:Ziel dauern:dauert,dauerte denken:denke,denkt der_Abend:Abend der_Abschied:Abschied der_Abschluss:Abschluss der_Angriff:Angriff
der_Aufschwung:Aufschwung der_August:August der_Bahnhof:Bahnhof der_Baum:Bäume der_Bereich:Bereich der_Druck:Druck der_Erfolg:Erfolg der_Euro:Euro
der_Faden:Faden der_Fall:Fall der_Film:Film der_Freund:Freunde,Freunden der_Fuß:Fuß der_Garten:Garten der_Glückwunsch:Glückwunsch der_Grund:Grund
der_Hals:Hals der_Himmel:Himmel der_Hund:Hund der_Kaffee:Kaffee der_Konsum:Konsum der_Kopf:Kopf der_Kuchen:Kuchen der_Laden:Laden der_Mann:Mann
der_Meister:Meister der_Mensch:Mensch,Menschen der_Mindestlohn:Mindestlohn der_Moment:Moment der_Monat:Monat,Monaten der_Montag:Montag der_Platz:Platz
der_Punkt:Punkt der_Rahmen:Rahmen der_Rand:Rande der_Rat:Rat der_Schlüssel:Schlüssel der_Schutz:Schutz der_Sonntag:Sonntag der_Spaß:Spaß
der_Staat:Staat der_Stau:Stau der_Sturm:Sturm der_Tag:Tag,Tage der_Tisch:Tisch der_Umweltschutz:Umweltschutz der_Vergleich:Vergleich der_Wald:Wälder
der_Zug:Zug,Züge deutsch:deutschen die_Angst:Angst die_Arbeit:Arbeit die_Aufgabe:Aufgabe,Aufgaben die_Bildung:Bildung die_Blume:Blumen die_Dame:Damen
die_Daten:Daten die_Diskussion:Diskussion die_Ecke:Ecke die_Energie:Energien die_Entschuldigung:Entschuldigung die_Erde:Erde die_Farbe:Farben
die_Firma:Firma die_Frau:Frau die_Gleichheit:Gleichheit die_Hilfe:Hilfe die_Inflation:Inflation die_Investition:Investitionen
die_Jahreszeit:Jahreszeit die_Karte:Karte die_Katze:Katze die_Kraft:Kraft die_Kritik:Kritik die_Leute:Leute die_Maßnahme:Maßnahmen die_Medien:Medien
die_Meinung:Meinung die_Minute:Minuten die_Mutter:Mutter die_Mütze:Mütze die_Nacht:Nacht die_Nase:Nase die_Natur:Natur die_Party:Party
die_Qualifikation:Qualifikationen die_Regierung:Regierung die_Rolle:Rolle die_Rücksicht:Rücksicht die_Schlussfolgerung:Schlussfolgerung
die_Schule:Schule die_Sprache:Sprache die_Stadt:Stadt die_Stelle:Stelle die_Steuer:Steuern die_Studie:Studie die_Stunde:Stunde,Stunden
die_Stärke:Stärke,Stärken die_Tochter:Tochter die_Tür:Tür die_Uhr:Uhr die_Untersuchung:Untersuchung die_Veränderung:Veränderung die_Wand:Wand
die_Woche:Woche die_Zeit:Zeit die_Zeitung:Zeitung die_Zukunft:Zukunft die_Zusammenarbeit:Zusammenarbeit die_Überzeugung:Überzeugung die_Übung:Übung
diskutieren:diskutiert drücken:drückt dürfen:darf ergreifen:ergriffen erhöhen:erhöht erinnern:erinnere erschöpfen:erschöpft erschüttern:erschüttert
erzählen:erzählt essen:gegessen fahren:fahre,fährt finden:gefunden folgen:folgt folgend:folgendes fotografieren:fotografiert fragen:gefragt
freuen:freue froh:frohes fördern:fördert fühlen:fühlt führen:führt geben:gab gehen:gingen gern:gerne glauben:glaube groß:großes gut:besser,guter,gutes
haben:hab,hätte handeln:gehandelt heißen:heißt helfen:half hoch:hohes hängen:hängt kaufen:kaufte kennen:kenne kochen:koche kosten:kostet können:konnte
landen:landet lassen:lässt laufen:gelaufen,läuft lauten:lautet lehren:lehrt lesen:gelesen,las letzte:letzten liegen:gelegen,liegt link:linke
lächeln:lächelte lösen:gelöst mögen:mag müssen:mussten neu:neue,neuen,neuer nächste:nächsten,nächstes planen:geplant recht:rechten regnen:regnet
rot:roten rufen:ruf sagen:gesagt scheitern:scheiterte schlafen:schläft schlagen:schlug schwimmen:geschwommen schützen:schützt sehen:gesehen
sein:gewesen,sei,seid sinken:gesunken sitzen:sitzt sollen:sollte,sollten sozial:soziale sparen:spart sprechen:gesprochen,spreche,spricht stark:starker
steigen:gestiegen,steigt,steigende stoßen:gestoßen suchen:sucht treffen:getroffen trinken:getrunken vergessen:vergisst verstehen:verstehe,versteht
verändern:verändert voll:vollem warm:warme,wärmer wenig:weniger werden:würde wichtig:wichtigen wissen:gewusst,wüsste zerstören:zerstört ärgern:ärgert
öffentlich:öffentlichen,öffentliche öffnen:geöffnet
`;
  const KIND_POS = {
    'Артикль': 'артикль', 'Предлог': 'предл.', 'Союз': 'союз', 'Частица': 'частица', 'Отрицание': 'частица',
    'Местоимение': 'мест.', 'Притяжательное': 'мест.', 'Указательное': 'мест.', 'Вопросительное слово': 'мест.',
    'Числительное': 'числ.', 'Название': 'геогр.', 'Имя': 'имя', 'Фамилия': 'имя'
  };
  const isUpper = w => /^[A-ZÄÖÜ]/.test(w);

  function lemmaFrom(word, info) {
    const detail = String(info.detail || ''), ru = String(info.ru || '');
    let m = /(?:^|\s)(?:от|склонённая форма) ([a-zäöüß]+)/.exec(detail) || /форма (sein)/.exec(ru)
      || /^([a-zäöüß]+): (?:Präteritum|Konjunktiv)/.exec(detail)
      || /^(?:ich|du|er|er\/sie\/es|wir|ihr) [^()—;,]+ \(([a-zäöüß]+n)\)/.exec(detail);
    if (m) return { de: m[1], a: '' };
    m = /(?:^|: )(der|die|das) ([A-ZÄÖÜ][a-zäöüß]+) → (?:der|die|das|den|des|Herrn)/.exec(detail);
    if (m) return { de: m[2], a: m[1] };
    m = /\((der|die|das) ([A-ZÄÖÜ][a-zäöüß]+)\)/.exec(detail);
    if (m) return { de: m[2], a: m[1] };
    m = /^(der|die|das) ([A-ZÄÖÜ][A-Za-zäöüß]+)(?:$| —)/.exec(detail);
    if (m && m[2] === word) return { de: word, a: m[1] };
    return null;
  }

  function addInfo(map, word, info) {
    const key = keyOf(word);
    if (!key) return;
    const current = map.get(key) || {
      word: word,
      kind: info.kind || 'Слово',
      translations: [],
      details: [],
      conjugations: [],
      lemmas: []
    };
    if (info.lemma && !current.lemmas.some(l => l.de === info.lemma.de && l.a === info.lemma.a)) current.lemmas.push(info.lemma);

    if (info.word && String(info.word).length > String(current.word || '').length) current.word = info.word;
    if (info.kind && current.kind === 'Слово') current.kind = info.kind;
    if (info.ru && !current.translations.includes(info.ru)) current.translations.push(info.ru);
    if (info.detail && !current.details.includes(info.detail)) current.details.push(info.detail);
    if (info.conjugation && !current.conjugations.includes(info.conjugation)) {
      current.conjugations.push(info.conjugation);
    }
    map.set(key, current);
  }

  function addCourseWords(map) {
    COURSE_WORDS_RAW.trim().split(/\n+/).forEach(line => {
      const [word, ru, kind = 'Слово', detail = ''] = line.split('|').map(part => part.trim());
      if (!word || !ru) return;
      addInfo(map, word, { word, ru, kind, detail, lemma: lemmaFrom(word, { ru, detail }) });
    });
    LEMMAS.trim().split(/\s+/).forEach(line => {
      const [lemma, forms] = line.split(':');
      const [a, de] = lemma.includes('_') ? lemma.split('_') : ['', lemma];
      if (forms) forms.split(',').forEach(word => { if (map.has(keyOf(word))) addInfo(map, word, { word, lemma: { de, a } }); });
    });
  }

  function addGermanTerm(map, term, ru, extra = {}) {
    const words = wordsOf(String(term || '').replace(/\([^)]*\)/g, '').split(',')[0]);
    const content = words.filter(w => !['der', 'die', 'das', 'ein', 'eine', 'einen'].includes(w.toLowerCase()));
    if (!extra.allowMultiWord && content.length > 1) return;
    (content.length ? content : words).forEach(word => addInfo(map, word, { ...extra, word, ru }));
  }

  function vocabularyHeadword(term) {
    const words = wordsOf(String(term || '').replace(/\([^)]*\)/g, '').split(',')[0]);
    return words.filter(w => !['der', 'die', 'das', 'ein', 'eine', 'einen'].includes(w.toLowerCase()))[0] || '';
  }

  function addNounForms(map, term, ru, detail) {
    const headword = vocabularyHeadword(term);
    const overrideForms = NOUN_FORM_OVERRIDES[keyOf(headword)] || [];
    const article = (/^(der|die|das) /.exec(String(term || '')) || [])[1] || '';
    overrideForms.forEach(form => addInfo(map, form.word, {
      ...form,
      lemma: { de: headword, a: article },
      ru: form.ru || ru,
      kind: form.kind || 'Форма слова',
      detail: form.detail || detail
    }));
  }

  function addVerbForms(map, term, ru, detail) {
    const headword = vocabularyHeadword(term);
    const lower = keyOf(headword);
    if (!lower || !/(en|ern|eln)$/.test(lower)) return;

    const overrideForms = VERB_FORM_OVERRIDES[lower] || [];
    overrideForms.forEach(form => addInfo(map, form.word, {
      word: form.word,
      lemma: { de: headword, a: '' },
      kind: 'Форма глагола',
      ru: form.ru || ru,
      detail: form.detail || detail
    }));

    if (overrideForms.length || !lower.endsWith('en')) return;

    const stem = headword.slice(0, -2);
    [
      { word: `${stem}e`, detail: `ich ${stem}e` },
      { word: `${stem}st`, detail: `du ${stem}st` },
      { word: `${stem}t`, detail: `er/sie/es ${stem}t · ihr ${stem}t` }
    ].forEach(form => addInfo(map, form.word, {
      word: form.word,
      lemma: { de: headword, a: '' },
      kind: 'Форма глагола',
      ru,
      detail: form.detail
    }));
  }

  function addPhraseNoteTerms(map) {
    (LESSON_DATA?.phrases || []).forEach(p => {
      const note = String(p.note || '');
      const match = note.match(/\b([A-Za-zÄäÖöÜüßÉé]+)\b\s*=\s*([^.;!,]+)/);
      if (!match) return;
      addGermanTerm(map, match[1], match[2].trim(), { kind: 'Заметка урока' });
    });
  }

  function buildWordLexicon() {
    const map = new Map();
    Object.entries({ ...BASIC_WORDS, ...EXTRA_WORDS })
      .forEach(([word, info]) => addInfo(map, word, { ...info, word, lemma: lemmaFrom(word, info) }));
    addCourseWords(map);
    let verb = '';   // формы идут сразу за своим инфинитивом
    COMMON_VERB_FORMS.forEach(([word, ru, detail]) => {
      if (detail === 'Infinitiv' || word === 'möchten') verb = word;
      addInfo(map, word, {
        word,
        lemma: lemmaFrom(word, { detail }) || { de: verb, a: '' },
        kind: 'Форма глагола',
        ru,
        detail
      });
    });
    addPhraseNoteTerms(map);

    (LESSON_DATA?.vocabulary || []).forEach(w => {
      const clean = String(w.de || '').replace(/\([^)]*\)/g, '').split(',')[0].trim();
      const detail = [w.article, w.ipa, clean && clean !== w.de ? clean : ''].filter(Boolean).join(' · ');
      const own = wordsOf(clean).filter(x => !/^(der|die|das|ein|eine|einen|sich)$/i.test(x));
      addGermanTerm(map, w.de, w.ru, {
        kind: 'Словарь урока',
        detail,
        lemma: own.length === 1 ? { de: own[0], a: w.article || (/^(der|die|das) (?=[A-ZÄÖÜ])/.exec(clean) || [])[1] || '' } : null
      });
      addNounForms(map, w.de, w.ru, detail);
      addVerbForms(map, w.de, w.ru, detail);
    });

    (LESSON_DATA?.grammar || []).forEach(g => {
      (g.conjugation || []).forEach(row => {
        String(row.form || '').split(/[\/,;·]+/).forEach(part => {
          const formWords = wordsOf(part);
          if (formWords.length !== 1) return;
          const word = formWords[0];
          addInfo(map, word, {
            word,
            kind: 'Форма',
            ru: row.translation,
            conjugation: `${row.pronoun} → ${row.form}`
          });
        });
      });
    });

    const exercises = LESSON_DATA?.exercises || {};
    const matching = Array.isArray(exercises.matching) ? exercises.matching : exercises.matching?.pairs || [];
    matching.forEach(pair => {
      addGermanTerm(map, pair.de || pair.left, pair.ru || pair.right, { kind: 'Сопоставление' });
    });

    normalizeFillBlanks(exercises.fillBlanks).forEach(q => {
      const hint = q.hintRule && q.hintRule !== q.translation ? q.hintRule : '';
      if ((q.hintWord || q.blank) && hint) {
        addInfo(map, q.hintWord || q.blank, {
          word: q.hintWord || q.blank,
          kind: 'Подсказка',
          ru: hint
        });
      }
    });

    return map;
  }

  function getWordInfo(word) {
    if (!wordLexicon) wordLexicon = buildWordLexicon();
    return wordLexicon.get(keyOf(word));
  }

  // Данные урока уже переведены, общий словарь ещё может быть на русском.
  // Предпочитаем текущий язык; немецкие формы не считаем переводом.
  function translationOf(info) {
    const translations = (info?.translations || []).map(value =>
      window.I18N ? I18N.t(value) : value);
    const cyrillic = /[А-Яа-яЁёІіЇїЄєҐґ]/;
    const alphabet = window.I18N?.lang === 'ar' ? /[\u0600-\u06ff]/ : cyrillic;
    return translations.find(value => alphabet.test(value))
      || translations.find(value => cyrillic.test(value)) || '';
  }

  // «ging» → { de: 'gehen', a: '' }; несколько вариантов или ни одного — само слово
  // first — слово стоит в начале фразы; в середине заглавная буква — это
  // существительное, и «Reise» нельзя приводить к «reisen»
  function lemmaOf(word, first = true) {
    const info = getWordInfo(word);
    const noun = isUpper(word);
    if (!info) return { de: word, a: '' };
    const pick = upper => {
      const list = info.lemmas.filter(l => isUpper(l.de) === upper);
      const names = [...new Set(list.map(l => l.de))];
      if (names.length > 1) return { de: names.includes(word) ? word : '', a: '' };
      const articles = [...new Set(list.map(l => l.a).filter(Boolean))];
      return names.length ? { de: names[0], a: articles.length === 1 ? articles[0] : '' } : null;
    };
    const found = pick(noun) || (noun && first ? pick(false) : null);
    if (found && found.de) return found;
    // «Sehr» в начале фразы — то же, что «sehr»
    const nounKind = /^(Существительное|Форма (мн|Genitiv|Dativ|слова)|Название|Имя|Фамилия|Сокращение|Слово|Буква|Словарь)/.test(info.kind);
    return { de: noun && first && !nounKind ? word.toLowerCase() : word, a: '' };
  }
  const posOf = word => KIND_POS[(getWordInfo(word)?.kind || '').split(' / ')[0]] || '';

  // Слово под пальцем для js/word-watch.js
  function wordRef(word, first = true) {
    const lemma = lemmaOf(word, first), ref = { de: lemma.de, a: lemma.a, pos: posOf(word), ru: '' };
    if (lemma.de !== word) ref.ru = translationOf(getWordInfo(lemma.de));
    if (!ref.ru) {
      ref.ru = translationOf(getWordInfo(word));
      if (lemma.de.toLowerCase() !== word.toLowerCase()) ref.form = word;   // перевод — от формы
    }
    return ref;
  }

  // Карточка урока. «um … zu», «der (Dativ Fem.)» — служебные, если служебно каждое слово
  function cardRef(card) {
    const clean = String(card.de || '').replace(/\([^)]*\)/g, ' ').split('→')[0];
    const words = wordsOf(card.article ? clean.replace(/^(der|die|das) /, '') : clean);
    const affix = /^\s*-/.test(clean);
    const pos = words.map(posOf);
    return { de: card.de, a: card.article || '', ru: card.ru, ipa: card.ipa || '',
      pos: affix || (words.length && pos.every(p => p && typeof ReaderWords !== 'undefined' && ReaderWords.isFunctionPos(p))) ? 'частица' : '' };
  }

  function renderWordTip(word) {
    const info = getWordInfo(word);
    if (!info) return '';

    const title = info?.word || word;
    const translation = translationOf(info);
    const kind = info?.kind || 'Слово';
    const details = (info?.details || []).filter(Boolean).slice(0, 2);
    const conjugations = (info?.conjugations || []).slice(0, 3);

    if (!translation && !details.length && !conjugations.length) return '';

    return `
      <span class="word-tip" role="tooltip">
        <span class="word-tip-kicker">${esc(kind)}</span>
        <span class="word-tip-head">
          <span class="word-tip-title">${esc(title)}</span>
          <button class="word-tip-play" type="button" data-say="${esc(word)}" aria-label="Озвучить слово" title="Озвучить">${ICONS.speaker}</button>
        </span>
        ${translation ? `<span class="word-tip-ru">${esc(translation)}</span>` : ''}
        ${details.length ? `<span class="word-tip-meta">${details.map(esc).join('<br>')}</span>` : ''}
        ${conjugations.length ? `<span class="word-tip-conj">${conjugations.map(esc).join('<br>')}</span>` : ''}
      </span>`.trim(); // без ведущего пробела: иначе он виден как пробел после слова
  }

  function renderWord(word, phrase = {}) {
    const tip = renderWordTip(word);
    const classes = `word-speak${tip ? ' word-has-tip' : ''}`;
    return `<span class="${classes}" tabindex="0" data-speech="${esc(word)}" data-speech-minor onclick="event.stopPropagation();speak('${jsStr(word)}', {noticeHost: this.closest('.phrase-card')})">${esc(word)}${tip}</span>`;
  }

  function wordTipTarget(target) {
    const el = target?.closest ? target : target?.parentElement;
    return el?.closest?.('.word-has-tip') || null;
  }

  function closeWordTips(except = null) {
    clearTimeout(wordTipCloseTimer);
    if (activeWordTip && activeWordTip.el !== except) {
      activeWordTip.tip.classList.remove('word-tip-visible', 'word-tip-below');
      activeWordTip.tip.removeAttribute('style');
      activeWordTip.placeholder.replaceWith(activeWordTip.tip);
      activeWordTip = null;
      wordTipPinned = false;
    }
    document.querySelectorAll('.word-has-tip.word-tip-open').forEach(el => {
      if (el === except) return;
      el.classList.remove('word-tip-open', 'word-tip-below');
      el.closest('.phrase-card')?.classList.remove('word-tip-card-open');
    });
  }

  function mountWordTip(el) {
    if (activeWordTip?.el === el) return activeWordTip.tip;
    closeWordTips();
    const tip = el.querySelector('.word-tip');
    if (!tip) return null;
    const placeholder = document.createComment('word-tip');
    tip.replaceWith(placeholder);
    document.body.appendChild(tip);
    activeWordTip = { el, tip, placeholder };
    return tip;
  }

  function positionWordTip(el) {
    const tip = activeWordTip?.el === el ? activeWordTip.tip : el?.querySelector?.('.word-tip');
    if (!tip) return;

    el.classList.remove('word-tip-below');
    tip.classList.remove('word-tip-below');
    const pad = 10;
    const gap = 12;
    const viewport = window.visualViewport;
    const viewportLeft = viewport?.offsetLeft || 0;
    const viewportTop = viewport?.offsetTop || 0;
    const viewportWidth = viewport?.width || window.innerWidth;
    const viewportHeight = viewport?.height || window.innerHeight;
    const viewportRight = viewportLeft + viewportWidth;
    const viewportBottom = viewportTop + viewportHeight;
    const target = el.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    const tipWidth = Math.min(tipRect.width || 240, viewportWidth - pad * 2);
    const tipHeight = tipRect.height || 120;
    const targetCenter = target.left + target.width / 2;
    const minLeft = viewportLeft + pad;
    const maxLeft = viewportRight - pad - tipWidth;
    const minTop = viewportTop + pad;
    const maxTop = viewportBottom - pad - tipHeight;

    let left = Math.max(minLeft, Math.min(targetCenter - tipWidth / 2, maxLeft));
    let top = target.top - tipHeight - gap;
    const canFitAbove = top >= minTop;
    const belowTop = target.bottom + gap;
    const canFitBelow = belowTop + tipHeight <= viewportBottom - pad;

    if (!canFitAbove && canFitBelow) {
      el.classList.add('word-tip-below');
      tip.classList.add('word-tip-below');
      top = belowTop;
    } else {
      top = Math.max(minTop, Math.min(top, maxTop));
    }

    const arrowLeft = Math.max(18, Math.min(targetCenter - left, tipWidth - 18));
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
    tip.style.setProperty('--word-tip-arrow-left', `${Math.round(arrowLeft)}px`);
  }

  function openWordTip(el, pinned = false) {
    const tip = mountWordTip(el);
    if (!tip) return;

    clearTimeout(wordTipCloseTimer);
    closeWordTips(el);
    wordTipPinned = pinned;
    el.classList.add('word-tip-open');
    el.closest('.phrase-card')?.classList.add('word-tip-card-open');
    positionWordTip(el);
    tip.classList.add('word-tip-visible');
    requestAnimationFrame(() => positionWordTip(el));
  }

  function initWordTips() {
    if (document.documentElement.dataset.dmWordTipsReady === '1') return;
    document.documentElement.dataset.dmWordTipsReady = '1';

    // Внутри открытой подсказки: кнопка «озвучить» и наведение не закрывают её
    const inOpenTip = target => !!(activeWordTip && target?.closest && activeWordTip.tip.contains(target));

    // Перевод открыли пальцем или щелчком: наведение мыши, повторный тап по
    // открытой подсказке и кнопка звука не считаются (js/word-watch.js)
    let tapped = null;
    const isPinned = el => activeWordTip?.el === el && wordTipPinned;
    const watch = el => {
      if (typeof WordWatch === 'undefined') return;
      const before = el.previousElementSibling ? el.previousSibling.textContent : '';
      const first = !el.previousElementSibling || /[.!?:„“"«–…]\s*$/.test(before);
      WordWatch.open({ ...wordRef(el.dataset.speech, first), s: WordWatch.source(LESSON_DATA?.id) });
    };

    document.addEventListener('mouseover', event => {
      if (inOpenTip(event.target)) { clearTimeout(wordTipCloseTimer); return; }
      const el = wordTipTarget(event.target);
      if (el) openWordTip(el);
    }, true);

    document.addEventListener('mouseout', event => {
      if (inOpenTip(event.target)) {
        if (wordTipPinned || activeWordTip.tip.contains(event.relatedTarget) || activeWordTip.el.contains(event.relatedTarget)) return;
        wordTipCloseTimer = setTimeout(() => closeWordTips(), 120);
        return;
      }
      const el = wordTipTarget(event.target);
      if (!el || el.contains(event.relatedTarget)) return;
      if (wordTipPinned || activeWordTip?.el !== el) return;
      wordTipCloseTimer = setTimeout(() => closeWordTips(), 120);
    }, true);

    // Свайп влево/вправо смахивает подсказку (js/tip-swipe.js)
    if (typeof TipSwipe !== 'undefined') {
      TipSwipe.attach({
        active: () => activeWordTip && { tip: activeWordTip.tip, key: activeWordTip },
        dismiss: () => closeWordTips()
      });
    }

    document.addEventListener('click', event => {
      if (inOpenTip(event.target)) {
        const play = event.target.closest('.word-tip-play');
        if (play && typeof speak === 'function') speak(play.dataset.say, { noticeHost: activeWordTip.el.closest('.phrase-card') });
        wordTipPinned = true;
        return;
      }
      const el = wordTipTarget(event.target);
      if (el) {
        const fresh = tapped === el || !isPinned(el);
        tapped = null;
        openWordTip(el, true);
        if (fresh) watch(el);
      } else {
        closeWordTips();
      }
    }, true);

    document.addEventListener('touchstart', event => {
      if (inOpenTip(event.target)) return;
      const el = wordTipTarget(event.target);
      if (el) {
        if (!isPinned(el)) tapped = el;   // засчитает click: начало прокрутки — не открытие
        openWordTip(el, true);
      } else {
        closeWordTips();
      }
    }, { capture: true, passive: true });

    window.addEventListener('resize', () => closeWordTips());
    window.addEventListener('scroll', () => closeWordTips(), true);
  }

  function normalizeFillBlanks(raw) {
    if (Array.isArray(raw)) return raw;
    const items = raw?.items;
    if (!Array.isArray(items)) return [];

    return items.map(item => {
      const sentence = String(item.sentence || '');
      const parts = sentence.split('_____');
      return {
        before: parts[0] || '',
        blank: item.answer || item.blank || '',
        after: parts.slice(1).join('_____') || '',
        translation: item.translation || '',
        hintWord: item.hint || item.answer || '',
        hintRule: item.hintRule || item.hint || ''
      };
    });
  }

  function renderTable(table) {
    if (!table?.rows?.length) return '';
    const headers = Array.isArray(table.headers) ? table.headers : [];
    const head = headers.length
      ? `<tr>${headers.map(h => `<td><strong>${esc(h)}</strong></td>`).join('')}</tr>`
      : '';
    const rows = table.rows.map(row =>
      `<tr>${(Array.isArray(row) ? row : []).map(cell => `<td>${esc(cell)}</td>`).join('')}</tr>`
    ).join('');
    return `<table class="pattern-table" style="margin-top:16px">${head}${rows}</table>`;
  }

  /* ── Sidebar nav ── */
  function renderNav() {
    const nav = document.getElementById('lessonNav');
    if (!nav) return;

    const curLevel = typeof CURRENT_LESSON_LEVEL !== 'undefined' ? CURRENT_LESSON_LEVEL : 'a1';
    const curNum   = typeof CURRENT_LESSON_NUM   !== 'undefined' ? CURRENT_LESSON_NUM   : 1;
    const completed = JSON.parse(localStorage.getItem('dm_progress') || '{}').completedLessons || [];

    ALL_LEVELS.forEach(level => {
      const isCurrent = level.key === curLevel;

      const group = document.createElement('div');
      group.className = `level-group${isCurrent ? '' : ' collapsed'}`;
      group.id = `lvl-${level.key}`;
      group.innerHTML = `
        <div class="level-toggle" onclick="toggleLevel('lvl-${level.key}')">
          <span class="badge badge-level${isCurrent ? ' current' : ''}">${level.label}</span>
          <span style="font-size:13px;color:var(--text-muted)">${level.name}</span>
          <span class="level-toggle-arrow">▼</span>
        </div>`;

      const lessonsDiv = document.createElement('div');
      lessonsDiv.className = 'level-lessons';

      level.lessons.forEach(l => {
        const id     = `${level.key}-${String(l.num).padStart(2,'0')}`;
        const isDone = completed.includes(id);
        const isActive = isCurrent && l.num === curNum;

        const href = level.key === curLevel
          ? `../lesson-${String(l.num).padStart(2,'0')}/index.html`
          : `../../${level.key}/lesson-${String(l.num).padStart(2,'0')}/index.html`;

        const el = document.createElement('a');
        el.href = href;
        el.className = [
          'lesson-item',
          isActive ? 'active'            : '',
          isDone && !isActive ? 'done'   : ''
        ].filter(Boolean).join(' ');

        el.innerHTML = `
          <span class="lesson-num">${String(l.num).padStart(2,'0')}</span>
          <span class="lesson-name">${l.title}</span>
          <span class="lesson-status ${isDone ? 'done' : ''}">
            ${isDone ? '✓' : ''}
          </span>`;
        lessonsDiv.appendChild(el);
      });

      group.appendChild(lessonsDiv);
      nav.appendChild(group);
    });

    // Прокручиваем сайдбар к текущему уроку (только сам сайдбар, не страницу)
    const activeEl = nav.querySelector('.lesson-item.active');
    const sidebar  = document.getElementById('sidebar');
    if (activeEl && sidebar) {
      sidebar.scrollTop = Math.max(0, activeEl.offsetTop - sidebar.clientHeight / 2);
    }
  }

  /* ── Lesson header ── */
  function renderHeader() {
    const titleEl = document.getElementById('lessonTitle');
    const metaEl  = document.getElementById('lessonMeta');
    if (!titleEl || !LESSON_DATA) return;

    titleEl.textContent = LESSON_DATA.title;

    if (metaEl) {
      const words = LESSON_DATA.vocabulary?.length || 0;
      const duration = String(LESSON_DATA.meta?.duration || '').replace(/\s*мин\.?$/, '');
      metaEl.innerHTML = `
        <span class="meta-chip meta-chip-level" title="Уровень">${ICONS.level}${esc(LESSON_DATA.level)}</span>
        ${duration ? `<span class="meta-chip" title="Время на урок">${ICONS.clock}${esc(duration)}<small>мин</small></span>` : ''}
        <span class="meta-chip" title="Слов в уроке">${ICONS.book}${words}<small>${pluralRu(words, 'слово', 'слова', 'слов')}</small></span>
        <button id="themeToggle" class="theme-toggle" onclick="toggleTheme()" title="Сменить тему">${(localStorage.getItem('dm_theme')||'dark')==='dark'?'☀️':'🌙'}</button>
      `;
    }
  }

  /* ── Phrase grid ── */
  function renderPhrases() {
    const grid = document.getElementById('phraseGrid');
    if (!grid || !LESSON_DATA?.phrases) return;

    LESSON_DATA.phrases.forEach(p => {
      const card = document.createElement('div');
      card.className = 'phrase-card';

      // Tokenise: words get speak spans, punctuation stays plain
      const tokens = p.de.match(/[A-Za-zÄäÖöÜüßÉé]+|[^A-Za-zÄäÖöÜüßÉé\s]+|\s+/g) || [p.de];
      const deHtml = tokens.map(tok => {
        if (/[A-Za-zÄäÖöÜüßÉé]/.test(tok)) {
          return renderWord(tok, p);
        }
        return esc(tok).replace(/\s/g, ' ');
      }).join('');

      card.innerHTML = `
        <div class="phrase-body">
          <div class="phrase-de">${deHtml}</div>
          <div class="phrase-ru">${esc(p.ru)}</div>
          ${p.note ? `<div class="phrase-note">${esc(p.note)}</div>` : ''}
        </div>
        ${speechButton(p.audio || p.de, 'Озвучить фразу', 'speak-btn')}
      `;
      grid.appendChild(card);
    });
  }

  /* ── Vocab list ──
     В данных артикль часто записан дважды: в `de` («der Montag») и в
     `article`. Показываем его один раз, отдельной цветной меткой
     (der / die / das различаются цветом и самим словом). */
  const ARTICLE_RE = /^(der|die|das)\s+(?=[A-ZÄÖÜ])/;

  const GRAMMAR_NOTATION = [
    [{'+A': /\+\s*A\b/, 'Akk.': /\bAkk\b/}, 'Akkusativ', 'винительный падеж', 'warten auf den Bus'],
    [{'+D': /\+\s*D\b/, 'Dat.': /\bDat\b/}, 'Dativ', 'дательный падеж', 'träumen von einer Reise'],
    [{'Nom.': /\bNom\b/}, 'Nominativ', 'именительный падеж', 'Der Bus kommt.'],
    [{'Gen.': /\bGen\b/}, 'Genitiv', 'родительный падеж', 'die Tür des Hauses'],
    [{'Konj. II': /\bKonj\.\s*II\b/}, 'Konjunktiv II', 'сослагательное наклонение для гипотез, желаний и вежливых просьб', 'Ich hätte gern einen Kaffee.'],
    [{'Konj. I': /\bKonj\.\s*I\b/}, 'Konjunktiv I', 'форма сослагательного наклонения, часто используемая в косвенной речи', 'Er sagt, er sei müde.'],
    [{'Inf.': /\bInf\./}, 'Infinitiv', 'начальная форма глагола', 'lernen'],
    [{'Part. II': /\bPart\.\s*II\b/}, 'Partizip II', 'причастие, которое используется, например, в Perfekt и в пассиве', 'gelernt'],
    [{'Prät.': /\bPrät\./}, 'Präteritum', 'простое прошедшее время', 'Ich lernte Deutsch.'],
    [{'Pl.': /\bPl\./}, 'Plural', 'множественное число', 'die Bücher'],
    [{m: /\b(?:Akk(?:usativ)?|Dativ|Nominativ|Genitiv)\.? m\b|\bder \+ m\b/, 'Mask.': /\bMask\./}, 'Maskulinum', 'мужской род', 'der Mann'],
    [{f: /\b(?:Akkusativ|Dativ|Nominativ|Genitiv) f\b|\bdie \+ f\b/, 'Fem.': /\bFem\./}, 'Femininum', 'женский род', 'die Frau'],
    [{n: /\b(?:Akkusativ|Dativ|Nominativ|Genitiv) n\b|\bdas \+ n\b/, 'Neutr.': /\bNeutr\./}, 'Neutrum', 'средний род', 'das Kind'],
    [{'jdn.': /\bjdn\./}, 'jemanden', 'кого-то в винительном падеже', 'jemanden um Hilfe bitten'],
  ];

  function renderGrammarNotation(data, before, id) {
    if (!before) return;
    document.getElementById(id)?.remove();
    const text = JSON.stringify(data).replace(/<[^>]+>/g, '');
    const rows = GRAMMAR_NOTATION.map(([patterns, ...definition]) => {
      const labels = Object.entries(patterns).filter(([, pattern]) => pattern.test(text));
      return [labels.map(([label]) => label).join(' / '), ...definition];
    }).filter(([label]) => label);
    if (!rows.length) return;

    const heading = 'Обозначения в этом уроке';
    const note = document.createElement('aside');
    note.id = id;
    note.className = 'grammar-box notation-note';
    note.innerHTML = `
      <div class="grammar-box-title">${heading}</div>
      <ul class="grammar-rule">${rows.map(([label, name, explanation, example]) =>
        `<li><strong><bdi>${label}</bdi></strong> — <bdi lang="de">${name}</bdi>
          (<span>${explanation}</span>). <bdi lang="de">${example}</bdi></li>`
      ).join('')}</ul>
      ${/\+\s*[AD]\b/.test(text) ? '<p class="grammar-rule">Знак «+» показывает, в каком падеже должно стоять слово после предлога в этой связке.</p>' : ''}
    `;
    before.before(note);
  }

  function splitArticle(w) {
    const de = String(w.de || '');
    const m = de.match(ARTICLE_RE);
    const article = w.article || (m ? m[1] : '');
    const word = m && m[1] === article ? de.slice(m[0].length) : de;
    return { article, word };
  }

  function renderVocab() {
    const list = document.getElementById('vocabTableBody');
    if (!list || !LESSON_DATA?.vocabulary) return;
    renderGrammarNotation(LESSON_DATA.vocabulary, list, 'vocab-notation');
    document.getElementById('vocab-explanation')?.remove();
    if (LESSON_DATA.vocabularyNote) {
      const note = document.createElement('aside');
      note.id = 'vocab-explanation';
      note.className = 'grammar-box notation-note';
      note.textContent = LESSON_DATA.vocabularyNote;
      list.before(note);
    }
    list.innerHTML = '';

    LESSON_DATA.vocabulary.forEach(w => {
      const { article, word } = splitArticle(w);
      const li = document.createElement('li');
      li.className = 'vocab-item';
      li.innerHTML = `
        <div class="vocab-main">
          <div class="vocab-term">
            ${article ? `<span class="vocab-article art-${esc(article)}">${esc(article)}</span>` : ''}
            <span class="vocab-word" lang="de">${esc(word)}</span>
          </div>
          ${w.ipa ? `<div class="vocab-ipa">${esc(w.ipa)}</div>` : ''}
        </div>
        <div class="vocab-ru">${esc(w.ru)}${w.note ? `<small class="vocab-note">${esc(w.note)}</small>` : ''}</div>
        ${speechButton(w.de, 'Озвучить слово', 'vocab-speak')}
      `;
      list.appendChild(li);
    });
  }

  /* ── Grammar boxes ── */
  function conjugationRows(rows) {
    return rows.map(row => `<tr>
      <td>${esc(row.pronoun)}</td>
      <td>${speechButton(row.audio || row.form, 'Озвучить фразу', 'conj-word', row.form)}</td>
      <td>${esc(row.translation)}</td>
    </tr>`).join('');
  }

  function renderGrammar() {
    const container = document.getElementById('grammarBoxes');
    const titleEl   = document.getElementById('grammarTitle');
    if (!container || !LESSON_DATA?.grammar) return;

    if (titleEl && LESSON_DATA.grammar[0]?.title) {
      titleEl.textContent = LESSON_DATA.grammar[0].title.replace(/^[^ ]+ /, '');
    }

    LESSON_DATA.grammar.forEach(g => {
      const box = document.createElement('div');
      box.className = 'grammar-box';
      box.style.marginBottom = '16px';

      const body = g.body || esc(g.explanation || '');
      let inner = `<div class="grammar-box-title">${esc(g.title)}</div>
                   <div class="grammar-rule">${body}</div>`;

      if (g.conjugation) {
        inner += `<table class="pattern-table">${conjugationRows(g.conjugation)}</table>`;
      }
      if (g.table) inner += renderTable(g.table);

      box.innerHTML = inner;
      container.appendChild(box);
    });
  }

  /* ── Fill blanks ── */
  function renderFillBlanks() {
    const container = document.getElementById('fillContainer');
    if (!container || !LESSON_DATA?.exercises?.fillBlanks) return;

    normalizeFillBlanks(LESSON_DATA.exercises.fillBlanks).forEach((q, i) => {
      const div = document.createElement('div');
      div.className = 'blank-question';
      div.id = `bq-${i}`;

      div.innerHTML = `
        <div class="blank-sentence">
          ${q.before ? `<span>${esc(q.before)}</span>` : ''}
          <span class="blank-input-wrap" id="wrap-${i}">
            <input class="blank-input" id="blank-${i}" placeholder="?"
                   autocomplete="off" spellcheck="false"
                   style="width:${Math.max(70, String(q.blank || '').length * 14 + 24)}px">
          </span>
          ${q.after ? `<span>${esc(q.after)}</span>` : ''}
        </div>
        <div class="blank-translation">${esc(q.translation)}</div>
      `;
      container.appendChild(div);

      const input = div.querySelector('.blank-input');
      if (typeof Exercises !== 'undefined' && Exercises.initBlankInput) {
        Exercises.initBlankInput(input, q.blank, q.hintWord, q.hintRule);
      }
    });
  }

  async function fillLessonPreview(panel, id) {
    try {
      const response = await fetch('../../../data/course/previews.json');
      if (!response.ok) return;
      const { title, subtitle, example } = (await response.json())[id] || {};
      if (!title) return;
      const heading = panel.querySelector('h3');
      heading.textContent = title;
      heading.lang = 'de';
      heading.dir = 'auto';

      const details = panel.querySelector('.lesson-preview-details');
      const topic = document.createElement('p');
      topic.textContent = subtitle;
      if (subtitle) details.append(topic);
      if (example?.de && example.ru) {
        const sample = document.createElement('p');
        sample.className = 'lesson-preview-example';
        const de = document.createElement('bdi');
        de.lang = 'de';
        de.textContent = example.de;
        sample.append(de, example.ru);
        details.append(sample);
      }
    } catch (_) {
      // The topic from navigation and the lesson link are already available.
    }
  }

  // Секция прогресса → вкладка упражнений, к которой ведёт чип «осталось».
  const PENDING_TABS = { fill: 'fill', choice: 'choice', match: 'match', dict: 'dictation' };

  /* Финиш урока (#lessonFinish) — сразу после баннера «Урок завершён».
     Открывается, как только пройдены флешкарты (это конец страницы), а не
     только после всех пяти секций: следующий урок, повтор карточек, главная.
     Пока урок не засчитан, сверху — чипы с оставшимися упражнениями. */
  function renderCompletionNavigation() {
    const banner = document.getElementById('lessonComplete');
    const home = banner?.querySelector('a.btn');
    if (!home || typeof LESSON_DATA === 'undefined' || document.getElementById('lessonFinish')) return;
    const [key, unit] = LESSON_DATA.id.split('-');
    const levelIndex = ALL_LEVELS.findIndex(level => level.key === key);
    if (levelIndex < 0) return;

    const current = ALL_LEVELS[levelIndex];
    const following = current.lessons.find(lesson => lesson.num === Number(unit) + 1);
    const level = following ? current : ALL_LEVELS[levelIndex + 1];
    const next = following || level?.lessons[0];
    const finish = document.createElement('section');
    finish.className = 'lesson-finish';
    finish.id = 'lessonFinish';
    const pending = document.createElement('div');
    pending.className = 'lesson-finish-pending';
    pending.hidden = true;
    const preview = document.createElement('div');
    preview.className = 'lesson-preview';
    const actions = document.createElement('div');
    actions.className = 'lesson-complete-actions';
    finish.append(pending, preview, actions);
    banner.after(finish);
    actions.append(home);

    if (next) {
      const num = String(next.num).padStart(2, '0');
      home.classList.replace('btn-primary', 'btn-ghost');
      preview.innerHTML = `<div class="lesson-preview-route" aria-hidden="true"><bdi>${current.label}·${Number(unit)}</bdi><i></i><bdi>${level.label}·${next.num}</bdi></div>
        <div class="lesson-preview-kicker"><span>Дальше по курсу</span></div>
        <h3>${esc(next.title)}</h3>
        <div class="lesson-preview-details"></div>
        <a class="btn btn-primary lesson-next" href="../../${level.key}/lesson-${num}/index.html"><span>Следующий урок</span><span class="lesson-next-arrow" aria-hidden="true">→</span></a>`;
    } else {
      preview.innerHTML = `<h3>Весь курс A1–B2 позади</h3>
        <div class="lesson-preview-details"><p>Закрепляйте немецкий на живом материале: диалоги, книги, новости, земли Германии и автошкола.</p></div>`;
      home.textContent = 'Читать и слушать →';
    }

    let previewLoaded = !next;
    function sync() {
      if (typeof Progress === 'undefined' || !Progress.getCompletionStatus) return;
      const status = Progress.getCompletionStatus();
      const ready = !status.pending.length || status.done.includes('flashcards');
      finish.classList.toggle('is-ready', ready);
      renderPending(status.pending);
      if (ready && !previewLoaded) {
        previewLoaded = true;
        fillLessonPreview(preview, level.key + '-' + String(next.num).padStart(2, '0'));
      }
    }

    function renderPending(sections) {
      const tabs = sections.map(name => document.querySelector(`.ex-tab[data-panel="${PENDING_TABS[name]}"]`)).filter(Boolean);
      const keyNow = tabs.map(tab => tab.dataset.panel).join();
      if (pending.dataset.tabs === keyNow) return;
      pending.dataset.tabs = keyNow;
      pending.hidden = !tabs.length;
      pending.textContent = '';
      if (!tabs.length) return;
      const lead = document.createElement('p');
      lead.textContent = 'Чтобы урок засчитался, осталось:';
      const list = document.createElement('div');
      list.className = 'lesson-finish-chips';
      tabs.forEach(tab => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'lesson-finish-chip';
        chip.textContent = tab.textContent.trim();
        chip.addEventListener('click', () => {
          tab.click();
          const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
          tab.closest('.lesson-section')?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
          tab.focus({ preventScroll: true });
        });
        list.append(chip);
      });
      pending.append(lead, list);
    }

    window.addEventListener('dm:lesson-sections', sync);
    sync();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderCompletionNavigation, { once: true });
  } else {
    renderCompletionNavigation();
  }

  /* ── Public init ── */
  function init() {
    wordLexicon = null;
    renderNav();
    renderHeader();
    renderGrammarNotation(LESSON_DATA, document.querySelector('.lesson-content > .lesson-section'), 'lesson-notation');
    if (typeof Progress !== 'undefined' && Progress.renderSectionProgress) {
      Progress.renderSectionProgress();
    }
    renderPhrases();
    initWordTips();
    renderVocab();
    renderGrammar();
    renderFillBlanks();
  }

  return { init, wordRef, cardRef, wordHtml: renderWord, initWordTips, renderNav, renderVocab, renderPhrases, conjugationRows };
})();

/* ── Global helpers called from inline HTML ── */


function openSidebar() {
  document.getElementById('sidebar')?.classList.add('open');
  document.getElementById('sidebarOverlay')?.classList.add('show');
  const btn = document.getElementById('sidebarToggle');
  if (btn) btn.textContent = '✕';
}
function closeSidebar() {
  document.getElementById('sidebar')?.classList.remove('open');
  document.getElementById('sidebarOverlay')?.classList.remove('show');
  const btn = document.getElementById('sidebarToggle');
  if (btn) btn.textContent = '☰';
}
function toggleSidebar() {
  const open = document.getElementById('sidebar')?.classList.contains('open');
  open ? closeSidebar() : openSidebar();
}
function toggleLevel(id) { document.getElementById(id)?.classList.toggle('collapsed'); }

/* ── Плавающая кнопка меню прячется при прокрутке вниз ──
   Иначе она закрывает динамики и строки под собой. Возвращается при
   прокрутке вверх и у конца страницы (там её место освобождает
   нижний отступ .lesson-content). */
(function initFabAutoHide() {
  const fab = document.querySelector('.sidebar-mobile-toggle');
  if (!fab) return;
  let lastY = window.scrollY;
  let ticking = false;
  function update() {
    ticking = false;
    const y = window.scrollY;
    const dy = y - lastY;
    if (Math.abs(dy) < 6) return;
    const nearEnd = window.innerHeight + y >= document.documentElement.scrollHeight - 80;
    const sidebarOpen = document.getElementById('sidebar')?.classList.contains('open');
    fab.classList.toggle('fab-hidden', dy > 0 && y > 120 && !nearEnd && !sidebarOpen);
    lastY = y;
  }
  window.addEventListener('scroll', () => {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }, { passive: true });
})();

/* ── «Продолжить урок»: место в уроке ──
   При прокрутке запоминаем, где остановились (Progress.saveLessonPos):
   блок у верха экрана — по номеру среди LR_ANCHORS, а не в пикселях,
   потому что высота урока меняется с шириной экрана, шрифтами и
   переводом. Заодно — какая доля теории прочитана (полоса на главной)
   и открытая вкладка упражнений.
   Возвращаем на это место, только когда урок открыт кнопкой
   «Продолжить урок» на главной: она кладёт id урока в sessionStorage
   (dm_resume, js/home.js). Из «Курса» и меню урок открывается сначала. */
(function initLessonResume() {
  if (typeof Progress === 'undefined' || !Progress.saveLessonPos) return;
  const ANCHORS = '.lesson-section, .lesson-section > *, #phraseGrid > *, #vocabTableBody > *, ' +
    '#grammarBoxes > *, #grammarBoxes > * > *, #fillContainer > *, #mcContainer > *, #dictationContainer > *';
  const lessonId = () => (typeof LESSON_DATA !== 'undefined' && LESSON_DATA && LESSON_DATA.id) || null;

  // Доля теории над серединой экрана: всё, что выше блока упражнений
  function theoryRead() {
    const first = document.querySelector('.lesson-section');
    const ex = document.querySelector('.exercise-tabs')?.closest('.lesson-section');
    if (!first || !ex) return 0;
    const top = first.getBoundingClientRect().top;
    const span = ex.getBoundingClientRect().top - top;
    if (span <= 0) return 0;
    return Math.max(0, Math.min(1, (window.innerHeight * 0.6 - top) / span));
  }

  // Самый глубокий блок, который пересекает верх экрана
  function anchor() {
    if (window.scrollY < 40) return null;   // в самом начале — без якоря
    const els = document.querySelectorAll(ANCHORS);
    let idx = -1, box = null, below = -1;
    for (let i = 0; i < els.length; i++) {
      const r = els[i].getBoundingClientRect();
      if (r.height > 0 && r.top <= 0 && r.bottom > 0) { idx = i; box = r; }
      else if (below < 0 && r.height > 0 && r.top > 0) below = i;
    }
    // верх экрана в шапке урока (над первым блоком): якорь — начало ближайшего
    // блока ниже, иначе место терялось и урок открывался с самого верха
    if (idx < 0) return below < 0 ? null : { i: below, f: 0 };
    return { i: idx, f: Math.round(-box.top / box.height * 1e4) / 1e4 };
  }

  let restoring = false;   // пока возвращаем на место — не записываем
  function save() {
    const id = lessonId();
    if (!id || restoring) return;
    const a = anchor();
    const tab = document.querySelector('.ex-tab.active')?.dataset.panel;
    Progress.saveLessonPos(id, { i: a ? a.i : null, f: a ? a.f : 0, tab, read: theoryRead() });
  }

  let timer = null;
  window.addEventListener('scroll', () => {
    clearTimeout(timer);
    timer = setTimeout(save, 250);
  }, { passive: true });
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(); });
  document.addEventListener('click', e => { if (e.target.closest?.('.ex-tab')) setTimeout(save, 0); });

  function scrollToPos(pos) {
    const el = document.querySelectorAll(ANCHORS)[pos.i];
    if (!el) return;
    const r = el.getBoundingClientRect();
    const y = Math.max(0, Math.round(window.scrollY + r.top + pos.f * r.height));
    if (Math.abs(y - window.scrollY) > 1) window.scrollTo({ top: y, behavior: 'instant' });
  }

  function resume() {
    const id = lessonId();
    let want = null;
    try { want = sessionStorage.getItem('dm_resume'); sessionStorage.removeItem('dm_resume'); } catch (e) {}
    if (!id || want !== id) return;
    const pos = Progress.getLessonPos(id);
    if (!pos) return;
    if (pos.tab) {
      const tab = document.querySelector(`.ex-tab[data-panel="${pos.tab}"]`);
      if (tab && !tab.classList.contains('active')) tab.click();
    }
    if (!Number.isInteger(pos.i)) return;
    // Перевод (i18n), шрифты и картинки догружаются после первого
    // рендера и сдвигают блоки (бывает и плавно, переходами) — держим
    // якорь на месте каждый кадр, пока страница не устоится, но сразу
    // отпускаем, как только человек сам листает
    restoring = true;
    const until = Date.now() + 2500;
    const GESTURES = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
    const stop = () => {
      restoring = false;
      GESTURES.forEach(t => window.removeEventListener(t, stop, true));
    };
    GESTURES.forEach(t => window.addEventListener(t, stop, { capture: true, passive: true }));
    setTimeout(stop, 2600);   // в скрытой вкладке кадров нет — не зависнуть
    (function hold() {
      if (!restoring) return;
      if (Date.now() > until) { stop(); return; }
      scrollToPos(pos);
      requestAnimationFrame(hold);
    })();
  }

  // Урок рисуется в DOMContentLoaded инлайн-скриптом оболочки, он
  // подписан позже нас — ждём его, иначе якорей ещё нет
  const run = () => setTimeout(resume, 0);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();
