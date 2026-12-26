'use strict';
/* Crystal Dominion 4.4 — Realms: each arena becomes its own world (visual layer only).
   Replaces the 3.2 recolour pass (worlds-60.js). Field size, paths, towers, bridges, the crystal, colliders and battle
   rules are untouched: everything added is either flat on the ground, low ground cover, at the field fringe, or high
   in the air, and nothing collides.
   Per world: ground repaint (meadow surface + path stone, from the original terrain mask), the rift recoloured by a
   gradient map (lava → energy / river / ice water / cloud abyss / void), a prop kit built from InstancedMesh (one draw
   call per prop type), animated ground decals (shader), one GPU-animated particle system, a light/background grade,
   and one signature ambient event. Kits are built lazily for the selected world only; the previous kit is disposed.
   Quality: CDPerformance.level() 0/1/2 (low / medium / high) scales particle and prop counts. ?realms=0 disables. */
(() => {
  const params = new URLSearchParams(location.search);
  if (params.get('realms') === '0' || typeof ArenaEnvironment3D === 'undefined' || !ArenaEnvironment3D || typeof ArenaArt3D === 'undefined' || !ArenaArt3D || typeof THREE === 'undefined') return;
  const T = THREE, A = ArenaArt3D, TAU = Math.PI * 2, original = ArenaEnvironment3D.build;
  const W = 360, H = 560, RY = 280, SEAL = 54;
  const TOWERS = [[53, 391, 40], [307, 391, 40], [180, 508, 54], [53, 169, 40], [307, 169, 40], [180, 52, 54]];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const level = () => Math.max(0, Math.min(2, window.CDPerformance?.level?.() ?? (params.get('quality') === 'high' ? 2 : params.get('quality') === 'low' ? 0 : 1)));

  /* ------------------------------------------------------------------ the six realms */
  const REALMS = {
    royal: {
      name: 'Кристальное святилище', short: 'Святилище', story: 'Древнее место силы. Кристаллы растут из тёмного песка, руны хранят свет, по разлому течёт бирюзовая энергия.',
      tags: ['Кристаллы', 'Руны', 'Энергия'], accent: '#3fd8c6', feature: 'Волна силы: кристаллы разом вспыхивают',
      meadow: 'crystalsand', stone: '#efe2c2', k: .5, pathFx: 'inlay', stoneGrad: ['#4a4262', '#cfc3aa', '#fff8ea', .55], glowTrail: '#3fe6d6',
      rift: ['#05262f', '#19c9bd', '#eafffb', .96], lips: '#2a2f4e',
      bush: ['#3b6e78', '#2f5f6a', '#4a8088'], cap: '#bff7ff', crystal: ['#d8fffb', '#19c9bd'], mote: '#a8fff4', winter: false,
      light: { key: '#fff3e2', keyI: 1, fill: '#9ff7ee', fillI: 1.15, hemi: '#dff6ff', ground: '#c9d6ff', hemiI: 1, bg: '#101a33' }
    },
    forest: {
      name: 'Изумрудные земли', short: 'Изумруд', story: 'Древний магический лес: густые травы, светящиеся грибы, тихие пруды и изумрудная река вместо огня.',
      tags: ['Луга', 'Река', 'Светлячки'], accent: '#5fe07a', feature: 'Светлячки и колышущиеся травы',
      meadow: 'grass', stone: '#8d9a80', k: .72, pathFx: 'moss', stoneGrad: ['#2c3828', '#7f8f6e', '#dce6c6', .62], glowTrail: '#7cff8a',
      rift: ['#062a1e', '#2aa679', '#dcffe9', .95], lips: '#2b3a2c',
      bush: ['#2f6b3a', '#3c7d40', '#275c33'], cap: '#e9dd8c', crystal: ['#d6ffd9', '#3fd17f'], mote: '#e8ff9c', winter: false,
      light: { key: '#fff2c4', keyI: 1.04, fill: '#b9ffcb', fillI: 1, hemi: '#e3ffd9', ground: '#bfe8a8', hemiI: 1.02, bg: '#0f2416' }
    },
    frost: {
      name: 'Ледяное королевство', short: 'Ледяное', story: 'Древнее северное королевство: снег, праздничная ель, замёрзшие пруды и ледяная вода в разломе.',
      tags: ['Снегопад', 'Лёд', 'Ветер'], accent: '#9fdcff', feature: 'Порывы снежного ветра',
      meadow: null, stone: '#d3e3f2', k: .38, pathFx: 'frost', stoneGrad: ['#3e556e', '#a8c2da', '#f4f9ff', .55], glowTrail: '#9fdcff',
      rift: ['#0a2242', '#5fb4e6', '#f5fbff', .95], lips: '#6f86a0',
      bush: null, cap: null, crystal: ['#eaf8ff', '#7cc9ff'], mote: null, winter: true,
      light: { key: '#eef6ff', keyI: 1, fill: '#cfe4ff', fillI: 1.05, hemi: '#f0f7ff', ground: '#dfe9f7', hemiI: 1, bg: '#1b2a44' }
    },
    ember: {
      name: 'Пепельная крепость', short: 'Крепость', story: 'Заброшенная крепость после великой битвы: пепел, обугленные деревья и трещины, в которых ещё дышит огонь.',
      tags: ['Пепел', 'Трещины', 'Жаровни'], accent: '#ff8a3a', feature: 'Вспышки в раскалённых трещинах',
      meadow: 'ash', stone: '#6b5551', k: .82, pathFx: 'cracks', stoneGrad: ['#120a0a', '#4c3c3a', '#b4846a', .82], glowTrail: null,
      rift: null, lips: null,
      bush: ['#3b2a2a', '#4a3030', '#33262a'], cap: '#ff9a52', crystal: ['#ffd08a', '#ff5a1f'], mote: '#ffae62', winter: false,
      light: { key: '#ffcf9a', keyI: .96, fill: '#ff9c7e', fillI: .85, hemi: '#ffc2ab', ground: '#ff9a7a', hemiI: .88, bg: '#2a0d0a' }
    },
    sky: {
      name: 'Забытый храм', short: 'Храм', story: 'Затерянная цивилизация над облаками: белый мрамор, древние статуи, золотые руны и облачная бездна.',
      tags: ['Мрамор', 'Статуи', 'Облака'], accent: '#ffd98a', feature: 'Древние руны оживают',
      meadow: 'clouds', stone: '#f6f2e8', k: .72, pathFx: 'gold', stoneGrad: ['#7a86a8', '#e9e7e1', '#ffffff', .78], glowTrail: '#ffd98a',
      rift: ['#41558a', '#bcd0f6', '#ffffff', .97], lips: '#8a96b8',
      bush: ['#cfe0f6', '#bcd3f0', '#dfeafa'], cap: '#fff6dc', crystal: ['#fff8e0', '#f2c45a'], mote: '#fff1c6', winter: false,
      light: { key: '#fffaf0', keyI: 1.06, fill: '#e2ecff', fillI: 1.05, hemi: '#ffffff', ground: '#e8ecf8', hemiI: 1.08, bg: '#7d93c8' }
    },
    void: {
      name: 'Разлом пустоты', short: 'Пустота', story: 'Нестабильное измерение: звёздная бездна под ногами, парящие монолиты и фиолетовые разломы, которые медленно ползут по земле.',
      tags: ['Космос', 'Монолиты', 'Разломы'], accent: '#a46bff', feature: 'Движущиеся энергетические разломы',
      meadow: 'stars', stone: '#46405e', k: .86, pathFx: 'seams', stoneGrad: ['#0b0718', '#3c3458', '#ad9ce0', .86], glowTrail: '#b07cff',
      rift: ['#07020e', '#7b2dff', '#ffd0ff', .97], lips: '#1b1230',
      bush: ['#3a2a66', '#2c2052', '#4a3480'], cap: '#c9a8ff', crystal: ['#efdcff', '#9a4dff'], mote: '#d5b8ff', winter: false,
      light: { key: '#ddd0ff', keyI: .9, fill: '#b36dff', fillI: 1.25, hemi: '#c3b4ff', ground: '#8f7ad8', hemiI: .86, bg: '#08050f' }
    }
  };
  const ORDER = ['royal', 'forest', 'frost', 'ember', 'sky', 'void'];
  const stats = { ready: false, world: '', builds: 0, paintMs: 0, kitMs: 0, instances: 0, drawCalls: 0, particles: 0, level: 1, riftMats: 0, stoneMats: 0, meadowShare: 0 };
  window.CDRealms = { order: ORDER, info: Object.fromEntries(ORDER.map(k => [k, { name: REALMS[k].name, short: REALMS[k].short, story: REALMS[k].story, tags: REALMS[k].tags, accent: REALMS[k].accent, feature: REALMS[k].feature }])), stats: () => ({ ...stats }) };
  window.CDWorlds60 = window.CDWorlds60 || { worlds: ORDER, stats: () => ({ ...stats, ready: stats.ready }) };

  const hexRgb = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const lum = c => (.299 * c[0] + .587 * c[1] + .114 * c[2]) / 255;
  const lin = hex => A.lin(hex);
  const seeded = s => { let x = s >>> 0 || 1; return () => (x = (x * 1664525 + 1013904223) >>> 0) / 4294967296; };

  /* ------------------------------------------------------------------ ground surfaces (procedural tiles, 256²) */
  function tile(draw, seed) {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d'), r = seeded(seed);
    draw(g, r, 256);
    return g.getImageData(0, 0, 256, 256).data;
  }
  const blobs = (g, r, n, cols, rmin, rmax, alpha) => { for (let i = 0; i < n; i++) { const x = r() * 256, y = r() * 256, rad = rmin + r() * (rmax - rmin), col = cols[(r() * cols.length) | 0];
    for (const [dx, dy] of [[0, 0], [256, 0], [-256, 0], [0, 256], [0, -256]]) { const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad); gr.addColorStop(0, col.replace('A', alpha)); gr.addColorStop(1, col.replace('A', '0')); g.fillStyle = gr; g.fillRect(x + dx - rad, y + dy - rad, rad * 2, rad * 2); } } };
  const specks = (g, r, n, cols, s0, s1) => { for (let i = 0; i < n; i++) { g.fillStyle = cols[(r() * cols.length) | 0]; const s = s0 + r() * (s1 - s0); g.fillRect(r() * 256, r() * 256, s, s); } };
  const SURF = {
    crystalsand: (g, r) => {
      g.fillStyle = '#2b3566'; g.fillRect(0, 0, 256, 256);
      blobs(g, r, 26, ['rgba(52,78,128,A)', 'rgba(34,40,92,A)', 'rgba(40,98,120,A)'], 20, 60, '.55');
      g.strokeStyle = 'rgba(95,240,226,.16)'; g.lineWidth = 1;                       // faint hex lattice of the old sanctum
      for (let y = 0; y < 256 + 32; y += 32) for (let x = 0; x < 256 + 37; x += 37) { const ox = x + ((y / 32) % 2) * 18.5; g.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; g[k ? 'lineTo' : 'moveTo'](ox + Math.cos(a) * 14, y + Math.sin(a) * 14); } g.closePath(); g.stroke(); }
      specks(g, r, 260, ['#9ff6ff', '#d6fffb', '#7fb6ff', '#ffffff'], .8, 2.2);
    },
    grass: (g, r) => {
      g.fillStyle = '#3f7d33'; g.fillRect(0, 0, 256, 256);
      blobs(g, r, 22, ['rgba(64,122,50,A)', 'rgba(52,100,40,A)', 'rgba(98,150,64,A)'], 18, 52, '.6');
      for (let i = 0; i < 2200; i++) { const x = r() * 256, y = r() * 256, l = 2 + r() * 4, a = -Math.PI / 2 + (r() - .5) * .9;
        g.strokeStyle = ['#5f9e46', '#3f7432', '#6fae52', '#4a8a3c', '#7cbc5c'][(r() * 5) | 0]; g.lineWidth = .9; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
      specks(g, r, 70, ['#f6e27a', '#ffffff', '#f2a2c4', '#bfe8ff'], 1.2, 2.4);
    },
    ash: (g, r) => {
      g.fillStyle = '#3a3032'; g.fillRect(0, 0, 256, 256);
      blobs(g, r, 24, ['rgba(26,20,22,A)', 'rgba(74,60,58,A)', 'rgba(56,44,44,A)'], 16, 50, '.6');
      g.lineCap = 'round';
      for (let i = 0; i < 9; i++) { let x = r() * 256, y = r() * 256; const pts = [[x, y]]; for (let k = 0; k < 6; k++) { x += (r() - .5) * 46; y += (r() - .5) * 46; pts.push([x, y]); }
        const line = (col, w) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); pts.forEach(([a, b], j) => g[j ? 'lineTo' : 'moveTo'](a, b)); g.stroke(); };
        line('#140c0d', 3.2); line('rgba(255,104,26,.85)', 1.1); }
      specks(g, r, 140, ['#ff8a3a', '#ffb060', '#6a5a58', '#1d1516'], .8, 2);
    },
    clouds: (g, r) => {
      g.fillStyle = '#6f86c8'; g.fillRect(0, 0, 256, 256);
      blobs(g, r, 16, ['rgba(96,116,196,A)', 'rgba(132,112,200,A)'], 30, 70, '.65');
      blobs(g, r, 22, ['rgba(255,255,255,A)', 'rgba(226,234,255,A)'], 8, 24, '.6');
      specks(g, r, 60, ['#ffe6a0', '#ffffff', '#fff3cf'], .8, 1.8);
    },
    stars: (g, r) => {
      g.fillStyle = '#100a20'; g.fillRect(0, 0, 256, 256);
      blobs(g, r, 18, ['rgba(70,30,130,A)', 'rgba(26,48,120,A)', 'rgba(110,30,120,A)'], 24, 70, '.55');
      g.strokeStyle = 'rgba(150,90,255,.22)'; g.lineWidth = 1;
      for (let k = 0; k <= 256; k += 32) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 256); g.stroke(); g.beginPath(); g.moveTo(0, k); g.lineTo(256, k); g.stroke(); }
      specks(g, r, 360, ['#ffffff', '#cfe6ff', '#ffc8f4', '#a8b8ff'], .6, 1.6);
      specks(g, r, 30, ['#ffffff', '#e4d4ff'], 1.8, 2.8);
    }
  };
  const PATHFX = {
    inlay: (g, r) => { g.strokeStyle = 'rgba(40,200,190,.5)'; g.lineWidth = 1.3; for (let i = 0; i < 7; i++) { const x = r() * 256, y = r() * 256; g.beginPath(); g.arc(x, y, 6 + r() * 6, 0, TAU); g.stroke(); } specks(g, r, 40, ['rgba(240,200,110,.7)'], 1, 2); },
    moss: (g, r) => { blobs(g, r, 40, ['rgba(70,120,50,A)', 'rgba(90,140,60,A)'], 4, 12, '.55'); specks(g, r, 220, ['rgba(80,140,60,.7)', 'rgba(60,110,45,.7)'], .8, 1.8); },
    frost: (g, r) => { specks(g, r, 260, ['rgba(255,255,255,.65)', 'rgba(200,232,255,.6)'], .6, 1.6); blobs(g, r, 18, ['rgba(255,255,255,A)'], 6, 18, '.35'); },
    cracks: (g, r) => { g.lineCap = 'round'; for (let i = 0; i < 6; i++) { let x = r() * 256, y = r() * 256; const pts = [[x, y]]; for (let k = 0; k < 5; k++) { x += (r() - .5) * 34; y += (r() - .5) * 34; pts.push([x, y]); }
      const line = (col, w) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); pts.forEach(([a, b], j) => g[j ? 'lineTo' : 'moveTo'](a, b)); g.stroke(); }; line('rgba(20,10,10,.9)', 2.4); line('rgba(255,110,30,.9)', .9); } },
    gold: (g, r) => { g.strokeStyle = 'rgba(214,170,80,.55)'; g.lineWidth = 1.1; for (let i = 0; i < 5; i++) { const y = r() * 256; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(80, y + (r() - .5) * 30, 170, y + (r() - .5) * 30, 256, y); g.stroke(); } specks(g, r, 30, ['rgba(140,170,230,.6)'], 1, 2); },
    seams: (g, r) => { g.strokeStyle = 'rgba(170,100,255,.75)'; g.lineWidth = 1.2; for (let i = 0; i < 8; i++) { const x = r() * 256, y = r() * 256, l = 12 + r() * 30; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() < .5 ? l : 0), y + (r() < .5 ? 0 : l)); g.stroke(); } specks(g, r, 80, ['rgba(220,200,255,.6)'], .6, 1.4); }
  };

  /* Repaint the generated terrain: meadow pixels (the snow layer: bright, unsaturated, cool) take the realm surface,
     modulated by their original shading so ragged edges and soft shadows survive; path pixels are pulled to the realm
     stone and get a light overlay. Alpha is preserved, so the path layout stays pixel-identical. */
  let mask = null;
  function buildMask(src) {
    const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
    const g = c.getContext('2d'); g.drawImage(src, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data, m = new Uint8Array(c.width * c.height), shade = new Uint8Array(c.width * c.height);
    let n = 0;
    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      const r = d[i], gg = d[i + 1], b = d[i + 2], mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), l = (.299 * r + .587 * gg + .114 * b) / 255;
      if (d[i + 3] > 10 && (mx - mn) < 42 && l > .5 && b >= r - 6) { m[p] = 1; n++; }
      shade[p] = Math.min(255, l * 255);
    }
    stats.meadowShare = Math.round(n / m.length * 100) / 100;
    return { w: c.width, h: c.height, m, shade, data: d };
  }
  const meadowAt = (x, z) => { if (!mask) return false; const px = Math.round(x / W * (mask.w - 1)), py = Math.round(z / H * (mask.h - 1)); if (px < 0 || py < 0 || px >= mask.w || py >= mask.h) return false; return mask.m[py * mask.w + px] === 1; };
  function paint(src, p, key) {
    const t0 = performance.now(), w = mask.w, h = mask.h, c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), img = g.createImageData(w, h), o = img.data, d = mask.data;
    const surf = p.meadow ? tile(SURF[p.meadow], 6601 + key.length) : null, fx = p.pathFx ? tile((gg, r) => { gg.clearRect(0, 0, 256, 256); PATHFX[p.pathFx](gg, r); }, 6650 + key.length) : null;
    const SG = p.stoneGrad ? p.stoneGrad.slice(0, 3).map(hexRgb) : null, SGm = p.stoneGrad ? Math.min(1, p.stoneGrad[3] + .12) : 0;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
      const pi = i >> 2, ti = (((y & 255) << 8) | (x & 255)) << 2;
      let r = d[i], gg = d[i + 1], b = d[i + 2];
      if (mask.m[pi] && surf) {
        const f = .55 + .55 * (mask.shade[pi] / 255);            // original snow shading → soft relief on the new surface
        r = surf[ti] * f; gg = surf[ti + 1] * f; b = surf[ti + 2] * f;
      } else if (!mask.m[pi] && SG) {
        // path stone: luminance read through the realm's stone palette (same gradient as the 3D flagstones)
        const l = (.2126 * r + .7152 * gg + .0722 * b) / 255, t = l < .5 ? l * 2 : (l - .5) * 2, P0 = l < .5 ? SG[0] : SG[1], P1 = l < .5 ? SG[1] : SG[2];
        r += (P0[0] + (P1[0] - P0[0]) * t - r) * SGm; gg += (P0[1] + (P1[1] - P0[1]) * t - gg) * SGm; b += (P0[2] + (P1[2] - P0[2]) * t - b) * SGm;
        if (fx && fx[ti + 3]) { const a = fx[ti + 3] / 255 * .8; r += (fx[ti] - r) * a; gg += (fx[ti + 1] - gg) * a; b += (fx[ti + 2] - b) * a; }
      } else if (mask.m[pi] && !surf && fx && p.pathFx === 'frost') { /* frost keeps the original snow */ }
      o[i] = r < 0 ? 0 : r > 255 ? 255 : r; o[i + 1] = gg < 0 ? 0 : gg > 255 ? 255 : gg; o[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b; o[i + 3] = d[i + 3];
    }
    g.putImageData(img, 0, 0);
    stats.paintMs = Math.round(performance.now() - t0);
    return c;
  }

  /* ------------------------------------------------------------------ rift gradient map (one shared uniform set) */
  // Gradient map: the final colour's luminance is re-read through a 3-stop palette (dark → mid → light).
  // One uniform set per family (rift, stone), so a world change only updates uniforms — no recompiles.
  const gradSet = p => ({ [p + 'A']: { value: new T.Color() }, [p + 'B']: { value: new T.Color() }, [p + 'C']: { value: new T.Color() }, [p + 'Mix']: { value: 0 } });
  const RU = gradSet('uR'), SU = gradSet('uS');
  const setGrad = (U, p, g) => { if (g) { U[p + 'A'].value.set(g[0]); U[p + 'B'].value.set(g[1]); U[p + 'C'].value.set(g[2]); U[p + 'Mix'].value = g[3]; } else U[p + 'Mix'].value = 0; };
  function gradientMap(m, U = RU, p = 'uR') {
    if (!m || m.userData['grad' + p]) return;
    m.userData['grad' + p] = true;
    const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : null;
    const code = `
    { float lr = dot(gl_FragColor.rgb, vec3(.2126, .7152, .0722));
      vec3 gm = lr < .5 ? mix(${p}A, ${p}B, lr * 2.) : mix(${p}B, ${p}C, (lr - .5) * 2.);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, gm, ${p}Mix); }`;
    m.onBeforeCompile = function (sh, r) {
      if (prev) prev.call(this, sh, r);
      Object.assign(sh.uniforms, U);
      sh.fragmentShader = `uniform vec3 ${p}A; uniform vec3 ${p}B; uniform vec3 ${p}C; uniform float ${p}Mix;\n` + sh.fragmentShader.replace(/}\s*$/, code + '\n}');
    };
    m.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|realm-grad-' + p;
    m.needsUpdate = true;
    stats[p === 'uR' ? 'riftMats' : 'stoneMats']++;
  }

  /* ------------------------------------------------------------------ shared GPU materials */
  const TIME = { value: 0 }, EVENT = { value: 0 }, LEVEL = { value: 1 };
  const instPhase = `
    #ifdef USE_INSTANCING
      vec3 ip = instanceMatrix[3].xyz;
    #else
      vec3 ip = vec3(0.);
    #endif
    float phase = fract(sin(dot(ip.xz, vec2(12.9898, 78.233))) * 43758.5453);`;
  const decalVS = `varying vec2 vUv; varying float vPhase; uniform float uTime;
    void main(){ vUv = uv; ${instPhase} vPhase = phase;
      vec4 p = vec4(position, 1.);
      #ifdef USE_INSTANCING
        p = instanceMatrix * p;
      #endif
      gl_Position = projectionMatrix * modelViewMatrix * p; }`;
  function decal(kind, color, color2, opts = {}) {
    const FS = {
      // rune circle: two rings + rotating glyph ticks + slow pulse; uEvent adds a wave
      rune: `float r = length(vUv - .5) * 2., a = atan(vUv.y - .5, vUv.x - .5);
        float ring = smoothstep(.035, 0., abs(r - .86)) + smoothstep(.025, 0., abs(r - .6)) * .8;
        float glyph = step(.5, fract(a / 6.2832 * 18. + uTime * .03 * (vPhase < .5 ? 1. : -1.))) * smoothstep(.04, 0., abs(r - .73) - .05);
        float tri = smoothstep(.03, 0., abs(max(abs(vUv.x - .5) * 1.7 + (vUv.y - .5), -(vUv.y - .5) * 2.) - .28));
        float pulse = .55 + .45 * sin(uTime * 1.3 + vPhase * 6.28) + uEvent * 1.4;
        float al = (ring + glyph * .9 + tri * .7) * pulse * smoothstep(1., .9, r);
        gl_FragColor = vec4(mix(uC1, uC2, glyph) * al, al);`,
      // lava crack: texture-free branching crack via layered sines; random flashes per instance
      crack: `vec2 q = vUv - .5; float d = 1.;
        for (int i = 0; i < 4; i++) { float fi = float(i); float ang = fi * 1.7 + vPhase * 4.; vec2 dir = vec2(cos(ang), sin(ang));
          float t = dot(q, dir); float s = dot(q, vec2(-dir.y, dir.x)) - sin(t * 18. + fi + vPhase * 9.) * .03 - sin(t * 41. + fi * 3.) * .012;
          d = min(d, abs(s) + max(0., abs(t) - .42 + fi * .05)); }
        float core = smoothstep(.012, .0, d), halo = smoothstep(.06, .0, d);
        float flash = pow(max(0., sin(uTime * .7 + vPhase * 31.)), 24.) * 2.2 + uEvent * 1.6;
        float al = (core * (1. + flash) + halo * (.35 + flash * .5)) * smoothstep(.5, .38, length(q));
        gl_FragColor = vec4(mix(uC2, uC1, core) * al, al);`,
      // pond / frozen pond: soft rim, moving ripples, specular glints
      pond: `float r = length(vUv - .5) * 2.; if (r > 1.) discard;
        float edge = smoothstep(1., .82, r), rip = .5 + .5 * sin(r * 26. - uTime * 1.6 + vPhase * 6.);
        vec3 col = mix(uC1, uC2, smoothstep(.95, .2, r) * .6 + rip * .12);
        float glint = pow(max(0., sin((vUv.x + vUv.y) * 40. + uTime * .8 + vPhase * 9.)), 30.) * .6 * (1. - r);
        gl_FragColor = vec4(col + glint, edge * .9);`,
      // void rift: jagged energy streak slowly crawling along its length
      voidrift: `vec2 q = vUv - .5; float x = q.x * 2.;
        float j = sin(x * 9. + uTime * .9 + vPhase * 6.) * .06 + sin(x * 23. - uTime * 1.7) * .025 + sin(x * 47. + vPhase * 12.) * .012;
        float d = abs(q.y - j), core = smoothstep(.02, 0., d), halo = smoothstep(.16, 0., d);
        float crawl = .55 + .45 * sin(x * 6. - uTime * 1.2 + vPhase * 6.28) + uEvent * .9;
        float al = (core * 1.3 + halo * .45) * crawl * smoothstep(1., .65, abs(x));
        gl_FragColor = vec4(mix(uC2, uC1, core) * al, al);`
    };
    const add = kind !== 'pond';
    return new T.ShaderMaterial({
      uniforms: { uTime: TIME, uEvent: EVENT, uC1: { value: new T.Color(color) }, uC2: { value: new T.Color(color2 || color) } },
      vertexShader: decalVS, fragmentShader: `varying vec2 vUv; varying float vPhase; uniform float uTime; uniform float uEvent; uniform vec3 uC1; uniform vec3 uC2; void main(){ ${FS[kind]} }`,
      transparent: true, depthWrite: false, blending: add ? T.AdditiveBlending : T.NormalBlending, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
      ...opts
    });
  }
  /* Standard material with optional sway (grass, leaves) and float/bob/spin (shards, monoliths), driven by time only. */
  function animated(mat, mode, amp = 1) {
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = function (sh, r) {
      if (prev) prev.call(this, sh, r);
      sh.uniforms.uTime = TIME; sh.uniforms.uEvent = EVENT;
      sh.vertexShader = 'uniform float uTime; uniform float uEvent;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        ${instPhase}
        ${mode === 'sway' ? `float sw = (sin(uTime * 1.6 + phase * 6.28 + ip.x * .05) * .5 + sin(uTime * 2.7 + ip.z * .08) * .25) * ${amp.toFixed(2)} * (1. + uEvent * 2.);
          transformed.x += sw * max(0., position.y); transformed.z += sw * .4 * max(0., position.y);` : ''}
        ${mode === 'float' ? `float sp = uTime * (.25 + phase * .5); float cs = cos(sp), sn = sin(sp);
          transformed.xz = mat2(cs, -sn, sn, cs) * transformed.xz; transformed.y += sin(uTime * .9 + phase * 6.28) * ${amp.toFixed(2)};` : ''}`);
    };
    mat.customProgramCacheKey = () => 'realm-anim-' + mode + amp;
    return mat;
  }
  /* Particles: one Points object, positions animated entirely in the vertex shader. Modes: 0 rise, 1 fall, 2 wander, 3 swirl, 4 gust. */
  function particles(n, spec) {
    const g = new T.BufferGeometry(), pos = new Float32Array(n * 3), seed = new Float32Array(n * 4), r = seeded(spec.seed || 77);
    for (let i = 0; i < n; i++) { pos[i * 3] = r() * W; pos[i * 3 + 1] = r(); pos[i * 3 + 2] = r() * H; seed[i * 4] = r(); seed[i * 4 + 1] = r(); seed[i * 4 + 2] = r(); seed[i * 4 + 3] = spec.modes[(r() * spec.modes.length) | 0]; }
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new T.BufferAttribute(seed, 4));
    g.boundingSphere = new T.Sphere(new T.Vector3(W / 2, 30, H / 2), 400);
    const m = new T.ShaderMaterial({
      uniforms: { uTime: TIME, uEvent: EVENT, uC1: { value: new T.Color(spec.c1) }, uC2: { value: new T.Color(spec.c2 || spec.c1) }, uSize: { value: spec.size || 3 }, uH: { value: spec.h || 60 }, uScale: { value: 1 } },
      vertexShader: `attribute vec4 aSeed; uniform float uTime; uniform float uEvent; uniform float uSize; uniform float uH; uniform float uScale; varying float vA; varying float vMix;
        void main(){ vec3 p = position; float m = aSeed.w, s = aSeed.x, t = uTime;
          float life = fract(t * (.035 + s * .05) + aSeed.y);
          if (m < .5) { p.y = 2. + life * uH; p.x += sin(t * .6 + s * 20.) * 6.; p.z += cos(t * .5 + s * 13.) * 6.; vA = sin(life * 3.1416); }
          else if (m < 1.5) { p.y = uH * (1. - life) + 1.; p.x += sin(t * .8 + s * 30.) * 9. + life * 14.; p.z += cos(t * .4 + s * 17.) * 5.; vA = smoothstep(0., .1, life) * smoothstep(1., .85, life); }
          else if (m < 2.5) { p.y = 4. + p.y * uH * .4 + sin(t * 1.3 + s * 40.) * 3.; p.x += sin(t * .35 + s * 50.) * 14.; p.z += cos(t * .3 + aSeed.z * 50.) * 14.; vA = pow(.5 + .5 * sin(t * 2.4 + s * 60.), 3.); }
          else if (m < 3.5) { float a = t * (.08 + s * .06) + aSeed.z * 6.2832; float rad = 30. + aSeed.y * 230.; p.x = 180. + cos(a) * rad * .62; p.z = 280. + sin(a) * rad; p.y = 6. + life * uH; vA = sin(life * 3.1416) * .9; }
          else { float g = clamp(uEvent, 0., 1.); p.x = mod(position.x + t * 160. * (1. + s), 420.) - 30.; p.y = 3. + aSeed.y * uH * .5 + sin(t * 3. + s * 9.) * 2.; vA = g * (.4 + .6 * s); }
          vMix = aSeed.z;
          vec4 mv = modelViewMatrix * vec4(p, 1.);
          gl_PointSize = uSize * uScale * (m > 3.5 ? 1.6 : 1.) * (300. / -mv.z);
          gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uC1; uniform vec3 uC2; varying float vA; varying float vMix;
        void main(){ vec2 q = gl_PointCoord - .5; float d = length(q); if (d > .5) discard; float a = smoothstep(.5, 0., d) * vA; gl_FragColor = vec4(mix(uC1, uC2, vMix) * a, a); }`,
      transparent: true, depthWrite: false, blending: spec.normal ? T.NormalBlending : T.AdditiveBlending, toneMapped: false
    });
    const pts = new T.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 6; pts.name = 'Realm particles';
    return pts;
  }

  /* ------------------------------------------------------------------ placement */
  function clearOf(x, z, pad) {
    if (Math.abs(z - RY) < 26 + pad) return false;                                    // rift band + banks
    if (Math.hypot(x - 180, z - RY) < SEAL + 30 + pad) return false;                  // shrine plaza
    for (const [tx, tz, r] of TOWERS) if (Math.hypot(x - tx, z - tz) < r + pad) return false;
    return true;
  }
  function meadowSpots(n, rng, clear = 8, pad = 4, tries = 900) {
    const out = [];
    for (let k = 0; k < tries && out.length < n; k++) {
      const x = 10 + rng() * (W - 20), z = 14 + rng() * (H - 28);
      if (!clearOf(x, z, pad)) continue;
      let ok = meadowAt(x, z);
      for (let a = 0; ok && a < 6; a++) ok = meadowAt(x + Math.cos(a / 6 * TAU) * clear, z + Math.sin(a / 6 * TAU) * clear);
      if (!ok || out.some(p => Math.hypot(p.x - x, p.z - z) < clear * 1.6)) continue;
      out.push({ x, z });
    }
    return out;
  }
  function fringeSpots(n, rng) {
    const out = [];
    for (let k = 0; k < n * 6 && out.length < n; k++) {
      const side = rng() < .5 ? -1 : 1, x = side < 0 ? -6 + rng() * 14 : W - 8 + rng() * 14, z = 20 + rng() * (H - 40);
      if (Math.abs(z - RY) < 30 || out.some(p => Math.abs(p.z - z) < 22 && Math.sign(p.x - 180) === side)) continue;
      out.push({ x, z, side });
    }
    return out;
  }
  const o3 = new T.Object3D();
  function inst(parent, geo, mat, list, place, opts = {}) {
    if (!list.length) return null;
    const m = new T.InstancedMesh(geo, mat, list.length);
    list.forEach((p, i) => { o3.position.set(0, 0, 0); o3.rotation.set(0, 0, 0); o3.scale.set(1, 1, 1); place(o3, p, i); o3.updateMatrix(); m.setMatrixAt(i, o3.matrix); if (opts.colors) m.setColorAt(i, new T.Color(opts.colors[i % opts.colors.length])); });
    m.castShadow = !!opts.shadow; m.receiveShadow = !!opts.receive; m.frustumCulled = opts.cull !== false; if (opts.order !== undefined) m.renderOrder = opts.order;
    m.computeBoundingSphere && m.computeBoundingSphere();
    if (!m.boundingSphere || m.frustumCulled) { m.frustumCulled = false; }
    parent.add(m); stats.instances += list.length; stats.drawCalls++;
    return m;
  }
  const std = (hex, o = {}) => new T.MeshStandardMaterial({ color: lin(hex), roughness: o.r ?? .8, metalness: o.m ?? 0, flatShading: o.flat !== false, emissive: o.e ? lin(o.e) : new T.Color(0), emissiveIntensity: o.ei ?? 0, transparent: !!o.op, opacity: o.op ?? 1, vertexColors: false });
  function bladeTexture(cols, n, seed) {
    return A.texture(64, 64, (g) => { const r = seeded(seed); g.clearRect(0, 0, 64, 64);
      for (let i = 0; i < n; i++) { const x = 6 + r() * 52, h = 30 + r() * 30, bend = (r() - .5) * 14; g.strokeStyle = cols[(r() * cols.length) | 0]; g.lineWidth = 2 + r() * 2; g.lineCap = 'round';
        g.beginPath(); g.moveTo(x, 64); g.quadraticCurveTo(x + bend * .3, 64 - h * .5, x + bend, 64 - h); g.stroke(); } });
  }
  // crossed-plane tuft geometry with the base at y = 0 (so sway grows with height)
  const tuftGeo = (() => { const a = new T.PlaneGeometry(1, 1); a.translate(0, .5, 0); const b = a.clone(); b.rotateY(Math.PI / 2); const c = a.clone(); c.rotateY(Math.PI / 4);
    const pos = [], uv = [], nor = []; for (const g of [a, b, c]) { const gi = g.index ? g.toNonIndexed() : g; pos.push(...gi.attributes.position.array); uv.push(...gi.attributes.uv.array); nor.push(...gi.attributes.normal.array); }
    const out = new T.BufferGeometry(); out.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); out.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); out.setAttribute('normal', new T.Float32BufferAttribute(nor.map((v, i) => i % 3 === 1 ? 1 : 0), 3)); return out; })();
  const GEO = {
    oct: new T.OctahedronGeometry(1, 0), ico: new T.IcosahedronGeometry(1, 0), tet: new T.TetrahedronGeometry(1, 0), cone5: new T.ConeGeometry(1, 1, 5), cyl8: new T.CylinderGeometry(1, 1.12, 1, 8),
    cyl6: new T.CylinderGeometry(.55, 1, 1, 6), box: new T.BoxGeometry(1, 1, 1), plane: (() => { const p = new T.PlaneGeometry(1, 1); p.rotateX(-Math.PI / 2); return p; })(),
    cap: new T.SphereGeometry(1, 10, 5, 0, TAU, 0, Math.PI / 2), sphere: new T.SphereGeometry(1, 10, 7), hex: new T.CylinderGeometry(1, 1, 1, 6), torus: new T.TorusGeometry(1, .08, 4, 28)
  };
  GEO.cone5.translate(0, .5, 0); GEO.cyl8.translate(0, .5, 0); GEO.cyl6.translate(0, .5, 0);

  /* ------------------------------------------------------------------ kits */
  const KITS = {
    royal(root, q, r) {
      const crystalMat = animated(std('#bffaf4', { e: '#19c9bd', ei: 1.1, r: .2, m: .1 }), 'none'); crystalMat.userData.surge = 1.1;
      const spots = meadowSpots(Math.round(10 + 8 * q), r, 9, 6);
      const cl = []; spots.forEach(p => { for (let k = 0; k < 3; k++) cl.push({ x: p.x + (r() - .5) * 7, z: p.z + (r() - .5) * 7, s: 1.1 + r() * 1.6, ry: r() * TAU, tilt: (r() - .5) * .5 }); });
      inst(root, GEO.oct, crystalMat, cl, (o, p) => { o.position.set(p.x, p.s * 1.6, p.z); o.rotation.set(p.tilt, p.ry, p.tilt * .6); o.scale.set(p.s, p.s * 2.4, p.s); }, { shadow: true });
      const runes = meadowSpots(Math.round(3 + 3 * q), seeded(611), 16, 10);
      inst(root, GEO.plane, decal('rune', '#3fe6d6', '#e8fffb'), runes, (o, p) => { o.position.set(p.x, .52, p.z); const s = 26 + (p.x % 7); o.scale.set(s, 1, s); }, { order: 2, cull: false });
      if (q > 0) { const shards = meadowSpots(Math.round(10 + 6 * q), seeded(612), 6, 0, 600);
        inst(root, GEO.oct, animated(std('#d8fffb', { e: '#2bd8cc', ei: 1.3, r: .15 }), 'float', 3), shards, (o, p) => { o.position.set(p.x, 38 + (p.z % 9), p.z); o.scale.set(1.3, 3.2, 1.3); }, { cull: false }); }
      const fr = fringeSpots(Math.round(8 + 6 * q), r);
      inst(root, GEO.cyl8, std('#4a4f78', { r: .9 }), fr, (o, p) => { o.position.set(p.x, 0, p.z); o.scale.set(5, 10 + (p.z % 13), 5); }, { shadow: true });
      inst(root, GEO.oct, crystalMat, fr, (o, p) => { o.position.set(p.x + p.side * 2, 16 + (p.z % 13), p.z); o.scale.set(4, 10, 4); o.rotation.set(0, p.z, p.side * .3); }, { shadow: true });
      return { particles: { n: 70, c1: '#9ffff4', c2: '#ffffff', size: 3, h: 70, modes: [0, 0, 2], seed: 61 }, event: { every: 14, len: 2.6 } };
    },
    forest(root, q, r) {
      const tuftMat = animated(new T.MeshStandardMaterial({ map: bladeTexture(['#5fae4a', '#4a9440', '#7cc85c', '#3e7f36'], 14, 621), alphaTest: .5, side: T.DoubleSide, roughness: .9 }), 'sway', .35);
      const tufts = meadowSpots(Math.round(50 + 70 * q), r, 3.5, 2, 2500);
      inst(root, tuftGeo, tuftMat, tufts, (o, p) => { const s = 4 + (p.x * 7 % 3); o.position.set(p.x, .3, p.z); o.scale.set(s, s * .9, s); o.rotation.y = p.z; });
      const fernMat = animated(new T.MeshStandardMaterial({ map: bladeTexture(['#2f7a3a', '#3f8f44', '#285f30'], 9, 622), alphaTest: .5, side: T.DoubleSide, roughness: .9 }), 'sway', .25);
      inst(root, tuftGeo, fernMat, meadowSpots(Math.round(14 + 14 * q), seeded(623), 5, 3), (o, p) => { o.position.set(p.x, .3, p.z); o.scale.set(8, 6, 8); o.rotation.y = p.x; });
      const shrooms = meadowSpots(Math.round(8 + 8 * q), seeded(624), 6, 4);
      inst(root, GEO.cyl8, std('#efe6cf'), shrooms, (o, p) => { o.position.set(p.x, 0, p.z); o.scale.set(.6, 2.6, .6); });
      inst(root, GEO.cap, std('#7cf0c8', { e: '#2fe0a8', ei: .9, r: .4 }), shrooms, (o, p) => { o.position.set(p.x, 2.5, p.z); o.scale.set(2, 1.4, 2); });
      inst(root, GEO.plane, decal('pond', '#2a6e78', '#4fb0b0'), meadowSpots(Math.round(2 + 2 * q), seeded(625), 15, 8), (o, p) => { o.position.set(p.x, .5, p.z); o.scale.set(30, 1, 22); o.rotation.y = p.x; }, { order: 1, cull: false });
      inst(root, GEO.ico, std('#6e7c66', { r: .95 }), meadowSpots(Math.round(6 + 6 * q), seeded(626), 5, 3), (o, p) => { o.position.set(p.x, .6, p.z); o.scale.set(3, 1.6, 2.4); o.rotation.set(0, p.x, 0); }, { shadow: true });
      const fr = fringeSpots(Math.round(6 + 4 * q), r);
      inst(root, GEO.cyl6, std('#5a4330', { r: .95 }), fr, (o, p) => { o.position.set(p.x + p.side * 3, 0, p.z); o.scale.set(6, 34, 6); }, { shadow: true });
      inst(root, GEO.sphere, animated(std('#2f7d3c', { r: .9 }), 'sway', .12), fr, (o, p) => { o.position.set(p.x + p.side * 6, 34, p.z); o.scale.set(18, 11, 18); }, { shadow: true });
      return { particles: { n: 60, c1: '#efff7a', c2: '#8dff9c', size: 3.4, h: 30, modes: [2], seed: 62 }, event: { every: 9, len: 3 } };
    },
    frost(root, q, r) {
      const ice = std('#cfefff', { e: '#4fb6ff', ei: .35, r: .15, m: .05, op: .88 });
      const spikes = meadowSpots(Math.round(8 + 6 * q), r, 7, 5); const sp = []; spikes.forEach(p => { for (let k = 0; k < 3; k++) sp.push({ x: p.x + (r() - .5) * 8, z: p.z + (r() - .5) * 8, s: 1.2 + r() * 1.3, t: (r() - .5) * .5 }); });
      inst(root, GEO.cone5, ice, sp, (o, p) => { o.position.set(p.x, 0, p.z); o.rotation.set(p.t, p.x, p.t); o.scale.set(p.s, p.s * 3.6, p.s); }, { shadow: true });
      inst(root, GEO.plane, decal('pond', '#9fd4f0', '#e8f8ff'), meadowSpots(Math.round(2 + 2 * q), seeded(631), 15, 8), (o, p) => { o.position.set(p.x, .5, p.z); o.scale.set(28, 1, 20); o.rotation.y = p.z; }, { order: 1, cull: false });
      inst(root, GEO.sphere, std('#f4f8ff', { r: 1 }), meadowSpots(Math.round(8 + 8 * q), seeded(632), 5, 3), (o, p) => { o.position.set(p.x, .2, p.z); o.scale.set(6, 1.6, 4); o.rotation.y = p.x; });
      const fr = fringeSpots(Math.round(6 + 5 * q), r);
      inst(root, GEO.cone5, ice, fr, (o, p) => { o.position.set(p.x, 0, p.z); o.scale.set(5, 32 + (p.z % 17), 5); }, { shadow: true });
      return { particles: { n: 90, c1: '#ffffff', c2: '#cfe9ff', size: 2.6, h: 40, modes: [4], seed: 63, normal: true }, event: { every: 11, len: 3.2 } };
    },
    ember(root, q, r) {
      inst(root, GEO.plane, decal('crack', '#ffd36a', '#ff4d12'), meadowSpots(Math.round(5 + 5 * q), r, 12, 6), (o, p) => { o.position.set(p.x, .52, p.z); o.scale.set(34, 1, 34); o.rotation.y = p.x; }, { order: 2, cull: false });
      const stumps = meadowSpots(Math.round(6 + 4 * q), seeded(641), 6, 4);
      inst(root, GEO.cyl6, std('#2a1e1c', { r: 1 }), stumps, (o, p) => { o.position.set(p.x, 0, p.z); o.scale.set(2.4, 5 + (p.x % 3), 2.4); }, { shadow: true });
      inst(root, GEO.box, std('#4a3b39', { r: .95 }), meadowSpots(Math.round(6 + 6 * q), seeded(642), 6, 4), (o, p) => { o.position.set(p.x, 1, p.z); o.scale.set(8, 2.2, 3); o.rotation.set(0, p.x, (p.z % 1) * .2); }, { shadow: true });
      const fr = fringeSpots(Math.round(7 + 5 * q), r);
      inst(root, GEO.box, std('#3a2f2e', { r: .95 }), fr, (o, p) => { o.position.set(p.x, 7, p.z); o.scale.set(9, 14 + (p.z % 8), 16); o.rotation.y = .1 * p.side; }, { shadow: true });
      const braz = fr.filter((_, i) => i % 2 === 0);
      inst(root, GEO.cyl8, std('#2b2220', { r: .8, m: .3 }), braz, (o, p) => { o.position.set(p.x - p.side * 7, 0, p.z + 9); o.scale.set(2.2, 6, 2.2); });
      inst(root, GEO.oct, std('#ffb85a', { e: '#ff6a1a', ei: 2.4 }), braz, (o, p) => { o.position.set(p.x - p.side * 7, 8, p.z + 9); o.scale.set(2.2, 3.6, 2.2); });
      const trees = fringeSpots(Math.round(4 + 3 * q), seeded(643));
      inst(root, GEO.cyl6, std('#1c1312', { r: 1 }), trees, (o, p) => { o.position.set(p.x, 0, p.z); o.scale.set(2.6, 28, 2.6); o.rotation.z = p.side * .12; }, { shadow: true });
      return { particles: { n: 110, c1: '#ffb050', c2: '#8a7a78', size: 2.6, h: 60, modes: [0, 0, 1], seed: 64 }, event: { every: 9, len: 1.8 } };
    },
    sky(root, q, r) {
      inst(root, GEO.plane, decal('rune', '#ffd98a', '#fff6dc'), meadowSpots(Math.round(3 + 3 * q), r, 16, 10), (o, p) => { o.position.set(p.x, .52, p.z); o.scale.set(28, 1, 28); }, { order: 2, cull: false });
      const marble = std('#f4f1ea', { r: .45 }), gold = std('#e3b45a', { r: .35, m: .6 });
      const cols = meadowSpots(Math.round(5 + 4 * q), seeded(651), 6, 6);
      inst(root, GEO.cyl8, marble, cols, (o, p) => { o.position.set(p.x, 0, p.z); o.scale.set(2.4, 3 + (p.x % 4), 2.4); }, { shadow: true });
      const fr = fringeSpots(Math.round(8 + 5 * q), r);
      inst(root, GEO.cyl8, marble, fr, (o, p) => { o.position.set(p.x, 0, p.z); o.scale.set(4, 30, 4); }, { shadow: true });
      inst(root, GEO.box, gold, fr, (o, p) => { o.position.set(p.x, 30.5, p.z); o.scale.set(10, 1.6, 10); });
      const statues = fr.filter((_, i) => i % 3 === 1);
      inst(root, GEO.box, marble, statues, (o, p) => { o.position.set(p.x - p.side * 9, 3, p.z + 12); o.scale.set(6, 6, 6); }, { shadow: true });
      inst(root, GEO.cyl6, marble, statues, (o, p) => { o.position.set(p.x - p.side * 9, 6, p.z + 12); o.scale.set(2.2, 9, 2.2); }, { shadow: true });
      inst(root, GEO.sphere, std('#fff1c6', { e: '#ffd27a', ei: .9 }), statues, (o, p) => { o.position.set(p.x - p.side * 9, 16.5, p.z + 12); o.scale.set(1.8, 1.8, 1.8); });
      if (q > 0) inst(root, GEO.box, animated(std('#ebe7de', { r: .5 }), 'float', 2.4), meadowSpots(Math.round(6 + 4 * q), seeded(652), 6, 0, 600), (o, p) => { o.position.set(p.x, 40, p.z); o.scale.set(6, 1.4, 6); }, { cull: false });
      return { particles: { n: 60, c1: '#fff1c6', c2: '#ffffff', size: 1.8, h: 70, modes: [2, 0], seed: 65 }, event: { every: 10, len: 3 } };
    },
    void(root, q, r) {
      inst(root, GEO.plane, decal('voidrift', '#ffd6ff', '#8b3dff'), meadowSpots(Math.round(4 + 3 * q), r, 14, 6), (o, p) => { o.position.set(p.x, .52, p.z); o.scale.set(46, 1, 18); o.rotation.y = p.x * .37; }, { order: 2, cull: false });
      const mono = std('#1a1230', { e: '#7b2dff', ei: .55, r: .3, m: .4 });
      inst(root, GEO.oct, animated(mono.clone(), 'float', 4), meadowSpots(Math.round(6 + 6 * q), seeded(661), 6, 0, 600), (o, p) => { o.position.set(p.x, 36 + (p.z % 10), p.z); o.scale.set(2.6, 6.5, 2.6); }, { cull: false });
      inst(root, GEO.hex, std('#2a2244', { e: '#3b1d80', ei: .25, r: .5 }), meadowSpots(Math.round(5 + 4 * q), seeded(662), 7, 5), (o, p) => { o.position.set(p.x, .5, p.z); o.scale.set(6, 1.2, 6); }, { shadow: true });
      const fr = fringeSpots(Math.round(8 + 5 * q), r);
      inst(root, GEO.tet, animated(mono, 'float', 5), fr, (o, p) => { o.position.set(p.x, 26 + (p.z % 14), p.z); o.scale.set(7, 12, 7); }, { shadow: true, cull: false });
      inst(root, GEO.torus, std('#c79bff', { e: '#9a4dff', ei: 1.4 }), fr.filter((_, i) => i % 2 === 0), (o, p) => { o.position.set(p.x, 26 + (p.z % 14), p.z); o.scale.set(10, 10, 10); o.rotation.x = Math.PI / 2; });
      return { particles: { n: 100, c1: '#c48bff', c2: '#7fe6ff', size: 3, h: 50, modes: [3, 3, 0], seed: 66 }, event: { every: 12, len: 3 } };
    }
  };

  /* ------------------------------------------------------------------ dress the environment */
  function dress(base, scene) {
    const root = base.root;
    let terrain = null, winter = null, bush = null, cap = null, motes = null, rift = null;
    const crystals = [], snowMats = [];
    root.traverse(o => {
      if (!terrain && o.isMesh && o.renderOrder === -1 && o.scale.x === 360 && o.scale.y === 560 && o.material && o.material.map && o.material.map.image) terrain = o;
      if (!winter && o.isGroup && o.name === 'Winter 4.5') winter = o;
      if (!rift && o.name === 'Rift 4.6') rift = o;
      if (o.isPoints && o.parent && o.parent.name === 'Arena 5.3') motes = o;
      if (o.isMesh && o.material && o.material.emissive && o.parent && o.parent.name === 'Arena 5.3' && o.material.emissiveIntensity > 1) crystals.push(o);
      if (o.isMesh && o.parent && o.parent.name === 'Arena 5.3') for (const m of [].concat(o.material || [])) if (m && m.color && m.color.r > .85 && m.color.g > .85 && m.color.b > .85 && !snowMats.includes(m)) snowMats.push(m);
    });
    const premium = root.getObjectByName('Premium 5.0');
    if (premium) for (const o of premium.children) if (o.isInstancedMesh && o.geometry && o.geometry.type === 'IcosahedronGeometry') { if (!bush) bush = o; else if (!cap) cap = o; }
    const originalImage = terrain ? terrain.material.map.image : null;
    if (originalImage) mask = buildMask(originalImage);
    const capColor = cap ? cap.material.color.clone() : null, moteColor = motes ? motes.material.color.clone() : null;
    const snowBase = snowMats.map(m => m.color.clone()), crystalBase = crystals.map(m => [m.material.color.clone(), m.material.emissive.clone()]);
    const bushBase = bush && bush.instanceColor ? Float32Array.from(bush.instanceColor.array) : null;
    // rift: gradient-map the melt, crust, heat haze, glow pools and bubbles; recolour the basalt banks
    let applied = '';
    const lips = [], trails = [];
    let riftKids = -1;
    function scanRift() {
      if (!rift || rift.children.length === riftKids) return;
      riftKids = rift.children.length;
      for (const c of rift.children) {
        const m = c.material; if (!m || c.isSprite) continue;
        const lava = c.renderOrder === -1 || c.name === 'Lava bubbles' || (c.renderOrder === 1 && m.blending === T.AdditiveBlending) || (c.renderOrder === 0 && m.blending === T.AdditiveBlending && m.map);
        if (lava) gradientMap(m);
        else if (c.isMesh && m.isMeshStandardMaterial && m.color && m.color.r < .2 && m.color.g < .2 && !lips.some(l => l.m === m)) { lips.push({ m, base: m.color.clone() }); if (applied) l_apply(); }
      }
    }
    // path mosaic, flagstones, plazas and the shrine dais: warm sandstone → realm stone (gradient map)
    let rootKids = -1;
    const scanStone = () => { if (root.children.length === rootKids) return; rootKids = root.children.length;
    for (const name of ['Reforged stone mosaic', 'Arena 5.3', 'Sanctum 5.1', 'Premium 5.0', 'Imperial rivers and shrine']) {
      const grp = root.getObjectByName(name); if (!grp) continue;
      grp.traverse(o => { if (!o.isMesh || o.isPoints) return; for (const m of [].concat(o.material || [])) {
        if (!m || !m.isMeshStandardMaterial || m.transparent || o.renderOrder !== 0) continue;
        if (m.emissive && m.emissive.getHex() !== 0 && m.emissiveIntensity > .2) continue;
        const c = m.color, warm = c.r > c.g && c.g >= c.b && c.r > .25, white = c.r > .95 && c.g > .95 && c.b > .95 && m.map;
        if (warm || white) gradientMap(m, SU, 'uS');
      } });
      // the shrine seal (flat textured disc) takes the realm stone; warm glow rings around it take the realm accent
      const bb = new T.Box3(), cc = new T.Vector3(), sz = new T.Vector3();
      root.traverse(o => { if (!o.isMesh || !o.material || !o.material.isMeshBasicMaterial) return; const m = o.material;
        bb.setFromObject(o); bb.getCenter(cc); bb.getSize(sz); if (Math.hypot(cc.x - 180, cc.z - RY) > 20 || sz.x < 60 || sz.x > 170 || sz.y > 8) return;
        const c = m.color; if (c.r > .95 && c.g > .95 && c.b > .95 && m.map) gradientMap(m, SU, 'uS');
        else if (c.r > .9 && c.g > .3 && c.g < .75 && c.b < .3 && !trails.some(t => t.m === m)) { trails.push({ m, base: c.clone() }); if (applied) { const p = REALMS[applied]; m.color.copy(p.glowTrail ? lin(p.glowTrail) : c); } } });
      // lane highlight overlays (flat, field-sized, transparent; drawn over the terrain): same stone palette
      for (const o of root.children) { const m = o.material; if (o.isMesh && m && m.isMeshBasicMaterial && m.transparent && m.map && m.map.image && m.map.image.width >= 1024 && o.position.y > .05 && o.position.y < .2) gradientMap(m, SU, 'uS'); }
    } };
    scanStone();
    const awaken = root.getObjectByName('Kingdom awakening paths');
    if (awaken) awaken.traverse(o => { if (o.material && o.material.color && !trails.some(t => t.m === o.material)) trails.push({ m: o.material, base: o.material.color.clone(), vis: o.visible, o }); });
    function l_apply() { const p = REALMS[applied] || REALMS.royal; lips.forEach(l => l.m.color.copy(p.lips ? lin(p.lips) : l.base)); }
    scanRift();
    // lights: graded multiplicatively after the earlier layers set them each frame
    const lights = []; scene.traverse(o => { if (o.isLight && !o.isPointLight) lights.push({ o, c: o.color.clone(), g: o.groundColor ? o.groundColor.clone() : null, i: o.intensity, lastC: new T.Color(-1, -1, -1), lastI: -1, lastG: new T.Color(-1, -1, -1) }); });
    const bgBase = scene.background && scene.background.isColor ? scene.background.clone() : null;
    const keyLight = lights.filter(l => l.o.isDirectionalLight).sort((a, b) => b.i - a.i)[0];

    const kitRoot = new T.Group(); kitRoot.name = 'Realms 6.6'; root.add(kitRoot);
    let kit = null, painted = null, calm = null, tint = null, bgTarget = null, ev = { every: 12, len: 3 }, partObj = null, crystalMats = [];
    function disposeKit() {
      if (!kit) return;
      kit.traverse(o => { if (o.geometry && !Object.values(GEO).includes(o.geometry) && o.geometry !== tuftGeo) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
      kitRoot.remove(kit); kit = null; partObj = null; crystalMats = [];
    }
    function buildKit(key) {
      const t0 = performance.now(); disposeKit(); stats.instances = 0; stats.drawCalls = 0;
      const q = level(), g = new T.Group(); g.name = 'Realm ' + key;
      const spec = KITS[key](g, q, seeded(6600 + ORDER.indexOf(key) * 97)) || {};
      ev = spec.event || ev;
      if (spec.particles && !(motion.matches && q === 0)) {
        const n = Math.round(spec.particles.n * [.45, .75, 1][q]); partObj = particles(n, spec.particles); g.add(partObj); stats.particles = n; stats.drawCalls++;
      } else stats.particles = 0;
      g.traverse(o => { if (o.material && o.material.userData && o.material.userData.surge) crystalMats.push(o.material); });
      kitRoot.add(g); kit = g; stats.kitMs = Math.round(performance.now() - t0); stats.builds++; stats.level = q;
    }
    function apply(key) {
      const p = REALMS[key] || REALMS.royal; key = REALMS[key] ? key : 'royal';
      if (winter) winter.visible = p.winter;
      if (terrain && originalImage) {
        const plain = (p.meadow || p.pathFx) ? (painted && painted.key === key ? painted : (painted = Object.assign(paint(originalImage, p, key), { key }))) : originalImage;
        const image = window.CDClarity ? (calm && calm.key === key && calm.from === plain ? calm.out : (calm = { key, from: plain, out: CDClarity.bake(plain, key) }).out) : plain;   // 6.0
        if (terrain.material.map.image !== image) { terrain.material.map.image = image; terrain.material.map.needsUpdate = true; }
      }
      if (bush && bush.instanceColor && bushBase) {
        const col = new T.Color();
        for (let i = 0; i < bush.count; i++) { if (p.bush) { col.copy(lin(p.bush[i % 3])); bush.instanceColor.setXYZ(i, col.r, col.g, col.b); } else bush.instanceColor.setXYZ(i, bushBase[i * 3], bushBase[i * 3 + 1], bushBase[i * 3 + 2]); }
        bush.instanceColor.needsUpdate = true;
      }
      if (cap && capColor) cap.material.color.copy(p.cap ? lin(p.cap) : capColor);
      snowMats.forEach((m, i) => m.color.copy(p.cap ? lin(p.cap) : snowBase[i]));
      crystals.forEach((m, i) => { m.material.color.copy(p.crystal ? lin(p.crystal[0]) : crystalBase[i][0]); m.material.emissive.copy(p.crystal ? lin(p.crystal[1]) : crystalBase[i][1]); });
      if (motes && moteColor) motes.material.color.copy(p.mote ? lin(p.mote) : moteColor);
      setGrad(RU, 'uR', p.rift); setGrad(SU, 'uS', p.stoneGrad);
      applied = key; l_apply();
      trails.forEach(t => t.m.color.copy(p.glowTrail ? lin(p.glowTrail) : t.base));
      const L = p.light; tint = { key: new T.Color(L.key), fill: new T.Color(L.fill), hemi: new T.Color(L.hemi), ground: new T.Color(L.ground), keyI: L.keyI, fillI: L.fillI, hemiI: L.hemiI };
      bgTarget = bgBase ? lin(L.bg) : null;
      buildKit(key);
      applied = key; stats.world = key; document.documentElement.dataset.realm = key;
    }
    function grade() {
      if (!tint) return;
      if (bgTarget && scene.background && scene.background.isColor) scene.background.copy(bgTarget);
      for (const l of lights) {
        const o = l.o;
        // if an earlier layer rewrote the light this frame, adopt its value as the new base; otherwise restore the base
        if (!o.color.equals(l.lastC)) l.c.copy(o.color); else o.color.copy(l.c);
        if (o.intensity !== l.lastI) l.i = o.intensity; else o.intensity = l.i;
        if (o.groundColor) { if (!o.groundColor.equals(l.lastG)) l.g.copy(o.groundColor); else o.groundColor.copy(l.g); }
        const isKey = l === keyLight, t = o.isHemisphereLight ? tint.hemi : isKey ? tint.key : tint.fill, k = o.isHemisphereLight ? tint.hemiI : isKey ? tint.keyI : tint.fillI;
        o.color.multiply(t); o.intensity = l.i * k; if (o.groundColor) o.groundColor.multiply(tint.ground);
        l.lastC.copy(o.color); l.lastI = o.intensity; if (o.groundColor) l.lastG.copy(o.groundColor);
      }
    }
    const pick = () => (window.CDRoyal && window.CDRoyal.selected && window.CDRoyal.selected()) || 'royal';
    apply(pick());
    window.CDRealms.root = root; window.CDWorlds60.root = root;
    stats.ready = true;
    let last = 0;
    return {
      root,
      update(t, state) {
        base.update(t, state);
        const k = pick(); if (k !== applied) apply(k);
        else if (stats.level !== level() && (!state || state.done || !state.u || !state.u.length)) buildKit(applied);   // quality changed outside a fight
        scanRift(); scanStone();
        const time = typeof t === 'number' ? t : performance.now() / 1000, frozen = !!(state && state.paused && state.menu && !state.done);
        if (!frozen) TIME.value = motion.matches ? TIME.value + Math.min(.05, Math.max(0, time - last)) * .35 : time;
        last = time;
        // signature event: a smooth 0 → 1 → 0 pulse every ev.every seconds
        const ph = (TIME.value % ev.every) / ev.len; EVENT.value = ph < 1 ? Math.sin(ph * Math.PI) : 0;
        for (const m of crystalMats) m.emissiveIntensity = m.userData.surge * (1 + EVENT.value * 1.6);
        grade();
      }
    };
  }

  ArenaEnvironment3D.build = function (scene) {
    const base = original.call(this, scene);
    try { return dress(base, scene); } catch (e) { console.warn('Realms 6.6 fallback:', e); return base; }
  };
})();
