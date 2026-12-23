// Kroma : l'IA intégrée de l'espace pro (Google Gemini), sans rien à brancher.
// Réservée aux pros connectés (jeton Firebase vérifié + fiche pro existante).
// Sur l'offre gratuite de Google, les textes envoyés peuvent servir à améliorer ses modèles : on n'envoie donc
// ici que des contenus destinés à être publiés (textes du site, posts, affiches, réponses aux avis), jamais de
// données de clientes ni de compta. La lecture des relevés (compta) ne s'ouvre que si GEMINI_PAID = 1
// (offre payante de Google, où les données ne servent pas à entraîner les modèles).
import { createRemoteJWKSet, jwtVerify, SignJWT, importPKCS8 } from 'jose';
let env = {};
const PROJECT = 'kroma-beta';
const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const json = (code, body) => new Response(JSON.stringify(body), { status: code, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const cut = (s, n) => String(s ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, n);

let cached = null;
async function saToken() {
  if (cached && cached.exp > Date.now() + 60000) return cached.tok;
  const sa = JSON.parse(env.FIREBASE_SA || 'null'); if (!sa || !sa.private_key) throw new Error('Clé serveur absente');
  const key = await importPKCS8(sa.private_key, 'RS256'), now = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/datastore' }).setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(sa.client_email).setAudience('https://oauth2.googleapis.com/token').setIssuedAt(now).setExpirationTime(now + 3600).sign(key);
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) });
  const j = await r.json(); if (!r.ok) throw new Error('Jeton refusé'); cached = { tok: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 }; return cached.tok;
}
async function isPro(uid) {
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/pros/${encodeURIComponent(uid)}`, { headers: { Authorization: 'Bearer ' + await saToken() } });
  return r.ok;
}

const RULES = 'Écris en français, simple, chaleureux et vrai. Aucune promesse médicale, de guérison ou de résultat garanti. N’invente ni avis client, ni prix, ni diplôme, ni information absente.';
function build(kind, b) {
  const d = { nom: cut(b.nom, 80), metier: cut(b.metier, 60), ville: cut(b.ville, 60) };
  if (kind === 'site') return { prompt: cut(b.prompt, 9000), json: true };
  if (kind === 'post') return { json: true, prompt: `${RULES}\nTu écris une publication ${b.reseau === 'facebook' ? 'Facebook' : 'Instagram'} pour ce professionnel : ${JSON.stringify(d)}.\nSujet : ${cut(b.brief, 600)}\nTon : ${cut(b.ton, 30) || 'chaleureux'}.\nTermine par une invitation à réserver en ligne (sans inventer de lien).\nRéponds uniquement en JSON : {"texte": "la publication, 3 à 6 phrases courtes, 2 ou 3 émojis maximum", "hashtags": ["8 à 12 hashtags pertinents, avec la ville"]}` };
  if (kind === 'affiche') return { json: true, prompt: `${RULES}\nTu écris le texte d'une affiche ou d'un visuel carré pour les réseaux, pour ce professionnel : ${JSON.stringify(d)}.\nSujet : ${cut(b.brief, 600)}\nRéponds uniquement en JSON : {"titre": "4 à 7 mots percutants", "sous_titre": "une phrase courte (max 70 caractères)", "points": ["2 ou 3 atouts très courts (max 35 caractères chacun)"], "appel": "appel à l'action court, ex. Réservez en ligne"}` };
  if (kind === 'avis') return { json: true, prompt: `${RULES}\nTu réponds, au nom de ce professionnel (${JSON.stringify(d)}), à un avis client publié sur Google. Note : ${Math.max(1, Math.min(5, +b.note || 5))}/5.\nAvis : « ${cut(b.avis, 1500)} »\nRéponse courte (2 à 4 phrases), polie, personnelle, sans reprendre de données personnelles ; si l’avis est négatif, reste calme, remercie et propose d’en parler directement.\nRéponds uniquement en JSON : {"reponse": "..."}` };
  if (kind === 'compta') return { json: true, paid: true, prompt: cut(b.prompt, 20000) };
  return null;
}

// Depuis le 20/12/2026 : l'IA de Kroma (Gemini) ne sert qu'à rédiger le site à l'inscription (/api/ia-site).
// Dans l'espace pro, posts, visuels, réponses aux avis et améliorations du site passent par l'IA du pro (sa clé API, /api/ai).
import { handle as aiHandle } from './ai.mjs';
export async function handle(req, e) {
  env = e || {};
  if (req.method !== 'POST') return json(405, { error: 'POST attendu' });
  let b = {}; try { b = await req.clone().json(); } catch (x) { /* */ }
  const t = build(String(b.kind || ''), b);
  if (!t || !t.prompt) return json(400, { error: 'Demande inconnue' });
  const r = await aiHandle(new Request(req.url, { method: 'POST', headers: { authorization: req.headers.get('authorization') || '', 'content-type': 'application/json' }, body: JSON.stringify({ action: 'complete', prompt: t.prompt, json: !!t.json, max: 4000 }) }), e);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return json(r.status, j);
  return json(200, { data: j.data || null, text: cut(j.text || '', 12000) });
}
