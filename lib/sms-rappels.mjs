// Kroma : liste des rappels SMS du jour pour le raccourci iPhone du pro (lien personnel avec clé secrète).
// GET /api/sms-rappels?site=SLUG&cle=CLE  → { rappels: [{ id, tel, texte }] }
// GET ... &ait=ID                          → marque le rappel comme envoyé
import { SignJWT, importPKCS8 } from 'jose';
let env = {};
const PROJECT = 'kroma-beta', DB = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const json = (code, body) => new Response(JSON.stringify(body), { status: code, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
let cached = null;
async function token() {
  if (cached && cached.exp > Date.now() + 60000) return cached.tok;
  const sa = JSON.parse(env.FIREBASE_SA || 'null'); if (!sa) throw new Error('Clé serveur absente');
  const key = await importPKCS8(sa.private_key, 'RS256'), now = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/datastore' }).setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(sa.client_email).setAudience('https://oauth2.googleapis.com/token').setIssuedAt(now).setExpirationTime(now + 3600).sign(key);
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) });
  const j = await r.json(); if (!r.ok) throw new Error('Jeton refusé'); cached = { tok: j.access_token, exp: Date.now() + 3500000 }; return cached.tok;
}
const val = (v) => v == null ? null : 'stringValue' in v ? v.stringValue : 'integerValue' in v ? +v.integerValue : 'booleanValue' in v ? v.booleanValue : 'doubleValue' in v ? v.doubleValue
  : 'arrayValue' in v ? (v.arrayValue.values || []).map(val) : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, val(x)])) : null;
async function get(path) { const r = await fetch(`${DB}/${path}`, { headers: { Authorization: 'Bearer ' + await token() } }); if (r.status === 404) return null; if (!r.ok) throw new Error('Lecture ' + r.status); const j = await r.json(); return Object.fromEntries(Object.entries(j.fields || {}).map(([k, x]) => [k, val(x)])); }
const eq = (a, b) => { a = String(a); b = String(b); if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

export async function handle(req, e) {
  env = e || {};
  const u = new URL(req.url), slug = (u.searchParams.get('site') || '').toLowerCase(), cle = u.searchParams.get('cle') || '', ait = u.searchParams.get('ait') || '';
  if (!/^[a-z0-9-]{2,60}$/.test(slug) || !/^[a-f0-9]{16,64}$/.test(cle)) return json(400, { error: 'Lien incomplet', rappels: [] });
  try {
    const site = await get(`sites/${slug}`); if (!site || !site.owner) return json(404, { error: 'Site inconnu', rappels: [] });
    const q = await get(`smsq/${site.owner}`); if (!q || !q.key || !eq(q.key, cle)) return json(403, { error: 'Clé invalide', rappels: [] });
    if (ait) {
      const acks = [...new Set([...(q.acks || []), String(ait).slice(0, 80)])].slice(-500);
      const r = await fetch(`${DB}/smsq/${site.owner}?updateMask.fieldPaths=acks`, { method: 'PATCH', headers: { Authorization: 'Bearer ' + await token(), 'content-type': 'application/json' },
        body: JSON.stringify({ fields: { acks: { arrayValue: { values: acks.map((x) => ({ stringValue: x })) } } } }) });
      return json(r.ok ? 200 : 502, { ok: r.ok });
    }
    const acks = new Set(q.acks || []);
    return json(200, { rappels: (q.items || []).filter((x) => x && x.tel && !acks.has(x.id)).map((x) => ({ id: x.id, tel: x.tel, texte: x.texte })) });
  } catch (e) { return json(502, { error: 'Service indisponible', rappels: [] }); }
}
