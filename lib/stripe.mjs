// Kroma : paiements par carte vérifiés, avec Stripe Connect.
// Chaque pro relie son propre compte Stripe (l'argent va directement chez lui) ; Kroma crée la page de paiement
// avec le montant exact, et Stripe confirme le paiement au serveur (webhook) : séances débloquées, commande réservée.
// Secrets (Cloudflare) : STRIPE_SECRET_KEY (clé secrète du compte Stripe de Kroma), STRIPE_WEBHOOK_SECRET (webhook « Connect »),
// facultatif STRIPE_FEE_PCT (commission Kroma en %, 0 par défaut).
// POST /api/stripe { action: 'status' | 'connect' | 'dashboard' } (pro connecté) · { action: 'checkout', kind: 'quote' | 'order', id } (public)
// POST /api/stripe-webhook (Stripe)
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { orderKit } from './order.mjs';
import { pushTo } from './push.mjs';
import { mailKit } from './mail.mjs';
import { blockedOf } from './block.mjs';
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
      else if (kind === 'abo') { // abonnement mensuel par carte : client connecté obligatoire
        let C; try { C = await who(req); } catch (x) { return json(401, { error: 'Connectez-vous à votre compte client pour vous abonner.' }); }
        const slug = String(b.slug || '').toLowerCase(); if (!/^[a-z0-9-]{2,60}$/.test(slug)) return json(400, { error: 'Site inconnu' }); const site = await K.fsGet(`sites/${slug}`); if (!site || !site.owner) return json(404, { error: 'Site inconnu' });
        const av = await K.fsGet(`avail/${slug}`); let P = {}; try { P = JSON.parse(av && av.json || '{}'); } catch (x) { P = {}; } const pl = (P.abos || []).find((x) => x.id === String(b.plan || '')); if (!pl) return json(404, { error: 'Formule introuvable' });
        if ((await blockedOf(K, site.owner, { uid: C.uid, email: C.email, phone: b.phone })).rdv) return json(403, { error: 'La réservation en ligne n’est pas disponible pour votre compte. Contactez directement le professionnel.' });
        const acc = await K.fsGet(`stripeacc/${site.owner}`); if (!acc || !acc.acct || !acc.ok) return json(409, { error: 'L’abonnement en ligne n’est pas encore activé par ce professionnel.' });
        const fee = Math.max(0, Math.min(10, +env.STRIPE_FEE_PCT || 0)), meta = { kind: 'abo', plan: pl.id, owner: site.owner, slug, client: C.uid, email: C.email, name: String(b.name || '').slice(0, 80) };
        const ses = await api(env, 'checkout/sessions', { mode: 'subscription', 'payment_method_types[0]': 'card', line_items: { 0: { quantity: 1, price_data: { currency: 'eur', unit_amount: cents(pl.price), recurring: { interval: 'month' }, product_data: { name: `${(site.cfg && site.cfg.nom) || 'Abonnement'} · ${pl.name}`.slice(0, 250) } } } },
          customer_email: C.email || undefined, success_url: `${origin}/${slug}?abonne={CHECKOUT_SESSION_ID}#reserver`, cancel_url: `${origin}/${slug}#abonnements`, locale: 'fr', metadata: meta, subscription_data: { metadata: meta, ...(fee ? { application_fee_percent: fee } : {}) } }, acc.acct);
        return json(200, { url: ses.url }); }
      else if (kind === 'pack') { // cure / forfait de séances payé en une fois : client connecté obligatoire, prix relu sur le serveur
        let C; try { C = await who(req); } catch (x) { return json(401, { error: 'Connectez-vous à votre compte client pour acheter cette cure.' }); } if (!C.email) return json(400, { error: 'Ajoutez une adresse e-mail à votre compte client.' });
        const slug = String(b.slug || '').toLowerCase(); if (!/^[a-z0-9-]{2,60}$/.test(slug)) return json(400, { error: 'Site inconnu' }); const site = await K.fsGet(`sites/${slug}`); if (!site || !site.owner) return json(404, { error: 'Site inconnu' });
        const av = await K.fsGet(`avail/${slug}`); let P = {}; try { P = JSON.parse(av && av.json || '{}'); } catch (x) { P = {}; }
        // séance supplémentaire à l'unité (quota du mois atteint ou cure terminée) : prix de la prestation, relu sur le serveur
        const sv = b.svc ? (P.services || []).find((x) => x.id === String(b.svc)) : null, sp = sv && /^\s*(\d+(?:[.,]\d{1,2})?)\s*€\s*$/.exec(String(sv.price || '').replace(/(\d)\s(?=\d{3}(?!\d))/g, '$1'));
        const pk = b.svc ? (sp ? { id: 'solo_' + sv.id, name: `Séance · ${sv.name}`, n: 1, months: 3, svcs: [sv.id], price: parseFloat(sp[1].replace(',', '.')) } : null) : (P.seances || []).find((x) => x.id === String(b.pack || '') && x.online !== false); if (!pk || !(+pk.n > 0)) return json(404, { error: 'Cette cure n’est plus en vente.' });
        if (!(+pk.price >= 0.5)) return json(400, { error: 'Montant trop faible pour un paiement par carte.' });
        if ((await blockedOf(K, site.owner, { uid: C.uid, email: C.email, phone: b.phone })).rdv) return json(403, { error: 'La réservation en ligne n’est pas disponible pour votre compte. Contactez directement le professionnel.' });
        const acc = await K.fsGet(`stripeacc/${site.owner}`); if (!acc || !acc.acct || !acc.ok) return json(409, { error: 'Le paiement par carte n’est pas encore activé par ce professionnel.' });
        const fee = Math.round(cents(pk.price) * Math.max(0, Math.min(10, +env.STRIPE_FEE_PCT || 0)) / 100), nom = (site.cfg && site.cfg.nom) || '';
        const meta = { kind: 'pack', pack: pk.id, owner: site.owner, slug, client: C.uid, email: C.email.toLowerCase(), name: String(b.name || '').slice(0, 80), phone: String(b.phone || '').slice(0, 30), label: String(pk.name || '').slice(0, 120), n: +pk.n, months: +pk.months || 12, svcs: (pk.svcs || []).join(',').slice(0, 480) };
        const ses = await api(env, 'checkout/sessions', { mode: 'payment', 'payment_method_types[0]': 'card', line_items: { 0: { quantity: 1, price_data: { currency: 'eur', unit_amount: cents(pk.price), product_data: { name: `${nom ? nom + ' · ' : ''}${pk.name} (${pk.n} séance${pk.n > 1 ? 's' : ''})`.slice(0, 250) } } } },
          customer_email: C.email, success_url: `${origin}/${slug}?cure={CHECKOUT_SESSION_ID}#reserver`, cancel_url: `${origin}/${slug}#honoraires`, locale: 'fr', metadata: meta, payment_intent_data: { metadata: { kind: 'pack', pack: pk.id, owner: site.owner }, ...(fee ? { application_fee_amount: fee } : {}) } }, acc.acct);
        return json(200, { url: ses.url }); }
      else if (kind === 'gift') { // bon cadeau acheté sur le site : montant choisi dans la liste du pro
        const slug = String(b.slug || '').toLowerCase(); if (!/^[a-z0-9-]{2,60}$/.test(slug)) return json(400, { error: 'Site inconnu' }); const site = await K.fsGet(`sites/${slug}`); if (!site || !site.owner) return json(404, { error: 'Site inconnu' });
        const av = await K.fsGet(`avail/${slug}`); let P = {}; try { P = JSON.parse(av && av.json || '{}'); } catch (x) { P = {}; } const G = P.gift, m = +b.amount; if (!G || !(G.amounts || []).some((x) => +x === m) || !(m >= 5)) return json(400, { error: 'Ce montant n’est pas proposé.' });
        const mail = String(b.email || '').trim().toLowerCase(), buyer = String(b.buyer || '').trim().slice(0, 80), pour = String(b.for || '').trim().slice(0, 80); if (!buyer || mail.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) return json(400, { error: 'Indiquez votre nom et votre adresse e-mail.' });
        const acc = await K.fsGet(`stripeacc/${site.owner}`); if (!acc || !acc.acct || !acc.ok) return json(409, { error: 'Le paiement par carte n’est pas encore activé par ce professionnel.' });
        const fee = Math.round(cents(m) * Math.max(0, Math.min(10, +env.STRIPE_FEE_PCT || 0)) / 100), nom = (site.cfg && site.cfg.nom) || '';
        const ses = await api(env, 'checkout/sessions', { mode: 'payment', 'payment_method_types[0]': 'card', line_items: { 0: { quantity: 1, price_data: { currency: 'eur', unit_amount: cents(m), product_data: { name: `Bon cadeau ${nom}`.slice(0, 250) } } } }, customer_email: mail, success_url: `${origin}/${slug}?cadeau=ok#cadeaux`, cancel_url: `${origin}/${slug}#cadeaux`, locale: 'fr',
          metadata: { kind: 'gift', owner: site.owner, slug, email: mail, buyer, for: pour, months: +G.months || 12 }, payment_intent_data: { metadata: { kind: 'gift', owner: site.owner }, ...(fee ? { application_fee_amount: fee } : {}) } }, acc.acct);
        return json(200, { url: ses.url }); }
      else return json(400, { error: 'Paiement inconnu' });
      if (!(amount >= 0.5)) return json(400, { error: 'Montant trop faible pour un paiement par carte.' });
      const acc = await K.fsGet(`stripeacc/${owner}`); if (!acc || !acc.acct || !acc.ok) return json(409, { error: 'Le paiement par carte n’est pas encore activé par ce professionnel.' });
      const fee = Math.round(cents(amount) * Math.max(0, Math.min(10, +env.STRIPE_FEE_PCT || 0)) / 100);
      const ses = await api(env, 'checkout/sessions', { mode: 'payment', 'payment_method_types[0]': 'card', line_items: { 0: { quantity: 1, price_data: { currency: 'eur', unit_amount: cents(amount), product_data: { name: label.slice(0, 250) } } } },
        ...(email ? { customer_email: email } : {}), success_url: kind === 'order' ? `${origin}/compte?paye=1#ord` : back + (back.includes('?') ? '&' : '?') + 'paye=1', cancel_url: back, locale: 'fr', metadata: { kind, id, owner }, payment_intent_data: { metadata: { kind, id, owner }, ...(fee ? { application_fee_amount: fee } : {}) } }, acc.acct);
      return json(200, { url: ses.url });
    }
    if (act === 'mysubs' || act === 'cancelsub') { let C; try { C = await who(req); } catch (x) { return json(401, { error: 'Connectez-vous.' }); }
      const L = (await K.fsWhere('client', C.uid, 'subs')).filter((x) => !b.slug || x.site === b.slug);
      if (act === 'mysubs') return json(200, { subs: L.map((x) => ({ id: x.id, site: x.site, siteName: x.siteName, plan: x.plan, planName: x.planName, per: x.per, svc: x.svc, price: x.price, status: x.status, since: x.since, until: x.until || 0, cs: x.cs || '' })) });
      const sub = L.find((x) => x.id === String(b.id || '')); if (!sub) return json(404, { error: 'Abonnement introuvable' }); await api(env, 'subscriptions/' + sub.id, { cancel_at_period_end: 'true' }, sub.acct); await K.fsPatch(`subs/${sub.id}`, { cancelAsked: Date.now() }); return json(200, { ok: true }); }
    let U; try { U = await who(req); } catch (x) { return json(401, { error: 'Connectez-vous à votre espace pro.' }); }
    const pro = await K.fsGet(`pros/${U.uid}`); if (!pro) return json(403, { error: 'Espace pro introuvable.' });
    let acc = await K.fsGet(`stripeacc/${U.uid}`);
    if (act === 'status') { if (!acc || !acc.acct) return json(200, { connected: false });
      const a = await api(env, 'accounts/' + acc.acct, null, null, 'GET'), ok = !!(a.charges_enabled && a.details_submitted); if (ok !== !!acc.ok) await K.fsSet(`stripeacc/${U.uid}`, { ...acc, ok, at: Date.now() });
      return json(200, { connected: true, ok, pending: !ok, name: (a.settings && a.settings.dashboard && a.settings.dashboard.display_name) || (a.business_profile && a.business_profile.name) || '' }); }
    if (act === 'connect') { if (!acc || !acc.acct) { const a = await api(env, 'accounts', { type: 'standard', country: 'FR', email: U.email || pro.email || undefined, 'business_profile[url]': origin }); acc = { acct: a.id, ok: false, at: Date.now() }; await K.fsSet(`stripeacc/${U.uid}`, acc); }
      const l = await api(env, 'account_links', { account: acc.acct, refresh_url: `${origin}/pro?stripe=retry`, return_url: `${origin}/pro?stripe=ok`, type: 'account_onboarding' }); return json(200, { url: l.url }); }
    if (act === 'dashboard') return json(200, { url: 'https://dashboard.stripe.com/' });
    if (act === 'gifts') return json(200, { gifts: (await K.fsWhere('owner', U.uid, 'gifts')).map((x) => ({ code: x.code, amount: x.amount, buyer: x.buyer, for: x.for, email: x.email, date: x.date, exp: x.exp })) });
    if (act === 'subs') return json(200, { subs: (await K.fsWhere('owner', U.uid, 'subs')).map((x) => ({ id: x.id, name: x.name, email: x.email, phone: x.phone || '', plan: x.plan, planName: x.planName, per: x.per, svc: x.svc, price: x.price, status: x.status, since: x.since, client: x.client })) });
    if (act === 'stopsub') { const sub = await K.fsGet(`subs/${String(b.id || '')}`); if (!sub || sub.owner !== U.uid) return json(404, { error: 'Abonnement introuvable' }); await api(env, 'subscriptions/' + b.id, null, sub.acct, 'DELETE'); await K.fsPatch(`subs/${b.id}`, { status: 'stopped', until: Date.now() }); return json(200, { ok: true }); }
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
    if (ev.type.startsWith('customer.subscription.') || ev.type === 'invoice.payment_failed' || ev.type === 'invoice.paid') { // vie de l'abonnement : carte refusée ou annulation = accès coupé
      const o = ev.data.object, sid = ev.type.startsWith('invoice.') ? o.subscription : o.id; if (!sid) return new Response('ok'); const cur = await K.fsGet(`subs/${sid}`); if (!cur || cur.acct !== ev.account) return new Response('ok');
      let st = cur.status; if (ev.type === 'invoice.payment_failed') st = 'failed'; else if (ev.type === 'invoice.paid') st = 'active'; else { const x = o.status; st = x === 'active' || x === 'trialing' ? 'active' : x === 'past_due' ? 'failed' : 'stopped'; }
      await K.fsPatch(`subs/${sid}`, { status: st, ...(st === 'stopped' ? { until: Date.now() } : {}), at: Date.now() }); return new Response('ok'); }
    if (ev.type !== 'checkout.session.completed' && ev.type !== 'checkout.session.async_payment_succeeded') return new Response('ok');
    const s = ev.data.object;
    if (s.mode === 'subscription' && s.subscription) { const m = s.metadata || {}; const acc = await K.fsGet(`stripeacc/${m.owner}`); if (!acc || acc.acct !== ev.account) return new Response('compte', { status: 400 });
      const av = await K.fsGet(`avail/${m.slug}`); let P = {}; try { P = JSON.parse(av && av.json || '{}'); } catch (x) { P = {}; } const pl = (P.abos || []).find((x) => x.id === m.plan) || {}; const site = await K.fsGet(`sites/${m.slug}`) || {};
      await K.fsSet(`subs/${s.subscription}`, { owner: m.owner, site: m.slug, siteName: (site.cfg && site.cfg.nom) || '', client: m.client, email: String(m.email || '').toLowerCase(), name: m.name || (s.customer_details && s.customer_details.name) || '', phone: (s.customer_details && s.customer_details.phone) || '', plan: m.plan, planName: pl.name || '', per: +pl.per || 1, svc: pl.svc || '', price: +pl.price || 0, status: 'active', since: Date.now(), cs: s.id, acct: acc.acct, at: Date.now() }); await pushTo(env, m.owner, { title: `🔁 Nouvel abonnement : ${m.name || 'client(e)'}`, body: pl.name || '', url: '/pro?aller=abos', tag: 'abo-' + s.subscription });
      return new Response('ok'); }
    if (s.payment_status !== 'paid') return new Response('ok');
    const m = s.metadata || {}, amount = (s.amount_total || 0) / 100;
    const acc = await K.fsGet(`stripeacc/${m.owner}`); if (!acc || acc.acct !== ev.account) return new Response('compte', { status: 400 });
    if (m.kind === 'quote') { const q = await K.fsGet(`quotes/${m.id}`); if (!q) return new Response('ok'); const seen = Array.isArray(q.stripeSessions) ? q.stripeSessions : []; if (seen.includes(s.id)) return new Response('ok');
      await K.fsPatch(`quotes/${m.id}`, { stripePaid: Math.round(((+q.stripePaid || 0) + amount) * 100) / 100, stripeSessions: [...seen, s.id], payState: 'ok', payMethod: 'card', payAt: Date.now() }); await pushTo(env, q.owner, { title: `💳 Paiement reçu : ${q.client || 'client(e)'}`, body: `${q.title || 'Devis'} · ${amount.toFixed(2).replace('.', ',')} €`, url: '/pro?aller=devis', tag: 'pay-' + m.id }); }
    if (m.kind === 'gift') { // bon cadeau payé : code unique créé une seule fois, envoyé par e-mail à l'acheteur
      const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('gift:' + env.STRIPE_WEBHOOK_SECRET + s.id))), code = 'K-' + [...h.slice(0, 8)].map((x) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[x % 31]).join(''), path = `gifts/${m.owner}_${code}`;
      if (await K.fsGet(path)) return new Response('ok');
      const site = (await K.fsGet(`sites/${m.slug}`)) || {}, nom = (site.cfg && site.cfg.nom) || 'votre pro', d = new Date(), e = new Date(d); e.setUTCMonth(e.getUTCMonth() + (+m.months || 12)); const exp = e.toISOString().slice(0, 10);
      await K.fsSet(path, { owner: m.owner, site: m.slug, code, amount, buyer: m.buyer || '', for: m.for || '', email: m.email || '', date: d.toISOString().slice(0, 10), exp, stripeSession: s.id, at: Date.now() });
      await pushTo(env, m.owner, { title: `🎁 Bon cadeau vendu : ${m.buyer || ''}`, body: `${amount.toFixed(2).replace('.', ',')} €${m.for ? ' · pour ' + m.for : ''}`, url: '/pro?aller=options', tag: 'bon-' + code });
      try { const { send, layout, para, eur } = mailKit(env); await send(m.email, m.buyer || '', `🎁 Votre bon cadeau ${nom}`, layout({ pro: nom, title: `Bon cadeau de ${eur(amount)}`, text: para(`Merci ${m.buyer || ''} !\n\n${m.for ? `Ce bon est pour ${m.for}, de la part de ${m.buyer}.\n\n` : ''}Valeur : ${eur(amount)}\nCode : ${code}\nValable jusqu’au ${exp.split('-').reverse().join('/')}.\n\nTransférez cet e-mail ou imprimez-le : le code est à présenter le jour du rendez-vous.`), btn: 'Réserver', url: `${origin}/${m.slug}#reserver`, foot: `Envoyé par Kroma pour ${nom}.` }), null); } catch (x) { /* l'e-mail ne bloque jamais */ } }
    if (m.kind === 'pack') { // cure payée : les séances arrivent tout de suite dans l'espace client (une seule fois, même si Stripe répète l'annonce)
      const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s.id))), psId = 'ps' + (s.created || Math.floor(Date.now() / 1000)) + String(((h[0] << 16) | (h[1] << 8) | h[2]) % 1000000).padStart(6, '0'), path = `packs/${m.owner}_${psId}`;
      if (await K.fsGet(path)) return new Response('ok');
      const site = (await K.fsGet(`sites/${m.slug}`)) || {}, nom = (site.cfg && site.cfg.nom) || '', d = new Date(), e = new Date(d); e.setUTCMonth(e.getUTCMonth() + (+m.months || 12)); const exp = e.toISOString().slice(0, 10);
      await K.fsSet(path, { id: psId, packId: m.pack, email: String(m.email || '').toLowerCase(), name: m.name || '', phone: m.phone || '', label: m.label || 'Cure', svcs: String(m.svcs || '').split(',').filter(Boolean), n: +m.n || 0, used: 0, exp, date: d.toISOString().slice(0, 10), owner: m.owner, site: m.slug, siteName: nom, price: amount, mode: 'Carte bancaire', source: 'en ligne', stripeSession: s.id, at: Date.now() });
      await pushTo(env, m.owner, { title: `💳 Cure vendue : ${m.name || 'client(e)'}`, body: `${m.label} · ${amount.toFixed(2).replace('.', ',')} €`, url: '/pro?aller=forfaits', tag: 'cure-' + psId });
      try { const { send, layout, para, eur } = mailKit(env); await send(m.email, m.name || '', `✅ Paiement reçu : ${m.label}`, layout({ pro: nom || 'votre pro', title: 'Votre cure est prête', text: para(`Bonjour ${String(m.name || '').split(' ')[0]},\n\nVotre paiement de ${eur(amount)} est bien reçu. ${+m.n > 1 ? `Vos ${m.n} séances (${m.label}) sont disponibles` : `Votre séance (${m.label}) est disponible`} jusqu’au ${exp.split('-').reverse().join('/')}.\n\nRéservez quand vous voulez, depuis votre espace client. Vous pouvez en placer quelques-unes maintenant et les autres plus tard.`), btn: 'Réserver mes séances', url: `${origin}/compte#packs`, foot: `Envoyé par Kroma pour ${nom || 'votre pro'}.` }), null); } catch (x) { /* l'e-mail ne bloque jamais */ } }
    if (m.kind === 'order') { const o = await K.fsGet(`orders/${m.id}`); if (!o || o.status !== 'pending') return new Response('ok');
      const rec = { ...o, status: 'paid', paidAt: Date.now(), payMode: 'Carte (Stripe)', stripeSession: s.id, stripePaid: amount }; await K.fsSet(`orders/${m.id}`, rec); await K.notify('paid', { id: m.id, ...rec }, origin); }
  } catch (x) { return new Response('erreur', { status: 500 }); }
  return new Response('ok');
}
