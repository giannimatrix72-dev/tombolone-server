// Icone originali dei giocatori, disegnate in SVG (viewBox 100x100).
import { iconById, RARITY } from '../shared/catalog.js';

const E = {
  pallina: `<circle cx="50" cy="52" r="30" fill="url(#gBall)"/><circle cx="50" cy="52" r="17" fill="#fff" stroke="#c8102e" stroke-width="4"/>
    <text x="50" y="59" font-size="20" text-anchor="middle" font-family="Lilita One" fill="#0f3d2e">7</text><ellipse cx="40" cy="36" rx="9" ry="5" fill="#fff" opacity=".7"/>`,
  stella: `<path d="M50 14 L60 40 L88 41 L66 58 L74 86 L50 70 L26 86 L34 58 L12 41 L40 40Z" fill="#f4c542" stroke="#b67c0e" stroke-width="3" stroke-linejoin="round"/>
    <path d="M50 24 L56 41 L50 62 L44 41Z" fill="#fff6c9" opacity=".7"/>`,
  cuore: `<path d="M50 84 C20 62 12 46 18 32 C24 18 44 18 50 33 C56 18 76 18 82 32 C88 46 80 62 50 84Z" fill="#d7263d" stroke="#8c0f20" stroke-width="3"/>
    <ellipse cx="33" cy="34" rx="7" ry="4" fill="#fff" opacity=".6" transform="rotate(-30 33 34)"/>`,
  limone: `<ellipse cx="50" cy="55" rx="30" ry="22" fill="#ffd93b" stroke="#c59a00" stroke-width="3" transform="rotate(-20 50 55)"/>
    <path d="M74 40 q8 -4 10 -12" stroke="#c59a00" stroke-width="3" fill="none"/><path d="M58 30 q14 -20 30 -14 q-10 16 -30 14Z" fill="#3fae5a" stroke="#1d6b33" stroke-width="2"/>
    <ellipse cx="40" cy="48" rx="8" ry="4" fill="#fff" opacity=".6" transform="rotate(-20 40 48)"/>`,
  campana: `<path d="M50 18 C34 18 30 34 30 50 C30 62 24 68 20 72 L80 72 C76 68 70 62 70 50 C70 34 66 18 50 18Z" fill="#f4c542" stroke="#a8730a" stroke-width="3"/>
    <circle cx="50" cy="78" r="7" fill="#a8730a"/><path d="M40 14 q10 -8 20 0" stroke="#c8102e" stroke-width="6" fill="none" stroke-linecap="round"/>
    <path d="M38 30 q-4 12 -2 26" stroke="#fff6c9" stroke-width="4" fill="none" stroke-linecap="round" opacity=".7"/>`,
  peperoncino: `<path d="M30 30 C50 30 78 44 80 82 C66 64 40 56 28 40 C24 34 26 30 30 30Z" fill="#e0242f" stroke="#8c0f20" stroke-width="3"/>
    <path d="M30 30 C26 22 30 14 38 14 C36 20 36 24 40 28" fill="#3fae5a" stroke="#1d6b33" stroke-width="2.5"/>
    <path d="M38 36 C50 38 62 46 68 58" stroke="#fff" stroke-width="3" fill="none" opacity=".5" stroke-linecap="round"/>`,
  regalo: `<rect x="20" y="42" width="60" height="40" rx="4" fill="#c8102e" stroke="#7a0a1c" stroke-width="3"/><rect x="16" y="32" width="68" height="14" rx="3" fill="#e23347" stroke="#7a0a1c" stroke-width="3"/>
    <rect x="45" y="32" width="10" height="50" fill="#f4c542"/><path d="M50 32 C38 14 22 22 32 32Z M50 32 C62 14 78 22 68 32Z" fill="#f4c542" stroke="#a8730a" stroke-width="2.5"/>`,
  quadrifoglio: `<g fill="#3fae5a" stroke="#1d6b33" stroke-width="3"><circle cx="38" cy="38" r="15"/><circle cx="62" cy="38" r="15"/><circle cx="38" cy="62" r="15"/><circle cx="62" cy="62" r="15"/></g>
    <circle cx="50" cy="50" r="6" fill="#2b8a45"/><path d="M56 62 q14 18 10 28" stroke="#1d6b33" stroke-width="5" fill="none" stroke-linecap="round"/>`,
  moka: `<path d="M34 50 L66 50 L72 84 L28 84Z" fill="#b8c2c7" stroke="#59656b" stroke-width="3"/><path d="M36 22 L64 22 L68 48 L32 48Z" fill="#d5dde1" stroke="#59656b" stroke-width="3"/>
    <rect x="44" y="14" width="12" height="8" rx="3" fill="#2a2a2a"/><path d="M68 28 q16 4 8 22 L70 50" stroke="#2a2a2a" stroke-width="5" fill="none"/>
    <path d="M32 24 l-8 -6" stroke="#59656b" stroke-width="4" stroke-linecap="round"/><path d="M44 10 q4 -6 0 -10 M54 10 q4 -6 0 -10" stroke="#fff" stroke-width="2" fill="none" opacity=".8"/>`,
  pizza: `<path d="M50 16 L84 80 Q50 92 16 80Z" fill="#f2c26b" stroke="#a8730a" stroke-width="3"/><path d="M50 26 L76 76 Q50 84 24 76Z" fill="#e0452c"/>
    <circle cx="46" cy="52" r="6" fill="#fff6e0"/><circle cx="58" cy="66" r="7" fill="#fff6e0"/><circle cx="38" cy="70" r="5" fill="#fff6e0"/>
    <path d="M52 44 q4 -4 8 0 q-4 4 -8 0Z M40 62 q4 -4 8 0 q-4 4 -8 0Z" fill="#2f9e44"/>`,
  luna: `<path d="M62 14 A36 36 0 1 0 86 64 A28 28 0 1 1 62 14Z" fill="#fff1b8" stroke="#c9a227" stroke-width="3"/><circle cx="40" cy="60" r="4" fill="#e8d48a"/><circle cx="34" cy="44" r="3" fill="#e8d48a"/>
    <path d="M78 22 l2 6 6 2 -6 2 -2 6 -2 -6 -6 -2 6 -2Z" fill="#f4c542"/>`,
  albero: `<path d="M50 10 L74 42 L62 42 L80 64 L64 64 L84 84 L16 84 L36 64 L20 64 L38 42 L26 42Z" fill="#1f7a3f" stroke="#0e3d1f" stroke-width="3" stroke-linejoin="round"/>
    <rect x="44" y="84" width="12" height="8" fill="#7a4b26"/><circle cx="42" cy="50" r="4" fill="#c8102e"/><circle cx="60" cy="58" r="4" fill="#f4c542"/><circle cx="36" cy="74" r="4" fill="#f4c542"/><circle cx="62" cy="76" r="4" fill="#c8102e"/>
    <path d="M50 4 l3 6 7 1 -5 5 1 7 -6 -3 -6 3 1 -7 -5 -5 7 -1Z" fill="#f4c542"/>`,
  pupazzo: `<circle cx="50" cy="66" r="22" fill="#fff" stroke="#9fb6c4" stroke-width="3"/><circle cx="50" cy="34" r="15" fill="#fff" stroke="#9fb6c4" stroke-width="3"/>
    <rect x="36" y="14" width="28" height="8" fill="#222"/><rect x="41" y="4" width="18" height="12" fill="#222"/><path d="M50 36 l12 3 -12 3Z" fill="#f08a24"/>
    <circle cx="45" cy="30" r="2" fill="#222"/><circle cx="55" cy="30" r="2" fill="#222"/><path d="M36 46 h28" stroke="#c8102e" stroke-width="6" stroke-linecap="round"/><circle cx="50" cy="62" r="2.5" fill="#222"/><circle cx="50" cy="72" r="2.5" fill="#222"/>`,
  zucca: `<ellipse cx="50" cy="58" rx="34" ry="28" fill="#f07a1a" stroke="#9c4508" stroke-width="3"/><path d="M50 30 v56 M32 34 q-8 24 0 48 M68 34 q8 24 0 48" stroke="#c55d0e" stroke-width="3" fill="none"/>
    <path d="M48 30 q0 -12 8 -16" stroke="#3a6b22" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M34 52 l8 -6 4 8Z M66 52 l-8 -6 -4 8Z" fill="#3b1d05"/><path d="M34 66 q16 14 32 0 l-6 4 -4 -4 -6 5 -6 -5 -4 4Z" fill="#3b1d05"/>`,
  uovo: `<path d="M50 12 C72 12 82 46 82 62 C82 80 68 90 50 90 C32 90 18 80 18 62 C18 46 28 12 50 12Z" fill="#8fd3f4" stroke="#3b88b0" stroke-width="3"/>
    <path d="M20 54 q10 -8 20 0 t20 0 t20 0" stroke="#f9e24b" stroke-width="7" fill="none"/><path d="M22 70 q9 6 18 0 t18 0 t18 0" stroke="#f47aa8" stroke-width="6" fill="none"/><circle cx="50" cy="34" r="5" fill="#f47aa8"/><circle cx="36" cy="40" r="3" fill="#fff"/><circle cx="64" cy="40" r="3" fill="#fff"/>`,
  mandolino: `<ellipse cx="44" cy="62" rx="22" ry="26" fill="#a8622c" stroke="#5e3112" stroke-width="3" transform="rotate(-35 44 62)"/><circle cx="46" cy="60" r="7" fill="#3b1d05"/>
    <path d="M54 50 L84 18" stroke="#5e3112" stroke-width="8" stroke-linecap="round"/><rect x="80" y="8" width="10" height="16" rx="3" fill="#5e3112" transform="rotate(45 85 16)"/>
    <path d="M38 70 L82 20 M42 72 L84 22" stroke="#f4e3c0" stroke-width="1.2"/>`,
  cornetto: `<path d="M64 14 C78 18 84 34 78 50 C70 72 46 84 24 88 C42 76 56 62 58 46 C60 34 58 22 64 14Z" fill="#d81e33" stroke="#7a0a1c" stroke-width="3"/>
    <path d="M60 18 q-6 -8 2 -10 q12 2 10 10" fill="#f4c542" stroke="#a8730a" stroke-width="2.5"/><path d="M68 26 C72 40 66 58 50 70" stroke="#fff" stroke-width="3" fill="none" opacity=".55" stroke-linecap="round"/>`,
  vesuvio: `<path d="M8 86 L38 36 Q50 30 62 36 L92 86Z" fill="#6b5a4e" stroke="#3a2e26" stroke-width="3"/><path d="M38 36 Q50 30 62 36 L56 46 Q50 42 44 46Z" fill="#e0452c"/>
    <path d="M44 28 C38 16 48 8 54 14 C60 4 74 10 68 22 C76 24 72 34 62 32" fill="#e9e4dc" stroke="#a59a8c" stroke-width="2"/><path d="M8 86 Q50 74 92 86" fill="#2f7fd8" opacity=".6"/>`,
  ferro: `<path d="M26 20 C14 46 18 78 50 84 C82 78 86 46 74 20 L62 22 C70 44 68 68 50 70 C32 68 30 44 38 22Z" fill="#c9d1d6" stroke="#59656b" stroke-width="3"/>
    <g fill="#59656b"><circle cx="30" cy="36" r="2.5"/><circle cx="28" cy="52" r="2.5"/><circle cx="34" cy="66" r="2.5"/><circle cx="70" cy="36" r="2.5"/><circle cx="72" cy="52" r="2.5"/><circle cx="66" cy="66" r="2.5"/></g>`,
  maschera: `<path d="M18 30 C30 22 70 22 82 30 C84 58 70 80 50 86 C30 80 16 58 18 30Z" fill="#fbf7ef" stroke="#2a2a2a" stroke-width="3"/>
    <path d="M30 44 q8 -6 14 2 q-8 6 -14 -2Z M70 44 q-8 -6 -14 2 q8 6 14 -2Z" fill="#2a2a2a"/><path d="M50 46 C56 54 58 62 50 66 C46 62 46 54 50 46Z" fill="#2a2a2a"/>
    <path d="M38 74 q12 6 24 0" stroke="#c8102e" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  corona: `<path d="M14 74 L18 32 L36 52 L50 20 L64 52 L82 32 L86 74Z" fill="#f4c542" stroke="#a8730a" stroke-width="3" stroke-linejoin="round"/><rect x="14" y="74" width="72" height="12" rx="3" fill="#e0a917" stroke="#a8730a" stroke-width="3"/>
    <circle cx="50" cy="62" r="6" fill="#c8102e"/><circle cx="30" cy="66" r="4" fill="#2f7fd8"/><circle cx="70" cy="66" r="4" fill="#3fae5a"/><circle cx="18" cy="30" r="4" fill="#fff6c9"/><circle cx="50" cy="18" r="4" fill="#fff6c9"/><circle cx="82" cy="30" r="4" fill="#fff6c9"/>`,
  tomboliere: `<path d="M22 86 L34 62 M78 86 L66 62" stroke="#6b3d1a" stroke-width="7" stroke-linecap="round"/><rect x="16" y="82" width="68" height="8" rx="3" fill="#8a5426"/>
    <polygon points="50,14 72,24 80,46 72,68 50,76 28,68 20,46 28,24" fill="rgba(255,255,255,.12)" stroke="#d4a531" stroke-width="4"/>
    <path d="M50 14 L50 76 M28 24 L72 68 M72 24 L28 68 M20 46 L80 46" stroke="#d4a531" stroke-width="2" opacity=".7"/>
    <circle cx="40" cy="58" r="7" fill="#fff" stroke="#c8102e" stroke-width="2"/><circle cx="56" cy="62" r="7" fill="#fff" stroke="#1f7a3f" stroke-width="2"/><circle cx="50" cy="50" r="6" fill="#fff" stroke="#c8102e" stroke-width="2"/>
    <path d="M80 46 h10 v14" stroke="#6b3d1a" stroke-width="4" fill="none" stroke-linecap="round"/>`,
  sole: `<g stroke="#e8890c" stroke-width="5" stroke-linecap="round">${Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6; return `<line x1="${50 + Math.cos(a) * 30}" y1="${50 + Math.sin(a) * 30}" x2="${50 + Math.cos(a) * 44}" y2="${50 + Math.sin(a) * 44}"/>`; }).join('')}</g>
    <circle cx="50" cy="50" r="24" fill="#ffc83d" stroke="#e8890c" stroke-width="3"/><circle cx="42" cy="46" r="3" fill="#7a3b00"/><circle cx="58" cy="46" r="3" fill="#7a3b00"/><path d="M40 57 q10 9 20 0" stroke="#7a3b00" stroke-width="3" fill="none" stroke-linecap="round"/>`,
};

const BG = { comune: ['#2e6b52', '#174532'], noncomune: ['#2f8a4e', '#14532d'], rara: ['#2f6fb8', '#16386b'], epica: ['#7a3fb8', '#3d1a6b'], leggendaria: ['#c8102e', '#6b0616'] };

export function iconSVG(id, { size = 64, frame = true } = {}) {
  const icon = iconById(id) || iconById('pallina');
  const [a, b] = BG[icon.rarity];
  const ring = RARITY[icon.rarity].color;
  const uid = 'i' + Math.random().toString(36).slice(2, 8);
  return `<svg class="icon-svg rarity-${icon.rarity}" width="${size}" height="${size}" viewBox="0 0 100 100" aria-label="${icon.name}" role="img">
    <defs><radialGradient id="${uid}bg" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient>
    <radialGradient id="gBall" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#ff6b6b"/><stop offset="1" stop-color="#9c0b22"/></radialGradient></defs>
    ${frame ? `<circle cx="50" cy="50" r="48" fill="url(#${uid}bg)" stroke="${ring}" stroke-width="4"/>` : ''}
    <g transform="translate(50 50) scale(.78) translate(-50 -50)">${E[icon.id] || E.pallina}</g></svg>`;
}
