/* ═══════════════════════════════════════════════
   js/grammar-model.js — раздел «Грамматика»: правила без экрана

   Проверка порядка слов, выбор фраз для разминки, прогресс. Этим же
   кодом пользуются сборка (tools/grammar/build.js) и tools/test_grammar.js.

   Фраза темы (data/grammar/<id>.json) — { p: узор, k: вид, de, ru, … }:
     k «b» — собрать из плашек: c = [[текст, роль]…], end — знак, pre — готовое
             начало, x — лишние плашки. Роли: v глагол, s кто делает, e конец
             рамки, c союз без места, q вопросительное слово, z глагол в самом конце (после weil и dass),
             m всё остальное; «f» — может стоять в
             любом месте середины, «n» — вперёд не выходит, порядок твёрдый;
     k «f» — выбрать: a + o[0] + z, верный вариант всегда первый;
     k «m» — понять: q — вопрос, o — ответы, верный первый;
     k «c» — разрезать слово: w — куски, cut — после каких кусков резать.

   Хранилище dm_grammar (облако — ProgressModel.extra):
     t: { тема: { s — сколько шагов пройдено, d — когда закончена } }
     p: { «тема:узор»: { b, d, t, n, s } } — как в js/review.js, только
        повторяется не предложение, а узор: n выбирает следующую фразу.
   ═══════════════════════════════════════════════ */
const GrammarModel = (() => {
  const KEY = 'dm_grammar';
  const WARM = 12;          // фраз в разминке
  const RETURN_AFTER = 3;   // через сколько фраз возвращается ошибка
  const STEPS = 6;

  const has = (part, flag) => part[1].includes(flag);
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  function join(x, words) {
    const s = words.join(' ') + x.end;
    return x.pre ? x.pre + ' ' + s : cap(s);
  }

  function permutations(list) {
    if (list.length < 2) return [list];
    return list.flatMap((one, i) => permutations(list.filter((_, j) => j !== i)).map(rest => [one, ...rest]));
  }

  // «Wenn es regnet, …»: придаточное уже заняло первое место, дальше глагол
  const opened = x => /^(Wenn|Als|Weil|Nachdem|Bevor|Während|Bis|Seit|Je|Falls|Da) .*,$/.test(x.pre || '');

  /* Верные порядки одной фразы. good — без оговорок: порядок середины как в
     образце, «свободные» куски где угодно. loose — середина переставлена
     иначе: поймут, но обычно говорят не так. */
  function orders(x) {
    const parts = x.c, pick = f => parts.filter(p => has(p, f));
    const lead = pick('c'), ask = pick('q'), verb = pick('v'), who = pick('s'), end = pick('e'), last = pick('z');
    const mid = parts.filter(p => /^[mfn]+$/.test(p[1]));
    const good = new Set(), loose = new Set(), text = list => list.map(p => p[0]).join('|');
    const fixed = mid.some(p => has(p, 'n'));
    // mir, mich, sich — сразу после глагола и «кто»; перед именем даже раньше «кто»
    const small = p => /^(mich|mir|dich|dir|sich|uns|euch|ihn|ihm|ihnen|Ihnen)$/.test(p[0]);
    const named = who.length && !/^(ich|du|er|sie|es|wir|ihr|Sie|man|wer|was|das|der|die)$/.test(who[0][0]);
    function add(before, after) {
      after = [...after.filter(small), ...after.filter(p => !small(p))];
      if (named && before.at(-1) === who[0] && (before.length > 1 || last.length) && after.length && small(after[0]))
        good.add(text([...lead, ...before.slice(0, -1), after[0], ...who, ...after.slice(1), ...end, ...last]));
      const strict = after.filter(p => !has(p, 'f')), key = m => text([...lead, ...before, ...m, ...end, ...last]);
      for (const m of fixed ? [after] : permutations(after)) {
        const same = m.filter(p => !has(p, 'f')).every((p, i) => p === strict[i]);
        (same ? good : loose).add(key(m));
      }
    }
    if (last.length) {
      add(who, mid);
      // «weil gleich der Zug ankommt»: перед именем — можно, перед ich, er, es — нет
      if (named) for (const first of mid) if (!has(first, 'n') && !small(first)) {
        (has(first, 'f') ? good : loose).add(text([...lead, first, ...who, ...mid.filter(p => p !== first), ...end, ...last]));
      }
    } else if (ask.length) add([...ask, ...verb, ...who], mid);
    // вопрос «да или нет» и просьба начинаются с глагола
    else if (x.end !== '.' || opened(x)) add([...verb, ...who], mid);
    else {
      add([...who, ...verb], mid);
      for (const first of mid) if (!has(first, 'n')) add([first, ...verb, ...who], mid.filter(p => p !== first));
    }
    good.forEach(k => loose.delete(k));
    return { good, loose };
  }
  const own = x => x.c.map(p => p[0]).join('|');

  // «own» — как в образце, «good» — тоже верно, «loose» — поймут, «wrong»
  function judge(x, words) {
    const key = words.join('|');
    if (key === own(x)) return 'own';
    const o = orders(x);
    return o.good.has(key) ? 'good' : o.loose.has(key) ? 'loose' : 'wrong';
  }

  /* ── прогресс ── */
  const object = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  function read() {
    let v = null;
    try { v = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { /* битая запись */ }
    v = object(v);
    return { t: { ...object(v.t) }, p: { ...object(v.p) } };
  }
  function write(v) {
    try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* приватный режим */ }
    if (typeof Progress !== 'undefined') Progress.notify();
  }

  /* Ответ по узору. Ступень растёт, только когда пришёл срок: вторая разминка
     за день не отодвигает повторение. Ошибка возвращает узор завтра. */
  function answer(rec, good, now) {
    const R = typeof Review !== 'undefined' ? Review : require('./review.js');
    const day = R.today(now);
    if (!rec || !good || rec.d <= day) return R.schedule(rec, good, day, now);
    return { ...rec, t: now, n: rec.n + 1 };
  }

  // Все фразы узора: сначала новые (extra), потом знакомые по теме
  const pool = (topic, pat) => [...topic.extra, ...topic.solo, ...topic.carousel].filter(x => x.p === pat);

  /* Разминка: сначала узоры, которым пора, потом самые близкие к сроку. Каждый
     круг берёт по одной фразе от узора, рядом одинаковых узоров нет. */
  function warmup(topics, prog, day) {
    const pats = topics.flatMap(t => Object.keys(t.why).filter(p => !p.includes(':')).map(p => ({ t, p, r: prog.p[t.id + ':' + p] })));
    const rank = o => (o.r ? o.r.d : '0');
    pats.sort((a, b) => (rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : (a.r ? a.r.b : 0) - (b.r ? b.r.b : 0)));
    const due = pats.filter(o => rank(o) <= day), first = (due.length > WARM ? due : pats).slice(0, WARM), out = [];
    for (let round = 0; out.length < WARM && round < WARM && first.length; round++) {
      for (const o of first) {
        const all = pool(o.t, o.p);
        if (out.length < WARM && round < all.length) out.push({ topic: o.t.id, x: all[((o.r ? o.r.n : 0) + round) % all.length] });
      }
    }
    return out;
  }

  // Другая фраза того же узора, которой в этом занятии ещё не было
  const another = (topic, pat, used) => pool(topic, pat).find(x => !used.has(x.de)) || null;

  return { KEY, WARM, RETURN_AFTER, STEPS, cap, join, opened, orders, own, judge, read, write, answer, pool, warmup, another };
})();
if (typeof module !== 'undefined') module.exports = GrammarModel;
