// Kroma : paiements par carte vérifiés, avec Stripe Connect.
// Chaque pro relie son propre compte Stripe (l'argent va directement chez lui) ; Kroma crée la page de paiement
// avec le montant exact, et Stripe confirme le paiement au serveur (webhook) : séances débloquées, commande réservée.
// Secrets (Cloudflare) : STRIPE_SECRET_KEY (clé secrète du compte Stripe de Kroma), STRIPE_WEBHOOK_SECRET (webhook « Connect »),
// facultatif STRIPE_FEE_PCT (commission Kroma en %, 0 par défaut).
// POST /api/stripe { action: 'status' | 'connect' | 'dashboard' } (pro connecté) · { action: 'checkout', kind: 'quote' | 'order', id } (public)
// POST /api/stripe-webhook (Stripe)
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { orderKit } from './order.mjs';
const PROJECT = 'kroma-beta';
const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const json = (code, body) => new Response(JSON.stringify(body), { status: code, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const form = (o, pre = '') => Object.entries(o).flatMap(([k, v]) => { const key = pre ? `${pre}[${k}]` : k; if (v == null) return []; if (typeof v === 'object') return form(v, key); return [`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`]; });
async function api(env, path, params, acct, method = 'POST') {
  const r = await fetch('https://api.stripe.com/v1/' + path, { method, headers: { Authorization: 'Bearer ' + env.STRIPE_SECRET_KEY, 'content-type': 'application/x-www-form-urlencoded', ...(acct ? { 'Stripe-Account': acct } : {}) }, body: method === 'GET' ? undefined : form(params || {}).join('&') });
  const j = await r.json(); if (!r.ok) throw new Error((j.error && j.error.message) || 'Stripe'); return j; }
const cents = (n) => Math.round((+n || 0) * 100);
async function who(req) { const tok = String(req.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''); const { payload } = await jwtVerify(tok, JWKS, { issuer: `https://securetoken.google.com/${PROJECT}`, audience: PROJECT }); return { uid: payload.sub, email: String(payload.email || '') }; }

export async function handle(req, env) {
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée' });
  if (!env.STRIPE_SECRET_KEY) return json(503, { error: 'Le paiement par carte vérifié n’est pas encore activé sur Kroma.', off: true });
  const K = orderKit(env); let b; try { b = await req.json(); } catch (x) { return json(400, { error: 'Requête illisible' }); }
  const origin = new URL(req.url).origin, act = String(b.action || '');
  try {
    if (act === 'checkout') { // page de paiement au montant exact, sur le compte Stripe du pro
      const kind = String(b.kind || ''), id = String(b.id || '').slice(0, 40);
      let owner, amount, label, email = '', back;
      if (kind === 'quote') { if (!/^q[a-z0-9]{6,30}$/.test(id)) return json(400, { error: 'Devis inconnu' }); const q = await K.fsGet(`quotes/${id}`); if (!q || q.status !== 'accepted') return json(409, { error: 'Acceptez d’abord le devis.' });
        const paid = (+q.stripePaid || 0) + (+q.paidPro || 0), rest = Math.round(((+q.total || 0) - paid) * 100) / 100; if (rest <= 0.004) return json(409, { error: 'Ce devis est déjà réglé.' });
        const per = (+q.inst || 1) > 1 ? Math.round((+q.total || 0) / (+q.inst) * 100) / 100 : rest; amount = Math.min(rest, per); owner = q.owner; label = `${q.siteName || 'Devis'} · ${q.title || 'Devis'}`; email = q.email || ''; back = `${origin}/devis?id=${id}`; }
      else if (kind === 'order') { if (!/^o[a-z0-9]{6,30}$/.test(id)) return json(400, { error: 'Commande inconnue' }); const o = await K.fsGet(`orders/${id}`); if (!o || o.status !== 'pending') return json(409, { error: 'Cette commande n’est plus à régler.' });
        const d = K.pub(o); amount = +d.total || 0; owner = o.owner; label = `${d.siteName || 'Commande'} · ${(d.items || []).map((x) => x.q + ' × ' + x.name).join(', ')}`.slice(0, 250); email = d.email || ''; back = `${origin}/compte#ord`; }
      else return json(400, { error: 'Paiement inconnu' });
      if (!(amount >= 0.5)) return json(400, { error: 'Montant trop faible pour un paiement par carte.' });
      const acc = await K.fsGet(`stripeacc/${owner}`); if (!acc || !acc.acct || !acc.ok) return json(409, { error: 'Le paiement par carte n’est pas encore activé par ce professionnel.' });
      const fee = Math.round(cents(amount) * Math.max(0, Math.min(10, +env.STRIPE_FEE_PCT || 0)) / 100);
      const ses = await api(env, 'checkout/sessions', { mode: 'payment', 'payment_method_types[0]': 'card', line_items: { 0: { quantity: 1, price_data: { currency: 'eur', unit_amount: cents(amount), product_data: { name: label.slice(0, 250) } } } },
        ...(email ? { customer_email: email } : {}), success_url: kind === 'order' ? `${origin}/compte?paye=1#ord` : back + (back.includes('?') ? '&' : '?') + 'paye=1', cancel_url: back, locale: 'fr', metadata: { kind, id, owner }, payment_intent_data: { metadata: { kind, id, owner }, ...(fee ? { application_fee_amount: fee } : {}) } }, acc.acct);
      return json(200, { url: ses.url });
    }
    let U; try { U = await who(req); } catch (x) { return json(401, { error: 'Connectez-vous à votre espace pro.' }); }
    const pro = await K.fsGet(`pros/${U.uid}`); if (!pro) return json(403, { error: 'Espace pro introuvable.' });
    let acc = await K.fsGet(`stripeacc/${U.uid}`);
    if (act === 'status') { if (!acc || !acc.acct) return json(200, { connected: false });
      const a = await api(env, 'accounts/' + acc.acct, null, null, 'GET'), ok = !!(a.charges_enabled && a.details_submitted); if (ok !== !!acc.ok) await K.fsSet(`stripeacc/${U.uid}`, { ...acc, ok, at: Date.now() });
      return json(200, { connected: true, ok, pending: !ok, name: (a.settings && a.settings.dashboard && a.settings.dashboard.display_name) || (a.business_profile && a.business_profile.name) || '' }); }
    if (act === 'connect') { if (!acc || !acc.acct) { const a = await api(env, 'accounts', { type: 'standard', country: 'FR', email: U.email || pro.email || undefined, 'business_profile[url]': origin }); acc = { acct: a.id, ok: false, at: Date.now() }; await K.fsSet(`stripeacc/${U.uid}`, acc); }
      const l = await api(env, 'account_links', { account: acc.acct, refresh_url: `${origin}/pro?stripe=retry`, return_url: `${origin}/pro?stripe=ok`, type: 'account_onboarding' }); return json(200, { url: l.url }); }
    if (act === 'dashboard') return json(200, { url: 'https://dashboard.stripe.com/' });
    return json(400, { error: 'Action inconnue' });
  } catch (x) { return json(502, { error: 'Stripe : ' + String(x.message || x).slice(0, 160) }); }
}

// Confirmation de Stripe : signature vérifiée, puis devis / commande marqués payés
async function verify(body, sig, secret) { const parts = Object.fromEntries(String(sig || '').split(',').map((p) => p.split('='))); const t = parts.t, v1 = String(sig || '').split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  if (!t || !v1.length || Math.abs(Date.now() / 1000 - +t) > 600) return false;
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), mac = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(`${t}.${body}`));
  const hex = [...new Uint8Array(mac)].map((x) => x.toString(16).padStart(2, '0')).join(''); return v1.includes(hex); }
export async function webhook(req, env) {
  if (req.method !== 'POST') return new Response('ok');
  const body = await req.text(); if (!env.STRIPE_WEBHOOK_SECRET || !(await verify(body, req.headers.get('stripe-signature'), env.STRIPE_WEBHOOK_SECRET))) return new Response('signature', { status: 400 });
  const ev = JSON.parse(body); const K = orderKit(env), origin = new URL(req.url).origin;
  try {
    if (ev.type === 'account.updated') { const a = ev.data.object; const ok = !!(a.charges_enabled && a.details_submitted); /* le statut est relu par le pro à l'ouverture */ return new Response('ok'); }
    if (ev.type !== 'checkout.session.completed' && ev.type !== 'checkout.session.async_payment_succeeded') return new Response('ok');
    const s = ev.data.object; if (s.payment_status !== 'paid') return new Response('ok');
    const m = s.metadata || {}, amount = (s.amount_total || 0) / 100;
    const acc = await K.fsGet(`stripeacc/${m.owner}`); if (!acc || acc.acct !== ev.account) return new Response('compte', { status: 400 });
    if (m.kind === 'quote') { const q = await K.fsGet(`quotes/${m.id}`); if (!q) return new Response('ok'); const seen = Array.isArray(q.stripeSessions) ? q.stripeSessions : []; if (seen.includes(s.id)) return new Response('ok');
      await K.fsPatch(`quotes/${m.id}`, { stripePaid: Math.round(((+q.stripePaid || 0) + amount) * 100) / 100, stripeSessions: [...seen, s.id], payState: 'ok', payMethod: 'card', payAt: Date.now() }); }
    if (m.kind === 'order') { const o = await K.fsGet(`orders/${m.id}`); if (!o || o.status !== 'pending') return new Response('ok');
      const rec = { ...o, status: 'paid', paidAt: Date.now(), payMode: 'Carte (Stripe)', stripeSession: s.id, stripePaid: amount }; await K.fsSet(`orders/${m.id}`, rec); await K.notify('paid', { id: m.id, ...rec }, origin); }
  } catch (x) { return new Response('erreur', { status: 500 }); }
  return new Response('ok');
}
