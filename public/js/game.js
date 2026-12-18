import { $, $$, h, esc, fmt, ballHTML, confetti } from './ui.js';
import { play } from './sound.js';
import { iconSVG } from './icons.js';
import { COIN, GEM, TILE } from './art.js';
import { serverNow } from './api.js';
import { Tomboliere } from './tomboliere.js';
import { SMORFIA } from '../shared/smorfia.js';
import { PRIZES, PRIZE_LABEL } from '../shared/catalog.js';

const MODE_LABEL = { online: 'Partita online', local: 'Stanza privata', bots: 'Contro i bot' };

// ======================= Cartella =======================
export function cartellaHTML({ rows, marked = [], index, skin = 'classica', demo = false, drawn = null }) {
  const m = new Set(marked), d = drawn ? new Set(drawn) : null;
  const tag = demo ? 'div' : 'button';
  return `<div class="cartella skin-${esc(skin)}" data-card="${index}">
    <div class="c-head"><span>Cartella ${index + 1}</span><span class="cnt">${m.size}/15</span></div>
    <div class="c-grid">${rows.map((r, ri) => r.map((n) => n
      ? `<${tag} class="cell num ${m.has(n) ? 'marked' : ''} ${d?.has(n) ? 'drawn' : ''}" data-n="${n}" data-r="${ri}" ${demo ? '' : `aria-label="Numero ${n}"`}>${n}</${tag}>`
      : '<div class="cell empty"></div>').join('')).join('')}</div></div>`;
}

// ======================= LOBBY =======================
export function lobbyScreen(el, ctx) {
  const { S, go, emit, on, toast, modal, walletHTML, backBtn, friendTag, bindFriend, inviteFriends } = ctx;
  if (!S.room) { go('modes'); return; }
  const MM = !!S.room.room.matchmaking;   // ricerca partita online
  el.innerHTML = `<div class="topbar">${backBtn(MM ? 'online' : 'modes')}<h1>${MM ? 'Ricerca partita' : 'Sala d\'attesa'}</h1>${walletHTML()}</div>
    <div class="content">
      ${MM ? `<div class="panel search-panel"><div class="search-ring"><i></i><i></i><i></i>${iconSVG(S.user.icon, { size: 56 })}</div>
        <h2 id="stitle" style="margin:10px 0 4px">Ricerca giocatori…</h2><div class="summary" id="sum" style="justify-content:center"></div></div>`
      : `<div class="panel"><div class="row" style="align-items:flex-start">`}${MM ? '' : `
        <div class="room-code"><small class="muted" style="font-weight:900">CODICE PARTITA</small><div class="code" id="code"></div>
          <div class="row"><button class="btn btn-secondary btn-small" id="copy">Copia</button><button class="btn btn-secondary btn-small" id="share">Condividi</button></div></div>
        <div style="flex:1;min-width:220px"><h2 id="mode" style="margin:0 0 6px"></h2><div class="summary" id="sum"></div><p class="muted" id="help" style="margin-bottom:0"></p></div></div></div>`}
      <div class="panel"><div class="row"><h2 style="margin:0">Partecipanti</h2><span class="pill" id="count"></span></div>
        <div class="players" id="players" style="margin-top:12px"></div></div>
      <div class="err" id="er"></div>
      <div id="act" style="display:flex;justify-content:center;gap:12px;flex-wrap:wrap;margin-top:6px"></div></div>`;
  let ready = false, cdTimer = 0;
  const leave = async () => {
    if (MM) { await emit('room:leave'); S.room = null; return go('online'); }
    const ok = await modal({ title: 'Lasciare la stanza?', body: '<p style="text-align:center">Uscirai dalla sala d\'attesa.</p>', actions: [{ label: 'Resta', value: false }, { label: 'Esci', kind: 'primary', value: true }] });
    if (!ok) return;
    await emit('room:leave'); S.room = null; go('modes');
  };
  $('[data-back]', el).onclick = leave;
  if (!MM) $('#copy', el).onclick = async () => { try { await navigator.clipboard.writeText(S.room.room.code); toast('Codice copiato!'); } catch { toast('Codice: ' + S.room.room.code); } };
  if (!MM) $('#share', el).onclick = async () => {
    const text = `Giochiamo a TOMBOLA! Apri il gioco, scegli "Inserisci codice partita" e scrivi: ${S.room.room.code}`;
    if (navigator.share) { try { await navigator.share({ title: 'TOMBOLA', text, url: location.origin }); } catch { /* annullato */ } }
    else { try { await navigator.clipboard.writeText(text + ' ' + location.origin); toast('Invito copiato negli appunti!'); } catch { toast(text); } }
  };

  const renderSearch = () => {
    const R = S.room.room, me = S.user.id;
    const ordered = [...R.players.filter((p) => p.id === me), ...R.players.filter((p) => p.id !== me)];
    $('#sum', el).innerHTML = `<span class="pill">👥 ${R.players.length}/${R.maxPlayers} giocatori</span><span class="pill">🎟️ ${R.cardsPerPlayer} cartell${R.cardsPerPlayer > 1 ? 'e' : 'a'} a testa</span>`;
    $('#count', el).textContent = `${R.players.length}/${R.maxPlayers}`;
    const free = Math.max(0, R.maxPlayers - R.players.length);
    $('#players', el).innerHTML = ordered.map((p) => `<div class="player ready ${p.connected ? '' : 'off'}">${iconSVG(p.icon, { size: 44 })}
        <div style="min-width:0"><div class="nm">${esc(p.name)}${p.id === me ? ' (tu)' : ''}</div><div class="row" style="gap:4px">${friendTag(p)}</div></div></div>`).join('')
      + Array.from({ length: Math.min(free, 8) }, () => '<div class="player empty searching">In cerca…</div>').join('');
    bindFriend($('#players', el), render);
    tickStart();
    const act = $('#act', el);
    if (!act.dataset.mm) {
      act.dataset.mm = '1';
      act.innerHTML = `<button class="btn btn-secondary" id="inv">Invita amici</button><button class="btn btn-secondary" id="cancel">Annulla ricerca</button>`;
      $('#cancel', el).onclick = leave;
      $('#inv', el).onclick = () => inviteFriends();
    }
    $('#inv', el).hidden = !!R.startAt || free === 0;
  };
  const tickStart = () => {
    const R = S.room?.room; if (!R) return;
    clearTimeout(cdTimer);
    if (!R.startAt) { $('#stitle', el).textContent = 'Ricerca giocatori…'; return; }
    const left = Math.max(0, Math.ceil((R.startAt - serverNow()) / 1000));
    $('#stitle', el).textContent = left > 0 ? `Partita trovata! Si parte tra ${left}…` : 'Si parte!';
    el.querySelector('.search-panel')?.classList.add('found');
    if (left > 0) cdTimer = setTimeout(tickStart, 250);
  };
  const render = () => {
    if (MM) return renderSearch();
    const R = S.room.room, me = S.user.id, isHost = R.hostId === me;
    const humans = R.players.filter((p) => !p.isBot), bots = R.players.filter((p) => p.isBot);
    $('#code', el).textContent = R.code;
    $('#mode', el).textContent = MODE_LABEL[R.mode];
    $('#sum', el).innerHTML = `<span class="pill">👥 ${R.maxPlayers} partecipanti</span><span class="pill">🎟️ ${R.cardsPerPlayer} cartell${R.cardsPerPlayer > 1 ? 'e' : 'a'} a testa</span>${R.mode === 'bots' ? `<span class="pill">🤖 ${R.botCount} bot</span>` : ''}`;
    $('#help', el).textContent = R.mode === 'bots'
      ? (R.humanSlots > 1 ? `Posti per amici: ${R.humanSlots - 1}. Condividi il codice! All'avvio il computer riempie con i bot i posti rimasti liberi.` : 'Tutti gli altri posti sono occupati dai bot. Avvia quando vuoi!')
      : R.mode === 'online' ? 'La stanza è visibile nella lista delle partite online. Puoi anche condividere il codice.'
      : 'Comunica il codice ai tuoi amici: dovranno scegliere "Inserisci codice partita".';
    $('#count', el).textContent = `${R.players.length}/${R.maxPlayers}`;
    const free = Math.max(0, (R.mode === 'bots' ? R.humanSlots : R.maxPlayers) - humans.length);
    const shownEmpty = Math.min(free, 8);
    $('#players', el).innerHTML = [...humans, ...bots].map((p) => `<div class="player ${p.ready ? 'ready' : ''} ${p.connected ? '' : 'off'}">${iconSVG(p.icon, { size: 44 })}
        <div style="min-width:0"><div class="nm">${esc(p.name)}${p.id === me ? ' (tu)' : ''}</div>
        <div class="row" style="gap:4px">${p.isHost ? '<span class="tag host">CREATORE</span>' : ''}${p.isBot ? '<span class="tag bot">BOT</span>' : ''}${!p.isBot && !p.isHost ? (p.ready ? '<span class="tag ok">PRONTO</span>' : '<span class="tag">IN ATTESA</span>') : ''}${p.connected ? '' : '<span class="tag">DISCONNESSO</span>'}${friendTag(p)}</div></div></div>`).join('')
      + Array.from({ length: shownEmpty }, () => '<div class="player empty">Posto libero</div>').join('')
      + (free > shownEmpty ? `<div class="player empty">+${free - shownEmpty} posti liberi</div>` : '');
    bindFriend($('#players', el), render);
    const act = $('#act', el);
    const inv = R.mode !== 'bots' || R.humanSlots > 1 ? '<button class="btn btn-secondary" id="inv">Invita amici</button>' : '';
    if (isHost) {
      const waiting = humans.filter((p) => !p.isHost && (!p.ready || !p.connected));
      const total = R.mode === 'bots' ? R.maxPlayers : R.players.length;
      const can = waiting.length === 0 && total >= 2;
      act.innerHTML = `<button class="btn btn-primary" id="start" style="font-size:26px;padding:18px 40px" ${can ? '' : 'disabled'}>AVVIA LA PARTITA</button>${inv}`;
      $('#er', el).textContent = !can ? (total < 2 ? 'Servono almeno 2 partecipanti: aspetta che entri qualcuno.' : `In attesa che siano pronti: ${waiting.map((p) => p.name).join(', ')}`) : '';
      $('#start', el).onclick = async () => {
        $('#start', el).disabled = true;
        const r = await emit('room:start');
        if (!r.ok) { $('#er', el).textContent = r.message; $('#start', el).disabled = false; play('error'); }
      };
    } else {
      ready = !!humans.find((p) => p.id === me)?.ready;
      act.innerHTML = `<button class="btn ${ready ? 'btn-secondary' : 'btn-gold'}" id="ready" style="font-size:24px;padding:16px 36px">${ready ? 'Non sono più pronto' : 'SONO PRONTO!'}</button>${inv}`;
      $('#er', el).innerHTML = '<span style="color:var(--crema)">Il creatore della stanza avvierà la partita quando tutti saranno pronti.</span>';
      $('#ready', el).onclick = async () => { await emit('room:ready', { ready: !ready }); };
    }
    if ($('#inv', el)) $('#inv', el).onclick = () => inviteFriends();
  };
  const offs = [
    on('room:players', ({ players, hostId, startAt }) => {
      const before = S.room.room.players.length;
      S.room.room.players = players; S.room.room.hostId = hostId; S.room.room.startAt = startAt ?? null;
      if (players.length > before) play('tick');
      render();
    }),
    on('game:start', (st) => { S.room = st; play('start'); go('game'); }),
    on('room:left', ({ reason }) => { S.room = null; if (reason === 'timeout') toast('Sei stato rimosso dalla stanza per inattività.', 'error'); go('modes'); }),
  ];
  ctx.refresh = (st) => { S.room = st; render(); };
  ctx.onFriends = render;
  render();
  return () => { offs.forEach((f) => f()); ctx.refresh = null; ctx.onFriends = null; clearTimeout(cdTimer); };
}

// ======================= PARTITA =======================
export function gameScreen(el, ctx) {
  const { S, go, emit, on, toast, modal, backBtn } = ctx;
  if (!S.room) { go('menu'); return; }
  el.classList.add('game'); document.body.classList.add('in-game');
  el.innerHTML = `
    <div class="game-layout">
      <div class="game-side">
        <div class="hud">${backBtn('menu')}<span class="pill" id="code"></span><span class="pill" id="players"></span><div class="spacer"></div><button class="btn btn-secondary btn-small" id="plist">Giocatori</button></div>
        <div class="stage" id="stage"><canvas id="tomb" aria-label="Tomboliere"></canvas>
          <div class="countdown"><svg viewBox="0 0 54 54" width="54" height="54"><circle cx="27" cy="27" r="23" fill="rgba(0,0,0,.45)" stroke="rgba(255,255,255,.15)" stroke-width="5"/>
            <circle id="ring" cx="27" cy="27" r="23" fill="none" stroke="#f4c542" stroke-width="5" stroke-linecap="round" stroke-dasharray="144.5" stroke-dashoffset="0"/></svg><b id="cd">7</b></div>
          <span class="pill drawn-count" id="dc"></span>
          <div class="last-slot" id="last"><small>Ultimo numero</small><div id="lastBall" style="min-height:74px;display:grid;place-items:center"><span class="muted" style="font-weight:800">—</span></div><div class="smorfia" id="lastSm"></div></div>
        </div>
        <div class="prizes-wrap"><div class="prizes" id="prizes"></div></div>
      </div>
      <div class="play-area">
        <div class="game-main"><div class="cards" id="cards"></div></div>
        <div class="board-wrap"><h3>Numeri usciti</h3><div class="board" id="board">${Array.from({ length: 90 }, (_, i) => `<div data-b="${i + 1}">${i + 1}</div>`).join('')}</div><div class="board-legend"><span><i style="background:#c8102e"></i>Uscito</span><span><i style="background:#f4c542"></i>Ultimo</span></div></div>
      </div>
    </div>`;

  const tomb = new Tomboliere($('#tomb', el));
  const R = () => S.room;
  let animToken = 0, overShown = false, rafId = 0, lastSec = null;
  const drawnSet = () => new Set(R().drawn);

  const renderHud = () => {
    if (!R()) return;
    const room = R().room;
    $('#code', el).textContent = room.code; $('#code', el).title = MODE_LABEL[room.mode];
    $('#players', el).textContent = `👥 ${room.players.length}`;
    $('#dc', el).innerHTML = `Estratti <b>${R().drawn.length}</b> · Nel tomboliere <b>${90 - R().drawn.length}</b>`;
  };
  const renderBoard = (hideLast = false) => {
    if (!R()) return;
    const d = drawnSet(), last = R().last;
    $$('#board div', el).forEach((c) => {
      const n = +c.dataset.b;
      const show = d.has(n) && !(hideLast && n === last);
      c.classList.toggle('out', show); c.classList.toggle('last', show && n === last);
    });
  };
  const setLastBall = (n, animate = false) => {
    $('#lastBall', el).innerHTML = n ? ballHTML(n) : '<span class="muted" style="font-weight:800">—</span>';
    $('#lastSm', el).textContent = n ? SMORFIA[n] : '';
    if (n && animate) $('#lastBall .ball', el).animate([{ transform: 'scale(1.4)' }, { transform: 'scale(1)' }], { duration: 350, easing: 'cubic-bezier(.2,.9,.3,1.4)' });
  };
  const renderPrizes = () => {
    const P = R().prizes, next = PRIZES.find((p) => !P[p]), rw = S.config.game.rewards;
    $('#prizes', el).innerHTML = PRIZES.map((p) => {
      const w = P[p];
      return `<div class="prize ${w ? 'won' : ''} ${w && w.winnerId === S.user.id ? 'mine' : ''} ${p === next && R().room.state === 'playing' ? 'next' : ''}" title="${PRIZE_LABEL[p]}">
        <b>${PRIZE_LABEL[p]}</b><small>${w ? esc(w.winnerName) : `${rw[p].coins}${COIN}${rw[p].gems ? ` ${rw[p].gems}${GEM}` : ''}`}</small></div>`;
    }).join('');
  };
  const renderCards = () => {
    const me = R().me;
    if (!me) { $('#cards', el).innerHTML = '<div class="empty-state">Stai guardando la partita.</div>'; return; }
    $('.play-area', el).classList.toggle('one-card', me.cards.length === 1);   // una sola cartella: tabellone orizzontale sotto
    $('#cards', el).innerHTML = me.cards.map((c) => cartellaHTML({ rows: c.rows, marked: c.marked, index: c.index, skin: S.user.skin, drawn: R().drawn })).join('');
    highlightMyWins();
  };
  const highlightMyWins = () => {
    for (const p of PRIZES) {
      const w = R().prizes[p];
      if (!w || w.winnerId !== S.user.id || w.rowIndex == null) continue;
      $$(`.cartella[data-card="${w.cardIndex}"] .cell.num[data-r="${w.rowIndex}"]`, el).forEach((c) => c.classList.add('rowwin'));
    }
  };
  const updateCount = (ci) => {
    const card = $(`.cartella[data-card="${ci}"]`, el);
    if (card) $('.cnt', card).textContent = `${$$('.cell.marked', card).length}/15`;
  };
  const refreshAll = () => {
    renderHud(); renderBoard(); renderPrizes(); renderCards(); setLastBall(R().last);
    tomb.setAvailable(Array.from({ length: 90 }, (_, i) => i + 1).filter((n) => !drawnSet().has(n)));
  };

  // ---- segnatura dei numeri (validata anche dal server) ----
  $('#cards', el).addEventListener('click', async (e) => {
    const cell = e.target.closest('.cell.num');
    if (!cell || !R() || R().room.state !== 'playing') return;
    const n = +cell.dataset.n, ci = +cell.closest('.cartella').dataset.card;
    if (cell.classList.contains('marked')) return;
    if (!drawnSet().has(n)) {
      cell.classList.remove('wrong'); void cell.offsetWidth; cell.classList.add('wrong'); play('error');
      toast(`Il ${n} non è ancora uscito!`, 'error', 1500);
      return;
    }
    cell.classList.add('marked', 'stamp'); play('mark'); updateCount(ci);
    const r = await emit('game:mark', { cardIndex: ci, number: n });
    if (!r.ok) { cell.classList.remove('marked', 'stamp'); updateCount(ci); toast(r.message, 'error'); return; }
    const card = R().me.cards[ci]; if (!card.marked.includes(n)) card.marked.push(n);
  });

  // ---- estrazione: tomboliere → pallina in primo piano → angolo ----
  async function showDraw(n) {
    const token = ++animToken;
    renderHud();
    const reduced = document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) { tomb.setAvailable(tomb.available.filter((x) => x !== n)); renderBoard(); setLastBall(n); return; }
    renderBoard(true);
    play('spin');
    const mouth = await tomb.extract(n);
    if (token !== animToken) return;
    play('pop');
    const big = Math.min(window.innerWidth * 0.52, window.innerHeight * 0.42, 320);
    const fly = h(`<div class="flying-ball">${ballHTML(n)}</div>`);
    const ball = $('.ball', fly);
    Object.assign(ball.style, { width: big + 'px', height: big + 'px', fontSize: big * 0.4 + 'px' });
    document.body.append(fly);
    const cx = window.innerWidth / 2 - big / 2, cy = window.innerHeight / 2 - big / 2;
    const s0 = mouth.size / big;
    const tf = (x, y, s, r) => `translate(${x}px, ${y}px) scale(${s}) rotate(${r}deg)`;
    play('whoosh');
    const dim = h('<div class="dim"></div>'); document.body.append(dim);
    await fly.animate([
      { transform: tf(mouth.x - big / 2, mouth.y - big / 2, s0, -260) },
      { transform: tf((mouth.x - big / 2 + cx) / 2, Math.min(mouth.y, cy) - 60 - big / 2 + big / 2, 0.55, -90), offset: 0.5 },
      { transform: tf(cx, cy, 1, 0) },
    ], { duration: 1000, easing: 'cubic-bezier(.25,.8,.25,1.05)', fill: 'forwards' }).finished.catch(() => {});
    if (token !== animToken) { fly.remove(); dim.remove(); return; }
    play('arrive');
    renderBoard();
    const cap = h(`<div class="big-ball-caption"><b>È uscito il ${n}!</b><span>${esc(SMORFIA[n])}</span></div>`);
    document.body.append(cap);
    await new Promise((r) => setTimeout(r, 1050));
    cap.remove(); dim.classList.add('out'); setTimeout(() => dim.remove(), 400);
    if (token !== animToken) { fly.remove(); return; }
    const slot = $('#lastBall', el).getBoundingClientRect();
    const ss = 74 / big;
    await fly.animate([{ transform: tf(cx, cy, 1, 0) },
      { transform: tf(slot.left + slot.width / 2 - big / 2, slot.top + slot.height / 2 - big / 2, ss, 360) }],
    { duration: 550, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' }).finished.catch(() => {});
    fly.remove();
    if (token === animToken) setLastBall(n, true);
  }

  // ---- conto alla rovescia fino alla prossima estrazione ----
  const tickCountdown = () => {
    const st = R(), ring = $('#ring', el), cd = $('#cd', el);
    if (st?.nextDrawAt && st.room.state === 'playing') {
      const left = Math.max(0, st.nextDrawAt - serverNow());
      const total = st.drawn.length ? st.room.drawIntervalMs : Math.max(left, 1);
      ring.setAttribute('stroke-dashoffset', String(144.5 * (1 - left / total)));
      const sec = Math.ceil(left / 1000);
      cd.textContent = sec;
      if (!st.drawn.length && sec !== lastSec && sec > 0) play('tick');
      lastSec = sec;
    } else { cd.textContent = '—'; ring.setAttribute('stroke-dashoffset', '144.5'); }
    rafId = requestAnimationFrame(tickCountdown);
  };

  // ---- premi e fine partita ----
  function onPrize(w) {
    R().prizes[w.prize] = w;
    renderPrizes();
    const mine = w.winnerId === S.user.id;
    const b = h(`<div class="prize-banner"><div class="t">${PRIZE_LABEL[w.prize].toUpperCase()}!</div>
      <div class="w">${iconSVG(w.icon, { size: 40 })}${esc(w.winnerName)}${mine ? ' (tu!)' : ''}</div>
      ${mine && (w.reward.coins || w.reward.gems) ? `<div class="rw">+${w.reward.coins} monete${w.reward.gems ? ` · +${w.reward.gems} gemme` : ''}</div>` : ''}</div>`);
    document.body.append(b); setTimeout(() => b.remove(), 3100);
    play(w.prize === 'tombola' ? 'tombola' : 'prize');
    if (mine) {
      confetti(w.prize === 'tombola' ? 160 : 70);
      const card = $(`.cartella[data-card="${w.cardIndex}"]`, el);
      card?.classList.add('win'); highlightMyWins();
      setTimeout(() => play('coin'), 900);
    } else if (w.prize === 'tombola') confetti(60, ['#f4c542', '#fff8e7']);
  }
  function showResults(over) {
    if (overShown) return; overShown = true;
    const rows = PRIZES.map((p) => {
      const w = over.prizes[p];
      return `<tr><td>${PRIZE_LABEL[p]}</td><td>${w ? `<span class="row" style="gap:8px">${iconSVG(w.icon, { size: 30 })}${esc(w.winnerName)}${w.winnerId === S.user.id ? ' <b style="color:#f4c542">(tu)</b>' : ''}</span>` : '<span class="muted">non assegnato</span>'}</td>
        <td style="text-align:right">${w && !w.isBot ? `+${w.reward.coins} ${w.reward.gems ? `/ +${w.reward.gems}` : ''}` : ''}</td></tr>`;
    }).join('');
    const myWins = PRIZES.filter((p) => over.prizes[p]?.winnerId === S.user.id);
    const coins = myWins.reduce((s, p) => s + over.prizes[p].reward.coins, 0), gems = myWins.reduce((s, p) => s + over.prizes[p].reward.gems, 0);
    const tomb = over.prizes.tombola;
    const body = `<p style="text-align:center;font-weight:800">${over.reason === 'tombola' ? `Numeri estratti: ${over.drawn.length}` : 'Sono usciti tutti i 90 numeri.'}</p>
      ${tomb ? `<div style="max-width:460px;margin:0 auto 12px">${cartellaHTML({ rows: tomb.card, marked: tomb.marked, index: tomb.cardIndex, skin: tomb.skin || 'classica', demo: true })}<p style="text-align:center" class="muted">La cartella vincente di ${esc(tomb.winnerName)}</p></div>` : ''}
      <table class="results-table">${rows}</table>
      <p style="text-align:center;font-weight:900;font-size:18px;margin-top:14px">${myWins.length ? `Hai vinto: ${myWins.map((p) => PRIZE_LABEL[p]).join(', ')} · +${coins} ${COIN.replace('class="cur"', 'width="20" height="20" style="vertical-align:-4px"')} +${gems} ${GEM.replace('class="cur"', 'width="20" height="20" style="vertical-align:-4px"')}` : 'Questa volta niente premi… la fortuna gira come il tomboliere!'}</p>`;
    modal({ title: over.reason === 'tombola' ? `TOMBOLA di ${esc(tomb?.winnerName)}!` : 'Partita terminata', body, className: 'wide', dismissable: false,
      actions: [{ label: 'Menu principale', value: 'menu' }, { label: 'Gioca ancora', kind: 'primary', value: 'again' }] })
      .then(async (v) => { await emit('room:leave'); S.room = null; go(v === 'again' ? 'modes' : 'menu'); });
  }

  const offs = [
    on('game:draw', ({ number, nextDrawAt }) => {
      if (!R()) return;
      if (!R().drawn.includes(number)) R().drawn.push(number);
      R().last = number; R().nextDrawAt = nextDrawAt;
      showDraw(number);
    }),
    on('game:marked', ({ cardIndex, number }) => {
      const c = $(`.cartella[data-card="${cardIndex}"] .cell.num[data-n="${number}"]`, el);
      if (c && !c.classList.contains('marked')) { c.classList.add('marked'); updateCount(cardIndex); }
      const card = R()?.me?.cards[cardIndex]; if (card && !card.marked.includes(number)) card.marked.push(number);
    }),
    on('game:prize', onPrize),
    on('game:over', (over) => { if (!R()) return; R().room.state = 'finished'; R().prizes = over.prizes; renderPrizes(); setTimeout(() => { if (S.screen === 'game' && R()) showResults(over); }, over.reason === 'tombola' ? 3200 : 500); }),
    on('room:players', ({ players }) => { if (R()) { R().room.players = players; renderHud(); } }),
    on('room:left', () => { if (overShown) return; S.room = null; go('menu'); }),
  ];
  ctx.refresh = (st) => { S.room = st; animToken++; refreshAll(); if (st.room.state === 'finished') showResults({ reason: st.prizes.tombola ? 'tombola' : 'exhausted', prizes: st.prizes, drawn: st.drawn }); };

  $('[data-back]', el).onclick = async () => {
    if (R()?.room.state !== 'playing') { await emit('room:leave'); S.room = null; return go('menu'); }
    const ok = await modal({ title: 'Abbandonare la partita?', body: '<p style="text-align:center">Se esci adesso non potrai più vincere premi in questa partita.</p>', actions: [{ label: 'Continua a giocare', value: false }, { label: 'Abbandona', kind: 'primary', value: true }] });
    if (ok) { await emit('room:leave'); S.room = null; go('menu'); }
  };
  $('#plist', el).onclick = () => {
    const ps = R().room.players;
    const body = h('<div class="players" style="max-height:60vh"></div>');
    const fill = () => {
      body.innerHTML = ps.map((p) => `<div class="player ${p.connected ? '' : 'off'}">${iconSVG(p.icon, { size: 40 })}<div style="min-width:0"><div class="nm">${esc(p.name)}${p.id === S.user.id ? ' (tu)' : ''}</div>
      <div class="row" style="gap:4px">${p.isBot ? '<span class="tag bot">BOT</span>' : ''}${p.connected ? '' : '<span class="tag">DISCONNESSO</span>'}${ctx.friendTag(p)}</div></div></div>`).join('');
      ctx.bindFriend(body, fill);
    };
    fill();
    modal({ title: `Giocatori (${ps.length})`, body });
  };

  refreshAll();
  if (R().room.state === 'finished') ctx.refresh(R());
  tickCountdown();
  return () => { document.body.classList.remove('in-game'); offs.forEach((f) => f()); ctx.refresh = null; tomb.destroy(); cancelAnimationFrame(rafId); animToken++; $$('.flying-ball, .dim, .big-ball-caption, .prize-banner').forEach((x) => x.remove()); };
}
