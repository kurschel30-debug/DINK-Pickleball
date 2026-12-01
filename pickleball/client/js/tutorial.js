// Interactive lessons and free practice. Each lesson drives a real Match with
// a ball machine or AI, and checks objectives from actual shot results.
import { COURT, teamSign, sideX } from '/shared/constants.js';
import { el, esc } from './dom.js';
import { profile, saveProfile, addXP } from './storage.js';
import { localPlayer, aiPlayer } from './game.js';
import * as audio from './audio.js';
import { keyLabel } from './input.js';
import { settings } from './storage.js';

const k = a => keyLabel(settings.bindings[a]?.[0]);

export const LESSONS = [
  { id: 'move', n: 1, title: 'Basic Movement', desc: 'Get around the court and learn the zones.' },
  { id: 'serve', n: 2, title: 'Serving', desc: 'Underhand serves into the diagonal box with the power meter.' },
  { id: 'groundstrokes', n: 3, title: 'Forehand & Backhand', desc: 'Return balls from the machine off both wings.' },
  { id: 'dink', n: 4, title: 'Dinking', desc: 'Soft shots that land in the opponent\'s kitchen.' },
  { id: 'volley', n: 5, title: 'Volleys', desc: 'Hit out of the air without stepping into the kitchen.' },
  { id: 'lobsmash', n: 6, title: 'Lobs & Smashes', desc: 'Lob over a net player, then put away high balls.' },
  { id: 'rules', n: 7, title: 'Scoring & Serving Rules', desc: 'Play doubles points and call the score yourself.' },
  { id: 'doubles', n: 8, title: 'Doubles Strategy', desc: 'Return deep, then get to the kitchen line with your partner.' },
];

// ---------- Shared lesson machinery ----------

class Lesson {
  constructor(app, def, onExit) {
    this.app = app;
    this.def = def;
    this.onExit = onExit;
    this.progress = {};
    this.done = false;
    this.feedT = 0;
    this.msgT = 0;
  }
  hooks() {
    return {
      onLand: info => this.onLand?.(info),
      onHit: info => this.onHit?.(info),
      onRallyEnd: info => this.onRallyEnd?.(info),
    };
  }
  start(session) {
    this.session = session;
    this.m = session.match;
    this.me = this.m.players[session.localIndex];
    this.panel = el('<div class="objective"></div>');
    this.app.hud.root.appendChild(this.panel);
    this.setup?.();
    this.render();
  }
  render() {
    if (!this.panel) return;
    const goals = this.goals();
    this.panel.innerHTML = `<h4>${esc(this.def.n ? this.def.n + '. ' : '')}${esc(this.def.title)}</h4>
      <p>${this.text()}</p>
      ${goals.map(g => `<div class="prog">${g.done >= g.need ? '✔' : '○'} ${esc(g.label)} ${Math.min(g.done, g.need)}/${g.need}</div>`).join('')}
      ${this.tip ? `<div class="tip">${this.tip}</div>` : ''}`;
    if (!this.done && goals.length && goals.every(g => g.done >= g.need)) this.complete();
  }
  say(text, cls = 'info', sub = '') { this.app.hud.message(text, cls, sub); }
  feedback(good, text) {
    this.app.hud.popup(text, '', this.app.view.screenPos(this.me.x, 2.4, this.me.z));
    audio.sfxUI(good ? 'tick' : 'error');
  }
  complete() {
    this.done = true;
    const first = !profile.tutorial.completed.includes(this.def.id);
    let xpRes = null;
    if (first) {
      profile.tutorial.completed.push(this.def.id);
      saveProfile();
      xpRes = addXP(150);
    }
    audio.sfxUI('unlock');
    setTimeout(() => {
      if (!this.session || this.session.ended) return;
      this.session.paused = true;
      const idx = LESSONS.findIndex(l => l.id === this.def.id);
      const next = LESSONS[idx + 1];
      const ov = el(`<div class="overlay"><div class="dialog" style="text-align:center">
        <div class="res-banner win" style="font-size:64px">Lesson complete</div>
        <p class="muted">${esc(this.def.title)}${first ? ' · +150 XP' : ''}</p>
        ${xpRes?.levels ? `<p class="ok">Level up! You're now level ${profile.level}.</p>` : ''}
        <div class="row" style="justify-content:center;margin-top:18px">
          ${next ? '<button class="btn" data-a="next">Next lesson</button>' : ''}
          <button class="btn ghost" data-a="retry">Retry</button>
          <button class="btn ghost" data-a="exit">All lessons</button></div></div></div>`);
      ov.addEventListener('click', e => {
        const a = e.target.closest('button')?.dataset.a;
        if (!a) return;
        audio.sfxUI('confirm');
        ov.remove();
        this.session.destroy();
        if (a === 'next') this.app.startLesson(next.id);
        else if (a === 'retry') this.app.startLesson(this.def.id);
        else this.onExit();
      });
      document.getElementById('ui').appendChild(ov);
    }, 900);
  }
  destroy() { this.panel?.remove(); this.panel = null; }

  // Ball machine helpers
  machine() { return this.m.players.find(p => p.kind === 'machine'); }
  feed({ kind = 'drive', side = 0, at = null } = {}) {
    const mc = this.machine();
    const me = this.me;
    const s = teamSign(me.team);
    const from = at || { x: mc.x, y: 1.0, z: mc.z };
    let tx, tz, opts;
    if (kind === 'drive') {
      tx = me.x + side * 0.75 * s; tz = me.z - s * 2.6;
      if (Math.abs(tz) < COURT.kitchen + 0.6) tz = s * (COURT.kitchen + 0.6);
      opts = { flightTime: 1.0, topspin: 60, netClear: 0.35 };
    } else if (kind === 'dink') {
      tx = me.x + side * 0.6 * s; tz = s * (COURT.kitchen * 0.55);
      opts = { flightTime: 1.05, topspin: 10, netClear: 0.12 };
    } else if (kind === 'volley') {
      tx = me.x + side * 0.55 * s; tz = me.z + s * 2.4;
      opts = { flightTime: 0.95, topspin: 30, netClear: 0.45 };
    } else if (kind === 'lob') {
      tx = me.x + side * 0.5 * s; tz = me.z - s * 0.6;
      opts = { flightTime: 2.0, topspin: 30, netClear: 2.0 };
    } else if (kind === 'deep') {
      tx = me.x + side * 0.6 * s; tz = s * (COURT.halfLength - 1.6);
      opts = { flightTime: 1.25, topspin: 40, netClear: 0.5 };
    }
    tx = Math.max(-COURT.halfWidth + 0.3, Math.min(COURT.halfWidth - 0.3, tx));
    this.m.feedBall(from, tx, tz, opts, 1 - me.team);
  }
  // Called each frame: re-feed when the previous ball is finished
  autoFeed(dt, fn, delay = 1.1) {
    const ph = this.m.phase;
    if (ph === 'rally') { this.feedT = 0; return; }
    this.feedT += dt;
    if (this.feedT > delay) { this.feedT = 0; fn(); }
  }
  place(p, x, z) { p.x = x; p.z = z; p.vx = p.vz = 0; }
}

// ---------- Individual lessons ----------

class MovementLesson extends Lesson {
  setup() {
    const s = 1;
    this.spots = [
      [0, s * (COURT.halfLength - 0.3), 'Baseline center'],
      [COURT.halfWidth - 0.6, s * (COURT.kitchen + 0.3), 'Kitchen line, right'],
      [-(COURT.halfWidth - 0.6), s * (COURT.kitchen + 0.3), 'Kitchen line, left'],
      [-(COURT.halfWidth - 0.8), s * (COURT.halfLength - 0.5), 'Back left corner'],
      [0, s * (COURT.kitchen + 0.3), 'Kitchen line center — the best place to be'],
      [1.4, s * (COURT.halfLength + 0.4), 'Behind the baseline, right side (serving spot)'],
    ];
    this.i = 0;
    this.place(this.me, 0, COURT.halfLength + 1);
    this.m.phase = 'idle';
    this.showSpot();
  }
  showSpot() {
    this.app.view.clearZones();
    const sp = this.spots[this.i];
    if (sp) this.app.view.addZone({ x: sp[0], z: sp[1], ring: true, r: 0.55, color: '#d8ff3a' });
  }
  goals() { return [{ label: 'Targets reached', done: this.i, need: this.spots.length }]; }
  text() {
    const sp = this.spots[this.i];
    return `Use <b>${esc(k('up'))} ${esc(k('left'))} ${esc(k('down'))} ${esc(k('right'))}</b> (or a gamepad stick) to run to the glowing ring.${sp ? `<br>Next: <b>${esc(sp[2])}</b>` : ''}`;
  }
  get tip() { return 'The shaded zone by the net is the <b>kitchen</b> (non-volley zone). You can stand in it, but you can\'t hit a ball out of the air while inside.'; }
  update() {
    const sp = this.spots[this.i];
    if (!sp || this.done) return;
    if (Math.hypot(this.me.x - sp[0], this.me.z - sp[1]) < 0.6) {
      this.i++;
      audio.sfxUI('tick');
      this.showSpot();
      this.render();
    }
  }
}

class ServeLesson extends Lesson {
  setup() { this.good = 0; this.right = 0; this.left = 0; this.zoneFor(); }
  zoneFor() {
    this.app.view.clearZones();
    const label = this.m.players[0].courtSide;
    const bx = sideX(1, label);
    const depth = COURT.halfLength - COURT.kitchen;
    this.app.view.addZone({ x: bx, z: -(COURT.kitchen + depth / 2), w: COURT.halfWidth, d: depth, color: '#3dff9a' });
  }
  goals() { return [{ label: 'Good serves from the right', done: this.right, need: 2 }, { label: 'Good serves from the left', done: this.left, need: 2 }]; }
  text() { return `Hold <b>${esc(k('drive'))}</b> to fill the power meter and release in the <b>green band</b>. Hold <b>${esc(k('left'))}/${esc(k('right'))}</b> while releasing to aim. <b>${esc(k('dink'))}</b> hits a safe soft serve.`; }
  get tip() { return 'Serves are underhand and must land <b>diagonally</b>, past the kitchen line. Overcharging into the red makes the serve wild.'; }
  onLand(info) {
    if (!info.serve) return;
    const side = this.me.courtSide;
    if (!info.fault) {
      this.feedback(true, 'Good serve!');
      if (side === 'R') this.right++; else this.left++;
    } else this.feedback(false, info.fault === 'Short serve' ? 'Short — clear the kitchen line' : info.fault === 'Net' ? 'Into the net — add power' : 'Out — too long or wrong box');
    this.render();
  }
  onRallyEnd() {
    // Alternate sides once a side is complete by toggling the even/odd score.
    const needLeft = this.right >= 2 && this.left < 2;
    this.m.score[0] = needLeft ? 1 : 0;
    setTimeout(() => this.zoneFor(), 1950);
  }
}

class GroundstrokeLesson extends Lesson {
  setup() {
    this.fh = 0; this.bh = 0; this.next = 1; this.last = null;
    this.place(this.me, 0.3, COURT.halfLength - 0.5);
    this.place(this.machine(), 0, -(COURT.halfLength - 0.6));
    this.m.phase = 'idle';
    this.app.view.addZone({ x: 0, z: -COURT.halfLength / 2 - COURT.kitchen / 2, w: COURT.halfWidth * 2, d: COURT.halfLength - COURT.kitchen, color: '#3dff9a', pulse: false });
  }
  goals() { return [{ label: 'Forehands in', done: this.fh, need: 3 }, { label: 'Backhands in', done: this.bh, need: 3 }]; }
  text() { return `Let the ball bounce. Press <b>${esc(k('drive'))}</b> when the closing ring around you meets the inner ring — that's a <b>PERFECT</b> hit with extra power and accuracy. Balls to your right are forehands, to your left backhands.`; }
  get tip() { return 'Move so the ball comes to you at about an arm\'s length. Lunging or running at contact costs accuracy. The yellow ring shows where the ball will land.'; }
  update(dt) { if (!this.done) this.autoFeed(dt, () => { this.feed({ kind: 'drive', side: this.next }); this.next *= -1; }); }
  onHit(info) { if (info.player === this.me) this.last = info; }
  onLand(info) {
    if (info.hitterTeam !== this.me.team || !this.last) return;
    if (!info.fault) { this.last.forehand ? this.fh++ : this.bh++; this.feedback(true, this.last.forehand ? 'Forehand in!' : 'Backhand in!'); }
    else this.feedback(false, info.fault === 'Net' ? 'Netted it' : 'Out');
    this.last = null;
    this.render();
  }
  onRallyEnd(info) { if (info.reason === 'Winner' && info.lastHitter !== this.me.index) this.feedback(false, 'Missed — press earlier'); }
}

class DinkLesson extends Lesson {
  setup() {
    this.n = 0; this.side = 1; this.last = null;
    this.place(this.me, 0, COURT.kitchen + 0.35);
    this.place(this.machine(), 0, -(COURT.kitchen + 0.5));
    this.m.phase = 'idle';
    this.app.view.addZone({ x: 0, z: -COURT.kitchen / 2, w: COURT.halfWidth * 2, d: COURT.kitchen, color: '#3dff9a' });
  }
  goals() { return [{ label: 'Dinks into the kitchen', done: this.n, need: 4 }]; }
  text() { return `The machine dinks short. Let it bounce, then press <b>${esc(k('dink'))}</b> to softly drop it into the green kitchen on the other side.`; }
  get tip() { return 'Dinks win long rallies: a ball that lands in the kitchen can\'t be attacked hard. You may step into the kitchen to reach a ball that has bounced.'; }
  update(dt) { if (!this.done) this.autoFeed(dt, () => { this.feed({ kind: 'dink', side: this.side }); this.side *= -1; }, 1.0); }
  onHit(info) { if (info.player === this.me) this.last = info; }
  onLand(info) {
    if (info.hitterTeam !== this.me.team || !this.last) return;
    const inK = !info.fault && Math.abs(info.z) < COURT.kitchen;
    if (inK) { this.n++; this.feedback(true, 'Perfect dink!'); }
    else if (!info.fault) this.feedback(false, this.last.type === 'dink' ? 'Too deep — still attackable' : `Use ${k('dink')} for a dink`);
    else this.feedback(false, info.fault === 'Net' ? 'Into the net' : 'Out');
    this.last = null;
    this.render();
  }
}

class VolleyLesson extends Lesson {
  setup() {
    this.n = 0; this.side = 1; this.last = null;
    this.place(this.me, 0, COURT.kitchen + 0.4);
    this.place(this.machine(), 0, -(COURT.halfLength - 0.5));
    this.m.phase = 'idle';
    this.app.view.addZone({ x: 0, z: COURT.kitchen / 2, w: COURT.halfWidth * 2, d: COURT.kitchen, color: '#ff4d6d', pulse: false });
  }
  goals() { return [{ label: 'Volleys in', done: this.n, need: 4 }]; }
  text() { return `Stay just behind the kitchen line. Press <b>${esc(k('drive'))}</b> (punch volley) or <b>${esc(k('dink'))}</b> (drop volley) as the ball comes — hit it before it bounces.`; }
  get tip() { return 'Kitchen fault: volleying while standing in the red zone — or your momentum carrying you into it right after a volley — loses the point.'; }
  update(dt) { if (!this.done) this.autoFeed(dt, () => { this.feed({ kind: 'volley', side: this.side }); this.side *= -1; }, 1.2); }
  onHit(info) { if (info.player === this.me) this.last = info; }
  onLand(info) {
    if (info.hitterTeam !== this.me.team || !this.last) return;
    if (!this.last.volley) this.feedback(false, 'That bounced — hit it in the air');
    else if (!info.fault) { this.n++; this.feedback(true, 'Clean volley!'); }
    else this.feedback(false, info.fault === 'Net' ? 'Into the net' : 'Out');
    this.last = null;
    this.render();
  }
  onRallyEnd(info) { if (info.reason === 'Kitchen fault') this.feedback(false, 'Kitchen fault! Stay behind the line'); }
}

class LobSmashLesson extends Lesson {
  setup() {
    this.lobs = 0; this.smashes = 0; this.side = 1; this.last = null;
    this.stage = 'lob';
    this.arrange();
  }
  arrange() {
    this.m.phase = 'idle';
    this.app.view.clearZones();
    if (this.stage === 'lob') {
      this.place(this.me, 0, COURT.halfLength - 0.6);
      this.place(this.machine(), 0, -(COURT.kitchen + 0.4));
      this.app.view.addZone({ x: 0, z: -(COURT.halfLength - 1.1), w: COURT.halfWidth * 2, d: 2.2, color: '#3dff9a' });
    } else {
      this.place(this.me, 0, COURT.kitchen + 1.6);
      this.place(this.machine(), 0, -(COURT.halfLength - 0.6));
      this.app.view.addZone({ x: 0, z: -COURT.halfLength / 2, w: COURT.halfWidth * 2, d: COURT.halfLength, color: '#3dff9a', pulse: false });
    }
  }
  goals() { return [{ label: 'Deep lobs over the net player', done: this.lobs, need: 2 }, { label: 'Smashes in', done: this.smashes, need: 3 }]; }
  text() {
    return this.stage === 'lob'
      ? `The machine is up at the net. Press <b>${esc(k('lob'))}</b> to loft the ball over it into the deep green zone.`
      : `Now the machine lobs to you. Get under the ball and press <b>${esc(k('drive'))}</b> while it\'s high to <b>smash</b>.`;
  }
  get tip() { return this.stage === 'lob' ? 'Lobs are a surprise weapon against players crowding the net. Too short and they get smashed.' : 'Back up early. A smash triggers automatically when you hit a drive above head height.'; }
  update(dt) {
    if (this.done) return;
    this.autoFeed(dt, () => {
      if (this.stage === 'lob') this.feed({ kind: 'deep', side: this.side });
      else this.feed({ kind: 'lob', side: this.side });
      this.side *= -1;
    }, 1.2);
  }
  onHit(info) { if (info.player === this.me) this.last = info; }
  onLand(info) {
    if (info.hitterTeam !== this.me.team || !this.last) return;
    if (this.stage === 'lob') {
      if (!info.fault && this.last.type === 'lob' && Math.abs(info.z) > COURT.halfLength - 2.2) { this.lobs++; this.feedback(true, 'Great lob!'); }
      else this.feedback(false, info.fault ? 'Out' : this.last.type !== 'lob' ? `Use ${k('lob')}` : 'Too short');
      if (this.lobs >= 2) { this.stage = 'smash'; setTimeout(() => { this.arrange(); this.render(); }, 600); }
    } else {
      if (!info.fault && this.last.smash) { this.smashes++; this.feedback(true, 'Smash!'); }
      else this.feedback(false, info.fault ? 'Out' : 'Not a smash — hit it higher');
    }
    this.last = null;
    this.render();
  }
}

class RulesLesson extends Lesson {
  setup() {
    this.correct = 0;
    this.say('Two-bounce rule', 'info', 'Serve and return must bounce');
  }
  goals() { return [{ label: 'Score calls answered', done: this.correct, need: 4 }]; }
  text() {
    return `Doubles: <b>only the serving team scores</b>. The call is <b>server score – receiver score – server number</b>. Games start at <b>0-0-2</b>. After each point you\'ll call the score.`;
  }
  get tip() { return 'Lose a rally as server #1 → partner serves (#2). Lose as server #2 → <b>side out</b>. Win a rally → the serving partners swap sides. First to 11, win by 2.'; }
  onRallyEnd(info) {
    if (this.done) return;
    this.pending = info;
    setTimeout(() => this.ask(), 900);
  }
  ask() {
    if (!this.session || this.session.ended || this.done) return;
    const m = this.m;
    const correct = m.scoreCall();
    const [a, b, c] = correct.split('-').map(Number);
    const opts = new Set([correct]);
    const cands = [`${b}-${a}-${c}`, `${a}-${b}-${c === 1 ? 2 : 1}`, `${a + 1}-${b}-${c}`, `${a}-${b + 1}-${c}`, `${b}-${a}-${c === 1 ? 2 : 1}`];
    for (const x of cands) { if (opts.size >= 3) break; if (x !== correct) opts.add(x); }
    const list = [...opts].sort(() => Math.random() - 0.5);
    this.session.paused = true;
    const servingName = m.players[m.serverId].name;
    const box = el(`<div class="quiz"><h3>Call the score</h3><p class="muted">${esc(this.pending.reason)}. The next server is <b>${esc(servingName)}</b>. What's the call?</p>
      <div class="ans">${list.map(o => `<button data-v="${esc(o)}">${esc(o)}</button>`).join('')}</div><p class="exp muted" style="margin-top:12px"></p></div>`);
    box.addEventListener('click', e => {
      const v = e.target.closest('button')?.dataset.v;
      if (!v || box.dataset.answered) return;
      box.dataset.answered = '1';
      const right = v === correct;
      if (right) { this.correct++; audio.sfxUI('confirm'); } else audio.sfxUI('error');
      const info = this.pending;
      const why = info.scored ? 'The serving team won the rally, so they scored a point and the server switched sides.'
        : info.sideOut ? 'The serving team lost the rally on their second server — side out. The new team starts with server #1.'
          : 'The serving team lost the rally, so the serve passes to the partner (server #2). No point is scored.';
      box.querySelector('.exp').innerHTML = `${right ? '<span class="ok">Correct!</span>' : `<span class="err">It's ${esc(correct)}.</span>`} ${esc(why)}`;
      setTimeout(() => { box.remove(); this.session.paused = false; this.render(); }, 2600);
    });
    document.getElementById('ui').appendChild(box);
  }
  destroy() { document.querySelectorAll('.quiz').forEach(q => q.remove()); super.destroy(); }
}

class DoublesLesson extends Lesson {
  setup() { this.arrivals = 0; this.won = 0; this.watch = -1; }
  goals() { return [{ label: 'Reached the kitchen line after your return', done: this.arrivals, need: 2 }, { label: 'Rallies won', done: this.won, need: 2 }]; }
  text() { return 'When <b>you return serve</b>, hit it deep and immediately <b>run up to the kitchen line</b> beside your partner. When your team serves, stay back until the return bounces.'; }
  get tip() { return 'The team that controls the kitchen line usually wins the point. Move as a pair — stay side by side so no gap opens down the middle.'; }
  onHit(info) {
    if (info.player === this.me && this.m.rallyShots === 2) {
      this.watch = 3.2;
      this.app.view.clearZones();
      this.app.view.addZone({ x: this.me.x, z: COURT.kitchen + 0.45, ring: true, r: 0.6, color: '#d8ff3a' });
    }
  }
  update(dt) {
    if (this.watch < 0 || this.done) return;
    this.watch -= dt;
    if (Math.abs(this.me.z) < COURT.kitchen + 0.9) {
      this.watch = -1; this.arrivals++;
      this.feedback(true, 'At the line!');
      this.app.view.clearZones();
      this.render();
    } else if (this.watch < 0) {
      this.feedback(false, 'Too slow — sprint up after the return');
      this.app.view.clearZones();
    }
  }
  onRallyEnd(info) {
    if (info.winnerTeam === this.me.team) { this.won++; this.render(); }
    this.watch = -1;
  }
}

class FreePractice extends Lesson {
  constructor(app, def, onExit, opts) { super(app, def, onExit); this.opts = opts; this.hits = 0; this.inCount = 0; this.streak = 0; this.best = 0; this.side = 1; this.last = null; }
  setup() {
    if (this.opts.type === 'machine') {
      this.place(this.me, 0, COURT.halfLength - 0.6);
      this.place(this.machine(), 0, -(COURT.halfLength - 0.6));
      this.m.phase = 'idle';
    }
  }
  goals() { return []; }
  text() {
    if (this.opts.type !== 'machine') return 'Rally against the AI with no score. Pause any time to leave.';
    const pct = this.hits ? Math.round(this.inCount / this.hits * 100) : 0;
    return `Feed: <b>${esc(this.opts.feed)}</b><br>Shots in: <b>${this.inCount}/${this.hits}</b> (${pct}%) · Streak <b>${this.streak}</b> · Best <b>${this.best}</b>`;
  }
  get tip() { return 'No scoring here — experiment with aim (hold a direction at contact), slice, and timing.'; }
  update(dt) {
    if (this.opts.type !== 'machine') return;
    const f = this.opts.feed;
    this.autoFeed(dt, () => {
      const kinds = { Drives: 'drive', Dinks: 'dink', Volleys: 'volley', Lobs: 'lob', Deep: 'deep' };
      const kind = f === 'Mixed' ? ['drive', 'dink', 'volley', 'lob', 'deep'][Math.floor(Math.random() * 5)] : kinds[f] || 'drive';
      const mc = this.machine();
      if (kind === 'dink') this.place(mc, 0, -(COURT.kitchen + 0.5)); else this.place(mc, 0, -(COURT.halfLength - 0.6));
      this.feed({ kind, side: this.side });
      this.side *= -1;
    }, 1.0);
  }
  onHit(info) { if (info.player === this.me) this.last = info; }
  onRallyEnd() {
    if (this.opts.type === 'machine') return;
    // Alternate the serve so both sides get to practice serving and returning.
    const m = this.m;
    m.servingTeam = 1 - m.servingTeam;
    m.serverId = m.teams[m.servingTeam][0].index;
  }
  onLand(info) {
    if (info.hitterTeam !== this.me.team || !this.last) return;
    this.hits++;
    if (!info.fault) { this.inCount++; this.streak++; this.best = Math.max(this.best, this.streak); } else this.streak = 0;
    this.last = null;
    this.render();
  }
}

// ---------- Factory ----------

export function lessonSession(app, id, onExit) {
  const def = LESSONS.find(l => l.id === id);
  const machine = { team: 1, kind: 'machine', name: 'Ball Machine' };
  const me = localPlayer(0);
  switch (id) {
    case 'move': return { lesson: new MovementLesson(app, def, onExit), players: [me], mode: 'singles', venue: 'park', scoring: false, autoNext: false };
    case 'serve': return { lesson: new ServeLesson(app, def, onExit), players: [me, { team: 1, kind: 'dummy', name: 'Target' }], mode: 'singles', venue: 'park', scoring: false, firstServer: 0, autoStartServe: true };
    case 'groundstrokes': return { lesson: new GroundstrokeLesson(app, def, onExit), players: [me, machine], mode: 'singles', venue: 'park', scoring: false, autoNext: false };
    case 'dink': return { lesson: new DinkLesson(app, def, onExit), players: [me, machine], mode: 'singles', venue: 'park', scoring: false, autoNext: false };
    case 'volley': return { lesson: new VolleyLesson(app, def, onExit), players: [me, machine], mode: 'singles', venue: 'park', scoring: false, autoNext: false };
    case 'lobsmash': return { lesson: new LobSmashLesson(app, def, onExit), players: [me, machine], mode: 'singles', venue: 'park', scoring: false, autoNext: false };
    case 'rules': return { lesson: new RulesLesson(app, def, onExit), players: [me, aiPlayer(0, 'amateur', 'Coach Rae', 1), aiPlayer(1, 'rookie', null, 2), aiPlayer(1, 'rookie', null, 3)], mode: 'doubles', venue: 'park', scoring: true, firstServer: 0, autoStartServe: true };
    case 'doubles': return { lesson: new DoublesLesson(app, def, onExit), players: [me, aiPlayer(0, 'pro', 'Coach Rae', 1), aiPlayer(1, 'rookie', null, 2), aiPlayer(1, 'rookie', null, 3)], mode: 'doubles', venue: 'park', scoring: false, firstServer: 1, autoStartServe: true };
    default: return null;
  }
}

export function practiceSession(app, opts, onExit) {
  const def = { id: 'free', title: 'Free Practice' };
  const me = localPlayer(0);
  if (opts.type === 'machine') return { lesson: new FreePractice(app, def, onExit, opts), players: [me, { team: 1, kind: 'machine', name: 'Ball Machine' }], mode: 'singles', venue: opts.venue || 'park', scoring: false, autoNext: false };
  const players = [me];
  if (opts.mode === 'doubles') players.push(aiPlayer(0, opts.difficulty, null, 1));
  players.push(aiPlayer(1, opts.difficulty, null, 2));
  if (opts.mode === 'doubles') players.push(aiPlayer(1, opts.difficulty, null, 3));
  return { lesson: new FreePractice(app, def, onExit, opts), players, mode: opts.mode, venue: opts.venue || 'park', scoring: false, firstServer: 0, autoStartServe: true };
}
