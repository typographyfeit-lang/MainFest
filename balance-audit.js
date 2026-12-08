'use strict';
// Crystal Dominion balance audit (headless, deterministic seeds). Run: node tests/balance-audit.js [--json]
// 1. Analytic value: Lanchester-style combat value sqrt(HP_total * DPS_total) per second of cooldown.
// 2. Card duels: every unit card against every other on open ground (towers silenced), win rate + margin.
// 3. Siege: one card alone against an active enemy obelisk, time to destroy it (towers firing back).
// 4. Strategy matches vs the bot (normal): lane rush / crystal focus / defensive turtle / spell-heavy.
// 5. Card contribution: scripted matches with random decks; win rate when a card is in the deck.
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'game.js'), 'utf8');
function element() { return { textContent: '', innerHTML: '', children: [], style: { setProperty() {} }, dataset: {}, hidden: false, value: '', classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, addEventListener() {}, querySelector() { return element(); }, querySelectorAll() { return []; }, setAttribute() {}, append() {} }; }
function load(seed) {
  const els = new Map(); let s = seed >>> 0;
  const math = Object.create(Math); math.random = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const ctx = vm.createContext({ Math: math, console, document: { querySelector: k => { if (!els.has(k)) els.set(k, element()); return els.get(k); }, querySelectorAll: () => [], addEventListener() {}, hidden: false }, localStorage: { getItem: () => null, setItem() {} }, performance: { now: () => 0 }, requestAnimationFrame: () => 1, cancelAnimationFrame() {}, V: { ok: false, begin() {}, stop() {}, frame() {}, preview() {} }, setTimeout: () => 0, clearTimeout() {} });
  vm.runInContext(src, ctx);
  return ctx;
}
const out = {};
{ // 1. analytic
  const c = load(1);
  out.analytic = vm.runInContext(`Object.keys(CARDS).filter(id=>!CARDS[id].sp).map(id=>{const c=CARDS[id];const hp=c.hp*c.k,dps=c.d*c.k/c.as*(c.spl?1.6:1)*(c.boom?0.6:1);return {id,cd:CD[id],hp,dps:+dps.toFixed(1),value:+(Math.sqrt(hp*dps)/CD[id]).toFixed(1),bldOnly:!!c.bld}})`, c);
}
{ // 2. duels
  const ids = ['guard', 'archer', 'imp', 'mage', 'hounds', 'swarm', 'brute'];
  const table = {};
  for (const a of ids) { table[a] = {}; for (const b of ids) {
    if (a === b) continue;
    let w = 0, margin = 0;
    for (let rep = 0; rep < 6; rep++) {
      const c = load(100 + rep * 7 + ids.indexOf(a) * 31 + ids.indexOf(b));
      const r = vm.runInContext(`(()=>{start();cancelAnimationFrame(raf);raf=0;G.at=1e9;G.u=[];for(const t of G.tw){t.r=0;t.d=0;t.hp=t.max=1e9;}
        G.shrine.next=1e9;
        spawn('${a}',0,96+${rep}*3,250);spawn('${b}',1,96-${rep}*3,175);
        for(let i=0;i<900;i++){step(FIXED);const A=G.u.filter(u=>u.team===0&&u.hp>0),B=G.u.filter(u=>u.team===1&&u.hp>0);if(!A.length||!B.length)break;}
        const hp=t=>G.u.filter(u=>u.team===t&&u.hp>0).reduce((s,u)=>s+u.hp/u.max,0)/CARDS[t?'${b}':'${a}'].k;
        return [hp(0),hp(1)];})()`, c);
      if (r[0] > 0 && r[1] <= 0) { w += 1; margin += r[0]; } else if (r[1] > 0 && r[0] <= 0) margin -= r[1]; else w += .5;
    }
    table[a][b] = { win: +(w / 6).toFixed(2), margin: +(margin / 6).toFixed(2) };
  } }
  const summary = ids.map(a => { const v = Object.values(table[a]); return { id: a, winRate: +(v.reduce((s, x) => s + x.win, 0) / v.length).toFixed(2), winPerCd: +(v.reduce((s, x) => s + x.win, 0) / v.length / vm.runInContext(`CD['${a}']`, load(1)) * 10).toFixed(2) }; });
  out.duels = { table, summary };
}
{ // 3. siege
  const ids = ['guard', 'archer', 'colossus', 'imp', 'mage', 'hounds', 'swarm', 'brute'];
  out.siege = ids.map(id => {
    const c = load(9);
    return vm.runInContext(`(()=>{start();cancelAnimationFrame(raf);raf=0;G.at=1e9;G.u=[];G.shrine.next=1e9;
      const t=G.tw.find(t=>t.team===1&&!t.king&&t.x<180);const h0=t.hp;spawn('${id}',0,t.x,t.y+60);let s=0;
      for(let i=0;i<1800&&t.hp>0&&G.u.some(u=>u.team===0&&u.hp>0);i++){step(FIXED);s+=FIXED;}
      return {id:'${id}',cd:CD['${id}'],obeliskDamagePct:Math.round(100*(h0-Math.max(0,t.hp))/h0),killed:t.hp<=0,seconds:+s.toFixed(1),perCd:+((h0-Math.max(0,t.hp))/h0*100/CD['${id}']).toFixed(1)};})()`, c);
  });
}
// Scripted player strategies (decision every 72 steps = 2.4 s, like check-matches).
const STRATS = {
  rush: { deck: ['hounds', 'imp', 'swarm', 'spark'], place: `({x:[96,264][Math.floor(Math.random()*2)],y:335})` },
  crystal: { deck: ['guard', 'brute', 'mage', 'meteor'], place: `({x:180,y:335})` },
  turtle: { deck: ['guard', 'archer', 'mage', 'meteor'], place: `({x:[96,264][Math.floor(Math.random()*2)],y:420})` },
  siege: { deck: ['colossus', 'guard', 'archer', 'meteor'], place: `({x:96,y:335})` },
  balanced: { deck: ['guard', 'mage', 'colossus', 'meteor'], place: `({x:G.shrine.next<15?180:[96,180,264][Math.floor(Math.random()*3)],y:335})` }
};
function match(seed, deck, place, diff) {
  const c = load(seed);
  return JSON.parse(vm.runInContext(`(()=>{S.difficulty='${diff}';S.deck=${JSON.stringify(deck)};start();cancelAnimationFrame(raf);raf=0;
    for(let i=0;i<5401&&!G.done;i++){
      if(i%72===0){const ready=G.hand.filter(id=>G.cool[0][id]<=0);if(ready.length){const id=ready[Math.floor(Math.random()*ready.length)];
        if(CARDS[id].sp){const e=G.u.filter(u=>u.team===1&&u.hp>0);const p=e.find(u=>e.filter(v=>dist(u,v)<30).length>=2)||e[0];if(p)playRune(0,id,p);}
        else playRune(0,id,${place});}}
      step(FIXED);}
    if(!G.done)end();return JSON.stringify({r:G.result,aw:[...G.shrine.awards],t:+(MATCH-G.t).toFixed(1),obel:[G.tw.filter(t=>t.team===1&&!t.king&&t.hp<=0).length,G.tw.filter(t=>t.team===0&&!t.king&&t.hp<=0).length]});})()`, c));
}
{ // 4. strategies
  out.strategies = {};
  for (const [name, s] of Object.entries(STRATS)) for (const diff of ['normal', 'hard']) {
    const rs = []; for (let i = 0; i < 16; i++) rs.push(match(500 + i * 13, s.deck, s.place, diff));
    out.strategies[name + ':' + diff] = { win: rs.filter(r => r.r > 0).length, loss: rs.filter(r => r.r < 0).length, draw: rs.filter(r => r.r === 0).length, n: rs.length, avgSec: +(rs.reduce((a, r) => a + r.t, 0) / rs.length).toFixed(0), guardians: rs.reduce((a, r) => a + r.aw[0], 0) + ':' + rs.reduce((a, r) => a + r.aw[1], 0) };
  }
}
{ // 5. card contribution (random decks of 3 units + 1 spell, normal difficulty)
  const units = ['guard', 'archer', 'colossus', 'imp', 'mage', 'hounds', 'swarm', 'brute'], spells = ['meteor', 'spark'];
  const games = []; let s = 77;
  const r = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < 160; i++) {
    const pool = [...units]; const deck = [];
    while (deck.length < 3) deck.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
    deck.push(spells[Math.floor(r() * 2)]);
    games.push({ deck, res: match(900 + i * 17, deck, STRATS.balanced.place, 'normal') });
  }
  const all = games.filter(g => g.res.r > 0).length / games.length;
  out.contribution = { baselineWin: +all.toFixed(2), cards: [...units, ...spells].map(id => { const g = games.filter(x => x.deck.includes(id)); const w = g.filter(x => x.res.r > 0).length / g.length; return { id, games: g.length, win: +w.toFixed(2), delta: +(w - all).toFixed(2) }; }) };
}
if (process.argv.includes('--json')) console.log(JSON.stringify(out, null, 1));
else {
  console.log('ANALYTIC value per cd-second:', out.analytic.map(a => `${a.id}:${a.value}${a.bldOnly ? '(bld)' : ''}`).join(' '));
  console.log('DUELS winRate (winPer10sCD):', out.duels.summary.map(a => `${a.id}:${a.winRate}(${a.winPerCd})`).join(' '));
  console.log('SIEGE obelisk % (per cd s):', out.siege.map(a => `${a.id}:${a.obeliskDamagePct}%/${a.seconds}s(${a.perCd})`).join(' '));
  console.log('STRATEGIES:', JSON.stringify(out.strategies));
  console.log('CONTRIBUTION base', out.contribution.baselineWin, out.contribution.cards.map(c => `${c.id}:${c.win}(${c.delta >= 0 ? '+' : ''}${c.delta},n${c.games})`).join(' '));
}
