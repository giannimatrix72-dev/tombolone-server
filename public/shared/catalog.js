// Catalogo condiviso tra server e client (unica fonte di verità per prezzi e oggetti).

export const RARITY = {
  comune:      { label: 'Comune',      price: 200,  color: '#9aa7a0' },
  noncomune:   { label: 'Non comune',  price: 400,  color: '#3fae5a' },
  rara:        { label: 'Rara',        price: 700,  color: '#2f7fd8' },
  epica:       { label: 'Epica',       price: 1200, color: '#9b4fd8' },
  leggendaria: { label: 'Leggendaria', price: 2000, color: '#e8a91c' },
};

// Icone giocatore: acquistabili SOLO con monete. free = disponibile per tutti dall'inizio.
export const ICONS = [
  { id: 'pallina',     name: 'Pallina Fortunata', rarity: 'comune', free: true },
  { id: 'stella',      name: 'Stella Cometa',     rarity: 'comune', free: true },
  { id: 'cuore',       name: 'Cuore Rosso',       rarity: 'comune' },
  { id: 'limone',      name: 'Limone di Sorrento',rarity: 'comune' },
  { id: 'campana',     name: 'Campanella',        rarity: 'comune' },
  { id: 'peperoncino', name: 'Peperoncino',       rarity: 'comune' },
  { id: 'regalo',      name: 'Pacco Regalo',      rarity: 'noncomune' },
  { id: 'quadrifoglio',name: 'Quadrifoglio',      rarity: 'noncomune' },
  { id: 'moka',        name: 'Caffettiera',       rarity: 'noncomune' },
  { id: 'pizza',       name: 'Pizza Margherita',  rarity: 'noncomune' },
  { id: 'luna',        name: 'Luna Napoletana',   rarity: 'noncomune' },
  { id: 'albero',      name: 'Albero di Natale',  rarity: 'rara' },
  { id: 'pupazzo',     name: 'Pupazzo di Neve',   rarity: 'rara' },
  { id: 'zucca',       name: 'Zucca Allegra',     rarity: 'rara' },
  { id: 'uovo',        name: 'Uovo di Pasqua',    rarity: 'rara' },
  { id: 'mandolino',   name: 'Mandolino',         rarity: 'rara' },
  { id: 'cornetto',    name: 'Cornetto Portafortuna', rarity: 'epica' },
  { id: 'vesuvio',     name: 'Vulcano',           rarity: 'epica' },
  { id: 'ferro',       name: 'Ferro di Cavallo',  rarity: 'epica' },
  { id: 'maschera',    name: 'Maschera Bianca',   rarity: 'epica' },
  { id: 'corona',      name: 'Corona d\'Oro',     rarity: 'leggendaria' },
  { id: 'tomboliere',  name: 'Gran Tomboliere',   rarity: 'leggendaria' },
  { id: 'sole',        name: 'Sole del Golfo',    rarity: 'leggendaria' },
];

export const SKIN_PRICE_GEMS = 50;

// Skin delle cartelle: acquistabili SOLO con gemme. Cambiano solo l'aspetto, mai i numeri.
export const SKINS = [
  { id: 'classica',  name: 'Classica',        theme: 'Predefinita', free: true },
  { id: 'natale',    name: 'Notte di Natale', theme: 'Natale' },
  { id: 'inverno',   name: 'Fiocchi di Neve', theme: 'Inverno' },
  { id: 'pasqua',    name: 'Primavera di Pasqua', theme: 'Pasqua' },
  { id: 'halloween', name: 'Notte delle Zucche',  theme: 'Halloween' },
  { id: 'estate',    name: 'Estate in Costiera',  theme: 'Estate' },
  { id: 'golfo',     name: 'Golfo di Napoli',     theme: 'Speciale' },
  { id: 'oro',       name: 'Gran Galà d\'Oro',    theme: 'Speciale' },
  { id: 'carnevale', name: 'Carnevale',           theme: 'Speciale' },
  { id: 'notte',     name: 'Cielo Stellato',      theme: 'Speciale' },
];

export const PRIZES = ['ambo', 'terno', 'quaterna', 'cinquina', 'tombola'];
export const PRIZE_LABEL = { ambo: 'Ambo', terno: 'Terno', quaterna: 'Quaterna', cinquina: 'Cinquina', tombola: 'Tombola' };

export function iconPrice(icon) { return RARITY[icon.rarity].price; }
export const iconById = (id) => ICONS.find((i) => i.id === id);
export const skinById = (id) => SKINS.find((s) => s.id === id);
