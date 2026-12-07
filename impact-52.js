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
    // 5.5: flame puffs / flash spheres / fireball heads, ground shockwave rings, branched lightning segments
    const addMat = () => heatShader(new T.MeshBasicMaterial({ color: 0xffffff, blending: T.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }), 'diffuseColor.rgb *= vHeat;', '#include <color_fragment>');
    const flame = pool(root, new T.IcosahedronGeometry(1, 1), addMat(), 96, 'vfx flame');
    const ringGeo = new T.RingGeometry(.78, 1, 48, 1); ringGeo.rotateX(-Math.PI / 2);
    const rings = pool(root, ringGeo, addMat(), 12, 'vfx rings'); rings.mesh.renderOrder = 8;
    const bolts = pool(root, new T.BoxGeometry(1, 1, 1), addMat(), 72, 'vfx bolts'); bolts.mesh.renderOrder = 9;
    const POOLS = [rocks, crystals, smoke, embers, flame, rings, bolts];
    const L = () => window.CDLumen55;
    const UP = new T.Vector3(0, 1, 0), dirV = new T.Vector3();
    const timers = []; function later(d, fn) { timers.push({ d, fn }); }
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

    function puffs(x, y, z, n, speed, size, heat, life, delay = 0, up = 30) {
      for (let k = 0; k < n; k++) { const a = rnd() * TAU, e = rnd() * .9, v = speed * (.4 + rnd() * .8);
        emit(flame, 5, x + (rnd() - .5) * 4, y + rnd() * 3, z + (rnd() - .5) * 4, Math.sin(a) * Math.cos(e) * v, Math.sin(e) * v * .6 + up * .3, Math.cos(a) * Math.cos(e) * v * .8, size * (.7 + rnd() * .6), 0, 0, life * (.7 + rnd() * .6), heat, delay); }
    }
    const flash = (x, y, z, size, heat, life, delay = 0) => emit(flame, 6, x, y, z, 0, 0, 0, size, size * .85, size, life, heat, delay);
    const ring = (x, z, r, heat, life, delay = 0, y = 1.2) => emit(rings, 7, x, y, z, 0, 0, 0, r, 1, r, life, heat, delay);
    // a jagged lightning path made of box segments; returns nothing, segments live `life` seconds
    function bolt(x0, y0, z0, x1, y1, z1, n, w, jit, life, heat, delay) {
      let px = x0, py = y0, pz = z0;
      for (let k = 1; k <= n; k++) { const f = k / n, j = jit * (1 - f * .85);
        const nx = k === n ? x1 : x0 + (x1 - x0) * f + (rnd() - .5) * j, ny = k === n ? y1 : y0 + (y1 - y0) * f + (rnd() - .5) * j * .3, nz = k === n ? z1 : z0 + (z1 - z0) * f + (rnd() - .5) * j;
        const i = emit(bolts, 8, (px + nx) / 2, (py + ny) / 2, (pz + nz) / 2, nx - px, ny - py, nz - pz, w * (1 - f * .45), 1, 1, life, heat, delay);
        if (k > 2 && k < n - 1 && rnd() < .34) { const bx = nx + (rnd() - .5) * 46, bz = nz + (rnd() - .5) * 46, by = Math.max(2, ny - 25 - rnd() * 30);
          bolt2(nx, ny, nz, bx, by, bz, 4, w * .55, jit * .5, life * .9, heat, delay); }
        px = nx; py = ny; pz = nz; }
    }
    function bolt2(x0, y0, z0, x1, y1, z1, n, w, jit, life, heat, delay) {
      let px = x0, py = y0, pz = z0;
      for (let k = 1; k <= n; k++) { const f = k / n, nx = x0 + (x1 - x0) * f + (rnd() - .5) * jit, ny = y0 + (y1 - y0) * f, nz = z0 + (z1 - z0) * f + (rnd() - .5) * jit;
        emit(bolts, 8, (px + nx) / 2, (py + ny) / 2, (pz + nz) / 2, nx - px, ny - py, nz - pz, w * (1 - f * .5), 1, 1, life, heat, delay); px = nx; py = ny; pz = nz; }
    }
    const CYAN = [.7, 1.4, 1.9], CYAN_HOT = [1.5, 1.9, 2.2], FIRE_HOT = [1.9, 1.1, .38], FIRE_MID = [1.5, .52, .1];
    function lightning(x, z, r) {
      stats.bolts = (stats.bolts || 0) + 1; const q = reduce();
      [0, .09, .19].forEach((d, p) => {
        const sx = x + (rnd() - .5) * 50, sz = z - 50 + (rnd() - .5) * 30;
        bolt(sx, 175, sz, x + (rnd() - .5) * r * .4, 1.5, z + (rnd() - .5) * r * .4, 10, p ? 1.6 : 2.2, 30, .075, p === 1 ? CYAN : CYAN_HOT, d);
        later(d, () => { const l = L(); if (l) l.flash(x, 50, z, '#7fe6ff', p ? .9 : 1.2, .16, r * .8); });
        ring(x, z, r * (1 + p * .18), [.12, .4, .7], .28, d);
      });
      flash(x, 5, z, r * .4, [.8, 1.1, 1.3], .12);
      sparks(x, 4, z, Math.round(20 * q), 80, CYAN, 0);
      for (let k = 0, n = Math.round(10 * q); k < n; k++) emit(embers, 3, x + (rnd() - .5) * r, 3, z + (rnd() - .5) * r, (rnd() - .5) * 10, 18 + rnd() * 20, (rnd() - .5) * 10, 1, 1, 1, 1 + rnd() * .6, CYAN, .2 + rnd() * .3);
    }
    function fireball(x0, z0, x, z, r) {
      stats.fireballs = (stats.fireballs || 0) + 1; const q = reduce();
      const i = emit(flame, 9, x0, 20, z0, x0, 0, z0, 6.5, 6.5, 6.5, .15, FIRE_HOT); flame.aux[i * 2] = x; flame.aux[i * 2 + 1] = z;
      later(.15, () => { flash(x, 6, z, r * .6, [1.4, .85, .32], .16); puffs(x, 4, z, Math.round(9 * q), 34, 5.5, FIRE_MID, .55); ring(x, z, r * 1.1, [.7, .22, .04], .36);
        sparks(x, 6, z, Math.round(12 * q), 70, FIRE, 0); const l = L(); if (l) l.pool(x, z, r * 1.1, '#ff9a4a', .22, .4); });   // fireballs are frequent: ground glow only, the point light is kept for big events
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
      // 5.5: blinding flash, double shockwave (fire + dust), rolling fire, coloured light on everything nearby
      flash(x, 8, z, r * .55, [1.3, .7, .25], .15, FALL);
      ring(x, z, r * 1.45, [.72, .22, .03], .45, FALL);   // saturated fire ring only: the ground is bright, additive dust would wash out
      puffs(x, 4, z, Math.round(14 * q), 46, 7, FIRE_MID, .8, FALL);
      later(0, () => { const l = L(); if (l) l.flash(x + 70, 210, z - 110, '#ff8a3a', 1.2, FALL + .02, 50, meteorLight(x, z)); });
      later(FALL, () => { const l = L(); if (l) l.flash(x, 30, z, '#ff8f3a', 1.9, .7, r * 1.5); });
    }
    const mPos = [0, 0, 0];
    function meteorLight(tx, tz) { const t0 = now; return () => { const s = Math.min(1, (now - t0) / FALL) ** 2; mPos[0] = tx + 70 * (1 - s); mPos[1] = 210 * (1 - s) + 10 * s; mPos[2] = tz - 110 * (1 - s); return mPos; }; }
    function blast(x, z, r, big) {
      stats.blasts++; const q = reduce();
      chunks(x, z, Math.round((big ? 7 : 3) * q), big ? 55 : 40, big ? 2.4 : 1.8, [1.8, .55, .12], 0);
      dust(x, z, r * .8, Math.round((big ? 9 : 5) * q), [.95, .8, .68], .02);
      sparks(x, 5, z, Math.round((big ? 16 : 10) * q), big ? 80 : 65, FIRE, 0);
      if (big) rupture(rocks, x, z, r * .8, Math.round(6 * q), 9, [2, .6, .14], 1.2, 0);
      if (big) { flash(x, 6, z, r * .5, [1.3, .7, .25], .14); ring(x, z, r * 1.35, [.72, .22, .03], .4);
        puffs(x, 4, z, Math.round(10 * q), 40, 6, FIRE_MID, .65); const l = L(); if (l) l.flash(x, 26, z, '#ff8f3a', 1.6, .5, r * 1.3); }
      // small blasts (mage) already get their ring from the fireball impact: no second additive ring
    }
    let lastSum = -9, lsx = 0, lsz = 0, now = 0;
    function summon(x, z, team, big) {
      if (now - lastSum < .3 && Math.abs(x - lsx) < 45 && Math.abs(z - lsz) < 45) return;   // a squad (swarm, hounds) gets one burst
      lastSum = now; lsx = x; lsz = z; stats.summons++; const heat = TEAM[team] || TEAM[0], q = reduce();
      rupture(crystals, x, z, big ? 30 : 24, Math.round((big ? 6 : 5) * q), big ? 15 : 11, heat, .6, 0);   // short: crowded fights stay readable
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
        let custom = false, cr = 0, cg = 0, cb = 0;
        if (mode === 4) {                                                   // scripted meteor fall, same curve as render3d.js
          const s = k * k, tx = P.aux[i * 2], tz = P.aux[i * 2 + 1], x0 = tx + 70, z0 = tz - 110;
          x = x0 + (tx - x0) * s; y = 210 * (1 - s) + 6 * s; z = z0 + (tz - z0) * s;
          P.r[j] += dt * 7; P.r[j + 2] += dt * 5;
          // fire trail: hot puffs at the rock, smoke falling behind
          emit(flame, 5, x + (rnd() - .5) * 5, y + (rnd() - .5) * 5, z + (rnd() - .5) * 5, (rnd() - .5) * 12, 6, (rnd() - .5) * 12, 6 + rnd() * 4, 0, 0, .28 + rnd() * .14, FIRE_HOT);
          emit(flame, 5, x, y, z, 0, 0, 0, 8, 0, 0, .12, [2, 1.1, .4]);
          if (rnd() < .35) { const si = emit(smoke, 2, x + (rnd() - .5) * 6, y + 3, z + (rnd() - .5) * 6, 0, 4, 0, 3, 2.6, 3, .5, [.74, .68, .64]); smoke.aux[si * 2] = 1.4; }
        } else if (mode === 5) {                                            // flame puff: drag, rise, swell, white → orange → red → gone
          const drag = Math.exp(-4 * dt); P.v[j] *= drag; P.v[j + 2] *= drag; P.v[j + 1] = P.v[j + 1] * drag + 26 * dt;
          x += P.v[j] * dt; y += P.v[j + 1] * dt; z += P.v[j + 2] * dt; const sw = sx * (.55 + 1.1 * Math.sqrt(k)); sx = sy = sz = sw;
          const f = 1 - k; custom = true; cr = P.c[j] * f; cg = P.c[j + 1] * f * f; cb = P.c[j + 2] * f * f * f;
          P.r[j + 1] += dt * 2;
        } else if (mode === 6) {                                            // flash sphere: 1–3 frame punch, then gone
          const e = 1 - (1 - k) * (1 - k); sx *= .35 + .8 * e; sy *= .35 + .8 * e; sz *= .35 + .8 * e;
          const f = (1 - k) * (1 - k); custom = true; cr = P.c[j] * f; cg = P.c[j + 1] * f; cb = P.c[j + 2] * f;
        } else if (mode === 7) {                                            // ground shockwave ring
          const e = 1 - Math.pow(1 - k, 3), rr = sx * (.12 + .88 * e); sx = rr; sz = rr; sy = 1;
          const f = Math.pow(1 - k, 1.6); custom = true; cr = P.c[j] * f; cg = P.c[j + 1] * f; cb = P.c[j + 2] * f;
        } else if (mode === 8) {                                            // lightning segment: flicker, gone in a few frames
          dirV.set(P.v[j], P.v[j + 1], P.v[j + 2]); const len = dirV.length() + .001; dirV.multiplyScalar(1 / len);
          o.quaternion.setFromUnitVectors(UP, dirV); o.position.set(x, y, z); o.scale.set(sx, len + sx * .5, sx); o.updateMatrix(); m.setMatrixAt(n, o.matrix);
          const f = (1 - k) * (.55 + .45 * Math.sin(a * 140 + i)); P.heat.setXYZ(n, P.c[j] * f, P.c[j + 1] * f, P.c[j + 2] * f); n++; continue;
        } else if (mode === 9) {                                            // fireball head: arc from caster to target, sheds flame + smoke
          const s = 1 - (1 - k) * (1 - k), tx = P.aux[i * 2], tz = P.aux[i * 2 + 1], x0 = P.v[j], z0 = P.v[j + 2];
          x = x0 + (tx - x0) * s; z = z0 + (tz - z0) * s; y = 20 * (1 - s) + 8 + Math.sin(s * Math.PI) * 10;
          emit(flame, 5, x, y, z, (rnd() - .5) * 10, 4, (rnd() - .5) * 10, 4 + rnd() * 2.5, 0, 0, .3, FIRE_MID);
          if (rnd() < .45) { const si = emit(smoke, 2, x, y + 2, z, 0, 3, 0, 2.2, 1.9, 2.2, .45, [.7, .64, .6]); smoke.aux[si * 2] = 1.4; }
          if (rnd() < .5) emit(embers, 3, x, y, z, (rnd() - .5) * 30, 20 + rnd() * 20, (rnd() - .5) * 30, 1, 1, 1, .4, FIRE, 0);
          const fl = 1 + .15 * Math.sin(a * 60); sx *= fl; sy *= fl; sz *= fl; custom = true; cr = P.c[j]; cg = P.c[j + 1]; cb = P.c[j + 2]; P.r[j + 1] += dt * 9;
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
        if (mode === 1) o.rotation.set(P.r[j], P.r[j + 1], 0, 'YXZ'); else if (mode === 7) o.rotation.set(0, 0, 0); else o.rotation.set(P.r[j], P.r[j + 1], P.r[j + 2]);
        o.scale.set(sx, sy, sz); o.updateMatrix(); m.setMatrixAt(n, o.matrix);
        if (custom) col.setRGB(cr, cg, cb);
        else if (mode === 2) { const g = .78 + .2 * k; col.setRGB(P.c[j] * (1 - k) + g * k, P.c[j + 1] * (1 - k) + g * k, P.c[j + 2] * (1 - k) + (g + .04) * k); }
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
          else if (f.card === 'mage') { if (f.a && Number.isFinite(f.a.x)) fireball(f.a.x, f.a.y, f.x, f.y, f.r || 28); later(.15, () => blast(f.x, f.y, f.r || 28, false)); }
          else if (f.card === 'spark') lightning(f.x, f.y, f.r || 28);
        }
        for (const u of state.u || []) {
          if (seenU.has(u)) continue; seenU.add(u);
          if (primed && u.hp > 0 && Number.isFinite(u.x)) summon(u.x, u.y, u.team, !!u.big);
        }
        primed = true;
      }
      for (let k = timers.length - 1; k >= 0; k--) { const tm = timers[k]; tm.d -= dt; if (tm.d <= 0) { timers.splice(k, 1); tm.fn(); } }
      let live = 0; for (const P of POOLS) live += step(P, dt);
      stats.live = live; if (live > stats.peak) stats.peak = live;
    } };
  }
  ArenaEnvironment3D.build = function (scene) {
    const base = original.call(this, scene);
    try { return build(base); } catch (e) { console.warn('Impact 5.2 fallback:', e); return base; }
  };
})();
