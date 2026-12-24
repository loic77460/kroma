// Kroma : période offerte de chaque pro. La durée est choisie dans la console à la création du code d'invitation.
// Rangée dans freeacc/{uid}, illisible et non modifiable par les navigateurs. until = 0 : offert à vie.
// POST /api/free (pro connecté) → { until, mois }
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { orderKit } from './order.mjs';
const PROJECT = 'kroma-beta';
const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const json = (code, body) => new Response(JSON.stringify(body), { status: code, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
export const MOIS = [0, 1, 3, 6, 12];
// Même jour du mois d'arrivée ; 31 janvier + 1 mois = 28 ou 29 février
export const plusMois = (t, n) => { const d = new Date(t), j = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); d.setUTCDate(Math.min(j, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); return d.getTime(); };
export async function freeOf(K, uid) {
  const f = await K.fsGet('freeacc/' + uid); if (f) return { until: +f.until || 0, mois: +f.mois || 0 };
  const p = await K.fsGet('pros/' + uid); if (!p || !p.slug) return null; const s = await K.fsGet('sites/' + p.slug); if (!s || s.owner !== uid) return null;
  const c = s.invite ? await K.fsGet('codes/' + s.invite) : null, mois = c && MOIS.includes(+c.mois) ? +c.mois : 0, t0 = Math.min(+s.createdAt || Date.now(), Date.now()), until = mois ? plusMois(t0, mois) : 0;
  await K.fsSet('freeacc/' + uid, { until, mois, code: s.invite || '', at: Date.now() }); return { until, mois };
}
export async function handle(req, env) {
  if (req.method !== 'POST') return json(405, { error: 'POST attendu' });
  let uid; try { uid = (await jwtVerify(String(req.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''), JWKS, { issuer: `https://securetoken.google.com/${PROJECT}`, audience: PROJECT })).payload.sub; } catch (e) { return json(401, { error: 'Connexion requise' }); }
  try { const K = orderKit(env), f = await freeOf(K, uid); if (f) { const L = await K.fsGet('srvconf/fondateurs'); f.fond = !!L && String(L.uids || '').includes(`"${uid}"`); } return f ? json(200, f) : json(404, { error: 'Compte pro introuvable' }); } catch (e) { return json(500, { error: 'Service indisponible' }); }
}
