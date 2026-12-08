'use strict';
/* Crystal Dominion 3.2 — arena world identity (visual layer only; geometry, colliders, paths, towers,
   crystal position and battle rules are untouched).
   Problem fixed: the 4.5–5.3 art passes (winter snow overlay, snow-meadow terrain, sandstone flagstones)
   painted one identical winter arena over every world, so the five worlds offered in the menu looked the
   same in battle. This layer gives each world its own ground palette, foliage, crystal light and motes,
   and keeps the winter dressing (snow overlay, snowfall, garlanded fir, lanterns) for the Frost Kingdom only.
   Cost: one canvas recolour (~1M px) when the world changes, 0 extra draw calls. ?worlds=0 disables it. */
(() => {
  const params = new URLSearchParams(location.search);
  if (params.get('worlds') === '0' || typeof ArenaEnvironment3D === 'undefined' || !ArenaEnvironment3D || typeof ArenaArt3D === 'undefined' || !ArenaArt3D || typeof THREE === 'undefined') return;
  const T = THREE, A = ArenaArt3D, original = ArenaEnvironment3D.build;
  // meadow: what the snow becomes; stone/k: path stone tint and strength; snow: keep the winter layer.
  const WORLDS = {
    royal:  { meadow: '#8f7aac', stone: '#e3c98f', k: .55, bush: ['#4f7a52', '#5d8a5c', '#446c48'], cap: '#f3c6dc', crystal: ['#ffe9b8', '#e8a948'], mote: '#ffe2a8', snow: false },
    forest: { meadow: '#5c8c4a', stone: '#6f8273', k: .9, bush: ['#2f6b3a', '#3c7d40', '#275c33'], cap: '#e9dd8c', crystal: ['#c4ffd2', '#33d17f'], mote: '#d4ff9c', snow: false },
    frost:  { meadow: null, stone: null, k: 0, bush: null, cap: null, crystal: null, mote: null, snow: true },
    ember:  { meadow: '#3a2b2f', stone: '#93604a', k: .78, bush: ['#3b2a2a', '#4a3030', '#33262a'], cap: '#ff9a52', crystal: ['#ffd08a', '#ff5a1f'], mote: '#ffae62', snow: false },
    sky:    { meadow: '#7ea8de', stone: '#eef2fa', k: .9, bush: ['#cfe0f6', '#bcd3f0', '#dfeafa'], cap: '#f4f8ff', crystal: ['#f0f8ff', '#8ccfff'], mote: '#fff1c6', snow: false }
  };
  const stats = { ready: false, world: '', recolours: 0, ms: 0, terrain: false, winter: false, shrubs: 0, crystals: 0, motes: false };
  window.CDWorlds60 = { worlds: Object.keys(WORLDS), stats: () => ({ ...stats }) };
  const rgb = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const lum = c => (.299 * c[0] + .587 * c[1] + .114 * c[2]) / 255;

  // Recolour the generated terrain once per world change: snow-like pixels (bright, unsaturated, cool) take the
  // world's meadow colour with their original shading; everything else (flagstones, rocks, grass) is pulled
  // toward the world's stone tint. Alpha is preserved, so the cleared-path layout stays pixel-identical.
  function recolour(src, p) {
    const t0 = performance.now(), c = document.createElement('canvas');
    c.width = src.width; c.height = src.height;
    const g = c.getContext('2d'); g.drawImage(src, 0, 0);
    const img = g.getImageData(0, 0, c.width, c.height), d = img.data;
    const M = rgb(p.meadow), S = rgb(p.stone), sl = lum(S), k = p.k;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], gg = d[i + 1], b = d[i + 2], mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), l = (.299 * r + .587 * gg + .114 * b) / 255;
      if ((mx - mn) < 42 && l > .5 && b >= r - 6) {
        const f = l / .8;
        d[i] = Math.min(255, M[0] * f); d[i + 1] = Math.min(255, M[1] * f); d[i + 2] = Math.min(255, M[2] * f);
      } else if (k > 0) {
        const f = l / sl;
        d[i] = r + (Math.min(255, S[0] * f) - r) * k; d[i + 1] = gg + (Math.min(255, S[1] * f) - gg) * k; d[i + 2] = b + (Math.min(255, S[2] * f) - b) * k;
      }
    }
    g.putImageData(img, 0, 0);
    stats.recolours++; stats.ms = Math.round(performance.now() - t0);
    return c;
  }

  function dress(base) {
    const root = base.root;
    let terrain = null, winter = null, bush = null, cap = null, motes = null;
    const crystals = [], snowMats = [];
    root.traverse(o => {
      if (!terrain && o.isMesh && o.renderOrder === -1 && o.scale.x === 360 && o.scale.y === 560 && o.material && o.material.map && o.material.map.image) terrain = o;
      if (!winter && o.isGroup && o.name === 'Winter 4.5') winter = o;
      if (o.isPoints && o.parent && o.parent.name === 'Arena 5.3') motes = o;
      if (o.isMesh && o.material && o.material.emissive && o.parent && o.parent.name === 'Arena 5.3' && o.material.emissiveIntensity > 1) crystals.push(o);
      if (o.isMesh && o.parent && o.parent.name === 'Arena 5.3') for (const m of [].concat(o.material || [])) if (m && m.color && m.color.r > .85 && m.color.g > .85 && m.color.b > .85 && !snowMats.includes(m)) snowMats.push(m);
    });
    const premium = root.getObjectByName('Premium 5.0');
    if (premium) for (const o of premium.children) if (o.isInstancedMesh && o.geometry && o.geometry.type === 'IcosahedronGeometry') { if (!bush) bush = o; else if (!cap) cap = o; }
    const originalImage = terrain ? terrain.material.map.image : null;
    const capColor = cap ? cap.material.color.clone() : null, moteColor = motes ? motes.material.color.clone() : null;
    const snowBase = snowMats.map(m => m.color.clone());
    const crystalBase = crystals.map(m => [m.material.color.clone(), m.material.emissive.clone()]);
    const bushBase = bush && bush.instanceColor ? Float32Array.from(bush.instanceColor.array) : null;
    stats.terrain = !!terrain; stats.winter = !!winter; stats.shrubs = bush ? bush.count : 0; stats.crystals = crystals.length; stats.snowProps = snowMats.length; stats.motes = !!motes;
    let applied = '', recoloured = null;
    function apply(key) {
      const p = WORLDS[key] || WORLDS.royal;
      if (winter) winter.visible = p.snow;
      if (terrain && originalImage) {
        if (recoloured && recoloured.key !== key) recoloured = null;           // keep one recoloured canvas at a time
        const image = p.meadow ? (recoloured || (recoloured = Object.assign(recolour(originalImage, p), { key }))) : originalImage;
        if (terrain.material.map.image !== image) { terrain.material.map.image = image; terrain.material.map.needsUpdate = true; }
      }
      if (bush && bush.instanceColor && bushBase) {
        const col = new T.Color();
        for (let i = 0; i < bush.count; i++) {
          if (p.bush) { col.copy(A.lin(p.bush[i % 3])); bush.instanceColor.setXYZ(i, col.r, col.g, col.b); }
          else bush.instanceColor.setXYZ(i, bushBase[i * 3], bushBase[i * 3 + 1], bushBase[i * 3 + 2]);
        }
        bush.instanceColor.needsUpdate = true;
      }
      if (cap && capColor) cap.material.color.copy(p.cap ? A.lin(p.cap) : capColor);
      snowMats.forEach((m, i) => m.color.copy(p.cap ? A.lin(p.cap) : snowBase[i]));
      crystals.forEach((m, i) => { m.material.color.copy(p.crystal ? A.lin(p.crystal[0]) : crystalBase[i][0]); m.material.emissive.copy(p.crystal ? A.lin(p.crystal[1]) : crystalBase[i][1]); });
      if (motes && moteColor) motes.material.color.copy(p.mote ? A.lin(p.mote) : moteColor);
      applied = key; stats.world = key;
    }
    const pick = () => (window.CDRoyal && window.CDRoyal.selected && window.CDRoyal.selected()) || 'royal';
    apply(pick());
    window.CDWorlds60.root = root;      // read-only handle for QA probes
    stats.ready = true;
    return { root, update(t, state) { base.update(t, state); const k = pick(); if (k !== applied) apply(k); } };
  }

  ArenaEnvironment3D.build = function (scene) {
    const base = original.call(this, scene);
    try { return dress(base); } catch (e) { console.warn('Worlds 6.0 fallback:', e); return base; }
  };
})();
