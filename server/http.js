import express from 'express';
import crypto from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { ENV, GAME } from './config.js';
import * as DB from './db.js';
import { sendLoginCode, mailConfigured } from './mailer.js';
import { ICONS, SKINS, RARITY, SKIN_PRICE_GEMS, iconById, skinById, iconPrice } from '../public/shared/catalog.js';

const googleJwks = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const appleJwks = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'));

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const bad = (res, status, error, message) => res.status(status).json({ error, message });

export function bearer(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
}
function requireUser(req, res, next) {
  const user = DB.userFromToken(bearer(req));
  if (!user) return bad(res, 401, 'unauthorized', 'Sessione scaduta: accedi di nuovo.');
  req.user = user; next();
}
const loginResponse = (res, user) => res.json({ token: DB.createSession(user.id), user, isNew: !user.tutorialDone });

export function buildRouter({ onUserChanged, isOnline = () => false, notify = () => {} }) {
  const r = express.Router();
  r.use(express.json({ limit: '32kb' }));

  r.get('/config', (_req, res) => res.json({
    googleClientId: ENV.googleClientId || null,
    appleClientId: ENV.appleClientId || null,
    appleRedirectUri: ENV.appleRedirectUri || null,
    guestLogin: ENV.allowGuest,
    emailDelivery: mailConfigured ? 'smtp' : (ENV.devEmailCodes ? 'dev' : 'off'),
    game: { drawIntervalMs: GAME.drawIntervalMs, minPlayers: GAME.minPlayers, maxPlayers: GAME.maxPlayers,
      minCards: GAME.minCardsPerPlayer, maxCards: GAME.maxCardsPerPlayer, rewards: GAME.rewards },
  }));

  // ---- Accesso con email + codice ----
  r.post('/auth/email/request', async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return bad(res, 400, 'email', 'Indirizzo email non valido.');
    const wait = 30_000 - (Date.now() - DB.lastCodeSentAt(email));
    if (wait > 0) return bad(res, 429, 'wait', `Attendi ${Math.ceil(wait / 1000)} secondi prima di richiedere un nuovo codice.`);
    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    DB.storeEmailCode(email, code);
    try {
      const sent = await sendLoginCode(email, code);
      if (!sent && !ENV.devEmailCodes) return bad(res, 503, 'mail_off', 'Invio email non configurato sul server.');
      res.json({ ok: true, devCode: sent ? undefined : code });
    } catch (e) {
      console.error('[email] invio fallito', e);
      bad(res, 502, 'mail_fail', 'Impossibile inviare l\'email in questo momento.');
    }
  });

  // Ripristino dell'account dalla copia di sicurezza salvata sul telefono (dopo un riavvio del server).
  r.post('/auth/restore', (req, res) => {
    const user = DB.restoreBackup(req.body?.backup);
    if (!user) return bad(res, 400, 'invalid_backup', 'Copia dell\'account non valida.');
    loginResponse(res, user);
  });

  r.post('/me/merge-backup', requireUser, (req, res) => {
    res.json({ user: DB.mergeBackupInto(req.user.id, req.body?.backup) || DB.getUser(req.user.id) });
  });

  r.post('/auth/guest', (_req, res) => {
    if (!ENV.allowGuest) return bad(res, 403, 'off', 'Accesso come ospite disattivato.');
    loginResponse(res, DB.createGuest());
  });

  r.post('/auth/email/verify', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const code = String(req.body?.code || '').trim();
    if (!/^\d{6}$/.test(code)) return bad(res, 400, 'code', 'Il codice è formato da 6 cifre.');
    const result = DB.checkEmailCode(email, code);
    const msg = { missing: 'Richiedi prima un codice.', expired: 'Codice scaduto: richiedine uno nuovo.',
      locked: 'Troppi tentativi: richiedi un nuovo codice.', wrong: 'Codice errato. Riprova.' }[result];
    if (msg) return bad(res, 400, result, msg);
    loginResponse(res, DB.upsertUserByIdentity({ field: 'email', value: email }));
  });

  // ---- Google (Google Identity Services: ID token firmato) ----
  r.post('/auth/google', async (req, res) => {
    if (!ENV.googleClientId) return bad(res, 503, 'not_configured', 'Accesso con Google non configurato sul server.');
    try {
      const { payload } = await jwtVerify(String(req.body?.credential || ''), googleJwks, {
        issuer: ['https://accounts.google.com', 'accounts.google.com'], audience: ENV.googleClientId });
      const email = payload.email_verified ? String(payload.email).toLowerCase() : null;
      loginResponse(res, DB.upsertUserByIdentity({ field: 'google', value: payload.sub, email, nameHint: payload.given_name }));
    } catch (e) { bad(res, 401, 'invalid_token', 'Accesso Google non valido.'); }
  });

  // ---- Apple (Sign in with Apple JS: id_token firmato) ----
  r.post('/auth/apple', async (req, res) => {
    if (!ENV.appleClientId) return bad(res, 503, 'not_configured', 'Accesso con Apple non configurato sul server.');
    try {
      const { payload } = await jwtVerify(String(req.body?.id_token || ''), appleJwks, {
        issuer: 'https://appleid.apple.com', audience: ENV.appleClientId });
      const email = payload.email && String(payload.email_verified) === 'true' ? String(payload.email).toLowerCase() : null;
      loginResponse(res, DB.upsertUserByIdentity({ field: 'apple', value: payload.sub, email, nameHint: req.body?.firstName }));
    } catch (e) { bad(res, 401, 'invalid_token', 'Accesso Apple non valido.'); }
  });

  r.post('/auth/logout', (req, res) => { const t = bearer(req); if (t) DB.deleteSession(t); res.json({ ok: true }); });

  // ---- Profilo ----
  r.get('/me', requireUser, (req, res) => res.json({ user: req.user }));
  r.patch('/me', requireUser, (req, res) => {
    const patch = {};
    if (req.body?.name !== undefined) {
      const name = String(req.body.name).replace(/\s+/g, ' ').trim();
      if (!/^[\p{L}\p{N}_ .'-]{2,16}$/u.test(name)) return bad(res, 400, 'name', 'Il nome deve avere da 2 a 16 caratteri (lettere, numeri, spazi).');
      patch.name = name;
    }
    if (req.body?.settings) patch.settings = req.body.settings;
    if (req.body?.tutorialDone !== undefined) patch.tutorialDone = !!req.body.tutorialDone;
    const user = DB.updateProfile(req.user.id, patch);
    onUserChanged?.(user);
    res.json({ user });
  });

  // ---- Negozio e inventario ----
  r.get('/shop', (_req, res) => res.json({
    rarity: RARITY, skinPriceGems: SKIN_PRICE_GEMS,
    icons: ICONS.map((i) => ({ ...i, price: i.free ? 0 : iconPrice(i), currency: 'coins' })),
    skins: SKINS.map((s) => ({ ...s, price: s.free ? 0 : SKIN_PRICE_GEMS, currency: 'gems' })),
  }));

  // Sul server gli admin si impostano con la variabile ADMIN_EMAILS (email verificate), non con un codice.
  // Oppure con il codice segreto ADMIN_CODE, inserito dalle Impostazioni.
  const adminTries = new Map();
  r.post('/admin/unlock', requireUser, (req, res) => {
    if (req.body?.off) {
      if (DB.isAdminEmail(req.user.email)) return bad(res, 400, 'env', 'Questo account è admin per configurazione del server (ADMIN_EMAILS).');
      return res.json({ user: DB.setAdmin(req.user.id, false) });
    }
    const t = adminTries.get(req.user.id) || { n: 0, at: 0 };
    if (t.n >= 5 && Date.now() - t.at < 10 * 60_000) return bad(res, 429, 'slow', 'Troppi tentativi: riprova tra qualche minuto.');
    const code = String(req.body?.code || '').trim().toUpperCase();
    const ok = ENV.adminCodeSha256
      ? crypto.timingSafeEqual(crypto.createHash('sha256').update(code).digest(), Buffer.from(ENV.adminCodeSha256, 'hex'))
      : !!ENV.adminCode && code.length === ENV.adminCode.length && crypto.timingSafeEqual(Buffer.from(code), Buffer.from(ENV.adminCode));
    if (!ok) { adminTries.set(req.user.id, { n: t.n + 1, at: Date.now() }); return bad(res, 403, 'code', 'Codice admin non valido.'); }
    adminTries.delete(req.user.id);
    res.json({ user: DB.setAdmin(req.user.id, true) });
  });

  r.post('/shop/buy', requireUser, (req, res) => {
    const { kind, id } = req.body || {};
    let cost;
    if (kind === 'icon') {
      const icon = iconById(id);
      if (!icon) return bad(res, 404, 'not_found', 'Icona inesistente.');
      if (icon.free) return bad(res, 400, 'owned', 'Questa icona è già tua.');
      cost = { coins: iconPrice(icon), gems: 0 };          // icone: SOLO monete
    } else if (kind === 'skin') {
      const skin = skinById(id);
      if (!skin) return bad(res, 404, 'not_found', 'Skin inesistente.');
      if (skin.free) return bad(res, 400, 'owned', 'Questa skin è già tua.');
      cost = { coins: 0, gems: SKIN_PRICE_GEMS };            // skin: SOLO gemme
    } else return bad(res, 400, 'kind', 'Tipo di oggetto non valido.');
    try { DB.purchase(req.user.id, kind, id, cost); }
    catch (e) { if (e instanceof DB.ShopError) return bad(res, 400, e.code, e.message); throw e; }
    const user = DB.getUser(req.user.id);
    onUserChanged?.(user);
    res.json({ user });
  });

  r.post('/inventory/equip', requireUser, (req, res) => {
    const { kind, id } = req.body || {};
    const owned = kind === 'icon' ? req.user.ownedIcons : kind === 'skin' ? req.user.ownedSkins : null;
    if (!owned) return bad(res, 400, 'kind', 'Tipo di oggetto non valido.');
    if (!owned.includes(id)) return bad(res, 403, 'locked', 'Non possiedi questo oggetto.');
    DB.equip(req.user.id, kind, id);
    const user = DB.getUser(req.user.id);
    onUserChanged?.(user);
    res.json({ user });
  });

  // ---- Amici ----
  const friendsOf = (id) => {
    const f = DB.listFriends(id);
    return { code: DB.getUser(id)?.friendCode, friends: f.friends.map((x) => ({ ...x, online: isOnline(x.id) })), incoming: f.incoming, sent: f.sent };
  };
  // la copia di sicurezza contiene anche gli amici: si aggiorna sul telefono di entrambi
  const refresh = (...ids) => { for (const id of ids) { const u = DB.getUser(id); if (u) { notify(id, 'user:update', { user: u }); notify(id, 'friends:update', {}); } } };

  r.get('/friends', requireUser, (req, res) => res.json(friendsOf(req.user.id)));

  r.post('/friends/request', requireUser, (req, res) => {
    const { id, code } = req.body || {};
    let target = typeof id === 'string' ? id.slice(0, 80) : null;
    if (!target) {
      const u = DB.userByFriendCode(code);
      if (!u) return bad(res, 404, 'not_found', 'Nessun giocatore con questo codice amico.');
      target = u.id;
    }
    const out = DB.requestFriend(req.user.id, target);
    if (out === 'self') return bad(res, 400, 'self', 'Questo è il tuo codice!');
    if (out === 'limit') return bad(res, 429, 'limit', 'Hai troppe richieste in attesa.');
    if (out === 'friends') refresh(req.user.id, target);
    else if (out === 'sent') notify(target, 'friends:update', { request: { name: req.user.name, icon: req.user.icon } });
    // 'ghost': il giocatore non c'è più; per chi chiede è semplicemente una richiesta inviata
    res.json({ ok: true, status: out === 'friends' ? 'friends' : 'sent', ...friendsOf(req.user.id) });
  });

  r.post('/friends/respond', requireUser, (req, res) => {
    const { id, accept } = req.body || {};
    if (typeof id !== 'string' || !DB.respondFriend(req.user.id, id, !!accept)) return bad(res, 404, 'not_found', 'Richiesta non più valida.');
    if (accept) refresh(req.user.id, id);
    res.json({ ok: true, ...friendsOf(req.user.id) });
  });

  r.post('/friends/remove', requireUser, (req, res) => {
    const { id } = req.body || {};
    if (typeof id !== 'string') return bad(res, 400, 'id', 'Amico non valido.');
    DB.removeFriend(req.user.id, id);
    refresh(req.user.id, id);
    res.json({ ok: true, ...friendsOf(req.user.id) });
  });

  r.use((err, _req, res, _next) => { console.error(err); bad(res, 500, 'server', 'Errore del server.'); });
  return r;
}
