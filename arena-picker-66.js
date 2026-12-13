'use strict';
/* Crystal Dominion 4.4 — arena picker with preview. Six realms (realms-66.js) as cards with their own colour,
   thumbnail, story and tags; a preview sheet shows a large capture of the real battle renderer before the match.
   Selection still goes through the #royal-world select (royal-ui-37.js → CDRoyal.select), so the saved choice,
   profile select, intro title and renderer stay in sync. No arena is locked: the rules have never locked arenas. */
(() => {
  const $ = s => document.querySelector(s);
  const list = $('#arena-cards'), select = $('#royal-world'), desc = $('#arena-picker-desc'), app = $('#app');
  if (!list || !select) return;
  const info = (window.CDRealms && CDRealms.info) || {};
  const order = (window.CDRealms && CDRealms.order) || ['royal', 'forest', 'frost', 'ember', 'sky'];
  const ARENAS = order.map(id => ({ id, name: info[id]?.name || id, short: info[id]?.short || id, text: info[id]?.story || '', tags: info[id]?.tags || [], accent: info[id]?.accent || '#f2d48e', feature: info[id]?.feature || '', fresh: id === 'void' }));
  const ic = n => (window.CDIcons ? CDIcons.svg(n) : '');
  const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const playSmall = $('#play small');
  const img = (id, kind) => `arena-${kind}-${id}-66.webp`;
  // Image fallback chain: new capture → older card (5 original arenas) → painted placeholder in the realm colour.
  // Never leaves a broken-image icon, even if a file is missing on the server.
  const chain = (id, first) => [first, ...(first.includes('preview') ? [img(id, 'card')] : []), ...(id !== 'void' ? [`arena-card-${id}-60.webp`] : [])].join('|');
  const pic = (id, kind, attrs) => `<img src="${img(id, kind)}" data-fb="${chain(id, img(id, kind))}" data-fbi="0" ${attrs}>`;
  document.addEventListener('error', e => {
    const el = e.target; if (!el || el.tagName !== 'IMG' || !el.dataset.fb) return;
    const list = el.dataset.fb.split('|'), i = Number(el.dataset.fbi) + 1;
    if (i < list.length) { el.dataset.fbi = String(i); el.src = list[i]; }
    else { const box = el.parentElement; el.remove(); if (box) box.classList.add('no-img'); }
  }, true);
  list.classList.add('arena-cards-66');
  list.innerHTML = ARENAS.map((a, i) => `<div class="arena-slot" style="--i:${i};--accent:${a.accent}">
    <button type="button" class="arena-card" role="radio" aria-checked="false" data-arena="${a.id}" aria-label="${esc(a.name)}. ${esc(a.text)}">
      <span class="arena-card-art" data-realm="${a.id}">${pic(a.id, 'card', 'alt="" width="180" height="133" loading="lazy" decoding="async"')}</span>
      ${a.fresh ? '<span class="realm-new">Новая</span>' : ''}
      <span class="arena-card-check" aria-hidden="true"></span>
      <span class="arena-card-name">${esc(a.name)}</span>
      <span class="arena-card-tags" aria-hidden="true">${a.tags.slice(0, 2).map(t => `<i>${esc(t)}</i>`).join('')}</span>
    </button>
    <button type="button" class="arena-peek" data-peek="${a.id}" aria-label="Посмотреть арену «${esc(a.name)}»">${ic('info')}</button>
  </div>`).join('');
  const cards = [...list.querySelectorAll('.arena-card')];
  // description row under the cards: story, signature feature, preview button
  if (desc) desc.insertAdjacentHTML('afterend', `<div class="arena-feature" id="arena-feature"><span class="af-dot"></span><span class="af-text"></span><button type="button" class="arena-preview-btn" id="arena-preview-btn">${ic('next')}<span>Посмотреть арену</span></button></div>`);
  const feat = $('#arena-feature');
  let current = '';
  function show(id, scroll) {
    const a = ARENAS.find(x => x.id === id) || ARENAS[0];
    for (const c of cards) {
      const on = c.dataset.arena === a.id;
      c.setAttribute('aria-checked', String(on)); c.tabIndex = on ? 0 : -1; c.classList.toggle('is-selected', on);
      c.parentElement.classList.toggle('is-selected', on);
    }
    if (desc) desc.textContent = a.text;
    if (feat) { feat.style.setProperty('--accent', a.accent); feat.querySelector('.af-text').textContent = a.feature; }
    const picker = list.closest('.arena-picker'); if (picker) picker.style.setProperty('--accent', a.accent);
    if (playSmall) playSmall.textContent = `Дуэль · 3 минуты · ${a.short}`;
    if (scroll && current) { const el = cards.find(c => c.dataset.arena === a.id); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', inline: 'center', behavior: motion.matches ? 'auto' : 'smooth' }); }
    current = a.id;
  }
  function choose(id) {
    if (select.value !== id) { select.value = id; select.dispatchEvent(new Event('change')); }
    const el = cards.find(c => c.dataset.arena === id);
    if (el && !motion.matches) { el.classList.remove('just-picked'); void el.offsetWidth; el.classList.add('just-picked'); }
    show(id, true);
    if (window.ArenaAudio && ArenaAudio.ui) ArenaAudio.ui('click');
  }

  /* ------------------------------------------------------------------ preview sheet */
  let sheet = null, viewing = '';
  function preview(id) {
    if (!sheet) {
      sheet = document.createElement('div'); sheet.className = 'arena-preview'; sheet.hidden = true;
      sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-labelledby', 'ap-title');
      (app || document.body).appendChild(sheet);
      sheet.addEventListener('click', e => {
        const b = e.target.closest('[data-ap]'); if (!b) { if (e.target === sheet) close(); return; }
        const k = b.dataset.ap, i = ARENAS.findIndex(a => a.id === viewing);
        if (k === 'close') close();
        else if (k === 'prev' || k === 'next') render(ARENAS[(i + (k === 'next' ? 1 : -1) + ARENAS.length) % ARENAS.length].id, k);
        else if (k === 'pick') { choose(viewing); close(); }
      });
      sheet.addEventListener('keydown', e => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') sheet.querySelector('[data-ap=next]').click(); if (e.key === 'ArrowLeft') sheet.querySelector('[data-ap=prev]').click(); });
      let sx = null; sheet.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
      sheet.addEventListener('touchend', e => { if (sx === null) return; const dx = e.changedTouches[0].clientX - sx; sx = null; if (Math.abs(dx) > 50) sheet.querySelector(`[data-ap=${dx < 0 ? 'next' : 'prev'}]`).click(); }, { passive: true });
    }
    render(id); sheet.hidden = false; document.body.classList.add('arena-preview-open');
    const f = sheet.querySelector('[data-ap=pick]'); if (f) f.focus({ preventScroll: true });
  }
  function render(id, dir) {
    const a = ARENAS.find(x => x.id === id) || ARENAS[0]; viewing = a.id;
    const chosen = a.id === current;
    sheet.style.setProperty('--accent', a.accent);
    sheet.innerHTML = `<div class="ap-card ${dir ? 'swap-' + dir : ''}">
      <div class="ap-art" data-realm="${a.id}">${pic(a.id, 'preview', `alt="Вид арены «${esc(a.name)}» в бою"`)}
        <button type="button" class="ap-nav prev" data-ap="prev" aria-label="Предыдущая арена">${ic('back')}</button>
        <button type="button" class="ap-nav next" data-ap="next" aria-label="Следующая арена">${ic('next')}</button>
        <button type="button" class="sheet-x ap-x" data-ap="close" aria-label="Закрыть">${ic('close')}</button>
        ${a.fresh ? '<span class="realm-new realm-new-lg">Новая арена</span>' : ''}
      </div>
      <div class="ap-body">
        <small>АРЕНА ${ARENAS.indexOf(a) + 1} ИЗ ${ARENAS.length}</small>
        <h2 id="ap-title">${esc(a.name)}</h2>
        <p>${esc(a.text)}</p>
        <div class="ap-tags">${a.tags.map(t => `<i>${esc(t)}</i>`).join('')}</div>
        <div class="ap-feature"><span class="af-dot"></span><span><b>Особенность:</b> ${esc(a.feature)}</span></div>
        <p class="ap-fine">${ic('info')}Только внешний вид: размеры поля, башни и правила одинаковы на всех аренах.</p>
        <button type="button" class="claim ap-pick" data-ap="pick" ${chosen ? 'disabled' : ''}>${chosen ? ic('check') + ' Эта арена выбрана' : 'Выбрать эту арену'}</button>
        <div class="ap-dots" aria-hidden="true">${ARENAS.map(x => `<i class="${x.id === a.id ? 'on' : ''}" style="--c:${x.accent}"></i>`).join('')}</div>
      </div></div>`;
  }
  function close() { if (!sheet) return; sheet.hidden = true; document.body.classList.remove('arena-preview-open'); const b = $('#arena-preview-btn'); if (b) b.focus({ preventScroll: true }); }

  list.addEventListener('click', e => {
    const p = e.target.closest('.arena-peek'); if (p) { preview(p.dataset.peek); return; }
    const c = e.target.closest('.arena-card'); if (c) choose(c.dataset.arena);
  });
  const pb = $('#arena-preview-btn'); if (pb) pb.addEventListener('click', () => preview(current));
  list.addEventListener('keydown', e => {
    const i = cards.findIndex(c => c.dataset.arena === current);
    const k = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    const n = k ? (i + k + cards.length) % cards.length : e.key === 'Home' ? 0 : e.key === 'End' ? cards.length - 1 : -1;
    if (n < 0 || !e.target.classList.contains('arena-card')) return;
    e.preventDefault(); choose(cards[n].dataset.arena); cards[n].focus({ preventScroll: true });
  });
  new MutationObserver(() => { if (app.dataset.royalWorld && app.dataset.royalWorld !== current) show(app.dataset.royalWorld, true); }).observe(app, { attributes: true, attributeFilter: ['data-royal-world'] });
  show((window.CDRoyal && CDRoyal.selected && CDRoyal.selected()) || select.value || 'royal', false);
  window.CDArenaPicker = { arenas: ARENAS.map(a => a.id), selected: () => current, preview };
})();
