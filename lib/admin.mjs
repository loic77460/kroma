// Kroma : actions réservées à l'administrateur (console), avec la clé serveur Firebase.
// La clé (compte de service) reste dans Netlify : variable FIREBASE_SA = contenu du fichier JSON téléchargé.
// Seul le compte administrateur vérifié peut appeler cette fonction.
import { createRemoteJWKSet, jwtVerify, SignJWT, importPKCS8 } from 'jose';
import { mailKit } from './mail.mjs';
let env = {};

const PROJECT = 'kroma-beta';
const ADMIN = 'loic77460@live.fr', PUBLIC = 'contact@kromapp.fr';
const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const IDT = `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT}`;
const json = (code, body) => new Response(JSON.stringify(body), { status: code, headers: { 'content-type': 'application/json' } });

let cached = null;
async function googleToken() {
  if (cached && cached.exp > Date.now() + 60000) return cached.tok;
  const sa = JSON.parse(env.FIREBASE_SA || 'null');
  if (!sa || !sa.private_key || !sa.client_email) throw Object.assign(new Error('Clé serveur Firebase absente'), { code: 501 });
  const key = await importPKCS8(sa.private_key, 'RS256'), now = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/identitytoolkit https://www.googleapis.com/auth/firebase https://www.googleapis.com/auth/cloud-platform' })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' }).setIssuer(sa.client_email).setAudience('https://oauth2.googleapis.com/token').setIssuedAt(now).setExpirationTime(now + 3600).sign(key);
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) });
  const j = await r.json(); if (!r.ok) throw new Error('Jeton Google refusé : ' + (j.error_description || j.error || r.status));
  cached = { tok: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 }; return cached.tok;
}
async function idt(path, body, method = 'POST') {
  const r = await fetch(IDT + path, { method, headers: { Authorization: 'Bearer ' + await googleToken(), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error((j.error && j.error.message) || 'Erreur ' + r.status); return j;
}

export async function handle(req, e) {
  env = e || {};
  if (req.method !== 'POST') return json(405, { error: 'POST attendu' });
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  let claims; try { ({ payload: claims } = await jwtVerify(token, JWKS, { issuer: `https://securetoken.google.com/${PROJECT}`, audience: PROJECT })); } catch (e) { return json(401, { error: 'Connexion requise' }); }
  if (String(claims.email || '').toLowerCase() !== ADMIN || claims.email_verified !== true) return json(403, { error: 'Réservé à l’administrateur' });
  let body = {}; try { body = await req.json(); } catch (e) { /* */ }
  try {
    if (body.action === 'status') { await googleToken(); return json(200, { ok: true }); }
    // E-mail écrit depuis la console : part au nom de Kroma, les réponses arrivent sur l'adresse publique
    if (body.action === 'mail') {
      const to = String(body.to || '').trim().toLowerCase(), subject = String(body.subject || '').replace(/\s+/g, ' ').trim().slice(0, 150), text = String(body.text || '').trim().slice(0, 8000), quote = String(body.quote || '').trim().slice(0, 2000);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to)) return json(400, { error: 'Adresse du destinataire invalide' });
      if (!subject || !text) return json(400, { error: 'Écris un objet et un message' });
      if (!env.BREVO_API_KEY || !env.MAIL_FROM) return json(503, { error: 'Envoi d’e-mails pas encore configuré dans Cloudflare' });
      if (String(env.MAIL_FROM).trim().toLowerCase() === ADMIN) return json(409, { error: 'L’adresse d’envoi réglée dans Cloudflare (MAIL_FROM) est ton adresse personnelle. Remplace-la par contact@kromapp.fr.' });
      const M = mailKit(env), q = quote ? `<div style="border-left:3px solid #d9d7f3;padding:2px 0 2px 12px;margin:18px 0 0;color:#6b7080;font-size:14px">Votre message :<br>${M.para(quote)}</div>` : '';
      await M.send(to, String(body.name || '').slice(0, 80), subject, M.layout({ pro: 'L’équipe Kroma', title: '', text: M.para(text) + q, btn: '', url: '', foot: `Pour nous répondre, répondez à cet e-mail ou écrivez à ${PUBLIC}.` }), PUBLIC);
      return json(200, { ok: true, from: env.MAIL_FROM });
    }
    if (body.action === 'listUsers') {
      const users = []; let next = '';
      for (let i = 0; i < 20; i++) { const j = await idt(`/accounts:batchGet?maxResults=500${next ? '&nextPageToken=' + encodeURIComponent(next) : ''}`, null, 'GET');
        (j.users || []).forEach((u) => users.push({ uid: u.localId, email: u.email || '', created: +u.createdAt || 0, last: +u.lastLoginAt || 0, verified: !!u.emailVerified, anon: !u.email && !(u.providerUserInfo || []).length }));
        next = j.nextPageToken; if (!next) break; }
      return json(200, { users });
    }
    if (body.action === 'createUser') {
      const email = String(body.email || '').trim().toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json(400, { error: 'E-mail invalide' });
      const ex = await idt('/accounts:lookup', { email: [email] }).catch(() => ({}));
      if (ex.users && ex.users[0]) return json(200, { uid: ex.users[0].localId, existed: true });
      const j = await idt('/accounts', { email, emailVerified: false }); return json(200, { uid: j.localId, existed: false });
    }
    if (body.action === 'deleteUser') {
      const uid = String(body.uid || ''); if (!/^[A-Za-z0-9]{10,128}$/.test(uid)) return json(400, { error: 'Identifiant invalide' });
      if (uid === claims.sub) return json(400, { error: 'Impossible de supprimer ton propre compte administrateur' });
      await idt('/accounts:delete', { localId: uid }); return json(200, { ok: true });
    }
    return json(400, { error: 'Action inconnue' });
  } catch (e) { return json(e.code === 501 ? 501 : 502, { error: String(e.message || e).slice(0, 300) }); }
}
