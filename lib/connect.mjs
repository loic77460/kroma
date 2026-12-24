// Kroma : connexion de Claude à la console (OAuth 2.1, PKCE S256), sans service extérieur.
// - Seul Claude (adresses de retour ci-dessous) peut demander l'accès, et seul le compte administrateur vérifié peut l'accorder.
// - Un seul accès à la fois, rangé dans srvconf/claude (illisible par les navigateurs). Le couper dans la console le rend inutilisable aussitôt.
// - Les jetons ne sont jamais rangés en clair : signature pour l'accès (1 h), empreinte pour le renouvellement (60 jours, changé à chaque usage).
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { orderKit } from './order.mjs';
import { noter } from './props.mjs';
const PROJECT = 'kroma-beta', ADMIN = 'loic77460@live.fr', DOC = 'srvconf/claude', CLIENT = 'claude-kroma', SCOPE = 'console';
export const RETOURS = ['https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback'];
const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const te = new TextEncoder(), H1 = 3600e3, J60 = 60 * 864e5;
const json = (code, b, h = {}) => new Response(JSON.stringify(b), { status: code, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', pragma: 'no-cache', ...h } });
const b64 = (u) => btoa(String.fromCharCode(...new Uint8Array(u))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const alea = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const sha = async (s) => b64(await crypto.subtle.digest('SHA-256', te.encode(s)));
const same = (a, b) => { a = String(a); b = String(b); if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
async function signer(env, txt) { const sa = JSON.parse(env.FIREBASE_SA || 'null'); if (!sa || !sa.private_key) throw new Error('Clé serveur absente');
  const k = await crypto.subtle.importKey('raw', te.encode(sa.private_key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return b64(await crypto.subtle.sign('HMAC', k, te.encode('kroma-mcp-v1:' + txt))); }
export const ressource = (req) => new URL(req.url).origin + '/api/mcp';

// Documents de découverte lus par Claude
export function decouverte(req) {
  const o = new URL(req.url).origin, p = new URL(req.url).pathname;
  if (/^\/\.well-known\/oauth-protected-resource(\/api\/mcp)?\/?$/.test(p)) return json(200, { resource: o + '/api/mcp', authorization_servers: [o], scopes_supported: [SCOPE], bearer_methods_supported: ['header'], resource_name: 'Console Kroma' });
  if (/^\/\.well-known\/oauth-authorization-server(\/api\/mcp)?\/?$/.test(p)) return json(200, { issuer: o, authorization_endpoint: o + '/autoriser', token_endpoint: o + '/api/oauth/token', registration_endpoint: o + '/api/oauth/register', response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'], scopes_supported: [SCOPE] });
  return json(404, { error: 'not_found' });
}
export async function adminDe(req) { try { const { payload: c } = await jwtVerify(String(req.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''), JWKS, { issuer: `https://securetoken.google.com/${PROJECT}`, audience: PROJECT }); return String(c.email || '').toLowerCase() === ADMIN && c.email_verified === true ? c : null; } catch (e) { return null; } }

// Vrai si l'accès présenté est encore valable
export async function acces(req, env, K) {
  const m = /^Bearer krt_([\w-]+)\.([\w-]+)\.([\w-]+)$/.exec(req.headers.get('authorization') || ''); if (!m) return null;
  if (!(+m[2] > Date.now()) || !same(m[3], await signer(env, m[1] + '.' + m[2]))) return null;
  const d = await K.fsGet(DOC); return d && d.on === true && d.gid && same(d.gid, m[1]) ? d : null;
}
export async function etat(K) { const d = await K.fsGet(DOC); return { on: !!(d && d.on && d.gid), depuis: (d && +d.since) || 0, vu: (d && +d.last) || 0 }; }
export async function couper(K) { await K.fsSet(DOC, { on: false, gid: '', rts: '[]', cH: '', since: 0, last: 0, at: Date.now() }); await noter(K, 'Accès de Claude coupé', 'toi'); }
export const vuA = (K, d) => (Date.now() - (+d.last || 0) > 300000 ? K.fsPatch(DOC, { last: Date.now() }).catch(() => {}) : null);

const lit = (s) => { try { const L = JSON.parse(s || '[]'); return Array.isArray(L) ? L : []; } catch (e) { return []; } };
async function jetons(env, gid) { const exp = Date.now() + H1, rt = 'krr_' + alea(); return { rt, h: await sha(rt), rep: { access_token: `krt_${gid}.${exp}.${await signer(env, gid + '.' + exp)}`, token_type: 'Bearer', expires_in: 3600, refresh_token: rt, scope: SCOPE } }; }

export async function handle(req, env) {
  const u = new URL(req.url), quoi = u.pathname.replace(/\/+$/, '').split('/').pop();
  if (req.method !== 'POST') return json(405, { error: 'invalid_request' }, { allow: 'POST' });
  const K = orderKit(env);
  try {
    // Claude se présente : rien n'est enregistré, seules ses adresses de retour officielles sont acceptées
    if (quoi === 'register') { let b = {}; try { b = await req.json(); } catch (e) { /* */ } const R = Array.isArray(b.redirect_uris) ? b.redirect_uris : [];
      if (!R.length || R.some((x) => !RETOURS.includes(x))) return json(400, { error: 'invalid_redirect_uri', error_description: 'Seul Claude peut se connecter à cette console.' });
      return json(201, { client_id: CLIENT, client_id_issued_at: Math.floor(Date.now() / 1000), client_name: 'Claude', redirect_uris: R, grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none', scope: SCOPE }); }
    // Accord donné par l'administrateur depuis la page /autoriser
    if (quoi === 'approuver') { if (!(await adminDe(req))) return json(403, { error: 'Réservé au compte administrateur de la console.' });
      let b = {}; try { b = await req.json(); } catch (e) { /* */ } const S = (x) => String(x || '');
      if (S(b.client_id) !== CLIENT || !RETOURS.includes(S(b.redirect_uri)) || S(b.response_type) !== 'code') return json(400, { error: 'Cette demande ne vient pas de Claude.' });
      if (S(b.code_challenge_method) !== 'S256' || !/^[\w-]{43}$/.test(S(b.code_challenge))) return json(400, { error: 'Demande incomplète : relance la connexion depuis Claude.' });
      if (b.resource && S(b.resource).replace(/\/+$/, '') !== ressource(req)) return json(400, { error: 'Cette demande vise une autre adresse.' });
      const code = 'krc_' + alea(), up = { cH: await sha(code), cX: S(b.code_challenge), cR: S(b.redirect_uri), cE: Date.now() + 300000 };
      if (await K.fsGet(DOC)) await K.fsPatch(DOC, up); else await K.fsSet(DOC, { on: false, gid: '', rts: '[]', since: 0, last: 0, at: Date.now(), ...up });
      const r = new URL(up.cR); r.searchParams.set('code', code); if (b.state) r.searchParams.set('state', S(b.state).slice(0, 2000)); return json(200, { url: r.href }); }
    if (quoi === 'token') { const f = new URLSearchParams((await req.text()).slice(0, 10000)), g = (k) => f.get(k) || '';
      const non = (e, d) => json(400, { error: e, error_description: d });
      if (g('client_id') && g('client_id') !== CLIENT) return json(401, { error: 'invalid_client' });
      if (g('resource') && g('resource').replace(/\/+$/, '') !== ressource(req)) return non('invalid_target', 'Adresse inconnue');
      if (g('grant_type') === 'authorization_code') { const h = await sha(g('code')), v = g('code_verifier'), x = /^[\w.~-]{43,128}$/.test(v) ? await sha(v) : '', gid = alea(), J = await jetons(env, gid); let ok = false;
        await K.fsEdit(DOC, (d) => { ok = !!d.cH && same(d.cH, h) && +d.cE > Date.now() && d.cR === g('redirect_uri') && !!x && same(d.cX, x); if (!ok) return d.cH && same(d.cH, h) ? { cH: '' } : null; // un code ne sert qu'une fois, même mal présenté
          return { cH: '', cX: '', cR: '', cE: 0, on: true, gid, rts: JSON.stringify([{ h: J.h, e: Date.now() + J60 }]), since: Date.now(), last: Date.now() }; });
        if (!ok) return non('invalid_grant', 'Code refusé ou expiré'); await noter(K, 'Claude connecté à la console', 'toi'); return json(200, J.rep); }
      if (g('grant_type') === 'refresh_token') { const h = await sha(g('refresh_token')), t = Date.now(), d0 = await K.fsGet(DOC); if (!d0 || !d0.on || !d0.gid) return non('invalid_grant', 'Accès coupé'); const J = await jetons(env, d0.gid); let ok = false;
        await K.fsEdit(DOC, (d) => { const L = lit(d.rts).filter((r) => r.e > t), r = L.find((y) => same(y.h, h)); ok = !!r && d.on === true && d.gid === d0.gid; if (!ok) return null;
          r.e = Math.min(r.e, t + 120000); return { rts: JSON.stringify([...L, { h: J.h, e: t + J60 }].slice(-8)), last: t }; }); // l'ancien reste valable 2 minutes si la réponse s'est perdue
        return ok ? json(200, J.rep) : non('invalid_grant', 'Renouvellement refusé'); }
      return non('unsupported_grant_type', ''); }
    return json(404, { error: 'not_found' });
  } catch (e) { console.error('oauth', e.message); return json(500, { error: 'server_error' }); }
}
