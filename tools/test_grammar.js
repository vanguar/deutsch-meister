'use strict';
/* Грамматика: строение тем, верные ответы, артикли, порядок слов, разминка.
   Запуск: node tools/test_grammar.js */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const M = require('../js/grammar-model.js');
const Review = require('../js/review.js');
const { PARTS } = require('./grammar/build.js');
const root = path.resolve(__dirname, '..');
const json = f => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));

const index = json('data/grammar/index.json'), ukIndex = json('i18n/uk/grammar/index.json');
const topics = index.items.map(i => json(`data/grammar/${i.id}.json`));
const uk = index.items.map(i => json(`i18n/uk/grammar/${i.id}.json`));
const ar = index.items.map(i => json(`i18n/ar/grammar/${i.id}.json`)), arIndex = json('i18n/ar/grammar/index.json');
const own = t => PARTS.flatMap(p => t[p]).filter(x => !x.p.includes(':'));

/* ── Род слов: словарь курса, а чего там нет — проверенный список ── */
const gender = {};
for (const w of json('data/vocab/index.json').items) if (w.a) (gender[w.w] ??= new Set()).add(w.a);
for (const w of json('data/compounds/index.json').items) if (w.a) (gender[w.w] ??= new Set()).add(w.a);
const MORE = {
  der: 'Kunde Student Appetit Honig Eintritt Dank Reißverschluss Fahrer Verkäufer Staubsauger Fernseher Brief Kuchen Bus Schuh Aufzug Unterricht Drucker Vermieter Mieter Bäcker Schmetterling Tourismus Junge Weg Führerschein Ball Stift Hausschlüssel Opa Enkel Patient Schüler Ausweis Haustürschlüssel Küchentisch Küchenschrank Kleiderschrank Autoschlüssel Wohnungsschlüssel Apfelsaft Kinderarzt Freundschaftspreis Informationsabend Arbeitgeber Geburtstagskuchen Milchkaffee Apfelkuchen Schlüssel Tisch Balkon Garten Kühlschrank Unfall Sport Schrank Mann Spielplatz Bahnhof Zug Stuhl Park Hund Bruder Vater Wald Baum Tunnel Husten Chef Lehrer Kaffee Apfel Koffer Löffel Freund Arzt Film Tag Tee',
  die: 'Chefin Gesundheit Rechnung Möglichkeit Lieferung Arbeit Lust Tüte Karte Katze Zeit Milch Heizung Zeitung Information Sicherheit Einladung Reinigung Adresse Versicherung Universität Prüfung Krankheit Station Tasche Waschmaschine Brille Quittung Haustür Wohnungstür Handtasche Bushaltestelle Kinderärztin Einladungskarte Straßenbahn Zeitungsseite Gesundheitskarte Versicherungsnummer Arbeitszeit Hundehütte Kuchengabel Mülltonne Nachbarin Wand Stadt Post Apotheke U-Bahn Küche Tür Tochter Tante Freundin Lehrerin Schule Oma Mutter Bahn Frau Lampe Wohnung Frage Idee Schwester',
  das: 'Essen Spielzeug Öl Brötchen Tässchen Restaurant Buch Problem Fleisch Fahrrad Brot Mädchen Päckchen Kätzchen Häuschen Märchen Büchlein Kaninchen Ende Stadion Radio Autoradio Küchenradio Kinderzimmer Fahrradschloss Tageslicht Wörterbuch Arbeitsamt Krankenhaus Tischchen Sofa Meer Eis Foto Bett Kind Jahr Haus Kino Auto Baby Kleid Fenster Zimmer Handy'
};
MORE.die += ' Hitze Fahrt'; MORE.das += ' Alter'; MORE.der += ' Krieg';
// Действие стало предметом — всегда das
for (const w of 'Kochen Essen Rauchen Schwimmen Tanzen Putzen Lernen Trinken Waschen Lesen Warten Laufen Schlafen Schreiben Üben Wandern Parken Arbeiten Autofahren Umziehen Einkaufen Aufstehen Öffnen Backen Schneiden Zuhören'.split(' ')) MORE.das += ' ' + w;
for (const [a, words] of Object.entries(MORE)) for (const w of words.split(' ')) {
  assert(!gender[w] || gender[w].has(a), `${w}: в словаре ${[...gender[w] || []]}, здесь ${a}`);
  (gender[w] ??= new Set()).add(a);
}
// Что говорит артикль о роде: в именительном и в винительном
// Во множественном числе артикль всегда die
const MANY = new Set('Kinder Bücher Autos Schuhe Tische Häuser Wohnungen'.split(' '));
const NOM = { der: 'der', die: 'die', das: 'das', ein: 'der das', eine: 'die' };
// mein, dein, unser… меняются как ein
const likeEin = w => w.replace(/^(?:mein|dein|sein|kein|unser|ihr|euer|eur)(e[nmr]?)?$/, (m, e) => 'ein' + (e || ''));
const PREP = [[/\b(mit|bei|zu|von|aus|nach|seit) $/i, 'DAT'], [/\b(für|ohne|durch|gegen|um) $/i, 'AKK']];
const PLURAL = new Set('Lampen Autos Schuhe Kinder Bücher Häuser Lehrer Nachbarn Eltern Eier Äpfel Leute Möbel Haare Erdbeeren'.split(' '));
const AKK = { den: 'der', einen: 'der', keinen: 'der', meinen: 'der', die: 'die', eine: 'die', keine: 'die', meine: 'die', das: 'das', ein: 'das', kein: 'das', mein: 'das' };

// После mit, bei, zu и на вопрос «где?»
const DAT = { dem: 'der das', einem: 'der das', keinem: 'der das', meinem: 'der das', der: 'die', einer: 'die', keiner: 'die', meiner: 'die' };
const MANY_DAT = new Set('Kindern Hunden Büchern'.split(' '));
const GLUED = { im: 'dem', am: 'dem', zum: 'dem', beim: 'dem', vom: 'dem', zur: 'der', ins: 'das', ans: 'das' };
const DATIV = /^a2-(dativ:|wowohin:wo$|mein:mit$)/;

const LIFE = 40;
topics.forEach((t, n) => {
  const where = t.id;
  assert.deepEqual([t.repeat.length, t.mix.length, t.solo.length], [3, 5, 5], where);
  assert(t.carousel.length >= 10 && t.carousel.length <= 12, where + ': карусель');
  assert(own(t).length >= LIFE, `${where}: своих фраз ${own(t).length}, нужно ${LIFE}`);
  assert(t.more.length >= 3 && t.more.length <= 5 && t.table.length > 2 && t.term, where + ': подробнее');
  assert(t.table.every(r => r.length === t.table[0].length), where + ': таблица');
  assert(t.toon.length >= 4 && t.toon.length <= 7, where + ': мультик около 15 секунд');
  assert(t.lessons.length >= 1 && t.lessons.length <= 3, where);
  for (const l of t.lessons) assert(fs.existsSync(path.join(root, `lessons/${l.id.replace('-', '/lesson-')}/index.html`)), l.id);
  // со второй темы треть «Не перепутай» — из прошлых
  assert.equal(t.mix.filter(x => x.p.includes(':')).length, n ? 2 : 0, where + ': прошлые темы');
  assert(t.mix.some(x => x.k === 'm'), where + ': задание на понимание');

  // в мультике звучит то, что показано
  for (const f of t.toon) if (f.de) {
    const shown = f.t.map(c => (c.j ? '' : ' ') + c.s).join('').trim(), bare = v => v.replace(/[.?!]/g, '').trim();
    assert.equal(bare(shown), bare(f.de), where + ': кадр и озвучка');
  }

  const texts = own(t).filter(x => x.k !== 'm').map(x => x.de);
  assert.equal(new Set(texts).size, texts.length, where + ': повтор: ' + texts.filter((x, i) => texts.indexOf(x) !== i));
  // после ошибки и в разминке хватает других фраз
  for (const p of Object.keys(t.why).filter(p => !p.includes(':'))) assert(M.pool(t, p).length >= 4, `${where} ${p}: мало фраз`);

  for (const x of PARTS.flatMap(p => t[p])) {
    const say = `${where}: ${x.de}`;
    assert(t.why[x.p], say + ' — нет объяснения');
    assert(x.de.split(/\s+/).length <= 12, say + ' — длинно');
    assert(!/[А-Яа-яЁё]/.test(x.de) && !/ {2}|[{}|/~*^_&]|^!/.test(x.de), say);
    if (x.k === 'b') {
      assert.equal(M.judge(x, x.c.map(c => c[0])), 'own', say);
      const { good } = M.orders(x);
      for (const o of good) {
        const words = o.split('|').filter(w => !x.c.some(c => c[1] === 'c' && c[0] === w)), verb = x.c.find(c => /[vz]/.test(c[1])), late = verb[1] === 'z';
        assert.equal(words.indexOf(verb[0]), late ? words.length - 1 : M.opened(x) ? 0 : x.end === '.' || x.c.some(c => c[1] === 'q') ? 1 : 0, `${say} — глагол не на месте: ${o}`);
      }
      // после союза придаточного глагол последний и в самом образце
      if (/^(nachdem|bevor|während|bis|als|seit|indem|sodass|falls|da|weil|dass|wenn|ob|damit|obwohl)$/.test(x.c[0][0]) && x.c[0][1] === 'c') assert.equal(x.c.at(-1)[1], 'z', say + ' — глагол не в конце');
      if (/ (hätten?|hättest|hättet) /.test(x.de) && x.c.some(c => c[0] === 'sollen')) assert.equal(x.c.at(-1)[0], 'sollen', say + ' — sollen не в конце');
      for (const w of x.x || []) assert(!x.c.some(c => c[0] === w), say + ' — лишняя плашка совпала');
    }
    if (x.k === 'f' || x.k === 'm') assert.equal(new Set(x.o).size, x.o.length, say);
    if (x.k === 'f') assert(x.de === x.a + x.o[0] + x.z && x.o.length >= 2, say);
    if (x.k === 'c') {
      assert(x.cut.length && x.w.length - 1 <= 4 && x.cut.every(i => i < x.w.length - 1), say);
      assert(gender[x.w.join('')]?.has(x.art), `${say} — артикль`);
      assert(x.parts.split(' + ').pop().split(' ')[0] === x.art, `${say} — артикль не от последнего слова`);
    }
    // артикль в пропуске совпадает с родом слова, и только один вариант подходит
    // («который» смотрит назад, на слово перед запятой: проверка ниже)
    if (x.k === 'f' && !/^(b1-(relativ|genitiv|waswo)|a1-uhr|a2-dieser|b2-trotz|b2-stolz):/.test(x.p.includes(':') ? x.p : `${where}:${x.p}`)) {
      const noun = /^ ?([A-ZÄÖÜ][a-zäöüß]+)/.exec(x.z)?.[1], word = o => o.toLowerCase().split(' ').pop(), bareArt = o => GLUED[word(o)] || likeEin(word(o)), art = bareArt(x.o[0]);
      const own = x.p.split(':').pop(), home = x.p.includes(':') ? x.p : `${where}:${x.p}`, base = DATIV.test(home) || /^b2-nominal:(beim|nach|zum)$/.test(home) ? DAT : /^(a1-(akkusativ|nicht)|a2-(wowohin|perfekt|fuerohne|mein:wen))/.test(home) ? AKK : NOM, after = PREP.find(p => p[0].test(x.a));
      const map = after && !/wowohin/.test(home) ? { DAT, AKK }[after[1]] : base;
      const fits = (m, o) => (m[bareArt(o)] || '').split(' ').some(a => a && gender[noun].has(a));
      if (MANY_DAT.has(noun)) assert(map === DAT && art === 'den', say);
      else if (MANY.has(noun) && /^(der|die|das|eine?)$/.test(art)) assert(art === 'die' || art === 'eine', say);
      else if (home === 'a2-mein:sein') assert.equal(x.o.length, 2, say); // чьё — видно по хозяину
      else if (noun && (NOM[art] || AKK[art] || DAT[art])) {
        const nominative = own === 'wer' && art === 'der';
        assert(gender[noun], `${say} — рода «${noun}» нет в списках`);
        assert(fits(nominative ? NOM : map, x.o[0]), `${say} — «${noun}»: ${[...gender[noun]]}`);
        const same = x.o.filter(o => fits(nominative ? NOM : map, o));
        assert.equal(same.length, 1, `${say} — подходит не один вариант: ${same}`);
      }
      const full = /^(Der|Die|Das) $/.exec(x.a);
      if (full && /^[A-ZÄÖÜ]/.test(x.o[0]) && !MANY.has(x.o[0]) && !/ /.test(x.o[0])) assert(gender[x.o[0]]?.has(full[1].toLowerCase()), `${say} — артикль у «${x.o[0]}»`);
    }
  }

  // Хвостик прилагательного после der, die, das
  if (where === 'a2-adjektiv') for (const x of own(t).filter(x => x.k === 'f')) {
    const m = /\b(der|die|das|den|dem) $/i.exec(x.a), noun = /^ ([A-ZÄÖÜ][a-zäöüß]+)/.exec(x.z)?.[1], say = `${where}: ${x.de}`;
    if (x.p === 'ist') { assert(!m && !noun, say); continue; }
    const a = m[1].toLowerCase(), many = a === 'die' && PLURAL.has(noun);
    if (!many) assert(gender[noun], say + ' — нет рода: ' + noun);
    const g = many ? '' : [...gender[noun]][0], plain = !many && a === g;
    assert(many || plain || (a === 'den' && g === 'der') || (a === 'dem' && g !== 'die') || (a === 'der' && g === 'die' && x.p === 'dem'), say + ' — артикль');
    assert(x.o[0].endsWith(plain ? 'e' : 'en') && !(plain && x.o[0].endsWith('en')), say + ' — хвостик');
    assert.equal(x.p, many ? 'viele' : plain ? 'e' : a === 'den' ? 'den' : 'dem', say + ' — узор');
  }

  // После ein, mein, kein хвостик показывает род
  if (where === 'a2-adjein') for (const x of own(t).filter(x => x.k === 'f')) {
    const m = likeEin((/(\S+) $/.exec(x.a) || [])[1].toLowerCase()), noun = /^ ([A-ZÄÖÜ][a-zäöüß]+)/.exec(x.z)[1], say = `${where}: ${x.de}`;
    const many = m === 'eine' && PLURAL.has(noun);
    assert(many || gender[noun], say + ' — нет рода: ' + noun);
    const g = many ? '' : [...gender[noun]][0];
    const [tail, pat] = many ? ['en', 'viele'] : m === 'ein' ? { der: ['er', 'er'], das: ['es', 'es'] }[g] || [] : m === 'eine' && g === 'die' ? ['e', 'e']
      : (m === 'einen' && g === 'der') || (m === 'einem' && g !== 'die') || (m === 'einer' && g === 'die') ? ['en', 'en'] : [];
    assert(tail && x.p === pat, say + ' — артикль или узор');
    assert.equal(/(en|er|es|e)$/.exec(x.o[0])[1], tail, say + ' — хвостик');
  }
  // У каждого «кто» своё -ся
  if (where === 'a2-sich') for (const x of own(t).filter(x => x.k === 'f')) {
    const s = x.a + x.z, i = x.p === 'mir' ? 1 : 0;
    const want = /\bich\b/i.test(s) ? ['mich', 'mir'][i] : /\bdu\b|^Beeil /.test(s) ? ['dich', 'dir'][i] : /\bwir\b/i.test(s) ? 'uns' : /\bihr\b|^Setzt /.test(s) ? 'euch' : 'sich';
    assert.equal(x.o[0], want, `${where}: ${x.de}`);
  }

  // Чей? der и das — des и -s, die и «их много» — der
  if (where === 'b1-genitiv') for (const x of own(t).filter(x => x.k === 'f' && x.p !== 'name')) {
    const say = `${where}: ${x.de}`, [, det, noun] = /(\S+) ([A-ZÄÖÜ][a-zäöüß]+)/.exec(x.p === 's' ? /(\S+) $/.exec(x.a)[1] + ' ' + x.o[0] : x.o[0] + x.z);
    const bare = [noun.replace(/es$/, ''), noun.replace(/s$/, '')].find(w => w !== noun && gender[w] && !gender[w].has('die'));
    assert(/^(Wegen|Trotz|Während) $/.test(x.a) === (x.p === 'wegen'), say + ' — узор');
    if (/es$/.test(det)) assert(bare, say + ' — нужно слово с der или das и -s');
    else assert(/^(der|meiner|unserer)$/.test(det) && (PLURAL.has(noun) || gender[noun]?.has('die')), say + ' — нужно слово с die или много');
  }
  // Без артикля хвостик как у артикля
  if (where === 'b1-ohneart') for (const x of own(t).filter(x => x.k === 'f')) {
    const noun = /^ ([A-ZÄÖÜ][a-zäöüß]+)/.exec(x.z)[1], say = `${where}: ${x.de}`, many = x.p === 'viele';
    assert(many ? PLURAL.has(noun) : gender[noun], say + ' — нет рода: ' + noun);
    const g = many ? '' : [...gender[noun]][0], dat = /\b(mit|bei) $/i.test(x.a);
    assert.equal(dat, x.p === 'mit', say + ' — узор');
    const want = many ? 'e' : dat ? (g === 'die' ? 'er' : 'em') : g === 'die' ? 'e' : g === 'das' ? 'es' : x.p === 'en' ? 'en' : 'er';
    assert.equal(/(en|em|er|es|e)$/.exec(x.o[0])[1], want, say + ' — хвостик');
    if (!dat && !many) assert.equal(x.p, want, say + ' — узор');
  }
  // Лишнее -n: только не на вопрос «кто?»
  if (where === 'b1-ndekl') for (const x of own(t).filter(x => x.k === 'f')) {
    const say = `${where}: ${x.de}`, bare = /^(Mein|Unser|Der|Wie heißt der|Guten Tag,|) ?$/.test(x.a);
    assert.equal(!/(n|en)$/.test(x.o[0]), bare, say);
    assert(x.p === 'herr' || bare === (x.p === 'wer'), say + ' — узор');
  }

  // Спящий и сваренный: -end делает сам, форма с ge- — уже сделано; хвостик по роду
  if (where === 'b2-partizip') for (const x of own(t).filter(x => x.k === 'f')) {
    const say = `${where}: ${x.de}`, active = /end(e|er|es|en)$/.test(x.o[0]), noun = /^ ([A-ZÄÖÜ][a-zäöüß]+)/.exec(x.z)?.[1];
    if (x.p === 'end' || x.p === 'ge') assert.equal(active, x.p === 'end', say);
    if (x.p !== 'tail') continue;
    const g = [...gender[noun] || []][0], det = (/(\S+) $/.exec(x.a) || [])[1];
    const want = /^(einen|einem)$/.test(det) ? 'en' : { der: 'er', die: 'e', das: 'es' }[g];
    assert(want && /(en|er|es|e)$/.exec(x.o[0])[1] === want, say + ' — хвостик');
  }

  // «Наверняка, возможно, говорят»: слово в пропуске отвечает переводу
  if (where === 'b2-vermutung') for (const x of own(t).filter(x => x.k === 'f' && x.p !== 'war')) {
    const want = { muss: /^muss$/, koennte: /^könnten?$/, kann: /^kann/, soll: /^soll$/ }[x.p];
    const said = { muss: /наверняка/i, koennte: /возможно/i, kann: /не мо(жет|гут)/i, soll: /говорят/i }[x.p];
    assert(want.test(x.o[0]) && said.test(x.ru), `${where}: ${x.de} — перевод не выдаёт нужное слово`);
  }
  // Чужие слова об одном человеке — sei, habe, -e; о многих — seien, hätten, kämen
  if (where === 'b2-konj1') for (const x of own(t).filter(x => x.k === 'f')) {
    const ok = { sei: /^sei$/, habe: /^habe$/, e: /e$/, wie: /^(seien|hätten|kämen)$/, war: /^(sei|habe|ge.+)$/ }[x.p];
    assert(ok.test(x.o[0]), `${where}: ${x.de} — форма`);
  }

  // Час — um, день — am, месяц и время года — im
  if (where === 'a1-uhr') for (const x of own(t).filter(x => x.k === 'f')) {
    const next = /^ ([A-Za-zäöüß]+)/.exec(x.z)[1], say = `${where}: ${x.de}`, o = x.o[0].toLowerCase();
    if (x.p === 'am') assert(o === 'am' && /(tag|woch|Abend|Morgen|Wochenende)/.test(next), say);
    if (x.p === 'im') assert(o === 'im' && /^(Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember|Frühling|Sommer|Herbst|Winter)$/.test(next), say);
    if (x.p === 'um') assert(o === 'um' && /^(eins|acht|neun|zehn|zwölf|halb|wie)$/.test(next), say);
    if (x.p === 'nacht') assert(o === 'in der' && next === 'Nacht', say);
  }
  // Dieser, jeder, welcher: конец как у der, die, das
  if (where === 'a2-dieser') for (const x of own(t).filter(x => x.k === 'f')) {
    const noun = /^ ([A-ZÄÖÜ][a-zäöüß]+)/.exec(x.z)[1], say = `${where}: ${x.de}`, g = [...gender[noun] || []][0], end = /(er|es|en|em|e)$/.exec(x.o[0])[1];
    if (x.p === 'viele') { assert(end === 'e', say); continue; }
    const want = { wer: { der: 'er', die: 'e', das: 'es' }, wen: { der: 'en', die: 'e', das: 'es' }, mit: { der: 'em', die: 'er', das: 'em' } }[x.p][g];
    assert.equal(end, want, say + ' — нет рода или не тот конец');
  }
  // Trotz, während, statt: des со словом на -s, der со словом на die и с «много»
  if (where === 'b2-trotz') for (const x of own(t).filter(x => x.k === 'f')) {
    const m = /(?:trotz|während|statt|innerhalb|aufgrund) (des|der|eines|einer|seines) ([A-ZÄÖÜ][a-zäöüß]+)/i.exec(x.de), say = `${where}: ${x.de}`;
    assert(m, say);
    if (/s$/.test(m[1])) assert(/s$/.test(m[2]) && [m[2].slice(0, -1), m[2].slice(0, -2)].some(w => gender[w] && !gender[w].has('die')), say + ' — des');
    else assert(gender[m[2]]?.has('die') || /^(Schmerzen|Blumen|Ferien)$/.test(m[2]), say + ' — der');
  }
  // Чей: хозяин он или das — dessen, она или их много — deren
  if (where === 'b1-waswo') for (const x of own(t).filter(x => x.k === 'f' && /^(dessen|deren|was|wo)$/.test(x.p))) {
    const say = `${where}: ${x.de}`, noun = /([A-ZÄÖÜ][a-zäöüß]+), $/.exec(x.a)?.[1];
    assert.equal(x.o[0], x.p, say);
    if (x.p === 'dessen') assert(gender[noun] && !gender[noun].has('die') && !/^Die /.test(x.a), say + ' — хозяин');
    if (x.p === 'deren') assert(gender[noun]?.has('die') || /^(Die|Das ist die) /.test(x.a), say + ' — хозяин');
  }
  // Уже готово — ist, как раз сейчас — wird
  if (where === 'b2-zustand') for (const x of own(t).filter(x => x.k === 'f')) {
    const want = { ist: /^(ist|sind)$/, wird: /^(wird|werden)$/, war: /^(war|waren)$/, wurde: /^(wurde|wurden)$/ }[x.p];
    assert(want.test(x.o[0]) && (x.p === 'ist') <= !/gerade/.test(x.de) && (x.p === 'wird') <= !/schon/.test(x.de), `${where}: ${x.de} — готово или делают`);
  }
  // Слово и предлог: пара всегда одна и та же
  if (where === 'b2-stolz') for (const x of own(t).filter(x => x.k === 'f')) {
    const pair = { auf: /stolz|neugierig|Lust/, mit: /zufrieden|fertig|verheiratet/, vor: /Angst/, fuer: /wichtig|bekannt|verantwortlich/, von: /abhängig|begeistert|müde/, an: /Interesse|reich|schuld/ }[x.p];
    assert(pair.test(x.a) && x.o[0] === x.p.replace('ue', 'ü'), `${where}: ${x.de} — пара`);
  }

  // «Который»: род — у слова перед запятой, форма — по роли внутри
  if (where === 'b1-relativ') for (const x of own(t).filter(x => x.k === 'f' && /^(der|die|das|den|dem|denen)$/.test(x.o[0]))) {
    const noun = /([A-ZÄÖÜ][a-zäöüß]+), (?:\S+ )?$/.exec(x.a)?.[1], prep = /, \S+ $/.test(x.a), say = `${where}: ${x.de}`;
    const many = x.p === 'viele';
    assert(noun && (many || gender[noun]), say + ' — нет рода: ' + noun);
    const g = many ? 'viele' : [...gender[noun]][0], role = prep ? 2 : many || x.p === 'wer' ? 0 : 1;
    const want = { der: ['der', 'den', 'dem'], die: ['die', 'die', 'der'], das: ['das', 'das', 'dem'], viele: ['die', 'die', 'denen'] }[g][role];
    assert.equal(x.o[0], want, say);
    assert.equal(prep, x.p === 'mit' || (many && want === 'denen'), say + ' — узор');
  }

  // Карусель: от фразы к фразе меняется один кусок (артикль меняется вместе со словом)
  const bits = x => (x.k === 'b' ? [x.c.filter(c => /[vez]/.test(c[1])).map(c => c[0]).join('+'), ...x.c.filter(c => !/[vez]/.test(c[1])).map(c => c[0])]
    : x.k === 'f' ? (x.a + x.z).trim().split(/\s+/).filter(w => !/^(der|die|das|den|dem)$/i.test(w)) : null);
  t.carousel.slice(1).forEach((x, i) => {
    const a = bits(t.carousel[i]), b = bits(x);
    // новый узор может начать новую цепочку
    if (!a || !b || t.carousel[i].k !== x.k || t.carousel[i].p !== x.p) return;
    const fresh = b.filter(w => !a.includes(w));
    assert(fresh.length <= 1 && Math.abs(a.length - b.length) <= 1, `${where}: меняется не один кусок: «${t.carousel[i].de}» → «${x.de}»`);
  });

  // Украинский: то же строение, всё переведено
  const shape = v => JSON.parse(JSON.stringify(v, (k, y) => (['ru', 'q', 'title', 'rule', 'note', 'term', 'more', 'table', 'why', 'c', 't', 'g'].includes(k) && k !== 'c' ? (Array.isArray(y) ? y.length : undefined) : k === 'c' && typeof y === 'string' ? undefined : k === 'o' && y.some(s => /[А-Яа-яіїє]/.test(s)) ? y.length : y)));
  assert.deepEqual(shape(uk[n]), shape(t), where + ': украинский другой формы');
  const strings = v => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);
  for (const s of strings(uk[n])) assert(!/[ыэъё]/i.test(s), `${where} uk: ${s}`);
  const ruText = [t.rule, t.note, t.term, ...t.more, ...Object.values(t.why), ...t.toon.map(f => f.c)];
  const ukText = [uk[n].rule, uk[n].note, uk[n].term, ...uk[n].more, ...Object.values(uk[n].why), ...uk[n].toon.map(f => f.c)];
  ruText.forEach((s, i) => { if (s && s.length > 40) assert.notEqual(s, ukText[i], `${where} uk не переведено: ${s}`); });
  // Арабский: то же строение, без кириллицы, немецкие слова в пояснениях те же
  const shapeAr = v => shape(JSON.parse(JSON.stringify(v, (k, y) => (k === 'o' && y.some(s => /[\u0600-\u06ff]/.test(s)) ? y.map(() => 'о') : y))));
  assert.deepEqual(shapeAr(ar[n]), shape(t), where + ': арабский другой формы');
  for (const s of strings(ar[n])) assert(!/\p{Script=Cyrillic}/u.test(s), `${where} ar: ${s}`);
  // Термины — только в «Подробнее»
  for (const s of [t.title, t.rule, t.note, ...Object.values(t.why), ...t.toon.map(f => f.c)]) {
    assert(!/akkusativ|dativ|nominativ|imperativ|винительн|именительн|падеж|модальн|инфинитив/i.test(s || ''), `${where}: термин — ${s}`);
    assert((s || '').split(/[.!?:](?:\s|$)/).every(p => p.split(/\s+/).filter(w => /[\p{L}]/u.test(w)).length <= 12), `${where}: предложение длиннее 12 слов — ${s}`);
  }
});
assert.deepEqual(ukIndex.items.map(i => i.id), index.items.map(i => i.id));
assert.deepEqual(arIndex.items.map(i => [i.id, i.g, i.mark]), index.items.map(i => [i.id, i.g, i.mark]));
assert(!/\p{Script=Cyrillic}/u.test(JSON.stringify(arIndex)));
assert(index.groups.every(g => index.items.some(i => i.g === g.id)), 'пустых подвкладок нет');

/* ── Порядок слов ── */
const find = de => topics.flatMap(own).find(x => x.de === de);
const heute = find('Heute trinke ich Kaffee.');
for (const [order, verdict] of [['heute trinke ich Kaffee', 'own'], ['ich trinke heute Kaffee', 'good'], ['Kaffee trinke ich heute', 'good'],
  ['ich trinke Kaffee heute', 'loose'], ['heute ich trinke Kaffee', 'wrong'], ['trinke ich heute Kaffee', 'wrong'], ['heute trinke Kaffee ich', 'wrong']]) assert.equal(M.judge(heute, order.split(' ')), verdict, order);
const kann = find('Ich kann heute nicht kommen.');
assert.equal(M.judge(kann, ['ich', 'kann', 'nicht', 'kommen', 'heute']), 'wrong');
assert.equal(M.judge(kann, ['heute', 'kann', 'ich', 'nicht', 'kommen']), 'good');

const weil = find('Ich warte hier, weil der Zug gleich ankommt.');
for (const [order, verdict] of [['weil|der Zug|gleich|ankommt', 'own'], ['weil|gleich|der Zug|ankommt', 'good'], ['weil|der Zug|ankommt|gleich', 'wrong'], ['weil|ankommt|der Zug|gleich', 'wrong']]) assert.equal(M.judge(weil, order.split('|')), verdict, order);
assert.equal(M.judge(find('Ich glaube, dass er morgen kommt.'), ['dass', 'morgen', 'er', 'kommt']), 'wrong');

const mir = find('Mein Mann hilft mir oft.');
for (const [order, verdict] of [['oft|hilft|mir|mein Mann', 'good'], ['oft|hilft|mein Mann|mir', 'good'], ['mir|hilft|mein Mann|oft', 'wrong'], ['mein Mann|mir|hilft|oft', 'wrong']]) assert.equal(M.judge(mir, order.split('|')), verdict, order);
const mich = find('Morgen treffe ich mich mit Anna.');
for (const [order, verdict] of [['ich|treffe|mich|morgen|mit Anna', 'good'], ['ich|treffe|morgen|mich|mit Anna', 'wrong'], ['morgen|treffe|mich|ich|mit Anna', 'wrong']]) assert.equal(M.judge(mich, order.split('|')), verdict, order);

const gut = find('Ich kenne einen Arzt, der gut ist.');
assert.equal(M.judge(gut, ['gut', 'der', 'ist']), 'wrong');
const zu = find('Ich hoffe, dich bald zu sehen.');
assert(!zu || M.judge(zu, ['dich', 'bald', 'sehen', 'zu']) === 'wrong');
const um = find('Ich lerne Deutsch, um hier zu arbeiten.');
for (const [order, verdict] of [['um|hier|zu|arbeiten', 'own'], ['um|zu|arbeiten|hier', 'wrong'], ['hier|um|zu|arbeiten', 'wrong']]) assert.equal(M.judge(um, order.split('|')), verdict, order);
const passiv = find('Die Rechnung muss heute bezahlt werden.');
for (const [order, verdict] of [['heute|muss|die Rechnung|bezahlt|werden', 'good'], ['die Rechnung|muss|heute|werden|bezahlt', 'wrong']]) assert.equal(M.judge(passiv, order.split('|')), verdict, order);

for (const [de, order, verdict] of [
  ['Wir hätten das nie geglaubt.', 'das|hätten|wir|nie|geglaubt', 'good'],
  ['Wir hätten den Arzt fragen sollen.', 'wir|hätten|den Arzt|sollen|fragen', 'wrong'],
  ['Falls es regnet, bleiben wir zu Hause.', 'wir|bleiben|zu Hause', 'wrong'],
  ['Nachdem ich geduscht habe, frühstücke ich.', 'ich|frühstücke', 'wrong'],
  ['Je mehr ich lese, desto mehr verstehe ich.', 'desto mehr|ich|verstehe', 'wrong'],
  ['Ich dusche, bevor ich arbeite.', 'bevor|arbeite|ich', 'wrong']]) assert.equal(M.judge(find(de), order.split('|')), verdict, order);

/* ── Разминка ── */
const now = new Date(2026, 11, 31, 12).getTime(), DAY = 86400000, day = Review.today(now);
const two = topics.slice(0, 2), prog = { t: {}, p: {} };
for (const t of two) for (const p of Object.keys(t.why).filter(p => !p.includes(':'))) prog.p[t.id + ':' + p] = M.answer(undefined, p !== 'frage', now);
assert.equal(prog.p['a1-verb2:zeit'].d, Review.addDays(day, 1));
let shown = [];
for (let d = 1; d <= 3; d++) {
  const at = now + d * DAY, list = M.warmup(two, prog, Review.today(at));
  assert.equal(list.length, 12);
  assert.equal(new Set(list.map(o => o.x.de)).size, 12, 'в разминке повтор');
  assert(list.every((o, i) => !i || o.topic + o.x.p !== list[i - 1].topic + list[i - 1].x.p), 'один узор подряд');
  assert(!list.some(o => shown.includes(o.x.de)), 'день ' + d + ': те же фразы');
  shown.push(...list.map(o => o.x.de));
  for (const o of list) { const k = o.topic + ':' + o.x.p; prog.p[k] = M.answer(prog.p[k], true, at); }
}
assert.equal(M.warmup(topics.slice(0, 1), { p: {} }, day).length, 12, 'хватает и одной темы');
// Срок растёт раз в день, ошибка возвращает узор завтра
let rec = M.answer(undefined, true, now);
const same = M.answer(rec, true, now);
assert.deepEqual([same.b, same.d, same.n], [rec.b, rec.d, 2]);
rec = M.answer(rec, true, now + DAY);
assert.equal(rec.d, Review.addDays(day, 1 + Review.INTERVALS[2]));
rec = M.answer(rec, false, now + DAY);
assert.deepEqual([rec.b, rec.d], [0, Review.addDays(day, 2)]);
// После ошибки — тот же узор и другая фраза
const used = new Set([heute.de]), back = M.another(topics[0], 'zeit', used);
assert(back.p === 'zeit' && back.de !== heute.de);

/* ── Вес: страница и тема без звука, сжатые, как их отдаёт GitHub Pages ── */
const gz = f => require('node:zlib').gzipSync(fs.readFileSync(path.join(root, f))).length;
const html = fs.readFileSync(path.join(root, 'grammar.html'), 'utf8');
const files = ['grammar.html', 'i18n/uk/ui.js', 'data/access.json', 'data/grammar/index.json', ...[...html.matchAll(/(?:src|href)="((?:js|css)\/[^"?]+)/g)].map(m => m[1])];
const page = files.reduce((s, f) => s + gz(f), 0), heavy = Math.max(...index.items.map(i => gz(`data/grammar/${i.id}.json`)));
assert(page + heavy < 200 * 1024, `страница и тема: ${Math.round((page + heavy) / 1024)} КБ`);
console.log(`PASS ${topics.length} grammar topics, ${topics.flatMap(own).length} phrases; page with a topic ${Math.round((page + heavy) / 1024)} KB`);
