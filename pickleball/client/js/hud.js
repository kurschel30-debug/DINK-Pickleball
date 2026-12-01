// In-match heads-up display.
import { el, esc, avatarHTML } from './dom.js';
import { settings } from './storage.js';
import { keyLabel } from './input.js';
import { introPlayerInfo } from './game.js';
import { SIGNATURES } from '/shared/personality.js';

export class HUD {
  constructor(root) {
    this.root = el('<div id="hud" style="display:none"></div>');
    root.appendChild(this.root);
    this.lastScore = [-1, -1];
    this.tags = [];
  }

  show(match, localIndex, { scoreboard = true, nametags = false, hint = true } = {}) {
    this.match = match;
    this.localIndex = localIndex;
    this.root.style.display = '';
    this.root.innerHTML = '';
    this.ring = null;
    this.lastScore = [-1, -1];
    const teamHTML = t => {
      const ps = match.teams[t].filter(p => p.kind !== 'machine' && p.kind !== 'dummy');
      return `<div class="sb-team t${t}"><div class="sb-avatars">${ps.map(p => avatarHTML(p.avatar || { icon: '🎾', color: t ? '#7a1f2b' : '#1f3f7a' }, 'sm')).join('')}</div>
        <div class="sb-names">${ps.map(p => esc(p.name)).join('<br>')}</div><div class="sb-serve"></div></div>`;
    };
    if (scoreboard) {
      this.root.appendChild(el(`<div class="scorebug">${teamHTML(0)}<div><div style="display:flex"><div class="sb-score" data-s="0">0</div><div class="sb-score" data-s="1">0</div></div>
        ${match.gamesToWin > 1 ? '<div class="sb-games"></div>' : ''}</div>${teamHTML(1)}</div>`));
      this.root.appendChild(el('<div class="scall"></div>'));
      this.root.appendChild(el('<div class="rally"></div>'));
    }
    this.meter = el('<div style="display:none"><div class="meter"><div class="over"></div><div class="zone"></div><div class="pzone"></div><div class="fill"></div></div><div class="meter-label">POWER</div></div>');
    const mh = 230, max = 1.35;
    this.meter.querySelector('.zone').style.cssText = `bottom:${(0.75 / max) * mh}px;height:${(0.25 / max) * mh}px`;
    this.meter.querySelector('.pzone').style.cssText = `bottom:${(0.88 / max) * mh}px;height:${(0.12 / max) * mh}px`;
    this.meter.querySelector('.over').style.height = `${((max - 1) / max) * mh}px`;
    this.root.appendChild(this.meter);
    const me = match.players[localIndex];
    const sig = me && SIGNATURES.find(x => x.id === me.personality?.signature);
    this.sigEl = null;
    if (sig && scoreboard) {
      this.sigEl = el(`<div class="sigmeter"><div class="sig-name">${esc(sig.name)}</div><div class="sig-track"><i style="background:${sig.color}"></i></div><div class="sig-hint"></div></div>`);
      this.root.appendChild(this.sigEl);
    }
    this.charge = el('<div class="charge" style="display:none"><i></i></div>');
    this.root.appendChild(this.charge);
    this.tags = [];
    if (nametags) {
      match.players.forEach((p, i) => {
        if (p.kind === 'machine' || p.kind === 'dummy') return;
        const t = el(`<div class="nametag ${i === localIndex ? 'me' : ''}">${esc(i === localIndex ? 'You' : p.name)}</div>`);
        this.root.appendChild(t);
        this.tags.push({ el: t, i });
      });
    }
    if (hint && settings.showHints && false) { // controls now live in the pause menu
      const b = settings.bindings;
      const k = a => keyLabel(b[a]?.[0]);
      const h = el(`<div class="controls-hint"><kbd>${esc(k('up'))}</kbd><kbd>${esc(k('left'))}</kbd><kbd>${esc(k('down'))}</kbd><kbd>${esc(k('right'))}</kbd> move &nbsp;·&nbsp; hold direction while hitting to aim<br>
        <kbd>${esc(k('drive'))}</kbd> drive / smash &nbsp; <kbd>${esc(k('dink'))}</kbd> dink &nbsp; <kbd>${esc(k('lob'))}</kbd> lob &nbsp; <kbd>${esc(k('slice'))}</kbd> slice<br>
        <kbd>${esc(k('curveLeft'))}</kbd>/<kbd>${esc(k('curveRight'))}</kbd> curve &nbsp; <kbd>${esc(k('signature'))}</kbd> signature shot &nbsp; <kbd>1</kbd>–<kbd>4</kbd> emotes between points<br>
        ${settings.mouseAim ? 'Aim with the mouse (the reticle on the far court) · click = drive, right-click = dink<br>' : ''}<b>Timing:</b> swing when the closing ring meets the inner ring (PERFECT = more power and accuracy). Serve: hold, release in the bright band. <kbd>${esc(k('pause'))}</kbd> pause</div>`);
      this.root.appendChild(h);
      this.hintEl = h;
      this.hintT = 14;
    }
  }

  /** Timing ring around your player: the outer ring closes on the inner one — swing when they meet. */
  updateTiming(tC, local, view) {
    if (!this.ring) {
      this.ring = el('<div class="tring" style="display:none"><div class="tr-target"></div><div class="tr-close"></div><div class="tr-label"></div></div>');
      this.root.appendChild(this.ring);
    }
    const r = this.ring;
    if (tC == null || !local || tC > 1.3 || !this.root.isConnected || !settings.timingRing) { r.style.display = 'none'; return; }
    const sp = view.screenPos(local.x, 0.05, local.z);
    r.style.display = '';
    r.style.left = sp.x + 'px'; r.style.top = sp.y + 'px';
    const ideal = 0.25;
    const size = 44 + Math.max(0, tC - ideal) * 150;
    const close = r.querySelector('.tr-close');
    close.style.width = close.style.height = size + 'px';
    const zone = tC >= 0.17 && tC <= 0.33 ? 'perfect' : tC >= 0.1 && tC <= 0.55 ? 'good' : tC < 0.1 ? 'late' : 'wait';
    r.dataset.zone = local.queued ? 'locked' : zone;
    r.querySelector('.tr-label').textContent = local.queued ? '' : zone === 'perfect' ? 'NOW' : '';
  }

  timingPopup(grade, sp) {
    if (!sp || sp.behind) return;
    const text = { perfect: 'PERFECT!', good: 'Good', early: 'Early', late: 'Late' }[grade] || '';
    if (!text) return;
    const p = el(`<div class="tpop ${grade}" style="left:${sp.x}px;top:${sp.y}px">${esc(text)}</div>`);
    this.root.appendChild(p);
    setTimeout(() => p.remove(), 900);
  }

  keyFor(action) { return keyLabel(settings.bindings[action]?.[0]); }

  introCard(p, match, localIndex) {
    this.root.querySelectorAll('.intro-card, .intro-skip').forEach(n => n.remove());
    if (!p) return;
    const i = introPlayerInfo(p, localIndex);
    const extra = p.kind === 'ai' ? `${({ rookie: 'Rookie', amateur: 'Amateur', pro: 'Pro', legend: 'Legend' })[p.difficulty] || ''} level` : (i.me ? 'You' : 'Online player');
    const c = el(`<div class="intro-card ${p.team ? 't1' : 't0'}"><div class="ic-title">${esc(i.title)}</div><div class="ic-name">${esc(p.name)}</div>
      ${i.nickname ? `<div class="ic-nick">“${esc(i.nickname)}”</div>` : ''}
      <div class="ic-meta"><span>${esc(extra)}</span>${i.sig ? `<span>Signature: <b>${esc(i.sig)}</b></span>` : ''}</div>
      ${i.catchphrase ? `<div class="ic-quote">${esc(i.catchphrase)}</div>` : ''}</div>`);
    this.root.appendChild(c);
    this.root.appendChild(el('<div class="intro-skip">Press any shot key to skip</div>'));
  }

  hide() { this.root.style.display = 'none'; this.root.innerHTML = ''; this.match = null; this.ring = null; }

  message(text, cls = 'info', sub = '') {
    this.root.querySelectorAll('.hud-msg').forEach(m => m.remove());
    const m = el(`<div class="hud-msg ${cls}">${esc(text)}${sub ? `<span class="sub">${esc(sub)}</span>` : ''}</div>`);
    this.root.appendChild(m);
    setTimeout(() => m.remove(), 1700);
  }

  popup(text, sub, sp) {
    if (!sp || sp.behind) return;
    const p = el(`<div class="popup" style="left:${sp.x}px;top:${sp.y}px">${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ''}</div>`);
    this.root.appendChild(p);
    setTimeout(() => p.remove(), 1150);
  }

  update(dt, view) {
    const m = this.match;
    if (!m) return;
    const scores = this.root.querySelectorAll('.sb-score');
    if (scores.length) {
      for (let t = 0; t < 2; t++) {
        if (m.score[t] !== this.lastScore[t]) {
          scores[t].textContent = m.score[t];
          if (this.lastScore[t] >= 0) { scores[t].classList.remove('bump'); void scores[t].offsetWidth; scores[t].classList.add('bump'); }
        }
      }
      this.lastScore = [...m.score];
      this.root.querySelectorAll('.sb-serve').forEach((d, t) => d.classList.toggle('on', m.servingTeam === t));
      const call = this.root.querySelector('.scall');
      const server = m.players[m.serverId];
      call.innerHTML = `<b>${esc(m.scoreCall())}</b>&nbsp; ${esc(server ? server.name : '')} serving`;
      call.style.display = m.scoring ? '' : 'none';
      const g = this.root.querySelector('.sb-games');
      if (g) g.innerHTML = [0, 1].map(t => Array.from({ length: m.gamesToWin }, (_, i) => `<i class="${m.games[t] > i ? 'won' : ''}"></i>`).join('')).join('<span style="width:14px"></span>');
      const r = this.root.querySelector('.rally');
      r.textContent = m.phase === 'rally' && m.rallyShots > 3 ? `RALLY ${m.rallyShots}` : '';
    }
    const local = m.players[this.localIndex];
    // Serve meter
    if (local && local.serveCharge >= 0) {
      this.meter.style.display = '';
      this.meter.querySelector('.fill').style.height = `${Math.min(1, local.serveCharge / 1.35) * 100}%`;
    } else this.meter.style.display = 'none';
    // Shot charge under the player
    if (local && local.queued && m.phase === 'rally') {
      const sp = view.screenPos(local.x, 0, local.z);
      this.charge.style.display = '';
      this.charge.style.left = sp.x + 'px';
      this.charge.style.top = (sp.y + 8) + 'px';
      this.charge.className = 'charge ' + local.queued.type;
      this.charge.firstElementChild.style.width = `${Math.round((local.queued.charge || 0) * 100)}%`;
    } else this.charge.style.display = 'none';
    if (this.sigEl && local) {
      const full = local.sigMeter >= 1;
      this.sigEl.querySelector('i').style.width = `${Math.round((local.sigMeter || 0) * 100)}%`;
      this.sigEl.classList.toggle('full', full && !local.sigArmed);
      this.sigEl.classList.toggle('armed', !!local.sigArmed);
      this.sigEl.querySelector('.sig-hint').textContent = local.sigArmed ? 'ARMED — next shot' : full ? `READY — press ${this.keyFor('signature')}` : 'Signature';
    }
    for (const t of this.tags) {
      const p = m.players[t.i];
      const sp = view.screenPos(p.x, 2.15, p.z);
      t.el.style.left = sp.x + 'px'; t.el.style.top = sp.y + 'px';
      t.el.style.display = sp.behind ? 'none' : '';
    }
    if (this.hintEl) {
      this.hintT -= dt;
      if (this.hintT < 0) { this.hintEl.style.transition = 'opacity 1s'; this.hintEl.style.opacity = '0'; }
    }
  }
}
