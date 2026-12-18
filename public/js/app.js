import { api, getToken, setToken, connect, disconnect, emit, on, saveBackup, hasBackup, parkBackup, mergeParked, restoreAccount } from './api.js';
import { $, $$, h, esc, fmt, toast, modal, ballHTML, confetti } from './ui.js';
import { play, configureSound, unlockAudio, setMusicWanted } from './sound.js';
import { iconSVG } from './icons.js';
import { COIN, GEM, TILE, MODE_ART } from './art.js';
import { ICONS, SKINS, RARITY, SKIN_PRICE_GEMS, iconPrice, PRIZE_LABEL } from '../shared/catalog.js';
import { lobbyScreen, gameScreen, cartellaHTML } from './game.js';
import { setupInstall, installGame, canOfferInstall, isStandalone, onInstallChange } from './install.js';

// ======================= Stato globale e navigazione =======================
export const S = { user: null, config: null, room: null, screen: null, cleanup: null };
const screens = {};
export function go(name, params = {}) {
  const app = $('#app');
  const old = app.querySelector('.screen:not(.leave)');
  try { S.cleanup?.(); } catch (e) { console.error(e); }
  S.cleanup = null;
  if (old) { old.classList.add('leave'); setTimeout(() => old.remove(), 300); }
  const el = h(`<section class="screen enter scr-${name}"></section>`);
  app.append(el);
  S.screen = name;
  document.body.dataset.screen = name;
  setMusicWanted(name !== 'game');
  S.cleanup = screens[name](el, params) || null;
  el.scrollTop = 0;
}

const walletVal = (k, u = S.user) => (u?.admin ? '∞' : fmt(u?.[k]));
export function walletHTML() {
  return `<div class="wallet ${S.user?.admin ? 'admin' : ''}"><span class="pill" data-w="coins" title="Monete">${COIN}<b>${walletVal('coins')}</b></span>
    <span class="pill" data-w="gems" title="Gemme">${GEM}<b>${walletVal('gems')}</b></span></div>`;
}
export function setUser(u) {
  const prev = S.user;
  S.user = u;
  saveBackup(u);
  configureSound(u.settings || {});
  for (const k of ['coins', 'gems']) $$(`.pill[data-w="${k}"]`).forEach((p) => {
    $('b', p).textContent = walletVal(k, u);
    p.parentElement.classList.toggle('admin', !!u.admin);
    if (prev && prev[k] !== u[k]) { p.classList.remove('bump'); void p.offsetWidth; p.classList.add('bump'); }
  });
}
const INSTALL_ICON = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M12 7v7M9 11l3 3 3-3"/></svg>';
const FRIENDS_ICON = '<svg viewBox="0 0 48 48"><circle cx="17" cy="17" r="8" fill="#fff3d6"/><path d="M3 41 q14 -22 28 0Z" fill="#fff3d6"/><circle cx="33" cy="15" r="7" fill="#f4c542"/><path d="M24 38 q9 -19 22 0Z" fill="#f4c542"/></svg>';
const backBtn = (to = 'menu') => `<button class="btn btn-secondary btn-icon" data-back="${to}" aria-label="Indietro">${TILE.back}</button>`;
function bindBack(el) { $$('[data-back]', el).forEach((b) => (b.onclick = () => go(b.dataset.back))); }

// ======================= Sfondo animato =======================
function decorate() {
  const bg = $('#bg');
  for (let i = 0; i < 14; i++) {
    const n = 1 + Math.floor(Math.random() * 90);
    const b = h(`<div class="float-ball">${ballHTML(n)}</div>`);
    const s = 0.4 + Math.random() * 0.6;
    b.style.left = Math.random() * 100 + '%';
    b.style.transform = `scale(${s})`;
    b.style.animationDuration = 18 + Math.random() * 22 + 's';
    b.style.animationDelay = -Math.random() * 30 + 's';
    bg.append(b);
  }
  for (let i = 0; i < 40; i++) {
    const s = h('<i class="spark"></i>');
    s.style.left = Math.random() * 100 + '%'; s.style.top = Math.random() * 100 + '%';
    s.style.animationDelay = Math.random() * 3 + 's';
    bg.append(s);
  }
  $('.garland').innerHTML = '<i></i>'.repeat(24);
}

// ======================= LOGIN =======================
screens.login = (el) => {
  const cfg = S.config;
  el.innerHTML = `
    <div class="logo" aria-label="TOMBOLA">${[...'TOMBOLA'].map((c) => `<span>${c}</span>`).join('')}</div>
    <p class="tagline">La tombola della tradizione, con tutti i tuoi amici</p>
    <div class="login-box" id="lb">
      ${cfg.demo || cfg.guestLogin ? '<button class="btn btn-gold btn-block" id="guest" style="font-size:24px;padding:18px">GIOCA SUBITO</button>' : ''}
      ${cfg.googleClientId ? `<button class="btn btn-google btn-block" id="google">${TILE.google} Continua con Google</button>` : ''}
      ${cfg.demo || cfg.emailDelivery !== 'off' ? `<button class="btn btn-email btn-block" id="email">${TILE.mail} Continua con email</button>` : ''}
      <p class="hint">Il tuo account conserva monete, gemme, icone, skin e progressi.</p>
      ${cfg.demo ? '' : '<p class="hint" style="font-size:13px"><a href="/privacy" style="color:inherit">Privacy</a> · <a href="/termini" style="color:inherit">Termini di servizio</a></p>'}
      ${cfg.demo ? '<p class="dev-code">Versione di prova: si gioca contro i bot e i dati restano salvati su questo dispositivo. Con l\'email entri subito, senza codice.</p>' : ''}
    </div>`;
  const box = $('#lb', el);

  if ($('#email', el)) $('#email', el).onclick = () => emailStep();
  if ($('#guest', el)) $('#guest', el).onclick = async (e) => {
    e.currentTarget.disabled = true;
    try { loggedIn(await api('/auth/guest', { method: 'POST' })); } catch (er) { toast(er.message, 'error'); e.currentTarget.disabled = false; }
  };
  function emailStep(prefill = '') {
    box.innerHTML = `
      <h2 style="margin:0;font-family:var(--display);font-weight:400;text-align:center">Accedi con email</h2>
      <label class="field">Indirizzo email<input class="input" id="em" type="email" autocomplete="email" inputmode="email" placeholder="nome@esempio.it" value="${esc(prefill)}"></label>
      <div class="err" id="er"></div>
      <button class="btn btn-primary btn-block" id="send">Invia codice</button>
      <button class="link" id="bk">← Altri metodi di accesso</button>`;
    const em = $('#em', box); em.focus();
    $('#bk', box).onclick = () => go('login');
    const send = async () => {
      $('#send', box).disabled = true; $('#er', box).textContent = '';
      try {
        const r = await api('/auth/email/request', { method: 'POST', body: { email: em.value } });
        if (cfg.demo) return loggedIn(await api('/auth/email/verify', { method: 'POST', body: { email: em.value.trim().toLowerCase(), code: r.devCode } }));
        codeStep(em.value.trim().toLowerCase(), r.devCode);
      } catch (e) { $('#er', box).textContent = e.message; $('#send', box).disabled = false; }
    };
    $('#send', box).onclick = send;
    em.onkeydown = (e) => { if (e.key === 'Enter') send(); };
  }
  function codeStep(email, devCode) {
    box.innerHTML = `
      <h2 style="margin:0;font-family:var(--display);font-weight:400;text-align:center">Inserisci il codice</h2>
      <p class="hint">Abbiamo inviato un codice di 6 cifre a <b>${esc(email)}</b>.</p>
      ${devCode ? `<div class="dev-code">${S.config.demo ? 'Versione di prova, nessuna email inviata: il tuo codice è' : 'Modalità sviluppo (SMTP non configurato): il tuo codice è'} <b>${devCode}</b></div>` : ''}
      <div class="code-boxes" id="cb">${'<input inputmode="numeric" maxlength="1" autocomplete="one-time-code">'.repeat(6)}</div>
      <div class="err" id="er"></div>
      <button class="btn btn-primary btn-block" id="ok">Accedi</button>
      <button class="link" id="again">Non hai ricevuto il codice? Invialo di nuovo</button>`;
    const inputs = $$('#cb input', box);
    wireCodeBoxes(inputs, /\d/, () => verify());
    inputs[0].focus();
    const verify = async () => {
      const code = inputs.map((i) => i.value).join('');
      if (code.length < 6) return;
      $('#ok', box).disabled = true;
      try {
        const r = await api('/auth/email/verify', { method: 'POST', body: { email, code } });
        loggedIn(r);
      } catch (e) {
        $('#er', box).textContent = e.message; $('#ok', box).disabled = false;
        const cb = $('#cb', box); cb.classList.remove('shake'); void cb.offsetWidth; cb.classList.add('shake'); play('error');
        if (['expired', 'locked', 'missing'].includes(e.code)) setTimeout(() => emailStep(email), 1500);
      }
    };
    $('#ok', box).onclick = verify;
    $('#again', box).onclick = async () => {
      try { const r = await api('/auth/email/request', { method: 'POST', body: { email } }); toast('Nuovo codice inviato!'); codeStep(email, r.devCode); }
      catch (e) { toast(e.message, 'error'); }
    };
  }

  if ($('#google', el)) $('#google', el).onclick = async () => {
    if (!cfg.googleClientId) return notConfigured('Google');
    try {
      await loadScript('https://accounts.google.com/gsi/client');
      const holder = h('<div style="display:flex;justify-content:center;min-height:44px"></div>');
      const m = modal({ title: 'Continua con Google', body: holder, actions: [{ label: 'Annulla' }] });
      window.google.accounts.id.initialize({ client_id: cfg.googleClientId, callback: async ({ credential }) => {
        $('.modal-back')?.close?.(null);
        try { loggedIn(await api('/auth/google', { method: 'POST', body: { credential } })); } catch (e) { toast(e.message, 'error'); }
      } });
      window.google.accounts.id.renderButton(holder, { theme: 'filled_blue', size: 'large', shape: 'pill', text: 'continue_with', locale: 'it' });
      await m;
    } catch { toast('Impossibile caricare l\'accesso Google.', 'error'); }
  };

};
function notConfigured(p) {
  if (S.config.demo) return modal({ title: `Accesso con ${p}`, body: `<p style="text-align:center">Nella versione di prova l'accesso con ${p} non è disponibile: usa <b>Continua con email</b>. Il codice comparirà sullo schermo.</p>` });
  modal({ title: `Accesso con ${p}`, body: `<p>L'accesso con ${p} non è ancora stato attivato su questo server.</p>
    <p class="muted">Il gestore deve impostare le credenziali ${p === 'Google' ? '<code>GOOGLE_CLIENT_ID</code>' : '<code>APPLE_CLIENT_ID</code> e <code>APPLE_REDIRECT_URI</code>'} (vedi README). Nel frattempo puoi accedere con l'email.</p>` });
}
const loadScript = (src) => new Promise((res, rej) => {
  if ([...document.scripts].some((s) => s.src === src)) return res();
  const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.append(s);
});
export function wireCodeBoxes(inputs, re, onDone) {
  inputs.forEach((inp, i) => {
    inp.addEventListener('input', () => {
      inp.value = [...inp.value].filter((c) => re.test(c)).join('').slice(-1).toUpperCase();
      if (inp.value && i < inputs.length - 1) inputs[i + 1].focus();
      if (inputs.every((x) => x.value)) onDone();
    });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Backspace' && !inp.value && i > 0) inputs[i - 1].focus(); if (e.key === 'Enter') onDone(); });
    inp.addEventListener('paste', (e) => {
      e.preventDefault();
      const txt = [...(e.clipboardData.getData('text') || '').toUpperCase()].filter((c) => re.test(c));
      txt.slice(0, inputs.length).forEach((c, k) => (inputs[k].value = c));
      inputs[Math.min(txt.length, inputs.length - 1)].focus();
      if (inputs.every((x) => x.value)) onDone();
    });
  });
}

function loggedIn({ token, user }) {
  setToken(token);
  setUser(user);
  mergeParked().then((u) => { if (u && S.user?.id === u.id) setUser(u); });
  startSession();
  play('start');
  go(user.tutorialDone ? 'menu' : 'tutorial', { first: true });
}

// ======================= TUTORIAL =======================
screens.tutorial = (el, { first, back = 'menu' }) => {
  const sampleCard = [[3, 0, 21, 0, 45, 0, 60, 0, 88], [0, 14, 0, 33, 0, 52, 0, 77, 90], [7, 0, 28, 39, 0, 58, 0, 79, 0]];
  const slides = [
    { t: 'Benvenuto a TOMBOLA!', p: 'La tombola è il gioco delle feste della tradizione italiana e napoletana: si estraggono i numeri da 1 a 90 e vince chi completa per primo le combinazioni sulla propria cartella.',
      art: `<div class="logo" style="font-size:72px;margin:0">${[...'TOMBOLA'].map((c) => `<span>${c}</span>`).join('')}</div>` },
    { t: 'Le cartelle', p: 'Ogni cartella ha 3 righe e 9 colonne, con 15 numeri: 5 per ogni riga. La prima colonna contiene i numeri da 1 a 9, la seconda da 10 a 19… e l\'ultima da 80 a 90. Puoi giocare con più cartelle insieme.',
      art: `<div style="width:min(100%,460px)">${cartellaHTML({ rows: sampleCard, marked: [], index: 0, skin: S.user?.skin || 'classica', demo: true })}</div>` },
    { t: 'Il tomboliere', p: 'Il tomboliere contiene 90 palline numerate. Lo gira il computer da solo: ogni 7 secondi esce una nuova pallina, uguale per tutti i giocatori della partita. Nessun numero può uscire due volte.',
      art: `<div class="row" style="justify-content:center;gap:18px">${ballHTML(25, '')}${ballHTML(47, '')}${ballHTML(90, '')}</div>` },
    { t: 'La pallina estratta', p: 'La pallina esce dal tomboliere e arriva in primo piano, grande e ben leggibile, con il suo significato della Smorfia napoletana. Poi resta in un angolo dello schermo fino all\'estrazione successiva, così puoi sempre ricontrollarla.',
      art: `<div style="transform:scale(2.2);margin:40px">${ballHTML(33)}</div>` },
    { t: 'Segna i tuoi numeri', p: 'Se il numero estratto è sulla tua cartella, toccalo per sbarrarlo. Puoi segnare solo numeri già usciti: il gioco controlla ogni segno. I numeri segnati restano sbarrati per tutta la partita.',
      art: `<div style="width:min(100%,460px)">${cartellaHTML({ rows: sampleCard, marked: [21, 45, 60, 33], index: 0, skin: S.user?.skin || 'classica', demo: true })}</div>` },
    { t: 'Il tabellone', p: 'Il tabellone mostra tutti i numeri da 1 a 90: quelli già estratti si illuminano e l\'ultimo numero uscito è evidenziato in oro. È identico per tutti i partecipanti.',
      art: `<div class="board" style="width:min(100%,380px)">${Array.from({ length: 90 }, (_, i) => `<div class="${[3, 14, 21, 33, 45, 60, 77].includes(i + 1) ? 'out' : ''}${i + 1 === 33 ? ' last' : ''}">${i + 1}</div>`).join('')}</div>` },
    { t: 'I premi', p: 'Vince l\'AMBO chi per primo ha 2 numeri sbarrati sulla stessa riga, il TERNO con 3, la QUATERNA con 4, la CINQUINA con la riga completa. La TOMBOLA va a chi sbarra per primo tutti i 15 numeri di una cartella! I premi si assegnano in quest\'ordine e il gioco li riconosce da solo.',
      art: `<div class="prize-list">${['ambo', 'terno', 'quaterna', 'cinquina', 'tombola'].map((p) => `<div><b>${PRIZE_LABEL[p]}</b><small>${S.config?.game?.rewards?.[p]?.coins ?? ''} ${COIN}${S.config?.game?.rewards?.[p]?.gems ? ` ${S.config.game.rewards[p].gems} ${GEM}` : ''}</small></div>`).join('')}</div>` },
    { t: 'Monete e gemme', p: 'Monete e gemme si ottengono solo vincendo i premi in partita. Il saldo è sempre visibile in alto, nel menu e nel negozio. Le monete servono per le icone, le gemme per le skin delle cartelle.',
      art: `<div class="row" style="justify-content:center;gap:16px;transform:scale(1.6)"><span class="pill">${COIN}<b>Monete</b></span><span class="pill">${GEM}<b>Gemme</b></span></div>` },
    { t: 'Negozio e personalizzazione', p: 'Nel negozio compri le icone giocatore (con le monete, prezzo in base alla rarità) e le skin delle cartelle (50 gemme l\'una). Gli acquisti sono tuoi per sempre: dall\'inventario cambi icona e skin quando vuoi, senza pagare di nuovo. Le skin cambiano solo l\'aspetto, mai i numeri.',
      art: `<div class="row" style="justify-content:center;gap:14px">${['corona', 'cornetto', 'albero', 'pizza'].map((i) => iconSVG(i, { size: 84 })).join('')}</div>` },
  ];
  let i = 0;
  el.classList.add('tutorial');
  el.innerHTML = `<div class="tut-card"><div class="tut-art"></div><h2></h2><p></p><div class="tut-dots">${slides.map(() => '<i></i>').join('')}</div>
    <div class="tut-nav"><button class="btn btn-secondary" id="prev">Indietro</button><button class="btn btn-primary" id="next">Avanti</button></div></div>
    <button class="btn btn-gold btn-skip" id="skip">SALTA</button>`;
  const finish = async () => {
    if (!S.user.tutorialDone) { try { setUser((await api('/me', { method: 'PATCH', body: { tutorialDone: true } })).user); } catch { /* riprova al prossimo accesso */ } }
    go(back);
  };
  const render = () => {
    const s = slides[i], card = $('.tut-card', el);
    card.classList.remove('enter'); void card.offsetWidth;
    $('.tut-art', el).innerHTML = s.art; $('h2', el).textContent = s.t; $('p', el).textContent = s.p;
    $$('.tut-dots i', el).forEach((d, k) => d.classList.toggle('on', k === i));
    $('#prev', el).style.visibility = i ? 'visible' : 'hidden';
    $('#next', el).textContent = i === slides.length - 1 ? 'Inizia a giocare!' : 'Avanti';
    $('.tut-art', el).animate([{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: 350, easing: 'cubic-bezier(.2,.9,.3,1.3)' });
  };
  $('#next', el).onclick = () => (i === slides.length - 1 ? finish() : (i++, render()));
  $('#prev', el).onclick = () => { if (i) { i--; render(); } };
  $('#skip', el).onclick = finish;
  render();
};

// ======================= MENU PRINCIPALE =======================
screens.menu = (el) => {
  el.classList.add('menu');
  el.innerHTML = `
    <div class="menu-head"><div class="me-chip" id="me">${iconSVG(S.user.icon, { size: 40 })}<span>${esc(S.user.name)}</span></div>
      <div class="row" style="gap:8px"><button class="btn btn-secondary btn-icon" id="mus" aria-label="Canzoncina" title="Canzoncina">${S.user.settings.music !== false ? '♪' : '<s>♪</s>'}</button>${walletHTML()}</div></div>
    <div class="logo" aria-label="TOMBOLA">${[...'TOMBOLA'].map((c) => `<span>${c}</span>`).join('')}</div>
    <p class="tagline">Napoli, le feste e 90 numeri da sbarrare</p>
    <button class="btn btn-primary btn-play" id="play">GIOCA ORA</button>
    <div class="menu-grid">
      <button class="tile-btn" data-go="shop">${TILE.shop}Negozio</button>
      <button class="tile-btn" data-go="inventory">${TILE.inventory}Inventario</button>
      <button class="tile-btn" data-go="profile">${TILE.profile}Profilo</button>
      <button class="tile-btn" data-go="settings">${TILE.settings}Impostazioni</button>
      ${S.config?.demo ? '' : `<button class="tile-btn tile-friends" data-go="friends">${FRIENDS_ICON}Amici<i class="badge" id="fbadge" hidden></i></button>`}
    </div>
    ${canOfferInstall(S.config?.demo) ? `<button class="btn btn-gold btn-small inst-menu" id="inst">${INSTALL_ICON}<span>Installa il gioco sul telefono</span></button>` : ''}`;
  $$('[data-go]', el).forEach((b) => (b.onclick = () => go(b.dataset.go)));
  $('#me', el).onclick = () => go('profile');
  updateBadge();
  if ($('#inst', el)) $('#inst', el).onclick = () => installGame(modal);
  $('#mus', el).onclick = async (e) => {
    const on = S.user.settings.music === false, btn = e.currentTarget;
    btn.innerHTML = on ? '♪' : '<s>♪</s>';
    try { setUser((await api('/me', { method: 'PATCH', body: { settings: { music: on } } })).user); } catch (er) { toast(er.message, 'error'); }
  };
  $('#play', el).onclick = (e) => {
    unlockAudio(); play('spin', 0.6);
    const r = e.currentTarget.getBoundingClientRect();
    const layer = h('<div class="play-burst"></div>');
    for (let k = 0; k < 12; k++) {
      const b = h(ballHTML(1 + Math.floor(Math.random() * 90)));
      const a = (k / 12) * Math.PI * 2;
      b.style.left = r.left + r.width / 2 - 32 + 'px'; b.style.top = r.top + r.height / 2 - 32 + 'px';
      b.style.setProperty('--tx', Math.cos(a) * 260 + 'px'); b.style.setProperty('--ty', Math.sin(a) * 200 + 'px');
      layer.append(b);
    }
    document.body.append(layer);
    setTimeout(() => layer.remove(), 900);
    setTimeout(() => go('modes'), 450);
  };
};

// ======================= SCELTA MODALITÀ =======================
screens.modes = (el) => {
  el.innerHTML = `<div class="topbar">${backBtn()}<h1>Come vuoi giocare?</h1>${walletHTML()}</div>
    <div class="modes">
      <button class="mode-card m-online" data-m="online">${MODE_ART.online}<h3>GIOCA ONLINE</h3><p>Sfida giocatori da tutto il mondo in partite pubbliche.</p></button>
      <button class="mode-card m-local" data-m="local">${MODE_ART.local}<h3>GIOCA LOCALE</h3><p>Crea una stanza privata e condividi il codice con gli amici.</p></button>
      <button class="mode-card m-bots" data-m="bots">${MODE_ART.bots}<h3>GIOCA CONTRO I BOT</h3><p>Il computer riempie i posti liberi con giocatori virtuali.</p></button>
      <button class="mode-card m-code" data-m="code">${MODE_ART.code}<h3>INSERISCI CODICE PARTITA</h3><p>Hai ricevuto un codice? Entra nella stanza.</p></button>
    </div>`;
  bindBack(el);
  $$('.mode-card', el).forEach((b) => (b.onclick = () => {
    const m = b.dataset.m;
    if (S.config.demo && !['bots', 'online'].includes(m)) {
      return setTimeout(() => modal({ title: 'Versione di prova', body: `<p style="text-align:center">In questa versione di prova, che funziona senza server, puoi giocare <b>online</b> o <b>contro i bot</b>.</p>
        <p class="muted" style="text-align:center">Le stanze private e i codici partita funzionano nella versione completa con server.</p>`,
        actions: [{ label: 'Chiudi' }, { label: 'Gioca contro i bot', kind: 'primary', value: 'bots' }] }).then((v) => v === 'bots' && go('create', { mode: 'bots' })), 250);
    }
    setTimeout(() => go(m === 'online' ? 'online' : m === 'code' ? 'join' : 'create', { mode: m }), 280);
  }));
};

// ======================= GIOCA ONLINE (cerca partita) =======================
screens.online = (el) => {
  const G = S.config.game;
  let cards = Math.max(G.minCards, Math.min(G.maxCards, +(localStorage.getItem('tombola.onlineCards') || 2)));
  el.innerHTML = `<div class="topbar">${backBtn('modes')}<h1>Gioca online</h1>${walletHTML()}</div>
    <div class="content" style="max-width:620px"><div class="panel" style="text-align:center">
      <div style="display:flex;justify-content:center">${MODE_ART.online.replace('class="art"', 'width="130" height="130"')}</div>
      <h2>Con quante cartelle vuoi giocare?</h2>
      <div class="choice-row" id="cc" style="justify-content:center">${Array.from({ length: G.maxCards - G.minCards + 1 }, (_, i) => `<button class="choice" data-c="${G.minCards + i}">${G.minCards + i}</button>`).join('')}</div>
      <p class="muted">Ti mettiamo in una partita con altri giocatori che stanno cercando adesso. La partita parte da sola appena la stanza è piena.</p>
      <div class="err" id="er"></div>
      <button class="btn btn-primary btn-block" id="go" style="font-size:26px;padding:18px">CERCA PARTITA</button></div></div>`;
  bindBack(el);
  const render = () => $$('.choice', el).forEach((c) => c.classList.toggle('on', +c.dataset.c === cards));
  $$('.choice', el).forEach((c) => (c.onclick = () => { cards = +c.dataset.c; localStorage.setItem('tombola.onlineCards', cards); render(); }));
  $('#go', el).onclick = async () => {
    $('#go', el).disabled = true;
    const r = await emit('online:search', { cards });
    if (!r.ok) { $('#er', el).textContent = r.message; $('#go', el).disabled = false; play('error'); return; }
    S.room = r.state; go('lobby');
  };
  render();
};

// ======================= CREAZIONE PARTITA =======================
screens.create = (el, { mode }) => {
  const G = S.config.game;
  const st = { players: mode === 'bots' ? 6 : mode === 'online' ? 10 : 4, cards: 2, bots: 5 };
  const title = { online: 'Nuova partita online', local: 'Nuova stanza privata', bots: 'Partita contro i bot' }[mode];
  el.innerHTML = `<div class="topbar">${backBtn(mode === 'online' ? 'online' : 'modes')}<h1>${title}</h1>${walletHTML()}</div>
    <div class="content" style="max-width:720px">
      <div class="panel"><h2>Numero totale di partecipanti</h2>
        <div class="stepper"><button class="btn btn-secondary btn-icon" data-d="-1">−</button><div class="val" id="pv"></div><button class="btn btn-secondary btn-icon" data-d="1">+</button>
        <input class="range" id="pr" type="range" min="${G.minPlayers}" max="${G.maxPlayers}"></div>
        <p class="muted">Da ${G.minPlayers} a ${G.maxPlayers} partecipanti${mode === 'bots' ? ', bot inclusi' : ''}.</p></div>
      ${mode === 'bots' ? `<div class="panel"><h2>Posti per i bot</h2>
        <div class="stepper"><button class="btn btn-secondary btn-icon" data-b="-1">−</button><div class="val" id="bv"></div><button class="btn btn-secondary btn-icon" data-b="1">+</button>
        <input class="range" id="br" type="range" min="1"></div>
        <p class="muted" id="bh"></p></div>` : ''}
      <div class="panel"><h2>Cartelle per partecipante</h2>
        <div class="choice-row" id="cc">${Array.from({ length: G.maxCards - G.minCards + 1 }, (_, i) => `<button class="choice" data-c="${G.minCards + i}">${G.minCards + i}</button>`).join('')}</div>
        <div class="summary" id="sum"></div></div>
      <div class="err" id="er"></div>
      <button class="btn btn-primary btn-block" id="go" style="margin-top:6px;font-size:24px">Crea la stanza</button>
    </div>`;
  bindBack(el);
  const pr = $('#pr', el), br = $('#br', el);
  const render = () => {
    st.players = Math.max(G.minPlayers, Math.min(G.maxPlayers, st.players));
    st.bots = Math.max(1, Math.min(st.players - 1, st.bots));
    $('#pv', el).textContent = st.players; pr.value = st.players;
    if (br) {
      br.max = st.players - 1; br.value = st.bots; $('#bv', el).textContent = st.bots;
      const free = st.players - st.bots;
      $('#bh', el).textContent = free === 1 ? 'Giochi tu da solo contro i bot.' : `Tu più ${free - 1} amic${free - 1 > 1 ? 'i' : 'o'} (con il codice). I posti non occupati verranno riempiti dai bot.`;
    }
    $$('.choice', el).forEach((c) => c.classList.toggle('on', +c.dataset.c === st.cards));
    $('#sum', el).innerHTML = `<span class="pill">👥 ${st.players} partecipanti</span><span class="pill">🎟️ ${st.cards * st.players} cartelle in gioco</span>${mode === 'bots' ? `<span class="pill">🤖 ${st.bots} bot</span>` : ''}`;
  };
  $$('[data-d]', el).forEach((b) => (b.onclick = () => { st.players += +b.dataset.d; render(); }));
  $$('[data-b]', el).forEach((b) => (b.onclick = () => { st.bots += +b.dataset.b; render(); }));
  pr.oninput = () => { st.players = +pr.value; render(); };
  if (br) br.oninput = () => { st.bots = +br.value; render(); };
  $$('.choice', el).forEach((c) => (c.onclick = () => { st.cards = +c.dataset.c; render(); }));
  $('#go', el).onclick = async () => {
    $('#go', el).disabled = true;
    const r = await emit('room:create', { mode, maxPlayers: st.players, cardsPerPlayer: st.cards, botCount: st.bots });
    if (!r.ok) { $('#er', el).textContent = r.message; $('#go', el).disabled = false; return; }
    S.room = r.state; go('lobby');
  };
  render();
};

// ======================= INSERISCI CODICE =======================
async function joinCode(code) {
  const r = await emit('room:join', { code });
  if (!r.ok) { toast(r.message, 'error'); play('error'); return r; }
  S.room = r.state; go(r.state.room.state === 'lobby' ? 'lobby' : 'game');
  return r;
}
screens.join = (el) => {
  el.innerHTML = `<div class="topbar">${backBtn('modes')}<h1>Inserisci codice partita</h1>${walletHTML()}</div>
    <div class="content" style="max-width:560px"><div class="panel" style="text-align:center">
      <div style="display:flex;justify-content:center">${MODE_ART.code.replace('class="art"', 'width="140" height="140"')}</div>
      <p>Chiedi il codice di 6 caratteri a chi ha creato la stanza.</p>
      <div class="code-boxes" id="cb">${'<input maxlength="1" autocapitalize="characters" autocomplete="off">'.repeat(6)}</div>
      <div class="err" id="er" style="margin-top:10px"></div>
      <button class="btn btn-gold btn-block" id="go">Entra nella stanza</button></div></div>`;
  bindBack(el);
  const inputs = $$('#cb input', el);
  const submit = async () => {
    const code = inputs.map((i) => i.value).join('');
    if (code.length < 6) { $('#er', el).textContent = 'Il codice è formato da 6 caratteri.'; return; }
    $('#go', el).disabled = true;
    const r = await emit('room:join', { code });
    $('#go', el).disabled = false;
    if (!r.ok) {
      $('#er', el).textContent = r.message; play('error');
      const cb = $('#cb', el); cb.classList.remove('shake'); void cb.offsetWidth; cb.classList.add('shake');
      return;
    }
    S.room = r.state; go(r.state.room.state === 'lobby' ? 'lobby' : 'game');
  };
  wireCodeBoxes(inputs, /[A-Za-z0-9]/, submit);
  $('#go', el).onclick = submit;
  inputs[0].focus();
};

// ======================= NEGOZIO =======================
screens.shop = (el, { tab = 'icons' } = {}) => {
  el.innerHTML = `<div class="topbar">${backBtn()}<h1>Negozio</h1>${walletHTML()}</div>
    <div class="content"><div class="tabs"><button class="tab" data-t="icons">Icone giocatore ${COIN.replace('class="cur"', 'width="20" height="20" style="vertical-align:-4px"')}</button>
      <button class="tab" data-t="skins">Skin cartelle ${GEM.replace('class="cur"', 'width="20" height="20" style="vertical-align:-4px"')}</button></div>
      <p class="muted" id="sub"></p><div class="shop-grid" id="grid"></div></div>`;
  bindBack(el);
  const render = () => {
    $$('.tab', el).forEach((t) => t.classList.toggle('on', t.dataset.t === tab));
    const grid = $('#grid', el), u = S.user, coins = u.admin ? Infinity : u.coins, gems = u.admin ? Infinity : u.gems;
    grid.classList.toggle('skins', tab === 'skins');
    if (tab === 'icons') {
      $('#sub', el).textContent = 'Le icone si acquistano solo con le monete. Il prezzo dipende dalla rarità.';
      grid.innerHTML = ICONS.map((i) => {
        const owned = u.ownedIcons.includes(i.id), price = iconPrice(i), rc = RARITY[i.rarity].color;
        return `<div class="item ${i.rarity} ${owned ? 'owned' : ''}" style="--rc:${rc}">${iconSVG(i.id, { size: 96 })}<div class="nm">${esc(i.name)}</div>
          <span class="rar" style="--rc:${rc}">${RARITY[i.rarity].label}</span>
          ${owned ? `<button class="btn btn-secondary btn-small btn-block" disabled>${i.free ? 'Gratis' : 'Posseduta'}</button>`
            : `<span class="price">${COIN}${fmt(price)}</span><button class="btn btn-gold btn-small btn-block" data-buy="icon:${i.id}" ${coins < price ? 'disabled title="Monete insufficienti"' : ''}>${coins < price ? 'Monete insufficienti' : 'Acquista'}</button>`}</div>`;
      }).join('');
    } else {
      $('#sub', el).textContent = `Le skin si acquistano solo con le gemme: ${SKIN_PRICE_GEMS} gemme ciascuna. Cambiano solo l'aspetto della cartella, mai i numeri.`;
      grid.innerHTML = SKINS.map((s) => {
        const owned = u.ownedSkins.includes(s.id);
        return `<div class="item ${owned ? 'owned' : ''}"><div class="skin-preview">${cartellaHTML({ rows: DEMO_ROWS, marked: [12, 47], index: 0, skin: s.id, demo: true })}</div>
          <div class="nm">${esc(s.name)}</div><span class="rar" style="--rc:#2b5a47">${esc(s.theme)}</span>
          ${owned ? `<button class="btn btn-secondary btn-small btn-block" disabled>${s.free ? 'Predefinita' : 'Posseduta'}</button>`
            : `<span class="price">${GEM}${SKIN_PRICE_GEMS}</span><button class="btn btn-gold btn-small btn-block" data-buy="skin:${s.id}" ${gems < SKIN_PRICE_GEMS ? 'disabled' : ''}>${gems < SKIN_PRICE_GEMS ? 'Gemme insufficienti' : 'Acquista'}</button>`}</div>`;
      }).join('');
    }
    $$('[data-buy]', grid).forEach((b) => (b.onclick = () => buy(...b.dataset.buy.split(':'))));
  };
  const buy = async (kind, id) => {
    const item = kind === 'icon' ? ICONS.find((x) => x.id === id) : SKINS.find((x) => x.id === id);
    const price = S.user.admin ? 'gratis (admin)' : kind === 'icon' ? `${fmt(iconPrice(item))} monete` : `${SKIN_PRICE_GEMS} gemme`;
    const preview = kind === 'icon' ? iconSVG(id, { size: 120 }) : `<div style="max-width:380px;margin:auto">${cartellaHTML({ rows: DEMO_ROWS, marked: [], index: 0, skin: id, demo: true })}</div>`;
    const ok = await modal({ title: 'Confermi l\'acquisto?', body: `<div style="text-align:center">${preview}<p><b>${esc(item.name)}</b> per <b>${price}</b></p></div>`,
      actions: [{ label: 'Annulla', value: false }, { label: 'Acquista', kind: 'gold', value: true }] });
    if (!ok) return;
    try {
      const r = await api('/shop/buy', { method: 'POST', body: { kind, id } });
      setUser(r.user); play('coin'); confetti(50);
      const use = await modal({ title: 'Acquistato!', body: `<div style="text-align:center">${preview}<p>${esc(item.name)} è ora nel tuo inventario, per sempre.</p></div>`,
        actions: [{ label: 'Più tardi', value: false }, { label: 'Usala subito', kind: 'primary', value: true }] });
      if (use) { const r2 = await api('/inventory/equip', { method: 'POST', body: { kind, id } }); setUser(r2.user); toast('Fatto! Ora la stai usando.'); }
      render();
    } catch (e) { toast(e.message, 'error'); play('error'); }
  };
  $$('.tab', el).forEach((t) => (t.onclick = () => { tab = t.dataset.t; render(); }));
  render();
};
export const DEMO_ROWS = [[5, 12, 0, 0, 47, 0, 63, 0, 81], [0, 18, 26, 0, 0, 55, 0, 74, 89], [9, 0, 29, 38, 0, 0, 67, 78, 0]];

// ======================= INVENTARIO =======================
screens.inventory = (el, { tab = 'icons' } = {}) => {
  el.innerHTML = `<div class="topbar">${backBtn()}<h1>Inventario</h1>${walletHTML()}</div>
    <div class="content"><div class="tabs"><button class="tab" data-t="icons">Le mie icone</button><button class="tab" data-t="skins">Le mie skin</button></div>
      <p class="muted" id="sub"></p><div class="shop-grid" id="grid"></div>
      <div style="text-align:center;margin-top:18px"><button class="btn btn-gold" id="toShop">Vai al negozio</button></div></div>`;
  bindBack(el);
  $('#toShop', el).onclick = () => go('shop', { tab });
  const render = () => {
    $$('.tab', el).forEach((t) => t.classList.toggle('on', t.dataset.t === tab));
    const u = S.user, grid = $('#grid', el);
    grid.classList.toggle('skins', tab === 'skins');
    if (tab === 'icons') {
      const mine = ICONS.filter((i) => u.ownedIcons.includes(i.id));
      $('#sub', el).textContent = `Possiedi ${mine.length} icone su ${ICONS.length}. Tocca un'icona per usarla: comparirà accanto al tuo nome nelle partite.`;
      grid.innerHTML = mine.map((i) => `<div class="item ${i.rarity} ${u.icon === i.id ? 'equipped' : ''}" style="--rc:${RARITY[i.rarity].color}">${iconSVG(i.id, { size: 96 })}
        <div class="nm">${esc(i.name)}</div><span class="rar" style="--rc:${RARITY[i.rarity].color}">${RARITY[i.rarity].label}</span>
        <button class="btn ${u.icon === i.id ? 'btn-secondary' : 'btn-primary'} btn-small btn-block" data-eq="icon:${i.id}" ${u.icon === i.id ? 'disabled' : ''}>${u.icon === i.id ? 'In uso' : 'Usa'}</button></div>`).join('');
    } else {
      const mine = SKINS.filter((s) => u.ownedSkins.includes(s.id));
      $('#sub', el).textContent = `Possiedi ${mine.length} skin su ${SKINS.length}. La skin scelta resta salvata sul tuo account per tutte le partite.`;
      grid.innerHTML = mine.map((s) => `<div class="item ${u.skin === s.id ? 'equipped' : ''}"><div class="skin-preview">${cartellaHTML({ rows: DEMO_ROWS, marked: [12, 47], index: 0, skin: s.id, demo: true })}</div>
        <div class="nm">${esc(s.name)}</div>
        <button class="btn ${u.skin === s.id ? 'btn-secondary' : 'btn-primary'} btn-small btn-block" data-eq="skin:${s.id}" ${u.skin === s.id ? 'disabled' : ''}>${u.skin === s.id ? 'In uso' : 'Usa'}</button></div>`).join('');
    }
    $$('[data-eq]', grid).forEach((b) => (b.onclick = async () => {
      const [kind, id] = b.dataset.eq.split(':');
      try { setUser((await api('/inventory/equip', { method: 'POST', body: { kind, id } })).user); play('mark'); render(); }
      catch (e) { toast(e.message, 'error'); }
    }));
  };
  $$('.tab', el).forEach((t) => (t.onclick = () => { tab = t.dataset.t; render(); }));
  render();
};

// ======================= PROFILO =======================
screens.profile = (el) => {
  const u = S.user, st = u.stats;
  el.innerHTML = `<div class="topbar">${backBtn()}<h1>Profilo</h1>${walletHTML()}</div>
    <div class="content" style="max-width:760px">
      <div class="panel" style="text-align:center">${iconSVG(u.icon, { size: 120 })}
        <div class="row" style="justify-content:center;margin-top:10px"><input class="input" id="nm" maxlength="16" style="max-width:280px;text-align:center" value="${esc(u.name)}">
        <button class="btn btn-primary btn-small" id="save">Salva nome</button></div>
        <p class="muted">${u.email ? esc(u.email) : 'Account ' + Object.entries(u.providers).filter(([, v]) => v).map(([k]) => k).join(', ')} · iscritto dal ${new Date(u.createdAt).toLocaleDateString('it-IT')}</p>
        <div class="row" style="justify-content:center"><button class="btn btn-secondary btn-small" data-go="inventory">Cambia icona</button><button class="btn btn-secondary btn-small" id="skin">Cambia skin</button></div></div>
      <div class="panel"><h2>Statistiche</h2><div class="stats">
        <div class="stat"><b>${fmt(st.games)}</b>Partite</div>${['ambo', 'terno', 'quaterna', 'cinquina', 'tombola'].map((p) => `<div class="stat"><b>${fmt(st[p])}</b>${PRIZE_LABEL[p]}</div>`).join('')}
        <div class="stat"><b>${fmt(st.coinsWon)}</b>Monete vinte</div><div class="stat"><b>${fmt(st.gemsWon)}</b>Gemme vinte</div></div></div>
      <div class="panel"><h2>Collezione</h2><p>Icone: <b>${u.ownedIcons.length}/${ICONS.length}</b> · Skin: <b>${u.ownedSkins.length}/${SKINS.length}</b></p></div></div>`;
  bindBack(el);
  $('[data-go]', el).onclick = () => go('inventory');
  $('#skin', el).onclick = () => go('inventory', { tab: 'skins' });
  $('#save', el).onclick = async () => {
    try { setUser((await api('/me', { method: 'PATCH', body: { name: $('#nm', el).value } })).user); toast('Nome salvato!'); }
    catch (e) { toast(e.message, 'error'); }
  };
};

// ======================= IMPOSTAZIONI =======================
screens.settings = (el) => {
  const u = S.user;
  el.innerHTML = `<div class="topbar">${backBtn()}<h1>Impostazioni</h1>${walletHTML()}</div>
    <div class="content" style="max-width:640px">
      <div class="panel"><h2>Audio</h2>
        <div class="setting"><span style="flex:1">Effetti sonori</span><button class="switch ${u.settings.sound ? 'on' : ''}" id="snd" aria-label="Effetti sonori"></button></div>
        <div class="setting"><span style="flex:1">Canzoncina del menu</span><button class="switch ${u.settings.music !== false ? 'on' : ''}" id="mus" aria-label="Canzoncina del menu"></button></div>
        <div class="setting"><span>Volume</span><input class="range" id="vol" type="range" min="0" max="1" step="0.05" value="${u.settings.volume}"><button class="btn btn-secondary btn-small" id="test">Prova</button></div></div>
      <div class="panel"><h2>Gioco</h2><div class="setting"><span style="flex:1">Come si gioca</span><button class="btn btn-gold btn-small" id="tut">Rivedi il tutorial</button></div>
        ${S.config?.demo ? '' : `<div class="setting"><span style="flex:1">App sulla schermata Home</span>${isStandalone() ? '<b>Installata ✓</b>' : '<button class="btn btn-gold btn-small" id="inst">Installa il gioco</button>'}</div>`}</div>
      <div class="panel"><h2>Account</h2>
        <div class="setting"><span style="flex:1">Nome</span><b>${esc(u.name)}</b></div>
        <div class="setting"><span style="flex:1">Email</span><b>${esc(u.email || '—')}</b></div>
        <div class="setting"><span style="flex:1">Accesso collegato</span><b>${Object.entries(u.providers).filter(([, v]) => v).map(([k]) => ({ email: 'Email', google: 'Google', apple: 'Apple' }[k])).join(', ') || 'Ospite (solo su questo dispositivo)'}</b></div>
        <div class="setting"><span style="flex:1">ID account</span><small class="muted">${esc(u.id.slice(0, 8))}</small></div>
        <div class="setting"><span style="flex:1"></span><button class="btn btn-primary btn-small" id="out">Esci dall'account</button></div></div>
      <div class="panel" id="admPanel"></div></div>`;
  bindBack(el);
  const save = async (settings) => { try { setUser((await api('/me', { method: 'PATCH', body: { settings } })).user); } catch (e) { toast(e.message, 'error'); } };
  $('#snd', el).onclick = async (e) => { const on = !S.user.settings.sound; e.currentTarget.classList.toggle('on', on); await save({ sound: on }); play('arrive'); };
  $('#mus', el).onclick = async (e) => { const on = S.user.settings.music === false; e.currentTarget.classList.toggle('on', on); await save({ music: on }); };
  $('#vol', el).oninput = (e) => configureSound({ volume: +e.target.value });
  $('#vol', el).onchange = (e) => save({ volume: +e.target.value });
  $('#test', el).onclick = () => play('prize');
  $('#tut', el).onclick = () => go('tutorial', { back: 'settings' });
  if ($('#inst', el)) $('#inst', el).onclick = () => installGame(modal);
  const renderAdmin = () => {
    const box = $('#admPanel', el), on = !!S.user.admin;
    box.innerHTML = `<h2>Admin</h2>${on
      ? `<div class="setting"><span style="flex:1">Modalità admin attiva: monete e gemme infinite ∞</span><button class="btn btn-secondary btn-small" id="admOff">Disattiva</button></div>`
      : `<div class="setting"><input class="input" id="admCode" placeholder="Codice admin" autocomplete="off" style="flex:1;min-width:0"><button class="btn btn-gold btn-small" id="admOn">Attiva</button></div>`}`;
    if (on) $('#admOff', box).onclick = () => admin({ off: true });
    else { $('#admOn', box).onclick = () => admin({ code: $('#admCode', box).value }); $('#admCode', box).onkeydown = (e) => { if (e.key === 'Enter') admin({ code: e.target.value }); }; }
  };
  const admin = async (body) => {
    try {
      setUser((await api('/admin/unlock', { method: 'POST', body })).user); renderAdmin();
      if (body.off) toast('Modalità admin disattivata.'); else { play('coin'); confetti(60); toast('Modalità admin attiva: monete e gemme infinite!'); }
    } catch (e) { toast(e.message, 'error'); play('error'); }
  };
  renderAdmin();
  $('#out', el).onclick = async () => {
    const ok = await modal({ title: 'Vuoi uscire?', body: Object.values(S.user.providers || {}).some(Boolean) ? '<p style="text-align:center">I tuoi progressi restano salvati sull\'account: rientra con lo stesso metodo per ritrovarli.</p>' : '<p style="text-align:center"><b>Attenzione:</b> sei entrato come ospite. Se esci, questo account non si può più recuperare.<br>Per tenerlo, resta collegato: il gioco ti ricorda da solo.</p>', actions: [{ label: 'Annulla', value: false }, { label: 'Esci', kind: 'primary', value: true }] });
    if (!ok) return;
    try { await emit('room:leave'); await api('/auth/logout', { method: 'POST' }); } catch { /* ignora */ }
    logout();
  };
};

// ======================= AMICI =======================
const F = { friends: [], incoming: [], sent: new Set(), code: null };
const isFriend = (id) => F.friends.some((f) => f.id === id);
function applyFriends(r) {
  if (!r) return;
  F.friends = r.friends || []; F.incoming = r.incoming || []; F.code = r.code || F.code;
  for (const id of r.sent || []) F.sent.add(id);
  for (const f of F.friends) F.sent.delete(f.id);
  updateBadge(); ctx.onFriends?.();
}
async function loadFriends() {
  if (S.config?.demo || !S.user) return;
  try { applyFriends(await api('/friends')); } catch { /* riproverà */ }
}
function updateBadge() {
  const b = $('#fbadge'); if (!b) return;
  b.hidden = !F.incoming.length; b.textContent = F.incoming.length;
}
// pulsante "+ Amico" accanto a un giocatore (mai per i bot dichiarati né per sé stessi)
function friendTag(p) {
  if (S.config?.demo || p.isBot || p.id === S.user?.id) return '';
  if (isFriend(p.id)) return '<span class="tag ok">AMICO</span>';
  if (F.sent.has(p.id)) return '<span class="tag">RICHIESTA INVIATA</span>';
  return `<button class="btn btn-gold btn-tiny" data-friend="${esc(p.id)}">+ Amico</button>`;
}
function bindFriend(root, rerender) {
  $$('[data-friend]', root).forEach((b) => (b.onclick = async (e) => {
    e.stopPropagation(); b.disabled = true;
    try {
      const r = await api('/friends/request', { method: 'POST', body: { id: b.dataset.friend } });
      F.sent.add(b.dataset.friend); applyFriends(r); play('tick');
      toast(r.status === 'friends' ? 'Ora siete amici!' : 'Richiesta di amicizia inviata!');
    } catch (er) { toast(er.message, 'error'); }
    rerender?.();
  }));
}
// invito ai propri amici collegati mentre si aspetta in una stanza
async function inviteFriends() {
  await loadFriends();
  const online = F.friends.filter((f) => f.online);
  const body = h(`<div>${online.length ? `<div class="players list1" style="max-height:55vh">${online.map((f) => `<div class="player">${iconSVG(f.icon, { size: 40 })}
      <div style="min-width:0;flex:1"><div class="nm">${esc(f.name)}</div><span class="tag ok">ONLINE</span></div>
      <button class="btn btn-gold btn-small" data-inv="${esc(f.id)}">Invita</button></div>`).join('')}</div>`
    : `<p style="text-align:center">${F.friends.length ? 'Nessuno dei tuoi amici è collegato in questo momento.' : 'Non hai ancora amici. Aggiungili dalla schermata <b>Amici</b> del menu, oppure con il pulsante <b>+ Amico</b> durante le partite.'}</p>`}</div>`);
  $$('[data-inv]', body).forEach((b) => (b.onclick = async () => {
    b.disabled = true;
    const r = await emit('friends:invite', { friendId: b.dataset.inv });
    if (r.ok) { b.textContent = 'Invitato ✓'; toast('Invito inviato!'); } else { b.disabled = false; toast(r.message, 'error'); }
  }));
  modal({ title: 'Invita amici', body });
}

screens.friends = (el) => {
  el.innerHTML = `<div class="topbar">${backBtn()}<h1>Amici</h1>${walletHTML()}</div>
    <div class="content" style="max-width:720px">
      <div class="panel" style="text-align:center"><small class="muted" style="font-weight:900">IL TUO CODICE AMICO</small>
        <div class="code" id="mycode" style="font-family:var(--display);font-size:40px;letter-spacing:6px;color:var(--oro)">…</div>
        <div class="row" style="justify-content:center"><button class="btn btn-secondary btn-small" id="copy">Copia</button><button class="btn btn-secondary btn-small" id="share">Condividi</button></div>
        <p class="muted" style="margin-bottom:0">Dai questo codice a un amico: lo scrive qui sotto nel suo gioco e vi aggiungete.</p></div>
      <div class="panel"><h2>Aggiungi un amico</h2>
        <div class="row"><input class="input" id="fc" maxlength="6" placeholder="Codice" autocapitalize="characters" autocomplete="off" style="flex:1;min-width:150px;text-transform:uppercase;letter-spacing:2px">
          <button class="btn btn-gold" id="add">Aggiungi</button></div>
        <div class="err" id="er"></div></div>
      <div class="panel" id="inc" hidden><h2>Richieste di amicizia</h2><div class="players list1" id="incl"></div></div>
      <div class="panel"><div class="row"><h2 style="margin:0">I tuoi amici</h2><span class="pill" id="cnt"></span></div><div class="players list1" id="list" style="margin-top:12px"></div></div>
    </div>`;
  bindBack(el);
  const render = () => {
    $('#mycode', el).textContent = F.code || S.user.friendCode || '…';
    $('#inc', el).hidden = !F.incoming.length;
    $('#incl', el).innerHTML = F.incoming.map((f) => `<div class="player">${iconSVG(f.icon, { size: 44 })}<div style="min-width:0;flex:1"><div class="nm">${esc(f.name)}</div><span class="muted" style="font-size:13px">vuole essere tuo amico</span></div>
      <button class="btn btn-gold btn-small" data-acc="${esc(f.id)}">Accetta</button><button class="btn btn-secondary btn-small" data-rej="${esc(f.id)}" aria-label="Rifiuta">✕</button></div>`).join('');
    $('#cnt', el).textContent = F.friends.length;
    $('#list', el).innerHTML = F.friends.length ? F.friends.map((f) => `<div class="player">${iconSVG(f.icon, { size: 44 })}<div style="min-width:0;flex:1"><div class="nm">${esc(f.name)}</div>
      ${f.online ? '<span class="tag ok">ONLINE</span>' : '<span class="tag">NON COLLEGATO</span>'}</div><button class="btn btn-secondary btn-small" data-rm="${esc(f.id)}" aria-label="Rimuovi">Rimuovi</button></div>`).join('')
      : '<div class="empty-state">Ancora nessun amico. Scambiatevi il codice amico, oppure premi <b>+ Amico</b> accanto a un giocatore durante una partita.</div>';
    $$('[data-acc],[data-rej]', el).forEach((b) => (b.onclick = async () => {
      try { applyFriends(await api('/friends/respond', { method: 'POST', body: { id: b.dataset.acc || b.dataset.rej, accept: !!b.dataset.acc } })); if (b.dataset.acc) { play('prize'); toast('Nuovo amico aggiunto!'); } }
      catch (er) { toast(er.message, 'error'); loadFriends(); }
    }));
    $$('[data-rm]', el).forEach((b) => (b.onclick = async () => {
      const f = F.friends.find((x) => x.id === b.dataset.rm);
      const ok = await modal({ title: 'Rimuovere amico?', body: `<p style="text-align:center">Vuoi togliere <b>${esc(f?.name || '')}</b> dai tuoi amici?</p>`, actions: [{ label: 'No', value: false }, { label: 'Rimuovi', kind: 'primary', value: true }] });
      if (ok) try { applyFriends(await api('/friends/remove', { method: 'POST', body: { id: b.dataset.rm } })); } catch (er) { toast(er.message, 'error'); }
    }));
  };
  const code = () => F.code || S.user.friendCode;
  $('#copy', el).onclick = async () => { try { await navigator.clipboard.writeText(code()); toast('Codice copiato!'); } catch { toast('Codice amico: ' + code()); } };
  $('#share', el).onclick = async () => {
    const text = `Aggiungimi su TOMBOLA! Apri il gioco, vai su "Amici" e scrivi il mio codice: ${code()}`;
    if (navigator.share) { try { await navigator.share({ title: 'TOMBOLA', text, url: location.origin }); } catch { /* annullato */ } }
    else { try { await navigator.clipboard.writeText(text + ' ' + location.origin); toast('Messaggio copiato!'); } catch { toast(text); } }
  };
  const fc = $('#fc', el);
  fc.oninput = () => { fc.value = fc.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); };
  const add = async () => {
    $('#er', el).textContent = '';
    if (fc.value.length !== 6) { $('#er', el).textContent = 'Il codice amico ha 6 caratteri.'; return; }
    $('#add', el).disabled = true;
    try {
      const r = await api('/friends/request', { method: 'POST', body: { code: fc.value } });
      applyFriends(r); fc.value = ''; play('tick');
      toast(r.status === 'friends' ? 'Ora siete amici!' : 'Richiesta inviata! Quando accetta, lo vedrai nella lista.');
    } catch (er) { $('#er', el).textContent = er.message; play('error'); }
    $('#add', el).disabled = false;
  };
  $('#add', el).onclick = add;
  fc.onkeydown = (e) => { if (e.key === 'Enter') add(); };
  ctx.onFriends = render;
  render(); loadFriends();
  const t = setInterval(loadFriends, 15000);
  return () => { clearInterval(t); ctx.onFriends = null; };
};

screens.lobby = (el) => lobbyScreen(el, ctx);
screens.game = (el) => gameScreen(el, ctx);

// ======================= Sessione e rete =======================
const ctx = { S, go, setUser, walletHTML, backBtn, bindBack, emit, on, toast, modal, friendTag, bindFriend, inviteFriends, onFriends: null };
let netBanner = null, sessionOffs = [];
function startSession() {
  connect();
  loadFriends();
  sessionOffs.forEach((f) => f()); 
  sessionOffs = [
    on('net', ({ connected }) => {
      if (connected) { netBanner?.remove(); netBanner = null; }
      else if (!netBanner) { netBanner = h('<div class="net-banner">Connessione persa · riconnessione in corso…</div>'); document.body.append(netBanner); }
    }),
    on('unauthorized', async () => {
      // il server si è riavviato e ha perso l'accesso: si ripristina l'account e ci si ricollega
      const r = await restoreAccount();
      if (r) { setUser(r.user); disconnect(); startSession(); return; }
      toast('Sessione scaduta: accedi di nuovo.', 'error'); logout();
    }),
    on('user:update', ({ user }) => setUser(user)),
    on('friends:update', (d) => {
      if (d?.request) { toast(`${d.request.name} ti ha chiesto l'amicizia!`); play('tick'); }
      loadFriends();
    }),
    on('friends:invited', async (d) => {
      if (S.room?.room?.code === d.code) return;
      if (S.screen === 'game' && S.room?.room?.state === 'playing') { toast(`${d.fromName} ti invita a giocare: entra con il codice ${d.code}`); return; }
      play('tick');
      const ok = await modal({ title: 'Invito a giocare', body: `<div style="text-align:center"><div style="display:flex;justify-content:center">${iconSVG(d.fromIcon, { size: 70 })}</div>
        <p><b>${esc(d.fromName)}</b> ti invita nella sua partita!</p></div>`, actions: [{ label: 'No, grazie', value: false }, { label: 'Gioca', kind: 'primary', value: true }] });
      if (!ok) return;
      if (S.room) { await emit('room:leave'); S.room = null; }
      joinCode(d.code);
    }),
    on('room:state', (st) => {          // riconnessione: riporta il giocatore nella sua stanza
      S.room = st;
      const want = st.room.state === 'lobby' ? 'lobby' : 'game';
      if (S.screen !== want) go(want); else ctx.refresh?.(st);
    }),
    on('room:closed', ({ reason }) => {
      if (!S.room) return;
      S.room = null;
      if (['lobby', 'game'].includes(S.screen) && reason !== 'finished') { toast('La stanza non è più disponibile.', 'error'); go('menu'); }
    }),
  ];
}
function logout() { F.friends = []; F.incoming = []; F.sent.clear(); F.code = null; parkBackup(); setToken(null); disconnect(); S.user = null; S.room = null; sessionOffs.forEach((f) => f()); go('login'); }

async function boot() {
  decorate();
  try { S.config = await api('/config'); } catch { S.config = { game: { minPlayers: 2, maxPlayers: 90, minCards: 1, maxCards: 6 } }; }
  setupInstall(S.config.demo);
  onInstallChange(() => { if (S.screen === 'menu' && isStandalone()) go('menu'); });
  if (getToken() || hasBackup()) {
    try {
      const { user } = await api('/me');
      setUser(user); startSession();
      return go(user.tutorialDone ? 'menu' : 'tutorial', { first: true });
    } catch (e) { if (e.status === 401) setToken(null); }
  }
  go('login');
}
document.addEventListener('pointerdown', unlockAudio, { once: true });
boot();
