'use strict';
/* Crystal Dominion — серверная симуляция боя 1 на 1.
   Загружает тот же game.js, что и браузер, в изолированный контекст Node (vm) с пустыми заглушками
   DOM и рендера. Боевая логика (step, playRune, spawn, башни, мосты, кристалл, победа) берётся
   оттуда без копирования. Бот отключён: обе стороны управляются только командами игроков.
   Все матчи работают в одном контексте: перед каждым шагом глобальный G переключается на нужный матч. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function inert() {
  const cache = new Map();
  const fn = function () {};
  const p = new Proxy(fn, {
    get(t, k) {
      if (k === Symbol.toPrimitive) return () => '';
      if (k === Symbol.iterator) return function* () {};
      if (k === 'then') return undefined;
      if (k === 'length') return 0;
      if (k === 'hidden' || k === 'checked' || k === 'disabled') return false;
      if (k === 'value' || k === 'textContent' || k === 'innerHTML' || k === 'className') return '';
      if (!cache.has(k)) cache.set(k, inert());
      return cache.get(k);
    },
    set() { return true; },
    apply() { return p; },
    construct() { return p; },
    has() { return true; }
  });
  return p;
}

function loadGame(gameFile) {
  const store = new Map();
  const sandbox = {
    console: { log() {}, info() {}, warn() {}, error: (...a) => console.error('[sim]', ...a), debug() {} },
    document: inert(), navigator: inert(), V: inert(), ArenaAudio: undefined,
    localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    location: { search: '', href: '', hash: '', pathname: '/' },
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    performance: { now: () => Number(process.hrtime.bigint() / 1000000n) },
    addEventListener() {}, removeEventListener() {}, innerWidth: 390, innerHeight: 844, devicePixelRatio: 1,
    btoa: s => Buffer.from(s, 'binary').toString('base64'), atob: s => Buffer.from(s, 'base64').toString('binary'),
    URLSearchParams, Math, Date, JSON
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  const code = fs.readFileSync(gameFile, 'utf8');
  vm.runInContext(code, ctx, { filename: 'game.js' });
  /* Хуки PvP: только для серверного контекста, браузерный одиночный режим не затрагивается. */
  vm.runInContext(`
    aiStep = function () {};
    coachStep = function () {};
    hint = function () {}; banner = function () {};
    end = function () {
      if (G.done) return;
      const a = ratio(0), b = ratio(1);
      G.result = Math.abs(a - b) < 1e-9 ? 0 : a > b ? 1 : -1;
      G.reason = core(1).hp <= 0 ? 'core1' : core(0).hp <= 0 ? 'core0' : 'time';
      G.done = 1;
    };
    globalThis.__pvp = {
      CARDS, CD, MATCH, FIXED, W, H, DEPLOY, UNIT_LIMIT, UNIT_IDS,
      cardIds: Object.keys(CARDS),
      newMatch(deck0, deck1) {
        const g = {
          mid: 'pvp', mode: '', t: MATCH, u: [], fx: [], ev: [], hand: [...deck0], ai: [...deck1], sel: -1, at: 9e9, done: 0, paused: false,
          last: 0, acc: 0, alpha: 1, steps: 0, finishAge: 0, hud: { evi: 0 }, difficulty: 'normal', tw: structures(),
          cool: [Object.fromEntries(deck0.map(id => [id, 0])), Object.fromEntries(deck1.map(id => [id, 0]))],
          mult: [Object.fromEntries(deck0.map(id => [id, 1])), Object.fromEntries(deck1.map(id => [id, 1]))],
          rage: [0, 0], finalOn: false, aiPush: null,
          stats: { runes: [0, 0], obelisks: [0, 0], crystal: [0, 0] }, coach: null,
          shrine: { next: SHRINE.period, owner: -1, contested: false, charge: 0, candidate: -1, pulse: 0, lastAward: -1, awards: [0, 0], ctrl: 0, held: [0, 0], w: [0, 0], shock: 0, state: 'neutral', lost: -1 },
          br: BRIDGE_X.map(x => ({ x, state: 'open', t: 0, gap: 0 })), brNext: 0, brWait: BRIDGE_T.first
        };
        return g;
      },
      step(g) { G = g; step(FIXED); const done = !!G.done; G = null; return done; },
      cast(g, team, id, x, y) { G = g; const ok = playRune(team, id, { x, y }); G = null; return ok; },
      forfeit(g, loser) { g.done = 1; g.result = loser === 0 ? -1 : 1; g.reason = 'forfeit'; }
    };
  `, ctx);
  return ctx.__pvp;
}

module.exports = { loadGame };
