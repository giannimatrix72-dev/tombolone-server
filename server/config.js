import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const gameFile = process.env.GAME_CONFIG || path.join(root, 'config', 'game.json');

// Valori pubblici (non segreti) salvabili nel repository: config/public.json
function readJson(name) { try { return JSON.parse(fs.readFileSync(path.join(root, 'config', name), 'utf8')); } catch { return {}; } }
function readPublic() {
  try { return JSON.parse(fs.readFileSync(path.join(root, 'config', 'public.json'), 'utf8')); } catch { return {}; }
}
const PUB = readPublic();

function readAdminHash() {
  try {
    const h = JSON.parse(fs.readFileSync(process.env.ADMIN_CODE_FILE || path.join(root, 'config', 'admin.json'), 'utf8')).codeSha256;
    return /^[0-9a-f]{64}$/i.test(h || '') ? h.toLowerCase() : '';
  } catch { return ''; }
}

// Configurazione di gioco modificabile (premi, tempi, limiti) in config/game.json.
export const GAME = JSON.parse(fs.readFileSync(gameFile, 'utf8'));

export const ENV = {
  port: Number(process.env.PORT || 3000),
  root,
  dbFile: process.env.DB_FILE || path.join(root, 'data', 'tombola.db'),
  production: process.env.NODE_ENV === 'production',
  googleClientId: process.env.GOOGLE_CLIENT_ID || PUB.googleClientId || '',
  appleClientId: process.env.APPLE_CLIENT_ID || PUB.appleClientId || '',          // Services ID di "Sign in with Apple"
  appleRedirectUri: process.env.APPLE_REDIRECT_URI || PUB.appleRedirectUri || '',
  smtpUrl: process.env.SMTP_URL || '',                        // es. smtps://user:pass@smtp.example.com:465
  mailFrom: process.env.MAIL_FROM || PUB.mailFrom || 'TOMBOLA <no-reply@tombola.local>',
  // Senza SMTP, fuori produzione, il codice email viene mostrato nella risposta (solo per sviluppo/test).
  // Email degli amministratori (separate da virgola): monete e gemme infinite.
  adminEmails: (process.env.ADMIN_EMAILS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean),
  // Codice segreto per attivare la modalità admin dalle Impostazioni (vuoto = disattivato).
  adminCode: (process.env.ADMIN_CODE || '').trim().toUpperCase(),
  // Impronta del codice admin salvata nel repository (config/admin.json): se c'è, ha la precedenza su ADMIN_CODE.
  // Chiave che firma le copie di sicurezza degli account (vedi db.js: makeBackup/restoreBackup)
  backupSecret: process.env.BACKUP_SECRET || readJson('backup-secret.json').secret || '',
  adminCodeSha256: process.env.ADMIN_CODE_SHA256 || readAdminHash(),
  // Accesso come ospite, senza email (utile se SMTP non è configurato). ALLOW_GUEST=0 per disattivarlo.
  allowGuest: process.env.ALLOW_GUEST !== '0',
  devEmailCodes: process.env.DEV_EMAIL_CODES ? process.env.DEV_EMAIL_CODES === '1' : process.env.NODE_ENV !== 'production',
};
