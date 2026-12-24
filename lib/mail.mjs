// Kroma : e-mails de réservation (confirmation, nouvelle réservation, annulation) envoyés par Brevo.
// La clé Brevo reste sur le serveur (variable BREVO_API_KEY dans Netlify). Le contenu des e-mails
// est lu dans la base avec les droits de la personne connectée : rien n'est pris tel quel du navigateur.
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { pushTo } from './push.mjs';
let env = {};

const PROJECT = 'kroma-beta';
const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const FS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hm = (m) => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
const day = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
const json = (code, body) => new Response(JSON.stringify(body), { status: code, headers: { 'content-type': 'application/json' } });

// Valeurs Firestore (format REST) -> objet simple
const val = (v) => v == null ? null : 'stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : 'booleanValue' in v ? v.booleanValue
  : 'mapValue' in v ? obj(v.mapValue.fields || {}) : 'arrayValue' in v ? (v.arrayValue.values || []).map(val) : null;
const obj = (f) => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, val(v)]));
async function readDoc(path, token) {
  const r = await fetch(`${FS}/${path}`, { headers: token ? { Authorization: 'Bearer ' + token } : {} });
  if (!r.ok) return null;
  const j = await r.json(); return obj(j.fields);
}

// Mise en page Kroma (textes repris de la console « Mails automatiques »)
const DIAMOND = `<table role="presentation" cellpadding="0" cellspacing="0" style="display:inline-table;vertical-align:middle"><tr><td style="width:26px;height:26px;border-radius:7px;background:#ffffff;background:linear-gradient(135deg,#06b6d4,#4f46e5 40%,#a855f7 70%,#ec4899);transform:rotate(45deg) scale(.72)"></td></tr></table>`;
const para = (t) => esc(t).split('\n\n').map((x) => `<p style="margin:0 0 14px;line-height:1.6">${x.replace(/\n/g, '<br>')}</p>`).join('');
const layout = ({ pro, title, text, btn, url, foot }) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head>
<body style="margin:0;background:#eef0f7;font-family:Helvetica,Arial,sans-serif;color:#16213e">
<div style="max-width:580px;margin:0 auto;padding:22px 14px">
<div style="border-radius:18px 18px 0 0;background:#4f46e5;background:linear-gradient(90deg,#06b6d4,#4f46e5 35%,#a855f7 65%,#ec4899);padding:18px 22px;color:#fff">
 <div style="font-size:13px;letter-spacing:.06em;text-transform:uppercase;opacity:.9">${DIAMOND}<span style="vertical-align:middle;margin-left:6px;font-weight:700">Kroma</span></div>
 <div style="font-size:22px;font-weight:700;margin-top:10px;line-height:1.25">${esc(pro)}</div></div>
<div style="background:#ffffff;border-radius:0 0 18px 18px;padding:24px 22px 20px;box-shadow:0 8px 24px rgba(79,70,229,.10)">
 ${title ? `<h1 style="font-size:19px;margin:0 0 14px;color:#4f46e5">${esc(title)}</h1>` : ''}${text}
 ${btn && url ? `<p style="margin:18px 0 6px"><a href="${esc(url)}" style="display:inline-block;background:#4f46e5;background:linear-gradient(90deg,#4f46e5,#a855f7);color:#ffffff;text-decoration:none;font-weight:700;border-radius:12px;padding:13px 22px">${esc(btn)}</a></p>` : ''}
 <p style="font-size:12px;color:#6b7080;border-top:1px solid #eceef4;margin:20px 0 0;padding-top:12px;line-height:1.5">${esc(foot)}</p></div>
<p style="text-align:center;font-size:12px;color:#8a90a3;margin:14px 0 0">Réservations en ligne avec <b style="color:#4f46e5">Kroma</b></p></div></body></html>`;
const recapBox = (b, cfg) => `<div style="background:#f4f3ff;border-left:4px solid #a855f7;border-radius:10px;padding:12px 14px;margin:0 0 14px;line-height:1.6"><b>${esc(b.serviceName)}</b><br>${esc(day(b.date))} à ${hm(b.start)}${b.end > b.start ? ` · ${dur(b.end - b.start)}` : ''}${[cfg.adr, cfg.ville].filter(Boolean).length ? '<br>' + esc([cfg.adr, cfg.ville].filter(Boolean).join(', ')) : ''}</div>`;
const dur = (m) => m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''}` : `${m} min`;
const numv = (v) => typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/\s/g, '').replace(/[^\d,.-]/g, '').replace(',', '.'));
const eur = (v) => (v == null || v === '' || !isFinite(numv(v)) ? '' : `${numv(v).toLocaleString('fr-FR', { minimumFractionDigits: numv(v) % 1 ? 2 : 0, maximumFractionDigits: 2 })} €`);

async function send(to, toName, subject, html, replyTo) {
  const key = env.BREVO_API_KEY, from = env.MAIL_FROM;
  if (!key || !from) throw new Error('Brevo non configuré');
  const r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: { name: env.MAIL_NAME || 'Kroma', email: from }, to: [{ email: to, name: toName || undefined }], subject, htmlContent: html, ...(replyTo ? { replyTo: { email: replyTo } } : {}) }) });
  if (!r.ok) throw new Error('Brevo ' + r.status + ' ' + (await r.text()).slice(0, 200));
}

// Outils d'envoi pour les autres services (commandes de la boutique)
export const mailKit = (e) => { if (e) env = e; return { send, layout, para, eur }; };
export async function handle(req, e) {
  env = e || {};
  if (req.method !== 'POST') return json(405, { error: 'POST attendu' });
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  let claims;
  try { ({ payload: claims } = await jwtVerify(token, JWKS, { issuer: `https://securetoken.google.com/${PROJECT}`, audience: PROJECT })); }
  catch (e) { return json(401, { error: 'Connexion requise' }); }
  let body = {}; try { body = await req.json(); } catch (e) { /* */ }
  const id = String(body.booking || ''), type = String(body.type || '');
  if (type === 'gift') { // bon cadeau envoyé par le pro (compte pro vérifié)
    const g = body.gift || {}, to = String(g.to || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to) || !/^K-[A-Z0-9]{4,10}$/.test(String(g.code || ''))) return json(400, { error: 'Demande invalide' });
    const pro = await readDoc('pros/' + claims.sub, token); if (!pro) return json(403, { error: 'Réservé aux pros' });
    const nom = String(g.nom || 'votre pro').slice(0, 80), url = `${new URL(req.url).origin}/${encodeURIComponent(String(g.site || ''))}#reserver`;
    const text = para(`Bonjour,\n\n${g.for ? `Ce bon cadeau est pour ${String(g.for).slice(0, 80)}${g.buyer ? `, de la part de ${String(g.buyer).slice(0, 80)}` : ''}.\n\n` : ''}Valeur : ${eur(g.amount)}\nCode : ${g.code}\nValable jusqu’au ${day(String(g.exp || '').slice(0, 10))}.\n\nRéservez en ligne puis présentez ce code le jour du rendez-vous.`);
    try { await send(to, '', `🎁 Votre bon cadeau ${nom}`, layout({ pro: nom, title: `Bon cadeau de ${eur(g.amount)}`, text, btn: 'Réserver', url, foot: `Envoyé par Kroma pour ${nom}.` }), null); return json(200, { ok: true }); } catch (x) { return json(502, { error: 'Envoi impossible' }); } }
  if (type === 'quote') { // devis envoyé : invitation à créer son espace client Kroma pour le lire et l'accepter
    const qid = String(body.quote || ''); if (!/^q[a-z0-9]{6,30}$/.test(qid)) return json(400, { error: 'Demande invalide' });
    const q = await readDoc('quotes/' + qid, token); if (!q || q.owner !== claims.sub || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(q.email || ''))) return json(404, { error: 'Devis introuvable' });
    const origin = new URL(req.url).origin, nom = String(q.siteName || 'votre pro').slice(0, 80), first = String(q.client || '').split(' ')[0];
    const text = para(`Bonjour ${first},\n\n${nom} vous a préparé un devis : « ${String(q.title || '').slice(0, 120)} » (${eur(q.total)}).\n\nPour le lire et l’accepter, créez votre espace client Kroma avec cette adresse e-mail (${q.email}). Vous y retrouverez ensuite votre devis, vos forfaits et vos rendez-vous, et vous pourrez réserver vos séances en ligne.`);
    try { await send(q.email, q.client || '', `📝 Votre devis ${nom}`, layout({ pro: nom, title: 'Un devis vous attend', text, btn: 'Créer mon espace client', url: `${origin}/compte#devis`, foot: `Envoyé par Kroma pour ${nom}. Vous pouvez aussi lire le devis directement : ${origin}/devis?id=${qid}` }), null); return json(200, { ok: true }); }
    catch (x) { return json(502, { error: 'Envoi impossible' }); } }
  if (type === 'wait') { // créneau proposé à une client(e) de la liste d'attente (demandé par le pro)
    const wid = String(body.wait || ''); if (!/^[A-Za-z0-9]{10,40}$/.test(wid)) return json(400, { error: 'Demande invalide' });
    const w = await readDoc('waitlist/' + wid, token); if (!w || w.owner !== claims.sub || !w.email || !w.offer) return json(404, { error: 'Inscription introuvable' });
    const o = w.offer, url = `${new URL(req.url).origin}/${encodeURIComponent(w.site)}#reserver`, first = String(w.name || '').split(' ')[0];
    const D = ({ subject: `Une place s’est libérée chez ${w.siteName || 'votre pro'}`, title: 'Une place pour vous', btn: 'Réserver ce créneau',
      text: para(`Bonjour ${first},\n\nVous êtes sur la liste d’attente${w.svcName ? ' pour « ' + w.svcName + ' »' : ''}. ${w.siteName || 'Votre pro'} vous propose ce créneau : ${day(o.date)} à ${hm(o.start)}.\n\nRéservez vite en ligne, le créneau reste ouvert aux autres personnes en attente.`) });
    try { await send(w.email, w.name, D.subject, layout({ pro: w.siteName || '', title: D.title, text: D.text, btn: D.btn, url, foot: `Envoyé par Kroma pour ${w.siteName || 'votre pro'}. Pour ne plus être en liste d’attente, retirez-vous depuis votre espace client.` }), null); return json(200, { ok: true }); }
    catch (x) { return json(502, { error: 'Envoi impossible' }); } }
  if (!/^[A-Za-z0-9]{10,40}$/.test(id) || !['booking', 'cancel'].includes(type)) return json(400, { error: 'Demande invalide' });
  const b = await readDoc('bookings/' + id, token); // lisible seulement par le client et le pro du rendez-vous
  if (!b) return json(404, { error: 'Rendez-vous introuvable' });
  const site = await readDoc('sites/' + encodeURIComponent(b.site)); const cfg = { ...((site && site.cfg) || {}) };
  let delai = 72; // délai d'annulation en ligne choisi par le pro
  // coordonnées à jour (Plus › Lieux, Mon site) : elles priment sur celles de l'inscription
  try { const av = await readDoc('avail/' + encodeURIComponent(b.site)); const J = (av && av.json && JSON.parse(av.json)) || {}, E = J.siteEdit || {}; if (+J.cancelH > 0) delai = Math.round(+J.cancelH); if (E.adresse) cfg.adr = E.adresse; if (E.ville) cfg.ville = E.ville; if (E.tel) cfg.tel = E.tel; } catch (e) { /* */ }
  const caller = claims.sub, isClient = caller === b.client, isPro = caller === b.owner;
  if (!isClient && !isPro) return json(403, { error: 'Accès refusé' });
  const nom = cfg.nom || b.siteName || 'Votre professionnel', proMail = cfg.mail, client = [b.firstName, b.lastName].filter(Boolean).join(' ');
  const url = `${new URL(req.url).origin}/${b.site}`, sent = [];
  const pf = cfg.fn || nom, pc = b.firstName || '', acompte = +b.deposit || 0, prix = eur(b.price);
  // Textes modifiés dans la console (Mails automatiques) : prioritaires sur les textes d'origine
  let ED = {}; try { const mc = await readDoc('config/mails'); ED = JSON.parse((mc && mc.ed) || '{}') || {}; } catch (e) { ED = {}; }
  const V = { prenom_client: pc, nom_client: b.lastName || '', prenom_pro: pf, nom_pro: nom, prestation: b.serviceName || '', date: day(b.date), heure: hm(b.start), duree: b.end > b.start ? dur(b.end - b.start) : '',
    adresse: [cfg.adr, cfg.ville].filter(Boolean).join(', '), prix: prix || '', acompte: eur(acompte) || '0 €', reste: prix ? eur((numv(b.price) || 0) - acompte) : '', motif: b.cancelReason || '', lien: url, delai: String(delai) };
  const fill = (t) => String(t || '').replace(/((?:plus|moins) de|jusqu[’']à) (?:24|72) heures/gi, `$1 ${delai} heures`).replace(/\{([a-z_]+)\}/g, (x, k) => (k in V ? V[k] : ''));
  const custom = (id, def) => { const e = ED[id]; if (!e || !e.s || !e.b) return def; return { subject: fill(e.s), text: para(fill(e.b)), btn: e.btn != null ? e.btn : def.btn, title: '' }; };
  const footCli = `Envoyé par Kroma pour ${nom}.${cfg.tel ? ` Une question ? Appelez ${pf} au ${cfg.tel}.` : ''} Les réponses à cet e-mail ne sont pas lues.`;
  const footPro = 'Kroma · Pour nous écrire, passez par la messagerie de votre espace pro.';
  const proUrl = `${new URL(req.url).origin}/pro`;
  const go = async (to, toName, id, def, link, foot, reply) => { const D = custom(id, def); await send(to, toName, D.subject, layout({ pro: nom, title: D.title, text: D.text, btn: D.btn, url: link, foot }), null); };
  const recapC = recapBox(b, cfg), dureeTxt = b.end > b.start ? ` (${dur(b.end - b.start)})` : '';
  // Notification sur le téléphone du pro (indépendante de l'e-mail)
  if (isClient && type === 'booking' && b.status === 'confirmed' && Date.now() - (+b.createdAt || 0) < 900000) await pushTo(env, b.owner, { title: `📅 Nouveau RDV : ${client}`, body: `${b.serviceName} · ${day(b.date)} à ${hm(b.start)}`, url: '/pro?aller=liste', tag: 'rdv-' + id });
  if (isClient && type === 'cancel' && b.status === 'cancelled' && Date.now() - (+b.cancelledAt || 0) < 900000) await pushTo(env, b.owner, { title: `❌ RDV annulé : ${client}`, body: `${b.serviceName} · ${day(b.date)} à ${hm(b.start)}. Le créneau est libre.`, url: '/pro?aller=liste', tag: 'rdv-' + id });
  try {
    if (type === 'booking' && b.status === 'confirmed') {
      if (b.email) { await go(b.email, client, 'rdv_conf', { subject: `Rendez-vous confirmé le ${day(b.date)} à ${hm(b.start)}`, title: 'Votre rendez-vous est confirmé', btn: 'Voir mon rendez-vous',
        text: para(`Bonjour ${pc},`) + recapC + para((acompte ? `Acompte réglé : ${eur(acompte)}.${prix ? ` Reste à payer sur place : ${eur((numv(b.price) || 0) - acompte)}.` : ''}` : prix ? `Règlement sur place : ${prix}.` : '') + `\n\nUn empêchement ? Vous pouvez déplacer ou annuler depuis votre espace client Kroma, jusqu’à ${delai} heures avant. Passé ce délai, appelez directement ${nom}${cfg.tel ? ` au ${cfg.tel}` : ''}.`) }, url, footCli, proMail); sent.push('client'); }
      if (proMail) { await go(proMail, nom, 'pro_rdv', { subject: `Nouveau rendez-vous : ${client}, ${day(b.date)} à ${hm(b.start)}`, title: 'Nouveau rendez-vous en ligne', btn: 'Voir dans l’agenda',
        text: para(`Bonjour ${pf},\n\n${client} a réservé ${b.serviceName} le ${day(b.date)} à ${hm(b.start)}${dureeTxt}.${acompte ? `\nAcompte réglé : ${eur(acompte)}.` : ''}`) + `<p style="margin:0 0 14px;color:#4a5068">${esc([b.phone, b.email].filter(Boolean).join(' · '))}</p>${b.note ? `<p style="margin:0 0 14px">💬 ${esc(b.note)}</p>` : ''}` }, proUrl, footPro, b.email || undefined); sent.push('pro'); }
    }
    if (type === 'cancel' && b.status === 'cancelled') {
      if (isClient && proMail) { await go(proMail, nom, 'pro_annul', { subject: `${client} a annulé son rendez-vous du ${day(b.date)}`, title: 'Rendez-vous annulé par une cliente', btn: 'Voir l’agenda',
        text: para(`Bonjour ${pf},\n\n${client} a annulé ${b.serviceName} du ${day(b.date)} à ${hm(b.start)}. Le créneau est de nouveau libre en ligne.`) }, proUrl, footPro); sent.push('pro'); }
      if (b.email) {
        if (isPro) await go(b.email, client, 'rdv_annule_pro', { subject: `${pf} a dû annuler votre rendez-vous du ${day(b.date)}`, title: 'Votre rendez-vous est annulé', btn: 'Choisir un autre créneau',
          text: para(`Bonjour ${pc},\n\n${pf} a dû annuler votre rendez-vous ${b.serviceName} du ${day(b.date)} à ${hm(b.start)}.${b.cancelReason ? `\nMotif : ${b.cancelReason}` : ''}\n\n${acompte ? `Votre acompte de ${eur(acompte)} vous est remboursé en totalité sous 5 à 10 jours. ` : ''}Toutes nos excuses pour ce contretemps : vous pouvez choisir un autre créneau dès maintenant.`) }, url, footCli, proMail);
        else await go(b.email, client, 'rdv_annule_cli', { subject: `Votre rendez-vous du ${day(b.date)} est annulé`, title: 'Annulation bien prise en compte', btn: 'Reprendre un rendez-vous',
          text: para(`Bonjour ${pc},\n\nVotre rendez-vous ${b.serviceName} du ${day(b.date)} à ${hm(b.start)} chez ${nom} est bien annulé.${acompte ? `\n\nAnnulé plus de ${delai} heures avant : votre acompte de ${eur(acompte)} vous est remboursé sous 5 à 10 jours. Annulé moins de ${delai} heures avant, il reste acquis à ${pf}, comme indiqué lors de la réservation.` : ''}`) }, url, footCli, proMail);
        sent.push('client'); }
    }
  } catch (e) { return json(502, { error: 'Envoi impossible', detail: String(e.message || e).slice(0, 200), sent }); }
  return json(200, { ok: true, sent });
}
