// The rules engine: players, serving, rallies, faults and side-out scoring.
// Runs identically in the browser (single player) and on the server (online).
import { COURT, PLAYER, BALL, RULES, TICK, DIFFICULTY, teamSign, sideX, netHeightAt } from './constants.js';
import { makeBall, stepBall, solveShot, inCourt } from './physics.js';
import { AIController } from './ai.js';
import { SIGNATURES, cleanPersonality, randomPersonality } from './personality.js';

const LINE_MARGIN = 0.03;
const SERVE_CHARGE_RATE = 1 / 0.9;
const SHOT_CHARGE_TIME = 0.32;

// Perfect Timing System. The swing starts when you press; contact happens when the ball
// reaches you. Pressing about a quarter second before contact is perfect.
export const TIMING = { perfect: [0.17, 0.33], good: [0.1, 0.55], ideal: 0.25 };
export const SERVE_PERFECT = [0.88, 1.0];   // power-meter band for a perfect serve

export function gradeTiming(lead) {
  if (lead >= TIMING.perfect[0] && lead <= TIMING.perfect[1]) return { grade: 'perfect', score: 1 };
  if (lead >= TIMING.good[0] && lead <= TIMING.good[1]) return { grade: 'good', score: 0.78 };
  if (lead < TIMING.good[0]) return { grade: 'late', score: clamp(0.3 + lead * 4, 0.3, 0.7) };
  return { grade: 'early', score: clamp(0.7 - (lead - TIMING.good[1]) * 0.6, 0.3, 0.7) };
}

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function gauss(rng) {
  let u = 0, v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function emptyInput() {
  return { mx: 0, mz: 0, drive: false, dink: false, lob: false, slice: false, aim: false, ax: 0, az: 0, curve: 0, sig: false, emote: 0 };
}

function newStats() {
  return {
    shots: 0, drives: 0, dinks: 0, lobs: 0, smashes: 0, volleys: 0,
    winners: 0, errors: 0, aces: 0, serveFaults: 0, kitchenFaults: 0,
    pointsWon: 0, pointsLost: 0, perfects: 0,
  };
}

export class Match {
  /**
   * opts.mode: 'singles' | 'doubles'
   * opts.players: [{ id, name, team, kind: 'human'|'ai'|'dummy'|'machine', difficulty, look, avatar }]
   * opts.scoring: false for practice (rallies don't change the score)
   * opts.gamesToWin: 1 or 2 (best of 3)
   * opts.hooks: { onRallyEnd(info), onLand(info), onHit(info) }
   */
  constructor(opts = {}) {
    this.mode = opts.mode || 'singles';
    this.pointsToWin = opts.pointsToWin || RULES.pointsToWin;
    this.winBy = opts.winBy || RULES.winBy;
    this.gamesToWin = opts.gamesToWin || 1;
    this.scoring = opts.scoring !== false;
    this.hooks = opts.hooks || {};
    this.rng = opts.rng || Math.random;
    this.autoNext = opts.autoNext !== false;
    this.pointPause = opts.pointPause ?? 1.9;
    this.time = 0;
    this.events = [];
    this.ball = makeBall();
    this.players = (opts.players || []).map((p, i) => this._makePlayer(p, i));
    this.teams = [0, 1].map(t => this.players.filter(p => p.team === t));
    this.games = [0, 0];
    this.score = [0, 0];
    this.servingTeam = opts.firstServer ?? 0;
    this.firstServerOfMatch = this.servingTeam;
    this.serverNum = this.mode === 'doubles' ? 2 : 1;   // 0-0-2 start
    this.winner = null;
    this.longestRally = 0;
    this.rallyCount = 0;
    this.phase = 'idle';
    this.phaseT = 0;
    this._resetRally();
    this._initCourtSides();
    if (opts.autoStart !== false && this.players.length) this.startPointSetup(true);
  }

  _makePlayer(p, index) {
    const diff = DIFFICULTY[p.difficulty] || DIFFICULTY.amateur;
    const player = {
      index,
      id: p.id ?? `p${index}`,
      name: p.name || `Player ${index + 1}`,
      team: p.team,
      kind: p.kind || 'ai',
      difficulty: p.difficulty || 'amateur',
      look: p.look || null,
      avatar: p.avatar || null,
      x: 0, z: teamSign(p.team) * COURT.halfLength,
      vx: 0, vz: 0,
      speedMul: (p.kind === 'ai') ? diff.speed : 1,
      courtSide: 'R',
      input: emptyInput(),
      prevInput: emptyInput(),
      queued: null,        // { type, held, charge, t }
      serveCharge: -1,     // >= 0 while the serve meter runs
      aiShot: null,        // AI-selected target for the queued shot
      lastDist: Infinity,
      volleyT: -1,         // time since a volley, for the momentum rule
      anim: { swing: -1, kind: 'fh', celebrate: -1, sad: -1, shot: '', emote: '', emoteT: -1, sig: '' },
      personality: p.personality ? cleanPersonality(p.personality) : (p.kind === 'ai' ? randomPersonality(this.rng) : cleanPersonality(null)),
      sigMeter: 0,
      sigArmed: false,
      stats: newStats(),
      setupFrom: null, setupTo: null,
    };
    if (player.kind === 'ai') player.ai = new AIController(player, diff, this.rng);
    return player;
  }

  _initCourtSides() {
    for (const team of this.teams) {
      team.forEach((p, i) => { p.courtSide = i === 0 ? 'R' : 'L'; });
    }
    const first = this.teams[this.servingTeam];
    this.serverId = first.length ? first[0].index : 0;
  }

  _resetRally() {
    this.lastHitTeam = -1;
    this.lastHitter = -1;
    this.rallyShots = 0;      // hits so far, including the serve
    this.bounces = 0;         // bounces since the last hit
    this.rallyT = 0;
    this.isServeInFlight = false;
    this.pointInfo = null;
  }

  emit(e) { this.events.push(e); }
  drainEvents() { const e = this.events; this.events = []; return e; }

  get server() { return this.players[this.serverId]; }
  get receiver() {
    const rteam = this.teams[1 - this.servingTeam];
    if (!rteam.length) return null;
    return rteam.find(p => p.courtSide === this.server.courtSide) || rteam[0];
  }
  get canVolley() { return this.rallyShots >= 2; }

  scoreCall() {
    const s = this.score[this.servingTeam], r = this.score[1 - this.servingTeam];
    return this.mode === 'doubles' ? `${s}-${r}-${this.serverNum}` : `${s}-${r}`;
  }

  setInput(index, input) {
    const p = this.players[index];
    if (!p || p.kind !== 'human') return;
    p.input = {
      mx: clamp(+input.mx || 0, -1, 1),
      mz: clamp(+input.mz || 0, -1, 1),
      drive: !!input.drive, dink: !!input.dink, lob: !!input.lob, slice: !!input.slice,
      aim: !!input.aim, ax: clamp(+input.ax || 0, -15, 15), az: clamp(+input.az || 0, -20, 20),
      curve: Math.sign(+input.curve || 0), sig: !!input.sig, emote: clamp(Math.floor(+input.emote || 0), 0, 4),
      lead: Number.isFinite(+input.lead) ? clamp(+input.lead, 0, 3) : null,
    };
  }

  // ---------- Point flow ----------

  startPointSetup(instant = false) {
    this._resetRally();
    this.phase = 'setup';
    this.phaseT = 0;
    const server = this.server;
    const serveTeam = this.servingTeam;
    const recvTeam = 1 - serveTeam;
    if (this.mode === 'singles') {
      const label = this.score[serveTeam] % 2 === 0 ? 'R' : 'L';
      for (const p of this.players) p.courtSide = label;
    }
    const label = server.courtSide;
    const other = label === 'R' ? 'L' : 'R';
    for (const p of this.players) {
      const s = teamSign(p.team);
      let tx, tz;
      if (p === server) { tx = sideX(p.team, label) * 0.55; tz = s * (COURT.halfLength + 0.35); }
      else if (p.team === serveTeam) { tx = sideX(p.team, other); tz = s * (COURT.halfLength + 0.2); }
      else if (p.courtSide === label) { tx = sideX(p.team, label) * 0.85; tz = s * (COURT.halfLength + 0.3); }
      else { tx = sideX(p.team, other) * 0.9; tz = s * (COURT.kitchen + 0.35); }
      if (p.kind === 'machine') { tx = 0; tz = s * (COURT.halfLength - 0.5); }
      p.setupFrom = { x: p.x, z: p.z };
      p.setupTo = { x: tx, z: tz };
      p.vx = p.vz = 0;
      p.queued = null; p.serveCharge = -1; p.aiShot = null;
      p.anim.celebrate = -1; p.anim.sad = -1;
      if (instant) { p.x = tx; p.z = tz; }
    }
    this.serveTimer = 0;
    this._holdBallForServe();
    if (instant) this._beginServe();
    this.emit({ type: 'call', text: this.scoreCall(), server: server.index });
  }

  _beginServe() {
    this.phase = 'serve';
    this.phaseT = 0;
    for (const p of this.players) if (p.setupTo) { p.x = p.setupTo.x; p.z = p.setupTo.z; p.setupTo = null; }
    for (const p of this.players) if (p.ai) p.ai.onServePhase(this);
  }

  _holdBallForServe() {
    const s = this.server;
    const sg = teamSign(s.team);
    this.ball.p = { x: s.x + 0.32 * sg, y: 0.72, z: s.z - sg * 0.25 };
    this.ball.v = { x: 0, y: 0, z: 0 };
    this.ball.w = { x: 0, y: 0, z: 0 };
  }

  /** Serve. power 0..1.35 (past 1 is overcharged), aimX/aimZ in -1..1 from the server's view. */
  performServe(p, type, power, aimX = 0, aimZ = 0, accuracy = 1, target = null) {
    if (this.phase !== 'serve' || p !== this.server) return;
    const sg = teamSign(p.team);
    const rteam = 1 - p.team;
    const label = p.courtSide;
    const boxCenterX = sideX(rteam, label);
    const boxSign = Math.sign(boxCenterX);
    // Aim is given from the server's perspective; convert to world x.
    let tx = boxCenterX + aimX * sg * 1.05;
    let depth;
    let flightTime;
    if (type === 'dink') {
      depth = COURT.kitchen + 1.6 + aimZ * 0.6;
      flightTime = 1.45;
    } else if (type === 'lob') {
      depth = COURT.halfLength - 0.9;
      flightTime = 1.9;
    } else {
      depth = COURT.halfLength - 0.7 - (1 - Math.min(1, power)) * 2.0 + aimZ * 0.5;
      flightTime = 1.35 - Math.min(1, power) * 0.48;
    }
    if (target) {
      // Mouse aim: keep the target inside the correct service box.
      tx = boxSign * clamp(target.x * boxSign, 0.25, COURT.halfWidth - 0.2);
      depth = clamp(-sg * target.z, COURT.kitchen + 0.45, COURT.halfLength - 0.25);
      if (type !== 'dink' && type !== 'lob') flightTime = 1.35 - Math.min(1, power) * 0.48 + (COURT.halfLength - depth) * 0.04;
    }
    let err = 0.18 + Math.max(0, power - 1) * 3.2 + Math.max(0, 0.45 - power) * 1.2;
    err *= (1.6 - accuracy * 0.8);
    const perfectServe = p.kind === 'human' && power >= SERVE_PERFECT[0] && power <= SERVE_PERFECT[1];
    if (perfectServe) { err *= 0.35; flightTime *= 0.93; p.stats.perfects++; }
    tx += gauss(this.rng) * err * 0.55;
    depth += gauss(this.rng) * err;
    tx = boxSign * clamp(Math.abs(tx), -0.6, COURT.halfWidth + 0.8);
    const tz = -sg * depth;
    const from = { x: p.x + 0.3 * sg, y: 0.55, z: p.z - sg * 0.3 };
    const topspin = type === 'lob' ? 40 : type === 'dink' ? -20 : 70;
    const shot = solveShot(from, tx, tz, { flightTime, topspin, netClear: 0.12 + this.rng() * 0.25 });
    this.ball.p = from;
    this.ball.v = shot.v;
    this.ball.w = shot.w;
    this.phase = 'rally';
    this.phaseT = 0;
    this.lastHitTeam = p.team;
    this.lastHitter = p.index;
    this.rallyShots = 1;
    this.bounces = 0;
    this.isServeInFlight = true;
    p.anim.swing = 0; p.anim.kind = 'serve'; p.anim.shot = type === 'dink' ? 'Soft Serve' : type === 'lob' ? 'Lob Serve' : 'Serve';
    p.stats.shots++;
    const speed = Math.hypot(shot.v.x, shot.v.y, shot.v.z);
    this.emit({ type: 'hit', player: p.index, shot: p.anim.shot, speed, serve: true, quality: clamp(1 - err, 0, 1), x: from.x, y: from.y, z: from.z, timing: p.kind === 'human' ? (perfectServe ? 'perfect' : power > 1 ? 'late' : power < 0.75 ? 'early' : 'good') : '' });
    for (const q of this.players) if (q.ai) q.ai.onBallHit(this, p);
    this.hooks.onHit?.({ player: p, shot: p.anim.shot, serve: true });
  }

  /** Practice helper: launch a ball from (from) to (tx, tz) as if hit by fromTeam. */
  feedBall(from, tx, tz, opts = {}, fromTeam = 1) {
    this._resetRally();
    const shot = solveShot(from, tx, tz, opts);
    this.ball.p = { ...from };
    this.ball.v = shot.v;
    this.ball.w = shot.w;
    this.phase = 'rally';
    this.phaseT = 0;
    this.lastHitTeam = fromTeam;
    this.lastHitter = -1;
    this.rallyShots = opts.rallyShots ?? 2;
    this.bounces = 0;
    this.emit({ type: 'hit', player: -1, shot: 'Feed', speed: Math.hypot(shot.v.x, shot.v.y, shot.v.z), x: from.x, y: from.y, z: from.z });
    for (const q of this.players) if (q.ai) q.ai.onBallHit(this, null);
  }

  endRally(winnerTeam, reason, faultPlayer = null) {
    if (this.phase !== 'rally') return;
    this.phase = 'point';
    this.phaseT = 0;
    const loserTeam = 1 - winnerTeam;
    const rallyLen = this.rallyShots;
    this.longestRally = Math.max(this.longestRally, rallyLen);
    this.rallyCount++;
    const info = { winnerTeam, reason, faultPlayer: faultPlayer?.index ?? -1, rallyShots: rallyLen, lastHitter: this.lastHitter, servingTeam: this.servingTeam, scored: false };

    // Stats
    if (faultPlayer) {
      faultPlayer.stats.errors++;
      if (reason === 'Kitchen fault') faultPlayer.stats.kitchenFaults++;
      if (rallyLen === 1 && faultPlayer.index === this.serverId) faultPlayer.stats.serveFaults++;
    } else if (this.lastHitter >= 0 && this.players[this.lastHitter].team === winnerTeam) {
      const h = this.players[this.lastHitter];
      h.stats.winners++;
      if (rallyLen === 1) h.stats.aces++;
    }
    for (const p of this.players) {
      if (p.team === winnerTeam) { p.stats.pointsWon++; p.anim.celebrate = 0; this._addMeter(p, 0.1); }
      else { p.stats.pointsLost++; p.anim.sad = 0; }
      if (p.kind === 'ai' && this.rng() < (p.team === winnerTeam ? 0.18 : 0.08)) this.playEmote(p, Math.floor(this.rng() * 4), 1.2);
    }
    const lh = this.players[this.lastHitter];
    if (lh && lh.team === winnerTeam && !faultPlayer) this._addMeter(lh, 0.15);

    if (this.scoring) {
      if (winnerTeam === this.servingTeam) {
        this.score[winnerTeam]++;
        info.scored = true;
        if (this.mode === 'doubles') {
          const team = this.teams[winnerTeam];
          if (team.length === 2) { const a = team[0].courtSide; team[0].courtSide = team[1].courtSide; team[1].courtSide = a; }
        }
      } else {
        this._sideOutOrSecondServer();
        info.sideOut = this.servingTeam !== info.servingTeam;
      }
      const s = this.score;
      const lead = s[winnerTeam] - s[loserTeam];
      if (info.scored && s[winnerTeam] >= this.pointsToWin && lead >= this.winBy) {
        this.games[winnerTeam]++;
        info.gameWon = winnerTeam;
        if (this.games[winnerTeam] >= this.gamesToWin) {
          this.winner = winnerTeam;
          info.matchWon = winnerTeam;
        }
      }
    }
    this.pointInfo = info;
    this.emit({ type: 'point', ...info, call: this.scoreCall(), score: [...this.score], games: [...this.games] });
    this.hooks.onRallyEnd?.(info);
  }

  _sideOutOrSecondServer() {
    if (this.mode === 'doubles' && this.serverNum === 1 && this.teams[this.servingTeam].length === 2) {
      this.serverNum = 2;
      const partner = this.teams[this.servingTeam].find(p => p.index !== this.serverId);
      this.serverId = partner.index;
    } else {
      this.servingTeam = 1 - this.servingTeam;
      this.serverNum = 1;
      const team = this.teams[this.servingTeam];
      const right = team.find(p => p.courtSide === 'R') || team[0];
      this.serverId = right.index;
      this.emit({ type: 'sideout' });
    }
  }

  _nextGame() {
    this.score = [0, 0];
    this.servingTeam = (this.games[0] + this.games[1]) % 2 === 0 ? this.firstServerOfMatch : 1 - this.firstServerOfMatch;
    this.serverNum = this.mode === 'doubles' ? 2 : 1;
    this._initCourtSides();
  }

  // ---------- Simulation ----------

  update(dt) {
    // Fixed-step simulation with an accumulator.
    this._acc = (this._acc || 0) + Math.min(dt, 0.1);
    while (this._acc >= TICK) {
      this._acc -= TICK;
      this.tick(TICK);
    }
  }

  tick(dt) {
    this.time += dt;
    this.phaseT += dt;
    for (const p of this.players) {
      if (p.anim.swing >= 0) { p.anim.swing += dt; if (p.anim.swing > 0.6) p.anim.swing = -1; }
      if (p.anim.celebrate >= 0) p.anim.celebrate += dt;
      if (p.anim.sad >= 0) p.anim.sad += dt;
      if (p.anim.emote) { p.anim.emoteT += dt; if (p.anim.emoteT > 2.2) { p.anim.emote = ''; p.anim.emoteT = -1; } }
      if (p.kind === 'human') this._personalInputs(p);
    }
    for (const p of this.players) if (p.ai) p.ai.update(this, dt);

    switch (this.phase) {
      case 'setup': this._tickSetup(dt); break;
      case 'serve': this._tickServe(dt); break;
      case 'rally': this._tickRally(dt); break;
      case 'point': this._tickPoint(dt); break;
      default: this._movePlayers(dt); break;
    }
    for (const p of this.players) p.prevInput = { ...p.input };
  }

  _personalInputs(p) {
    const i = p.input, pi = p.prevInput;
    if (i.sig && !pi.sig && p.sigMeter >= 1 && !p.sigArmed) {
      p.sigArmed = true;
      this.emit({ type: 'sigArmed', player: p.index, sig: p.personality.signature });
    }
    if (i.emote && i.emote !== pi.emote && this.phase !== 'rally') this.playEmote(p, i.emote - 1);
  }

  playEmote(p, slot, delay = 0) {
    const id = p.personality.emotes[slot];
    if (!id) return;
    p.anim.emote = id;
    p.anim.emoteT = -delay;
    this.emit({ type: 'emote', player: p.index, emote: id });
  }

  _addMeter(p, amount) {
    if (!p || p.sigArmed) return;
    const before = p.sigMeter;
    p.sigMeter = Math.min(1, p.sigMeter + amount);
    if (before < 1 && p.sigMeter >= 1) this.emit({ type: 'sigReady', player: p.index });
  }

  _tickSetup(dt) {
    const dur = 0.85;
    const t = clamp(this.phaseT / dur, 0, 1);
    const e = t * t * (3 - 2 * t);
    for (const p of this.players) {
      if (!p.setupTo) continue;
      const nx = p.setupFrom.x + (p.setupTo.x - p.setupFrom.x) * e;
      const nz = p.setupFrom.z + (p.setupTo.z - p.setupFrom.z) * e;
      p.vx = (nx - p.x) / dt; p.vz = (nz - p.z) / dt;
      p.x = nx; p.z = nz;
    }
    this._holdBallForServe();
    if (t >= 1) { for (const p of this.players) { p.vx = p.vz = 0; } this._beginServe(); }
  }

  _tickServe(dt) {
    this._movePlayers(dt);
    const s = this.server;
    this._holdBallForServe();
    if (s.kind === 'human') {
      const pressed = ['drive', 'dink', 'lob'].find(k => s.input[k] && !s.prevInput[k]);
      if (pressed && s.serveCharge < 0) { s.serveCharge = 0; s.serveType = pressed; }
      if (s.serveCharge >= 0) {
        if (s.input[s.serveType]) {
          s.serveCharge = Math.min(1.35, s.serveCharge + dt * SERVE_CHARGE_RATE);
        } else {
          const sg = teamSign(s.team);
          // Aim from the server's own view: right = +1, toward the net = +1
          const aimX = s.input.mx * sg;
          const aimZ = s.input.mz * sg; // pulling back = deeper
          this.performServe(s, s.serveType, Math.max(0.15, s.serveCharge), aimX, clamp(aimZ, -1, 1), 1, s.input.aim ? { x: s.input.ax, z: s.input.az } : null);
          s.serveCharge = -1;
        }
      }
    }
  }

  _tickPoint(dt) {
    this._movePlayers(dt);
    // Let the ball keep flying for the replay feel, without rules.
    if (this.ball.p.y > -1) stepBall(this.ball, dt);
    if (this.phaseT >= this.pointPause && this.autoNext) this.advanceAfterPoint();
  }

  advanceAfterPoint() {
    const info = this.pointInfo;
    if (this.winner !== null) {
      if (this.phase !== 'over') {
        this.phase = 'over';
        this.phaseT = 0;
        this.emit({ type: 'matchOver', winner: this.winner, games: [...this.games] });
      }
      return;
    }
    if (info && info.gameWon !== undefined) {
      this.emit({ type: 'gameOver', winner: info.gameWon, games: [...this.games] });
      this._nextGame();
    }
    this.startPointSetup(false);
  }

  _movePlayers(dt) {
    for (const p of this.players) {
      if (p.kind === 'machine' || p.kind === 'dummy') { p.vx = p.vz = 0; continue; }
      let mx = p.input.mx, mz = p.input.mz;
      const m = Math.hypot(mx, mz);
      if (m > 1) { mx /= m; mz /= m; }
      const maxS = PLAYER.maxSpeed * p.speedMul * (p.serveCharge >= 0 ? 0 : 1);
      const tvx = mx * maxS, tvz = mz * maxS;
      const a = (m > 0.05 ? PLAYER.accel : PLAYER.decel) * dt;
      p.vx += clamp(tvx - p.vx, -a, a);
      p.vz += clamp(tvz - p.vz, -a, a);
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      this._constrain(p);
      if (p.volleyT >= 0) {
        p.volleyT += dt;
        if (p.volleyT < 0.45 && this.phase === 'rally' && Math.abs(p.z) < COURT.kitchen) {
          p.volleyT = -1;
          this.endRally(1 - p.team, 'Kitchen fault', p);
        } else if (p.volleyT >= 0.45) p.volleyT = -1;
      }
    }
  }

  _constrain(p) {
    const s = teamSign(p.team);
    const maxX = COURT.halfWidth + COURT.runoffX;
    const maxZ = COURT.halfLength + COURT.runoffZ;
    p.x = clamp(p.x, -maxX, maxX);
    if (s > 0) p.z = clamp(p.z, 0.3, maxZ); else p.z = clamp(p.z, -maxZ, -0.3);
    if (this.phase === 'serve' && p === this.server) {
      // Server stays behind the baseline, in the correct half.
      const hx = Math.sign(sideX(p.team, p.courtSide));
      const ax = clamp(p.x * hx, 0.05, COURT.halfWidth - 0.1);
      p.x = ax * hx;
      if (Math.abs(p.z) < COURT.halfLength + 0.15) p.z = s * (COURT.halfLength + 0.15);
    }
  }

  _tickRally(dt) {
    this._movePlayers(dt);
    if (this.phase !== 'rally') return;
    // Shot presses are read every tick so an early press is never lost.
    for (const p of this.players) if (p.kind === 'human') this._updateQueue(p);
    this.rallyT += dt;
    const b = this.ball;
    const ev = stepBall(b, dt);
    if (ev === 'net' || ev === 'netcord') this.emit({ type: ev, x: b.p.x, y: b.p.y, z: b.p.z });
    if (ev === 'bounce') this._onBounce();
    if (this.phase !== 'rally') return;

    // Contact
    this._tryHits(dt);

    // Safety: ball left the venue or the rally stalled.
    if (Math.abs(b.p.x) > 30 || Math.abs(b.p.z) > 40 || this.rallyT > 14) {
      const loser = this.lastHitTeam >= 0 ? this.lastHitTeam : 1;
      this.endRally(1 - loser, 'Out', this.players[this.lastHitter] || null);
    }
  }

  _onBounce() {
    const b = this.ball;
    const sideTeam = b.p.z > 0 ? 0 : 1;
    this.emit({ type: 'bounce', x: b.p.x, z: b.p.z, speed: Math.hypot(b.v.x, b.v.z) });
    const hitter = this.players[this.lastHitter] || null;
    if (this.bounces === 0) {
      const info = { x: b.p.x, z: b.p.z, hitterTeam: this.lastHitTeam, hitter: this.lastHitter, serve: this.isServeInFlight, shotIndex: this.rallyShots };
      let fault = null;
      if (sideTeam === this.lastHitTeam) fault = 'Net';
      else if (this.isServeInFlight) {
        const label = hitter ? hitter.courtSide : 'R';
        const boxX = sideX(sideTeam, label);
        const okSide = Math.sign(b.p.x) === Math.sign(boxX) || Math.abs(b.p.x) < LINE_MARGIN;
        const okDepth = Math.abs(b.p.z) > COURT.kitchen + LINE_MARGIN && Math.abs(b.p.z) <= COURT.halfLength + LINE_MARGIN;
        const okWide = Math.abs(b.p.x) <= COURT.halfWidth + LINE_MARGIN;
        if (!okDepth && Math.abs(b.p.z) <= COURT.kitchen + LINE_MARGIN) fault = 'Short serve';
        else if (!(okSide && okDepth && okWide)) fault = 'Serve out';
      } else if (!inCourt(b.p.x, b.p.z, LINE_MARGIN)) fault = 'Out';
      info.fault = fault;
      this.emit({ type: 'land', ...info });
      this.hooks.onLand?.(info);
      this.isServeInFlight = false;
      if (fault) {
        if (this.lastHitTeam >= 0) this.endRally(1 - this.lastHitTeam, fault, hitter);
        else this.endRally(0, fault, null);
        return;
      }
      this.bounces = 1;
    } else {
      this.bounces++;
      // Second bounce: the team on that side failed to return it.
      const winner = 1 - sideTeam;
      this.endRally(winner, winner === this.lastHitTeam ? 'Winner' : 'Double bounce', null);
    }
  }

  _tryHits() {
    const b = this.ball;
    for (const p of this.players) {
      if (p.kind === 'machine' || p.kind === 'dummy') continue;
      if (p.team === this.lastHitTeam) { p.lastDist = Infinity; continue; }
      const s = teamSign(p.team);
      if (b.p.z * s < -0.05) { p.lastDist = Infinity; continue; }  // still on the other side
      if (this.bounces === 0 && !this.canVolley) { p.lastDist = Infinity; continue; } // must let it bounce
      if (this.bounces >= 2) continue;
      // Players standing in the kitchen let the ball bounce rather than volley illegally.
      if (this.bounces === 0 && Math.abs(p.z) < COURT.kitchen) { p.lastDist = Infinity; continue; }
      if (p.kind === 'ai' && this.bounces === 0 && p.ai.plan && p.ai.plan.bounces >= 1) continue;
      if (!p.queued) { p.lastDist = Infinity; continue; }
      const dx = b.p.x - p.x, dz = b.p.z - p.z;
      const dh = Math.hypot(dx, dz);
      const inHeight = b.p.y >= PLAYER.minContactHeight && b.p.y <= PLAYER.maxContactHeight;
      const ok = dh <= PLAYER.reach && inHeight;
      const passing = dh > p.lastDist + 1e-4;
      const lastChance = this.bounces === 1 && b.v.y < 0 && b.p.y < 0.18;
      const ripe = dh <= PLAYER.idealReach * 0.9 || passing || lastChance || (b.p.y > 1.6 && dh < 1.1);
      p.lastDist = dh;
      if (ok && ripe) { this._hit(p, dh); return; }
    }
  }

  _updateQueue(p) {
    if (p.kind !== 'human') return; // AI queues through its controller
    const keys = ['drive', 'dink', 'lob'];
    const pressed = keys.find(k => p.input[k] && !p.prevInput[k]);
    // Online clients report their own time-to-contact at the press, so lag doesn't skew timing.
    if (pressed) p.queued = { type: pressed, held: true, charge: 0, t: this.time, lead: p.input.lead };
    if (p.queued) {
      if (p.queued.held && p.input[p.queued.type]) {
        p.queued.charge = Math.min(1, (this.time - p.queued.t) / SHOT_CHARGE_TIME);
      } else p.queued.held = false;
      if (this.time - p.queued.t > 2.2) p.queued = null;
    }
  }

  queueAIShot(p, type, aim, quality) {
    p.queued = { type, held: false, charge: quality, t: this.time };
    p.aiShot = aim;
  }

  _hit(p, dh) {
    const b = this.ball;
    const s = teamSign(p.team);
    const q = p.queued;
    const isVolley = this.bounces === 0;
    const h = b.p.y;
    const rel = (b.p.x - p.x) * s;           // + means the ball is to the player's right
    const forehand = rel > -0.12;
    const inKitchenNow = Math.abs(p.z) < COURT.kitchen;

    // Contact quality: charge, reach and balance.
    const posQ = 1 - clamp((dh - PLAYER.idealReach) / (PLAYER.reach - PLAYER.idealReach), 0, 1) * 0.8;
    const speed = Math.hypot(p.vx, p.vz) / PLAYER.maxSpeed;
    const balance = 1 - clamp(speed, 0, 1) * 0.55;
    // Perfect Timing: how long before contact the swing was started.
    const timing = p.kind === 'human' ? gradeTiming(q.lead != null ? q.lead : this.time - q.t) : null;
    let quality = timing ? clamp(0.55 * timing.score + 0.25 * posQ + 0.2 * balance, 0.05, 1) : 0;
    if (p.kind === 'ai') quality = clamp(q.charge * (0.7 + 0.3 * posQ), 0.05, 1);

    let type = q.type;
    const sig = p.sigArmed ? SIGNATURES.find(x => x.id === p.personality.signature) : null;
    if (sig) type = sig.base;
    let shotName;
    let flightTime, topspin, netClear, tx, tz;
    const inc = Math.hypot(b.v.x, b.v.y, b.v.z);
    const smash = type === 'drive' && h > 1.5 && Math.abs(p.z) < COURT.halfLength - 1.2;
    let curve = p.kind === 'ai' ? (p.aiShot?.curve || 0) : p.input.curve;

    // Default target: a little cross-court; human aim overrides.
    let aimX, aimDepth; // aimX in -1..1 from the hitter's view (right +), aimDepth -1 (short) .. 1 (deep)
    if (p.kind === 'ai' && p.aiShot) {
      tx = p.aiShot.tx; tz = p.aiShot.tz;
    } else {
      aimX = p.input.mx * s;
      aimDepth = clamp(p.input.mz * s, -1, 1); // pulling back = deeper
      if (Math.abs(aimX) < 0.15) aimX = clamp(-p.x * s / COURT.halfWidth * 0.5, -0.5, 0.5);
      if (p.input.aim) {
        // Mouse aim: an exact spot on the opponent's side.
        tx = clamp(p.input.ax, -(COURT.halfWidth - 0.12), COURT.halfWidth - 0.12);
        tz = -s * clamp(-s * p.input.az, 0.45, COURT.halfLength - 0.1);
      }
    }

    if (smash) {
      shotName = 'Smash';
      flightTime = 0.42 - quality * 0.12;
      topspin = 60; netClear = 0.05;
      if (tx === undefined) { tx = aimX * s * (COURT.halfWidth - 0.45); tz = -s * (3.6 + aimDepth * 1.2); }
      p.stats.smashes++;
    } else if (type === 'drive') {
      shotName = isVolley ? 'Punch Volley' : (forehand ? 'Forehand Drive' : 'Backhand Drive');
      flightTime = (isVolley ? 0.95 : 1.0) - quality * 0.33;
      if (h < 0.45) flightTime += 0.18;
      topspin = p.input.slice ? -90 : 140;
      if (p.input.slice) { shotName = isVolley ? 'Slice Volley' : (forehand ? 'Forehand Slice' : 'Backhand Slice'); flightTime += 0.08; }
      netClear = 0.08 + (1 - quality) * 0.15;
      if (tx === undefined) { tx = aimX * s * (COURT.halfWidth - 0.55); tz = -s * (COURT.halfLength - 1.4 + aimDepth * 0.9); }
      p.stats.drives++;
    } else if (type === 'dink') {
      const deep = Math.abs(p.z) > COURT.kitchen + 1.6;
      shotName = isVolley ? 'Drop Volley' : deep ? 'Third-Shot Drop' : (forehand ? 'Forehand Dink' : 'Backhand Dink');
      flightTime = deep ? 1.35 - quality * 0.15 : 1.05 - quality * 0.12;
      topspin = p.input.slice ? -60 : 25;
      netClear = 0.06 + (1 - quality) * 0.12;
      if (tx === undefined) { tx = aimX * s * (COURT.halfWidth - 0.5); tz = -s * (COURT.kitchen * 0.62 + aimDepth * 0.45); }
      p.stats.dinks++;
    } else {
      shotName = 'Lob';
      flightTime = 2.3 - quality * 0.2;
      topspin = p.input.slice ? -40 : 60;
      netClear = 1.8;
      if (tx === undefined) { tx = aimX * s * (COURT.halfWidth - 0.6); tz = -s * (COURT.halfLength - 0.9 + aimDepth * 0.4); }
      p.stats.lobs++;
    }

    // Errors scale with poor contact, incoming pace and shot difficulty.
    const base = smash ? 0.75 : type === 'drive' ? 0.7 : type === 'dink' ? 0.35 : 0.95;
    let err = base * (1.25 - quality) * (0.75 + Math.min(inc, 25) / 40) * (isVolley ? 1.12 : 1);
    if (curve) { err *= 1.15; shotName = 'Curving ' + shotName; }
    if (timing) {
      if (timing.grade === 'perfect') { err *= 0.4; flightTime *= 0.9; p.stats.perfects++; }
      else if (timing.grade === 'late') err *= 1.35;
      else if (timing.grade === 'early') err *= 1.15;
    }
    let sidespin = curve ? -curve * 220 : 0;
    if (sig) {
      shotName = sig.name;
      if (sig.id === 'rocket') { flightTime *= 0.8; err *= 0.45; }
      else if (sig.id === 'feather') { err *= 0.3; netClear = 0.04; if (!(p.kind === 'human' && p.input.aim)) tz = -s * COURT.kitchen * 0.5; }
      else if (sig.id === 'thunder') { shotName = smash ? 'Thunder Smash' : 'Thunder Drive'; flightTime *= smash ? 0.8 : 0.85; err *= 0.5; }
      else if (sig.id === 'moonball') { err *= 0.4; if (!(p.kind === 'human' && p.input.aim)) tz = -s * (COURT.halfLength - 0.45); }
      else if (sig.id === 'banana') { const dir = curve || (tx * s > 0 ? -1 : 1); sidespin = -dir * 380; err *= 0.55; }
      p.sigArmed = false;
      p.sigMeter = 0;
    }
    if (p.kind === 'ai') err *= p.ai.diff.aimError * 1.25;
    if (p.kind === 'ai' && this.rng() < p.ai.diff.errorRate) err += 1.0;   // the occasional unforced error
    tx += gauss(this.rng) * err * 0.7;
    tz += gauss(this.rng) * err * (type === 'dink' ? 0.7 : 1);
    // Never aim behind the hitter.
    if (tz * s > -0.4) tz = -s * 0.4;

    const from = { x: b.p.x, y: Math.max(0.1, h), z: b.p.z };
    const sol = solveShot(from, tx, tz, { flightTime: Math.max(0.24, flightTime), topspin, sidespin, netClear: netClear - err * 0.12 });
    b.v = sol.v;
    b.w = sol.w;

    // Rules: volleying inside the kitchen is a fault.
    p.anim.swing = 0;
    p.anim.kind = smash ? 'smash' : (type === 'dink' && !isVolley ? (forehand ? 'dinkfh' : 'dinkbh') : (forehand ? 'fh' : 'bh'));
    p.anim.shot = shotName;
    p.anim.sig = sig ? sig.id : '';
    p.stats.shots++;
    this._addMeter(p, 0.04 + (quality > 0.8 ? 0.03 : 0));
    if (isVolley) p.stats.volleys++;
    p.queued = null;
    p.aiShot = null;
    p.lastDist = Infinity;
    this.lastHitTeam = p.team;
    this.lastHitter = p.index;
    this.rallyShots++;
    this.bounces = 0;
    const spd = Math.hypot(b.v.x, b.v.y, b.v.z);
    this.emit({ type: 'hit', player: p.index, shot: shotName, speed: spd, volley: isVolley, quality, x: from.x, y: from.y, z: from.z, smash, sig: sig ? sig.id : '', curve, timing: timing ? timing.grade : '' });
    if (timing && timing.grade === 'perfect') this._addMeter(p, 0.06);
    for (const o of this.players) if (o.ai) o.ai.onBallHit(this, p);
    this.hooks.onHit?.({ player: p, shot: shotName, volley: isVolley, quality, type, forehand, smash });

    if (isVolley) {
      if (inKitchenNow) { this.endRally(1 - p.team, 'Kitchen fault', p); return; }
      p.volleyT = 0;
    }
  }

  /** Hand a disconnected player over to the computer. */
  replaceWithAI(index, difficulty = 'pro') {
    const p = this.players[index];
    if (!p) return;
    const diff = DIFFICULTY[difficulty] || DIFFICULTY.pro;
    p.kind = 'ai';
    p.difficulty = difficulty;
    p.speedMul = diff.speed;
    p.input = emptyInput();
    p.queued = null;
    p.serveCharge = -1;
    p.ai = new AIController(p, diff, this.rng);
    if (this.phase === 'serve') p.ai.onServePhase(this);
  }

  // Compact state for the network and for rendering.
  snapshot() {
    return {
      t: this.time,
      phase: this.phase,
      phaseT: this.phaseT,
      ball: { p: this.ball.p, v: this.ball.v },
      score: this.score, games: this.games,
      servingTeam: this.servingTeam, serverNum: this.serverNum, serverId: this.serverId,
      rallyShots: this.rallyShots, bounces: this.bounces, lastHitTeam: this.lastHitTeam,
      winner: this.winner,
      players: this.players.map(p => ({
        x: p.x, z: p.z, vx: p.vx, vz: p.vz,
        anim: p.anim, serveCharge: p.serveCharge, courtSide: p.courtSide, sigMeter: p.sigMeter, sigArmed: p.sigArmed,
        queued: p.queued ? { type: p.queued.type, charge: p.queued.charge } : null,
      })),
    };
  }

  // Apply a snapshot (online clients mirror the server's match).
  applySnapshot(s) {
    this.time = s.t; this.phase = s.phase; this.phaseT = s.phaseT;
    this.ball.p = { ...s.ball.p }; this.ball.v = { ...s.ball.v };
    this.score = s.score; this.games = s.games;
    this.servingTeam = s.servingTeam; this.serverNum = s.serverNum; this.serverId = s.serverId;
    this.rallyShots = s.rallyShots; this.bounces = s.bounces; this.lastHitTeam = s.lastHitTeam;
    this.winner = s.winner;
    s.players.forEach((sp, i) => {
      const p = this.players[i];
      if (!p) return;
      Object.assign(p, { x: sp.x, z: sp.z, vx: sp.vx, vz: sp.vz, serveCharge: sp.serveCharge, courtSide: sp.courtSide, queued: sp.queued, sigMeter: sp.sigMeter ?? 0, sigArmed: !!sp.sigArmed });
      p.anim = { ...sp.anim };
    });
  }
}

export { netHeightAt };
