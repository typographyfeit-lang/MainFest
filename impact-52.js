'use strict';
/* Block Arena 5.2 — volumetric combat VFX (visual layer only; damage, timing and rules untouched).
   Adds real 3D matter to the existing glow effects of render3d.js:
   · meteor: a faceted molten rock falls along the existing trail; on impact a ring of basalt spikes ruptures
     out of the ground, rock chunks fly and bounce, a low-poly dust ring rolls outward, embers arc and fall,
     everything cools from orange to black and sinks back (anticipation → impact → payload → aftermath)
   · imp explosion and mage fireball: smaller versions of the same kit
   · unit / guardian summon: team-coloured crystal spikes burst from the ground around the drop point and sink
   Four pooled InstancedMeshes (rocks, crystals, smoke, embers) = 4 draw calls, no per-frame allocation,
   seeded RNG, counts halved with prefers-reduced-motion. ?impact=0 disables the layer. */
(() => {
  const params = new URLSearchParams(location.search);
  if (params.get('impact') === '0' || typeof ArenaEnvironment3D === 'undefined' || !ArenaEnvironment3D || typeof ArenaArt3D === 'undefined' || typeof THREE === 'undefined') return;
  const T = THREE, A = ArenaArt3D, TAU = Math.PI * 2, original = ArenaEnvironment3D.build;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const stats = { ready: false, meteors: 0, blasts: 0, summons: 0, live: 0, peak: 0 };
  window.CDImpact52 = { stats: () => ({ ...stats }) };
  const GROUND = .35, GRAV = 260, FALL = .14;            // FALL = meteor flight time in render3d.js

  // Hot materials: the instance colour is added as emission (heat), the surface keeps its own albedo.
  // Per-instance colour travels in our own attribute aHeat (r128-safe, no reliance on instanceColor defines).
  function heatShader(m, frag, after) {
    m.onBeforeCompile = s => {
      s.vertexShader = 'attribute vec3 aHeat;\nvarying vec3 vHeat;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vHeat = aHeat;');
      s.fragmentShader = 'varying vec3 vHeat;\n' + s.fragmentShader.replace(after, after + '\n  ' + frag);
    };
    m.customProgramCacheKey = () => 'heat52:' + after + frag;
    return m;
  }
  const hot = (color, rough) => heatShader(new T.MeshStandardMaterial({ color, roughness: rough, metalness: 0, flatShading: true }), 'totalEmissiveRadiance += vHeat;', '#include <emissivemap_fragment>');
  function bipyramid(n) {
    const p = [];
    for (let i = 0; i < n; i++) { const a0 = i / n * TAU, a1 = (i + 1) / n * TAU, q0 = [Math.sin(a0) * .5, 0, Math.cos(a0) * .5], q1 = [Math.sin(a1) * .5, 0, Math.cos(a1) * .5];
      p.push(...q0, ...q1, 0, 1, 0, ...q1, ...q0, 0, -.35, 0); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g;
  }

  // One pool = one InstancedMesh + flat typed arrays (position, velocity, spin, size, life, kind).
  function pool(root, geo, mat, n, name) {
    const mesh = new T.InstancedMesh(geo, mat, n); mesh.name = name; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false; mesh.count = 0;
    const heat = new T.InstancedBufferAttribute(new Float32Array(n * 3), 3); heat.setUsage(T.DynamicDrawUsage); geo.setAttribute('aHeat', heat);
    root.add(mesh);
    return { mesh, heat, n, next: 0, p: new Float32Array(n * 3), v: new Float32Array(n * 3), r: new Float32Array(n * 3), w: new Float32Array(n * 3),
      s: new Float32Array(n * 3), age: new Float32Array(n), life: new Float32Array(n).fill(-1), delay: new Float32Array(n), mode: new Uint8Array(n),
      c: new Float32Array(n * 3), aux: new Float32Array(n * 2) };
  }
  function take(P) { for (let k = 0; k < P.n; k++) { const i = (P.next + k) % P.n; if (P.life[i] < 0) { P.next = (i + 1) % P.n; return i; } } const i = P.next; P.next = (i + 1) % P.n; return i; }

  function build(base) {
    const root = new T.Group(); root.name = 'Impact VFX 5.2'; base.root.add(root);
    const rocks = pool(root, new T.IcosahedronGeometry(1, 0), hot('#2a2431', .9), 56, 'vfx rocks');
    const crystals = pool(root, bipyramid(5), hot('#557ba6', .3), 48, 'vfx crystals');
    const smoke = pool(root, new T.IcosahedronGeometry(1, 0), heatShader(new T.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }), 'diffuseColor.rgb *= vHeat;', '#include <color_fragment>'), 44, 'vfx smoke');
    const embers = pool(root, new T.OctahedronGeometry(1, 0), heatShader(new T.MeshBasicMaterial({ color: 0xffffff, blending: T.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }), 'diffuseColor.rgb *= vHeat;', '#include <color_fragment>'), 72, 'vfx embers');
    const POOLS = [rocks, crystals, smoke, embers];
    let seed = 52051; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const o = new T.Object3D(), col = new T.Color();
    const FIRE = [1.9, .62, .12], TEAM = [[.25, .9, 1.6], [1.7, .28, .3]];

    // mode 0 = ballistic chunk (bounces, cools), 1 = rupture spike (erupts, holds, sinks), 2 = smoke puff (rises, swells, fades), 3 = ember (arc, fade)
    function emit(P, mode, x, y, z, vx, vy, vz, sx, sy, sz, life, heat, delay = 0) {
      const i = take(P), j = i * 3;
      P.p[j] = x; P.p[j + 1] = y; P.p[j + 2] = z; P.v[j] = vx; P.v[j + 1] = vy; P.v[j + 2] = vz;
      P.r[j] = rnd() * TAU; P.r[j + 1] = rnd() * TAU; P.r[j + 2] = rnd() * TAU; P.w[j] = (rnd() - .5) * 9; P.w[j + 1] = (rnd() - .5) * 9; P.w[j + 2] = (rnd() - .5) * 9;
      P.s[j] = sx; P.s[j + 1] = sy; P.s[j + 2] = sz; P.age[i] = 0; P.life[i] = life; P.delay[i] = delay; P.mode[i] = mode;
      P.c[j] = heat[0]; P.c[j + 1] = heat[1]; P.c[j + 2] = heat[2];
      return i;
    }
    // Ring of spikes tilted outward: a fault-line rupture rather than a spinning circle.
    function rupture(P, x, z, r, n, h, heat, life, delay) {
      for (let k = 0; k < n; k++) { const a = k / n * TAU + rnd() * .5, d = r * (.45 + rnd() * .5), hh = h * (.65 + rnd() * .55);
        const i = emit(P, 1, x + Math.sin(a) * d, GROUND, z + Math.cos(a) * d, 0, 0, 0, hh * .42, hh, hh * .42, life, heat, delay + rnd() * .06);
        P.r[i * 3] = .5 + rnd() * .35; P.r[i * 3 + 1] = a; P.r[i * 3 + 2] = 0; P.aux[i * 2] = a; }
    }
    function chunks(x, z, n, speed, size, heat, delay) {
      for (let k = 0; k < n; k++) { const a = rnd() * TAU, v = speed * (.45 + rnd() * .7), s = size * (.55 + rnd() * .7);
        emit(rocks, 0, x, GROUND + 4, z, Math.sin(a) * v, speed * (.9 + rnd() * .9), Math.cos(a) * v * .8, s, s * (.7 + rnd() * .5), s, 1.3 + rnd() * .6, heat, delay); }
    }
    function dust(x, z, r, n, tint, delay) {
      for (let k = 0; k < n; k++) { const a = k / n * TAU + rnd() * .4, v = r * (1.5 + rnd() * 1.1), s = 2.6 + rnd() * 2.6;
        const i = emit(smoke, 2, x + Math.sin(a) * r * .25, GROUND + 2 + rnd() * 4, z + Math.cos(a) * r * .25, Math.sin(a) * v, 6 + rnd() * 14, Math.cos(a) * v * .8, s, s * .8, s, .85 + rnd() * .4, tint, delay);
        smoke.aux[i * 2] = 1.35 + rnd() * .5; }
    }
    function sparks(x, y, z, n, speed, heat, delay) {
      for (let k = 0; k < n; k++) { const a = rnd() * TAU, v = speed * (.3 + rnd() * .8);
        emit(embers, 3, x, y, z, Math.sin(a) * v, speed * (.8 + rnd() * 1.1), Math.cos(a) * v * .8, 1, 1, 1, .7 + rnd() * .7, heat, delay); }
    }

    const reduce = () => motion.matches ? .5 : 1;
    function meteor(x, z, r) {
      stats.meteors++; const q = reduce();
      // anticipation: molten rock rides the existing fall trail (x+70, 210, z−110 → impact), mode 4 = scripted fall
      const i = emit(rocks, 4, x + 70, 210, z - 110, 0, 0, 0, 9, 8, 9, FALL, [2.4, .9, .25]); rocks.aux[i * 2] = x; rocks.aux[i * 2 + 1] = z;
      // impact climax and payload (start when the rock lands)
      rupture(rocks, x, z, r, Math.round(11 * q), 22, [2.8, .78, .12], 1.9, FALL);
      chunks(x, z, Math.round(12 * q), 70, 3.4, [2.6, .7, .12], FALL);
      dust(x, z, r, Math.round(16 * q), [1, .78, .62], FALL + .02);
      sparks(x, 6, z, Math.round(26 * q), 95, FIRE, FALL);
    }
    function blast(x, z, r, big) {
      stats.blasts++; const q = reduce();
      chunks(x, z, Math.round((big ? 7 : 3) * q), big ? 55 : 40, big ? 2.4 : 1.8, [1.8, .55, .12], 0);
      dust(x, z, r * .8, Math.round((big ? 9 : 5) * q), [.95, .8, .68], .02);
      sparks(x, 5, z, Math.round((big ? 16 : 10) * q), big ? 80 : 65, FIRE, 0);
      if (big) rupture(rocks, x, z, r * .8, Math.round(6 * q), 9, [2, .6, .14], 1.2, 0);
    }
    let lastSum = -9, lsx = 0, lsz = 0, now = 0;
    function summon(x, z, team, big) {
      if (now - lastSum < .3 && Math.abs(x - lsx) < 45 && Math.abs(z - lsz) < 45) return;   // a squad (swarm, hounds) gets one burst
      lastSum = now; lsx = x; lsz = z; stats.summons++; const heat = TEAM[team] || TEAM[0], q = reduce();
      rupture(crystals, x, z, big ? 36 : 28, Math.round((big ? 8 : 6) * q), big ? 24 : 18, heat, .9, 0);
      sparks(x, 4, z, Math.round(8 * q), 55, heat, .05);
    }

    function step(P, dt) {
      let n = 0; const m = P.mesh;
      for (let i = 0; i < P.n; i++) {
        if (P.life[i] < 0) continue;
        const j = i * 3;
        if (P.delay[i] > 0) { P.delay[i] -= dt; continue; }
        const a = (P.age[i] += dt), life = P.life[i], k = a / life, mode = P.mode[i];
        if (k >= 1) { P.life[i] = -1; continue; }
        let sx = P.s[j], sy = P.s[j + 1], sz = P.s[j + 2], heatK = 1, x = P.p[j], y = P.p[j + 1], z = P.p[j + 2];
        if (mode === 4) {                                                   // scripted meteor fall, same curve as render3d.js
          const s = k * k, tx = P.aux[i * 2], tz = P.aux[i * 2 + 1], x0 = tx + 70, z0 = tz - 110;
          x = x0 + (tx - x0) * s; y = 210 * (1 - s) + 6 * s; z = z0 + (tz - z0) * s;
          P.r[j] += dt * 7; P.r[j + 2] += dt * 5;
        } else if (mode === 0 || mode === 3) {                              // ballistic: gravity, ground bounce, drag
          P.v[j + 1] -= GRAV * dt * (mode === 3 ? .55 : 1);
          x += P.v[j] * dt; y += P.v[j + 1] * dt; z += P.v[j + 2] * dt;
          const floor = GROUND + sy * .5;
          if (y < floor) { y = floor; P.v[j + 1] = Math.abs(P.v[j + 1]) * .32; P.v[j] *= .62; P.v[j + 2] *= .62; P.w[j] *= .6; P.w[j + 2] *= .6; }
          P.r[j] += P.w[j] * dt; P.r[j + 1] += P.w[j + 1] * dt; P.r[j + 2] += P.w[j + 2] * dt;
          heatK = mode === 3 ? 1 - k : Math.max(0, 1 - k * 1.6);
          const shrink = mode === 3 ? 1.6 * (1 - k) : k > .75 ? (1 - k) / .25 : 1; sx *= shrink; sy *= shrink; sz *= shrink;
        } else if (mode === 1) {                                            // rupture spike: erupt 0.09 s, hold, sink in the last 30 %
          const up = Math.min(1, a / .09), sink = k > .7 ? (k - .7) / .3 : 0, h = sy * (up * (2 - up)) * (1 - sink * sink);
          y = GROUND - h * (P === rocks ? .3 : .15); sy = Math.max(.01, h); sx *= .4 + .6 * up; sz *= .4 + .6 * up;
          heatK = Math.max(0, 1 - k * 1.5);
        } else {                                                            // smoke: decelerate, rise, swell, cool, shrink
          const drag = Math.exp(-3.2 * dt); P.v[j] *= drag; P.v[j + 2] *= drag; P.v[j + 1] = P.v[j + 1] * drag + 9 * dt;
          x += P.v[j] * dt; y += P.v[j + 1] * dt; z += P.v[j + 2] * dt;
          const sw = 1 + (P.aux[i * 2] - 1) * Math.min(1, k * 2.2), fade = k > .55 ? 1 - (k - .55) / .45 : 1, f = sw * fade * Math.min(1, a / .06);
          sx *= f; sy *= f; sz *= f; heatK = 1 - k; P.r[j + 1] += dt * .8;
        }
        P.p[j] = x; P.p[j + 1] = y; P.p[j + 2] = z;
        o.position.set(x, y, z);
        if (mode === 1) o.rotation.set(P.r[j], P.r[j + 1], 0, 'YXZ'); else o.rotation.set(P.r[j], P.r[j + 1], P.r[j + 2]);
        o.scale.set(sx, sy, sz); o.updateMatrix(); m.setMatrixAt(n, o.matrix);
        if (mode === 2) { const g = .78 + .2 * k; col.setRGB(P.c[j] * (1 - k) + g * k, P.c[j + 1] * (1 - k) + g * k, P.c[j + 2] * (1 - k) + (g + .04) * k); }
        else { const h = heatK * heatK; col.setRGB(P.c[j] * h, P.c[j + 1] * h, P.c[j + 2] * h); }
        P.heat.setXYZ(n, col.r, col.g, col.b); n++;
      }
      m.count = n; m.visible = n > 0;
      if (n) { m.instanceMatrix.needsUpdate = true; P.heat.needsUpdate = true; }
      return n;
    }

    const seenFx = new WeakSet(), seenU = new WeakSet();
    let lastT = -1, primed = false;
    stats.ready = true;
    return { root: base.root, update(t, state) {
      base.update(t, state);
      const dt = lastT < 0 ? 0 : Math.min(.1, Math.max(0, t - lastT)); lastT = t; now = t;
      if (state) {
        for (const f of state.fx || []) {
          if (seenFx.has(f)) continue; seenFx.add(f);
          if (f.k !== 'c' || !Number.isFinite(f.x) || !Number.isFinite(f.y)) continue;
          if (f.card === 'meteor') meteor(f.x, f.y, f.r || 50);
          else if (f.card === 'imp') blast(f.x, f.y, f.r || 40, true);
          else if (f.card === 'mage') blast(f.x, f.y, f.r || 28, false);
        }
        for (const u of state.u || []) {
          if (seenU.has(u)) continue; seenU.add(u);
          if (primed && u.hp > 0 && Number.isFinite(u.x)) summon(u.x, u.y, u.team, !!u.big);
        }
        primed = true;
      }
      let live = 0; for (const P of POOLS) live += step(P, dt);
      stats.live = live; if (live > stats.peak) stats.peak = live;
    } };
  }
  ArenaEnvironment3D.build = function (scene) {
    const base = original.call(this, scene);
    try { return build(base); } catch (e) { console.warn('Impact 5.2 fallback:', e); return base; }
  };
})();
