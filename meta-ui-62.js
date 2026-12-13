'use strict';
/* Crystal Dominion 4.1 (build 63) — screens for the economy: header (cubes + shards), home (daily reward, Path of 50 days,
   nearest event), Events, Quests, Store (shard packs, offers, premium cosmetics, chest with odds), Profile + wallet journal,
   result rewards. Reads/writes S through CDMeta and the existing save()/ui(). Loaded after game.js. */
window.CDMetaUI = (() => {
  if (typeof CDMeta === 'undefined' || typeof S === 'undefined') return { refresh() {}, resultBlock: () => '' };
  const M = CDMeta, $ = s => document.querySelector(s);
  const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const AV_POS = { guard: '0% 0%', archer: '25% 0%', colossus: '50% 0%', imp: '75% 0%', mage: '100% 0%', hounds: '0% 100%', swarm: '25% 100%', brute: '50% 100%' };
  const avatar = (id, pf = '') => `<span class="av ${pf}" style="--p:${AV_POS[String(id).replace('av-', '')] || '0% 0%'}" aria-hidden="true"></span>`;
  const ic = (n, c) => window.CDIcons ? CDIcons.svg(n, c) : '';
  const cubeN = n => `<span class="cu-n"><i class="cube-ic" aria-hidden="true"></i>${typeof n === 'number' ? n.toLocaleString('ru') : n}</span>`;
  const shardN = n => `<span class="sh-n"><i class="shard-ic" aria-hidden="true"></i>${typeof n === 'number' ? n.toLocaleString('ru') : n}</span>`;
  const bar = (p, goal) => `<i class="qbar"><i style="width:${Math.round(Math.min(1, goal ? p / goal : 0) * 100)}%"></i></i>`;
  const persist = () => { save(); ui(); };
  const toast = text => { const t = $('#meta-toast'); if (!t) return; t.textContent = text; t.classList.remove('on'); void t.offsetWidth; t.classList.add('on'); };
  const dur = ms => { ms = Math.max(0, ms); const d = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5), m = Math.floor(ms % 36e5 / 6e4); return d ? `${d} д ${h} ч` : h ? `${h} ч ${m} мин` : `${Math.max(1, m)} мин`; };
  const dateRu = t => new Date(t).toLocaleDateString('ru', { day: 'numeric', month: 'long' });
  const tomorrow = () => { const d = new Date(); d.setHours(24, 0, 0, 0); return d.getTime(); };
  const nextMonday = () => { const d = new Date(); d.setHours(24, 0, 0, 0); while (d.getDay() !== 1) d.setDate(d.getDate() + 1); return d.getTime(); };
  const rewardText = r => [r.cubes ? cubeN(r.cubes) : '', r.shards ? shardN(r.shards) : '', ...[].concat(r.cosmetic || []).map(id => `<span class="rw-cos">${esc(M.KIND_NAMES[M.COSM[id].kind])} «${esc(M.COSM[id].n)}»</span>`)].filter(Boolean).join(' ');
  function tab(id) {
    const b = document.querySelector(`nav [data-t="${id}"]`); if (b) { b.click(); return; }
    document.querySelectorAll('nav button,.tab').forEach(x => x.classList.remove('on'));
    const t = document.getElementById(id); if (t) t.classList.add('on');
    if (id === 'events') { const q = document.querySelector('nav [data-t="quests"]'); if (q) q.classList.add('on'); }
    document.querySelectorAll('nav button').forEach(x => x.toggleAttribute('aria-current', x.classList.contains('on')));
    const main = $('main'); if (main) main.scrollTop = 0;
  }
  let storeTab = 'shards', ledgerCur = 'all', pending = null;

  /* ---------------- skins: portrait filters generated from the catalog */
  (() => {
    const css = M.COSMETICS.filter(c => c.kind === 'skin').map(c => `[data-skin="${c.id}"] .mc-art,.skin-prev[data-skin="${c.id}"]{filter:${c.css}}`).join('\n');
    const st = document.createElement('style'); st.id = 'cd-skins'; st.textContent = css; document.head.appendChild(st);
  })();

  /* ---------------- header */
  function header() {
    const pf = M.profile(S), chip = $('#pchip');
    if (chip) chip.innerHTML = `${avatar(pf.avatar, pf.pframe)}<span class="pc-txt"><b>${esc(pf.name)}</b><small>Ур. ${pf.lvl} · ${esc(pf.title)}</small></span><i class="pc-xp"><i style="width:${Math.round(pf.xp / pf.need * 100)}%"></i></i>`;
    const co = $('#co'); if (co) { co.innerHTML = `<i class="shard-ic" aria-hidden="true"></i><span>${S.coin.toLocaleString('ru')}</span><b aria-hidden="true">${ic('plus')}</b>`; co.setAttribute('aria-label', `Осколки: ${S.coin}. Открыть магазин`); }
    const cu = $('#cu'); if (cu) { cu.innerHTML = `<i class="cube-ic" aria-hidden="true"></i><span>${S.cubes.toLocaleString('ru')}</span>`; cu.setAttribute('aria-label', `Кубы: ${S.cubes}. Открыть Кузницу`); }
    const tr = $('#tr'); if (tr && typeof leagueOf === 'function') tr.innerHTML = `<span>${S.tr} · ${esc(leagueOf(S.tr).n)}</span>`;
    const app = $('#app'); if (app) app.className = app.className.replace(/\bframe-[a-z]+\b/g, '').trim() + ' ' + S.meta.cosm.frame;
    const evc = M.events(S).reduce((n, e) => n + e.claimable, 0) + M.pathClaimable(S).length;
    const qb = document.querySelector('nav [data-t="quests"]'); if (qb) qb.dataset.badge = (M.claimable(S) + evc) || '';
  }

  /* ---------------- home */
  function dailyPanel(inSheet) {
    const d = M.dailyStatus(S);
    const tiles = M.DAILY.map((r, i) => { const got = i < d.idx || d.full, now = i === d.idx && !d.full;
      return `<li class="${got ? 'got' : ''}${now ? (d.can ? ' now' : ' next') : ''}${r.cosmetic ? ' rare' : ''}"><small>${i + 1}</small>${r.cosmetic ? '<i class="star-ic" aria-hidden="true"></i>' : '<i class="cube-ic" aria-hidden="true"></i>'}<b>${r.cosmetic ? '' : r.cubes}</b></li>`; }).join('');
    const nxt = M.DAILY[S.meta.daily.claims % 7];
    return `<article class="gpanel daily-panel ${d.can ? 'ready' : ''}"><header><b>Ежедневная награда</b><span class="pill">Серия: ${S.meta.daily.streak} дн.</span></header>
      <ol class="dtiles" aria-label="Награды недели">${tiles}</ol>
      ${d.can ? `<button type="button" class="claim" data-daily>Забрать: ${d.reward.cubes} кубов${d.reward.cosmetic ? ' и ' + esc(d.reward.label) : ''}</button>`
        : inSheet ? '' : `<p class="muted">Следующая через ${dur(tomorrow() - Date.now())}: ${nxt.cosmetic ? esc(nxt.label) : nxt.cubes + ' кубов'}. Пропуск дня не сбрасывает награды.</p>`}</article>`;
  }
  function nearestEvent() {
    const list = M.events(S);
    return list.find(e => e.claimable) || list.find(e => e.state === 'active' && !e.complete) || list.filter(e => e.state === 'upcoming').sort((a, b) => a.start - b.start)[0] || null;
  }
  function eventState(e) {
    const t = Date.now();
    return e.state === 'active' ? `идёт · ещё ${dur(e.end - t)}` : e.state === 'ended' ? `завершено · награды ещё ${dur(e.end + 3 * 864e5 - t)}` : `через ${dur(e.start - t)} · ${dateRu(e.start)}`;
  }
  function home() {
    const host = $('#home-dash'); if (!host) return;
    const p = S.meta.path, next = M.pathNext(S), claim = M.pathClaimable(S).length, e = nearestEvent();
    const prev = [...M.PATH].reverse().find(m => p.days >= m.day), from = prev ? prev.day : 0;
    host.innerHTML = dailyPanel() + `<div class="home-row">
      <button type="button" class="gpanel mini path-mini ${claim ? 'ready' : ''}" data-go="events"><span class="mini-h">Путь Хранителя</span>
        <b class="big-n">${Math.min(p.days, 50)}<small>/50 дн.</small></b>${bar(Math.min(p.days, 50), 50)}
        <small>${claim ? 'Награда ждёт!' : next ? `${next.day} дн.: ${next.r.shards ? 'осколки' : next.r.cosmetic ? 'оформление' : next.r.cubes + ' кубов'}` : 'Путь пройден'}</small></button>
      ${e ? `<button type="button" class="gpanel mini ev-mini theme-${e.def.theme || 'tourney'} ${e.claimable ? 'ready' : ''}" data-go="events"><span class="mini-h">${e.state === 'upcoming' ? 'Скоро событие' : 'Событие'}</span>
        <b class="ev-n">${esc(e.def.n)}</b><small>${e.claimable ? 'Награда ждёт!' : eventState(e)}</small>${e.state !== 'upcoming' ? bar(e.goals.filter(g => g.claimed).length, e.goals.length) : ''}</button>` : ''}
    </div>`;
  }

  /* ---------------- quests */
  const seg = on => `<div class="seg icon-seg" role="tablist"><button type="button" role="tab" aria-selected="${on === 'quests'}" class="${on === 'quests' ? 'on' : ''}" data-go="quests">${ic('quests')}<span>Задания</span></button><button type="button" role="tab" aria-selected="${on === 'events'}" class="${on === 'events' ? 'on' : ''}" data-go="events">${ic('events')}<span>События${M.events(S).some(e => e.claimable) || M.pathClaimable(S).length ? ' <i class="dot"></i>' : ''}</span></button></div>`;
  function questRows(list) {
    return list.map(x => `<li class="${x.claimed ? 'claimed' : x.p >= x.goal ? 'done' : ''}"><div><b>${esc(x.n)}</b>${bar(x.p, x.goal)}<small>${x.p} / ${x.goal}</small></div>
      ${x.claimed ? '<em class="ok">✓</em>' : x.p >= x.goal ? `<button type="button" class="claim sm" data-quest="${x.id}">+${x.r}</button>` : `<em>${cubeN(x.r)}</em>`}</li>`).join('');
  }
  function trialCard() {
    const q = M.ensureQuests(S), t = M.trialOf(q.week);
    return `<article class="gpanel trial ${q.trialDone ? 'done' : ''}"><header><b>Испытание недели</b><span class="pill">${q.trialDone ? 'Пройдено ✓' : 'ещё ' + dur(nextMonday() - Date.now())}</span></header>
      <p><b>${esc(t.n)}</b> — ${esc(t.d)}</p><p class="muted">Награда: ${cubeN(t.r)} и титул «${esc(M.COSM[t.cosmetic].n)}»</p></article>`;
  }
  function questsScreen() {
    const host = $('#quests-body'); if (!host) return;
    const q = M.ensureQuests(S);
    const mastery = M.UNIT_IDS.map(u => { const m = M.masteryOf(S, u);
      return `<li>${avatar('av-' + u)}<div><b>${esc(M.RUNE_NAMES[u])}</b><small>Призывов: ${m.summons} · побед: ${m.wins} из ${m.battles}</small>${m.next ? bar(m.summons - m.prev, m.next - m.prev) : bar(1, 1)}</div><em class="mlvl">${m.lvl}<small>/5</small></em></li>`; }).join('');
    host.innerHTML = seg('quests') + `<section class="qsec"><h3>Ежедневные <small>обновятся через ${dur(tomorrow() - Date.now())}</small></h3><ul class="qlist">${questRows(q.list)}</ul></section>
      <section class="qsec"><h3>Еженедельные испытания <small>ещё ${dur(nextMonday() - Date.now())}</small></h3><ul class="qlist">${questRows(q.wlist)}</ul></section>
      <section class="qsec">${trialCard()}</section>
      <section class="qsec"><h3>Мастерство бойцов <small>кубы и аватары, сила не растёт</small></h3><ul class="mastery">${mastery}</ul>
      <p class="muted">Уровни мастерства: ${M.MASTERY.steps.join(' · ')} призывов. Награды: ${M.MASTERY.reward.join(' · ')} кубов, на 2-м уровне — аватар.</p></section>`;
  }

  /* ---------------- events */
  function pathCard() {
    const p = S.meta.path, days = p.days, miles = new Map(M.PATH.map(m => [m.day, m]));
    const cells = Array.from({ length: 50 }, (_, i) => { const d = i + 1, m = miles.get(d);
      return `<i class="${d <= days ? 'on' : ''}${m ? ' mile' + (m.grand ? ' grand' : '') : ''}${m && p.claimed.includes(d) ? ' got' : ''}" title="День ${d}">${m ? d : ''}</i>`; }).join('');
    const rows = M.PATH.map(m => { const got = p.claimed.includes(m.day), can = days >= m.day && !got;
      return `<li class="${got ? 'claimed' : can ? 'done' : ''}${m.grand ? ' grand' : ''}"><span class="pday">${m.day}</span><div><b>${m.grand ? 'Великая награда 50-го дня' : `${m.day} дней в игре`}</b><small>${rewardText(m.r)}</small></div>
        ${got ? '<em class="ok">✓</em>' : can ? `<button type="button" class="claim sm" data-path="${m.day}">Забрать</button>` : `<em class="muted">ещё ${m.day - days} дн.</em>`}</li>`; }).join('');
    return `<article class="gpanel path-card"><header><b>Путь Хранителя · 50 дней</b><span class="pill">${days >= 50 ? 'Пройден' : 'Долгое событие'}</span></header>
      <p class="muted">Каждый день, в который ты заходишь в игру, засчитывается один раз. Дни не обязаны идти подряд.</p>
      <div class="path-head"><b class="big-n">${days}<small> ${days === 1 ? 'день' : days > 1 && days < 5 ? 'дня' : 'дней'}</small></b>${bar(Math.min(days, 50), 50)}</div>
      <div class="path-track" aria-hidden="true">${cells}</div><ul class="qlist path-list">${rows}</ul></article>`;
  }
  function adCard() {
    const a = M.adStatus(S);
    const why = { nosdk: 'Рекламная сеть пока не подключена. Кнопка заработает после подключения рекламного SDK — награда начисляется только после полного просмотра.', loading: 'Ролик загружается…', limit: 'На сегодня просмотры закончились. Новые — завтра.', cooldown: `Следующий просмотр через ${dur(a.nextAt - Date.now())}.` }[a.reason] || '';
    return `<article class="gpanel ad-card"><header><b>Награда за просмотр</b><span class="pill">Сегодня ${a.count} из ${a.limit}</span></header>
      <p>Добровольно: ${cubeN(M.ADS.cubes)} за ролик. На 3-м просмотре дня ещё ${shardN(M.ADS.shards)} (не больше ${M.ADS.monthShardCap} осколков в месяц).</p>
      ${why ? `<p class="muted">${why}</p>` : ''}<button type="button" class="claim ${a.can ? '' : 'off'}" data-ad="menu" ${a.can ? '' : 'disabled'}>Смотреть ролик</button></article>`;
  }
  function eventCard(e) {
    const t = Date.now(), mode = e.def.mode && e.state === 'active';
    const goals = e.goals.map(g => `<li class="${g.claimed ? 'claimed' : g.done ? 'done' : ''}"><div><b>${esc(g.n)}</b>${bar(g.p, g.goal)}<small>${g.p} / ${g.goal} · ${rewardText(g.r)}</small></div>
      ${g.claimed ? '<em class="ok">✓</em>' : g.done && e.state !== 'upcoming' ? `<button type="button" class="claim sm" data-ev="${esc(e.key)}" data-goal="${g.id}">Забрать</button>` : ''}</li>`).join('');
    return `<article class="gpanel event-card theme-${e.def.theme || 'tourney'} st-${e.state}"><header><b>${esc(e.def.n)}</b><span class="pill">${e.state === 'active' ? 'Идёт' : e.state === 'ended' ? 'Завершено' : 'Скоро'}</span></header>
      <p class="muted">${esc(e.def.d)}</p><p class="ev-time"><i class="clock-ic" aria-hidden="true"></i>${eventState(e)}${e.state === 'upcoming' ? '' : ` · до ${dateRu(e.end - 1)}`}</p>
      ${e.state === 'upcoming' ? `<p class="muted">Условия: ${e.goals.map(g => esc(g.n)).join('; ')}. Участие — любые бои в дни события.</p>` : `<ul class="qlist">${goals}</ul>`}
      ${e.complete ? '<p class="ok-line">Все награды события получены</p>' : ''}
      ${mode ? `<button type="button" class="claim alt" data-mode="${e.def.mode}">Бой в режиме «${esc(e.def.modeName)}»</button>` : ''}</article>`;
  }
  function historyCard() {
    const src = new Set(['event', 'path', 'ad', 'trial']);
    const rows = [...S.meta.ledger].reverse().filter(x => src.has(x.src) || (x.src === 'achievement' && x.cur === 'shard')).slice(0, 25);
    return `<details class="gpanel ledger"><summary>История наград событий <small>${rows.length}</small></summary><ul>${rows.map(ledgerRow).join('') || '<li class="zero"><b>Пока пусто</b></li>'}</ul></details>`;
  }
  function eventsScreen() {
    const host = $('#events-body'); if (!host) return;
    const list = M.events(S);
    host.innerHTML = seg('events') + pathCard() + list.filter(e => e.state !== 'upcoming').map(eventCard).join('') + adCard() +
      `<h3 class="sub-h">Скоро</h3>` + list.filter(e => e.state === 'upcoming').map(eventCard).join('') +
      `<button type="button" class="gpanel link-card" data-go="quests"><b>Еженедельные испытания</b><small>Обновляются каждый понедельник · награды кубами</small><span>›</span></button>` + historyCard();
  }

  /* ---------------- store */
  function packArt(i, gold) { return `<span class="pack-art t${Math.min(5, i)}${gold ? ' gold' : ''}" aria-hidden="true">${'<i></i>'.repeat(Math.min(6, i + 1))}</span>`; }
  const priceLabel = tier => M.STORE.basePrice ? `${(M.STORE.basePrice * tier).toLocaleString('ru')}` : `${tier}× базовой цены`;
  function itemPreview(c) {
    if (c.kind === 'frame') return `<span class="frame-prev ${c.id}"><span class="mc-art"></span></span>`;
    if (c.kind === 'pframe') return avatar(S.meta.cosm.avatar, c.id);
    if (c.kind === 'avatar') return avatar(c.id);
    if (c.kind === 'skin') return `<span class="skin-prev" data-skin="${c.id}" style="--p:${AV_POS[c.unit]}"></span>`;
    if (c.kind === 'summon') return `<span class="fx-prev sum" style="--c:${c.color}"></span>`;
    if (c.kind === 'victory') return `<span class="fx-prev vic ${c.id}"></span>`;
    return `<span class="title-prev">${ic('crown')}</span>`;
  }
  function cosmRow(c) {
    const have = M.owns(S, c.id), on = M.equipped(S, c.id), multi = c.kind === 'skin' || c.kind === 'summon' || c.kind === 'victory';
    const act = on ? (multi ? `<button type="button" class="sm on" data-equip="${c.id}">Снять</button>` : '<em class="ok">Выбрано</em>')
      : have ? `<button type="button" class="sm" data-equip="${c.id}">Выбрать</button>`
      : Number.isFinite(c.price) && c.price > 0 ? `<button type="button" class="sm buy" data-cosm="${c.id}">${shardN(c.price)}</button>` : `<small class="muted lock-note">${ic('lock')}награда</small>`;
    return `<li class="${have ? 'have' : ''} ${on ? 'on' : ''}">${itemPreview(c)}<div><b>${esc(c.n)}</b><small>${c.rar ? `<span class="rar ${c.rar}">${M.RARITY[c.rar]}</span> ` : ''}${esc([c.unit ? M.RUNE_NAMES[c.unit] : '', c.d || ''].filter(Boolean).join(' · '))}</small></div>${act}</li>`;
  }
  function storeScreen() {
    const host = $('#store-body'); if (!host) return;
    const live = M.liveStore(), demoTag = live ? '' : '<span class="demo-tag">ДЕМО</span>';
    const tabs = [['shards', 'Осколки', 'crystal'], ['offers', 'Наборы', 'gift'], ['premium', 'Облики', 'sparkle'], ['chest', 'Сундук', 'chest']];
    let body = '';
    if (storeTab === 'shards') {
      body = `${live ? '' : `<div class="demo-banner"><b>ДЕМО-РЕЖИМ</b> Оплата пока не подключена. Покупка проходит все шаги, но это тестовая транзакция: осколки не начисляются и деньги не списываются. Настоящие покупки включатся после подключения платёжного сервиса и сервера проверки.</div>`}
        <div class="packs">${M.STORE.packs.map((p, i) => `<article class="pack ${p.tag ? 'hot' : ''}">${p.tag ? `<span class="tag">${esc(p.tag)}</span>` : ''}<small class="pack-k">${esc(p.n)}</small>${packArt(i + 1, i === 4)}
          <b class="pack-n">${esc(p.title)}</b><span class="pack-amt">${shardN(p.shards)}</span><small class="pack-bonus">${M.packBonus(p) > 0 ? `+${M.packBonus(p)}% к базовому` : 'базовый курс'}</small>
          <small class="pack-price">Цена: ${priceLabel(p.tier)}</small><button type="button" class="buy" data-money="${p.id}">${live ? 'Купить' : 'Демо-покупка'}</button></article>`).join('')}</div>
        <p class="muted">Осколки — премиальная валюта для оформления. Улучшение рун идёт за кубы, которые дают за игру. Бесплатно осколки бывают только за редкие достижения, Путь Хранителя, праздничные события и ограниченный просмотр рекламы.</p>`;
    } else if (storeTab === 'offers') {
      const mo = M.STORE.moneyOffers.filter(o => o.once ? !S.meta.offers.starter : o.returning ? M.returnOfferActive(S) : true);
      body = `<h3 class="sub-h">Наборы за деньги ${demoTag}</h3>${mo.length ? mo.map(o => `<article class="gpanel offer"><header><b>${esc(o.n)}</b><span class="pill">${o.returning ? 'ещё ' + dur(S.meta.offers.returnUntil - Date.now()) : esc(o.d)}</span></header>
          <p>${rewardText({ shards: o.shards, cubes: o.cubes, cosmetic: o.cosmetic })}</p><small class="pack-price">Цена: ${priceLabel(o.tier)}</small>
          <button type="button" class="buy" data-money="${o.id}">${live ? 'Купить' : 'Демо-покупка'}</button></article>`).join('') : '<p class="muted">Сейчас нет наборов за деньги. Набор возвращения появляется на 3 дня, если вернуться после перерыва от 14 дней.</p>'}
        <h3 class="sub-h">За осколки</h3><ul class="cosm offers">${M.STORE.shardOffers.map(o => { const st = M.offerState(S, o);
          const why = st.reason === 'owned' ? 'Уже есть' : st.reason === 'season' ? 'Только во время праздника' : st.reason === 'weekly' ? 'Лимит недели исчерпан' : '';
          return `<li class="${st.can ? '' : 'have'}">${o.items ? itemPreview(M.COSM[o.items[0]]) : '<span class="title-prev cube-big"><i class="cube-ic"></i></span>'}<div><b>${esc(o.n)}</b><small>${esc(o.d)}${o.weekly ? ` · ${st.left != null ? 'осталось ' + st.left : 0} из ${o.weekly} на неделе` : ''}</small></div>
            ${st.can ? `<button type="button" class="sm buy" data-offer="${o.id}">${shardN(o.price)}</button>` : `<small class="muted">${why}</small>`}</li>`; }).join('')}</ul>
        <p class="muted">Наборы кубов ограничены неделей и не заменяют игру: уровни рун 6–10 всё равно открываются только с уровнем игрока.</p>`;
    } else if (storeTab === 'premium') {
      const groups = [['skin', 'Облики бойцов', 'Меняют цвет модели в бою и портрет. Только внешний вид.'], ['summon', 'Эффекты призыва', 'Цвет круга призыва твоих бойцов'], ['victory', 'Эффекты победы', 'Показываются на экране победы'], ['frame', 'Рамки карт', ''], ['pframe', 'Рамки портрета', ''], ['title', 'Титулы', ''], ['avatar', 'Аватары', 'Открываются мастерством и наградами']];
      body = groups.map(([k, h, d]) => `<h3 class="sub-h">${h}</h3>${d ? `<p class="muted">${d}</p>` : ''}<ul class="cosm">${M.COSMETICS.filter(c => c.kind === k).map(cosmRow).join('')}</ul>`).join('');
    } else {
      const odds = M.chestOdds(), ch = S.meta.chest;
      body = `<article class="gpanel chest-card"><span class="chest-art" aria-hidden="true"></span><b>${esc(M.CHEST.n)}</b><p>Один предмет оформления. Шансы известны заранее. Повтор превращается в ${cubeN(M.CHEST.dupCubes)}.</p>
        <table class="odds"><tbody>${odds.map(o => `<tr><td><span class="rar ${o.rar}">${o.name}</span></td><td>${o.pct}%</td><td><small>${o.items.map(esc).join(', ')}</small></td></tr>`).join('')}</tbody></table>
        <p class="muted">Гарантия: эпический или легендарный предмет не позже чем через ${M.CHEST.pity} открытий (сейчас ${ch.pity} из ${M.CHEST.pity}). Открыто сундуков: ${ch.opened}.</p>
        <button type="button" class="buy big-buy" data-chest>Открыть за ${shardN(M.CHEST.price)}</button></article>`;
    }
    host.innerHTML = `<div class="seg store-seg" role="tablist">${tabs.map(([k, n, i]) => `<button type="button" role="tab" aria-selected="${storeTab === k}" class="${storeTab === k ? 'on' : ''}" data-store-tab="${k}">${ic(i)}<span>${n}</span></button>`).join('')}</div>${body}`;
  }

  /* ---------------- profile */
  function ledgerRow(e) {
    return `<li class="${e.amt > 0 ? 'in' : e.amt < 0 ? 'out' : 'zero'}${e.demo ? ' demo' : ''}"><span>${new Date(e.ts).toLocaleString('ru', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span><b>${esc(e.note || e.src)}</b><em>${e.amt > 0 ? '+' : ''}${e.amt}<i class="${e.cur === 'shard' ? 'shard-ic' : 'cube-ic'}"></i></em></li>`;
  }
  function profileScreen() {
    const host = $('#profile-card'); if (!host) return;
    const pf = M.profile(S), fmt = s => s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '—';
    const stats = [['Боёв', pf.battles], ['Побед', pf.wins], ['Поражений', pf.losses], ['Ничьих', pf.draws], ['Процент побед', pf.battles ? pf.rate + '%' : '—'], ['Любимый боец', pf.favorite],
      ['Лучшая серия', pf.bestStreak], ['Кубки', `${pf.trophies} (рекорд ${pf.bestTrophies})`], ['Обелисков разрушено', pf.obelisks], ['Ядер разрушено', pf.coreKills], ['Хранителей', pf.guardians], ['Быстрая победа', fmt(pf.fastestWin)],
      ['Дней в игре', pf.days], ['Серия входов (рекорд)', pf.loginBest]];
    const done = typeof ACHIEVEMENTS !== 'undefined' ? ACHIEVEMENTS.filter(a => S.ach[a.id]).length : 0;
    const rows = [...S.meta.ledger].reverse().filter(e => ledgerCur === 'all' || e.cur === ledgerCur).slice(0, 50);
    host.innerHTML = `<div class="gpanel pcard">${avatar(pf.avatar, pf.pframe)}<div><input id="pname-input" maxlength="18" value="${esc(pf.name)}" aria-label="Имя игрока"><small>${esc(pf.title)}</small>
      <div class="plvl"><b>Уровень ${pf.lvl}</b>${bar(pf.xp, pf.need)}<small>${pf.xp} / ${pf.need} опыта</small></div></div></div>
      <div class="wallet-row"><div class="gpanel"><small>Кубы</small>${cubeN(S.cubes)}<em>развитие рун</em></div><div class="gpanel"><small>Осколки</small>${shardN(S.coin)}<em>бесплатно в этом месяце: ${pf.freeMonth}</em></div></div>
      <dl class="pstats">${stats.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}<div><dt>Достижения</dt><dd>${done}${typeof ACHIEVEMENTS !== 'undefined' ? ' / ' + ACHIEVEMENTS.length : ''}</dd></div></dl>
      <p class="muted">Статистика — по твоим боям на этом устройстве. Рейтинг среди игроков и таблицы лидеров появятся с онлайн-сервером; поддельных данных здесь нет.</p>
      <details class="gpanel ledger"><summary>Журнал валют <small>последние операции</small></summary>
        <div class="seg mini-seg">${[['all', 'Все'], ['cube', 'Кубы'], ['shard', 'Осколки']].map(([k, n]) => `<button type="button" class="${ledgerCur === k ? 'on' : ''}" data-ledger="${k}">${n}</button>`).join('')}</div>
        <ul>${rows.map(ledgerRow).join('') || '<li class="zero"><b>Пока пусто</b></li>'}</ul></details>`;
  }

  /* ---------------- result screen */
  let lastMatch = null;
  function resultBlock(meta, got) {
    const lv = M.xpInfo(S), up = meta.levelUps.length, shards = (got || []).reduce((n, a) => n + (a.s || 0), 0);
    lastMatch = { id: S.meta.granted.filter(r => r.startsWith('match:')).slice(-1)[0], cubes: meta.matchCubes || 0 };
    const ad = M.adStatus(S), adOk = ad.can && lastMatch.id && !M.wallet.has(S, 'admatch:' + lastMatch.id.slice(6));
    const win = typeof G !== 'undefined' && G && G.result > 0, vic = win && S.meta.cosm.victory ? `<div class="vic-fx ${S.meta.cosm.victory}" aria-hidden="true">${'<i></i>'.repeat(14)}</div>` : '';
    return `${vic}<div class="res-meta">
      <div class="res-cubes"><b>${cubeN('+' + meta.cubes)}</b>${shards ? `<b>${shardN('+' + shards)}</b>` : ''}<ul>${meta.lines.map(([n, v]) => `<li><span>${esc(n)}</span><em>+${v}</em></li>`).join('')}
        ${meta.mastery.map(x => `<li><span>Мастерство «${esc(x.n)}» ${x.lvl}</span><em>+${x.cubes}</em></li>`).join('')}${meta.trial ? `<li><span>${esc(meta.trial.n)}</span><em>+${meta.trial.cubes}</em></li>` : ''}${up ? `<li><span>Новый уровень игрока</span><em>+${M.ECONOMY.levelUp * up}</em></li>` : ''}</ul></div>
      <div class="res-xp"><span>${up ? `Уровень ${lv.lvl}!` : `Уровень ${lv.lvl}`}</span>${bar(lv.xp, lv.need)}<small>+${meta.xp} опыта</small></div>
      ${[...meta.quests, ...meta.events.map(e => ({ n: e.ev + ': ' + e.n, p: e.p, goal: e.goal, done: e.done }))].length ? `<ul class="res-quests">${[...meta.quests, ...meta.events.map(e => ({ n: e.ev + ': ' + e.n, p: e.p, goal: e.goal, done: e.p >= e.goal }))].slice(0, 4).map(q => `<li class="${q.done ? 'done' : ''}"><span>${esc(q.n)}</span>${bar(q.p, q.goal)}<em>${q.done ? 'Готово!' : q.p + '/' + q.goal}</em></li>`).join('')}</ul>` : ''}
      ${adOk ? `<button type="button" class="claim alt" data-ad="match">Удвоить кубы за бой (реклама)</button>` : ''}
    </div>`;
  }

  /* ---------------- sheets */
  function sheet(html) {
    let el = $('#meta-sheet');
    if (!el) { el = document.createElement('div'); el.id = 'meta-sheet'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); document.body.appendChild(el); }
    el.innerHTML = `<div class="sheet-card"><button type="button" class="sheet-x" data-close aria-label="Закрыть">${ic('close')}</button>${html}</div>`; el.hidden = false;
    const b = el.querySelector('button:not(.sheet-x)') || el.querySelector('button'); if (b) b.focus();
  }
  const closeSheet = () => { const el = $('#meta-sheet'); if (el) el.hidden = true; pending = null; };
  // Every shard spend goes through this confirmation: contents, price, balance before → after. No accidental charges.
  function confirmSpend({ title, preview = '', lines = [], price, run }) {
    const after = S.coin - price, poor = after < 0;
    pending = run;
    sheet(`<h2>${esc(title)}</h2>${preview ? `<div class="sheet-prev">${preview}</div>` : ''}${lines.length ? `<ul class="sheet-list">${lines.map(l => `<li>${l}</li>`).join('')}</ul>` : ''}
      <dl class="sheet-bal"><div><dt>Цена</dt><dd>${shardN(price)}</dd></div><div><dt>Баланс</dt><dd>${shardN(S.coin)} → ${poor ? '<span class="bad">не хватает</span>' : shardN(after)}</dd></div></dl>
      ${poor ? `<button type="button" class="claim" data-store-tab="shards" data-close>Получить осколки</button>` : `<button type="button" class="claim" data-confirm>Подтвердить покупку</button>`}<button type="button" class="plain" data-close>Отмена</button>`);
  }
  function receipt(title, lines) { sheet(`<h2>${esc(title)}</h2><ul class="sheet-list">${lines.map(l => `<li>${l}</li>`).join('')}</ul><button type="button" class="claim" data-close>Готово</button>`); }
  function dailySheet() {
    const d = M.dailyStatus(S); if (!d.can || S.meta.daily.popped === d.today) return false;
    S.meta.daily.popped = d.today; save();
    sheet(`<h2>Награда за вход</h2><p class="muted">День ${d.cycleDay} из 7 · пропуск дня не сбрасывает награды</p>${dailyPanel(true)}<button type="button" class="plain" data-close>Позже</button>`);
    return true;
  }
  function pathSheet() {
    const c = M.pathClaimable(S).filter(m => !S.meta.path.seen.includes(m.day)); if (!c.length) return false;
    const m = c[c.length - 1]; for (const x of c) S.meta.path.seen.push(x.day); save();
    sheet(`<div class="path-burst ${m.grand ? 'grand' : ''}" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div><h2>${m.grand ? '50 дней в святилище!' : `Путь Хранителя: ${m.day} дней`}</h2>
      <p>${m.grand ? 'Ты прошёл весь путь. Великая награда ждёт:' : 'Новый рубеж пройден. Награда:'}</p><p class="rw-line">${rewardText(m.r)}</p>
      <button type="button" class="claim" data-path="${m.day}">Забрать</button><button type="button" class="plain" data-close>Позже</button>`);
    return true;
  }

  /* ---------------- actions */
  function afterGrant(msg) { const got = typeof grantAchievements === 'function' ? grantAchievements() : []; persist(); toast(msg + got.map(a => ` · «${a.n}»`).join('')); }
  const rwMsg = g => [g.cubes ? `+${g.cubes} кубов` : '', g.shards ? `+${g.shards} осколков` : '', ...(g.cosmetics || []).map(id => M.COSM[id].n)].filter(Boolean).join(' · ');
  async function doAd(placement) {
    const ctx = placement === 'match' && lastMatch ? { matchId: lastMatch.id.slice(6), matchCubes: lastMatch.cubes } : {};
    const r = await M.watchAd(S, placement, ctx);
    if (r.ok) { afterGrant(`Реклама: +${r.cubes} кубов${r.shards ? ` · +${r.shards} осколка` : ''}`); const b = document.querySelector('#rsum [data-ad]'); if (b) b.remove(); }
    else toast({ nosdk: 'Рекламный сервис не подключён', limit: 'Лимит просмотров на сегодня', cooldown: 'Подожди немного', notcompleted: 'Ролик не досмотрен — награды нет', used: 'Награда за этот бой уже получена', clock: 'Время на устройстве сдвинуто назад' }[r.reason] || 'Реклама недоступна');
  }
  document.addEventListener('click', e => {
    const t = e.target.closest('button,[data-go]'); if (!t) return;
    if (t.matches('[data-daily]')) { const got = M.claimDaily(S); closeSheet(); if (got) afterGrant(`День ${got.day}: +${got.cubes} кубов${got.cosmetic ? ' · ' + M.COSM[got.cosmetic].n : ''}`); else toast('Награду можно забрать раз в день'); return; }
    if (t.matches('[data-quest]')) { const v = M.claimQuest(S, t.dataset.quest); if (v) afterGrant(`Задание: +${v} кубов`); return; }
    if (t.matches('[data-path]')) { const g = M.claimPath(S, Number(t.dataset.path)); closeSheet(); if (g) afterGrant(`Путь Хранителя: ${rwMsg(g)}`); return; }
    if (t.matches('[data-ev]')) { const g = M.claimEvent(S, t.dataset.ev, t.dataset.goal); if (g) afterGrant(`Событие: ${rwMsg(g)}`); else toast('Награда недоступна'); return; }
    if (t.matches('[data-ad]')) { doAd(t.dataset.ad); return; }
    if (t.matches('[data-mode]')) { if (M.setMode(S, t.dataset.mode)) { tab('battle'); const p = $('#play'); if (p) p.click(); } return; }
    if (t.matches('[data-store-tab]')) { storeTab = t.dataset.storeTab; if (t.matches('[data-close]')) { closeSheet(); tab('store'); } storeScreen(); return; }
    if (t.matches('[data-ledger]')) { ledgerCur = t.dataset.ledger; profileScreen(); const l = $('#profile-card .ledger'); if (l) l.open = true; return; }
    if (t.matches('[data-go]')) { tab(t.dataset.go); return; }
    if (t.matches('[data-t]') && !t.closest('nav')) { tab(t.dataset.t); return; }
    if (t.matches('[data-money]')) {
      const p = M.product(t.dataset.money); if (!p) return; const live = M.liveStore();
      pending = () => { if (live) { M.livePurchase(p.id).catch(err => toast(err.message)); return; } const tx = M.demoPurchase(S, p.id); persist();
        receipt('Демо-транзакция', [`Номер: ${esc(tx.id)}`, 'Это тест: осколки не начислены, деньги не списаны.', 'Запись есть в журнале валют (Профиль).']); };
      sheet(`<h2>${esc(p.n)}</h2><ul class="sheet-list">${p.shards ? `<li>${shardN(p.shards)}</li>` : ''}${p.cubes ? `<li>${cubeN(p.cubes)}</li>` : ''}${(p.cosmetic || []).map(id => `<li>${esc(M.KIND_NAMES[M.COSM[id].kind])} «${esc(M.COSM[id].n)}»</li>`).join('')}</ul>
        <p class="muted">Цена: ${priceLabel(p.tier)}. ${live ? 'Оплата откроется на странице платёжного сервиса.' : 'Тестовая транзакция: ничего не начисляется и не списывается.'}</p>
        <button type="button" class="claim" data-confirm>${live ? 'Перейти к оплате' : 'Провести демо-транзакцию'}</button><button type="button" class="plain" data-close>Отмена</button>`);
      return;
    }
    if (t.matches('[data-cosm]')) {
      const c = M.COSM[t.dataset.cosm]; if (!c) return;
      confirmSpend({ title: c.n, preview: itemPreview(c), lines: [`${esc(M.KIND_NAMES[c.kind])}${c.unit ? ' · ' + esc(M.RUNE_NAMES[c.unit]) : ''}`, 'Только внешний вид, на силу в бою не влияет'], price: c.price,
        run: () => { if (M.buyCosmetic(S, c.id)) { M.equip(S, c.id); persist(); receipt('Покупка завершена', [`«${esc(c.n)}» добавлен и выбран`, `Списано: ${shardN(c.price)}`]); } else toast('Покупка не прошла'); } });
      return;
    }
    if (t.matches('[data-offer]')) {
      const o = M.STORE.shardOffers.find(x => x.id === t.dataset.offer); if (!o) return;
      confirmSpend({ title: o.n, lines: [...(o.items || []).map(id => `${esc(M.KIND_NAMES[M.COSM[id].kind])} «${esc(M.COSM[id].n)}»`), ...(o.cubes ? [cubeN(o.cubes)] : [])], price: o.price,
        run: () => { const r = M.buyOffer(S, o.id); if (r) { persist(); receipt('Покупка завершена', [esc(o.n), ...(r.cubes ? [`Получено: ${cubeN(r.cubes)}`] : []), ...r.items.map(id => `«${esc(M.COSM[id].n)}»`), `Списано: ${shardN(o.price)}`]); } else toast('Покупка не прошла'); } });
      return;
    }
    if (t.matches('[data-chest]')) {
      confirmSpend({ title: M.CHEST.n, preview: '<span class="chest-art"></span>', lines: ['Один случайный предмет оформления', 'Шансы: ' + M.chestOdds().map(o => `${o.name} ${o.pct}%`).join(', ')], price: M.CHEST.price,
        run: () => { const r = M.openChest(S); if (!r) { toast('Не хватает осколков'); return; } persist(); const c = M.COSM[r.item];
          sheet(`<div class="chest-open rar-${r.rar}"><span class="chest-art open"></span>${itemPreview(c)}</div><h2>${esc(c.n)}</h2><p><span class="rar ${r.rar}">${M.RARITY[r.rar]}</span> · ${esc(M.KIND_NAMES[c.kind])}</p>
            <p>${r.dup ? `Уже есть — получено ${cubeN(r.cubes)}` : 'Добавлено в коллекцию'}</p>${!r.dup ? `<button type="button" class="claim" data-equip="${c.id}" data-close>Выбрать сейчас</button>` : ''}<button type="button" class="plain" data-close>Готово</button>`); } });
      return;
    }
    if (t.matches('[data-equip]')) { if (M.equip(S, t.dataset.equip)) { persist(); toast(M.equipped(S, t.dataset.equip) ? 'Оформление выбрано' : 'Оформление снято'); } if (t.matches('[data-close]')) closeSheet(); return; }
    if (t.matches('[data-confirm]')) { const run = pending; pending = null; if (run) run(); return; }
    if (t.matches('[data-close]')) { closeSheet(); return; }
  });
  document.addEventListener('change', e => { if (e.target.id === 'pname-input') { const v = e.target.value.trim().slice(0, 18); if (v) { S.meta.name = v; persist(); } } });

  function refresh() { try { header(); home(); questsScreen(); eventsScreen(); storeScreen(); profileScreen(); } catch (err) { console.warn('Meta UI:', err); } }
  try { const o = new URLSearchParams(location.search).get('order'); if (o) M.redeemOrder(S, o).then(v => { if (v) { persist(); toast(`Покупка подтверждена: ${rwMsg(v)}`); } }); } catch (_) {}
  document.body.classList.add('cd40');
  M.touch(S); M.pathCheckIn(S); M.ensureQuests(S); save(); refresh();
  setInterval(() => { if (document.hidden || !$('#game').hidden) return; if (M.pathCheckIn(S)) { save(); refresh(); } else { header(); const ev = $('#events'); if (ev && ev.classList.contains('on')) eventsScreen(); } }, 60e3);
  setTimeout(() => { if ($('#game') && !$('#game').hidden) return; pathSheet() || dailySheet(); }, 900);
  return { refresh, resultBlock, dailySheet, pathSheet, avatar };
})();
