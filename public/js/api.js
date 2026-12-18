// Comunicazione con il server: REST per account/negozio, Socket.IO per stanze e partite.
const TOKEN_KEY = 'tombola.token';
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

// Copia di sicurezza firmata dell'account (la manda il server): se il server si riavvia e perde i dati,
// con questa l'account torna uguale, con lo stesso nome, monete e acquisti.
const BACKUP_KEY = 'tombola.backup';
export function saveBackup(user) { try { if (user?.backup) localStorage.setItem(BACKUP_KEY, user.backup); } catch { /* */ } }
export const hasBackup = () => { try { return !!localStorage.getItem(BACKUP_KEY); } catch { return false; } };
// All'uscita la copia viene "parcheggiata": se poi rientri con Google o con l'email dello stesso account,
// i progressi vengono recuperati anche se nel frattempo il server si è riavviato.
const PARKED_KEY = 'tombola.backup.parked';
const parked = () => { try { return JSON.parse(localStorage.getItem(PARKED_KEY)) || []; } catch { return []; } };
export function parkBackup() {
  try {
    const b = localStorage.getItem(BACKUP_KEY);
    if (b) localStorage.setItem(PARKED_KEY, JSON.stringify([b, ...parked().filter((x) => x !== b)].slice(0, 5)));
    localStorage.removeItem(BACKUP_KEY);
  } catch { /* */ }
}
export async function mergeParked() {
  let user = null;
  for (const backup of parked()) { try { user = (await raw('/me/merge-backup', { method: 'POST', body: { backup } })).user; } catch { /* */ } }
  return user;
}
let restoring = null;
export function restoreAccount() {
  let backup = null; try { backup = localStorage.getItem(BACKUP_KEY); } catch { /* */ }
  if (!backup) return Promise.resolve(null);
  restoring ||= raw('/auth/restore', { method: 'POST', body: { backup } })
    .then((r) => { setToken(r.token); saveBackup(r.user); return r; })
    .catch(() => null)
    .finally(() => { setTimeout(() => { restoring = null; }, 0); });
  return restoring;
}

export async function api(path, opts = {}) {
  try { return await raw(path, opts); }
  catch (e) {
    // accesso non più valido (server riavviato): si ripristina l'account dalla copia e si riprova una volta
    if (e.status === 401 && !path.startsWith('/auth/') && await restoreAccount()) return raw(path, opts);
    throw e;
  }
}

async function raw(path, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(getToken() ? { Authorization: 'Bearer ' + getToken() } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try { data = await res.json(); } catch { /* risposta vuota */ }
  if (!res.ok) { const e = new Error(data.message || 'Errore di rete'); e.code = data.error; e.status = res.status; throw e; }
  if (data.user) saveBackup(data.user);
  return data;
}

// ---------- Socket ----------
let socket = null;
export let clockOffset = 0;            // serverNow - Date.now()
export const serverNow = () => Date.now() + clockOffset;
const listeners = new Map();

export function on(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, new Set()); listeners.get(ev).add(fn); return () => listeners.get(ev).delete(fn); }
function fire(ev, data) { for (const fn of listeners.get(ev) || []) fn(data); }

const EVENTS = ['room:state', 'room:none', 'room:players', 'room:left', 'room:closed', 'game:start', 'game:draw', 'game:marked', 'game:prize', 'game:over', 'user:update', 'friends:update', 'friends:invited'];

export function connect() {
  if (socket) return socket;
  socket = window.io({ auth: { token: getToken() }, transports: ['websocket', 'polling'] });
  socket.on('connect', () => { fire('net', { connected: true }); syncClock(); });
  socket.on('disconnect', () => fire('net', { connected: false }));
  socket.on('connect_error', (e) => { fire('net', { connected: false, error: e.message }); if (e.message === 'unauthorized') fire('unauthorized'); });
  for (const ev of EVENTS) socket.on(ev, (d) => { if (d?.serverNow) adjustClock(d.serverNow); fire(ev, d); });
  return socket;
}
export function disconnect() { socket?.disconnect(); socket = null; }

export function emit(ev, payload = {}) {
  return new Promise((resolve) => {
    if (!socket || !socket.connected) return resolve({ ok: false, error: 'offline', message: 'Connessione assente: riconnessione in corso…' });
    socket.timeout(8000).emit(ev, payload, (err, res) => resolve(err ? { ok: false, error: 'timeout', message: 'Il server non risponde.' } : res));
  });
}

function adjustClock(sNow) { const o = sNow - Date.now(); if (Math.abs(o - clockOffset) > 250) clockOffset = o; }
async function syncClock() {
  let best = null;
  for (let i = 0; i < 3; i++) {
    const t0 = Date.now();
    const r = await new Promise((res) => socket.timeout(3000).emit('time:ping', t0, (e, d) => res(e ? null : d)));
    if (!r) continue;
    const rtt = Date.now() - t0;
    if (!best || rtt < best.rtt) best = { rtt, off: r.serverNow + rtt / 2 - Date.now() };
  }
  if (best) clockOffset = best.off;
}
