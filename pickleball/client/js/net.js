// WebSocket client for online play.
import { settings, profile } from './storage.js';
import { titleName } from './items.js';

function playerKey() {
  try {
    let k = localStorage.getItem('dink.key');
    if (!k) { k = (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)); localStorage.setItem('dink.key', k); }
    return k;
  } catch { return 'anon-' + Math.random().toString(36).slice(2, 12); }
}

/** Where the multiplayer server lives: a custom URL from settings, or the page's own origin. */
export function serverBase() {
  if (settings.serverUrl) return settings.serverUrl.replace(/\/+$/, '');
  if (location.protocol === 'http:' || location.protocol === 'https:') {
    // Running from the game server itself
    if (window.__DINK_SERVER__) return location.origin;
  }
  return null;
}

/** Ask the page's own origin whether it is the game server (never throws). */
export async function detectServer(timeoutMs = 4000) {
  if (window.__DINK_SERVER__) return true;
  if (!location.protocol.startsWith('http') || typeof AbortController === 'undefined') return false;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch('/api/health', { cache: 'no-store', signal: ctl.signal });
    const j = r.ok ? await r.json() : null;
    if (j && j.ok) window.__DINK_SERVER__ = true;
  } catch { /* not served by the game server */ } finally { clearTimeout(t); }
  return !!window.__DINK_SERVER__;
}

export function wsUrl(base) {
  const u = new URL(base);
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
  u.pathname = '/ws';
  return u.toString();
}

class NetClient {
  constructor() {
    this.ws = null;
    this.handlers = {};
    this.status = 'offline';
    this.latency = 0;
    this.id = null;
  }

  on(type, fn) { (this.handlers[type] ||= new Set()).add(fn); return () => this.handlers[type].delete(fn); }
  emit(type, data) { this.handlers[type]?.forEach(fn => { try { fn(data); } catch (e) { console.error(e); } }); }

  connect() {
    if (this.ws && (this.status === 'online' || this.status === 'connecting')) return Promise.resolve();
    const base = serverBase();
    if (!base) return Promise.reject(new Error('no-server'));
    this.status = 'connecting';
    this.emit('status', this.status);
    return new Promise((resolve, reject) => {
      let ws;
      try { ws = new WebSocket(wsUrl(base)); } catch (e) { this.status = 'offline'; reject(e); return; }
      this.ws = ws;
      const timeout = setTimeout(() => { ws.close(); reject(new Error('timeout')); }, 6000);
      ws.onopen = () => {
        clearTimeout(timeout);
        this.status = 'online';
        this.send('hello', { name: profile.name, avatar: profile.avatar, look: profile.look, personality: { ...profile.personality, titleName: titleName(profile.personality.title) }, key: playerKey() });
        this.pingTimer = setInterval(() => this.send('ping', { t: performance.now() }), 2000);
        this.emit('status', this.status);
        resolve();
      };
      ws.onmessage = ev => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch { return; }
        if (msg.type === 'pong') { this.latency = Math.round(performance.now() - msg.t); return; }
        if (msg.type === 'welcome') this.id = msg.id;
        this.emit(msg.type, msg);
      };
      ws.onerror = () => { clearTimeout(timeout); };
      ws.onclose = () => {
        clearTimeout(timeout);
        clearInterval(this.pingTimer);
        const was = this.status;
        this.status = 'offline';
        this.ws = null;
        this.emit('status', this.status);
        if (was === 'connecting') reject(new Error('refused'));
        else this.emit('disconnected');
      };
    });
  }

  send(type, data = {}) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ type, ...data }));
  }

  close() { this.ws?.close(); }
}

export const net = new NetClient();
