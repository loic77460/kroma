// Kroma : rendez-vous pris chez un pro partenaire qui garde son propre site et son propre agenda (Bella Nails Concept).
// GET /api/partenaires (client connecté) → { rdv: [...] } : seulement SES rendez-vous, retrouvés par son adresse e-mail VÉRIFIÉE.
// Lecture seule et en direct : rien n'est copié dans Kroma, rien n'est modifié chez le pro, et seuls les champs utiles sont demandés.
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { orderKit } from './order.mjs';
import { pourCliente } from './bella.mjs';
const PROJECT = 'kroma-beta';
const PROS = [{ id: 'bella-nails-concept', nom: 'Bella Nails Concept · Paucourt', url: 'https://bella-nails-concept.netlify.app/', base: 'bella-nails-concept' }];
const CHAMPS = ['date', 'start', 'end', 'serviceName', 'status', 'createdAt', 'group'];
const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const json = (code, body) => new Response(JSON.stringify(body), { status: code, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
async function chez(K, p, mails) {
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${p.base}/databases/(default)/documents:runQuery`, { method: 'POST', headers: { Authorization: 'Bearer ' + await K.saToken(), 'content-type': 'application/json' },
    body: JSON.stringify({ structuredQuery: { select: { fields: CHAMPS.map((f) => ({ fieldPath: f })) }, from: [{ collectionId: 'bookings' }], where: { fieldFilter: { field: { fieldPath: 'email' }, op: 'IN', value: { arrayValue: { values: mails.map((m) => ({ stringValue: m })) } } } }, limit: 200 } }) });
  if (!r.ok) throw Object.assign(new Error('partenaire'), { code: r.status });
  return (await r.json()).filter((x) => x.document).map((x) => ({ id: x.document.name.split('/').pop(), ...K.fields(x.document) }))
    .filter((b) => /^\d{4}-\d\d-\d\d$/.test(b.date || '') && Number.isFinite(b.start) && !b.group && ['confirmed', 'cancelled'].includes(b.status))
    .map((b) => ({ id: `${p.id}:${b.id}`, date: b.date, start: b.start, end: +b.end || b.start, serviceName: String(b.serviceName || '').slice(0, 120), status: b.status, createdAt: +b.createdAt || 0, siteName: p.nom, ext: p.url }));
}
export async function handle(req, env) {
  if (req.method !== 'GET') return json(405, { error: 'Méthode non autorisée' });
  let c; try { c = (await jwtVerify((req.headers.get('authorization') || '').replace(/^Bearer /, ''), JWKS, { issuer: `https://securetoken.google.com/${PROJECT}`, audience: PROJECT })).payload; } catch (e) { return json(401, { error: 'Reconnectez-vous' }); }
  const m = String(c.email || '').trim(); if (!m) return json(200, { rdv: [] });
  // Sans adresse vérifiée, n'importe qui pourrait créer un compte au nom d'une autre personne et voir ses rendez-vous
  if (c.email_verified !== true) return json(200, { rdv: [], verifier: true });
  const K = orderKit(env), rdv = [], ko = [];
  await Promise.all(PROS.map(async (p) => { try { rdv.push(...await chez(K, p, [...new Set([m, m.toLowerCase()])])); } catch (e) { console.error('partenaire', p.id, e.code || e.message); ko.push(p.nom); } }));
  let plus = {}; try { plus = await pourCliente(K, m.toLowerCase()); } catch (e) { console.error('partenaire achats', e.message); }
  return json(200, { rdv, ko, ...plus });
}
