'use strict';
/* Block Arena 5.1 — the monumental shrine (visual layer; capture rules, bridges and lava untouched).
   Everything stands inside the rift strip |z − 280| < 14 that units never enter, so the battlefield stays clear:
   · altar: stepped octagonal sandstone dais, gold bands, crystal socket, four cradle arms reaching for the crystal
   · two obelisk pylons (east / west) with floating crystal tips
   · six crystal shards orbiting the hovering shrine crystal (winter-45.js), tilted orbit
   · rune glyphs, two energy tethers pylon → crystal, a soft light column from the socket
   State choreography (tied to G.shrine): anticipation while a side charges (runes + column ramp to its colour),
   climax on capture (flash + orbit surge), sustain while held (team tethers), cooling aftermath.
   ~6 draw calls, no per-frame allocation, reduced-motion aware. ?sanctum=0 hides the layer. */
(() => {
  const params = new URLSearchParams(location.search);
  if (params.get('sanctum') === '0' || typeof ArenaEnvironment3D === 'undefined' || !ArenaEnvironment3D || typeof ArenaArt3D === 'undefined' || !ArenaArt3D || typeof THREE === 'undefined') return;
  const T = THREE, A = ArenaArt3D, G = A.G, TAU = Math.PI * 2, original = ArenaEnvironment3D.build;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const stats = { ready: false, captures: 0, drawCalls: 0 };
  window.CDSanctum51 = { stats: () => ({ ...stats }) };
  const PYLON_X = 40, PYLON_H = 46, TIP_Y = PYLON_H + 11, GEM_Y = 122;   // GEM_Y = hover height of the shrine crystal (winter-45.js)

  function bipyramid(R, up, down, n) {
    const p = [];
    for (let i = 0; i < n; i++) { const a0 = i / n * TAU, a1 = (i + 1) / n * TAU, q0 = [Math.sin(a0) * R, 0, Math.cos(a0) * R], q1 = [Math.sin(a1) * R, 0, Math.cos(a1) * R];
      p.push(...q0, ...q1, 0, up, 0, ...q1, ...q0, 0, -down, 0); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g;
  }
  const up = new T.Vector3(0, 1, 0), tmpV = new T.Vector3(), tmpQ = new T.Quaternion(), tmpE = new T.Euler();

  function monument(root) {
    const b = A.modelBatch(root, 'sanctum51:monument');
    const stone = A.material('#f0d4a2'), shade = A.material('#c9a274'), dark = A.material('#3f4a66'), gold = A.material('#e2b15a', 'gold');
    const oct = new T.CylinderGeometry(1, 1, 1, 8), taper = new T.CylinderGeometry(.6, 1, 1, 4), pyr = new T.ConeGeometry(1, 1, 4);
    const R8 = Math.PI / 8;
    // stepped octagonal dais (radius 12.5 → 6.4), gold bands between tiers, dark crystal socket
    b.add(oct, shade, 0, 1.1, 0, 12.8, 2.2, 12.8, 0, R8, 0); b.add(oct, gold, 0, 2.38, 0, 13.1, .36, 13.1, 0, R8, 0);
    b.add(oct, stone, 0, 3.55, 0, 9.6, 2.1, 9.6, 0, R8, 0); b.add(oct, gold, 0, 4.72, 0, 9.9, .32, 9.9, 0, R8, 0);
    b.add(oct, stone, 0, 5.85, 0, 6.6, 2, 6.6, 0, R8, 0); b.add(oct, dark, 0, 7.05, 0, 4.7, .45, 4.7, 0, R8, 0);
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + R8; b.add(G.bevel, shade, Math.sin(a) * 12.4, 2.6, Math.cos(a) * 12.4, 2.4, 1.4, 2, 0, a, 0); }   // corner bosses
    // four cradle arms reaching for the hovering crystal (gold-capped sandstone ribs)
    const seg = (p0, p1, w, mat) => { tmpV.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]); const len = tmpV.length(); tmpQ.setFromUnitVectors(up, tmpV.normalize()); tmpE.setFromQuaternion(tmpQ);
      b.add(G.bevel, mat, (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2, w, len + w * .4, w, tmpE.x, tmpE.y, tmpE.z); };
    for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + Math.PI / 4, P = (r, y) => [Math.sin(a) * r, y, Math.cos(a) * r];
      seg(P(5, 6.5), P(10.5, 20), 2.8, stone); seg(P(10.5, 20), P(11.5, 34), 2.4, stone); seg(P(11.5, 34), P(8.5, 45), 2, gold);
      b.add(G.oct, gold, ...P(8.5, 46.6), 1.7, 2.4, 1.7); }
    // obelisk pylons east / west: plinth, gold rim, tapered square shaft, gold bands, pyramidion
    for (const s of [-1, 1]) { const x = s * PYLON_X;
      b.add(G.bevel, shade, x, 2.5, 0, 14, 5, 14); b.add(G.bevel, gold, x, 5.3, 0, 14.5, .6, 14.5);
      b.add(G.bevel, stone, x, 6.8, 0, 11, 2.4, 11); b.add(G.bevel, shade, x, 8.6, 0, 9, 1.4, 9);
      b.add(taper, stone, x, 9.3 + (PYLON_H - 9.3) / 2, 0, 6.4, PYLON_H - 9.3, 6.4, 0, Math.PI / 4, 0);
      for (const [y, w] of [[18, 5.75], [31, 4.9], [41, 4.25]]) b.add(taper, gold, x, y, 0, w, .9, w, 0, Math.PI / 4, 0);
      b.add(pyr, gold, x, PYLON_H + 2.2, 0, 4, 4.6, 4, 0, Math.PI / 4, 0); }
    b.flush();
  }

  function glyphs(root, runeMat) {                      // rune strips: one instanced draw call, colour driven by state
    const g = A.batch(root);
    for (const s of [-1, 1]) { const x = s * PYLON_X;
      for (let k = 0; k < 7; k++) { const y = 11.5 + k * 4.6, half = 3.2 - (y - 9.3) / (PYLON_H - 9.3) * 1.28;   // camera-facing (+z) face of the tapered shaft
        g.add(G.box, runeMat, x, y, half + .1, k % 2 ? 2.4 : .7, k % 2 ? .6 : 3.2, .2, 0, 0, 0, null, false); } }
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, r = 9.65 * Math.cos(Math.PI / 8) + .06;                     // glyph tiles on the middle tier
      g.add(G.box, runeMat, Math.sin(a) * r, 3.6, Math.cos(a) * r, 2.6, .5, .14, 0, a, 0, null, false); }
    g.flush();
  }

  function rosetteTexture() {
    return A.texture(512, 512, (g, w) => {
      const c = w / 2, R = c - 2, rng = A.rng(5107), ring = (r, fill, stroke, lw) => { g.beginPath(); g.arc(c, c, r, 0, TAU); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.lineWidth = lw; g.strokeStyle = stroke; g.stroke(); } };
      ring(R, '#3b3448', '#c99a4f', 7);                                        // mortar bed + outer gold rim
      // three courses of radial slabs with staggered joints: dusk basalt → warm sandstone → pale limestone
      for (const [r0, r1, n, off, base, jit] of [[R * .9, R * .975, 36, 0, [104, 94, 122], 18], [R * .64, R * .86, 28, .5, [196, 168, 130], 26], [R * .4, R * .6, 20, 0, [226, 208, 176], 18]]) {
        for (let i = 0; i < n; i++) { const a = (i + off) / n * TAU, j = (rng() - .5) * jit, gr = g.createRadialGradient(c, c, r0, c, c, r1);
          gr.addColorStop(0, `rgb(${base[0] + j | 0},${base[1] + j | 0},${base[2] + j | 0})`); gr.addColorStop(1, `rgb(${base[0] + j - 22 | 0},${base[1] + j - 22 | 0},${base[2] + j - 18 | 0})`);
          g.beginPath(); g.arc(c, c, r1, a + .014, a + TAU / n - .014); g.arc(c, c, r0, a + TAU / n - .014, a + .014, true); g.closePath(); g.fillStyle = gr; g.fill();
          g.strokeStyle = 'rgba(255,240,214,.22)'; g.lineWidth = 1.2; g.stroke(); } }
      // lapis inlay channel and gold rings between the courses, crystal socket ring at the heart
      ring(R * .875, null, '#2a7f9e', 7); ring(R * .875, null, '#7fe0ff', 1.6); ring(R * .62, null, '#d4a24f', 4); ring(R * .385, null, '#d4a24f', 4);
      ring(R * .36, '#4a3f58', null, 0); ring(R * .2, '#2f6f8c', '#e2b15a', 4);
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; g.save(); g.translate(c + Math.cos(a) * R * .755, c + Math.sin(a) * R * .755); g.rotate(a + Math.PI / 2);
        g.fillStyle = '#c9963f'; g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 0); g.lineTo(0, 9); g.lineTo(-6, 0); g.closePath(); g.fill(); g.strokeStyle = '#f6d48c'; g.lineWidth = 1.2; g.stroke(); g.restore(); }
      // wear: soft scuffs, a few hairline cracks
      for (let i = 0; i < 160; i++) { const a = rng() * TAU, r = rng() * R * .95; g.fillStyle = `rgba(110,88,70,${(.04 + rng() * .06).toFixed(3)})`; g.beginPath(); g.ellipse(c + Math.cos(a) * r, c + Math.sin(a) * r, 3 + rng() * 9, 2 + rng() * 5, rng() * 3, 0, TAU); g.fill(); }
      g.strokeStyle = 'rgba(80,62,52,.35)'; g.lineWidth = 1; for (let i = 0; i < 9; i++) { let x = c + (rng() - .5) * R * 1.4, y = c + (rng() - .5) * R * 1.4; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (rng() - .5) * 22; y += (rng() - .5) * 22; g.lineTo(x, y); } g.stroke(); }
    });
  }
  function sanctum(base) {
    const root = new T.Group(); root.name = 'Sanctum 5.1'; root.position.set(180, 0, 280); base.root.add(root);
    monument(root);
    // carved stone rosette replaces the flat dark seal painting (environment.js) in place: same mesh, same draw order, 0 extra draw calls
    let seal = null;
    base.root.traverse(m => { if (!seal && m.isMesh && m.geometry === G.plane && m.scale.x === 108 && Math.abs(m.position.y - .17) < 1e-3 && m.parent && m.parent.position.x === 180 && m.parent.position.z === 280) seal = m; });
    if (seal) { const old = seal.material.map; seal.material.map = rosetteTexture(); seal.material.needsUpdate = true; if (old) old.dispose(); stats.rosette = true; }
    const NEUTRAL = A.lin('#a9e6ff'), TEAM = [A.lin(A.C.team[0]), A.lin(A.C.team[1])];
    const runeMat = new T.MeshBasicMaterial({ color: NEUTRAL.clone(), toneMapped: false });
    glyphs(root, runeMat);
    // orbiting shards + the two pylon tip crystals: one InstancedMesh (8 instances)
    const shardMat = new T.MeshStandardMaterial({ color: 0xffffff, emissive: NEUTRAL.clone(), emissiveIntensity: .35, roughness: .12, metalness: .1, flatShading: true });
    const shards = new T.InstancedMesh(bipyramid(1, 1.7, 1.25, 5), shardMat, 8); shards.frustumCulled = false; shards.castShadow = false; root.add(shards);
    const sc = new T.Color(); for (let i = 0; i < 8; i++) shards.setColorAt(i, sc.copy(A.lin(i < 6 ? (i % 2 ? '#39d2cf' : '#5fbff0') : '#7fe0ff')));
    if (shards.instanceColor) shards.instanceColor.needsUpdate = true;
    // energy tethers pylon tip → crystal: one instanced cylinder pair with an upward-flowing gradient
    const flowTex = A.texture(8, 64, (g, w, h) => { const r = g.createLinearGradient(0, 0, 0, h); for (let k = 0; k <= 4; k++) { r.addColorStop(k / 4, 'rgba(255,255,255,.95)'); if (k < 4) r.addColorStop(k / 4 + .125, 'rgba(255,255,255,.12)'); } g.fillStyle = r; g.fillRect(0, 0, w, h); }, true);
    flowTex.repeat.set(1, 3);
    const tetherMat = new T.MeshBasicMaterial({ map: flowTex, color: NEUTRAL.clone(), transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false });
    const tethers = new T.InstancedMesh(new T.CylinderGeometry(.55, .9, 1, 6, 1, true), tetherMat, 2); tethers.frustumCulled = false; root.add(tethers);
    const o = new T.Object3D();
    [-1, 1].forEach((s, i) => { const a = new T.Vector3(s * PYLON_X, TIP_Y, 0), c = new T.Vector3(0, GEM_Y - 20, 0), d = c.clone().sub(a);
      o.position.copy(a).add(c).multiplyScalar(.5); o.quaternion.setFromUnitVectors(up, d.clone().normalize()); o.scale.set(1, d.length(), 1); o.updateMatrix(); tethers.setMatrixAt(i, o.matrix); });
    tethers.instanceMatrix.needsUpdate = true;
    // soft light column from the socket towards the crystal
    const colTex = A.texture(16, 64, (g, w, h) => { const r = g.createLinearGradient(0, h, 0, 0); r.addColorStop(0, 'rgba(255,255,255,.9)'); r.addColorStop(.6, 'rgba(255,255,255,.25)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); });
    const colMat = new T.MeshBasicMaterial({ map: colTex, color: NEUTRAL.clone(), transparent: true, opacity: .1, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, side: T.DoubleSide });
    const column = A.mesh(root, new T.CylinderGeometry(3.2, 4.6, 70, 10, 1, true), colMat, 0, 7.2 + 35, 0, 1, 1, 1, 0, 0, 0, false);

    const tint = NEUTRAL.clone(), want = new T.Color();
    let lastT = 0, owner = -9, flash = 0, ang = 0;
    stats.ready = true; stats.drawCalls = 6;
    return { root: base.root, update(t, state) {
      base.update(t, state);
      const dt = Math.min(.05, Math.max(0, t - lastT)); lastT = t;
      const sh = state && state.shrine, own = sh ? sh.owner : -1, cand = sh ? sh.candidate : -1, charge = sh ? Math.min(1, sh.charge / 1.5) : 0;
      if (own !== owner) { if (own >= 0 && owner !== -9) { flash = 1; stats.captures++; } owner = own; }   // climax on capture
      flash = Math.max(0, flash - dt / 1.1);                                                             // cooling aftermath
      if (own >= 0) want.copy(TEAM[own]); else if (cand >= 0) want.copy(NEUTRAL).lerp(TEAM[cand], .25 + .55 * charge); else want.copy(NEUTRAL);
      tint.lerp(want, Math.min(1, dt * 4));
      const antic = own >= 0 ? 1 : cand >= 0 ? charge : 0;                                                 // anticipation ramp while charging
      runeMat.color.copy(tint).multiplyScalar(.55 + .45 * antic + 1.3 * flash);
      shardMat.emissive.copy(tint); shardMat.emissiveIntensity = .3 + .35 * antic + 1.1 * flash;
      tetherMat.color.copy(tint); tetherMat.opacity = own >= 0 ? .62 + .3 * flash : cand >= 0 ? .3 * charge : 0;
      colMat.color.copy(tint); colMat.opacity = .07 + .12 * antic + .3 * flash;
      if (!motion.matches) { ang += dt * (.24 + 1.8 * flash); flowTex.offset.y -= dt * (.35 + .6 * antic); }
      const gy = GEM_Y + (motion.matches ? 0 : Math.sin(t * 1.25) * 3);                                  // same bob as the shrine crystal
      for (let i = 0; i < 6; i++) { const a = ang + i / 6 * TAU, r = 30 + Math.sin(t * .7 + i) * 2;
        o.position.set(Math.sin(a) * r, gy - 4 + Math.sin(a + i) * 7, Math.cos(a) * r * .8); o.rotation.set(.25 * Math.sin(a), a * 1.7 + i, .2);
        o.scale.set(4.2, 5.6, 4.2); o.updateMatrix(); shards.setMatrixAt(i, o.matrix); }
      for (let i = 0; i < 2; i++) { o.position.set((i ? 1 : -1) * PYLON_X, TIP_Y + (motion.matches ? 0 : Math.sin(t * 1.6 + i * 2) * 1.2), 0); o.rotation.set(0, t * .8 + i, 0);
        o.scale.set(3.6, 5, 3.6); o.updateMatrix(); shards.setMatrixAt(6 + i, o.matrix); }
      shards.instanceMatrix.needsUpdate = true;
    } };
  }
  ArenaEnvironment3D.build = function (scene) {
    const base = original.call(this, scene);
    try { return sanctum(base); } catch (e) { console.warn('Sanctum 5.1 fallback:', e); return base; }
  };
})();
