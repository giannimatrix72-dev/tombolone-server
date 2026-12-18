import nodemailer from 'nodemailer';
import { ENV } from './config.js';

const transport = ENV.smtpUrl ? nodemailer.createTransport(ENV.smtpUrl) : null;
// Brevo (brevo.com) invia via HTTPS: funziona anche dove le porte SMTP sono bloccate (es. piano gratuito di Render).
const brevoKey = process.env.BREVO_API_KEY || '';
export const mailConfigured = !!(brevoKey || transport);

function parseFrom(from) {
  const m = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from || '');
  return m ? { name: m[1] || 'TOMBOLA', email: m[2] } : { name: 'TOMBOLA', email: from };
}
async function sendBrevo({ to, subject, text, html }) {
  const r = await fetch(process.env.BREVO_API_URL || 'https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': brevoKey, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: parseFrom(ENV.mailFrom), to: [{ email: to }], subject, textContent: text, htmlContent: html }),
  });
  if (!r.ok) throw new Error(`Brevo ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

export async function sendLoginCode(email, code) {
  if (!transport && !brevoKey) {
    console.log(`[email] SMTP non configurato. Codice per ${email}: ${code}`);
    return false;
  }
  const send = brevoKey ? sendBrevo : (m) => transport.sendMail({ from: ENV.mailFrom, ...m });
  await send({
    to: email,
    subject: `Il tuo codice TOMBOLA: ${code}`,
    text: `Ciao! Il tuo codice di accesso a TOMBOLA è ${code}. Scade tra 10 minuti.`,
    html: `<div style="font-family:sans-serif;text-align:center;padding:24px;background:#0f3d2e;color:#fff8e7;border-radius:16px">
      <h1 style="color:#f4c542;letter-spacing:4px">TOMBOLA</h1><p>Il tuo codice di accesso è</p>
      <p style="font-size:40px;font-weight:bold;letter-spacing:10px;color:#f4c542">${code}</p>
      <p style="opacity:.8">Scade tra 10 minuti. Se non hai richiesto tu il codice, ignora questa email.</p></div>`,
  });
  return true;
}
