// Ball flight, bounce, net and the shot solver. Pure functions, no rendering,
// so the same code runs in the browser and on the multiplayer server.
import { BALL, COURT, TICK, netHeightAt } from './constants.js';

export function makeBall() {
  return {
    p: { x: 0, y: 1, z: 0 },
    v: { x: 0, y: 0, z: 0 },
    w: { x: 0, y: 0, z: 0 },   // angular velocity (rad/s)
  };
}

export function cloneBall(b) {
  return { p: { ...b.p }, v: { ...b.v }, w: { ...b.w } };
}

// Spin vector for a shot travelling along horizontal direction d.
// topspin > 0 dips the ball, < 0 (slice/backspin) floats it and makes it check up.
export function spinVector(dx, dz, topspin, sidespin = 0) {
  // up x d = (dz, 0, -dx)
  return { x: topspin * dz, y: sidespin, z: -topspin * dx };
}

// Advance one step. Returns an event string or null:
// 'bounce', 'net', 'netcord'
export function stepBall(b, dt = TICK) {
  const { p, v, w } = b;
  const speed = Math.hypot(v.x, v.y, v.z);
  const k = BALL.drag * speed;
  // Magnus: a = m * (w x v)
  const mx = BALL.magnus * (w.y * v.z - w.z * v.y);
  const my = BALL.magnus * (w.z * v.x - w.x * v.z);
  const mz = BALL.magnus * (w.x * v.y - w.y * v.x);
  v.x += (-k * v.x + mx) * dt;
  v.y += (-k * v.y + my - BALL.gravity) * dt;
  v.z += (-k * v.z + mz) * dt;
  const decay = Math.exp(-BALL.spinDecay * dt);
  w.x *= decay; w.y *= decay; w.z *= decay;

  const oz = p.z;
  p.x += v.x * dt;
  p.y += v.y * dt;
  p.z += v.z * dt;

  let event = null;

  // Net crossing
  if ((oz > 0) !== (p.z > 0) && Math.abs(p.x) < COURT.netPostX) {
    const t = oz / (oz - p.z);
    const yAt = p.y - v.y * dt * (1 - t);
    const h = netHeightAt(p.x);
    if (yAt - BALL.radius < h) {
      if (yAt > h - BALL.radius * 0.6) {
        // Clipped the tape: the ball pops up and dribbles over.
        v.z *= 0.35; v.x *= 0.6; v.y = Math.abs(v.y) * 0.25 + 1.2;
        p.y = h + BALL.radius;
        w.x *= 0.3; w.z *= 0.3;
        event = 'netcord';
      } else {
        // Into the net: it dies on the hitter's side.
        const side = Math.sign(oz) || 1;
        p.z = side * (BALL.radius + 0.01);
        v.z = -v.z * BALL.netRestitution;
        v.x *= 0.4;
        v.y = Math.min(v.y, 0) * 0.3;
        w.x = w.y = w.z = 0;
        event = 'net';
      }
    }
  }

  // Ground
  if (p.y < BALL.radius && v.y < 0) {
    p.y = BALL.radius;
    const vin = -v.y;
    const e = BALL.restitution * (1 - Math.min(0.18, vin * 0.012));
    v.y = vin * e;
    if (v.y < 0.25) v.y = 0;
    // Slip of the contact point, friction, and spin transfer (thin shell, I = 2/3 m r^2)
    const r = BALL.radius;
    const sx = v.x + w.z * r;
    const sz = v.z - w.x * r;
    const s = Math.hypot(sx, sz);
    if (s > 1e-6) {
      const mag = Math.min(BALL.friction * (1 + e) * vin, 0.4 * s);
      const dvx = -sx / s * mag;
      const dvz = -sz / s * mag;
      v.x += dvx; v.z += dvz;
      const f = 3 / (2 * r);
      w.x += f * -dvz;
      w.z += f * dvx;
    }
    w.y *= 0.5;
    event = 'bounce';
  }
  return event;
}

// Simulate a copy until the first bounce. Returns {x, z, t, netClear, hitNet}.
export function predictLanding(ball, maxT = 6, dt = TICK) {
  const b = cloneBall(ball);
  let t = 0;
  let netClear = Infinity;
  while (t < maxT) {
    const oz = b.p.z;
    const ev = stepBall(b, dt);
    t += dt;
    if ((oz > 0) !== (b.p.z > 0)) {
      netClear = Math.min(netClear, b.p.y - BALL.radius - netHeightAt(b.p.x));
    }
    if (ev === 'net') return { x: b.p.x, z: b.p.z, t, netClear: -1, hitNet: true };
    if (ev === 'bounce') return { x: b.p.x, z: b.p.z, t, netClear, hitNet: false };
  }
  return { x: b.p.x, z: b.p.z, t, netClear, hitNet: false };
}

// Sample the future path (for AI interception and the landing indicator).
export function predictPath(ball, maxT = 3, dt = 1 / 60) {
  const b = cloneBall(ball);
  const out = [];
  let bounces = 0;
  let t = 0;
  while (t < maxT) {
    const ev = stepBall(b, dt);
    t += dt;
    if (ev === 'bounce') bounces++;
    if (ev === 'net') { out.push({ t, x: b.p.x, y: b.p.y, z: b.p.z, bounces, net: true }); break; }
    out.push({ t, x: b.p.x, y: b.p.y, z: b.p.z, bounces });
    if (bounces >= 2) break;
  }
  return out;
}

/**
 * Find a launch velocity that lands the ball at (tx, tz).
 * flightTime guides pace; netClear is the minimum clearance over the tape.
 * Returns { v, w } where w is the spin vector.
 */
export function solveShot(from, tx, tz, opts = {}) {
  // Sidespin bends the ball sideways, so re-aim until it lands on target.
  if (!opts.sidespin) return solveStraight(from, tx, tz, opts);
  let ax = tx, az = tz, best = null;
  for (let i = 0; i < 4; i++) {
    best = solveStraight(from, ax, az, opts);
    const l = best.landing;
    if (!l || l.hitNet) break;
    const ex = tx - l.x, ez = tz - l.z;
    if (Math.hypot(ex, ez) < 0.05) break;
    ax += ex; az += ez;
  }
  return best;
}

function solveStraight(from, tx, tz, { flightTime = 1, topspin = 0, sidespin = 0, netClear = 0.08, maxSpeed = 30 } = {}) {
  let dx = tx - from.x, dz = tz - from.z;
  const D = Math.hypot(dx, dz) || 0.01;
  dx /= D; dz /= D;
  const w = spinVector(dx, dz, topspin, sidespin);
  // Drag eats horizontal speed, so start a bit above D/T.
  let vh = Math.min(maxSpeed, (D / flightTime) * (1 + BALL.drag * D * 0.55));
  const crossesNet = (from.z > 0) !== (tz > 0);

  let best = null;
  for (let iter = 0; iter < 14; iter++) {
    let lo = -25, hi = 18;
    let res = null, vyBest = 0;
    for (let i = 0; i < 22; i++) {
      const vy = (lo + hi) / 2;
      const b = { p: { ...from }, v: { x: dx * vh, y: vy, z: dz * vh }, w: { ...w } };
      const r = predictLanding(b, 6);
      const along = (r.x - from.x) * dx + (r.z - from.z) * dz;
      res = r; vyBest = vy;
      if (r.hitNet || along < D) lo = vy; else hi = vy;
    }
    best = { v: { x: dx * vh, y: vyBest, z: dz * vh }, w, landing: res };
    if (!crossesNet || (res && !res.hitNet && res.netClear >= netClear)) break;
    vh *= 0.9; // slower and loopier until it clears
  }
  return best;
}

export function inCourt(x, z, margin = 0) {
  return Math.abs(x) <= COURT.halfWidth + margin && Math.abs(z) <= COURT.halfLength + margin;
}
