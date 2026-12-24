// Kroma : boutique du site (« Click & collect »).
// La client(e) commande des produits sur le site du pro, règle en ligne, puis vient les chercher au cabinet.
// Tout passe par ce serveur (clé de service) : prix et stock sont vérifiés ici, jamais d'après le navigateur.
// POST /api/order { action, ... } avec le jeton Firebase de la personne connectée :
//   create (client) · mine (client) · cancel (client, avant paiement) · list (pro) · set (pro : paid | ready | done | cancelled)
import { createRemoteJWKSet, jwtVerify, SignJWT, importPKCS8 } from 'jose';
import { mailKit } from './mail.mjs';
import { pushTo } from './push.mjs';
import { blockedOf } from './block.mjs';
let env = {};
const PROJECT = 'kroma-beta', BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const json = (code, body) => new Response(JSON.stringify(body), { status: code, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const cut = (s, n) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const OPEN = ['pending', 'paid', 'ready'];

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
const val = (v) => v == null ? null : 'stringValue' in v ? v.stringValue : 'integerValue' in v ? +v.integerValue : 'booleanValue' in v ? v.booleanValue : 'doubleValue' in v ? v.doubleValue
  : 'arrayValue' in v ? (v.arrayValue.values || []).map(val) : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, val(x)])) : null;
const fields = (doc) => Object.fromEntries(Object.entries(doc.fields || {}).map(([k, v]) => [k, val(v)]));
const encV = (v) => Array.isArray(v) ? { arrayValue: { values: v.map(encV) } } : v && typeof v === 'object' ? { mapValue: { fields: enc(v) } } : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === 'boolean' ? { booleanValue: v } : v == null ? { nullValue: null } : { stringValue: String(v) };
const enc = (o) => { const f = {}; for (const [k, v] of Object.entries(o)) f[k] = encV(v); return f; };
async function fsPatch(path, o) { const mask = Object.keys(o).map((k) => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&'); const r = await fetch(`${BASE}/${path}?${mask}`, { method: 'PATCH', headers: { Authorization: 'Bearer ' + await saToken(), 'content-type': 'application/json' }, body: JSON.stringify({ fields: enc(o) }) }); if (!r.ok) throw new Error('écriture'); }
async function fsGet(path) { const r = await fetch(`${BASE}/${path}`, { headers: { Authorization: 'Bearer ' + await saToken() } }); if (r.status === 404) return null; if (!r.ok) throw new Error('lecture'); return fields(await r.json()); }
async function fsSet(path, o) { const r = await fetch(`${BASE}/${path}`, { method: 'PATCH', headers: { Authorization: 'Bearer ' + await saToken(), 'content-type': 'application/json' }, body: JSON.stringify({ fields: enc(o) }) }); if (!r.ok) throw new Error('écriture'); }
async function fsWhere(field, value, coll = 'orders') {
  const r = await fetch(`${BASE}:runQuery`, { method: 'POST', headers: { Authorization: 'Bearer ' + await saToken(), 'content-type': 'application/json' },
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId: coll }], where: { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: { stringValue: value } } }, limit: 300 } }) });
  if (!r.ok) throw new Error('requête'); const j = await r.json();
  return j.filter((x) => x.document).map((x) => ({ id: x.document.name.split('/').pop(), ...fields(x.document) }));
}
// E-mails aux étapes de la commande (client et pro) : jamais bloquants
async function notify(stage, o, origin) {
  try { const d = pub(o), it = (d.items || []).map((x) => `${x.q} × ${x.name}`).join(', '), quiet = d.needPay && !o.declared && ['created', 'cancelled'].includes(stage), P = quiet ? null : stage === 'created' ? ['🛍️ Nouvelle commande', ''] : stage === 'paid' && o.payMode === 'Carte (Stripe)' ? ['💳 Commande payée', ''] : stage === 'cancelled' && o.cancelledBy === 'client' ? ['Commande annulée', ''] : null;
    if (P) await pushTo(env, o.owner, { title: `${P[0]} : ${d.name || 'client(e)'}`, body: `${it} · ${(+d.total || 0).toFixed(2).replace('.', ',')} €`, url: '/pro?aller=produits', tag: 'cmd-' + o.id }); } catch (x) { /* */ }
  try { const { send, layout, para, eur } = mailKit(env); const d = pub(o), first = String(d.name || '').split(' ')[0], nom = d.siteName || 'votre pro';
  const list = (d.items || []).map((x) => `${x.q} × ${x.name}`).join('\n'), url = `${origin}/compte#ord`;
  const C = { created: d.needPay ? [`🛍️ Votre commande chez ${nom} : plus qu’à la régler`, 'Commande à confirmer', `Bonjour ${first},\n\nVotre commande :\n${list}\nTotal : ${eur(d.total)}\n\nElle n’est pas encore validée. Par carte, elle l’est dès le paiement. Par Wero ou virement, cochez « J’ai payé » dans votre espace client (rubrique Compte › Commandes) une fois le paiement fait.\n\nSi vous l’avez déjà réglée, ne tenez pas compte de ce message.`] : [`🛍️ Commande enregistrée chez ${nom}`, 'Commande enregistrée', `Bonjour ${first},\n\nMerci pour votre commande :\n${list}\nTotal : ${eur(d.total)}\n\n${nom} vous contacte pour le règlement. Dès que le paiement est reçu, elle est réservée à votre nom et vous venez la chercher au cabinet.`],
    paid: [`✅ Paiement reçu : votre commande est réservée`, 'Commande réservée', `Bonjour ${first},\n\n${nom} a bien reçu votre paiement de ${eur(d.total)}. Votre commande est réservée à votre nom :\n${list}\n\nVous serez prévenu(e) dès qu’elle est prête. Votre facture est disponible dans votre espace client.`],
    ready: [`📦 Votre commande est prête`, 'Commande prête', `Bonjour ${first},\n\nVotre commande vous attend chez ${nom} :\n${list}\n\nVous pouvez venir la chercher aux heures d’ouverture.`],
    done: [`🙏 Merci pour votre achat chez ${nom}`, 'Commande retirée', `Bonjour ${first},\n\nVous avez retiré votre commande :\n${list}\n\nMerci et à bientôt ! Votre facture reste disponible dans votre espace client (rubrique Compte › Commandes).`],
    packok: [`✅ Paiement validé : réservez vos séances`, 'Vos séances sont prêtes', `Bonjour ${first},\n\n${nom} a bien reçu votre paiement de ${eur(d.total)} :\n${list}\n\nVous pouvez réserver vos séances depuis votre espace client : quelques-unes maintenant, les autres plus tard.`],
    cancelled: [`Commande annulée`, 'Commande annulée', `Bonjour ${first},\n\nVotre commande chez ${nom} a été annulée :\n${list}\n\nSi vous l’aviez déjà réglée, ${nom} vous rembourse.`] }[stage];
  if (C && d.email) await send(d.email, d.name || '', C[0], layout({ pro: nom, title: C[1], text: para(C[2]), btn: stage === 'packok' ? 'Réserver mes séances' : 'Voir ma commande', url: stage === 'packok' ? `${origin}/compte#packs` : url, foot: `Envoyé par Kroma pour ${nom}.` }), null);
  const card = stage === 'paid' && o.payMode === 'Carte (Stripe)';
  if (card || (!(d.needPay && !o.declared) && (stage === 'created' || (stage === 'cancelled' && o.cancelledBy === 'client')))) { const pro = await fsGet(`pros/${o.owner}`); if (pro && pro.email) await send(pro.email, '', card ? `💳 Commande payée : ${d.name}` : stage === 'created' ? `🛍️ Nouvelle commande en ligne : ${d.name}` : `Commande annulée par ${d.name}`, layout({ pro: nom, title: card ? 'Commande payée par carte' : stage === 'created' ? 'Nouvelle commande' : 'Commande annulée', text: para(`${d.name}${d.phone ? ' (' + d.phone + ')' : ''}\n${list}\nTotal : ${eur(d.total)}${stage === 'created' ? '\n\nQuand le paiement arrive, touchez « Paiement reçu » dans Plus › Produits et stock.' : ''}`), btn: 'Ouvrir Kroma', url: `${origin}/pro`, foot: 'Kroma' }), null); }
  } catch (x) { /* l'e-mail ne bloque jamais la commande */ } }
const pub = (o) => { let d = {}, inv = null; try { d = JSON.parse(o.json || '{}'); } catch (e) { /* */ } try { inv = o.inv ? JSON.parse(o.inv) : null; } catch (e) { inv = null; } return { inv, declared: o.declared || '', declaredAt: o.declaredAt || 0, id: o.id, status: o.status, at: o.at, paidAt: o.paidAt || 0, doneAt: o.doneAt || 0, site: o.site, ...d }; };

// Outils partagés avec le paiement Stripe (lib/stripe.mjs)
async function fsDel(path) { const r = await fetch(`${BASE}/${path}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + await saToken() } }); if (!r.ok && r.status !== 404) throw new Error('suppression'); }
// Les n documents les plus récents d'une collection
async function fsLast(coll, n) { const r = await fetch(`${BASE}:runQuery`, { method: 'POST', headers: { Authorization: 'Bearer ' + await saToken(), 'content-type': 'application/json' }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: coll }], orderBy: [{ field: { fieldPath: 'at' }, direction: 'DESCENDING' }], limit: n } }) });
  if (!r.ok) throw new Error('requête'); return (await r.json()).filter((x) => x.document).map((x) => ({ id: x.document.name.split('/').pop(), ...fields(x.document) })); }
// Lecture puis écriture seulement si personne n'a modifié le document entre-temps
async function fsEdit(path, fn) { for (let i = 0; i < 3; i++) { const r = await fetch(`${BASE}/${path}`, { headers: { Authorization: 'Bearer ' + await saToken() } }); if (r.status === 404) return false; if (!r.ok) throw new Error('lecture');
  const d = await r.json(), o = fn(fields(d)); if (!o) return true; const mask = Object.keys(o).map((k) => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&');
  const w = await fetch(`${BASE}/${path}?${mask}&currentDocument.updateTime=${encodeURIComponent(d.updateTime)}`, { method: 'PATCH', headers: { Authorization: 'Bearer ' + await saToken(), 'content-type': 'application/json' }, body: JSON.stringify({ fields: enc(o) }) }); if (w.ok) return true; if (![400, 409, 412].includes(w.status)) throw new Error('écriture'); }
  throw new Error('Le pro est en train d’enregistrer : réessaie dans un instant'); }
export const orderKit = (e) => { if (e) env = e; return { fsGet, fsSet, fsPatch, fsWhere, fsDel, fsLast, fsEdit, notify, pub, saToken, fields }; };
export async function handle(req, e) {
  env = e || {};
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée' });
  let b; try { b = await req.json(); } catch (x) { return json(400, { error: 'Requête illisible' }); }
  // Devis accepté (page publique du devis) : le forfait part tout de suite dans l'espace client, sans attendre que le pro ouvre son appli
  if (b && b.action === 'quotePay') { try { const id = cut(b.id, 40), m = String(b.method || ''); if (!/^q[a-z0-9]{6,30}$/.test(id) || !['card', 'wero', 'virement', 'especes'].includes(m)) return json(400, { error: 'Demande invalide' });
    const q = await fsGet(`quotes/${id}`); if (!q || q.status !== 'accepted') return json(409, { error: 'Devis non accepté' }); if (q.payState === 'ok') return json(200, { ok: true, payState: 'ok' });
    const st = m === 'card' ? 'card' : 'pending'; await fsPatch(`quotes/${id}`, { payMethod: m, payState: st, payAt: Date.now() }); if (st === 'pending' && q.payMethod !== m) await pushTo(env, q.owner, { title: `💶 Paiement à valider : ${q.client || 'client(e)'}`, body: `${q.title || 'Devis'} · ${m === 'especes' ? 'espèces' : m === 'wero' ? 'Wero' : 'virement'}`, url: '/pro?aller=devis', tag: 'pay-' + id }); return json(200, { ok: true, payState: st }); } catch (x) { return json(500, { error: 'Service indisponible' }); } }
  if (b && b.action === 'quoteRefuse') { try { const id = cut(b.id, 40); if (!/^q[a-z0-9]{6,30}$/.test(id)) return json(400, { error: 'Devis inconnu' });
    const q = await fsGet(`quotes/${id}`); if (!q) return json(404, { error: 'Devis inconnu' }); if (q.status === 'accepted') return json(409, { error: 'Devis déjà accepté' });
    await fsPatch(`quotes/${id}`, { status: 'refused', refusedAt: Date.now() }); if (q.status !== 'refused') await pushTo(env, q.owner, { title: `Devis refusé : ${q.client || 'client(e)'}`, body: q.title || '', url: '/pro?aller=devis', tag: 'dev-' + id }); return json(200, { ok: true }); } catch (x) { return json(500, { error: 'Service indisponible' }); } }
  if (b && b.action === 'quoteAccepted') { try {
    const id = cut(b.id, 40); if (!/^q[a-z0-9]{6,30}$/.test(id)) return json(400, { error: 'Devis inconnu' });
    const q = await fsGet(`quotes/${id}`); if (!q || q.status !== 'accepted') return json(409, { error: 'Devis non accepté' });
    if (!q.pushedAt) { await fsPatch(`quotes/${id}`, { pushedAt: Date.now() }); await pushTo(env, q.owner, { title: `✍️ Devis accepté : ${q.client || 'client(e)'}`, body: `${q.title || ''} · ${(+q.total || 0).toFixed(2).replace('.', ',')} €`, url: '/pro?aller=devis', tag: 'dev-' + id }); }
    if (Array.isArray(q.psIds) && q.psIds.length) return json(200, { ok: true, psIds: q.psIds });
    const L = Array.isArray(q.lines) && q.lines.length ? q.lines : (q.sess === false ? [] : (q.svcId ? [{ kind: 'svc', id: q.svcId, name: q.svcName, n: q.n, unit: (q.total || 0) / Math.max(1, q.n || 1) }] : []));
    const brut = L.reduce((a, l) => a + (+l.unit || 0) * (+l.n || 0), 0) || 1, G = [], custom = [];
    for (const l of L) { let sid = l.id; if (l.kind === 'custom') { sid = 'sd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); custom.push({ id: sid, name: cut(l.name, 80), dur: +l.dur || 60, unit: +l.unit || 0 }); } else if (l.kind !== 'svc' || !sid) continue;
      const g = G.find((x) => x.id === sid); if (g) { g.n += +l.n || 0; g.v += (+l.unit || 0) * (+l.n || 0); } else G.push({ id: sid, name: cut(l.name, 80), n: +l.n || 0, v: (+l.unit || 0) * (+l.n || 0) }); }
    if (!G.length || !q.email) return json(200, { ok: true, psIds: [] });
    const d = new Date().toISOString().slice(0, 10), e2 = new Date(); e2.setUTCMonth(e2.getUTCMonth() + 12); const exp = e2.toISOString().slice(0, 10), psIds = [];
    for (let i = 0; i < G.length; i++) { const g = G[i], psId = 'ps' + (Date.now() + i), price = Math.round((+q.total || 0) * g.v / brut * 100) / 100; psIds.push(psId);
      await fsSet(`packs/${q.owner}_${psId}`, { id: psId, email: String(q.email).toLowerCase(), name: q.client || '', label: G.length > 1 ? `${q.title} · ${g.name}` : (q.title || g.name), svcs: [g.id], n: g.n, used: 0, exp, date: d, owner: q.owner, site: q.site, siteName: q.siteName || '', price, quote: id, at: Date.now() }); }
    await fsPatch(`quotes/${id}`, { psIds, psId: psIds[0], srvPacks: G.map((g, i) => ({ psId: psIds[i], svc: g.id, n: g.n, name: g.name })), custom });
    return json(200, { ok: true, psIds }); } catch (x) { return json(500, { error: 'Service indisponible' }); } }
  const tok = String(req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  let uid, email = ''; try { const { payload } = await jwtVerify(tok, JWKS, { issuer: `https://securetoken.google.com/${PROJECT}`, audience: PROJECT }); uid = payload.sub; email = String(payload.email || ''); } catch (x) { return json(401, { error: 'Connectez-vous à votre compte Kroma.' }); }
  try {
    const act = String(b.action || '');
    if (act === 'create') {
      const slug = cut(b.slug, 60).toLowerCase(); if (!/^[a-z0-9-]{2,60}$/.test(slug)) return json(400, { error: 'Boutique inconnue' });
      const site = await fsGet(`sites/${slug}`); if (!site || !site.owner) return json(404, { error: 'Boutique inconnue' });
      const av = await fsGet(`avail/${slug}`); let P = {}; try { P = JSON.parse(av && av.json || '{}'); } catch (x) { P = {}; }
      const shop = Array.isArray(P.shop) ? P.shop : []; if (!shop.length) return json(400, { error: 'Cette boutique est fermée pour le moment.' });
      const want = (Array.isArray(b.items) ? b.items : []).slice(0, 20).map((x) => ({ id: cut(x.id, 40), q: Math.max(0, Math.min(20, parseInt(x.q, 10) || 0)) })).filter((x) => x.q > 0);
      if (!want.length) return json(400, { error: 'Choisissez au moins un produit.' });
      // stock retenu : commandes payées, déclarées payées, ou en cours de paiement depuis moins de 30 min
      const open = (await fsWhere('site', slug)).filter((o) => OPEN.includes(o.status) && (o.status !== 'pending' || o.declared || !pub(o).needPay || Date.now() - (+o.at || 0) < 1800000)), held = {};
      for (const o of open) for (const it of (pub(o).items || [])) held[it.id] = (held[it.id] || 0) + it.q;
      const items = []; for (const w of want) { const p = shop.find((x) => x.id === w.id); if (!p) return json(400, { error: 'Un produit n’est plus disponible.' });
        const left = Math.max(0, (+p.stock || 0) - (held[p.id] || 0)); if (w.q > left) return json(409, { error: left ? `Il ne reste que ${left} « ${p.name} ».` : `« ${p.name} » n’est plus en stock.` });
        items.push({ id: p.id, name: cut(p.name, 80), price: Math.round((+p.price || 0) * 100) / 100, q: w.q }); }
      const total = Math.round(items.reduce((a, x) => a + x.price * x.q, 0) * 100) / 100;
      const name = cut(b.name, 80), phone = cut(b.phone, 30); if (!name) return json(400, { error: 'Indiquez votre nom.' });
      const id = 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), at = Date.now();
      const data = { items, total, name, phone, email: cut(email || b.email, 120), note: cut(b.note, 300), siteName: cut((site.cfg && site.cfg.nom) || P.siteEdit?.heroTitle || '', 80), pay: /^https:\/\//.test(P.pay || '') ? P.pay : '', stripe: !!P.stripeOn, needPay: !!(P.stripeOn || P.wero || P.weroTel || P.iban) };
      const rec = { owner: site.owner, client: uid, site: slug, status: 'pending', at, json: JSON.stringify(data) }; await fsSet(`orders/${id}`, rec); await notify('created', { id, ...rec }, new URL(req.url).origin);
      return json(200, { ok: true, order: { id, status: 'pending', at, site: slug, ...data } });
    }
    // Cure (ou séance à l'unité) réglée par Wero ou virement : enregistrée en attente, débloquée quand le pro valide le paiement
    if (act === 'createPack') { if (!email) return json(400, { error: 'Ajoutez une adresse e-mail à votre compte client.' });
      const slug = cut(b.slug, 60).toLowerCase(); if (!/^[a-z0-9-]{2,60}$/.test(slug)) return json(400, { error: 'Site inconnu' }); const site = await fsGet(`sites/${slug}`); if (!site || !site.owner) return json(404, { error: 'Site inconnu' });
      if ((await blockedOf({ fsGet }, site.owner, { uid, email, phone: b.phone })).rdv) return json(403, { error: 'La réservation en ligne n’est pas disponible pour votre compte. Contactez directement le professionnel.' });
      const av = await fsGet(`avail/${slug}`); let P = {}; try { P = JSON.parse(av && av.json || '{}'); } catch (x) { P = {}; }
      const sv = b.svc ? (P.services || []).find((x) => x.id === String(b.svc)) : null, sp = sv && /^\s*(\d+(?:[.,]\d{1,2})?)\s*€\s*$/.exec(String(sv.price || '').replace(/(\d)\s(?=\d{3}(?!\d))/g, '$1'));
      const pk = b.svc ? (sp ? { id: 'solo_' + sv.id, name: `Séance · ${sv.name}`, n: 1, months: 3, svcs: [sv.id], price: parseFloat(sp[1].replace(',', '.')) } : null) : (P.seances || []).find((x) => x.id === String(b.pack || '') && x.online !== false);
      if (!pk || !(+pk.n > 0) || !(+pk.price > 0)) return json(404, { error: 'Cette cure n’est plus en vente.' }); if (!P.wero && !P.weroTel && !P.iban) return json(409, { error: 'Ce moyen de paiement n’est pas proposé.' });
      const old = (await fsWhere('client', uid)).map(pub).find((o) => o.site === slug && o.status === 'pending' && o.pack && o.pack.id === pk.id); if (old) return json(200, { ok: true, order: old });
      const name = cut(b.name, 80) || email, id = 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), at = Date.now(), total = Math.round(+pk.price * 100) / 100;
      const data = { items: [{ id: 'pk:' + pk.id, name: cut(pk.name, 120), price: total, q: 1 }], total, name, phone: cut(b.phone, 30), email: cut(email, 120), note: '', siteName: cut((site.cfg && site.cfg.nom) || '', 80), pay: '', stripe: false, needPay: true, pack: { id: pk.id, label: cut(pk.name, 120), n: +pk.n, months: +pk.months || 12, svcs: (pk.svcs || []).slice(0, 60) } };
      await fsSet(`orders/${id}`, { owner: site.owner, client: uid, site: slug, status: 'pending', at, json: JSON.stringify(data) }); return json(200, { ok: true, order: { id, status: 'pending', at, site: slug, ...data } }); }
    // « J'ai fait le virement / le Wero » : le client le déclare, le pro vérifie puis valide
    if (act === 'declare') { const id = cut(b.id, 40), m = String(b.method || ''); if (!/^o[a-z0-9]{6,30}$/.test(id) || !['wero', 'virement'].includes(m)) return json(400, { error: 'Demande invalide' });
      const o = await fsGet(`orders/${id}`); if (!o || o.client !== uid) return json(404, { error: 'Commande inconnue' }); if (o.status !== 'pending') return json(409, { error: 'Cette commande n’est plus à régler.' });
      const d = pub(o), first = o.declared !== m; await fsPatch(`orders/${id}`, { declared: m, declaredAt: Date.now() });
      if (first) { const M = m === 'wero' ? 'Wero' : 'virement', t2 = (+d.total || 0).toFixed(2).replace('.', ',') + ' €'; await pushTo(env, o.owner, { title: `💶 ${d.name || 'Client(e)'} dit avoir payé (${M})`, body: `${t2} · ${(d.items || []).map((x) => x.name).join(', ')}. Vérifiez votre compte, puis validez.`, url: '/pro?aller=produits', tag: 'cmd-' + id });
        try { const { send, layout, para } = mailKit(env), pro = await fsGet(`pros/${o.owner}`); if (pro && pro.email) await send(pro.email, '', `💶 Paiement à vérifier : ${d.name} · ${t2}`, layout({ pro: d.siteName || 'Kroma', title: 'Paiement à vérifier', text: para(`${d.name}${d.phone ? ' (' + d.phone + ')' : ''} indique avoir payé ${t2} par ${M}.\n${(d.items || []).map((x) => `${x.q} × ${x.name}`).join('\n')}\n\nVérifiez que l’argent est bien arrivé, puis touchez « Paiement reçu » dans Plus › Produits et stock.`), btn: 'Ouvrir Kroma', url: `${new URL(req.url).origin}/pro`, foot: 'Kroma' }), null); } catch (x) { /* */ } }
      return json(200, { ok: true, declared: m }); }
    if (act === 'quotes') { const em = email.toLowerCase(); if (!em) return json(200, { quotes: [] });
      const L = (await fsWhere('email', em, 'quotes')).filter((q) => q.status !== 'refused').map((q) => ({ id: q.id, title: q.title, siteName: q.siteName, site: q.site, total: q.total, n: q.n, svcName: q.svcName, status: q.status, at: q.at, signed: q.signed || '', acceptedAt: q.acceptedAt || 0 }));
      return json(200, { quotes: L.sort((a, c) => (c.at || 0) - (a.at || 0)) }); }
    if (act === 'mine') return json(200, { orders: (await fsWhere('client', uid)).map(pub).sort((a, c) => c.at - a.at) });
    if (act === 'list') return json(200, { orders: (await fsWhere('owner', uid)).map(pub).sort((a, c) => c.at - a.at) });
    if (act === 'cancel' || act === 'set') {
      const id = cut(b.id, 40); if (!/^o[a-z0-9]{6,30}$/.test(id)) return json(400, { error: 'Commande inconnue' });
      const o = await fsGet(`orders/${id}`); if (!o) return json(404, { error: 'Commande inconnue' });
      if (act === 'cancel') { if (o.client !== uid) return json(403, { error: 'Accès refusé' }); if (o.status !== 'pending') return json(409, { error: 'Commande déjà réglée : contactez votre pro pour l’annuler.' });
        await fsSet(`orders/${id}`, { ...o, status: 'cancelled', cancelledBy: 'client' }); await notify('cancelled', { id, ...o, cancelledBy: 'client' }, new URL(req.url).origin); return json(200, { ok: true }); }
      if (o.owner !== uid) return json(403, { error: 'Accès refusé' });
      const st = String(b.status || ''); if (!['paid', 'ready', 'done', 'cancelled'].includes(st)) return json(400, { error: 'Statut inconnu' });
      const extra = st === 'paid' ? { paidAt: Date.now(), payMode: cut(b.mode, 30) } : st === 'done' ? { doneAt: Date.now() } : st === 'cancelled' ? { cancelledBy: 'pro' } : {};
      if (b.inv && typeof b.inv === 'string' && b.inv.length < 20000) extra.inv = b.inv;
      const dp = pub(o); if (dp.pack && ['paid', 'ready', 'done'].includes(st)) { // cure validée par le pro : séances débloquées, rien à retirer au cabinet
        if (!o.packDone) { const psId = 'ps' + Date.now() + String(Math.floor(Math.random() * 1000)).padStart(3, '0'), e2 = new Date(); e2.setUTCMonth(e2.getUTCMonth() + (+dp.pack.months || 12)); const exp = e2.toISOString().slice(0, 10);
          await fsSet(`packs/${o.owner}_${psId}`, { id: psId, packId: dp.pack.id, email: String(dp.email || '').toLowerCase(), name: dp.name || '', phone: dp.phone || '', label: dp.pack.label, svcs: dp.pack.svcs || [], n: +dp.pack.n || 0, used: 0, exp, date: new Date().toISOString().slice(0, 10), owner: o.owner, site: o.site, siteName: dp.siteName || '', price: +dp.total || 0, mode: extra.payMode || 'Virement', source: 'en ligne', order: id, at: Date.now() });
          extra.packDone = psId; }
        const rec = { ...o, status: 'done', ...extra, paidAt: o.paidAt || Date.now(), doneAt: Date.now() }; await fsSet(`orders/${id}`, rec); if (!o.packDone) await notify('packok', { id, ...rec }, new URL(req.url).origin); return json(200, { ok: true, status: 'done' }); }
      const prev = o.status; await fsSet(`orders/${id}`, { ...o, status: st, ...extra }); if (prev !== st) await notify(st, { id, ...o, status: st, ...extra }, new URL(req.url).origin); return json(200, { ok: true });
    }
    return json(400, { error: 'Action inconnue' });
  } catch (x) { return json(500, { error: 'Le service est momentanément indisponible. Réessayez dans un instant.' }); }
}
