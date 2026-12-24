// Kroma : prix de lancement de la formule Pro. Les 50 premiers inscrits paient 29 € HT, ensuite 39 € HT. Le compteur vit côté serveur
// (srvconf/fondateurs), illisible et non modifiable par les navigateurs.
// GET  /api/places → { max, left, prix, plein }
// POST /api/places { plan } (pro connecté, juste après l'inscription) → { prix, fond }
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { orderKit } from './order.mjs';
import { freeOf } from './free.mjs';
const PROJECT = 'kroma-beta', DOC = 'srvconf/fondateurs';
export const MAX = 50, LANCEMENT = 29, PLEIN = 39;
const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const json = (code, body, cache = 'no-store') => new Response(JSON.stringify(body), { status: code, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache } });
const liste = (d) => { try { const L = JSON.parse((d && d.uids) || '[]'); return Array.isArray(L) ? L : []; } catch (e) { return []; } };
export const estFondateur = async (K, uid) => liste(await K.fsGet(DOC)).includes(uid);
// Réserve une place : sans effet si le compte en a déjà une, refusé quand les 50 sont prises
export async function prendre(K, uid) {
  if (!await K.fsGet(DOC)) await K.fsSet(DOC, { uids: '[]', at: Date.now() });
  let ok = false; await K.fsEdit(DOC, (d) => { const L = liste(d); ok = L.includes(uid); if (ok || L.length >= MAX) return null; ok = true; return { uids: JSON.stringify([...L, uid]), at: Date.now() }; }); return ok;
}
export async function handle(req, env) {
  const K = orderKit(env);
  if (req.method === 'GET') { try { const left = Math.max(0, MAX - liste(await K.fsGet(DOC)).length); return json(200, { max: MAX, left, prix: left ? LANCEMENT : PLEIN, plein: PLEIN }, 'public, max-age=60'); } catch (e) { return json(500, { error: 'Service indisponible' }); } }
  if (req.method !== 'POST') return json(405, { error: 'GET ou POST attendu' });
  let uid; try { uid = (await jwtVerify(String(req.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''), JWKS, { issuer: `https://securetoken.google.com/${PROJECT}`, audience: PROJECT })).payload.sub; } catch (e) { return json(401, { error: 'Connexion requise' }); }
  let b = {}; try { b = await req.json(); } catch (e) { /* */ }
  try {
    const f = await freeOf(K, uid); if (!f) return json(404, { error: 'Compte pro introuvable' });
    if (b.plan !== 'complet') return json(200, { prix: 19, fond: false });
    // Un compte offert à vie avec un code d'invitation ne prend pas de place
    const p = await K.fsGet('pros/' + uid); if (!f.until && p && p.code) return json(200, { prix: 0, fond: false });
    const fond = await prendre(K, uid); return json(200, { prix: fond ? LANCEMENT : PLEIN, fond });
  } catch (e) { return json(500, { error: 'Service indisponible' }); }
}
