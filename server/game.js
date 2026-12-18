import crypto from 'node:crypto';
import { GAME } from './config.js';
import { dealCards, shuffle } from './cards.js';
import { botIdentities, onlineIdentities } from './bots.js';
import { PRIZES } from '../public/shared/catalog.js';
import * as DB from './db.js';

const MM = () => ({ firstMs: 900, joinMinMs: 600, joinMaxMs: 2200, startDelayMs: 3500, minPlayers: 6, maxPlayers: 12, ...(GAME.matchmaking || {}) });
const NEED = { ambo: 2, terno: 3, quaterna: 4, cinquina: 5 };
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newCode = () => Array.from({ length: 6 }, () => CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)]).join('');

export class GameError extends Error { constructor(code, message) { super(message); this.code = code; } }

export const matchmakingSize = () => { const m = MM(); return m.minPlayers + crypto.randomInt(0, m.maxPlayers - m.minPlayers + 1); };

export class Room {
  /**
   * @param {object} o
   * @param {'online'|'local'|'bots'} o.mode
   * @param {(target:{room?:true,user?:string}, ev:string, data:any)=>void} o.emit
   */
  constructor({ code, mode, host, maxPlayers, cardsPerPlayer, botCount = 0, emit, onClosed, matchmaking = false }) {
    this.code = code;
    this.mode = mode;
    // Ricerca partita online: la stanza si riempie da sola (giocatori veri che cercano nello stesso
    // momento + giocatori del computer con nomi normali) e parte da sola quando è piena.
    this.matchmaking = matchmaking;
    this.disguise = matchmaking;
    this.startAt = null;
    this.isPublic = mode === 'online' && !matchmaking;
    this.maxPlayers = maxPlayers;
    this.cardsPerPlayer = cardsPerPlayer;
    this.botCount = mode === 'bots' ? botCount : 0;
    this.humanSlots = maxPlayers - this.botCount;
    this.hostId = host.id;
    this.players = new Map();       // id -> player
    this.state = 'lobby';
    this.drawOrder = [];            // sequenza segreta, solo sul server
    this.drawn = [];
    this.prizes = Object.fromEntries(PRIZES.map((p) => [p, null]));
    this.nextDrawAt = null;
    this.timers = new Set();
    this.emitRaw = emit;
    this.onClosed = onClosed;
    this.createdAt = Date.now();
    this.closed = false;
    for (const b of botIdentities(this.botCount)) this.#addBot(b);
    if (matchmaking) this.later(() => this.#fill(), MM().firstMs + crypto.randomInt(0, MM().firstMs + 1));
  }

  // Un nuovo "giocatore" entra ogni 0,6–2,2 secondi finché la stanza è piena, poi parte il conto alla rovescia.
  #fill() {
    if (this.state !== 'lobby' || this.closed) return;
    if (this.players.size < this.maxPlayers) {
      const taken = new Set([...this.players.values()].map((p) => p.name.toLowerCase()));
      this.#addBot(onlineIdentities(1, taken)[0]);
      this.broadcastPlayers();
    }
    if (this.players.size >= this.maxPlayers) {
      if (!this.startAt) {
        this.startAt = Date.now() + MM().startDelayMs;
        this.broadcastPlayers();
        this.later(() => this.#begin(), MM().startDelayMs);
      }
      return;
    }
    this.later(() => this.#fill(), MM().joinMinMs + crypto.randomInt(0, MM().joinMaxMs - MM().joinMinMs + 1));
  }

  // ---------- utilità ----------
  emit(ev, data) { this.emitRaw({ room: true }, ev, data); }
  emitTo(userId, ev, data) { this.emitRaw({ user: userId }, ev, data); }
  later(fn, ms) { const t = setTimeout(() => { this.timers.delete(t); if (!this.closed) fn(); }, ms); this.timers.add(t); return t; }
  cancel(t) { if (t) { clearTimeout(t); this.timers.delete(t); } }
  get humans() { return [...this.players.values()].filter((p) => !p.isBot); }
  get bots() { return [...this.players.values()].filter((p) => p.isBot); }
  get connectedHumans() { return this.humans.filter((p) => p.connected); }

  #addBot({ name, icon }) {
    const id = this.disguise ? crypto.randomUUID() : 'bot:' + crypto.randomUUID();
    this.players.set(id, { id, name, icon, skin: 'classica', isBot: true, connected: true, ready: true, cards: [], marked: [], joinedAt: Date.now() });
  }

  playerView(p) {
    const bot = p.isBot && !this.disguise;   // nella ricerca online nessuno è segnato come bot
    return { id: p.id, name: p.name, icon: p.icon, isBot: bot, connected: p.connected, ready: this.matchmaking || p.isBot || p.id === this.hostId || p.ready, isHost: !this.matchmaking && p.id === this.hostId, left: !!p.left };
  }
  info() {
    return { code: this.code, mode: this.mode, isPublic: this.isPublic, state: this.state, hostId: this.hostId,
      maxPlayers: this.maxPlayers, cardsPerPlayer: this.cardsPerPlayer, botCount: this.botCount, humanSlots: this.humanSlots,
      matchmaking: this.matchmaking, startAt: this.startAt, serverNow: Date.now(),
      players: [...this.players.values()].filter((p) => !p.left).map((p) => this.playerView(p)),
      drawIntervalMs: GAME.drawIntervalMs };
  }
  snapshot(userId) {
    const me = this.players.get(userId);
    return {
      room: this.info(), serverNow: Date.now(),
      drawn: this.drawn, last: this.drawn.at(-1) ?? null, nextDrawAt: this.nextDrawAt,
      prizes: this.prizes,
      me: me ? { cards: me.cards.map((rows, i) => ({ index: i, rows, marked: [...me.marked[i]] })), skin: me.skin } : null,
    };
  }
  broadcastPlayers() { this.emit('room:players', { players: this.info().players, hostId: this.hostId, startAt: this.startAt, serverNow: Date.now() }); }

  // ---------- lobby ----------
  addHuman(user) {
    const existing = this.players.get(user.id);
    if (existing && !existing.left) { this.reconnect(user); return; }
    if (this.state !== 'lobby') throw new GameError('started', 'La partita è già iniziata.');
    if (this.matchmaking ? this.players.size >= this.maxPlayers : this.humans.filter((p) => !p.left).length >= this.humanSlots) throw new GameError('full', 'La stanza è piena.');
    this.players.set(user.id, { id: user.id, name: user.name, icon: user.icon, skin: user.skin, isBot: false,
      connected: true, ready: false, cards: [], marked: [], joinedAt: Date.now(), graceTimer: null });
    this.cancel(this.emptyTimer); this.emptyTimer = null;
    this.broadcastPlayers();
  }

  reconnect(user) {
    const p = this.players.get(user.id);
    if (!p || p.left) return false;
    p.connected = true;
    this.cancel(p.graceTimer); p.graceTimer = null;
    this.cancel(this.emptyTimer); this.emptyTimer = null;
    if (this.state === 'lobby') { p.name = user.name; p.icon = user.icon; p.skin = user.skin; }
    this.broadcastPlayers();
    return true;
  }

  updateUser(user) {   // l'utente ha cambiato nome/icona/skin mentre è in lobby
    const p = this.players.get(user.id);
    if (!p || this.state !== 'lobby') return;
    p.name = user.name; p.icon = user.icon; p.skin = user.skin;
    this.broadcastPlayers();
  }

  disconnected(userId) {
    const p = this.players.get(userId);
    if (!p || p.isBot || p.left) return;
    p.connected = false;
    if (this.state === 'lobby') p.graceTimer = this.later(() => this.leave(userId, 'timeout'), GAME.lobbyDisconnectGraceMs);
    this.broadcastPlayers();
    this.#checkEmpty();
  }

  leave(userId, reason = 'left') {
    const p = this.players.get(userId);
    if (!p || p.isBot) return;
    this.cancel(p.graceTimer);
    if (this.state === 'lobby') this.players.delete(userId);
    else { p.left = true; p.connected = false; }
    if (this.hostId === userId) {
      const next = this.humans.filter((h) => !h.left).sort((a, b) => (b.connected - a.connected) || (a.joinedAt - b.joinedAt))[0];
      if (next) this.hostId = next.id;
    }
    this.emitTo(userId, 'room:left', { code: this.code, reason });
    this.broadcastPlayers();
    if (this.humans.filter((h) => !h.left).length === 0) return this.close('empty');
    this.#checkEmpty();
  }

  #checkEmpty() {
    if (this.connectedHumans.length > 0 || this.emptyTimer) return;
    this.emptyTimer = this.later(() => this.close('empty'), this.state === 'lobby' ? GAME.lobbyDisconnectGraceMs + 1000 : GAME.emptyRoomTtlMs);
  }

  setReady(userId, ready) {
    const p = this.players.get(userId);
    if (!p || this.state !== 'lobby') return;
    p.ready = !!ready;
    this.broadcastPlayers();
  }

  start(userId) {
    if (this.state !== 'lobby') throw new GameError('state', 'La partita è già iniziata.');
    if (userId !== this.hostId) throw new GameError('host', 'Solo il creatore della stanza può avviare la partita.');
    const humans = this.humans.filter((h) => !h.left);
    const notReady = humans.filter((h) => h.id !== this.hostId && (!h.ready || !h.connected));
    if (notReady.length) throw new GameError('not_ready', `In attesa di: ${notReady.map((h) => h.name).join(', ')}`);
    if (this.mode === 'bots') {
      const missing = this.maxPlayers - this.players.size;   // il computer riempie i posti rimasti
      if (missing > 0) for (const b of botIdentities(missing, new Set([...this.players.values()].map((p) => p.name)))) this.#addBot(b);
    }
    if (this.players.size < GAME.minPlayers) throw new GameError('min', `Servono almeno ${GAME.minPlayers} partecipanti.`);
    this.#begin();
  }

  #begin() {
    if (this.state !== 'lobby' || this.closed) return;

    for (const p of this.players.values()) {
      p.cards = dealCards(this.cardsPerPlayer);
      p.marked = p.cards.map(() => new Set());
    }
    this.drawOrder = shuffle(Array.from({ length: 90 }, (_, i) => i + 1));
    this.state = 'playing';
    this.startedAt = Date.now();
    this.nextDrawAt = Date.now() + GAME.startCountdownMs;
    for (const h of this.humans) DB.recordGamePlayed(h.id);
    for (const h of this.humans) this.emitTo(h.id, 'game:start', this.snapshot(h.id));
    this.later(() => this.#draw(), GAME.startCountdownMs);
  }

  // ---------- estrazione centrale ----------
  #draw() {
    if (this.state !== 'playing') return;
    if (this.drawn.length >= 90) return this.finish('exhausted');
    const number = this.drawOrder[this.drawn.length];
    this.drawn.push(number);
    const at = Date.now();
    this.nextDrawAt = this.drawn.length < 90 ? at + GAME.drawIntervalMs : null;
    this.emit('game:draw', { number, index: this.drawn.length, at, serverNow: at, nextDrawAt: this.nextDrawAt });
    // i bot partecipano davvero: segnano il numero sulle proprie cartelle
    for (const b of this.bots) b.cards.forEach((rows, ci) => {
      if (rows.some((r) => r.includes(number))) {
        const d = GAME.bots.markDelayMinMs + crypto.randomInt(0, GAME.bots.markDelayMaxMs - GAME.bots.markDelayMinMs + 1);
        this.later(() => this.#applyMark(b, ci, number), d);
      }
    });
    if (this.drawn.length < 90) this.later(() => this.#draw(), GAME.drawIntervalMs);
    else this.later(() => this.finish('exhausted'), GAME.drawIntervalMs);
  }

  mark(userId, cardIndex, number) {
    const p = this.players.get(userId);
    if (!p || p.isBot || p.left) throw new GameError('player', 'Non partecipi a questa partita.');
    if (this.state !== 'playing') throw new GameError('state', 'La partita non è in corso.');
    if (!Number.isInteger(cardIndex) || !p.cards[cardIndex]) throw new GameError('card', 'Cartella non valida.');
    if (!Number.isInteger(number) || number < 1 || number > 90) throw new GameError('number', 'Numero non valido.');
    if (!p.cards[cardIndex].some((r) => r.includes(number))) throw new GameError('not_on_card', 'Questo numero non è sulla tua cartella.');
    if (!this.drawn.includes(number)) throw new GameError('not_drawn', `Il ${number} non è ancora uscito!`);
    if (p.marked[cardIndex].has(number)) return { already: true };
    return this.#applyMark(p, cardIndex, number);
  }

  #applyMark(p, ci, number) {
    if (this.state !== 'playing') return {};
    p.marked[ci].add(number);
    if (!p.isBot) this.emitTo(p.id, 'game:marked', { cardIndex: ci, number });
    const won = this.#checkPrizes(p);
    return { ok: true, won };
  }

  #best(p) {   // migliore risultato del giocatore su tutte le sue cartelle
    let best = { row: 0, full: false, cardIndex: -1, rowIndex: -1 };
    p.cards.forEach((rows, ci) => {
      const m = p.marked[ci];
      rows.forEach((r, ri) => {
        const k = r.filter((n) => n && m.has(n)).length;
        if (k > best.row) best = { ...best, row: k, cardIndex: ci, rowIndex: ri };
      });
      if (m.size === 15) best = { ...best, full: true, fullCard: ci };
    });
    return best;
  }

  #checkPrizes(p) {
    const won = [];
    const best = this.#best(p);
    // i premi si assegnano in ordine: ambo, terno, quaterna, cinquina, tombola
    for (const prize of PRIZES) {
      if (this.prizes[prize]) continue;
      const ok = prize === 'tombola' ? best.full : best.row >= NEED[prize];
      if (!ok) break;
      const ci = prize === 'tombola' ? best.fullCard : best.cardIndex;
      const reward = p.isBot ? { coins: 0, gems: 0 } : { ...GAME.rewards[prize] };
      const shown = p.isBot && this.disguise ? { ...GAME.rewards[prize] } : reward;   // solo da mostrare
      this.prizes[prize] = { prize, winnerId: p.id, winnerName: p.name, icon: p.icon, isBot: p.isBot && !this.disguise,
        cardIndex: ci, rowIndex: prize === 'tombola' ? null : best.rowIndex, card: p.cards[ci], marked: [...p.marked[ci]],
        skin: p.skin, number: this.drawn.at(-1), drawIndex: this.drawn.length, reward: shown, at: Date.now() };
      if (!p.isBot) {
        DB.awardPrize(p.id, prize, reward.coins, reward.gems);   // ricompensa solo per vittoria
        const u = DB.getUser(p.id);
        if (u) this.emitTo(p.id, 'user:update', { user: u });
      }
      this.emit('game:prize', this.prizes[prize]);
      won.push(prize);
      if (prize === 'tombola') { this.later(() => this.finish('tombola'), 600); break; }
    }
    return won;
  }

  finish(reason) {
    if (this.state !== 'playing') return;
    this.state = 'finished';
    this.nextDrawAt = null;
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    this.emit('game:over', { reason, prizes: this.prizes, drawn: this.drawn });
    this.later(() => this.close('finished'), GAME.finishedRoomTtlMs);
  }

  close(reason) {
    if (this.closed) return;
    for (const h of this.humans) if (!h.left) this.emitTo(h.id, 'room:closed', { code: this.code, reason });
    this.closed = true;
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    this.onClosed?.(this, reason);
  }
}
