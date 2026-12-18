import { GAME } from './config.js';
import { Room, GameError, newCode, matchmakingSize } from './game.js';
import * as DB from './db.js';

const clampInt = (v, lo, hi) => { const n = Math.floor(Number(v)); if (!Number.isFinite(n) || n < lo || n > hi) return null; return n; };

export function attachRooms(io) {
  const rooms = new Map();        // code -> Room
  const userRoom = new Map();     // userId -> code
  const sockets = new Map();      // userId -> Set<socket.id>

  const emitter = (room) => (target, ev, data) => {
    if (target.room) io.to('room:' + room.code).emit(ev, data);
    else if (target.user) io.to('user:' + target.user).emit(ev, data);
  };

  function bindSocketsToRoom(userId, code, join) {
    for (const sid of sockets.get(userId) || []) {
      const s = io.sockets.sockets.get(sid);
      if (s) join ? s.join('room:' + code) : s.leave('room:' + code);
    }
  }

  function createRoom(user, { mode, maxPlayers, cardsPerPlayer, botCount, matchmaking = false }) {
    if (!['online', 'local', 'bots'].includes(mode)) throw new GameError('mode', 'Modalità non valida.');
    const max = clampInt(maxPlayers, GAME.minPlayers, GAME.maxPlayers);
    if (max === null) throw new GameError('players', `I partecipanti devono essere da ${GAME.minPlayers} a ${GAME.maxPlayers}.`);
    const cards = clampInt(cardsPerPlayer, GAME.minCardsPerPlayer, GAME.maxCardsPerPlayer);
    if (cards === null) throw new GameError('cards', `Le cartelle per giocatore devono essere da ${GAME.minCardsPerPlayer} a ${GAME.maxCardsPerPlayer}.`);
    let bots = 0;
    if (mode === 'bots') {
      bots = clampInt(botCount, 1, max - 1);
      if (bots === null) throw new GameError('bots', 'Scegli da 1 a ' + (max - 1) + ' posti per i bot.');
    }
    leaveCurrent(user.id);
    let code; do code = newCode(); while (rooms.has(code));
    const room = new Room({ code, mode, host: user, maxPlayers: max, cardsPerPlayer: cards, botCount: bots, matchmaking,
      emit: (t, e, d) => emitter(room)(t, e, d),
      onClosed: (r) => {
        rooms.delete(r.code);
        for (const h of r.humans) if (userRoom.get(h.id) === r.code) { userRoom.delete(h.id); bindSocketsToRoom(h.id, r.code, false); }
      } });
    rooms.set(code, room);
    joinRoom(user, code);
    return room;
  }

  function joinRoom(user, rawCode) {
    const code = String(rawCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 6) throw new GameError('code', 'Il codice partita è formato da 6 caratteri.');
    const room = rooms.get(code);
    if (!room || room.closed) throw new GameError('not_found', 'Nessuna stanza con questo codice. Controlla e riprova.');
    if (room.state === 'finished') throw new GameError('finished', 'Questa partita è già terminata.');
    if (userRoom.get(user.id) !== code) leaveCurrent(user.id);
    room.addHuman(user);
    userRoom.set(user.id, code);
    bindSocketsToRoom(user.id, code, true);
    return room;
  }

  function leaveCurrent(userId) {
    const code = userRoom.get(userId);
    if (!code) return;
    userRoom.delete(userId);
    bindSocketsToRoom(userId, code, false);
    rooms.get(code)?.leave(userId);
  }

  // "Cerca partita": entra in una ricerca già aperta con le stesse cartelle (così chi cerca nello
  // stesso momento gioca insieme), altrimenti ne apre una nuova; i posti vuoti si riempiono da soli.
  function searchOnline(user, { cards }) {
    const n = clampInt(cards, GAME.minCardsPerPlayer, GAME.maxCardsPerPlayer);
    if (n === null) throw new GameError('cards', `Le cartelle per giocatore devono essere da ${GAME.minCardsPerPlayer} a ${GAME.maxCardsPerPlayer}.`);
    const open = [...rooms.values()].find((r) => r.matchmaking && r.state === 'lobby' && !r.closed && !r.startAt
      && r.cardsPerPlayer === n && r.players.size < r.maxPlayers - 1 && !r.players.has(user.id));
    if (open) return joinRoom(user, open.code);
    const target = Math.max(GAME.minPlayers, Math.min(GAME.maxPlayers, matchmakingSize()));
    return createRoom(user, { mode: 'online', maxPlayers: target, cardsPerPlayer: n, matchmaking: true });
  }

  const publicRooms = () => [...rooms.values()]
    .filter((r) => r.isPublic && r.state === 'lobby' && !r.closed && r.humans.length < r.humanSlots)
    .sort((a, b) => b.humans.length - a.humans.length)
    .slice(0, 30)
    .map((r) => ({ code: r.code, host: r.players.get(r.hostId)?.name, hostIcon: r.players.get(r.hostId)?.icon,
      players: r.humans.length, maxPlayers: r.maxPlayers, cardsPerPlayer: r.cardsPerPlayer }));

  io.use((socket, next) => {
    const user = DB.userFromToken(socket.handshake.auth?.token);
    if (!user) return next(new Error('unauthorized'));
    socket.data.userId = user.id;
    next();
  });

  io.on('connection', (socket) => {
    const userId = socket.data.userId;
    socket.join('user:' + userId);
    if (!sockets.has(userId)) sockets.set(userId, new Set());
    sockets.get(userId).add(socket.id);

    const me = () => DB.getUser(userId);
    const handle = (fn) => async (payload, ack) => {
      if (typeof payload === 'function') { ack = payload; payload = {}; }
      try { const r = await fn(payload || {}); ack?.({ ok: true, ...r }); }
      catch (e) {
        if (e instanceof GameError) ack?.({ ok: false, error: e.code, message: e.message });
        else { console.error(e); ack?.({ ok: false, error: 'server', message: 'Errore del server.' }); }
      }
    };

    // Riconnessione automatica: se l'utente era in una stanza, riceve subito lo stato completo.
    const code = userRoom.get(userId);
    const room = code && rooms.get(code);
    if (room) {
      socket.join('room:' + code);
      room.reconnect(me());
      socket.emit('room:state', room.snapshot(userId));
    } else socket.emit('room:none');

    socket.on('room:create', handle((p) => { const r = createRoom(me(), p); return { state: r.snapshot(userId) }; }));
    socket.on('room:join', handle((p) => { const r = joinRoom(me(), p.code); return { state: r.snapshot(userId) }; }));
    socket.on('room:leave', handle(() => { leaveCurrent(userId); return {}; }));
    socket.on('room:ready', handle((p) => { rooms.get(userRoom.get(userId))?.setReady(userId, p.ready); return {}; }));
    socket.on('room:start', handle(() => {
      const r = rooms.get(userRoom.get(userId));
      if (!r) throw new GameError('not_found', 'Stanza non più disponibile.');
      r.start(userId); return {};
    }));
    socket.on('room:sync', handle(() => {
      const r = rooms.get(userRoom.get(userId));
      return { state: r ? r.snapshot(userId) : null };
    }));
    socket.on('online:list', handle(() => ({ rooms: publicRooms() })));
    socket.on('online:search', handle((p) => { const r = searchOnline(me(), p); return { state: r.snapshot(userId) }; }));
    socket.on('friends:invite', handle((p) => {
      const friendId = String(p.friendId || '');
      if (!DB.areFriends(userId, friendId)) throw new GameError('friend', 'Puoi invitare solo i tuoi amici.');
      const r = rooms.get(userRoom.get(userId));
      if (!r || r.state !== 'lobby') throw new GameError('state', 'Puoi invitare solo mentre aspetti in una stanza.');
      if (!sockets.has(friendId)) throw new GameError('offline', 'Il tuo amico non è collegato in questo momento.');
      const u = me();
      io.to('user:' + friendId).emit('friends:invited', { fromId: userId, fromName: u.name, fromIcon: u.icon, code: r.code });
      return {};
    }));
    socket.on('game:mark', handle((p) => {
      const r = rooms.get(userRoom.get(userId));
      if (!r) throw new GameError('not_found', 'Stanza non più disponibile.');
      return r.mark(userId, p.cardIndex, p.number);
    }));
    socket.on('time:ping', (t, ack) => ack?.({ t, serverNow: Date.now() }));

    socket.on('disconnect', () => {
      const set = sockets.get(userId);
      set?.delete(socket.id);
      if (set && set.size === 0) {
        sockets.delete(userId);
        rooms.get(userRoom.get(userId))?.disconnected(userId);
      }
    });
  });

  return {
    rooms, userRoom,
    isOnline: (id) => sockets.has(id),
    notify: (id, ev, data) => io.to('user:' + id).emit(ev, data),
    userChanged(user) { rooms.get(userRoom.get(user.id))?.updateUser(user); },
  };
}
