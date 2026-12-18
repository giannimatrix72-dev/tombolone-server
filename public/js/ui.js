import { play } from './sound.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmt = (n) => Number(n || 0).toLocaleString('it-IT');

export function toast(msg, kind = 'info', ms = 2800) {
  const box = $('#toasts');
  const t = h(`<div class="toast toast-${kind}">${esc(msg)}</div>`);
  box.append(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 400); }, ms);
}

export function modal({ title, body, actions = [{ label: 'OK', kind: 'primary' }], dismissable = true, className = '' }) {
  return new Promise((resolve) => {
    const m = h(`<div class="modal-back"><div class="modal ${className}" role="dialog" aria-modal="true">
      ${title ? `<h2 class="modal-title">${title}</h2>` : ''}<div class="modal-body"></div><div class="modal-actions"></div></div></div>`);
    const b = $('.modal-body', m);
    typeof body === 'string' ? (b.innerHTML = body) : body && b.append(body);
    const close = (v) => { m.classList.add('out'); setTimeout(() => m.remove(), 250); resolve(v); };
    for (const a of actions) {
      const btn = h(`<button class="btn btn-${a.kind || 'secondary'}">${a.label}</button>`);
      btn.onclick = () => close(a.value ?? a.label);
      $('.modal-actions', m).append(btn);
    }
    if (dismissable) m.addEventListener('click', (e) => { if (e.target === m) close(null); });
    document.body.append(m);
    m.close = close;
  });
}

// Bottoni: suono + animazione di pressione su tutti i .btn
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('.btn, .mode-card, .tile-btn');
  if (!b || b.disabled) return;
  b.classList.remove('pressed'); void b.offsetWidth; b.classList.add('pressed');
  play('click');
});

export function confetti(n = 80, colors = ['#f4c542', '#c8102e', '#1f7a3f', '#fff8e7']) {
  const layer = h('<div class="confetti"></div>');
  for (let i = 0; i < n; i++) {
    const c = document.createElement('i');
    c.style.left = Math.random() * 100 + '%';
    c.style.background = colors[i % colors.length];
    c.style.animationDelay = Math.random() * 0.6 + 's';
    c.style.animationDuration = 1.8 + Math.random() * 1.6 + 's';
    c.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg');
    c.style.setProperty('--x', (Math.random() * 200 - 100) + 'px');
    layer.append(c);
  }
  document.body.append(layer);
  setTimeout(() => layer.remove(), 4000);
}

// Pallina numerata (DOM), colori alternati per decina
export function ballHTML(n, cls = '') {
  const pal = ['red', 'green', 'gold'][Math.floor((n === 90 ? 89 : n) / 10) % 3];
  return `<div class="ball ball-${pal} ${cls}" data-n="${n}"><div class="ball-face"><span>${n}</span></div></div>`;
}
