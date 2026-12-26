'use strict';
/* Crystal Dominion 5.0 · build 70 — screens of «Поход»: home card, realm map, battle card, result, boss bar,
   guided first battle. Reads CDCampaign (campaign-70.js); writes progress only through it. Solo only. */
window.CDCampaignUI = (() => {
  if (typeof CDCampaign === 'undefined' || typeof S === 'undefined' || typeof CDMeta === 'undefined') return null;
  const C = CDCampaign, $ = s => document.querySelector(s), app = $('#app'), game = $('#game'), stageEl = $('#stage'), play = $('#play');
  if (!app || !game || !play || !stageEl) return null;
  const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ic = (n, c) => window.CDIcons ? CDIcons.svg(n, c) : '';
  const art = (id, kind) => `arena-${kind}-${id}-66.webp`;
  const boss = k => `boss-${k}-70.webp`;
  const STAR = '<svg class="c-star" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 1.8 3.1 6.4 7 1-5.1 4.9 1.3 7L12 17.7l-6.3 3.4 1.3-7L1.9 9.2l7-1Z" fill="currentColor"/></svg>';
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const starRow = (n, cls = '') => `<span class="c-stars ${cls}" aria-hidden="true">${[1, 2, 3].map(i => `<i class="${i <= n ? 'on' : ''}">${STAR}</i>`).join('')}</span>`;
  const cube = n => `<span class="cu-n"><i class="cube-ic" aria-hidden="true"></i>${n}</span>`, shard = n => `<span class="sh-n"><i class="shard-ic" aria-hidden="true"></i>${n}</span>`;
  const toast = t => { const el = $('#meta-toast'); if (!el) return; el.textContent = t; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); };
  const persist = () => { save(); ui(); };
  const avgLevel = () => Math.round(S.deck.reduce((n, id) => n + levelOf(id), 0) / S.deck.length);
  const rune = id => CARDS[id].sp ? `<span class="c-rune sp" title="${esc(CARDS[id].n)}">${ic(id)}</span>` : `<span class="c-rune" title="${esc(CARDS[id].n)}">${window.CDMetaUI && CDMetaUI.avatar ? CDMetaUI.avatar('av-' + id) : ic(id)}</span>`;
  const isNew = () => S.battles === 0 && C.total(S) === 0;

  /* ------------------------------------------------------------------ home card */
  const card = document.createElement('button');
  card.type = 'button'; card.id = 'camp-card'; card.className = 'camp-card';
  const panel = $('.lobby-panel'); if (panel) panel.insertBefore(card, panel.firstChild);
  card.addEventListener('click', () => openMap());
  function refresh() {
    const st = C.next(S), done = !st, show = st || C.STAGES[C.STAGES.length - 1], total = C.total(S), chest = C.REALMS.findIndex((_, w) => C.chestReady(S, w));
    card.style.backgroundImage = `linear-gradient(90deg,#0d1733 6%,#0d1733c7 46%,#0d173314 100%),url('${art(show.realm, 'preview')}')`;
    card.style.setProperty('--rc', C.REALMS[show.w].c);
    card.classList.toggle('fresh', isNew()); card.classList.toggle('has-chest', chest >= 0);
    card.innerHTML = `<span class="cc-t"><small>${done ? 'Поход пройден' : `Поход · Мир ${show.w + 1} из 6`}</small><b>${done ? 'Все миры твои' : esc(show.n)}</b>
      <em>${chest >= 0 ? 'Сундук мира готов!' : done ? `Собери все звёзды: ${total} из 90` : isNew() ? 'Начни здесь: игра всё покажет' : show.boss ? 'Бой с боссом' : `Бой ${show.id.replace('-', '.')}`}</em></span>
      ${show.boss && !done ? `<img src="${boss(show.boss)}" alt="" width="120" height="120">` : ''}
      <span class="cc-r"><span class="cc-s">${STAR}<b>${total}</b></span>${done ? '' : `<span class="cc-p" aria-hidden="true">${C.STAGES.filter(s => s.w === show.w).map(s => `<i class="${C.cleared(S, s.id) ? 'ok' : s.id === show.id ? 'now' : ''}${s.boss ? ' bs' : ''}"></i>`).join('')}</span>`}</span>`;
    card.setAttribute('aria-label', `Поход. ${done ? 'Пройден' : 'Следующий бой: ' + show.n}. Звёзд ${total} из 90. Открыть карту`);
    if (map && !map.hidden) drawMap();
  }

  /* ------------------------------------------------------------------ map */
  let map = null, sheetId = '';
  const POS = [[24, 13], [66, 27], [32, 45], [72, 61], [44, 84]];          // node centres inside a realm, percent
  function nodePath() { let d = `M50 0 `; POS.forEach(([x, y], i) => { const [px, py] = i ? POS[i - 1] : [50, 0], m = (py + y) / 2; d += `C${px} ${m} ${x} ${m} ${x} ${y} `; }); return d + `C44 92 50 94 50 100`; }
  const segEnd = i => POS.slice(0, i).map(([x, y], k) => { const [px, py] = k ? POS[k - 1] : [50, 0], m = (py + y) / 2; return `C${px} ${m} ${x} ${m} ${x} ${y}`; }).join(' ');
  function realm(w) {
    const R = C.REALMS[w], list = C.STAGES.filter(s => s.w === w), open = C.unlocked(S, list[0]), got = C.realmStars(S, w), ready = C.chestReady(S, w), opened = C.camp(S).c.includes(w);
    const doneN = list.filter(s => C.cleared(S, s.id)).length, nx = C.next(S);
    const nodes = list.map((s, i) => {
      const un = C.unlocked(S, s), cl = C.cleared(S, s.id), cur = nx && nx.id === s.id, n = C.stars(S, s.id), [x, y] = POS[i];
      return `<button type="button" class="c-node${s.boss ? ' boss' : ''}${cl ? ' done' : ''}${cur ? ' cur' : ''}${un ? '' : ' lock'}" data-camp="${s.id}" style="left:${x}%;top:${y}%" aria-label="${esc(`Бой ${s.id.replace('-', '.')}, ${s.n}. ${un ? cl ? `Пройден, звёзд ${n} из 3` : 'Доступен' : 'Закрыт'}`)}">
        <span class="cn-disc">${s.boss ? `<img src="${boss(s.boss)}" alt="" width="96" height="96" loading="lazy">` : un ? `<b>${i + 1}</b>` : ic('lock')}${s.boss && !un ? `<i class="cn-lock">${ic('lock')}</i>` : ''}</span>
        ${C.runeOf(s) && !cl && !S.own.includes(C.runeOf(s)) ? `<i class="rune-art cn-rune" data-id="${C.runeOf(s)}" title="Новая руна: ${esc(CARDS[C.runeOf(s)].n)}"></i>` : ''}${cl ? starRow(n) : ''}${cur ? '<span class="cn-go">Играть</span>' : ''}${s.boss ? `<span class="cn-name">${esc(s.n)}</span>` : ''}</button>`;
    }).join('');
    return `<section class="c-realm${open ? '' : ' closed'}" data-realm="${w}" style="--rc:${R.c};--bg:url('${art(R.id, 'preview')}')">
      <header><div><small>Мир ${w + 1}</small><h3>${esc(R.n)}</h3></div>
        <button type="button" class="c-chest${ready ? ' ready' : ''}${opened ? ' opened' : ''}" data-chest-realm="${w}" aria-label="Сундук мира: звёзд ${got}, нужно ${C.CHEST_STARS}">${ic(opened ? 'check' : 'chest')}<span>${opened ? 'Открыт' : ready ? 'Открыть' : `${got}/${C.CHEST_STARS}`}</span></button>
        <p class="c-rule">${R.rule ? `<b>${esc(R.ruleName)}.</b> ` : ''}${esc(R.ruleText)}</p></header>
      <div class="c-road"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="r0" d="${nodePath()}"/><path class="r1" d="M50 0 ${segEnd(Math.min(5, doneN + (open && doneN < 5 ? 1 : 0)))}${doneN >= 5 ? ' C44 92 50 94 50 100' : ''}"/></svg>${open ? nodes : `${nodes}<p class="c-closed">${ic('lock')}Победи босса «${esc(C.STAGES[w * 5 - 1].n)}», чтобы войти</p>`}</div></section>`;
  }
  function drawMap() { map.querySelector('.cm-scroll').innerHTML = C.REALMS.map((_, w) => realm(w)).join('') + `<p class="cm-end">${C.next(S) ? 'За Пустотой пока ничего нет. Или нам так кажется.' : 'Кристалл снова горит. Спасибо, Хранитель.'}</p>`; map.querySelector('.cm-total b').textContent = `${C.total(S)}/90`; }
  function build() {
    map = document.createElement('div'); map.id = 'camp-map'; map.hidden = true; map.setAttribute('role', 'dialog'); map.setAttribute('aria-modal', 'true'); map.setAttribute('aria-label', 'Карта Похода');
    map.innerHTML = `<div class="cm-top"><button type="button" class="cm-back" data-camp-close aria-label="Назад">${ic('back')}</button><h2>Поход</h2><span class="cm-total">${STAR}<b></b></span></div><div class="cm-scroll"></div><div class="cm-sheet" hidden></div>`;
    app.appendChild(map);
    map.addEventListener('click', e => {
      const t = e.target.closest('button'); if (!t) { if (e.target.classList.contains('cm-sheet')) closeSheet(); return; }
      if (t.matches('[data-camp-close]')) return closeMap();
      if (t.matches('[data-camp]')) return openSheet(t.dataset.camp);
      if (t.matches('[data-camp-back]')) return closeSheet();
      if (t.matches('[data-camp-go]')) return launch(t.dataset.campGo);
      if (t.matches('[data-camp-squad]')) { closeMap(); const b = document.querySelector('nav [data-t="cards"]'); if (b) b.click(); return; }
      if (t.matches('[data-chest-realm]')) return chest(Number(t.dataset.chestRealm));
    });
  }
  function focusStage(id, smooth) {
    const el = map.querySelector(`[data-camp="${id}"]`), box = map.querySelector('.cm-scroll'); if (!el) return;
    const y = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - box.clientHeight * .45;
    box.scrollTo({ top: Math.max(0, y), behavior: smooth && !calm.matches ? 'smooth' : 'auto' });
  }
  function openMap(id) {
    if (!map) build(); map.hidden = false; document.body.classList.add('camp-open'); closeSheet(); drawMap();
    const nx = C.next(S); focusStage(id || (nx ? nx.id : '6-5')); map.querySelector('.cm-back').focus({ preventScroll: true });
  }
  function closeMap() { if (map) { map.hidden = true; closeSheet(); } document.body.classList.remove('camp-open'); refresh(); }
  function chest(w) {
    const R = C.REALMS[w];
    if (!C.chestReady(S, w)) { toast(C.camp(S).c.includes(w) ? 'Этот сундук уже открыт' : `Собери ${C.CHEST_STARS} звёзд из 15 в этом мире`); return; }
    const g = C.openChest(S, w); if (!g) return;
    if (typeof sound === 'function') sound('unlock');
    persist(); drawMap();
    toast(`Сундук: +${g.cubes} кубов · +${g.shards} осколков${g.cosmetics.length ? ` · титул «${CDMeta.COSM[g.cosmetics[0]].n}»` : ''}`);
  }

  /* ------------------------------------------------------------------ battle card */
  function openSheet(id) {
    const s = C.BY[id]; if (!s) return;
    if (!C.unlocked(S, s)) { toast('Сначала пройди предыдущий бой'); return; }
    sheetId = id;
    const R = C.REALMS[s.w], m = C.mask(S, id), goals = C.goals(s), h = C.help(S, id), B = s.boss && C.BOSSES[s.boss], my = avgLevel(), el = map.querySelector('.cm-sheet');
    const pay = [s.reward.win, s.reward.goal, s.reward.goal], gift = C.runeOf(s), reward = gift && !(m & 1);
    el.innerHTML = `<div class="cs-card" style="--rc:${R.c}"><div class="cs-art" style="background-image:linear-gradient(180deg,#0a102000 30%,#0d1529 100%),url('${art(s.realm, 'preview')}')">${B ? `<img src="${boss(s.boss)}" alt="" width="150" height="150">` : ''}
        <button type="button" class="cs-x" data-camp-back aria-label="Закрыть">${ic('close')}</button><small>Бой ${s.id.replace('-', '.')} · ${esc(R.n)}</small><h3>${esc(s.n)}</h3></div>
      <div class="cs-body"><p class="cs-story">${esc(s.story)}</p>
      <ul class="cs-goals">${goals.map((g, i) => `<li class="${m & (1 << i) ? 'on' : ''}">${STAR}<span>${esc(g)}</span><em>${m & (1 << i) ? ic('check') : cube('+' + pay[i])}</em></li>`).join('')}</ul>
      ${reward ? `<p class="cs-gift">${ic('gift')}<span>${S.own.includes(gift) ? `Награда за победу: ещё ${C.RUNE_CUBES} кубов` : `Награда за победу: новая руна «${esc(CARDS[gift].n)}»`}</span></p>` : ''}
      ${B ? `<p class="cs-note">${ic('info')}<span>${esc(B.tip)}</span></p>` : R.rule ? `<p class="cs-note">${ic('info')}<span><b>${esc(R.ruleName)}.</b> ${esc(R.ruleText)}</span></p>` : ''}
      ${h ? `<p class="cs-note help">${ic('sparkle')}<span>Святилище помогает: враг медленнее на ${h * 8}%</span></p>` : ''}
      <div class="cs-foes"><div><small>Отряд врага · ур. ${s.lv}</small><div class="cs-deck">${s.deck.map(rune).join('')}</div></div><button type="button" class="cs-mine" data-camp-squad><small>Твой отряд · ур. ${my}</small><div class="cs-deck">${S.deck.map(rune).join('')}</div></button></div>
      ${my + 1 < s.lv ? '<p class="cs-weak">Отряд слабее врага. Улучши руны в Кузнице, и будет легче.</p>' : ''}
      <button type="button" class="big cs-go" data-camp-go="${s.id}">В бой</button></div></div>`;
    el.hidden = false; el.querySelector('.cs-go').focus({ preventScroll: true });
  }
  function closeSheet() { sheetId = ''; if (map) { const el = map.querySelector('.cm-sheet'); el.hidden = true; el.innerHTML = ''; } }

  /* ------------------------------------------------------------------ start and leave */
  const BACK = 'cd-world-back';
  let launching = false, after = null;
  const world = () => window.CDRoyal && CDRoyal.selected ? CDRoyal.selected() : '';
  const back = v => { try { if (v === undefined) return localStorage.getItem(BACK); if (v) localStorage.setItem(BACK, v); else localStorage.removeItem(BACK); } catch (_) { } return ''; };
  function restoreWorld() { const w = back(); if (w && window.CDRoyal && CDRoyal.select) CDRoyal.select(w); back(''); }
  async function launch(id) {
    const gate = id && typeof id === 'object' ? id : null, s = gate || C.BY[id]; if (!s || launching || !game.hidden || (!gate && !C.unlocked(S, s))) return;   // 6.0: a gate of the Abyss comes as an object
    launching = true;
    try {
      if (s.boss && window.CDKingdom && CDKingdom.preload) await Promise.race([CDKingdom.preload(C.BOSSES[s.boss].skin), new Promise(r => setTimeout(r, 6000))]);
      if (window.CDRoyal && CDRoyal.select) { if (!back()) back(world() || 'royal'); CDRoyal.select(s.realm); }
      closeMap(); await null;                                         // leave a running click() on the same button first (nested ones are ignored)
      C.launch(gate || id); play.click();
    } finally { launching = false; }
  }
  // «В БОЙ» on the home screen: a free battle. For a brand-new player it opens the guided first battle instead.
  document.addEventListener('click', e => {
    if (launching || !e.target.closest || !e.target.closest('#play')) return;
    C.take();                                                         // a stage that failed to load must not leak into a free battle
    if (isNew() && !(S.meta && S.meta.mode)) { e.preventDefault(); e.stopImmediatePropagation(); launch('1-1'); }
  }, true);

  const _start = start, _leave = leaveBattle;
  start = function () { const r = _start.apply(this, arguments); if (typeof G !== 'undefined' && G && G.stage) onStart(); else hud(false); return r; };
  leaveBattle = function () {
    const st = G && G.stage, done = G && G.done, go = after; after = null;
    const r = _leave.apply(this, arguments);
    if (st && st.abyss) { hud(false); restoreWorld(); if (window.CDUpdate) CDUpdate.leftBattle(st, done); }
    else if (st) { hud(false); restoreWorld(); if (go) { openMap(go); openSheet(go); } else openMap(done && C.cleared(S, st.id) ? undefined : st.id); }
    refresh(); return r;
  };

  /* ------------------------------------------------------------------ battle layer: boss bar, blizzard, guide */
  const layer = document.createElement('div'); layer.id = 'camp-layer'; layer.hidden = true;
  layer.innerHTML = `<div class="cl-wind" aria-hidden="true"></div><div class="cl-boss" hidden><img alt="" width="40" height="40"><div><b></b><i><i></i></i></div><em></em></div>
    <div class="cl-guide" hidden role="status"><span></span></div><i class="cl-target" hidden aria-hidden="true"></i><svg class="cl-hand" hidden aria-hidden="true" viewBox="0 0 48 56"><path d="M17 4c3 0 5 2 5 5v16l3-1c3-1 5 1 6 3 3-1 5 0 6 3 4-1 6 1 6 5v8c0 8-5 12-13 12h-3c-6 0-9-2-12-7L5 33c-2-3 0-6 3-6 2 0 3 1 4 2V9c0-3 2-5 5-5Z" fill="#fff" stroke="#1a1226" stroke-width="2.6" stroke-linejoin="round"/></svg>`;
  game.appendChild(layer); stageEl.appendChild(layer.querySelector('.cl-wind'));   // snow covers the arena only, never the runes
  const L = { wind: stageEl.querySelector('.cl-wind'), boss: layer.querySelector('.cl-boss'), guide: layer.querySelector('.cl-guide'), target: layer.querySelector('.cl-target'), hand: layer.querySelector('.cl-hand') };
  let timer = 0, guide = null;
  function hud(on) {
    clearInterval(timer); timer = 0; guide = null; layer.hidden = !on;
    game.classList.toggle('camp-stage', on); game.classList.toggle('camp-boss', !!on && !!G.boss); game.classList.toggle('camp-guide', !!on && !!G.stage.tut && !C.camp(S).tut);
    for (const k of ['boss', 'guide', 'target', 'hand']) L[k].toggleAttribute('hidden', true);
    L.wind.classList.remove('on'); if (on) timer = setInterval(tick, 120);
  }
  function onStart() {
    hud(true);
    const st = G.stage, R = C.REALMS[st.w];
    if (st.boss) { L.boss.hidden = false; L.boss.querySelector('img').src = boss(st.boss); L.boss.querySelector('b').textContent = C.BOSSES[st.boss].n; }
    else if (st.tut && !C.camp(S).tut) { guide = { i: 0, casts: 0, at: 0 }; G.tutHold = true; }
    if (!guide) banner(R.rule && !st.boss ? `${R.ruleName}: ${{ spring: 'владей центром, и бойцы лечатся', blizzard: 'в метель все идут медленнее', geyser: 'не ставь бойцов в круги', storm: 'не собирай всех в кучу', rift: 'всех тянет к центру' }[R.rule]}` : st.boss ? `Победи босса: ${C.BOSSES[st.boss].n}` : `${st.id.replace('-', '.')} · ${st.n}`, 'gold');
  }
  let bossKey = '';
  function tick() {
    if (!G || !G.stage) { hud(false); return; }
    L.wind.classList.toggle('on', !!G.hz && G.hz.wind > 0 && !G.paused);
    if (G.boss) {
      const p = G.bossWon ? 0 : Math.max(0, G.boss.hp / G.boss.max), k = Math.ceil(p * 100) + '|' + G.boss.reborn;
      if (k !== bossKey) { bossKey = k; L.boss.querySelector('i>i').style.width = p * 100 + '%'; L.boss.querySelector('em').textContent = Math.ceil(p * 100) + '%'; L.boss.classList.toggle('angry', p < .4); }
    }
    if (guide) guideTick();
  }
  // Guided first battle: one instruction at a time, the hand shows the exact gesture; the clock and the enemy wait on the first steps.
  const unitSlot = pref => { const h = G.hand; let i = h.indexOf(pref); if (i < 0 || G.cool[0][h[i]] > 0) i = h.findIndex(id => !CARDS[id].sp && G.cool[0][id] <= 0); return i; };
  const GUIDE = [
    { text: 'Перетащи Стража на круг. Он пойдёт в бой сам', card: 'guard', at: [96, 356], hold: true },
    { text: 'Теперь Маг огня. Ставь его позади: он бьёт издалека', card: 'mage', at: [96, 402], hold: true, delay: 1.2 },
    { text: 'Колосс ломает башни. Отправь его следом', card: 'colossus', at: [96, 372], hold: true, delay: 1.5 },
    { text: 'Кто держит кристалл в центре, тому приходит на помощь хранитель', card: 'guard', at: [180, 344], delay: 7, max: 14 },
    { text: 'Метеорит бьёт куда угодно. Брось его во врагов', card: 'meteor', foes: true, delay: 4, max: 16 },
    { text: 'Отлично! Разбей ядро врага наверху. Башни по пути помогут не все', delay: 1.5, max: 6 }
  ];
  GUIDE[5].text = 'Отлично! Осталось разрушить ядро врага наверху';
  function guideTick() {
    const g = guide, s = GUIDE[g.i], casts = G.stats.runes[0], t = performance.now() / 1000;
    const hide = () => { for (const k of ['guide', 'target', 'hand']) L[k].toggleAttribute('hidden', true); g.shown = false; };
    if (!s || G.done) { G.tutHold = false; hide(); guide = null; return; }
    if (G.paused) { hide(); return; }
    if (!g.since) { g.since = t; g.casts = casts; }
    if (casts > g.casts || (s.max && g.shown && t - g.shownAt > s.max)) { g.i++; g.since = 0; G.tutHold = false; hide(); return; }
    if (t - g.since < (s.delay || 0)) { G.tutHold = !!s.hold; return; }
    let slot = -1, at = s.at;
    if (s.foes) {
      slot = G.hand.findIndex(id => CARDS[id].sp && G.cool[0][id] <= 0); const b = bestBlast(G.u.filter(u => u.team === 1 && u.hp > 0), 50);
      if (slot < 0 || !b) { if (t - g.since > 25) { g.i++; g.since = 0; } hide(); return; }
      at = [b.x, b.y];
    } else if (s.card) { slot = unitSlot(s.card); if (slot < 0) { G.tutHold = false; hide(); if (t - g.since > 25) { g.i++; g.since = 0; } return; } }
    G.tutHold = !!s.hold;
    const picked = slot >= 0 ? G.hand[slot] : '';
    if (!g.shown) { g.shown = true; g.shownAt = t; L.guide.querySelector('span').textContent = picked && s.card && picked !== s.card && !s.foes ? `Перетащи руну «${CARDS[picked].n}» на круг` : s.text; L.guide.hidden = false; }
    if (slot < 0) return;
    const el = $('#hand').children[slot], box = game.getBoundingClientRect(), r = el && el.getBoundingClientRect(), p = V.project(at[0], at[1]);
    if (!r || !p || !Number.isFinite(p.clientX)) return;
    const dragging = !!drag && drag.moved;
    L.target.style.transform = `translate(${p.clientX - box.left}px,${p.clientY - box.top}px)`; L.target.hidden = false;
    L.hand.style.setProperty('--x0', `${r.left + r.width / 2 - box.left}px`); L.hand.style.setProperty('--y0', `${r.top + r.height * .4 - box.top}px`);
    L.hand.style.setProperty('--x1', `${p.clientX - box.left}px`); L.hand.style.setProperty('--y1', `${p.clientY - box.top}px`);
    L.hand.toggleAttribute('hidden', dragging);
  }

  /* ------------------------------------------------------------------ result */
  function resultBlock(r, g) {
    if (r.abyss) return window.CDUpdate ? CDUpdate.resultBlock(r) : '';
    const s = r.stage, goals = C.goals(s), won = !!r.got.length;
    return `<div class="camp-res"><p class="cr-title">Поход ${s.id.replace('-', '.')} · ${esc(s.n)}</p>${won ? starRow(r.got.filter(Boolean).length, 'xl') : ''}
      <ul class="cs-goals">${goals.map((t, i) => { const had = (r.before && C.mask(S, s.id) & (1 << i)), on = won ? r.got[i] : had; return `<li class="${on ? 'on' : ''}">${STAR}<span>${esc(t)}</span><em>${on ? ic('check') : ''}</em></li>`; }).join('')}</ul>
      ${r.rune ? `<p class="cs-gift">${ic('gift')}<span>${r.rune.cubes ? `Руна «${esc(r.rune.n)}» у тебя уже есть: +${r.rune.cubes} кубов` : `Новая руна: «${esc(r.rune.n)}». Она уже в коллекции`}</span></p>` : ''}
      ${r.chest ? `<p class="cs-gift">${ic('chest')}<span>Сундук мира готов, он ждёт на карте</span></p>` : ''}
      ${r.help ? `<p class="cs-note help">${ic('sparkle')}<span>В следующий раз враг будет медленнее на ${r.help * 8}%</span></p>` : ''}</div>`;
  }
  const again = $('#again'), rb = $('#rb'), plainAgain = again.onclick, labels = [again.textContent, rb.textContent];
  function onResult(g, r) {
    const res = $('#res'); res.classList.toggle('camp', !!r);
    again.textContent = !r ? labels[0] : r.got.length && r.next ? 'ДАЛЬШЕ' : r.got.length ? 'К КАРТЕ' : 'ЕЩЁ РАЗ'; rb.textContent = r ? 'К карте' : labels[1];
    if (r && r.abyss && window.CDUpdate) [again.textContent, rb.textContent] = CDUpdate.resultLabels(r);
    if (window.CDUpdate) CDUpdate.onResult(g, r);
    for (const k of ['guide', 'target', 'hand']) L[k].toggleAttribute('hidden', true);
  }
  again.onclick = function (e) {
    const r = G && G.campResult; if (!r) return plainAgain.call(this, e);
    if (r.abyss) { leaveBattle(); return; }
    if (r.got.length) { after = r.next ? r.next.id : null; leaveBattle(); }
    else { const id = r.id; leaveBattle(); closeMap(); launch(id); }
  };

  if ($('#rsquad')) $('#rsquad').addEventListener('click', () => closeMap());
  const _ui = ui; ui = function () { const r = _ui.apply(this, arguments); refresh(); return r; };
  restoreWorld();                                                     // the app was closed in the middle of a stage
  refresh();
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && map && !map.hidden) { if (sheetId) closeSheet(); else closeMap(); } });
  return { openMap, closeMap, openSheet, launch, refresh, resultBlock, onResult };
})();
