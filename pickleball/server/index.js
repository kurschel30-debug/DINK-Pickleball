// DINK! multiplayer server: serves the game, runs lobbies, matchmaking and
// server-authoritative matches over WebSockets.
import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import { Match } from '../shared/match.js';
import { cleanPersonality } from '../shared/personality.js';
import { START_RATING, tierFor, eloDelta } from '../shared/ranked.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const LB_FILE = path.join(DATA_DIR, 'leaderboard.json');
const TICK_HZ = 60;
const SNAP_EVERY = 2; // 30 snapshots per second

// ---------- HTTP ----------
const app = express();
app.disable('x-powered-by');
app.use('/shared', express.static(path.join(ROOT, 'shared')));
app.get('/vendor/three.module.js', (req, res) => res.sendFile(path.join(ROOT, 'node_modules/three/build/three.module.js')));
app.use('/vendor/addons', express.static(path.join(ROOT, 'node_modules/three/examples/jsm')));
app.use(express.static(path.join(ROOT, 'client')));
app.get('/api/health', (req, res) => res.json({ ok: true, players: clients.size, rooms: rooms.size, queues: { '1v1': queues['1v1'].length, '2v2': queues['2v2'].length } }));
app.get('/api/ranked/leaderboard', (req, res) => {
  const list = Object.values(leaderboard).filter(e => e.ranked && e.ranked.wins + e.ranked.losses > 0)
    .sort((a, b) => b.ranked.rating - a.ranked.rating).slice(0, 25)
    .map(e => ({ name: e.name, rating: Math.round(e.ranked.rating), wins: e.ranked.wins, losses: e.ranked.losses, tier: tierFor(e.ranked.rating).name }));
  res.json(list);
});
app.get('/api/ranked/me', (req, res) => {
  const key = String(req.query.key || '');
  const e = leaderboard[key];
  const r = e?.ranked || { rating: START_RATING, wins: 0, losses: 0 };
  const all = Object.values(leaderboard).filter(x => x.ranked && x.ranked.wins + x.ranked.losses > 0).sort((a, b) => b.ranked.rating - a.ranked.rating);
  const pos = e?.ranked ? all.indexOf(e) + 1 : null;
  res.json({ rating: Math.round(r.rating), wins: r.wins, losses: r.losses, tier: tierFor(r.rating), position: pos || null, players: all.length, searching: { r1v1: queues.r1v1.length, r2v2: queues.r2v2.length } });
});
app.get('/api/leaderboard', (req, res) => {
  const list = Object.values(leaderboard).sort((a, b) => b.rating - a.rating).slice(0, 25)
    .map(e => ({ name: e.name, rating: Math.round(e.rating), wins: e.wins, losses: e.losses }));
  res.json(list);
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });

// ---------- Leaderboard persistence ----------
let leaderboard = {};
try { leaderboard = JSON.parse(fs.readFileSync(LB_FILE, 'utf8')); } catch { leaderboard = {}; }
let lbTimer = null;
function saveLeaderboard() {
  clearTimeout(lbTimer);
  lbTimer = setTimeout(() => {
    try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(LB_FILE, JSON.stringify(leaderboard)); } catch (e) { console.warn('Could not save leaderboard:', e.message); }
  }, 1000);
}

// ---------- Validation ----------
function cleanName(n) {
  const s = String(n ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 16);
  return s || 'Player';
}
function cleanAvatar(a) {
  if (!a || typeof a !== 'object') return { type: 'icon', icon: '🥒', color: '#2ec4b6' };
  const out = { type: a.type === 'portrait' ? 'portrait' : 'icon', icon: String(a.icon || '🥒').slice(0, 4), color: /^#[0-9a-f]{3,8}$/i.test(a.color || '') ? a.color : '#2ec4b6' };
  if (out.type === 'portrait' && typeof a.portrait === 'string' && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(a.portrait) && a.portrait.length < 24000) out.portrait = a.portrait;
  else out.type = 'icon';
  return out;
}
function cleanLook(l) {
  if (!l || typeof l !== 'object') return null;
  const out = {};
  for (const [k, v] of Object.entries(l).slice(0, 30)) {
    if (!/^[a-zA-Z0-9]{1,20}$/.test(k)) continue;
    if (typeof v === 'string' && v.length <= 24 && /^[#a-zA-Z0-9_-]*$/.test(v)) out[k] = v;
    else if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.max(0, Math.min(20, Math.floor(v)));
    else if (typeof v === 'boolean') out[k] = v;
  }
  return out;
}
const VENUES = ['park', 'city', 'arena'];
const DIFFS = ['rookie', 'amateur', 'pro', 'legend'];

// ---------- State ----------
const clients = new Map();   // id -> client
const rooms = new Map();     // code -> room
const queues = { '1v1': [], '2v2': [], r1v1: [], r2v2: [] };
let nextId = 1;

function send(c, type, data = {}) {
  if (c.ws.readyState === 1) c.ws.send(JSON.stringify({ type, ...data }));
}

function makeCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do { code = Array.from({ length: 5 }, () => A[Math.floor(Math.random() * A.length)]).join(''); } while (rooms.has(code));
  return code;
}

function publicPlayer(c) { return c ? { id: c.id, name: c.name, avatar: c.avatar, ready: !!c.ready, host: false } : null; }

function createRoom(mode, isPrivate) {
  const room = {
    code: makeCode(), mode, isPrivate,
    size: mode === '2v2' ? 4 : 2,
    slots: [], // index -> client or null; team = index % 2 for 2v2 alternate? we use slot order [t0,t1,t0,t1]
    host: null, match: null, loop: null, aiDifficulty: 'pro', venue: VENUES[Math.floor(Math.random() * 3)],
    chat: [],
  };
  room.slots = Array(room.size).fill(null);
  rooms.set(room.code, room);
  return room;
}

const slotTeam = (room, i) => i % 2;

function roomState(room) {
  return {
    code: room.isPrivate ? room.code : null,
    mode: room.mode, isPrivate: room.isPrivate, aiDifficulty: room.aiDifficulty, venue: room.venue,
    host: room.host ? room.host.id : null,
    inMatch: !!room.match,
    slots: room.slots.map((c, i) => ({ team: slotTeam(room, i), player: publicPlayer(c) })),
  };
}

function broadcastLobby(room) {
  for (const c of room.slots) if (c) send(c, 'lobby', { room: roomState(room) });
}

function joinRoom(c, room, preferredSlot = -1) {
  leaveCurrent(c);
  let idx = preferredSlot >= 0 && !room.slots[preferredSlot] ? preferredSlot : room.slots.findIndex(s => !s);
  if (idx < 0) return send(c, 'error', { message: 'That match is full.' });
  if (room.match) return send(c, 'error', { message: 'That match has already started.' });
  room.slots[idx] = c;
  c.room = room;
  c.ready = false;
  if (!room.host) room.host = c;
  broadcastLobby(room);
  return true;
}

function leaveCurrent(c) {
  for (const q of Object.values(queues)) { const i = q.indexOf(c); if (i >= 0) q.splice(i, 1); }
  const room = c.room;
  if (!room) return;
  const idx = room.slots.indexOf(c);
  if (idx >= 0) room.slots[idx] = null;
  c.room = null;
  if (room.match) {
    const pi = room.playerMap.get(c.id);
    if (pi !== undefined) {
      if (room.ranked && !room.ended) {
        // Leaving a ranked match counts as a loss.
        const e = entryFor(c);
        e.ranked ||= { rating: START_RATING, wins: 0, losses: 0 };
        e.ranked.rating += Math.min(-10, eloDelta(e.ranked.rating, e.ranked.rating, false, e.ranked.wins + e.ranked.losses));
        e.ranked.losses++;
        saveLeaderboard();
      }
      room.match.replaceWithAI(pi, 'pro');
      room.playerMap.delete(c.id);
      for (const o of room.slots) if (o) send(o, 'notice', { text: `${c.name} left — the computer takes over.` });
    }
  }
  if (room.host === c) room.host = room.slots.find(s => s) || null;
  if (!room.slots.some(s => s)) closeRoom(room);
  else if (!room.match) broadcastLobby(room);
}

function closeRoom(room) {
  if (room.loop) clearInterval(room.loop);
  room.loop = null;
  room.match = null;
  rooms.delete(room.code);
}

function startMatch(room) {
  const humans = room.slots.filter(Boolean);
  const players = [];
  room.playerMap = new Map();
  // Players are ordered team0 first then team1 so slot 0 of each team serves first.
  const order = room.size === 4 ? [0, 2, 1, 3] : [0, 1];
  for (const i of order) {
    const c = room.slots[i];
    const team = slotTeam(room, i);
    if (c) {
      room.playerMap.set(c.id, players.length);
      players.push({ id: c.id, team, kind: 'human', name: c.name, look: c.look, avatar: c.avatar, personality: c.personality });
    } else {
      players.push({ id: 'ai' + i, team, kind: 'ai', difficulty: room.aiDifficulty, name: `CPU ${['Ace', 'Blaze', 'Echo', 'Nova'][i]}`, look: null, avatar: { type: 'icon', icon: '🤖', color: '#444' } });
    }
  }
  if (room.ranked) room.venue = 'arena';
  room.leavers = new Set();
  const match = new Match({ mode: room.size === 4 ? 'doubles' : 'singles', players, firstServer: Math.random() < 0.5 ? 0 : 1, pointPause: 2.1 });
  room.match = match;
  room.tick = 0;
  room.pendingEvents = [];
  room.ended = false;
  const startInfo = match.players.map(p => ({ id: p.id, team: p.team, name: p.name, avatar: p.avatar, look: p.look, ai: p.kind === 'ai', difficulty: p.difficulty, personality: p.personality }));
  const introSecs = players.length * 2.8 + 0.6;
  for (const c of humans) send(c, 'matchStart', { players: startInfo, yourIndex: room.playerMap.get(c.id), mode: match.mode, venue: room.venue, gamesToWin: match.gamesToWin, intro: introSecs, ranked: !!room.ranked });
  let last = Date.now() + introSecs * 1000;
  room.loop = setInterval(() => {
    if (Date.now() < last) return; // player introductions are playing on the clients
    const now = Date.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    match.update(dt);
    room.pendingEvents.push(...match.drainEvents());
    room.tick++;
    if (room.tick % SNAP_EVERY === 0) {
      const msg = JSON.stringify({ type: 'snap', s: match.snapshot(), ev: room.pendingEvents });
      room.pendingEvents = [];
      for (const c of room.slots) if (c && c.ws.readyState === 1) c.ws.send(msg);
    }
    if (match.phase === 'over' && !room.ended && match.phaseT > 0.3) endMatch(room);
  }, 1000 / TICK_HZ);
}

function endMatch(room) {
  room.ended = true;
  const m = room.match;
  const result = {
    winner: m.winner, score: m.score, games: m.games, longestRally: m.longestRally,
    players: m.players.map(p => ({ name: p.name, team: p.team, stats: p.stats, ai: p.kind === 'ai' })),
  };
  // Online ratings (Elo) for human players
  const humans = [];
  for (const c of room.slots) if (c && room.playerMap.has(c.id)) humans.push({ c, p: m.players[room.playerMap.get(c.id)] });
  const teamRating = t => {
    const hs = humans.filter(h => h.p.team === t);
    return hs.length ? hs.reduce((s, h) => s + entryFor(h.c).rating, 0) / hs.length : 1200;
  };
  if (room.ranked) {
    const rr = t => { const hs = humans.filter(h => h.p.team === t); return hs.length ? hs.reduce((s, h) => s + (entryFor(h.c).ranked?.rating ?? START_RATING), 0) / hs.length : START_RATING; };
    const t0 = rr(0), t1 = rr(1);
    for (const h of humans) {
      const e = entryFor(h.c);
      e.ranked ||= { rating: START_RATING, wins: 0, losses: 0 };
      e.name = h.c.name;
      const won = m.winner === h.p.team;
      const delta = eloDelta(e.ranked.rating, h.p.team === 0 ? t1 : t0, won, e.ranked.wins + e.ranked.losses);
      const before = tierFor(e.ranked.rating).name;
      e.ranked.rating += delta;
      if (won) e.ranked.wins++; else e.ranked.losses++;
      const tier = tierFor(e.ranked.rating);
      send(h.c, 'matchEnd', { ...result, ranked: true, yourIndex: room.playerMap.get(h.c.id), rankedDelta: delta, rankedRating: Math.round(e.ranked.rating), tier, promoted: tier.name !== before ? (delta > 0 ? 'up' : 'down') : null });
    }
    saveLeaderboard();
    setTimeout(() => { if (room.loop) clearInterval(room.loop); room.loop = null; room.match = null; for (const c of room.slots) if (c) c.room = null; rooms.delete(room.code); }, 1500);
    return;
  }
  const r0 = teamRating(0), r1 = teamRating(1);
  for (const h of humans) {
    const e = entryFor(h.c);
    const mine = h.p.team === 0 ? r0 : r1, theirs = h.p.team === 0 ? r1 : r0;
    const exp = 1 / (1 + Math.pow(10, (theirs - mine) / 400));
    const won = m.winner === h.p.team;
    const delta = Math.round(32 * ((won ? 1 : 0) - exp));
    e.rating += delta; e.name = h.c.name;
    if (won) e.wins++; else e.losses++;
    send(h.c, 'matchEnd', { ...result, yourIndex: room.playerMap.get(h.c.id), ratingDelta: delta, rating: Math.round(e.rating) });
  }
  saveLeaderboard();
  setTimeout(() => {
    if (room.loop) clearInterval(room.loop);
    room.loop = null;
    room.match = null;
    if (room.isPrivate && rooms.has(room.code)) {
      for (const c of room.slots) if (c) c.ready = false;
      broadcastLobby(room);
    } else {
      for (const c of room.slots) if (c) c.room = null;
      rooms.delete(room.code);
    }
  }, 1500);
}

function entryFor(c) {
  const key = c.key;
  if (!leaderboard[key]) leaderboard[key] = { name: c.name, rating: 1200, wins: 0, losses: 0 };
  return leaderboard[key];
}

function rankedRating(c) { return entryFor(c).ranked?.rating ?? START_RATING; }

// Ranked: pair players with the closest ratings; the allowed gap widens the longer they wait.
function tryRanked(mode) {
  const q = queues[mode];
  const need = mode === 'r2v2' ? 4 : 2;
  const now = Date.now();
  const window = c => 100 + 30 * ((now - c.queuedAt) / 1000);
  let made = true;
  while (made && q.length >= need) {
    made = false;
    const sorted = [...q].sort((a, b) => rankedRating(a) - rankedRating(b));
    for (let i = 0; i + need <= sorted.length; i++) {
      const group = sorted.slice(i, i + need);
      const spread = rankedRating(group[need - 1]) - rankedRating(group[0]);
      if (group.every(c => spread <= window(c))) {
        for (const c of group) q.splice(q.indexOf(c), 1);
        // Balance 2v2 teams: best + worst vs the middle two (slot order is t0, t1, t0, t1)
        const ordered = need === 4 ? [group[3], group[1], group[0], group[2]] : group;
        const room = createRoom(mode === 'r2v2' ? '2v2' : '1v1', false);
        room.ranked = true;
        ordered.forEach((c, k) => { room.slots[k] = c; c.room = room; c.ready = true; });
        room.host = ordered[0];
        broadcastLobby(room);
        setTimeout(() => {
          if (!rooms.has(room.code) || room.match) return;
          if (room.slots.filter(Boolean).length === need) startMatch(room);
          else { for (const c of room.slots) if (c) { send(c, 'error', { message: 'A player left before the match started. Back to the ranked queue.' }); c.room = null; c.queuedAt = Date.now(); queues[mode].push(c); } rooms.delete(room.code); }
        }, 3000);
        made = true;
        break;
      }
    }
  }
  q.forEach((c, i) => send(c, 'queued', { mode, position: i + 1, waiting: q.length, need, ranked: true, rating: Math.round(rankedRating(c)), range: Math.round(window(c)) }));
}
setInterval(() => { tryRanked('r1v1'); tryRanked('r2v2'); }, 1000);

function tryMatchmake(mode) {
  if (mode === 'r1v1' || mode === 'r2v2') return tryRanked(mode);
  const q = queues[mode];
  const need = mode === '2v2' ? 4 : 2;
  while (q.length >= need) {
    const group = q.splice(0, need);
    const room = createRoom(mode, false);
    group.forEach((c, i) => { room.slots[i] = c; c.room = room; c.ready = true; });
    room.host = group[0];
    broadcastLobby(room);
    setTimeout(() => { if (rooms.has(room.code) && !room.match && room.slots.filter(Boolean).length === need) startMatch(room); else if (rooms.has(room.code) && !room.match) { for (const c of room.slots) if (c) { send(c, 'error', { message: 'A player left before the match started. Back to the queue.' }); c.room = null; queues[mode].push(c); } rooms.delete(room.code); tryMatchmake(mode); } }, 3000);
  }
  q.forEach((c, i) => send(c, 'queued', { mode, position: i + 1, waiting: q.length, need }));
}

// ---------- Messages ----------
wss.on('connection', ws => {
  const c = { id: 'c' + (nextId++), ws, name: 'Player', avatar: null, look: null, room: null, ready: false, key: null, lastChat: 0, msgCount: 0, msgWindow: Date.now() };
  clients.set(c.id, c);
  ws.on('message', raw => {
    // Simple flood protection
    const now = Date.now();
    if (now - c.msgWindow > 1000) { c.msgWindow = now; c.msgCount = 0; }
    if (++c.msgCount > 120) return;
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg.type !== 'string') return;
    try { handle(c, msg); } catch (e) { console.error('handler error', e); send(c, 'error', { message: 'Server error handling ' + msg.type }); }
  });
  ws.on('close', () => { leaveCurrent(c); clients.delete(c.id); });
  ws.on('error', () => {});
});

function handle(c, msg) {
  switch (msg.type) {
    case 'hello':
      c.name = cleanName(msg.name);
      c.avatar = cleanAvatar(msg.avatar);
      c.look = cleanLook(msg.look);
      if (c.look) delete c.look.useCustomModel;
      c.personality = cleanPersonality(msg.personality);
      c.key = typeof msg.key === 'string' && /^[a-z0-9-]{8,40}$/i.test(msg.key) ? msg.key : c.id;
      send(c, 'welcome', { id: c.id, online: clients.size });
      break;
    case 'queue': {
      const mode = ['1v1', '2v2', 'r1v1', 'r2v2'].includes(msg.mode) ? msg.mode : '1v1';
      leaveCurrent(c);
      c.queuedAt = Date.now();
      queues[mode].push(c);
      tryMatchmake(mode);
      break;
    }
    case 'cancelQueue': leaveCurrent(c); send(c, 'left'); break;
    case 'create': {
      const room = createRoom(msg.mode === '2v2' ? '2v2' : '1v1', true);
      joinRoom(c, room);
      break;
    }
    case 'join': {
      const code = String(msg.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const room = rooms.get(code);
      if (!room || !room.isPrivate) return send(c, 'error', { message: `No private match found with code ${code || '(blank)'}.` });
      joinRoom(c, room);
      break;
    }
    case 'leave': leaveCurrent(c); send(c, 'left'); break;
    case 'ready': if (c.room && !c.room.match) { c.ready = !!msg.ready; broadcastLobby(c.room); } break;
    case 'slot': {
      const room = c.room;
      const i = Number(msg.slot);
      if (room && !room.match && Number.isInteger(i) && i >= 0 && i < room.size && !room.slots[i]) {
        room.slots[room.slots.indexOf(c)] = null; room.slots[i] = c; broadcastLobby(room);
      }
      break;
    }
    case 'settings': {
      const room = c.room;
      if (room && room.host === c && !room.match) {
        if (DIFFS.includes(msg.aiDifficulty)) room.aiDifficulty = msg.aiDifficulty;
        if (VENUES.includes(msg.venue)) room.venue = msg.venue;
        broadcastLobby(room);
      }
      break;
    }
    case 'start': {
      const room = c.room;
      if (!room || room.host !== c || room.match) return;
      const humans = room.slots.filter(Boolean);
      if (humans.length < 2) return send(c, 'error', { message: 'You need at least one other player to start an online match.' });
      if (humans.some(h => h !== c && !h.ready)) return send(c, 'error', { message: 'Everyone needs to be ready.' });
      startMatch(room);
      break;
    }
    case 'chat': {
      const room = c.room;
      const now = Date.now();
      if (!room || now - c.lastChat < 700) return;
      c.lastChat = now;
      const text = String(msg.text || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 140);
      if (!text) return;
      for (const o of room.slots) if (o) send(o, 'chat', { from: c.name, text });
      break;
    }
    case 'input': {
      const room = c.room;
      if (!room || !room.match) return;
      const idx = room.playerMap.get(c.id);
      if (idx === undefined) return;
      room.match.setInput(idx, msg);
      break;
    }
    case 'forfeit': leaveCurrent(c); send(c, 'left'); break;
    case 'ping': send(c, 'pong', { t: msg.t }); break;
    default: break;
  }
}

server.listen(PORT, () => {
  console.log(`\n  DINK! pickleball server running`);
  console.log(`  Play:        http://localhost:${PORT}`);
  console.log(`  Multiplayer: share your public URL, or http://<your-LAN-IP>:${PORT} on the same network\n`);
});
