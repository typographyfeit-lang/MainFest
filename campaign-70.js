'use strict';
/* Crystal Dominion 5.0 · build 70 — «Поход»: 30 battles in 6 realms, realm rules, 6 bosses, 3 goals per battle,
   and the adaptive bot for free battles. Pure logic, no DOM (screens live in campaign-ui-70.js).
   Solo only: a friend match (G.net) and the PvP server never set G.stage, so their rules are unchanged.
   Progress is S.meta.camp (sanitised in meta-62.js):
     s   { '1-1': bitmask }  1 = victory, 2 = second goal, 4 = third goal (goals add up over several attempts)
     f   { '1-1': losses in a row } — after a loss the stage bot slows down a little («помощь святилища»)
     c   [ realm index ] opened realm chests
     tut 1 when the guided first battle is finished
   Loaded after meta-62.js and before game.js; game.js calls take() / setup() / step() / finish(). */
const CDCampaign = (() => {
  const TIERS = ['easy', 'normal', 'hard'];
  /* ------------------------------------------------------------------ realms */
  const REALMS = [
    { id: 'royal', n: 'Кристальное святилище', short: 'Святилище', rule: null, c: '#ffd98a',
      ruleName: 'Без особых правил', ruleText: 'Обычная дуэль: здесь ты учишься основам.', chest: { cubes: 150, shards: 25 }, rune: 'brute' },
    { id: 'forest', n: 'Изумрудные земли', short: 'Лес', rule: 'spring', c: '#7be08f',
      ruleName: 'Живой источник', ruleText: 'Кто владеет святилищем, у того бойцы постепенно лечатся по всему полю.', chest: { cubes: 200, shards: 30 }, rune: 'spark' },
    { id: 'frost', n: 'Ледяное королевство', short: 'Лёд', rule: 'blizzard', c: '#9fe4ff',
      ruleName: 'Метель', ruleText: 'Иногда налетает метель, и все бойцы идут вдвое медленнее. Дальний бой не слабеет.', chest: { cubes: 250, shards: 35, cosmetic: 'title-pathfinder' }, rune: 'gryphon' },
    { id: 'ember', n: 'Пепельная бездна', short: 'Пепел', rule: 'geyser', c: '#ff9a5a',
      ruleName: 'Гейзеры', ruleText: 'Земля светится перед взрывом. Гейзер бьёт и твоих, и чужих, поэтому не ставь бойцов в круг.', chest: { cubes: 300, shards: 40 }, rune: 'wall' },
    { id: 'sky', n: 'Небесная цитадель', short: 'Небо', rule: 'storm', c: '#c9b6ff',
      ruleName: 'Гроза', ruleText: 'Молния бьёт в самую плотную группу бойцов. Не собирай всех в одном месте.', chest: { cubes: 350, shards: 45 }, rune: 'rally' },
    { id: 'void', n: 'Пустота', short: 'Пустота', rule: 'rift', c: '#d58bff',
      ruleName: 'Притяжение', ruleText: 'Кристалл тянет всех к центру, а хранитель пробуждается каждые 20 секунд.', chest: { cubes: 450, shards: 60, cosmetic: 'title-conqueror' }, rune: 'summoner' }
  ];
  const STAGE_RUNES = { '1-3': 'freeze', '2-3': 'priest' };        // 6.0: two new runes come early, the rest from bosses
  /* ------------------------------------------------------------------ goals */
  // m: the finished match (see game.js end()). Goal 1 is always the victory itself; goals 2–3 need a victory too.
  const GOAL = {
    flawless: { t: () => 'Не потеряй ни одного обелиска', ok: m => m.lostObelisks === 0 },
    time: { t: v => `Победи быстрее ${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`, ok: (m, v) => m.seconds <= v },
    guardian: { t: v => v > 1 ? `Пробуди хранителя ${v} раза` : 'Пробуди хранителя', ok: (m, v) => m.guardians >= v },
    core: { t: v => `Сохрани ${v}% своего ядра`, ok: (m, v) => m.core >= v },
    obelisk: { t: v => v > 1 ? 'Разрушь оба обелиска врага' : 'Разрушь обелиск врага', ok: (m, v) => m.obelisks >= v },
    crystal: { t: () => 'Владей святилищем дольше врага', ok: m => m.crystalOwn > m.crystalEnemy },
    nospell: { t: () => 'Победи без заклинаний', ok: m => m.spells === 0 },
    kill: { t: () => 'Разрушь ядро врага', ok: m => m.coreKill },
    squad: { t: v => `Призови не больше ${v} рун`, ok: (m, v) => m.runes <= v }
  };
  /* ------------------------------------------------------------------ bosses */
  // hp, d: health and hit damage at rune level 1 (scaled by the stage level). every: seconds between special attacks.
  const BOSSES = {
    titan: { n: 'Каменный титан', skin: 'titan', hp: 6800, d: 95, s: 15, every: 9, kit: ['quake'], tip: 'Бьёт по земле вокруг себя. Держи магов и лучников подальше.' },
    dragon: { n: 'Дракон чащи', skin: 'dragon', hp: 8200, d: 90, s: 16, every: 8.5, kit: ['breath'], tip: 'Дышит огнём по прямой. Ставь бойцов с разных сторон.' },
    ice: { n: 'Ледяной дух', skin: 'frost', hp: 8600, d: 85, s: 14, every: 9.5, kit: ['nova'], tip: 'Замораживает всех рядом с собой. Посылай бойцов волнами.' },
    phoenix: { n: 'Феникс пепла', skin: 'phoenix', hp: 6400, d: 90, s: 17, every: 8, kit: ['rain'], rebirth: .45, tip: 'После гибели возрождается один раз. Прибереги отряд на второй бой.' },
    storm: { n: 'Грозовой дракон', skin: 'dragon', hp: 8700, d: 95, s: 16, every: 7.5, kit: ['bolts', 'breath'], tint: { key: 'boss-storm', color: '#a9b8ff', glow: '#3a4bff' }, tip: 'Бьёт молниями по трём бойцам сразу. Призывай понемногу.' },
    abyss: { n: 'Владыка Пустоты', skin: 'titan', hp: 13000, d: 105, s: 14, every: 7.5, kit: ['quake', 'summon', 'nova'], tint: { key: 'boss-abyss', color: '#b07bff', glow: '#5a12c9' }, tip: 'Чередует удар, лёд и призыв слуг. Держи заклинание для слуг.' }
  };
  /* ------------------------------------------------------------------ stages */
  // bot: [seconds between decisions, cooldown multiplier, tier 0–2]; lv: enemy rune level; hp: enemy tower health multiplier.
  const S30 = [
    // 1. Кристальное святилище
    { n: 'Первая руна', story: 'Кристалл погас, и святилище молчит. Но руна в твоей руке ещё тёплая.', deck: ['guard', 'archer'], bot: [9, 2.2, 0], lv: 1, hp: 0.55, goals: [['flawless'], ['time', 150]], tut: true },
    { n: 'Сердце арены', story: 'Кто держит центр, тому отвечает хранитель.', deck: ['guard', 'archer', 'swarm'], bot: [7, 1.9, 0], lv: 1, hp: 0.7, goals: [['guardian', 1], ['flawless']] },
    { n: 'Стая у ворот', story: 'Гончие приходят втроём. Одной стрелы на них не хватит.', deck: ['hounds', 'archer', 'swarm'], bot: [6, 1.7, 0], lv: 1, hp: 0.8, goals: [['crystal'], ['core', 80]] },
    { n: 'Осада', story: 'Колосс идёт только к башням и не смотрит по сторонам.', deck: ['colossus', 'archer', 'guard'], bot: [6, 1.65, 0], lv: 1, hp: 0.8, goals: [['obelisk', 1], ['flawless']] },
    { n: 'Каменный титан', story: 'Он сторожил святилище тысячу лет и не узнал тебя.', deck: ['guard', 'archer'], bot: [8, 2, 0], lv: 1, hp: 1, boss: 'titan', goals: [['core', 60], ['time', 130]] },
    // 2. Изумрудные земли
    { n: 'Тропа корней', story: 'Лес лечит того, кто бережёт его сердце.', deck: ['swarm', 'archer', 'hounds'], bot: [4.6, 1.4, 0], lv: 2, hp: 0.95, goals: [['crystal'], ['flawless']] },
    { n: 'Рой под листвой', story: 'Их много, и они маленькие. Маг огня это любит.', deck: ['swarm', 'hounds', 'imp', 'archer'], bot: [4, 1.3, 0], lv: 2, hp: 1, goals: [['core', 80], ['time', 150]] },
    { n: 'Тихая поляна', story: 'Друиды просят не жечь деревья. Попробуй обойтись без заклинаний.', deck: ['guard', 'mage', 'archer'], bot: [4, 1.25, 1], lv: 2, hp: 1, goals: [['nospell'], ['guardian', 1]] },
    { n: 'Громила у ручья', story: 'Большой, злой и ровно один. Окружи его.', deck: ['brute', 'archer', 'swarm', 'spark'], bot: [3.6, 1.2, 1], lv: 2, hp: 1, goals: [['obelisk', 2], ['flawless']] },
    { n: 'Дракон чащи', story: 'Он спал под корнями, пока кристалл не потемнел.', deck: ['swarm', 'archer'], bot: [6.5, 1.7, 0], lv: 2, hp: 1, boss: 'dragon', goals: [['core', 60], ['time', 135]] },
    // 3. Ледяное королевство
    { n: 'Первый снег', story: 'Здесь даже шаги замерзают.', deck: ['guard', 'archer', 'mage'], bot: [3.2, 1.15, 1], lv: 3, hp: 1, goals: [['flawless'], ['crystal']] },
    { n: 'Замёрзший мост', story: 'В метель побеждает тот, кто уже дошёл.', deck: ['hounds', 'mage', 'guard', 'spark'], bot: [2.9, 1.1, 1], lv: 3, hp: 1.05, goals: [['obelisk', 1], ['core', 85]] },
    { n: 'Белая осада', story: 'Два тяжёлых бойца идут сквозь снег, как корабли.', deck: ['colossus', 'brute', 'archer'], bot: [2.9, 1.1, 1], lv: 3, hp: 1.1, goals: [['guardian', 1], ['flawless']] },
    { n: 'Ледяные стрелы', story: 'Лучники врага пристрелялись. Не давай им стоять на месте.', deck: ['archer', 'mage', 'guard', 'freeze'], bot: [2.8, 1.08, 1], lv: 3, hp: 1.1, goals: [['time', 140], ['obelisk', 2]] },
    { n: 'Ледяной дух', story: 'Последний хранитель севера забыл, что такое тепло.', deck: ['archer', 'guard', 'mage'], bot: [5.2, 1.45, 1], lv: 3, hp: 1, boss: 'ice', goals: [['core', 60], ['time', 140]] },
    // 4. Пепельная бездна
    { n: 'Край вулкана', story: 'Земля предупреждает один раз. Смотри под ноги.', deck: ['imp', 'guard', 'mage'], bot: [2.5, 1.05, 2], lv: 4, hp: 1.1, goals: [['flawless'], ['core', 85]] },
    { n: 'Бесы пепла', story: 'Они смеются, пока бегут. Останови их до башни.', deck: ['imp', 'hounds', 'swarm', 'meteor'], bot: [2.3, 1, 2], lv: 4, hp: 1.15, goals: [['crystal'], ['time', 145]] },
    { n: 'Кузнец войны', story: 'Его броню ковали в лаве. Бей тяжёлым.', deck: ['brute', 'colossus', 'priest', 'spark'], bot: [2.9, 1.12, 1], lv: 4, hp: 1.05, goals: [['guardian', 1], ['obelisk', 1]] },
    { n: 'Огненный обмен', story: 'Каждая руна на счету. Не трать их на пустое поле.', deck: ['mage', 'archer', 'guard', 'meteor'], bot: [2.4, 1.02, 2], lv: 4, hp: 1.1, goals: [['squad', 24], ['flawless']] },
    { n: 'Феникс пепла', story: 'Его нельзя убить. Но можно убить дважды.', deck: ['imp', 'guard', 'archer'], bot: [4.6, 1.3, 2], lv: 4, hp: 1, boss: 'phoenix', goals: [['core', 60], ['time', 145]] },
    // 5. Небесная цитадель
    { n: 'Врата облаков', story: 'Молния не разбирает, кто герой. Она бьёт в толпу.', deck: ['archer', 'gryphon', 'guard', 'spark'], bot: [2, 0.96, 2], lv: 5, hp: 1.15, goals: [['core', 85], ['crystal']] },
    { n: 'Небесная гвардия', story: 'Лучшие стражи цитадели ещё ни разу не отступали.', deck: ['guard', 'gryphon', 'mage', 'spark'], bot: [2.35, 1.02, 2], lv: 5, hp: 1.1, goals: [['flawless'], ['guardian', 2]] },
    { n: 'Гонка ветров', story: 'Гончие здесь быстрее грома.', deck: ['hounds', 'imp', 'archer', 'meteor'], bot: [1.8, 0.92, 2], lv: 6, hp: 1.15, goals: [['time', 130], ['obelisk', 2]] },
    { n: 'Башня бурь', story: 'Два колосса, одна молния. Выбирай, кому она достанется.', deck: ['colossus', 'mage', 'swarm', 'spark'], bot: [1.9, 0.93, 2], lv: 6, hp: 1.2, goals: [['kill'], ['core', 80]] },
    { n: 'Грозовой дракон', story: 'Он носит бурю на крыльях и считает небо своим.', deck: ['archer', 'hounds', 'guard'], bot: [4, 1.2, 2], lv: 5, hp: 1, boss: 'storm', goals: [['core', 60], ['time', 145]] },
    // 6. Пустота
    { n: 'Шёпот', story: 'Отсюда погас кристалл. Отсюда же он и загорится.', deck: ['mage', 'summoner', 'guard', 'spark'], bot: [1.8, 0.94, 2], lv: 6, hp: 1.2, goals: [['crystal'], ['flawless']] },
    { n: 'Отражения', story: 'Враг повторяет твои ошибки. И запоминает их.', deck: ['brute', 'archer', 'hounds', 'meteor'], bot: [1.55, 0.88, 2], lv: 6, hp: 1.2, goals: [['guardian', 2], ['core', 80]] },
    { n: 'Тяжесть', story: 'Всё падает к центру: бойцы, башни, надежда.', deck: ['colossus', 'brute', 'mage', 'spark'], bot: [2.3, 1, 2], lv: 6, hp: 1.1, goals: [['obelisk', 2], ['time', 150]] },
    { n: 'Последние врата', story: 'За ними только он.', deck: ['guard', 'mage', 'priest', 'rally'], bot: [1.45, 0.86, 2], lv: 6, hp: 1.2, goals: [['kill'], ['flawless']] },
    { n: 'Владыка Пустоты', story: 'Он погасил кристалл, потому что боялся света. Покажи ему свет.', deck: ['swarm', 'archer', 'mage'], bot: [3.6, 1.15, 2], lv: 6, hp: 1.1, boss: 'abyss', goals: [['core', 50], ['time', 150]] }
  ];
  // First victory and each further goal, by realm. Bosses pay double for the victory.
  const PAY = [{ win: 40, goal: 15 }, { win: 50, goal: 20 }, { win: 60, goal: 25 }, { win: 75, goal: 30 }, { win: 90, goal: 35 }, { win: 110, goal: 40 }];
  const CHEST_STARS = 12;                       // of 15 stars in a realm
  const RUNE_CUBES = 400;                       // paid instead of a rune the player already opened in the Forge
  const HELP_STEP = .08, HELP_MAX = 3;          // «помощь святилища»: −8 % bot speed per loss in a row, up to −24 %

  const STAGES = S30.map((s, k) => {
    const w = Math.floor(k / 5), i = k % 5;
    return { ...s, id: `${w + 1}-${i + 1}`, k, w, i, realm: REALMS[w].id, rule: REALMS[w].rule,
      reward: { win: PAY[w].win * (s.boss ? 2 : 1), goal: PAY[w].goal, shards: s.boss ? 10 : 0 } };
  });
  const BY = Object.fromEntries(STAGES.map(s => [s.id, s]));
  const runeOf = st => (st ? STAGE_RUNES[st.id] || (st.boss ? REALMS[st.w].rune : '') || '' : '');
  const runeStage = id => { const s = STAGES.find(x => runeOf(x) === id); return s ? s.id : ''; };
  // The nearest rune the player can still win: { id, stage, left: battles to go }.
  function nextRune(S) { const from = STAGES.findIndex(s => !cleared(S, s.id)); if (from < 0) return null; const s = STAGES.slice(from).find(x => runeOf(x) && !S.own.includes(runeOf(x))); return s ? { id: runeOf(s), stage: s, left: s.k - from + 1 } : null; }
  // Runes added in 6.0 for battles the player won earlier: returns what was granted now.
  function syncRunes(S) { const got = []; for (const s of STAGES) { const id = runeOf(s); if (id && cleared(S, s.id) && !S.own.includes(id)) { S.own.push(id); S.lv[id] = 1; got.push(id); } } return got; }

  /* ------------------------------------------------------------------ progress */
  const camp = S => { const m = S.meta || (S.meta = {}); if (!m.camp || typeof m.camp !== 'object') m.camp = {}; const c = m.camp; c.s = c.s || {}; c.f = c.f || {}; c.c = c.c || []; return c; };
  const bits = v => (v & 1) + (v >> 1 & 1) + (v >> 2 & 1);
  const mask = (S, id) => camp(S).s[id] | 0;
  const stars = (S, id) => bits(mask(S, id));
  const cleared = (S, id) => !!(mask(S, id) & 1);
  const unlocked = (S, st) => st.k === 0 || cleared(S, STAGES[st.k - 1].id);
  const total = S => STAGES.reduce((n, s) => n + stars(S, s.id), 0);
  const realmStars = (S, w) => STAGES.filter(s => s.w === w).reduce((n, s) => n + stars(S, s.id), 0);
  const next = S => STAGES.find(s => !cleared(S, s.id)) || null;
  const goalText = ([k, v]) => GOAL[k].t(v);
  const goals = st => [st.boss ? `Победи босса «${BOSSES[st.boss].n}»` : 'Победи в бою', ...st.goals.map(goalText)];
  const help = (S, id) => Math.min(HELP_MAX, camp(S).f[id] | 0);
  function sanitize(raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    const s = {}, f = {};
    for (const st of STAGES) {
      const v = raw.s && Number.isFinite(raw.s[st.id]) ? raw.s[st.id] & 7 : 0; if (v & 1) s[st.id] = v;
      const l = raw.f && Number.isFinite(raw.f[st.id]) ? Math.max(0, Math.min(9, raw.f[st.id] | 0)) : 0; if (l) f[st.id] = l;
    }
    return { s, f, c: Array.isArray(raw.c) ? [...new Set(raw.c.filter(w => Number.isInteger(w) && REALMS[w]))] : [], tut: raw.tut ? 1 : 0 };
  }
  const chestReady = (S, w) => realmStars(S, w) >= CHEST_STARS && !camp(S).c.includes(w);
  function openChest(S, w) {
    if (!chestReady(S, w)) return null;
    camp(S).c.push(w);
    const g = CDMeta.grant(S, REALMS[w].chest, 'campaign', 'camp-chest:' + w, `Сундук мира «${REALMS[w].n}»`);
    return g;
  }

  /* ------------------------------------------------------------------ battle */
  let pending = null;
  const launch = id => { pending = typeof id === 'object' && id ? id : BY[id] || null; return !!pending; };   // an object: a gate of the Abyss (abyss-72.js)
  const take = () => { const p = pending; pending = null; return p; };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const note = (G, text, tone) => G.ev.push({ type: 'note', text, tone });

  // Called by game.js start() right after G is created.
  const abyss = st => !!(st && st.abyss && typeof CDAbyss !== 'undefined');
  function setup(G, S) {
    if (abyss(G.stage)) return CDAbyss.setup(G, S, base);
    base(G, S);
  }
  function base(G, S) {
    const st = G.stage, h = help(S, st.id), slow = 1 + HELP_STEP * h;
    G.bot = { wait: st.bot[0] * slow, factor: st.bot[1] * slow };
    G.help = h;
    for (const t of G.tw) if (t.team === 1) { t.hp = t.max = Math.round(t.hp * st.hp); }
    G.hz = { list: [], rule: st.rule, t: st.rule ? 16 : 1e9, wind: 0, pull: 0, tick: 0 };
    if (st.rule === 'rift') G.shrine.next = G.shrine.period = 20;
    G.at = 4;
    if (st.boss) {
      const b = BOSSES[st.boss], m = levelMult(st.lv);
      spawn('colossus', 1, 180, 128, { bonus: true });
      const u = G.u[G.u.length - 1];
      Object.assign(u, { boss: st.boss, skin: b.skin, tint: b.tint || null, hp: Math.round(b.hp * m), max: Math.round(b.hp * m), d: Math.round(b.d * m), s: b.s, r: 26, as: 1.35, rad: 23, wake: 7, cast: b.every * .7, turn: 0, reborn: false, x: 180, y: 128, px: 180, py: 128 });
      G.boss = u; G.bossWon = false;
    }
  }
  // A telegraphed strike: the circle is shown for `wait` seconds, then everything inside is hit.
  // side: which team is hurt (-1 = both). Towers are never hurt by strikes.
  function strike(G, kind, x, y, r, dmg, wait, side = -1, extra = {}) {
    x = Math.max(8, Math.min(352, x)); y = Math.max(8, Math.min(552, y));
    G.hz.list.push({ kind, x, y, r, dmg, t: wait, side, ...extra });
    G.fx.push({ k: 'w', x, y, r, l: wait, dur: wait, card: kind, team: side });
  }
  function land(G, z) {
    G.fx.push({ k: 'c', x: z.x, y: z.y, r: z.r, l: .32, card: z.kind, team: z.side < 0 ? -1 : 1 - z.side });
    for (const u of G.u) {
      if (u.hp <= 0 || u.boss || (z.side >= 0 && u.team !== z.side) || Math.hypot(u.x - z.x, u.y - z.y) > z.r + u.rad) continue;
      u.hp -= z.dmg;
      if (z.freeze && u.hp > 0) u.freezeT = Math.max(u.freezeT || 0, z.freeze);
    }
  }
  // The densest group of living units; returns the unit in its middle.
  function densest(list, r) {
    let best = null, n = 0;
    for (const a of list) { let c = 0; for (const b of list) if (Math.hypot(a.x - b.x, a.y - b.y) <= r) c += b.k > 2 ? .6 : 1; if (c > n) { n = c; best = a; } }
    return best && { x: best.x, y: best.y, n };
  }
  function rules(G, dt) {
    const z = G.hz; if (!z.rule || G.t < 4) return;
    z.t -= dt;
    if (z.rule === 'spring') {
      z.tick -= dt;
      if (z.tick <= 0) {
        z.tick = 1.5; const o = G.shrine.owner;
        if (o >= 0) { let shown = 0; for (const u of G.u) if (u.team === o && u.hp > 0 && u.hp < u.max && !u.bonus) { u.hp = Math.min(u.max, u.hp + u.max * .035); if (shown++ < 6) G.fx.push({ k: 'c', x: u.x, y: u.y, r: 12, l: .3, card: 'heal', team: o }); } }
      }
    } else if (z.rule === 'blizzard') {
      if (z.wind > 0) z.wind = Math.max(0, z.wind - dt);
      if (z.t <= 0) { z.t = 22; z.wind = 6; note(G, 'Метель! Бойцы идут вдвое медленнее', 'ice'); }
    } else if (z.rule === 'geyser') {
      if (z.t <= 0) {
        z.t = rnd(7, 9.5);
        // one crater on a lane, one near the middle; never on top of a tower
        const spots = [[96, rnd(180, 245)], [264, rnd(180, 245)], [96, rnd(318, 380)], [264, rnd(318, 380)], [180, rnd(200, 245)], [180, rnd(318, 360)]].sort(() => Math.random() - .5).slice(0, 2);
        for (const [x, y] of spots) strike(G, 'geyser', x + rnd(-14, 14), y, 34, Math.round(150 * levelMult(G.stage.lv)), 1.8);
      }
    } else if (z.rule === 'storm') {
      if (z.t <= 0) {
        z.t = rnd(8, 10);
        const live = G.u.filter(u => u.hp > 0 && !u.boss), a = densest(live, 34);
        if (a && a.n >= 2) strike(G, 'bolt', a.x, a.y, 32, Math.round(130 * levelMult(G.stage.lv)), 1.5); else z.t = 2;
      }
    } else if (z.rule === 'rift') {
      if (z.pull > 0) {
        z.pull = Math.max(0, z.pull - dt);
        for (const u of G.u) {
          if (u.hp <= 0 || u.boss || u.crossing) continue;
          const dx = 180 - u.x, dy = 280 - u.y, d = Math.hypot(dx, dy); if (d < 34 || d > 150) continue;
          const ox = u.x, oy = u.y; u.x += dx / d * 26 * dt; u.y += dy / d * 26 * dt; constrain(u, ox, oy);
        }
      }
      if (z.t <= 0) { z.t = 17; z.pull = 3; G.fx.push({ k: 'w', x: 180, y: 280, r: 120, l: 3, dur: 3, card: 'pull', team: -1 }); note(G, 'Кристалл тянет всех к центру', 'enemy'); }
    }
  }
  function bossStep(G, dt) {
    const u = G.boss; if (!u || G.bossWon) return;
    const b = BOSSES[u.boss], lm = levelMult(G.stage.lv);
    if (u.hp <= 0) {
      if (b.rebirth && !u.reborn) {
        u.reborn = true; u.hp = Math.round(u.max * b.rebirth); u.freezeT = 1.6; u.cast = 3;
        strike(G, 'flame', u.x, u.y, 58, Math.round(120 * lm), .9, 0);
        note(G, `${b.n} возрождается!`, 'enemy');
      } else { G.bossWon = true; G.u = G.u.filter(o => o !== u); note(G, `${b.n} повержен!`, 'own'); }
      return;
    }
    if (u.wake > 0) { u.wake -= dt; u.freezeT = Math.max(u.freezeT || 0, .1); if (u.wake <= 0) note(G, `${b.n} выходит на бой`, 'enemy'); return; }
    if (u.freezeT > 0) return;
    if ((u.cast -= dt) > 0) return;
    const foes = G.u.filter(o => o.team === 0 && o.hp > 0), near = foes.filter(o => Math.hypot(o.x - u.x, o.y - u.y) < 135);
    if (!near.length) { u.cast = .6; return; }
    const angry = u.hp < u.max * .4 || u.reborn;
    u.cast = b.every * (angry ? .78 : 1);
    const kind = b.kit[u.turn++ % b.kit.length], D = n => Math.round(n * lm);
    u.attackSeq = (u.attackSeq || 0) + 1;                                         // plays the attack clip
    u.freezeT = kind === 'summon' ? .6 : 1.2;                                     // stands still while casting: time to react
    if (kind === 'quake') strike(G, 'quake', u.x, u.y, 62, D(140), 1.4, 0);
    else if (kind === 'nova') strike(G, 'nova', u.x, u.y, 74, D(60), 1.5, 0, { freeze: 2.4 });
    else if (kind === 'breath') {
      const a = densest(near, 40), dx = a.x - u.x, dy = a.y - u.y, d = Math.hypot(dx, dy) || 1;
      for (let i = 0; i < 4; i++) strike(G, 'flame', u.x + dx / d * (34 + i * 30), u.y + dy / d * (34 + i * 30), 26, D(105), 1.1 + i * .16, 0);
    } else if (kind === 'rain') for (const o of [...near].sort(() => Math.random() - .5).slice(0, 4)) strike(G, 'flame', o.x + rnd(-8, 8), o.y + rnd(-8, 8), 28, D(110), 1.35, 0);
    else if (kind === 'bolts') for (const o of [...near].sort((p, q) => q.hp - p.hp).slice(0, 3)) strike(G, 'bolt', o.x, o.y, 26, D(135), 1.25, 0);
    else if (kind === 'summon') { spawn('swarm', 1, Math.max(40, Math.min(320, u.x)), Math.min(u.y, 236)); note(G, 'Владыка призвал слуг', 'enemy'); }
  }
  // Once per simulation step. Returns true when the stage is won by the boss's fall.
  function step(G, dt) {
    if (!G.stage) return false;
    const z = G.hz;
    for (const u of G.u) if (u.freezeT > 0) u.freezeT = Math.max(0, u.freezeT - dt);
    for (const s of z.list) if ((s.t -= dt) <= 0) land(G, s);
    if (z.list.length) z.list = z.list.filter(s => s.t > 0);
    if (G.tutHold) { G.t += dt; G.at = 3; }                                       // the guided battle waits for the player
    rules(G, dt); bossStep(G, dt);
    return !!G.bossWon;
  }
  const speed = (G, u) => (u.freezeT > 0 ? 0 : G.hz.wind > 0 && !u.boss ? .5 : 1);
  // -1 | 0 | 1 for a stage: a boss battle is won only by the boss's fall or the enemy core.
  function result(G, plain) { return G.boss ? (G.bossWon || core(1).hp <= 0 ? 1 : -1) : plain === 0 ? -1 : plain; }

  // Called by game.js end(). Pays only what is new; returns what the result card shows.
  function finish(G, S, m) {
    if (abyss(G.stage)) return CDAbyss.finish(G, S, m);
    const st = G.stage, c = camp(S), before = c.s[st.id] | 0, out = { id: st.id, stage: st, before: bits(before), stars: bits(before), got: [], cubes: 0, shards: 0, rune: null, first: false, chest: false, next: null };
    if (!m.win) { c.f[st.id] = Math.min(9, (c.f[st.id] | 0) + 1); out.help = help(S, st.id); return out; }
    delete c.f[st.id];
    let now = before | 1;
    st.goals.forEach(([k, v], i) => { if (GOAL[k].ok(m, v)) now |= 2 << i; });
    out.got = [1, 2, 4].map(b => !!(now & b)); out.fresh = [1, 2, 4].map(b => !!(now & b) && !(before & b));
    c.s[st.id] = now; out.stars = bits(now); out.first = !(before & 1);
    const pay = (bit, cubes, shards, label) => { if (!(now & bit) || before & bit) return; const g = CDMeta.grant(S, { cubes, shards }, 'campaign', `camp:${st.id}:${bit}`, `Поход ${st.id}: ${label}`); out.cubes += g.cubes; out.shards += g.shards; };
    pay(1, st.reward.win, st.reward.shards, st.n); pay(2, st.reward.goal, 0, 'звезда'); pay(4, st.reward.goal, 0, 'звезда');
    if (out.first && runeOf(st)) {
      const id = runeOf(st);
      if (!S.own.includes(id)) { S.own.push(id); S.lv[id] = 1; out.rune = { id, n: CARDS[id].n }; }
      else { const g = CDMeta.grant(S, { cubes: RUNE_CUBES }, 'campaign', 'camp-rune:' + id, `Руна «${CARDS[id].n}» уже открыта`); out.cubes += g.cubes; out.rune = { id, n: CARDS[id].n, cubes: g.cubes }; }
    }
    out.chest = chestReady(S, st.w);
    out.next = STAGES[st.k + 1] || null;
    if (st.tut) c.tut = 1;
    return out;
  }

  /* ------------------------------------------------------------------ adaptive bot for free battles */
  // S.meta.skill 0..1. A win raises it, a loss lowers it a bit more, so the player wins about 6 battles out of 10.
  const SKILL = { win: .08, loss: .13, fresh: 0, known: .5 };
  const skill = S => { const v = S.meta && S.meta.skill; return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : (S.battles > 5 ? SKILL.known : SKILL.fresh); };
  function autoBot(S) {
    const s = skill(S), tier = s < .3 ? 0 : s < .68 ? 1 : 2;
    return { tier: TIERS[tier], wait: 7.5 - 6.45 * Math.pow(s, .8), factor: 2 - 1.2 * Math.pow(s, .8), s };
  }
  function learn(S, r) { if (!S.meta) return; const s = skill(S) + (r > 0 ? SKILL.win : r < 0 ? -SKILL.loss : 0); S.meta.skill = +Math.max(0, Math.min(1, s)).toFixed(3); }

  return { REALMS, STAGES, BOSSES, GOAL, BY, PAY, CHEST_STARS, TIERS, RUNE_CUBES, sanitize, camp, mask, stars, cleared, unlocked, total, realmStars, next, goals, goalText, help, chestReady, openChest,
    runeOf, runeStage, nextRune, syncRunes, launch, take, pending: () => pending, setup, step, speed, result, finish, skill, autoBot, learn, strike };
})();
if (typeof window !== 'undefined') window.CDCampaign = CDCampaign;
