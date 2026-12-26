'use strict';
/* Block Arena 5.5 — lighting & atmosphere (visual only).
   · Golden-hour grade: warm key, cool blue fill, sky/ground ambient re-coloured for soft bounce (warm sandstone
     from below, cool sky from above) and a touch less ambient so light and shadow separate. Only light COLOURS are
     graded (relative to whatever the scene/theme sets), intensities stay owned by the earlier layers.
   · Stronger contact shadows under units (same draw call, denser shadow texture).
   · Crystal light: pulsing ground light pools under the shrine crystal, pylons and perimeter crystals.
   · Magic light: one pooled PointLight + coloured ground pools, driven by CDLumen55.flash() from the VFX layer.
   · Crystals: iridescent facets, inner glow, energy bands climbing the shards (shader patch, no new meshes).
   · Atmosphere: three soft light shafts from the sun side, warm embers rising from the lava rift, sparkles
     around the shrine crystal, aerial-perspective haze at the far edge (CSS, no GPU pass).
   ≈3 extra draw calls, 1 point light, no per-frame allocation. ?lumen=0 disables the layer. */
(() => {
  const params = new URLSearchParams(location.search);
  if (params.get('lumen') === '0' || typeof ArenaEnvironment3D === 'undefined' || !ArenaEnvironment3D || typeof ArenaArt3D === 'undefined' || typeof THREE === 'undefined') return;
  const T = THREE, A = ArenaArt3D, G = A.G, TAU = Math.PI * 2, original = ArenaEnvironment3D.build;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const stats = { ready: false, crystals: 0, flashes: 0, pools: 0 };
  let api = null;
  window.CDLumen55 = { stats: () => ({ ...stats }), flash: (...a) => api && api.flash(...a), pool: (...a) => api && api.pool(...a) };

  // Per-instance colour for MeshBasic instanced quads (r128 does not feed instanceColor to MeshBasic fragments).
  function tinted(mat, mesh, n) {
    const a = new T.InstancedBufferAttribute(new Float32Array(n * 3), 3); a.setUsage(T.DynamicDrawUsage); mesh.geometry.setAttribute('aCol', a);
    mat.onBeforeCompile = s => { s.vertexShader = 'attribute vec3 aCol;\nvarying vec3 vCol;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vCol = aCol;');
      s.fragmentShader = 'varying vec3 vCol;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= vCol;'); };
    mat.customProgramCacheKey = () => 'lumen55-tint';
    return a;
  }

  /* ---------------- grade ---------------- */
  function grader(scene) {
    const lights = [], K = { sun: [1.06, .98, .88, 1.06], fill: [.86, .94, 1.14, .92], skyH: [.95, .98, 1.05, .84], groundH: [1.3, 1.06, .8, .84] };
    const entry = (light, key, prop = 'color') => ({ light, prop, k: K[key], mine: new T.Color(-1, -1, -1) });
    return () => {
      if (!lights.length) {
        const dirs = scene.children.filter(o => o.isDirectionalLight && !o.userData.lumen), hemi = scene.children.find(o => o.isHemisphereLight);
        if (dirs[0]) lights.push(entry(dirs[0], 'sun')); if (dirs[1]) lights.push(entry(dirs[1], 'fill'));
        if (hemi) { lights.push(entry(hemi, 'skyH')); lights.push(entry(hemi, 'groundH', 'groundColor')); }
      }
      for (const e of lights) { const c = e.light[e.prop];
        if (!c.equals(e.mine)) { c.setRGB(c.r * e.k[0] * e.k[3], c.g * e.k[1] * e.k[3], c.b * e.k[2] * e.k[3]); e.mine.copy(c); } }
    };
  }

  /* ---------------- contact shadows: denser, tighter texture on the unit blob batch ---------------- */
  function contactShadows(scene) {
    const tex = A.texture(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 2, 64, 64, 62);
      r.addColorStop(0, 'rgba(14,8,22,.95)'); r.addColorStop(.35, 'rgba(20,12,30,.72)'); r.addColorStop(.7, 'rgba(26,16,36,.25)'); r.addColorStop(1, 'rgba(26,16,36,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
    let done = false;
    return () => { if (done) return; scene.traverse(o => { if (!done && o.isInstancedMesh && o.material && o.material.map === A.shadowTex && o.count !== undefined && o.instanceMatrix.count >= 100) { o.material.map = tex; o.material.needsUpdate = true; done = true; } }); };
  }

  /* ---------------- crystals: iridescence, inner pulse, climbing energy bands ---------------- */
  const uTime = { value: 0 };
  function crystalPatch(root) {
    const seen = new Set();
    const patch = m => {
      if (!m || seen.has(m) || !m.isMeshStandardMaterial || m.onBeforeCompile.toString().length > 30 || !m.emissive || m.emissive.r + m.emissive.g + m.emissive.b < .05) return;
      seen.add(m); stats.crystals++;
      m.onBeforeCompile = s => {
        s.uniforms.uTime = uTime;
        s.vertexShader = 'varying float vCrY;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  { vec4 crW = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    crW = instanceMatrix * crW;
  #endif
    vCrY = ( modelMatrix * crW ).y; }`);
        s.fragmentShader = 'uniform float uTime;\nvarying float vCrY;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  { vec3 cV = normalize( vViewPosition + vec3( 1e-5 ) ); float cf = pow( max( 1.0 - abs( dot( normal, cV ) ), 0.0001 ), 2.2 );
    float h = fract( dot( normal, vec3( 0.37, 0.61, 0.23 ) ) * 1.7 + uTime * 0.05 );
    vec3 iri = clamp( abs( fract( h + vec3( 0.0, 0.333, 0.667 ) ) * 6.0 - 3.0 ) - 1.0, 0.0, 1.0 );
    float band = smoothstep( 0.0, 0.12, fract( vCrY * 0.035 - uTime * 0.45 ) ) * ( 1.0 - smoothstep( 0.12, 0.3, fract( vCrY * 0.035 - uTime * 0.45 ) ) );
    float pulse = 0.85 + 0.15 * sin( uTime * 2.1 + vCrY * 0.08 );
    totalEmissiveRadiance = totalEmissiveRadiance * pulse + iri * emissive * cf * 1.6 + mix( emissive, vec3( 0.6, 0.95, 1.0 ), 0.3 ) * band * 0.7; }`);
      };
      m.customProgramCacheKey = () => 'lumen55-crystal'; m.needsUpdate = true;
    };
    root.traverse(o => {
      if (!o.isMesh) return;
      const n = (o.parent && o.parent.name || '') + '/' + (o.name || '');
      if (/Shrine crystal/.test(n) && o.material && o.material.emissive) patch(o.material);
      else if (/Sanctum 5\.1|Arena 5\.3/.test(n) && o.isInstancedMesh && o.material && o.material.emissive && o.material.flatShading && o.material.emissiveIntensity > .2) patch(o.material);
    });
  }

  /* ---------------- light pools (crystals + magic) ---------------- */
  const STATIC_POOLS = [[140, 280, 22, '#7fe0ff', .3], [220, 280, 22, '#7fe0ff', .3],
    [37, 47, 34, '#3fd0ff', .3], [323, 47, 34, '#3fd0ff', .3], [37, 519, 34, '#3fd0ff', .3], [323, 519, 34, '#3fd0ff', .3],
    [16, 222, 22, '#3fd0ff', .26], [344, 222, 22, '#3fd0ff', .26], [16, 338, 22, '#3fd0ff', .26], [344, 338, 22, '#3fd0ff', .26],
    [62, 280, 44, '#ff7a2a', .2], [298, 280, 44, '#ff7a2a', .2]];
  function pools(root) {
    const N = STATIC_POOLS.length + 10, mat = new T.MeshBasicMaterial({ map: A.glowTex, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    const mesh = new T.InstancedMesh(new T.PlaneGeometry(1, 1), mat, N), col = tinted(mat, mesh, N); mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.name = 'Lumen pools'; root.add(mesh);
    const dyn = Array.from({ length: 10 }, () => ({ x: 0, z: 0, r: 0, c: new T.Color(), life: 0, dur: 1, k: 0 }));
    const base = STATIC_POOLS.map(([x, z, r, c, k]) => ({ x, z, r, c: A.lin(c), k, ph: x * .07 + z * .03 }));
    const o = new T.Object3D(); o.rotation.x = -Math.PI / 2;
    let next = 0;
    return {
      add(x, z, r, color, k, dur) { let near = 0; for (const q of dyn) if (q.life > 0 && Math.abs(q.x - x) < r && Math.abs(q.z - z) < r) near++; if (near >= 2) return;   // overlapping additive pools would wash to white
        const d = dyn[next]; next = (next + 1) % dyn.length; d.x = x; d.z = z; d.r = r; d.c.copy(color); d.k = k; d.dur = dur; d.life = dur; stats.pools++; },
      update(t, dt) {
        let n = 0;
        for (const p of base) { const pulse = motion.matches ? 1 : .82 + .18 * Math.sin(t * 1.7 + p.ph);
          o.position.set(p.x, .5, p.z); o.scale.set(p.r * 2, p.r * 2, 1); o.updateMatrix(); mesh.setMatrixAt(n, o.matrix); col.setXYZ(n, p.c.r * p.k * pulse, p.c.g * p.k * pulse, p.c.b * p.k * pulse); n++; }
        for (const d of dyn) { if (d.life <= 0) continue; d.life -= dt; const f = Math.max(0, d.life / d.dur), e = f * f;
          o.position.set(d.x, .6, d.z); o.scale.set(d.r * 2 * (1.15 - .15 * f), d.r * 2 * (1.15 - .15 * f), 1); o.updateMatrix(); mesh.setMatrixAt(n, o.matrix); col.setXYZ(n, d.c.r * d.k * e, d.c.g * d.k * e, d.c.b * d.k * e); n++; }
        mesh.count = n; mesh.instanceMatrix.needsUpdate = true; col.needsUpdate = true;
      }
    };
  }

  /* ---------------- light shafts ---------------- */
  function shafts(root) {
    const tex = A.texture(64, 256, (g, w, h) => { const v = g.createLinearGradient(0, 0, 0, h); v.addColorStop(0, 'rgba(255,255,255,0)'); v.addColorStop(.25, 'rgba(255,255,255,.9)'); v.addColorStop(.85, 'rgba(255,255,255,.55)'); v.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = v; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'destination-in'; const hz = g.createLinearGradient(0, 0, w, 0); hz.addColorStop(0, 'rgba(0,0,0,0)'); hz.addColorStop(.5, 'rgba(0,0,0,1)'); hz.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = hz; g.fillRect(0, 0, w, h); });
    const mat = new T.MeshBasicMaterial({ map: tex, color: A.lin('#ffd9a0'), transparent: true, opacity: .07, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, side: T.DoubleSide });
    const mesh = new T.InstancedMesh(new T.PlaneGeometry(1, 1), mat, 3); mesh.frustumCulled = false; mesh.renderOrder = 30; mesh.name = 'Lumen shafts'; root.add(mesh);
    const o = new T.Object3D(), S = [[-6, 120, 46, 260], [362, 96, 40, 240], [-4, 430, 44, 250]];   // along the outer edges only: never over the lanes
    S.forEach(([x, z, w, h], i) => { o.position.set(x, h * .42, z); o.rotation.set(-.32, 0, -.42); o.scale.set(w, h, 1); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); });
    mesh.instanceMatrix.needsUpdate = true;
    return t => { mat.opacity = motion.matches ? .04 : .035 + .015 * Math.sin(t * .35); };
  }

  /* ---------------- embers over the lava + sparkles around the shrine crystal (one Points draw call) ---------------- */
  function particles(root) {
    const NE = motion.matches ? 18 : 40, NS = motion.matches ? 10 : 22, N = NE + NS, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), seed = new Float32Array(N * 3), rng = A.rng(5501);
    for (let i = 0; i < N; i++) { seed[i * 3] = rng(); seed[i * 3 + 1] = rng(); seed[i * 3 + 2] = rng();
      const c = i < NE ? [1, .5 + rng() * .25, .15] : [.6, .95, 1]; col.set(c, i * 3); }
    const geo = new T.BufferGeometry(), pa = new T.BufferAttribute(pos, 3); pa.setUsage(T.DynamicDrawUsage); geo.setAttribute('position', pa); geo.setAttribute('color', new T.BufferAttribute(col, 3));
    const mat = new T.PointsMaterial({ map: A.glowTex, vertexColors: true, size: 11, sizeAttenuation: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false });
    const pts = new T.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 7; pts.name = 'Lumen particles'; root.add(pts);
    return t => {
      for (let i = 0; i < N; i++) { const j = i * 3, a = seed[j], b = seed[j + 1], c = seed[j + 2];
        if (i < NE) { const k = (t * (.16 + c * .12) + a) % 1, side = b < .5 ? 0 : 1, x = side ? 238 + b * 2 * 122 - 122 : 2 + b * 2 * 122;
          pos[j] = x + Math.sin(t * 1.3 + a * 20) * 3; pos[j + 1] = 2 + k * 42; pos[j + 2] = 280 + (c - .5) * 22 + Math.cos(t + b * 9) * 2; col[j + 1] = (.45 + c * .3) * (1 - k); col[j] = 1 - k * .6; col[j + 2] = .12 * (1 - k); }
        else { const ang = a * TAU + t * (.5 + c * .6) * (b < .5 ? 1 : -1), r = 18 + b * 16, y = 104 + c * 40 + Math.sin(t * 1.7 + a * 9) * 6;
          pos[j] = 180 + Math.cos(ang) * r; pos[j + 1] = y; pos[j + 2] = 280 + Math.sin(ang) * r * .8; const tw = .5 + .5 * Math.sin(t * 6 + a * 40); col[j] = .45 + .5 * tw; col[j + 1] = .8 + .2 * tw; col[j + 2] = 1; } }
      pa.needsUpdate = true; geo.attributes.color.needsUpdate = true;
    };
  }

  function haze() {
    if (document.getElementById('lumen-55-haze')) return;
    const game = document.getElementById('game'); if (!game) return;
    const d = document.createElement('div'); d.id = 'lumen-55-haze';
    d.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:1;background:linear-gradient(180deg,rgba(176,192,232,.15) 0%,rgba(176,192,232,.05) 14%,rgba(176,192,232,0) 30%,rgba(255,196,130,0) 82%,rgba(255,190,120,.08) 100%);mix-blend-mode:screen';
    game.appendChild(d);
  }

  function lumen(base, scene) {
    const root = new T.Group(); root.name = 'Lumen 5.5'; base.root.add(root);
    const grade = grader(scene), contact = contactShadows(scene), lp = pools(root), sh = shafts(root), pt = particles(root);
    // pooled magic light (always present → no shader recompiles when it flashes)
    const light = new T.PointLight(0xffffff, 0, 130, 2); light.userData.lumen = true; light.position.set(180, 40, 280); if (!(window.CDQuality && CDQuality.buildProfile && CDQuality.buildProfile().id === 'low')) scene.add(light);   // LOW: flashes keep their glow on the ground, one light less for every pixel
    let lLife = 0, lDur = 1, lPeak = 0, lFollow = null;
    const tmpC = new T.Color();
    api = {
      flash(x, y, z, color, intensity = 1.6, dur = .5, radius = 60, follow = null) {
        stats.flashes++; tmpC.set(color);
        const want = Math.min(1.3, intensity * .7);
        if (!(lLife > 0 && light.intensity > want * .8)) { light.color.copy(tmpC); light.position.set(x, y, z); lPeak = want; lDur = lLife = dur; lFollow = follow; }   // a weaker event never steals the light from a bigger one
        if (!follow) lp.add(x, z, radius, tmpC, Math.min(.45, intensity * .16), dur * 1.4);   // bright ground saturates fast: keep pools subtle
      },
      pool(x, z, r, color, k = .6, dur = .6) { tmpC.set(color); lp.add(x, z, r, tmpC, k, dur); }
    };
    let crystalsDone = 0, lastT = -1;
    haze(); stats.ready = true;
    return { root: base.root, update(t, state) {
      base.update(t, state);
      const dt = lastT < 0 ? 0 : Math.min(.1, Math.max(0, t - lastT)); lastT = t; uTime.value = t;
      grade(); contact();
      if (crystalsDone < 3) { crystalPatch(base.root); crystalsDone++; }
      lp.update(t, dt); sh(t); if (!motion.matches) pt(t); else if (t < 1) pt(t);
      if (lLife > 0) { lLife -= dt; const f = Math.max(0, lLife / lDur); light.intensity = lPeak * f * f; if (lFollow) { const p = lFollow(); if (p) light.position.set(p[0], p[1], p[2]); } }
      else light.intensity = 0;
    } };
  }
  ArenaEnvironment3D.build = function (scene) {
    const base = original.call(this, scene);
    try { return lumen(base, scene); } catch (e) { console.warn('Lumen 5.5 fallback:', e); return base; }
  };
})();
