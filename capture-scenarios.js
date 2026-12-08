'use strict';
// Crystal capture scenario harness (headless, no GPU). Drives shrineStep() directly with placed units,
// so each scenario isolates the capture rule from routing and combat. Run: node tests/capture-scenarios.js [--json]
// Works against any game.js that exposes G, SHRINE, CARDS, start(), shrineStep() as globals.
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const root = path.join(__dirname, '..');
function element() { return { textContent: '', innerHTML: '', children: [], style: {}, dataset: {}, hidden: false, value: '', classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, addEventListener() {}, querySelector() { return element(); }, querySelectorAll() { return []; }, setAttribute() {}, append() {} }; }
const els = new Map(); let seed = 7;
const math = Object.create(Math); math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const ctx = vm.createContext({ Math: math, console, document: { querySelector: k => { if (!els.has(k)) els.set(k, element()); return els.get(k); }, querySelectorAll: () => [], addEventListener() {}, hidden: false }, localStorage: { getItem: () => null, setItem() {} }, performance: { now: () => 0 }, requestAnimationFrame: () => 1, cancelAnimationFrame() {}, V: { ok: false, begin() {}, stop() {}, frame() {}, preview() {} }, setTimeout, clearTimeout });
vm.runInContext(fs.readFileSync(path.join(root, 'game.js'), 'utf8'), ctx);

const report = vm.runInContext(`(() => {
  const DT = 1 / 30;
  const unit = (id, team, x, y) => { const c = CARDS[id]; return { ...c, id, team, x, y, hp: c.hp, max: c.hp, rad: c.big ? 19 : c.k > 2 ? 10 : 12, path: 'center', cd: 0 }; };
  const near = (team, dx = 0) => [180 + dx, 280 + (team ? -1 : 1) * 30];
  function fresh(next = 30) { start(); cancelAnimationFrame(raf); raf = 0; G.u = []; G.shrine.next = next; }
  // Advance only the shrine rule; returns seconds elapsed. stop(s) ends early.
  function run(sec, stop) { let t = 0; while (t < sec - 1e-9) { shrineStep(DT); t += DT; if (stop && stop(G.shrine)) break; } return +t.toFixed(3); }
  const ownTime = (team, max = 20) => { const t = run(max, s => s.owner === team); return G.shrine.owner === team ? t : null; };
  const out = {};

  // 1. One team, no resistance (one standard unit).
  fresh(); G.u = [unit('guard', 0, ...near(0))]; out.s1_solo_guard = { ownAfter: ownTime(0) };
  // 2. Both teams present, equal strength.
  fresh(); G.u = [unit('guard', 0, ...near(0)), unit('guard', 1, ...near(1))]; run(10); out.s2_equal_contest = { owner: G.shrine.owner, contested: G.shrine.contested };
  // 3. Numeric advantage 3 v 1.
  fresh(); G.u = [unit('guard', 0, ...near(0, -20)), unit('guard', 0, ...near(0)), unit('guard', 0, ...near(0, 20)), unit('guard', 1, ...near(1))]; out.s3_advantage_3v1 = { ownAfter: ownTime(0, 15) };
  // 4. One fast unit (a single hound).
  fresh(); G.u = [unit('hounds', 0, ...near(0))]; out.s4_single_hound = { ownAfter: ownTime(0) };
  // 5. Several cheap units (the 4 swarm golems) vs one big unit — mass spam.
  fresh(); G.u = [0, 1, 2, 3].map(i => unit('swarm', 0, ...near(0, -27 + i * 18))); out.s5_swarm_x4 = { ownAfter: ownTime(0) };
  fresh(); G.u = [0, 1, 2, 3, 4, 5, 6, 7].map(i => unit('swarm', 0, ...near(0, -40 + i * 11))); out.s5b_swarm_x8 = { ownAfter: ownTime(0) };
  // 6. Capturers die half way through.
  fresh(); G.u = [unit('guard', 0, ...near(0))]; run(1.0); G.u[0].hp = 0; G.u = G.u.filter(u => u.hp > 0); run(1.0); const keep = { owner: G.shrine.owner, charge: +(G.shrine.charge || 0).toFixed(3), ctrl: G.shrine.ctrl }; G.u = [unit('guard', 0, ...near(0))]; out.s6_capturer_dies = { afterDeath: keep, ownAfterReturn: ownTime(0) };
  // 7. Defenders push attackers out: team 1 owns, team 0 arrives with 2 guards, team 1 leaves.
  fresh(); G.u = [unit('guard', 1, ...near(1))]; ownTime(1); G.u = [unit('guard', 0, ...near(0, -15)), unit('guard', 0, ...near(0, 15))]; out.s7_retake_from_enemy = { ownAfter: ownTime(0) };
  // 8. Repeated transfers: alternate sole presence every 3 s for 60 s (two award ticks).
  fresh(); let switches = 0, last = -1; for (let k = 0; k < 20; k++) { const team = k % 2; G.u = [unit('guard', team, ...near(team))]; let t = 0; while (t < 3) { shrineStep(DT); t += DT; if (G.shrine.owner !== last) { if (G.shrine.owner >= 0) switches++; last = G.shrine.owner; } } }
  out.s8_alternating = { ownerChanges: switches, awards: [...G.shrine.awards], guardians: G.u.filter(u => u.bonus).length };

  // Exploits.
  // E1 tag-reset: team 0 has been capturing 1.4 s; one enemy hound touches the zone for a single tick.
  fresh(); G.u = [unit('guard', 0, ...near(0))]; run(1.4); const before = +(G.shrine.charge || 0).toFixed(3); G.u.push(unit('hounds', 1, ...near(1))); shrineStep(DT); G.u.pop(); const after = +(G.shrine.charge || 0).toFixed(3); out.e1_tag_reset = { chargeBefore: before, chargeAfterOneTick: after, ownAfter: ownTime(0) };
  // E2 last-second snipe: team 1 holds for 26 s, leaves; team 0 sends one hound with 2 s left.
  fresh(); G.u = [unit('guard', 1, ...near(1))]; run(26); G.u = []; run(2); G.u = [unit('hounds', 0, ...near(0))]; run(2.2); out.e2_last_second_snipe = { awards: [...G.shrine.awards] };
  // E3 boundary flicker: a unit steps in/out across the edge every 3 ticks.
  fresh(); const fl = unit('guard', 0, 180, 280 + SHRINE.rad - 1); G.u = [fl]; let n = 0; const t3 = run(12, s => { n++; fl.y = 280 + SHRINE.rad + (Math.floor(n / 3) % 2 ? 1.5 : -1.5); return s.owner === 0; }); out.e3_edge_flicker = { ownAfter: G.shrine.owner === 0 ? t3 : null };
  // E4 guardian snowball: the awarded guardian must never capture (bonus units excluded).
  fresh(); G.u = [{ ...unit('colossus', 0, ...near(0)), bonus: true }]; run(5); out.e4_bonus_cannot_capture = { owner: G.shrine.owner };
  // E5 duplicate award: a single tick with an enormous dt must not award twice.
  fresh(12); G.u = [unit('guard', 0, ...near(0))]; run(8); shrineStep(4.5); shrineStep(1 / 30); out.e5_double_award = { awards: [...G.shrine.awards], next: +G.shrine.next.toFixed(2) };
  // E6 spell interruption: a meteor landing on the crystal freezes capture for CAPTURE.shock seconds (if defined).
  fresh(); G.u = [unit('guard', 0, ...near(0))]; run(1); const c0 = +(G.shrine.charge || 0).toFixed(3); G.fx.push({ k: 'c', card: 'meteor', x: 180, y: 290, r: 50, l: .3 }); run(.9); const c1 = +(G.shrine.charge || 0).toFixed(3); out.e6_meteor_interrupt = { chargeBefore: c0, chargeAfter09s: c1 };
  // E7 units under fire channel at reduced weight: the guard loses 1 hp every tick.
  fresh(); const hit = unit('guard', 0, ...near(0)); G.u = [hit]; const t7 = run(20, s => { hit.hp -= 1; return s.owner === 0; }); out.e7_capture_under_fire = { ownAfter: G.shrine.owner === 0 ? t7 : null };
  // E8 snipe after a fair hold: team 0 holds 20 s then leaves; enemy pushes with 2 guards from 25 s.
  fresh(); G.u = [unit('guard', 0, ...near(0))]; run(20); G.u = []; run(5); G.u = [unit('guard', 1, ...near(1, -15)), unit('guard', 1, ...near(1, 15))]; run(5.2); out.e8_defended_award = { awards: [...G.shrine.awards] };
  return JSON.stringify(out);
})()`, ctx);

const data = JSON.parse(report);
if (process.argv.includes('--json')) console.log(JSON.stringify(data, null, 2));
else for (const [k, v] of Object.entries(data)) console.log(k.padEnd(26), JSON.stringify(v));
