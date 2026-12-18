// Installazione del gioco sulla schermata Home (app web installabile).
let deferred = null;
const listeners = new Set();

export const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// nella versione di prova (pagina singola) l'installazione non è disponibile
export const canOfferInstall = (demo) => !demo && !isStandalone() && 'serviceWorker' in navigator;
export const onInstallChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

export function setupInstall(demo) {
  if (demo || !('serviceWorker' in navigator) || !window.isSecureContext) return;
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; listeners.forEach((f) => f()); });
  window.addEventListener('appinstalled', () => { deferred = null; listeners.forEach((f) => f()); });
}

const step = (n, html) => `<div class="inst-step"><b>${n}</b><span>${html}</span></div>`;
const SHARE = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="vertical-align:-4px"><path d="M12 3v12M7 8l5-5 5 5"/><rect x="4" y="11" width="16" height="10" rx="2"/></svg>';

// Mostra il pulsante di sistema (Android/computer) o le istruzioni (iPhone, o se il browser non lo propone).
export async function installGame(modal) {
  if (deferred) {
    const e = deferred; deferred = null;
    e.prompt();
    try { await e.userChoice; } catch { /* */ }
    listeners.forEach((f) => f());
    return;
  }
  const icon = '<img src="/assets/icon-192.png" alt="" width="84" height="84" style="border-radius:20px;display:block;margin:0 auto 10px;box-shadow:0 6px 16px rgba(0,0,0,.35)">';
  const body = isIOS()
    ? `${icon}<p style="text-align:center">Su iPhone e iPad si installa da <b>Safari</b>:</p>
       ${step(1, `Tocca il pulsante <b>Condividi</b> ${SHARE} in basso (o in alto su iPad).`)}
       ${step(2, 'Scorri e scegli <b>Aggiungi alla schermata Home</b>.')}
       ${step(3, 'Premi <b>Aggiungi</b>: l\'icona della TOMBOLA compare tra le tue app.')}
       <p class="muted" style="text-align:center;font-size:14px">Se usi Chrome su iPhone: tocca ⋯ o ${SHARE} e poi “Aggiungi alla schermata Home”.</p>`
    : `${icon}<p style="text-align:center">Per installare il gioco:</p>
       ${step(1, 'Apri il menu del browser <b>⋮</b> in alto a destra.')}
       ${step(2, 'Scegli <b>Installa app</b> oppure <b>Aggiungi a schermata Home</b>.')}
       ${step(3, 'Conferma: l\'icona della TOMBOLA compare tra le tue app.')}`;
  return modal({ title: 'Installa TOMBOLA', body, actions: [{ label: 'Ho capito', kind: 'gold', value: true }] });
}
