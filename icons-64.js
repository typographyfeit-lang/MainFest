/* Crystal Dominion 4.2 — единый набор SVG-иконок интерфейса.
   Один источник: спрайт <symbol> для <use href="#i-…">, и те же рисунки
   как data-URI в CSS-переменных (--ic-shard, --ic-cube …) для фоновых иконок.
   Сетка 24×24, линия 1.7, скруглённые концы, полупрозрачная заливка формы. */
(() => {
  'use strict';
  const F = ' fill="currentColor" fill-opacity=".2"';
  const gear = (() => {
    const n = 8, R = 9.6, r = 7.3, pts = [];
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 - Math.PI / 2, w = Math.PI / n;
      const P = (ang, rad) => (12 + Math.cos(ang) * rad).toFixed(2) + ' ' + (12 + Math.sin(ang) * rad).toFixed(2);
      pts.push(P(a - w * .95, r), P(a - w * .5, R), P(a + w * .5, R), P(a + w * .95, r));
    }
    return 'M' + pts.join('L') + 'Z';
  })();
  /* Линейные иконки: меню, действия, юниты */
  const LINE = {
    home: `<path d="M3 21h18"/><path${F} d="M4.5 21V10.5L6.5 8.5l2 2V21M15.5 21V10.5l2-2 2 2V21M8.5 13h7v8h-7z"/><path d="M10.6 21v-2.6a1.4 1.4 0 0 1 2.8 0V21"/><path${F} d="m12 2.8 2.3 3.4L12 10 9.7 6.2Z"/>`,
    squad: `<path${F} d="M12 3.2c-4 0-7 3-7 7.4v5.2l3 4.6h8l3-4.6v-5.2c0-4.4-3-7.4-7-7.4Z"/><path d="M7.2 11.6h9.6M12 11.6v5.2M9.5 15.2v2.2M14.5 15.2v2.2"/><path d="M12 3.2c.9-1 2.3-1.5 3.7-1.2"/>`,
    forge: `<path${F} d="M3 10.2h11c0 2 1.6 3.2 4.6 3.2v1.1h-5.2c-.8 1.3-.6 2.7 1 4.1H7.3c1.6-1.4 1.8-2.8 1-4.1C5 14.5 3 13 3 10.2Z"/><path d="M6 20.6h10"/><path${F} d="m14.4 5.4 2.7-2.7 3.4 3.4-2.7 2.7Z"/><path d="m15.7 7.9-3.4 3.4"/>`,
    quests: `<path${F} d="M7 3.5h11a2 2 0 0 1 2 2V18a2.5 2.5 0 0 1-2.5 2.5H8.5A3.5 3.5 0 0 1 5 17V6.5"/><path d="M5 6.5a1.6 1.6 0 1 1 0-3.2h2M9 8.5h7M9 12h5M12.6 16.6l2 2 3.4-4.4"/>`,
    store: `<path${F} d="M3.5 11.5h17V20h-17Z"/><path d="M3.5 11.5V9.3a4 3.6 0 0 1 4-3.6h9a4 3.6 0 0 1 4 3.6v2.2M8 5.9V20M16 5.9V20"/><path${F} d="M10.4 10h3.2v3.6h-3.2Z"/>`,
    profile: `<path${F} d="m12 2.8 7 2.6V11c0 4.6-3 8-7 10.1C8 19 5 15.6 5 11V5.4Z"/><path d="m8.4 14-.5-4.3 2.4 1.7L12 8.7l1.7 2.7 2.4-1.7-.5 4.3ZM8.6 16h6.8"/>`,
    settings: `<path${F} d="${gear}"/><circle cx="12" cy="12" r="3.1"/>`,
    soundOn: `<path${F} d="M4 9.4h3.4L12 5.4v13.2l-4.6-4H4Z"/><path d="M15.4 9a4.2 4.2 0 0 1 0 6M18 6.4a7.8 7.8 0 0 1 0 11.2"/>`,
    soundOff: `<path${F} d="M4 9.4h3.4L12 5.4v13.2l-4.6-4H4Z"/><path d="m15.6 9.5 5 5M20.6 9.5l-5 5"/>`,
    close: `<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>`,
    back: `<path d="M15 5l-7 7 7 7"/>`,
    next: `<path d="M9 5l7 7-7 7"/>`,
    plus: `<path d="M12 5v14M5 12h14"/>`,
    check: `<path d="m5 12.6 4.4 4.4L19 7.4"/>`,
    lock: `<path${F} d="M5.8 10.8h12.4v9.7H5.8Z"/><path d="M8.5 10.8V8a3.5 3.5 0 0 1 7 0v2.8M12 14.4v2.6"/>`,
    trophy: `<path${F} d="M7 3.8h10v4.8a5 5 0 0 1-10 0Z"/><path d="M7 5.8H4.4a2.6 2.6 0 0 0 2.8 4.3M17 5.8h2.6a2.6 2.6 0 0 1-2.8 4.3M12 13.6v3.2M8.4 20.6h7.2M9.6 16.8h4.8v3.8H9.6Z"/>`,
    star: `<path${F} d="m12 3.2 2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.6l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8Z"/>`,
    clock: `<circle${F} cx="12" cy="12" r="8.6"/><path d="M12 7.4V12l3.1 2"/>`,
    gift: `<path${F} d="M5.4 12.8h13.2v7.7H5.4Z"/><path d="M4 9.6h16v3.2H4ZM12 9.6v10.9M12 9.6S7 10 7 7.8C7 5.6 10.4 6 12 9.6Zm0 0s5 .4 5-1.8c0-2.2-3.4-1.8-5 1.8Z"/>`,
    events: `<path d="M5.2 21.2V3.2"/><path${F} d="M5.2 4h13.4l-3 4.6 3 4.6H5.2"/><path d="m10.8 6.6.7 1.4 1.5.2-1.1 1 .3 1.5-1.4-.7-1.4.7.3-1.5-1.1-1 1.5-.2Z"/>`,
    medal: `<circle${F} cx="12" cy="9.4" r="5.6"/><path d="m8.6 13.9-1.8 7 3-1.6 2.2 2.2M15.4 13.9l1.8 7-3-1.6-2.2 2.2"/><path d="m12 6.6.9 1.8 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.3Z"/>`,
    info: `<path${F} d="m12 2.6 9.4 9.4-9.4 9.4L2.6 12Z"/><path d="M12 11v5.2M12 7.9v.1"/>`,
    cards: `<path d="M4.5 8v10.2a2.3 2.3 0 0 0 2.3 2.3"/><path${F} d="M8.6 3.5h9.3a1.6 1.6 0 0 1 1.6 1.6v12.3a1.6 1.6 0 0 1-1.6 1.6H8.6A1.6 1.6 0 0 1 7 17.4V5.1a1.6 1.6 0 0 1 1.6-1.6Z"/><path d="m13.25 7.6 2.6 3.65-2.6 3.65-2.6-3.65Z"/>`,
    swords: `<path${F} d="M3.5 3.5 7 4.2l8.2 8.2-2.8 2.8L4.2 7ZM20.5 3.5 17 4.2l-8.2 8.2 2.8 2.8L19.8 7Z"/><path d="m11.4 17.4 6-6M12.6 17.4l-6-6M15.8 15.8l3.6 3.6M8.2 15.8l-3.6 3.6"/>`,
    crown: `<path${F} d="m4 17.4-1-9.6 5 4.1 4-7.1 4 7.1 5-4.1-1 9.6Z"/><path d="M4 20.6h16"/>`,
    crystal: `<path${F} d="m12 2 7.6 8L12 22 4.4 10Z"/><path d="M4.4 10h15.2M12 2v20M8.4 10 12 22l3.6-12"/>`,
    edit: `<path${F} d="m4 20 1-4.6L15.6 4.8l3.6 3.6L8.6 19Z"/><path d="m13.4 7 3.6 3.6"/>`,
    copy: `<path${F} d="M9 8.5h10.5V20H9Z"/><path d="M15 8.5V4H4.5v11.5H9"/>`,
    restore: `<path d="M4.2 12a7.8 7.8 0 1 0 2.4-5.6M4.2 4.2v4.4h4.4"/><path d="M12 8v4.2l2.8 1.8"/>`,
    pause: `<path${F} d="M7 5h3.4v14H7ZM13.6 5H17v14h-3.6Z"/>`,
    chest: `<path${F} d="M3.5 11.5h17V20h-17Z"/><path d="M3.5 11.5V9.3a4 3.6 0 0 1 4-3.6h9a4 3.6 0 0 1 4 3.6v2.2M3.5 14.5h17"/><path${F} d="M10.4 12.6h3.2v3.8h-3.2Z"/>`,
    ledger: `<path${F} d="M6 3.5h11.5A1.5 1.5 0 0 1 19 5v15.5H7.5A2.5 2.5 0 0 1 5 18V4.5a1 1 0 0 1 1-1Z"/><path d="M5 18a2.5 2.5 0 0 1 2.5-2.5H19M9 7.5h6M9 10.5h4"/>`,
    sparkle: `<path${F} d="M12 3.5c.7 4.4 2.8 6.6 7.5 7.5-4.7.9-6.8 3.1-7.5 7.5-.7-4.4-2.8-6.6-7.5-7.5 4.7-.9 6.8-3.1 7.5-7.5Z"/>`,
    hall: `<path${F} d="M4 20.5V9l8-5.5L20 9v11.5Z"/><path d="M3 20.5h18M8 20.5v-7M12 20.5v-7M16 20.5v-7M6.5 11h11"/>`,
    /* юниты и заклинания */
    guard: `<path${F} d="m12 3 7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6Z"/><path d="M12 7v10M8 11h8"/>`,
    archer: `<path${F} d="M7 3.5c5.8 2 8.6 6.4 8.6 8.5S12.8 18.5 7 20.5Z"/><path d="M3.5 12H20M17.4 9.4 20 12l-2.6 2.6M5 10l-1.5 2L5 14"/>`,
    colossus: `<path${F} d="M6 4.5h12l1.2 6.3-1.7 7.7h-11l-1.7-7.7Z"/><path d="M8.4 10h2.2M13.4 10h2.2M9.6 14.6h4.8M12 4.5v2.8M6.5 18.5 5 21M17.5 18.5 19 21"/>`,
    imp: `<circle${F} cx="11" cy="14.2" r="6.4"/><path d="m15.5 9.6 2-2M19.4 3.4v2.2M21.5 5.5h-2.2M8 12.2a3 3 0 0 1 2.4-2"/>`,
    mage: `<path${F} d="M12 21.2c-3.6 0-6-2.4-6-5.6 0-3.4 3-5 3-8.4 1.8 1 2.8 2.6 2.8 4.2 1-.8 1.6-2.2 1.4-3.6 2.8 1.6 4.8 4.6 4.8 7.8 0 3.2-2.4 5.6-6 5.6Z"/><path d="M12 21.2c-1.4 0-2.4-1-2.4-2.3 0-1.5 1.2-2.2 1.6-3.6 1.5 1 3.2 2 3.2 3.7 0 1.3-1 2.2-2.4 2.2Z"/>`,
    hounds: `<path${F} d="m5 3.8 3.5 4.2h7L19 3.8l.6 7.2-2.6 3.6-2 5.6H9l-2-5.6L4.4 11Z"/><path d="M9.6 11.6h.1M14.3 11.6h.1M10.4 16.6h3.2"/>`,
    swarm: `<path${F} d="m3.8 17.2 2-4 4-1.1 2.1 3-1 4.2H5Z"/><path${F} d="m12.2 9.2 2.4-4 4 .5 1.6 3.5-2 3h-4Z"/><path${F} d="m13.2 20.3 1-3.6 3.5-1 2.5 2-1 2.6Z"/>`,
    brute: `<path${F} d="M4.5 4h9v5.4h-9Z"/><path d="M9 9.4v11.2M13.5 5.4H17l1.5 1.3L17 8h-3.5M7 20.6h4"/>`,
    meteor: `<circle${F} cx="15.2" cy="8.8" r="4.6"/><path d="M11.6 12.4 4 20M9.4 9.6 5 14M14.4 14.4 10 19"/>`,
    spark: `<path${F} d="M13.6 2.5 5 13.6h6l-1.5 7.9 9-11.6h-6Z"/>`
  };
  const sym = (id, body) => `<symbol id="i-${id}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${body}</symbol>`;
  /* Цветные иконки валют: объём, грани, свечение */
  const SHARD = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="3 1.5 26 29.5"><defs><linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e9fdff"/><stop offset=".45" stop-color="#5fd8ff"/><stop offset="1" stop-color="#1a5fc4"/></linearGradient><linearGradient id="b" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9ff0ff"/><stop offset="1" stop-color="#2275d6"/></linearGradient><radialGradient id="g"><stop offset="0" stop-color="#7fe8ff" stop-opacity=".55"/><stop offset="1" stop-color="#7fe8ff" stop-opacity="0"/></radialGradient></defs><path d="m22.6 11.6 4 3.4-1.4 8.2-3.6 2.6Z" fill="url(#b)" stroke="#0b2a5a" stroke-width=".9" stroke-linejoin="round"/><path d="m22.6 11.6 4 3.4-2.6 1.4Z" fill="#dffaff" opacity=".8"/><path d="M16 2.6 23 11 16 29.6 9 11Z" fill="url(#a)" stroke="#0b2a5a" stroke-width="1.1" stroke-linejoin="round"/><path d="M16 2.6 23 11h-14Z" fill="#f2feff" opacity=".9"/><path d="M16 2.6 18.6 11 16 29.6 13.4 11Z" fill="#c4f5ff" opacity=".55"/><path d="m9 11 4.4 0L16 29.6Z" fill="#0f47a8" opacity=".45"/><path d="m11.6 6.6 1.8-2.2" stroke="#fff" stroke-width="1.2" stroke-linecap="round"/><path d="M6.6 6.4 7.2 4.8l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6Z" fill="#fff"/></svg>`;
  const CUBE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><linearGradient id="t" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff6d6"/><stop offset="1" stop-color="#f0c66c"/></linearGradient><linearGradient id="l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e7ad4c"/><stop offset="1" stop-color="#a8691f"/></linearGradient><linearGradient id="r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a86a24"/><stop offset="1" stop-color="#5e3812"/></linearGradient></defs><path d="M16 3.2 27.4 9.6 16 16 4.6 9.6Z" fill="url(#t)"/><path d="M4.6 9.6 16 16v12.8L4.6 22.4Z" fill="url(#l)"/><path d="M27.4 9.6 16 16v12.8l11.4-6.4Z" fill="url(#r)"/><path d="M16 3.2 27.4 9.6v12.8L16 28.8 4.6 22.4V9.6Z" fill="none" stroke="#3a220a" stroke-width="1.1" stroke-linejoin="round"/><path d="M4.6 9.6 16 16l11.4-6.4M16 16v12.8" fill="none" stroke="#fff1c4" stroke-width=".7" opacity=".75"/><path d="m16 6.6 3.6 2.9L16 12.4l-3.6-2.9Z" fill="#7ff3e6" stroke="#0f6d73" stroke-width=".6"/><path d="m7.4 14.2 3.2 1.8v4.2l-3.2-1.8Z" fill="#fff0c4" opacity=".28"/><path d="m20.6 16.6 3-1.7v4.4l-3 1.7Z" fill="#3fd6c8" opacity=".55"/></svg>`;
  const STAR = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3c2"/><stop offset="1" stop-color="#e2a238"/></linearGradient></defs><path d="m12 1.8 3 6.6 7.2.8-5.4 4.9 1.5 7.1L12 17.6l-6.3 3.6 1.5-7.1L1.8 9.2 9 8.4Z" fill="url(#s)" stroke="#5a3a10" stroke-width="1" stroke-linejoin="round"/><path d="m12 4.6 1.9 4.2" stroke="#fff" stroke-width="1" stroke-linecap="round" opacity=".8"/></svg>`;
  const lineURI = (body, color) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body.replace(/currentColor/g, color)}</svg>`;
  const uri = s => `url("data:image/svg+xml,${encodeURIComponent(s)}")`;
  const root = document.documentElement.style;
  root.setProperty('--ic-shard', uri(SHARD));
  root.setProperty('--ic-cube', uri(CUBE));
  root.setProperty('--ic-star', uri(STAR));
  const cluster = (hi, mid, lo, edge, glow) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 56"><defs><linearGradient id="c" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${hi}"/><stop offset=".5" stop-color="${mid}"/><stop offset="1" stop-color="${lo}"/></linearGradient><linearGradient id="d" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${mid}"/><stop offset="1" stop-color="${lo}"/></linearGradient><radialGradient id="h" cy=".8"><stop offset="0" stop-color="${glow}" stop-opacity=".7"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/></radialGradient><linearGradient id="r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a4256"/><stop offset="1" stop-color="#151a26"/></linearGradient></defs><ellipse cx="32" cy="44" rx="30" ry="12" fill="url(#h)"/><path d="M8 50c2-5 9-7 14-6 4-3 14-4 20-1 6-1 12 1 14 7Z" fill="url(#r)" stroke="#0a0d15" stroke-width="1"/><g stroke="${edge}" stroke-width="1" stroke-linejoin="round"><path d="m14 47-3-15 6-8 5 9-1 14Z" fill="url(#d)"/><path d="m11 32 6-8 1 10Z" fill="#fff" opacity=".45"/><path d="m50 47 3-13-5-9-6 8 1 14Z" fill="url(#d)"/><path d="m48 25 5 9-6-1Z" fill="#fff" opacity=".4"/><path d="M32 4 41 18 38 47H26l-3-29Z" fill="url(#c)"/><path d="M32 4 41 18H23Z" fill="#fff" opacity=".7"/><path d="m32 4 3 14-3 29-3-29Z" fill="#fff" opacity=".28"/><path d="M23 18h4l-1 29Z" fill="${lo}" opacity=".5"/><path d="m22 48-2-8 4-5 3 6-1 7Z" fill="url(#c)"/><path d="m42 48 2-7-3-5-4 5 1 7Z" fill="url(#c)"/></g><path d="m27.5 9 2.5-3" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/><path d="M52 10.5 53 8l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1Z M10 16l.7-1.8.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7Z" fill="#fff"/></svg>`;
  root.setProperty('--ic-cluster', uri(cluster('#effdff', '#62d6ff', '#1a5bbf', '#0b2a5a', '#7fe8ff')));
  root.setProperty('--ic-cluster-gold', uri(cluster('#fff8de', '#ffd36a', '#b8741f', '#4a2d08', '#ffd66e')));
  root.setProperty('--ic-clock', uri(lineURI(LINE.clock, '#f2d38c')));
  root.setProperty('--ic-lock', uri(lineURI(LINE.lock, '#e9d6ad')));
  root.setProperty('--ic-check', uri(lineURI(LINE.check, '#7cf0c0')));
  root.setProperty('--ic-trophy', uri(lineURI(LINE.trophy, '#f2d38c')));

  const sprite = `<svg xmlns="http://www.w3.org/2000/svg" id="cd-icons" aria-hidden="true" focusable="false" style="position:absolute;width:0;height:0;overflow:hidden">${Object.entries(LINE).map(([k, v]) => sym(k, v)).join('')}</svg>`;
  const svg = (name, cls = '') => `<svg class="cdi ${cls}" aria-hidden="true" focusable="false"><use href="#i-${name}"/></svg>`;
  function mount() {
    if (!document.getElementById('cd-icons')) document.body.insertAdjacentHTML('afterbegin', sprite);
    /* <i data-ic="forge"></i> → svg */
    document.querySelectorAll('[data-ic]:not([data-ic-done])').forEach(el => { el.innerHTML = svg(el.dataset.ic); el.dataset.icDone = '1'; });
  }
  window.CDIcons = { svg, names: Object.keys(LINE), mount };
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount, { once: true });
})();
