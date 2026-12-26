'use strict';
/* Crystal Dominion 6.0 — screens and feel of the big update:
   1) «Врата Бездны»: home card, run screen, choice of a gift;   2) reveal of a new rune with «take into the squad»;
   3) the rival speaks at the turning points of a battle;         4) kill series, short slow motion, alarm of a dying core;
   5) sections open one by one for a newcomer;                    6) one-time «what is new» for returning players.
   Reads the simulation, never changes its rules. A friend match keeps only the visual part. */
window.CDUpdate = (() => {
  if (typeof S === 'undefined' || typeof CDCampaign === 'undefined' || typeof CDAbyss === 'undefined' || typeof CDMeta === 'undefined' || !window.CDCampaignUI) return null;
  const C = CDCampaign, X = CDAbyss, M = CDMeta, $ = s => document.querySelector(s), app = $('#app'), game = $('#game'), stageEl = $('#stage'), res = $('#res'); if (!app || !game || !stageEl) return null;
  const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ic = n => (window.CDIcons ? CDIcons.svg(n) : ''), cube = n => `<span class="cu-n"><i class="cube-ic" aria-hidden="true"></i>${n}</span>`, shard = n => `<span class="sh-n"><i class="shard-ic" aria-hidden="true"></i>${n}</span>`;
  const get = k => { try { return localStorage.getItem(k); } catch (_) { return null; } }, put = (k, v) => { try { localStorage.setItem(k, v); } catch (_) { } };
  const toast = t => { const el = $('#meta-toast'); if (!el) return; el.textContent = t; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); };
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), art = id => `<i class="rune-art" data-id="${id}" aria-hidden="true"></i>`;
  const words = (n, a, b, c) => { const d = n % 10, h = n % 100; return d === 1 && h !== 11 ? a : d > 1 && d < 5 && (h < 12 || h > 14) ? b : c; };

  /* ------------------------------------------------------------------ 1. the Abyss */
  const card = document.createElement('button'); card.type = 'button'; card.id = 'abyss-card'; card.className = 'camp-card abyss-card';
  const campCard = $('#camp-card'); const playWrap = $('.play-wrap'); if (playWrap) playWrap.insertAdjacentElement('afterend', card);
  card.addEventListener('click', () => { if (X.open(S)) openAbyss(); else toast('Врата откроются, когда ты победишь Каменного титана (бой 1.5)'); });
  function refresh() {
    const a = X.data(S), open = X.open(S); card.hidden = !open && C.total(S) < 4; card.classList.toggle('locked', !open);
    card.innerHTML = `<span class="cc-t"><small>Бесконечный режим</small><b>Врата Бездны</b><em>${!open ? 'Победи Каменного титана, чтобы открыть' : a.run ? (a.run.offer ? 'Тебя ждёт дар' : `Забег идёт: врата ${a.run.f}`) : 'Бои по 2 минуты. После победы выбирай дар'}</em></span><span class="cc-s">${open ? `${ic('crown')}<b>${a.best}</b>` : ic('lock')}</span>`;
    card.setAttribute('aria-label', open ? `Врата Бездны. Рекорд ${a.best}` : 'Врата Бездны пока закрыты');
    locks(); nextRune();
  }
  let view = null;
  function hearts(n) { return `<span class="ab-lives" aria-label="Искр жизни: ${n}">${Array.from({ length: Math.max(X.LIVES, n) }, (_, i) => `<i class="${i < n ? 'on' : ''}">${ic('crystal')}</i>`).join('')}</span>`; }
  function bag(run) { const ids = Object.keys(run.g); return ids.length ? `<div class="ab-bag"><small>Твои дары</small><ul>${ids.map(id => { const g = X.GIFT[id]; return `<li class="r${g.r}" title="${esc(g.d)}">${ic(g.ic)}<span>${esc(g.n)}</span>${run.g[id] > 1 ? `<b>×${run.g[id]}</b>` : ''}</li>`; }).join('')}</ul></div>` : ''; }
  function draw() {
    const a = X.data(S), run = a.run, best = `<span class="ab-best">${ic('crown')}<span>Рекорд</span><b>${a.best}</b></span>`; let body = '', bg = 'void';
    if (!run) {
      const next = X.pays(a.paid + 1);
      body = `<div class="ab-hero"><h3>Сколько врат ты пройдёшь?</h3><p>Бой длится две минуты. После каждой победы бери один дар из трёх: он усиливает отряд до конца забега. Каждые пятые врата охраняет босс. У тебя две искры жизни.</p>
        <p class="ab-pay">За новую глубину ${a.paid + 1}: ${cube('+' + next.cubes)}${next.shards ? shard('+' + next.shards) : ''}</p></div>
        <button type="button" class="big ab-go" data-ab="begin">Начать забег</button>`;
    } else if (run.offer) {
      body = `<div class="ab-top">${hearts(run.lives)}${best}</div><h3 class="ab-choose">Выбери дар</h3><div class="ab-gifts">${run.offer.map((id, i) => { const g = X.GIFT[id], n = run.g[id] || 0; return `<button type="button" class="ab-gift r${g.r}" style="--i:${i}" data-gift="${id}"><i>${ic(g.ic)}</i><span><small>${X.RAR[g.r]}${n ? ` · уже ×${n}` : ''}</small><b>${esc(g.n)}</b><em>${esc(g.d)}</em></span></button>`; }).join('')}</div>${bag(run)}`;
    } else {
      const g = X.gate(run), R = C.REALMS[g.w]; bg = g.realm;
      body = `<div class="ab-top">${hearts(run.lives)}${best}</div>
        <div class="ab-gate${g.boss ? ' boss' : ''}">${g.boss ? `<img src="boss-${g.boss}-70.webp" alt="" width="150" height="150">` : ''}<small>${g.boss ? 'Босс' : esc(R.n)}</small><h3>Врата ${run.f}</h3><b>${esc(g.boss ? C.BOSSES[g.boss].n : g.rule ? R.ruleName : 'Без особых правил')}</b><p>${esc(g.boss ? C.BOSSES[g.boss].tip : g.rule ? R.ruleText : 'Обычная дуэль, только быстрее.')}</p>
          <div class="ab-foe"><small>Отряд врага</small><div class="cs-deck">${g.deck.map(id => `<span class="c-rune">${art(id)}</span>`).join('')}</div></div></div>
        <button type="button" class="big ab-go" data-ab="go">Войти</button><div class="ab-row"><button type="button" class="plain" data-ab="squad">Сменить отряд</button><button type="button" class="plain" data-ab="stop">Закончить забег</button></div>${bag(run)}`;
    }
    view.style.setProperty('--bg', `url('arena-preview-${bg}-66.webp')`); view.querySelector('.ab-body').innerHTML = body;
  }
  function openAbyss() {
    if (!view) {
      view = document.createElement('div'); view.id = 'abyss'; view.setAttribute('role', 'dialog'); view.setAttribute('aria-modal', 'true'); view.setAttribute('aria-label', 'Врата Бездны');
      view.innerHTML = `<div class="cm-top"><button type="button" class="cm-back" data-ab="close" aria-label="Назад">${ic('back')}</button><h2>Врата Бездны</h2><span></span></div><div class="ab-body"></div>`; app.appendChild(view); view.addEventListener('click', click);
    }
    view.hidden = false; document.body.classList.add('camp-open'); draw(); view.querySelector('.ab-body').scrollTop = 0; view.querySelector('.cm-back').focus({ preventScroll: true });
  }
  function closeAbyss() { if (view) view.hidden = true; document.body.classList.remove('camp-open'); refresh(); }
  let sure = 0;
  function click(e) {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.gift) {
      if (view.classList.contains('picked')) return; view.classList.add('picked'); t.classList.add('on'); if (typeof sound === 'function') sound('upgrade');
      setTimeout(() => { view.classList.remove('picked'); X.choose(S, t.dataset.gift); save(); draw(); const b = view.querySelector('.ab-go'); if (b) b.focus({ preventScroll: true }); }, calm.matches ? 60 : 460); return;
    }
    const k = t.dataset.ab, a = X.data(S);
    if (k === 'close') closeAbyss();
    else if (k === 'begin') { X.begin(S); save(); draw(); }
    else if (k === 'squad') { closeAbyss(); const b = $('nav [data-t="cards"]'); if (b) b.click(); }
    else if (k === 'stop') { if (Date.now() - sure > 3500) { sure = Date.now(); t.textContent = 'Точно закончить?'; return; } sure = 0; a.run = null; save(); draw(); }
    else if (k === 'go' && a.run && !a.run.offer) { const st = X.gate(a.run); if (view) view.hidden = true; CDCampaignUI.launch(st); }
  }
  // Result card of a gate (called by campaign-ui-70.js).
  function resultBlock(r) {
    const run = X.data(S).run, won = r.got.length;
    return `<div class="camp-res ab-res"><p class="cr-title">Врата ${r.f}${won ? ' пройдены' : ''}</p>${won ? (r.record ? `<p class="ab-record">${ic('crown')} Новый рекорд: ${r.f}</p>` : '') : r.over ? `<p class="ab-record over">Забег окончен. Пройдено врат: ${r.f - 1}</p>` : `<p class="ab-record over">Искра погасла. Осталось: ${r.lives}</p>`}
      ${r.cosmetic ? `<p class="cs-gift">${ic('gift')}<span>Новый титул «${esc(M.COSM[r.cosmetic].n)}»</span></p>` : ''}${run ? hearts(run.lives) : ''}</div>`;
  }
  const resultLabels = r => [r.got.length ? 'ВЫБРАТЬ ДАР' : r.over ? 'НОВЫЙ ЗАБЕГ' : 'ПОПРОБОВАТЬ СНОВА', 'К вратам'];
  function leftBattle(st, done) { if (!done) { const l = X.lose(S); save(); toast(l.over ? `Забег окончен. Пройдено врат: ${l.f}` : `Искра погасла. Осталось: ${l.lives}`); } openAbyss(); refresh(); }

  /* ------------------------------------------------------------------ 2. a new rune */
  let reveal = null, queue = [];
  const ROLE = id => { const c = CARDS[id]; return c.sp ? 'Заклинание' : c.wall ? 'Преграда' : c.heal ? 'Поддержка' : c.fly ? 'Летающий боец' : c.call ? 'Призыв' : c.bld ? 'Осада' : 'Боец'; };
  function showRune(id) {
    if (!hasOwn(CARDS, id)) return; if (reveal && !reveal.hidden) { queue.push(id); return; }
    if (!reveal) { reveal = document.createElement('div'); reveal.id = 'rune-reveal'; reveal.setAttribute('role', 'dialog'); reveal.setAttribute('aria-modal', 'true'); app.appendChild(reveal); reveal.addEventListener('click', onReveal); }
    const c = CARDS[id];
    reveal.dataset.id = id; reveal.innerHTML = `<div class="rr-rays" aria-hidden="true"></div><div class="rr-in"><small>Новая руна</small><div class="rr-card">${art(id)}</div><h2>${esc(c.n)}</h2><span class="rr-role">${ROLE(id)}</span><p>${esc(c.desc)}.</p>
      <div class="rr-swap" hidden><small>Кого заменить?</small><div>${S.deck.map((d, i) => `<button type="button" data-swap="${i}" aria-label="Заменить: ${esc(CARDS[d].n)}">${art(d)}<span>${esc(CARDS[d].n)}</span></button>`).join('')}</div></div>
      <button type="button" class="big" data-rr="take">Взять в отряд</button><button type="button" class="plain" data-rr="later">Позже</button></div>`;
    reveal.hidden = false; if (typeof sound === 'function') sound('unlock'); reveal.querySelector('[data-rr=take]').focus({ preventScroll: true });
  }
  function onReveal(e) {
    const t = e.target.closest('button'); if (!t) return; const id = reveal.dataset.id;
    if (t.dataset.rr === 'take') { reveal.querySelector('.rr-swap').hidden = false; t.hidden = true; reveal.classList.add('swap'); return; }
    if (t.dataset.swap !== undefined) {
      const next = [...S.deck]; next[+t.dataset.swap] = id; if (!next.some(k => !CARDS[k].sp && !CARDS[k].wall)) { toast('Оставь в отряде хотя бы одного бойца'); return; }
      S.deck = next; save(); ui(); toast(`«${CARDS[id].n}» в отряде`);
    }
    reveal.hidden = true; reveal.classList.remove('swap'); const q = queue.shift(); if (q) showRune(q);
  }
  // «До новой руны …» on the home screen.
  const goal = document.createElement('button'); goal.type = 'button'; goal.id = 'next-rune'; goal.className = 'next-rune'; if (campCard) campCard.insertAdjacentElement('afterend', goal);
  const squadRow = $('.lobby-squad-row'); if (squadRow && playWrap) playWrap.insertAdjacentElement('afterend', squadRow);   // the big button stays on the first screen
  goal.addEventListener('click', () => { const n = C.nextRune(S); if (n) CDCampaignUI.openMap(n.stage.id); });
  function nextRune() {
    const n = C.nextRune(S); goal.hidden = !n || C.total(S) === 0; if (goal.hidden) return;
    goal.innerHTML = `${art(n.id)}<span><small>Следующая руна</small><b>${esc(CARDS[n.id].n)}</b></span><em>${n.left === 1 ? 'Один бой до неё' : `${n.left} ${words(n.left, 'бой', 'боя', 'боёв')} до неё`}</em>`;
    goal.setAttribute('aria-label', `Следующая руна: ${CARDS[n.id].n}. Осталось боёв: ${n.left}`);
  }
  function onResult(g, r) { if (r && r.rune && !r.rune.cubes) { const id = r.rune.id; setTimeout(() => showRune(id), (typeof RESULT_DELAY === 'number' ? RESULT_DELAY : 2500) + 900); } }

  /* ------------------------------------------------------------------ 3. the rival speaks */
  const RIVAL = [['Дозорный Рен', 'guard'], ['Лесная Ива', 'archer'], ['Магистр Северин', 'mage'], ['Бес Уголёк', 'imp'], ['Воевода Гром', 'brute'], ['Безликий', 'summoner']];
  const SAY = {
    start: [['Стой! Святилище под охраной.', 'Покажи, чему тебя научили.'], ['Лес уже знает твоё имя.', 'Ступай тихо. Деревья слушают.'], ['Холод терпелив. А ты?', 'Я просчитал этот бой. Почти весь.'], ['О, гости! Будет жарко.', 'Чур, я первый взрываюсь!'], ['Гром не предупреждает. Но я вежливый.', 'Посмотрим, крепка ли твоя стена!'], ['Ты уже проигрывал мне. Просто не помнишь.', 'Чем ярче свет, тем длиннее тень.']],
    hit: [['Обелиск?! Подкрепление, ко мне!', 'Неплохо. Дальше будет труднее.'], ['Корни держали его сто лет...', 'Ты ранил лес. Он запомнит.'], ['Это не входило в расчёт.', 'Любопытно. Пересчитываю.'], ['Эй! Это я должен всё взрывать!', 'Ай! Горячо!'], ['Хороший удар! Уважаю.', 'Башня пала, но я-то стою!'], ['Одним огнём меньше.', 'Ты ближе к краю, чем думаешь.']],
    own: [['Первая линия прорвана!', 'Твой обелиск пал. Сдавайся.'], ['Ветер переменился.', 'Твой камень уже зарастает мхом.'], ['Как и предполагалось.', 'Одной башней меньше. Точно по плану.'], ['Бабах! Видел? Видел?!', 'Ещё одну, ещё одну!'], ['Вот это грохот!', 'Слышишь? Это твоя стена.'], ['Твой свет гаснет.', 'Тише. Почти всё.']],
    low: [['Держать ворота! Держать!', 'Я не отступлю!'], ['Пощади хотя бы рощу.', 'Лес... помоги...'], ['Невозможно. Проверю ещё раз.', 'Трещина. В моих расчётах.'], ['Э-э... ничья?', 'Так нечестно!'], ['Ха! Вот теперь бой!', 'Давай! До последнего удара!'], ['Нет. Свет... не должен...', 'Я помню тепло. Перестань.']],
    guard: [['Хранитель... слушает тебя?', 'Он не должен был проснуться!'], ['Древний выбрал тебя.', 'Даже кристалл на твоей стороне.'], ['Хранитель. Учту.', 'Сильный ход.'], ['Ого, какой большой!', 'Можно мне такого же?'], ['Великан? Наконец-то ровня!', 'Ну, иди сюда, каменный!'], ['Он служил мне раньше.', 'Предатель.']]
  };
  const bubble = document.createElement('div'); bubble.id = 'rival'; bubble.setAttribute('aria-live', 'polite'); stageEl.appendChild(bubble);
  let who = 0, saidAt = 0, turn = 0, bubbleTimer = 0;
  function say(kind, force) {
    if (!G || G.net || G.boss || G.tutHold || (G.stage && G.stage.tut)) return; const t = performance.now(); if (!force && t - saidAt < 9000) return; saidAt = t;
    const list = SAY[kind][who]; bubble.innerHTML = `${art(RIVAL[who][1])}<div><small>${esc(RIVAL[who][0])}</small><p>${esc(list[turn++ % list.length])}</p></div>`;
    bubble.classList.add('on'); clearTimeout(bubbleTimer); bubbleTimer = setTimeout(() => bubble.classList.remove('on'), 3600);
  }

  /* ------------------------------------------------------------------ 4. feel */
  const pop = document.createElement('div'); pop.id = 'streak'; pop.setAttribute('aria-hidden', 'true'); stageEl.appendChild(pop);
  const alarm = document.createElement('div'); alarm.id = 'core-alarm'; alarm.setAttribute('aria-hidden', 'true'); stageEl.appendChild(alarm);
  let timer = 0, F = null;
  const slow = (t, k) => { if (!calm.matches && G && !G.net) { G.slowT = Math.max(G.slowT || 0, t); G.slowK = k; } };
  function shout(text, tone) { pop.textContent = text; pop.className = ''; void pop.offsetWidth; pop.className = 'on ' + tone; }
  function begin() {
    if (view) view.hidden = true;
    F = { ev: 0, kills: 0, chain: 0, at: 0, low: false }; who = G.stage ? G.stage.w : Math.floor(Math.random() * 6); saidAt = 0; turn = Math.floor(Math.random() * 2);
    bubble.classList.remove('on'); pop.className = ''; alarm.className = ''; clearInterval(timer); timer = setInterval(tick, 110); setTimeout(() => { if (G && F && !G.done && G.steps < 400) say('start', true); }, 2600);
  }
  function stop() { clearInterval(timer); timer = 0; F = null; bubble.classList.remove('on'); alarm.className = ''; pop.className = ''; }
  function tick() {
    if (!G || !F) { stop(); return; } if (G.paused) return;
    while (F.ev < G.ev.length) {
      const e = G.ev[F.ev++];
      if (e.type === 'tower') { if (!e.king) { slow(.55, .3); say(e.team ? 'hit' : 'own'); } }
      else if (e.type === 'guardian') { slow(.45, .45); if (e.team === 0) say('guard'); }
    }
    if (G.boss && G.bossWon && !F.boss) { F.boss = true; slow(1, .25); }
    const k = G.kills ? G.kills[0] : 0, t = performance.now();
    if (k > F.kills) { F.chain = t - F.at < 2600 ? F.chain + k - F.kills : k - F.kills; F.at = t; F.kills = k; if (F.chain >= 4) shout(F.chain >= 9 ? `Разгром! ×${F.chain}` : F.chain >= 6 ? `Сокрушительно! ×${F.chain}` : `Серия ×${F.chain}`, F.chain >= 9 ? 't3' : F.chain >= 6 ? 't2' : 't1'); }
    const mine = ratio(0), foe = ratio(1); alarm.className = !G.done && mine < .3 ? (mine < .15 ? 'on hard' : 'on') : '';
    if (!F.low && !G.boss && foe < .3 && foe > 0) { F.low = true; say('low'); }
    if (G.done) { alarm.className = ''; bubble.classList.remove('on'); }
  }
  const _start = start, _leave = leaveBattle;
  start = function () { const r = _start.apply(this, arguments); if (G) begin(); return r; };
  leaveBattle = function () { stop(); const r = _leave.apply(this, arguments); refresh(); return r; };

  /* ------------------------------------------------------------------ 5. sections open one by one */
  const NEED = { cards: '1-2', shop: '1-3', quests: '1-4', store: '1-5' }, ALL = 'cd-open-60';
  if (!get(ALL) && (S.battles >= 3 || S.wins > 0)) put(ALL, '1');                       // everyone who played before 6.0 keeps every section
  const openTab = id => !NEED[id] || get(ALL) === '1' || S.battles >= 10 || C.cleared(S, NEED[id]);
  let known = null;
  function locks() {
    const now = Object.keys(NEED).filter(openTab);
    for (const b of document.querySelectorAll('nav [data-t]')) { const ok = openTab(b.dataset.t); b.classList.toggle('nav-lock', !ok); b.title = ok ? '' : `Откроется после боя ${NEED[b.dataset.t].replace('-', '.')} в Походе`; if (known && ok && NEED[b.dataset.t] && !known.includes(b.dataset.t)) b.classList.add('nav-new'); }
    known = now; app.classList.toggle('newbie', !openTab('cards')); app.classList.toggle('early', !openTab('quests'));
  }
  document.addEventListener('click', e => {
    const t = e.target.closest && e.target.closest('[data-t],[data-go],#lobby-edit,#rsquad'); if (!t || t.closest('#camp-map')) return;
    const id = t.id === 'lobby-edit' || t.id === 'rsquad' ? 'cards' : t.dataset.t || t.dataset.go; if (!NEED[id]) return;
    if (openTab(id)) { const b = $(`nav [data-t="${id}"]`); if (b) b.classList.remove('nav-new'); return; }
    e.preventDefault(); e.stopImmediatePropagation(); toast(`Откроется после боя ${NEED[id].replace('-', '.')} в Походе`);
  }, true);

  /* ------------------------------------------------------------------ 6. what is new */
  const got = C.syncRunes(S); if (got.length) { save(); }
  function news() {
    if (get('cd-news-60')) return; if (S.battles < 1) { put('cd-news-60', '1'); return; }
    // Build 76: never over a battle, its loading screen or another window. It waits for the free home screen and counts as seen only then.
    const open = s => { const el = document.querySelector(s); return el && !el.hidden && el.getClientRects().length; };
    if (!document.querySelector('#battle').classList.contains('on') || ['#battle-load', '#game', '#res', '#camp-map', '#abyss', '#pvp', '#kingdom-hall', '#rune-reveal', '#meta-sheet'].some(open)) { setTimeout(news, 1500); return; }
    put('cd-news-60', '1');
    const el = document.createElement('div'); el.id = 'news-60'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Обновление 6.0');
    el.innerHTML = `<div class="nw-in"><small>Обновление 6.0</small><h2>Шесть новых рун и Врата Бездны</h2><div class="nw-row">${CAMP_RUNES.map(id => `<span class="${S.own.includes(id) ? 'on' : ''}">${art(id)}<b>${esc(CARDS[id].n)}</b></span>`).join('')}</div>
      <p>${got.length ? `Ты уже прошёл часть Похода, поэтому ${words(got.length, 'открыта', 'открыты', 'открыто')} сразу: ${got.map(id => `«${CARDS[id].n}»`).join(', ')}.` : 'Новые руны ждут в Походе.'} Во Вратах Бездны бои идут без конца, а после каждой победы ты выбираешь дар.</p><button type="button" class="big">Играть</button></div>`;
    document.body.appendChild(el); el.querySelector('button').addEventListener('click', () => el.remove());
  }
  const _ui = ui; ui = function () { const r = _ui.apply(this, arguments); refresh(); return r; };
  ui(); (window.CDEntrance ? CDEntrance.done : Promise.resolve()).then(() => setTimeout(news, window.CDEntrance ? 2800 : 700));   // 6.1: after the entrance, when the squad has arrived
  document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (reveal && !reveal.hidden) { reveal.hidden = true; } else if (view && !view.hidden) closeAbyss(); });
  return { openAbyss, closeAbyss, resultBlock, resultLabels, leftBattle, showRune, onResult, refresh, openTab, say, shout };
})();
