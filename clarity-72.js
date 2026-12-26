'use strict';
/* Crystal Dominion 6.0 — battlefield clarity: the ground steps back, sides are told apart at a glance.
   1) the ground picture is calmed once per realm (darker margins with less contrast, slightly darker lanes): no extra draw call;
   2) every tower wears its side's colour on the roof (own blue, enemy violet): one small mesh per tower;
   3) drifting snow and motes are thinner, so they do not compete with fighters.
   Visual only. Loaded after citadel-38.js, winter-45.js and before realms-66.js (which calls CDClarity.bake). */
const CDClarity = typeof THREE !== 'undefined' && typeof ArenaArt3D !== 'undefined' && ArenaArt3D ? (() => {
  const A = ArenaArt3D, T = A.T, on = new URLSearchParams(location.search).get('clarity') !== '0', stats = { on, baked: '', bakeMs: 0, roofs: 0 };
  const MARGIN = { royal: [.76, .42], void: [.72, .42], sky: [.78, .4], frost: [.76, .45], forest: [.8, .32], ember: [.82, .3] };   // [brightness, contrast removed]
  function bake(image, key) {
    if (!on || !image || !image.width) return image;
    try {
      const t0 = performance.now(), w = image.width, h = image.height, sw = 66, sh = Math.round(66 * h / w), [dim, flat] = MARGIN[key] || [.8, .35];
      const small = document.createElement('canvas'); small.width = sw; small.height = sh; const sg = small.getContext('2d'); sg.drawImage(image, 0, 0, sw, sh);
      const s = sg.getImageData(0, 0, sw, sh), d = s.data, lum = new Float32Array(sw * sh); let min = 1, max = 0;
      for (let i = 0; i < lum.length; i++) { const L = (d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11) / 255; lum[i] = L; min = Math.min(min, L); max = Math.max(max, L); }
      const lo = min + (max - min) * .42, hi = min + (max - min) * .66;
      let r = 0, g = 0, b = 0, n = 0;
      for (let i = 0; i < lum.length; i++) { const k = Math.max(0, Math.min(1, (lum[i] - lo) / (hi - lo))), m = k * k * (3 - 2 * k); if (m < .3) { r += d[i * 4]; g += d[i * 4 + 1]; b += d[i * 4 + 2]; n++; } lum[i] = m; }
      n = n || 1; const avg = [r / n, g / n, b / n].map(v => Math.round(v * dim));
      // margins: average colour, stronger where there is no lane; lanes: a light shade only
      for (let i = 0; i < lum.length; i++) { const m = lum[i]; d[i * 4] = avg[0]; d[i * 4 + 1] = avg[1]; d[i * 4 + 2] = avg[2]; d[i * 4 + 3] = Math.round(255 * (1 - m) * flat); }
      sg.putImageData(s, 0, 0);
      const out = document.createElement('canvas'); out.width = w; out.height = h; const og = out.getContext('2d'); og.drawImage(image, 0, 0);
      const veil = document.createElement('canvas'); veil.width = sw; veil.height = sh; const vg = veil.getContext('2d'), v = vg.createImageData(sw, sh);
      for (let i = 0; i < lum.length; i++) { v.data[i * 4] = 16; v.data[i * 4 + 1] = 12; v.data[i * 4 + 2] = 34; v.data[i * 4 + 3] = Math.round(255 * ((1 - lum[i]) * (1 - dim) + lum[i] * .13)); }
      vg.putImageData(v, 0, 0); og.imageSmoothingEnabled = true; og.imageSmoothingQuality = 'high';
      og.drawImage(small, 0, 0, w, h); og.drawImage(veil, 0, 0, w, h);
      stats.baked = key; stats.bakeMs = Math.round(performance.now() - t0); return out;
    } catch (e) { console.warn('Clarity 6.0: ground kept as is.', e && e.message); return image; }
  }
  /* ---------------- roofs ---------------- */
  const COL = [['#1c7fc4', '#0f4f86', '#8fe6ff'], ['#8431c4', '#531c86', '#e6b0ff']];
  const roof = (team, core) => A.texture(256, 256, (g, w, h) => {
    const [c, dark, light] = COL[team]; g.fillStyle = c; g.fillRect(0, 0, w, h);
    const s = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * .72); s.addColorStop(0, light + '55'); s.addColorStop(.5, c + '00'); s.addColorStop(1, dark); g.fillStyle = s; g.fillRect(0, 0, w, h);
    for (let i = 0; i < w; i += 8) { g.fillStyle = i % 16 ? '#00000010' : '#ffffff0c'; g.fillRect(i, 0, 4, h); }
    g.strokeStyle = '#f0c260'; g.lineWidth = core ? 13 : 16; const poly = (r, k, a0) => { g.beginPath(); for (let i = 0; i <= k; i++) { const a = a0 + i * Math.PI * 2 / k; g[i ? 'lineTo' : 'moveTo'](w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); } g.stroke(); };
    if (core) { g.strokeRect(12, 12, w - 24, h - 24); g.lineWidth = 4; g.strokeStyle = light; g.strokeRect(32, 32, w - 64, h - 64); } else { poly(w * .46, 8, Math.PI / 8); g.lineWidth = 5; g.strokeStyle = light; poly(w * .36, 8, Math.PI / 8); }
    g.fillStyle = '#f0c260'; for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2, r = w * (core ? .52 : .3); g.save(); g.translate(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); g.rotate(a); g.fillRect(-8, -8, 16, 16); g.restore(); }
  });
  const mats = {}, side = new T.CircleGeometry(16.2, 8, Math.PI / 8), core = new T.PlaneGeometry(57, 57);
  const mat = (team, king) => mats[team + (king ? 'k' : 's')] || (mats[team + (king ? 'k' : 's')] = new T.MeshStandardMaterial({ map: roof(team, king), roughness: .85, metalness: 0, emissive: A.lin(COL[team][0]), emissiveIntensity: .1 }));
  if (on && typeof ArenaTowers3D !== 'undefined' && ArenaTowers3D) {
    const old = ArenaTowers3D.build;
    ArenaTowers3D.build = function (t) {
      const o = old.call(this, t);
      try {
        const m = new T.Mesh(t.king ? core : side, mat(t.team ? 1 : 0, !!t.king)); m.rotation.x = -Math.PI / 2; m.position.y = t.king ? 53.9 : 51.3; m.receiveShadow = true; m.castShadow = false; m.name = 'Roof 6.0'; o.root.add(m); stats.roofs++;
        const up = o.update; o.update = function (time, dt, cam, hit) { m.visible = t.hp > 0; return up.call(this, time, dt, cam, hit); };
      } catch (e) { console.warn('Clarity 6.0: roof skipped.', e && e.message); }
      return o;
    };
  }
  if (on && typeof ArenaEnvironment3D !== 'undefined' && ArenaEnvironment3D) {
    const old = ArenaEnvironment3D.build;
    ArenaEnvironment3D.build = function (scene) {
      const env = old.call(this, scene);
      try { env.root.traverse(o => { if (o.isPoints && o.material && o.material.isPointsMaterial && o.parent && /Winter|Arena 5\.3/.test(o.parent.name)) { o.material.opacity *= .45; } }); } catch (_) { }
      return env;
    };
  }
  return { bake, stats: () => ({ ...stats }) };
})() : null;
if (typeof window !== 'undefined') window.CDClarity = CDClarity;
