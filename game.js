'use strict';
// Crystal Dominion 3.3 — Sanctuary Duel.
// game.js owns the simulation, the save data and the HTML interface.
// The 3D renderer (render3d.js) only reads G; it never changes positions, HP or balance.

/* ------------------------------------------------------------------ constants */
const W = 360, H = 560, RY = 280, DEPLOY = 322;
const SHRINE = { x: 180, y: 280, rad: 54, period: 30 };
// 3.2 crystal capture — every tunable of the capture rule lives here (unit stats are untouched).
// Control is one meter from -1 (enemy) to +1 (player). A side "owns" the crystal once its meter is full
// and keeps it until the meter is pushed back through neutral.
const CAPTURE = {
  fullTime: 4,          // s: one standard squad (weight 1) takes the meter from neutral to full
  drain: 1.5,           // pushing the opponent's control back toward neutral is 1.5x faster than building your own
  weightCap: 3,         // presence beyond this weight adds nothing (mass-spam guard)
  curve: .5,            // speed = weight^curve: 4x the weight is only 2x the speed (diminishing returns)
  contest: .5,          // both sides present: only the weight advantage counts, at half speed
  deadband: .3,         // weight advantage below this is a stalemate: the meter freezes, nothing is lost
  decay: 1 / 12,        // per s: an empty crystal drifts back toward neutral (full -> neutral in 12 s)
  minHold: 6,           // s of uncontested full ownership inside the current 30 s period needed to earn the guardian
  hurt: .75,            // s: a unit damaged this recently counts at half weight (fighting, not channelling)
  hurtWeight: .5,
  shock: 1,             // s: a meteor or spark landing on the crystal freezes all progress
  exitPad: 4,           // hysteresis: a unit inside stays counted until it is this far beyond the rim
  // Capture weight per unit. A whole card is worth about one standard unit, so splitting into many
  // bodies (hounds, swarm, archers) never multiplies capture power; heavy bodies are worth a little more.
  weight: { guard: 1, archer: .5, colossus: 1.5, imp: .5, mage: 1, hounds: 1 / 3, swarm: .25, brute: 1.25, priest: .75, gryphon: .75, wall: 0, summoner: 1 }
};
// 4.6 lava rift across the middle: ground units cross only on the two crystal drawbridges.
// One state per bridge drives both the deck (render) and route choice (sim), so nobody walks on air.
const RIFT = { y: 280, half: 14 }, BRIDGE_W = 56, BRIDGE_X = [90, 270];
const BRIDGE_T = { first: 15, between: 10, warn: 1, part: 1.2, apart: 4, join: 1.2 };
const VERSION = '3.3';
const FIXED = 1 / 30;            // simulation step, seconds (rendering interpolates between steps)
const MATCH = 180;               // match length, seconds
const FINAL = 60;                // last minute: runes recharge twice as fast for both sides
const RAGE = 15;                 // after losing an obelisk that side recharges twice as fast for 15 s
// ...and its core fortifies (faster, stronger, longer reach), so a lead is harder to finish off.
const FORTIFY = { rate: .75, damage: 1.2, range: 10 };
const UNIT_LIMIT = 36;           // living units per side
const MAX_LEVEL = 10;
const LEVEL_STEP = .07;          // levels 2–5: +7 % health and damage each
const LEVEL_STEP_HI = .04;       // levels 6–10: +4 % each (long, gentle tail; max ×1.48)
const UPGRADE_COST = [0, 0, 100, 200, 350, 550, 800, 1100, 1500, 2000, 2600];   // cubes to reach level N
const UNLOCK_COST = 400;         // cubes
const levelReq = lv => (typeof CDMeta !== 'undefined' ? CDMeta.levelReq(lv) : 0);   // player level needed for rune level lv
const RESULT_DELAY = 2500;       // ms: camera pushes in on the ruins (1.7 s), holds, then the result card

const $ = s => document.querySelector(s);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const rnd = (a, b) => a + Math.random() * (b - a);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const pick = list => list[Math.floor(Math.random() * list.length)];

const CARDS = {
  guard: { n: 'Страж', ic: 'guard', desc: 'Крепкий защитник', hp: 420, d: 55, r: 16, s: 38, as: 1.1, k: 1, col: '#7b8794', hd: '#d2a679' },
  archer: { n: 'Лучники', ic: 'archer', desc: 'Двое стрелков, бьют издалека', hp: 130, d: 28, r: 100, s: 34, as: 1, k: 2, col: '#4e9a4e', hd: '#d2a679' },
  colossus: { n: 'Колосс', ic: 'colossus', desc: 'Очень прочный, атакует только башни', hp: 1500, d: 90, r: 22, s: 24, as: 1.6, k: 1, bld: 1, big: 1, col: '#8d8d8d', hd: '#a9a9a9' },
  imp: { n: 'Бес-подрывник', ic: 'imp', desc: 'Быстро бежит и взрывается', hp: 80, d: 250, r: 16, s: 72, as: 1, k: 1, boom: 40, col: '#d9602a', hd: '#f08a4b' },
  mage: { n: 'Маг огня', ic: 'mage', desc: 'Огненный шар бьёт по площади', hp: 190, d: 65, r: 95, s: 30, as: 1.4, k: 1, spl: 34, col: '#a04ad9', hd: '#d2a679' },
  hounds: { n: 'Гончие', ic: 'hounds', desc: 'Три быстрых зверя', hp: 100, d: 28, r: 15, s: 75, as: .8, k: 3, col: '#b0b0b8', hd: '#c8c8d0' },
  swarm: { n: 'Рой', ic: 'swarm', desc: 'Четыре маленьких голема', hp: 45, d: 18, r: 14, s: 52, as: .9, k: 4, col: '#6b5b4b', hd: '#8a7866' },
  brute: { n: 'Громила', ic: 'brute', desc: 'Сильный и выносливый боец', hp: 800, d: 95, r: 22, s: 30, as: 1.3, k: 1, big: 1, col: '#a8553a', hd: '#d2a679' },
  meteor: { n: 'Метеорит', ic: 'meteor', desc: 'Удар по большой области', sp: 1, d: 250, rad: 50 },
  spark: { n: 'Искра', ic: 'spark', desc: 'Молния по небольшой области', sp: 1, d: 170, rad: 28 },
  // 6.0 — six runes with new roles, earned in «Поход» (campaign-70.js RUNE_AT). Flags: heal (mends allies), fly (ignores lava,
  // bridges and buildings), wall (stands still, crumbles by itself), call (summons a small golem), frz / rally (spell effects, seconds).
  freeze: { n: 'Стужа', ic: 'freeze', desc: 'Замораживает врагов и их башни на 3 секунды', sp: 1, d: 90, rad: 46, frz: 3 },
  priest: { n: 'Жрица', ic: 'priest', desc: 'Лечит раненых рядом с собой, слабо бьёт издалека', hp: 230, d: 22, r: 88, s: 33, as: 1.15, k: 1, heal: 46, col: '#efe7d6', hd: '#f0c3a2' },
  gryphon: { n: 'Грифон', ic: 'gryphon', desc: 'Летит над лавой прямо к башням, мосты ему не нужны', hp: 390, d: 80, r: 20, s: 56, as: 1.15, k: 1, fly: 1, col: '#8d6438', hd: '#fbf4e4' },
  wall: { n: 'Стена', ic: 'wall', desc: 'Три кристалла держат врагов и рассыпаются через 15 секунд', hp: 520, d: 0, r: 0, s: 0, as: 9, k: 3, wall: 15, gap: 23, col: '#7fd2fa', hd: '#a8e8ff' },
  rally: { n: 'Клич', ic: 'rally', desc: 'Лечит своих бойцов и ускоряет их на 7 секунд', sp: 1, d: 0, rad: 58, rally: 7 },
  summoner: { n: 'Шаман', ic: 'summoner', desc: 'Каждые 5 секунд зовёт на помощь маленького голема', hp: 270, d: 34, r: 78, s: 29, as: 1.5, k: 1, call: 5, col: '#2f5a58', hd: '#e9e2cf' }
};
const CAMP_RUNES = ['freeze', 'priest', 'gryphon', 'wall', 'rally', 'summoner'];   // cannot be bought in the Forge
const RALLY = { speed: 1.35, attack: 1.35, heal: .2 };
// 3.3 balance (tests/balance-audit.js, scripted player, ~60 games per card): hounds 10→8 s had the lowest win
// contribution (−20 % → −14 %); brute 12→13 s won 96 % of duels and had the highest (+17 % → +11 %).
const CD = { guard: 7, archer: 9, colossus: 14, imp: 7, mage: 11, hounds: 8, swarm: 8, brute: 13, meteor: 15, spark: 12, freeze: 12, priest: 10, gryphon: 11, wall: 10, rally: 12, summoner: 12 };
const START = ['guard', 'archer', 'colossus', 'imp', 'mage', 'hounds', 'swarm', 'meteor'];
const DEFAULT = ['guard', 'mage', 'colossus', 'meteor'];
const UNIT_IDS = Object.keys(CARDS).filter(id => !CARDS[id].sp);
// wait: seconds between bot decisions; factor: bot cooldown multiplier.
const DIFF = {
  easy: { wait: 4.2, factor: 1.35 },
  normal: { wait: 2.3, factor: 1 },
  hard: { wait: 1.25, factor: .88 }
};
// Bot squads: each battle the bot plays one of these, so fights stay varied.
const AI_DECKS = [
  ['guard', 'mage', 'colossus', 'spark'],
  ['hounds', 'archer', 'brute', 'meteor'],
  ['swarm', 'imp', 'guard', 'spark'],
  ['colossus', 'archer', 'hounds', 'meteor'],
  ['brute', 'mage', 'swarm', 'spark'],
  ['imp', 'hounds', 'archer', 'meteor']
];
// 6.0: squads with the new runes join after the fifth victory, so a newcomer first meets the basic ones.
const AI_DECKS_60 = [
  ['guard', 'priest', 'archer', 'freeze'],
  ['gryphon', 'brute', 'mage', 'rally'],
  ['summoner', 'wall', 'archer', 'spark'],
  ['colossus', 'priest', 'hounds', 'meteor'],
  ['gryphon', 'summoner', 'guard', 'freeze'],
  ['wall', 'mage', 'swarm', 'rally']
];
const TANKS = ['colossus', 'brute', 'guard'];
const SUPPORT = ['priest', 'archer', 'mage', 'hounds', 'summoner', 'swarm', 'imp'];
const COUNTER = {
  crowd: ['mage', 'wall', 'archer', 'guard', 'brute', 'hounds'],     // against many small units
  heavy: ['hounds', 'wall', 'swarm', 'imp', 'brute', 'summoner', 'guard'],       // against heavy units
  any: ['guard', 'brute', 'hounds', 'archer', 'mage', 'wall', 'summoner', 'swarm', 'gryphon', 'priest', 'imp']
};

/* ------------------------------------------------------------------ progression (3.3) */
// Trophies were saved since 3.0 but never shown. 3.3 turns them into leagues: +30 for a win, −10 for a loss,
// never below the floor of the league already reached (no demotion), 0 for a draw.
const LEAGUES = [{ n: 'Бронза', at: 0 }, { n: 'Серебро', at: 150 }, { n: 'Золото', at: 400 }, { n: 'Кристалл', at: 800 }, { n: 'Легенда', at: 1400 }];
const TROPHY = { win: 30, loss: 10 };
const leagueOf = tr => LEAGUES.reduce((a, l) => tr >= l.at ? l : a, LEAGUES[0]);
const nextLeague = tr => LEAGUES.find(l => l.at > tr) || null;
const WORLD_IDS = ['royal', 'forest', 'frost', 'ember', 'sky', 'void'];
const WORLD_FIVE = ['royal', 'forest', 'frost', 'ember', 'sky'];   // «Странник миров» keeps its original five arenas
// One-time achievements; the shard reward is paid once. m = the match just finished (absent outside battles).
const ACHIEVEMENTS = [
  { id: 'first', n: 'Первая победа', d: 'Выиграй первый бой', r: 90, ok: s => s.wins >= 1 },
  { id: 'guardian', n: 'Пробуждение', d: 'Призови хранителя святилища', r: 90, ok: (s, m) => !!m && m.guardians >= 1 },
  { id: 'breaker', n: 'Разрушитель', d: 'Разрушь оба обелиска врага в одном бою', r: 150, ok: (s, m) => !!m && m.obelisks >= 2 },
  { id: 'flawless', n: 'Нерушимая стена', d: 'Победи, не потеряв ни одного обелиска', r: 180, ok: (s, m) => !!m && m.win && m.lostObelisks === 0 },
  { id: 'triple', n: 'Владыка святилища', d: 'Три хранителя за один бой', r: 240, s: 5, ok: (s, m) => !!m && m.guardians >= 3 },
  { id: 'streak3', n: 'Серия', d: 'Три победы подряд', r: 150, ok: s => s.streak >= 3 },
  { id: 'hard', n: 'Испытание', d: 'Победи на высокой сложности', r: 240, ok: (s, m) => !!m && m.win && m.difficulty === 'hard' },
  { id: 'wins10', n: 'Ветеран', d: '10 побед', r: 180, ok: s => s.wins >= 10 },
  { id: 'worlds', n: 'Странник миров', d: 'Победи на всех пяти аренах', r: 360, s: 10, ok: s => WORLD_FIVE.every(w => s.arenas.includes(w)) },
  { id: 'collector', n: 'Коллекционер', d: 'Открой все руны', r: 180, ok: s => Object.keys(CARDS).every(id => s.own.includes(id)) },
  { id: 'master', n: 'Мастер руны', d: 'Улучши любую руну до 5 уровня', r: 300, s: 5, ok: s => Object.values(s.lv).some(v => v >= 5) },
  { id: 'silver', n: 'Серебряная лига', d: 'Набери 150 кубков', r: 150, ok: s => s.tr >= 150 },
  { id: 'gold', n: 'Золотая лига', d: 'Набери 400 кубков', r: 300, s: 15, ok: s => s.tr >= 400 },
  { id: 'wins50', n: 'Полководец', d: '50 побед', r: 450, s: 15, ok: s => s.wins >= 50 },
  // 4.0
  { id: 'streak5', n: 'Неудержимый', d: 'Пять побед подряд', r: 240, s: 5, ok: s => s.streak >= 5 },
  { id: 'core', n: 'Сокрушитель ядра', d: 'Разрушь вражеское ядро', r: 180, ok: (s, m) => !!m && m.coreKill },
  { id: 'defender', n: 'Защитник кристалла', d: 'Победи, удерживая кристалл дольше врага', r: 150, ok: (s, m) => !!m && m.win && m.crystalOwn > m.crystalEnemy },
  { id: 'tactician', n: 'Стратег', d: 'Победи тремя разными отрядами', r: 210, ok: s => !!s.meta && s.meta.stats.squads.length >= 3 },
  { id: 'mastery3', n: 'Мастер своего дела', d: 'Мастерство 3-го уровня у любого бойца', r: 240, ok: s => !!s.meta && typeof CDMeta !== 'undefined' && Object.values(s.meta.mastery).some(x => CDMeta.masteryLevel(x.summons) >= 3) },
  { id: 'level10', n: 'Опытный хранитель', d: 'Достигни 10-го уровня', r: 300, s: 10, ok: s => !!s.meta && s.meta.lvl >= 10 },
  { id: 'daily7', n: 'Верность святилищу', d: 'Забери 7 ежедневных наград', r: 180, ok: s => !!s.meta && s.meta.daily.claims >= 7 },
  // 4.1: long-term achievements (rare, small amount of premium shards)
  { id: 'ascend', n: 'Вознесение', d: 'Улучши любую руну до 10 уровня', r: 600, s: 20, ok: s => Object.values(s.lv).some(v => v >= 10) },
  { id: 'level20', n: 'Хранитель-ветеран', d: 'Достигни 20-го уровня игрока', r: 500, s: 20, ok: s => !!s.meta && s.meta.lvl >= 20 },
  { id: 'wins200', n: 'Легион побед', d: '200 побед', r: 800, s: 25, ok: s => s.wins >= 200 }
];
const ACH_IDS = ACHIEVEMENTS.map(a => a.id);
// Grants every newly met achievement, pays its shards once, returns the list granted now.
function grantAchievements(m) {
  const got = [];
  for (const a of ACHIEVEMENTS) if (!S.ach[a.id] && a.ok(S, m)) {
    S.ach[a.id] = 1;
    if (typeof CDMeta !== 'undefined') { CDMeta.wallet.credit(S, 'cube', a.r, 'achievement', 'ach:' + a.id, a.n); if (a.s) CDMeta.wallet.credit(S, 'shard', a.s, 'achievement', 'ach-s:' + a.id, a.n, { free: true }); }
    else S.cubes += a.r;
    got.push(a);
  }
  return got;
}

/* ------------------------------------------------------------------ save data */
const SAVE = 'crystal-dominion-v1';   // key unchanged so 3.0 progress carries over; the format is versioned inside
function readSave(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } }
function unique(a) { return Array.isArray(a) ? [...new Set(a.filter(id => hasOwn(CARDS, id)))] : []; }
function sanitize(raw) {
  raw = raw && typeof raw === 'object' ? raw : {};
  // 4.1: two currencies. cubes = progression (Forge), coin = premium shards. Older saves: their single currency becomes cubes.
  const cur = typeof CDMeta !== 'undefined' ? CDMeta.currencies(raw) : { cubes: Number.isFinite(raw.cubes) ? Math.max(0, Math.floor(raw.cubes)) : 150, coin: Number.isFinite(raw.coin) && raw.meta && raw.meta.v >= 2 ? Math.max(0, Math.floor(raw.coin)) : 0 };
  delete cur.migrated;
  const own = unique([...START, ...unique(raw.own)]);
  const deck = unique(raw.deck).filter(id => own.includes(id));
  if (!deck.some(id => !CARDS[id].sp)) deck.unshift('guard');
  for (const id of DEFAULT) if (!deck.includes(id)) deck.push(id);
  const safe = v => Number.isFinite(v) ? Math.max(0, Math.min(999999, Math.floor(v))) : 0;
  const lv = {};
  for (const id of own) {
    const v = raw.lv && raw.lv[id];
    lv[id] = Number.isFinite(v) ? clamp(Math.floor(v), 1, MAX_LEVEL) : 1;
  }
  const ach = {};
  if (raw.ach && typeof raw.ach === 'object') for (const id of ACH_IDS) if (raw.ach[id]) ach[id] = 1;
  const arenas = Array.isArray(raw.arenas) ? [...new Set(raw.arenas.filter(w => WORLD_IDS.includes(w)))] : [];
  return {
    version: 3, tr: safe(raw.tr), ...cur,
    own, deck: deck.slice(0, 4), lv, wins: safe(raw.wins), battles: safe(raw.battles),
    // 5.0: 'auto' (the bot adapts) is the default. The old default 'normal' moves to it once; easy/hard and any later choice stay.
    difficulty: raw.difficulty === 'auto' || (hasOwn(DIFF, raw.difficulty) && !(raw.difficulty === 'normal' && !(raw.meta && raw.meta.camp))) ? raw.difficulty : 'auto',
    // 3.3: achievements, win streak, arenas won on, lifetime guardians (all optional, old saves start empty)
    ach, streak: safe(raw.streak), best: safe(raw.best), arenas, guardians: safe(raw.guardians),
    // 4.0: economy ledger, player level, daily rewards, quests, mastery, cosmetics (meta-62.js)
    meta: (typeof CDMeta !== 'undefined') ? CDMeta.sanitize(raw.meta, raw) : raw.meta
  };
}
let S = sanitize(readSave(SAVE) || readSave('ba1'));
const save = () => { try { localStorage.setItem(SAVE, JSON.stringify(S)); } catch (_) {} };
save();

// Progress code: a manual backup the player can copy and restore on any device.
function checksum(text) { let h = 7; for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 1000003; return h.toString(36); }
// 4.0: the save now holds Cyrillic text (ledger notes, player name), so the code is UTF-8 → base64; old ASCII codes decode the same way.
const b64enc = t => btoa(unescape(encodeURIComponent(t)));
const b64dec = t => { const raw = atob(t); try { return decodeURIComponent(escape(raw)); } catch (_) { return raw; } };
function exportCode() { const json = JSON.stringify(S); return `CD1.${b64enc(json)}.${checksum(json)}`; }
function importCode(code) {
  const m = /^CD1\.([A-Za-z0-9+/=]+)\.([a-z0-9]+)$/.exec(String(code || '').replace(/\s+/g, ''));
  if (!m) return null;
  try { const json = b64dec(m[1]); if (checksum(json) !== m[2]) return null; return sanitize(JSON.parse(json)); } catch (_) { return null; }
}
const levelOf = id => (S.lv && S.lv[id]) || 1;
const levelMult = lv => { const l = clamp(lv, 1, MAX_LEVEL); return 1 + LEVEL_STEP * (Math.min(l, 5) - 1) + LEVEL_STEP_HI * Math.max(0, l - 5); };
const levelBonus = lv => Math.round((levelMult(lv) - 1) * 100);
const stars = lv => lv >= 10 ? 4 : lv >= 8 ? 3 : lv >= 5 ? 2 : lv >= 3 ? 1 : 0;   // visual rank of a rune
const skinAttr = id => { try { const k = S.meta && S.meta.cosm && S.meta.cosm.skins[id]; return k ? ` data-skin="${k}"` : ''; } catch (_) { return ''; } };
const sound = kind => { if (typeof ArenaAudio !== 'undefined' && ArenaAudio.ui) ArenaAudio.ui(kind); };

/* ------------------------------------------------------------------ menus */
let selected = null;
function cardEl(id, cls = '', battle = false) {
  const c = CARDS[id], lv = levelOf(id);
  if (battle) return `<button type="button" class="card rune mc bc ${cls}${lv >= 10 ? ' asc' : ''}" data-id="${id}"${skinAttr(id)} aria-label="${c.n}, уровень ${lv}, перезарядка ${CD[id]} сек. ${c.desc}">` +
    `<span class="mc-art" aria-hidden="true"><span class="mc-lv">ур.${lv}</span>${stars(lv) ? `<span class="mc-stars s${stars(lv)}"></span>` : ''}<span class="bc-cost">${CD[id]}с</span><span class="bc-shade"></span><span class="bc-time"></span></span>` +
    `<span class="rune-name${c.n.length > 8 ? ' long' : ''}">${c.n}</span><span class="bc-status"><span class="ready-label">Готов</span><i class="cooldown-track"><i></i></i></span></button>`;
  return `<button type="button" class="card rune ${cls}" data-id="${id}" aria-label="${c.n}, уровень ${lv}, перезарядка ${CD[id]} сек. ${c.desc}"><b>${CD[id]}с</b>${lv > 1 ? `<small class="lv">ур.${lv}</small>` : ''}<em>${window.CDIcons ? CDIcons.svg(c.ic) : ''}</em><span class="rune-name">${c.n}</span>${battle ? '<span class="ready-label">Готов</span><i class="cooldown-track"><i></i></i>' : ''}</button>`;
}
// «Карты» screen only: portrait card with fixed stat slots (battle hand and forge keep cardEl).
function menuCard(id, cls = '') {
  const c = CARDS[id], lv = levelOf(id), m = levelMult(lv), owned = S.own.includes(id), cd = CD[id] + 'с';
  const stats = c.frz ? [['area', c.rad, 'Радиус'], ['frz', c.frz + 'с', 'Заморозка'], ['cd', cd, 'Перезарядка']]
    : c.rally ? [['area', c.rad, 'Радиус'], ['spd', '35%', 'Скорость и атака'], ['cd', cd, 'Перезарядка']]
    : c.heal ? [['hp', Math.round(c.hp * m), 'Здоровье'], ['heal', Math.round(c.heal * m), 'Лечение'], ['cd', cd, 'Перезарядка']]
    : c.wall ? [['hp', Math.round(c.hp * m) + '<small>×' + c.k + '</small>', 'Здоровье каждого кристалла'], ['frz', c.wall + 'с', 'Стоит'], ['cd', cd, 'Перезарядка']]
    : c.sp
    ? [['area', c.rad, 'Радиус удара'], ['dmg', Math.round(c.d * m), 'Урон'], ['cd', cd, 'Перезарядка']]
    : [['hp', Math.round(c.hp * m) + (c.k > 1 ? '<small>×' + c.k + '</small>' : ''), c.k > 1 ? `Здоровье каждого из ${c.k}` : 'Здоровье'], ['dmg', Math.round(c.d * m), 'Урон'], ['cd', cd, 'Перезарядка']];
  const label = `${c.n}, уровень ${lv}. ${stats.map(([, v, t]) => `${t} ${String(v).replace(/<[^>]+>/g, '')}`).join(', ')}. ${c.desc}${owned ? '' : CAMP_RUNES.includes(id) ? '. Награда Похода' : '. Открывается в Кузнице'}`;
  return `<button type="button" class="card rune mc ${cls}${owned && lv >= 10 ? ' asc' : ''}" data-id="${id}"${owned ? skinAttr(id) : ''} aria-pressed="${cls.includes('sel')}" aria-label="${label}">` +
    `<span class="mc-art" aria-hidden="true"><span class="mc-lv">ур.${lv}</span>${owned && stars(lv) ? `<span class="mc-stars s${stars(lv)}"></span>` : ''}<span class="mc-check"></span>${owned ? '' : `<span class="mc-lock">${CAMP_RUNES.includes(id) ? 'Поход' : 'Кузница'}</span>`}</span>` +
    `<span class="rune-name${c.n.length > 8 && c.n !== 'Маг огня' ? ' long' : ''}">${c.n.replace("Бес-подрывник", "Подрывник")}</span>` +
    `<span class="mc-stats" aria-hidden="true">${stats.map(([k, v, t]) => `<span class="mc-stat ${k}" title="${t}"><i></i>${v}</span>`).join('')}</span></button>`;
}
function forgeItem(id) {
  const c = CARDS[id], lv = levelOf(id), owned = S.own.includes(id), cube = '<i class="cube-ic" aria-hidden="true"></i>';
  const pips = `<span class="lv-pips" aria-hidden="true">${Array.from({ length: MAX_LEVEL }, (_, i) => `<i class="${i < lv ? 'on' : ''}${i === 4 || i === 7 || i === 9 ? ' mile' : ''}"></i>`).join('')}</span>`;
  let action, info;
  if (!owned) {
    const at = CAMP_RUNES.includes(id) && typeof CDCampaign !== 'undefined' ? CDCampaign.runeStage(id) : '';
    action = at ? `<button type="button" class="forge-btn camp" data-camp-open="${at}">Поход<b>бой ${at.replace('-', '.')}</b></button>`
      : `<button type="button" class="forge-btn" data-unlock="${id}" ${S.cubes < UNLOCK_COST ? 'disabled' : ''}>Открыть<b>${cube}${UNLOCK_COST}</b></button>`;
    info = at ? c.desc : 'Новая руна для отряда';
  } else if (lv >= MAX_LEVEL) {
    action = '<button type="button" class="forge-btn max" disabled>Максимум<b>ур. 10</b></button>';
    info = `Вознесена · +${levelBonus(lv)}% ${c.sp ? 'урона' : 'здоровья и урона'}`;
  } else {
    const cost = UPGRADE_COST[lv + 1], req = levelReq(lv + 1), meta = S.meta && S.meta.lvl || 1, gated = req && meta < req;
    action = gated ? `<button type="button" class="forge-btn gated" disabled>Ур. игрока<b>${req}</b></button>`
      : `<button type="button" class="forge-btn" data-upgrade="${id}" ${S.cubes < cost ? 'disabled' : ''}>Улучшить<b>${cube}${cost}</b></button>`;
    info = `Ур. ${lv} → ${lv + 1}: +${levelBonus(lv + 1) - levelBonus(lv)}% ${c.sp ? 'урона' : 'здоровья и урона'} (всего +${levelBonus(lv + 1)}%)` + (gated ? ` · откроется на ${req}-м уровне игрока` : '');
  }
  return `<div class="unlock-item" data-forge="${id}">${cardEl(id)}<div class="forge-info"><b>${c.n}</b>${owned ? pips : ''}<small class="forge-level">${info}</small></div>${action}</div>`;
}
function ui() {
  const lg = leagueOf(S.tr), nx = nextLeague(S.tr);
  $('#tr').textContent = `${S.tr} · ${lg.n}`;
  $('#tr').title = nx ? `До лиги «${nx.n}»: ${nx.at - S.tr}` : 'Высшая лига';
  $('#co').textContent = S.coin;
  $('#deck').innerHTML = S.deck.map(id => menuCard(id)).join('');
  $('#coll').innerHTML = Object.keys(CARDS).filter(id => !S.deck.includes(id)).map(id => menuCard(id, (!S.own.includes(id) ? 'lock ' : '') + (selected === id ? 'sel' : ''))).join('');
  $('#cards').classList.toggle('picking', !!selected);
  const order = [...S.deck, ...Object.keys(CARDS).filter(id => !S.deck.includes(id))];
  const locked = order.filter(id => !S.own.includes(id)), owned = order.filter(id => S.own.includes(id));
  $('#unlock-list').innerHTML = [...locked, ...owned].map(forgeItem).join('');
  $('#difficulty').value = S.difficulty;
  $('#record').textContent = `Сражений: ${S.battles} · Побед: ${S.wins} · Лучшая серия: ${S.best} · Лига: ${lg.n}${nx ? ` (до «${nx.n}» ещё ${nx.at - S.tr} куб.)` : ''}`;
  const achList = $('#ach-list');
  if (achList) {
    const done = ACHIEVEMENTS.filter(a => S.ach[a.id]).length;
    $('#ach-count').textContent = `${done} из ${ACHIEVEMENTS.length}`;
    const I = n => window.CDIcons ? CDIcons.svg(n) : '';
    achList.innerHTML = ACHIEVEMENTS.map(a => `<li class="${S.ach[a.id] ? 'done' : ''}${a.s ? ' rare' : ''}"><i class="ach-ic">${I(S.ach[a.id] ? 'medal' : a.s ? 'crystal' : 'medal')}</i><div><b>${a.n}</b><span>${a.d}</span></div><em>${S.ach[a.id] ? `${I('check')}<small>получено</small>` : `<span class="cu-n"><i class="cube-ic" aria-hidden="true"></i>${a.r}</span>${a.s ? `<span class="sh-n"><i class="shard-ic" aria-hidden="true"></i>${a.s}</span>` : ''}`}</em></li>`).join('');
  }
  if (typeof CDMetaUI !== 'undefined') CDMetaUI.refresh();
}
$('#deck').onclick = e => {
  const el = e.target.closest('.card');
  if (!el || !selected || !S.own.includes(selected)) return;
  const i = [...el.parentNode.children].indexOf(el), next = [...S.deck];
  next[i] = selected;
  if (!next.some(id => !CARDS[id].sp)) { $('#deckhint').textContent = 'Оставь хотя бы одного бойца в отряде.'; return; }
  S.deck = next; selected = null;
  $('#deckhint').textContent = 'Выбери руну в коллекции, затем замени одну из четырёх.';
  save(); ui();
};
$('#coll').onclick = e => {
  const el = e.target.closest('.card');
  if (el && S.own.includes(el.dataset.id)) { selected = el.dataset.id; ui(); }
  else if (el) $('#deckhint').textContent = CAMP_RUNES.includes(el.dataset.id) && typeof CDCampaign !== 'undefined' ? `«${CARDS[el.dataset.id].n}» ждёт в Походе: победи в бою ${CDCampaign.runeStage(el.dataset.id).replace('-', '.')}.` : 'Эту руну можно открыть в Кузнице.';
};
$('#unlock-list').onclick = e => {
  const camp = e.target.closest('[data-camp-open]');
  if (camp) { if (window.CDCampaignUI) CDCampaignUI.openMap(camp.dataset.campOpen); return; }
  const unlock = e.target.closest('[data-unlock]')?.dataset.unlock;
  const upgrade = e.target.closest('[data-upgrade]')?.dataset.upgrade;
  const spendCubes = (amt, ref, note) => typeof CDMeta !== 'undefined' ? CDMeta.wallet.spend(S, 'cube', amt, 'forge', ref, note) : (S.cubes >= amt ? (S.cubes -= amt, true) : false);
  const flash = (id, text) => { const el = document.querySelector(`#unlock-list [data-forge="${id}"]`); if (!el) return; el.classList.remove('leveled'); void el.offsetWidth; el.classList.add('leveled'); el.dataset.gain = text; };
  if (unlock && hasOwn(CARDS, unlock) && !CAMP_RUNES.includes(unlock) && !S.own.includes(unlock) && S.cubes >= UNLOCK_COST) {
    if (!spendCubes(UNLOCK_COST, 'unlock:' + unlock, 'Открыта руна «' + CARDS[unlock].n + '»')) return;
    S.own.push(unlock); S.lv[unlock] = 1; const got = grantAchievements(); save(); ui(); sound('unlock'); flash(unlock, 'Открыта!');
    $('#shopmsg').textContent = `Открыта руна: ${CARDS[unlock].n}` + got.map(a => ` · Достижение «${a.n}» +${a.r}`).join('');
  } else if (upgrade && S.own.includes(upgrade)) {
    const lv = levelOf(upgrade), cost = UPGRADE_COST[lv + 1], req = levelReq(lv + 1);
    if (lv >= MAX_LEVEL || S.cubes < cost || (req && (S.meta && S.meta.lvl || 1) < req)) return;
    if (!spendCubes(cost, 'upgrade:' + upgrade + ':' + (lv + 1), '«' + CARDS[upgrade].n + '» → уровень ' + (lv + 1))) return;
    S.lv[upgrade] = lv + 1; const got = grantAchievements(); save(); ui(); sound('upgrade'); flash(upgrade, `ур. ${lv + 1} · +${levelBonus(lv + 1) - levelBonus(lv)}%`);
    $('#shopmsg').textContent = `${CARDS[upgrade].n}: уровень ${lv + 1}!${stars(lv + 1) > stars(lv) ? ' Новая звезда руны!' : ''}` + got.map(a => ` · Достижение «${a.n}» +${a.r}`).join('');
  }
};
$('#difficulty').onchange = e => { if (e.target.value === 'auto' || hasOwn(DIFF, e.target.value)) { S.difficulty = e.target.value; save(); } };
document.querySelectorAll('nav button').forEach(b => b.onclick = () => {
  document.querySelectorAll('nav button,.tab').forEach(x => { x.classList.remove('on'); x.removeAttribute('aria-current'); });
  b.classList.add('on'); b.setAttribute('aria-current', 'page'); $('#' + b.dataset.t).classList.add('on');
});
$('#export').onclick = async () => {
  const code = exportCode(), msg = $('#savemsg');
  try { await navigator.clipboard.writeText(code); msg.textContent = 'Код скопирован. Сохрани его в заметках.'; }
  catch (_) { prompt('Скопируй и сохрани этот код:', code); msg.textContent = 'Сохрани код в заметках.'; }
};
$('#import').onclick = () => {
  const code = prompt('Вставь код прогресса (начинается с CD1.)'), msg = $('#savemsg');
  if (!code) return;
  const data = importCode(code);
  if (!data) { msg.textContent = 'Код не подошёл. Проверь, что он скопирован целиком.'; return; }
  if (!confirm(`Заменить прогресс? В коде: побед ${data.wins}, кубов ${data.cubes}, осколков ${data.coin}.`)) return;
  S = data; selected = null; save(); ui(); msg.textContent = 'Прогресс восстановлен.';
};

/* ------------------------------------------------------------------ battle state */
const cv = $('#cv');
let G = null, raf = 0, gesture = null, drag = null, ignoreClickUntil = 0, hintTimer = 0, bannerTimer = 0;
const route = x => x < 130 ? 'left' : x > 230 ? 'right' : 'center';
const HOLD = [-.3, .3, -.75, .75, 0, -1, 1, -.52, .52];   // shrine hold slots, as a fraction of the half-width available on the bank
const tower = (team, x, y, king) => ({ team, x, y, king: !!king, hp: king ? 3600 : 1100, max: king ? 3600 : 1100, rad: king ? 37 : 16, r: king ? 112 : 96, d: king ? 65 : 42, as: king ? 1 : 1.1, cd: 0 });
function structures() { return [tower(0, 53, 391, false), tower(0, 307, 391, false), tower(0, 180, 508, true), tower(1, 53, 169, false), tower(1, 307, 169, false), tower(1, 180, 52, true)]; }
function core(team) { return G.tw.find(t => t.team === team && t.king); }
function ratio(team) { const t = core(team); return Math.max(0, t.hp) / t.max; }
const alive = team => G.u.filter(u => u.team === team && u.hp > 0).length;
const inRift = (y, r) => Math.abs(y - RIFT.y) < RIFT.half + r * .6;
const deckClosed = b => b.state === 'open' || b.state === 'warn' || b.state === 'clear';
const enterable = b => b.state === 'open';
function deckAt(x, r) { if (!G || !G.br) return null; for (const b of G.br) if (deckClosed(b) && Math.abs(x - b.x) <= BRIDGE_W / 2 - r * .5) return b; return null; }
function onBridge(b) { return G.u.some(u => u.hp > 0 && inRift(u.y, u.rad) && Math.abs(u.x - b.x) < BRIDGE_W / 2 + u.rad * .5); }
// Direction a unit on a deck walks: across if it started crossing on purpose, otherwise back to the nearer bank.
const deckDir = u => u.crossing ? u.crossDir : (u.y < RIFT.y ? -1 : 1);
// Two lanes per deck (keep right for the walking direction): opposite streams pass side by side.
const laneX = (b, u, dir) => clamp(b.x + (dir < 0 ? 1 : -1) * BRIDGE_W / 4, b.x - BRIDGE_W / 2 + u.rad, b.x + BRIDGE_W / 2 - u.rad);
// open → warn (1 s amber seam, no new entries) → clear (wait for units on the deck) → part → apart (4 s) → join → open.
// Strictly one bridge at a time: the other stays 'open' for the whole cycle.
function bridgeStep(dt) {
  const br = G.br;
  if (br.every(b => b.state === 'open')) { G.brWait -= dt; if (G.brWait <= 0) { const b = br[G.brNext]; b.state = 'warn'; b.t = 0; } return; }
  for (const b of br) {
    if (b.state === 'open') continue;
    b.t += dt;
    if (b.state === 'warn' && b.t >= BRIDGE_T.warn) { b.state = 'clear'; b.t = 0; }
    if (b.state === 'clear' && !onBridge(b)) { b.state = 'part'; b.t = 0; G.ev.push({ type: 'bridge', x: b.x, open: false }); }
    if (b.state === 'part') { b.gap = Math.min(1, b.t / BRIDGE_T.part); if (b.t >= BRIDGE_T.part) { b.state = 'apart'; b.t = 0; b.gap = 1; } }
    if (b.state === 'apart' && b.t >= BRIDGE_T.apart) { b.state = 'join'; b.t = 0; }
    if (b.state === 'join') { b.gap = Math.max(0, 1 - b.t / BRIDGE_T.join); if (b.t >= BRIDGE_T.join) { b.state = 'open'; b.t = 0; b.gap = 0; G.brNext = 1 - G.brNext; G.brWait = BRIDGE_T.between; G.ev.push({ type: 'bridge', x: b.x, open: true }); } }
  }
}
// Where a ground unit should actually walk on its way to (x, y): straight if both are on the same bank,
// otherwise to the head of an open bridge, then across it. Units already on a deck always finish crossing.
function waypoint(u, x, y) {
  if (!G.br) return [x, y];
  const edge = RIFT.half + u.rad + 1;
  if (inRift(u.y, u.rad)) {
    const b = deckAt(u.x, u.rad);
    if (b) { const dir = deckDir(u); return [laneX(b, u, dir), RIFT.y + dir * (edge + 3)]; }
    return [x, y];
  }
  const su = u.y < RIFT.y ? -1 : 1, sd = y < RIFT.y ? -1 : 1;
  // A unit that has committed to a bridge keeps walking onto it (no toggling between "go to the bridge head"
  // and "cross" every step, which made big units bob and spin at the entrance). The commitment ends when the
  // unit reaches the far bank or the bridge stops accepting new walkers.
  if (u.crossing && u.crossDir === -su && su !== sd) { const cb = G.br[u.br]; if (cb && enterable(cb)) return [laneX(cb, u, -su), RIFT.y - su * (edge + 3)]; }
  u.crossing = false;
  if (su === sd && !inRift(y, u.rad)) { u.br = -1; return [x, y]; }
  let b = G.br[u.br];
  if (!b || !enterable(b)) {
    let best = Infinity; b = null;
    G.br.forEach((c, i) => { if (!enterable(c)) return; const cost = Math.abs(u.x - c.x) + Math.abs(x - c.x); if (cost < best) { best = cost; b = c; u.br = i; } });
  }
  if (!b) return [u.x, RIFT.y + su * edge];              // no open bridge (never happens: the other one is always open)
  const ex = laneX(b, u, -su);
  u.crossDir = -su;
  if (Math.abs(u.x - ex) < 4 && Math.abs(u.y - (RIFT.y + su * edge)) < 6) { u.crossing = true; return [ex, RIFT.y - su * (edge + 3)]; }
  return [ex, RIFT.y + su * edge];
}
function constrain(u, oldX = u.x, oldY = u.y) {
  const rad = u.rad || 12;
  u.x = clamp(u.x, rad, W - rad); u.y = clamp(u.y, rad, H - rad);
  if (u.fly) return;
  if (G && G.br && inRift(u.y, rad) && !deckAt(u.x, rad)) {
    const was = inRift(oldY, rad) ? deckAt(oldX, rad) : null;
    if (was) u.x = clamp(u.x, was.x - BRIDGE_W / 2 + rad * .5, was.x + BRIDGE_W / 2 - rad * .5);
    else u.y = RIFT.y + (oldY < RIFT.y ? -1 : 1) * (RIFT.half + rad * .6 + .01);
  }
  for (const t of G.tw) {
    if (t.hp <= 0) continue;
    const min = t.rad + rad, dx = u.x - t.x, dy = u.y - t.y, d = Math.hypot(dx, dy);
    if (d >= min) continue;
    let nx = dx, ny = dy, len = d;
    if (len < .001) { nx = oldX - t.x; ny = oldY - t.y; len = Math.hypot(nx, ny); if (len < .001) { nx = 0; ny = u.team ? 1 : -1; len = 1; } }
    u.x = clamp(t.x + nx / len * (min + .01), rad, W - rad);
    u.y = clamp(t.y + ny / len * (min + .01), rad, H - rad);
  }
}
function validPoint(p) { return !!(p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H); }
function placementError(p, c, slot = G?.sel) {
  if (!G || !c) return 'Выбери руну';
  if (!validPoint(p)) return 'Коснись арены';
  if (!(G.cool[0][G.hand[slot]] <= .0001)) return 'Руна ещё заряжается';
  if (c.sp) return '';
  if (p.y < DEPLOY) return 'Бойцов можно призвать только на своей половине';
  if (G.tw.some(t => t.hp > 0 && dist(p, t) < t.rad + (c.big ? 19 : 12))) return 'Слишком близко к башне';
  if (alive(0) >= UNIT_LIMIT) return 'На поле слишком много бойцов';
  return '';
}
function placement(p, c, slot = G?.sel) {
  if (!G || !c || G.done || G.paused) return false;
  return placementError(p, c, slot) === '';
}
function spawn(id, team, x, y, { bonus = false } = {}) {
  const c = CARDS[id];
  if (!c || c.sp) return;
  const m = bonus ? 1 : (G.mult && G.mult[team] && G.mult[team][id]) || 1;
  const B = team === 0 && G.mod && !bonus ? G.mod : null, hp = c.hp * m * (B ? 1 + (B.hp || 0) : 1), dm = c.d * m * (B ? 1 + (B.dmg || 0) : 1), k = c.k + (B && B.crowd && c.k > 1 && !c.wall ? B.crowd : 0);
  for (let i = 0; i < k; i++) {
    if (alive(team) >= UNIT_LIMIT) break;
    const u = { ...c, id, team, x: x + (i - (k - 1) / 2) * (c.gap || 18), y: y + (c.wall ? 0 : rnd(-4, 4)), hp: Math.round(hp), max: Math.round(hp), d: Math.round(dm), cd: .5, rad: c.big ? 19 : c.wall ? 11 : c.k > 2 ? 10 : 12, path: bonus || c.fly ? 'attack' : route(x), bonus, attackSeq: 0, moving: false };
    if (c.heal) u.heal = Math.round(c.heal * m);
    if (B && B.spd && !c.wall) u.s = c.s * (1 + B.spd);
    if (c.wall) u.life = c.wall;
    if (bonus) { u.hp = u.max = 1050; u.d = 75; u.s = 34; u.r = 20; u.as = 1.2; u.bld = 0; u.rad = 19; }
    else u.y = team ? Math.min(u.y, H - DEPLOY) : Math.max(u.y, DEPLOY);
    constrain(u);
    u.px = u.x; u.py = u.y;          // previous step position, for render interpolation
    G.u.push(u);
  }
}
// 6.0 summoner: one small golem next to the caller, never more than four of its own at a time.
function callMinion(u) {
  if (alive(u.team) >= UNIT_LIMIT || G.u.filter(o => o.caller === u && o.hp > 0).length >= 4) return;
  const c = CARDS.swarm, m = u.max / CARDS.summoner.hp, a = (G.u.length % 2 ? 1 : -1) * 17, dir = u.team ? 1 : -1;
  const o = { ...c, id: 'swarm', team: u.team, x: u.x + a, y: u.y + dir * 6, hp: Math.round(c.hp * 1.3 * m), max: Math.round(c.hp * 1.3 * m), d: Math.round(c.d * 1.2 * m), cd: .5, rad: 10, path: u.path, bonus: false, attackSeq: 0, moving: false, caller: u };
  constrain(o, u.x, u.y); o.px = o.x; o.py = o.y; G.u.push(o); u.attackSeq++;
  G.fx.push({ k: 'c', x: o.x, y: o.y, r: 14, l: .3, card: 'call', team: u.team });
}
function castSpell(id, team, x, y, d) {
  const c = CARDS[id], r = c.rad * (team === 0 && G.mod ? 1 + (G.mod.spell || 0) : 1);
  if (c.rally) {
    G.fx.push({ k: 'c', x, y, r, l: .32, card: 'rally', team });
    for (const o of G.u) if (o.team === team && o.hp > 0 && !o.wall && Math.hypot(o.x - x, o.y - y) <= r + o.rad) { o.rallyT = c.rally; o.hp = Math.min(o.max, o.hp + o.max * RALLY.heal * (o.bonus ? .4 : 1)); }
    return;
  }
  blast(x, y, r, d, team, .4, id);
  if (c.frz) {
    for (const o of G.u) if (o.team !== team && o.hp > 0 && !o.wall && Math.hypot(o.x - x, o.y - y) <= r + o.rad) o.freezeT = Math.max(o.freezeT || 0, o.boss ? c.frz * .35 : c.frz);
    for (const o of G.tw) if (o.team !== team && o.hp > 0 && Math.hypot(o.x - x, o.y - y) <= r + o.rad) o.frz = c.frz;
  }
}
function blast(x, y, r, d, team, m, card = 'impact', src = null) {
  G.fx.push({ k: 'c', x, y, r, l: card === 'meteor' ? .62 : .32, card, team, a: src });
  for (const o of [...G.u, ...G.tw]) if (o.team !== team && o.hp > 0 && Math.hypot(o.x - x, o.y - y) <= r + o.rad) o.hp -= d * (o.king === undefined ? 1 : m);
}
function playRune(team, id, p) {
  const c = CARDS[id];
  if (!G || G.done || G.paused || !c || !validPoint(p) || !hasOwn(G.cool[team], id) || G.cool[team][id] > 0) return false;
  if (!c.sp && (team === 0 ? p.y < DEPLOY : p.y > H - DEPLOY)) return false;
  if (!c.sp && G.tw.some(t => t.hp > 0 && dist(p, t) < t.rad + (c.big ? 19 : 12))) return false;
  if (!c.sp && alive(team) >= UNIT_LIMIT) return false;
  G.cool[team][id] = CD[id] * (team ? (G.bot || DIFF[G.difficulty]).factor : 1 - (G.mod && G.mod.cd || 0)) * (c.sp && G.mode === 'starfall' ? .5 : 1);
  if (c.sp) castSpell(id, team, p.x, p.y, Math.round(c.d * ((G.mult[team] && G.mult[team][id]) || 1) * (team === 0 && G.mod ? 1 + (G.mod.spell || 0) : 1)));
  else { spawn(id, team, p.x, p.y); if (team === 0 && G.mod && G.mod.twin > (G.twins || 0)) { G.twins = (G.twins || 0) + 1; spawn(id, team, p.x, p.y + 16); } }
  G.ev.push({ type: 'cast', team, id, x: p.x, y: p.y, sp: !!c.sp });
  if (G.stats) G.stats.runes[team]++;
  if (team === 0) { const t = G.tally || (G.tally = { cast: {}, units: 0, spells: 0 }); if (c.sp) t.spells++; else { t.cast[id] = (t.cast[id] || 0) + 1; t.units += c.k || 1; } }
  return true;
}
// 4.3: in a friend match (G.net) the rune is sent to the server, which validates and plays it; solo play is unchanged.
function castRune(id, p, slot) { return G.net ? G.net.cast(slot, id, p) : playRune(0, id, p); }
function pickAiDeck() { return [...pick(S.wins >= 5 ? [...AI_DECKS, ...AI_DECKS_60] : AI_DECKS)]; }
// The bot keeps up with the player's rune upgrades: easy never does, normal stays one level
// behind, hard matches the player's average level (at least level 2).
function botLevelFor(difficulty) {
  const avg = S.deck.reduce((sum, id) => sum + levelOf(id), 0) / S.deck.length;
  if (difficulty === 'easy') return 1;
  if (difficulty === 'normal') return clamp(Math.round(avg) - 1, 1, MAX_LEVEL);
  return clamp(Math.max(2, Math.round(avg)), 1, MAX_LEVEL);
}
function start() {
  if (raf) cancelAnimationFrame(raf);
  raf = 0; gesture = null; cancelDrag();
  // 5.0: a campaign stage (campaign-70.js) or a free battle; in a free battle «Авто» picks the bot's strength.
  const CC = typeof CDCampaign !== 'undefined' ? CDCampaign : null, stage = CC ? CC.take() : null;
  const auto = !stage && CC && S.difficulty === 'auto' ? CC.autoBot(S) : null;
  const tier = stage ? CC.TIERS[stage.bot[2]] : auto ? auto.tier : hasOwn(DIFF, S.difficulty) ? S.difficulty : 'normal';
  const ai = stage ? [...stage.deck] : pickAiDeck(), botLevel = levelMult(stage ? stage.lv : botLevelFor(tier));
  G = {
    mid: Date.now().toString(36) + Math.floor(Math.random() * 1e9).toString(36),
    mode: !stage && typeof CDMeta !== 'undefined' && S.meta ? CDMeta.takeMode(S) : '',
    t: MATCH, u: [], fx: [], ev: [], hand: [...S.deck], ai, sel: -1, at: 2.5, stage, bot: auto ? { wait: auto.wait, factor: auto.factor } : null, auto: !!auto, done: 0, paused: false,
    last: performance.now(), acc: 0, alpha: 1, steps: 0, finishAge: 0, hud: { evi: 0 }, difficulty: tier, tw: structures(),
    cool: [Object.fromEntries(S.deck.map(id => [id, 0])), Object.fromEntries(ai.map(id => [id, 0]))],
    mult: [Object.fromEntries(S.deck.map(id => [id, levelMult(levelOf(id))])), Object.fromEntries(ai.map(id => [id, botLevel]))],
    rage: [0, 0], finalOn: false, aiPush: null,
    stats: { runes: [0, 0], obelisks: [0, 0], crystal: [0, 0] },   // 3.3 match summary (obelisks = destroyed by that side)
    coach: S.battles < 3 && !(stage && stage.tut) ? { done: {}, wait: MATCH } : null,
    shrine: { next: SHRINE.period, owner: -1, contested: false, charge: 0, candidate: -1, pulse: 0, lastAward: -1, awards: [0, 0], ctrl: 0, held: [0, 0], w: [0, 0], shock: 0, state: 'neutral', lost: -1 },
    br: BRIDGE_X.map(x => ({ x, state: 'open', t: 0, gap: 0 })), brNext: 0, brWait: BRIDGE_T.first
  };
  if (stage) CC.setup(G, S);
  $('#game').hidden = false; $('#res').hidden = true; $('#pausemenu').hidden = true;
  hand(); V.begin(G); upd();
  raf = requestAnimationFrame(loop);
}
function hand() { $('#hand').innerHTML = G.hand.map((id, i) => cardEl(id, G.sel === i ? 'sel' : '', true)).join(''); G.hud.runes = ''; }
function markSelection() { [...$('#hand').children].forEach((el, i) => el.classList.toggle('sel', !!G && G.sel === i)); }

/* ------------------------------------------------------------------ input */
function hint(text, ms = 1700) {
  const t = $('#toast');
  if (!t || !text) return;
  t.textContent = text; t.classList.add('on');
  clearTimeout(hintTimer); hintTimer = setTimeout(() => t.classList.remove('on'), ms);
}
// 3.3 coach: the first three battles explain each system once, at the moment it first matters.
const COACH = [
  { id: 'deploy', when: g => MATCH - g.t > 3 && g.stats.runes[0] === 0, text: 'Перетащи руну из руки на свою половину поля' },
  { id: 'march', when: g => g.stats.runes[0] >= 1 && MATCH - g.t > 6, text: 'Бойцы сами идут к башням. Через лаву — только по мостам' },
  { id: 'crystal', when: g => MATCH - g.t > 14, text: 'Святилище в центре: заполни шкалу и удержи — пробудится хранитель' },
  { id: 'spell', when: g => MATCH - g.t > 25 && g.hand.some(id => CARDS[id].sp && g.cool[0][id] <= 0) && g.u.some(u => u.team === 1 && u.y > 200), text: 'Заклинание бьёт в любую точку — и по кристаллу врага' },
  { id: 'final', when: g => g.t <= FINAL, text: 'Последняя минута: руны заряжаются вдвое быстрее' }
];
function coachStep() {
  const c = G.coach;
  if (!c || G.t > c.wait) return;
  const next = COACH.find(x => !c.done[x.id] && x.when(G));
  if (!next) return;
  c.done[next.id] = 1; c.wait = G.t - 6;          // at most one coach line every 6 s
  hint(next.text, 3600);
}
function pulseHand() { const h = $('#hand'); h.classList.remove('pulse'); void h.offsetWidth; h.classList.add('pulse'); }
function selectSlot(i) {
  if (!G || G.done || G.paused || i < 0 || i >= G.hand.length) return;
  if (G.cool[0][G.hand[i]] > 0) { hint(`Руна заряжается: ещё ${Math.ceil(G.cool[0][G.hand[i]])} с`); return; }
  if (!CARDS[G.hand[i]].sp && alive(0) >= UNIT_LIMIT) { hint('На поле максимум бойцов — подожди или примени заклинание'); return; }
  cancelGesture(); G.sel = G.sel === i ? -1 : i; markSelection(); upd();
}
$('#hand').onclick = e => {
  if (performance.now() < ignoreClickUntil) return;
  const el = e.target.closest('.card');
  if (!el || !G || G.done) return;
  selectSlot([...$('#hand').children].indexOf(el));
};
cv.onpointerdown = e => {
  if (!G || G.done || G.paused || gesture || e.button > 0) return;
  if (G.sel < 0) { hint('Сначала выбери руну внизу'); pulseHand(); return; }
  const c = CARDS[G.hand[G.sel]], p = V.pick(e);
  gesture = { id: e.pointerId, slot: G.sel };
  if (V.preview) V.preview(p, c, placement(p, c));
  if (e.pointerId !== undefined && cv.setPointerCapture) try { cv.setPointerCapture(e.pointerId); } catch (_) {}
};
cv.onpointerup = e => {
  if (!gesture || gesture.id !== e.pointerId) return;
  const g = gesture; gesture = null;
  if (V.preview) V.preview(null);
  if (!G || G.done || G.sel !== g.slot || G.sel < 0) return;
  const p = V.pick(e), id = G.hand[G.sel], c = CARDS[id];
  if (!placement(p, c)) { hint(placementError(p, c)); sound('error'); return; }
  if (!castRune(id, p, g.slot)) return;
  G.sel = -1; markSelection(); upd();
};
cv.addEventListener('pointermove', e => {
  if (!G || G.done || G.sel < 0 || !V.preview || (gesture && gesture.id !== e.pointerId) || drag) return;
  const c = CARDS[G.hand[G.sel]], p = V.pick(e);
  V.preview(p, c, placement(p, c));
}, { passive: true });
function cancelGesture() { gesture = null; if (V.preview) V.preview(null); }
cv.addEventListener('pointercancel', cancelGesture);
cv.addEventListener('lostpointercapture', cancelGesture);
cv.addEventListener('pointerleave', () => { if (!gesture && !drag && V.preview) V.preview(null); }, { passive: true });

// Drag a rune from the hand straight onto the arena (a tap still selects it).
const overCanvas = e => { const r = cv.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };
function moveGhost(e, show) {
  const g = $('#ghost');
  if (!g || !g.style) return;
  g.hidden = !show;
  if (show) g.style.transform = `translate(${Math.round(e.clientX)}px,${Math.round(e.clientY)}px)`;
}
function cancelDrag() {
  if (!drag) return;
  drag.el.classList.remove('dragging');
  moveGhost(null, false);
  drag = null;
  if (V.preview) V.preview(null);
}
$('#hand').addEventListener('pointerdown', e => {
  const el = e.target.closest && e.target.closest('.card');
  if (!el || !G || G.done || G.paused || drag || e.button > 0) return;
  const slot = [...$('#hand').children].indexOf(el);
  if (slot < 0) return;
  drag = { slot, pointer: e.pointerId, x: e.clientX, y: e.clientY, moved: false, el };
  try { el.setPointerCapture(e.pointerId); } catch (_) {}
});
$('#hand').addEventListener('pointermove', e => {
  if (!drag || drag.pointer !== e.pointerId || !G) return;
  if (!drag.moved) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 12) return;
    if (G.cool[0][G.hand[drag.slot]] > 0) { hint('Руна ещё заряжается'); cancelDrag(); return; }
    drag.moved = true; cancelGesture(); G.sel = drag.slot; markSelection();
    drag.el.classList.add('dragging');
    const g = $('#ghost');
    if (g) g.dataset.id = G.hand[drag.slot];
  }
  const over = overCanvas(e), c = CARDS[G.hand[drag.slot]], p = over ? V.pick(e) : null;
  moveGhost(e, true);
  if (V.preview) V.preview(p, c, p ? placement(p, c, drag.slot) : false);
}, { passive: true });
$('#hand').addEventListener('pointerup', e => {
  if (!drag || drag.pointer !== e.pointerId) return;
  const d = drag;
  cancelDrag();
  if (!d.moved || !G) return;
  ignoreClickUntil = performance.now() + 400;
  const id = G.hand[d.slot], c = CARDS[id];
  if (overCanvas(e)) {
    const p = V.pick(e);
    if (placement(p, c, d.slot) && castRune(id, p, d.slot)) { G.sel = -1; markSelection(); upd(); return; }
    hint(placementError(p, c, d.slot) || 'Сюда нельзя'); sound('error');
  }
  G.sel = -1; markSelection();
});
$('#hand').addEventListener('pointercancel', cancelDrag);
document.addEventListener('keydown', e => {
  if (!G || G.done) return;
  if (e.key === 'Escape' || e.key === 'p' || e.key === 'з') { setPaused(!G.paused); return; }
  const n = Number(e.key);
  if (n >= 1 && n <= 4) selectSlot(n - 1);
});

/* ------------------------------------------------------------------ pause and exit */
function setPaused(on) {
  if (!G || G.done) return;
  if (G.net) { G.net.menu(!!on); return; }
  G.paused = !!on;
  G.menu = G.paused;               // the renderer freezes visuals only behind the pause menu
  $('#pausemenu').hidden = !G.paused;
  if (G.paused) { cancelGesture(); cancelDrag(); }
  G.last = performance.now(); G.acc = 0;
  const q = $('#quit');
  q.textContent = 'Выйти из боя'; q.dataset.confirm = '';
  sound('pause');
}
function leaveBattle() {
  cancelGesture(); cancelDrag();
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
  if (V.stop) V.stop();
  const net = G && G.net;
  G = null;
  $('#game').hidden = true; $('#res').hidden = true; $('#pausemenu').hidden = true;
  if (net && net.left) net.left();
  ui();
}
$('#pause').onclick = () => setPaused(true);
$('#resume').onclick = () => setPaused(false);
$('#quit').onclick = () => {
  const q = $('#quit');
  if (q.dataset.confirm !== '1') { q.dataset.confirm = '1'; q.textContent = G && G.stage && G.stage.abyss ? 'Точно выйти? Потеряешь искру жизни' : G && G.net ? 'Точно сдаться? Победа уйдёт сопернику' : 'Точно выйти? Бой не засчитается'; return; }
  if (G && G.net) { G.net.forfeit(); return; }
  leaveBattle();
};
document.addEventListener('visibilitychange', () => {
  if (!G || G.net) return;
  cancelGesture(); cancelDrag();
  G.last = performance.now(); G.acc = 0;
  if (document.hidden && !G.done && !G.paused) setPaused(true);
});

/* ------------------------------------------------------------------ simulation */
function loop(now) {
  raf = 0;
  if (!G) return;
  const dt = Math.max(0, Math.min(.5, (now - G.last) / 1000));
  G.last = now;
  if (document.hidden) { G.acc = 0; raf = requestAnimationFrame(loop); return; }
  if (G.net) G.net.frame(now);
  else if (!G.done && !G.paused) {
    const slow = G.slowT > 0 ? (G.slowT -= dt, G.slowK || .35) : 1;   // 6.0: short slow motion on big moments (feel-72.js)
    G.acc += G.tutHold ? dt * .1 : dt * slow;                               // guided battle: time slows while it waits for the player
    while (G.acc + 1e-9 >= FIXED && !G.done) { step(FIXED); G.acc -= FIXED; }
    G.alpha = clamp(G.acc / FIXED, 0, 1);
  }
  V.frame(G); upd();
  if (G.done) { G.finishAge += dt; if (G.finishAge >= 3.4) return; }
  raf = requestAnimationFrame(loop);
}
// 3.2 capture: a control meter (-1 enemy .. +1 player) driven by weighted presence (see CAPTURE).
// Progress accumulates gradually and is never wiped by a single touch; contesting slows or freezes it;
// pushing the other side back is faster than building; the guardian needs real ownership time.
// Every 30 seconds the crystal awards at most one guardian, then resets. Bonus units cannot capture.
function captureWeight(u) {
  let w = hasOwn(CAPTURE.weight, u.id) ? CAPTURE.weight[u.id] : 1;
  if (u.hurtT > 0) w *= CAPTURE.hurtWeight;
  return w;
}
function shrineStep(dt) {
  const s = G.shrine, C = CAPTURE;
  if (!Number.isFinite(s.ctrl)) { s.ctrl = 0; s.held = [0, 0]; s.w = [0, 0]; s.shock = 0; s.lost = -1; }
  s.pulse = Math.max(0, s.pulse - dt);
  s.shock = Math.max(0, s.shock - dt);
  // A meteor or spark that lands on the crystal interrupts channelling for everyone.
  for (const f of G.fx) if (f.k === 'c' && !f.shrineSeen && (f.card === 'meteor' || f.card === 'spark' || f.card === 'freeze')) {
    f.shrineSeen = true;
    if (Math.hypot(f.x - SHRINE.x, f.y - SHRINE.y) <= SHRINE.rad + (f.r || 0) * .5) s.shock = C.shock;
  }
  const w = [0, 0];
  for (const u of G.u) {
    if (u.hp <= 0 || u.bonus) { u.inZone = false; continue; }
    // Damage taken since the last step marks the unit as fighting (recorded here, so every damage path counts).
    if (u.lastHp !== undefined && u.hp < u.lastHp) u.hurtT = C.hurt;
    else if (u.hurtT > 0) u.hurtT = Math.max(0, u.hurtT - dt);
    u.lastHp = u.hp;
    const d = dist(u, SHRINE);
    u.inZone = d <= SHRINE.rad || (u.inZone && d <= SHRINE.rad + C.exitPad);
    if (u.inZone) w[u.team] += captureWeight(u);
  }
  s.w = [Math.min(w[0], C.weightCap), Math.min(w[1], C.weightCap)];
  s.contested = s.w[0] > 0 && s.w[1] > 0;
  const net = s.w[0] - s.w[1], lead = net > 0 ? 0 : net < 0 ? 1 : -1, dir = lead === 0 ? 1 : -1;
  const before = s.ctrl;
  let rate = 0;
  if (s.shock > 0) rate = 0;
  else if (lead >= 0 && (!s.contested || Math.abs(net) >= C.deadband)) {
    rate = Math.pow(Math.abs(net), C.curve) / C.fullTime * (s.contested ? C.contest : 1);
    if (s.ctrl * dir < 0) rate *= C.drain;                        // eroding the other side's hold
  }
  if (rate > 0) s.ctrl = clamp(s.ctrl + dir * rate * dt, -1, 1);
  else if (!s.contested && lead < 0 && s.shock <= 0) {             // nobody there: drift toward neutral
    const k = C.decay * dt;
    s.ctrl = Math.abs(s.ctrl) <= k ? 0 : s.ctrl - Math.sign(s.ctrl) * k;
  }
  // Ownership with hysteresis: gained at full control, lost only when the meter returns to neutral.
  const prev = s.owner;
  if (s.ctrl >= 1 - 1e-9) s.owner = 0;
  else if (s.ctrl <= -1 + 1e-9) s.owner = 1;
  else if (s.owner === 0 && s.ctrl <= 0) s.owner = -1;
  else if (s.owner === 1 && s.ctrl >= 0) s.owner = -1;
  if (prev >= 0 && s.owner !== prev) { s.lost = prev; if (G.ev) G.ev.push({ type: 'shrinelost', team: prev }); }
  if (s.owner >= 0 && G.stats) G.stats.crystal[s.owner] += dt;
  if (s.owner >= 0 && !s.contested) s.held[s.owner] += dt;     // contested time never counts toward the guardian
  // Legacy fields read by the renderers and the bot: candidate = side whose control is rising or held.
  const moving = s.ctrl - before;
  s.candidate = moving > 1e-9 ? 0 : moving < -1e-9 ? 1 : s.owner >= 0 ? s.owner : s.ctrl > 0 ? 0 : s.ctrl < 0 ? 1 : -1;
  s.charge = Math.abs(s.ctrl) * 1.5;
  s.state = s.shock > 0 ? 'shock' : s.contested ? (rate > 0 ? 'push' : 'contested') : s.owner >= 0 ? (moving !== 0 && Math.sign(moving) !== (s.owner ? -1 : 1) ? 'losing' : 'owned') : rate > 0 ? 'capture' : s.ctrl !== 0 ? 'fading' : 'neutral';
  s.next -= dt;
  if (s.next <= 1e-7) {
    const winner = s.owner >= 0 && s.held[s.owner] >= C.minHold - 1e-9 ? s.owner : -1;
    s.lastAward = -1; s.pulse = .7;
    // 3.3 anti-snowball: one living guardian per side. While yours stands the crystal cannot wake another,
    // so the opponent's counterplay is to bring the guardian down.
    const guarded = winner >= 0 && G.u.some(u => u.bonus && u.team === winner && u.hp > 0);
    if (guarded && G.ev) G.ev.push({ type: 'guardianblocked', team: winner });
    if (winner >= 0 && !guarded && alive(winner) < UNIT_LIMIT) {
      spawn('colossus', winner, 180, 280 + (winner ? 1 : -1) * (RIFT.half + 22), { bonus: true });
      s.awards[winner]++; s.lastAward = winner; s.pulse = 2;
      G.fx.push({ k: 'c', x: 180, y: 280, r: SHRINE.rad, l: .32, card: 'shrine', team: winner });
      if (G.ev) G.ev.push({ type: 'guardian', team: winner });
    }
    for (const u of G.u) if (u.path === 'center') u.path = 'attack';
    // A new period starts from neutral for both sides: the guardian is the reward, never a permanent lock.
    s.owner = -1; s.candidate = -1; s.charge = 0; s.ctrl = 0; s.held = [0, 0]; s.contested = false; s.state = 'neutral';
    s.next = Math.max(s.next + (s.period || SHRINE.period), dt);
  }
}

/* --- bot ------------------------------------------------------------ */
// The densest group of enemy units a blast of radius r can hit.
function bestBlast(foes, r) {
  let best = null;
  for (const a of foes) {
    let n = 0, big = false;
    for (const b of foes) if (Math.hypot(a.x - b.x, a.y - b.y) <= r + (b.rad || 12) * .5) { n++; if (b.big || b.bonus) big = true; }
    if (!best || n > best.n) best = { x: a.x, y: a.y, n, big };
  }
  return best;
}
function counterPick(units, threat) {
  const small = threat.filter(u => u.k > 1).length, heavy = threat.some(u => u.big || u.bonus);
  const order = heavy ? COUNTER.heavy : small >= 3 ? COUNTER.crowd : COUNTER.any;
  return order.find(id => units.includes(id)) || pick(units);
}
function chooseLane() {
  const d = G.difficulty;
  const sh = G.shrine;
  if (d !== 'easy' && sh.next < 12) return 'center';
  // Outweighed on the crystal: reinforce it instead of opening a new lane.
  if (d !== 'easy' && sh.w[0] > sh.w[1] + CAPTURE.deadband && (sh.ctrl > 0 || sh.owner === 0)) return 'center';
  // 3.2: ownership needs CAPTURE.minHold seconds, so a smart bot claims the crystal early in the period.
  if (d !== 'easy' && sh.ctrl <= 0 && sh.next >= CAPTURE.minHold + 4 && sh.next <= 24 && Math.random() < (d === 'hard' ? .6 : .4)) return 'center';
  if (G.aiPush && G.t > G.aiPush.until) return G.aiPush.lane;
  if (d === 'hard' && Math.random() < .75) {
    const ob = x => G.tw.find(t => t.team === 0 && !t.king && t.x === x);
    const l = ob(53), r = ob(307), lh = l.hp > 0 ? l.hp : -1, rh = r.hp > 0 ? r.hp : -1;
    return lh === rh ? pick(['left', 'right']) : lh < rh ? 'left' : 'right';
  }
  const r = Math.random();
  return r < .38 ? 'center' : r < .69 ? 'left' : 'right';
}
function pickAttack(units) {
  units = units.filter(id => !CARDS[id].wall); if (!units.length) return '';
  if (G.difficulty === 'easy') return pick(units);
  if (G.aiPush && G.t > G.aiPush.until) { const s = SUPPORT.find(id => units.includes(id)); if (s) return s; }
  if (G.shrine.next < 12 && units.includes('mage')) return 'mage';
  const tank = TANKS.find(id => units.includes(id));
  if (tank && (G.difficulty === 'hard' || Math.random() < .5)) return tank;
  return pick(units);
}
function aiStep(dt) {
  if ((G.at -= dt) > 0) return;
  const D = G.bot || DIFF[G.difficulty];
  G.at = D.wait + rnd(0, .55);
  const ready = G.ai.filter(id => G.cool[1][id] <= 0);
  if (!ready.length) return;
  const foes = G.u.filter(u => u.team === 0 && u.hp > 0);
  const threat = foes.filter(u => u.y < 205);
  // 1. Spells: clusters, heavy intruders, or a nearly destroyed obelisk on hard.
  //    3.2: a spell on the crystal while the player is about to own it freezes the capture (CAPTURE.shock).
  const crystal = G.shrine;
  if (G.difficulty !== 'easy' && crystal.owner !== 0 && crystal.ctrl > .55 && crystal.w[0] > crystal.w[1]) {
    const id = ready.find(k => CARDS[k].sp && !CARDS[k].rally);
    const zone = foes.filter(u => u.inZone);
    if (id && zone.length) { const c = zone.reduce((a, b) => ({ x: a.x + b.x / zone.length, y: a.y + b.y / zone.length }), { x: 0, y: 0 }); if (playRune(1, id, c)) return; }
  }
  for (const id of ready.filter(k => CARDS[k].sp)) {
    const c = CARDS[id];
    if (c.rally) {                                                                // 6.0: cheer a group of its own that is already fighting
      const own = bestBlast(G.u.filter(u => u.team === 1 && u.hp > 0 && !u.wall && (u.attacking || u.y > 210)), c.rad * .8);
      if (own && own.n >= 3 && playRune(1, id, own)) return;
      continue;
    }
    const target = bestBlast(foes, c.rad);
    const need = id === 'meteor' || id === 'freeze' ? 3 : 2;
    if (target && (target.n >= need || (target.big && target.y < 240 && G.difficulty !== 'easy'))) { if (playRune(1, id, target)) return; }
    if (G.difficulty === 'hard' && id === 'meteor') {
      const weak = G.tw.find(t => t.team === 0 && t.hp > 0 && t.hp <= c.d * .4 * G.mult[1][id]);
      if (weak && playRune(1, id, weak)) return;
    }
  }
  const units = ready.filter(id => !CARDS[id].sp);
  if (!units.length) return;
  // 2. Contest the crystal (before routine defence unless an obelisk is directly threatened) when the player is gaining or holding it. 3.2 capture is weighted, so one token
  //    unit no longer blocks a squad: match the player's weight with the heaviest capture weight available.
  const sh = G.shrine, towerDanger = threat.some(u => u.y < 150);
  if (G.difficulty !== 'easy' && !towerDanger && sh.next > 1 && (sh.ctrl > .15 || (sh.w[0] > 0 && sh.w[0] >= sh.w[1])) && sh.w[1] < sh.w[0] + 1) {
    const id = units.reduce((a, b) => (CAPTURE.weight[b] ?? 1) > (CAPTURE.weight[a] ?? 1) ? b : a);
    if (playRune(1, id, { x: 180, y: 225 })) return;
  }
  // 3. Defence: answer units that crossed into the bot half.
  if (threat.length) {
    const lead = threat.reduce((a, b) => a.y < b.y ? a : b);
    const id = G.difficulty === 'easy' || (G.difficulty === 'normal' && Math.random() < .35) ? (units.includes('guard') ? 'guard' : pick(units)) : counterPick(units, threat);
    if (playRune(1, id, { x: clamp(lead.x, 25, 335), y: 205 }) || playRune(1, id, { x: 180, y: 225 })) return;
  }
  // 4. Attack: tanks lead a lane, support follows on normal and hard.
  const id = pickAttack(units); if (!id) return;
  const lane = chooseLane(), x = lane === 'left' ? 96 : lane === 'right' ? 264 : 180;
  if (playRune(1, id, { x, y: 225 }) || playRune(1, id, { x: 180, y: 225 })) {
    if (TANKS.includes(id) && G.difficulty !== 'easy') G.aiPush = { lane, until: G.t - 6 };
  }
}
// 6.0: every fallen fighter is counted once (kill series in feel-72.js); gifts of the Abyss react to it.
function fallen(u) {
  const M = G.mod;
  if (u.team === 0 && M && M.rise && !u.risen && !u.bonus && !u.wall && !u.boom && u.k < 3 && Math.random() < M.rise) { u.risen = true; u.hp = Math.round(u.max * .4); G.fx.push({ k: 'c', x: u.x, y: u.y, r: 16, l: .3, card: 'rally', team: 0 }); return; }
  const k = G.kills || (G.kills = [0, 0]);
  k[1 - u.team]++;
  if (u.team === 1 && M && M.harvest) { const cd = G.cool[0]; for (const id of Object.keys(cd)) cd[id] = Math.max(0, cd[id] - M.harvest); }
}
function modStep(dt) {
  const M = G.mod;
  if (M.regen) for (const u of G.u) if (u.team === 0 && u.hp > 0 && u.hp < u.max && !u.wall) u.hp = Math.min(u.max, u.hp + u.max * M.regen * dt);
  if (M.mend) { const k = core(0); if (k.hp > 0 && k.hp < k.max) k.hp = Math.min(k.max, k.hp + k.max * M.mend * dt); }
}
function step(dt) {
  G.steps = (G.steps || 0) + 1;
  for (const u of G.u) { u.px = u.x; u.py = u.y; u.moving = false; }
  G.t = Math.max(0, G.t - dt);
  if (!G.finalOn && G.t <= FINAL) { G.finalOn = true; G.ev.push({ type: 'final' }); }
  for (let team = 0; team < 2; team++) {
    if (G.rage[team] > 0) G.rage[team] = Math.max(0, G.rage[team] - dt);
    const rate = G.t <= FINAL || G.rage[team] > 0 ? 2 : 1, cd = G.cool[team];
    for (const id of Object.keys(cd)) cd[id] = cd[id] - dt * rate < 1e-7 ? 0 : cd[id] - dt * rate;
  }
  for (const u of G.u) { if (u.rallyT > 0) u.rallyT = Math.max(0, u.rallyT - dt); if (!G.stage && u.freezeT > 0) u.freezeT = Math.max(0, u.freezeT - dt); }
  if (G.mod) modStep(dt);
  aiStep(dt);
  G.u.forEach(u => act(u, dt));
  G.tw.forEach(t => t.hp > 0 && tow(t, dt));
  sep();
  for (const u of G.u) if (u.moving && Math.hypot(u.x - u.px, u.y - u.py) < (u.s || 40) * dt * .3) u.moving = false;
  for (const u of G.u) if (u.hp <= 0 && u !== G.boss) fallen(u);
  G.u = G.u.filter(u => u.hp > 0 || (u === G.boss && !G.bossWon && !u.reborn));   // a fallen boss is resolved by the campaign step
  G.fx.forEach(f => f.l -= dt);
  G.fx = G.fx.filter(f => f.l > 0);
  for (const t of G.tw) if (t.hp <= 0 && !t.down) {
    t.down = true;
    G.ev.push({ type: 'tower', team: t.team, king: t.king });
    if (!t.king && G.stats) G.stats.obelisks[1 - t.team]++;
    if (!t.king) {
      G.rage[t.team] = RAGE;
      const k = core(t.team);
      k.as *= FORTIFY.rate; k.d = Math.round(k.d * FORTIFY.damage); k.r += FORTIFY.range;
      G.ev.push({ type: 'rage', team: t.team });
    }
  }
  const staged = G.stage ? CDCampaign.step(G, dt) : false;          // realm rule, telegraphed strikes, boss (solo only)
  if (staged || core(0).hp <= 0 || core(1).hp <= 0 || G.t <= 1e-7) { end(); return; }
  bridgeStep(dt);
  shrineStep(dt);
  if (G.coach) coachStep();
}
// Detour around intact structures rather than pushing directly into them.
function move(u, x, y, dt) {
  if (!u.fly) [x, y] = waypoint(u, x, y);
  const dx = x - u.x, dy = y - u.y, d = Math.hypot(dx, dy);
  if (d < .001) return;
  let nx = dx / d, ny = dy / d;
  for (const t of u.fly ? [] : G.tw) {
    if (t.hp <= 0 || Math.hypot(x - t.x, y - t.y) < .1) continue;
    const ox = t.x - u.x, oy = t.y - u.y, dd = Math.hypot(ox, oy), clear = t.rad + u.rad + 5, forward = ox * nx + oy * ny, side = ox * ny - oy * nx;
    if (dd > clear + 28 || forward <= 0 || forward > d || Math.abs(side) >= clear) continue;
    // Choose a stable bypass side: the side the destination lies on, unless that side is too narrow
    // (tower close to the field edge). The choice is kept for 1.5 s so units never flip-flop behind a tower.
    const rx = ox / (dd || 1), ry = oy / (dd || 1);
    const fits = k => { const bx = t.x - ry * k * clear, by = t.y + rx * k * clear; return bx > u.rad && bx < W - u.rad && by > u.rad && by < H - u.rad; };
    let turn;
    if (u.detour && u.detour.t === t && G.steps - u.detour.s < 45) turn = u.detour.turn;
    else {
      const along = (x - t.x) * -ry + (y - t.y) * rx;
      turn = Math.abs(along) > 1 ? (along > 0 ? 1 : -1) : (side >= 0 ? -1 : 1);
      if (!fits(turn) && fits(-turn)) turn = -turn;
      u.detour = { t, turn, s: G.steps };
    }
    nx = -ry * turn - rx * .14; ny = rx * turn - ry * .14;
    const n = Math.hypot(nx, ny) || 1;
    nx /= n; ny /= n;
    break;
  }
  const amount = Math.min(d, u.s * dt * (u.rallyT > 0 ? RALLY.speed : 1) * (G.stage ? CDCampaign.speed(G, u) : 1)), ox = u.x, oy = u.y;
  u.x += nx * amount; u.y += ny * amount;
  constrain(u, ox, oy);
  if (amount > .001) u.moving = true;
}
function act(u, dt) {
  if (u.hp <= 0) return;
  if (u.freezeT > 0) { u.attacking = false; return; }              // frozen or casting (campaign only)
  if (u.wall) { u.life -= dt; if (u.life <= 0) u.hp = 0; return; }
  u.cd -= dt * (u.rallyT > 0 ? RALLY.attack : 1); u.attacking = false;
  if (u.call) { u.callT = (u.callT === undefined ? 2.2 : u.callT) - dt * (u.rallyT > 0 ? RALLY.attack : 1); if (u.callT <= 0) { u.callT = u.call; callMinion(u); } }
  // On a bridge deck nobody stops to fight: finish the crossing first, so the deck can clear for its cycle.
  if (!u.fly && G.br && inRift(u.y, u.rad) && deckAt(u.x, u.rad)) { const b = deckAt(u.x, u.rad), dir = deckDir(u); move(u, laneX(b, u, dir), RIFT.y + dir * (RIFT.half + u.rad + 4), dt); return; }
  if (u.heal) {                                                    // 6.0 priest: the most wounded ally in reach comes first; she stays while someone needs her
    let hurt = null, low = .97;
    for (const o of G.u) if (o !== u && o.team === u.team && o.hp > 0 && !o.wall && o.hp < o.max && dist(u, o) - o.rad <= u.r) { const k = o.hp / o.max; if (k < low) { low = k; hurt = o; } }
    if (hurt) {
      u.targetX = hurt.x; u.targetY = hurt.y; u.attacking = true;
      if (u.cd <= 0) { u.cd = u.as; u.attackSeq++; hurt.hp = Math.min(hurt.max, hurt.hp + u.heal); G.fx.push({ k: 'c', x: hurt.x, y: hurt.y, r: 12, l: .3, card: 'heal', team: u.team }); }
      return;
    }
  }
  let target = null, bd = Infinity;
  const center = u.path === 'center' && !u.bonus, flank = u.path === 'left' || u.path === 'right', before = u.team ? u.y < 325 : u.y > 235;
  // Attack near opponents; central squads do not abandon the shrine for remote targets.
  if (!u.bld) for (const o of G.u) {
    if (o === u || o.team === u.team || o.hp <= 0) continue;
    const d = dist(u, o) - o.rad, reach = center ? Math.max(u.r, 32) : u.fly ? 38 : Math.max(85, u.r);
    if (d < bd && d <= reach && (!center || dist(o, SHRINE) < 85 || d <= u.r)) { bd = d; target = o; }
  }
  // Buildings are engaged opportunistically, or become the destination after the route.
  for (const o of G.tw) if (o.team !== u.team && o.hp > 0) {
    const d = dist(u, o) - o.rad;
    if (d < bd && (!center && !flank || d <= u.r || flank && !before)) { bd = d; target = o; }
  }
  if (target && bd <= u.r) {
    u.targetX = target.x; u.targetY = target.y; u.attacking = true;
    if (u.cd > 0) return;
    u.cd = u.as; u.attackSeq++;
    if (u.boom) { blast(u.x, u.y, u.boom, u.d, u.team, 1, 'imp'); u.hp = 0; }
    else if (u.spl) blast(target.x, target.y, u.spl, u.d, u.team, 1, u.id, u);
    else { target.hp -= u.d; G.fx.push({ k: u.r > 40 ? 'l' : 'm', a: u, b: target, l: .13 }); }
    return;
  }
  if (center) {
    if (target && target.king === undefined && dist(target, SHRINE) < 75 && (target.y < RIFT.y) === (u.y < RIFT.y)) { move(u, target.x, target.y, dt); return; }
    // Each holder gets its own slot along the bank-side edge of the shrine (inside the capture circle),
    // instead of everyone queueing for the same two points and being shoved back and forth by sep().
    if (u.slot === undefined) { const used = new Set(); for (const o of G.u) if (o !== u && o.team === u.team && o.hp > 0 && o.slot !== undefined) used.add(o.slot); u.slot = HOLD.findIndex((_, k) => !used.has(k)); if (u.slot < 0) u.slot = (G.steps || 0) % HOLD.length; }
    const dy = RIFT.half + u.rad + 4, span = Math.sqrt(Math.max(0, (SHRINE.rad - 6) ** 2 - dy * dy));
    const x = 180 + HOLD[u.slot] * span, y = 280 + (u.team ? -1 : 1) * dy, off = Math.hypot(u.x - x, u.y - y);
    if (off > (u.holding ? 14 : 3)) { u.holding = false; move(u, x, y, dt); } else u.holding = true;   // hysteresis: arrive, then stay put
    return;
  }
  if (flank && before) {
    if (target && target.king === undefined && bd < 40) { move(u, target.x, target.y, dt); return; }
    move(u, u.path === 'left' ? 96 : 264, u.team ? 328 : 232, dt);
    return;
  }
  if (flank) u.path = 'attack';
  if (!target) target = core(1 - u.team);
  if (target && target.hp > 0) { u.targetX = target.x; u.targetY = target.y; move(u, target.x, target.y, dt); }
}
function tow(t, dt) {
  if (t.frz > 0) { t.frz = Math.max(0, t.frz - dt); return; }
  t.cd -= dt;
  let target = null, bd = t.r;
  for (const o of G.u) if (o.team !== t.team && o.hp > 0) { const d = dist(t, o); if (d < bd) { bd = d; target = o; } }
  if (target && t.cd <= 0) { t.cd = t.as; target.hp -= t.d; G.fx.push({ k: 'l', a: t, b: target, l: .1 }); }
}
function sep() {
  for (let i = 0; i < G.u.length; i++) for (let j = i + 1; j < G.u.length; j++) {
    const a = G.u[i], b = G.u[j];
    if (a.hp <= 0 || b.hp <= 0 || !a.fly !== !b.fly || (a.wall && b.wall)) continue;
    let dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy);
    const m = a.rad + b.rad;
    if (d >= m) continue;
    if (d < .001) { dx = 1; dy = 0; d = 1; }
    const f = (m - d) / d * .25, ax = a.x, ay = a.y, bx = b.x, by = b.y;
    if (a.wall) { b.x -= dx * f * 2; b.y -= dy * f * 2; } else if (b.wall) { a.x += dx * f * 2; a.y += dy * f * 2; } else { a.x += dx * f; a.y += dy * f; b.x -= dx * f; b.y -= dy * f; }
    constrain(a, ax, ay); constrain(b, bx, by);
  }
}
function upgradeTip() {
  const meta = S.meta && S.meta.lvl || 1;
  const id = [...S.deck].sort((a, b) => levelOf(a) - levelOf(b)).find(k => levelOf(k) < MAX_LEVEL && S.cubes >= UPGRADE_COST[levelOf(k) + 1] && meta >= levelReq(levelOf(k) + 1));
  return id ? `Хватает кубов, чтобы улучшить руну «${CARDS[id].n}» в Кузнице.` : '';
}
// 3.3: one concrete "what to do next" line, chosen from what actually happened in the match.
function nextStepTip(r, st) {
  const crystalGap = st.crystal[1] - st.crystal[0];
  if (r < 0 && crystalGap > 20) return 'Враг дольше держал святилище. Веди в центр тяжёлых бойцов: решает вес отряда, а не число.';
  if (r < 0 && st.obelisks[0] === 0) return 'Ты не разрушил ни одного обелиска. Колосс и Громила лучше всего ломают башни.';
  if (r < 0 && st.obelisks[1] >= 1 && S.own.includes('wall') && !S.deck.includes('wall')) return 'Враг прорвал оборону. Возьми в отряд Стену: она задержит его у обелиска.';
  if (r < 0 && st.obelisks[1] >= 1) return 'Враг прорвал оборону. Держи Стража или Лучников у своих обелисков.';
  if (r > 0 && S.difficulty !== 'hard' && S.difficulty !== 'auto' && S.streak >= 3) return `${S.streak} победы подряд — попробуй сложность выше на главном экране.`;
  return upgradeTip() || (r > 0 ? 'Чтобы ускорить победу, разрушь обелиск: ядро врага станет уязвимее.' : 'Метеорит и Искра по кристаллу замораживают захват врага.');
}
function end() {
  if (G.done) return;
  const a = ratio(0), b = ratio(1), plain = Math.abs(a - b) < 1e-9 ? 0 : a > b ? 1 : -1, stage = G.stage || null, r = stage ? CDCampaign.result(G, plain) : plain;
  G.done = 1; G.result = r;
  cancelGesture(); cancelDrag();
  const st = G.stats || { runes: [0, 0], obelisks: [0, 0], crystal: [0, 0] };
  const reason = stage && stage.boss && core(0).hp > 0 && core(1).hp > 0 ? (G.bossWon ? 'Босс повержен' : 'Время вышло · босс устоял') : core(1).hp <= 0 ? 'Ядро врага разрушено' : core(0).hp <= 0 ? 'Твоё ядро разрушено' : r === 0 ? 'Время вышло · ядра равны' : `Время вышло · ${r > 0 ? 'твоё ядро крепче' : 'ядро врага крепче'}`;
  S.battles++;
  const lgBefore = leagueOf(S.tr);
  let trophyDelta = 0;
  if (r > 0) { S.wins++; S.streak++; S.best = Math.max(S.best, S.streak); trophyDelta = TROPHY.win; }
  else { S.streak = 0; if (r < 0) trophyDelta = -Math.min(TROPHY.loss, S.tr - lgBefore.at); }
  if (stage) trophyDelta = 0;                       // the campaign never moves trophies
  else if (G.auto && typeof CDCampaign !== 'undefined') CDCampaign.learn(S, r);
  S.tr += trophyDelta;
  S.guardians += G.shrine.awards[0];
  const world = (typeof CDRoyal !== 'undefined' && CDRoyal && CDRoyal.selected && CDRoyal.selected()) || '';
  if (r > 0 && WORLD_IDS.includes(world) && !S.arenas.includes(world)) S.arenas.push(world);
  const tally = G.tally || { cast: {}, units: 0, spells: 0 };
  const match = { id: G.mid, result: r, win: r > 0, guardians: G.shrine.awards[0], obelisks: st.obelisks[0], lostObelisks: st.obelisks[1], difficulty: stage ? 'campaign' : G.difficulty, core: Math.round(a * 100), runes: st.runes[0],
    deck: [...G.hand], summonsBy: tally.cast, units: tally.units, spells: tally.spells, coreKill: core(1).hp <= 0, crystalOwn: st.crystal[0], crystalEnemy: st.crystal[1], seconds: MATCH - Math.max(0, G.t), mode: G.mode || '' };
  let reward = 0, meta = null;
  if (typeof CDMeta !== 'undefined' && S.meta) { meta = CDMeta.onMatchEnd(S, match); reward = meta.cubes; }
  else { reward = r > 0 ? 30 : 12; S.cubes += reward; }
  const camp = stage ? CDCampaign.finish(G, S, match) : null;
  if (camp) { reward += camp.cubes; if (meta) { meta.cubes += camp.cubes; meta.shards = (meta.shards || 0) + camp.shards; if (camp.cubes) meta.lines.push([camp.label || 'Поход', camp.cubes]); } }
  G.campResult = camp;
  const got = grantAchievements(match);
  const bonus = got.reduce((n, x) => n + x.r, 0), bonusShards = got.reduce((n, x) => n + (x.s || 0), 0), lgAfter = leagueOf(S.tr);
  save(); ui();
  $('#rt').textContent = r > 0 ? 'ПОБЕДА!' : r < 0 ? 'ПОРАЖЕНИЕ' : 'НИЧЬЯ';
  $('#rp').textContent = `Ядра: ${Math.round(a * 100)}% : ${Math.round(b * 100)}% · +${reward + bonus} кубов${bonusShards ? ` · +${bonusShards} осколков` : ''}`;
  const sec = n => `${Math.round(n)}с`;
  const summary = $('#rsum');
  if (summary) summary.innerHTML = `${camp && window.CDCampaignUI ? CDCampaignUI.resultBlock(camp, G) : ''}<p class="res-reason">${reason}</p>
    <dl class="res-stats"><div><dt>Обелиски</dt><dd>${st.obelisks[0]} : ${st.obelisks[1]}</dd></div><div><dt>Хранители</dt><dd>${G.shrine.awards[0]} : ${G.shrine.awards[1]}</dd></div><div><dt>Кристалл</dt><dd>${sec(st.crystal[0])} : ${sec(st.crystal[1])}</dd></div><div><dt>Руны</dt><dd>${st.runes[0]} : ${st.runes[1]}</dd></div></dl>
    <p class="res-rank"${stage ? ' hidden' : ''}>${trophyDelta > 0 ? '+' : ''}${trophyDelta} <i class="trophy-ic" aria-hidden="true"></i> · ${S.tr} · ${lgAfter.n}${lgAfter !== lgBefore ? ' — новая лига!' : ''}${S.streak >= 2 ? ` · серия ${S.streak}` : ''}</p>
    ${got.length ? `<p class="res-ach">${got.length > 1 ? 'Достижения' : 'Достижение'}: ${got.map(x => `«${x.n}»`).join(', ')} <b>+${bonus} кубов${bonusShards ? ` · +${bonusShards} осколков` : ''}</b></p>` : ''}
    ${meta && typeof CDMetaUI !== 'undefined' ? CDMetaUI.resultBlock(meta, got) : ''}`;
  $('#rhint').textContent = stage && stage.abyss && r > 0 ? 'Выбери дар: он останется с тобой до конца забега.' : stage && r < 0 && stage.boss ? CDCampaign.BOSSES[stage.boss].tip : nextStepTip(r, st);
  if (window.CDCampaignUI) CDCampaignUI.onResult(G, camp);
  $('#pausemenu').hidden = true;
  const game = G;
  setTimeout(() => { if (G === game && G.done) $('#res').hidden = false; }, RESULT_DELAY);
}
$('#rb').onclick = () => leaveBattle();
$('#again').onclick = () => { leaveBattle(); playButton.click(); };
if ($('#rsquad')) $('#rsquad').onclick = () => { leaveBattle(); const b = document.querySelector('nav [data-t="cards"]'); if (b) b.click(); };

/* ------------------------------------------------------------------ assets and HUD */
let assetsReady = false, assetsLoading = null;
function prepareAssets() {
  if (assetsReady) return Promise.resolve();
  if (!assetsLoading) assetsLoading = Promise.resolve().then(() => V.prepare ? V.prepare() : null).then(() => { assetsReady = true; }).catch(e => { assetsLoading = null; throw e; });
  return assetsLoading;
}
/* Build 75: the loading screen before a battle. The first battle (and the first one in every realm) needs its graphics
   prepared; that used to happen silently after the tap, so the game looked frozen. Now the player sees the progress. */
const LOAD_TIPS = ['Страж держит удар впереди, а Маг бьёт из-за его спины', 'Колосс ломает башни быстрее всех', 'Займи святилище в центре, и на твою сторону встанет хранитель', 'Обелиск врага пал? Его ядро стало уязвимее', 'Стая задержит крупного бойца, пока башни стреляют', 'Заклинание можно бросить в любую точку поля', 'В последнюю минуту руны заряжаются вдвое быстрее'];
async function battleReady() {
  await prepareAssets();
  if (!V.warm) return () => {};
  if (window.CDQuality && CDQuality.beforeBattle) CDQuality.beforeBattle();
  if (!V.needsWarm()) return () => {};
  const el = $('#battle-load'), bar = el && el.querySelector('i'), pct = el && el.querySelector('em');
  const show = k => { if (bar) bar.style.transform = `scaleX(${k.toFixed(3)})`; if (pct) pct.textContent = Math.round(k * 100) + '%'; };
  if (el) { show(0); el.querySelector('p').textContent = LOAD_TIPS[Math.floor(Math.random() * LOAD_TIPS.length)]; el.hidden = false; el.classList.remove('out'); }
  await new Promise(r => { let ok = false; const go = () => { if (!ok) { ok = true; r(); } }; requestAnimationFrame(() => requestAnimationFrame(go)); setTimeout(go, 500); });   // let the screen appear first
  try { await V.warm(show); } catch (e) { console.warn('Battle warm-up:', e.message); }        // only a preparation: the battle starts anyway
  return () => {                                                    // called after start(): fades out once the arena has really been drawn
    if (!el) return;
    const out = () => { el.classList.add('out'); setTimeout(() => { el.hidden = true; el.classList.remove('out'); }, 320); };
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(out))); setTimeout(() => { if (!el.hidden && !el.classList.contains('out')) out(); }, 2500);
  };
}
const playButton = $('#play'), loadStatus = $('#loadstatus');
function status(text) { loadStatus.textContent = text; }
playButton.onclick = async () => {
  if (!V.ok) { status('3D-движок не загрузился. Обнови страницу и проверь, что WebGL включён.'); return; }
  playButton.disabled = true;
  try { status(assetsReady ? '' : 'Загрузка 3D-моделей…'); const done = await battleReady(); status(''); try { start(); } finally { done(); } }
  catch (e) {
    console.error('Asset loading:', e);
    if (G) { if (raf) cancelAnimationFrame(raf); raf = 0; if (V.stop) V.stop(); G = null; $('#game').hidden = true; $('#res').hidden = true; }
    status('Не удалось загрузить модели. Нажмите «В БОЙ» ещё раз.');
  } finally { playButton.disabled = false; }
};
// 4.7: the 3D models load once the menu is idle (at most 2 s later), so the first screen appears and answers
// sooner on slow phones; «В БОЙ» still starts loading immediately if it is pressed first.
if (V.ok && V.prepare) {
  const warm = () => prepareAssets().then(() => status('')).catch(() => status('Модели не загружены. Нажмите «В БОЙ», чтобы повторить.'));
  if (typeof requestIdleCallback === 'function') requestIdleCallback(warm, { timeout: 2000 }); else setTimeout(warm, 1200);
}

function banner(text, tone) {
  const b = $('#banner');
  if (!b) return;
  b.textContent = text; b.className = 'on ' + (tone || '');
  clearTimeout(bannerTimer); bannerTimer = setTimeout(() => { b.className = ''; }, 2600);
}
function showEvent(e) {
  if (e.type === 'final') banner('Буря кристаллов! Руны заряжаются вдвое быстрее', 'gold');
  else if (e.type === 'note') banner(e.text, e.tone);
  else if (e.type === 'guardianblocked') banner(e.team === 0 ? 'Твой хранитель ещё на поле — второй не пробудится' : 'Хранитель врага ещё жив — сокруши его', e.team === 0 ? 'own' : 'enemy');
  else if (e.type === 'shrinelost') banner(e.team === 0 ? 'Ты потерял контроль над святилищем' : 'Святилище отбито у врага', e.team === 0 ? 'enemy' : 'own');
  else if (e.type === 'rage') banner(e.team === 0 ? 'Обелиск пал! Ядро усилено, руны ×2 на 15 секунд' : 'Обелиск врага пал! Его ядро усилено', e.team === 0 ? 'own' : 'enemy');
}
function upd() {
  if (!G) return;
  const h = G.hud, t = Math.ceil(G.t), a = Math.round(ratio(0) * 100), b = Math.round(ratio(1) * 100), s = G.shrine;
  const time = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  if (h.time !== time) { $('#time').textContent = time; h.time = time; }
  const fin = G.t <= FINAL && !G.done;
  if (h.fin !== fin) { $('#time').classList.toggle('final', fin); h.fin = fin; }
  const hpKey = `${a}:${b}`;
  if (h.hp !== hpKey) { $('#hp0').textContent = a + '%'; $('#hp1').textContent = b + '%'; $('#fill0').style.width = a + '%'; $('#fill1').style.width = b + '%'; h.hp = hpKey; }
  // 3.2: the bar is the capture meter (who controls the crystal and how much), the text names the state,
  // the thin line under it is the time left in the guardian period, the pips the ownership time banked.
  const ctrl = Number.isFinite(s.ctrl) ? s.ctrl : 0, side = ctrl > 0 ? 0 : ctrl < 0 ? 1 : -1, pct = Math.round(Math.abs(ctrl) * 100);
  const who = t => t === 0 ? 'твоё' : 'врага';
  const title = s.pulse > 0 && s.lastAward >= 0 ? (s.lastAward === 0 ? 'Твой хранитель пробудился!' : 'Враг призвал хранителя!')
    : s.state === 'shock' ? 'Кристалл оглушён'
    : s.state === 'contested' ? 'Спор · силы равны'
    : s.state === 'push' ? (s.candidate === 0 ? `Теснишь врага · ${pct}%` : `Враг теснит · ${pct}%`)
    : s.state === 'losing' ? (s.owner === 0 ? 'Святилище уходит!' : 'Отбиваешь святилище')
    : s.owner >= 0 ? `Святилище ${who(s.owner)}`
    : s.state === 'capture' ? (side === 0 ? `Захват · ${pct}%` : `Враг захватывает · ${pct}%`)
    : s.state === 'fading' ? `Контроль слабеет · ${pct}%` : 'Святилище нейтрально';
  const held = s.owner >= 0 && s.held ? Math.min(1, s.held[s.owner] / CAPTURE.minHold) : 0;
  const key = title + Math.ceil(s.next) + '|' + pct + '|' + s.state + '|' + Math.floor(held * 6);
  if (h.shrine !== key) {
    $('#ev').textContent = `${title} · ${Math.ceil(s.next)}с`;
    $('#el').style.width = `${pct}%`;
    const bar = $('#bar');
    bar.dataset.owner = String(s.owner);
    bar.dataset.side = String(side);
    bar.dataset.state = s.state || '';
    if (bar.style.setProperty) { bar.style.setProperty('--period', (1 - s.next / (s.period || SHRINE.period)).toFixed(3)); bar.style.setProperty('--held', held.toFixed(3)); }
    bar.setAttribute('aria-label', `${title}. До хранителя ${Math.ceil(s.next)} секунд`);
    h.shrine = key;
  }
  const boost = G.rage[0] > 0 || fin;
  const full = alive(0) >= UNIT_LIMIT;
  const often = window.CDQuality && CDQuality.level && CDQuality.level() === 0 ? 4 : 10;      // a slow phone redraws the charge bars less often
  const key2 = G.hand.map(id => Math.ceil(G.cool[0][id] * often)).join(',') + '|' + G.sel + '|' + boost + '|' + full;
  if (h.runes !== key2) {
    $('#hand').classList.toggle('boost', boost);
    [...$('#hand').children].forEach((el, i) => {
      const id = G.hand[i], v = G.cool[0][id], wait = Math.ceil(v), was = el.classList.contains('lock');
      const na = wait <= 0 && full && !CARDS[id].sp;                 // unavailable: unit limit reached (spells still work)
      el.classList.toggle('lock', wait > 0);
      el.classList.toggle('na', na);
      el.classList.toggle('sel', G.sel === i);
      if (was && wait <= 0) { el.classList.remove('ready-pop'); void el.offsetWidth; el.classList.add('ready-pop'); }
      if (!was && wait > 0 && v > CD[id] - .6) { el.classList.remove('cast'); void el.offsetWidth; el.classList.add('cast'); }   // just played
      const label = el.querySelector('.ready-label');
      if (label) label.textContent = wait > 0 ? 'Заряжается' : na ? 'Лимит бойцов' : 'Готов';
      const tm = el.querySelector('.bc-time');
      if (tm) tm.textContent = wait > 0 ? String(wait) : '';
      const track = el.querySelector('.cooldown-track i');
      if (track) track.style.width = `${100 * (1 - v / CD[id])}%`;
      if (el.style.setProperty) el.style.setProperty('--cd', clamp(v / CD[id], 0, 1).toFixed(3));
      el.setAttribute('aria-disabled', String(wait > 0));
    });
    h.runes = key2;
  }
  const events = G.ev || [];
  while (h.evi < events.length) showEvent(events[h.evi++]);
  const pauseBtn = $('#pause');
  if (pauseBtn && h.doneFlag !== !!G.done) { pauseBtn.disabled = !!G.done; h.doneFlag = !!G.done; }
}
ui();
