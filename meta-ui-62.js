'use strict';
/* Crystal Dominion 4.0 — screens for the meta systems: home dashboard, daily reward sheet, Задания, Магазин,
   Профиль, header chip, result rewards, cosmetics. Reads/writes S through CDMeta and the existing save()/ui().
   Loaded after game.js. */
window.CDMetaUI = (() => {
  if (typeof CDMeta === 'undefined' || typeof S === 'undefined') return { refresh() {}, resultBlock: () => '' };
  const M = CDMeta, $ = s => document.querySelector(s), esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const AV_POS = { guard: '0% 0%', archer: '25% 0%', colossus: '50% 0%', imp: '75% 0%', mage: '100% 0%', hounds: '0% 100%', swarm: '25% 100%', brute: '50% 100%' };
  const avatar = id => `<span class="av" style="--p:${AV_POS[String(id).replace('av-', '')] || '0% 0%'}" aria-hidden="true"></span>`;
  const shard = n => `<span class="sh">${n}</span>`;
  const persist = () => { save(); ui(); };          // game.js: save() + ui() → ui() calls refresh()
  const toast = text => { const t = $('#meta-toast'); if (!t) return; t.textContent = text; t.classList.remove('on'); void t.offsetWidth; t.classList.add('on'); };
  const tab = id => { const b = document.querySelector(`nav [data-t="${id}"]`); if (b) { b.click(); return; } document.querySelectorAll('nav button,.tab').forEach(x => x.classList.remove('on')); const t = document.getElementById(id); if (t) t.classList.add('on'); const main = $('main'); if (main) main.scrollTop = 0; };
  const timeLeft = (to) => { const ms = to - Date.now(), h = Math.max(0, Math.floor(ms / 36e5)), m = Math.max(0, Math.floor(ms % 36e5 / 6e4)); return h >= 24 ? `${Math.floor(h / 24)} д ${h % 24} ч` : `${h} ч ${m} мин`; };
  const tomorrow = () => { const d = new Date(); d.setHours(24, 0, 0, 0); return d.getTime(); };
  const nextMonday = () => { const d = new Date(); d.setHours(24, 0, 0, 0); while (d.getDay() !== 1) d.setDate(d.getDate() + 1); return d.getTime(); };
  const bar = (p, goal) => `<i class="qbar"><i style="width:${Math.round(Math.min(1, p / goal) * 100)}%"></i></i>`;

  /* ---------------- header chip + frame class */
  function header() {
    const pf = M.profile(S), chip = $('#pchip');
    if (chip) chip.innerHTML = `${avatar(pf.avatar)}<span class="pc-txt"><b>${esc(pf.name)}</b><small>Ур. ${pf.lvl} · ${esc(pf.title)}</small></span><i class="pc-xp"><i style="width:${Math.round(pf.xp / pf.need * 100)}%"></i></i>`;
    const co = $('#co'); if (co) { co.textContent = S.coin; co.setAttribute('aria-label', `Осколки: ${S.coin}. Открыть магазин`); }
    const app = $('#app'); if (app) { app.className = app.className.replace(/\bframe-[a-z]+\b/g, '').trim() + ' ' + S.meta.cosm.frame; }
    const qb = document.querySelector('nav [data-t="quests"]'); if (qb) qb.dataset.badge = M.claimable(S) + (M.dailyStatus(S).can ? 1 : 0) || '';
  }

  /* ---------------- home dashboard */
  function dailyCard() {
    const d = M.dailyStatus(S);
    const full = !d.can && d.idx === 0 && d.claimed > 0;          // a 7-day cycle was just completed
    const pips = M.DAILY.map((r, i) => `<li class="${i < d.idx || full ? 'got' : ''}${i === d.idx && !full ? (d.can ? ' now' : ' next') : ''}${r.cosmetic ? ' rare' : ''}"><small>${i + 1}</small><b>${r.cosmetic ? '★' : r.shards}</b></li>`).join('');
    const rw = d.reward;
    return `<article class="dash-card daily ${d.can ? 'ready' : ''}"><header><b>Ежедневная награда</b><small>${d.can ? `День ${d.cycleDay} из 7` : `Серия: ${S.meta.daily.streak} дн.`}</small></header>
      <ol class="pips">${pips}</ol>
      ${d.can ? `<button type="button" class="claim" data-daily>Забрать ${rw.shards ? '+' + rw.shards : ''}${rw.cosmetic ? ' · ' + esc(rw.label || 'награда') : ''}</button>` : `<p class="muted">Следующая награда через ${timeLeft(tomorrow())}: ${M.DAILY[S.meta.daily.claims % 7].cosmetic ? '★ ' + esc(M.DAILY[S.meta.daily.claims % 7].label) : '+' + M.DAILY[S.meta.daily.claims % 7].shards}</p>`}</article>`;
  }
  function questRows(list, kind, withClaim = true) {
    return list.map(x => `<li class="${x.claimed ? 'claimed' : x.p >= x.goal ? 'done' : ''}"><div><b>${esc(x.n)}</b>${bar(x.p, x.goal)}<small>${x.p} / ${x.goal}</small></div>
      ${x.claimed ? '<em class="ok">✓</em>' : x.p >= x.goal && withClaim ? `<button type="button" class="claim sm" data-quest="${x.id}">+${x.r}</button>` : `<em>${shard(x.r)}</em>`}</li>`).join('');
  }
  function trialCard() {
    const q = M.ensureQuests(S), t = M.trialOf(q.week);
    return `<article class="dash-card trial ${q.trialDone ? 'done' : ''}"><header><b>Испытание недели</b><small>${q.trialDone ? 'Пройдено ✓' : 'ещё ' + timeLeft(nextMonday())}</small></header>
      <p><b>${esc(t.n)}</b> — ${esc(t.d)}</p><p class="muted">Награда: ${shard(t.r)} и титул «${esc(M.COSM[t.cosmetic].n)}»</p></article>`;
  }
  function recentAch() {
    if (typeof ACHIEVEMENTS === 'undefined') return '';
    const done = ACHIEVEMENTS.filter(a => S.ach[a.id]), next = ACHIEVEMENTS.find(a => !S.ach[a.id]);
    const last = done.slice(-2).reverse();
    return `<article class="dash-card ach"><header><b>Достижения</b><small>${done.length} из ${ACHIEVEMENTS.length}</small></header>
      <ul class="mini">${last.map(a => `<li class="got">✓ ${esc(a.n)}</li>`).join('')}${next ? `<li>Следующее: <b>${esc(next.n)}</b> — ${esc(next.d)} ${shard(next.r)}</li>` : ''}</ul>
      <button type="button" class="link" data-go="quests">Все задания и достижения →</button></article>`;
  }
  function home() {
    const host = $('#home-dash'); if (!host) return;
    const q = M.ensureQuests(S);
    host.innerHTML = dailyCard() +
      `<article class="dash-card quests"><header><b>Задания дня</b><small>обновятся через ${timeLeft(tomorrow())}</small></header><ul class="qlist">${questRows(q.list, 'd')}</ul>
       <button type="button" class="link" data-go="quests">Недельные задания и мастерство →</button></article>` + trialCard() + recentAch();
  }

  /* ---------------- quests screen */
  function questsScreen() {
    const host = $('#quests-body'); if (!host) return;
    const q = M.ensureQuests(S);
    const mastery = M.UNIT_IDS.map(u => { const m = M.masteryOf(S, u); const next = m.next; return `<li>${avatar('av-' + u)}<div><b>${esc(M.RUNE_NAMES[u])}</b><small>Призывов: ${m.summons} · побед с ним: ${m.wins} из ${m.battles}</small>${next ? bar(m.summons - (M.MASTERY.steps[m.lvl - 1] || 0), next - (M.MASTERY.steps[m.lvl - 1] || 0)) : '<i class="qbar"><i style="width:100%"></i></i>'}</div><em class="mlvl" title="Уровень мастерства">${m.lvl}<small>/5</small></em></li>`; }).join('');
    host.innerHTML = `<section class="qsec"><h3>Ежедневные <small>обновятся через ${timeLeft(tomorrow())}</small></h3><ul class="qlist">${questRows(q.list, 'd')}</ul></section>
      <section class="qsec"><h3>Недельные <small>ещё ${timeLeft(nextMonday())}</small></h3><ul class="qlist">${questRows(q.wlist, 'w')}</ul></section>
      <section class="qsec">${trialCard()}</section>
      <section class="qsec"><h3>Мастерство бойцов <small>только оформление и осколки, сила не растёт</small></h3><ul class="mastery">${mastery}</ul>
      <p class="muted">Уровни мастерства: ${M.MASTERY.steps.join(' · ')} призывов. На 2-м уровне открывается аватар бойца.</p></section>`;
  }

  /* ---------------- store */
  function crystalArt(i) { return `<span class="pack-art n${i}" aria-hidden="true">${'<i></i>'.repeat(Math.min(6, i + 1))}</span>`; }
  function storeScreen() {
    const host = $('#store-body'); if (!host) return;
    const demo = M.STORE.mode !== 'live' || !M.STORE.apiBase;
    const packs = M.STORE.packs.map(p => `<article class="pack ${p.tag ? 'hot' : ''}">${p.tag ? `<span class="tag">${esc(p.tag)}</span>` : ''}${crystalArt(p.img)}
      <b class="pack-n">${esc(p.n)}</b><span class="pack-amt">${shard(p.shards.toLocaleString('ru'))}${p.bonus ? `<small>+${p.bonus}% выгоды</small>` : ''}</span><small class="pack-d">${esc(p.d)}</small>
      <button type="button" class="buy" data-pack="${p.id}">${demo ? 'Демо-покупка' : 'Купить'}</button></article>`).join('');
    const owned = new Set(S.meta.cosm.owned), cos = M.COSMETICS;
    const item = c => { const have = owned.has(c.id), on = S.meta.cosm[c.kind] === c.id;
      const action = on ? '<em class="ok">Выбрано</em>' : have ? `<button type="button" class="sm" data-equip="${c.id}">Выбрать</button>` : Number.isFinite(c.price) && c.price > 0 ? `<button type="button" class="sm buy" data-cosm="${c.id}" ${S.coin < c.price ? 'disabled' : ''}>${shard(c.price)}</button>` : `<small class="muted">🔒 награда</small>`;
      const prev = c.kind === 'frame' ? `<span class="frame-prev ${c.id}"><span class="mc-art"></span></span>` : c.kind === 'avatar' ? avatar(c.id) : '<span class="title-prev">❖</span>';
      return `<li class="${have ? 'have' : ''} ${on ? 'on' : ''}">${prev}<div><b>${esc(c.n)}</b>${c.d && c.kind !== 'avatar' ? `<small>${esc(c.d)}</small>` : ''}</div>${action}</li>`; };
    host.innerHTML = `${demo ? `<div class="demo-banner"><b>ДЕМО-РЕЖИМ</b> Оплата пока не подключена. Покупка проходит весь путь, но осколки не начисляются — это тестовая транзакция. Реальные покупки включатся только после подключения платёжного провайдера и сервера проверки оплаты.</div>` : ''}
      <h3 class="store-h">Осколки</h3><div class="packs">${packs}</div>
      <p class="muted">Осколки можно заработать и без покупок: бои, задания, испытания, ежедневные награды, достижения и мастерство. Магазин не продаёт силу напрямую: бот подстраивает свой уровень под уровень твоего отряда.</p>
      <h3 class="store-h">Оформление <small>только внешний вид</small></h3>
      <h4>Рамки карт</h4><ul class="cosm">${cos.filter(c => c.kind === 'frame').map(item).join('')}</ul>
      <h4>Титулы</h4><ul class="cosm">${cos.filter(c => c.kind === 'title').map(item).join('')}</ul>
      <h4>Аватары</h4><ul class="cosm av-grid">${cos.filter(c => c.kind === 'avatar').map(item).join('')}</ul>`;
  }
  function purchaseSheet(packId) {
    const p = M.STORE.packs.find(x => x.id === packId); if (!p) return;
    const demo = M.STORE.mode !== 'live' || !M.STORE.apiBase;
    sheet(`<h2>${esc(p.n)}</h2>${crystalArt(p.img)}<p class="big-amt">${shard(p.shards.toLocaleString('ru'))}</p>
      <p class="muted">${demo ? 'Тестовая транзакция: оплата не списывается и осколки не начисляются.' : 'Оплата откроется на странице платёжного провайдера.'}</p>
      <button type="button" class="claim" data-confirm-pack="${p.id}">${demo ? 'Провести демо-транзакцию' : 'Перейти к оплате'}</button><button type="button" class="plain" data-close>Отмена</button>`);
  }

  /* ---------------- profile */
  function profileScreen() {
    const host = $('#profile-card'); if (!host) return;
    const pf = M.profile(S), fmt = s => s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '—';
    const stats = [['Боёв', pf.battles], ['Побед', pf.wins], ['Поражений', pf.losses], ['Ничьих', pf.draws], ['Процент побед', pf.battles ? pf.rate + '%' : '—'], ['Любимый боец', pf.favorite],
      ['Лучшая серия', pf.bestStreak], ['Кубки', `${pf.trophies} (рекорд ${pf.bestTrophies})`], ['Обелисков разрушено', pf.obelisks], ['Ядер разрушено', pf.coreKills], ['Хранителей', pf.guardians], ['Быстрая победа', fmt(pf.fastestWin)],
      ['Разных отрядов-победителей', pf.squads], ['Серия входов (рекорд)', pf.loginBest]];
    const done = typeof ACHIEVEMENTS !== 'undefined' ? ACHIEVEMENTS.filter(a => S.ach[a.id]).length : 0;
    host.innerHTML = `<div class="pcard">${avatar(pf.avatar)}<div><input id="pname-input" maxlength="18" value="${esc(pf.name)}" aria-label="Имя игрока"><small>${esc(pf.title)}</small>
      <div class="plvl"><b>Уровень ${pf.lvl}</b>${bar(pf.xp, pf.need)}<small>${pf.xp} / ${pf.need} опыта</small></div></div></div>
      <dl class="pstats">${stats.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}<div><dt>Достижения</dt><dd>${done}${typeof ACHIEVEMENTS !== 'undefined' ? ' / ' + ACHIEVEMENTS.length : ''}</dd></div></dl>
      <p class="muted">Вся статистика — по твоим боям на этом устройстве. Рейтинг среди игроков и таблицы лидеров появятся с онлайн-сервером, поддельных данных здесь нет.</p>
      <details class="ledger"><summary>Журнал осколков <small>баланс ${S.coin}</small></summary><ul>${[...S.meta.ledger].reverse().slice(0, 40).map(e => `<li class="${e.amt > 0 ? 'in' : e.amt < 0 ? 'out' : 'zero'}${e.demo ? ' demo' : ''}"><span>${new Date(e.ts).toLocaleString('ru', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span><b>${esc(e.note || e.src)}</b><em>${e.amt > 0 ? '+' : ''}${e.amt}</em></li>`).join('') || '<li class="zero"><b>Пока пусто</b></li>'}</ul></details>`;
  }

  /* ---------------- result screen block */
  function resultBlock(meta, got) {
    const lv = M.xpInfo(S), up = meta.levelUps.length;
    return `<div class="res-meta">
      <div class="res-shards"><b>${shard('+' + meta.shards)}</b><ul>${meta.lines.map(([n, v]) => `<li><span>${esc(n)}</span><em>+${v}</em></li>`).join('')}
        ${meta.mastery.map(x => `<li><span>Мастерство «${esc(x.n)}» ${x.lvl}</span><em>+${x.shards}</em></li>`).join('')}${meta.trial ? `<li><span>${esc(meta.trial.n)}</span><em>+${meta.trial.shards}</em></li>` : ''}${up ? `<li><span>Новый уровень</span><em>+${M.ECONOMY.levelUp * up}</em></li>` : ''}</ul></div>
      <div class="res-xp"><span>${up ? `Уровень ${lv.lvl}!` : `Уровень ${lv.lvl}`}</span>${bar(lv.xp, lv.need)}<small>+${meta.xp} опыта</small></div>
      ${meta.quests.length ? `<ul class="res-quests">${meta.quests.slice(0, 4).map(q => `<li class="${q.done ? 'done' : ''}"><span>${esc(q.n)}</span>${bar(q.p, q.goal)}<em>${q.done ? 'Готово! Забери награду' : q.p + '/' + q.goal}</em></li>`).join('')}</ul>` : ''}
    </div>`;
  }

  /* ---------------- sheet (modal) */
  function sheet(html) {
    let el = $('#meta-sheet');
    if (!el) { el = document.createElement('div'); el.id = 'meta-sheet'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); document.body.appendChild(el); }
    el.innerHTML = `<div class="sheet-card">${html}</div>`; el.hidden = false;
    const b = el.querySelector('button'); if (b) b.focus();
  }
  const closeSheet = () => { const el = $('#meta-sheet'); if (el) el.hidden = true; };
  function dailySheet() {
    const d = M.dailyStatus(S); if (!d.can) return;
    sheet(`<h2>Награда за вход</h2><p class="muted">День ${d.cycleDay} из 7 · пропуск дня не сбрасывает награды</p>${dailyCard()}<button type="button" class="plain" data-close>Позже</button>`);
  }

  /* ---------------- actions */
  function afterGrant(msg) { const got = typeof grantAchievements === 'function' ? grantAchievements() : []; persist(); toast(msg + got.map(a => ` · «${a.n}» +${a.r}`).join('')); }
  document.addEventListener('click', e => {
    const t = e.target.closest('button,[data-go],[data-t]'); if (!t) return;
    if (t.matches('[data-daily]')) { const got = M.claimDaily(S); closeSheet(); if (got) { afterGrant(`День ${got.day}: +${got.shards}${got.cosmetic ? ' · ' + M.COSM[got.cosmetic].n : ''}`); if (typeof ArenaAudio !== 'undefined' && ArenaAudio.ui) ArenaAudio.ui('upgrade'); } return; }
    if (t.matches('[data-quest]')) { const v = M.claimQuest(S, t.dataset.quest); if (v) afterGrant(`Задание выполнено: +${v}`); return; }
    if (t.matches('[data-go]')) { tab(t.dataset.go); return; }
    if (t.matches('[data-t]') && !t.closest('nav')) { tab(t.dataset.t); return; }
    if (t.matches('[data-pack]')) { purchaseSheet(t.dataset.pack); return; }
    if (t.matches('[data-confirm-pack]')) {
      const id = t.dataset.confirmPack;
      if (M.STORE.mode === 'live' && M.STORE.apiBase) { M.livePurchase(id).catch(err => toast(err.message)); return; }
      const tx = M.demoPurchase(S, id); persist();
      sheet(`<h2>Демо-транзакция</h2><p class="muted">Номер: ${esc(tx.id)}</p><p>Покупка прошла по всем шагам, но это тест: осколки не начислены, деньги не списаны. Запись есть в журнале осколков.</p><button type="button" class="claim" data-close>Понятно</button>`);
      return;
    }
    if (t.matches('[data-cosm]')) { const c = M.COSM[t.dataset.cosm]; if (M.buyCosmetic(S, c.id)) { M.equip(S, c.id); persist(); toast(`Куплено: ${c.n}`); } else toast('Не хватает осколков'); return; }
    if (t.matches('[data-equip]')) { if (M.equip(S, t.dataset.equip)) { persist(); toast('Оформление выбрано'); } return; }
    if (t.matches('[data-close]')) { closeSheet(); return; }
  });
  document.addEventListener('change', e => { if (e.target.id === 'pname-input') { const v = e.target.value.trim().slice(0, 18); if (v) { S.meta.name = v; persist(); } } });

  function refresh() { try { header(); home(); questsScreen(); storeScreen(); profileScreen(); } catch (err) { console.warn('Meta UI:', err); } }
  // live purchase return (only in live mode): ?order=<id>
  try { const o = new URLSearchParams(location.search).get('order'); if (o) M.redeemOrder(S, o).then(v => { if (v) { persist(); toast(`Покупка подтверждена: +${v}`); } }); } catch (_) {}
  document.body.classList.add('cd40');   // the result screen shows the itemised reward block instead of the old shard counter
  M.ensureQuests(S); save(); refresh();
  setTimeout(() => { if (!$('#game') || $('#game').hidden) dailySheet(); }, 900);
  return { refresh, resultBlock, dailySheet };
})();
