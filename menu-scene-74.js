'use strict';
/* Светорун 6.1 · build 74 — the living sanctuary behind the main menu.
   One small WebGL picture: the painting (sanctuary-bg.webp) with moving water, mist, stars and lights
   (sanctuary-mask-74.webp says where they are), a real 3D crystal in a rune ring and the player's own squad.
   Only looks: never writes the save, the deck or the battle. Sleeps while the menu is hidden.
   Weak phones get one still frame of the same scene; without WebGL the painting stays as a plain picture. */
var CDMenuScene = (() => {
  const $ = s => document.querySelector(s), app = $('#app'), box = $('#menu-scene'), stage = $('#lobby-stage'), still = box && box.querySelector('.ms-still');
  if (!box || !stage) return null;
  const IMG_W = 1000, IMG_H = 1500, FLOOR = 836, Q = 7.25, PITCH = 14.4 * Math.PI / 180, FEET = 1040;   // painting pixels; Q = pixels per world unit
  const view = { w: 0, h: 0, s: 1, x: 0, y: 0, heart: 560, heartH: 210, k: 1 };
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let forceStill = false, stillKey = '';
  let state = null, broken = 0, revealed = false, revealAt = 0, raf = 0, last = 0, boost = 0, making = false, ticket = 0;
  const now = () => performance.now(), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const tier = () => (window.CDQuality && CDQuality.tier ? CDQuality.tier() : 'medium');
  const mode = () => app.dataset.lobbyMode || 'light', moving = () => (mode() === 'auto' && !forceStill) || mode() === 'full';

  /* ---------------------------------------------------------------- where the painting sits */
  function layout() {
    const a = app.getBoundingClientRect(), main = app.querySelector('main'), r = stage.getBoundingClientRect(), brand = $('.lobby-brand');
    const w = a.width, h = Math.round(r.bottom + (main ? main.scrollTop : 0) - a.top + 30); if (w < 2 || r.height < 2) return false;
    const feet = h - 30 - clamp((r.height - 200) * .22, 34, 86), s = Math.max(w / IMG_W, feet / FEET);
    const changed = view.w !== w || view.h !== h; Object.assign(view, { w, h, s, x: (w - IMG_W * s) / 2, y: Math.min(0, feet - FEET * s) });
    const logo = brand ? brand.getBoundingClientRect().bottom + (main ? main.scrollTop : 0) - a.top : 150;
    // the crystal hangs between the logo and the squad: smaller screens get a smaller crystal, never a hidden one
    const top = (logo + 3 - view.y) / s; view.k = clamp((FEET - top) * .76 / 350, .6, 1); const low = FEET - 350 * view.k + 52;
    view.heartH = clamp(low - top, 128, 310); view.heart = low - view.heartH / 2;
    box.style.height = h + 'px';
    for (const [k, v] of [['--iw', IMG_W * s], ['--ix', view.x], ['--iy', view.y], ['--hx', w / 2], ['--hy', view.y + view.heart * s]]) document.documentElement.style.setProperty(k, v.toFixed(1) + 'px');
    if (changed && state) resize();
    return true;
  }

  /* ---------------------------------------------------------------- shaders */
  const NOISE = `float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
    float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1.,0.)),f.x),mix(h21(i+vec2(0.,1.)),h21(i+vec2(1.,1.)),f.x),f.y);}`;
  const BG_V = 'varying vec2 v;void main(){v=vec2(uv.x,1.-uv.y);gl_Position=vec4(position.xy,.999,1.);}';
  const BG_F = `precision highp float;varying vec2 v;uniform sampler2D uMap,uMask;uniform float uT,uReveal,uWave,uFlash;uniform vec4 uView;uniform vec2 uPan,uHeart;${NOISE}
    vec3 mk(vec2 p){return texture2D(uMask,vec2(p.x,1.-p.y)).rgb;}
    void main(){
      vec2 p=uView.xy+v*uView.zw;p+=uPan*(mk(p).b-.45);vec3 m=mk(p);
      float f1=n2(vec2(p.x*150.,p.y*30.-uT*3.4)),f2=n2(vec2(p.x*64.+9.,p.y*15.-uT*2.1)),w=m.r;
      vec2 q=p+vec2(w*(f2-.5)*.007,w*(f1-.5)*.012);
      vec3 c=texture2D(uMap,vec2(q.x,1.-q.y)).rgb;
      c+=w*vec3(.5,.8,.95)*smoothstep(.62,1.02,f1*.62+f2*.55)*.7;
      float sky=(1.-smoothstep(.02,.1,m.b))*smoothstep(.27,.1,p.y);
      vec2 g=p*vec2(34.,51.),id=floor(g);float r=h21(id),tw=.5+.5*sin(uT*(1.+r*2.4)+r*40.);
      float st=step(.72,r)*smoothstep(.11,.0,length(fract(g)-.5-.32*(vec2(h21(id+3.),h21(id+7.))-.5)));
      c+=sky*st*tw*vec3(.8,.88,1.)*.95;
      vec2 mo=(p-vec2(.731,.1265))*vec2(1.,1.5);c+=vec3(.42,.46,.85)*exp(-dot(mo,mo)*95.)*(.34+.1*sin(uT*.7));
      float mist=smoothstep(.4,.485,p.y)*smoothstep(.532,.5,p.y)*(1.-smoothstep(.42,.56,m.b));
      float fb=n2(vec2(p.x*5.-uT*.075,p.y*17.))*.6+n2(vec2(p.x*12.+uT*.1,p.y*34.-uT*.05))*.4;
      c=mix(c,vec3(.66,.74,1.),mist*smoothstep(.25,.85,fb)*.55);
      float br=.5+.5*sin(uT*1.7+p.x*11.+p.y*5.);c+=(c*.9+.06)*m.g*(.25+.95*br);
      vec2 e=(p-vec2(.5,.5573))/vec2(.298,.0495);float rr=length(e),a=atan(e.y,e.x),al=smoothstep(.515,.53,p.y);
      float gold=clamp((c.r-c.b)*2.4+.12,0.,1.),sw=pow(.5+.5*cos(a-uT*.8),22.)+pow(.5+.5*cos(a-uT*.8+3.14),22.);
      c+=al*vec3(1.,.72,.34)*gold*smoothstep(.34,.05,abs(rr-.86))*sw*.85;
      c+=al*vec3(.08,.42,.6)*exp(-rr*rr*1.1)*(.3+.12*sin(uT*1.1)+uFlash);
      vec2 dh=(p-uHeart)*vec2(1.,1.5);float d=length(dh);c+=vec3(.05,.2,.3)*exp(-d*d*16.)*(.6+uFlash*2.);
      vec3 dk=mix(vec3(dot(c,vec3(.3,.5,.2))),c,.3)*vec3(.17,.19,.36);float k=smoothstep(uReveal,uReveal-.34,d);
      c=mix(dk,c,k)+vec3(.4,.85,1.)*smoothstep(.19,0.,abs(d-uReveal+.15))*uWave*.62;
      c+=(h21(gl_FragCoord.xy)-.5)*.008;gl_FragColor=vec4(c,1.);}`;
  const GEM_V = `attribute vec3 bary;varying vec3 vN,vB,vP;varying vec2 vS;void main(){mat4 im=mat4(1.);
    #ifdef USE_INSTANCING
    im=instanceMatrix;
    #endif
    vB=bary;vP=position;vN=normalize(normalMatrix*mat3(im)*normal);gl_Position=projectionMatrix*modelViewMatrix*im*vec4(position,1.);vS=gl_Position.xy*.5+.5;}`;
  const GEM_F = `precision highp float;varying vec3 vN,vB,vP;varying vec2 vS;uniform sampler2D uMap;uniform vec4 uView;uniform float uT,uLit,uFlash;
    void main(){vec3 n=normalize(vN);if(!gl_FrontFacing)n=-n;vec2 s=vec2(vS.x,1.-vS.y)*uView.zw+uView.xy;s-=vec2(n.x,-n.y)*vec2(.11,.08);
      vec3 rf=texture2D(uMap,vec2(clamp(s.x,.01,.99),1.-clamp(s.y,.01,.99))).rgb;float fr=pow(1.-clamp(n.z,0.,1.),1.8);
      float sh=clamp(dot(n,normalize(vec3(-.45,.75,.5))),0.,1.),up=smoothstep(-.6,.55,vP.y);
      vec3 deep=mix(vec3(.02,.3,.62),vec3(.2,.82,1.),sh*.75+up*.25);vec3 c=deep*.82+rf*vec3(.35,.62,.72);
      c+=vec3(.75,1.,1.)*pow(sh,9.)*.85+vec3(.35,.85,1.)*fr*.55;
      float core=exp(-dot(vP.xz,vP.xz)*3.)*smoothstep(1.,.0,abs(vP.y));c+=vec3(.2,.55,.6)*core*(.55+.2*sin(uT*1.9));
      vec3 b=smoothstep(vec3(0.),fwidth(vB)*1.5,vB);float ed=1.-min(min(b.x,b.y),b.z);c+=vec3(.75,1.,1.)*ed*.55;
      float gl=pow(max(0.,1.-abs(fract(vP.y*.32+vP.x*.2-uT*.13)-.5)*9.),2.);c+=vec3(.9,1.,1.)*gl*.35;
      c=mix(vec3(dot(c,vec3(.33)))*vec3(.18,.2,.33),c,uLit)+uFlash*vec3(.5,.7,.75);gl_FragColor=vec4(c,1.);}`;
  const GOLD_F = `precision mediump float;varying vec3 vN,vP;uniform float uT,uLit;void main(){vec3 n=normalize(vN);float t=n.y*.5+.5;
      vec3 c=mix(vec3(.30,.15,.06),vec3(.95,.66,.28),smoothstep(.1,.7,t));c=mix(c,vec3(1.,.95,.72),smoothstep(.72,.98,t));
      c+=vec3(.2,.6,.75)*pow(1.-abs(n.z),3.)*.5;float a=atan(vP.y,vP.x);c+=vec3(1.,.9,.6)*pow(.5+.5*cos(a*1.-uT*1.6),40.)*.8;
      gl_FragColor=vec4(mix(c*vec3(.2,.2,.32),c,uLit),1.);}`;
  const GOLD_V = 'varying vec3 vN,vP;void main(){vN=normalize(normalMatrix*normal);vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
  const FLAT_V = 'varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
  const HALO_F = `precision mediump float;varying vec2 v;uniform float uT,uLit,uFlash;${NOISE}void main(){float r=length(v),a=atan(v.y,v.x);
      float ray=n2(vec2(a*3.2+uT*.16,uT*.12))*n2(vec2(a*5.1-uT*.11,3.+uT*.07));float e=smoothstep(1.,.15,r);
      float k=exp(-r*r*7.)*.62+ray*e*e*(.55+uFlash)+exp(-r*r*3.)*uFlash;gl_FragColor=vec4(vec3(.32,.8,1.)*k*uLit,1.);}`;
  const DISC_F = `precision mediump float;varying vec2 v;uniform float uGlow,uT;void main(){float r=length(v),a=atan(v.y,v.x);
      float sh=smoothstep(1.,.1,r)*.62;float ring=smoothstep(.06,.0,abs(r-.86))+smoothstep(.04,.0,abs(r-.7))*step(.0,sin(a*9.+uT*.9))*.8;
      gl_FragColor=vec4(vec3(.35,.86,1.)*ring*uGlow,max(sh*(1.-smoothstep(.6,.9,r)),ring*uGlow));}`;
  const BEAM_F = `precision mediump float;varying vec2 v;uniform float uK,uT;${NOISE}void main(){float x=abs(v.x),y=v.y*.5+.5;float n=n2(vec2(v.x*9.,y*5.-uT*4.));
      float k=(smoothstep(1.,.0,x)*.55+smoothstep(.3,.0,x))*smoothstep(1.,.25,y)*(.7+.5*n);gl_FragColor=vec4(vec3(.5,.92,1.)*k*uK,1.);}`;
  const DUST_V = `attribute vec4 seed;uniform float uT,uPx;varying float vA;varying vec3 vC;void main(){float t=fract(uT*(.03+.05*seed.w)+seed.z);vec3 p=position;
      p.y+=t*46.;p.x+=sin(uT*.5+seed.x*40.)*3.;vA=sin(t*3.1416)*(.35+.65*abs(sin(uT*(1.+seed.y*2.)+seed.x*30.)));
      vC=seed.y>.62?vec3(1.,.82,.45):vec3(.5,.93,1.);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);gl_PointSize=uPx*(1.6+seed.w*3.6);}`;
  const DUST_F = 'precision mediump float;varying float vA;varying vec3 vC;uniform float uLit;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vC*(smoothstep(1.,0.,r)*.5+smoothstep(.4,0.,r))*vA*uLit,1.);}';

  /* ---------------------------------------------------------------- building blocks */
  function gemGeometry(T) {                                                     // tall hexagonal crystal, one normal per facet
    const ring = (y, r, o) => Array.from({ length: 6 }, (_, i) => { const a = (i + o) * Math.PI / 3; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
    const top = [0, 1, 0], low = [0, -1, 0], a = ring(.36, .43, 0), b = ring(-.3, .36, .5), P = [], tri = (...t) => t.forEach(p => P.push(...p));
    for (let i = 0; i < 6; i++) { const j = (i + 1) % 6; tri(top, a[j], a[i]); tri(a[i], a[j], b[i]); tri(a[j], b[j], b[i]); tri(low, b[i], b[j]); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3));
    g.setAttribute('bary', new T.Float32BufferAttribute(Array.from({ length: P.length / 9 }, () => [1, 0, 0, 0, 1, 0, 0, 0, 1]).flat(), 3)); g.computeVertexNormals(); return g;
  }
  const load = (T, url) => new Promise((ok, no) => new T.TextureLoader().load(url, t => { t.minFilter = t.magFilter = T.LinearFilter; t.generateMipmaps = false; t.wrapS = t.wrapT = T.ClampToEdgeWrapping; ok(t); }, undefined, no));

  async function create() {
    if (typeof THREE === 'undefined') throw Error('no THREE');
    const T = THREE, [map, mask] = await Promise.all([load(T, 'sanctuary-bg.webp'), load(T, 'sanctuary-mask-74.webp')]);
    const canvas = document.createElement('canvas'); canvas.className = 'ms-live';
    const t = tier(), renderer = new T.WebGLRenderer({ canvas, alpha: false, antialias: t !== 'low', powerPreference: t === 'high' ? 'high-performance' : 'default' });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, t === 'high' ? 2 : t === 'medium' ? 1.6 : 1.25));
    renderer.outputEncoding = T.sRGBEncoding; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1; renderer.setClearColor(0x0c0b1c, 1);
    const u = { uMap: { value: map }, uMask: { value: mask }, uT: { value: 0 }, uReveal: { value: 0 }, uWave: { value: 0 }, uFlash: { value: 0 }, uLit: { value: 0 }, uPx: { value: 1 },
      uView: { value: new T.Vector4(0, 0, 1, 1) }, uPan: { value: new T.Vector2() }, uHeart: { value: new T.Vector2(.5, .4) } };
    const scene = new T.Scene(), cam = new T.OrthographicCamera(-50, 50, 50, -50, 1, 900), sh = (vertexShader, fragmentShader, extra = {}, uni = {}) => new T.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...u, ...uni }, ...extra });
    cam.position.set(0, Math.sin(PITCH) * 400, Math.cos(PITCH) * 400); cam.rotation.x = -PITCH;
    const add = { transparent: true, blending: T.AdditiveBlending, depthWrite: false };
    const bg = new T.Mesh(new T.PlaneGeometry(2, 2), sh(BG_V, BG_F, { depthTest: false, depthWrite: false })); bg.renderOrder = -10; bg.frustumCulled = false; scene.add(bg);
    const lights = [new T.HemisphereLight('#cfd4ff', '#4a3a66', .95), new T.DirectionalLight('#ffe2b8', 1.5), new T.DirectionalLight('#69dcff', 1.15), new T.DirectionalLight('#a98cff', .5)];
    lights[1].position.set(-40, 70, 85); lights[2].position.set(30, 45, -70); lights[3].position.set(70, 20, 40); lights.forEach(l => scene.add(l));
    // the heart: crystal, two rune rings, small shards, a halo behind
    const heart = new T.Group(); scene.add(heart); heart.rotation.x = -PITCH;
    const halo = new T.Mesh(new T.PlaneGeometry(2, 2), sh(FLAT_V, HALO_F, add)); halo.renderOrder = -6; halo.position.z = -40; halo.scale.setScalar(3.1); heart.add(halo);
    const gemG = gemGeometry(T), gemM = sh(GEM_V, GEM_F, { extensions: { derivatives: true } }), gem = new T.Mesh(gemG, gemM); heart.add(gem);
    const goldM = sh(GOLD_V, GOLD_F), rings = [[.93, .036], [1.08, .022]].map(([r, w]) => { const m = new T.Mesh(new T.TorusGeometry(r, w, 8, 72), goldM); heart.add(m); return m; });
    const studG = new T.OctahedronGeometry(.085, 0); for (let i = 0; i < 4; i++) { const s = new T.Mesh(studG, goldM), a = i * Math.PI / 2; s.position.set(Math.cos(a) * .93, Math.sin(a) * .93, 0); rings[0].add(s); }
    const bits = new T.InstancedMesh(gemG, gemM, 7); bits.frustumCulled = false; heart.add(bits);
    // rising dust and fireflies in one draw call
    const N = t === 'high' ? 90 : 56, pos = [], seed = []; let z = 7717; const rnd = () => ((z = (z * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < N; i++) { pos.push((rnd() - .5) * 125, -14 + rnd() * 34, -20 + rnd() * 70); seed.push(rnd(), rnd(), rnd(), rnd()); }
    const dg = new T.BufferGeometry(); dg.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); dg.setAttribute('seed', new T.Float32BufferAttribute(seed, 4));
    const dust = new T.Points(dg, sh(DUST_V, DUST_F, add)); dust.frustumCulled = false; dust.renderOrder = 8; scene.add(dust);
    const s = { T, renderer, canvas, u, scene, cam, heart, gem, rings, bits, squad: new T.Group(), heroes: [], sh, add, key: '', t: 0, work: 0, n: 0, gap: 0, slow: 0, small: false, m4: new T.Matrix4(), pan: { x: 0, y: 0, tx: 0, ty: 0 } };
    scene.add(s.squad);
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (state === s) { broken++; drop(); } }, { once: true });
    return s;
  }
  function resize() {
    const s = state; if (!s || !view.w) return; s.small = false; s.renderer.setSize(view.w, view.h, false);
    const v = [-view.x / (IMG_W * view.s), -view.y / (IMG_H * view.s), view.w / (IMG_W * view.s), view.h / (IMG_H * view.s)]; s.u.uView.value.set(...v);
    const X0 = v[0] * IMG_W, Y0 = v[1] * IMG_H; Object.assign(s.cam, { left: (X0 - 500) / Q, right: (X0 + v[2] * IMG_W - 500) / Q, top: (FLOOR - Y0) / Q, bottom: (FLOOR - Y0 - v[3] * IMG_H) / Q }); s.cam.updateProjectionMatrix();
    s.u.uHeart.value.set(.5, view.heart / IMG_H); s.u.uPx.value = s.renderer.getPixelRatio() * Math.max(1, view.w / 390);
    s.heart.position.set(0, (FLOOR - view.heart) / Q / Math.cos(PITCH), 0); s.heartS = view.heartH / Q / 2.35; s.heart.scale.setScalar(s.heartS);
  }

  /* ---------------------------------------------------------------- the squad */
  const SIZE = { colossus: 1.12, brute: 1.06, gryphon: 1.04, guard: 1, imp: .82, swarm: .72, hounds: .74 }, HIGH = { colossus: 34, brute: 39, gryphon: 38, guard: 39, imp: 33, swarm: 20, hounds: 23, archer: 37, mage: 41, priest: 41, summoner: 43 };
  const PLACE = { 1: [[0, 1040, 1.12]], 2: [[-128, 1012, 1.05], [128, 1012, 1.05]], 3: [[0, 1050, 1.1], [-228, 958, .98], [228, 958, .98]], 4: [[-116, 1050, 1.04], [116, 1050, 1.04], [-292, 948, .95], [292, 948, .95]] };
  const deck = () => { try { return S.deck.filter(id => HIGH[id]); } catch (_) { return ['guard']; } };
  const lvl = id => { try { return levelOf(id); } catch (_) { return 1; } }, tint = id => { try { return CDSkins.tintFor(id); } catch (_) { return null; } };
  const squadKey = () => deck().map(id => id + lvl(id) + ((tint(id) || {}).key || '')).join();
  function clearSquad(s) { for (const h of s.heroes) { h.rig.dispose(); h.disc.material.dispose(); h.beam.material.dispose(); } s.heroes = []; s.squad.clear(); }
  async function buildSquad() {
    const s = state; if (!s || typeof ArenaCharacterModels === 'undefined' || !ArenaCharacterModels) return;
    const key = squadKey(); if (s.key === key) return; s.key = key;
    await ArenaCharacterModels.preload(); if (state !== s || s.key !== key) return;
    clearSquad(s); const ids = deck().slice(0, 4), at = PLACE[ids.length] || [], T = s.T;
    if (!s.discG) { s.discG = new T.PlaneGeometry(2, 2); s.discG.rotateX(-Math.PI / 2); s.beamG = new T.PlaneGeometry(2, 2); }
    ids.forEach((id, i) => {
      const [dx, py, k] = at[i], g = new T.Group(), body = new T.Group(); g.position.set(dx / Q, 0, (py - FLOOR) / Q / Math.sin(PITCH)); g.add(body); s.squad.add(g);
      const rig = ArenaCharacterModels.instantiate(id, 0, body, { shadows: false, lod: tier() === 'low' ? 1 : 0, level: lvl(id), tint: tint(id) }), size = (SIZE[id] || 1) * k * 48 / HIGH[id];     // 48 units ≈ 350 painting pixels
      body.scale.setScalar(size); body.rotation.y = -dx / 268 * .42;
      const disc = new T.Mesh(s.discG, s.sh(FLAT_V.replace('uv*2.-1.', 'uv*2.-1.'), DISC_F, { transparent: true, depthWrite: false, depthTest: false }, { uGlow: { value: 0 } })); disc.scale.set(17 * k, 1, 17 * k); disc.position.y = .2; disc.renderOrder = -4; g.add(disc);
      const beam = new T.Mesh(s.beamG, s.sh(FLAT_V, BEAM_F, { ...s.add, depthTest: false }, { uK: { value: 0 } })); beam.scale.set(13 * k, 48, 1); beam.position.y = 44; beam.rotation.x = -PITCH; beam.renderOrder = 6; g.add(beam);
      s.heroes.push({ id, g, body, rig, disc, beam, clip: 'Idle', until: 0, born: 0, x: dx, y: py, next: 0 }); g.visible = false;
    });
    if (revealed) summon(now() + 120);
    if (!moving()) shootStill();
  }
  function summon(t0) { const s = state; if (s) s.heroes.forEach((h, i) => { h.born = t0 + i * 190; h.next = t0 + 5200 + i * 2600; }); boost = Math.max(boost, t0 + 2600); wake(); }
  function pose(s, h, t, dt) {
    if (!h.born || t < h.born) { h.g.visible = false; return; }
    const age = (t - h.born) / 1000; h.g.visible = true; h.body.visible = age > .16;
    h.beam.material.uniforms.uK.value = age < 1.1 ? Math.sin(Math.min(1, age / .22) * Math.PI / 2) * (1 - ease((age - .3) / .8)) * 1.15 : Math.max(0, h.cheer ? 0 : 0);
    h.beam.scale.x = (h.beam.userData.w || (h.beam.userData.w = h.beam.scale.x)) * (1.15 - .75 * ease(age / 1.1));
    h.disc.material.uniforms.uGlow.value = .16 + Math.max(0, 1.1 - age * .9) + Math.max(0, (h.until - t) / 900) * .5;
    if (age < .16) return;
    if (!h.arrived) { h.arrived = true; h.clip = h.rig.has('Spawn') ? 'Spawn' : 'Idle'; h.until = t + (h.rig.duration('Spawn') || 0) * 1000; h.rig.pose(h.clip, .001, 1, true); return; }
    if (h.clip !== 'Idle' && t >= h.until) h.clip = 'Idle';
    if (h.clip === 'Idle' && t > h.next) { act(h, Math.random() < .5 ? 'Attack' : 'Victory', t); h.next = t + 9000 + Math.random() * 9000; }
    h.rig.pose(h.clip, dt, h.clip === 'Idle' ? .85 : 1);
  }
  function act(h, clip, t = now()) { if (!h.rig.has(clip)) clip = 'Attack'; h.clip = clip; h.until = t + Math.min(2.1, h.rig.duration(clip) || .8) * 1000; h.rig.pose(clip, .001, 1, true); }
  // Which hero is under the finger (stage pixels). Returns the rune id so the lobby can say its name.
  function touch(clientX, clientY) {
    const s = state; if (!s || !s.heroes.length) return ''; const a = app.getBoundingClientRect(), px = (clientX - a.left - view.x) / view.s - 500, py = (clientY - a.top - view.y) / view.s;
    const h = [...s.heroes].filter(h => h.g.visible).sort((p, q) => Math.hypot(p.x - px, (p.y - 130 - py) * .7) - Math.hypot(q.x - px, (q.y - 130 - py) * .7))[0];
    if (!h || Math.abs(h.x - px) > 140) return ''; act(h, h.clip === 'Victory' ? 'Attack' : 'Victory'); h.next = now() + 9000; boost = now() + 2500; flash(.5); wake(); return h.id;
  }
  let flashAt = 0, flashK = 0; const flash = (k = 1) => { flashAt = now(); flashK = k; };

  /* ---------------------------------------------------------------- frames */
  function frame(t, dt) {
    const s = state, u = s.u; s.t += dt; u.uT.value = s.t;
    const k = revealed ? (t - revealAt) / 1000 : 0, lit = revealed ? ease(k / .5) : .0;
    u.uReveal.value = revealed ? .05 + ease(k / 1.7) * 1.75 : 0; u.uWave.value = revealed ? Math.max(0, 1 - k / 1.35) : 0; u.uLit.value = lit;
    u.uFlash.value = flashK * Math.max(0, 1 - (t - flashAt) / 900) ** 2;
    const p = s.pan; p.x += (p.tx + Math.sin(s.t * .31) * .010 - p.x) * Math.min(1, dt * 4); p.y += (p.ty + Math.sin(s.t * .23 + 1) * .005 - p.y) * Math.min(1, dt * 4);
    u.uPan.value.set(p.x, p.y); s.squad.scale.setScalar(1); for (const h of s.heroes) h.g.scale.setScalar(view.k); s.squad.position.x = -p.x * .15 * IMG_W / Q; s.squad.position.y = p.y * .15 * IMG_H / Q; s.heart.position.x = -p.x * .02 * IMG_W / Q;
    s.gem.rotation.y = s.t * .45; s.gem.position.y = Math.sin(s.t * .9) * .05;
    s.rings[0].rotation.set(.22 * Math.sin(s.t * .5), .5 * Math.sin(s.t * .37), s.t * .16); s.rings[1].rotation.set(1.15 + .2 * Math.sin(s.t * .4), s.t * .5, 0);
    const d = s.dummy || (s.dummy = new s.T.Object3D()); for (let i = 0; i < 7; i++) { const a = s.t * (.35 + i * .02) + i * .9, r = .78 + .1 * (i % 3); d.position.set(Math.cos(a) * r, Math.sin(s.t * .8 + i * 1.7) * .5 + .05, Math.sin(a) * r); d.rotation.set(i, s.t * .9 + i, .4); d.scale.setScalar(.09 + .035 * (i % 3)); d.updateMatrix(); s.bits.setMatrixAt(i, d.matrix); } s.bits.instanceMatrix.needsUpdate = true;
    for (const h of s.heroes) pose(s, h, t, dt);
    s.renderer.render(s.scene, s.cam);
  }
  const awake = () => state && app.dataset.lobbyActive === '1' && moving() && !document.hidden;
  function tick(t) {
    raf = 0; if (!awake()) return; raf = requestAnimationFrame(tick); const s = state, gap = t - last, busy = t < boost || t - revealAt < 3200;
    if (tier() !== 'high' && !busy && gap < 30) return; last = t; if (s.small) resize();
    const b = now(); try { frame(t, Math.min(.08, gap / 1000)); } catch (e) { console.warn('Menu scene:', e.message); broken = 9; drop(); return; }
    s.work += now() - b; s.gap += Math.min(gap, 400); s.n++;
    if (s.n >= 40) {                                                            // a phone that cannot keep up gets a softer picture, then a still one
      const w = s.work / s.n, g = s.gap / s.n; s.work = s.gap = s.n = 0; if (w > 22 || g > 58) s.slow++; else s.slow = Math.max(0, s.slow - 1);
      if (s.slow >= 2) { s.slow = 0; const r = s.renderer.getPixelRatio(); if (r > 1.05) { s.renderer.setPixelRatio(1); resize(); } else if (mode() !== 'full') { forceStill = true; shootStill(); } }     // «Живая сцена» was chosen by the player: it only gets softer
    }
  }
  function wake() { if (!raf && awake()) { last = now() - 16; raf = requestAnimationFrame(tick); } }
  // One finished frame for weak phones and for the «Лёгкая» / «Статичная» setting: drawn once, then the GPU is released.
  function shootStill() {
    const s = state; if (!s || !view.w || (!s.heroes.length && deck().length)) return;
    if (!revealed) { s.waiting = true; return; }
    const at = [revealAt, flashK]; revealAt = now() - 9000; flashK = 0; for (const h of s.heroes) { h.born = now() - 9000; h.arrived = true; h.clip = 'Idle'; h.until = 0; h.next = Infinity; h.rig.pose('Idle', .35, 1, true); h.rig.pose('Idle', .3); }
    if (s.small) resize(); s.t = 6; frame(now(), 0);
    const c = document.createElement('canvas'); c.width = s.canvas.width; c.height = s.canvas.height; c.className = 'ms-live on'; c.getContext('2d').drawImage(s.canvas, 0, 0);
    box.querySelectorAll('canvas').forEach(x => x.remove()); box.insertBefore(c, still.nextSibling); [revealAt, flashK] = at; box.dataset.live = 'still';
    const key = s.key; free(s); state = null; stillKey = key; still.dataset.w = view.w;
  }
  function free(s) { try { clearSquad(s); s.scene.traverse(o => { if (o.geometry && !o.isSkinnedMesh) o.geometry.dispose(); }); s.u.uMap.value.dispose(); s.u.uMask.value.dispose(); s.renderer.dispose(); s.renderer.forceContextLoss(); } catch (_) { } }
  function drop() { if (raf) cancelAnimationFrame(raf); raf = 0; const s = state; state = null; if (s) { s.canvas.remove(); free(s); } box.dataset.live = '0'; }

  /* ---------------------------------------------------------------- life cycle */
  async function sync() {
    if (app.dataset.lobbyActive !== '1') { if (state && !$('#game').hidden) setTimeout(() => { if (state && !$('#game').hidden && !state.small) { state.small = true; state.renderer.setSize(8, 8, false); } }, 900); return; }   // battle: give the memory of the picture back
    layout(); if (broken > 2) return;
    if (!moving()) { if (box.dataset.live === 'still' && stillKey === squadKey() && still.dataset.w === String(view.w)) return; }
    else if (box.dataset.live === 'still' && !state) { box.dataset.live = '0'; stillKey = ''; }
    if (!state) {
      if (making) return; making = true; const mine = ++ticket;
      try { const s = await create(); if (mine !== ticket) { free(s); return; } state = s; layout(); resize(); if (moving()) { box.querySelectorAll('canvas').forEach(x => x.remove()); box.insertBefore(s.canvas, still.nextSibling); frame(now(), 0); s.canvas.classList.add('on'); box.dataset.live = '1'; } }
      catch (e) { console.info('Menu scene: painting only (' + (e && e.message || e) + ')'); broken = 9; return; } finally { making = false; }
    } else if (state.small) { resize(); frame(now(), 0); }
    try { await buildSquad(); } catch (e) { console.info('Menu squad:', e && e.message); }
    wake();
  }
  // The light wave: the dark sanctuary wakes up from the crystal outwards, then the squad arrives.
  function reveal(quick) {
    if (revealed) return; revealed = true; revealAt = now() - (quick ? 2000 : 0); box.classList.add('lit'); flash(quick ? 0 : 1); boost = now() + 4000;
    if (state) { if (state.waiting) shootStill(); else summon(now() + (quick ? 60 : 650)); }
  }
  let resizeTimer = 0; addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(sync, 120); });
  new MutationObserver(sync).observe(app, { attributes: true, attributeFilter: ['data-lobby-active', 'data-lobby-mode'] });
  const deckEl = $('#deck'); if (deckEl) new MutationObserver(() => { if (app.dataset.lobbyActive === '1' && (state ? state.key : stillKey) !== squadKey()) sync(); }).observe(deckEl, { childList: true });
  document.addEventListener('visibilitychange', wake);
  stage.addEventListener('pointermove', e => { if (!state) return; const r = stage.getBoundingClientRect(); state.pan.tx = ((e.clientX - r.left) / r.width - .5) * .03; state.pan.ty = ((e.clientY - r.top) / r.height - .5) * .012; }, { passive: true });
  for (const t of ['pointerleave', 'pointercancel']) stage.addEventListener(t, () => { if (state) state.pan.tx = state.pan.ty = 0; });
  layout();
  return { sync, layout, reveal, touch, flash, view: () => ({ ...view }), info: () => ({ live: box.dataset.live, moving: moving(), tier: tier(), heroes: state ? state.heroes.map(h => h.id) : [], calls: state ? state.renderer.info.render.calls : 0, tris: state ? state.renderer.info.render.triangles : 0, broken, forceStill, calm: calm.matches }) };
})();
