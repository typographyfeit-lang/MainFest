'use strict';
/* Crystal Dominion 3.2 — arena picker. Cards replace the plain "world" dropdown in the lobby.
   Selection goes through the existing #royal-world select (royal-ui-37.js → CDRoyal.select), so the
   saved choice, the profile select, the intro title and the battle renderer stay in sync. Preview
   images are captures of the real battle renderer for each world (arena-card-<world>-60.webp). */
(() => {
  const $ = s => document.querySelector(s);
  const list = $('#arena-cards'), select = $('#royal-world'), desc = $('#arena-picker-desc'), app = $('#app');
  if (!list || !select) return;
  const ARENAS = [
    { id: 'royal', name: 'Королевское святилище', short: 'Святилище', text: 'Лавандовые сады и золотой песчаник у трона кристалла.', tags: ['Сады', 'Золото'] },
    { id: 'forest', name: 'Зачарованный лес', short: 'Лес', text: 'Изумрудные луга и мшистые плиты древней рощи.', tags: ['Луга', 'Мох'] },
    { id: 'frost', name: 'Ледяное королевство', short: 'Ледяное', text: 'Снежная крепость: снегопад, праздничная ель и фонари.', tags: ['Снегопад', 'Фонари'] },
    { id: 'ember', name: 'Огненная цитадель', short: 'Цитадель', text: 'Пепельная равнина и раскалённый медный базальт.', tags: ['Пепел', 'Жар'] },
    { id: 'sky', name: 'Небесный храм', short: 'Храм', text: 'Мраморные тропы среди небесно-голубых облаков.', tags: ['Мрамор', 'Небо'] }
  ];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const playSmall = $('#play small');
  list.innerHTML = ARENAS.map((a, i) => `<button type="button" class="arena-card" role="radio" aria-checked="false" data-arena="${a.id}" style="--i:${i}" aria-label="${a.name}. ${a.text}">
    <span class="arena-card-art"><img src="arena-card-${a.id}-60.webp" alt="" width="180" height="133" loading="lazy" decoding="async"></span>
    <span class="arena-card-check" aria-hidden="true"></span>
    <span class="arena-card-name">${a.name}</span>
    <span class="arena-card-tags" aria-hidden="true">${a.tags.map(t => `<i>${t}</i>`).join('')}</span>
  </button>`).join('');
  const cards = [...list.querySelectorAll('.arena-card')];
  let current = '';
  function show(id, scroll) {
    const a = ARENAS.find(x => x.id === id) || ARENAS[0];
    for (const c of cards) {
      const on = c.dataset.arena === a.id;
      c.setAttribute('aria-checked', String(on));
      c.tabIndex = on ? 0 : -1;
      c.classList.toggle('is-selected', on);
    }
    if (desc) desc.textContent = a.text;
    if (playSmall) playSmall.textContent = `Дуэль · 3 минуты · ${a.short}`;
    if (scroll && current) {
      const el = cards.find(c => c.dataset.arena === a.id);
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', inline: 'center', behavior: motion.matches ? 'auto' : 'smooth' });
    }
    current = a.id;
  }
  function choose(id) {
    if (select.value !== id) { select.value = id; select.dispatchEvent(new Event('change')); }
    const el = cards.find(c => c.dataset.arena === id);
    if (el && !motion.matches) { el.classList.remove('just-picked'); void el.offsetWidth; el.classList.add('just-picked'); }
    show(id, true);
    if (window.ArenaAudio && ArenaAudio.ui) ArenaAudio.ui('click');
  }
  list.addEventListener('click', e => { const c = e.target.closest('.arena-card'); if (c) choose(c.dataset.arena); });
  // Radio-group keyboard model: arrows move and select, Home/End jump.
  list.addEventListener('keydown', e => {
    const i = cards.findIndex(c => c.dataset.arena === current);
    const k = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    let n = k ? (i + k + cards.length) % cards.length : e.key === 'Home' ? 0 : e.key === 'End' ? cards.length - 1 : -1;
    if (n < 0) return;
    e.preventDefault(); choose(cards[n].dataset.arena); cards[n].focus({ preventScroll: true });
  });
  // Stay in sync when the world changes elsewhere (profile settings, ?world= link).
  new MutationObserver(() => { if (app.dataset.royalWorld && app.dataset.royalWorld !== current) show(app.dataset.royalWorld, true); }).observe(app, { attributes: true, attributeFilter: ['data-royal-world'] });
  show((window.CDRoyal && CDRoyal.selected && CDRoyal.selected()) || select.value || 'royal', false);
  window.CDArenaPicker = { arenas: ARENAS.map(a => a.id), selected: () => current };
})();
