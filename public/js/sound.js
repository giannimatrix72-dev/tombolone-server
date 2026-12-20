// Effetti sonori sintetizzati con Web Audio (nessun file esterno): legno, campanelle, mandolino.
let ctx = null, master = null;
// quando si esce dal gioco (schermata Home, altra app, telefono bloccato) l'audio si ferma del tutto
let away = typeof document !== 'undefined' && document.hidden;
const state = { enabled: true, volume: 0.7, music: true };

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = state.volume;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended' && !away) ctx.resume();
  return ctx;
}
export function configureSound({ enabled, volume, sound, music }) {
  if (typeof enabled === 'boolean') state.enabled = enabled;
  if (typeof sound === 'boolean') state.enabled = sound;
  if (typeof volume === 'number') state.volume = volume;
  if (typeof music === 'boolean') state.music = music;
  if (master) master.gain.value = state.volume;
  updateMusic();
}
export const unlockAudio = () => { ac(); updateMusic(); };

function noiseBuffer(c, dur) {
  const b = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
function env(g, t, a, peak, dcy) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + dcy);
}
function tone(c, { type = 'sine', freq, t, a = 0.005, peak = 0.3, dcy = 0.3, glideTo, dest = master }) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + a + dcy);
  env(g, t, a, peak, dcy);
  o.connect(g).connect(dest);
  o.start(t); o.stop(t + a + dcy + 0.05);
}
function knock(c, t, freq = 900, peak = 0.25, q = 6) {   // colpo di legno
  const s = c.createBufferSource(); s.buffer = noiseBuffer(c, 0.06);
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain(); env(g, t, 0.002, peak, 0.05);
  s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + 0.08);
}

const SOUNDS = {
  click(c, t) { knock(c, t, 1800, 0.12, 8); tone(c, { freq: 660, t, peak: 0.05, dcy: 0.06, type: 'triangle' }); },
  // il tomboliere che gira: tante palline di legno che si urtano
  spin(c, t, dur = 1.3) {
    const n = Math.round(dur * 26);
    for (let i = 0; i < n; i++) {
      const tt = t + (i / n) * dur + Math.random() * 0.03;
      const envl = Math.sin((i / n) * Math.PI);
      knock(c, tt, 500 + Math.random() * 1400, 0.05 + 0.18 * envl * Math.random(), 4 + Math.random() * 6);
    }
    const s = c.createBufferSource(); s.buffer = noiseBuffer(c, dur);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.06, t + dur * 0.4); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(master); s.start(t);
  },
  pop(c, t) { knock(c, t, 420, 0.35, 3); knock(c, t + 0.07, 900, 0.18, 5); tone(c, { freq: 180, glideTo: 90, t, peak: 0.2, dcy: 0.15 }); },
  whoosh(c, t) {
    const s = c.createBufferSource(); s.buffer = noiseBuffer(c, 0.8);
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(2600, t + 0.7);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.14, t + 0.45); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    s.connect(f).connect(g).connect(master); s.start(t);
  },
  arrive(c, t) {   // campanella
    for (const [m, p] of [[1, 0.22], [2.76, 0.08], [5.4, 0.04]]) tone(c, { freq: 880 * m, t, peak: p, dcy: 1.1 });
  },
  mark(c, t) { knock(c, t, 260, 0.4, 2); tone(c, { freq: 220, glideTo: 140, t, peak: 0.15, dcy: 0.12, type: 'triangle' }); },
  error(c, t) { tone(c, { type: 'square', freq: 196, t, peak: 0.05, dcy: 0.18 }); tone(c, { type: 'square', freq: 165, t: t + 0.12, peak: 0.05, dcy: 0.2 }); },
  // fanfara "a mandolino": note ribattute
  prize(c, t) {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    notes.forEach((f, i) => { for (let k = 0; k < 4; k++) tone(c, { type: 'triangle', freq: f, t: t + i * 0.16 + k * 0.035, peak: 0.12, dcy: 0.05 }); });
    tone(c, { type: 'triangle', freq: 1046.5, t: t + 0.96, peak: 0.2, dcy: 0.9 });
    tone(c, { type: 'sine', freq: 1318.5, t: t + 0.96, peak: 0.1, dcy: 0.9 });
  },
  tombola(c, t) { SOUNDS.prize(c, t); SOUNDS.prize(c, t + 1.2); for (let i = 0; i < 6; i++) SOUNDS.arrive(c, t + 2.4 + i * 0.12); },
  coin(c, t) { tone(c, { freq: 1318.5, t, peak: 0.18, dcy: 0.12, type: 'square' }); tone(c, { freq: 1975.5, t: t + 0.08, peak: 0.15, dcy: 0.5, type: 'square' }); SOUNDS.arrive(c, t + 0.1); },
  tick(c, t) { knock(c, t, 2200, 0.06, 10); },
  start(c, t) { [392, 523.25, 659.25, 783.99].forEach((f, i) => tone(c, { type: 'triangle', freq: f, t: t + i * 0.12, peak: 0.15, dcy: 0.3 })); },
};

export function play(name, ...args) {
  if (!state.enabled) return;
  const c = ac();
  if (!c || !SOUNDS[name]) return;
  try { SOUNDS[name](c, c.currentTime + 0.01, ...args); } catch { /* audio non disponibile */ }
}

// ======================= Canzoncina del menu =======================
// Brano originale per pianoforte, lento e rilassante (fa maggiore, circa 70 bpm):
// la mano sinistra arpeggia gli accordi, la destra canta una melodia semplice; riverbero di stanza.
const EIGHTH = 0.42;                    // durata di un ottavo in secondi
const STEPS = 8;                        // ottavi per accordo
const CHORDS = [                        // [basso, note dell'accordo]
  [41, [57, 60, 64]],   // Fmaj7
  [38, [53, 57, 60]],   // Dm9
  [46, [57, 62, 65]],   // Bbmaj7
  [48, [55, 60, 64]],   // C6
  [45, [55, 60, 64]],   // Am7
  [43, [53, 58, 62]],   // Gm7
  [46, [57, 62, 65]],   // Bbmaj7
  [48, [53, 55, 60]],   // Csus4
];
const MELODY = [        // per ogni accordo: [ottavo di partenza, nota, durata in ottavi]
  [[0, 72, 3], [3, 69, 1], [4, 76, 4]],
  [[0, 74, 4], [4, 72, 2], [6, 69, 2]],
  [[0, 70, 3], [3, 72, 1], [4, 74, 4]],
  [[0, 72, 6], [6, 67, 2]],
  [[0, 69, 3], [3, 72, 1], [4, 76, 4]],
  [[0, 77, 3], [3, 76, 1], [4, 74, 4]],
  [[0, 74, 2], [2, 72, 2], [4, 70, 2], [6, 69, 2]],
  [[0, 65, 4], [4, 64, 4]],
];
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const music = { wanted: false, playing: false, timer: null, next: 0, step: 0, out: null, nodes: [] };

export function setMusicWanted(w) { music.wanted = w; updateMusic(); }
export const musicOn = () => state.music;

// riverbero: risposta all'impulso generata (rumore che si spegne), come una stanza calda
function roomReverb() {
  const len = Math.floor(ctx.sampleRate * 2.6), buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
  }
  const conv = ctx.createConvolver(); conv.buffer = buf;
  return conv;
}

function updateMusic() {
  const should = !away && state.music && music.wanted && ctx && ctx.state === 'running';
  if (should && !music.playing) {
    music.playing = true;
    const now = ctx.currentTime;
    const out = ctx.createGain(); out.gain.setValueAtTime(0.0001, now); out.gain.exponentialRampToValueAtTime(0.5, now + 2);
    const rev = roomReverb(), wet = ctx.createGain(); wet.gain.value = 0.32;
    out.connect(master); out.connect(rev); rev.connect(wet).connect(master);
    music.out = out; music.nodes = [rev, wet];
    music.next = now + 0.2; music.step = 0;
    music.timer = setInterval(schedule, 80);
    schedule();
  } else if (!should && music.playing) {
    music.playing = false;
    clearInterval(music.timer);
    const g = music.out, nodes = music.nodes;
    if (g && ctx) {
      g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setValueAtTime(Math.max(g.gain.value, 0.0001), ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1);
      setTimeout(() => { g.disconnect(); nodes.forEach((n) => n.disconnect()); }, 4000);
    }
    music.out = null; music.nodes = [];
  } else if (!should && !away && ctx && ctx.state === 'suspended' && music.wanted && state.music) {
    ctx.resume().then(updateMusic).catch(() => {});
  }
}

// nota di pianoforte sintetizzata: armonici leggermente stonati (come le corde vere),
// attacco del martelletto, suono che si scurisce e si spegne piano
function piano(t, freq, vel, dest, len = 3) {
  const decay = Math.min(4.5, Math.max(1.4, 3.2 * (262 / freq) ** 0.5)) * Math.min(1.4, 0.6 + len / 6);
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.4;
  f.frequency.setValueAtTime(Math.min(9000, freq * (5 + 6 * vel)), t);
  f.frequency.exponentialRampToValueAtTime(Math.max(300, freq * 1.6), t + decay * 0.6);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vel, t + 0.005);
  g.gain.exponentialRampToValueAtTime(vel * 0.35, t + 0.35);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  f.connect(g).connect(dest);
  const B = 0.0004;
  for (let n = 1; n <= 6; n++) {
    const o = ctx.createOscillator(), og = ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq * n * Math.sqrt(1 + B * n * n);
    if (n === 1) o.detune.value = 1.5;
    const amp = 1 / n ** 1.4, d = decay / (1 + (n - 1) * 0.6);
    og.gain.setValueAtTime(amp, t); og.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(og).connect(f); o.start(t); o.stop(t + d + 0.05);
  }
  // colpo morbido del martelletto
  const s = ctx.createBufferSource(); s.buffer = noiseBuffer(ctx, 0.03);
  const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = Math.min(4000, freq * 4); nf.Q.value = 1;
  const ng = ctx.createGain(); ng.gain.setValueAtTime(vel * 0.25, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
  s.connect(nf).connect(ng).connect(dest); s.start(t); s.stop(t + 0.04);
}

// mano sinistra: basso, quinta, poi le note dell'accordo su e giù
const LEFT = [(r) => r, (r) => r + 7, (r, c) => c[0], (r, c) => c[1], (r, c) => c[2], (r, c) => c[1], (r, c) => c[0], (r) => r + 7];

function schedule() {
  if (!music.playing || !ctx) return;
  while (music.next < ctx.currentTime + 0.5) {
    const t = music.next, s = music.step, dest = music.out;
    const ci = Math.floor(s / STEPS) % CHORDS.length, k = s % STEPS, round = Math.floor(s / (STEPS * CHORDS.length));
    const [root, chord] = CHORDS[ci];
    const human = (Math.random() - 0.5) * 0.02;                 // piccole imperfezioni: suona "suonato a mano"
    piano(t + human, hz(LEFT[k](root, chord)), k === 0 ? 0.2 : 0.085 + Math.random() * 0.02, dest, k === 0 ? 8 : 2);
    // la melodia entra dal secondo accordo del primo giro; nei giri dispari è un'ottava sopra, più leggera
    if (s >= STEPS) {
      for (const [at, note, len] of MELODY[ci]) {
        if (at !== k) continue;
        const up = round % 2 === 1 ? 12 : 0;
        piano(t + 0.012 + human, hz(note + up), up ? 0.13 : 0.17, dest, len);
      }
    }
    music.next += EIGHTH; music.step++;
  }
}

function setAway(a) {
  if (a === away) return;
  away = a;
  if (away) { updateMusic(); ctx?.suspend().catch(() => {}); }
  else if (ctx) ctx.resume().then(updateMusic).catch(() => {});
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => setAway(document.hidden));
  window.addEventListener('pagehide', () => setAway(true));
  window.addEventListener('pageshow', () => setAway(document.hidden));
}
