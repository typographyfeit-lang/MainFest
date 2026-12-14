'use strict';
/* Block Arena 5.4 — character art pass (visual only; rigs, clips, hit areas and stats untouched).
   1. Geometry: identity-safe additions are merged into each GLB at load time and skinned rigidly to a bone
      (plumes, mantles, team pauldrons, banners, scarves, saddle cloth, collars). They become part of the same
      SkinnedMesh, so a unit still costs the same draw calls.
   2. Materials: every vertex gets a material class (steel, gold, team cloth, dark, fur/stone, other) and a
      height. A patched MeshStandardMaterial turns that into polished metal with a sky/sun reflection, saturated
      team cloth with sheen, a team-tinted rim light and soft ground occlusion at the feet.
   Must load after character-models-37.js and before royal-scene-37.js. ?heroes=0 disables the layer. */
(() => {
  const params = new URLSearchParams(location.search);
  if (params.get('heroes') === '0' || typeof THREE === 'undefined' || typeof ArenaBinary === 'undefined' || !ArenaBinary || typeof ArenaArt3D === 'undefined') return;
  const T = THREE, A = ArenaArt3D;
  const stats = { models: {}, materials: 0, units: 0 };
  const MASKS = new Map();
  window.CDHeroes54 = { stats: () => JSON.parse(JSON.stringify(stats)), sync };

  // material classes
  const OTHER = 0, STEEL = 1, GOLD = 2, TEAM = 3, DARK = 5, SOFT = 6;
  const HEIGHT = { hounds: 22, swarm: 19 };
  const NO_STEEL = new Set(['hounds', 'colossus', 'swarm', 'guardian-dragon', 'guardian-phoenix', 'guardian-frost']);

  /* ---------------- identity-safe parts (bind space: +y up, +z front, model height ≈ 37) ---------------- */
  const TEAMC = [.78, .78, .78], GOLDC = [.62, .38, .1], STEELC = [.55, .57, .6], DARKC = [.05, .05, .06];
  const box = (bone, kind, mask, c, p, s, r = [0, 0, 0]) => ({ bone, kind, mask, c, p, s, r, g: 'box' });
  const wedge = (bone, kind, mask, c, p, s, r = [0, 0, 0]) => ({ bone, kind, mask, c, p, s, r, g: 'wedge' });
  const mantle = (y, w, d, clasp = true) => [box('torso', 'team', TEAM, TEAMC, [0, y, -.4], [w, 2.3, d]), box('torso', 'body', GOLD, GOLDC, [0, y - 1.3, -.4], [w + .5, .6, d + .5]),
    ...(clasp ? [box('torso', 'body', GOLD, GOLDC, [0, y - .6, d / 2], [2.6, 2.6, 1], [0, 0, Math.PI / 4])] : [])];
  const PARTS = {
    guard: [wedge('head', 'team', TEAM, TEAMC, [0, 40.2, -3], [2.4, 6.4, 10.5], [-.14, 0, 0]), box('head', 'body', GOLD, GOLDC, [0, 37.3, -1.8], [2.9, 1.2, 7])],
    archer: [...mantle(24.6, 15, 9.6)],
    mage: [...mantle(24.8, 15.6, 10)],
    imp: [...mantle(24.4, 11.8, 9.8, false), box('torso', 'team', TEAM, TEAMC, [0, 12.4, .3], [11.2, 2.2, 10.2]), box('torso', 'body', GOLD, GOLDC, [0, 12.4, 5.5], [2.4, 2.4, .8], [0, 0, Math.PI / 4]), box('torso', 'team', TEAM, TEAMC, [0, 18.6, -6.9], [8.6, 8.4, .6]), box('torso', 'team', TEAM, TEAMC, [2.6, 20.4, -7.3], [2.2, 6.4, .5], [0, 0, .18])],
    colossus: [box('armL', 'team', TEAM, TEAMC, [-11.6, 25.3, .2], [6.2, 3.2, 9.4], [0, 0, .5]), box('armL', 'body', GOLD, GOLDC, [-12.6, 23.6, .2], [5.2, .9, 9.9], [0, 0, .5]),
      box('armR', 'team', TEAM, TEAMC, [11.6, 25.3, .2], [6.2, 3.2, 9.4], [0, 0, -.5]), box('armR', 'body', GOLD, GOLDC, [12.6, 23.6, .2], [5.2, .9, 9.9], [0, 0, -.5]),
      box('torso', 'team', TEAM, TEAMC, [0, 20.6, -7.2], [10, 13, .8]), box('torso', 'body', GOLD, GOLDC, [0, 27.6, -7.3], [12, 1.3, 1.5])],
    brute: [...mantle(25.2, 16.6, 10.6, false), box('torso', 'team', TEAM, TEAMC, [0, 7.8, -6.9], [8, 7.4, .7]), box('torso', 'team', TEAM, TEAMC, [0, 7.8, 6.8], [7, 6.6, .7])],
    hounds: [box('torso', 'team', TEAM, TEAMC, [0, 17.2, -2], [10.6, 1.3, 12.5]), box('torso', 'body', GOLD, GOLDC, [0, 16.5, -2], [11.2, .6, 13.1]),
      box('torso', 'team', TEAM, TEAMC, [0, 14.6, 6.6], [9.2, 3, 3.4]), ...[-3, 0, 3].map(x => box('torso', 'body', GOLD, GOLDC, [x, 14.6, 8.4], [1, 1, .6], [0, 0, Math.PI / 4]))],
    swarm: [box('torso', 'team', TEAM, TEAMC, [0, 9.6, .25], [15, 2.2, 13]), box('torso', 'body', GOLD, GOLDC, [0, 8.3, .25], [15.3, .5, 13.3]), box('torso', 'body', GOLD, GOLDC, [0, 9.6, 6.9], [2.2, 2.2, .8], [0, 0, Math.PI / 4])]
  };

  const tmpM = new T.Matrix4(), tmpE = new T.Euler(), tmpQ = new T.Quaternion(), tmpV = new T.Vector3(), tmpS = new T.Vector3();
  function wedgeGeometry() {                              // a crest fin: tall at the front, sloping to the back
    const g = new T.BoxGeometry(1, 1, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getZ(i) < 0 && p.getY(i) > 0) p.setY(i, -.05);
    return g;
  }
  function partGeometry(part) {
    const g = (part.g === 'wedge' ? wedgeGeometry() : new T.BoxGeometry(1, 1, 1)).toNonIndexed();
    tmpQ.setFromEuler(tmpE.set(part.r[0], part.r[1], part.r[2])); tmpM.compose(tmpV.fromArray(part.p), tmpQ, tmpS.fromArray(part.s));
    g.applyMatrix4(tmpM); g.computeVertexNormals(); return g;
  }
  function augment(id, data) {
    const { doc, read } = data, parts = PARTS[id] || [], prims = doc.meshes[0].primitives, skin = doc.skins && doc.skins[0];
    if (!skin) return data;
    const jointOf = name => skin.joints.findIndex(j => doc.nodes[j].name === name);
    const base = doc.accessors.length, extra = [];
    const acc = (arr, type) => { extra.push(arr); doc.accessors.push({ count: arr.length / ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 })[type], type, synthetic: true }); return base + extra.length - 1; };
    const matIndex = name => { let i = doc.materials.findIndex(m => m.name === name); if (i < 0) { doc.materials.push({ name }); i = doc.materials.length - 1; } return i; };
    const added = [];
    for (const kind of ['body', 'team']) {
      const list = parts.filter(p => p.kind === kind && jointOf(p.bone) >= 0);
      if (!list.length) continue;
      const geos = list.map(partGeometry), n = geos.reduce((s, g) => s + g.attributes.position.count, 0);
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3), w = new Float32Array(n * 4), j = new Uint16Array(n * 4), idx = new Uint16Array(n), mask = new Float32Array(n);
      let o = 0;
      list.forEach((part, k) => { const g = geos[k], c = g.attributes.position.count, joint = jointOf(part.bone);
        pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
        const u0 = kind === 'team' ? .06 : .56;                                            // atlas: cloth weave (team) / brushed plate (metal)
        for (let i = 0; i < c; i++) { const q = g.attributes.uv; uv[(o + i) * 2] = u0 + q.getX(i) * .38; uv[(o + i) * 2 + 1] = .56 + q.getY(i) * .38;
          col.set(part.c, (o + i) * 3); w[(o + i) * 4] = 1; j[(o + i) * 4] = joint; idx[o + i] = o + i; mask[o + i] = part.mask; }
        o += c; g.dispose(); });
      prims.push({ attributes: { POSITION: acc(pos, 'VEC3'), NORMAL: acc(nor, 'VEC3'), TEXCOORD_0: acc(uv, 'VEC2'), COLOR_0: acc(col, 'VEC3'), WEIGHTS_0: acc(w, 'VEC4'), JOINTS_0: acc(j, 'VEC4') },
        indices: acc(idx, 'SCALAR'), material: matIndex(kind), _mask: mask });
      added.push(list.length);
    }
    const read2 = (i, type, comp) => i >= base ? extra[i - base] : read(i, type, comp);
    // per-vertex class + normalized height, in the order character-models-37.js merges them (magic excluded)
    const H = HEIGHT[id] || 37, steelOk = !NO_STEEL.has(id), out = [];
    for (const p of prims) {
      const kind = doc.materials[p.material].name; if (kind === 'magic') continue;
      const P = read2(p.attributes.POSITION, 'VEC3'), Cc = read2(p.attributes.COLOR_0, 'VEC3'), n = P.length / 3;
      for (let i = 0; i < n; i++) {
        let m = OTHER;
        if (p._mask) m = p._mask[i];
        else if (kind === 'team') m = TEAM;
        else { const r = Cc[i * 3], g = Cc[i * 3 + 1], b = Cc[i * 3 + 2], v = Math.max(r, g, b), mn = Math.min(r, g, b), sat = (v - mn) / Math.max(v, 1e-4);
          if (v < .07) m = DARK;
          else if (r >= g && g >= b && sat > .45 && v > .3 && (g - b) / Math.max(r - b, 1e-4) > .3 && (g - b) / Math.max(r - b, 1e-4) < .85) m = GOLD;
          else if (sat < .13 && v > .36) m = steelOk ? STEEL : SOFT; }
        out.push(m, Math.max(0, Math.min(1, P[i * 3 + 1] / H)));
      }
    }
    MASKS.set(id, new Float32Array(out));
    stats.models[id] = { parts: parts.length, addedVertices: added.length ? prims.filter(p => p._mask).reduce((s, p) => s + p._mask.length, 0) : 0, vertices: out.length / 2 };
    return { doc, read: read2 };
  }
  const idOf = name => name.replace(/-(imperial-37|unit|reforged-34|hd)$/, '').replace(/-35$/, '');
  const oldLoad = ArenaBinary.load;
  ArenaBinary.load = async function (name) {
    const data = await oldLoad.call(this, name);
    if (/Hero Workshop/.test((data.doc.asset && data.doc.asset.generator) || '')) return data;   // 6.7 heroes carry their own parts and material
    try { return augment(idOf(name), data); } catch (e) { console.warn('Heroes 5.4: model left unchanged', name, e); return data; }
  };

  /* ---------------- hero material ---------------- */
  const heroMats = new Map(), clones = [];
  const RIM = [A.lin(A.C.team[0]), A.lin(A.C.team[1])];
  function heroMaterial(baseMat, team) {
    const key = baseMat.uuid + ':' + team;
    if (heroMats.has(key)) return heroMats.get(key);
    const m = baseMat.clone(); m.map = baseMat.map;
    const uRim = { value: RIM[team] ? RIM[team].clone() : new T.Color(1, 1, 1) }, uSun = { value: new T.Vector3(-.45, .75, .5).normalize() };
    m.onBeforeCompile = s => {
      s.uniforms.uRim = uRim; s.uniforms.uSun = uSun;
      // one extra varying only (vMask); view vector and normal come from the standard chunks
      s.vertexShader = 'attribute vec2 aMask;\nvarying vec2 vMask;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vMask = aMask;');
      s.fragmentShader = 'uniform vec3 uRim;\nuniform vec3 uSun;\nvarying vec2 vMask;\n' + s.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
  float hm = floor( vMask.x + 0.5 );
  if ( hm == 3.0 ) { float l = dot( diffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) ); diffuseColor.rgb = max( mix( vec3( l ), diffuseColor.rgb, 1.5 ), 0.0 ) * 1.12; }
  diffuseColor.rgb *= mix( 0.6, 1.0, smoothstep( 0.0, 0.3, vMask.y ) );`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
  if ( hm == 1.0 ) { metalnessFactor = 0.82; roughnessFactor = 0.34; }
  else if ( hm == 2.0 ) { metalnessFactor = 0.88; roughnessFactor = 0.3; }
  else if ( hm == 3.0 ) { roughnessFactor = 0.66; }
  else if ( hm == 5.0 ) { roughnessFactor = 0.48; }
  else if ( hm == 6.0 ) { roughnessFactor = 0.9; }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  {
    vec3 hV = normalize( vViewPosition + vec3( 1e-5 ) ), hN = normal;
    float ndv = clamp( dot( hN, hV ), 0.0, 1.0 ), fres = pow( max( 1.0 - ndv, 0.0001 ), 3.0 );
    vec3 R = inverseTransformDirection( reflect( -hV, hN ), viewMatrix );
    if ( hm == 1.0 || hm == 2.0 ) {
      vec3 env = mix( vec3( 0.28, 0.24, 0.22 ), mix( vec3( 0.66, 0.7, 0.82 ), vec3( 1.0, 0.95, 0.86 ), clamp( R.y, 0.0, 1.0 ) ), smoothstep( -0.3, 0.25, R.y ) );
      float sun = pow( max( dot( R, uSun ), 0.0001 ), 40.0 );
      totalEmissiveRadiance += ( env * 0.62 + vec3( 2.2, 1.9, 1.4 ) * sun ) * diffuseColor.rgb * ( hm == 2.0 ? 1.2 : 0.95 );
    }
    if ( hm == 3.0 ) totalEmissiveRadiance += diffuseColor.rgb * pow( max( 1.0 - ndv, 0.0001 ), 2.0 ) * 0.35;
    totalEmissiveRadiance += uRim * fres * ( hm == 3.0 ? 0.55 : 0.28 ) * smoothstep( 0.05, 0.35, vMask.y );
  }`);
    };
    m.customProgramCacheKey = () => 'heroes54';
    heroMats.set(key, m); clones.push([baseMat, m]); stats.materials = heroMats.size;
    return m;
  }
  function sync() { for (const [b, m] of clones) if (b.map !== m.map) { m.map = b.map; m.needsUpdate = true; } }

  function patchInstantiate() {
    if (typeof ArenaCharacterModels === 'undefined' || !ArenaCharacterModels || ArenaCharacterModels.__heroes54) return !!(typeof ArenaCharacterModels !== 'undefined' && ArenaCharacterModels);
    const orig = ArenaCharacterModels.instantiate;
    ArenaCharacterModels.instantiate = function (id, team, parent, opts) {
      const rig = orig.call(this, id, team, parent, opts);
      try {
        const mesh = rig.meshes[0], g = mesh.geometry, mask = MASKS.get(rig.modelId);
        if (!g.attributes.aMask && mask && mask.length / 2 === g.attributes.position.count) g.setAttribute('aMask', new T.Float32BufferAttribute(mask, 2));
        if (g.attributes.aMask) { mesh.material = heroMaterial(mesh.material, team ? 1 : 0); stats.units++; }
        sync();
      } catch (e) { console.warn('Heroes 5.4 material skipped', e); }
      return rig;
    };
    ArenaCharacterModels.__heroes54 = true; return true;
  }
  if (!patchInstantiate()) document.addEventListener('DOMContentLoaded', patchInstantiate, { once: true });
  // keep shared atlas in sync once it arrives (cheap: a handful of materials)
  if (typeof ArenaEnvironment3D !== 'undefined' && ArenaEnvironment3D) {
    const original = ArenaEnvironment3D.build;
    ArenaEnvironment3D.build = function (scene) { const base = original.call(this, scene); return { root: base.root, update(t, st) { base.update(t, st); sync(); } }; };
  }
})();
