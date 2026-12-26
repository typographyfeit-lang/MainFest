'use strict';
/* Светорун 6.1 · build 74 — how the menu moves.
   1. the entrance: crystal lights up → the name is forged → the sanctuary wakes → the squad arrives;
   2. sections slide in the direction of the tapped icon, a light glides along the bottom bar;
   3. a flash of the rune ring between the menu and the battle;
   4. cubes and shards count up. Only looks: no saves, no rules. Everything here respects «уменьшить движение». */
window.CDEntrance = (() => {
  const $ = s => document.querySelector(s), app = $('#app'), el = $('#enter'), root = document.documentElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), get = k => { try { return localStorage.getItem(k); } catch (_) { return null; } }, put = (k, v) => { try { localStorage.setItem(k, v); } catch (_) { } };
  const still = () => calm.matches || get('cd-lobby-quality-v32') === 'static', wait = ms => new Promise(r => setTimeout(r, ms));
  let finish, tapped = false, tapWake = null, opened = false; const done = new Promise(r => { finish = r; });
  const invite = /[?&]room=/.test(location.search), KEY = 'cd-enter-74', again = Date.now() - Number(get(KEY) || 0) < 15 * 60e3;   // reopened within 15 minutes: the short version

  /* ---------------------------------------------------------------- sound of the entrance (only after a tap, as phones require) */
  function chime() {
    if (get('ba_audio_v27') === 'off') return; let vol = .8; try { const m = JSON.parse(get('cd-battle-audio-v33') || '{}'); vol = (Number.isFinite(m.master) ? m.master : 100) / 100 * (Number.isFinite(m.sfx) ? m.sfx : 80) / 100; } catch (_) { } if (!vol) return;
    try {
      const C = window.AudioContext || window.webkitAudioContext, ac = new C(), t = ac.currentTime + .02, out = ac.createGain(), echo = ac.createDelay(.6), back = ac.createGain(); out.gain.value = .2 * vol; echo.delayTime.value = .21; back.gain.value = .34;
      out.connect(ac.destination); out.connect(echo); echo.connect(back); back.connect(echo); back.connect(ac.destination);
      [[392, 0], [587.3, .07], [784, .15], [1174.7, .25], [1568, .36]].forEach(([f, d], i) => [1, 2.76].forEach((k, j) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f * k; g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime((j ? .10 : .5) / (1 + i * .22), t + d + .012); g.gain.exponentialRampToValueAtTime(.0008, t + d + (j ? .7 : 1.9)); o.connect(g); g.connect(out); o.start(t + d); o.stop(t + d + 2); }));
      const n = ac.createBufferSource(), b = ac.createBuffer(1, ac.sampleRate * 1.1, ac.sampleRate), a = b.getChannelData(0); for (let i = 0; i < a.length; i++) a[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / a.length) ** 2;
      const f = ac.createBiquadFilter(), g = ac.createGain(); f.type = 'bandpass'; f.Q.value = .8; f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(3800, t + .8); g.gain.value = .5; n.buffer = b; n.connect(f); f.connect(g); g.connect(out); n.start(t);
      setTimeout(() => ac.close().catch(() => { }), 3600);
    } catch (_) { }
  }

  /* ---------------------------------------------------------------- the entrance itself */
  function tap(e) { if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return; if (!tapped && e.isTrusted) chime(); tapped = true; if (tapWake) tapWake(); }
  const orTap = ms => tapped ? Promise.resolve() : Promise.race([wait(ms), new Promise(r => { tapWake = r; })]);
  function intoMenu() { app.classList.remove('menu-in'); void app.offsetWidth; app.classList.add('menu-in'); setTimeout(() => app.classList.remove('menu-in'), 1500); }
  function close() {
    if (!el) return;
    try { const a = el.querySelector('.wl-m>svg').getAnimations()[0], b = $('.sr-word .wl-m>svg').getAnimations()[0]; if (a && b) b.currentTime = a.currentTime; } catch (_) { }     // the ring keeps turning without a jump
    app.classList.remove('entering'); el.remove(); finish();
  }
  function open(quick) {
    if (opened) return; opened = true; put(KEY, String(Date.now()));
    const scene = window.CDMenuScene; if (scene) scene.layout();
    const from = el.querySelector('.en-word').getBoundingClientRect(), to = $('.sr-word') && $('.sr-word').getBoundingClientRect();
    if (to && to.width) { const k = to.width / from.width; root.style.setProperty('--en-x', (to.left + to.width / 2 - from.left - from.width / 2).toFixed(1) + 'px'); root.style.setProperty('--en-y', (to.top + to.height / 2 - from.top - from.height / 2).toFixed(1) + 'px'); root.style.setProperty('--en-k', k.toFixed(4)); }
    el.classList.add('open'); if (scene) scene.reveal(quick); intoMenu(); setTimeout(close, still() ? 380 : 980);
  }
  async function run() {
    if (!el) { finish(); return; }
    app.classList.add('entering'); el.addEventListener('click', tap); el.addEventListener('keydown', tap);
    if (document.readyState !== 'complete') await Promise.race([new Promise(r => addEventListener('load', r, { once: true })), wait(6000)]);
    try { if (document.fonts && document.fonts.load) await Promise.race([document.fonts.load('700 20px "Svetorun Display"', 'Ж'), wait(600)]); } catch (_) { }
    if (window.CDMenuScene) CDMenuScene.sync();
    await wait(60);
    if (invite || still()) { el.classList.add('lit', 'word', 'now'); await wait(invite ? 200 : 500); open(true); return; }
    el.classList.add('lit'); await orTap(again ? 160 : 430); el.classList.add('word');
    if (again) { await orTap(620); open(); return; }
    await orTap(1250); el.classList.add('ready'); if (!tapped) await orTap(2600); else await wait(260); open();
  }
  addEventListener('error', () => { if (!opened) setTimeout(() => { if (!opened) open(true); }, 2500); });      // whatever happens, the menu opens
  run().catch(() => { try { open(true); } catch (_) { close(); } });

  /* ---------------------------------------------------------------- sections and the bottom bar */
  const nav = app.querySelector('nav'), tabs = [...nav.querySelectorAll('[data-t]')], glide = document.createElement('i'); glide.className = 'nav-glide'; glide.setAttribute('aria-hidden', 'true'); nav.prepend(glide);
  let at = 0;
  const place = () => { const i = tabs.findIndex(b => b.classList.contains('on')); glide.classList.toggle('off', i < 0); if (i >= 0) nav.style.setProperty('--at', i); return i; };
  place(); requestAnimationFrame(() => nav.classList.add('glides'));
  const slide = new MutationObserver(() => {
    const tab = app.querySelector('main>.tab.on'), was = at, i = place(); at = i < 0 ? 9 : i; if (!tab || was === at) return;
    app.style.setProperty('--dir', at >= was ? 1 : -1); app.querySelectorAll('main>.tab.arrive').forEach(x => x.classList.remove('arrive')); void tab.offsetWidth; tab.classList.add('arrive'); setTimeout(() => tab.classList.remove('arrive'), 900);
  });
  for (const t of app.querySelectorAll('main>.tab')) slide.observe(t, { attributes: true, attributeFilter: ['class'] });
  const main = app.querySelector('main'), scene = $('#menu-scene'); let queued = false;
  main.addEventListener('scroll', () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; const y = main.scrollTop, home = app.dataset.home !== '0'; app.classList.toggle('scrolled', !home || y > 26); if (scene && home && y < 700) scene.style.transform = y > 0 ? `translate3d(0,${(-y * .42).toFixed(1)}px,0)` : ''; }); }, { passive: true });
  new MutationObserver(() => { const home = app.dataset.home !== '0'; app.classList.toggle('scrolled', !home || main.scrollTop > 26); if (home && scene) scene.style.transform = main.scrollTop > 0 ? `translate3d(0,${(-main.scrollTop * .42).toFixed(1)}px,0)` : ''; }).observe(app, { attributes: true, attributeFilter: ['data-home'] });

  /* ---------------------------------------------------------------- menu ↔ battle */
  const game = $('#game'), warp = $('#warp'); let inBattle = !game.hidden, warpTimer = 0;
  // Build 76: the menu rests while something covers it completely (light-76.css): the battle or its loading screen.
  const loader = $('#battle-load'); let restTimer = 0;
  const rest = () => { clearTimeout(restTimer); if (game.hidden && (!loader || loader.hidden)) app.classList.remove('in-battle'); else restTimer = setTimeout(() => { if (!game.hidden || (loader && !loader.hidden)) app.classList.add('in-battle'); }, 700); };
  for (const x of [game, loader]) if (x) new MutationObserver(rest).observe(x, { attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(() => {
    if (inBattle === !game.hidden) return; inBattle = !game.hidden; if (still() || !warp) return;
    warp.className = ''; void warp.offsetWidth; warp.className = inBattle ? 'go' : 'home'; clearTimeout(warpTimer); warpTimer = setTimeout(() => { warp.className = ''; }, 900); if (!inBattle) intoMenu();
  }).observe(game, { attributes: true, attributeFilter: ['hidden'] });

  /* ---------------------------------------------------------------- counting up */
  for (const id of ['cu', 'co']) {
    const b = document.getElementById(id); if (!b) continue; let shown = null, timer = 0, self = false;
    const node = () => { const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (/\d/.test(n.data)) return n; return null; };
    const look = () => {
      if (self) return; const n = node(); if (!n) return; const v = Number(n.data.replace(/\D/g, '')), text = n.data; if (shown === null || !app.dataset.menuVisible || still()) { shown = v; return; } if (v === shown) return;
      const from = shown, t0 = performance.now(); shown = v; b.classList.remove('bump'); void b.offsetWidth; if (v > from) b.classList.add('bump'); cancelAnimationFrame(timer);
      const step = t => { const k = Math.min(1, (t - t0) / 650), e = 1 - (1 - k) ** 3, x = node(); if (x) { self = true; x.data = k < 1 ? String(Math.round(from + (v - from) * e)) : text; Promise.resolve().then(() => { self = false; }); } if (k < 1 && shown === v) timer = requestAnimationFrame(step); }; step(t0);
    };
    look(); new MutationObserver(look).observe(b, { childList: true, subtree: true, characterData: true });
  }
  return { done, open, skip: () => { tapped = true; if (tapWake) tapWake(); open(true); }, isOpen: () => opened };
})();
