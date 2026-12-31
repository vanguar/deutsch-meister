/* Pure, versioned merge rules. Kept in sync with api/progress_state.py. */
const ProgressModel = (() => {
  const object = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {};
  const number = x => Number.isFinite(Number(x)) ? Math.max(0, Number(x)) : 0;
  const union = (a, b) => [...new Set([...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])])];
  function maxMap(a, b) {
    a = object(a); b = object(b);
    return Object.fromEntries(union(Object.keys(a), Object.keys(b)).sort().map(k => [k, Math.max(number(a[k]), number(b[k]))]));
  }
  function days(p) {
    const out = new Set((p.activeDays || []).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)));
    if (!p.activeDays && /^\d{4}-\d{2}-\d{2}$/.test(p.lastActive || '')) {
      const end = Date.parse(p.lastActive + 'T12:00:00Z');
      for (let i = 0; i < Math.min(36600, Math.max(1, number(p.streak))); i++) out.add(new Date(end - i * 86400000).toISOString().slice(0, 10));
    }
    return [...out].sort();
  }
  function global(a = {}, b = {}) {
    const xpEvents = maxMap(a.xpEvents, b.xpEvents);
    const sum = m => Object.values(object(m)).reduce((s, n) => s + number(n), 0);
    const base = p => Math.max(number(p.xpBase), number(p.xp) - sum(p.xpEvents));
    const xpBase = Math.max(base(a), base(b));
    const activeDays = union(days(a), days(b)).sort();
    const lastActive = activeDays.at(-1) || null;
    let streak = 0;
    if (lastActive) {
      const set = new Set(activeDays), end = Date.parse(lastActive + 'T12:00:00Z');
      while (set.has(new Date(end - streak * 86400000).toISOString().slice(0, 10))) streak++;
    }
    return { ...a, ...b, schema: 2, xpBase, xpEvents, xp: xpBase + sum(xpEvents), activeDays, lastActive, streak,
      completedLessons: union(a.completedLessons, b.completedLessons).sort(), lessonScores: maxMap(a.lessonScores, b.lessonScores) };
  }
  function status(a = {}, b = {}) {
    const ta = number(a.statusTs ?? a.ts), tb = number(b.statusTs ?? b.ts);
    // Legacy ties keep known; an explicit later 'new' always wins.
    const winner = tb > ta || (tb === ta && b.status === 'known') ? b : a;
    return { status: winner.status || 'new', statusTs: Math.max(ta, tb) };
  }
  function vocab(a = {}, b = {}) {
    const out = {};
    union(Object.keys(a), Object.keys(b)).forEach(k => {
      const clean = v => typeof v === 'object' && v ? v : { status: v ? 'known' : 'new', statusTs: 0 };
      out[k] = status(clean(a[k]), clean(b[k]));
    });
    return out;
  }
  function driving(a = {}, b = {}) {
    const out = {};
    union(Object.keys(a), Object.keys(b)).forEach(k => {
      const x = object(a[k]), y = object(b[k]);
      const seen = union(x.seen, y.seen).sort((i,j) => i-j);
      out[k] = { n: Math.max(number(x.n), number(y.n), seen.length), done: !!(x.done || y.done), seen };
    });
    return out;
  }
  function exam(a = {}, b = {}) {
    const base = p => p.base || { tries: number(p.tries), passed: number(p.passed), best: p.best, last: p.last };
    const ba = base(a), bb = base(b), legacy = { tries: Math.max(number(ba.tries), number(bb.tries)), passed: Math.max(number(ba.passed), number(bb.passed)) };
    const records = { ...object(a.records), ...object(b.records) };
    const values = Object.values(records);
    const bests = [ba.tries ? ba.best : null, bb.tries ? bb.best : null, ...values.map(v => v.points)].filter(v => v != null).map(number);
    legacy.best = bests.length ? Math.min(...bests) : 0;
    legacy.last = number(bb.last?.ts) > number(ba.last?.ts) ? bb.last : ba.last;
    const last = [...values, legacy.last].filter(Boolean).sort((x,y) => number(y.ts) - number(x.ts))[0] || null;
    return { base: legacy, records, tries: legacy.tries + values.length, passed: legacy.passed + values.filter(v => v.passed).length, best: legacy.best, last };
  }
  // Повторение слов (dm_review, js/review.js): { слово: { b, d, t, n, s? } }.
  // Побеждает более поздний ответ (t), при равенстве — запись с большим n;
  // n — максимум, s (день первого ответа) — самый ранний. Битые записи
  // отбрасываются, чтобы мусор из одного устройства не ушёл на другие.
  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  function reviewRec(r) {
    r = object(r);
    const b = Math.trunc(number(r.b));
    if (b > 6 || !DAY.test(r.d || '')) return null;
    const rec = { b, d: r.d, t: Math.trunc(number(r.t)), n: Math.trunc(number(r.n)) };
    if (DAY.test(r.s || '')) rec.s = r.s;
    return rec;
  }
  function review(a = {}, b = {}) {
    a = object(a); b = object(b);
    const out = {};
    union(Object.keys(a), Object.keys(b)).sort().forEach(k => {
      const x = reviewRec(a[k]), y = reviewRec(b[k]);
      if (!x || !y) { if (x || y) out[k] = x || y; return; }
      const rec = { ...(y.t > x.t || (y.t === x.t && y.n > x.n) ? y : x), n: Math.max(x.n, y.n) };
      const s = [x.s, y.s].filter(Boolean).sort()[0];
      if (s) rec.s = s; else delete rec.s;
      out[k] = rec;
    });
    return out;
  }
  // Тест Leben in Deutschland (dm_lid, js/lid.js):
  //   q: { id: { c, w, l, t } } — верно/неверно всего, последний ответ (1/0), время;
  //   x: { <время>: { s, n, land } } — пробные экзамены.
  // Вопрос: последний ответ — по t, счётчики — максимум. Экзамены — объединение
  // (хранятся последние 50). Битые записи отбрасываются.
  const ID = /^[a-z]{1,2}-\d{2,3}$/;
  function lid(a = {}, b = {}) {
    a = object(a); b = object(b);
    const qa = object(a.q), qb = object(b.q), q = {};
    union(Object.keys(qa), Object.keys(qb)).sort().forEach(k => {
      if (!ID.test(k)) return;
      const rec = r => { r = object(r); return { c: Math.trunc(number(r.c)), w: Math.trunc(number(r.w)), l: number(r.l) ? 1 : 0, t: Math.trunc(number(r.t)) }; };
      const has = r => r && typeof r === 'object' && !Array.isArray(r);
      if (!has(qa[k]) && !has(qb[k])) return;
      const x = has(qa[k]) ? rec(qa[k]) : null, y = has(qb[k]) ? rec(qb[k]) : null;
      if (!x || !y) { q[k] = x || y; return; }
      q[k] = { c: Math.max(x.c, y.c), w: Math.max(x.w, y.w), l: y.t > x.t ? y.l : x.l, t: Math.max(x.t, y.t) };
    });
    const xa = object(a.x), xb = object(b.x), all = {};
    [xa, xb].forEach(src => Object.keys(src).forEach(k => {
      const r = object(src[k]);
      if (!/^\d+$/.test(k) || !/^[a-z]{2}$/.test(r.land || '')) return;
      all[k] = { s: Math.trunc(number(r.s)), n: Math.trunc(number(r.n)), land: r.land };
    }));
    const x = {};
    Object.keys(all).sort((i, j) => Number(j) - Number(i)).slice(0, 50).sort().forEach(k => { x[k] = all[k]; });
    return { q, x };
  }
  // Остальное, что жалко потерять вместе с телефоном: scenes — роли и лучший
  // счёт «Сцен» (dm_scn_done), news — открытые статьи (dm_news_seen:*),
  // landQuiz и landGame — лучшие результаты земель, lidLand — своя земля,
  // idioms — открытые идиомы и лучший счёт теста (dm_idioms),
  // kino — просмотренные сцены (dm_kino), grammar — темы и узоры (dm_grammar:
  // шаги и дата — максимум, узоры — по правилу повторения слов).
  // Сервер хранит это поле как есть, поэтому слияние — только здесь.
  function extra(a = {}, b = {}) {
    a = object(a); b = object(b);
    const sa = object(a.scenes), sb = object(b.scenes), scenes = {};
    union(Object.keys(sa), Object.keys(sb)).sort().forEach(k => {
      const x = object(sa[k]), y = object(sb[k]), rec = {};
      const roles = { ...object(x.roles), ...object(y.roles) };
      if (Object.keys(roles).length) rec.roles = roles;
      const quiz = [x.quiz, y.quiz].filter(Boolean).sort((i, j) => (parseInt(j, 10) || 0) - (parseInt(i, 10) || 0))[0];
      if (quiz) rec.quiz = quiz;
      scenes[k] = rec;
    });
    const out = { scenes, news: maxMap(a.news, b.news), landQuiz: maxMap(a.landQuiz, b.landQuiz),
      landGame: Math.max(number(a.landGame), number(b.landGame)) };
    const land = [a.lidLand, b.lidLand].find(v => /^[a-z]{2}$/.test(v || ''));
    if (land) out.lidLand = land;
    const ia = object(a.idioms), ib = object(b.idioms), seen = maxMap(ia.seen, ib.seen);
    const best = Math.max(number(ia.best), number(ib.best));
    if (Object.keys(seen).length || best) out.idioms = { seen, best };
    const films = maxMap(object(a.kino).seen, object(b.kino).seen);
    if (Object.keys(films).length) out.kino = { seen: films };
    const ga = object(a.grammar), gb = object(b.grammar), ta = object(ga.t), tb = object(gb.t), topics = {};
    union(Object.keys(ta), Object.keys(tb)).sort().forEach(k => {
      const x = object(ta[k]), y = object(tb[k]);
      topics[k] = { s: Math.max(number(x.s), number(y.s)), d: Math.max(number(x.d), number(y.d)) };
    });
    const patterns = review(ga.p, gb.p);
    if (Object.keys(topics).length || Object.keys(patterns).length) out.grammar = { t: topics, p: patterns };
    return out;
  }
  return { global, status, vocab, driving, exam, review, lid, extra };
})();
if (typeof module !== 'undefined') module.exports = ProgressModel;
