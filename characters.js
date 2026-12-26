'use strict';
// Skeletal GLB characters. Visual only: reads unit state from the simulation, never changes it.
// Movement and facing come from the simulation step (u.moving, u.px/u.py), not from render-frame
// deltas, so the walk cycle plays correctly at 30, 60 and 120 Hz.
const ArenaCharacters3D = typeof ArenaArt3D !== 'undefined' && ArenaArt3D ? (() => {
  const A = ArenaArt3D, { T } = A;
  const SCALE = { guard: 1, archer: .88, colossus: 1.45, imp: .78, mage: .96, hounds: .9, swarm: .69, brute: 1.35, priest: .94, gryphon: 1.02, wall: .92, summoner: .98 };
  const LIFT = 11;                 // 6.0 flying units hover this high above the ground
  const VIS = 1.42, BOSS = 1.62;    // 5.0, 6.0: units are drawn larger for phone screens (looks only: u.rad, u.r and every rule stay)
  const WALK_CYCLE = .68;          // seconds per Walk clip at rate 1 (two steps)
  const SPAWN_TIME = .34;
  const TURN_RATE = 8.5;           // rad/s: a half turn takes ~0.37 s
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const easeOutBack = k => { const c = 1.9, x = k - 1; return 1 + (c + 1) * x * x * x + c * x * x; };

  function build(u, opts = {}) {
    const root = new T.Group(), body = new T.Group();
    root.add(body);
    if (body.rotation) body.rotation.order = 'YXZ';
    const s = (SCALE[u.id] || 1) * (u.boss ? BOSS : u.bonus ? 1.14 * 1.1 : VIS);
    const rig = ArenaCharacterModels.instantiate(u.id, u.team, body, opts);
    body.scale.setScalar(s);
    // 6.7 hero rigs: authored walk bob (no procedural hop), wind-up before the hit lands, victory pose.
    const hero = !!rig.hero, strike = hero && rig.strike ? rig.strike('Attack') : null, atkLen = hero && rig.duration ? rig.duration('Attack') || .55 : .55;
    const startAttack = start => { rig.pose('Attack', 0, 1, true, start); attack = atkLen - start; };
    let ry = u.team ? 0 : Math.PI, age = 0, lastHp = u.hp, lastAttack = u.attackSeq || 0;
    let attack = 0, hit = 0, flinch = 0, walk = 0, stride = 0, dying = false, deathAge = 0, lastX = u.x, lastZ = u.y, fvx = 0, fvz = 0;
    root.position.set(u.x, 0, u.y);
    body.rotation.y = ry;
    const size = (u.big ? 19 : u.k > 2 ? 10 : 12) * (u.boss ? 1.75 : u.bonus ? 1.14 * 1.1 : VIS);
    // Height of the health bar above the ground (animals and the small golems are lower).
    const height = (u.id === 'hounds' ? 26 : u.id === 'swarm' ? 20 : u.id === 'wall' ? 30 : 42) * s + 5 + (u.fly ? LIFT : 0);
    return {
      u, root, size, height, rig,
      isDying: () => dying,
      dispose: () => { if (hero && typeof CDHeroes67 !== 'undefined' && CDHeroes67) CDHeroes67.trailEnd(u); rig.dispose(); },
      death() { if (dying) return; dying = true; deathAge = 0; rig.pose('Death', 0, 1, true); if (hero && typeof CDHeroes67 !== 'undefined' && CDHeroes67) CDHeroes67.trailEnd(u); },
      // Death clip, then the body sinks and shrinks into the ground.
      updateDeath(dt) {
        deathAge += dt;
        rig.pose('Death', dt);
        const k = Math.max(0, Math.min(1, (deathAge - .4) / .3));
        root.position.y = -k * k * 7 + (u.fly ? LIFT * Math.max(0, 1 - deathAge * 2.2) : 0);
        body.scale.setScalar(s * (1 - .5 * k));
        return deathAge;
      },
      update(time, dt, x, z) {
        age += dt;
        const sx = u.px === undefined ? u.x - lastX : u.x - u.px, sz = u.py === undefined ? u.y - lastZ : u.y - u.py;
        lastX = u.x; lastZ = u.y;
        const moving = u.wall ? false : u.moving === undefined ? Math.hypot(sx, sz) > .02 : !!u.moving;
        walk += ((moving ? 1 : 0) - walk) * Math.min(1, dt * 10);
        // Facing: along the last step while walking, towards the target while fighting.
        // The step vector is low-pass filtered (back-and-forth jostling cancels out instead of flipping the body),
        // and the body turns at a limited rate, so a unit can never spin on the spot whatever the simulation does.
        const kf = Math.min(1, dt * 7); fvx += ((moving ? sx : 0) - fvx) * kf; fvz += ((moving ? sz : 0) - fvz) * kf;
        let want = null;
        if (moving && Math.hypot(fvx, fvz) > .1) want = Math.atan2(fvx, fvz);
        else if (u.attacking && Number.isFinite(u.targetX) && Number.isFinite(u.targetY)) want = Math.atan2(u.targetX - u.x, u.targetY - u.y);
        if (want !== null) { const turn = wrap(want - ry), lim = TURN_RATE * dt; ry += Math.max(-lim, Math.min(lim, turn * Math.min(1, dt * 12 * 3))); }
        // Reactions.
        if (u.hp < lastHp) { hit = .26; flinch = .18; }
        lastHp = u.hp;
        const seq = u.attackSeq || 0;
        if (seq !== lastAttack) {
          if (strike === null) attack = .55;
          // keep a wind-up that is already running; otherwise start just before the strike so the blow lands now
          else if (!(attack > 0 && atkLen - attack <= strike + .07)) startAttack(Math.max(0, strike - .05));
        }
        lastAttack = seq;
        // Anticipation (local simulation only, where the attack cooldown is known): start the clip so the strike frame
        // coincides with the moment the simulation applies the hit. PvP snapshots carry no cooldown, so no guess there.
        const net = typeof G !== 'undefined' && G && G.net;
        if (strike !== null && !net && attack <= 0 && u.attacking && Number.isFinite(u.cd) && u.cd > 0 && u.cd <= strike) startAttack(strike - u.cd);
        hit = Math.max(0, hit - dt); attack = Math.max(0, attack - dt); flinch = Math.max(0, flinch - dt);
        const rate = Math.max(.75, Math.min(1.7, (u.s || 38) / 38));
        // A hit only interrupts standing units; walkers flinch instead of stopping.
        let clip = age < .36 ? 'Spawn' : attack > 0 ? 'Attack' : walk > .5 ? 'Walk' : hit > 0 ? 'Hit' : 'Idle';
        if (hero && typeof G !== 'undefined' && G && G.done && G.result && u.team === (G.result > 0 ? 0 : 1) && rig.has && rig.has('Victory')) clip = 'Victory';
        rig.pose(clip, dt, clip === 'Walk' ? rate : 1);
        if (hero && rig.trail && typeof CDHeroes67 !== 'undefined' && CDHeroes67) {
          const ct = atkLen - attack;   // attack clip time; the ribbon lives from just before the strike to the follow-through
          CDHeroes67.trail(u, rig, u.team, clip === 'Attack' && strike !== null && ct > strike - .07 && ct < strike + .17, dt, root.parent);
        }
        // Stride-locked bob: two small hops per walk cycle.
        stride += dt * rate * 2 * Math.PI / WALK_CYCLE;
        const bob = hero ? 0 : walk * Math.abs(Math.sin(stride)) * .7;
        // Summon: drop in with a little overshoot.
        const k = Math.min(1, age / SPAWN_TIME), entering = age < SPAWN_TIME;
        const drop = entering ? (1 - k) * (1 - k) * 16 : 0;
        const f = flinch / .18;
        body.scale.setScalar(s * (entering && !u.wall ? .55 + .45 * easeOutBack(k) : 1 + .07 * f));
        body.rotation.set(-.24 * f, ry, 0);
        root.position.set(x, bob + (u.wall ? 0 : drop) + (u.fly ? LIFT : 0), z);
      }
    };
  }
  return { build };
})() : null;
