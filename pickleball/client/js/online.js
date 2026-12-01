// Online match session: mirrors the server's authoritative match with
// snapshot interpolation, plus client-side prediction for your own movement.
import { Match } from '/shared/match.js';
import { PLAYER, COURT, teamSign } from '/shared/constants.js';
import { net } from './net.js';
import { input } from './input.js';
import { settings } from './storage.js';
import { randomLook } from './items.js';
import { controlsListHTML, handleMatchEvents, worldInput, applyMouseAim, startIntro, endIntro, timeToContact, timingFrame } from './game.js';
import * as audio from './audio.js';
import { el } from './dom.js';
import { profile } from './storage.js';
const profileLook = () => ({ useCustomModel: !!profile.look.useCustomModel, modelYaw: profile.look.modelYaw || 0 });

const INTERP_DELAY = 0.1;

function lerp(a, b, t) { return a + (b - a) * t; }

export class OnlineSession {
  constructor(app, start, { onEnd, onLeave }) {
    this.app = app;
    this.onEnd = onEnd;
    this.onLeave = onLeave;
    this.localIndex = start.yourIndex;
    this.snaps = [];
    this.pendingEv = [];
    this.clock = null;
    this.sendT = 0;
    this.lastSent = '';
    this.ended = false;
    this.pred = null;
    const players = start.players.map(p => ({ ...p, kind: 'remote', look: p.look || randomLook() }));
    players[this.localIndex].kind = 'human';
    players[this.localIndex].look = { ...(players[this.localIndex].look || {}), ...profileLook() };
    this.match = new Match({ mode: start.mode, players, autoStart: false, gamesToWin: start.gamesToWin || 1 });
    this.match.startPointSetup(true);
    this.match.drainEvents();
    this.match.phase = 'setup';
    const myTeam = players[this.localIndex].team;
    app.view.attachMatch(this.match, { localIndex: this.localIndex, perspectiveTeam: myTeam, venue: start.venue || 'arena', mode: 'game' });
    app.hud.show(this.match, this.localIndex, { scoreboard: true, nametags: true, hint: true });
    // AI difficulty labels for intro cards
    start.players.forEach((p, i) => { if (p.ai) { this.match.players[i].kind = 'remote'; this.match.players[i].difficulty = p.difficulty; } });
    if (start.intro) { startIntro(this, this.match, app.hud, { skippable: false }); this.introEnds = performance.now() + start.intro * 1000; this.introTotal = start.intro; }
    this.status = el('<div class="net-status"></div>');
    app.hud.root.appendChild(this.status);
    input.gameActive = true;
    audio.stopMusic();
    audio.startCrowd(app.view.venue.venue.crowd);
    this.offs = [
      net.on('snap', m => this._onSnap(m)),
      net.on('matchEnd', m => this._onEnd(m)),
      net.on('notice', m => app.hud.message(m.text, 'info')),
      net.on('disconnected', () => { if (!this.ended) { this.ended = true; app.hud.message('Connection lost', 'bad'); setTimeout(() => this.leave(false), 1800); } }),
    ];
  }

  _onSnap(msg) {
    const s = msg.s;
    const now = performance.now() / 1000;
    if (this.clock === null) this.clock = s.t - now;
    // Drift the clock offset gently toward the latest server time
    this.clock = lerp(this.clock, s.t - now, 0.05);
    this.snaps.push(s);
    if (this.snaps.length > 40) this.snaps.shift();
    for (const e of msg.ev || []) this.pendingEv.push({ t: s.t, e });
  }

  _interpolated(renderT) {
    const S = this.snaps;
    if (!S.length) return null;
    let i = S.length - 1;
    while (i > 0 && S[i - 1].t > renderT) i--;
    const b = S[i], a = S[Math.max(0, i - 1)];
    if (a === b || renderT >= b.t) return b;
    const t = Math.max(0, Math.min(1, (renderT - a.t) / (b.t - a.t || 1)));
    // A bounce or hit between snapshots: avoid smoothing through it
    const jump = Math.sign(a.ball.v.y) !== Math.sign(b.ball.v.y) && b.ball.v.y > 0 || Math.sign(a.ball.v.z) !== Math.sign(b.ball.v.z);
    const ball = jump ? b.ball : {
      p: { x: lerp(a.ball.p.x, b.ball.p.x, t), y: lerp(a.ball.p.y, b.ball.p.y, t), z: lerp(a.ball.p.z, b.ball.p.z, t) },
      v: b.ball.v,
    };
    return {
      ...b, ball,
      players: b.players.map((pb, k) => {
        const pa = a.players[k] || pb;
        return { ...pb, x: lerp(pa.x, pb.x, t), z: lerp(pa.z, pb.z, t) };
      }),
    };
  }

  update(dt) {
    if (input.consumePause()) this._togglePause();
    const m = this.match;
    if (this.intro) {
      if (this.snaps.length || performance.now() > this.introEnds) endIntro(this, this.app.hud);
      else {
        // Online intros follow the wall clock so every player's walkout fits the server's countdown.
        const it = this.intro;
        const total = this.introTotal, elapsed = total - (this.introEnds - performance.now()) / 1000;
        const per = total / it.order.length;
        const idx = Math.min(it.order.length - 1, Math.floor(elapsed / per));
        if (idx !== it.i) { it.i = idx; this.app.hud.introCard(this.match.players[it.order[idx]], this.match, this.localIndex); }
        it.dur = per; it.t = elapsed - idx * per;
        this.app.hud.update(dt, this.app.view);
        return;
      }
    }
    const now = performance.now() / 1000;
    const renderT = this.clock === null ? 0 : now + this.clock - INTERP_DELAY;
    const snap = this._interpolated(renderT);
    const local = m.players[this.localIndex];
    let inp = applyMouseAim(worldInput(input.read(), local.team), this.app.view, m, this.localIndex);
    if (this.menuOpen) inp = { mx: 0, mz: 0, drive: false, dink: false, lob: false, slice: false };
    // Report time-to-contact at the press so the server grades timing without lag skew
    const tC = timeToContact(m, this.localIndex);
    this.tState = this.tState || { prev: {} };
    const pressedNow = timingFrame(this.tState, inp, tC);
    if (pressedNow && tC != null) inp.lead = +tC.toFixed(3);
    this.app.hud.updateTiming(tC, m.players[this.localIndex], this.app.view);
    // Send input at ~30 Hz (or immediately when buttons change)
    this.sendT -= dt;
    const key = `${inp.drive}${inp.dink}${inp.lob}${inp.slice}${inp.curve}${inp.sig}${inp.emote}`;
    if (inp.lead != null) { this.lead = inp.lead; this.leadT = 0.25; }
    if (this.leadT > 0) { this.leadT -= dt; inp.lead = this.lead; } else this.lead = null;
    if (this.sendT <= 0 || key !== this.lastSent) {
      net.send('input', { mx: +inp.mx.toFixed(3), mz: +inp.mz.toFixed(3), drive: inp.drive, dink: inp.dink, lob: inp.lob, slice: inp.slice, curve: inp.curve, sig: inp.sig, emote: inp.emote, aim: inp.aim, ax: +inp.ax.toFixed(2), az: +inp.az.toFixed(2), lead: inp.lead ?? null });
      this.sendT = 1 / 30; this.lastSent = key;
    }
    if (snap) {
      m.applySnapshot(snap);
      // Prediction: integrate our own movement locally and ease toward the server
      const latest = this.snaps[this.snaps.length - 1];
      const srv = latest.players[this.localIndex];
      const free = latest.phase === 'rally' || (latest.phase === 'serve' && latest.serverId !== this.localIndex) || latest.phase === 'point';
      if (!this.pred || !free) this.pred = { x: srv.x, z: srv.z, vx: srv.vx, vz: srv.vz };
      else {
        const p = this.pred;
        const maxS = PLAYER.maxSpeed;
        const a = (Math.hypot(inp.mx, inp.mz) > 0.05 ? PLAYER.accel : PLAYER.decel) * dt;
        const clampN = (v, lim) => Math.max(-lim, Math.min(lim, v));
        p.vx += clampN(inp.mx * maxS - p.vx, a);
        p.vz += clampN(inp.mz * maxS - p.vz, a);
        p.x += p.vx * dt; p.z += p.vz * dt;
        const s = teamSign(local.team);
        p.z = s > 0 ? Math.max(0.3, p.z) : Math.min(-0.3, p.z);
        p.x = Math.max(-(COURT.halfWidth + COURT.runoffX), Math.min(COURT.halfWidth + COURT.runoffX, p.x));
        const k = Math.min(1, dt * 5);
        const err = Math.hypot(srv.x - p.x, srv.z - p.z);
        if (err > 1.5) { p.x = srv.x; p.z = srv.z; } else { p.x += (srv.x - p.x) * k; p.z += (srv.z - p.z) * k; }
      }
      local.x = this.pred.x; local.z = this.pred.z; local.vx = this.pred.vx; local.vz = this.pred.vz;
    }
    // Fire events when the interpolated view reaches them
    const due = [];
    while (this.pendingEv.length && this.pendingEv[0].t <= renderT + 0.02) due.push(this.pendingEv.shift().e);
    if (due.length) handleMatchEvents(due, m, this.localIndex, this.app.view, this.app.hud);
    this.app.hud.update(dt, this.app.view);
    this.status.textContent = `ONLINE · ${net.latency} ms`;
  }

  viewOpts() { return { celebrate: this.match.phase === 'over', intro: this.intro ? { index: this.intro.order[this.intro.i], t: this.intro.t, dur: this.intro.dur } : null }; }

  _togglePause() {
    if (this.menuOpen) { document.getElementById('pause')?.remove(); this.menuOpen = false; return; }
    this.menuOpen = true;
    const ov = el(`<div class="overlay" id="pause"><div class="dialog"><h2 class="title">Online match</h2><p class="muted">The match keeps running while this menu is open.</p>
      <div class="pause-list"><button class="btn" data-a="resume">Back to the match</button><button class="btn ghost" data-a="quit">Leave match (forfeit)</button></div>${controlsListHTML()}</div></div>`);
    ov.addEventListener('click', e => {
      const a = e.target.closest('button')?.dataset.a;
      if (a === 'resume') this._togglePause();
      if (a === 'quit') { net.send('forfeit'); this.leave(true); }
    });
    document.getElementById('ui').appendChild(ov);
  }

  _onEnd(msg) {
    if (this.ended) return;
    this.ended = true;
    setTimeout(() => {
      this.destroy();
      this.onEnd(msg, this.match);
    }, 3600);
  }

  leave(forfeit) {
    this.ended = true;
    this.destroy();
    this.onLeave?.(forfeit);
  }

  destroy() {
    this.offs.forEach(f => f());
    input.gameActive = false;
    document.getElementById('pause')?.remove();
    this.app.hud.hide();
    audio.stopCrowd();
  }
}
