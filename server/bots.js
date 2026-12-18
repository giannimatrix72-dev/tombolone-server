import { ICONS } from '../public/shared/catalog.js';
import { shuffle } from './cards.js';

const NAMES = ['Nonna Carmela', 'Zio Gennaro', 'Donna Rosetta', 'Peppino', 'Totonno', 'Nunziatina', 'Ciro', 'Assunta',
  'Zia Concetta', 'Salvatore', 'Mimì', 'Carmeniello', 'Teresina', 'Don Vincenzo', 'Lucia', 'Pasqualino', 'Filomena',
  'Gaetano', 'Rafiluccio', 'Annarella', 'Zi\' Tore', 'Cuncettina', 'Biagio', 'Immacolata', 'Gigino', 'Titina',
  'Nicola', 'Rosaria', 'Michelino', 'Agata', 'Antonietta', 'Ninuccio', 'Marisa', 'Enzuccio', 'Graziella', 'Tonino',
  'Lella', 'Ferdinando', 'Patrizia', 'Sasà'];

export function botIdentities(n, taken = new Set()) {
  const names = shuffle(NAMES.slice());
  const out = [];
  for (let i = 0; out.length < n; i++) {
    const base = names[i % names.length];
    const round = Math.floor(i / names.length);
    const name = round ? `${base} ${round + 1}` : base;
    if (taken.has(name)) continue;
    taken.add(name);
    out.push({ name, icon: ICONS[(i * 7 + 3) % ICONS.length].id });
  }
  return out;
}

// Nomi utente "da giocatore online" per la ricerca partita: niente scritta BOT, aspetto da persona vera.
const FIRST = ['marco', 'giusy', 'ciro', 'ale', 'fede', 'sara', 'luca', 'anna', 'peppe', 'vale', 'gianni', 'rosa', 'enzo', 'mary',
  'tonio', 'chiara', 'salvo', 'ilaria', 'nico', 'franca', 'dario', 'marta', 'gigi', 'lucia', 'raffa', 'teresa', 'mimmo', 'sabri',
  'pino', 'elena', 'carmine', 'nunzia', 'paolo', 'titti', 'vince', 'lory', 'gennaro', 'manu', 'tore', 'betta'];
const LAST = ['esposito', 'russo', 'romano', 'deluca', 'coppola', 'ferrara', 'gallo', 'conte', 'rizzo', 'amato', 'greco', 'longo'];
const PLACES = ['napoli', 'na', 'sorrento', 'caserta', 'salerno', 'pozzuoli', 'ischia', 'roma', 'bari', 'torino', 'milano', 'palermo'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const STYLES = [
  () => `${pick(FIRST)}${Math.floor(Math.random() * 90) + 10}`,
  () => `${cap(pick(FIRST))}_${pick(PLACES)}`,
  () => `${cap(pick(FIRST))} ${cap(pick(LAST))}`,
  () => `${pick(FIRST)}.${pick(LAST)}`,
  () => `${cap(pick(FIRST))}${pick(['', '', 'x', 'ina', 'uccio'])}`,
  () => `${pick(['la', 'il', 'zio', 'nonna', 're'])}_${pick(FIRST)}`,
  () => `${cap(pick(FIRST))}${Math.floor(Math.random() * 30) + 70}`,
  () => `${pick(FIRST)}_tombola`,
];
export function onlineIdentities(n, taken = new Set()) {
  const out = [];
  for (let guard = 0; out.length < n && guard < n * 50; guard++) {
    const name = pick(STYLES)().slice(0, 16);
    if (taken.has(name.toLowerCase())) continue;
    taken.add(name.toLowerCase());
    // molti hanno le icone gratuite, qualcuno ne ha comprate altre: come i giocatori veri
    const icon = Math.random() < 0.45 ? pick(['pallina', 'stella']) : pick(ICONS).id;
    out.push({ name, icon });
  }
  return out;
}
