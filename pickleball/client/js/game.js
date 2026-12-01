// A local match session: builds the Match, feeds input, plays sounds and drives the HUD.
import { Match, TIMING, gradeTiming } from '/shared/match.js';
import { predictPath } from '/shared/physics.js';
import { PLAYER } from '/shared/constants.js';
import { COURT, teamSign, sideX } from '/shared/constants.js';
import { input, keyLabel } from './input.js';
import { profile, settings } from './storage.js';
import { randomLook, titleName } from './items.js';
import { randomPersonality, SIGNATURES, EMOTES, AI_TITLES } from '/shared/personality.js';
import * as audio from './audio.js';
import { el, esc } from './dom.js';

export const AI_NAMES = ['Maya Ortiz', 'Jules Park', 'Dev Kapoor', 'Sam Reyes', 'Theo Grant', 'Nia Brooks', 'Lena Ruiz', 'Kai Morgan', 'Ari Cohen', 'Rosa Diaz', 'Ben Okafor', 'Ivy Chen', 'Leo Rossi', 'Zara Ali', 'Max Weber', 'Tess Lund'];
const AI_ICONS = ['🦅', '🐺', '🦁', '🐙', '🦉', '🐝', '🐬', '🦖'];

export function aiPlayer(team, difficulty, name, seedIdx = 0) {
  return {
    team, kind: 'ai', difficulty, name: name || AI_NAMES[Math.floor(Math.random() * AI_NAMES.length)], look: randomLook(), personality: randomPersonality(),
    avatar: { type: 'icon', icon: AI_ICONS[seedIdx % AI_ICONS.length], color: team ? '#7a1f2b' : '#1f3f7a' },
  };
}

export function localPlayer(team = 0) {
  return { team, kind: 'human', name: profile.name, look: profile.look, avatar: profile.avatar, id: 'local', personality: { ...profile.personality, titleName: titleName(profile.personality.title) } };
}

const REASON_TEXT = {
  'Out': 'Out!', 'Net': 'Into the net', 'Kitchen fault': 'Kitchen fault!', 'Serve out': 'Fault!', 'Short serve': 'Short serve!',
  'Winner': 'Winner!', 'Double bounce': 'Point!',
};

/** Shared event handling for local and online sessions. */
export function handleMatchEvents(events, match, localIndex, view, hud) {
  const local = match.players[localIndex];
  const camZ = view.camera.position;
  for (const e of events) {
    view.effect(e);
    if (e.type === 'hit' && e.sig) {
      const p = match.players[e.player];
      hud.message(e.shot, local && p.team === local.team ? 'good' : 'info', p.personality?.nickname ? `“${p.personality.nickname}”` : '');
      audio.sfxSignature();
    }
    if (e.type === 'sigArmed' && e.player === localIndex) {
      const sig = SIGNATURES.find(x => x.id === e.sig);
      hud.popup(`${sig?.name || 'Signature'} armed`, 'next shot', view.screenPos(local.x, 2.4, local.z));
      audio.sfxUI('unlock');
    } else if (e.type === 'sigReady' && e.player === localIndex) {
      hud.popup('Signature ready!', 'press ' + hud.keyFor('signature'), view.screenPos(local.x, 2.4, local.z));
    } else if (e.type === 'emote' && e.player !== localIndex) {
      const p = match.players[e.player];
      const em = EMOTES.find(x => x.id === e.emote);
      if (p && em) hud.popup(em.name, '', view.screenPos(p.x, 2.4, p.z));
    }
    if (e.type === 'hit') {
      const dist = Math.hypot((e.x ?? 0) - camZ.x, (e.z ?? 0) - camZ.z);
      audio.sfxPaddle(Math.min(1, (e.speed || 8) / 22), Math.max(0, dist - 6));
      if (e.player === localIndex && e.timing) {
        const p = match.players[e.player];
        hud.timingPopup(e.timing, view.screenPos(p.x, 1.2, p.z));
        if (e.timing === 'perfect') audio.sfxUI('tick');
      }
      if (e.player >= 0 && e.shot) {
        const p = match.players[e.player];
        const mine = e.player === localIndex;
        if (mine || e.smash) {
          const sp = view.screenPos(p.x, 2.3, p.z);
          hud.popup(e.shot, mine ? `${Math.round(e.speed * 2.237)} mph` : '', sp);
        }
      }
    } else if (e.type === 'bounce') {
      const dist = Math.hypot(e.x - camZ.x, e.z - camZ.z);
      audio.sfxBounce(e.speed, Math.max(0, dist - 6));
    } else if (e.type === 'net' || e.type === 'netcord') {
      audio.sfxNet();
    } else if (e.type === 'point') {
      const mine = local && e.winnerTeam === local.team;
      let text = REASON_TEXT[e.reason] || 'Point';
      if (e.reason === 'Winner' && e.rallyShots === 1) text = 'Ace!';
      let sub = '';
      if (e.matchWon !== undefined) sub = '';
      else if (e.gameWon !== undefined) sub = 'Game';
      else if (match.scoring) {
        if (e.sideOut) sub = 'Side out';
        else if (!e.scored && match.mode === 'doubles') sub = 'Second server';
        else sub = e.call;
        const s = match.score, st = match.servingTeam;
        if (s[st] >= match.pointsToWin - 1 && s[st] - s[1 - st] >= match.winBy - 1) sub = (match.games[st] + 1 >= match.gamesToWin ? 'Match point · ' : 'Game point · ') + e.call;
      }
      if (e.matchWon === undefined) hud.message(text, local ? (mine ? 'good' : 'bad') : 'info', sub);
      if (view.venue?.venue.crowd > 0.2) { if (e.faultPlayer >= 0) audio.sfxOoh(); else audio.sfxCheer(Math.min(1.4, 0.5 + e.rallyShots / 10)); }
    } else if (e.type === 'call') {
      if (match.scoring) audio.announce(e.text.split('-').join(' '));
    } else if (e.type === 'gameOver') {
      const mine = local && e.winner === local.team;
      hud.message(mine ? 'Game won' : 'Game lost', mine ? 'good' : 'bad', `Games ${e.games[local?.team ?? 0]}-${e.games[1 - (local?.team ?? 0)]}`);
    } else if (e.type === 'matchOver') {
      const mine = local && e.winner === local.team;
      hud.message(local ? (mine ? 'Victory!' : 'Defeat') : 'Match over', local ? (mine ? 'good' : 'bad') : 'info');
      audio.sfxCheer(2);
    }
  }
}

/** Convert screen-relative input to world space for a player on `team`. */
export function worldInput(raw, team) {
  const s = teamSign(team);
  return { mx: raw.mx * s, mz: raw.my * s, drive: raw.drive, dink: raw.dink, lob: raw.lob, slice: raw.slice, curve: raw.curve || 0, sig: !!raw.sig, emote: raw.emote || 0, aim: false, ax: 0, az: 0 };
}

/** Mouse aim: where the pointer meets the opponent's court. Also draws the target reticle. */
export function applyMouseAim(inp, view, match, localIndex) {
  const me = match.players[localIndex];
  if (!me || !settings.mouseAim) { view.setReticle(null); return inp; }
  const show = (match.phase === 'rally' && match.lastHitTeam !== me.team) || (match.phase === 'serve' && match.serverId === localIndex);
  const pt = view.groundPoint(input.mouseX, input.mouseY);
  if (!pt) { view.setReticle(null); return inp; }
  const s = teamSign(me.team);
  let x = Math.max(-(COURT.halfWidth - 0.12), Math.min(COURT.halfWidth - 0.12, pt.x));
  let z = -s * Math.max(0.45, Math.min(COURT.halfLength - 0.1, -s * pt.z));
  if (match.phase === 'serve' && match.serverId === localIndex) {
    // Serves must land in the diagonal box: show the target where it will actually go
    const boxSign = Math.sign(sideX(1 - me.team, me.courtSide));
    x = boxSign * Math.max(0.25, Math.min(COURT.halfWidth - 0.2, x * boxSign));
    z = -s * Math.max(COURT.kitchen + 0.45, Math.min(COURT.halfLength - 0.25, -s * z));
  }
  inp.aim = true; inp.ax = x; inp.az = z;
  const col = me.sigArmed ? (SIGNATURES.find(g => g.id === me.personality?.signature)?.color || '#ffffff') : inp.curve ? '#9fe8ff' : '#d8ff3a';
  view.setReticle(show ? { x, z } : null, col);
  return inp;
}

export class GameSession {
  constructor(app, cfg) {
    this.app = app;
    this.cfg = cfg;
    this.paused = false;
    this.endTimer = -1;
    this.ended = false;
    this.start();
  }

  start() {
    const cfg = this.cfg;
    let players = cfg.players;
    if (!players) {
      players = [localPlayer(0)];
      if (cfg.mode === 'doubles') players.push(aiPlayer(0, cfg.partnerDifficulty || cfg.difficulty, cfg.partnerName, 1));
      const names = cfg.opponentNames || [];
      players.push(aiPlayer(1, cfg.difficulty, names[0], 2));
      if (cfg.mode === 'doubles') players.push(aiPlayer(1, cfg.difficulty, names[1], 3));
    }
    this.localIndex = players.findIndex(p => p.kind === 'human');
    this.match = new Match({
      mode: cfg.mode, players,
      scoring: cfg.scoring !== false,
      gamesToWin: cfg.gamesToWin || 1,
      firstServer: cfg.firstServer ?? (Math.random() < 0.5 ? 0 : 1),
      hooks: cfg.lesson ? cfg.lesson.hooks(this) : {},
      autoStart: cfg.lesson ? !!cfg.autoStartServe : true,
      autoNext: cfg.autoNext !== false,
    });
    const venue = cfg.venue || 'park';
    this.app.view.attachMatch(this.match, { localIndex: this.localIndex, perspectiveTeam: 0, venue, mode: 'game' });
    this.app.hud.show(this.match, this.localIndex, { scoreboard: cfg.scoring !== false, nametags: cfg.mode === 'doubles', hint: !cfg.lesson });
    input.gameActive = true;
    audio.stopMusic();
    const crowd = this.app.view.venue.venue.crowd;
    audio.startCrowd(crowd);
    if (cfg.lesson) cfg.lesson.start(this);
    // Player introductions before real matches
    if (!cfg.lesson && settings.intros) startIntro(this, this.match, this.app.hud);
  }

  update(dt) {
    if (input.consumePause() && !this.ended) { this.paused ? this.resume() : this.pause(); }
    if (this.paused) return;
    const m = this.match;
    if (this.intro) { tickIntro(this, dt, this.app.hud); return; }
    const local = m.players[this.localIndex];
    if (local) {
      const inp = applyMouseAim(worldInput(input.read(), local.team), this.app.view, m, this.localIndex);
      inp.mx *= settings.moveSens; inp.mz *= settings.moveSens;
      const tC = timeToContact(m, this.localIndex);
      this.tState = this.tState || { prev: {} };
      timingFrame(this.tState, inp, tC);
      this.app.hud.updateTiming(tC, local, this.app.view);
      if (settings.shotAssist && !local.queued && m.phase === 'rally' && m.lastHitTeam !== local.team) {
        const b = m.ball.p;
        if (tC != null && tC <= TIMING.ideal && !this._assistPressed) {
          const atNet = Math.abs(local.z) < COURT.kitchen + 1;
          if (atNet && b.y < 1.2) inp.dink = true; else inp.drive = true;
          this._assistPressed = true;
        }
      }
      if (local.queued == null && m.lastHitTeam === local.team) this._assistPressed = false;
      m.setInput(this.localIndex, inp);
    }
    m.update(dt);
    const events = m.drainEvents();
    handleMatchEvents(events, m, this.localIndex, this.app.view, this.app.hud);
    if (this.cfg.lesson) { for (const e of events) this.cfg.lesson.onEvent?.(e, this); this.cfg.lesson.update?.(dt, this); }
    this.app.hud.update(dt, this.app.view);
    if (m.phase === 'over' && this.endTimer < 0) this.endTimer = 3.8;
    if (this.endTimer >= 0) {
      this.endTimer -= dt;
      if (this.endTimer < 0 && !this.ended) this._finish();
    }
  }

  viewOpts() { return { celebrate: this.match.phase === 'over', intro: this.intro ? { index: this.intro.order[this.intro.i], t: this.intro.t, dur: this.intro.dur } : null }; }

  _finish() {
    this.ended = true;
    const m = this.match;
    const local = m.players[this.localIndex];
    const opp = m.teams[1 - local.team];
    const oppStats = {};
    for (const o of opp) for (const [k, v] of Object.entries(o.stats)) oppStats[k] = (oppStats[k] || 0) + v;
    this.cfg.onEnd?.({
      won: m.winner === local.team,
      score: [m.score[local.team], m.score[1 - local.team]],
      games: [m.games[local.team], m.games[1 - local.team]],
      myStats: { ...local.stats },
      oppStats,
      longestRally: m.longestRally,
      oppName: opp.map(o => o.name).join(' & '),
      match: m,
    });
  }

  pause() {
    this.paused = true;
    const ov = el(`<div class="overlay" id="pause"><div class="dialog"><h2 class="title">Paused</h2><div class="pause-list">
      <button class="btn" data-a="resume">Resume</button>
      ${this.cfg.lesson ? '' : '<button class="btn ghost" data-a="restart">Restart match</button>'}
      <button class="btn ghost" data-a="camera">Camera: ${esc(settings.camera)}</button>
      <button class="btn ghost" data-a="marker">Landing marker: ${settings.landingMarker ? 'On' : 'Off'}</button>
      <button class="btn ghost" data-a="quit">${this.cfg.kind === 'career' ? 'Forfeit & quit' : 'Quit to menu'}</button></div>
      ${controlsListHTML()}
      <p class="muted" style="margin-top:14px;font-size:13px">${this.cfg.kind === 'career' ? 'Quitting a career match counts as a loss.' : ''}</p></div></div>`);
    ov.addEventListener('click', e => {
      const a = e.target.closest('button')?.dataset.a;
      if (!a) return;
      audio.sfxUI('click');
      if (a === 'resume') this.resume();
      if (a === 'restart') { this.resume(); this.app.restartSession(); }
      if (a === 'camera') { const order = ['close', 'broadcast', 'high']; settings.camera = order[(order.indexOf(settings.camera) + 1) % 3]; e.target.textContent = 'Camera: ' + settings.camera; this.app.saveSettings(); }
      if (a === 'marker') { settings.landingMarker = !settings.landingMarker; e.target.textContent = 'Landing marker: ' + (settings.landingMarker ? 'On' : 'Off'); this.app.saveSettings(); }
      if (a === 'quit') { this.resume(); this.quit(true); }
    });
    document.getElementById('ui').appendChild(ov);
  }

  resume() {
    this.paused = false;
    document.getElementById('pause')?.remove();
  }

  quit(forfeit = false) {
    if (forfeit && this.cfg.kind === 'career' && this.cfg.onForfeit) this.cfg.onForfeit();
    this.destroy();
    this.app.toMenu();
  }

  destroy() {
    input.gameActive = false;
    document.getElementById('pause')?.remove();
    this.cfg.lesson?.destroy?.(this);
    this.app.hud.hide();
    audio.stopCrowd();
  }
}


// ---------- Player introductions ----------
const INTRO_DUR = 2.8;

export function startIntro(session, match, hud, { skippable = true } = {}) {
  const order = [...match.teams[1], ...match.teams[0]].filter(p => p.kind !== 'machine' && p.kind !== 'dummy').map(p => p.index);
  if (!order.length) return;
  session.intro = { order, i: 0, t: 0, dur: INTRO_DUR, skippable, armed: false };
  hud.root.classList.add('intro-mode');
  hud.introCard(match.players[order[0]], match, session.localIndex);
  audio.sfxWhoosh();
}

export function tickIntro(session, dt, hud) {
  const it = session.intro;
  it.t += dt;
  const raw = input.read();
  const anyKey = raw.drive || raw.dink || raw.lob || raw.sig;
  if (!anyKey) it.armed = true;          // require a fresh press to skip
  if (it.skippable && it.armed && anyKey) { endIntro(session, hud); return; }
  if (it.t >= it.dur) {
    it.i++; it.t = 0;
    if (it.i >= it.order.length) { endIntro(session, hud); return; }
    hud.introCard(session.match.players[it.order[it.i]], session.match, session.localIndex);
    audio.sfxWhoosh();
  }
  hud.update(dt, session.app.view);
}

export function endIntro(session, hud) {
  session.intro = null;
  hud.introCard(null);
  hud.root.classList.remove('intro-mode');
  if (hud.hintEl) hud.hintT = 14;
  hud.message('Game on!', 'good', session.match.mode === 'doubles' ? 'Doubles · to 11, win by 2' : 'Singles · to 11, win by 2');
  session.app.view.snapCamera = true;
}

export function introPlayerInfo(p, localIndex) {
  const per = p.personality || {};
  const sig = SIGNATURES.find(x => x.id === per.signature);
  const title = per.titleName || AI_TITLES[per.title] || 'Contender';
  return { title, nickname: per.nickname || '', sig: sig ? sig.name : '', catchphrase: per.catchphrase || '', me: p.index === localIndex };
}


// ---------- Perfect Timing helpers ----------

/** Seconds until the ball reaches this player's hitting zone, or null if it isn't coming to them. */
export function timeToContact(match, index) {
  const p = match.players[index];
  if (!p || match.phase !== 'rally' || match.lastHitTeam === p.team || match.bounces >= 2) return null;
  const s = teamSign(p.team);
  const path = predictPath(match.ball, 1.6, 1 / 60);
  let best = null;
  for (const pt of path) {
    if (pt.net) break;
    if (pt.z * s < -0.05) continue;
    if (pt.bounces >= 2) break;
    if (pt.bounces === 0 && (!match.canVolley || Math.abs(p.z) < COURT.kitchen)) continue;
    if (pt.y < PLAYER.minContactHeight || pt.y > PLAYER.maxContactHeight) continue;
    const d = Math.hypot(pt.x - p.x, pt.z - p.z);
    if (d <= PLAYER.idealReach * 1.25) return pt.t;
    if (d <= PLAYER.reach && (best === null || d < best.d)) best = { t: pt.t, d };
  }
  return best ? best.t : null;
}

/** Track press edges so the session can grade/preview timing and report it online. */
export function timingFrame(state, raw, tC) {
  const pressed = (raw.drive && !state.prev.drive) || (raw.dink && !state.prev.dink) || (raw.lob && !state.prev.lob);
  state.prev = { drive: raw.drive, dink: raw.dink, lob: raw.lob };
  if (pressed && tC != null) state.pressLead = tC;
  return pressed;
}
export { TIMING, gradeTiming };

/** Compact controls reference shown in the pause menu. */
export function controlsListHTML() {
  const b = settings.bindings;
  const k = a => esc(keyLabel(b[a]?.[0]));
  const rows = [
    ['Move', `${k('up')} ${k('left')} ${k('down')} ${k('right')}`], ['Drive / smash / serve', k('drive')], ['Dink / soft serve', k('dink')], ['Lob', k('lob')],
    ['Slice (hold)', k('slice')], ['Curve left / right (hold)', `${k('curveLeft')} / ${k('curveRight')}`], ['Signature shot', k('signature')], ['Emotes', '1 – 4'],
    ['Aim', settings.mouseAim ? 'Mouse (reticle)' : 'Hold a direction'],
  ];
  return `<details style="margin-top:16px"><summary class="muted" style="cursor:pointer">Controls</summary><table class="list" style="margin-top:8px"><tbody>${rows.map(([n, v]) => `<tr><td>${n}</td><td class="num">${v}</td></tr>`).join('')}</tbody></table>
    <p class="muted" style="font-size:13px">Timing: swing when the closing ring meets the inner ring. Serve: release in the bright band.</p></details>`;
}
