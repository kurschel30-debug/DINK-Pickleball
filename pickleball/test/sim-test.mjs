// Headless engine test: AI-vs-AI matches must finish with valid scores.
import { Match } from '../shared/match.js';
import { TICK } from '../shared/constants.js';

function play(mode, d0, d1, verbose = false) {
  const players = mode === 'singles'
    ? [{ team: 0, kind: 'ai', difficulty: d0 }, { team: 1, kind: 'ai', difficulty: d1 }]
    : [{ team: 0, kind: 'ai', difficulty: d0 }, { team: 0, kind: 'ai', difficulty: d0 }, { team: 1, kind: 'ai', difficulty: d1 }, { team: 1, kind: 'ai', difficulty: d1 }];
  const m = new Match({ mode, players });
  const reasons = {}; const rallies = []; const shots = {};
  let steps = 0; let lastCall = '';
  while (m.phase !== 'over' && steps < 120 * 60 * 40) {
    m.tick(TICK); steps++;
    for (const e of m.drainEvents()) {
      if (e.type === 'point') { reasons[e.reason] = (reasons[e.reason] || 0) + 1; rallies.push(e.rallyShots); if (verbose) console.log(lastCall, '->', e.reason, 'winner', e.winnerTeam, 'shots', e.rallyShots); }
      if (e.type === 'call') lastCall = e.text;
      if (e.type === 'hit') shots[e.shot] = (shots[e.shot] || 0) + 1;
    }
  }
  if (m.phase !== 'over') throw new Error('match did not finish');
  const [a, b] = m.games; const s = m.score;
  const w = m.winner;
  if (s[w] < 11 || s[w] - s[1 - w] < 2) throw new Error('bad final score ' + s);
  const avg = rallies.reduce((x, y) => x + y, 0) / rallies.length;
  return { score: s.join('-'), winner: w, minutes: (steps * TICK / 60).toFixed(1), avgRally: avg.toFixed(1), reasons, shots };
}

const combos = [['singles','amateur','amateur'],['singles','pro','rookie'],['singles','legend','legend'],['doubles','amateur','amateur'],['doubles','pro','pro'],['doubles','legend','amateur']];
for (const [mode, a, b] of combos) {
  const r = play(mode, a, b, process.argv.includes('-v'));
  console.log(mode, a, 'vs', b, JSON.stringify(r));
}
console.log('sim-test OK');

// Scripted "human" using the real input path (press, hold to charge, release; serve meter).
import { AIController } from '../shared/ai.js';
import { DIFFICULTY } from '../shared/constants.js';
{
  const m = new Match({ mode: 'singles', players: [{ team: 0, kind: 'human', name: 'Bot' }, { team: 1, kind: 'ai', difficulty: 'amateur' }], firstServer: 0 });
  const me = m.players[0];
  const brain = new AIController(me, DIFFICULTY.pro);
  let hold = 0, serveHold = 0, hits = 0, serves = 0, steps = 0;
  const kinds = ['drive', 'dink', 'lob'];
  let k = 0;
  while (m.phase !== 'over' && steps < 120 * 60 * 30) {
    const inp = { mx: 0, mz: 0, drive: false, dink: false, lob: false, slice: false };
    if (m.phase === 'serve' && m.server === me) {
      serveHold += TICK;
      inp.drive = serveHold < 0.85;           // release near the top of the green band
      if (!inp.drive) serveHold = -0.5;
    } else if (m.phase === 'rally' && m.lastHitTeam !== 0) {
      if (!brain.plan || brain.planAge > 0.2) { brain.plan = brain._findIntercept(m); brain.planAge = 0; }
      brain.planAge += TICK;
      if (brain.plan) {
        const dx = brain.plan.stand.x - me.x, dz = brain.plan.stand.z - me.z, d = Math.hypot(dx, dz);
        if (d > 0.05) { inp.mx = dx / d * Math.min(1, d / 0.3); inp.mz = dz / d * Math.min(1, d / 0.3); }
      }
      hold += TICK;
      const t = kinds[k % 3];
      inp[t] = hold > 0.05 && hold < 0.5;
    } else { hold = 0; brain.plan = null; }
    m.setInput(0, inp);
    m.tick(TICK); steps++;
    for (const e of m.drainEvents()) { if (e.type === 'hit' && e.player === 0) { e.serve ? serves++ : hits++; k++; } }
  }
  if (!m.winner && m.winner !== 0) throw new Error('human match did not finish');
  if (hits < 10 || serves < 1) throw new Error(`human input path broken: hits=${hits} serves=${serves}`);
  console.log(`human-input match: ${m.score.join('-')} with ${hits} rally hits and ${serves} serves; stats`, JSON.stringify(me.stats));
}
