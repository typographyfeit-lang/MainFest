'use strict';
/* Crystal Dominion 4.1 (build 63) — player economy, pure logic + config, no DOM.
   Two currencies with separate jobs:
     КУБЫ (S.cubes)    — progression: earned by playing, spent on unlocking and upgrading runes in the Forge.
     ОСКОЛКИ (S.coin)  — premium: bought for money (server-verified), free only from rare achievements, long events
                         and a capped number of rewarded ads; spent on cosmetics, chests with published odds, offers.
   Modules: Wallet + ledger (idempotent by ref, validated spends, both currencies), Reward Manager (matches),
   Progression (player XP/level), Daily login, Quests + weekly Trial, Mastery, Path of 50 days, Rewarded ads bridge,
   Events (weekend tournament, seasonal festivals), Store catalog (cosmetics, chest, offers, packs: DEMO until a server exists).
   Everything lives in S (S.coin, S.cubes, S.meta) under the existing save key, so the progress code carries it too. */
window.CDMeta = (() => {
  const VERSION = 2;
  /* ================================================================== config (tune here) */
  const ECONOMY = {
    startCubes: 150,
    match: { win: 30, draw: 18, loss: 12 },        // cubes; a loss still pays so a bad day keeps progress
    perObelisk: 5, obeliskCap: 2, guardian: 5, firstWinOfDay: 25, levelUp: 50,
    xp: { win: 40, draw: 25, loss: 15, perObelisk: 5, guardian: 10 },
    xpForLevel: lv => 80 + 40 * (lv - 1)
  };
  // 7-day login cycle (cubes only — no premium currency for simply logging in). A missed day never resets the cycle.
  const DAILY = [
    { cubes: 20 }, { cubes: 30 }, { cubes: 40 }, { cubes: 20, cosmetic: 'av-hounds', label: 'Аватар «Гончие»' },
    { cubes: 60 }, { cubes: 70 }, { cubes: 100, cosmetic: 'frame-dawn', label: 'Рамка «Рассвет»' }
  ];
  const QUESTS = {
    daily: [
      { id: 'win1', n: 'Победи в бою', goal: 1, r: 35, key: 'wins' },
      { id: 'play3', n: 'Сыграй 3 боя', goal: 3, r: 30, key: 'battles' },
      { id: 'summon20', n: 'Призови 20 бойцов', goal: 20, r: 30, key: 'summons' },
      { id: 'spell4', n: 'Примени 4 заклинания', goal: 4, r: 25, key: 'spells' },
      { id: 'obelisk2', n: 'Разрушь 2 обелиска', goal: 2, r: 35, key: 'obelisks' },
      { id: 'guard1', n: 'Пробуди хранителя', goal: 1, r: 40, key: 'guardians' },
      { id: 'unit', n: 'Победи с руной «{u}» в отряде', goal: 1, r: 45, key: 'unitWin' }
    ],
    weekly: [
      { id: 'w-win7', n: 'Одержи 7 побед', goal: 7, r: 220, key: 'wins' },
      { id: 'w-obel10', n: 'Разрушь 10 обелисков', goal: 10, r: 180, key: 'obelisks' },
      { id: 'w-guard4', n: 'Пробуди 4 хранителей', goal: 4, r: 180, key: 'guardians' },
      { id: 'w-play15', n: 'Сыграй 15 боёв', goal: 15, r: 150, key: 'battles' },
      { id: 'w-summon120', n: 'Призови 120 бойцов', goal: 120, r: 150, key: 'summons' },
      { id: 'w-unit5', n: 'Сыграй 5 боёв с руной «{u}»', goal: 5, r: 180, key: 'unitPlay' },
      { id: 'w-nospell3', n: 'Победи 3 раза отрядом без заклинаний', goal: 3, r: 250, key: 'winsNoSpellDeck' },
      { id: 'w-streak3', n: 'Выиграй 3 боя подряд', goal: 3, r: 220, key: 'streak' }
    ],
    trials: [
      { id: 't-nospell', n: 'Испытание без магии', d: 'Победи, не применив ни одного заклинания', r: 250, cosmetic: 'title-pure', ok: m => m.win && m.spells === 0 },
      { id: 't-wall', n: 'Нерушимый бастион', d: 'Победи, сохранив оба своих обелиска', r: 250, cosmetic: 'title-bastion', ok: m => m.win && m.lostObelisks === 0 },
      { id: 't-hard', n: 'Испытание мастера', d: 'Победи на высокой сложности', r: 300, cosmetic: 'title-master', ok: m => m.win && m.difficulty === 'hard' },
      { id: 't-crystal', n: 'Воля кристалла', d: 'Пробуди двух хранителей в одном бою', r: 280, cosmetic: 'title-crystal', ok: m => m.guardians >= 2 }
    ]
  };
  const MASTERY = { steps: [10, 40, 100, 250, 600], reward: [20, 40, 60, 100, 150] };   // casts → cubes once (never combat power)
  const UNIT_IDS = ['guard', 'archer', 'colossus', 'imp', 'mage', 'hounds', 'swarm', 'brute'];
  const RUNE_NAMES = { guard: 'Страж', archer: 'Лучники', colossus: 'Колосс', imp: 'Бес', mage: 'Маг огня', hounds: 'Гончие', swarm: 'Рой', brute: 'Громила', meteor: 'Метеорит', spark: 'Искра' };
  // Rune levels 6–10 open only with player level (earned by playing, cannot be bought): stops a cube rush to the cap.
  const LEVEL_REQ = { 6: 5, 7: 8, 8: 12, 9: 16, 10: 20 };

  // Long-term event: 50 days in the game. A day counts once per calendar day the game is opened.
  const PATH = [
    { day: 3, r: { cubes: 100 } },
    { day: 7, r: { cubes: 300, cosmetic: 'pf-path' } },
    { day: 14, r: { cubes: 500, cosmetic: 'title-faithful' } },
    { day: 21, r: { cubes: 600 } },
    { day: 30, r: { shards: 20, cosmetic: 'frame-moons' } },
    { day: 40, r: { cubes: 1000 } },
    { day: 50, r: { shards: 50, cosmetic: ['skin-guard-eternal', 'vic-crown', 'title-legend'] }, grand: true }
  ];
  // Rewarded ads: voluntary, only after the provider confirms a completed view, daily limit + cooldown.
  const ADS = { dailyLimit: 3, cooldownMs: 10 * 60e3, cubes: 40, shardOnView: 3, shards: 2, monthShardCap: 30 };
  // Weekend tournament (every Saturday 00:00 → Monday 00:00, local time).
  const TOURNEY = { id: 'tourney', n: 'Турнир святилища', d: 'Выходные испытания на высокой сложности. Сложность выбирается в Профиле → Настройки.',
    goals: [
      { id: 'g', n: 'Пробуди 4 хранителей', key: 'guardians', goal: 4, r: { cubes: 200 } },
      { id: 'w3', n: 'Победи 3 раза на высокой сложности', key: 'winsHard', goal: 3, r: { cubes: 300 } },
      { id: 'w6', n: 'Победи 6 раз на высокой сложности', key: 'winsHard', goal: 6, r: { shards: 5, cubes: 200 } }
    ] };
  // Seasonal festivals on real calendar dates (start inclusive, end exclusive). Each repeats every year.
  const FESTIVALS = [
    { id: 'newyear', n: 'Новогодний звездопад', d: 'Зимний праздник святилища. Особый режим «Звездопад»: заклинания заряжаются вдвое быстрее у обеих сторон.',
      from: [12, 20], to: [1, 11], mode: 'starfall', modeName: 'Звездопад', theme: 'winter',
      goals: [
        { id: 'p10', n: 'Сыграй 10 боёв', key: 'battles', goal: 10, r: { cubes: 300 } },
        { id: 'w6', n: 'Одержи 6 побед', key: 'wins', goal: 6, r: { cubes: 500 } },
        { id: 'g5', n: 'Пробуди 5 хранителей', key: 'guardians', goal: 5, r: { cubes: 300 } },
        { id: 'm3', n: 'Победи 3 раза в режиме «Звездопад»', key: 'modeWins', goal: 3, r: { cosmetic: 'frame-winter' } },
        { id: 'all', n: 'Выполни все задания события', key: 'all', goal: 4, r: { shards: 25, cosmetic: 'title-festive' } }
      ] },
    { id: 'spring', n: 'Пробуждение весны', d: 'Весенний праздник: святилище расцветает. Задания на победы и обелиски.',
      from: [3, 19], to: [3, 28], theme: 'spring',
      goals: [
        { id: 'p8', n: 'Сыграй 8 боёв', key: 'battles', goal: 8, r: { cubes: 300 } },
        { id: 'o8', n: 'Разрушь 8 обелисков', key: 'obelisks', goal: 8, r: { cubes: 400 } },
        { id: 'w5', n: 'Одержи 5 побед', key: 'wins', goal: 5, r: { cosmetic: 'pf-bloom' } },
        { id: 'all', n: 'Выполни все задания события', key: 'all', goal: 3, r: { shards: 25 } }
      ] },
    { id: 'solstice', n: 'Летнее солнцестояние', d: 'Самый длинный день года: хранители сильнее всего. Задания на пробуждения.',
      from: [6, 19], to: [6, 28], theme: 'sun',
      goals: [
        { id: 'g6', n: 'Пробуди 6 хранителей', key: 'guardians', goal: 6, r: { cubes: 400 } },
        { id: 'w5', n: 'Одержи 5 побед', key: 'wins', goal: 5, r: { cubes: 300 } },
        { id: 'h2', n: 'Победи 2 раза на высокой сложности', key: 'winsHard', goal: 2, r: { cosmetic: 'vic-sun' } },
        { id: 'all', n: 'Выполни все задания события', key: 'all', goal: 3, r: { shards: 25 } }
      ] },
    { id: 'harvest', n: 'Звёздная жатва', d: 'Осенний сбор кристаллов: призывай бойцов и удерживай святилище.',
      from: [9, 20], to: [9, 29], theme: 'harvest',
      goals: [
        { id: 's80', n: 'Призови 80 бойцов', key: 'summons', goal: 80, r: { cubes: 300 } },
        { id: 'w5', n: 'Одержи 5 побед', key: 'wins', goal: 5, r: { cubes: 400 } },
        { id: 'p10', n: 'Сыграй 10 боёв', key: 'battles', goal: 10, r: { cosmetic: 'sum-harvest' } },
        { id: 'all', n: 'Выполни все задания события', key: 'all', goal: 3, r: { shards: 25 } }
      ] }
  ];
  const EVENT_GRACE_MS = 3 * 864e5;               // rewards stay claimable 3 days after an event ends

  /* ---------------- cosmetics: appearance only, nothing here changes combat */
  const COSMETICS = [
    // card frames (menu + battle hand)
    { id: 'frame-classic', kind: 'frame', n: 'Латунь', price: 0, d: 'Классическая рамка карт' },
    { id: 'frame-gold', kind: 'frame', n: 'Королевское золото', price: 150, rar: 'rare', d: 'Золотая рамка с гравировкой' },
    { id: 'frame-ember', kind: 'frame', n: 'Пламя кузни', price: 200, rar: 'rare', d: 'Тёмная рамка с огненной кромкой' },
    { id: 'frame-crystal', kind: 'frame', n: 'Хрусталь святилища', price: 250, rar: 'rare', d: 'Ледяная рамка с переливом' },
    { id: 'frame-dawn', kind: 'frame', n: 'Рассвет', price: null, d: 'Награда 7-го дня входа' },
    { id: 'frame-moons', kind: 'frame', n: 'Тридцать лун', price: null, d: 'Путь Хранителя: 30 дней' },
    { id: 'frame-winter', kind: 'frame', n: 'Зимняя звезда', price: null, d: 'Событие «Новогодний звездопад»' },
    { id: 'frame-pioneer', kind: 'frame', n: 'Первопроходец', price: null, d: 'Стартовый набор' },
    // profile (avatar) frames
    { id: 'pf-none', kind: 'pframe', n: 'Без рамки', price: 0, d: 'Простой портрет' },
    { id: 'pf-silver', kind: 'pframe', n: 'Серебряный венец', price: 100, rar: 'common', d: 'Рамка портрета' },
    { id: 'pf-royal', kind: 'pframe', n: 'Королевский венец', price: 180, rar: 'rare', d: 'Золото и аметист' },
    { id: 'pf-path', kind: 'pframe', n: 'Путник', price: null, d: 'Путь Хранителя: 7 дней' },
    { id: 'pf-bloom', kind: 'pframe', n: 'Весенний цвет', price: null, d: 'Событие «Пробуждение весны»' },
    // titles
    { id: 'title-keeper', kind: 'title', n: 'Страж святилища', price: 0 },
    { id: 'title-tactician', kind: 'title', n: 'Тактик', price: 60, rar: 'common' },
    { id: 'title-lord', kind: 'title', n: 'Повелитель кристалла', price: 120, rar: 'common' },
    { id: 'title-pure', kind: 'title', n: 'Чистый клинок', price: null, d: 'Испытание без магии' },
    { id: 'title-bastion', kind: 'title', n: 'Бастион', price: null, d: 'Испытание «Нерушимый бастион»' },
    { id: 'title-master', kind: 'title', n: 'Мастер арены', price: null, d: 'Испытание мастера' },
    { id: 'title-crystal', kind: 'title', n: 'Голос кристалла', price: null, d: 'Испытание «Воля кристалла»' },
    { id: 'title-faithful', kind: 'title', n: 'Верный страж', price: null, d: 'Путь Хранителя: 14 дней' },
    { id: 'title-legend', kind: 'title', n: 'Легенда святилища', price: null, d: 'Путь Хранителя: 50 дней' },
    { id: 'title-festive', kind: 'title', n: 'Звёздный странник', price: null, d: 'Все задания «Новогоднего звездопада»' },
    // unit skins: tint of the 3D model in battle + portrait
    { id: 'skin-guard-frost', kind: 'skin', unit: 'guard', n: 'Ледяной страж', price: 300, rar: 'epic', tint: '#a9dcff', glow: '#1b4a7a', css: 'hue-rotate(165deg) saturate(1.15)' },
    { id: 'skin-colossus-ember', kind: 'skin', unit: 'colossus', n: 'Пламенный колосс', price: 350, rar: 'epic', tint: '#ffb48a', glow: '#6a1e08', css: 'sepia(.45) hue-rotate(-25deg) saturate(1.6)' },
    { id: 'skin-mage-shadow', kind: 'skin', unit: 'mage', n: 'Теневой маг', price: 300, rar: 'epic', tint: '#c3a8ff', glow: '#2d1060', css: 'hue-rotate(250deg) saturate(1.2) brightness(.92)' },
    { id: 'skin-archer-gold', kind: 'skin', unit: 'archer', n: 'Золотые лучники', price: 300, rar: 'epic', tint: '#ffe39a', glow: '#5a3a06', css: 'sepia(.5) saturate(1.5) brightness(1.05)' },
    { id: 'skin-brute-jade', kind: 'skin', unit: 'brute', n: 'Нефритовый громила', price: 300, rar: 'epic', tint: '#9ff0c2', glow: '#0c4a2c', css: 'hue-rotate(110deg) saturate(1.1)' },
    { id: 'skin-hounds-ghost', kind: 'skin', unit: 'hounds', n: 'Призрачные гончие', price: 300, rar: 'epic', tint: '#d4f4ff', glow: '#2a5a70', css: 'saturate(.5) brightness(1.18) hue-rotate(160deg)' },
    { id: 'skin-guard-eternal', kind: 'skin', unit: 'guard', n: 'Вечный дозор', price: null, tint: '#ffe7a8', glow: '#6b4a10', css: 'sepia(.35) saturate(1.4) brightness(1.08)', d: 'Путь Хранителя: 50 дней' },
    // summon effects (team colour of the summon circle and light pillar)
    { id: 'sum-gold', kind: 'summon', n: 'Золотое сияние', price: 200, rar: 'epic', color: '#ffd66e', d: 'Призыв в золотом круге' },
    { id: 'sum-violet', kind: 'summon', n: 'Аметистовый вихрь', price: 200, rar: 'epic', color: '#c99bff', d: 'Призыв в аметистовом круге' },
    { id: 'sum-harvest', kind: 'summon', n: 'Звёздная жатва', price: null, color: '#ffb35c', d: 'Событие «Звёздная жатва»' },
    // victory effects (result screen after a win)
    { id: 'vic-crystal', kind: 'victory', n: 'Кристальный дождь', price: 250, rar: 'legend', d: 'Кристаллы падают после победы' },
    { id: 'vic-fire', kind: 'victory', n: 'Огненный салют', price: 250, rar: 'legend', d: 'Искры и салют после победы' },
    { id: 'vic-crown', kind: 'victory', n: 'Корона легенды', price: null, d: 'Путь Хранителя: 50 дней' },
    { id: 'vic-sun', kind: 'victory', n: 'Солнечный венец', price: null, d: 'Событие «Летнее солнцестояние»' },
    // avatars (mastery 2, daily day 4, start)
    ...UNIT_IDS.map(u => ({ id: 'av-' + u, kind: 'avatar', n: RUNE_NAMES[u], price: null, d: u === 'guard' ? 'Стартовый аватар' : u === 'hounds' ? 'Награда 4-го дня входа' : `Мастерство «${RUNE_NAMES[u]}» 2-го уровня` }))
  ];
  const COSM = Object.fromEntries(COSMETICS.map(c => [c.id, c]));
  const KIND_NAMES = { frame: 'Рамка карт', pframe: 'Рамка портрета', title: 'Титул', skin: 'Облик', summon: 'Эффект призыва', victory: 'Эффект победы', avatar: 'Аватар' };

  // Chest with published odds. Only items that can be bought (price > 0) drop; duplicates turn into cubes.
  const CHEST = { id: 'chest-sanctum', n: 'Сундук святилища', price: 100, dupCubes: 150, pity: 10,
    odds: [['common', 55], ['rare', 30], ['epic', 12], ['legend', 3]] };
  const RARITY = { common: 'Обычный', rare: 'Редкий', epic: 'Эпический', legend: 'Легендарный' };

  /* ---------------- store */
  const STORE = {
    mode: 'demo',            // 'demo' | 'live'. 'live' needs apiBase and the server from SERVER-ARCHITECTURE-62.md
    apiBase: null,
    basePrice: null,         // price of tier 1 from the server/provider; until then the UI shows the tier multiplier
    // Real-money shard packs. Price = tier × basePrice; the bonus is computed against the small pack.
    packs: [
      { id: 'pack-s', n: 'Маленький', title: 'Горсть осколков', shards: 80, tier: 1 },
      { id: 'pack-m', n: 'Стандартный', title: 'Мешочек осколков', shards: 180, tier: 2 },
      { id: 'pack-l', n: 'Большой', title: 'Сундук осколков', shards: 400, tier: 4, tag: 'Популярно' },
      { id: 'pack-xl', n: 'Премиальный', title: 'Шкатулка мастера', shards: 1100, tier: 10 },
      { id: 'pack-max', n: 'Максимальный', title: 'Королевская казна', shards: 2400, tier: 20, tag: 'Максимальная выгода' }
    ],
    // Real-money offers (DEMO until the server). No fake countdowns: a timer exists only where the offer really ends.
    moneyOffers: [
      { id: 'offer-starter', n: 'Стартовый набор', d: 'Один раз на аккаунт', tier: 3, shards: 250, cubes: 1500, cosmetic: ['frame-pioneer'], once: true },
      { id: 'offer-return', n: 'Набор возвращения', d: 'Для тех, кто вернулся после перерыва от 14 дней', tier: 2, shards: 150, cubes: 1000, returning: true }
    ],
    // Shard offers (work now): bundles, seasonal bundle, cube packs with a weekly limit (shards never replace playing).
    shardOffers: [
      { id: 'bundle-ember', n: 'Набор «Пламя кузни»', d: 'Облик «Пламенный колосс» и рамка «Пламя кузни»', price: 450, items: ['skin-colossus-ember', 'frame-ember'] },
      { id: 'bundle-frost', n: 'Набор «Ледяной дозор»', d: 'Облик «Ледяной страж» и рамка «Хрусталь святилища»', price: 480, items: ['skin-guard-frost', 'frame-crystal'] },
      { id: 'bundle-season', n: 'Праздничный набор', d: 'Эффект «Аметистовый вихрь» и рамка портрета «Королевский венец»', price: 300, items: ['sum-violet', 'pf-royal'], seasonal: true },
      { id: 'cubes-s', n: 'Ящик кубов', d: '300 кубов для Кузницы', price: 40, cubes: 300, weekly: 2 },
      { id: 'cubes-l', n: 'Большой ящик кубов', d: '1 300 кубов для Кузницы', price: 150, cubes: 1300, weekly: 1 }
    ]
  };

  /* ================================================================== helpers */
  const LEDGER_MAX = 150, GRANTED_MAX = 900;
  const int = v => Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const monthKey = (d = new Date()) => dayKey(d).slice(0, 7);
  const dayNum = key => { const [y, m, d] = String(key).split('-').map(Number); return Math.round(new Date(y, (m || 1) - 1, d || 1).getTime() / 864e5); };
  const weekKey = (d = new Date()) => { const t = new Date(d.getFullYear(), d.getMonth(), d.getDate()); t.setDate(t.getDate() - (t.getDay() + 6) % 7); return dayKey(t); };
  const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const pick = (list, n, seed) => { const a = [...list], out = []; let h = seed; while (out.length < n && a.length) { h = Math.imul(h ^ (h >>> 13), 1597334677) >>> 0; out.push(a.splice(h % a.length, 1)[0]); } return out; };
  let clockNow = () => Date.now();                // tests may replace via _setClock
  const now = () => clockNow();
  const rnd = () => { try { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; } catch (_) { return Math.random(); } };

  /* ================================================================== save schema + migration */
  // Currency fields of the save. v2 saves keep their numbers; older saves (3.x and 4.0) had one currency,
  // earned by playing and spent on upgrades: it becomes cubes 1:1, premium shards start at 0.
  function currencies(raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    if (raw.meta && int(raw.meta.v) >= 2) return { cubes: Math.min(9999999, int(raw.cubes)), coin: Math.min(999999, int(raw.coin)) };
    if (Number.isFinite(raw.coin)) return { cubes: Math.min(9999999, int(raw.coin)), coin: 0, migrated: int(raw.coin) };
    return { cubes: ECONOMY.startCubes, coin: 0 };
  }
  function sanitize(raw, save) {
    const fromV = raw && typeof raw === 'object' ? int(raw.v) : 0;
    raw = raw && typeof raw === 'object' ? raw : {};
    const arr = (v, max, ok) => Array.isArray(v) ? v.filter(ok).slice(-max) : [];
    const str = (v, n = 60) => String(v == null ? '' : v).slice(0, n);
    const ledger = arr(raw.ledger, LEDGER_MAX, e => e && Number.isFinite(e.amt) && typeof e.src === 'string')
      .map(e => ({ ts: int(e.ts), cur: e.cur === 'shard' && fromV >= 2 ? 'shard' : 'cube', amt: Math.trunc(e.amt), src: str(e.src, 40), ref: str(e.ref), bal: int(e.bal), note: str(e.note), demo: !!e.demo, free: !!e.free }));
    const granted = arr(raw.granted, GRANTED_MAX, r => typeof r === 'string').map(r => r.slice(0, 70));
    const mastery = {};
    for (const u of UNIT_IDS) { const m = raw.mastery && raw.mastery[u] || {}; mastery[u] = { summons: int(m.summons), wins: int(m.wins), battles: int(m.battles), lvl: Math.min(MASTERY.steps.length, int(m.lvl)) }; }
    const owned = new Set(['frame-classic', 'title-keeper', 'av-guard', 'pf-none', ...arr(raw.cosm && raw.cosm.owned, 120, id => typeof id === 'string' && COSM[id])]);
    const sel = (id, kind, def) => COSM[id] && COSM[id].kind === kind && owned.has(id) ? id : def;
    const skins = {}; const rs = raw.cosm && raw.cosm.skins || {};
    for (const u of UNIT_IDS) if (COSM[rs[u]] && COSM[rs[u]].kind === 'skin' && COSM[rs[u]].unit === u && owned.has(rs[u])) skins[u] = rs[u];
    const dq = raw.quests && typeof raw.quests === 'object' ? raw.quests : {};
    const qlist = l => arr(l, 6, q => q && typeof q.id === 'string').map(q => ({ id: q.id, n: str(q.n), goal: Math.max(1, int(q.goal)), r: int(q.r), key: str(q.key, 20), unit: q.unit && RUNE_NAMES[q.unit] ? q.unit : undefined, p: int(q.p), claimed: !!q.claimed }));
    const st = raw.stats || {};
    const ev = {}; if (raw.events && typeof raw.events === 'object') for (const k of Object.keys(raw.events).slice(-24)) { const e = raw.events[k]; if (!e || typeof e !== 'object') continue; const p = {}; for (const g of Object.keys(e.p || {})) p[str(g, 12)] = int(e.p[g]); ev[str(k, 40)] = { p, claimed: arr(e.claimed, 12, x => typeof x === 'string') }; }
    const pa = raw.path || {}, ad = raw.ads || {}, of = raw.offers || {}, ch = raw.chest || {}, ck = raw.clock || {}, fr = raw.free || {};
    const meta = {
      v: VERSION, xp: int(raw.xp), lvl: Math.max(1, int(raw.lvl) || 1),
      name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 18) : 'Хранитель',
      ledger, granted, mastery,
      daily: { last: typeof (raw.daily && raw.daily.last) === 'string' ? raw.daily.last : '', claims: int(raw.daily && raw.daily.claims), streak: int(raw.daily && raw.daily.streak), best: int(raw.daily && raw.daily.best), popped: str(raw.daily && raw.daily.popped, 10) },
      quests: { day: str(dq.day, 10), list: qlist(dq.list), week: str(dq.week, 10), wlist: qlist(dq.wlist), trialWeek: str(dq.trialWeek, 10), trialDone: !!dq.trialDone },
      stats: { losses: int(st.losses), draws: int(st.draws), coreKills: int(st.coreKills), obelisks: int(st.obelisks), spells: int(st.spells), summons: int(st.summons), bestTr: int(st.bestTr), lastWinDay: str(st.lastWinDay, 10), squads: arr(st.squads, 30, s => typeof s === 'string'), fastestWin: int(st.fastestWin) },
      cosm: { owned: [...owned], frame: sel(raw.cosm && raw.cosm.frame, 'frame', 'frame-classic'), pframe: sel(raw.cosm && raw.cosm.pframe, 'pframe', 'pf-none'), title: sel(raw.cosm && raw.cosm.title, 'title', 'title-keeper'),
        avatar: sel(raw.cosm && raw.cosm.avatar, 'avatar', 'av-guard'), skins, summon: sel(raw.cosm && raw.cosm.summon, 'summon', ''), victory: sel(raw.cosm && raw.cosm.victory, 'victory', '') },
      demoTx: arr(raw.demoTx, 20, t => t && typeof t.id === 'string'),
      path: { days: Math.min(9999, int(pa.days)), last: str(pa.last, 10), claimed: arr(pa.claimed, 20, d => Number.isFinite(d)).map(int), seen: arr(pa.seen, 20, d => Number.isFinite(d)).map(int) },
      ads: { day: str(ad.day, 10), count: int(ad.count), last: int(ad.last), month: str(ad.month, 7), monthShards: int(ad.monthShards) },
      events: ev,
      offers: { starter: !!of.starter, returnUntil: int(of.returnUntil), week: str(of.week, 10), bought: Object.fromEntries(Object.entries(of.bought || {}).filter(([k, v]) => typeof k === 'string' && Number.isFinite(v)).slice(0, 10).map(([k, v]) => [k.slice(0, 20), int(v)])) },
      chest: { opened: int(ch.opened), pity: int(ch.pity) },
      free: { month: str(fr.month, 7), n: int(fr.n), total: int(fr.total) },
      clock: { maxTs: int(ck.maxTs) },
      lastSeen: int(raw.lastSeen), firstSeen: int(raw.firstSeen) || now(),
      mode: ''
    };
    if (fromV < 2 && save) {
      const c = currencies(save);
      meta.ledger.push({ ts: now(), cur: 'cube', amt: 0, src: 'migration', ref: 'migration-v2', bal: c.cubes, note: fromV ? 'Экономика 4.1: прежние осколки стали кубами' : (Number.isFinite(save.coin) ? 'Перенос баланса из прошлой версии в кубы' : 'Начало пути'), demo: false, free: false });
    }
    return meta;
  }

  /* ================================================================== Wallet (both currencies) */
  const field = cur => cur === 'shard' ? 'coin' : 'cubes';
  const wallet = {
    balance: (S, cur) => int(S[field(cur)]),
    has: (S, ref) => !!ref && S.meta.granted.includes(ref),
    mark(S, ref) { if (!ref || S.meta.granted.includes(ref)) return false; S.meta.granted.push(ref); if (S.meta.granted.length > GRANTED_MAX) S.meta.granted.splice(0, S.meta.granted.length - GRANTED_MAX); return true; },
    // Credits once per ref. Returns the amount actually credited.
    credit(S, cur, amt, src, ref, note = '', opt = {}) {
      amt = int(amt); if (!amt || !src || (cur !== 'cube' && cur !== 'shard')) return 0;
      if (ref && !wallet.mark(S, ref)) return 0;
      const f = field(cur); S[f] = Math.min(cur === 'shard' ? 999999 : 9999999, int(S[f]) + amt);
      if (cur === 'shard' && opt.free) { const m = monthKey(new Date(now())); if (S.meta.free.month !== m) { S.meta.free.month = m; S.meta.free.n = 0; } S.meta.free.n += amt; S.meta.free.total += amt; }
      log(S, cur, amt, src, ref, note, opt);
      return amt;
    },
    canSpend: (S, cur, amt) => Number.isFinite(amt) && amt > 0 && int(S[field(cur)]) >= amt,
    // Validated spend: refuses negative, non-finite, unaffordable amounts and a ref that was already spent.
    spend(S, cur, amt, src, ref, note = '') {
      amt = int(amt); const f = field(cur);
      if (!amt || (cur !== 'cube' && cur !== 'shard') || int(S[f]) < amt) return false;
      if (ref && S.meta.granted.includes('spend:' + ref)) return false;
      if (ref) wallet.mark(S, 'spend:' + ref);
      S[f] = int(S[f]) - amt; log(S, cur, -amt, src, ref, note);
      return true;
    }
  };
  function log(S, cur, amt, src, ref, note, opt = {}) {
    S.meta.ledger.push({ ts: now(), cur, amt, src, ref: ref || '', bal: int(S[field(cur)]), note: note || '', demo: !!opt.demo, free: !!opt.free });
    if (S.meta.ledger.length > LEDGER_MAX) S.meta.ledger.splice(0, S.meta.ledger.length - LEDGER_MAX);
  }
  // Grants a reward object { cubes, shards, cosmetic } once per ref. Free shards are marked for the monthly report.
  function grant(S, r, src, ref, note) {
    const out = { cubes: 0, shards: 0, cosmetics: [] };
    if (!r || wallet.has(S, ref)) return out;
    if (r.cubes) out.cubes = wallet.credit(S, 'cube', r.cubes, src, ref + ':c', note);
    if (r.shards) out.shards = wallet.credit(S, 'shard', r.shards, src, ref + ':s', note, { free: true });
    for (const id of [].concat(r.cosmetic || [])) if (grantCosmetic(S, id)) out.cosmetics.push(id);
    wallet.mark(S, ref);
    return out;
  }

  /* ================================================================== clock guard */
  // Detects the device clock moving backwards (beyond 10 min) and freezes time-based rewards until real time catches up.
  function clockOk(S) {
    const t = now(), c = S.meta.clock;
    if (c.maxTs && t < c.maxTs - 10 * 60e3) return false;
    c.maxTs = Math.max(c.maxTs, t); return true;
  }

  /* ================================================================== Progression */
  function addXp(S, amt) {
    const m = S.meta, ups = [];
    m.xp += int(amt);
    while (m.xp >= ECONOMY.xpForLevel(m.lvl)) { m.xp -= ECONOMY.xpForLevel(m.lvl); m.lvl++; ups.push(m.lvl); wallet.credit(S, 'cube', ECONOMY.levelUp, 'level', 'level:' + m.lvl, `Уровень игрока ${m.lvl}`); }
    return ups;
  }
  const xpInfo = S => ({ lvl: S.meta.lvl, xp: S.meta.xp, need: ECONOMY.xpForLevel(S.meta.lvl) });
  const levelReq = lv => LEVEL_REQ[lv] || 0;

  /* ================================================================== Daily login */
  function dailyStatus(S, today = dayKey(new Date(now()))) {
    const d = S.meta.daily, idx = d.claims % DAILY.length, can = d.last !== today;
    return { can, idx, reward: DAILY[idx], streak: d.streak, claimed: d.claims, cycleDay: idx + 1, today, full: !can && idx === 0 && d.claims > 0 };
  }
  function claimDaily(S, today = dayKey(new Date(now()))) {
    const d = S.meta.daily;
    if (d.last === today || !clockOk(S)) return null;
    if (d.last && dayNum(today) < dayNum(d.last)) return null;
    const idx = d.claims % DAILY.length, rw = DAILY[idx], gap = d.last ? dayNum(today) - dayNum(d.last) : 1;
    d.streak = gap === 1 ? d.streak + 1 : 1; d.best = Math.max(d.best, d.streak); d.last = today; d.claims++;
    const g = grant(S, { cubes: rw.cubes, cosmetic: rw.cosmetic }, 'daily', 'daily:' + today, `Награда за вход, день ${idx + 1}`);
    return { day: idx + 1, cubes: g.cubes, cosmetic: g.cosmetics[0] || null };
  }

  /* ================================================================== Path of 50 days */
  // Counts one day per calendar day the game is opened; never twice a day, never when the clock went backwards.
  function pathCheckIn(S, today = dayKey(new Date(now()))) {
    const p = S.meta.path;
    if (!clockOk(S) || p.last === today || (p.last && dayNum(today) <= dayNum(p.last))) return false;
    p.days++; p.last = today; return true;
  }
  const pathNext = S => PATH.find(m => S.meta.path.days < m.day) || null;
  const pathClaimable = S => PATH.filter(m => S.meta.path.days >= m.day && !S.meta.path.claimed.includes(m.day));
  function claimPath(S, day) {
    const m = PATH.find(x => x.day === day), p = S.meta.path;
    if (!m || p.days < day || p.claimed.includes(day)) return null;
    p.claimed.push(day);
    return grant(S, m.r, 'path', 'path:' + day, `Путь Хранителя: ${day} дней`);
  }

  /* ================================================================== Quests + weekly trial */
  function ensureQuests(S, today = dayKey(new Date(now())), week = weekKey(new Date(now()))) {
    const q = S.meta.quests;
    if (q.day !== today) {
      const seed = hash('d' + today), unit = UNIT_IDS[seed % UNIT_IDS.length];
      q.day = today; q.list = pick(QUESTS.daily, 3, seed).map(t => ({ id: t.id, n: t.n.replace('{u}', RUNE_NAMES[unit]), goal: t.goal, r: t.r, key: t.key, unit: t.key === 'unitWin' ? unit : undefined, p: 0, claimed: false }));
    }
    if (q.week !== week) {
      const seed = hash('w' + week), unit = UNIT_IDS[(seed >>> 3) % UNIT_IDS.length];
      q.week = week; q.wlist = pick(QUESTS.weekly, 3, seed).map(t => ({ id: t.id, n: t.n.replace('{u}', RUNE_NAMES[unit]), goal: t.goal, r: t.r, key: t.key, unit: t.key === 'unitPlay' ? unit : undefined, p: 0, claimed: false }));
    }
    if (q.trialWeek !== week) { q.trialWeek = week; q.trialDone = false; }
    return q;
  }
  const trialOf = (week = weekKey(new Date(now()))) => QUESTS.trials[hash('t' + week) % QUESTS.trials.length];
  function gain(key, m, x, S) {
    switch (key) {
      case 'wins': return m.win ? 1 : 0;
      case 'battles': return 1;
      case 'summons': return m.summons;
      case 'spells': return m.spells;
      case 'obelisks': return m.obelisks;
      case 'guardians': return m.guardians;
      case 'winsHard': return m.win && m.difficulty === 'hard' ? 1 : 0;
      case 'unitWin': return m.win && x && m.deck.includes(x.unit) ? 1 : 0;
      case 'unitPlay': return x && m.deck.includes(x.unit) ? 1 : 0;
      case 'winsNoSpellDeck': return m.win && !m.deck.some(id => id === 'meteor' || id === 'spark') ? 1 : 0;
      case 'streak': return null;                                    // handled as "set to the current streak"
      default: return 0;
    }
  }
  function claimQuest(S, id) {
    const q = ensureQuests(S), all = [...q.list.map(x => [x, 'quest:' + q.day + ':' + x.id]), ...q.wlist.map(x => [x, 'wquest:' + q.week + ':' + x.id])];
    const hit = all.find(([x]) => x.id === id); if (!hit) return 0;
    const [x, ref] = hit; if (x.claimed || x.p < x.goal) return 0;
    x.claimed = true;
    return wallet.credit(S, 'cube', x.r, 'quest', ref, x.n);
  }
  const claimable = S => { const q = ensureQuests(S); return [...q.list, ...q.wlist].filter(x => !x.claimed && x.p >= x.goal).length; };

  /* ================================================================== Events: weekend tournament + festivals */
  const atMidnight = (y, m, d) => new Date(y, m - 1, d).getTime();
  function tourneyWindow(t = now()) {
    const d = new Date(t), wd = d.getDay();                        // 6 = Sat, 0 = Sun
    const sat = new Date(d.getFullYear(), d.getMonth(), d.getDate() - (wd === 6 ? 0 : wd === 0 ? 1 : wd + 1));
    const start = sat.getTime(), end = new Date(sat.getFullYear(), sat.getMonth(), sat.getDate() + 2).getTime();
    if (t >= start && t < end) return { key: 'tourney:' + dayKey(sat), start, end, active: true };
    const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + ((6 - wd + 7) % 7 || 7));
    return { key: 'tourney:' + dayKey(next), start: next.getTime(), end: new Date(next.getFullYear(), next.getMonth(), next.getDate() + 2).getTime(), active: false, prevKey: 'tourney:' + dayKey(sat), prevEnd: end };
  }
  function festivalWindows(t = now()) {
    const y = new Date(t).getFullYear(), out = [];
    for (const f of FESTIVALS) for (const yy of [y - 1, y, y + 1]) {
      const start = atMidnight(yy, f.from[0], f.from[1]), end = atMidnight(yy + (f.to[0] < f.from[0] ? 1 : 0), f.to[0], f.to[1]);
      out.push({ f, key: f.id + ':' + yy, start, end });
    }
    return out;
  }
  // All events relevant now: active ones, recently ended ones (claim grace), and the next upcoming ones.
  function events(S, t = now()) {
    const list = [];
    const tw = tourneyWindow(t);
    list.push({ kind: 'tourney', def: TOURNEY, key: tw.key, start: tw.start, end: tw.end, state: tw.active ? 'active' : 'upcoming' });
    if (!tw.active && tw.prevKey && t < tw.prevEnd + EVENT_GRACE_MS && S.meta.events[tw.prevKey]) list.push({ kind: 'tourney', def: TOURNEY, key: tw.prevKey, start: tw.prevEnd - 2 * 864e5, end: tw.prevEnd, state: 'ended' });
    const fw = festivalWindows(t);
    for (const w of fw) {
      if (t >= w.start && t < w.end) list.push({ kind: 'festival', def: w.f, key: w.key, start: w.start, end: w.end, state: 'active' });
      else if (t >= w.end && t < w.end + EVENT_GRACE_MS && S.meta.events[w.key]) list.push({ kind: 'festival', def: w.f, key: w.key, start: w.start, end: w.end, state: 'ended' });
    }
    const upcoming = fw.filter(w => w.start > t).sort((a, b) => a.start - b.start).slice(0, 2);
    for (const w of upcoming) list.push({ kind: 'festival', def: w.f, key: w.key, start: w.start, end: w.end, state: 'upcoming' });
    for (const e of list) {
      const st = S.meta.events[e.key] || { p: {}, claimed: [] };
      e.goals = e.def.goals.map(g => { const p = g.key === 'all' ? e.def.goals.filter(x => x.key !== 'all' && st.claimed.includes(x.id)).length : int(st.p[g.id]);
        return { ...g, p: Math.min(g.goal, p), done: p >= g.goal, claimed: st.claimed.includes(g.id) }; });
      e.claimable = e.state !== 'upcoming' ? e.goals.filter(g => g.done && !g.claimed).length : 0;
      e.complete = e.goals.every(g => g.claimed);
    }
    return list;
  }
  const activeMode = (t = now()) => { for (const w of festivalWindows(t)) if (t >= w.start && t < w.end && w.f.mode) return { id: w.f.mode, name: w.f.modeName, festival: w.f.n }; return null; };
  function eventProgress(S, m, t = now()) {
    const out = [];
    for (const e of events(S, t)) {
      if (e.state !== 'active') continue;
      const st = S.meta.events[e.key] || (S.meta.events[e.key] = { p: {}, claimed: [] });
      for (const g of e.def.goals) {
        if (g.key === 'all') continue;
        const v = g.key === 'modeWins' ? (m.win && m.mode === e.def.mode ? 1 : 0) : gain(g.key, m, null, S);
        if (!v) continue;
        const before = int(st.p[g.id]); st.p[g.id] = Math.min(g.goal, before + v);
        if (st.p[g.id] !== before) out.push({ ev: e.def.n, n: g.n, p: st.p[g.id], goal: g.goal, done: st.p[g.id] >= g.goal && before < g.goal });
      }
    }
    const keys = Object.keys(S.meta.events); if (keys.length > 24) for (const k of keys.slice(0, keys.length - 24)) delete S.meta.events[k];
    return out;
  }
  function claimEvent(S, key, goalId, t = now()) {
    if (!clockOk(S)) return null;
    const e = events(S, t).find(x => x.key === key); if (!e || e.state === 'upcoming') return null;
    const g = e.goals.find(x => x.id === goalId); if (!g || !g.done || g.claimed) return null;
    const st = S.meta.events[key] || (S.meta.events[key] = { p: {}, claimed: [] });
    st.claimed.push(goalId);
    return grant(S, g.r, 'event', 'event:' + key + ':' + goalId, `${e.def.n}: ${g.n}`);
  }

  /* ================================================================== Rewarded ads bridge */
  // No ad network is bundled. An SDK adapter registers itself: CDMeta.ads.register({ name, isReady(), show(placement) })
  // where show() resolves to { completed: true, token: '<unique id from the network or the server-side verification>' }.
  // Rewards are granted only for a completed view with a token never seen before.
  const ads = {
    provider: null,
    register(p) { if (p && typeof p.show === 'function' && typeof p.isReady === 'function') ads.provider = p; return !!ads.provider; },
    ready() { try { return !!(ads.provider && ads.provider.isReady()); } catch (_) { return false; } }
  };
  function adStatus(S, t = now()) {
    const a = S.meta.ads, today = dayKey(new Date(t)), count = a.day === today ? a.count : 0;
    const left = Math.max(0, ADS.dailyLimit - count), nextAt = a.last ? a.last + ADS.cooldownMs : 0;
    const reason = !ads.provider ? 'nosdk' : !ads.ready() ? 'loading' : left <= 0 ? 'limit' : t < nextAt ? 'cooldown' : '';
    return { left, count, limit: ADS.dailyLimit, nextAt: t < nextAt ? nextAt : 0, can: !reason, reason, provider: ads.provider ? ads.provider.name || 'SDK' : '' };
  }
  async function watchAd(S, placement = 'menu', ctx = {}) {
    const s = adStatus(S); if (!s.can || !clockOk(S)) return { ok: false, reason: s.reason || 'clock' };
    if (placement === 'match' && (!ctx.matchId || wallet.has(S, 'admatch:' + ctx.matchId))) return { ok: false, reason: 'used' };
    let r; try { r = await ads.provider.show(placement); } catch (_) { return { ok: false, reason: 'error' }; }
    if (!r || r.completed !== true || typeof r.token !== 'string' || !/^[\w.:-]{6,120}$/.test(r.token)) return { ok: false, reason: 'notcompleted' };
    if (wallet.has(S, 'ad:' + r.token)) return { ok: false, reason: 'duplicate' };
    const a = S.meta.ads, t = now(), today = dayKey(new Date(t));
    if (a.day !== today) { a.day = today; a.count = 0; }
    a.count++; a.last = t;
    const out = { ok: true, cubes: 0, shards: 0 };
    const cubes = placement === 'match' && ctx.matchCubes ? Math.min(ctx.matchCubes, 80) : ADS.cubes;
    out.cubes = wallet.credit(S, 'cube', cubes, 'ad', 'ad:' + r.token, placement === 'match' ? 'Удвоение награды за бой (реклама)' : 'Награда за просмотр рекламы');
    if (a.count === ADS.shardOnView) {
      const m = monthKey(new Date(t)); if (a.month !== m) { a.month = m; a.monthShards = 0; }
      if (a.monthShards + ADS.shards <= ADS.monthShardCap) { const v = wallet.credit(S, 'shard', ADS.shards, 'ad', 'ad-shard:' + today, 'Бонус за 3-й просмотр дня', { free: true }); a.monthShards += v; out.shards = v; }
    }
    if (placement === 'match' && ctx.matchId) wallet.mark(S, 'admatch:' + ctx.matchId);
    return out;
  }

  /* ================================================================== Mastery + cosmetics */
  const masteryLevel = n => MASTERY.steps.filter(s => n >= s).length;
  function masteryOf(S, u) { const m = S.meta.mastery[u]; const lvl = masteryLevel(m.summons); return { ...m, lvl, next: MASTERY.steps[lvl] || null, prev: MASTERY.steps[lvl - 1] || 0 }; }
  function grantCosmetic(S, id) { if (!COSM[id] || S.meta.cosm.owned.includes(id)) return false; S.meta.cosm.owned.push(id); return true; }
  const owns = (S, id) => S.meta.cosm.owned.includes(id);
  function equip(S, id) {
    const c = COSM[id]; if (!c || !owns(S, id)) return false;
    const k = S.meta.cosm;
    if (c.kind === 'skin') { if (k.skins[c.unit] === id) delete k.skins[c.unit]; else k.skins[c.unit] = id; return true; }
    if ((c.kind === 'summon' || c.kind === 'victory') && k[c.kind] === id) { k[c.kind] = ''; return true; }
    k[c.kind] = id; return true;
  }
  const equipped = (S, id) => { const c = COSM[id], k = S.meta.cosm; return !!c && (c.kind === 'skin' ? k.skins[c.unit] === id : k[c.kind] === id); };
  // Shard purchase of one cosmetic item: validated spend, once per item.
  function buyCosmetic(S, id) {
    const c = COSM[id];
    if (!c || owns(S, id) || !Number.isFinite(c.price) || c.price <= 0) return false;
    if (!wallet.spend(S, 'shard', c.price, 'cosmetic', 'cosm:' + id, c.n)) return false;
    S.meta.cosm.owned.push(id); return true;
  }
  /* chest with published odds and a pity counter */
  function chestPool(rar) { return COSMETICS.filter(c => c.rar === rar && Number.isFinite(c.price) && c.price > 0); }
  function chestOdds() { const total = CHEST.odds.reduce((s, [, w]) => s + w, 0); return CHEST.odds.map(([r, w]) => ({ rar: r, name: RARITY[r], pct: Math.round(w / total * 1000) / 10, items: chestPool(r).map(c => c.n) })); }
  function openChest(S) {
    if (!wallet.spend(S, 'shard', CHEST.price, 'chest', 'chest:' + (S.meta.chest.opened + 1) + ':' + now(), CHEST.n)) return null;
    const ch = S.meta.chest; ch.opened++; ch.pity++;
    let rar;
    if (ch.pity >= CHEST.pity) rar = rnd() < .2 ? 'legend' : 'epic';
    else { const total = CHEST.odds.reduce((s, [, w]) => s + w, 0); let x = rnd() * total; for (const [r, w] of CHEST.odds) { if ((x -= w) < 0) { rar = r; break; } } rar = rar || 'common'; }
    if (rar === 'epic' || rar === 'legend') ch.pity = 0;
    const pool = chestPool(rar), item = pool[Math.floor(rnd() * pool.length)] || chestPool('common')[0];
    const dup = owns(S, item.id), out = { item: item.id, rar, dup, cubes: 0 };
    if (dup) out.cubes = wallet.credit(S, 'cube', CHEST.dupCubes, 'chest', 'chest-dup:' + ch.opened + ':' + now(), `Повтор «${item.n}» → кубы`);
    else grantCosmetic(S, item.id);
    return out;
  }
  /* shard offers */
  function offerState(S, o, t = now()) {
    const wk = weekKey(new Date(t)), of = S.meta.offers;
    const boughtWeek = of.week === wk ? int(of.bought[o.id]) : 0;
    if (o.items && o.items.some(id => owns(S, id))) return { can: false, reason: 'owned' };
    if (o.seasonal && !events(S, t).some(e => e.kind === 'festival' && e.state === 'active')) return { can: false, reason: 'season' };
    if (o.weekly && boughtWeek >= o.weekly) return { can: false, reason: 'weekly', left: 0 };
    return { can: true, left: o.weekly ? o.weekly - boughtWeek : null };
  }
  function buyOffer(S, id) {
    const o = STORE.shardOffers.find(x => x.id === id); if (!o) return null;
    const st = offerState(S, o); if (!st.can) return null;
    const wk = weekKey(new Date(now())), of = S.meta.offers;
    if (!wallet.spend(S, 'shard', o.price, 'offer', 'offer:' + id + ':' + wk + ':' + (int(of.bought[id]) + 1) + ':' + (o.items ? 'items' : now()), o.n)) return null;
    if (of.week !== wk) { of.week = wk; of.bought = {}; }
    of.bought[id] = int(of.bought[id]) + 1;
    const out = { cubes: 0, items: [] };
    if (o.cubes) out.cubes = wallet.credit(S, 'cube', o.cubes, 'offer', 'offer-cubes:' + id + ':' + wk + ':' + of.bought[id], o.n);
    for (const it of o.items || []) if (grantCosmetic(S, it)) out.items.push(it);
    return out;
  }
  const returnOfferActive = (S, t = now()) => S.meta.offers.returnUntil > t;
  // Called once per app start: marks a returning player (absence >= 14 days) for the return offer, updates lastSeen.
  function touch(S, t = now()) {
    const m = S.meta;
    if (m.lastSeen && t - m.lastSeen >= 14 * 864e5 && clockOk(S)) m.offers.returnUntil = t + 72 * 36e5;
    m.lastSeen = t; if (!m.firstSeen) m.firstSeen = t;
  }

  /* ================================================================== Reward Manager: one finished match */
  // m: { id, result(-1|0|1), win, guardians, obelisks, lostObelisks, difficulty, deck[], summonsBy{}, units, spells, coreKill, seconds, mode }
  function onMatchEnd(S, m) {
    const out = { lines: [], cubes: 0, shards: 0, xp: 0, levelUps: [], quests: [], trial: null, mastery: [], events: [], firstWin: false };
    if (!m || !m.id || S.meta.granted.includes('match:' + m.id)) return out;
    const E = ECONOMY, today = dayKey(new Date(now())), st = S.meta.stats;
    m.summons = Number.isFinite(m.units) ? m.units : Object.values(m.summonsBy || {}).reduce((a, b) => a + b, 0);
    if (m.result < 0) st.losses++; else if (m.result === 0) st.draws++;
    st.obelisks += m.obelisks; st.spells += m.spells; st.summons += m.summons; if (m.coreKill) st.coreKills++;
    st.bestTr = Math.max(st.bestTr, int(S.tr));
    if (m.win && m.seconds > 0) st.fastestWin = st.fastestWin ? Math.min(st.fastestWin, Math.round(m.seconds)) : Math.round(m.seconds);
    if (m.win) { const sig = [...m.deck].sort().join('+'); if (!st.squads.includes(sig)) { st.squads.push(sig); if (st.squads.length > 30) st.squads.shift(); } }
    // cubes for the match
    const base = m.result > 0 ? E.match.win : m.result === 0 ? E.match.draw : E.match.loss;
    const obel = Math.min(E.obeliskCap, m.obelisks) * E.perObelisk, guard = m.guardians > 0 ? E.guardian : 0;
    out.cubes += wallet.credit(S, 'cube', base + obel + guard, 'match', 'match:' + m.id, m.result > 0 ? 'Победа' : m.result === 0 ? 'Ничья' : 'Участие в бою');
    out.matchCubes = base + obel + guard;
    out.lines.push([m.result > 0 ? 'Победа' : m.result === 0 ? 'Ничья' : 'Участие', base]);
    if (obel) out.lines.push(['Обелиски', obel]);
    if (guard) out.lines.push(['Хранитель', guard]);
    if (m.win && st.lastWinDay !== today) { st.lastWinDay = today; const v = wallet.credit(S, 'cube', E.firstWinOfDay, 'first-win', 'firstwin:' + today, 'Первая победа дня'); if (v) { out.lines.push(['Первая победа дня', v]); out.cubes += v; out.firstWin = true; } }
    // mastery
    for (const u of m.deck) if (S.meta.mastery[u]) { const mm = S.meta.mastery[u]; mm.battles++; if (m.win) mm.wins++; }
    for (const [u, n] of Object.entries(m.summonsBy || {})) {
      const mm = S.meta.mastery[u]; if (!mm) continue;
      const before = masteryLevel(mm.summons); mm.summons += n; const after = masteryLevel(mm.summons);
      for (let l = before + 1; l <= after; l++) {
        const v = wallet.credit(S, 'cube', MASTERY.reward[l - 1], 'mastery', `mastery:${u}:${l}`, `Мастерство «${RUNE_NAMES[u]}» ${l}`);
        if (l === 2) grantCosmetic(S, 'av-' + u);
        out.mastery.push({ u, n: RUNE_NAMES[u], lvl: l, cubes: v }); out.cubes += v;
      }
      mm.lvl = after;
    }
    // quests
    const q = ensureQuests(S, today);
    for (const x of [...q.list, ...q.wlist]) {
      if (x.claimed || x.p >= x.goal) continue;
      const before = x.p;
      if (x.key === 'streak') x.p = Math.min(x.goal, Math.max(x.p, int(S.streak)));
      else { const g = gain(x.key, m, x, S); if (!g) continue; x.p = Math.min(x.goal, x.p + g); }
      if (x.p !== before) out.quests.push({ id: x.id, n: x.n, p: x.p, goal: x.goal, r: x.r, done: x.p >= x.goal });
    }
    // weekly trial
    const tr = trialOf(q.week);
    if (!q.trialDone && tr.ok(m)) { q.trialDone = true; const g = grant(S, { cubes: tr.r, cosmetic: tr.cosmetic }, 'trial', 'trial:' + q.week, tr.n); out.trial = { n: tr.n, cubes: g.cubes, cosmetic: COSM[tr.cosmetic].n }; out.cubes += g.cubes; }
    // events
    out.events = eventProgress(S, m);
    // XP
    const X = E.xp; out.xp = (m.result > 0 ? X.win : m.result === 0 ? X.draw : X.loss) + Math.min(2, m.obelisks) * X.perObelisk + (m.guardians > 0 ? X.guardian : 0);
    out.lvlBefore = S.meta.lvl; out.levelUps = addXp(S, out.xp);
    if (out.levelUps.length) out.cubes += ECONOMY.levelUp * out.levelUps.length;
    return out;
  }

  /* ================================================================== real-money store (DEMO until a server exists) */
  const liveStore = () => STORE.mode === 'live' && !!STORE.apiBase;
  function product(id) {
    const p = STORE.packs.find(x => x.id === id); if (p) return { id, kind: 'pack', n: p.title, shards: p.shards, cubes: 0, tier: p.tier };
    const o = STORE.moneyOffers.find(x => x.id === id); if (o) return { id, kind: 'offer', n: o.n, shards: o.shards, cubes: o.cubes, tier: o.tier, cosmetic: o.cosmetic };
    return null;
  }
  const packBonus = p => Math.round((p.shards / (p.tier * STORE.packs[0].shards) - 1) * 1000) / 10;
  // A demo purchase runs the whole flow and records a transaction clearly marked DEMO, but credits nothing.
  function demoPurchase(S, id) {
    const p = product(id); if (!p) return null;
    const tx = { id: 'demo-' + now().toString(36) + '-' + Math.floor(rnd() * 1e6).toString(36), item: id, ts: now(), status: 'demo' };
    S.meta.demoTx.push(tx); if (S.meta.demoTx.length > 20) S.meta.demoTx.shift();
    log(S, 'shard', 0, 'store-demo', tx.id, `ДЕМО: ${p.n} — не начислено`, { demo: true });
    return tx;
  }
  async function livePurchase(id) {
    if (!liveStore()) throw new Error('Оплата не подключена');
    const r = await fetch(STORE.apiBase + '/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ product: id }), credentials: 'include' });
    if (!r.ok) throw new Error('Не удалось начать оплату'); const { checkoutUrl } = await r.json(); location.assign(checkoutUrl);
  }
  // Credits a server-confirmed order once by order id. The server is the source of truth for contents and status.
  async function redeemOrder(S, orderId) {
    if (!liveStore() || !/^[A-Za-z0-9_-]{6,64}$/.test(orderId)) return null;
    const r = await fetch(`${STORE.apiBase}/orders/${encodeURIComponent(orderId)}`, { credentials: 'include' });
    if (!r.ok) return null; const o = await r.json();
    if (o.status !== 'paid' || o.id !== orderId) return null;
    const out = { shards: 0, cubes: 0 };
    if (Number.isFinite(o.shards)) out.shards = wallet.credit(S, 'shard', o.shards, 'purchase', 'order:' + orderId, 'Покупка: ' + String(o.title || 'осколки').slice(0, 40));
    if (Number.isFinite(o.cubes)) out.cubes = wallet.credit(S, 'cube', o.cubes, 'purchase', 'order-c:' + orderId, 'Покупка: кубы');
    for (const id of [].concat(o.cosmetic || [])) grantCosmetic(S, id);
    if (o.product === 'offer-starter') S.meta.offers.starter = true;
    return out;
  }

  /* ================================================================== profile + render hooks */
  function profile(S) {
    const st = S.meta.stats, battles = int(S.battles), wins = int(S.wins);
    let fav = null, favN = 0; for (const u of UNIT_IDS) { const n = S.meta.mastery[u].summons; if (n > favN) { favN = n; fav = u; } }
    return { name: S.meta.name, lvl: S.meta.lvl, xp: S.meta.xp, need: ECONOMY.xpForLevel(S.meta.lvl), battles, wins, losses: st.losses, draws: st.draws, rate: battles ? Math.round(wins / battles * 100) : 0,
      favorite: fav ? RUNE_NAMES[fav] : '—', favoriteId: fav, bestStreak: int(S.best), trophies: int(S.tr), bestTrophies: Math.max(st.bestTr, int(S.tr)),
      coreKills: st.coreKills, obelisks: st.obelisks, summons: st.summons, spells: st.spells, fastestWin: st.fastestWin, squads: st.squads.length, guardians: int(S.guardians),
      title: COSM[S.meta.cosm.title].n, avatar: S.meta.cosm.avatar, pframe: S.meta.cosm.pframe, frame: S.meta.cosm.frame, loginBest: S.meta.daily.best, days: S.meta.path.days,
      freeMonth: S.meta.free.month === monthKey(new Date(now())) ? S.meta.free.n : 0, freeTotal: S.meta.free.total };
  }
  // Read by render3d.js / character-models (team 0 only): skin tint and summon colour. Appearance only.
  window.CDSkins = {
    tintFor(unit) { try { const id = S.meta.cosm.skins[unit], c = COSM[id]; return c ? { key: id, color: c.tint, glow: c.glow } : null; } catch (_) { return null; } },
    summonColor() { try { const c = COSM[S.meta.cosm.summon]; return c ? c.color : null; } catch (_) { return null; } }
  };
  // Event mode for the next battle (chosen on the event card); game.js takes it once in start().
  function setMode(S, id) { const a = activeMode(); S.meta.mode = a && a.id === id ? id : ''; return !!S.meta.mode; }
  function takeMode(S) { const id = S.meta.mode, a = activeMode(); S.meta.mode = ''; return a && a.id === id ? id : ''; }

  return { VERSION, ECONOMY, DAILY, QUESTS, MASTERY, PATH, ADS, TOURNEY, FESTIVALS, COSMETICS, COSM, KIND_NAMES, CHEST, RARITY, STORE, RUNE_NAMES, UNIT_IDS, LEVEL_REQ,
    dayKey, weekKey, monthKey, currencies, sanitize, wallet, grant, clockOk, addXp, xpInfo, levelReq, dailyStatus, claimDaily,
    pathCheckIn, pathNext, pathClaimable, claimPath, ensureQuests, trialOf, claimQuest, claimable,
    events, activeMode, claimEvent, ads, adStatus, watchAd, masteryOf, masteryLevel, grantCosmetic, owns, equip, equipped, buyCosmetic,
    chestOdds, openChest, offerState, buyOffer, returnOfferActive, touch, onMatchEnd, liveStore, product, packBonus, demoPurchase, livePurchase, redeemOrder,
    profile, setMode, takeMode, _setClock: fn => { clockNow = typeof fn === 'function' ? fn : () => Date.now(); } };
})();
