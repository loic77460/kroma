// Kroma : copies de sécurité des données du pro, gardées côté serveur (une par heure sur 24 h, une par jour sur 7 jours).
// POST /api/backup { action: 'save' | 'list' | 'get', slot } avec le jeton du pro. Chacun ne voit que les siennes.
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { orderKit } from './order.mjs';
const PROJECT = 'kroma-beta';
const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const json = (code, body) => new Response(JSON.stringify(body), { status: code, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
export async function handle(req, env) {
  if (req.method !== 'POST') return json(405, { error: 'POST attendu' });
  let uid; try { ({ payload: { sub: uid } } = await jwtVerify(String(req.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''), JWKS, { issuer: `https://securetoken.google.com/${PROJECT}`, audience: PROJECT })); } catch (e) { return json(401, { error: 'Connexion requise' }); }
  let b; try { b = await req.json(); } catch (e) { return json(400, { error: 'Requête illisible' }); }
  try { const K = orderKit(env), idx = (await K.fsGet('statebakidx/' + uid)) || {};
    if (b.action === 'save') { const s = await K.fsGet('state/' + uid); if (!s || !s.json) return json(200, { ok: true });
      const d = new Date(), h = 'h' + d.getUTCHours(), w = 'd' + d.getUTCDay(), up = {}; if (Date.now() - (+idx[h] || 0) < 3000000) return json(200, { ok: true });
      await K.fsSet(`statebak/${uid}_${h}`, { uid, json: s.json, at: +s.at || Date.now() }); up[h] = Date.now();
      if (Date.now() - (+idx[w] || 0) > 6 * 864e5) { await K.fsSet(`statebak/${uid}_${w}`, { uid, json: s.json, at: +s.at || Date.now() }); up[w] = Date.now(); }
      await K.fsPatch('statebakidx/' + uid, up); return json(200, { ok: true }); }
    if (b.action === 'list') return json(200, { list: Object.entries(idx).filter(([k]) => /^[hd]\d{1,2}$/.test(k)).map(([slot, at]) => ({ slot, at })).sort((x, y) => y.at - x.at) });
    if (b.action === 'get') { if (!/^[hd]\d{1,2}$/.test(String(b.slot || ''))) return json(400, { error: 'Demande invalide' }); const s = await K.fsGet(`statebak/${uid}_${b.slot}`); return s ? json(200, { json: s.json, at: s.at }) : json(404, { error: 'Introuvable' }); }
    return json(400, { error: 'Action inconnue' }); } catch (e) { return json(500, { error: 'Service indisponible' }); } }
