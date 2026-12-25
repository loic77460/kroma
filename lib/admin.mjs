// Kroma : actions réservées à l'administrateur (console), avec la clé serveur Firebase.
// La clé (compte de service) reste dans Netlify : variable FIREBASE_SA = contenu du fichier JSON téléchargé.
// Seul le compte administrateur vérifié peut appeler cette fonction.
import { createRemoteJWKSet, jwtVerify, SignJWT, importPKCS8 } from 'jose';
import * as P from './props.mjs';
import { etat as claudeEtat, couper } from './connect.mjs';
import { orderKit } from './order.mjs';
import { inboxToken, inboxReady } from './inbox.mjs';
import { MOIS, plusMois } from './free.mjs';
let env = {};

const PROJECT = 'kroma-beta';
const ADMIN = 'loic77460@live.fr';
const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const IDT = `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT}`;
const json = (code, body) => new Response(JSON.stringify(body), { status: code, headers: { 'content-type': 'application/json' } });

let cached = null;
async function googleToken() {
  if (cached && cached.exp > Date.now() + 60000) return cached.tok;
  const sa = JSON.parse(env.FIREBASE_SA || 'null');
  if (!sa || !sa.private_key || !sa.client_email) throw Object.assign(new Error('Clé serveur Firebase absente'), { code: 501 });
  const key = await importPKCS8(sa.private_key, 'RS256'), now = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/identitytoolkit https://www.googleapis.com/auth/firebase https://www.googleapis.com/auth/cloud-platform' })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' }).setIssuer(sa.client_email).setAudience('https://oauth2.googleapis.com/token').setIssuedAt(now).setExpirationTime(now + 3600).sign(key);
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) });
  const j = await r.json(); if (!r.ok) throw new Error('Jeton Google refusé : ' + (j.error_description || j.error || r.status));
  cached = { tok: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 }; return cached.tok;
}
async function idt(path, body, method = 'POST') {
  const r = await fetch(IDT + path, { method, headers: { Authorization: 'Bearer ' + await googleToken(), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error((j.error && j.error.message) || 'Erreur ' + r.status); return j;
}

async function effacer(K, T, id, d) { if (T === 'inbox') { let n = 0; try { n = JSON.parse(d.att || '[]').length; } catch (e) { /* */ } for (let i = 0; i < n; i++) await K.fsDel(`inboxatt/${id}_${i}`); } await K.fsDel(`${T}/${id}`); }
export async function handle(req, e) {
  env = e || {};
  if (req.method !== 'POST') return json(405, { error: 'POST attendu' });
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  let claims; try { ({ payload: claims } = await jwtVerify(token, JWKS, { issuer: `https://securetoken.google.com/${PROJECT}`, audience: PROJECT })); } catch (e) { return json(401, { error: 'Connexion requise' }); }
  if (String(claims.email || '').toLowerCase() !== ADMIN || claims.email_verified !== true) return json(403, { error: 'Réservé à l’administrateur' });
  let body = {}; try { body = await req.json(); } catch (e) { /* */ }
  try {
    if (body.action === 'status') { await googleToken(); return json(200, { ok: true }); }
    const K = orderKit(env), IDM = /^e[0-9a-f]{30}$/, cut = (s, n) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
    // Codes d'invitation, avec leur durée gratuite (0 = à vie)
    if (body.action === 'codeSet' || body.action === 'codeDel') { const c = String(body.code || ''); if (!/^KROMA-[A-Z0-9]{6}$/.test(c)) return json(400, { error: 'Code invalide' });
      if (body.action === 'codeDel') { await K.fsDel('codes/' + c); return json(200, { ok: true }); }
      const m = +body.mois; if (!MOIS.includes(m)) return json(400, { error: 'Choisis une durée' }); const old = await K.fsGet('codes/' + c);
      if (old && (+old.mois || 0) !== m && await K.fsGet('invites/' + c)) return json(409, { error: 'Ce code a déjà servi. Change la durée dans la fiche du pro.' });
      await K.fsSet('codes/' + c, { ...(old || {}), label: cut(body.label, 60), on: body.on !== false, mois: m, at: (old && +old.at) || Date.now() }); return json(200, { ok: true }); }
    // Période offerte de chaque pro
    if (body.action === 'freeAll') { const L = await K.fsLast('freeacc', 1000), by = {}; L.forEach((x) => { by[x.id] = +x.until || 0; }); return json(200, { by }); }
    if (body.action === 'freeSet') { const uid = String(body.uid || ''), m = +body.mois; if (!/^[A-Za-z0-9_-]{4,128}$/.test(uid) || !MOIS.includes(m)) return json(400, { error: 'Demande invalide' }); if (!(await K.fsGet('pros/' + uid))) return json(404, { error: 'Compte pro introuvable' });
      const old = await K.fsGet('freeacc/' + uid), until = m ? plusMois(Date.now(), m) : 0; await K.fsSet('freeacc/' + uid, { ...(old || {}), until, mois: m, at: Date.now() }); return json(200, { until }); }
    // Boîte de réception de contact@kromapp.fr
    if (body.action === 'inbox') { const [L, sent] = await Promise.all([K.fsLast('inbox', 200), K.fsLast('sentbox', 200).catch(() => [])]), branche = L.length ? true : await inboxReady(K); return json(200, { branche, sent, list: L.map((x) => ({ ...x, mid: undefined, att: (() => { try { return JSON.parse(x.att || '[]'); } catch (e) { return []; } })() })), max: L.length === 200 }); }
    // Corbeille : e-mails reçus et envoyés, questions des visiteurs, conversations avec les pros. Vidée d'elle-même après 30 jours.
    if (body.action === 'corbeille') { const T = body.type, ids = [...new Set(Array.isArray(body.ids) ? body.ids.map(String) : [])]; if (!['inbox', 'sentbox', 'messages', 'support'].includes(T) || !['jeter', 'remettre', 'supprimer'].includes(body.op) || !ids.length || ids.length > 200 || ids.some((x) => !P.idDoc(x))) return json(400, { error: 'Demande inconnue' });
      if (body.op === 'supprimer' && T === 'support') return json(400, { error: 'Cette conversation existe aussi chez le pro : elle reste dans la corbeille' });
      let n = 0; for (let i = 0; i < ids.length; i += 10) await Promise.all(ids.slice(i, i + 10).map(async (id) => { const d = await K.fsGet(`${T}/${id}`); if (!d) return;
        if (body.op === 'supprimer') { if (!d.trash) return; await effacer(K, T, id, d); } else await K.fsPatch(`${T}/${id}`, T === 'support' ? { trash: body.op === 'jeter' ? Date.now() : 0, trashN: body.op === 'jeter' ? (d.msgs || []).length : 0, ...(body.op === 'jeter' ? { unreadAdmin: false } : {}) } : { trash: body.op === 'jeter' ? Date.now() : 0, ...(T === 'inbox' && body.op === 'jeter' ? { read: true } : {}) }); n++; })); return json(200, { ok: true, n }); }
    if (body.action === 'corbVide') { let n = 0; for (const T of ['inbox', 'sentbox', 'messages']) for (const d of (await K.fsLast(T, 500)).filter((x) => x.trash && Date.now() - x.trash > 30 * 864e5).slice(0, 40)) { await effacer(K, T, d.id, d); n++; } return json(200, { n }); }
    if (body.action === 'inboxCode') return json(200, { key: await inboxToken(env) });
    if (body.action === 'inboxSet' || body.action === 'inboxDel' || body.action === 'inboxAtt') { const id = String(body.id || ''); if (!IDM.test(id)) return json(400, { error: 'Message inconnu' });
      if (body.action === 'inboxAtt') { const a = await K.fsGet(`inboxatt/${id}_${Math.min(9, Math.max(0, +body.i || 0))}`); return a ? json(200, { n: a.n, type: a.type, b64: a.b64 }) : json(404, { error: 'Pièce jointe introuvable' }); }
      const m = await K.fsGet('inbox/' + id); if (!m) return json(404, { error: 'Message introuvable' });
      if (body.action === 'inboxDel') { await effacer(K, 'inbox', id, m); return json(200, { ok: true }); }
      const up = {}; if (typeof body.read === 'boolean') up.read = body.read; if (typeof body.done === 'boolean') up.done = body.done; if (!Object.keys(up).length) return json(400, { error: 'Rien à modifier' }); await K.fsPatch('inbox/' + id, up); return json(200, { ok: true }); }
    // Coordonnées d'un pro : lieu principal et autres lieux, là où son site les lit vraiment
    if (body.action === 'places' || body.action === 'placesSet') { const slug = String(body.slug || ''); if (!/^[a-z0-9-]{2,60}$/.test(slug)) return json(400, { error: 'Site inconnu' });
      const site = await K.fsGet('sites/' + slug); if (!site) return json(404, { error: 'Site introuvable' }); const cfg = site.cfg || {};
      if (body.action === 'places') { const st = await K.fsGet('state/' + site.owner); let S = {}; if (st && st.json) S = JSON.parse(st.json); const E = S.SITE_EDIT || {};
        return json(200, { nom: cfg.nom || '', who: [cfg.fn, cfg.ln].filter(Boolean).join(' '), main: { adr: E.adresse ?? cfg.adr ?? '', ville: E.ville ?? cfg.ville ?? '', tel: E.tel ?? cfg.tel ?? '' }, lieux: (S.LIEUX || []).map((l) => ({ id: l.id, n: l.n || '', adr: l.adr || '', ville: l.ville || '', tel: l.tel || '', days: l.days || [] })) }); }
      const M = body.main || {}, nm = cut(body.nom, 80), who = cut(body.who, 80), main = { adr: cut(M.adr, 160), ville: cut(M.ville, 80), tel: cut(M.tel, 30) }, badTel = (t) => t && !/^[+\d][\d .()-]{7,24}$/.test(t);
      const L = (Array.isArray(body.lieux) ? body.lieux : []).slice(0, 20).map((l) => ({ id: String(l.id || ''), n: cut(l.n, 80), adr: cut(l.adr, 160), ville: cut(l.ville, 80), tel: cut(l.tel, 30) }));
      if (!nm) return json(400, { error: 'Indique le nom de l’établissement' }); if (L.some((l) => !l.n || !l.adr || !l.ville)) return json(400, { error: 'Nom, adresse et ville sont nécessaires pour chaque lieu' }); const bt = [main, ...L].find((x) => badTel(x.tel)); if (bt) return json(400, { error: `Numéro de téléphone à vérifier : ${bt.tel}` });
      const place = (E, LX) => { E.adresse = main.adr; E.ville = main.ville; E.tel = main.tel; if (E.heroTitle && E.heroTitle === cfg.nom) E.heroTitle = nm; for (const l of LX) { const n = L.find((y) => y.id === String(l.id)); if (n) Object.assign(l, { n: n.n, adr: n.adr, ville: n.ville, tel: n.tel }); } };
      await K.fsEdit('state/' + site.owner, (d) => { const S = JSON.parse(d.json || '{}'); S.SITE_EDIT = S.SITE_EDIT || {}; place(S.SITE_EDIT, S.LIEUX || []); return { json: JSON.stringify(S), at: Date.now(), base: +d.at || 0 }; });
      await K.fsEdit('avail/' + slug, (d) => { const S = JSON.parse(d.json || '{}'); S.siteEdit = S.siteEdit || {}; place(S.siteEdit, S.lieux || []); return { json: JSON.stringify(S), at: Date.now() }; });
      const [fn, ...ln] = who.split(' ');
      await K.fsEdit('sites/' + slug, (d) => ({ cfg: { ...(d.cfg || {}), nom: nm, ...(who ? { fn, ...(ln.length ? { ln: ln.join(' ') } : {}) } : {}), adr: main.adr, ville: main.ville.replace(/^\d{5}\s+/, ''), tel: main.tel } }));
      return json(200, { ok: true }); }
    // E-mail écrit depuis la console : part au nom de Kroma, les réponses arrivent sur l'adresse publique
    if (body.action === 'mail') {
      const to = String(body.to || '').trim().toLowerCase(), subject = String(body.subject || '').replace(/\s+/g, ' ').trim().slice(0, 150), text = String(body.text || '').trim().slice(0, 8000), quote = String(body.quote || '').trim().slice(0, 2000);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to)) return json(400, { error: 'Adresse du destinataire invalide' });
      if (!subject || !text) return json(400, { error: 'Écris un objet et un message' });
      const at = await P.envoyerMail(env, K, { to, name: body.name, subject, text, quote, inbox: IDM.test(String(body.inbox || '')) ? body.inbox : '' });
      return json(200, { ok: true, from: env.MAIL_FROM, at });
    }
    // Page « Claude » : propositions à valider, problèmes, liste d'attente, activité des pros, statut, journal
    if (body.action === 'claude') { const [cx, props, log, att, st, acc] = await Promise.all([claudeEtat(K), K.fsLast('props', 100), K.fsLast('claudelog', 40), P.attente(K), P.statut(K), K.fsGet('srvconf/accuses')]);
      return json(200, { cx, props: props.map((x) => ({ ...x, data: (() => { try { return JSON.parse(x.data || '{}'); } catch (e) { return {}; } })(), res: (() => { try { return JSON.parse(x.res || '{}'); } catch (e) { return {}; } })() })), log, attente: att, statut: st, accuses: !(acc && acc.on === false) }); }
    if (body.action === 'activite') return json(200, { pros: await P.activite(K) });
    if (body.action === 'propOk') return json(200, await P.valider(env, K, body.id, { texte: body.texte, objet: body.objet, force: body.force === true }));
    if (body.action === 'propNon') { await P.refuser(K, body.id, body.corrige === true ? 'corrige' : 'refuse'); return json(200, { ok: true }); }
    if (body.action === 'claudeOff') { await couper(K); return json(200, { ok: true }); }
    if (body.action === 'statutSet') { await P.mettreStatut(K, String(body.etat || ''), body.texte); return json(200, { ok: true }); }
    if (body.action === 'accuses') { await K.fsPatch('srvconf/accuses', { on: body.on === true }); return json(200, { ok: true }); }
    if (body.action === 'attDel') { const id = String(body.id || ''), m = /^m:([A-Za-z0-9]{15,40})$/.exec(id); if (m) await K.fsDel('messages/' + m[1]); else if (/^[0-9a-f]{32}$/.test(id)) await K.fsDel('attente/' + id); else return json(400, { error: 'Demande inconnue' }); return json(200, { ok: true }); }
    if (body.action === 'listUsers') {
      const users = []; let next = '';
      for (let i = 0; i < 20; i++) { const j = await idt(`/accounts:batchGet?maxResults=500${next ? '&nextPageToken=' + encodeURIComponent(next) : ''}`, null, 'GET');
        (j.users || []).forEach((u) => users.push({ uid: u.localId, email: u.email || '', created: +u.createdAt || 0, last: +u.lastLoginAt || 0, verified: !!u.emailVerified, anon: !u.email && !(u.providerUserInfo || []).length }));
        next = j.nextPageToken; if (!next) break; }
      return json(200, { users });
    }
    if (body.action === 'createUser') {
      const email = String(body.email || '').trim().toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json(400, { error: 'E-mail invalide' });
      const ex = await idt('/accounts:lookup', { email: [email] }).catch(() => ({}));
      if (ex.users && ex.users[0]) return json(200, { uid: ex.users[0].localId, existed: true });
      const j = await idt('/accounts', { email, emailVerified: false }); return json(200, { uid: j.localId, existed: false });
    }
    if (body.action === 'deleteUser') {
      const uid = String(body.uid || ''); if (!/^[A-Za-z0-9]{10,128}$/.test(uid)) return json(400, { error: 'Identifiant invalide' });
      if (uid === claims.sub) return json(400, { error: 'Impossible de supprimer ton propre compte administrateur' });
      await idt('/accounts:delete', { localId: uid }); return json(200, { ok: true });
    }
    return json(400, { error: 'Action inconnue' });
  } catch (e) { return json(e.net ? e.code : e.code === 501 ? 501 : 502, { ...(e.perime ? { perime: true } : {}), error: String(e.message || e).slice(0, 300) }); }
}
