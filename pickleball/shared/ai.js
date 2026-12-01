// Computer opponents and partners. The AI only controls movement input and
// queues shots through the same paths a human uses, so it obeys the same rules.
import { COURT, PLAYER, teamSign, sideX } from './constants.js';
import { predictPath } from './physics.js';

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

export class AIController {
  constructor(player, diff, rng = Math.random) {
    this.player = player;
    this.diff = diff;
    this.rng = rng;
    this.reactT = 0;
    this.plan = null;
    this.planAge = 0;
    this.serveDelay = 1;
    this.advance = true;
    this.lane = player.courtSide;
  }

  onServePhase(match) {
    this.serveDelay = 0.7 + this.rng() * 0.9;
    this.plan = null;
    this.lane = this.player.courtSide;
    this.advance = this.rng() < 0.3 + this.diff.smart * 0.7;
  }

  onBallHit(match, hitter) {
    const p = this.player;
    this.plan = null;
    if (!hitter || hitter.team !== p.team) this.reactT = this.diff.react * (0.7 + this.rng() * 0.6);
  }

  update(match, dt) {
    const p = this.player;
    p.input.mx = 0; p.input.mz = 0;
    if (match.phase === 'serve') {
      if (match.server === p) {
        this.serveDelay -= dt;
        if (this.serveDelay <= 0) this._serve(match);
      }
      return;
    }
    if (match.phase === 'point' || match.phase === 'over') {
      this._moveTo(this._home(match), 0.45);
      return;
    }
    if (match.phase !== 'rally') return;

    const incoming = match.lastHitTeam !== p.team && match.bounces < 2;
    let target = this._home(match);
    if (incoming) {
      if (this.reactT > 0) {
        this.reactT -= dt;
      } else {
        this.planAge += dt;
        if (!this.plan || this.planAge > 0.18) { this.plan = this._findIntercept(match); this.planAge = 0; }
        const plan = this.plan;
        if (plan && this._isChaser(match, plan)) {
          target = plan.stand;
          const timeLeft = plan.t - (match.time - plan.madeAt);
          if (!p.queued && timeLeft < 0.6) this._chooseShot(match, plan);
        }
      }
    }
    this._moveTo(target, 1);
  }

  _moveTo(t, speedScale) {
    const p = this.player;
    const dx = t.x - p.x, dz = t.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.06) return;
    const m = clamp(d / 0.35, 0, 1) * speedScale;
    p.input.mx = dx / d * m;
    p.input.mz = dz / d * m;
  }

  _home(match) {
    const p = this.player;
    const s = teamSign(p.team);
    const ball = match.ball.p;
    const servingSide = match.servingTeam === p.team;
    let wantNet;
    if (match.phase !== 'rally') wantNet = Math.abs(p.z) < COURT.kitchen + 1;
    else if (servingSide) wantNet = match.rallyShots >= 3 && this.advance;
    else wantNet = match.rallyShots >= 2 && this.advance;
    // Never rush the net while a lob is sailing over.
    if (wantNet && match.lastHitTeam !== p.team && match.ball.v.y > 4 && Math.abs(match.ball.v.z) < 6) wantNet = false;
    const z = s * (wantNet ? COURT.kitchen + 0.32 : COURT.halfLength - 0.1);
    let x;
    if (match.mode === 'doubles' && match.teams[p.team].length > 1) {
      x = sideX(p.team, this.lane) * 0.72 + ball.x * 0.25;
    } else {
      x = clamp(ball.x * 0.4, -1.4, 1.4);
    }
    return { x, z };
  }

  _isChaser(match, plan) {
    const p = this.player;
    const mates = match.teams[p.team].filter(q => q !== p && q.kind !== 'dummy' && q.kind !== 'machine');
    if (!mates.length) return true;
    const mate = mates[0];
    const myD = Math.hypot(plan.stand.x - p.x, plan.stand.z - p.z);
    const mateD = Math.hypot(plan.stand.x - mate.x, plan.stand.z - mate.z);
    if (Math.abs(myD - mateD) < 0.25) return p.courtSide === (plan.stand.x * teamSign(p.team) > 0 ? 'R' : 'L');
    return myD < mateD;
  }

  _findIntercept(match) {
    const p = this.player;
    const s = teamSign(p.team);
    const path = predictPath(match.ball, 3.2, 1 / 60);
    const maxSpeed = PLAYER.maxSpeed * p.speedMul;
    let first = null, lastLegal = null;
    let idx = -1;
    for (let i = 0; i < path.length; i++) {
      const pt = path[i];
      if (pt.net) break;
      if (pt.z * s < 0.15) continue;
      if (pt.bounces >= 2) break;
      if (pt.bounces === 0 && !match.canVolley) continue;
      if (pt.y < 0.14 || pt.y > 2.4) continue;
      if (pt.bounces === 0 && Math.abs(pt.z) < COURT.kitchen + 0.15) continue; // no kitchen volleys
      const stand = this._standFor(pt, s);
      lastLegal = { ...pt, stand };
      const dist = Math.max(0, Math.hypot(stand.x - p.x, stand.z - p.z) - 0.35);
      if (dist <= maxSpeed * Math.max(0, pt.t - 0.1) * 0.9) {
        // Deep players let low balls bounce rather than half-volleying at their feet.
        if (pt.bounces === 0 && pt.y < 0.5 && Math.abs(p.z) > COURT.kitchen + 2.2) continue;
        first = { ...pt, stand }; idx = i; break;
      }
    }
    if (first && first.bounces >= 1) {
      // Take a comfortable height after the bounce if there is time.
      for (let j = idx; j < path.length && path[j].t < first.t + 0.45; j++) {
        const pt = path[j];
        if (pt.bounces >= 2) break;
        if (pt.y >= 0.55 && pt.y <= 1.15) {
          const stand = this._standFor(pt, s);
          const dist = Math.max(0, Math.hypot(stand.x - p.x, stand.z - p.z) - 0.35);
          if (dist <= maxSpeed * Math.max(0, pt.t - 0.1) * 0.9) { first = { ...pt, stand }; break; }
        }
      }
    }
    const plan = first || lastLegal;
    if (!plan) return null;
    // Stay out of the kitchen unless the ball has bounced there.
    if (plan.bounces === 0 && Math.abs(plan.stand.z) < COURT.kitchen + 0.2) plan.stand.z = s * (COURT.kitchen + 0.2);
    plan.madeAt = match.time;
    return plan;
  }

  _standFor(pt, s) {
    // Stand so the ball arrives on the forehand side, slightly in front.
    return { x: pt.x - 0.45 * s, z: pt.z + s * 0.25 };
  }

  _chooseShot(match, plan) {
    const p = this.player;
    const s = teamSign(p.team);
    const d = this.diff;
    const r = this.rng;
    const opps = match.teams[1 - p.team].filter(q => q.kind !== 'dummy' && q.kind !== 'machine');
    const oppsAtNet = opps.length > 0 && opps.every(o => Math.abs(o.z) < COURT.kitchen + 1.3);
    const meAtNet = Math.abs(p.z) < COURT.kitchen + 1.2;
    const h = plan.y;
    let type;
    if (h > 1.5 && Math.abs(plan.z) < COURT.halfLength - 1.2) type = 'drive';           // smash it
    else if (match.rallyShots === 1) type = 'drive';                                       // return of serve
    else if (oppsAtNet && meAtNet) type = r() < 0.72 + d.smart * 0.15 ? 'dink' : (r() < 0.75 ? 'drive' : 'lob');
    else if (oppsAtNet) type = r() < d.smart * 0.65 ? 'dink' : (r() < 0.85 ? 'drive' : 'lob');
    else type = r() < 0.7 ? 'drive' : 'dink';
    if (h < 0.3 && type === 'drive' && meAtNet) type = 'dink';

    const limit = COURT.halfWidth - 0.35 - d.aimError * 0.6;
    let depthZ;
    if (type === 'drive') depthZ = h > 1.5 ? 3.4 + r() * 1.2 : COURT.halfLength - 1.1 - r() * 1.3;
    else if (type === 'dink') depthZ = COURT.kitchen * 0.5 + r() * 0.7;
    else depthZ = COURT.halfLength - 0.8 - r() * 0.6;
    if (match.rallyShots === 1) depthZ = COURT.halfLength - 1.3 - r() * 0.9;

    // Pick the open lane: maximize distance from the nearest opponent.
    let bestX = 0, bestScore = -Infinity;
    for (let i = 0; i < 9; i++) {
      const x = -limit + (2 * limit) * i / 8;
      let minD = Infinity;
      for (const o of opps) minD = Math.min(minD, Math.abs(o.x - x) + Math.abs(Math.abs(o.z) - depthZ) * 0.25);
      if (!opps.length) minD = 1;
      const sc = minD * d.smart + r() * (1.6 - d.smart);
      if (sc > bestScore) { bestScore = sc; bestX = x; }
    }
    const quality = clamp(d.quality * (0.85 + r() * 0.3), 0.1, 1);
    // Signature shot when the meter is full and the moment suits it
    if (p.sigMeter >= 1 && !p.sigArmed && match.rallyShots >= 2) {
      const sig = p.personality.signature;
      const fits = (sig === 'thunder' && h > 1.4) || ((sig === 'rocket' || sig === 'banana') && type === 'drive' && h > 0.5)
        || (sig === 'feather' && type === 'dink') || (sig === 'moonball' && oppsAtNet && !meAtNet);
      if (fits && r() < 0.6 + d.smart * 0.4) { p.sigArmed = true; match.emit({ type: 'sigArmed', player: p.index, sig }); }
    }
    const curve = type === 'drive' && h < 1.4 && r() < 0.06 + d.smart * 0.12 ? (r() < 0.5 ? -1 : 1) : 0;
    match.queueAIShot(p, type, { tx: bestX, tz: -s * depthZ, curve }, quality);
  }

  _serve(match) {
    const p = this.player;
    const d = this.diff;
    const r = this.rng;
    const type = r() < 0.12 * (1 - d.smart) + 0.05 ? 'dink' : 'drive';
    let power = d.quality * (0.82 + r() * 0.26);
    if (r() < d.errorRate * 0.8) power = 1.15 + r() * 0.15;      // overcooked
    match.performServe(p, type, power, (r() - 0.5) * 1.2, (r() - 0.5) * 0.6, d.quality);
  }
}
