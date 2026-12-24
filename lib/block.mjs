// Kroma : clients bloqués par un pro (plus de réservation en ligne et/ou plus de messages).
// POST /api/block { action: 'set', list } (pro) · { action: 'check', slug | owner } (client connecté)
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { orderKit } from './order.mjs';
const PROJECT = 'kroma-beta';
const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const json = (code, body) => new Response(JSON.stringify(body), { status: code, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const ph = (p) => { const k = String(p || '').replace(/\D/g, '').slice(-9); return k.length === 9 ? k : ''; }, em = (e) => String(e || '').trim().toLowerCase();
// Reconnaît la personne par son compte, son e-mail ou son téléphone (même si elle recrée un compte)
export async function blockedOf(K, owner, who) { try { const d = await K.fsGet('blocks/' + owner); if (!d || !d.json) return { rdv: false, msg: false }; let phone = ph(who.phone), p2 = '';
  if (who.uid) { const c = await K.fsGet('clients/' + who.uid); p2 = ph(c && c.phone); }
  const L = JSON.parse(d.json).filter((x) => (x.uid && x.uid === who.uid) || (x.email && x.email === em(who.email)) || (x.phone && (x.phone === phone || x.phone === p2)));
  return { rdv: L.some((x) => x.rdv), msg: L.some((x) => x.msg) }; } catch (e) { return { rdv: false, msg: false }; } }
export async function handle(req, env) {
  if (req.method !== 'POST') return json(405, { error: 'POST attendu' });
  let uid, email; try { const { payload } = await jwtVerify(String(req.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''), JWKS, { issuer: `https://securetoken.google.com/${PROJECT}`, audience: PROJECT }); uid = payload.sub; email = em(payload.email); } catch (e) { return json(401, { error: 'Connexion requise' }); }
  let b; try { b = await req.json(); } catch (e) { return json(400, { error: 'Requête illisible' }); }
  try { const K = orderKit(env);
    if (b.action === 'check') { let owner = String(b.owner || ''); if (b.slug) { const s = String(b.slug).toLowerCase(); if (!/^[a-z0-9-]{2,60}$/.test(s)) return json(400, { error: 'Site inconnu' }); owner = ((await K.fsGet('sites/' + s)) || {}).owner || ''; }
      if (!/^[A-Za-z0-9_-]{6,128}$/.test(owner)) return json(400, { error: 'Demande invalide' }); return json(200, await blockedOf(K, owner, { uid, email, phone: b.phone })); }
    if (b.action === 'set') { if (!(await K.fsGet('pros/' + uid))) return json(403, { error: 'Réservé aux pros' });
      const L = (Array.isArray(b.list) ? b.list : []).slice(0, 1000).map((x) => ({ uid: String(x.uid || '').slice(0, 128), email: em(x.email).slice(0, 120), phone: ph(x.phone), rdv: !!x.rdv, msg: !!x.msg })).filter((x) => (x.uid || x.email || x.phone) && (x.rdv || x.msg));
      await K.fsSet('blocks/' + uid, { json: JSON.stringify(L), at: Date.now() }); return json(200, { ok: true, n: L.length }); }
    return json(400, { error: 'Action inconnue' }); } catch (e) { return json(500, { error: 'Service indisponible' }); } }
