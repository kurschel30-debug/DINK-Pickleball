// App bootstrap: renderer, menus, sessions and the main loop.
import { GameView } from './render/view.js';
import { HUD } from './hud.js';
import { Match } from '/shared/match.js';
import { GameSession, aiPlayer, AI_NAMES } from './game.js';
import { lessonSession, practiceSession } from './tutorial.js';
import { profile, settings, saveSettings, saveProfile, recordMatch, matchXP, addXP } from './storage.js';
import { currentOpponent, recordCareerResult, forfeitCareer } from './career.js';
import * as audio from './audio.js';
import * as ui from './ui.js';
import { el, esc } from './dom.js';
import { OnlineSession } from './online.js';
import { detectServer } from './net.js';
import { loadSavedModel, onModelChange } from './render/custom-model.js';
import { loadPaddleModel, onPaddleReady } from './render/paddle-model.js';

class App {
  constructor() {
    this.uiRoot = document.getElementById('ui');
    this.screenEl = null;
    this.view = new GameView(document.getElementById('gl'));
    this.hud = new HUD(this.uiRoot);
    this.session = null;
    this.lastCfg = null;
    this._startDemo();
    this.last = performance.now();
    requestAnimationFrame(t => this.loop(t));
    const unlock = () => { audio.unlockAudio(); if (!this.session) audio.startMusic(); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    this.uiRoot.addEventListener('mouseover', e => { if (e.target.closest?.('.menu-btn, button.card')) audio.sfxUI('hover'); });
    ui.mainMenu(this);
  }

  // ---------- Screens ----------
  show(html, bind) {
    const old = this.screenEl;
    if (old) { old.classList.add('leaving'); setTimeout(() => old.remove(), 200); }
    const plain = html.includes('menu-wrap') || html.includes('class="cust"') || html.includes('shade-full');
    if (!html.includes('menu-wrap') && !html.includes('class="cust"')) this.view.mode = this.session ? 'game' : 'menu';
    const s = el(`<div class="screen ${plain ? '' : 'dim'}">${html}</div>`);
    this.uiRoot.insertBefore(s, this.uiRoot.firstChild);
    this.screenEl = s;
    s.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => { audio.sfxUI('back'); (bind?.back || (() => ui.mainMenu(this)))(); }));
    bind?.init?.(s);
    return s;
  }
  clearScreen() { if (this.screenEl) { this.screenEl.remove(); this.screenEl = null; } }

  _startDemo() {
    const looks = [0, 1, 2, 3];
    const players = looks.map(i => aiPlayer(i < 2 ? 0 : 1, i < 2 ? 'pro' : 'legend', AI_NAMES[i + 4], i));
    this.demo = new Match({ mode: 'doubles', players, pointPause: 1.4 });
    this.view.attachMatch(this.demo, { venue: 'arena', mode: 'menu' });
  }

  toMenu(screen = 'main') {
    if (this.session) { try { this.session.destroy?.(); } catch { /* already gone */ } this.session = null; }
    document.querySelectorAll('.overlay, .quiz').forEach(o => o.remove());
    this._startDemo();
    audio.startMusic();
    if (screen === 'career') ui.careerScreen(this);
    else if (screen === 'practice') ui.practiceScreen(this);
    else if (screen === 'multiplayer') ui.multiplayerScreen(this);
    else ui.mainMenu(this);
  }

  saveSettings() { saveSettings(); audio.applyVolumes(); }

  // ---------- Starting sessions ----------
  _begin(cfg) {
    this.clearScreen();
    document.querySelectorAll('.overlay').forEach(o => o.remove());
    this.lastCfg = cfg;
    this.session = new GameSession(this, cfg);
  }

  restartSession() {
    if (!this.lastCfg) return;
    this.session?.destroy();
    const cfg = this.lastCfg.rebuild ? this.lastCfg.rebuild() : this.lastCfg;
    this._begin(cfg);
  }

  startQuick({ mode, difficulty, venue, gamesToWin }) {
    const cfg = {
      kind: 'quick', mode, difficulty, venue, gamesToWin,
      onEnd: r => this.finishLocal(r, { mode: 'quick', difficulty, again: () => this.startQuick({ mode, difficulty, venue, gamesToWin }) }),
    };
    this._begin(cfg);
  }

  startCareerMatch() {
    const opp = currentOpponent();
    if (!opp) return ui.careerScreen(this);
    const t = opp.def;
    const cfg = {
      kind: 'career', mode: t.mode, difficulty: t.difficulty, venue: t.venue, gamesToWin: opp.bestOf3 ? 2 : 1,
      opponentNames: [opp.name, opp.partnerName], partnerName: profile.career.active.partner, partnerDifficulty: t.difficulty,
      onForfeit: () => { forfeitCareer(); },
      onEnd: r => {
        const career = recordCareerResult(r.won);
        this.finishLocal(r, { mode: 'career', difficulty: t.difficulty, career, again: null });
      },
    };
    this._begin(cfg);
  }

  startLesson(id) {
    const ls = lessonSession(this, id, () => this.toMenu('practice'));
    if (!ls) return;
    this._begin({ kind: 'tutorial', ...ls, rebuild: () => ({ kind: 'tutorial', ...lessonSession(this, id, () => this.toMenu('practice')) }) });
  }

  startPractice(opts) {
    const make = () => ({ kind: 'practice', ...practiceSession(this, opts, () => this.toMenu('practice')) });
    this._begin({ ...make(), rebuild: make });
  }

  startOnline(start, lobbyBack) {
    this.clearScreen();
    document.querySelectorAll('.overlay').forEach(o => o.remove());
    this.session = new OnlineSession(this, start, {
      onEnd: (msg, match) => this.finishOnline(msg, match, lobbyBack),
      onLeave: () => this.toMenu('multiplayer'),
    });
  }

  // ---------- Results ----------
  finishLocal(r, ctx) {
    const xp = matchXP({ won: r.won, pointsWon: r.myStats.pointsWon, difficulty: ctx.difficulty, mode: ctx.mode });
    const rec = recordMatch({ mode: ctx.mode, won: r.won, myScore: r.score[0], oppScore: r.score[1], playerStats: r.myStats, oppName: r.oppName, longestRally: r.longestRally, difficulty: ctx.difficulty });
    const lv = addXP(xp);
    this.session?.destroy();
    this.session = null;
    ui.resultsScreen(this, { ...r, xp, levels: lv.levels, unlocks: lv.unlocks, ratingDelta: rec.ratingDelta, ctx });
  }

  finishOnline(msg, match, lobbyBack) {
    const me = msg.players[msg.yourIndex];
    const myTeam = me.team;
    const won = msg.winner === myTeam;
    const sum = t => { const o = {}; for (const p of msg.players.filter(p => p.team === t)) for (const [k, v] of Object.entries(p.stats)) o[k] = (o[k] || 0) + v; return o; };
    const r = {
      won, score: [msg.score[myTeam], msg.score[1 - myTeam]], games: [msg.games[myTeam], msg.games[1 - myTeam]],
      myStats: me.stats, oppStats: sum(1 - myTeam), longestRally: msg.longestRally,
      oppName: msg.players.filter(p => p.team !== myTeam).map(p => p.name).join(' & '),
    };
    const xp = matchXP({ won, pointsWon: me.stats.pointsWon, difficulty: msg.ranked ? 'legend' : 'pro', mode: 'online' });
    const rec = recordMatch({ mode: msg.ranked ? 'ranked' : 'online', won, myScore: r.score[0], oppScore: r.score[1], playerStats: me.stats, oppName: r.oppName, longestRally: msg.longestRally, difficulty: 'pro' });
    const lv = addXP(xp);
    this.session = null;
    this._startDemo();
    ui.resultsScreen(this, { ...r, xp, levels: lv.levels, unlocks: lv.unlocks, ratingDelta: rec.ratingDelta, onlineRating: msg.rating, onlineDelta: msg.ratingDelta, ranked: msg.ranked ? { rating: msg.rankedRating, delta: msg.rankedDelta, tier: msg.tier, promoted: msg.promoted } : null, ctx: { mode: 'online', lobbyBack } });
  }

  // ---------- Loop ----------
  loop(t) {
    const dt = Math.min(0.05, (t - this.last) / 1000);
    this.last = t;
    try {
      if (this.session) this.session.update(dt);
      else if (this.demo && this.view.mode === 'menu') {
        this.demo.update(dt);
        this.demo.drainEvents();
        if (this.demo.phase === 'over' && this.demo.phaseT > 2) this._startDemo();
      }
      this.view.update(dt, this.session?.viewOpts?.() || {});
    } catch (e) {
      console.error(e);
      if (!this._errShown) { this._errShown = true; ui.errorToast('Something went wrong: ' + e.message); }
    }
    requestAnimationFrame(tt => this.loop(tt));
  }
}

function boot() {
  try {
    window.app = new App();
  } catch (e) {
    console.error(e);
    document.body.appendChild(el(`<div class="fatal"><div><h1 class="title">Can't start the game</h1><p>${esc(e.message)}</p></div></div>`));
  }
  document.querySelector('.loading')?.remove();
  // Restore an imported 3D model, then refresh the menu showcase.
  onModelChange(() => { const a = window.app; if (a && a.view.mode === 'studio' && a.view.studio.showcase) a.view.showStudio(profile.look, { showcase: true, personality: profile.personality }); });
  loadSavedModel();
  onPaddleReady(() => {
    const a = window.app;
    if (!a) return;
    if (a.view.mode === 'studio') a.view.showStudio(a.view.studio.lastLook || profile.look, { showcase: a.view.studio.showcase, personality: a.view.studio.personality });
    else if (a.view.match && !a.session) a._startDemo();
  });
  loadPaddleModel();
  // In the background, detect whether we're served by the multiplayer server (never blocks startup).
  detectServer(4000);
}

boot();
