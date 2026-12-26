'use strict';
/* Crystal Dominion 4.7 · build 69 — graphics profiles for Android and every other device.
   LOW / MEDIUM / HIGH, automatic tiering on first launch (GPU, WebGL limits, memory, screen, a short GPU test),
   manual choice with a saved preference, frame-rate cap (30 / 60 / 90), a load governor with hysteresis,
   WebGL context-loss recovery and a guard so one failed frame can never freeze the battle loop.
   Visual layer only: never writes the simulation, HP, damage, speed, colliders, abilities, economy or the save
   (its own key cd-gfx-v69). Loaded before art.js / render3d.js so every module builds with the same profile.
   ?gfx=low|medium|high (or the older ?quality=) forces a profile for testing; ?fps=30|60|90 forces the cap. */
(() => {
  // Build 76: some Android phones (Redmi Note 12, Adreno 610) hang the graphics chip when textures are painted on 2D
  // canvases with GPU acceleration. There they are painted by the processor. The app does it in native-android.js.
  if (/Android/i.test(navigator.userAgent) && !window.CDNative) {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, options) { return get.call(this, type, type === '2d' ? { ...options, willReadFrequently: true } : options); };
  }
  const KEY = 'cd-gfx-v69', VERSION = 1, TIERS = ['low', 'medium', 'high'];
  const params = new URLSearchParams(location.search);
  const now = () => performance.now();
  // Starting budgets from the brief. Real measurements on the device (governor below) take priority.
  // HIGH keeps a static (architecture) shadow map: per-frame unit shadows doubled the draw calls (measured 336 vs ~230).
  const PROFILES = {
    // Build 76: measured on a Redmi Note 12, the number of parts per frame was the limit, not the number of pixels. The still
    // arena is one picture now (plate-76.js), so every profile draws much sharper than before (LOW was 0.75 of a CSS pixel).
    low: { id: 'low', label: 'Низкая', scale: [.75, 1], maxPR: 1.75, aa: false, shadow: 0, shadowType: 'none', unitShadows: false, level: 0, fps: 30,
      budget: { calls: 100, tris: 80000 }, textures: (navigator.deviceMemory || 4) >= 4 ? 1536 : 1024, note: 'От 30 до 60 кадров, без теней, меньше частиц' },
    medium: { id: 'medium', label: 'Средняя', scale: [.75, 1], maxPR: 2, aa: true, shadow: 1024, shadowType: 'pcf', unitShadows: false, level: 1, fps: 60,
      budget: { calls: 130, tris: 150000 }, textures: 2048, note: '60 кадров, тени 1024, средняя плотность эффектов' },
    high: { id: 'high', label: 'Высокая', scale: [.80, 1], maxPR: 2.5, aa: true, shadow: 2048, shadowType: 'pcfsoft', unitShadows: false, level: 2, fps: 60,
      budget: { calls: 180, tris: 250000 }, textures: 2048, note: '60 кадров (90 на экранах 90 Гц), тени 2048, все эффекты' }
  };

  /* ------------------------------------------------------------------ saved preference */
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (_) { return null; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (_) {} };
  let store = load();
  if (!store || store.v !== VERSION || typeof store !== 'object') store = { v: VERSION, mode: 'auto', fps: 'auto', auto: null, learn: { strikes: 0, good: 0, fps90: 0 } };
  if (!['auto', ...TIERS].includes(store.mode)) store.mode = 'auto';
  if (!['auto', '30', '60', '90'].includes(String(store.fps))) store.fps = 'auto';
  store.fps = String(store.fps);
  if (!store.learn || typeof store.learn !== 'object') store.learn = { strikes: 0, good: 0, fps90: 0 };
  // A choice made in the older "Нагрузка арены" setting (3.3.2) is carried over once.
  if (!store.migrated) {
    store.migrated = 1;
    try { const old = localStorage.getItem('cd-performance-v332'); const map = { eco: 'low', balanced: 'medium', full: 'high' }; if (map[old]) store.mode = map[old]; } catch (_) {}
    save();
  }

  /* ------------------------------------------------------------------ device detection */
  // GPU family is a soft signal only (±1 tier around the measured test), never the sole decision.
  function gpuClass(name) {
    const n = String(name || '').toLowerCase(); let m;
    if (!n) return null;
    if (/swiftshader|llvmpipe|softpipe|software|basic render/.test(n)) return 0;
    if ((m = n.match(/adreno[^0-9]*(\d{3})/))) { const v = +m[1]; return v >= 730 ? 2 : v >= 700 ? 1 : v >= 640 ? 2 : v >= 618 ? 1 : v >= 600 ? 0 : v >= 530 ? 1 : 0; }
    if (/immortalis|xclipse|apple|m\d gpu/.test(n)) return 2;
    if ((m = n.match(/mali-g(\d+)/))) { const v = +m[1]; return v >= 600 ? 2 : v >= 68 ? 1 : 0; }
    if (/mali|powervr|img |ge8\d{3}|rogue|vivante|videocore|tegra 3/.test(n)) return 0;
    if (/maleoon|bxm/.test(n)) return 1;
    if (/nvidia|geforce|radeon|amd|rtx|gtx|iris/.test(n)) return 2;
    if (/intel/.test(n)) return 1;
    return null;
  }
  // Short fill-rate test in a throw-away 512×512 context: 8 blended layers of a PBR-like shader per frame,
  // best of three 3-frame batches after a warm-up; a weak GPU stops after one frame. ≤ ~0.25 s, first launch only (cached).
  function benchmark(gl) {
    try {
      const vs = 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
      const fs = 'precision mediump float;uniform float t;varying vec2 v;void main(){vec3 n=normalize(vec3(v*2.-1.,1.));vec3 c=vec3(0.);' +
        'for(int i=0;i<8;i++){float f=float(i);vec3 l=normalize(vec3(sin(t+f),cos(t*.7+f),.8));float d=max(dot(n,l),0.);vec3 h=normalize(l+vec3(0.,0.,1.));' +
        'c+=vec3(d*.1,d*.08,d*.06)+pow(max(dot(n,h),0.),16.+f)*.02;}c=c/(c+1.);gl_FragColor=vec4(pow(c,vec3(.4545)),.12);}';
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
      const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
      gl.useProgram(pr);
      const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      const ut = gl.getUniformLocation(pr, 't'); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.viewport(0, 0, 512, 512);
      const px = new Uint8Array(4);
      const frame = k => { for (let i = 0; i < 8; i++) { gl.uniform1f(ut, k * .37 + i); gl.drawArrays(gl.TRIANGLES, 0, 3); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
      frame(0);                                                                     // warm-up (shader upload)
      const t1 = now(); frame(1); const first = now() - t1;
      if (first > 20) return { ms: +first.toFixed(2), slow: true };                // clearly LOW-class: stop at once
      let best = Infinity;
      for (let b = 0; b < 3; b++) { const s = now(); for (let k = 0; k < 3; k++) frame(3 + b * 3 + k); best = Math.min(best, (now() - s) / 3); }
      return { ms: +best.toFixed(2) };
    } catch (_) { return null; }
  }
  function detect() {
    const info = { at: Date.now(), key: deviceKey(), gpu: '', webgl2: false, maxTex: 0, dm: navigator.deviceMemory || null, cores: navigator.hardwareConcurrency || null,
      screen: [screen.width, screen.height, +(devicePixelRatio || 1).toFixed(2)], bench: null, gpuTier: null, tier: 'medium', cap: 2, reason: [] };
    let canvas = document.createElement('canvas'), gl = null;
    canvas.width = canvas.height = 512;
    try {
      const opt = { antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' };
      gl = canvas.getContext('webgl2', opt); info.webgl2 = !!gl;
      if (!gl) gl = canvas.getContext('webgl', opt) || canvas.getContext('experimental-webgl', opt);
    } catch (_) { gl = null; }
    if (!gl) { info.tier = 'low'; info.cap = 0; info.reason.push('нет WebGL'); return info; }
    try {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      info.gpu = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '').slice(0, 80);
      info.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 0;
      const hp = gl.getShaderPrecisionFormat && gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
      info.highp = !!(hp && hp.precision > 0);
      info.astc = !!gl.getExtension('WEBGL_compressed_texture_astc'); info.etc = !!gl.getExtension('WEBGL_compressed_texture_etc');
    } catch (_) {}
    info.bench = benchmark(gl);
    try { const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); } catch (_) {}
    canvas = null;
    // 1) measured test → tier. Calibrated against the battle's pixel load (0.5 Mpx × ~3 overdraw at MEDIUM,
    //    ~0.9 Mpx × ~3 with soft shadows at HIGH) with a 2× safety margin for vertex, skinning and CPU work.
    const ms = info.bench && info.bench.ms;
    let tier = ms == null ? 1 : ms <= 5.5 ? 2 : ms <= 11 ? 1 : 0;
    if (ms != null) info.reason.push(`тест ${ms} мс`); else info.reason.push('тест недоступен');
    // 2) GPU family: a known weak GPU is capped at MEDIUM, a known strong one starts at MEDIUM at least.
    info.gpuTier = gpuClass(info.gpu);
    let cap = 2;
    if (/swiftshader|llvmpipe|software/i.test(info.gpu)) { cap = 0; info.reason.push('программная отрисовка'); }
    else if (info.gpuTier === 0) { cap = 1; info.reason.push('бюджетная видеокарта'); }
    if (info.gpuTier === 2 && tier === 0 && ms != null && ms <= 16) tier = 1;
    // 3) platform limits
    if (info.dm && info.dm <= 2) { cap = 0; info.reason.push(`${info.dm} ГБ памяти`); }
    else if (info.dm && info.dm <= 4) { cap = Math.min(cap, 1); info.reason.push(`${info.dm} ГБ памяти`); }
    if (info.maxTex && info.maxTex < 4096) { cap = Math.min(cap, 1); info.reason.push('текстуры до ' + info.maxTex); }
    if (!info.webgl2) { cap = Math.min(cap, 1); info.reason.push('WebGL 1'); }
    if (info.highp === false) { cap = Math.min(cap, 0); info.reason.push('нет highp'); }
    info.cap = cap; info.tier = TIERS[Math.min(tier, cap)];
    return info;
  }
  // Build 76, Android app: WebView draws the page and WebGL in one place, so a throw-away test context that is
  // opened and killed during the first frames can stop the whole picture. The app never runs that test: it starts
  // LOW and learns the name of the GPU from the battle's own context (learnGpu); the next launch uses it.
  const inApp = !!(window.CDNative && CDNative.platform === 'android');
  function detectInApp() {
    return { at: Date.now(), key: deviceKey(), gpu: '', webgl2: false, maxTex: 0, dm: navigator.deviceMemory || null, cores: navigator.hardwareConcurrency || null,
      screen: [screen.width, screen.height, +(devicePixelRatio || 1).toFixed(2)], bench: null, gpuTier: null, tier: 'low', cap: 0, reason: ['первый запуск приложения'] };
  }
  function learnGpu() {
    if (!inApp || !store.auto || store.auto.gpu) return;
    try {
      const gl = typeof V !== 'undefined' && V.ok && document.querySelector('#cv').getContext('webgl2') || document.querySelector('#cv').getContext('webgl'); if (!gl) return;
      const dbg = gl.getExtension('WEBGL_debug_renderer_info'), a = store.auto;
      a.gpu = String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '').slice(0, 80); if (!a.gpu) return;
      a.gpuTier = gpuClass(a.gpu); a.webgl2 = true; a.cap = a.gpuTier === 2 && !(a.dm && a.dm <= 4) ? 2 : a.gpuTier === 1 ? 1 : 0;
      a.tier = a.cap ? 'medium' : 'low'; a.reason = [a.gpu]; save();
    } catch (_) {}
  }
  function deviceKey() { return [navigator.userAgent, screen.width + 'x' + screen.height, (devicePixelRatio || 1).toFixed(2)].join('|') + (window.CDNative && CDNative.platform === 'android' ? '|app' : ''); }

  const forced = TIERS.includes(params.get('gfx')) ? params.get('gfx') : TIERS.includes(params.get('quality')) ? params.get('quality') : null;
  // Detection runs once per device/browser version; a forced test URL never runs it.
  if (!forced && (!store.auto || store.auto.key !== deviceKey())) {
    const t0 = now(); store.auto = inApp ? detectInApp() : detect(); store.auto.detectMs = Math.round(now() - t0); store.learn = { strikes: 0, good: 0, fps90: 0 }; save();
  }
  const auto = store.auto || { tier: 'medium', cap: 2, reason: [] };
  const tier = forced || (store.mode === 'auto' ? auto.tier : store.mode);
  let prof = PROFILES[tier];
  // Build 76, LOW only: the same materials and lights, but without the physically exact highlights, which cost a budget
  // GPU several times more than the colour itself. The saved time goes into a sharper picture.
  function swiftShading() {
    const C = window.THREE && THREE.ShaderChunk; if (!C || !C.lights_physical_pars_fragment) return;
    const p = C.lights_physical_pars_fragment, i = p.indexOf('void RE_Direct_Physical('), j = p.indexOf('\n}', i), f = C.lights_physical_fragment, k = f.indexOf('material.diffuseColor'), e = f.indexOf('#ifdef REFLECTIVITY');
    if (i < 0 || j < 0 || k < 0 || e < 0) return;
    C.lights_physical_pars_fragment = p.slice(0, i) + 'void RE_Direct_Physical( const in IncidentLight directLight, const in GeometricContext geometry, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {\n\treflectedLight.directDiffuse += saturate( dot( geometry.normal, directLight.direction ) ) * directLight.color * material.diffuseColor;' + p.slice(j);
    C.lights_physical_fragment = f.slice(0, k) + 'material.diffuseColor = diffuseColor.rgb * ( 1.0 - metalnessFactor * .4 );\nmaterial.specularRoughness = 1.0;\n' + f.slice(e);
  }
  if (prof.id === 'low' && params.get('swift') !== '0') swiftShading();

  /* ------------------------------------------------------------------ live state */
  const ladder = [];                                   // governor steps below the profile's starting point
  function buildLadder() {
    ladder.length = 0;
    for (let s = prof.scale[1] - .05; s >= prof.scale[0] - 1e-6; s -= .05) ladder.push({ kind: 'scale', value: +s.toFixed(2) });
    if (prof.shadow) ladder.push({ kind: 'shadows', value: false });
    for (let l = prof.level - 1; l >= 0; l--) ladder.push({ kind: 'level', value: l });
    if (prof.fps > 30) ladder.push({ kind: 'fps', value: 30 });
  }
  buildLadder();
  let step = 0, sessionStep = 0;                       // 0 = profile as designed; n = n ladder steps applied
  let shadowsLive = PROFILES[tier].shadow > 0, battleApi = null, contextLost = false, lostAt = 0, failures = 0, displayHz = 0;
  const rafGaps = [];
  const forcedFps = ['30', '60', '90'].includes(params.get('fps')) ? +params.get('fps') : 0;

  let cur = null;
  const invalidate = () => { cur = null; };
  function current() { return cur || (cur = compute()); }
  function compute() {
    let scale = prof.scale[1], shadows = prof.shadow > 0, level = prof.level, fps = baseFps();
    for (let i = 0; i < step && i < ladder.length; i++) {
      const s = ladder[i];
      if (s.kind === 'scale') scale = s.value; else if (s.kind === 'shadows') shadows = false; else if (s.kind === 'level') level = s.value; else if (s.kind === 'fps') fps = Math.min(fps, s.value);
    }
    if (osCapped) fps = Math.min(fps, 30);
    return { scale, shadows, level, fps };
  }
  let osCapped = false, frozen = false;   // frozen: test hook, governor off
  // Build 76: LOW starts every phone at a steady 30 and moves to 60 by itself while there is clearly room for it.
  // If 60 does not hold for 4 seconds it goes back to 30 (sharpness is not touched) and waits longer before the next try.
  const fast = { on: false, easy: 0, hard: 0, fails: 0 };
  const canFast = () => prof.fps === 30 && store.fps === 'auto' && !forcedFps && !osCapped && displayHz >= 55;
  function paceFast(fps, page, work) {
    if (!canFast()) { if (fast.on) { fast.on = false; invalidate(); } return false; }
    if (fast.on) {
      fast.hard = fps < 46 ? fast.hard + 1 : 0;
      if (fast.hard >= 2) { fast.on = false; fast.easy = fast.hard = 0; fast.fails++; slow = good = 0; W.nextDraw = 0; invalidate(); renderNote(); }
      return true;
    }
    fast.easy = page >= 50 && work < 9.5 && fps > 28 ? fast.easy + 1 : 0;
    if (fast.fails < 4 && fast.easy >= 2 + fast.fails * 6) { fast.on = true; fast.easy = fast.hard = 0; slow = good = 0; W.nextDraw = 0; invalidate(); renderNote(); return true; }
    return false;
  }
  function baseFps() {
    if (forcedFps) return forcedFps;
    if (store.fps !== 'auto') return +store.fps === 90 && !hz90() ? 60 : +store.fps;
    if (prof.id === 'high' && hz90() && store.learn.fps90 >= 1) return 90;
    return prof.fps === 30 && fast.on ? 60 : prof.fps;
  }
  const hz90 = () => displayHz >= 85 && displayHz <= 100;
  const pixelRatio = (scale = current().scale) => Math.max(.5, +(Math.min(window.devicePixelRatio || 1, prof.maxPR) * scale).toFixed(3));

  // Build 75: switching shadows makes WebGL rebuild every material (seconds on a weak phone), so it happens
  // only outside a running battle: the governor's "shadows" step waits for the next loading screen.
  function apply(shadowsToo = !battleStart) {
    invalidate();
    const c = current();
    if (battleApi) {
      try { battleApi.setPixelRatio(pixelRatio(c.scale)); if (shadowsToo) { battleApi.setShadows(c.shadows, prof); shadowsLive = c.shadows; } } catch (e) { console.warn('CDQuality apply:', e.message); }
    }
    document.documentElement.dataset.gfx = prof.id;
    renderNote();
  }

  /* ------------------------------------------------------------------ governor (battle only) */
  // 2-second windows. Down: 3 struggling windows in a row and ≥8 s since the last change.
  // Up: 10 windows with headroom in a row and ≥20 s since the last change. Never above the profile.
  const W = { start: 0, raf: 0, frames: 0, work: 0, jank: 0, lastDraw: 0, nextDraw: 0, lastRaf: 0, hzTick: 0 };
  let slow = 0, good = 0, changedAt = 0, battleStart = 0, probing = null, windows = 0, headroomWindows = 0, fpsSum = 0;
  let lastFps = 0, lastWork = 0;
  function windowDone(t) {
    const secs = (t - W.start) / 1000, fps = W.frames / Math.max(.001, secs), c = current(), target = Math.min(c.fps, displayHz || 60);
    const work = W.work / Math.max(1, W.frames), budgetMs = 1000 / target;
    lastFps = +fps.toFixed(1); lastWork = +work.toFixed(2);
    const page = W.raf / Math.max(.001, secs);
    W.start = t; W.raf = W.frames = 0; W.work = 0; W.jank = 0;
    if (t - battleStart < 3500 || frozen) return;      // shader compilation and intro
    windows++; fpsSum += fps;
    const struggling = fps < target * .85, headroom = fps >= target * .95 && work < budgetMs * .45;
    if (headroom) headroomWindows++;
    if (probing) {                                      // is a steady 30 the OS (battery saver / iOS Low Power)?
      if (t - probing.at > 6000) {
        if (fps <= probing.fps + 1.5) { osCapped = true; step = probing.step; changedAt = t; }
        apply();
        probing = null;
      }
      return;
    }
    if (paceFast(fps, page, work)) return;
    slow = struggling ? slow + 1 : 0; good = headroom ? good + 1 : 0;
    if (c.fps > 60 && slow >= 2) { store.learn.fps90 = 0; save(); slow = 0; changedAt = t; apply(); return; }   // 90 not held → 60
    if (slow >= 3 && t - changedAt >= 8000 && step < ladder.length && !osCapped) {
      const steady30 = Math.abs(fps - 30) < 1.6 && displayHz >= 55 && work < budgetMs * .3 && step === 0;
      if (steady30) probing = { at: t, fps, step };
      step++; if (step < ladder.length && ladder[step - 1].kind === 'shadows') step++;   // no effect until the next battle: take the next step too
      slow = good = 0; changedAt = t; apply();
    } else if (good >= 10 && t - changedAt >= 20000 && step > 0) {
      step--; slow = good = 0; changedAt = t; apply();
    }
  }
  function battleEnd() {
    if (!windows || forced || store.mode !== 'auto') { windows = 0; return; }
    const avg = fpsSum / windows, c = current(), target = Math.min(c.fps, displayHz || 60), L = store.learn;
    const pastScale = ladder.findIndex(s => s.kind !== 'scale');
    if (pastScale >= 0 && step > pastScale && avg < target * .85 && !osCapped) { L.strikes++; L.good = 0; }
    else if (step === 0 && headroomWindows / windows >= .8 && windows >= 15) { L.good++; L.strikes = 0; if (prof.id === 'high' && hz90()) L.fps90++; }
    // Two struggling battles → one tier lower next launch; three easy ones → one tier higher (never above the device cap).
    const i = TIERS.indexOf(auto.tier);
    if (L.strikes >= 2 && i > 0) { auto.tier = TIERS[i - 1]; auto.reason = [...(auto.reason || []), 'просадки FPS в бою']; L.strikes = 0; }
    else if (L.good >= 3 && i < (auto.cap ?? 2)) { auto.tier = TIERS[i + 1]; auto.reason = [...(auto.reason || []), 'запас производительности']; L.good = 0; }
    store.auto = auto; save();
    windows = 0; headroomWindows = 0; fpsSum = 0;
  }

  /* ------------------------------------------------------------------ battle hooks */
  function overlay(text, retry) {
    let el = document.querySelector('#gl-lost');
    if (!text) { if (el) el.hidden = true; return; }
    if (!el) {
      el = document.createElement('div'); el.id = 'gl-lost'; el.setAttribute('role', 'status');
      el.innerHTML = '<b></b><button type="button" hidden>Перезапустить игру</button>';
      el.querySelector('button').addEventListener('click', () => location.reload());
      (document.querySelector('#game') || document.body).appendChild(el);
    }
    el.querySelector('b').textContent = text; el.querySelector('button').hidden = !retry; el.hidden = false;
  }
  function pauseForGraphics() { try { if (typeof G !== 'undefined' && G && !G.done && !G.net && !G.paused && typeof setPaused === 'function') setPaused(true); } catch (_) {} }
  function lost() {
    if (contextLost) return;
    contextLost = true; lostAt = now(); pauseForGraphics();
    overlay('Графика восстанавливается…');
    setTimeout(() => { if (contextLost && now() - lostAt >= 5900) overlay('Графика не восстановилась. Прогресс сохранён.', true); }, 6000);
  }
  function restored() {
    contextLost = false; failures = 0; overlay('');
    try { battleApi && battleApi.onRestored && battleApi.onRestored(); } catch (_) {}
    apply();
  }
  // LOW: textures larger than the profile cap (1024 px) are resampled once before their first upload.
  // UVs and materials are untouched; the original size is kept in texture.userData.cdOrigSize.
  const cappedTex = new WeakSet();
  let texStats = { capped: 0, savedMB: 0 };
  function capTextures(root, max) {
    if (!root || !max || max >= 2048) return;
    root.traverse(o => {
      for (const m of [].concat(o.material || [])) {
        if (!m) continue;
        for (const k of ['map', 'emissiveMap', 'alphaMap', 'bumpMap', 'normalMap', 'roughnessMap']) {
          const tex = m[k], im = tex && tex.image;
          if (!tex || cappedTex.has(tex) || !im || !(im.width > max || im.height > max)) continue;
          if (!(im instanceof HTMLCanvasElement || im instanceof HTMLImageElement || (typeof ImageBitmap !== 'undefined' && im instanceof ImageBitmap))) continue;
          cappedTex.add(tex);
          const k2 = max / Math.max(im.width, im.height), c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(im.width * k2)); c.height = Math.max(1, Math.round(im.height * k2));
          try { const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height); } catch (_) { continue; }
          tex.userData = tex.userData || {}; tex.userData.cdOrigSize = [im.width, im.height];
          texStats.capped++; texStats.savedMB += (im.width * im.height - c.width * c.height) * 4 * 1.33 / 1048576;
          tex.image = c; tex.needsUpdate = true;
        }
      }
    });
  }
  function install() {
    if (typeof V === 'undefined' || !V.ok || V.__cdq) return;
    V.__cdq = true;
    const frame = V.frame, begin = V.begin, stop = V.stop;
    V.begin = function (state) {
      step = Math.max(0, sessionStep - 1); slow = good = 0; probing = null; osCapped = false; windows = headroomWindows = 0; fpsSum = 0;
      battleStart = changedAt = now(); W.start = battleStart; W.raf = W.frames = W.work = 0; fast.easy = fast.hard = 0; if (fast.fails) fast.fails--; W.lastDraw = 0; W.nextDraw = 0; failures = 0;
      apply(true);
      const r = begin.call(this, state);
      if (battleApi && battleApi.scene) capTextures(battleApi.scene, prof.textures);
      return r;
    };
    V.stop = function (...a) { if (battleStart) { sessionStep = osCapped ? 0 : step; battleEnd(); } battleStart = 0; step = 0; apply(); return stop.apply(this, a); };
    V.frame = function (state) {
      const t = now();
      // display refresh estimate from the raw rAF cadence (before the cap)
      if (W.lastRaf) { const gap = t - W.lastRaf; if (gap > 4 && gap < 40) { rafGaps.push(gap); if (rafGaps.length > 90) rafGaps.shift(); } }
      W.lastRaf = t;
      if (rafGaps.length >= 30 && (!displayHz || ++W.hzTick % 60 === 0)) {
        const s = [...rafGaps].sort((a, b) => a - b), hz = Math.round(1000 / s[Math.floor(s.length * .3)]);
        if (!displayHz || Math.abs(hz - displayHz) > 4) { displayHz = hz; invalidate(); renderNote(); }
      }
      const active = !!state && !state.done && !document.hidden && !(state.paused && state.menu);
      if (contextLost || (battleApi && battleApi.isLost && battleApi.isLost())) { if (!contextLost) lost(); return; }
      if (active) W.raf++;
      // frame-rate cap: fixed simulation steps are untouched (game.js), only drawing is paced
      const fps = current().fps, interval = 1000 / fps;
      if (active && displayHz && fps < displayHz - 3) {
        if (t - W.nextDraw < -2) return;
        W.nextDraw = Math.max(W.nextDraw + interval, t);
      } else W.nextDraw = t;
      const begun = now();
      try { const r = frame.call(this, state); failures = 0; return r; }
      catch (e) {
        failures++;
        if (battleApi && battleApi.isLost && battleApi.isLost()) { lost(); return; }
        if (failures === 1) console.error('Crystal Dominion frame:', e);
        if (failures === 30) { pauseForGraphics(); overlay('Ошибка графики. Продолжить можно из паузы.', true); }
      } finally {
        if (active) {
          const work = now() - begun; W.frames++; W.work += work;
          if (W.lastDraw && t - W.lastDraw > 2.2 * interval) W.jank++;
          W.lastDraw = t;
          if (t - W.start >= 2000) windowDone(t);
        } else { W.start = t; W.raf = W.frames = 0; W.work = 0; W.lastDraw = 0; }
      }
    };
  }

  /* ------------------------------------------------------------------ settings UI */
  let ui = null;
  function renderNote() {
    if (!ui) return;
    const c = current(), effective = forced ? `Задано адресом: ${prof.label}` : store.mode === 'auto' ? `Авто → ${prof.label}` : prof.label;
    const res = pixelRatio(c.scale);
    ui.note.textContent = `${effective} · до ${c.fps} кадров/с · разрешение ×${res.toFixed(2)}${c.shadows ? ` · тени ${prof.shadow}` : ' · без теней'}. ${prof.note}.`;
    if (store.mode === 'auto' && auto.reason && auto.reason.length && !forced) ui.note.textContent += ` Причина выбора: ${auto.reason.slice(-3).join(', ')}.`;
    const o90 = ui.fps.querySelector('option[value="90"]');
    if (o90) { o90.disabled = !hz90(); o90.textContent = hz90() ? '90 (экран 90 Гц)' : '90 (нужен экран 90 Гц)'; }
  }
  function bindUI() {
    const mode = document.querySelector('#gfx-mode'), fps = document.querySelector('#gfx-fps'), note = document.querySelector('#gfx-note'), reload = document.querySelector('#gfx-reload');
    if (!mode || !fps || !note) return;
    ui = { mode, fps, note, reload };
    mode.value = store.mode; fps.value = store.fps;
    mode.addEventListener('change', () => {
      store.mode = ['auto', ...TIERS].includes(mode.value) ? mode.value : 'auto'; save();
      const next = forced || (store.mode === 'auto' ? auto.tier : store.mode);
      const needsReload = next !== tier;
      prof = PROFILES[next]; buildLadder(); step = 0; apply();
      if (reload) reload.hidden = !needsReload;
    });
    fps.addEventListener('change', () => { store.fps = ['auto', '30', '60', '90'].includes(fps.value) ? fps.value : 'auto'; save(); W.nextDraw = 0; invalidate(); renderNote(); });
    if (reload) reload.addEventListener('click', () => {
      try { if (typeof G !== 'undefined' && G && !G.done) return; } catch (_) {}
      location.reload();
    });
    renderNote();
  }

  /* ------------------------------------------------------------------ public API */
  window.CDQuality = {
    PROFILES, tier: () => tier, profile: () => prof, buildProfile: () => PROFILES[tier],
    level: () => current().level, fps: () => current().fps, pixelRatio, mode: () => forced ? 'forced' : store.mode,
    // Before the loading screen: the settings the next battle will start with, so nothing is rebuilt afterwards.
    beforeBattle() { step = Math.max(0, sessionStep - 1); osCapped = false; apply(true); },
    capTextures: root => capTextures(root, prof.textures),
    // render3d.js registers its renderer here: { canvas, setPixelRatio(pr), setShadows(on, profile), onRestored(), isLost() }
    attachBattle(api) {
      battleApi = api;
      if (api && api.canvas) {
        api.canvas.addEventListener('webglcontextlost', () => lost());
        api.canvas.addEventListener('webglcontextrestored', () => restored());
      }
    },
    summary() { const c = current(); return `${prof.label}${store.mode === 'auto' && !forced ? ' (авто)' : ''} · ×${pixelRatio(c.scale).toFixed(2)} · ${shadowsLive ? 'тени' : 'без теней'} · эффекты ${c.level} · до ${c.fps} к/с · шаг ${step}/${ladder.length}${osCapped ? ' · лимит ОС' : ''}`; },
    state() { const c = current(); return { tier, profile: prof.id, mode: forced ? 'forced' : store.mode, fpsSetting: store.fps, step, ladder: ladder.map(s => s.kind + ':' + s.value), ...c,
      pixelRatio: pixelRatio(c.scale), textures: { cap: prof.textures, capped: texStats.capped, savedMB: +texStats.savedMB.toFixed(1) }, displayHz, osCapped, contextLost, failures, lastFps, lastWork, auto: store.auto, learn: store.learn, budget: prof.budget }; },
    // test hooks
    _force(stepN, freeze = true) { frozen = !!freeze; step = Math.max(0, Math.min(ladder.length, stepN | 0)); apply(true); return this.state(); },
    _hz(v) { displayHz = v; invalidate(); renderNote(); },
    _pr(v) { frozen = true; if (battleApi) battleApi.setPixelRatio(v); }, _scene: () => battleApi && battleApi.scene,
    _classify: gpuClass
  };
  document.documentElement.dataset.gfx = prof.id;
  const ready = () => { install(); bindUI(); apply(); if (inApp) setTimeout(learnGpu, 9000); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else setTimeout(ready, 0);
})();
