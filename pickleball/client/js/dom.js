// Tiny DOM helpers. All dynamic text goes through esc() or textContent.
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export function avatarHTML(avatar, cls = '') {
  const a = avatar || {};
  if (a.type === 'portrait' && typeof a.portrait === 'string' && a.portrait.startsWith('data:image/')) {
    return `<div class="avatar ${cls}"><img alt="" src="${esc(a.portrait)}"></div>`;
  }
  const color = /^#[0-9a-f]{3,8}$/i.test(a.color || '') ? a.color : '#1d3557';
  return `<div class="avatar ${cls}" style="background:${color}">${esc(a.icon || '🥒')}</div>`;
}

let toastTimer = null;
export function toast(msg, ms = 2600) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = el(`<div class="toast">${esc(msg)}</div>`);
  document.getElementById('ui').appendChild(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), ms);
}

export function fmtPct(a, b) { return b ? Math.round((a / b) * 100) + '%' : '—'; }
