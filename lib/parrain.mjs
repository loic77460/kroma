// Kroma : parrainage entre pros. Un mois offert au parrain et un au filleul, au premier paiement du filleul.
// Tout est décidé ici (clé de service) : codes uniques (parraincode/{code}), lien parrain → filleul (filleuls/{uid du filleul}), mois crédités dans freeacc/{uid}.
// Ces collections sont fermées aux navigateurs.
// POST /api/parrain (pro connecté) { action: 'moi', souhait } → { code, list, gagnes, par } · { action: 'lier', code } → { ok }
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { orderKit } from './order.mjs';
import { freeOf, plusMois } from './free.mjs';
const PROJECT = 'kroma-beta', BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
export const MAX_AN = 12;
const J = 864e5, JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const json = (code, body) => new Response(JSON.stringify(body), { status: code, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const lit = (s) => { try { const L = JSON.parse(s || '[]'); return Array.isArray(L) ? L : []; } catch (e) { return []; } };
const CODE = /^KROMA-[A-Z]{1,8}\d{2,4}$/;
// Écrit seulement si le document n'existe pas encore : deux pros ne peuvent pas avoir le même code, un filleul n'a qu'un parrain
async function creer(K, path, o) {
  const fields = Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? { integerValue: String(v) } : { stringValue: String(v) }]));
  const r = await fetch(`${BASE}/${path}?currentDocument.exists=false`, { method: 'PATCH', headers: { Authorization: 'Bearer ' + await K.saToken(), 'content-type': 'application/json' }, body: JSON.stringify({ fields }) });
  if (r.ok) return true; if ([400, 409, 412].includes(r.status)) return false; throw new Error('écriture');
}
export async function monCode(K, uid, souhait, nom) {
  const d = await K.fsGet('parrains/' + uid); if (d && d.code) return d.code;
  const base = 'KROMA-' + (String(nom || '').normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 8) || 'PRO'), alea = () => 10 + crypto.getRandomValues(new Uint32Array(1))[0] % 9990;
  let c = CODE.test(String(souhait || '')) ? souhait : base + alea();
  for (let i = 0; i < 8; i++, c = base + alea()) {
    if (!(await creer(K, 'parraincode/' + c, { uid, at: Date.now() }))) continue;
    // Deux appareils en même temps : le premier code enregistré reste le bon, l'autre mène au même compte
    return (await creer(K, 'parrains/' + uid, { code: c, at: Date.now() })) ? c : (await K.fsGet('parrains/' + uid)).code;
  }
  throw new Error('code');
}
// Un code de parrainage, ou le nom du site (lien « Kroma » en bas de chaque site)
async function parrainDe(K, v) {
  v = String(v || '').trim(); if (!/^[A-Za-z0-9-]{2,60}$/.test(v)) return '';
  const c = await K.fsGet('parraincode/' + v.toUpperCase()); if (c && c.uid) return c.uid;
  const s = await K.fsGet('sites/' + v.toLowerCase()); return (s && s.owner) || '';
}
export async function lier(K, uid, code) {
  if (await K.fsGet('filleuls/' + uid)) return { ok: true, deja: true };
  const moi = await K.fsGet('pros/' + uid); if (!moi) return { ok: false, motif: 'compte' };
  if (Date.now() - (+moi.createdAt || 0) > 7 * J) return { ok: false, motif: 'tard' };
  const p = await parrainDe(K, code); if (!p) return { ok: false, motif: 'code' };
  const lui = await K.fsGet('pros/' + p), n = (s) => String(s || '').replace(/\D/g, '').slice(0, 9), m = (s) => String(s || '').trim().toLowerCase();
  if (!lui) return { ok: false, motif: 'code' };
  if (p === uid || (n(moi.siret) && n(moi.siret) === n(lui.siret)) || (m(moi.email) && m(moi.email) === m(lui.email))) return { ok: false, motif: 'soi' };
  if ((await K.fsGet('filleuls/' + p))?.parrain === uid) return { ok: false, motif: 'croise' };
  await creer(K, 'filleuls/' + uid, { parrain: p, etat: 'attente', at: Date.now() }); return { ok: true };
}
// Un mois de plus, une seule fois par « id ». La marque et la date changent dans la même écriture : un double appel ne crédite jamais deux fois.
async function crediter(K, uid, id, max) {
  if (!(await freeOf(K, uid))) return false; let ok = false;
  await K.fsEdit('freeacc/' + uid, (d) => { const L = lit(d.parrainage), t = Date.now(); ok = L.some((x) => x.id === id); if (ok) return null;
    if (max && L.filter((x) => x.id !== 'filleul' && t - x.at < 365 * J).length >= max) return null; ok = true;
    const u = +d.until || 0; // 0 : offert à vie, on n'y touche pas ; le mois est noté comme dû
    return { ...(u ? { until: plusMois(Math.max(t, u), 1) } : {}), parrainage: JSON.stringify([...L, { id, at: t, ...(u ? {} : { du: 1 }) }]) }; });
  return ok;
}
// À appeler quand l'abonnement d'un pro est payé pour la première fois. Peut être rappelé sans risque.
export async function premierPaiement(K, uid) {
  const f = await K.fsGet('filleuls/' + uid); if (!f || !f.parrain) return { ok: false }; if (f.etat !== 'attente') return { ok: true, deja: true };
  await crediter(K, uid, 'filleul'); const parrain = await crediter(K, f.parrain, uid, MAX_AN);
  await K.fsPatch('filleuls/' + uid, { etat: parrain ? 'gagne' : 'plafond', payeAt: Date.now() }); return { ok: true, parrain };
}
export async function handle(req, env) {
  if (req.method !== 'POST') return json(405, { error: 'POST attendu' });
  let uid; try { uid = (await jwtVerify(String(req.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''), JWKS, { issuer: `https://securetoken.google.com/${PROJECT}`, audience: PROJECT })).payload.sub; } catch (e) { return json(401, { error: 'Connexion requise' }); }
  let b = {}; try { b = await req.json(); } catch (e) { /* */ }
  try { const K = orderKit(env), nomDe = async (u) => { const p = await K.fsGet('pros/' + u), s = p && p.slug ? await K.fsGet('sites/' + p.slug) : null; return (s && s.cfg && s.cfg.nom) || (p && p.fn) || 'Un pro Kroma'; };
    const pro = await K.fsGet('pros/' + uid); if (!pro) return json(403, { error: 'Réservé aux pros' });
    if (b.action === 'lier') return json(200, await lier(K, uid, b.code));
    if (b.action === 'moi') { const code = await monCode(K, uid, b.souhait, pro.fn), L = (await K.fsWhere('parrain', uid, 'filleuls')).sort((x, y) => y.at - x.at), f = await K.fsGet('filleuls/' + uid);
      const list = await Promise.all(L.slice(0, 40).map(async (x) => ({ n: await nomDe(x.id), d: new Date(+x.at).toISOString().slice(0, 10), paid: x.etat === 'gagne', max: x.etat === 'plafond' })));
      return json(200, { code, list, total: L.length, gagnes: L.filter((x) => x.etat === 'gagne').length, par: f && f.parrain ? await nomDe(f.parrain) : '' }); }
    return json(400, { error: 'Action inconnue' });
  } catch (e) { return json(500, { error: 'Service indisponible' }); }
}
