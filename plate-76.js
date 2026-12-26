'use strict';
/* Светорун 6.1.2 · build 76 — the still arena is painted once.
   The battle camera does not move, and most of the arena does not either: about 90 stones, walls, plants and roofs used
   to be sent to the graphics chip again for every frame. Now everything that has not changed for a while is painted once,
   twice as sharp, together with its depth, and each frame starts from that picture. Fighters, effects and everything that
   moves, glows or changes colour are drawn on top as before and still hide behind towers.
   Nothing has to be marked by hand: a part that starts to change is noticed and drawn live again.
   Only looks and speed: no rules, no save. ?plate=0 turns it off. */
window.CDPlate = (() => {
  const QUIET = 24, COOL = 240, GAP = 40, HOT = 3, MAX = 4096;
  function create(R, sc) {
    const T = window.THREE, params = new URLSearchParams(location.search);
    if (!T || !R.capabilities.isWebGL2 || params.get('plate') === '0') return null;
    const depthOk = R.capabilities.precision === 'highp';
    if (!depthOk) return null;
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2), new T.RawShaderMaterial({
      glslVersion: T.GLSL3, depthTest: true, depthWrite: true, depthFunc: T.AlwaysDepth, toneMapped: false, fog: false,
      uniforms: { c: { value: null }, d: { value: null } },
      vertexShader: 'in vec3 position;out vec2 v;void main(){v=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: 'precision highp float;uniform sampler2D c;uniform highp sampler2D d;in vec2 v;out vec4 o;void main(){o=vec4(texture(c,v).rgb,1.);gl_FragDepth=texture(d,v).r;}'
    }));
    quad.name = 'Arena plate 7.6'; quad.renderOrder = -1e9; quad.frustumCulled = false; quad.visible = false; quad.matrixAutoUpdate = false; quad.userData.plate = true;
    let rt = null, parts = [], frameNo = 0, dirty = true, painted = -1e9, ready = false, still = 0, scanAt = 0, off = false, turn = 0;
    const camKey = new Float64Array(32), lightKey = [], litBy = []; let sizeKey = '';
    const stats = { on: false, paints: 0, still: 0, live: 0, why: '' }, size = new T.Vector2();
    const BUILT = new Set(['diffuse', 'opacity', 'map', 'uvTransform', 'uv2Transform', 'alphaMap', 'emissive', 'roughness', 'metalness', 'envMapIntensity', 'toneMappingExposure', 'receiveShadow', 'lightProbe']);

    function track() {                                                    // every mesh except fighters (they always move)
      const seen = new Set(parts.map(p => p.o)), fresh = [];
      for (const root of sc.children) {
        if (root === quad || root.isLight || root.isCamera) continue;
        let fighter = false; root.traverse(o => { if (o.isSkinnedMesh) fighter = true; }); if (fighter) continue;
        root.traverse(o => { if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && !seen.has(o)) fresh.push(o); });
      }
      for (const o of fresh) parts.push({ o, sig: [], since: frameNo, hot: 0, fixed: false, extra: null });
      parts = parts.filter(p => { let q = p.o; while (q && q !== sc) q = q.parent; if (q) return true; if (p.fixed) { release(p); dirty = true; } return false; });
    }
    const release = p => { p.fixed = false; p.o.layers.set(0); };
    const custom = m => {                                                 // numbers of the material's own shader parts, for example its clock
      const u = R.properties.get(m).uniforms; if (!u) return null; const list = [];
      for (const k in u) if (!BUILT.has(k)) { const v = u[k] && u[k].value; if (typeof v === 'number') list.push(u[k], ''); else if (v && v.isColor) for (const c of ['r', 'g', 'b']) list.push(u[k].value, c); else if (v && (v.isVector2 || v.isVector3 || v.isVector4)) for (const c of ['x', 'y', 'z']) if (c in v) list.push(u[k].value, c); }
      return list;
    };
    const path = o => { const n = []; while (o && o !== sc) { n.push(o.name || o.type + (o.parent ? o.parent.children.indexOf(o) : '')); o = o.parent; } return n.reverse().join('/'); };
    function look(p) {                                                    // true when anything that can be seen has changed
      const o = p.o, s = p.sig, m = Array.isArray(o.material) ? o.material[0] : o.material; let i = 0, changed = false;
      const put = v => { if (s[i] !== v) { if (!(typeof v === 'number' && Math.abs(v - s[i]) < 1e-4)) { changed = true; p.diff = i; } s[i] = v; } i++; };
      let vis = o.visible, q = o.parent; while (vis && q) { vis = q.visible; q = q.parent; } p.vis = vis; put(vis ? 1 : 0); if (!vis) return changed;
      const e = o.matrixWorld.elements; for (let k = 0; k < 16; k++) if (k !== 3 && k !== 7 && k !== 11 && k !== 15) put(e[k]);
      put(m.id); put(m.opacity); put(m.visible ? 1 : 0); if (m.color) { put(m.color.r); put(m.color.g); put(m.color.b); } if (m.emissive) { put(m.emissive.r); put(m.emissive.g); put(m.emissive.b); put(m.emissiveIntensity); }
      if (m.map) { put(m.map.id); put(m.map.version); put(m.map.offset.x); put(m.map.offset.y); }
      const g = o.geometry; if (g) { put(g.id); put(g.drawRange.count); if (g.attributes.position) put(g.attributes.position.version || 0); if (g.attributes.color) put(g.attributes.color.version || 0); }
      if (o.isInstancedMesh) { put(o.count); put(o.instanceMatrix.version); if (o.instanceColor) put(o.instanceColor.version); }
      if (p.mat !== m || !p.extra) { p.mat = m; p.extra = custom(m); } if (p.extra) for (let k = 0; k < p.extra.length; k += 2) put(p.extra[k + 1] ? p.extra[k][p.extra[k + 1]] : p.extra[k].value);
      return changed;
    }
    function watch() {
      if (frameNo >= scanAt) { track(); scanAt = frameNo + 60; }
      const n = parts.length; turn ^= 1; stats.still = stats.live = 0;
      for (let k = 0; k < n; k++) {
        const p = parts[k]; if (p.fixed) stats.still++; else stats.live++;
        if (p.fixed && (k & 1) === turn) continue;                         // still parts are looked at every second frame
        if (!look(p)) continue;
        p.since = frameNo;
        if (p.fixed) { release(p); p.hot++; dirty = true; stats.why = p.o.name || (p.mat && p.mat.name) || p.o.type; if (stats.log) stats.log.push([frameNo, p.hot, path(p.o), p.diff]); }
      }
    }
    function settle() {                                                   // parts that have calmed down join the painting, all at once
      if (frameNo - painted < GAP && !dirty) return;
      let joined = 0; for (const p of parts) if (!p.fixed && p.hot < HOT && p.vis && frameNo - p.since > (p.hot ? COOL : QUIET)) joined++;
      if (!joined && !dirty) return;
      if (joined < 3 && !dirty && frameNo - painted < COOL * 2) return;
      if (frameNo - painted >= GAP || !ready) for (const p of parts) if (!p.fixed && p.hot < HOT && p.vis && frameNo - p.since > (p.hot ? COOL : QUIET)) { p.fixed = true; p.o.layers.set(1); dirty = true; if (stats.log) stats.log.push([frameNo, p.hot, 'JOIN ' + path(p.o), 0]); }
    }
    function sameView(cam) {
      let same = true; const a = cam.matrixWorld.elements, b = cam.projectionMatrix.elements;
      for (let i = 0; i < 16; i++) { if (Math.abs(camKey[i] - a[i]) > 1e-6 || Math.abs(camKey[i + 16] - b[i]) > 1e-9) same = false; camKey[i] = a[i]; camKey[i + 16] = b[i]; }
      return same;
    }
    // The light of the realm drifts slowly all the time. The painting follows it in rare small steps nobody can see.
    function lightDrift() {
      let i = 0, max = 0; const put = v => { if (litBy[i] === undefined) litBy[i] = v; const d = Math.abs(litBy[i] - v); if (d > max) max = d; lightKey[i] = v; i++; };
      put(R.toneMappingExposure); if (sc.background && sc.background.isColor) { put(sc.background.r); put(sc.background.g); put(sc.background.b); }
      for (const l of sc.children) if (l.isLight) { l.layers.mask = 3; if (l.isPointLight) continue; put(l.intensity); put(l.color.r); put(l.color.g); put(l.color.b); if (l.groundColor) { put(l.groundColor.r); put(l.groundColor.g); put(l.groundColor.b); } if (l.isDirectionalLight) { const n = l.position.length() || 1; put(l.position.x / n); put(l.position.y / n); put(l.position.z / n); } }
      return max;
    }
    function paint(cam) {
      R.getDrawingBufferSize(size); const k = Math.min(2, MAX / Math.max(size.x, size.y), (R.capabilities.maxTextureSize || 2048) / Math.max(size.x, size.y)), w = Math.max(1, Math.round(size.x * k)), h = Math.max(1, Math.round(size.y * k));
      if (!rt || rt.width !== w || rt.height !== h) {
        if (rt) { rt.depthTexture.dispose(); rt.dispose(); }
        rt = new T.WebGLRenderTarget(w, h, { minFilter: T.LinearFilter, magFilter: T.LinearFilter, generateMipmaps: false, stencilBuffer: false });
        rt.texture.encoding = R.outputEncoding; rt.depthTexture = new T.DepthTexture(w, h, T.UnsignedIntType); rt.depthTexture.minFilter = rt.depthTexture.magFilter = T.NearestFilter;
        quad.material.uniforms.c.value = rt.texture; quad.material.uniforms.d.value = rt.depthTexture;
      }
      quad.visible = false; cam.layers.mask = 2;
      // a depth shift depends on the slope inside one pixel, and pixels are k times smaller here
      const shifted = new Set(); for (const p of parts) if (p.fixed && p.mat && p.mat.polygonOffset) shifted.add(p.mat);
      for (const m of shifted) m.polygonOffsetFactor *= k;
      const old = R.getRenderTarget(); try { R.setRenderTarget(rt); R.clear(); R.render(sc, cam); } finally { R.setRenderTarget(old); for (const m of shifted) m.polygonOffsetFactor /= k; }
      dirty = false; ready = true; painted = frameNo; stats.paints++; for (let i = 0; i < lightKey.length; i++) litBy[i] = lightKey[i];
    }
    function whole(cam) { quad.visible = false; cam.layers.mask = 3; stats.on = false; R.render(sc, cam); }
    return {
      stats, quad, parts: () => parts,
      begin() { for (const p of parts) if (p.fixed) release(p); parts = []; scanAt = frameNo; dirty = true; ready = false; still = 0; painted = -1e9; off = false; litBy.length = 0; if (quad.parent !== sc) sc.add(quad); quad.visible = false; stats.paints = 0; },
      end() { for (const p of parts) if (p.fixed) release(p); parts = []; quad.visible = false; if (rt) { rt.depthTexture.dispose(); rt.dispose(); rt = null; } ready = false; },
      // still: the camera is where the battle keeps it (no opening flight, no finish shot)
      render(cam, calm) {
        frameNo++;
        if (off) { whole(cam); return; }
        const auto = sc.autoUpdate;
        try {
          sc.updateMatrixWorld(); if (cam.parent === null) cam.updateMatrixWorld(); sc.autoUpdate = false;                 // once a frame is enough
          const view = sameView(cam); R.getDrawingBufferSize(size); const sk = size.x + 'x' + size.y, fits = sk === sizeKey; sizeKey = sk; const drift = lightDrift(); watch();
          if (!fits || !view || drift > .15 || (drift > .025 && frameNo - painted > 150)) { dirty = true; if (stats.log) stats.log.push([frameNo, 0, !fits ? 'SIZE' : !view ? 'VIEW' : 'LIGHT', Math.round(drift * 100)]); }
          still = calm && view && fits ? still + 1 : 0;
          const shadow = R.shadowMap.enabled && (R.shadowMap.needsUpdate || R.shadowMap.autoUpdate);
          if (still < 3 || shadow) { if (shadow) dirty = true; whole(cam); return; }
          settle(); if (!parts.some(p => p.fixed)) { whole(cam); return; }
          if (dirty) paint(cam);
          quad.visible = true; cam.layers.mask = 1; stats.on = true; R.render(sc, cam); cam.layers.mask = 3; quad.visible = false;
        } catch (e) { console.warn('Arena plate:', e.message); off = true; for (const p of parts) if (p.fixed) release(p); R.setRenderTarget(null); whole(cam); }
        finally { sc.autoUpdate = auto; }
      }
    };
  }
  return { create };
})();
