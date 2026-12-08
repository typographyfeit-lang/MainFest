'use strict';
/* Crystal Dominion 4.0 — player meta systems (pure logic + config, no DOM).
   Player Economy / Shard Wallet (ledger, idempotent grants, validated spends), Reward Manager (match rewards),
   Progression Manager (player XP and level), Daily Rewards, daily/weekly Quests and the weekly Trial,
   unit Mastery (statistics + cosmetic rewards only, never combat power), Cosmetics, Store (DEMO mode).
   State lives in S.meta inside the existing save key, so the progress code (export/import) carries it too.
   Loaded before game.js; game.js calls CDMeta.sanitize() from its own sanitize(). */
window.CDMeta = (() => {
  /* ------------------------------------------------------------------ config (tune here, not in code) */
  const ECONOMY = {
    match: { win: 50, draw: 30, loss: 20 },       // base reward: losing still pays, so a bad day keeps progress
    perObelisk: 10, obeliskCap: 2,                // performance bonus: enemy obelisks destroyed
    guardian: 10,                                 // awakened at least one guardian
    firstWinOfDay: 40,                            // one extra win reward per calendar day
    levelUp: 30,                                  // shards for each new player level
    xp: { win: 40, draw: 25, loss: 15, perObelisk: 5, guardian: 10 },
    xpForLevel: lv => 80 + 40 * (lv - 1)           // XP needed to go from lv to lv+1
  };
  // 7-day login cycle. A missed day never resets the cycle: the next claim simply continues it.
  const DAILY = [
    { shards: 20 }, { shards: 25 }, { shards: 35 }, { cosmetic: 'av-hounds', shards: 15, label: 'Аватар «Гончие»' },
    { shards: 50, label: 'Особая награда' }, { shards: 60 }, { cosmetic: 'frame-dawn', shards: 40, label: 'Рамка «Рассвет»' }
  ];
  const QUESTS = {
    daily: [
      { id: 'win1', n: 'Победи в бою', goal: 1, r: 30, key: 'wins' },
      { id: 'play3', n: 'Сыграй 3 боя', goal: 3, r: 25, key: 'battles' },
      { id: 'summon20', n: 'Призови 20 бойцов', goal: 20, r: 25, key: 'summons' },
      { id: 'spell4', n: 'Примени 4 заклинания', goal: 4, r: 20, key: 'spells' },
      { id: 'obelisk2', n: 'Разрушь 2 обелиска', goal: 2, r: 30, key: 'obelisks' },
      { id: 'guard1', n: 'Пробуди хранителя', goal: 1, r: 35, key: 'guardians' },
      { id: 'unit', n: 'Победи с руной «{u}» в отряде', goal: 1, r: 35, key: 'unitWin' }
    ],
    weekly: [
      { id: 'w-win7', n: 'Одержи 7 побед', goal: 7, r: 150, key: 'wins' },
      { id: 'w-obel10', n: 'Разрушь 10 обелисков', goal: 10, r: 120, key: 'obelisks' },
      { id: 'w-guard4', n: 'Пробуди 4 хранителей', goal: 4, r: 120, key: 'guardians' },
      { id: 'w-play15', n: 'Сыграй 15 боёв', goal: 15, r: 100, key: 'battles' },
      { id: 'w-summon120', n: 'Призови 120 бойцов', goal: 120, r: 100, key: 'summons' }
    ],
    // the weekly trial: one special battle condition per week
    trials: [
      { id: 't-nospell', n: 'Испытание без магии', d: 'Победи, не применив ни одного заклинания', r: 120, cosmetic: 'title-pure', ok: m => m.win && m.spells === 0 },
      { id: 't-wall', n: 'Нерушимый бастион', d: 'Победи, сохранив оба своих обелиска', r: 120, cosmetic: 'title-bastion', ok: m => m.win && m.lostObelisks === 0 },
      { id: 't-hard', n: 'Испытание мастера', d: 'Победи на высокой сложности', r: 150, cosmetic: 'title-master', ok: m => m.win && m.difficulty === 'hard' },
      { id: 't-crystal', n: 'Воля кристалла', d: 'Пробуди двух хранителей в одном бою', r: 140, cosmetic: 'title-crystal', ok: m => m.guardians >= 2 }
    ]
  };
  const MASTERY = { steps: [10, 40, 100, 250, 600], reward: [10, 20, 30, 50, 80] };   // summons per mastery level → shards once
  const UNIT_IDS = ['guard', 'archer', 'colossus', 'imp', 'mage', 'hounds', 'swarm', 'brute'];
  const RUNE_NAMES = { guard: 'Страж', archer: 'Лучники', colossus: 'Колосс', imp: 'Бес', mage: 'Маг огня', hounds: 'Гончие', swarm: 'Рой', brute: 'Громила', meteor: 'Метеорит', spark: 'Искра' };
  // Cosmetics only: nothing here changes combat.
  const COSMETICS = [
    { id: 'frame-classic', kind: 'frame', n: 'Латунь', price: 0, d: 'Классическая рамка карт' },
    { id: 'frame-gold', kind: 'frame', n: 'Королевское золото', price: 400, d: 'Золотая рамка с гравировкой' },
    { id: 'frame-crystal', kind: 'frame', n: 'Хрусталь святилища', price: 600, d: 'Ледяная рамка с переливом' },
    { id: 'frame-ember', kind: 'frame', n: 'Пламя кузни', price: 500, d: 'Тёмная рамка с огненной кромкой' },
    { id: 'frame-dawn', kind: 'frame', n: 'Рассвет', price: null, d: 'Награда 7-го дня входа' },
    { id: 'title-keeper', kind: 'title', n: 'Страж святилища', price: 0 },
    { id: 'title-tactician', kind: 'title', n: 'Тактик', price: 200 },
    { id: 'title-lord', kind: 'title', n: 'Повелитель кристалла', price: 350 },
    { id: 'title-pure', kind: 'title', n: 'Чистый клинок', price: null, d: 'Испытание без магии' },
    { id: 'title-bastion', kind: 'title', n: 'Бастион', price: null, d: 'Испытание «Нерушимый бастион»' },
    { id: 'title-master', kind: 'title', n: 'Мастер арены', price: null, d: 'Испытание мастера' },
    { id: 'title-crystal', kind: 'title', n: 'Голос кристалла', price: null, d: 'Испытание «Воля кристалла»' },
    ...UNIT_IDS.map(u => ({ id: 'av-' + u, kind: 'avatar', n: RUNE_NAMES[u], price: null, d: u === 'guard' ? 'Стартовый аватар' : u === 'hounds' ? 'Награда 4-го дня входа' : `Мастерство «${RUNE_NAMES[u]}» 2-го уровня` }))
  ];
  const COSM = Object.fromEntries(COSMETICS.map(c => [c.id, c]));
  // Shard packs: amounts are config; real prices are set only after the payment provider is chosen.
  const STORE = {
    mode: 'demo',          // 'demo' | 'live'. 'live' needs apiBase and the server described in SERVER-ARCHITECTURE-62.md
    apiBase: null,
    packs: [
      { id: 'pack-s', n: 'Горсть осколков', shards: 500, bonus: 0, d: 'Для улучшения пары рун', img: 1 },
      { id: 'pack-m', n: 'Мешочек осколков', shards: 1100, bonus: 10, d: 'Стандартный набор', img: 2 },
      { id: 'pack-l', n: 'Сундук осколков', shards: 2400, bonus: 20, d: 'Большой набор', img: 3, tag: 'Популярно' },
      { id: 'pack-xl', n: 'Элитный сундук', shards: 5200, bonus: 30, d: 'Элитный набор', img: 4 },
      { id: 'pack-royal', n: 'Королевская казна', shards: 11500, bonus: 40, d: 'Королевский набор', img: 5, tag: 'Выгоднее всего' }
    ]
  };

  /* ------------------------------------------------------------------ helpers */
  const LEDGER_MAX = 80, GRANTED_MAX = 600;
  const int = v => Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const dayNum = key => { const [y, m, d] = String(key).split('-').map(Number); return Math.round(new Date(y, (m || 1) - 1, d || 1).getTime() / 864e5); };
  const weekKey = (d = new Date()) => { const t = new Date(d.getFullYear(), d.getMonth(), d.getDate()); const wd = (t.getDay() + 6) % 7; t.setDate(t.getDate() - wd); return dayKey(t); };   // Monday
  const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const pick = (list, n, seed) => { const a = [...list], out = []; let h = seed; while (out.length < n && a.length) { h = Math.imul(h ^ (h >>> 13), 1597334677) >>> 0; out.push(a.splice(h % a.length, 1)[0]); } return out; };
  const now = () => Date.now();

  /* ------------------------------------------------------------------ save schema + migration */
  function sanitize(raw, save) {
    raw = raw && typeof raw === 'object' ? raw : {};
    const arr = (v, max, ok) => Array.isArray(v) ? v.filter(ok).slice(-max) : [];
    const ledger = arr(raw.ledger, LEDGER_MAX, e => e && Number.isFinite(e.amt) && typeof e.src === 'string').map(e => ({ ts: int(e.ts), amt: Math.trunc(e.amt), src: String(e.src).slice(0, 40), ref: String(e.ref || '').slice(0, 60), bal: int(e.bal), note: String(e.note || '').slice(0, 60), demo: !!e.demo }));
    const granted = arr(raw.granted, GRANTED_MAX, r => typeof r === 'string').map(r => r.slice(0, 60));
    const mastery = {};
    for (const u of UNIT_IDS) { const m = raw.mastery && raw.mastery[u] || {}; mastery[u] = { summons: int(m.summons), wins: int(m.wins), battles: int(m.battles), lvl: Math.min(MASTERY.steps.length, int(m.lvl)) }; }
    const owned = new Set(['frame-classic', 'title-keeper', 'av-guard', ...arr(raw.cosm && raw.cosm.owned, 100, id => typeof id === 'string' && COSM[id])]);
    const sel = (id, kind, def) => COSM[id] && COSM[id].kind === kind && owned.has(id) ? id : def;
    const dq = raw.quests && typeof raw.quests === 'object' ? raw.quests : {};
    const qlist = (l) => arr(l, 6, q => q && typeof q.id === 'string').map(q => ({ id: q.id, n: String(q.n || '').slice(0, 60), goal: Math.max(1, int(q.goal)), r: int(q.r), key: String(q.key || ''), unit: q.unit && RUNE_NAMES[q.unit] ? q.unit : undefined, p: int(q.p), claimed: !!q.claimed }));
    const st = raw.stats || {};
    const meta = {
      v: 1, xp: int(raw.xp), lvl: Math.max(1, int(raw.lvl) || 1),
      name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 18) : 'Хранитель',
      ledger, granted, mastery,
      daily: { last: typeof (raw.daily && raw.daily.last) === 'string' ? raw.daily.last : '', claims: int(raw.daily && raw.daily.claims), streak: int(raw.daily && raw.daily.streak), best: int(raw.daily && raw.daily.best) },
      quests: { day: String(dq.day || ''), list: qlist(dq.list), week: String(dq.week || ''), wlist: qlist(dq.wlist), trialWeek: String(dq.trialWeek || ''), trialDone: !!dq.trialDone },
      stats: { losses: int(st.losses), draws: int(st.draws), coreKills: int(st.coreKills), obelisks: int(st.obelisks), spells: int(st.spells), summons: int(st.summons), bestTr: int(st.bestTr), lastWinDay: String(st.lastWinDay || ''), squads: arr(st.squads, 30, s => typeof s === 'string'), fastestWin: int(st.fastestWin) },
      cosm: { owned: [...owned], frame: sel(raw.cosm && raw.cosm.frame, 'frame', 'frame-classic'), title: sel(raw.cosm && raw.cosm.title, 'title', 'title-keeper'), avatar: sel(raw.cosm && raw.cosm.avatar, 'avatar', 'av-guard') },
      demoTx: arr(raw.demoTx, 20, t => t && typeof t.id === 'string')
    };
    // migration from saves without meta (3.x): open the ledger with the balance the player already had
    if (!raw.v && save && Number.isFinite(save.coin)) meta.ledger.push({ ts: now(), amt: 0, src: 'migration', ref: 'migration', bal: int(save.coin), note: 'Перенос баланса из прошлой версии' });
    return meta;
  }

  /* ------------------------------------------------------------------ Shard Wallet */
  const wallet = {
    balance: S => int(S.coin),
    has: (S, ref) => !!ref && S.meta.granted.includes(ref),
    // Credits once per ref (match id, quest id, achievement id …). Returns the amount actually credited.
    credit(S, amt, src, ref, note = '', demo = false) {
      amt = int(amt);
      if (!amt || !src) return 0;
      if (ref) { if (S.meta.granted.includes(ref)) return 0; S.meta.granted.push(ref); if (S.meta.granted.length > GRANTED_MAX) S.meta.granted.splice(0, S.meta.granted.length - GRANTED_MAX); }
      S.coin = Math.min(999999, int(S.coin) + amt);
      log(S, amt, src, ref, note, demo);
      return amt;
    },
    canSpend: (S, amt) => Number.isFinite(amt) && amt > 0 && int(S.coin) >= amt,
    // Validated spend: refuses negative, non-finite or unaffordable amounts.
    spend(S, amt, src, ref, note = '') {
      amt = int(amt);
      if (!amt || int(S.coin) < amt) return false;
      S.coin = int(S.coin) - amt;
      log(S, -amt, src, ref, note);
      return true;
    }
  };
  function log(S, amt, src, ref, note, demo) {
    S.meta.ledger.push({ ts: now(), amt, src, ref: ref || '', bal: int(S.coin), note: note || '', demo: !!demo });
    if (S.meta.ledger.length > LEDGER_MAX) S.meta.ledger.splice(0, S.meta.ledger.length - LEDGER_MAX);
  }

  /* ------------------------------------------------------------------ Progression (player level) */
  function addXp(S, amt) {
    const m = S.meta, ups = [];
    m.xp += int(amt);
    while (m.xp >= ECONOMY.xpForLevel(m.lvl)) { m.xp -= ECONOMY.xpForLevel(m.lvl); m.lvl++; ups.push(m.lvl); wallet.credit(S, ECONOMY.levelUp, 'level', 'level:' + m.lvl, `Уровень ${m.lvl}`); }
    return ups;
  }
  const xpInfo = S => ({ lvl: S.meta.lvl, xp: S.meta.xp, need: ECONOMY.xpForLevel(S.meta.lvl) });

  /* ------------------------------------------------------------------ Daily rewards */
  function dailyStatus(S, today = dayKey()) {
    const d = S.meta.daily, idx = d.claims % DAILY.length, can = d.last !== today;
    const gap = d.last ? dayNum(today) - dayNum(d.last) : 1;
    return { can, idx, reward: DAILY[idx], next: DAILY[(idx + (can ? 0 : 0)) % DAILY.length], streak: can && gap > 1 ? 0 : d.streak, claimed: d.claims, cycleDay: idx + 1, today };
  }
  function claimDaily(S, today = dayKey()) {
    const d = S.meta.daily;
    if (d.last === today) return null;                                    // protection against a second claim today
    if (d.last && dayNum(today) < dayNum(d.last)) return null;            // clock moved backwards: refuse
    const idx = d.claims % DAILY.length, rw = DAILY[idx], gap = d.last ? dayNum(today) - dayNum(d.last) : 1;
    d.streak = gap === 1 ? d.streak + 1 : 1; d.best = Math.max(d.best, d.streak); d.last = today; d.claims++;
    const got = { day: idx + 1, shards: 0, cosmetic: null };
    got.shards = wallet.credit(S, rw.shards, 'daily', 'daily:' + today, `Ежедневная награда, день ${idx + 1}`);
    if (rw.cosmetic) got.cosmetic = grantCosmetic(S, rw.cosmetic) ? rw.cosmetic : null;
    return got;
  }

  /* ------------------------------------------------------------------ Quests + weekly trial */
  function ensureQuests(S, today = dayKey(), week = weekKey()) {
    const q = S.meta.quests;
    if (q.day !== today) {
      const seed = hash('d' + today), list = pick(QUESTS.daily, 3, seed), unit = UNIT_IDS[seed % UNIT_IDS.length];
      q.day = today; q.list = list.map(t => ({ id: t.id, n: t.n.replace('{u}', RUNE_NAMES[unit]), goal: t.goal, r: t.r, key: t.key, unit: t.key === 'unitWin' ? unit : undefined, p: 0, claimed: false }));
    }
    if (q.week !== week) {
      q.week = week; q.wlist = pick(QUESTS.weekly, 3, hash('w' + week)).map(t => ({ id: t.id, n: t.n, goal: t.goal, r: t.r, key: t.key, p: 0, claimed: false }));
    }
    if (q.trialWeek !== week) { q.trialWeek = week; q.trialDone = false; }
    return q;
  }
  const trialOf = (week = weekKey()) => QUESTS.trials[hash('t' + week) % QUESTS.trials.length];
  function questGain(q, m) {
    switch (q.key) {
      case 'wins': return m.win ? 1 : 0;
      case 'battles': return 1;
      case 'summons': return m.summons;
      case 'spells': return m.spells;
      case 'obelisks': return m.obelisks;
      case 'guardians': return m.guardians;
      case 'unitWin': return m.win && m.deck.includes(q.unit) ? 1 : 0;
      default: return 0;
    }
  }
  function claimQuest(S, id) {
    const q = ensureQuests(S), all = [...q.list.map(x => [x, 'quest:' + q.day + ':' + x.id]), ...q.wlist.map(x => [x, 'wquest:' + q.week + ':' + x.id])];
    const hit = all.find(([x]) => x.id === id);
    if (!hit) return 0;
    const [x, ref] = hit;
    if (x.claimed || x.p < x.goal) return 0;
    x.claimed = true;
    return wallet.credit(S, x.r, 'quest', ref, x.n);
  }
  const claimable = S => { const q = ensureQuests(S); return [...q.list, ...q.wlist].filter(x => !x.claimed && x.p >= x.goal).length; };

  /* ------------------------------------------------------------------ Cosmetics */
  function grantCosmetic(S, id) { if (!COSM[id] || S.meta.cosm.owned.includes(id)) return false; S.meta.cosm.owned.push(id); return true; }
  function buyCosmetic(S, id) {
    const c = COSM[id];
    if (!c || S.meta.cosm.owned.includes(id) || !Number.isFinite(c.price) || c.price <= 0) return false;
    if (!wallet.spend(S, c.price, 'cosmetic', 'cosm:' + id, c.n)) return false;
    S.meta.cosm.owned.push(id); return true;
  }
  function equip(S, id) { const c = COSM[id]; if (!c || !S.meta.cosm.owned.includes(id)) return false; S.meta.cosm[c.kind] = id; return true; }

  /* ------------------------------------------------------------------ Mastery */
  const masteryLevel = n => MASTERY.steps.filter(s => n >= s).length;
  function masteryOf(S, u) { const m = S.meta.mastery[u]; const lvl = masteryLevel(m.summons); return { ...m, lvl, next: MASTERY.steps[lvl] || null }; }

  /* ------------------------------------------------------------------ Reward Manager: one finished match */
  // m: { id, result(-1|0|1), win, guardians, obelisks, lostObelisks, difficulty, deck[], summonsBy{}, spells, coreKill, seconds }
  function onMatchEnd(S, m) {
    const out = { lines: [], shards: 0, xp: 0, levelUps: [], quests: [], trial: null, mastery: [], firstWin: false };
    if (!m || !m.id || S.meta.granted.includes('match:' + m.id)) return out;  // never pay the same match twice
    const E = ECONOMY, today = dayKey(), st = S.meta.stats;
    m.summons = Number.isFinite(m.units) ? m.units : Object.values(m.summonsBy || {}).reduce((a, b) => a + b, 0);   // units on the field (hounds = 3)
    // stats
    if (m.result < 0) st.losses++; else if (m.result === 0) st.draws++;
    st.obelisks += m.obelisks; st.spells += m.spells; st.summons += m.summons; if (m.coreKill) st.coreKills++;
    st.bestTr = Math.max(st.bestTr, int(S.tr));
    if (m.win && m.seconds > 0) st.fastestWin = st.fastestWin ? Math.min(st.fastestWin, Math.round(m.seconds)) : Math.round(m.seconds);
    if (m.win) { const sig = [...m.deck].sort().join('+'); if (!st.squads.includes(sig)) { st.squads.push(sig); if (st.squads.length > 30) st.squads.shift(); } }
    // shards
    const base = m.result > 0 ? E.match.win : m.result === 0 ? E.match.draw : E.match.loss;
    const obel = Math.min(E.obeliskCap, m.obelisks) * E.perObelisk, guard = m.guardians > 0 ? E.guardian : 0;
    const matchShards = wallet.credit(S, base + obel + guard, 'match', 'match:' + m.id, m.result > 0 ? 'Победа' : m.result === 0 ? 'Ничья' : 'Участие в бою');
    out.lines.push([m.result > 0 ? 'Победа' : m.result === 0 ? 'Ничья' : 'Участие', base]);
    if (obel) out.lines.push(['Обелиски', obel]);
    if (guard) out.lines.push(['Хранитель', guard]);
    out.shards += matchShards;
    if (m.win && st.lastWinDay !== today) { st.lastWinDay = today; const v = wallet.credit(S, E.firstWinOfDay, 'first-win', 'firstwin:' + today, 'Первая победа дня'); if (v) { out.lines.push(['Первая победа дня', v]); out.shards += v; out.firstWin = true; } }
    // mastery (statistics + one-time shard rewards, never combat power)
    for (const u of m.deck) if (S.meta.mastery[u]) { const mm = S.meta.mastery[u]; mm.battles++; if (m.win) mm.wins++; }
    for (const [u, n] of Object.entries(m.summonsBy || {})) {
      const mm = S.meta.mastery[u]; if (!mm) continue;
      const before = masteryLevel(mm.summons); mm.summons += n; const after = masteryLevel(mm.summons);
      for (let l = before + 1; l <= after; l++) {
        const v = wallet.credit(S, MASTERY.reward[l - 1], 'mastery', `mastery:${u}:${l}`, `Мастерство «${RUNE_NAMES[u]}» ${l}`);
        if (l === 2) grantCosmetic(S, 'av-' + u);
        out.mastery.push({ u, n: RUNE_NAMES[u], lvl: l, shards: v }); out.shards += v;
      }
      mm.lvl = after;
    }
    // quests
    const q = ensureQuests(S, today);
    for (const x of [...q.list, ...q.wlist]) {
      if (x.claimed || x.p >= x.goal) continue;
      const g = questGain(x, m); if (!g) continue;
      const before = x.p; x.p = Math.min(x.goal, x.p + g);
      out.quests.push({ id: x.id, n: x.n, p: x.p, goal: x.goal, r: x.r, done: x.p >= x.goal && before < x.goal });
    }
    // weekly trial
    const tr = trialOf(q.week);
    if (!q.trialDone && tr.ok(m)) { q.trialDone = true; const v = wallet.credit(S, tr.r, 'trial', 'trial:' + q.week, tr.n); grantCosmetic(S, tr.cosmetic); out.trial = { n: tr.n, shards: v, cosmetic: COSM[tr.cosmetic].n }; out.shards += v; }
    // XP
    const X = E.xp; out.xp = (m.result > 0 ? X.win : m.result === 0 ? X.draw : X.loss) + Math.min(2, m.obelisks) * X.perObelisk + (m.guardians > 0 ? X.guardian : 0);
    const lvlBefore = S.meta.lvl; out.levelUps = addXp(S, out.xp);
    if (out.levelUps.length) out.shards += ECONOMY.levelUp * out.levelUps.length;
    out.lvlBefore = lvlBefore;
    return out;
  }

  /* ------------------------------------------------------------------ Store (DEMO by default) */
  // A demo purchase runs the complete flow and records a transaction clearly marked DEMO, but credits nothing:
  // real shards are credited only from a server-verified order (see SERVER-ARCHITECTURE-62.md).
  function demoPurchase(S, packId) {
    const p = STORE.packs.find(x => x.id === packId); if (!p) return null;
    const tx = { id: 'demo-' + now().toString(36) + '-' + Math.floor(Math.random() * 1e6).toString(36), pack: p.id, shards: p.shards, ts: now(), status: 'demo' };
    S.meta.demoTx.push(tx); if (S.meta.demoTx.length > 20) S.meta.demoTx.shift();
    log(S, 0, 'store-demo', tx.id, `ДЕМО: ${p.n} (${p.shards}) — не начислено`, true);
    return tx;
  }
  // Live path (disabled until STORE.mode === 'live' and apiBase is set): the server creates the checkout and later
  // returns a signed, unique order; the client credits it once by order id. The server stays the source of truth.
  async function livePurchase(packId) {
    if (STORE.mode !== 'live' || !STORE.apiBase) throw new Error('Оплата не подключена');
    const r = await fetch(STORE.apiBase + '/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pack: packId }), credentials: 'include' });
    if (!r.ok) throw new Error('Не удалось начать оплату'); const { checkoutUrl } = await r.json(); location.assign(checkoutUrl);
  }
  async function redeemOrder(S, orderId) {
    if (STORE.mode !== 'live' || !STORE.apiBase || !/^[A-Za-z0-9_-]{6,64}$/.test(orderId)) return 0;
    const r = await fetch(`${STORE.apiBase}/orders/${encodeURIComponent(orderId)}`, { credentials: 'include' });
    if (!r.ok) return 0; const o = await r.json();
    if (o.status !== 'paid' || o.id !== orderId || !Number.isFinite(o.shards)) return 0;
    return wallet.credit(S, o.shards, 'purchase', 'order:' + orderId, 'Покупка осколков');   // idempotent by order id
  }

  /* ------------------------------------------------------------------ profile helpers */
  function profile(S) {
    const st = S.meta.stats, battles = int(S.battles), wins = int(S.wins), losses = st.losses, draws = st.draws;
    let fav = null, favN = 0; for (const u of UNIT_IDS) { const n = S.meta.mastery[u].summons; if (n > favN) { favN = n; fav = u; } }
    return { name: S.meta.name, lvl: S.meta.lvl, xp: S.meta.xp, need: ECONOMY.xpForLevel(S.meta.lvl), battles, wins, losses, draws, rate: battles ? Math.round(wins / battles * 100) : 0,
      favorite: fav ? RUNE_NAMES[fav] : '—', favoriteId: fav, favoriteSummons: favN, bestStreak: int(S.best), trophies: int(S.tr), bestTrophies: Math.max(st.bestTr, int(S.tr)),
      coreKills: st.coreKills, obelisks: st.obelisks, summons: st.summons, spells: st.spells, fastestWin: st.fastestWin, squads: st.squads.length, guardians: int(S.guardians),
      title: COSM[S.meta.cosm.title].n, avatar: S.meta.cosm.avatar, frame: S.meta.cosm.frame, loginBest: S.meta.daily.best };
  }

  return { ECONOMY, DAILY, QUESTS, MASTERY, COSMETICS, COSM, STORE, RUNE_NAMES, UNIT_IDS,
    dayKey, weekKey, sanitize, wallet, addXp, xpInfo, dailyStatus, claimDaily, ensureQuests, trialOf, claimQuest, claimable,
    grantCosmetic, buyCosmetic, equip, masteryOf, masteryLevel, onMatchEnd, demoPurchase, livePurchase, redeemOrder, profile };
})();
