import crypto from 'node:crypto';

// Generazione delle cartelle secondo la tombola tradizionale italiana.
// Una "serie" è composta da 6 cartelle che insieme contengono tutti i 90 numeri una sola volta.
// Ogni cartella: 3 righe x 9 colonne, 15 numeri, 5 per riga, 1-3 numeri per colonna,
// colonna 1 = 1-9, colonna 2 = 10-19, ..., colonna 9 = 80-90; numeri crescenti dall'alto verso il basso.

const rnd = (n) => crypto.randomInt(0, n);
export function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }

export const colRange = (c) => (c === 0 ? [1, 9] : c === 8 ? [80, 90] : [c * 10, c * 10 + 9]);
export const colOf = (n) => (n === 90 ? 8 : Math.floor(n / 10));
const COL_SIZES = Array.from({ length: 9 }, (_, c) => colRange(c)[1] - colRange(c)[0] + 1);

// 1) Quanti numeri ha ogni cartella in ogni colonna.
function columnCounts() {
  for (;;) {
    const C = Array.from({ length: 6 }, () => Array(9).fill(1));
    const tot = Array(6).fill(9);
    let ok = true;
    // le colonne con più numeri da distribuire per prime
    const cols = shuffle([...Array(9).keys()]).sort((a, b) => COL_SIZES[b] - COL_SIZES[a]);
    for (const c of cols) {
      for (let extra = COL_SIZES[c] - 6; extra > 0; extra--) {
        const cand = [...Array(6).keys()].filter((t) => C[t][c] < 3 && tot[t] < 15);
        if (!cand.length) { ok = false; break; }
        const min = Math.min(...cand.map((t) => tot[t]));
        const best = cand.filter((t) => tot[t] === min);           // bilancia i totali
        const t = best[rnd(best.length)];
        C[t][c]++; tot[t]++;
      }
      if (!ok) break;
    }
    if (ok && tot.every((x) => x === 15)) return C;
  }
}

// 2) In quali righe stanno i numeri di ogni colonna (5 per riga).
function layoutRows(counts) {
  const order = shuffle([...Array(9).keys()]).sort((a, b) => counts[b] - counts[a]);
  const grid = [Array(9).fill(false), Array(9).fill(false), Array(9).fill(false)];
  const need = [5, 5, 5];
  const remaining = (i) => order.slice(i).reduce((s, c) => s + counts[c], 0);
  function place(i) {
    if (i === order.length) return need.every((x) => x === 0);
    const c = order[i], k = counts[c];
    const combos = { 1: [[0], [1], [2]], 2: [[0, 1], [0, 2], [1, 2]], 3: [[0, 1, 2]] }[k];
    for (const rows of shuffle(combos.map((x) => x.slice()))) {
      if (rows.some((r) => need[r] === 0)) continue;
      rows.forEach((r) => { grid[r][c] = true; need[r]--; });
      // potatura: nessuna riga può chiedere più numeri delle colonne rimaste
      const left = order.length - i - 1;
      if (need.every((x) => x <= left) && need.reduce((a, b) => a + b, 0) === remaining(i + 1) && place(i + 1)) return true;
      rows.forEach((r) => { grid[r][c] = false; need[r]++; });
    }
    return false;
  }
  if (!place(0)) return null;
  return grid;
}

export function generateSeries() {
  for (;;) {
    const C = columnCounts();
    const layouts = C.map(layoutRows);
    if (layouts.some((l) => !l)) continue;
    const cards = layouts.map(() => [Array(9).fill(0), Array(9).fill(0), Array(9).fill(0)]);
    for (let c = 0; c < 9; c++) {
      const [lo, hi] = colRange(c);
      const pool = shuffle(Array.from({ length: hi - lo + 1 }, (_, i) => lo + i));
      let p = 0;
      for (let t = 0; t < 6; t++) {
        const nums = pool.slice(p, p + C[t][c]).sort((a, b) => a - b); p += C[t][c];
        let k = 0;
        for (let r = 0; r < 3; r++) if (layouts[t][r][c]) cards[t][r][c] = nums[k++];
      }
    }
    return cards;
  }
}

// Restituisce `n` cartelle prese da serie complete (nessun numero ripetuto tra le cartelle di una stessa serie).
export function dealCards(n) {
  const out = [];
  while (out.length < n) out.push(...shuffle(generateSeries()).slice(0, n - out.length));
  return out;
}

export function validateCard(rows) {
  const nums = rows.flat().filter(Boolean);
  if (rows.length !== 3 || rows.some((r) => r.length !== 9)) return 'shape';
  if (nums.length !== 15) return 'count';
  if (new Set(nums).size !== 15) return 'dup';
  if (rows.some((r) => r.filter(Boolean).length !== 5)) return 'row';
  for (let c = 0; c < 9; c++) {
    const col = rows.map((r) => r[c]).filter(Boolean);
    if (col.length < 1 || col.length > 3) return 'colcount';
    const [lo, hi] = colRange(c);
    if (col.some((x) => x < lo || x > hi)) return 'range';
    for (let i = 1; i < col.length; i++) if (col[i] <= col[i - 1]) return 'order';
  }
  return null;
}
