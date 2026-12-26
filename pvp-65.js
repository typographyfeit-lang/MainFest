/* Crystal Dominion 4.3 — «Играть с другом»: приватная комната по ссылке, лобби 1 на 1 и сетевой бой.
   Бой считает сервер (pvp-server-65.js). Клиент отправляет только команды «призвать руну в точку»
   и рисует присланное состояние тем же рендером, что и обычный бой. Своя сторона всегда снизу:
   для второго игрока координаты и стороны переворачиваются при получении и отправке.
   Экономика, кубки и сохранения в дружеском бою не меняются. */
(() => {
  'use strict';
  if (typeof S === 'undefined' || typeof CARDS === 'undefined') return;
  const $ = s => document.querySelector(s);
  const PROTO = 1;
  const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ic = (n, c) => window.CDIcons ? CDIcons.svg(n, c) : '';
  const ss = { get: k => { try { return sessionStorage.getItem(k); } catch (_) { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (_) {} }, del: k => { try { sessionStorage.removeItem(k); } catch (_) {} } };
  const WORLD_NAMES = { royal: 'Кристальное святилище', forest: 'Изумрудные земли', frost: 'Ледяное королевство', ember: 'Пепельная крепость', sky: 'Забытый храм', void: 'Разлом пустоты' };
  const WORLDS = Object.keys(WORLD_NAMES);

  /* Адрес сервера: pvp-config-65.js (window.CD_PVP.server). Параметр ?server= разрешён только при локальной разработке. */
  function serverUrl() {
    const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
    const q = local ? new URLSearchParams(location.search).get('server') : null;
    if (q) ss.set('cd-pvp-server', q);
    let u = (local && (q || ss.get('cd-pvp-server'))) || (window.CD_PVP && window.CD_PVP.server) || '';
    if (!u) return '';
    u = u.trim().replace(/^http(s?):/, 'ws$1:').replace(/\/+$/, '');
    if (!/\/ws$/.test(u)) u += '/ws';
    if (location.protocol === 'https:' && u.startsWith('ws:') && !local) u = 'wss:' + u.slice(3);   // страница HTTPS требует WSS
    return u;
  }
  const me = () => {
    const pf = typeof CDMeta !== 'undefined' && S.meta ? CDMeta.profile(S) : { name: 'Хранитель' };
    return { name: pf.name || 'Хранитель', av: (S.meta && S.meta.cosm && S.meta.cosm.avatar) || 'av-guard' };
  };
  const avatar = id => (window.CDMetaUI && CDMetaUI.avatar ? CDMetaUI.avatar(id || 'av-guard') : '<span class="av"></span>');
  // 5.1: inside the app the page address is internal, so the invitation points to the public site (the friend plays there or pastes the link in the app).
  const inviteLink = id => `${window.CDNative && CDNative.site ? CDNative.site : location.origin + location.pathname}?room=${encodeURIComponent(id)}`;
  const roomFromText = t => { t = String(t || '').trim(); const m = t.match(/[?&]room=([A-Za-z0-9_-]{6,24})/); return m ? m[1] : /^[A-Za-z0-9_-]{6,24}$/.test(t) ? t : ''; };

  /* ------------------------------------------------------------------ соединение */
  const N = {
    url: '', ws: null, conn: 'off', token: ss.get('cd-pvp-token'), pid: '', rtt: 0, retry: 0, retryTimer: 0, pingTimer: 0, wantOpen: false,
    queue: [],
    open() {
      this.url = serverUrl(); this.wantOpen = true;
      if (!this.url) { this.conn = 'noserver'; render(); return; }
      if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) return;
      this.conn = this.retry ? 'reconnecting' : 'connecting'; render();
      let ws; try { ws = new WebSocket(this.url); } catch (_) { return this.lost(); }
      this.ws = ws;
      ws.onopen = () => { this.retry = 0; this.send({ t: 'hello', proto: PROTO, token: this.token || undefined, ...me() }, true); };
      ws.onmessage = e => { this.lastRecv = performance.now(); let m; try { m = JSON.parse(e.data); } catch (_) { return; } onMessage(m); };
      ws.onclose = () => { if (this.ws === ws) this.lost(); };
      ws.onerror = () => {};
    },
    lost() {
      this.ws = null; clearInterval(this.pingTimer);
      if (!this.wantOpen) { this.conn = 'off'; render(); return; }
      this.conn = 'reconnecting'; this.retry++;
      const wait = Math.min(8000, 400 * 2 ** Math.min(this.retry, 5));
      clearTimeout(this.retryTimer); this.retryTimer = setTimeout(() => this.open(), wait);
      render(); hud();
    },
    close() { this.wantOpen = false; clearTimeout(this.retryTimer); clearInterval(this.pingTimer); if (this.ws) { const w = this.ws; this.ws = null; try { w.close(); } catch (_) {} } this.conn = 'off'; },
    send(msg, raw) {
      if (this.ws && this.ws.readyState === 1 && (raw || this.conn === 'online')) { this.ws.send(JSON.stringify(msg)); return true; }
      if (msg.t !== 'cast' && msg.t !== 'ping') this.queue.push(msg);
      return false;
    },
    online() {
      this.conn = 'online';
      const q = this.queue; this.queue = []; q.forEach(m => this.send(m));
      this.lastRecv = performance.now();
      // сервер молчит дольше 7 с (сеть пропала без закрытия сокета) — переподключиться
      clearInterval(this.pingTimer); this.pingTimer = setInterval(() => { if (performance.now() - this.lastRecv > 7000 && this.ws) { const w = this.ws; this.ws = null; try { w.close(); } catch (_) {} this.lost(); return; } this.send({ t: 'ping', c: performance.now() }); }, 2000);
      this.send({ t: 'ping', c: performance.now() });
    }
  };
  window.addEventListener('online', () => { if (N.wantOpen && N.conn !== 'online') { N.retry = 0; N.open(); } });

  /* ------------------------------------------------------------------ состояние экрана */
  const P = { view: 'closed', room: null, peek: null, err: '', busy: false, side: 0, match: null, result: null, copied: 0, pendingJoin: '' };
  const ERR = {
    notfound: 'Комната не найдена. Проверь ссылку или попроси друга создать новую.',
    closed: 'Эта комната уже закрыта. Попроси друга прислать новую ссылку.',
    expired: 'Срок приглашения истёк.',
    full: 'В комнате уже два игрока.',
    started: 'В этой комнате уже идёт бой.',
    busy: 'Сервер сейчас загружен. Попробуй через минуту.',
    rate: 'Слишком много запросов. Подожди немного.',
    notowner: 'Начать матч может только владелец комнаты.',
    nofoe: 'Соперник ещё не подключился.',
    notready: 'Оба игрока должны нажать «Готов».',
    proto: 'Версия игры устарела. Обнови страницу.',
    cancelled: 'Владелец отменил комнату.',
    ownerleft: 'Владелец покинул комнату.',
    ownergone: 'Владелец давно не в сети — комната закрыта.',
    finished: 'Комната закрыта после боя.'
  };

  function onMessage(m) {
    switch (m.t) {
      case 'welcome':
        N.token = m.token; N.pid = m.pid; ss.set('cd-pvp-token', m.token); N.online();
        if (P.pendingJoin) { const id = P.pendingJoin; P.pendingJoin = ''; N.send({ t: 'peek', id }); }
        render(); hud(); return;
      case 'pong': N.rtt = Math.max(0, Math.round(performance.now() - m.c)); hud(); renderConn(); return;
      case 'room': {
        const was = P.room; P.room = m.room; ss.set('cd-pvp-room', m.room.id);
        if (P.view !== 'match' && P.view !== 'result') { P.view = 'lobby'; if (!root || root.hidden) openUI('lobby'); }
        P.err = ''; P.busy = false;
        if (was && was.players.length < 2 && m.room.players.length === 2 && m.room.owner === N.pid) toast('Друг подключился!');
        render(); hud(); return;
      }
      case 'peek':
        P.busy = false;
        if (!m.ok) { P.view = 'error'; P.err = ERR[m.code] || 'Не удалось открыть приглашение.'; clearRoomParam(); render(); return; }
        if (m.mine) { N.send({ t: 'join', id: m.id, deck: S.deck }); return; }
        P.peek = m; P.view = 'peek'; render(); return;
      case 'err':
        P.busy = false;
        if (m.code === 'rate' && P.view === 'match') return;
        P.err = ERR[m.code] || 'Ошибка: ' + m.code;
        if (!P.room && P.view !== 'menu') P.view = 'error';
        render(); return;
      case 'closed':
        P.room = null; ss.del('cd-pvp-room'); clearRoomParam();
        if (P.view === 'match' || P.view === 'result') { P.closedReason = m.reason; return; }
        P.view = 'error'; P.err = ERR[m.reason] || 'Комната закрыта.'; render(); return;
      case 'start': return beginMatch(m);
      case 'go': return countdown(m.in || 3000);
      case 's': return P.match && apply(m);
      case 'ack': if (m.cd && G && G.net) for (const id of Object.keys(m.cd)) if (Object.prototype.hasOwnProperty.call(G.cool[0], id)) G.cool[0][id] = m.cd[id]; return P.match && onAck(m);
      case 'pause': if (P.match) { P.match.paused = !!m.on; P.match.pauseWho = m.who || []; hud(); } return;
      case 'opp': if (P.match) { P.match.foeOnline = !!m.online; P.match.foeGrace = m.grace || 0; P.match.foeGraceAt = performance.now(); hud(); } return;
      case 'end': return finish(m);
    }
  }
  function clearRoomParam() {
    const u = new URL(location.href);
    if (u.searchParams.has('room')) { u.searchParams.delete('room'); history.replaceState(null, '', u.pathname + (u.search ? u.search : '') + u.hash); }
  }

  /* ------------------------------------------------------------------ интерфейс лобби */
  let root = null;
  function mount() {
    if (root) return root;
    root = document.createElement('section');
    root.id = 'pvp'; root.className = 'pvp'; root.hidden = true;
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', 'pvp-title');
    ($('#app') || document.body).appendChild(root);
    root.addEventListener('click', onClick);
    root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'pvp-code') { e.preventDefault(); joinFromInput(); } });
    return root;
  }
  function openUI(view) {
    mount(); P.view = view || (P.room ? 'lobby' : 'menu'); root.hidden = false;
    document.body.classList.add('pvp-open');
    if (N.conn === 'off' || N.conn === 'noserver') N.open();
    render();
  }
  function closeUI() { if (!root) return; root.hidden = true; document.body.classList.remove('pvp-open'); if (P.view !== 'match' && P.view !== 'result') P.view = 'closed'; if (!P.room) N.close(); }

  const connText = () => ({ online: 'Подключено', connecting: 'Подключение…', reconnecting: 'Соединение потеряно · переподключение…', off: 'Нет соединения', noserver: 'Сервер не настроен' })[N.conn] || '';
  function renderConn() { const el = root && root.querySelector('.pvp-conn'); if (el) { el.dataset.c = N.conn; el.querySelector('span').textContent = connText() + (N.conn === 'online' && N.rtt ? ` · ${N.rtt} мс` : ''); } }

  function stage() {
    const r = P.room; if (!r) return '';
    const two = r.players.length === 2, both = two && r.players.every(p => p.ready), online = r.players.every(p => p.online);
    if (r.state === 'match') return ['start', 'Матч начинается', 'Загрузка арены…'];
    if (!two) return ['wait', 'Ожидание соперника', 'Отправь другу ссылку — он откроет её на своём устройстве.'];
    if (!online) return ['away', 'Друг подключается…', 'Ждём восстановления соединения.'];
    if (both) return ['ready', 'Оба игрока готовы', r.owner === N.pid ? 'Можно начинать бой!' : 'Ждём, когда владелец начнёт матч.'];
    return ['both', 'Оба игрока подключены', 'Выберите арену и нажмите «Готов».'];
  }
  function playerCard(p, slot) {
    if (!p) return `<div class="pvp-player empty"><div class="pvp-av empty">${ic('plus')}</div><b>Свободное место</b><small class="pvp-dots">Ожидание<i></i><i></i><i></i></small></div>`;
    const self = p.pid === N.pid;
    return `<div class="pvp-player ${p.online ? 'on' : 'off'} ${p.ready ? 'ready' : ''}" data-slot="${slot}">
      <div class="pvp-av">${avatar(p.av)}${p.owner ? `<span class="pvp-crown" title="Владелец комнаты">${ic('crown')}</span>` : ''}</div>
      <b>${esc(p.name)}${self ? ' <em>(ты)</em>' : ''}</b>
      <small class="pvp-net"><i></i>${p.online ? 'в сети' : 'нет связи'}</small>
      <span class="pvp-ready">${p.ready ? ic('check') + 'Готов' : 'Не готов'}</span>
    </div>`;
  }
  function deckLine(deck) {
    return `<div class="pvp-deck">${deck.map(id => `<span class="pvp-rune${CARDS[id] && CARDS[id].sp ? ' sp' : ''}">${ic(CARDS[id] ? CARDS[id].ic : 'crystal')}<small>${esc(CARDS[id] ? CARDS[id].n : id)}</small></span>`).join('')}</div>`;
  }
  function render() {
    if (!root || root.hidden) return;
    const v = P.view, r = P.room;
    let body = '';
    if (N.conn === 'noserver') {
      body = `<div class="pvp-note warn">${ic('info')}<div><b>Сервер для игры с другом ещё не подключён.</b><p>Режим готов, но ему нужен игровой сервер. Владелец игры указывает его адрес в файле <code>pvp-config-65.js</code> (инструкция — MULTIPLAYER-65.md).</p></div></div>`;
    } else if (v === 'menu' || v === 'closed') {
      body = `<p class="pvp-lead">Сражайся с настоящим другом на другом устройстве. Создай комнату и отправь ссылку в любой мессенджер.</p>
        <button type="button" class="pvp-big" data-act="create" ${N.conn !== 'online' || P.busy ? 'disabled' : ''}>${ic('swords')}<span><b>Создать комнату</b><small>Ты станешь владельцем и получишь ссылку</small></span></button>
        <div class="pvp-join"><label for="pvp-code">Присоединиться по ссылке</label><div class="pvp-row"><input id="pvp-code" type="text" inputmode="url" autocomplete="off" placeholder="Вставь ссылку или код комнаты"><button type="button" class="pvp-btn" data-act="join-input">Войти</button></div></div>
        ${P.err ? `<p class="pvp-err">${esc(P.err)}</p>` : ''}
        <p class="pvp-fine">${ic('info')}Дружеский бой: все руны 1 уровня у обоих, кубки и награды не начисляются.</p>`;
    } else if (v === 'peek' && P.peek) {
      const h = P.peek.host || {};
      body = `<div class="pvp-invite-card"><div class="pvp-av big">${avatar(h.av)}</div><small>Приглашение в бой</small><b>${esc(h.name || 'Хранитель')}</b><span>зовёт тебя сразиться 1 на 1 · ${esc(WORLD_NAMES[P.peek.arena] || '')}</span></div>
        <button type="button" class="claim pvp-wide" data-act="join" data-id="${esc(P.peek.id)}">${ic('swords')} Присоединиться</button>
        <button type="button" class="pvp-btn pvp-wide" data-act="decline">Отказаться</button>`;
    } else if (v === 'joining' || v === 'creating') {
      body = `<div class="pvp-spin"><i></i><b>${v === 'creating' ? 'Создаём комнату…' : 'Проверяем приглашение…'}</b></div>`;
    } else if (v === 'error') {
      body = `<div class="pvp-note bad">${ic('info')}<div><b>Не получилось войти</b><p>${esc(P.err)}</p></div></div><button type="button" class="pvp-btn pvp-wide" data-act="menu">Назад</button>`;
    } else if (v === 'lobby' && r) {
      const owner = r.owner === N.pid, mine = r.players.find(p => p.pid === N.pid) || {}, two = r.players.length === 2;
      const [st, title, sub] = stage();
      const can = owner && two && r.players.every(p => p.ready && p.online);
      const why = !two ? 'Ждём второго игрока' : !r.players.every(p => p.online) ? 'Соперник не в сети' : !r.players.every(p => p.ready) ? 'Оба должны быть готовы' : '';
      body = `<div class="pvp-stage" data-st="${st}"><span class="pvp-orb">${ic('crystal')}</span><div><b>${title}</b><small>${sub}</small></div></div>
        <div class="pvp-versus">${playerCard(r.players[0], 0)}<span class="pvp-vs">VS</span>${playerCard(r.players[1], 1)}</div>
        ${owner && !two ? `<div class="pvp-link"><label>Ссылка-приглашение</label><div class="pvp-row"><input type="text" readonly value="${esc(inviteLink(r.id))}" id="pvp-link" aria-label="Ссылка-приглашение"><button type="button" class="pvp-btn" data-act="copy">${ic(P.copied && performance.now() - P.copied < 2500 ? 'check' : 'copy')}<span>${P.copied && performance.now() - P.copied < 2500 ? 'Скопировано' : 'Скопировать'}</span></button></div>
          <button type="button" class="claim pvp-wide" data-act="share">${ic('sparkle')} Пригласить друга</button></div>` : ''}
        <div class="pvp-arenas"><h3>Арена ${owner ? '' : '<small>выбирает владелец</small>'}</h3><div class="pvp-arena-row" style="--n:${WORLDS.length}">${WORLDS.map(w => `<button type="button" class="pvp-arena ${r.arena === w ? 'on' : ''}" data-act="arena" data-w="${w}" ${owner ? '' : 'disabled'} aria-pressed="${r.arena === w}" style="background-image:url('arena-card-${w}-66.webp')"><span>${esc(WORLD_NAMES[w])}</span></button>`).join('')}</div></div>
        <div class="pvp-mydeck"><h3>Твой отряд <small>все руны 1 уровня — равные условия</small></h3>${deckLine(S.deck)}</div>
        <div class="pvp-actions">
          ${two ? `<button type="button" class="${mine.ready ? 'pvp-btn on' : 'claim'} pvp-wide" data-act="ready" aria-pressed="${!!mine.ready}">${mine.ready ? ic('check') + ' Готов · отменить' : 'Готов к бою'}</button>` : ''}
          ${owner ? `<button type="button" class="claim alt pvp-wide pvp-startbtn" data-act="start" ${can ? '' : 'disabled'}>${ic('swords')} Начать матч</button>${why ? `<p class="pvp-why">${why}</p>` : ''}` : ''}
          <button type="button" class="pvp-btn pvp-wide subtle" data-act="${owner ? 'cancel' : 'leave'}">${owner ? 'Отменить комнату' : 'Покинуть комнату'}</button>
        </div>
        ${P.err ? `<p class="pvp-err">${esc(P.err)}</p>` : ''}`;
    }
    if (!root.querySelector('.pvp-card')) {
      root.innerHTML = `<div class="pvp-card">
        <header class="pvp-head"><span class="pvp-emblem">${ic('swords')}</span><div><small>ДУЭЛЬ 1 НА 1</small><h2 id="pvp-title">Играть с другом</h2></div><button type="button" class="sheet-x" data-act="close" aria-label="Закрыть">${ic('close')}</button></header>
        <div class="pvp-conn"><i></i><span></span></div><div class="pvp-body"></div></div>`;
    }
    const bodyEl = root.querySelector('.pvp-body'), focused = document.activeElement && document.activeElement.id, val = focused === 'pvp-code' ? document.activeElement.value : null;
    if (bodyEl.dataset.view !== v) { bodyEl.dataset.view = v; bodyEl.classList.remove('swap'); void bodyEl.offsetWidth; bodyEl.classList.add('swap'); }
    bodyEl.innerHTML = body;
    if (val !== null) { const i = root.querySelector('#pvp-code'); if (i) { i.value = val; i.focus(); } }
    renderConn();
  }

  function toast(text) { const t = $('#meta-toast'); if (!t) return; t.textContent = text; t.hidden = false; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => { t.classList.remove('on'); t.hidden = true; }, 2400); }

  async function onClick(e) {
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
    const a = b.dataset.act;
    if (typeof sound === 'function') sound('tap');
    if (a === 'close') return closeUI();
    if (a === 'menu') { P.view = 'menu'; P.err = ''; return render(); }
    if (a === 'create') { P.busy = true; P.view = 'creating'; render(); N.send({ t: 'create', deck: S.deck, arena: (window.CDRoyal && CDRoyal.selected && CDRoyal.selected()) || 'royal' }); return; }
    if (a === 'join-input') return joinFromInput();
    if (a === 'join') { P.view = 'joining'; render(); N.send({ t: 'join', id: b.dataset.id, deck: S.deck }); clearRoomParam(); return; }
    if (a === 'decline') { P.peek = null; clearRoomParam(); P.view = 'menu'; return render(); }
    if (a === 'copy') return copyLink();
    if (a === 'share') return shareLink();
    if (a === 'arena') { N.send({ t: 'arena', arena: b.dataset.w }); return; }
    if (a === 'ready') { const mine = P.room && P.room.players.find(p => p.pid === N.pid); N.send({ t: 'ready', v: !(mine && mine.ready) }); return; }
    if (a === 'start') { N.send({ t: 'start' }); b.disabled = true; return; }
    if (a === 'leave' || a === 'cancel') {
      if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = a === 'cancel' ? 'Точно отменить комнату?' : 'Точно покинуть?'; return; }
      N.send({ t: a }); P.room = null; ss.del('cd-pvp-room'); P.view = 'menu'; render(); return;
    }
  }
  function joinFromInput() {
    const inp = $('#pvp-code'), id = roomFromText(inp && inp.value);
    if (!id) { P.err = 'Вставь ссылку вида …?room=КОД или сам код комнаты.'; return render(); }
    P.err = ''; P.view = 'joining'; render(); N.send({ t: 'peek', id });
  }
  async function copyLink() {
    const link = inviteLink(P.room.id), inp = $('#pvp-link');
    let ok = false;
    try { if (navigator.clipboard && (window.isSecureContext || window.CDNative)) { await navigator.clipboard.writeText(link); ok = true; } } catch (_) {}
    if (!ok && inp) { try { inp.focus(); inp.select(); inp.setSelectionRange(0, link.length); ok = document.execCommand('copy'); } catch (_) {} }
    if (ok) { P.copied = performance.now(); render(); setTimeout(render, 2600); toast('Ссылка скопирована'); }
    else { if (inp) { inp.focus(); inp.select(); } toast('Выдели ссылку и скопируй вручную'); }
  }
  async function shareLink() {
    const link = inviteLink(P.room.id), data = { title: 'Светорун — дуэль', text: `${me().name} зовёт тебя на дуэль 1 на 1 в игре «Светорун»!`, url: link };
    if (navigator.share) { try { await navigator.share(data); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    copyLink();
  }

  /* ------------------------------------------------------------------ сетевой бой */
  const UF = ['x', 'y', 'hp', 'max', 'moving', 'attackSeq', 'targetX', 'targetY', 'attacking', 's', 'freezeT', 'rallyT'];
  function beginMatch(m) {
    const resume = P.match && P.match.side === m.side && G && G.net;
    P.side = m.side; P.view = 'match'; P.result = null;
    if (root) { root.hidden = true; document.body.classList.remove('pvp-open'); }
    $('#pvp-result') && ($('#pvp-result').hidden = true);
    if (resume) { N.send({ t: 'loaded' }); hud(); return; }
    const prevWorld = window.CDRoyal && CDRoyal.selected ? CDRoyal.selected() : '';
    P.match = { side: m.side, foe: m.foe, deck: m.deck, foeDeck: m.foeDeck, arena: m.arena, prevWorld, units: new Map(), seq: 0, pending: new Map(), snapAt: 0, gap: 66, lastFrame: performance.now(), paused: false, foeOnline: true, started: false, goAt: 0 };
    const st = $('#loadstatus');
    if (st) st.textContent = 'Загрузка арены для дуэли…';
    if (window.CDRoyal && CDRoyal.select && WORLDS.includes(m.arena)) CDRoyal.select(m.arena);   // before the loading screen, so the right arena is prepared
    (typeof battleReady === 'function' ? battleReady() : Promise.resolve(() => {})).then(done => {
      if (!P.match) { done(); return; }
      if (st) st.textContent = '';
      try { startNet(P.match); } finally { done(); }
      N.send({ t: 'loaded' });
    }).catch(() => { if (st) st.textContent = 'Не удалось загрузить модели — обнови страницу.'; });
  }
  function startNet(pm) {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (typeof cancelGesture === 'function') cancelGesture();
    if (typeof cancelDrag === 'function') cancelDrag();
    const deck = pm.deck, foe = pm.foeDeck;
    pm.towerMap = towerMap();
    G = {
      mid: 'pvp-' + Date.now().toString(36), mode: '', t: MATCH, u: [], fx: [], ev: [], hand: [...deck], ai: [...foe], sel: -1, at: 9e9, done: 0, paused: false,
      last: performance.now(), acc: 0, alpha: 1, steps: 0, finishAge: 0, hud: { evi: 0 }, difficulty: 'normal', tw: structures(),
      cool: [Object.fromEntries(deck.map(id => [id, 0])), Object.fromEntries(foe.map(id => [id, 0]))],
      mult: [Object.fromEntries(deck.map(id => [id, 1])), Object.fromEntries(foe.map(id => [id, 1]))],
      rage: [0, 0], finalOn: false, aiPush: null, stats: { runes: [0, 0], obelisks: [0, 0], crystal: [0, 0] }, coach: null,
      shrine: { next: SHRINE.period, owner: -1, contested: false, charge: 0, candidate: -1, pulse: 0, lastAward: -1, awards: [0, 0], ctrl: 0, held: [0, 0], w: [0, 0], shock: 0, state: 'neutral', lost: -1 },
      br: BRIDGE_X.map(x => ({ x, state: 'open', t: 0, gap: 0 })), brNext: 0, brWait: BRIDGE_T.first,
      net: NET
    };
    $('#game').hidden = false; $('#res').hidden = true; $('#pausemenu').hidden = true;
    document.body.classList.add('pvp-battle');
    hand(); V.begin(G); upd(); hud();
    raf = requestAnimationFrame(loop);
  }
  // индекс башни на сервере → индекс башни у этого клиента (у второго игрока арена повёрнута на 180°)
  function towerMap() {
    const srv = structures(), mine = structures(), mir = P.side === 1;
    return srv.map(t => mine.findIndex(c => Math.abs(c.x - (mir ? W - t.x : t.x)) < .5 && Math.abs(c.y - (mir ? H - t.y : t.y)) < .5 && c.team === (mir ? 1 - t.team : t.team)));
  }
  const mir = () => P.side === 1;
  const MX = x => (mir() ? W - x : x), MY = y => (mir() ? H - y : y), MT = t => (mir() && (t === 0 || t === 1) ? 1 - t : t);
  function setField(u, i, v) {
    const k = UF[i];
    if (k === 'x' || k === 'targetX') v = v == null ? undefined : MX(v);
    else if (k === 'y' || k === 'targetY') v = v == null ? undefined : MY(v);
    else if (k === 'moving' || k === 'attacking') v = !!v;
    u[k] = v;
  }
  function apply(m) {
    const pm = P.match; if (!G || !G.net) return;
    const t = performance.now();
    if (pm.snapAt) pm.gap = Math.max(30, Math.min(200, pm.gap * .85 + (t - pm.snapAt) * .15));
    // зафиксировать текущую видимую позицию как начало нового отрезка интерполяции
    const a = G.alpha;
    for (const u of G.u) { u.px = u.px + (u.x - u.px) * a; u.py = u.py + (u.y - u.py) * a; }
    pm.snapAt = t; G.alpha = 0;
    if (m.full) {
      const keep = new Set((m.a || []).map(r => r[0]));
      for (const [id, u] of pm.units) if (!keep.has(id)) { pm.units.delete(id); }
      G.u = G.u.filter(u => keep.has(u.uid));
      if (Number.isFinite(m.ack)) pm.seq = Math.max(pm.seq, m.ack);
    }
    for (const r of m.a || []) {
      const [id, card, team, bonus] = r, c = CARDS[card] || {};
      let u = pm.units.get(id), fresh = !u;
      if (fresh) {
        u = { ...c, id: card, uid: id, team: MT(team), bonus: !!bonus, rad: bonus ? 19 : c.big ? 19 : c.wall ? 11 : c.k > 2 ? 10 : 12, path: 'center', attackSeq: 0 };
        pm.units.set(id, u); G.u.push(u);
      }
      for (let i = 0; i < UF.length; i++) setField(u, i, r[4 + i]);
      if (fresh) { u.px = u.x; u.py = u.y; }
    }
    for (const d of m.u || []) { const u = pm.units.get(d[0]); if (!u) continue; for (let i = 1; i < d.length; i += 2) setField(u, d[i], d[i + 1]); }
    if (m.g) { const gone = new Set(m.g); for (const id of m.g) { const u = pm.units.get(id); if (u) u.hp = Math.min(u.hp, 0); pm.units.delete(id); } G.u = G.u.filter(u => !gone.has(u.uid)); }
    for (const r of m.tw || []) { const tw = G.tw[pm.towerMap[r[0]]]; if (tw) { tw.hp = r[1]; tw.max = r[2]; if (r[3]) tw.down = true; } }
    for (const r of m.br || []) { const b = G.br[mir() ? G.br.length - 1 - r[0] : r[0]]; if (b) { b.state = r[1]; b.t = r[2]; b.gap = r[3]; } }
    if (m.sh) {
      const s = G.shrine, f = m.sh, fl = v => (v >= 0 ? MT(v) : v);
      s.next = f[0]; s.owner = fl(f[1]); s.candidate = fl(f[2]); s.pulse = f[3]; s.lastAward = fl(f[4]);
      s.awards = mir() ? [f[6], f[5]] : [f[5], f[6]]; s.ctrl = mir() ? -f[7] : f[7]; s.held = mir() ? [f[9], f[8]] : [f[8], f[9]];
      s.shock = f[10]; s.state = f[11]; s.lost = fl(f[12]);
    }
    if (Number.isFinite(m.tm)) G.t = m.tm;
    if (m.cd) for (const id of Object.keys(m.cd)) if (Object.prototype.hasOwnProperty.call(G.cool[0], id)) G.cool[0][id] = m.cd[id];
    if (m.rg) { G.rage = mir() ? [m.rg[1], m.rg[0]] : [m.rg[0], m.rg[1]]; G.finalOn = !!m.rg[2]; }
    if (m.st) { const sw = v => (mir() ? [v[1], v[0]] : v); G.stats = { runes: sw(m.st.runes), obelisks: sw(m.st.obelisks), crystal: sw(m.st.crystal) }; }
    for (const f of m.fx || []) {
      const o = { k: f.k, l: f.l };
      if (f.k === 'c') Object.assign(o, { x: MX(f.x), y: MY(f.y), r: f.r, card: f.card, team: MT(f.team) });
      const ref = q => !q ? null : q[0] === 't' ? G.tw[pm.towerMap[q[1]]] : q[0] === 'u' ? pm.units.get(q[1]) || null : { x: MX(q[1]), y: MY(q[2]) };
      if (f.a) o.a = ref(f.a); if (f.b) o.b = ref(f.b);
      if ((f.k === 'l' || f.k === 'm') && (!o.a || !o.b)) continue;
      G.fx.push(o);
    }
    for (const e of m.ev || []) { const o = { ...e }; if ('team' in o) o.team = MT(o.team); if ('x' in o) o.x = MX(o.x); if ('y' in o) o.y = MY(o.y); G.ev.push(o); }
    pm.k = m.k; pm.lag = Date.now() - m.at; pm.lagMax = Math.max(pm.lagMax || 0, pm.lag);
    if (!pm.started) { pm.started = true; hud(); }
  }
  function onAck(m) {
    const p = P.match.pending.get(m.n); P.match.pending.delete(m.n);
    if (!m.ok && m.why !== 'dup' && p && G) {
      if (Object.prototype.hasOwnProperty.call(G.cool[0], p.id) && Math.abs(G.cool[0][p.id] - p.cd) < .5) G.cool[0][p.id] = p.prev;
      if (typeof hint === 'function') hint('Сервер отклонил призыв — попробуй ещё раз');
      if (typeof upd === 'function') upd();
    }
  }
  const NET = {
    cast(slot, id, p) {
      const pm = P.match; if (!pm || !G || G.done) return false;
      if (pm.paused) { if (typeof hint === 'function') hint('Бой на паузе — ждём соперника'); return false; }
      if (!pm.goAt || performance.now() < pm.goAt) { if (typeof hint === 'function') hint('Бой ещё не начался'); return false; }
      if (N.conn !== 'online') { if (typeof hint === 'function') hint('Нет соединения с сервером'); return false; }
      const n = ++pm.seq, prev = G.cool[0][id];
      N.send({ t: 'cast', n, s: slot, x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 });
      const cd = CD[id] * (G.t <= FINAL || G.rage[0] > 0 ? .5 : 1);
      G.cool[0][id] = cd; pm.pending.set(n, { id, cd, prev, at: performance.now() });   // предсказание: руна сразу уходит на перезарядку
      if (typeof sound === 'function') sound('tap');
      return true;
    },
    frame(now) {
      const pm = P.match; if (!pm) return;
      const dt = Math.min(.1, Math.max(0, (now - pm.lastFrame) / 1000)); pm.lastFrame = now;
      G.alpha = pm.snapAt ? Math.min(1, (performance.now() - pm.snapAt) / pm.gap) : 1;
      if (G.fx.length) { for (const f of G.fx) f.l -= dt; G.fx = G.fx.filter(f => f.l > 0); }
      if (pm.foeGraceAt && !pm.foeOnline) hud();
    },
    menu(on) { const pmn = $('#pausemenu'); if (pmn) pmn.hidden = !on; const q = $('#quit'); if (q) { q.textContent = 'Сдаться'; q.dataset.confirm = ''; } const r = $('#resume'); if (r) r.textContent = 'Вернуться в бой'; },
    forfeit() { N.send({ t: 'forfeit' }); const pmn = $('#pausemenu'); if (pmn) pmn.hidden = true; },
    left() { cleanupMatch(); }
  };
  function countdown(ms) {
    const pm = P.match; if (!pm) return;
    pm.goAt = performance.now() + ms;
    let el = $('#pvp-count'); if (!el) { el = document.createElement('div'); el.id = 'pvp-count'; el.setAttribute('aria-live', 'assertive'); ($('#game') || document.body).appendChild(el); }
    el.hidden = false;
    const tick = () => {
      const left = pm.goAt - performance.now();
      if (!P.match || P.match !== pm) { el.hidden = true; return; }
      if (left <= -700) { el.hidden = true; return; }
      const txt = left > 0 ? String(Math.ceil(left / 1000)) : 'В БОЙ!';
      if (el.textContent !== txt) { el.textContent = txt; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); if (typeof sound === 'function') sound(left > 0 ? 'tap' : 'start'); }
      requestAnimationFrame(tick);
    };
    tick();
  }
  /* Полоска сети в бою: соперник, его связь, пинг; оверлей паузы при обрыве. */
  function hud() {
    const pm = P.match, game = $('#game');
    let el = $('#pvp-hud');
    if (!pm || !game || game.hidden) { if (el) el.hidden = true; return; }
    if (!el) { el = document.createElement('div'); el.id = 'pvp-hud'; game.appendChild(el); }
    el.hidden = false;
    const foeOk = pm.foeOnline !== false, meOk = N.conn === 'online';
    el.innerHTML = `<span class="ph-foe">${avatar(pm.foe && pm.foe.av)}<b>${esc(pm.foe ? pm.foe.name : 'Соперник')}</b></span><span class="ph-net" data-ok="${meOk && foeOk ? 1 : 0}"><i></i>${meOk ? (N.rtt ? N.rtt + ' мс' : 'онлайн') : 'нет связи'}</span>`;
    let ov = $('#pvp-pause');
    const show = !meOk || pm.paused || !foeOk;
    if (!ov) { ov = document.createElement('div'); ov.id = 'pvp-pause'; ov.setAttribute('role', 'status'); game.appendChild(ov); }
    ov.hidden = !show || !!(G && G.done);
    if (show) {
      const left = pm.foeGraceAt ? Math.max(0, Math.ceil(pm.foeGrace - (performance.now() - pm.foeGraceAt) / 1000)) : 0;
      ov.innerHTML = !meOk ? `<div><span class="pvp-orb spin">${ic('crystal')}</span><b>Соединение потеряно</b><small>Переподключаемся… Бой на паузе, твоё место сохранено.</small></div>`
        : `<div><span class="pvp-orb spin">${ic('crystal')}</span><b>Соперник переподключается</b><small>Бой на паузе${left ? ` · ждём ещё ${left} с` : ''}. Если он не вернётся, победа будет твоей.</small></div>`;
    }
  }
  const REASON = {
    core: w => (w ? 'Ядро соперника разрушено' : 'Твоё ядро разрушено'), core0: w => (w ? 'Ядро соперника разрушено' : 'Твоё ядро разрушено'), core1: w => (w ? 'Ядро соперника разрушено' : 'Твоё ядро разрушено'),
    time: (w, d) => (d ? 'Время вышло · ядра равны' : w ? 'Время вышло · твоё ядро крепче' : 'Время вышло · ядро соперника крепче'),
    forfeit: w => (w ? 'Соперник сдался' : 'Ты сдался'), left: w => (w ? 'Соперник покинул бой' : 'Ты покинул бой'),
    disconnect: w => (w ? 'Соперник не вернулся в бой' : 'Связь потеряна слишком надолго'), abandoned: () => 'Оба игрока отключились'
  };
  function finish(m) {
    const pm = P.match; if (!pm) return;
    const win = m.winner === m.side, draw = m.winner < 0;
    if (G && G.net) { G.done = 1; G.result = draw ? 0 : win ? 1 : -1; }
    const sw = v => (m.side === 1 ? [v[1], v[0]] : v);
    const hp = sw(m.hp), st = m.stats || { runes: [0, 0], obelisks: [0, 0] }, runes = sw(st.runes), obel = sw(st.obelisks), aw = sw(m.awards || [0, 0]);
    const reason = (REASON[m.reason] || REASON.core)(win, draw);
    P.view = 'result'; P.result = m;
    setTimeout(() => {
      let el = $('#pvp-result'); if (!el) { el = document.createElement('div'); el.id = 'pvp-result'; ($('#game') || document.body).appendChild(el); el.addEventListener('click', onResultClick); }
      el.hidden = false; el.dataset.r = draw ? 'draw' : win ? 'win' : 'loss';
      el.innerHTML = `<div class="pvp-res-card"><small>ДУЭЛЬ С ДРУГОМ</small><h2>${draw ? 'Ничья' : win ? 'Победа!' : 'Поражение'}</h2><p class="pvp-reason">${esc(reason)}</p>
        <div class="pvp-res-vs"><div>${avatar(me().av)}<b>${esc(me().name)}</b><em>${hp[0]}%</em></div><span>VS</span><div>${avatar(pm.foe && pm.foe.av)}<b>${esc(pm.foe ? pm.foe.name : 'Соперник')}</b><em>${hp[1]}%</em></div></div>
        <dl class="pvp-res-stats"><div><dt>Руны</dt><dd>${runes[0]} : ${runes[1]}</dd></div><div><dt>Обелиски</dt><dd>${obel[0]} : ${obel[1]}</dd></div><div><dt>Хранители</dt><dd>${aw[0]} : ${aw[1]}</dd></div></dl>
        <p class="pvp-fine">${ic('info')}Дружеский бой: кубки и награды не начисляются.</p>
        <button type="button" class="claim pvp-wide" data-act="rematch" ${P.closedReason ? 'disabled' : ''}>${ic('restore')} Реванш</button>
        <button type="button" class="pvp-btn pvp-wide" data-act="exit">В меню</button></div>`;
    }, (typeof RESULT_DELAY === 'number' ? RESULT_DELAY : 2500));
    hud();
  }
  function onResultClick(e) {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const el = $('#pvp-result'); if (el) el.hidden = true;
    if (b.dataset.act === 'rematch') { P.view = 'lobby'; leaveBattleView(); openUI('lobby'); return; }
    N.send({ t: 'leave' }); P.room = null; ss.del('cd-pvp-room'); P.view = 'closed'; leaveBattleView(); N.close();
  }
  function leaveBattleView() { if (G && G.net && typeof leaveBattle === 'function') leaveBattle(); else cleanupMatch(); }
  function cleanupMatch() {
    const pm = P.match; if (!pm) return;
    if (pm.prevWorld && window.CDRoyal && CDRoyal.select) CDRoyal.select(pm.prevWorld);
    P.match = null; document.body.classList.remove('pvp-battle');
    ['#pvp-hud', '#pvp-pause', '#pvp-count'].forEach(s => { const el = $(s); if (el) el.hidden = true; });
    if (P.view === 'match') { P.view = P.room ? 'lobby' : 'closed'; if (P.room) openUI('lobby'); }
    P.closedReason = '';
  }

  /* ------------------------------------------------------------------ кнопка в меню и приглашение по ссылке */
  function addEntry() {
    const play = $('#play'); if (!play || $('#friend')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.id = 'friend'; b.className = 'friend-btn';
    b.innerHTML = `${ic('swords')}<span>Играть с другом</span><small>1 на 1</small>`;
    b.addEventListener('click', () => { if (typeof sound === 'function') sound('tap'); openUI(); });
    const wrap = play.closest('.play-wrap') || play;
    wrap.insertAdjacentElement('afterend', b);
  }
  function boot() {
    addEntry();
    const id = new URLSearchParams(location.search).get('room');
    const saved = ss.get('cd-pvp-room');
    if (id && roomFromText(id)) { P.pendingJoin = roomFromText(id); openUI('joining'); }
    else if (saved && N.token) { mount(); N.open(); }   // перезагрузка страницы: вернуться в свою комнату или бой
  }
  window.CDPvp = { open: openUI, state: () => ({ view: P.view, conn: N.conn, room: P.room, side: P.side, match: !!P.match, rtt: N.rtt, seq: P.match ? P.match.seq : 0, k: P.match ? P.match.k : 0, lag: P.match ? P.match.lag : 0, lagMax: P.match ? P.match.lagMax : 0 }), _net: N, _P: P };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
})();
