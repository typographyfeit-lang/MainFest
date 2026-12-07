'use strict';
/* Block Arena 4.6 — lava rift and the two crystal drawbridges (visual layer).
   The deck halves are driven only by the battle's bridge state (G.br from game.js: open / warn / clear /
   part / apart / join, gap 0..1), the same state that decides where units may cross — nobody walks on air.
   Geometry must match game.js: RIFT y=280 ±14, bridges at x=90 and x=270, 56 wide. ?rift=0 hides the layer. */
(() => {
  const params = new URLSearchParams(location.search);
  if (params.get('rift') === '0' || typeof ArenaEnvironment3D === 'undefined' || !ArenaEnvironment3D || typeof ArenaArt3D === 'undefined' || !ArenaArt3D || typeof THREE === 'undefined') return;
  const T = THREE, A = ArenaArt3D, G = A.G, original = ArenaEnvironment3D.build;
  const RY = 280, HALF = 14, BW = 56, BX = [90, 270], DECK = HALF + 6;          // each half spans 20: 14 over lava + 6 on the bank
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const stats = { ready: false, states: ['open', 'open'], gaps: [0, 0], lavaGlb: 'loading', lavaTiles: 0 };
  window.CDRift46 = { stats: () => ({ ...stats, states: [...stats.states], gaps: [...stats.gaps] }) };

  // calm tone of the shrine crystal for the decks; basalt lips; molten flow
  // one material for every deck half (vertex colours carry the tones) → 1 draw call per half
  const deckMat = underGlow(new T.MeshStandardMaterial({ vertexColors: true, emissive: A.lin('#0c3550'), emissiveIntensity: .2, roughness: .68, metalness: 0, flatShading: true }), .9, -.2, 0);   // deck: only the underside / keel, never the walking surface
  deckMat.polygonOffset = true; deckMat.polygonOffsetFactor = -6; deckMat.polygonOffsetUnits = -18;  // depth order at this camera distance: snow < melt < crust < deck
  const TONE = { top: '#1f6a82', keel: '#123e52', rim: '#57b7cb', joint: '#3d93aa', gold: '#d9a447', groove: '#0d3242', rune: '#8ff0ff', post: '#2a7d97' };
  function merged(parts) {      // parts: [geometry, tone, x, y, z, sx, sy, sz]
    const pos = [], nor = [], col = [], m = new T.Matrix4(), q = new T.Quaternion(), c = new T.Color(), v = new T.Vector3(), nm = new T.Matrix3();
    for (const [geo, tone, x, y, z, sx, sy, sz] of parts) {
      const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, Nn = g.attributes.normal;
      m.compose(v.set(x, y, z), q, new T.Vector3(sx, sy, sz)); nm.getNormalMatrix(m); c.copy(A.lin(tone));
      const n = new T.Vector3();
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m); pos.push(v.x, v.y, v.z); n.fromBufferAttribute(Nn, i).applyMatrix3(nm).normalize(); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b); }
    }
    const out = new T.BufferGeometry(); out.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); out.setAttribute('color', new T.Float32BufferAttribute(col, 3)); out.computeBoundingSphere(); return out;
  }
  const basalt = underGlow(A.material('#4c3d45').clone(), .55, 2.4), basaltTop = underGlow(A.material('#6a5560').clone(), .55, 2.4);

  function lavaTexture() {
    const tex = A.texture(512, 64, (g, w, h) => {
      const rng = A.rng(4601), grad = g.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#7a1606'); grad.addColorStop(.5, '#ff6a12'); grad.addColorStop(1, '#7a1606');
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      // dark crust plates drifting on the melt, bright seams between them
      for (let i = 0; i < 46; i++) { const x = rng() * w, y = 6 + rng() * (h - 12), r = 6 + rng() * 14;
        g.fillStyle = rng() < .5 ? '#3a0f08' : '#4d1409'; g.beginPath();
        for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2, q = r * (.65 + rng() * .5); g[k ? 'lineTo' : 'moveTo']((x + Math.cos(a) * q * 1.6 + w) % w, y + Math.sin(a) * q * .55); }
        g.closePath(); g.fill(); }
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 26; i++) { const x = rng() * w, y = 8 + rng() * (h - 16); g.strokeStyle = 'rgba(255,214,120,.55)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + 14, y - 5, x + 28, y + 5, x + 44, y); g.stroke(); }
    }, true);
    return tex;                                  // UVs of the strip pieces carry the 3× repeat
  }

  // One side of a horizontal strip (half-width hw around RY) that stops at the shrine circle, so the lava
  // runs UNDER the round platform and the seal stays whole. UVs follow world x/z (continuous texture).
  const SEAL = 54;
  function stripPiece(side, hw, x0, x1, uScale) {
    const sh = new T.Shape(), n = 16, outer = side < 0 ? x0 : x1, pts = [];
    for (let i = 0; i <= n; i++) { const z = -hw + 2 * hw * i / n, x = 180 + side * Math.sqrt(Math.max(0, SEAL * SEAL - z * z)); pts.push([x, z]); }
    sh.moveTo(outer, -hw); for (const [x, z] of pts) sh.lineTo(x, z); sh.lineTo(outer, hw); sh.closePath();
    const g = new T.ShapeGeometry(sh), P = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < P.count; i++) uv.setXY(i, (P.getX(i) - x0) / (x1 - x0) * uScale, (P.getY(i) + hw) / (2 * hw));
    g.rotateX(Math.PI / 2); g.translate(0, 0, RY); return g;      // shape y → world z (positive z = south)
  }
  // block-arena-lava-v2.glb: one 16×5 lava tile = 'Lava surface' (molten quad, emissive) + 'Floating crust'
  // (chipped basalt plates with ember edges, vertex colours) + animation 'Slow crust drift' (crust bob).
  const LAVA_GLB = './block-arena-lava-v2.glb?v=49';
  // --- 4.9 lava look: one world-space flow (left → right) shared by every tile, so the melt continues across
  // tile joints and under the round platform; soft shadow under the decks; glow only in veins and at plate rims.
  const FLOW = { speed: 2.4, slow: 1.45, tileW: 89.6 };                 // world units / s — slow, viscous
  const deckU = [new T.Vector4(BX[0], 0, 0, 0), new T.Vector4(BX[1], 0, 0, 0)], flowU = { value: 0 };
  const GLSL_COMMON = `uniform vec4 uDeck[2]; uniform float uFlow; varying vec2 vLavaW;
    float deckShadow(vec2 w){ float s = 1.; for (int i = 0; i < 2; i++) { vec4 d = uDeck[i];
      float dx = abs(w.x - d.x - 1.5) - ${BW / 2 + 1}.0, az = abs(w.y - ${RY}.0), inZ = min(az - d.y, d.y + ${DECK}.0 - az);
      s *= 1. - .5 * smoothstep(0., 4., -dx) * smoothstep(-1.5, 2.5, inZ); } return s; }
    float deckCover(vec2 w){ for (int i = 0; i < 2; i++) { vec4 d = uDeck[i]; float az = abs(w.y - ${RY}.0);
      if (abs(w.x - d.x) < ${BW / 2}.0 && min(az - d.y, d.y + ${DECK}.0 - az) > 0.) return 1.; } return 0.; }
    float sealFade(vec2 w){ return mix(.26, 1., smoothstep(55., 69., length(w - vec2(180., ${RY}.0)))); }`;
  const WORLD_XZ = `vec4 lavaW = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      lavaW = instanceMatrix * lavaW;
    #endif
    vLavaW = (modelMatrix * lavaW).xz;`;
  const hook = (sh) => { sh.uniforms.uDeck = { value: deckU }; sh.uniforms.uFlow = flowU; };
  // smooth, tileable blob mask for the large cooled-crust patches (soft gradients, no blur/mipmaps needed)
  const crustMaskTex = A.texture(128, 128, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); const rng = A.rng(4907);
    for (let i = 0; i < 26; i++) { const x = rng() * w, y = rng() * h, r = 12 + rng() * 22;
      for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) { const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r); gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(.55, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x + dx - r, y + dy - r, 2 * r, 2 * r); } } }, true);
  crustMaskTex.encoding = T.LinearEncoding;
  function lavaSurfaceMaterial(tex) {               // unlit melt; brightness lives in narrow veins only
    const m = new T.MeshBasicMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -8 });   // over the winter snow strip
    m.onBeforeCompile = (sh) => { hook(sh); sh.uniforms.uCrust = { value: crustMaskTex };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uDeck[2]; uniform float uFlow; varying vec2 vLavaW;').replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WORLD_XZ);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL_COMMON + '\nuniform sampler2D uCrust;').replace('#include <map_fragment>', `
        float vv = clamp((vLavaW.y - ${RY - HALF}.0) / ${2 * HALF}.0, 0., 1.);
        vec3 c1 = mapTexelToLinear(texture2D(map, vec2((vLavaW.x - uFlow * ${FLOW.speed}) / ${FLOW.tileW}, vv))).rgb;
        vec3 c2 = mapTexelToLinear(texture2D(map, vec2((vLavaW.x - uFlow * ${FLOW.slow}) / ${(FLOW.tileW * 1.7).toFixed(2)} + .37, vv * .86 + .07))).rgb;
        float l1 = dot(c1, vec3(.3, .59, .11)), l2 = dot(c2, vec3(.3, .59, .11));
        float vein = max(smoothstep(.46, .82, l1), .75 * smoothstep(.56, .88, l2));  // two speeds → veins stretch
        vec3 melt = mix(vec3(.2, .035, .006) + c1 * .1, vec3(1.0, .5, .1) * 1.85 + c1 * .3, vein);
        float pulse = pow(.5 + .5 * sin(vLavaW.x * .075 - uFlow * 1.6 + l2 * 2.), 6.);   // slow heat waves rolling downstream
        melt += vec3(1.0, .42, .06) * pulse * .35;
        // large calm patches of cooled crust: static in the world, so the moving veins slide around their edges
        float n = texture2D(uCrust, vLavaW * vec2(.0062, .019) + vec2(.13, .41)).r * .7 + texture2D(uCrust, vLavaW * vec2(.013, .031)).r * .3;
        float crust = smoothstep(.58, .73, n);
        // one winding molten channel along the rift: it visibly slips under the platform and comes out on the far side
        crust *= smoothstep(3.5, 10.5, abs(vLavaW.y - ${RY}.0 - (n - .55) * 11.));
        float rim = crust * (1. - crust) * 4.;
        vec3 skin = vec3(.05, .032, .03) + vec3(.6, .2, .05) * vein * .2;         // dark skin with ember glints
        melt = mix(melt, skin, crust) + vec3(1.0, .42, .08) * rim * (.5 + 1.1 * vein); // brightest right at the crust edges
        diffuseColor.rgb = melt * sealFade(vLavaW) * deckShadow(vLavaW);`); };
    return m;
  }
  function crustGlow(m) {                                     // brightest at the lower rim of each plate, calm tops
    m.onBeforeCompile = (sh) => { hook(sh);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uDeck[2]; uniform float uFlow; varying vec2 vLavaW; varying float vPlateY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlateY = position.y;\n' + WORLD_XZ);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL_COMMON + '\nvarying float vPlateY;')
        .replace('#include <color_fragment>', '#include <color_fragment>\nif (deckCover(vLavaW) > .5) discard;   // never shows through a deck\ndiffuseColor.rgb *= deckShadow(vLavaW);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, .4, .08) * 1.45 * smoothstep(.11, .0, vPlateY) * sealFade(vLavaW) * deckShadow(vLavaW);'); };
    return m;
  }
  function underGlow(m, k, y0, side = .45) {                                  // soft orange from the melt on the lower faces of supports
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUgY; varying float vUgN;').replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 ugW = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          ugW = instanceMatrix * ugW;
        #endif
        ugW = modelMatrix * ugW; vUgY = ugW.y; vUgN = normalize(mat3(modelMatrix) * objectNormal).y;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUgY; varying float vUgN;').replace('#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, .42, .12) * ${k.toFixed(2)} * smoothstep(${y0.toFixed(1)}, ${(y0 - 4).toFixed(1)}, vUgY) * (${side.toFixed(2)} + ${(1 - side).toFixed(2)} * max(0., -vUgN));`); };
    return m;
  }
  async function loadLavaTile() {
    if (typeof ArenaBinary === 'undefined') throw Error('ArenaBinary missing');
    const res = await fetch(LAVA_GLB, { cache: 'force-cache' }); if (!res.ok) throw Error('lava GLB: HTTP ' + res.status);
    const buf = await res.arrayBuffer(), { doc, read } = ArenaBinary.decode(buf);
    const dv = new DataView(buf), bin = 20 + dv.getUint32(12, true) + 8;
    const image = async (i) => { const bv = doc.bufferViews[doc.images[i].bufferView], blob = new Blob([new Uint8Array(buf, bin + (bv.byteOffset || 0), bv.byteLength)], { type: doc.images[i].mimeType });
      const img = await createImageBitmap(blob); const t = new T.Texture(img); t.flipY = false; t.encoding = T.sRGBEncoding; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; t.needsUpdate = true; return t; };
    const tex = await Promise.all(doc.textures.map(t => image(t.source)));
    const geometry = (mesh) => { const p = doc.meshes[mesh].primitives[0], g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(read(p.attributes.POSITION, 'VEC3'), 3)); g.setAttribute('normal', new T.BufferAttribute(read(p.attributes.NORMAL, 'VEC3'), 3));
      g.setAttribute('uv', new T.BufferAttribute(read(p.attributes.TEXCOORD_0, 'VEC2'), 2));
      if (p.attributes.COLOR_0 !== undefined) g.setAttribute('color', new T.BufferAttribute(read(p.attributes.COLOR_0, 'VEC3'), 3));
      g.computeBoundingSphere(); return { g, mat: doc.materials[p.material] }; };
    const node = (name) => doc.nodes.findIndex(n => n.name === name);
    const surf = geometry(doc.nodes[node('Lava surface')].mesh), crust = geometry(doc.nodes[node('Floating crust')].mesh);
    const sm = surf.mat, cm = crust.mat;
    const surfaceMat = lavaSurfaceMaterial(tex[sm.pbrMetallicRoughness.baseColorTexture.index]);
    const crustMat = crustGlow(new T.MeshStandardMaterial({ polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -10, map: tex[cm.pbrMetallicRoughness.baseColorTexture.index], vertexColors: true, roughness: cm.pbrMetallicRoughness.roughnessFactor, metalness: 0, side: cm.doubleSided ? T.DoubleSide : T.FrontSide }));
    let drift = null; const anim = (doc.animations || []).find(a => a.name === 'Slow crust drift');
    if (anim) { const ch = anim.channels.find(c => c.target.node === node('Floating crust') && c.target.path === 'translation'), sp = ch && anim.samplers[ch.sampler];
      if (sp) drift = { times: read(sp.input, 'SCALAR'), values: read(sp.output, 'VEC3') }; }
    return { surface: surf.g, crust: crust.g, surfaceMat, crustMat, drift };
  }
  const sampleDrift = (d, t) => { const ts = d.times, end = ts[ts.length - 1], x = t % end; let j = 0; while (j < ts.length - 2 && x > ts[j + 1]) j++;
    const f = (x - ts[j]) / ((ts[j + 1] - ts[j]) || 1); return d.values[j * 3 + 1] * (1 - f) + d.values[j * 3 + 4] * f; };
  function rift(base) {
    const root = new T.Group(); root.name = 'Rift 4.6'; base.root.add(root);
    const lavaTex = lavaTexture();
    const lavaMat = new T.MeshBasicMaterial({ map: lavaTex, toneMapped: false, side: T.DoubleSide });
    const basePieces = [-1, 1].map(side => { const m = new T.Mesh(stripPiece(side, HALF, -30, 390, 3), lavaMat); m.position.y = .38; m.renderOrder = -1; root.add(m); return m; });
    // new lava (block-arena-lava-v2.glb): tile 16×5 scaled ×5.6 → 89.6 × 28 = the rift exactly; 2 tiles each side,
    // ending at the seal edge (x 126 / 234) and running under the bridges. Melt y .56 sits over the floor lane marks,
    // crust top ≈ y .65, below the decks (.7) and the stone platform rim.
    const TILE = 5.6, LAVA_Y = .56, CRUST_SY = .25, tiles = [[126 - 44.8, 0], [126 - 44.8 * 3, Math.PI], [234 + 44.8, Math.PI], [234 + 44.8 * 3, 0]];
    const glb = { crustMesh: null, drift: null };
    loadLavaTile().then(L => {
      const surf = new T.InstancedMesh(L.surface, L.surfaceMat, tiles.length), crust = new T.InstancedMesh(L.crust, L.crustMat, tiles.length), o = new T.Object3D();
      tiles.forEach(([x, ry], i) => { o.position.set(x, 0, RY); o.rotation.set(0, ry, 0); o.scale.set(TILE, 1, TILE); o.updateMatrix(); surf.setMatrixAt(i, o.matrix);
        o.scale.set(TILE, CRUST_SY, TILE); o.updateMatrix(); crust.setMatrixAt(i, o.matrix); });
      surf.position.y = LAVA_Y; crust.position.y = LAVA_Y + .01; surf.receiveShadow = crust.receiveShadow = true; crust.castShadow = false; surf.renderOrder = crust.renderOrder = -1;
      surf.name = 'Lava v2 surface'; crust.name = 'Lava v2 basalt crust'; root.add(surf, crust);
      glb.crustMesh = crust; glb.drift = L.drift; stats.lavaGlb = 'ready'; stats.lavaTiles = tiles.length;
      // the procedural lava now only fills the thin slivers between the tiles and the round seal edge (no overlap → no flicker)
      basePieces.forEach((m, k) => { const side = k ? 1 : -1; m.geometry.dispose(); m.geometry = side < 0 ? stripPiece(-1, HALF, 126, 390, .02) : stripPiece(1, HALF, -30, 234, .02); });
    }).catch(e => { stats.lavaGlb = 'fallback: ' + e.message; console.warn('Lava v2 GLB fallback:', e); });
    // heat haze on both banks (additive, soft)
    const heatTex = A.texture(8, 64, (g, w, h) => { const r = g.createLinearGradient(0, 0, 0, h); r.addColorStop(0, 'rgba(255,120,40,0)'); r.addColorStop(.38, 'rgba(255,120,40,.55)'); r.addColorStop(.5, 'rgba(255,160,70,.2)'); r.addColorStop(.62, 'rgba(255,120,40,.55)'); r.addColorStop(1, 'rgba(255,120,40,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); });
    const heatMat = new T.MeshBasicMaterial({ map: heatTex, transparent: true, opacity: .55, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, side: T.DoubleSide });
    for (const side of [-1, 1]) { const m = new T.Mesh(stripPiece(side, HALF + 15, -30, 390, 1), heatMat); m.position.y = .62; m.renderOrder = 1; root.add(m); }
    const heat = { material: heatMat };
    // where the lava slips under the platform: a basalt rim along the circle edge and a warm glow beneath it
    const rimBatch = A.batch(root), rimRng = A.rng(4605);
    for (const side of [-1, 1]) for (let i = 0; i <= 6; i++) { const z = -HALF + 2 * HALF * i / 6, x = 180 + side * Math.sqrt(SEAL * SEAL - z * z), a = Math.atan2(z, x - 180);
      rimBatch.add(G.bevel, rimRng() < .5 ? basalt : basaltTop, x + side * .6, .9, RY + z, 3.4, 1.8 + rimRng() * .8, 5.2, 0, -a, 0, null, false); }
    rimBatch.flush();
    for (const side of [-1, 1]) A.lightPool(root, '#ff7a2a', 180 + side * (SEAL - 3), RY, 14, HALF * 2 + 6, .35, .6);
    // basalt lips along both banks (lava keeps them free of snow)
    const lips = A.batch(root), rng = A.rng(4603);
    for (const s of [-1, 1]) for (let x = -14; x <= 374; x += 11) { const inBridge = BX.some(b => Math.abs(x - b) < BW / 2 + 3); if (inBridge || Math.abs(x - 180) < SEAL + 4) continue;
      lips.add(G.bevel, rng() < .5 ? basalt : basaltTop, x, .9, RY + s * (HALF + 1.6), 10.4, 2 + rng() * 1.2, 3.6, 0, (rng() - .5) * .1, 0, null, false); }
    // bridge abutments: two snowy stone bollards at each bridge head
    for (const bx of BX) for (const s of [-1, 1]) for (const e of [-1, 1]) { const x = bx + e * (BW / 2 + 4), z = RY + s * (HALF + 5);
      lips.add(G.bevel, basaltTop, x, 4.5, z, 6.5, 9, 6.5, 0, 0, 0, null, true); lips.add(G.bevel, A.material('#eef1f6'), x, 9.6, z, 7, 1.4, 7, 0, 0, 0, null, false); }
    lips.flush();

    // the drawbridges: each half = thick crystal slab + darker keel + bright edge rails, plus an amber seam
    const bridges = BX.map((bx) => {
      const halves = [-1, 1].map(s => {
        const g = new T.Group(); g.position.set(bx, 0, RY); root.add(g);
        const zc = s * DECK / 2, parts = [[G.bevel, TONE.top, 0, -.9, zc, BW, 3.2, DECK],         // thick slab (walking surface)
          [G.bevel, TONE.keel, 0, -5.2, zc + s * 1.5, BW * .86, 6, DECK - 3]];                   // keel: visible thickness when parted
        for (const e of [-1, 1]) parts.push([G.bevel, TONE.rim, e * (BW / 2 - 1.3), 1.4, zc, 2.6, 2.4, DECK - .6]);
        for (let i = 0; i < 3; i++) parts.push([G.bevel, TONE.joint, (i - 1) * 16, .75, zc + s * (DECK / 2 - 2.2), 9, .5, 1.2]);   // facet joints
        // 5.6: crystal tiles (grooves), a rune inlay down the middle, gold-capped rails with balusters and a gold handrail,
        // gate posts at the bank end and a gold lip where the halves meet
        for (let k = 1; k < 5; k++) parts.push([G.box, TONE.groove, 0, .78, s * k * 4, BW - 7, .22, .45]);
        for (const lx of [-BW / 4, BW / 4]) for (let k = 0; k < 4; k++) parts.push([G.box, TONE.groove, lx + (k % 2 ? 6 : -6), .78, s * (2 + k * 4), .45, .22, 3.6]);
        parts.push([G.box, TONE.rune, 0, .82, zc, 1.6, .2, DECK - 3]);
        for (let k = 0; k < 4; k++) parts.push([G.oct, TONE.rune, 0, .86, s * (2.5 + k * 4.6), 1.8, .22, 1.8]);
        for (const e of [-1, 1]) { const rx = e * (BW / 2 - 1.3);
          parts.push([G.box, TONE.gold, rx, 2.75, zc, 2.9, .45, DECK - .4]);
          for (let k = 0; k < 5; k++) parts.push([G.box, TONE.post, rx, 4, s * (1.6 + k * 3.9), 1.2, 2.6, 1.2]);
          parts.push([G.box, TONE.gold, rx, 5.45, zc - s * 1.2, 1.9, .6, DECK - 3]);
          parts.push([G.bevel, TONE.post, rx, 4.4, s * (DECK - 1.6), 3.2, 7.6, 3.2]); parts.push([G.box, TONE.gold, rx, 8.4, s * (DECK - 1.6), 3.6, .6, 3.6]); }
        parts.push([G.box, TONE.gold, 0, .95, s * .55, BW - 4, .5, 1.1]);
        const half = new T.Mesh(merged(parts), deckMat); half.castShadow = true; half.receiveShadow = true; g.add(half);
        return { g, s };
      });
      const seamMat = new T.MeshBasicMaterial({ color: A.lin('#ffb347'), transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false });
      const seam = A.mesh(root, G.plane, seamMat, bx, 1.2, RY, BW - 4, 3.2, 1, -Math.PI / 2, 0, 0, false); seam.renderOrder = 4;
      const seamGlow = A.glow(root, '#ffb347', bx, 3, RY, 46, .0); seamGlow.material.opacity = 0;
      return { bx, halves, seam, seamMat, seamGlow, shown: 0 };
    });

    // crystal finials on the gate posts (move with the decks)
    const finMat = new T.MeshStandardMaterial({ color: A.lin('#a7ecff'), emissive: A.lin('#2bc6f0'), emissiveIntensity: .95, roughness: .18, metalness: .05, flatShading: true });
    const finGeo = new T.OctahedronGeometry(1, 0); finGeo.scale(1, 1.8, 1);
    const finials = new T.InstancedMesh(finGeo, finMat, 8); finials.name = 'Bridge finials'; finials.frustumCulled = false; root.add(finials);
    // drawbridge chains: bollard top on the bank → gate post on the deck, they sag when the deck is home and pull taut as it parts
    const LINKS = 7, linkGeo = new T.TorusGeometry(1, .32, 4, 8);
    const chains = new T.InstancedMesh(linkGeo, A.material('#c9963f', 'gold'), BX.length * 4 * LINKS); chains.name = 'Bridge chains'; chains.frustumCulled = false; chains.castShadow = false; root.add(chains);
    // lava bubbles: domes swell and pop in the open melt (never under a deck or the platform)
    const bubbleGeo = new T.SphereGeometry(1, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2);
    const bubbles = new T.InstancedMesh(bubbleGeo, new T.MeshBasicMaterial({ color: A.lin('#ffa040'), toneMapped: false }), 16); bubbles.name = 'Lava bubbles'; bubbles.frustumCulled = false; root.add(bubbles);
    const bub = Array.from({ length: 16 }, (_, i) => ({ x: 0, z: 0, r: 0, t: -i * .37, life: 1 }));
    let bSeed = 4656; const bRnd = () => { bSeed = (bSeed * 16807) % 2147483647; return (bSeed - 1) / 2147483646; };
    const freeSpot = (b) => { for (let k = 0; k < 8; k++) { const x = 4 + bRnd() * 352; if (Math.abs(x - 180) < SEAL + 6 || BX.some(bx => Math.abs(x - bx) < BW / 2 + 4)) continue; b.x = x; b.z = RY + (bRnd() - .5) * (HALF * 2 - 7); return true; } return false; };
    const lo = new T.Object3D(), pa = new T.Vector3(), pb = new T.Vector3(), up = new T.Vector3(0, 1, 0);
    function placeChain(i, x0, y0, z0, x1, y1, z1) {
      const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0), sag = Math.max(.6, 9 - len * .32);
      for (let k = 0; k < LINKS; k++) { const f0 = k / LINKS, f1 = (k + 1) / LINKS, s0 = Math.sin(f0 * Math.PI) * sag, s1 = Math.sin(f1 * Math.PI) * sag;
        pa.set(x0 + (x1 - x0) * f0, y0 + (y1 - y0) * f0 - s0, z0 + (z1 - z0) * f0); pb.set(x0 + (x1 - x0) * f1, y0 + (y1 - y0) * f1 - s1, z0 + (z1 - z0) * f1);
        lo.position.copy(pa).add(pb).multiplyScalar(.5); pb.sub(pa); const l = pb.length() || 1; pb.multiplyScalar(1 / l);
        lo.quaternion.setFromUnitVectors(up, pb); lo.rotateY(k % 2 ? Math.PI / 2 : 0); lo.scale.set(.75, Math.max(.6, l * .62), .75); lo.updateMatrix(); chains.setMatrixAt(i * LINKS + k, lo.matrix); }
    }
    function dressBridges(t, dt) {
      let fi = 0, ci = 0;
      bridges.forEach(b => b.halves.forEach(h => { for (const e of [-1, 1]) {
        const px = b.bx + e * (BW / 2 - 1.3), pz = h.g.position.z + h.s * (DECK - 1.6);
        lo.position.set(px, 11.2 + (motion.matches ? 0 : Math.sin(t * 1.6 + px) * .4), pz); lo.quaternion.identity(); lo.rotateY(t * .7 + px); lo.scale.set(1.5, 1.5, 1.5); lo.updateMatrix(); finials.setMatrixAt(fi++, lo.matrix);
        placeChain(ci++, b.bx + e * (BW / 2 + 4), 10.6, RY + h.s * (HALF + 5), px, 8.6, pz); } }));
      finials.instanceMatrix.needsUpdate = true; chains.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < bub.length; i++) { const b = bub[i];
        if (!motion.matches) b.t += dt;
        if (b.t >= b.life) { b.t = 0; b.life = .8 + bRnd() * .9; b.r = 1.4 + bRnd() * 2.2; if (!freeSpot(b)) b.t = -1; }
        const k = b.t / b.life, sc = b.t < 0 ? 0 : k < .85 ? b.r * Math.sqrt(k / .85) : b.r * (1.25 - (k - .85) / .15 * 1.25);
        lo.position.set(b.x, LAVA_Y + .1, b.z); lo.quaternion.identity(); lo.scale.set(sc, sc * .7, sc); lo.updateMatrix(); bubbles.setMatrixAt(i, lo.matrix); }
      bubbles.instanceMatrix.needsUpdate = true;
    }

    let lastT = 0; stats.ready = true;
    return { root: base.root, update(t, state) {
      base.update(t, state);
      const dt = Math.min(.05, Math.max(0, t - lastT)); lastT = t;
      if (!motion.matches) lavaTex.offset.x = (lavaTex.offset.x + dt * .018) % 1;   // slow flow
      if (glb.crustMesh && glb.drift && !motion.matches) glb.crustMesh.position.y = LAVA_Y + .01 + sampleDrift(glb.drift, t) * CRUST_SY;
      heat.material.opacity = .2;                                                     // steady and faint: no whole-surface wash or blinking
      if (!motion.matches) flowU.value = t;
      const br = state && state.br;
      bridges.forEach((b, i) => {
        const st = br && br[i] ? br[i] : { state: 'open', gap: 0, t: 0 };
        stats.states[i] = st.state; stats.gaps[i] = st.gap;
        // follow the simulated gap closely (fixed-step → smooth): never ahead of the sim, so the deck is
        // fully closed whenever the sim lets units walk on it
        const target = st.gap; b.shown += (target - b.shown) * Math.min(1, dt * 14); if (Math.abs(target - b.shown) < .002 || target === 0 && st.state !== 'join') b.shown = target;
        const e = b.shown * b.shown * (3 - 2 * b.shown);
        for (const h of b.halves) h.g.position.z = RY + h.s * e * DECK;          // each half slides back to its own bank
        deckU[i].y = e * DECK;                                                   // lava shadow follows the deck halves
        const warn = st.state === 'warn' ? 1 : st.state === 'clear' ? .35 : 0, pulse = st.state === 'warn' ? .75 + .25 * Math.sin(t * 12) : 1;
        b.seamMat.opacity = warn * .95 * pulse * (1 - e); b.seamGlow.material.opacity = warn * .42 * pulse * (1 - e);
      });
      dressBridges(t, dt);
    } };
  }

  ArenaEnvironment3D.build = function (scene) {
    const base = original.call(this, scene);
    try { return rift(base); } catch (e) { console.warn('Rift 4.6 fallback:', e); return base; }
  };
})();
