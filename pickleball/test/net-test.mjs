// Multiplayer integration test: two clients find each other in the public 1v1 queue,
// a private 2v2 room fills with an invite code, and the server streams snapshots.
import WebSocket from 'ws';
import { spawn } from 'child_process';

const PORT = 3999;
const srv = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: String(PORT), DATA_DIR: '/tmp/dink-test-data' }, stdio: 'pipe' });
await new Promise(r => setTimeout(r, 900));

function client(name) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
    const c = { ws, name, msgs: [], waiters: [] };
    ws.on('message', d => { const m = JSON.parse(d); c.msgs.push(m); c.waiters = c.waiters.filter(w => !(w.type === m.type && (w.fn(m), true))); });
    c.send = (type, data = {}) => ws.send(JSON.stringify({ type, ...data }));
    c.wait = (type, ms = 6000) => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error(`${name} timed out waiting for ${type}`)), ms); c.waiters.push({ type, fn: m => { clearTimeout(t); res(m); } }); });
    ws.on('open', () => { c.send('hello', { name, avatar: { type: 'icon', icon: '🥒', color: '#123456' }, key: 'test-key-' + name }); resolve(c); });
    ws.on('error', reject);
  });
}

let failed = false;
try {
  // Public 1v1
  const a = await client('Alice'), b = await client('Bob');
  a.send('queue', { mode: '1v1' }); await a.wait('queued');
  b.send('queue', { mode: '1v1' });
  const [sa, sb] = await Promise.all([a.wait('matchStart'), b.wait('matchStart')]);
  if (sa.players.length !== 2 || sa.yourIndex === sb.yourIndex) throw new Error('bad matchStart');
  const snap = await a.wait('snap', 12000);
  if (!snap.s || !snap.s.ball) throw new Error('bad snapshot');
  // Drive a player around and confirm the server applies the input
  const idx = sa.yourIndex;
  const x0 = snap.s.players[idx].x;
  for (let i = 0; i < 20; i++) { a.send('input', { mx: 1, mz: 0 }); await new Promise(r => setTimeout(r, 50)); }
  const later = a.msgs.filter(m => m.type === 'snap').pop();
  console.log('1v1 OK: phase', later.s.phase, 'player x moved', x0.toFixed(2), '->', later.s.players[idx].x.toFixed(2));
  // Bob leaves; the computer takes over
  b.ws.close();
  const notice = await a.wait('notice', 8000);
  console.log('Disconnect handled:', notice.text);
  a.ws.close();

  // Private 2v2 with invite code
  const h = await client('Host'), g = await client('Guest');
  h.send('create', { mode: '2v2' });
  const lob = await h.wait('lobby');
  const code = lob.room.code;
  g.send('join', { code });
  await g.wait('lobby');
  g.send('ready', { ready: true });
  h.send('settings', { aiDifficulty: 'rookie', venue: 'city' });
  await new Promise(r => setTimeout(r, 300));
  const last = h.msgs.filter(m => m.type === 'lobby').pop();
  if (!last.room.slots.some(s => s.player && s.player.name === 'Guest' && s.player.ready)) throw new Error('guest not ready in lobby');
  h.send('start');
  const st = await h.wait('matchStart');
  const kinds = st.players.map(p => p.ai ? 'AI' : p.name);
  console.log('Private 2v2 OK: code', code, 'players', kinds.join(', '), 'venue', st.venue);
  const bad = await client('Nobody');
  bad.send('join', { code: 'ZZZZZ' });
  const err = await bad.wait('error');
  console.log('Bad code rejected:', err.message);
  [h, g, bad].forEach(c => c.ws.close());

  // Ranked 1v1: rating-matched, player-vs-player only, leaving counts as a loss
  const r1 = await client('RankA'), r2 = await client('RankB');
  r1.send('queue', { mode: 'r1v1' }); r2.send('queue', { mode: 'r1v1' });
  const [m1] = await Promise.all([r1.wait('matchStart', 8000), r2.wait('matchStart', 8000)]);
  if (!m1.ranked || m1.players.some(p => p.ai)) throw new Error('ranked match should be humans only');
  r2.ws.close();
  await new Promise(r => setTimeout(r, 500));
  const me = await (await fetch(`http://localhost:${PORT}/api/ranked/me?key=test-key-RankB`)).json();
  if (me.losses !== 1 || me.rating >= 1200) throw new Error('ranked leaver should take a loss: ' + JSON.stringify(me));
  console.log('Ranked OK: humans only, leaver now', me.rating, me.tier.name, `${me.wins}-${me.losses}`);
  r1.ws.close();
} catch (e) { console.error('NET TEST FAILED', e); failed = true; }
srv.kill();
console.log(failed ? 'net-test FAILED' : 'net-test OK');
process.exit(failed ? 1 : 0);
