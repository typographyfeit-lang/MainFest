'use strict';
/* Crystal Dominion — сервер режима «Играть с другом» (1 на 1).
   Node.js 18+, без внешних зависимостей: HTTP + WebSocket (RFC 6455) на встроенных модулях.
   Сервер — единственный источник истины: он считает бой (тот же game.js), проверяет команды,
   ведёт таймер, здоровье, перезарядки и определяет победителя. Клиенты присылают только
   «призвать руну N в точку (x, y)» и получают изменения состояния 15 раз в секунду.

   Переменные окружения (см. .env.example):
     PORT             порт (Render задаёт сам)
     ALLOWED_ORIGINS  список разрешённых origin через запятую, напр. https://typographyfeit-lang.github.io
     GAME_FILE        путь к game.js (по умолчанию ./game.js рядом с сервером)
     MAX_ROOMS        предел одновременных комнат (по умолчанию 300)
     ROOMS_PER_IP     новых комнат в минуту с одного IP (по умолчанию 6)
*/
const http = require('http');
const crypto = require('crypto');
const path = require('path');
const { loadGame } = require('./pvp-sim-65.js');

const PORT = Number(process.env.PORT) || 8787;
const ORIGINS = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
const MAX_ROOMS = Number(process.env.MAX_ROOMS) || 300;
const ROOMS_PER_IP = Number(process.env.ROOMS_PER_IP) || 6;   // новых комнат в минуту с одного адреса
const GAME_FILE = process.env.GAME_FILE || path.join(__dirname, 'game.js');
const PROTO = 1;

const SCALE = Math.max(.01, Number(process.env.PVP_TIMERS_SCALE) || 1);   // только для тестов: ускорить таймеры очистки
const T = {
  lobbyIdle: 30 * 60e3,        // комната без матча живёт 30 минут
  ownerGone: 2 * 60e3,         // владелец отключился в лобби: комната закрывается через 2 минуты
  guestGone: 60e3,             // гость отключился в лобби: место освобождается через минуту
  matchGrace: 25e3,            // отключение в бою: бой на паузе до 25 с на игрока за матч, затем поражение
  afterEnd: 90e3,              // завершённая комната удаляется через 90 с
  closedMemory: 10 * 60e3      // закрытые комнаты помним 10 минут, чтобы старая ссылка показала «закрыта»
};
for (const k of Object.keys(T)) if (k !== 'matchGrace') T[k] *= SCALE;
const SNAP_EVERY = 2;          // шаг боя 1/30 с, снимок каждые 2 шага → 15 Гц
const MAX_MSG = 4096;

const P = loadGame(GAME_FILE);
const rooms = new Map();       // id → room
const closed = new Map();      // id → { reason, at }
const sessions = new Map();    // token → { pid, name, av, room, sock, seenAt }
const ipCreates = new Map();   // ip → [timestamps]
const metrics = { started: Date.now(), matches: 0, finished: 0, msgsIn: 0, msgsOut: 0, bytesOut: 0, rejects: 0 };

const now = () => Date.now();
const newId = (bytes = 9) => crypto.randomBytes(bytes).toString('base64url');
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);
const r1 = n => Math.round(n * 10) / 10;
const r2 = n => Math.round(n * 100) / 100;

/* ------------------------------------------------------------------ WebSocket (RFC 6455) */
function acceptKey(key) { return crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64'); }
function frame(payload, op = 1) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  const len = data.length;
  const head = len < 126 ? Buffer.from([0x80 | op, len]) : len < 65536 ? Buffer.from([0x80 | op, 126, len >> 8, len & 255]) : null;
  if (!head) throw new Error('frame too large');
  return Buffer.concat([head, data]);
}
class Sock {
  constructor(socket, ip) {
    this.s = socket; this.ip = ip; this.buf = Buffer.alloc(0); this.open = true; this.frag = null;
    this.alive = true; this.lastMsg = now(); this.bucket = 30; this.bucketAt = now(); this.onmsg = null; this.onclose = null;
    socket.setNoDelay(true);
    socket.on('data', d => this.read(d));
    socket.on('close', () => this.closed());
    socket.on('error', () => this.closed());
  }
  read(d) {
    this.buf = Buffer.concat([this.buf, d]);
    if (this.buf.length > MAX_MSG * 4) return this.close(1009);
    for (;;) {
      if (this.buf.length < 2) return;
      const b0 = this.buf[0], b1 = this.buf[1], fin = b0 & 0x80, op = b0 & 15, masked = b1 & 0x80;
      let len = b1 & 127, off = 2;
      if (!masked) return this.close(1002);                 // клиент обязан маскировать
      if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) return this.close(1009);
      if (len > MAX_MSG) return this.close(1009);
      if (this.buf.length < off + 4 + len) return;
      const mask = this.buf.subarray(off, off + 4), data = Buffer.from(this.buf.subarray(off + 4, off + 4 + len));
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
      this.buf = this.buf.subarray(off + 4 + len);
      if (op === 8) return this.close(1000);
      if (op === 9) { this.raw(frame(data, 10)); continue; }
      if (op === 10) { this.alive = true; this.lastMsg = now(); continue; }
      if (op === 0) { if (!this.frag) return this.close(1002); this.frag.push(data); if (fin) { const all = Buffer.concat(this.frag); this.frag = null; this.deliver(all); } continue; }
      if (op === 1) { if (!fin) { this.frag = [data]; continue; } this.deliver(data); continue; }
      return this.close(1003);                              // двоичные кадры не используются
    }
  }
  deliver(data) {
    this.alive = true; this.lastMsg = now();
    const t = now();                                        // ограничение частоты: 30 сообщений, +20 в секунду
    this.bucket = Math.min(30, this.bucket + (t - this.bucketAt) / 50); this.bucketAt = t;
    if ((this.bucket -= 1) < 0) { metrics.rejects++; this.send({ t: 'err', code: 'rate' }); if (this.bucket < -40) this.close(1008); return; }
    if (data.length > MAX_MSG) return;
    let msg; try { msg = JSON.parse(data.toString('utf8')); } catch (_) { metrics.rejects++; return; }
    if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') { metrics.rejects++; return; }
    metrics.msgsIn++;
    if (this.onmsg) this.onmsg(msg);
  }
  raw(b) { if (this.open && this.s.writable) { this.s.write(b); metrics.bytesOut += b.length; } }
  send(obj) { if (!this.open) return; const s = JSON.stringify(obj); metrics.msgsOut++; this.raw(frame(s)); }
  close(code = 1000) {
    if (!this.open) return;
    try { const b = Buffer.alloc(2); b.writeUInt16BE(code); this.s.write(frame(b, 8)); } catch (_) {}
    this.s.end(); setTimeout(() => this.s.destroy(), 1000).unref(); this.closed();
  }
  closed() { if (!this.open) return; this.open = false; if (this.onclose) this.onclose(); }
}

/* ------------------------------------------------------------------ комнаты */
function publicRoom(room) {
  return {
    id: room.id, state: room.state, arena: room.arena, owner: room.owner,
    players: room.players.map(p => ({ pid: p.pid, name: p.name, av: p.av, ready: !!p.ready, online: !!(p.sess && p.sess.sock && p.sess.sock.open), owner: p.pid === room.owner }))
  };
}
function broadcastRoom(room) { const pub = publicRoom(room); for (const p of room.players) sendTo(p, { t: 'room', room: pub }); }
function sendTo(p, msg) { if (p.sess && p.sess.sock) p.sess.sock.send(msg); }
function closeRoom(room, reason) {
  if (!rooms.has(room.id)) return;
  if (room.match) stopMatch(room);
  for (const p of room.players) { sendTo(p, { t: 'closed', reason }); if (p.sess && p.sess.room === room.id) p.sess.room = null; }
  rooms.delete(room.id); closed.set(room.id, { reason, at: now() });
}
const WORLDS = ['royal', 'forest', 'frost', 'ember', 'sky', 'void'];
function validDeck(d) {
  if (!Array.isArray(d) || d.length !== 4) return null;
  const set = [...new Set(d.map(String))];
  return set.length === 4 && set.every(id => P.cardIds.includes(id)) ? set : null;
}
const DEFAULT_DECK = ['guard', 'mage', 'colossus', 'meteor'];

/* ------------------------------------------------------------------ матч */
function startMatch(room) {
  const [a, b] = room.players;
  const g = P.newMatch(a.deck, b.deck);
  room.state = 'match';
  room.match = { g, tick: 0, uid: new WeakMap(), nextUid: 1, sentFx: new WeakSet(), evi: 0, base: [null, null], seq: [0, 0], paused: false, phase: 'loading', loaded: [false, false], loadUntil: now() + 20e3, goAt: 0, graceLeft: [T.matchGrace, T.matchGrace], goneAt: [0, 0], started: now(), last: process.hrtime.bigint(), acc: 0, timer: null, ending: false };
  metrics.matches++;
  for (let side = 0; side < 2; side++) {
    const me = room.players[side], foe = room.players[1 - side];
    sendTo(me, { t: 'start', side, arena: room.arena, deck: me.deck, foeDeck: foe.deck, foe: { name: foe.name, av: foe.av }, match: P.MATCH, proto: PROTO });
    sendSnap(room, side, true);
  }
  room.match.timer = setInterval(() => matchTick(room), 1000 / 60);
}
function stopMatch(room) { if (room.match && room.match.timer) clearInterval(room.match.timer); if (room.match) room.match.timer = null; }

function matchTick(room) {
  const m = room.match; if (!m || m.ending) return;
  const t = process.hrtime.bigint(), dt = Math.min(.25, Number(t - m.last) / 1e9); m.last = t;
  // отключение соперника: бой стоит на паузе, пока тратится запас ожидания
  const off = room.players.map(p => !(p.sess && p.sess.sock && p.sess.sock.open));
  if (off[0] || off[1]) {
    if (!m.paused) { m.paused = true; for (const p of room.players) sendTo(p, { t: 'pause', on: true, who: off.map((o, i) => o ? room.players[i].pid : null).filter(Boolean) }); }
    for (let i = 0; i < 2; i++) if (off[i]) {
      m.graceLeft[i] -= dt * 1000;
      if (m.graceLeft[i] <= 0) { P.forfeit(m.g, i); return finishMatch(room, 'disconnect'); }
    }
    if (off[0] && off[1] && now() - Math.max(m.goneAt[0], m.goneAt[1]) > T.matchGrace) { m.g.done = 1; m.g.result = 0; return finishMatch(room, 'abandoned'); }
    return;
  }
  if (m.paused) { m.paused = false; for (const p of room.players) sendTo(p, { t: 'pause', on: false }); for (let s = 0; s < 2; s++) sendSnap(room, s, true); if (m.phase === 'countdown') goSignal(room); }
  // оба клиента загрузили арену (или прошло 20 с) → общий отсчёт 3 с → бой
  if (m.phase === 'loading') { if ((m.loaded[0] && m.loaded[1]) || now() > m.loadUntil) { m.phase = 'countdown'; m.goAt = now() + 3000; goSignal(room); } return; }
  if (m.phase === 'countdown') { if (now() < m.goAt) return; m.phase = 'live'; m.last = process.hrtime.bigint(); m.acc = 0; return; }
  m.acc += dt;
  while (m.acc >= P.FIXED) {
    m.acc -= P.FIXED; m.tick++;
    const done = P.step(m.g);
    if (done) return finishMatch(room, m.g.reason || 'core');
    if (m.tick % SNAP_EVERY === 0) { const extra = collectNew(m); for (let s = 0; s < 2; s++) sendSnap(room, s, false, extra); }
  }
}

function goSignal(room) { const m = room.match; for (const p of room.players) sendTo(p, { t: 'go', in: Math.max(0, m.goAt - now()) }); }
function uidOf(m, u) { let id = m.uid.get(u); if (!id) { id = m.nextUid++; m.uid.set(u, id); } return id; }
function refOf(m, o) {
  if (!o) return null;
  const ti = m.g.tw.indexOf(o); if (ti >= 0) return ['t', ti];
  if (m.uid.has(o) || m.g.u.includes(o)) return ['u', uidOf(m, o)];
  return Number.isFinite(o.x) ? ['p', r1(o.x), r1(o.y)] : null;
}
/* Новые эффекты и события с прошлого снимка — общие для обоих игроков. */
function collectNew(m) {
  const g = m.g, fx = [], ev = [];
  for (const u of g.u) uidOf(m, u);                    // юниты получают номер до ссылок на них
  for (const f of g.fx) if (!m.sentFx.has(f)) {
    m.sentFx.add(f);
    const o = { k: f.k, l: r2(f.l) };
    if (f.k === 'c') Object.assign(o, { x: r1(f.x), y: r1(f.y), r: f.r, card: f.card, team: f.team });
    const a = refOf(m, f.a), b = refOf(m, f.b); if (a) o.a = a; if (b) o.b = b;
    fx.push(o);
  }
  while (m.evi < g.ev.length) ev.push(g.ev[m.evi++]);
  return { fx, ev };
}

const UF = ['x', 'y', 'hp', 'max', 'moving', 'attackSeq', 'targetX', 'targetY', 'attacking', 's', 'freezeT', 'rallyT'];
function unitRow(u) { return [r1(u.x), r1(u.y), Math.round(u.hp), Math.round(u.max), u.moving ? 1 : 0, u.attackSeq | 0, Number.isFinite(u.targetX) ? r1(u.targetX) : null, Number.isFinite(u.targetY) ? r1(u.targetY) : null, u.attacking ? 1 : 0, u.s || 0, u.freezeT > 0 ? 1 : 0, u.rallyT > 0 ? 1 : 0]; }
function shrineRow(s) { return [r2(s.next), s.owner, s.candidate, r2(s.pulse), s.lastAward, s.awards[0], s.awards[1], r2(s.ctrl), r2(s.held[0]), r2(s.held[1]), r2(s.shock), s.state, s.lost]; }
/* Снимок для стороны side: только изменившиеся поля относительно того, что эта сторона уже получила. */
function sendSnap(room, side, full, extra) {
  const m = room.match, g = m.g, p = room.players[side];
  if (!p.sess || !p.sess.sock || !p.sess.sock.open) { m.base[side] = null; return; }
  if (full || !m.base[side]) m.base[side] = { u: new Map(), tw: [], br: [], sh: null, t: null, cool: '', rage: '', stats: '' };
  const B = m.base[side], msg = { t: 's', k: m.tick, at: now() };
  const seen = new Set(), add = [], upd = [];
  for (const u of g.u) {
    const id = uidOf(m, u), row = unitRow(u); seen.add(id);
    const prev = B.u.get(id);
    if (!prev) { add.push([id, u.id, u.team, u.bonus ? 1 : 0, ...row]); B.u.set(id, row); continue; }
    const d = [id]; let changed = false;
    for (let i = 0; i < row.length; i++) if (row[i] !== prev[i]) { d.push(i, row[i]); changed = true; }
    if (changed) { upd.push(d); B.u.set(id, row); }
  }
  const gone = []; for (const id of B.u.keys()) if (!seen.has(id)) { gone.push(id); B.u.delete(id); }
  if (add.length) msg.a = add; if (upd.length) msg.u = upd; if (gone.length) msg.g = gone;
  const tw = []; g.tw.forEach((t, i) => { const row = [Math.round(t.hp), t.max, t.down ? 1 : 0]; if (!B.tw[i] || B.tw[i].join() !== row.join()) { tw.push([i, ...row]); B.tw[i] = row; } });
  if (tw.length) msg.tw = tw;
  const br = []; g.br.forEach((b, i) => { const row = [b.state, r2(b.t), r2(b.gap || 0)]; if (!B.br[i] || B.br[i].join() !== row.join()) { br.push([i, ...row]); B.br[i] = row; } });
  if (br.length) msg.br = br;
  const sh = shrineRow(g.shrine); if (!B.sh || B.sh.join() !== sh.join()) { msg.sh = sh; B.sh = sh; }
  const tt = r1(g.t); if (tt !== B.t) { msg.tm = tt; B.t = tt; }
  const cool = g.cool[side], cs = Object.keys(cool).map(id => r1(cool[id])).join(); if (cs !== B.cool) { msg.cd = Object.fromEntries(Object.keys(cool).map(id => [id, r1(cool[id])])); B.cool = cs; }
  const rg = g.rage.map(r1).join() + '|' + (g.finalOn ? 1 : 0); if (rg !== B.rage) { msg.rg = [r1(g.rage[0]), r1(g.rage[1]), g.finalOn ? 1 : 0]; B.rage = rg; }
  const st = JSON.stringify(g.stats); if (st !== B.stats) { msg.st = g.stats; B.stats = st; }
  if (extra) { if (extra.fx.length) msg.fx = extra.fx; if (extra.ev.length) msg.ev = extra.ev; }
  if (full) { msg.full = 1; msg.ack = m.seq[side]; }
  p.sess.sock.send(msg);
}

function finishMatch(room, reason) {
  const m = room.match; if (!m || m.ending) return;
  m.ending = true; stopMatch(room);
  const extra = collectNew(m); for (let s = 0; s < 2; s++) sendSnap(room, s, false, extra);
  const g = m.g, winner = g.result > 0 ? 0 : g.result < 0 ? 1 : -1;
  const summary = { winner, reason, hp: [0, 1].map(team => { const c = g.tw.find(t => t.team === team && t.king); return Math.max(0, Math.round(c.hp / c.max * 100)); }), stats: g.stats, awards: g.shrine.awards, time: Math.round((now() - m.started) / 1000) };
  room.state = 'ended'; room.endedAt = now(); metrics.finished++;
  for (let side = 0; side < 2; side++) sendTo(room.players[side], { t: 'end', side, ...summary });
  for (const p of room.players) p.ready = false;
  room.match = null;
  broadcastRoom(room);
}

/* ------------------------------------------------------------------ протокол */
function handle(sock, msg) {
  const sess = sock.sess;
  if (msg.t === 'ping') return sock.send({ t: 'pong', c: msg.c, s: now() });
  if (msg.t === 'hello') {
    if (msg.proto !== PROTO) return sock.send({ t: 'err', code: 'proto' });
    let s = typeof msg.token === 'string' && sessions.get(msg.token);
    if (s && s.sock && s.sock !== sock && s.sock.open) s.sock.close(4001);   // та же сессия открыта в другой вкладке
    if (!s) { const token = newId(18); s = { token, pid: newId(6), room: null }; sessions.set(token, s); }
    s.name = clean(msg.name, 18) || 'Хранитель'; s.av = clean(msg.av, 24); s.sock = sock; s.seenAt = now(); sock.sess = s;
    sock.send({ t: 'welcome', token: s.token, pid: s.pid });
    const room = s.room && rooms.get(s.room);
    if (room) {
      const p = room.players.find(x => x.pid === s.pid); if (p) { p.sess = s; p.name = s.name; p.goneAt = 0; }
      if (room.match) { const side = room.players.indexOf(p); room.match.goneAt[side] = 0; const foe = room.players[1 - side];
        sock.send({ t: 'start', side, arena: room.arena, deck: p.deck, foeDeck: foe.deck, foe: { name: foe.name, av: foe.av }, match: P.MATCH, proto: PROTO, resume: 1 });
        sendSnap(room, side, true); sendTo(foe, { t: 'opp', online: true }); }
      broadcastRoom(room);
    }
    return;
  }
  if (!sess) return sock.send({ t: 'err', code: 'hello' });
  sess.seenAt = now();
  const room = sess.room && rooms.get(sess.room);
  const me = room && room.players.find(p => p.pid === sess.pid);

  switch (msg.t) {
    case 'create': {
      if (room) leaveRoom(sess, 'left');
      if (rooms.size >= MAX_ROOMS) return sock.send({ t: 'err', code: 'busy' });
      const list = (ipCreates.get(sock.ip) || []).filter(x => now() - x < 60e3);
      if (list.length >= ROOMS_PER_IP) return sock.send({ t: 'err', code: 'rate' });
      list.push(now()); ipCreates.set(sock.ip, list);
      const id = newId(9);
      const r = { id, state: 'lobby', owner: sess.pid, arena: WORLDS.includes(msg.arena) ? msg.arena : 'royal', players: [], created: now(), touched: now(), match: null };
      r.players.push({ pid: sess.pid, name: sess.name, av: sess.av, deck: validDeck(msg.deck) || DEFAULT_DECK, ready: false, sess });
      rooms.set(id, r); sess.room = id;
      return broadcastRoom(r);
    }
    case 'peek': {   // проверить ссылку до входа
      const id = clean(msg.id, 24), r = rooms.get(id);
      if (!r) return sock.send({ t: 'peek', id, ok: false, code: closed.has(id) ? 'closed' : 'notfound' });
      const inIt = r.players.some(p => p.pid === sess.pid);
      if (!inIt && r.players.length >= 2) return sock.send({ t: 'peek', id, ok: false, code: 'full' });
      if (!inIt && r.state !== 'lobby') return sock.send({ t: 'peek', id, ok: false, code: 'started' });
      const host = r.players.find(p => p.pid === r.owner);
      return sock.send({ t: 'peek', id, ok: true, host: host ? { name: host.name, av: host.av } : null, arena: r.arena, mine: inIt });
    }
    case 'join': {
      const id = clean(msg.id, 24), r = rooms.get(id);
      if (!r) return sock.send({ t: 'err', code: closed.has(id) ? 'closed' : 'notfound' });
      if (r.players.some(p => p.pid === sess.pid)) { sess.room = id; return broadcastRoom(r); }
      if (r.players.length >= 2) return sock.send({ t: 'err', code: 'full' });
      if (r.state !== 'lobby') return sock.send({ t: 'err', code: 'started' });
      if (room && room !== r) leaveRoom(sess, 'left');
      r.players.push({ pid: sess.pid, name: sess.name, av: sess.av, deck: validDeck(msg.deck) || DEFAULT_DECK, ready: false, sess });
      sess.room = id; r.touched = now();
      return broadcastRoom(r);
    }
    case 'deck': { if (!me || room.state === 'match') return; const d = validDeck(msg.deck); if (d) { me.deck = d; me.ready = false; broadcastRoom(room); } return; }
    case 'ready': { if (!me || room.state === 'match') return; me.ready = !!msg.v; room.touched = now(); if (room.state === 'ended') room.state = 'lobby'; return broadcastRoom(room); }
    case 'arena': {
      if (!me || room.owner !== sess.pid || room.state === 'match' || !WORLDS.includes(msg.arena)) return;
      room.arena = msg.arena; for (const p of room.players) p.ready = false;   // смена арены сбрасывает готовность обоих
      return broadcastRoom(room);
    }
    case 'start': {
      if (!me) return;
      if (room.owner !== sess.pid) return sock.send({ t: 'err', code: 'notowner' });
      if (room.players.length < 2) return sock.send({ t: 'err', code: 'nofoe' });
      if (!room.players.every(p => p.ready && p.sess && p.sess.sock && p.sess.sock.open)) return sock.send({ t: 'err', code: 'notready' });
      if (room.state === 'match') return;
      return startMatch(room);
    }
    case 'loaded': {
      if (!me || !room.match) return;
      const m = room.match, side = room.players.indexOf(me); m.loaded[side] = true;
      sendSnap(room, side, true);   // клиент построил арену только сейчас: всё, что пришло раньше, могло потеряться
      if (m.phase === 'countdown' && now() < m.goAt) sock.send({ t: 'go', in: m.goAt - now() });
      else if (m.phase === 'live') sock.send({ t: 'go', in: 0 });
      return;
    }
    case 'cast': {
      if (!me || !room.match || room.match.paused || room.match.phase !== 'live') return;
      const m = room.match, side = room.players.indexOf(me), n = msg.n | 0;
      if (n <= m.seq[side]) return sock.send({ t: 'ack', n, ok: false, why: 'dup' });       // повтор команды не выполняется
      m.seq[side] = n;
      const slot = msg.s | 0, id = me.deck[slot], x = Number(msg.x), y = Number(msg.y);
      if (!id || !(slot >= 0 && slot < 4) || !Number.isFinite(x) || !Number.isFinite(y)) { metrics.rejects++; return sock.send({ t: 'ack', n, ok: false, why: 'bad' }); }
      // команда приходит в координатах игрока (своя сторона снизу); для второй стороны переворачиваем
      const sx = side ? P.W - x : x, sy = side ? P.H - y : y;
      const ok = P.cast(m.g, side, id, sx, sy);
      if (!ok) metrics.rejects++;
      return sock.send(ok ? { t: 'ack', n, ok } : { t: 'ack', n, ok, why: 'rule', cd: Object.fromEntries(Object.entries(m.g.cool[side]).map(([k, v]) => [k, r1(v)])) });
    }
    case 'forfeit': { if (!me || !room.match) return; P.forfeit(room.match.g, room.players.indexOf(me)); return finishMatch(room, 'forfeit'); }
    case 'leave': return leaveRoom(sess, 'left');
    case 'cancel': { if (room && room.owner === sess.pid) closeRoom(room, 'cancelled'); return; }
    default: metrics.rejects++;
  }
}

function leaveRoom(sess, why) {
  const room = sess.room && rooms.get(sess.room); sess.room = null;
  if (!room) return;
  const idx = room.players.findIndex(p => p.pid === sess.pid); if (idx < 0) return;
  if (room.match) { P.forfeit(room.match.g, idx); finishMatch(room, 'left'); }
  if (room.owner === sess.pid) return closeRoom(room, why === 'left' ? 'ownerleft' : why);
  room.players.splice(idx, 1);
  for (const p of room.players) p.ready = false;
  if (room.state === 'ended') room.state = 'lobby';
  broadcastRoom(room);
}

function onClose(sock) {
  const s = sock.sess; if (!s || s.sock !== sock) return;
  s.seenAt = now();
  const room = s.room && rooms.get(s.room); if (!room) return;
  const p = room.players.find(x => x.pid === s.pid); if (!p) return;
  p.goneAt = now();
  if (room.match) { const side = room.players.indexOf(p); room.match.goneAt[side] = now(); sendTo(room.players[1 - side], { t: 'opp', online: false, grace: Math.round(room.match.graceLeft[side] / 1000) }); }
  broadcastRoom(room);
}

/* ------------------------------------------------------------------ очистка */
setInterval(() => {
  const t = now();
  for (const room of [...rooms.values()]) {
    if (room.match) continue;
    const off = room.players.filter(p => !(p.sess && p.sess.sock && p.sess.sock.open));
    const owner = room.players.find(p => p.pid === room.owner);
    if (room.state === 'ended' && t - room.endedAt > T.afterEnd && off.length === room.players.length) { closeRoom(room, 'finished'); continue; }
    if (owner && off.includes(owner) && t - (owner.goneAt || t) > T.ownerGone) { closeRoom(room, 'ownergone'); continue; }
    for (const p of off) if (p !== owner && t - (p.goneAt || t) > T.guestGone) { const i = room.players.indexOf(p); room.players.splice(i, 1); if (p.sess && p.sess.room === room.id) p.sess.room = null; for (const q of room.players) q.ready = false; broadcastRoom(room); }
    if (t - Math.max(room.touched, room.created) > T.lobbyIdle) closeRoom(room, 'expired');
  }
  for (const [id, c] of closed) if (t - c.at > T.closedMemory) closed.delete(id);
  for (const [k, s] of sessions) if ((!s.sock || !s.sock.open) && !s.room && t - s.seenAt > 15 * 60e3) sessions.delete(k);
  for (const [ip, list] of ipCreates) if (!list.some(x => t - x < 60e3)) ipCreates.delete(ip);
}, Math.max(200, 5000 * SCALE)).unref();

/* ------------------------------------------------------------------ HTTP */
// 5.1: our own app shells load the game from inside the app, so their page address is not a website.
const APP_ORIGINS = ['game://app', 'https://appassets.androidplatform.net'];
const originOk = o => { const v = String(o || '').replace(/\/$/, ''); return !ORIGINS.length || ORIGINS.includes(v) || APP_ORIGINS.includes(v); };
const server = http.createServer((req, res) => {
  const o = req.headers.origin;
  if (o && originOk(o)) res.setHeader('Access-Control-Allow-Origin', o);
  if (req.url === '/health' || req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ ok: true, service: 'crystal-dominion-pvp', proto: PROTO, rooms: rooms.size, matches: [...rooms.values()].filter(r => r.match).length, sessions: sessions.size, uptime: Math.round((now() - metrics.started) / 1000), mem: Math.round(process.memoryUsage().heapUsed / 1048576), ...metrics }));
  }
  res.writeHead(404); res.end();
});
server.on('upgrade', (req, socket) => {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const key = req.headers['sec-websocket-key'];
  if (req.url.split('?')[0] !== '/ws' || !key || String(req.headers.upgrade).toLowerCase() !== 'websocket') { socket.end('HTTP/1.1 400 Bad Request\r\n\r\n'); return; }
  if (!originOk(req.headers.origin)) { socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
  socket.write(['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', 'Sec-WebSocket-Accept: ' + acceptKey(key), '', ''].join('\r\n'));
  const sock = new Sock(socket, ip);
  sock.onmsg = msg => { try { handle(sock, msg); } catch (e) { console.error('handle', e); } };
  sock.onclose = () => onClose(sock);
});
// проверка живых соединений. Клиент шлёт ping каждые 2 с: в бою молчание дольше 6 с — обрыв
// (сеть телефона пропала без закрытия сокета), в лобби — 30 с. Плюс протокольный ping каждые 10 с.
setInterval(() => {
  const t = now();
  for (const s of sessions.values()) {
    const k = s.sock; if (!k || !k.open) continue;
    const room = s.room && rooms.get(s.room), limit = room && room.match ? 6000 : 30000;
    if (t - k.lastMsg > limit) { k.close(1001); continue; }
    if (t - k.lastMsg > 3000) k.raw(frame(Buffer.alloc(0), 9));
  }
}, 2000).unref();

server.listen(PORT, () => console.log(`Svetorun PvP server on :${PORT}; origins: ${ORIGINS.join(', ') || 'any (dev)'}`));
module.exports = { server, rooms, metrics };
