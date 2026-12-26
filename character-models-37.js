'use strict';
// glTF skinned characters. Geometry is shared per unit type (body and team cloth are merged into one
// mesh per team, so a unit costs two draw calls instead of three); every unit gets its own skeleton.
const ArenaCharacterModels = typeof THREE !== 'undefined' && typeof ArenaArt3D !== 'undefined' && ArenaArt3D ? (() => {
  const A = ArenaArt3D, T = A.T, C = A.C, cache = new Map();
  const skins = ['titan', 'dragon', 'phoenix', 'frost'], skinPending = new Map(), levelMaterials = new Map();
  const ids = ['guard', 'archer', 'colossus', 'imp', 'mage', 'hounds', 'swarm', 'brute'];
  // 6.0 characters: if a file is missing the unit borrows an older look, so a battle always starts.
  const LATER = { priest: 'mage', gryphon: 'imp', wall: 'colossus', summoner: 'mage' };
  const LOOPS = { Idle: true, Walk: true, Victory: true };
  const FADE = { Attack: .06, Death: .1, Spawn: .01, Hit: .08 };
  const HERO_GEN = ['Crystal Dominion Hero Workshop 6.7'];
  let pending = null, litMaterial = null, royalMaterial = null;
  const magicMaterials = new Map();

  function register(name, { doc, read }) {
    const skin = doc.skins[0], joints = skin.joints, nodes = joints.map(i => doc.nodes[i]);
    const indexByNode = new Map(joints.map((v, i) => [v, i])), inverses = read(skin.inverseBindMatrices, 'MAT4');
    if (inverses.length !== nodes.length * 16) throw Error('Invalid skin');
    const inverseMatrices = nodes.map((_, i) => new T.Matrix4().fromArray(inverses, i * 16));
    const hero = HERO_GEN.includes(doc.asset?.generator);
    const meshPrims = mesh => mesh.primitives.map(p => {
      const a = p.attributes;
      return {
        kind: doc.materials[p.material].name,
        position: read(a.POSITION, 'VEC3'), normal: read(a.NORMAL, 'VEC3'), uv: read(a.TEXCOORD_0, 'VEC2'),
        color: read(a.COLOR_0, 'VEC3'), skinWeight: read(a.WEIGHTS_0, 'VEC4'), skinIndex: read(a.JOINTS_0, 'VEC4', 5123),
        index: read(p.indices, 'SCALAR', 5123), triangles: doc.accessors[p.indices].count / 3
      };
    });
    // 6.7 hero models carry two levels of detail (mesh 0 = full, mesh 1 = light); older models have one.
    const lods = (hero ? doc.meshes.slice(0, 2) : doc.meshes.slice(0, 1)).map(meshPrims), prims = lods[0];
    const clips = {}; let hasT = false;
    for (const c of doc.animations) {
      let duration = 0;
      const tracks = c.channels.map(ch => {
        const s = c.samplers[ch.sampler], times = read(s.input, 'SCALAR'), path = ch.target.path, n = path === 'rotation' ? 4 : 3;
        const values = read(s.output, path === 'rotation' ? 'VEC4' : 'VEC3');
        if (!['rotation', 'scale', 'translation'].includes(path) || (path === 'translation' && !hero) || !indexByNode.has(ch.target.node) || values.length !== times.length * n) throw Error('Invalid animation');
        if (path === 'translation') hasT = true;
        duration = Math.max(duration, times[times.length - 1]);
        // uniform key spacing → direct index instead of a scan (all 6.7 tracks are uniform)
        const step = times.length > 1 ? times[1] - times[0] : 0;
        let uniform = step > 0;
        for (let k = 2; uniform && k < times.length; k++) if (Math.abs(times[k] - times[k - 1] - step) > 1e-4) uniform = false;
        return { i: indexByNode.get(ch.target.node), path, n, times, values, step: uniform ? step : 0 };
      });
      clips[c.name] = { duration, tracks, strike: Number.isFinite(c.extras?.strike) ? c.extras.strike : null };
    }
    for (const clip of ['Idle', 'Walk', 'Attack', 'Hit', 'Death', 'Spawn']) if (!clips[clip]) throw Error('Missing animation ' + clip);
    const magicOf = list => { const m = list.filter(p => p.kind === 'magic'); return m.length ? geometry(m, null) : null; };
    if (["Crystal Dominion Imperial Workshop 3.7","Crystal Dominion Royal Workshop 3.6"].includes(doc.asset?.generator)) lit(true);
    cache.set(name, { hero, hasT, royal: ["Crystal Dominion Imperial Workshop 3.7","Crystal Dominion Royal Workshop 3.6"].includes(doc.asset?.generator), nodes, indexByNode, inverseMatrices, prims, lods, clips,
      root: indexByNode.get(skin.skeleton), lit: lods.map(() => [null, null]), magic: lods.map(magicOf),
      trail: hero && doc.asset && doc.asset.extras && doc.asset.extras.trail && Array.isArray(doc.asset.extras.trail.a) ? doc.asset.extras.trail : null });
  }

  // Merge primitives into one skinned geometry; team cloth colour is baked into the vertex colours.
  function geometry(list, cloth) {
    let vertices = 0, indices = 0;
    for (const p of list) { vertices += p.position.length / 3; indices += p.index.length; }
    const pos = new Float32Array(vertices * 3), nor = new Float32Array(vertices * 3), uv = new Float32Array(vertices * 2), col = new Float32Array(vertices * 3);
    const weight = new Float32Array(vertices * 4), joint = new Uint16Array(vertices * 4), index = new Uint16Array(indices);
    let vo = 0, io = 0;
    for (const p of list) {
      const n = p.position.length / 3, tint = cloth && (p.kind === 'team' || p.kind.startsWith('team-'));
      pos.set(p.position, vo * 3); nor.set(p.normal, vo * 3); uv.set(p.uv, vo * 2); weight.set(p.skinWeight, vo * 4); joint.set(p.skinIndex, vo * 4);
      for (let i = 0; i < n; i++) {
        col[(vo + i) * 3] = p.color[i * 3] * (tint ? cloth.r : 1);
        col[(vo + i) * 3 + 1] = p.color[i * 3 + 1] * (tint ? cloth.g : 1);
        col[(vo + i) * 3 + 2] = p.color[i * 3 + 2] * (tint ? cloth.b : 1);
      }
      for (let i = 0; i < p.index.length; i++) index[io + i] = p.index[i] + vo;
      vo += n; io += p.index.length;
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    g.setAttribute('skinWeight', new T.Float32BufferAttribute(weight, 4));
    g.setAttribute('skinIndex', new T.Uint16BufferAttribute(joint, 4));
    g.setIndex(new T.Uint16BufferAttribute(index, 1));
    g.computeBoundingSphere();
    return g;
  }
  function litGeometry(a, team, lod = 0) {
    if (!a.lit[lod][team]) a.lit[lod][team] = geometry(a.lods[lod].filter(p => p.kind !== 'magic'), A.lin(C.cloth[team]));
    return a.lit[lod][team];
  }
  // Battle detail: full mesh only on the high quality level; the hall viewer asks for lod 0 explicitly.
  function lodFor(a, opts) {
    if (a.lods.length < 2) return 0;
    if (opts.lod === 0 || opts.lod === 1) return opts.lod;
    const q = (typeof window !== 'undefined' && window.CDPerformance && window.CDPerformance.level) ? window.CDPerformance.level() : 1;
    return q >= 2 ? 0 : 1;
  }
  function lit(royal = false) {
    if (royal && !royalMaterial) {
      royalMaterial = new T.MeshStandardMaterial({skinning:true,vertexColors:true,color:A.lin('#ffffff'),roughness:.68,metalness:.10});
      // Texture is optional: vertex-color models are always usable. All ranks share a single map.
      const tex = new T.Texture(); tex.encoding = T.sRGBEncoding; tex.anisotropy = 2;
      const image = new Image();
      image.onload = () => {tex.image=image;tex.needsUpdate=true;royalMaterial.map=tex;royalMaterial.needsUpdate=true;for (const [key, mat] of levelMaterials) if(String(key).startsWith('royal:')) {mat.map=tex;mat.needsUpdate=true}};
      image.onerror=()=>{tex.dispose()};image.src='royal-unit-atlas-37.webp';
    }
    if (royal) return royalMaterial;
    if (!litMaterial) litMaterial = new T.MeshStandardMaterial({ skinning: true, vertexColors: true, color: A.lin('#ffffff'), roughness: .76, metalness: .05 });
    return litMaterial;
  }
  function magic(team) {
    if (!magicMaterials.has(team)) magicMaterials.set(team, new T.MeshBasicMaterial({ skinning: true, vertexColors: true, color: A.lin(C.team[team]), toneMapped: false }));
    return magicMaterials.get(team);
  }
  function preload() {
    if (ids.every(id => cache.has(id)) && Object.keys(LATER).every(id => cache.has(id))) return Promise.resolve();
    if (!pending) pending = Promise.all(ids.map(async id => { if (!cache.has(id)) register(id, await ArenaBinary.load(id + '-unit')); })).catch(e => { pending = null; throw e; })
      .then(() => Promise.all(Object.keys(LATER).map(async id => { if (cache.has(id)) return; try { register(id, await ArenaBinary.load(id + '-unit')); } catch (e) { console.info('Unit look fallback:', id, e && e.message); cache.set(id, cache.get(LATER[id])); } })));
    return pending;
  }

  // Optional cosmetics load separately. A missing skin never prevents a normal match.
  function preloadSkin(skin) {
    if (!skins.includes(skin)) return Promise.resolve(false);
    const key = 'guardian-' + skin;
    if (cache.has(key)) return Promise.resolve(true);
    if (!skinPending.has(key)) {
      const task = ArenaBinary.load(key + '-35').then(data => { register(key, data); return true; })
        .catch(error => { console.warn('Guardian skin fallback:', skin, error.message); return false; })
        .finally(() => skinPending.delete(key));
      skinPending.set(key, task);
    }
    return skinPending.get(key);
  }
  const q0 = new T.Quaternion(), q1 = new T.Quaternion(), vq = new T.Vector3();
  function instantiate(id, team, parent, opts = {}) {
    const skinKey = id === 'colossus' && skins.includes(opts.skin) ? 'guardian-' + opts.skin : '';
    const a = cache.get(skinKey) || cache.get(id);
    if (!a) throw Error('Unit not preloaded: ' + id);
    const group = new T.Group();
    parent.add(group);
    const bones = a.nodes.map(n => { const b = new T.Bone(); b.name = n.name; b.position.set(...n.translation); return b; });
    a.nodes.forEach((n, i) => { for (const ch of n.children || []) bones[i].add(bones[a.indexByNode.get(ch)]); });
    group.add(bones[a.root]);
    const skeleton = new T.Skeleton(bones, a.inverseMatrices.map(m => m.clone()));
    // weapon trail anchors (bind space → bone local; bind rotations are identity, so subtract the bind position)
    let trail = null;
    if (a.trail) {
      const bi = a.nodes.findIndex(n => n.name === a.trail.bone);
      if (bi >= 0) { const p = new T.Vector3(); for (let n = bones[bi]; n && n !== group; n = n.parent) p.add(n.position);
        trail = { bone: bones[bi], a: new T.Vector3().fromArray(a.trail.a).sub(p), b: new T.Vector3().fromArray(a.trail.b).sub(p) }; }
    }
    // Two shared material variants, no new draw calls and no per-unit material allocation.
    const rank = Math.min(2, Math.max(0, Math.floor((Number(opts.level || 1) - 1) / 2)));
    const lod = lodFor(a, opts);
    let material = lit(a.royal);
    const heroMat = a.hero && typeof CDHeroes67 !== 'undefined' && CDHeroes67 ? CDHeroes67.material(team, rank, opts.tint) : null;
    if (heroMat) material = heroMat;
    else {
      const rankKey=(a.royal?"royal:":"legacy:")+rank;
      if (rank > 0) {
        if (!levelMaterials.has(rankKey)) {
          const m = material.clone(); m.color.copy(A.lin(rank === 2 ? '#fff0cc' : '#fff7e4'));
          m.roughness = rank === 2 ? .61 : .69; m.metalness = rank === 2 ? .15 : .09;
          levelMaterials.set(rankKey, m);
        }
        material = levelMaterials.get(rankKey);
      }
      // 4.1 cosmetic skins (player side only): one shared tinted material per skin, no per-unit allocation.
      // Keys start with the same prefix as the rank materials, so the atlas texture reaches them when it loads.
      if (opts.tint && opts.tint.key && /^#[0-9a-f]{6}$/i.test(opts.tint.color)) {
        const tintKey = (a.royal ? 'royal:' : 'legacy:') + 'skin:' + opts.tint.key;
        if (!levelMaterials.has(tintKey)) {
          const m = lit(a.royal).clone(); m.color.copy(A.lin(opts.tint.color));
          if (m.emissive && /^#[0-9a-f]{6}$/i.test(opts.tint.glow || '')) { m.emissive.copy(A.lin(opts.tint.glow)); m.emissiveIntensity = .55; }
          levelMaterials.set(tintKey, m);
        }
        material = levelMaterials.get(tintKey);
      }
    }
    const meshes = [new T.SkinnedMesh(litGeometry(a, team, lod), material)];
    if (a.magic[lod]) meshes.push(new T.SkinnedMesh(a.magic[lod], magic(team)));
    meshes[0].castShadow = !!opts.shadows;
    meshes[0].receiveShadow = true;
    for (const mesh of meshes) { mesh.frustumCulled = false; group.add(mesh); group.updateMatrixWorld(true); mesh.bind(skeleton, new T.Matrix4()); }

    // Clip playback with a short crossfade. Looping clips (Idle, Walk) keep their phase,
    // so switching between them never restarts the cycle.
    let clip = '', age = 0, fade = 1, fadeTime = .14;
    const phase = { Idle: 0, Walk: 0, Victory: 0 }, prev = bones.map(b => ({ q: b.quaternion.clone(), s: b.scale.clone(), p: b.position.clone() }));
    const bind = a.hasT ? bones.map(b => b.position.clone()) : null;
    function pose(name, dt, rate = 1, reset = false, start = 0) {
      const c = a.clips[name] || a.clips.Idle, looping = !!LOOPS[name];
      if (clip !== name || reset) {
        bones.forEach((b, i) => { prev[i].q.copy(b.quaternion); prev[i].s.copy(b.scale); prev[i].p.copy(b.position); });
        fade = 0; fadeTime = FADE[name] || .14; clip = name;
        age = looping && !reset ? phase[name] : start;
      }
      age += dt * rate;
      if (looping) phase[name] = age;
      fade = Math.min(1, fade + dt / fadeTime);
      const t = looping ? age % c.duration : Math.min(age, c.duration), blend = fade * fade * (3 - 2 * fade);
      for (const b of bones) b.scale.set(1, 1, 1);
      if (bind) for (let i = 0; i < bones.length; i++) bones[i].position.copy(prev[i].p).lerp(bind[i], blend);
      for (const tr of c.tracks) {
        const b = bones[tr.i], ts = tr.times;
        let j = 0;
        if (tr.step) j = Math.min(ts.length - 2, Math.max(0, Math.floor(t / tr.step)));
        else while (j + 1 < ts.length - 1 && t > ts[j + 1]) j++;
        const k = Math.min(j + 1, ts.length - 1), f = Math.max(0, Math.min(1, (t - ts[j]) / (ts[k] - ts[j] || 1)));
        if (tr.path === 'rotation') { q0.fromArray(tr.values, j * 4); q1.fromArray(tr.values, k * 4); q0.slerp(q1, f); b.quaternion.copy(prev[tr.i].q).slerp(q0, blend); }
        else {
          const i = j * 3, o = k * 3;
          vq.set(tr.values[i] * (1 - f) + tr.values[o] * f, tr.values[i + 1] * (1 - f) + tr.values[o + 1] * f, tr.values[i + 2] * (1 - f) + tr.values[o + 2] * f);
          if (tr.path === 'translation') b.position.copy(prev[tr.i].p).lerp(vq, blend);
          else b.scale.copy(prev[tr.i].s).lerp(vq, blend);
        }
      }
    }
    return {
      group, pose, skeleton, meshes, modelId: cache.has(skinKey) ? skinKey : id, hero: !!a.hero, lod, trail,
      clip: () => clip, has: n => !!a.clips[n], strike: n => (a.clips[n] ? a.clips[n].strike : null), duration: n => (a.clips[n] ? a.clips[n].duration : 0), clips: () => Object.keys(a.clips),
      dispose() { if (typeof skeleton.dispose === 'function') skeleton.dispose(); else if (skeleton.boneTexture) skeleton.boneTexture.dispose(); }
    };
  }
  function stats() {
    return Object.fromEntries([...cache].map(([id, a]) => [id, { hero: !!a.hero, triangles: a.prims.reduce((s, p) => s + p.triangles, 0), lods: a.lods.map(l => l.reduce((s, p) => s + p.triangles, 0)), bones: a.nodes.length, clips: Object.keys(a.clips), drawCalls: a.magic[0] ? 2 : 1 }]));
  }
  return { preload, preloadSkin, hasSkin: skin => cache.has('guardian-' + skin), instantiate, stats, heroReady: true };
})() : null;
