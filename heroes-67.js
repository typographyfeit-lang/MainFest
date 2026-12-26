'use strict';
/* Crystal Dominion 4.5 — Hero models 6.7.
   1) Loads the new hero GLBs (script placed before kingdom-scene-35.js, which preloads the guardian look at start-up) ({id}-hero-67, guardian-{skin}-67) in place of the older unit models, with a silent
      fallback to the previous chain when a file is missing or cannot be decoded (the game never loses its units).
   2) Hero material: one shared PBR atlas (hero-atlas-67.webp, 4×4 material tiles). Roughness / metalness / glow
      come from the tile a vertex maps to (resolved in the vertex shader), metal gets a cheap fake environment
      reflection, and every unit gets a thin team-coloured rim light for readability.
   Visual only: never touches unit stats, colliders or the simulation. */
const CDHeroes67 = typeof THREE !== 'undefined' && typeof ArenaArt3D !== 'undefined' && ArenaArt3D ? (() => {
  const A = ArenaArt3D, T = A.T, params = new URLSearchParams(location.search);
  const enabled = params.get('heroes') !== '0';
  const IDS = ['guard', 'archer', 'colossus', 'imp', 'mage', 'hounds', 'swarm', 'brute'], NEW = ['priest', 'gryphon', 'wall', 'summoner'], SKINS = ['titan', 'dragon', 'phoenix', 'frost'];
  const map = {};
  // royal-scene-37 wraps the loader later (outer) and renames '-unit' to '-imperial-37', so both names map here.
  for (const id of IDS) { map[id + '-unit'] = id + '-hero-67'; map[id + '-imperial-37'] = id + '-hero-67'; }
  for (const id of NEW) map[id + '-unit'] = id + '-hero-72';   // 6.0 characters (same workshop, same atlas)
  for (const s of SKINS) map['guardian-' + s + '-35'] = 'guardian-' + s + '-67';
  const stats = { loaded: [], fallback: [], materials: 0 };

  // The new files need the 6.7 decoder (compact accessors) and the 6.7 character loader (translation tracks, LODs).
  const ready = () => typeof ArenaBinary !== 'undefined' && ArenaBinary && ArenaBinary.compact === true &&
    typeof ArenaCharacterModels !== 'undefined' && ArenaCharacterModels && ArenaCharacterModels.heroReady === true;
  if (enabled && typeof ArenaBinary !== 'undefined' && ArenaBinary) {
    const inner = ArenaBinary.load;
    ArenaBinary.load = async function (name) {
      const hero = map[name];
      if (hero && ready()) {
        try { const data = await inner.call(this, hero); stats.loaded.push(hero); return data; }
        catch (e) { stats.fallback.push(hero + ': ' + (e && e.message || e)); console.info('Hero 6.7 fallback:', hero, e && e.message); }
      }
      return inner.call(this, name);
    };
  }

  /* ---------------- material ---------------- */
  // rough, metal, glow per atlas tile (same order as the workshop's TILES table)
  const TILE = [[.34, .9, 0], [.3, .94, 0], [.9, 0, 0], [.62, 0, 0], [.56, 0, 0], [.96, 0, 0], [.9, 0, 0], [.74, 0, 0],
                [.5, 0, 0], [.16, .1, .3], [.42, .22, 0], [.82, 0, 0], [.42, .72, 0], [.5, .85, 0], [.46, .2, 0], [.62, 0, 1]];
  const uTile = { value: TILE.map(t => new T.Vector3(t[0], t[1], t[2])) }, uSun = { value: new T.Vector3(-.45, .75, .5).normalize() };
  const RIM = [A.lin(A.C.team[0]), A.lin(A.C.team[1])];
  let atlas = null;
  function texture() {
    if (atlas) return atlas;
    const c = document.createElement('canvas'); c.width = c.height = 4; const g = c.getContext('2d'); g.fillStyle = '#d6d6d6'; g.fillRect(0, 0, 4, 4);
    atlas = new T.Texture(c); atlas.flipY = false; atlas.encoding = T.sRGBEncoding; atlas.anisotropy = 4; atlas.needsUpdate = true;
    const img = new Image();
    img.onload = () => { atlas.image = img; atlas.needsUpdate = true; stats.atlas = img.width; };
    img.onerror = () => { stats.atlas = 'missing'; };
    img.src = 'hero-atlas-67.webp?v=67';
    return atlas;
  }
  const mats = new Map();
  function material(team, rank = 0, tint = null) {
    const tk = tint && tint.key && /^#[0-9a-f]{6}$/i.test(tint.color) ? tint.key : '';
    const key = team + ':' + rank + ':' + tk;
    if (mats.has(key)) return mats.get(key);
    const m = new T.MeshStandardMaterial({ skinning: true, vertexColors: true, map: texture(), roughness: .7, metalness: 0, color: A.lin('#ffffff') });
    if (rank > 0) m.color.copy(A.lin(rank === 2 ? '#fff1d2' : '#fff8ea'));
    if (tk) { m.color.copy(A.lin(tint.color)); if (/^#[0-9a-f]{6}$/i.test(tint.glow || '')) { m.emissive.copy(A.lin(tint.glow)); m.emissiveIntensity = .5; } }
    const uRim = { value: (RIM[team] || RIM[0]).clone() }, uRank = { value: rank };
    m.onBeforeCompile = s => {
      s.uniforms.uTile = uTile; s.uniforms.uSun = uSun; s.uniforms.uRim = uRim; s.uniforms.uRank = uRank;
      s.vertexShader = 'uniform vec3 uTile[16];\nvarying vec3 vTile;\n' + s.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
  {
    vec2 hc = floor( uv * 4.0 ); float ti = hc.x + hc.y * 4.0; vTile = uTile[ 0 ];
    for ( int k = 0; k < 16; k ++ ) { if ( abs( float( k ) - ti ) < 0.5 ) vTile = uTile[ k ]; }
  }`);
      s.fragmentShader = 'uniform vec3 uRim;\nuniform vec3 uSun;\nuniform float uRank;\nvarying vec3 vTile;\n' + s.fragmentShader
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  float hLum = 0.6;
  #ifdef USE_MAP
    hLum = dot( texelColor.rgb, vec3( 0.299, 0.587, 0.114 ) );
  #endif
  roughnessFactor = clamp( vTile.x * ( 1.22 - 0.42 * hLum ), 0.07, 1.0 );`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
  metalnessFactor = vTile.y;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  {
    vec3 hV = normalize( vViewPosition + vec3( 1e-5 ) ), hN = normal;
    float ndv = clamp( dot( hN, hV ), 0.0, 1.0 ), fres = pow( max( 1.0 - ndv, 0.0001 ), 3.0 );
    vec3 R = inverseTransformDirection( reflect( -hV, hN ), viewMatrix );
    vec3 env = mix( vec3( 0.26, 0.22, 0.24 ), mix( vec3( 0.62, 0.68, 0.84 ), vec3( 1.0, 0.94, 0.84 ), clamp( R.y, 0.0, 1.0 ) ), smoothstep( -0.35, 0.3, R.y ) );
    float sun = pow( max( dot( R, uSun ), 0.0001 ), 48.0 );
    totalEmissiveRadiance += ( env * ( 0.5 + 0.12 * uRank ) + vec3( 2.3, 2.0, 1.5 ) * sun ) * diffuseColor.rgb * vTile.y * ( 1.0 - 0.45 * roughnessFactor );
    totalEmissiveRadiance += diffuseColor.rgb * vTile.z * ( 0.9 + 0.5 * fres );
    totalEmissiveRadiance += uRim * fres * 0.45;
  }`);
    };
    m.customProgramCacheKey = () => 'hero67';
    mats.set(key, m); stats.materials = mats.size;
    return m;
  }
  /* ---------------- weapon trails (medium/high quality): short additive ribbon around the strike ---------------- */
  const N = 9, trails = new Map(), pool = [], trailMats = [null, null], va = new T.Vector3(), vb = new T.Vector3();
  const level = () => { try { return window.CDPerformance && window.CDPerformance.level ? window.CDPerformance.level() : 1; } catch (_) { return 1; } };
  function trailMat(team) {
    if (!trailMats[team]) trailMats[team] = new T.MeshBasicMaterial({ color: A.lin(A.C.team[team] || '#ffffff'), vertexColors: true, transparent: true, depthWrite: false,
      blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false });
    return trailMats[team];
  }
  function make() {
    const g = new T.BufferGeometry(), pos = new Float32Array(N * 6), col = new Float32Array(N * 6), idx = [];
    for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('color', new T.BufferAttribute(col, 3)); g.setIndex(idx);
    g.attributes.position.usage = T.DynamicDrawUsage; g.attributes.color.usage = T.DynamicDrawUsage;
    const mesh = new T.Mesh(g, trailMat(0)); mesh.frustumCulled = false; mesh.renderOrder = 6;
    return { mesh, pos, col, n: 0, fade: 1 };
  }
  function end(key) { const t = trails.get(key); if (!t) return; trails.delete(key); if (t.mesh.parent) t.mesh.parent.remove(t.mesh); pool.push(t); stats.trails = trails.size; }
  function paint(t) {
    for (let i = 0; i < N; i++) {
      const k = i < t.n ? (1 - i / (N - 1)) * t.fade : 0, kk = k * k;
      t.col.set([kk * .5, kk * .5, kk * .5, kk * 1.9, kk * 1.9, kk * 1.9], i * 6);
    }
    t.mesh.geometry.attributes.color.needsUpdate = true; t.mesh.geometry.attributes.position.needsUpdate = true;
  }
  // key: unit object; active: weapon is in its swing; parent: world-space group for the ribbon
  function trail(key, rig, team, active, dt, parent) {
    let t = trails.get(key);
    if (!rig || !rig.trail || !parent || level() < 1) { if (t) end(key); return; }
    if (!active) { if (t) { t.fade -= dt * 7; if (t.fade <= 0) end(key); else paint(t); } return; }
    if (!t) { t = pool.pop() || make(); t.n = 0; trails.set(key, t); stats.trails = trails.size; t.mesh.material = trailMat(team ? 1 : 0); parent.add(t.mesh); }
    t.fade = 1;
    rig.trail.bone.updateWorldMatrix(true, false);
    va.copy(rig.trail.a).applyMatrix4(rig.trail.bone.matrixWorld); vb.copy(rig.trail.b).applyMatrix4(rig.trail.bone.matrixWorld);
    parent.worldToLocal(va); parent.worldToLocal(vb);
    t.pos.copyWithin(6, 0, (N - 1) * 6); t.pos[0] = va.x; t.pos[1] = va.y; t.pos[2] = va.z; t.pos[3] = vb.x; t.pos[4] = vb.y; t.pos[5] = vb.z;
    if (t.n === 0) for (let i = 1; i < N; i++) t.pos.copyWithin(i * 6, 0, 6);
    t.n = Math.min(N, t.n + 1); paint(t);
  }
  const debugTrails = () => [...trails.values()].map(t => ({ n: t.n, fade: +t.fade.toFixed(2), attached: !!t.mesh.parent, tip: Array.from(t.pos.slice(3, 6)).map(v => +v.toFixed(1)), base: Array.from(t.pos.slice(0, 3)).map(v => +v.toFixed(1)) }));
  return { material, trail, trailEnd: end, debugTrails, stats: () => ({ ...stats, enabled, ready: ready(), trails: trails.size }) };
})() : null;
