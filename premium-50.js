'use strict';
/* Block Arena 5.0 — premium art pass (visual layer only; mechanics, towers, units and camera untouched).
   1. Terrain: a snow meadow with cleared stone paths (lanes → bridges, tower plazas, shrine plaza, fortress
      approaches). Ragged snowy edges, bluish banks, damp stone rims, wind ripples, grass tufts. 1 draw call.
   2. Vegetation: snowy low-poly shrub clusters at the field edges, fir/lantern corners and rift banks.
      2 instanced draw calls, static shadows.
   3. Light grade: warmer key, cooler fill, bluish shadow side (re-applied after each world/day palette change),
      plus a CSS vignette over the canvas (no GPU post pass).
   ?premium=0 turns the layer off. */
(() => {
  const params = new URLSearchParams(location.search);
  if (params.get('premium') === '0' || typeof ArenaEnvironment3D === 'undefined' || !ArenaEnvironment3D || typeof ArenaArt3D === 'undefined' || !ArenaArt3D || typeof THREE === 'undefined') return;
  const T = THREE, A = ArenaArt3D, G = A.G, TAU = Math.PI * 2, original = ArenaEnvironment3D.build;
  const stats = { ready: false, shrubs: 0, graded: 0 };
  window.CDPremium50 = { stats: () => ({ ...stats }) };

  /* ---------- 1. terrain: snow meadow + cleared stone paths ---------- */
  const SIDE_TOWERS = [[53, 169], [307, 169], [53, 391], [307, 391]];
  function pathShapes(rng) {
    const shapes = [];
    const jit = (a) => (rng() - .5) * a;
    const poly = (pts) => shapes.push(pts);
    const rect = (x0, z0, x1, z1, amp = 3.2, step = 7) => { const p = [];
      for (let x = x0; x < x1; x += step) p.push([x, z0 + jit(amp)]); for (let z = z0; z < z1; z += step) p.push([x1 + jit(amp), z]);
      for (let x = x1; x > x0; x -= step) p.push([x, z1 + jit(amp)]); for (let z = z1; z > z0; z -= step) p.push([x0 + jit(amp), z]); poly(p); };
    const circle = (cx, cz, r, amp = 3.4) => { const p = [], n = Math.round(r * .9); for (let i = 0; i < n; i++) { const a = i / n * TAU, k = r + jit(amp); p.push([cx + Math.cos(a) * k, cz + Math.sin(a) * k]); } poly(p); };
    const band = (x0, z0, x1, z1, w, amp = 3) => { const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz), nx = -dz / L * w / 2, nz = dx / L * w / 2, n = Math.max(2, Math.round(L / 7)), a = [], b = [];
      for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + dx * t, z = z0 + dz * t; a.push([x + nx + jit(amp), z + nz + jit(amp)]); b.push([x - nx + jit(amp), z - nz + jit(amp)]); } poly(a.concat(b.reverse())); };
    rect(62, 132, 118, 428); rect(242, 132, 298, 428);                                  // lanes to the bridges
    for (const [x, z] of SIDE_TOWERS) circle(x, z, 37);                                 // side-tower plazas
    rect(128, -12, 232, 112, 3.6); rect(128, 448, 232, 572, 3.6);                       // fortress forecourts
    band(134, 96, 78, 150, 34); band(226, 96, 282, 150, 34);                            // forecourt → enemy towers
    band(134, 464, 78, 410, 34); band(226, 464, 282, 410, 34);                          // forecourt → own towers
    circle(180, 280, 68, 2.6);                                                          // shrine plaza
    band(180, 112, 180, 214, 30); band(180, 346, 180, 448, 30);                         // processional path to the shrine
    return shapes;
  }
  function terrainTexture() {
    const S = 2, W = 360 * S, H = 560 * S;
    return A.texture(W, H, (g) => {
      const rng = A.rng(5001);
      const base = g.createLinearGradient(0, 0, 0, H); base.addColorStop(0, '#c4cedd'); base.addColorStop(.5, '#d0d8e4'); base.addColorStop(1, '#c1cbda');
      g.fillStyle = base; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 1100; i++) { const x = rng() * W, y = rng() * H, r = 6 + rng() * 38;           // soft hollows and crests
        g.fillStyle = rng() < .55 ? `rgba(150,168,198,${(.04 + rng() * .06).toFixed(3)})` : `rgba(255,255,255,${(.08 + rng() * .1).toFixed(3)})`;
        g.beginPath(); g.ellipse(x, y, r * 1.6, r, -.18, 0, TAU); g.fill(); }
      g.lineCap = 'round';
      for (let i = 0; i < 420; i++) { const x = rng() * W, y = rng() * H, l = 18 + rng() * 60;            // wind ripples
        g.strokeStyle = `rgba(150,168,200,${(.12 + rng() * .14).toFixed(3)})`; g.lineWidth = 1 + rng() * 1.4;
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 4 - rng() * 5, x + l, y + jit2(rng)); g.stroke(); }
      for (let i = 0; i < 520; i++) { const x = rng() * W, y = rng() * H;                                  // grass tufts and pebbles poking through
        if (rng() < .7) { g.strokeStyle = rng() < .5 ? 'rgba(64,86,58,.62)' : 'rgba(92,104,70,.55)'; g.lineWidth = 1.2;
          for (let k = 0; k < 4; k++) { const a = -Math.PI / 2 + (rng() - .5) * 1.3, l = 3 + rng() * 5; g.beginPath(); g.moveTo(x + k * 1.6, y); g.lineTo(x + k * 1.6 + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); } }
        else { g.fillStyle = 'rgba(110,104,118,.6)'; g.beginPath(); g.ellipse(x, y, 2 + rng() * 2.5, 1.4 + rng() * 1.6, rng() * 3, 0, TAU); g.fill(); } }
      for (const [cx, cz] of CLUSTERS) { const gr = g.createRadialGradient(cx * S, cz * S, 0, cx * S, cz * S, 15 * S);   // baked contact shadows (0 draw calls)
        gr.addColorStop(0, 'rgba(58,66,98,.42)'); gr.addColorStop(1, 'rgba(58,66,98,0)'); g.fillStyle = gr; g.fillRect((cx - 15) * S, (cz - 15) * S, 30 * S, 30 * S); }
      const shapes = pathShapes(A.rng(5003)), trace = (pts) => { g.beginPath(); pts.forEach(([x, z], i) => i ? g.lineTo(x * S, z * S) : g.moveTo(x * S, z * S)); g.closePath(); };
      g.globalCompositeOperation = 'destination-out';                                                     // cut the cleared paths
      for (const p of shapes) { trace(p); g.fill(); }
      g.globalCompositeOperation = 'source-over';
      for (const p of shapes) { trace(p); g.fillStyle = 'rgba(170,108,60,.36)'; g.fill(); }                         // warm sandstone tone over the masonry
      // cobblestones inside the paths: staggered rows of uneven stones (clipped to the path union)
      g.save(); g.beginPath(); for (const p of shapes) { p.forEach(([x, z], i) => i ? g.lineTo(x * S, z * S) : g.moveTo(x * S, z * S)); g.closePath(); } g.clip();
      const crng = A.rng(5021);
      for (let row = 0, z = -14; z < 576; row++, z += 7.2) for (let x = -14 + (row % 2) * 4.6; x < 374; x += 8.4 + crng() * 2.6) {
        const w = 7 + crng() * 2.4, h = 6.2 + crng() * .9, sh = 150 + crng() * 50 | 0;
        g.fillStyle = `rgba(${sh + 40},${sh - 6},${sh - 52},${(.10 + crng() * .12).toFixed(3)})`; g.strokeStyle = 'rgba(70,44,34,.42)'; g.lineWidth = 1.3;
        g.beginPath(); g.roundRect ? g.roundRect(x * S, z * S, w * S, h * S, 3) : g.rect(x * S, z * S, w * S, h * S); g.fill(); g.stroke(); }
      g.restore();
      for (const p of shapes) { trace(p); g.strokeStyle = 'rgba(46,32,40,.3)'; g.lineWidth = 9; g.stroke(); }    // damp stone rim
      g.globalCompositeOperation = 'source-atop';
      for (const p of shapes) { trace(p); g.strokeStyle = 'rgba(128,148,186,.42)'; g.lineWidth = 16; g.stroke();  // bluish snow bank in shade
        trace(p); g.strokeStyle = 'rgba(255,255,255,.32)'; g.lineWidth = 2.4; g.stroke(); }                   // soft compacted lip
      g.globalCompositeOperation = 'source-over';
    });
  }
  const jit2 = (rng) => (rng() - .5) * 6;

  /* ---------- 2. vegetation: snowy shrub clusters (instanced) ---------- */
  const CLUSTERS = [[130, 126], [232, 124], [130, 436], [232, 438], [32, 246], [328, 246], [32, 316], [330, 316],
    [48, 40], [312, 40], [38, 520], [322, 520], [98, 110], [262, 112]];
  function shrubs(root) {
    const rng = A.rng(5011), geo = new T.IcosahedronGeometry(1, 0), list = [];
    for (const [cx, cz] of CLUSTERS) for (let i = 0; i < 3; i++) { const a = rng() * TAU, d = i ? 5 + rng() * 5 : 0, r = 5 + rng() * 3;
      list.push([cx + Math.cos(a) * d, cz + Math.sin(a) * d, r, rng() * TAU]); }
    const leaf = new T.MeshStandardMaterial({ color: 0xffffff, roughness: .88, flatShading: true });
    const snow = new T.MeshStandardMaterial({ color: A.lin('#eef2f8'), roughness: .95, flatShading: true });
    const bush = new T.InstancedMesh(geo, leaf, list.length), cap = new T.InstancedMesh(geo, snow, list.length), o = new T.Object3D(), c = new T.Color();
    list.forEach(([x, z, r, ry], i) => {
      o.position.set(x, r * .62, z); o.rotation.set(0, ry, 0); o.scale.set(r, r * .82, r); o.updateMatrix(); bush.setMatrixAt(i, o.matrix);
      bush.setColorAt(i, c.copy(A.lin(['#3f7a45', '#4c8a4c', '#336b3f'][i % 3])));
      o.position.set(x + .4, r * 1.18, z - .6); o.scale.set(r * .56, r * .28, r * .56); o.updateMatrix(); cap.setMatrixAt(i, o.matrix); });
    bush.instanceMatrix.needsUpdate = cap.instanceMatrix.needsUpdate = true; if (bush.instanceColor) bush.instanceColor.needsUpdate = true;
    for (const m of [bush, cap]) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; root.add(m); }
    stats.shrubs = list.length;
  }

  /* ---------- 3. light grade (re-applied whenever a theme/day palette resets the lights) ---------- */
  function grader(scene) {
    const warm = A.lin('#ffd9a8'), coolFill = A.lin('#9fb2ea'), skyCool = A.lin('#cdd6f2'), groundBlue = A.lin('#4d4f73');
    const set = { sun: NaN, fill: NaN, hemi: NaN };
    return () => {
      const dirs = scene.children.filter(o => o.isDirectionalLight), hemi = scene.children.find(o => o.isHemisphereLight);
      if (dirs[0] && dirs[0].intensity !== set.sun) { dirs[0].color.lerp(warm, .35); dirs[0].intensity *= 1.12; set.sun = dirs[0].intensity; stats.graded++; }
      if (dirs[1] && dirs[1].intensity !== set.fill) { dirs[1].color.lerp(coolFill, .5); dirs[1].intensity *= 1.15; set.fill = dirs[1].intensity; }
      if (hemi && hemi.intensity !== set.hemi) { hemi.color.lerp(skyCool, .4); hemi.groundColor.lerp(groundBlue, .55); hemi.intensity *= .76; set.hemi = hemi.intensity; }
    };
  }
  function vignette() {
    if (document.getElementById('premium-50-style')) return;
    const st = document.createElement('style'); st.id = 'premium-50-style';
    st.textContent = '#game::after{content:"";position:absolute;inset:0;pointer-events:none;z-index:1;background:radial-gradient(ellipse 78% 62% at 50% 46%,rgba(20,12,34,0) 58%,rgba(20,12,34,.26) 100%)}';
    document.head.appendChild(st);
  }

  function premium(base, scene) {
    const root = new T.Group(); root.name = 'Premium 5.0'; base.root.add(root);
    const terrain = A.mesh(root, G.plane, new T.MeshStandardMaterial({ map: terrainTexture(), color: 0xffffff, transparent: true, depthWrite: false, roughness: .96, polygonOffset: true, polygonOffsetFactor: -1 }), 180, .32, 280, 360, 560, 1, -Math.PI / 2, 0, 0, false);
    terrain.receiveShadow = true; terrain.renderOrder = -1;   // over the winter frost, under lava/bridges/units
    shrubs(root); vignette();
    const grade = grader(scene); stats.ready = true;
    return { root: base.root, update(t, state) { base.update(t, state); grade(); } };
  }
  ArenaEnvironment3D.build = function (scene) {
    const base = original.call(this, scene);
    try { return premium(base, scene); } catch (e) { console.warn('Premium 5.0 fallback:', e); return base; }
  };
})();
