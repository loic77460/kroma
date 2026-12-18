// Kroma : e-mails de réservation (confirmation, nouvelle réservation, annulation) envoyés par Brevo.
// La clé Brevo reste sur le serveur (variable BREVO_API_KEY dans Netlify). Le contenu des e-mails
// est lu dans la base avec les droits de la personne connectée : rien n'est pris tel quel du navigateur.
import { createRemoteJWKSet, jwtVerify } from 'jose';

const PROJECT = 'kroma-beta';
const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const FS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hm = (m) => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
const day = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
const json = (code, body) => new Response(JSON.stringify(body), { status: code, headers: { 'content-type': 'application/json' } });

// Valeurs Firestore (format REST) -> objet simple
const val = (v) => v == null ? null : 'stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : 'booleanValue' in v ? v.booleanValue
  : 'mapValue' in v ? obj(v.mapValue.fields || {}) : 'arrayValue' in v ? (v.arrayValue.values || []).map(val) : null;
const obj = (f) => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, val(v)]));
async function readDoc(path, token) {
  const r = await fetch(`${FS}/${path}`, { headers: token ? { Authorization: 'Bearer ' + token } : {} });
  if (!r.ok) return null;
  const j = await r.json(); return obj(j.fields);
}

const layout = (title, body, site) => `<!doctype html><html lang="fr"><body style="margin:0;background:#f4f4f7;font-family:Arial,Helvetica,sans-serif;color:#1f2330">
<div style="max-width:560px;margin:0 auto;padding:24px 16px"><div style="background:#fff;border-radius:14px;padding:24px">
<h1 style="font-size:20px;margin:0 0 12px">${esc(title)}</h1>${body}</div>
<p style="font-size:12px;color:#6b7080;text-align:center;margin:14px 0 0">${esc(site || '')} · réservations avec Kroma</p></div></body></html>`;
const recap = (b, cfg) => `<p style="background:#f4f4f7;border-radius:10px;padding:12px 14px;margin:12px 0;line-height:1.6"><b>${esc(b.serviceName)}</b><br>${esc(day(b.date))} à ${hm(b.start)}<br>${esc([cfg.adr, cfg.ville].filter(Boolean).join(', '))}</p>`;

async function send(to, toName, subject, html, replyTo) {
  const key = process.env.BREVO_API_KEY, from = process.env.MAIL_FROM;
  if (!key || !from) throw new Error('Brevo non configuré');
  const r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: { name: process.env.MAIL_NAME || 'Kroma', email: from }, to: [{ email: to, name: toName || undefined }], subject, htmlContent: html, ...(replyTo ? { replyTo: { email: replyTo } } : {}) }) });
  if (!r.ok) throw new Error('Brevo ' + r.status + ' ' + (await r.text()).slice(0, 200));
}

export default async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'POST attendu' });
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  let claims;
  try { ({ payload: claims } = await jwtVerify(token, JWKS, { issuer: `https://securetoken.google.com/${PROJECT}`, audience: PROJECT })); }
  catch (e) { return json(401, { error: 'Connexion requise' }); }
  let body = {}; try { body = await req.json(); } catch (e) { /* */ }
  const id = String(body.booking || ''), type = String(body.type || '');
  if (type === 'selftest') { try { await send(process.env.MAIL_FROM, 'Kroma', 'Kroma : test des e-mails', layout('Test réussi', '<p>Les e-mails de Kroma partent bien via Brevo.</p>', 'Kroma')); return json(200, { ok: true }); } catch (e) { return json(500, { error: String(e.message) }); } } // TEMP
  if (!/^[A-Za-z0-9]{10,40}$/.test(id) || !['booking', 'cancel'].includes(type)) return json(400, { error: 'Demande invalide' });
  const b = await readDoc('bookings/' + id, token); // lisible seulement par le client et le pro du rendez-vous
  if (!b) return json(404, { error: 'Rendez-vous introuvable' });
  const site = await readDoc('sites/' + encodeURIComponent(b.site)); const cfg = (site && site.cfg) || {};
  const caller = claims.sub, isClient = caller === b.client, isPro = caller === b.owner;
  if (!isClient && !isPro) return json(403, { error: 'Accès refusé' });
  const nom = cfg.nom || b.siteName || 'Votre professionnel', proMail = cfg.mail, client = [b.firstName, b.lastName].filter(Boolean).join(' ');
  const url = `${new URL(req.url).origin}/${b.site}`, sent = [];
  try {
    if (type === 'booking' && b.status === 'confirmed') {
      if (b.email) { await send(b.email, client, `Rendez-vous confirmé chez ${nom}`, layout(`C’est noté, ${b.firstName || ''} !`, `<p>Votre rendez-vous chez <b>${esc(nom)}</b> est confirmé.</p>${recap(b, cfg)}<p>Pour le déplacer ou l’annuler, rendez-vous dans « Mes RDV » sur <a href="${esc(url)}">${esc(url.replace(/^https?:\/\//, ''))}</a>${cfg.tel ? ` ou appelez le ${esc(cfg.tel)}` : ''}.</p>`, nom), proMail); sent.push('client'); }
      if (proMail) { await send(proMail, nom, `Nouveau rendez-vous : ${client}, ${day(b.date)} à ${hm(b.start)}`, layout('Nouveau rendez-vous en ligne', `<p><b>${esc(client)}</b> a réservé sur votre site.</p>${recap(b, cfg)}<p>${esc(b.phone || '')}${b.email ? ' · ' + esc(b.email) : ''}</p>${b.note ? `<p>💬 ${esc(b.note)}</p>` : ''}<p>Il apparaît dans votre agenda Kroma.</p>`, nom), b.email || undefined); sent.push('pro'); }
    }
    if (type === 'cancel' && b.status === 'cancelled') {
      if (isClient && proMail) { await send(proMail, nom, `Annulation : ${client}, ${day(b.date)} à ${hm(b.start)}`, layout('Rendez-vous annulé par le client', `<p><b>${esc(client)}</b> a annulé son rendez-vous.</p>${recap(b, cfg)}<p>Le créneau est de nouveau libre en ligne.</p>`, nom)); sent.push('pro'); }
      if (b.email) { await send(b.email, client, `Rendez-vous annulé chez ${nom}`, layout('Votre rendez-vous est annulé', `<p>${isPro ? `<b>${esc(nom)}</b> a dû annuler votre rendez-vous.` : 'Votre annulation est bien prise en compte.'}</p>${recap(b, cfg)}<p>Pour reprendre un rendez-vous : <a href="${esc(url)}">${esc(url.replace(/^https?:\/\//, ''))}</a></p>`, nom), proMail); sent.push('client'); }
    }
  } catch (e) { return json(502, { error: 'Envoi impossible', detail: String(e.message || e).slice(0, 200), sent }); }
  return json(200, { ok: true, sent });
};
