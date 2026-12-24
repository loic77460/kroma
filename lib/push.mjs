// Kroma : notifications sur le téléphone du pro (Web Push, iPhone 16.4+ appli installée, Android, ordinateur).
// La paire de clés VAPID est créée une seule fois par le serveur et rangée dans srvconf/vapid (illisible par les navigateurs).
// POST /api/push { action: 'key' | 'sub' | 'unsub' | 'test' (pro) | 'msg' (client : nouveau message) | 'wait' (client : liste d'attente) }
import { createRemoteJWKSet, jwtVerify, SignJWT, importJWK } from 'jose';
import { orderKit } from './order.mjs';
import { blockedOf } from './block.mjs';
const PROJECT = 'kroma-beta';
const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const json = (code, body) => new Response(JSON.stringify(body), { status: code, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const un64 = (s) => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const te = new TextEncoder();
// Seulement les vrais services de notification des navigateurs
const HOST = /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
const okEnd = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && HOST.test(x.hostname) && !x.port && u.length < 1200; } catch (e) { return false; } };

async function vapid(K) { let v = await K.fsGet('srvconf/vapid'); if (v && v.jwk) return JSON.parse(v.jwk);
  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']); const j = await crypto.subtle.exportKey('jwk', k.privateKey);
  await K.fsSet('srvconf/vapid', { jwk: JSON.stringify({ kty: 'EC', crv: 'P-256', x: j.x, y: j.y, d: j.d }), at: Date.now() }); v = await K.fsGet('srvconf/vapid'); return JSON.parse(v.jwk); }
const pubKey = (j) => b64(cat(new Uint8Array([4]), un64(j.x), un64(j.y)));
async function hkdf(salt, ikm, info, len) { const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']); return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8)); }
// Chiffrement du contenu (RFC 8291, aes128gcm)
export async function encrypt(text, p256dh, auth) {
  const ua = un64(p256dh), eph = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']), as = new Uint8Array(await crypto.subtle.exportKey('raw', eph.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []), secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, eph.privateKey, 256));
  const ikm = await hkdf(un64(auth), secret, cat(te.encode('WebPush: info\0'), ua, as), 32), salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16), nonce = await hkdf(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']), body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(te.encode(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0, as.length]), as, body); }
const subId = async (e) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', te.encode(e)))].slice(0, 16).map((x) => x.toString(16).padStart(2, '0')).join('');

// Envoie une notification à tous les appareils du pro. Ne bloque jamais l'action en cours.
export async function pushTo(env, uid, n) { let sent = 0; const errs = []; try { const K = orderKit(env); const L = (await K.fsWhere('uid', uid, 'pushsubs')).filter((x) => x.on !== false && okEnd(x.endpoint)); if (!L.length) return { sent, devices: 0 };
  const j = await vapid(K), key = await importJWK(j, 'ES256'), pk = pubKey(j), txt = JSON.stringify({ t: String(n.title || 'Kroma').slice(0, 90), b: String(n.body || '').slice(0, 300), u: n.url || '/pro', g: n.tag || '' });
  await Promise.all(L.map(async (s) => { try {
    const jwt = await new SignJWT({}).setProtectedHeader({ alg: 'ES256', typ: 'JWT' }).setAudience(new URL(s.endpoint).origin).setExpirationTime('12h').setSubject('mailto:contact@kromapp.fr').sign(key);
    const r = await fetch(s.endpoint, { method: 'POST', headers: { Authorization: `vapid t=${jwt}, k=${pk}`, 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '86400', urgency: 'high' }, body: await encrypt(txt, s.p256dh, s.auth) });
    if (r.ok) sent++; else { errs.push(r.status); if (r.status === 404 || r.status === 410) await K.fsPatch(`pushsubs/${s.id}`, { on: false }); }
  } catch (e) { errs.push(String(e.message || e).slice(0, 60)); } })); return { sent, devices: L.length, errs }; } catch (e) { return { sent, errs: [String(e.message || e).slice(0, 80)] }; } }

export async function handle(req, env) {
  if (req.method !== 'POST') return json(405, { error: 'POST attendu' });
  let b; try { b = await req.json(); } catch (e) { return json(400, { error: 'Requête illisible' }); }
  const K = orderKit(env); let uid;
  try { if (b.action === 'key') return json(200, { key: pubKey(await vapid(K)) });
    try { ({ payload: { sub: uid } } = await jwtVerify(String(req.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''), JWKS, { issuer: `https://securetoken.google.com/${PROJECT}`, audience: PROJECT })); } catch (e) { return json(401, { error: 'Connexion requise' }); }
    if (b.action === 'msg') { const id = String(b.id || ''); if (!/^[A-Za-z0-9_-]{5,120}$/.test(id)) return json(400, { error: 'Demande invalide' }); const t = await K.fsGet('cmsg/' + id); if (!t || t.client !== uid) return json(404, { error: 'Introuvable' });
      const m = (t.msgs || []).at(-1); if (!m || m.who !== 'client' || (t.pushedAt || 0) >= m.at) return json(200, { ok: true }); await K.fsPatch('cmsg/' + id, { pushedAt: m.at }); if ((await blockedOf(K, t.owner, { uid, email: t.clientEmail, phone: t.clientPhone })).msg) return json(200, { ok: true });
      await pushTo(env, t.owner, { title: `💬 Message de ${t.clientName || 'un(e) client(e)'}`, body: String(m.txt || '').slice(0, 140), url: '/pro?aller=messages', tag: 'msg-' + id }); return json(200, { ok: true }); }
    if (b.action === 'wait') { const L = (await K.fsWhere('client', uid, 'waitlist')).filter((w) => !w.pushedAt && Date.now() - (+w.at || 0) < 600000);
      for (const w of L) { await K.fsPatch('waitlist/' + w.id, { pushedAt: Date.now() }); await pushTo(env, w.owner, { title: '⏳ Nouvelle inscription en liste d’attente', body: [w.name, w.svcName].filter(Boolean).join(' · '), url: '/pro?aller=attente', tag: 'wait-' + w.id }); } return json(200, { ok: true }); }
    if (!(await K.fsGet('pros/' + uid))) return json(403, { error: 'Réservé aux pros' });
    if (b.action === 'sub') { const s = b.sub || {}, k = s.keys || {}; if (!okEnd(s.endpoint) || !/^[\w-]{80,100}$/.test(k.p256dh || '') || !/^[\w-]{16,40}$/.test(k.auth || '')) return json(400, { error: 'Abonnement non reconnu' });
      await K.fsSet('pushsubs/' + await subId(s.endpoint), { uid, endpoint: s.endpoint, p256dh: k.p256dh, auth: k.auth, on: true, at: Date.now() }); return json(200, { ok: true }); }
    if (b.action === 'unsub') { const id = await subId(String(b.endpoint || '')), s = await K.fsGet('pushsubs/' + id); if (s && s.uid === uid) await K.fsPatch('pushsubs/' + id, { on: false }); return json(200, { ok: true }); }
    if (b.action === 'test') return json(200, await pushTo(env, uid, { title: '🔔 Kroma', body: 'Les notifications fonctionnent sur ce téléphone.', url: '/pro', tag: 'test' }));
    return json(400, { error: 'Action inconnue' });
  } catch (e) { return json(500, { error: 'Service indisponible, réessayez.' }); } }
