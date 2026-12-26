'use strict';
/* Crystal Dominion 6.0 — «Врата Бездны»: an endless run. Short battles (two minutes), a gift after every victory, two sparks of life.
   Pure logic, no DOM (screens live in update-72.js). A gate is a campaign-like stage object, so realm rules, bosses and strikes
   come from campaign-70.js. Progress is S.meta.abyss: { best, runs, paid, run: { f, lives, g: { gift: count }, offer, seed } | null }. */
const CDAbyss = (() => {
  const OPEN_AT = '1-5', LIVES = 2, TIME = 120, BOSS = ['titan', 'dragon', 'ice', 'phoenix', 'storm', 'abyss'], RAR = ['Обычный', 'Редкий', 'Легендарный'];
  /* ---------------- gifts: r rarity 0–2, max stacks, m(mod, n) fills G.mod ---------------- */
  const GIFTS = [
    { id: 'hp', n: 'Живая кровь', d: 'Здоровье бойцов +15%', ic: 'guard', r: 0, max: 6, m: (m, n) => { m.hp = .15 * n; } },
    { id: 'dmg', n: 'Острая сталь', d: 'Урон бойцов +12%', ic: 'swords', r: 0, max: 6, m: (m, n) => { m.dmg = .12 * n; } },
    { id: 'spd', n: 'Попутный ветер', d: 'Бойцы идут на 10% быстрее', ic: 'gryphon', r: 0, max: 3, m: (m, n) => { m.spd = .1 * n; } },
    { id: 'cd', n: 'Быстрые руны', d: 'Руны заряжаются на 8% быстрее', ic: 'sparkle', r: 0, max: 4, m: (m, n) => { m.cd = .08 * n; } },
    { id: 'tower', n: 'Гнев обелисков', d: 'Твои башни бьют на 30% сильнее', ic: 'hall', r: 0, max: 3, m: (m, n) => { m.tower = .3 * n; } },
    { id: 'core', n: 'Каменное сердце', d: 'Здоровье твоего ядра +25%', ic: 'crystal', r: 0, max: 3, m: (m, n) => { m.core = .25 * n; } },
    { id: 'spell', n: 'Сила стихий', d: 'Заклинания на 20% сильнее и шире', ic: 'meteor', r: 1, max: 3, m: (m, n) => { m.spell = .2 * n; } },
    { id: 'regen', n: 'Роса святилища', d: 'Бойцы сами лечатся на 1,5% в секунду', ic: 'priest', r: 1, max: 3, m: (m, n) => { m.regen = .015 * n; } },
    { id: 'harvest', n: 'Жатва', d: 'Каждый павший враг ускоряет руны на 0,3 секунды', ic: 'spark', r: 1, max: 3, m: (m, n) => { m.harvest = .3 * n; } },
    { id: 'crowd', n: 'Большая стая', d: 'Лучники, Гончие и Рой приходят на одного бойца больше', ic: 'hounds', r: 1, max: 2, m: (m, n) => { m.crowd = n; } },
    { id: 'scout', n: 'Авангард', d: 'Бой начинается с твоим Стражем на поле', ic: 'colossus', r: 1, max: 2, m: (m, n) => { m.scout = n; } },
    { id: 'guard', n: 'Чуткий хранитель', d: 'Хранитель пробуждается на 5 секунд раньше', ic: 'crown', r: 1, max: 2, m: (m, n) => { m.guard = 5 * n; } },
    { id: 'winter', n: 'Дыхание зимы', d: 'Первые 15 секунд башни врага заморожены', ic: 'freeze', r: 1, max: 1, m: m => { m.winter = 15; } },
    { id: 'twin', n: 'Двойник', d: 'Первый боец каждого боя приходит вдвоём', ic: 'swarm', r: 2, max: 2, m: (m, n) => { m.twin = n; } },
    { id: 'rise', n: 'Вторая жизнь', d: 'Павший боец встаёт снова с шансом 15%', ic: 'summoner', r: 2, max: 3, m: (m, n) => { m.rise = .15 * n; } },
    { id: 'mend', n: 'Живой камень', d: 'Ядро само восстанавливается в бою', ic: 'forge', r: 2, max: 2, m: (m, n) => { m.mend = .003 * n; } },
    { id: 'life', n: 'Искра жизни', d: 'Ещё одна попытка в этом забеге', ic: 'mage', r: 2, max: 3, m: () => { } }
  ];
  const GIFT = Object.fromEntries(GIFTS.map(g => [g.id, g]));
  const DECKS = [['guard', 'archer', 'hounds'], ['swarm', 'archer', 'imp'], ['guard', 'mage', 'hounds'], ['colossus', 'archer', 'guard'], ['brute', 'archer', 'swarm', 'spark'], ['guard', 'priest', 'archer', 'freeze'], ['gryphon', 'mage', 'guard', 'meteor'],
    ['summoner', 'wall', 'archer', 'spark'], ['colossus', 'priest', 'hounds', 'meteor'], ['gryphon', 'brute', 'mage', 'rally'], ['brute', 'priest', 'summoner', 'freeze'], ['wall', 'mage', 'gryphon', 'meteor']];
  const mix = n => { n = Math.imul(n ^ (n >>> 15), 2246822519); n = Math.imul(n ^ (n >>> 13), 3266489917); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const int = v => (Number.isFinite(v) ? Math.max(0, Math.min(9999, Math.floor(v))) : 0);

  function sanitize(raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    const r = raw.run && typeof raw.run === 'object' ? raw.run : null, g = {};
    if (r && r.g && typeof r.g === 'object') for (const x of GIFTS) { const n = Math.min(x.max, int(r.g[x.id])); if (n) g[x.id] = n; }
    const run = r && int(r.f) >= 1 && int(r.lives) >= 1 ? { f: int(r.f), lives: Math.min(6, int(r.lives)), g, seed: int(r.seed), offer: Array.isArray(r.offer) && r.offer.length && r.offer.every(id => GIFT[id]) ? r.offer.slice(0, 3) : null } : null;
    return { best: int(raw.best), runs: int(raw.runs), paid: int(raw.paid), run };
  }
  const data = S => { const m = S.meta || (S.meta = {}); if (!m.abyss || typeof m.abyss !== 'object') m.abyss = sanitize(null); return m.abyss; };
  const open = S => CDCampaign.cleared(S, OPEN_AT);
  function begin(S) { const a = data(S); a.runs++; a.run = { f: 1, lives: LIVES, g: {}, seed: (Date.now() % 9973) + 1, offer: null }; return a.run; }
  function mods(run) { const m = {}; for (const id of Object.keys(run.g)) GIFT[id].m(m, run.g[id]); return m; }
  function offer(run) {
    const out = [], pool = GIFTS.filter(g => (run.g[g.id] || 0) < g.max && !(g.id === 'life' && run.lives >= 4)); let k = run.seed * 131 + run.f * 977;
    while (out.length < 3 && pool.length > out.length) {
      const u = mix(++k), rar = u < .58 ? 0 : u < .9 ? 1 : 2, list = pool.filter(g => g.r === rar && !out.includes(g.id)); if (!list.length) continue;
      out.push(list[Math.floor(mix(++k + 7) * list.length)].id);
    }
    return out;
  }
  function choose(S, id) { const run = data(S).run; if (!run || !run.offer || !run.offer.includes(id)) return false; run.g[id] = (run.g[id] || 0) + 1; if (id === 'life') run.lives++; run.offer = null; return true; }

  /* ---------------- gates ---------------- */
  function gate(run) {
    const f = run.f, u = n => mix(run.seed * 17 + f * 101 + n), boss = f % 5 === 0 ? BOSS[(f / 5 - 1) % BOSS.length] : '';
    const w = boss ? BOSS.indexOf(boss) : (f - 1 + run.seed) % 6, R = CDCampaign.REALMS[w], from = f < 4 ? 0 : f < 8 ? 2 : 4, to = f < 4 ? 4 : f < 8 ? 8 : DECKS.length;
    const slow = boss ? 1.9 : 1;
    return { abyss: true, id: 'abyss', f, k: -1, w, i: 0, n: boss ? CDCampaign.BOSSES[boss].n : `Врата ${f}`, story: '', realm: R.id, rule: f >= 2 ? R.rule : null, deck: DECKS[from + Math.floor(u(1) * (to - from))].slice(0, boss ? 3 : 4),
      bot: [Math.max(1.35, 5.6 - .36 * (f - 1)) * slow, Math.max(.82, 1.6 - .065 * (f - 1)) * (boss ? 1.25 : 1), f < 4 ? 0 : f < 9 ? 1 : 2], lv: 1, power: .84 + .052 * (f - 1), hp: Math.min(1.7, .5 + .055 * f), boss: boss || undefined, goals: [], reward: { win: 0, goal: 0, shards: 0 } };
  }
  function setup(G, S, base) {
    const run = data(S).run || begin(S), st = G.stage, M = G.mod = mods(run), avg = S.deck.reduce((n, id) => n + levelOf(id), 0) / S.deck.length, p = st.power * levelMult(Math.round(avg));
    for (const id of Object.keys(G.mult[1])) G.mult[1][id] = p;
    base(G, S);
    G.t = TIME; G.hz.t = Math.min(G.hz.t, 12);
    if (G.boss) { const u = G.boss, k = p * .62; u.hp = Math.round(u.hp * k); u.max = u.hp; u.d = Math.round(u.d * Math.min(1.6, p)); u.wake = 5; }
    for (const t of G.tw) if (t.team === 0) { if (M.tower) t.d = Math.round(t.d * (1 + M.tower)); if (t.king && M.core) t.hp = t.max = Math.round(t.max * (1 + M.core)); } else if (M.winter) t.frz = M.winter;
    if (M.guard) { G.shrine.period = Math.max(12, (G.shrine.period || 30) - M.guard); G.shrine.next = G.shrine.period; }
    for (let i = 0; i < (M.scout || 0); i++) { const m = levelMult(levelOf('guard')); G.mult[0].guard = G.mult[0].guard || m; spawn('guard', 0, i ? 264 : 96, 352); }
  }
  const pays = f => ({ cubes: Math.min(120, 10 + 5 * f), shards: f % 5 === 0 ? 10 : 0, cosmetic: f === 10 ? 'title-abyss' : f === 20 ? 'title-abyss20' : undefined });
  function lose(S) { const a = data(S), run = a.run; if (!run) return { over: true, f: 0 }; run.lives--; const over = run.lives <= 0, f = run.f - 1; if (over) a.run = null; return { over, f, lives: Math.max(0, run.lives) }; }
  // Called by campaign-70.js finish(): a record depth is paid once, so runs cannot be farmed.
  function finish(G, S, m) {
    const a = data(S), run = a.run, st = G.stage, out = { id: 'abyss', abyss: true, stage: st, label: 'Врата Бездны', got: m.win ? [true] : [], cubes: 0, shards: 0, rune: null, f: st.f, record: false, best: a.best };
    if (!run) return out;
    if (!m.win) { Object.assign(out, lose(S)); out.best = a.best; return out; }
    if (st.f > a.best) { a.best = st.f; out.record = true; }
    if (st.f > a.paid) { const g = CDMeta.grant(S, pays(st.f), 'campaign', 'abyss:' + st.f, `Врата Бездны: глубина ${st.f}`); out.cubes = g.cubes; out.shards = g.shards; out.cosmetic = (g.cosmetics || [])[0] || ''; a.paid = st.f; }
    run.f = st.f + 1; run.offer = offer(run); out.best = a.best; out.lives = run.lives; return out;
  }
  return { GIFTS, GIFT, RAR, LIVES, TIME, OPEN_AT, sanitize, data, open, begin, mods, offer, choose, gate, setup, finish, lose, pays };
})();
if (typeof window !== 'undefined') window.CDAbyss = CDAbyss;
