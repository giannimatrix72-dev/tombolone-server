// Installazione del gioco sulla schermata Home (app web installabile).
let deferred = null;
const listeners = new Set();

export const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const UA = navigator.userAgent;
export const isAndroid = () => /android/i.test(UA);
export const isSamsung = () => /SamsungBrowser/i.test(UA);
// browser interni di altre app (Claude, WhatsApp, Gmail, Facebook, Instagram, Telegram…): lì non si può installare
export const isInApp = () => isAndroid() && (/; wv\)|\bwv\b|FBAN|FBAV|Instagram|Line\/|Telegram|WhatsApp|GSA\//i.test(UA));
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
  // il browser a volte propone l'installazione con qualche secondo di ritardo
  if (!deferred && isAndroid() && !isInApp()) await new Promise((res) => { const t = setTimeout(res, 1500); onInstallChange(() => { clearTimeout(t); res(); }); });
  if (deferred) {
    const e = deferred; deferred = null;
    e.prompt();
    try { await e.userChoice; } catch { /* */ }
    listeners.forEach((f) => f());
    return;
  }
  const icon = '<img src="/assets/icon-192.png" alt="" width="84" height="84" style="border-radius:20px;display:block;margin:0 auto 10px;box-shadow:0 6px 16px rgba(0,0,0,.35)">';
  if (isInApp()) {
    const url = location.origin + '/';
    const intent = `intent://${location.host}/#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`;
    const body = `${icon}<p style="text-align:center">Stai usando il browser interno di un'altra app: da qui non si può installare.</p>
      <p style="text-align:center"><a class="btn btn-gold" href="${intent}" style="text-decoration:none;display:inline-block">Apri in Chrome</a></p>
      ${step(1, 'Premi <b>Apri in Chrome</b> qui sopra.')}
      ${step(2, 'In Chrome premi di nuovo <b>Installa il gioco sul telefono</b>.')}
      <p class="muted" style="text-align:center;font-size:14px">Se non si apre: tocca ⋮ in alto e scegli <b>Apri in Chrome</b> (o "Apri nel browser"), oppure copia l'indirizzo <b>${location.host}</b> in Chrome.</p>`;
    return modal({ title: 'Installa TOMBOLA', body, actions: [{ label: 'Chiudi', value: true }] });
  }
  const body = isIOS()
    ? `${icon}<p style="text-align:center">Su iPhone e iPad si installa da <b>Safari</b>:</p>
       ${step(1, `Tocca il pulsante <b>Condividi</b> ${SHARE} in basso (o in alto su iPad).`)}
       ${step(2, 'Scorri e scegli <b>Aggiungi alla schermata Home</b>.')}
       ${step(3, 'Premi <b>Aggiungi</b>: l\'icona della TOMBOLA compare tra le tue app.')}
       <p class="muted" style="text-align:center;font-size:14px">Se usi Chrome su iPhone: tocca ⋯ o ${SHARE} e poi “Aggiungi alla schermata Home”.</p>`
    : isSamsung() ? `${icon}<p style="text-align:center">Su <b>Samsung Internet</b>:</p>
       ${step(1, 'Tocca il pulsante <b>☰</b> (tre lineette) in basso a destra.')}
       ${step(2, 'Scegli <b>Aggiungi pagina a</b> → <b>Schermata Home</b>.')}
       ${step(3, 'Premi <b>Aggiungi</b>: l\'icona della TOMBOLA compare tra le tue app.')}
       <p class="muted" style="text-align:center;font-size:14px">Con Chrome è ancora più semplice: apri il gioco in Chrome e premi di nuovo questo pulsante.</p>`
    : `${icon}<p style="text-align:center">Per installare il gioco:</p>
       ${step(1, 'Apri il menu del browser <b>⋮</b> in alto a destra.')}
       ${step(2, 'Scegli <b>Installa app</b> oppure <b>Aggiungi a schermata Home</b>.')}
       ${step(3, 'Conferma: l\'icona della TOMBOLA compare tra le tue app.')}`;
  return modal({ title: 'Installa TOMBOLA', body, actions: [{ label: 'Ho capito', kind: 'gold', value: true }] });
}
