// Keyboard, mouse and gamepad input with rebindable keys.
import { settings } from './storage.js';

const STICKY_MS = 90; // a tap stays "held" long enough to survive network sampling

class InputManager {
  constructor() {
    this.down = new Set();
    this.mouse = { left: false, right: false, middle: false };
    this.stickyUntil = {};
    this.pauseEdge = false;
    this.capture = null;
    this.enabled = true;
    this.lastDevice = 'keyboard';
    this.prevPadButtons = [];
    window.addEventListener('keydown', e => this._key(e, true));
    window.addEventListener('keyup', e => this._key(e, false));
    window.addEventListener('blur', () => { this.down.clear(); this.mouse = { left: false, right: false, middle: false }; });
    window.addEventListener('mousedown', e => this._mouse(e, true));
    window.addEventListener('mouseup', e => this._mouse(e, false));
    window.addEventListener('contextmenu', e => { if (this.gameActive) e.preventDefault(); });
    this.mouseX = window.innerWidth / 2; this.mouseY = window.innerHeight * 0.3; this.mouseMoved = 0;
    window.addEventListener('pointermove', e => { this.mouseX = e.clientX; this.mouseY = e.clientY; this.mouseMoved = performance.now(); });
    window.addEventListener('wheel', e => { if (this.gameActive) this.wheel = (this.wheel || 0) + e.deltaY; }, { passive: true });
  }

  _key(e, isDown) {
    if (this.capture && isDown) {
      e.preventDefault();
      const cb = this.capture; this.capture = null;
      cb(e.code);
      return;
    }
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (isDown) {
      if (!this.down.has(e.code)) {
        for (const [action, codes] of Object.entries(settings.bindings)) {
          if (codes.includes(e.code)) {
            this.stickyUntil[action] = performance.now() + STICKY_MS;
            if (action === 'pause') this.pauseEdge = true;
          }
        }
      }
      this.down.add(e.code);
      this.lastDevice = 'keyboard';
      if (this.gameActive && (e.code.startsWith('Arrow') || e.code === 'Space')) e.preventDefault();
    } else this.down.delete(e.code);
  }

  _mouse(e, isDown) {
    if (!this.gameActive || !settings.mouseShots) return;
    if (e.target && e.target.closest && e.target.closest('button, .panel, .hud-interactive')) return;
    const key = e.button === 0 ? 'left' : e.button === 2 ? 'right' : 'middle';
    this.mouse[key] = isDown;
    if (isDown) {
      const action = key === 'left' ? 'drive' : key === 'right' ? 'dink' : 'lob';
      this.stickyUntil[action] = performance.now() + STICKY_MS;
    }
  }

  captureNext(cb) { this.capture = cb; }

  action(name) {
    const codes = settings.bindings[name] || [];
    for (const c of codes) if (this.down.has(c)) return true;
    if (name === 'drive' && this.mouse.left) return true;
    if (name === 'dink' && this.mouse.right) return true;
    if (name === 'lob' && this.mouse.middle) return true;
    return (this.stickyUntil[name] || 0) > performance.now();
  }

  consumePause() { const p = this.pauseEdge; this.pauseEdge = false; return p; }

  /** Returns screen-relative input: mx right+, my toward camera+ (pull back). */
  read() {
    let mx = (this.action('right') ? 1 : 0) - (this.action('left') ? 1 : 0);
    let my = (this.action('down') ? 1 : 0) - (this.action('up') ? 1 : 0);
    let drive = this.action('drive'), dink = this.action('dink'), lob = this.action('lob'), slice = this.action('slice');
    let curve = (this.action('curveRight') ? 1 : 0) - (this.action('curveLeft') ? 1 : 0);
    let sig = this.action('signature');
    let emote = [1, 2, 3, 4].find(n => this.action('emote' + n)) || 0;
    let pads = [];
    try { pads = navigator.getGamepads ? navigator.getGamepads() : []; } catch { pads = []; }
    for (const gp of pads) {
      if (!gp) continue;
      const dz = 0.18;
      let ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
      const mag = Math.hypot(ax, ay);
      if (mag > dz) {
        const k = Math.min(1, ((mag - dz) / (1 - dz)) * settings.stickSens) / mag;
        mx += ax * k; my += ay * k;
        this.lastDevice = 'gamepad';
      }
      const b = i => !!(gp.buttons[i] && gp.buttons[i].pressed);
      if (b(12)) my -= 1; if (b(13)) my += 1; if (b(14)) mx -= 1; if (b(15)) mx += 1;
      drive = drive || b(0) || b(7);
      dink = dink || b(2) || b(1);
      lob = lob || b(3);
      slice = slice || b(6);
      if (b(4)) curve = -1; if (b(5)) curve = 1;
      sig = sig || b(10) || b(11) || b(8);
      if (b(9) && !this.prevPadButtons[9]) this.pauseEdge = true;
      this.prevPadButtons = gp.buttons.map(x => x.pressed);
      break;
    }
    const m = Math.hypot(mx, my);
    if (m > 1) { mx /= m; my /= m; }
    return { mx, my, drive, dink, lob, slice, curve, sig, emote };
  }
}

export const input = new InputManager();

export function keyLabel(code) {
  if (!code) return '—';
  return code.replace(/^Key/, '').replace(/^Digit/, '').replace('Arrow', 'Arrow ')
    .replace('ShiftLeft', 'L-Shift').replace('ShiftRight', 'R-Shift').replace('ControlLeft', 'L-Ctrl').replace('Escape', 'Esc');
}
