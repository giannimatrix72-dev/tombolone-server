import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ENV } from './config.js';
import { ICONS, SKINS } from '../public/shared/catalog.js';

fs.mkdirSync(path.dirname(ENV.dbFile), { recursive: true });
export const db = new Database(ENV.dbFile);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE,
  google_sub TEXT UNIQUE,
  apple_sub TEXT UNIQUE,
  name TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'pallina',
  skin TEXT NOT NULL DEFAULT 'classica',
  coins INTEGER NOT NULL DEFAULT 0 CHECK (coins >= 0),
  gems INTEGER NOT NULL DEFAULT 0 CHECK (gems >= 0),
  settings TEXT NOT NULL DEFAULT '{}',
  stats TEXT NOT NULL DEFAULT '{}',
  tutorial_done INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS inventory (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('icon','skin')),
  item_id TEXT NOT NULL,
  acquired_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, kind, item_id)
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS email_codes (
  email TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  coins INTEGER NOT NULL,
  gems INTEGER NOT NULL,
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
`);

export const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const DEFAULT_SETTINGS = { sound: true, volume: 0.7, music: true };
const DEFAULT_STATS = { games: 0, ambo: 0, terno: 0, quaterna: 0, cinquina: 0, tombola: 0, coinsWon: 0, gemsWon: 0 };

// migrazione: colonna admin (attivata con il codice ADMIN_CODE)
if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'admin')) db.exec('ALTER TABLE users ADD COLUMN admin INTEGER NOT NULL DEFAULT 0');

// amici: le righe non dipendono dalla tabella utenti, così sopravvivono anche al ripristino da copia
db.exec(`
CREATE TABLE IF NOT EXISTS friends (
  user_id TEXT NOT NULL,
  friend_id TEXT NOT NULL,
  name_cache TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, friend_id)
);
CREATE TABLE IF NOT EXISTS friend_requests (
  from_id TEXT NOT NULL,
  to_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (from_id, to_id)
);
`);
if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'friend_code')) db.exec('ALTER TABLE users ADD COLUMN friend_code TEXT');
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_friend_code ON users(friend_code)');

export const isAdminEmail = (email) => !!email && ENV.adminEmails.includes(String(email).toLowerCase());
const isAdminRow = (r) => !!r.admin || isAdminEmail(r.email);
export function setAdmin(userId, on) { db.prepare('UPDATE users SET admin = ? WHERE id = ?').run(on ? 1 : 0, userId); return getUser(userId); }
export function createGuest() {
  const id = crypto.randomUUID();
  db.prepare('INSERT INTO users (id, name, created_at) VALUES (?, ?, ?)').run(id, defaultName(''), Date.now());
  return getUser(id);
}

const FC_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function ensureFriendCode(r) {
  if (r.friend_code) return r.friend_code;
  for (;;) {
    const code = Array.from({ length: 6 }, () => FC_ALPHABET[crypto.randomInt(0, FC_ALPHABET.length)]).join('');
    if (db.prepare('SELECT 1 FROM users WHERE friend_code = ?').get(code)) continue;
    db.prepare('UPDATE users SET friend_code = ? WHERE id = ?').run(code, r.id);
    return (r.friend_code = code);
  }
}

function rowToUser(r) {
  if (!r) return null;
  ensureFriendCode(r);
  const inv = db.prepare('SELECT kind, item_id FROM inventory WHERE user_id = ?').all(r.id);
  const ownedIcons = new Set(ICONS.filter((i) => i.free).map((i) => i.id));
  const ownedSkins = new Set(SKINS.filter((s) => s.free).map((s) => s.id));
  for (const it of inv) (it.kind === 'icon' ? ownedIcons : ownedSkins).add(it.item_id);
  return {
    id: r.id, email: r.email, name: r.name, icon: r.icon, skin: r.skin,
    coins: r.coins, gems: r.gems, admin: isAdminRow(r),
    providers: { email: !!r.email, google: !!r.google_sub, apple: !!r.apple_sub },
    settings: { ...DEFAULT_SETTINGS, ...JSON.parse(r.settings || '{}') },
    stats: { ...DEFAULT_STATS, ...JSON.parse(r.stats || '{}') },
    tutorialDone: !!r.tutorial_done,
    ownedIcons: [...ownedIcons], ownedSkins: [...ownedSkins],
    createdAt: r.created_at, friendCode: r.friend_code,
    backup: makeBackup(r, inv),
  };
}

// ---------- Copia di sicurezza dell'account ----------
// Il server gratuito può perdere il database quando si riavvia. Per non perdere l'account, il telefono
// conserva una copia firmata (HMAC) dei dati: se l'account non c'è più, la copia lo ricrea uguale.
// La firma impedisce di modificarla (per esempio aggiungendo monete).
const b64 = (s) => Buffer.from(s).toString('base64url');
const sign = (data) => crypto.createHmac('sha256', ENV.backupSecret).update(data).digest('base64url');
function makeBackup(r, inv) {
  if (!ENV.backupSecret) return null;
  const snap = { v: 1, t: Date.now(), id: r.id, email: r.email, g: r.google_sub, a: r.apple_sub, name: r.name, icon: r.icon, skin: r.skin,
    coins: r.coins, gems: r.gems, settings: r.settings, stats: r.stats, tut: r.tutorial_done, admin: r.admin || 0, created: r.created_at,
    inv: inv.map((i) => [i.kind, i.item_id]), fc: r.friend_code,
    fr: db.prepare('SELECT friend_id, name_cache FROM friends WHERE user_id = ? LIMIT 300').all(r.id).map((f) => [f.friend_id, f.name_cache]) };
  const data = b64(JSON.stringify(snap));
  return data + '.' + sign(data);
}
function readBackup(backup) {
  const [data, sig] = String(backup || '').split('.');
  if (!ENV.backupSecret || !data || !sig || data.length > 20000) return null;
  const a = Buffer.from(sign(data)), b = Buffer.from(sig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { const s = JSON.parse(Buffer.from(data, 'base64url').toString()); return s.v === 1 && s.id ? s : null; } catch { return null; }
}
function mergeInto(twin, s) {
  const stats = maxStats({ ...DEFAULT_STATS, ...JSON.parse(twin.stats || '{}') }, JSON.parse(s.stats || '{}'));
  db.prepare('UPDATE users SET coins = MAX(coins, ?), gems = MAX(gems, ?), stats = ?, admin = MAX(admin, ?), tutorial_done = MAX(tutorial_done, ?) WHERE id = ?')
    .run(Math.max(0, s.coins | 0), Math.max(0, s.gems | 0), JSON.stringify(stats), s.admin ? 1 : 0, s.tut ? 1 : 0, twin.id);
  const insInv = db.prepare('INSERT OR IGNORE INTO inventory (user_id, kind, item_id, acquired_at) VALUES (?, ?, ?, ?)');
  for (const [k, item] of s.inv || []) insInv.run(twin.id, k, item, Date.now());
  restoreFriends(twin.id, s);
  return getUser(twin.id);
}
// Dopo un accesso con Google/email: recupera i progressi di una copia dello stesso account (stessa email o Google).
export const mergeBackupInto = db.transaction((userId, backup) => {
  const s = readBackup(backup), u = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!s || !u || s.id === userId || db.prepare('SELECT 1 FROM users WHERE id = ?').get(s.id)) return null;
  const same = (s.email && s.email === u.email) || (s.g && s.g === u.google_sub) || (s.a && s.a === u.apple_sub);
  return same ? mergeInto(u, s) : null;
});
const maxStats = (x, y) => { const o = { ...x }; for (const [k, v] of Object.entries(y || {})) o[k] = Math.max(o[k] || 0, v || 0); return o; };

// Ricrea l'account dalla copia. Restituisce l'utente, oppure null se la copia non è valida.
export const restoreBackup = db.transaction((backup) => {
  const s = readBackup(backup);
  if (!s) return null;
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(s.id);
  if (existing) return rowToUser(existing);                 // l'account c'è ancora: non si sovrascrive niente
  const insInv = db.prepare('INSERT OR IGNORE INTO inventory (user_id, kind, item_id, acquired_at) VALUES (?, ?, ?, ?)');
  // Stessa email o stesso account Google già presenti (es. riaccesso da un altro telefono dopo il riavvio): si uniscono.
  const twin = (s.email && db.prepare('SELECT * FROM users WHERE email = ?').get(s.email))
    || (s.g && db.prepare('SELECT * FROM users WHERE google_sub = ?').get(s.g))
    || (s.a && db.prepare('SELECT * FROM users WHERE apple_sub = ?').get(s.a));
  if (twin) return mergeInto(twin, s);
  db.prepare(`INSERT INTO users (id, email, google_sub, apple_sub, name, icon, skin, coins, gems, settings, stats, tutorial_done, admin, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(s.id, s.email || null, s.g || null, s.a || null, s.name, s.icon || 'pallina', s.skin || 'classica', Math.max(0, s.coins | 0), Math.max(0, s.gems | 0),
      s.settings || '{}', s.stats || '{}', s.tut ? 1 : 0, s.admin ? 1 : 0, s.created || Date.now());
  for (const [k, item] of s.inv || []) insInv.run(s.id, k, item, Date.now());
  if (s.fc && !db.prepare('SELECT 1 FROM users WHERE friend_code = ?').get(s.fc)) db.prepare('UPDATE users SET friend_code = ? WHERE id = ?').run(s.fc, s.id);
  restoreFriends(s.id, s);
  return getUser(s.id);
});

export const getUser = (id) => rowToUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id));

function defaultName(hint) {
  const base = (hint || '').replace(/[^\p{L}\p{N}_ ]/gu, '').trim().slice(0, 12);
  return base.length >= 2 ? base : `Giocatore${Math.floor(1000 + Math.random() * 9000)}`;
}

// Trova o crea un utente per identità esterna (email / google / apple).
export function upsertUserByIdentity({ field, value, email, nameHint }) {
  const col = { email: 'email', google: 'google_sub', apple: 'apple_sub' }[field];
  let row = db.prepare(`SELECT * FROM users WHERE ${col} = ?`).get(value);
  if (!row && email && field !== 'email') {
    // Collega l'account social a un account email esistente con lo stesso indirizzo verificato.
    row = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (row) db.prepare(`UPDATE users SET ${col} = ? WHERE id = ?`).run(value, row.id);
  }
  if (!row) {
    const id = crypto.randomUUID();
    db.prepare(`INSERT INTO users (id, ${col}, email, name, created_at) VALUES (?, ?, ?, ?, ?)`)
      .run(id, value, field === 'email' ? value : (email && !db.prepare('SELECT 1 FROM users WHERE email=?').get(email) ? email : null),
        defaultName(nameHint || (email || (field === 'email' ? value : '')).split('@')[0]), Date.now());
    row = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  }
  return rowToUser(row);
}

export function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, last_seen) VALUES (?, ?, ?, ?)').run(sha256(token), userId, now, now);
  return token;
}
export function userFromToken(token) {
  if (!token) return null;
  const s = db.prepare('SELECT user_id FROM sessions WHERE token_hash = ?').get(sha256(token));
  if (!s) return null;
  db.prepare('UPDATE sessions SET last_seen = ? WHERE token_hash = ?').run(Date.now(), sha256(token));
  return getUser(s.user_id);
}
export const deleteSession = (token) => db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));

export function updateProfile(userId, { name, settings, tutorialDone }) {
  if (name !== undefined) db.prepare('UPDATE users SET name = ? WHERE id = ?').run(name, userId);
  if (settings !== undefined) {
    const cur = getUser(userId).settings;
    const next = { ...cur };
    if (typeof settings.sound === 'boolean') next.sound = settings.sound;
    if (typeof settings.music === 'boolean') next.music = settings.music;
    if (typeof settings.volume === 'number') next.volume = Math.max(0, Math.min(1, settings.volume));
    db.prepare('UPDATE users SET settings = ? WHERE id = ?').run(JSON.stringify(next), userId);
  }
  if (tutorialDone !== undefined) db.prepare('UPDATE users SET tutorial_done = ? WHERE id = ?').run(tutorialDone ? 1 : 0, userId);
  return getUser(userId);
}

export class ShopError extends Error { constructor(code, msg) { super(msg); this.code = code; } }

// Acquisto atomico: verifica possesso e saldo, scala la valuta, registra l'oggetto.
export const purchase = db.transaction((userId, kind, itemId, cost) => {
  const u = db.prepare('SELECT coins, gems, email, admin FROM users WHERE id = ?').get(userId);
  if (!u) throw new ShopError('no_user', 'Utente non trovato');
  if (isAdminRow(u)) cost = { coins: 0, gems: 0 };   // admin: monete e gemme infinite
  if (db.prepare('SELECT 1 FROM inventory WHERE user_id=? AND kind=? AND item_id=?').get(userId, kind, itemId))
    throw new ShopError('owned', 'Oggetto già posseduto');
  if (cost.coins && u.coins < cost.coins) throw new ShopError('funds', 'Monete insufficienti');
  if (cost.gems && u.gems < cost.gems) throw new ShopError('funds', 'Gemme insufficienti');
  db.prepare('UPDATE users SET coins = coins - ?, gems = gems - ? WHERE id = ?').run(cost.coins || 0, cost.gems || 0, userId);
  db.prepare('INSERT INTO inventory (user_id, kind, item_id, acquired_at) VALUES (?, ?, ?, ?)').run(userId, kind, itemId, Date.now());
  db.prepare('INSERT INTO ledger (user_id, coins, gems, reason, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(userId, -(cost.coins || 0), -(cost.gems || 0), `buy:${kind}:${itemId}`, Date.now());
});

export function equip(userId, kind, itemId) {
  db.prepare(`UPDATE users SET ${kind === 'icon' ? 'icon' : 'skin'} = ? WHERE id = ?`).run(itemId, userId);
}

// Accredito premio vinto in partita (unica fonte di monete e gemme).
export const awardPrize = db.transaction((userId, prize, coins, gems) => {
  const r = db.prepare('SELECT stats FROM users WHERE id = ?').get(userId);
  if (!r) return;
  const stats = { ...DEFAULT_STATS, ...JSON.parse(r.stats || '{}') };
  stats[prize] = (stats[prize] || 0) + 1; stats.coinsWon += coins; stats.gemsWon += gems;
  db.prepare('UPDATE users SET coins = coins + ?, gems = gems + ?, stats = ? WHERE id = ?').run(coins, gems, JSON.stringify(stats), userId);
  db.prepare('INSERT INTO ledger (user_id, coins, gems, reason, created_at) VALUES (?, ?, ?, ?, ?)').run(userId, coins, gems, `prize:${prize}`, Date.now());
});

export function recordGamePlayed(userId) {
  const r = db.prepare('SELECT stats FROM users WHERE id = ?').get(userId);
  if (!r) return;
  const stats = { ...DEFAULT_STATS, ...JSON.parse(r.stats || '{}') };
  stats.games += 1;
  db.prepare('UPDATE users SET stats = ? WHERE id = ?').run(JSON.stringify(stats), userId);
}

// Codici di verifica email.
export function storeEmailCode(email, code) {
  db.prepare(`INSERT INTO email_codes (email, code_hash, expires_at, attempts, sent_at) VALUES (?, ?, ?, 0, ?)
    ON CONFLICT(email) DO UPDATE SET code_hash=excluded.code_hash, expires_at=excluded.expires_at, attempts=0, sent_at=excluded.sent_at`)
    .run(email, sha256(email + ':' + code), Date.now() + 10 * 60_000, Date.now());
}
export const lastCodeSentAt = (email) => db.prepare('SELECT sent_at FROM email_codes WHERE email = ?').get(email)?.sent_at || 0;
export function checkEmailCode(email, code) {
  const r = db.prepare('SELECT * FROM email_codes WHERE email = ?').get(email);
  if (!r) return 'missing';
  if (r.expires_at < Date.now()) return 'expired';
  if (r.attempts >= 5) return 'locked';
  const ok = crypto.timingSafeEqual(Buffer.from(r.code_hash), Buffer.from(sha256(email + ':' + code)));
  if (!ok) { db.prepare('UPDATE email_codes SET attempts = attempts + 1 WHERE email = ?').run(email); return 'wrong'; }
  db.prepare('DELETE FROM email_codes WHERE email = ?').run(email);
  return 'ok';
}

// ---------- Amici ----------
function restoreFriends(userId, s) {
  const ins = db.prepare('INSERT OR IGNORE INTO friends (user_id, friend_id, name_cache, created_at) VALUES (?, ?, ?, ?)');
  for (const [fid, name] of s.fr || []) if (typeof fid === 'string' && fid !== userId) { ins.run(userId, fid, String(name || '').slice(0, 20), Date.now()); ins.run(fid, userId, s.name || '', Date.now()); }
}
const nameOf = (id) => db.prepare('SELECT name, icon FROM users WHERE id = ?').get(id);
export const areFriends = (a, b) => !!db.prepare('SELECT 1 FROM friends WHERE user_id = ? AND friend_id = ?').get(a, b);
export const userByFriendCode = (code) => db.prepare('SELECT id, name FROM users WHERE friend_code = ?').get(String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''));

export function listFriends(userId) {
  const friends = db.prepare(`SELECT f.friend_id AS id, COALESCE(u.name, f.name_cache) AS name, COALESCE(u.icon, 'pallina') AS icon
    FROM friends f LEFT JOIN users u ON u.id = f.friend_id WHERE f.user_id = ? ORDER BY f.created_at`).all(userId);
  const incoming = db.prepare(`SELECT r.from_id AS id, u.name, u.icon FROM friend_requests r JOIN users u ON u.id = r.from_id
    WHERE r.to_id = ? ORDER BY r.created_at DESC LIMIT 50`).all(userId);
  const sent = db.prepare('SELECT to_id FROM friend_requests WHERE from_id = ?').all(userId).map((r) => r.to_id);
  return { friends, incoming, sent };
}

function befriend(a, b) {
  const ins = db.prepare('INSERT OR IGNORE INTO friends (user_id, friend_id, name_cache, created_at) VALUES (?, ?, ?, ?)');
  ins.run(a, b, nameOf(b)?.name || '', Date.now());
  ins.run(b, a, nameOf(a)?.name || '', Date.now());
  db.prepare('DELETE FROM friend_requests WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)').run(a, b, b, a);
}

// Restituisce 'friends' (già amici o accettata subito perché l'altro l'aveva già chiesta), 'sent' o 'self'.
// Se l'id non esiste (es. un giocatore che ha già lasciato il gioco) risponde comunque 'sent', senza errori.
export const requestFriend = db.transaction((fromId, toId) => {
  if (fromId === toId) return 'self';
  if (areFriends(fromId, toId)) return 'friends';
  if (!nameOf(toId)) return 'ghost';
  if (db.prepare('SELECT 1 FROM friend_requests WHERE from_id = ? AND to_id = ?').get(toId, fromId)) { befriend(fromId, toId); return 'friends'; }
  const pending = db.prepare('SELECT COUNT(*) AS n FROM friend_requests WHERE from_id = ?').get(fromId).n;
  if (pending >= 100) return 'limit';
  db.prepare('INSERT OR IGNORE INTO friend_requests (from_id, to_id, created_at) VALUES (?, ?, ?)').run(fromId, toId, Date.now());
  return 'sent';
});

export const respondFriend = db.transaction((userId, fromId, accept) => {
  if (!db.prepare('SELECT 1 FROM friend_requests WHERE from_id = ? AND to_id = ?').get(fromId, userId)) return false;
  if (accept) befriend(userId, fromId);
  else db.prepare('DELETE FROM friend_requests WHERE from_id = ? AND to_id = ?').run(fromId, userId);
  return true;
});

export function removeFriend(userId, friendId) {
  db.prepare('DELETE FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)').run(userId, friendId, friendId, userId);
}
