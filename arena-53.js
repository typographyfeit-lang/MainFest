'use strict';
/* Block Arena 5.3 — "Ancient Sanctum" arena art pass (visual layer; rules, paths and hit areas untouched).
   Art direction: premium fantasy, realistic-stylized. Cut sandstone flagstones with bevels, wear, cracks and moss
   in the joints; carved runes on the plazas; snow meadow with moss, rocks and crystal light; ruined columns and
   glowing crystal clusters around the perimeter; drifting motes of magical energy.
   Ground: the Premium 5.0 terrain mesh gets a new, richer texture in place (0 extra draw calls).
   Props: merged / instanced (≈4 draw calls), motes: one Points draw call. ?arena=0 disables the layer. */
(() => {
  const params = new URLSearchParams(location.search);
  if (params.get('arena') === '0' || typeof ArenaEnvironment3D === 'undefined' || !ArenaEnvironment3D || typeof ArenaArt3D === 'undefined' || typeof THREE === 'undefined') return;
  const T = THREE, A = ArenaArt3D, G = A.G, TAU = Math.PI * 2, original = ArenaEnvironment3D.build;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const stats = { ready: false, ground: false, props: 0, motes: 0 };
  window.CDArena53 = { stats: () => ({ ...stats }) };

  // Same path layout as premium-50.js (same seed → identical outlines), so the art follows the existing paths.
  const SIDE_TOWERS = [[53, 169], [307, 169], [53, 391], [307, 391]];
  function pathShapes(rng) {
    const shapes = [], jit = (a) => (rng() - .5) * a, poly = (pts) => shapes.push(pts);
    const rect = (x0, z0, x1, z1, amp = 3.2, step = 7) => { const p = [];
      for (let x = x0; x < x1; x += step) p.push([x, z0 + jit(amp)]); for (let z = z0; z < z1; z += step) p.push([x1 + jit(amp), z]);
      for (let x = x1; x > x0; x -= step) p.push([x, z1 + jit(amp)]); for (let z = z1; z > z0; z -= step) p.push([x0 + jit(amp), z]); poly(p); };
    const circle = (cx, cz, r, amp = 3.4) => { const p = [], n = Math.round(r * .9); for (let i = 0; i < n; i++) { const a = i / n * TAU, k = r + jit(amp); p.push([cx + Math.cos(a) * k, cz + Math.sin(a) * k]); } poly(p); };
    const band = (x0, z0, x1, z1, w, amp = 3) => { const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz), nx = -dz / L * w / 2, nz = dx / L * w / 2, n = Math.max(2, Math.round(L / 7)), a = [], b = [];
      for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + dx * t, z = z0 + dz * t; a.push([x + nx + jit(amp), z + nz + jit(amp)]); b.push([x - nx + jit(amp), z - nz + jit(amp)]); } poly(a.concat(b.reverse())); };
    rect(62, 132, 118, 428); rect(242, 132, 298, 428);
    for (const [x, z] of SIDE_TOWERS) circle(x, z, 37);
    rect(128, -12, 232, 112, 3.6); rect(128, 448, 232, 572, 3.6);
    band(134, 96, 78, 150, 34); band(226, 96, 282, 150, 34);
    band(134, 464, 78, 410, 34); band(226, 464, 282, 410, 34);
    circle(180, 280, 68, 2.6);
    band(180, 112, 180, 214, 30); band(180, 346, 180, 448, 30);
    return shapes;
  }
  const CLUSTERS = [[130, 126], [232, 124], [130, 436], [232, 438], [32, 246], [328, 246], [32, 316], [330, 316]];
  const SHRINES = [[26, 44, 30], [334, 44, 26], [26, 516, 28], [334, 516, 32]];          // corner ruins: x, z, column height
  const PILLARS = [[16, 222, 24], [344, 222, 21], [16, 338, 22], [344, 338, 25]];        // edge pillars by the rift
  const RUNE_SLABS = [[90, 206], [270, 206], [90, 354], [270, 354]];                           // carved rune circles on the plazas

  /* ---------------- ground: snow meadow + hand-cut flagstones ---------------- */
  function groundTexture() {
    const S = 2.2, W = Math.round(360 * S), H = Math.round(560 * S);
    return A.texture(W, H, (g) => {
      const rng = A.rng(5301), r = () => rng(), X = (v) => v * S;
      // snow: cool base, soft drifts, wind ripples
      const base = g.createLinearGradient(0, 0, 0, H); base.addColorStop(0, '#c3cddc'); base.addColorStop(.5, '#d2d9e5'); base.addColorStop(1, '#c0cad9');
      g.fillStyle = base; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 900; i++) { const x = r() * W, y = r() * H, k = 6 + r() * 36;
        g.fillStyle = r() < .55 ? `rgba(146,164,198,${(.04 + r() * .06).toFixed(3)})` : `rgba(255,255,255,${(.08 + r() * .1).toFixed(3)})`;
        g.beginPath(); g.ellipse(x, y, k * 1.6, k, -.18, 0, TAU); g.fill(); }
      g.lineCap = 'round';
      for (let i = 0; i < 360; i++) { const x = r() * W, y = r() * H, l = 18 + r() * 56; g.strokeStyle = `rgba(150,168,200,${(.1 + r() * .12).toFixed(3)})`; g.lineWidth = 1 + r() * 1.3;
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 4 - r() * 5, x + l, y + (r() - .5) * 6); g.stroke(); }
      // half-buried rocks with snow caps, moss and dry grass poking through
      for (let i = 0; i < 260; i++) { const x = r() * W, y = r() * H, k = 1.6 + r() * 3.4;
        g.fillStyle = 'rgba(84,80,94,.55)'; g.beginPath(); g.ellipse(x, y, X(k) * .9, X(k) * .6, r() * 3, 0, TAU); g.fill();
        g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.ellipse(x - X(k) * .15, y - X(k) * .22, X(k) * .7, X(k) * .32, r() * .6, 0, TAU); g.fill(); }
      for (let i = 0; i < 520; i++) { const x = r() * W, y = r() * H;
        g.strokeStyle = r() < .5 ? 'rgba(62,88,54,.6)' : 'rgba(104,110,70,.5)'; g.lineWidth = 1.2;
        for (let k = 0; k < 4; k++) { const a = -Math.PI / 2 + (r() - .5) * 1.3, l = 3 + r() * 5; g.beginPath(); g.moveTo(x + k * 1.6, y); g.lineTo(x + k * 1.6 + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); } }
      // baked contact shadows under the shrubs and soft crystal light under the perimeter crystals (0 draw calls)
      const blob = (x, z, rad, c0) => { const gr = g.createRadialGradient(X(x), X(z), 0, X(x), X(z), X(rad)); gr.addColorStop(0, c0); gr.addColorStop(1, c0.replace(/[\d.]+\)$/, '0)')); g.fillStyle = gr; g.fillRect(X(x - rad), X(z - rad), X(rad * 2), X(rad * 2)); };
      for (const [x, z] of CLUSTERS) blob(x, z, 15, 'rgba(58,66,98,.42)');
      for (const [x, z] of SHRINES) { blob(x + 4, z + 6, 24, 'rgba(52,58,92,.38)'); blob(x + 9, z + 2, 22, 'rgba(80,214,255,.34)'); }
      for (const [x, z] of PILLARS) { blob(x, z + 4, 14, 'rgba(52,58,92,.36)'); blob(x, z, 16, 'rgba(80,214,255,.24)'); }

      const shapes = pathShapes(A.rng(5003)), trace = (pts) => { g.beginPath(); pts.forEach(([x, z], i) => i ? g.lineTo(X(x), X(z)) : g.moveTo(X(x), X(z))); g.closePath(); };
      g.globalCompositeOperation = 'destination-out'; for (const p of shapes) { trace(p); g.fill(); } g.globalCompositeOperation = 'source-over';
      // mortar bed
      for (const p of shapes) { trace(p); g.fillStyle = '#6b5446'; g.fill(); }
      g.save(); g.beginPath(); for (const p of shapes) p.forEach(([x, z], i) => i ? g.lineTo(X(x), X(z)) : g.moveTo(X(x), X(z))); g.clip();
      // ashlar flagstones: rows of cut slabs with uneven widths, bevel light/shade, wear, cracks, chipped corners, moss in joints
      const fr = A.rng(5311), f = () => fr();
      for (let row = 0, z = -16; z < 580; row++) {
        const hz = 9 + f() * 3.5; let x = -16 - f() * 10;
        while (x < 380) {
          const w = 11 + f() * 11, gap = .9;
          const x0 = x + gap / 2, x1 = x + w - gap / 2, z0 = z + gap / 2, z1 = z + hz - gap / 2, j = () => (f() - .5) * 1.1;
          const pts = [[x0 + j(), z0 + j()], [x1 + j(), z0 + j()], [x1 + j(), z1 + j()], [x0 + j(), z1 + j()]];
          const chip = f() < .3 ? (f() * 4 | 0) : -1, ch = 1.2 + f() * 1.6;
          g.beginPath();
          pts.forEach(([px, pz], i) => {
            if (i === chip) { const pv = pts[(i + 3) % 4], nx = pts[(i + 1) % 4], a = ch / Math.hypot(pv[0] - px, pv[1] - pz), b = ch / Math.hypot(nx[0] - px, nx[1] - pz);
              g.lineTo(X(px + (pv[0] - px) * a), X(pz + (pv[1] - pz) * a)); g.lineTo(X(px + (nx[0] - px) * b), X(pz + (nx[1] - pz) * b)); }
            else g.lineTo(X(px), X(pz)); });
          g.closePath();
          const warm = f(), lum = 150 + f() * 38 | 0, rr = lum + 38 + warm * 16 | 0, gg = lum + 8 | 0, bb = lum - 38 - warm * 20 | 0;
          const gr = g.createLinearGradient(X(x0), X(z0), X(x1), X(z1)); gr.addColorStop(0, `rgb(${rr + 10},${gg + 10},${bb + 8})`); gr.addColorStop(1, `rgb(${rr - 16},${gg - 18},${bb - 16})`);
          g.fillStyle = gr; g.fill();
          g.save(); g.clip();
          // bevel: lit top/left lip, shaded bottom/right lip
          g.lineWidth = X(.75); g.strokeStyle = 'rgba(255,246,222,.55)'; g.beginPath(); g.moveTo(X(x0), X(z1)); g.lineTo(X(x0), X(z0)); g.lineTo(X(x1), X(z0)); g.stroke();
          g.strokeStyle = 'rgba(70,46,36,.42)'; g.beginPath(); g.moveTo(X(x1), X(z0)); g.lineTo(X(x1), X(z1)); g.lineTo(X(x0), X(z1)); g.stroke();
          // uneven wear: dark stains, pale scuffs, fine pitting
          for (let k = 0, n = 2 + f() * 3 | 0; k < n; k++) { const sx = x0 + f() * (x1 - x0), sz = z0 + f() * (z1 - z0);
            g.fillStyle = f() < .5 ? `rgba(96,70,58,${(.06 + f() * .1).toFixed(3)})` : `rgba(255,244,222,${(.08 + f() * .12).toFixed(3)})`;
            g.beginPath(); g.ellipse(X(sx), X(sz), X(1.2 + f() * 3.4), X(.8 + f() * 2), f() * 3, 0, TAU); g.fill(); }
          g.fillStyle = 'rgba(80,58,48,.28)'; for (let k = 0; k < 6; k++) g.fillRect(X(x0 + f() * (x1 - x0)), X(z0 + f() * (z1 - z0)), 1.4, 1.4);
          // hairline crack with a lit edge
          if (f() < .32) { let cx = f() < .5 ? x0 : x0 + f() * (x1 - x0), cz = cx === x0 ? z0 + f() * (z1 - z0) : z0, ax = (x1 - x0) * (.25 + f() * .3), az = (z1 - z0) * (.3 + f() * .4);
            g.lineWidth = 1.2; g.strokeStyle = 'rgba(58,38,32,.62)'; g.beginPath(); g.moveTo(X(cx), X(cz));
            const path = []; for (let s = 0; s < 4; s++) { cx += ax / 4 + (f() - .5) * 1.6; cz += az / 4 + (f() - .5) * 1.6; path.push([cx, cz]); g.lineTo(X(cx), X(cz)); } g.stroke();
            g.lineWidth = .8; g.strokeStyle = 'rgba(255,240,214,.35)'; g.beginPath(); path.forEach(([px, pz], i) => i ? g.lineTo(X(px) + 1.2, X(pz) + 1.2) : g.moveTo(X(px) + 1.2, X(pz) + 1.2)); g.stroke(); }
          g.restore();
          // moss creeping out of the joints
          if (f() < .2) { const mz = f() < .5 ? z1 : z0, n = 5 + f() * 7 | 0; for (let k = 0; k < n; k++) {
            g.fillStyle = f() < .6 ? 'rgba(78,110,58,.75)' : 'rgba(120,142,72,.7)'; g.beginPath(); g.arc(X(x0 + f() * (x1 - x0)), X(mz + (f() - .5) * 1.4), X(.45 + f() * .8), 0, TAU); g.fill(); } }
          x += w;
        }
        z += hz;
      }
      // carved rune circles on the fortress forecourts and tower plazas (engraved, faint gold inlay)
      const glyph = (cx, cz, a, s) => { g.save(); g.translate(X(cx), X(cz)); g.rotate(a); const L = X(s);
        g.beginPath(); const kind = (cx * 7 + cz * 3 + a * 5) % 4 | 0;
        if (kind === 0) { g.moveTo(0, -L); g.lineTo(0, L); g.moveTo(0, -L * .3); g.lineTo(L * .6, -L * .8); g.moveTo(0, L * .1); g.lineTo(-L * .6, -L * .4); }
        else if (kind === 1) { g.moveTo(-L * .6, L); g.lineTo(0, -L); g.lineTo(L * .6, L); g.moveTo(-L * .35, L * .2); g.lineTo(L * .35, L * .2); }
        else if (kind === 2) { g.moveTo(0, -L); g.lineTo(0, L); g.moveTo(-L * .6, -L * .5); g.lineTo(L * .6, L * .5); g.moveTo(L * .6, -L * .5); g.lineTo(-L * .6, L * .5); }
        else { g.moveTo(-L * .5, -L); g.lineTo(L * .5, -L * .2); g.lineTo(-L * .5, L * .4); g.lineTo(L * .5, L); }
        g.strokeStyle = 'rgba(60,40,36,.7)'; g.lineWidth = X(1.1); g.stroke(); g.strokeStyle = 'rgba(232,186,96,.75)'; g.lineWidth = X(.4); g.stroke(); g.restore(); };
      for (const [cx, cz] of RUNE_SLABS) { const R = 17;
        g.lineWidth = X(1.6); g.strokeStyle = 'rgba(60,40,36,.55)'; g.beginPath(); g.arc(X(cx), X(cz), X(R), 0, TAU); g.stroke(); g.beginPath(); g.arc(X(cx), X(cz), X(R - 7), 0, TAU); g.stroke();
        g.lineWidth = X(.5); g.strokeStyle = 'rgba(232,186,96,.6)'; g.beginPath(); g.arc(X(cx), X(cz), X(R - .6), 0, TAU); g.stroke();
        for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; glyph(cx + Math.cos(a) * (R - 3.5), cz + Math.sin(a) * (R - 3.5), a + Math.PI / 2, 2.2); } }
      // traffic wear down the middle of the lanes
      for (const [x, z0, z1] of [[90, 140, 420], [270, 140, 420], [180, 118, 210], [180, 350, 442]]) { const gr = g.createLinearGradient(X(x - 14), 0, X(x + 14), 0);
        gr.addColorStop(0, 'rgba(255,240,214,0)'); gr.addColorStop(.5, 'rgba(255,240,214,.14)'); gr.addColorStop(1, 'rgba(255,240,214,0)'); g.fillStyle = gr; g.fillRect(X(x - 14), X(z0), X(28), X(z1 - z0)); }
      g.restore();
      // rims: damp dark edge, mossy verge, bluish snow bank in shade with a compacted lip
      for (const p of shapes) { trace(p); g.strokeStyle = 'rgba(46,32,40,.34)'; g.lineWidth = 9; g.stroke(); }
      g.globalCompositeOperation = 'source-atop';
      for (const p of shapes) { trace(p); g.strokeStyle = 'rgba(128,148,186,.44)'; g.lineWidth = 17; g.stroke(); trace(p); g.strokeStyle = 'rgba(255,255,255,.34)'; g.lineWidth = 2.4; g.stroke(); }
      g.globalCompositeOperation = 'source-over';
      const mr = A.rng(5331);
      for (const p of shapes) for (let i = 0; i < p.length; i += 2) if (mr() < .28) { const [x, z] = p[i];
        for (let k = 0; k < 4; k++) { g.fillStyle = mr() < .6 ? 'rgba(74,104,56,.7)' : 'rgba(118,138,70,.62)'; g.beginPath(); g.arc(X(x + (mr() - .5) * 4), X(z + (mr() - .5) * 4), X(.6 + mr() * 1.1), 0, TAU); g.fill(); } }
    });
  }

  /* ---------------- perimeter architecture ---------------- */
  function bipyramid(n) {
    const p = [];
    for (let i = 0; i < n; i++) { const a0 = i / n * TAU, a1 = (i + 1) / n * TAU, q0 = [Math.sin(a0) * .5, 0, Math.cos(a0) * .5], q1 = [Math.sin(a1) * .5, 0, Math.cos(a1) * .5];
      p.push(...q0, ...q1, 0, .7, 0, ...q1, ...q0, 0, -.3, 0); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g;
  }
  function props(root, crystalSites) {
    const b = A.modelBatch(root, 'arena53:ruins'), rng = A.rng(5351);
    const stone = A.material('#cdb995'), dark = A.material('#8f7f6c'), gold = A.material('#d8a650', 'gold'), moss = A.material('#5d7d44', 'cloth'), snow = A.material('#f4f7fc', 'cloth');
    const crystalMat = new T.MeshStandardMaterial({ color: A.lin('#9fe8ff'), emissive: A.lin('#2fc4f2'), emissiveIntensity: 1.05, roughness: .18, metalness: .05, flatShading: true });
    const crystals = A.batch(root), cg = bipyramid(6);
    const cluster = (x, y, z, size) => { crystalSites.push([x, y, z, size]);
      for (let k = 0; k < 5; k++) { const a = k / 5 * TAU + rng(), d = k ? size * (.35 + rng() * .25) : 0, h = size * (k ? .9 + rng() * .5 : 2), w = size * (k ? .45 : .7);
        crystals.add(cg, crystalMat, x + Math.sin(a) * d, y, z + Math.cos(a) * d, w, h, w, k ? Math.cos(a) * .45 : 0, a, k ? -Math.sin(a) * .45 : 0, null, false); } };
    const column = (x, z, h, ruin) => {
      b.add(G.bevel, dark, x, 1.6, z, 19, 3.2, 19, 0, rng() * .2, 0); b.add(G.bevel, stone, x, 4.2, z, 15, 2, 15, 0, rng() * .2, 0);
      b.add(G.cyl, stone, x, 5.2 + h / 2, z, 5.4, h, 5.4);
      for (const y of [6.4, 5.2 + h * .55]) b.add(G.cyl, gold, x, y, z, 5.9, 1.1, 5.9);
      if (ruin) { b.add(G.oct, stone, x, 5.2 + h + .6, z, 4.3, 2.4, 4.3, rng() * .4, rng() * 3, rng() * .4);                  // broken top
        b.add(G.cyl, stone, x + 10, 3.6, z + 6, 3.8, 9, 3.8, Math.PI / 2, 0, rng() * .5 + .3); }                                  // fallen drum
      else { b.add(G.bevel, stone, x, 5.2 + h + 1.2, z, 9.5, 2.4, 9.5); b.add(G.bevel, gold, x, 5.2 + h + 2.8, z, 7, .8, 7); }    // capital
      b.add(G.leaf, moss, x - 3, 5.4, z + 4, 4.2, 1.1, 3, 0, rng(), 0); b.add(G.leaf, moss, x + 4.6, 3.2, z - 3, 3, 1, 2.6, 0, rng(), 0);
      b.add(G.leaf, snow, x, ruin ? 5.2 + h + 1.6 : 5.2 + h + 3.4, z, ruin ? 3.6 : 4.4, 1.1, ruin ? 3.6 : 4.4);
      b.add(G.leaf, snow, x + 5, 3.4, z + 5, 3.2, .9, 2.6, 0, rng(), 0);
    };
    for (const [x, z, h] of SHRINES) { column(x, z, h, true); cluster(x + (x < 180 ? 11 : -11), 3.2, z + 3, 8.5); stats.props++; }
    for (const [x, z, h] of PILLARS) { column(x, z, h, false); cluster(x, 5.2 + h + 3.6, z, 4.6); stats.props++; }
    b.flush(); crystals.flush();
  }

  /* ---------------- motes of magical energy ---------------- */
  function motes(root, sites) {
    const N = motion.matches ? 36 : 84, pos = new Float32Array(N * 3), seed = new Float32Array(N * 4), rng = A.rng(5371);
    const all = [...sites, [180, 40, 280, 22], [180, 40, 280, 22]];
    for (let i = 0; i < N; i++) { const s = all[i % all.length]; seed[i * 4] = s[0]; seed[i * 4 + 1] = s[2]; seed[i * 4 + 2] = rng(); seed[i * 4 + 3] = s[3] * (2.2 + rng() * 2); }
    const geo = new T.BufferGeometry(); const attr = new T.BufferAttribute(pos, 3); attr.setUsage(T.DynamicDrawUsage); geo.setAttribute('position', attr);
    const mat = new T.PointsMaterial({ map: A.glowTex, color: A.lin('#a8f2ff'), size: 15, sizeAttenuation: true, transparent: true, opacity: .85, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false });
    const pts = new T.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 4; root.add(pts); stats.motes = N;
    return (t) => {
      for (let i = 0; i < N; i++) { const j = i * 3, ph = seed[i * 4 + 2], sp = seed[i * 4 + 3], c = ((t * .09 + ph) % 1);
        const a = ph * 40 + t * (.3 + ph * .4);
        pos[j] = seed[i * 4] + Math.sin(a) * sp; pos[j + 1] = 4 + c * 46; pos[j + 2] = seed[i * 4 + 1] + Math.cos(a) * sp * .8; }
      mat.opacity = .85; attr.needsUpdate = true;
    };
  }

  function arena(base) {
    const root = new T.Group(); root.name = 'Arena 5.3'; base.root.add(root);
    let terrain = null;
    base.root.traverse(m => { if (!terrain && m.isMesh && m.renderOrder === -1 && m.scale.x === 360 && m.scale.y === 560 && m.material && m.material.map) terrain = m; });
    if (terrain) { const old = terrain.material.map; terrain.material.map = groundTexture(); terrain.material.needsUpdate = true; if (old) old.dispose(); stats.ground = true; }
    const sites = []; props(root, sites);
    const tick = motes(root, sites);
    tick(0);
    stats.ready = true;
    return { root: base.root, update(t, state) { base.update(t, state); if (!motion.matches) tick(t); } };
  }
  ArenaEnvironment3D.build = function (scene) {
    const base = original.call(this, scene);
    try { return arena(base); } catch (e) { console.warn('Arena 5.3 fallback:', e); return base; }
  };
})();
