// Tomboliere tradizionale su canvas: un tamburo-gabbia in ottone che ruota su un asse orizzontale,
// con la ruota di legno a raggi e la manovella, sostenuto da un cavalletto di legno.
// Dentro ci sono TUTTE le palline non ancora estratte, simulate in 3D (posizione lungo l'asse, altezza, profondità).
// Lo gira solo il computer: nessuna interazione del giocatore.
const W = 300, H = 300;
const C = { x: 152, y: 116 };          // centro del tamburo sullo schermo
const L = 186;                          // lunghezza del tamburo
const R = 84;                           // raggio del tamburo
const K = -0.3;                         // obliquità: i punti più vicini a chi guarda si spostano a sinistra
const BR = 7.2;                         // raggio di una pallina
const IN = R - BR - 3;                  // raggio utile interno
const HALF = L / 2 - BR - 4;            // metà lunghezza utile
const RIBS = 16;
const MOUTH = { x: C.x + L / 2 + 22, y: C.y + R + 52 };

const pal = (n) => ['#c8102e', '#1f7a3f', '#d39b12'][Math.floor((n === 90 ? 89 : n) / 10) % 3];
const rnd = (a, b) => a + Math.random() * (b - a);

export class Tomboliere {
  constructor(canvas) {
    this.cv = canvas; this.cx = canvas.getContext('2d');
    this.theta = 0; this.omega = 0.35; this.target = 0.35;
    this.balls = []; this.exiting = null; this.available = [];
    this.sprites = {};
    this.running = true; this.last = performance.now();
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvas);
    this.resize();
    this.setAvailable(Array.from({ length: 90 }, (_, i) => i + 1));
    requestAnimationFrame((t) => this.loop(t));
  }
  destroy() { this.running = false; this.ro.disconnect(); }

  resize() {
    const r = this.cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cv.width = Math.max(1, Math.round(r.width * dpr)); this.cv.height = Math.max(1, Math.round(r.height * dpr));
    this.scale = Math.min(this.cv.width / W, this.cv.height / H);
    this.ox = (this.cv.width - W * this.scale) / 2; this.oy = (this.cv.height - H * this.scale) / 2;
    this.sprites = {};
  }

  // Nel tamburo ci sono esattamente i numeri non ancora estratti.
  setAvailable(nums) {
    this.available = nums.slice();
    const keep = new Set(nums);
    this.balls = this.balls.filter((b) => keep.has(b.n));
    const have = new Set(this.balls.map((b) => b.n));
    for (const n of nums) if (!have.has(n)) {
      const a = rnd(Math.PI * 0.15, Math.PI * 0.85), d = rnd(0, IN * 0.9);     // sul fondo del tamburo
      this.balls.push({ n, x: rnd(-HALF, HALF), y: Math.sin(a) * d, z: Math.cos(a) * d, vx: 0, vy: 0, vz: 0, rot: rnd(0, 6) });
    }
  }

  /** Fa girare il tamburo e fa uscire la pallina `n`. Risolve con la posizione (pixel client) della bocca d'uscita. */
  extract(n, spinMs = 1300) {
    return new Promise((resolve) => {
      this.target = 7.5;
      setTimeout(() => {
        this.target = 0.35;
        let b = this.balls.find((x) => x.n === n);
        if (!b) b = { n, x: HALF * 0.6, y: IN, z: 0, vx: 0, vy: 0, vz: 0, rot: 0 };
        this.balls = this.balls.filter((x) => x !== b);
        const from = this.project(b.x, b.y, b.z);
        this.exiting = { b, t0: performance.now(), from, dur: 650, resolve };
      }, spinMs);
    });
  }

  mouthClient() {
    const r = this.cv.getBoundingClientRect(), k = r.width / this.cv.width;
    return { x: r.left + (this.ox + MOUTH.x * this.scale) * k, y: r.top + (this.oy + MOUTH.y * this.scale) * k, size: 2 * BR * this.scale * k };
  }

  project(x, y, z) { return { x: C.x + x + K * z, y: C.y + y - z * 0.12, s: 1 + z / (R * 4.5) }; }

  step(dt) {
    this.omega += (this.target - this.omega) * Math.min(1, dt * 2.2);
    this.theta += this.omega * dt;
    const g = 520, w = this.omega, spinning = w > 2;
    for (const b of this.balls) {
      b.vy += g * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      const d = Math.hypot(b.y, b.z);
      if (d > IN) {
        const ny = b.y / d, nz = b.z / d;
        b.y = ny * IN; b.z = nz * IN;
        const vn = b.vy * ny + b.vz * nz;
        // velocità della parete in quel punto: la gabbia trascina le palline
        const wy = w * nz * IN, wz = -w * ny * IN;
        let ty = b.vy - vn * ny, tz = b.vz - vn * nz;
        ty += (wy - ty) * 0.3; tz += (wz - tz) * 0.3;
        const bounce = vn > 0 ? vn * (0.25 + (spinning ? Math.random() * 0.5 : 0)) : 0;
        b.vy = ty - ny * bounce; b.vz = tz - nz * bounce;
        if (spinning) b.vx += rnd(-40, 40);
      }
      if (b.x > HALF) { b.x = HALF; b.vx = -Math.abs(b.vx) * 0.4; }
      if (b.x < -HALF) { b.x = -HALF; b.vx = Math.abs(b.vx) * 0.4; }
      b.vx *= 0.995;
      b.rot += (Math.abs(b.vy) + Math.abs(b.vx)) * dt / BR;
    }
    // urti tra palline (3D)
    const n = this.balls.length, min = BR * 2, min2 = min * min;
    for (let i = 0; i < n; i++) {
      const a = this.balls[i];
      for (let j = i + 1; j < n; j++) {
        const b = this.balls[j];
        const dx = b.x - a.x; if (dx > min || dx < -min) continue;
        const dy = b.y - a.y, dz = b.z - a.z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= min2 || d2 < 1e-6) continue;
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d, push = (min - d) / 2;
        a.x -= nx * push; a.y -= ny * push; a.z -= nz * push;
        b.x += nx * push; b.y += ny * push; b.z += nz * push;
        const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny + (b.vz - a.vz) * nz;
        if (rv < 0) { const j2 = -rv * 0.55; a.vx -= j2 * nx; a.vy -= j2 * ny; a.vz -= j2 * nz; b.vx += j2 * nx; b.vy += j2 * ny; b.vz += j2 * nz; }
      }
    }
    if (this.exiting) {
      const e = this.exiting, t = Math.min(1, (performance.now() - e.t0) / e.dur);
      const hatch = { x: C.x + L / 2 - 14 + K * 10, y: C.y + R + 2 };
      const ease = t * t * (3 - 2 * t);
      if (ease < 0.45) { const u = ease / 0.45; e.p = { x: e.from.x + (hatch.x - e.from.x) * u, y: e.from.y + (hatch.y - e.from.y) * u, s: e.from.s + (1.1 - e.from.s) * u }; }
      else { const u = (ease - 0.45) / 0.55; e.p = { x: hatch.x + (MOUTH.x - hatch.x) * u, y: hatch.y + (MOUTH.y - hatch.y) * u * u, s: 1.1 + 0.25 * u }; }
      e.b.rot += dt * 10;
      if (t >= 1) { this.exiting = null; this.available = this.available.filter((x) => x !== e.b.n); e.resolve(this.mouthClient()); }
    }
  }

  loop(t) {
    if (!this.running) return;
    const dt = Math.min(0.033, (t - this.last) / 1000); this.last = t;
    for (let i = 0; i < 3; i++) this.step(dt / 3);
    this.draw();
    requestAnimationFrame((tt) => this.loop(tt));
  }

  // pallina pre-disegnata (sfumature), poi il numero sopra
  sprite(color, px) {
    const key = color + px;
    if (this.sprites[key]) return this.sprites[key];
    const c = document.createElement('canvas'); c.width = c.height = px * 2 + 4;
    const g = c.getContext('2d'), m = px + 2;
    const gr = g.createRadialGradient(m - px * 0.35, m - px * 0.4, px * 0.1, m, m, px);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.55, '#f6ecd6'); gr.addColorStop(1, '#b49c74');
    g.fillStyle = gr; g.beginPath(); g.arc(m, m, px, 0, Math.PI * 2); g.fill();
    g.strokeStyle = color; g.lineWidth = Math.max(1, px * 0.24); g.beginPath(); g.arc(m, m, px * 0.7, 0, Math.PI * 2); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.ellipse(m - px * 0.35, m - px * 0.45, px * 0.28, px * 0.16, -0.5, 0, Math.PI * 2); g.fill();
    return (this.sprites[key] = c);
  }

  ball(sx, sy, s, n, rot, shade = 0) {
    const c = this.cx, k = this.scale, r = BR * s, px = Math.max(3, Math.round(r * k));
    const img = this.sprite(pal(n), px);
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    const X = this.ox + sx * k, Y = this.oy + sy * k;
    c.drawImage(img, X - px - 2, Y - px - 2);
    if (px >= 6) {
      c.translate(X, Y); c.rotate(Math.sin(rot) * 0.6);
      c.fillStyle = '#1b2a22'; c.font = `900 ${Math.round(px * (n > 9 ? 0.78 : 0.95))}px Nunito, sans-serif`;
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(n, 0, px * 0.06);
    }
    c.restore();
    if (shade > 0) { c.fillStyle = `rgba(10,30,20,${shade})`; c.beginPath(); c.arc(sx, sy, r, 0, Math.PI * 2); c.fill(); }
  }

  ring(x0, front, color, width) {   // anello del tamburo alla posizione x0 lungo l'asse
    const c = this.cx;
    c.strokeStyle = color; c.lineWidth = width;
    c.beginPath();
    const a0 = front ? -Math.PI / 2 : Math.PI / 2;
    for (let i = 0; i <= 40; i++) {
      const a = a0 + (i / 40) * Math.PI, y = R * Math.sin(a), z = R * Math.cos(a);
      const p = this.project(x0, y, z);
      i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y);
    }
    c.stroke();
  }

  draw() {
    const c = this.cx;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.cv.width, this.cv.height);
    c.setTransform(this.scale, 0, 0, this.scale, this.ox, this.oy);
    const wood = c.createLinearGradient(0, 160, 0, 290); wood.addColorStop(0, '#a5672f'); wood.addColorStop(1, '#5a3014');
    const brass = c.createLinearGradient(0, C.y - R, 0, C.y + R); brass.addColorStop(0, '#fff0b0'); brass.addColorStop(0.35, '#e0b445'); brass.addColorStop(1, '#8a6a1c');
    const leftEnd = this.project(-L / 2, 0, 0), rightEnd = this.project(L / 2, 0, 0);

    // ombra e base
    c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(C.x, 284, 140, 11, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = wood; c.beginPath(); c.roundRect ? c.roundRect(C.x - 132, 266, 264, 18, 6) : c.rect(C.x - 132, 266, 264, 18); c.fill();
    c.fillStyle = '#f4c542'; c.fillRect(C.x - 122, 271, 244, 2.5);
    // cavalletti (dietro)
    c.strokeStyle = '#5a3014'; c.lineWidth = 9; c.lineCap = 'round';
    for (const e of [leftEnd, rightEnd]) { c.beginPath(); c.moveTo(e.x + 6, e.y - 4); c.lineTo(e.x + 40, 268); c.stroke(); }
    // fondo del tamburo: interno scuro del disco destro
    c.fillStyle = '#3b2210';
    c.beginPath(); c.ellipse(rightEnd.x, rightEnd.y, Math.abs(K) * R + 2, R + 2, 0, 0, Math.PI * 2); c.fill();
    // metà posteriore della gabbia
    for (const x0 of [-L / 2, -L / 6, L / 6, L / 2]) this.ring(x0, false, '#7a5d18', 3);
    const ribs = [];
    for (let i = 0; i < RIBS; i++) { const a = this.theta + (i / RIBS) * Math.PI * 2; ribs.push({ y: R * Math.sin(a), z: R * Math.cos(a) }); }
    c.lineWidth = 2;
    for (const r of ribs) if (r.z < 0) {
      const a = this.project(-L / 2, r.y, r.z), b = this.project(L / 2, r.y, r.z);
      c.strokeStyle = 'rgba(160,120,40,.75)'; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
    }
    // palline, dalla più lontana alla più vicina
    const shown = this.balls.map((b) => ({ b, p: this.project(b.x, b.y, b.z) })).sort((u, v) => u.b.z - v.b.z);
    for (const { b, p } of shown) this.ball(p.x, p.y, p.s, b.n, b.rot, b.z < 0 ? Math.min(0.35, -b.z / R * 0.4) : 0);
    // vetro: riflesso
    const glass = c.createLinearGradient(0, C.y - R, 0, C.y + R);
    glass.addColorStop(0, 'rgba(255,255,255,.16)'); glass.addColorStop(0.3, 'rgba(255,255,255,0)'); glass.addColorStop(1, 'rgba(0,0,0,.12)');
    c.fillStyle = glass;
    c.beginPath(); { const a = this.project(-L / 2, -R, 0), b = this.project(L / 2, -R, 0), d = this.project(L / 2, R, 0), e = this.project(-L / 2, R, 0); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.lineTo(d.x, d.y); c.lineTo(e.x, e.y); } c.fill();
    // metà anteriore: stecche in ottone
    for (const r of ribs) if (r.z >= 0) {
      const a = this.project(-L / 2, r.y, r.z), b = this.project(L / 2, r.y, r.z);
      c.strokeStyle = brass; c.lineWidth = 2.6; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
      c.strokeStyle = 'rgba(255,248,200,.5)'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(a.x, a.y - 0.8); c.lineTo(b.x, b.y - 0.8); c.stroke();
    }
    for (const x0 of [-L / 6, L / 6]) this.ring(x0, true, brass, 3.2);
    this.ring(L / 2, true, brass, 5);
    // sportello d'uscita in basso
    { const p = this.project(L / 2 - 14, R, 6); c.fillStyle = '#6b4a10'; c.beginPath(); c.ellipse(p.x, p.y, 10, 4, 0, 0, Math.PI * 2); c.fill(); }
    // scivolo d'uscita
    c.fillStyle = '#c99a35'; c.strokeStyle = '#6b4a10'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(C.x + L / 2 - 26, C.y + R + 2); c.lineTo(C.x + L / 2 - 2, C.y + R + 2);
    c.lineTo(MOUTH.x + 14, MOUTH.y + 6); c.lineTo(MOUTH.x - 14, MOUTH.y + 10); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#8a6a1c'; c.beginPath(); c.ellipse(MOUTH.x, MOUTH.y + 8, 15, 5, 0, 0, Math.PI * 2); c.fill();

    // LA RUOTA: disco di legno a raggi sul lato sinistro, gira con il tamburo
    const hub = leftEnd, rx = Math.abs(K) * R + 6, ry = R + 6;
    c.lineWidth = 9; c.strokeStyle = '#7a4520';
    c.beginPath(); c.ellipse(hub.x, hub.y, rx, ry, 0, 0, Math.PI * 2); c.stroke();
    c.lineWidth = 2; c.strokeStyle = '#c98a48';
    c.beginPath(); c.ellipse(hub.x, hub.y, rx - 2.5, ry - 2.5, 0, 0, Math.PI * 2); c.stroke();
    c.lineWidth = 5; c.strokeStyle = '#8a5426';
    for (let i = 0; i < 6; i++) {
      const a = -this.theta + (i / 6) * Math.PI * 2;      // vista dall'esterno: senso opposto
      c.beginPath(); c.moveTo(hub.x, hub.y); c.lineTo(hub.x + Math.cos(a) * (rx - 4), hub.y + Math.sin(a) * (ry - 4)); c.stroke();
    }
    // chiodini d'ottone sul cerchio
    c.fillStyle = '#f4c542';
    for (let i = 0; i < 12; i++) { const a = -this.theta + (i / 12) * Math.PI * 2; c.beginPath(); c.arc(hub.x + Math.cos(a) * rx, hub.y + Math.sin(a) * ry, 1.6, 0, Math.PI * 2); c.fill(); }
    // mozzo, asse e manovella
    c.fillStyle = '#4a2a10'; c.beginPath(); c.arc(hub.x, hub.y, 8, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#f4c542'; c.beginPath(); c.arc(hub.x, hub.y, 4, 0, Math.PI * 2); c.fill();
    const ax = hub.x - 18;
    c.strokeStyle = '#9aa3a8'; c.lineWidth = 4; c.beginPath(); c.moveTo(hub.x, hub.y); c.lineTo(ax, hub.y); c.stroke();
    const ca = -this.theta, hx = ax + Math.cos(ca) * 5, hy = hub.y + Math.sin(ca) * 26;
    c.strokeStyle = '#3d220c'; c.lineWidth = 5; c.beginPath(); c.moveTo(ax, hub.y); c.lineTo(hx, hy); c.stroke();
    c.strokeStyle = '#c8102e'; c.lineWidth = 6; c.beginPath(); c.moveTo(hx, hy); c.lineTo(hx - 12, hy); c.stroke();
    // cavalletti (davanti)
    c.strokeStyle = wood; c.lineWidth = 11;
    for (const e of [leftEnd, rightEnd]) { c.beginPath(); c.moveTo(e.x, e.y); c.lineTo(e.x - 34, 270); c.stroke(); }
    c.fillStyle = '#f4c542'; for (const e of [leftEnd, rightEnd]) { c.beginPath(); c.arc(e.x, e.y, 4, 0, Math.PI * 2); c.fill(); }

    if (this.exiting?.p) this.ball(this.exiting.p.x, this.exiting.p.y, this.exiting.p.s, this.exiting.b.n, this.exiting.b.rot);
  }
}
