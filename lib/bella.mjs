// Bella Nails Concept : boutique, devis et cures, ajoutés à côté du site d'Isabelle (qui garde son agenda, ses acomptes et ses SMS).
// Ses pages chargent /bella.js ; ce serveur enregistre les données dans des collections illisibles depuis les navigateurs.
// GET  ?img=ID · ?devis=ID · (rien) = catalogue public
// POST { action } sans connexion : commande · accepter · refuser      — avec la connexion d'Isabelle : tout · catalogue · image · etat · vente · devis · devisSuppr · cure · seance · cureSuppr
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { orderKit } from './order.mjs';
import { mailKit } from './mail.mjs';
const SITE = 'https://bella-nails-concept.netlify.app', PRO = 'bella-nails-concept', ADMIN = 'bella-nails.concept@hotmail.com', NOM = 'Bella Nails Concept', CAT = 'bncat/catalogue';
const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const CORS = { 'access-control-allow-origin': SITE, vary: 'Origin', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-max-age': '86400' };
const json = (code, b, cache = 'no-store') => new Response(JSON.stringify(b), { status: code, headers: { ...CORS, 'content-type': 'application/json; charset=utf-8', 'cache-control': cache } });
const cut = (s, n) => String(s ?? '').replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, n);
const num = (v, max = 100000) => { const n = Math.round(Number(String(v ?? '').replace(',', '.')) * 100) / 100; return Number.isFinite(n) && n >= 0 && n <= max ? n : 0; };
const ent = (v, max) => Math.min(max, Math.max(0, Math.round(Number(v) || 0)));
const nid = () => crypto.randomUUID().replace(/-/g, ''), okId = (s) => /^[a-f0-9]{32}$/.test(String(s || ''));
const mailOk = (m) => /^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]{2,}$/.test(m);
const eur = (n) => (+n || 0).toFixed(2).replace('.', ',') + ' €';
const lien = (u) => { const s = cut(u, 300); return /^https:\/\/(buy\.stripe\.com|checkout\.stripe\.com|donate\.stripe\.com)\/[\w\-/?=&%.]+$/.test(s) ? s : ''; };
const lit = (d) => { try { return JSON.parse((d && d.json) || '{}') || {}; } catch (e) { return {}; } };
const vide = { produits: [], cures: [], infos: {} };
const vue = (d) => ({ ...lit(d), id: d.id, status: d.status, at: d.at });
const personne = (c) => ({ nom: cut(c && c.nom, 80), tel: cut(c && c.tel, 25), email: cut(c && c.email, 120).toLowerCase() });
// Catalogue visible par tous : seulement ce qui est en vente
const publicCat = (c) => ({ produits: (c.produits || []).filter((p) => p.on).map((p) => ({ id: p.id, nom: p.nom, prix: p.prix, desc: p.desc, img: p.img, reste: p.stock === null ? null : p.stock })), cures: (c.cures || []).filter((p) => p.on).map((p) => ({ id: p.id, nom: p.nom, prix: p.prix, desc: p.desc, n: p.n })) });
const publicDevis = (d, i) => ({ id: d.id, status: d.status, at: d.at, num: d.num, titre: d.titre, client: { nom: d.client.nom }, lignes: d.lignes, remise: d.remise, total: d.total, note: d.note, fin: d.fin, acceptedAt: d.acceptedAt || 0, acceptedBy: d.acceptedBy || '', infos: i || {} });
// Ce que la cliente retrouve dans son espace Kroma (e-mail vérifié : contrôlé par lib/partenaires.mjs)
export async function pourCliente(K, mail) {
  const [o, d, c] = await Promise.all(['bncmd', 'bndevis', 'bncures'].map((x) => K.fsWhere('email', mail, x)));
  return { commandes: o.map(vue).map((x) => ({ id: x.id, at: x.at, status: x.status, items: x.items, total: x.total, pay: ['resa', 'ready'].includes(x.status) ? x.pay || '' : '' })),
    devis: d.map(vue).filter((x) => x.status !== 'refuse').map((x) => ({ id: x.id, at: x.at, status: x.status, title: x.titre, total: x.total, acceptedAt: x.acceptedAt || 0 })),
    cures: c.map(vue).map((x) => ({ id: x.id, date: x.date, label: x.nom, n: x.n, used: (x.seances || []).length, exp: x.exp || '' })) };
}
export async function handle(req, env) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const K = orderKit(env), { send, layout, para } = mailKit(env), u = new URL(req.url);
  const catalogue = async () => ({ ...vide, ...lit(await K.fsGet(CAT)) });
  const ecrire = (coll, id, email, status, o, at) => K.fsSet(`${coll}/${id}`, { email, status, at, json: JSON.stringify(o) });
  const lire = async (coll, id) => { const d = okId(id) ? await K.fsGet(`${coll}/${id}`) : null; return d ? vue({ id, ...d }) : null; };
  // Un e-mail en panne ne doit jamais bloquer une commande ou un devis ; on dit toutefois s'il est parti
  const mail = async (to, nom, sujet, titre, texte, btn, url) => { try { await send(to, nom, sujet, layout({ pro: NOM, title: titre, text: para(texte), btn, url, foot: `Envoyé par ${NOM}, 17 rue de la Chapelle Saint-Sépulcre, 45200 Paucourt` }), ADMIN); return true; } catch (e) { console.error('bella mail', e.message); return false; } };
  try {
    if (req.method === 'GET') {
      const im = u.searchParams.get('img'), dv = u.searchParams.get('devis');
      if (im) { const d = okId(im) ? await K.fsGet('bnimg/' + im) : null, m = d && /^data:(image\/(?:jpeg|webp|png));base64,([A-Za-z0-9+/=]+)$/.exec(d.data || ''); if (!m) return json(404, { error: 'Image introuvable' });
        return new Response(Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0)), { headers: { ...CORS, 'content-type': m[1], 'cache-control': 'public, max-age=31536000, immutable' } }); }
      if (dv) { const d = await lire('bndevis', dv); return d ? json(200, publicDevis(d, (await catalogue()).infos)) : json(404, { error: 'Devis introuvable' }); }
      return json(200, publicCat(await catalogue()));
    }
    if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée' });
    const raw = await req.text(); if (raw.length > 400000) return json(413, { error: 'Envoi trop lourd' });
    let b; try { b = JSON.parse(raw) || {}; } catch (e) { return json(400, { error: 'Demande illisible' }); }

    // ---------- Sans connexion (depuis le site) ----------
    if (b.action === 'commande') {
      if (b.site) return json(200, { ok: true, id: '' }); // champ piège rempli : robot
      const c = personne(b.client); if (c.nom.length < 2 || c.tel.replace(/\D/g, '').length < 10 || !mailOk(c.email)) return json(400, { error: 'Indiquez votre nom, votre téléphone et votre e-mail.' });
      const rec = await K.fsLast('bncmd', 40), t = Date.now();
      if (rec.filter((o) => o.email === c.email && o.status === 'resa').length >= 5 || rec.filter((o) => t - o.at < 600000).length >= 25) return json(429, { error: 'Trop de commandes en attente. Appelez Isabelle au 06 69 73 86 73.' });
      const want = new Map(); (Array.isArray(b.items) ? b.items : []).slice(0, 20).forEach((x) => { const q = ent(x && x.q, 20); if (q && okId(x.id)) want.set(x.id, Math.min(20, (want.get(x.id) || 0) + q)); });
      if (!want.size) return json(400, { error: 'Votre panier est vide.' });
      let items = [], err = '';
      const tenir = (doc) => { const cat = { ...vide, ...lit(doc) }; items = []; err = ''; let touche = false;
        for (const [id, q] of want) { const p = cat.produits.find((x) => x.id === id && x.on), k = cat.cures.find((x) => x.id === id && x.on);
          if (p) { if (p.stock !== null && p.stock < q) { err = p.stock ? `Il ne reste que ${p.stock} « ${p.nom} ».` : `« ${p.nom} » n’est plus disponible.`; return null; } if (p.stock !== null) { p.stock -= q; touche = true; } items.push({ id, q, name: p.nom, prix: p.prix, pay: p.pay || '' }); }
          else if (k) items.push({ id, q: 1, name: k.nom, prix: k.prix, cure: k.n, mois: k.mois, pay: k.pay || '' });
          else { err = 'Un article n’est plus en vente. Rechargez la page.'; return null; } }
        return touche ? { json: JSON.stringify(cat) } : null; };
      if (await K.fsEdit(CAT, tenir) === false) err = 'Boutique fermée pour le moment.';
      if (err) return json(409, { error: err });
      const id = nid(), total = Math.round(items.reduce((s, x) => s + x.q * x.prix * 100, 0)) / 100, pay = items.length === 1 && items[0].q === 1 ? items[0].pay : '';
      items = items.map(({ pay: _, ...x }) => x);
      await ecrire('bncmd', id, c.email, 'resa', { client: c, items, total, pay, num: id.slice(0, 6).toUpperCase() }, t);
      const L = items.map((x) => `${x.q} × ${x.name} : ${eur(x.q * x.prix)}`).join('\n');
      await Promise.all([mail(ADMIN, 'Isabelle', `🛍️ Nouvelle commande : ${c.nom}`, 'Nouvelle commande', `${c.nom} vient de commander :\n${L}\nTotal : ${eur(total)}\n\nTéléphone : ${c.tel}\nE-mail : ${c.email}`, 'Ouvrir mon agenda', SITE + '/rdv/admin.html#ventes'),
        mail(c.email, c.nom, 'Votre commande chez Bella Nails Concept', 'Commande enregistrée', `Bonjour ${c.nom},\n\nIsabelle a bien reçu votre commande :\n${L}\nTotal : ${eur(total)}\n\n${pay ? 'Vous pouvez la régler en ligne dès maintenant, ou sur place.' : 'Vous réglez sur place, à l’institut.'} Isabelle vous prévient dès que tout est prêt.`, pay ? 'Payer en ligne' : 'Voir ma commande', pay || 'https://kromapp.fr/compte#ord')]);
      return json(200, { ok: true, num: id.slice(0, 6).toUpperCase(), total, pay });
    }
    if (b.action === 'accepter' || b.action === 'refuser') {
      const d = await lire('bndevis', b.id); if (!d) return json(404, { error: 'Devis introuvable' }); if (d.status !== 'sent') return json(409, { error: d.status === 'accepted' ? 'Ce devis est déjà accepté.' : 'Ce devis n’est plus disponible.' });
      const nom = cut(b.nom, 80); if (b.action === 'accepter' && nom.length < 2) return json(400, { error: 'Écrivez votre nom pour accepter.' });
      if (d.fin && d.fin < new Date().toISOString().slice(0, 10)) return json(409, { error: 'Ce devis n’est plus valable. Demandez-en un nouveau à Isabelle.' });
      let fait = false; await K.fsEdit('bndevis/' + d.id, (x) => { if (x.status !== 'sent') return null; fait = true; const o = lit(x); return b.action === 'accepter' ? { status: 'accepted', json: JSON.stringify({ ...o, acceptedAt: Date.now(), acceptedBy: nom }) } : { status: 'refuse', json: JSON.stringify({ ...o, refusedAt: Date.now() }) }; });
      if (fait) await mail(ADMIN, 'Isabelle', b.action === 'accepter' ? `✅ Devis accepté : ${d.client.nom}` : `Devis refusé : ${d.client.nom}`, b.action === 'accepter' ? 'Devis accepté' : 'Devis refusé', `${d.client.nom} a ${b.action === 'accepter' ? 'accepté' : 'refusé'} le devis « ${d.titre} » de ${eur(d.total)}.`, 'Ouvrir mon agenda', SITE + '/rdv/admin.html#ventes');
      return json(200, { ok: true });
    }

    // ---------- Isabelle, connectée à son agenda ----------
    let who; try { who = (await jwtVerify(String(req.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''), JWKS, { issuer: 'https://securetoken.google.com/' + PRO, audience: PRO })).payload; } catch (e) { return json(401, { error: 'Reconnectez-vous à l’agenda.' }); }
    if (String(who.email || '').toLowerCase() !== ADMIN) return json(403, { error: 'Réservé à Isabelle' });
    if (b.action === 'tout') { const [c, o, d, s] = await Promise.all([catalogue(), K.fsLast('bncmd', 200), K.fsLast('bndevis', 200), K.fsLast('bncures', 300)]); return json(200, { ...c, commandes: o.map(vue), devis: d.map(vue), soins: s.map(vue) }); }
    if (b.action === 'image') { const d = String(b.data || ''); if (!/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(d) || d.length > 300000) return json(400, { error: 'Image non reconnue' }); const id = nid(); await K.fsSet('bnimg/' + id, { data: d, at: Date.now() }); return json(200, { id }); }
    if (b.action === 'article') { // ajoute, modifie ou retire un produit ou une cure, sans écraser un stock modifié entre-temps
      const k = b.genre === 'cures' ? 'cures' : 'produits', x = b.article || {}, id = okId(x.id) ? x.id : nid(), nom = cut(x.nom, 90); if (!b.retirer && !nom) return json(400, { error: 'Donnez un nom.' });
      const n = ent(x.n, 50); if (!b.retirer && k === 'cures' && n < 2) return json(400, { error: 'Une cure compte au moins 2 séances.' });
      if (!b.retirer && x.pay && !lien(x.pay)) return json(400, { error: 'Le lien de paiement doit être un lien Stripe (https://buy.stripe.com/…).' });
      const f = (doc) => { const c = { ...vide, ...lit(doc) }, L = c[k], i = L.findIndex((y) => y.id === id); if (b.retirer) { if (i >= 0) L.splice(i, 1); } else {
        const a = { id, nom, prix: num(x.prix), desc: cut(x.desc, 600), on: x.on !== false, pay: lien(x.pay), ...(k === 'cures' ? { n, mois: ent(x.mois, 60) } : { img: okId(x.img) ? x.img : '', stock: x.stock === null || x.stock === '' || x.stock === undefined ? null : ent(x.stock, 9999) }) };
        if (i >= 0) L[i] = a; else if (L.length < 150) L.push(a); } return { json: JSON.stringify(c) }; };
      if (await K.fsEdit(CAT, f) === false) await K.fsSet(CAT, f(null)); return json(200, { id }); }
    if (b.action === 'infos') { const i = b.infos || {}, f = (doc) => ({ json: JSON.stringify({ ...vide, ...lit(doc), infos: { siret: cut(i.siret, 20), nom: cut(i.nom, 90), tva: cut(i.tva, 120) } }) }); if (await K.fsEdit(CAT, f) === false) await K.fsSet(CAT, f(null)); return json(200, { ok: true }); }
    const nouvelleCure = async (client, nom, n, prix, mois, from) => { const id = nid(), d = new Date(), date = d.toISOString().slice(0, 10); let exp = ''; if (mois) { d.setUTCMonth(d.getUTCMonth() + mois); exp = d.toISOString().slice(0, 10); } await ecrire('bncures', id, client.email, 'active', { client, nom, n, prix, date, exp, seances: [], from: from || '' }, Date.now()); return id; };
    const stock = (items, sens) => K.fsEdit(CAT, (doc) => { const c = { ...vide, ...lit(doc) }; let t = false; items.forEach((x) => { const p = c.produits.find((y) => y.id === x.id); if (p && p.stock !== null) { p.stock = Math.max(0, p.stock + sens * x.q); t = true; } }); return t ? { json: JSON.stringify(c) } : null; });
    if (b.action === 'etat') {
      const o = await lire('bncmd', b.id), S = { resa: ['paid', 'ready', 'done', 'cancelled'], paid: ['ready', 'done', 'cancelled'], ready: ['done', 'cancelled'], done: [], cancelled: [] };
      if (!o) return json(404, { error: 'Commande introuvable' }); if (!(S[o.status] || []).includes(b.status)) return json(409, { error: 'Cette commande a déjà changé. Rechargez.' });
      let pris = false; await K.fsEdit('bncmd/' + o.id, (x) => { if (x.status !== o.status) return null; pris = true; const j = lit(x); if (['paid', 'done'].includes(b.status) && !j.paidAt) { j.paidAt = Date.now(); j.mode = cut(b.mode, 20); } if (b.status === 'done') j.doneAt = Date.now(); if (j.paidAt && !j.curesOk) j.curesOk = true; return { status: b.status, json: JSON.stringify(j) }; });
      if (!pris) return json(409, { error: 'Cette commande a déjà changé. Rechargez.' });
      if (b.status === 'cancelled') await stock(o.items.filter((x) => !x.cure), 1);
      if (['paid', 'done'].includes(b.status) && !o.curesOk) for (const x of o.items.filter((y) => y.cure)) await nouvelleCure(o.client, x.name, x.cure, x.prix, x.mois, o.id);
      const M = { ready: ['📦 Votre commande est prête', 'Commande prête', 'Votre commande vous attend à l’institut.'], cancelled: ['Commande annulée', 'Commande annulée', 'Votre commande a été annulée. Pour toute question, répondez à cet e-mail.'] }[b.status];
      const envoye = M && o.client.email ? await mail(o.client.email, o.client.nom, M[0], M[1], `Bonjour ${o.client.nom},\n\n${M[2]}\n\n${o.items.map((x) => `${x.q} × ${x.name}`).join('\n')}`, 'Voir ma commande', 'https://kromapp.fr/compte#ord') : null;
      return json(200, { ok: true, mail: envoye });
    }
    if (b.action === 'vente') { // vente au comptoir : payée et remise tout de suite
      const c = personne(b.client), cat = await catalogue(), p = cat.produits.find((x) => x.id === b.id), q = Math.max(1, ent(b.q, 50)); if (!p) return json(404, { error: 'Produit introuvable' }); if (c.email && !mailOk(c.email)) return json(400, { error: 'E-mail non reconnu.' });
      if (p.stock !== null && p.stock < q) return json(409, { error: `Il ne reste que ${p.stock} en stock.` });
      const id = nid(), t = Date.now(); await stock([{ id: p.id, q }], -1); await ecrire('bncmd', id, c.email, 'done', { client: c, items: [{ id: p.id, q, name: p.nom, prix: p.prix }], total: Math.round(q * p.prix * 100) / 100, num: id.slice(0, 6).toUpperCase(), paidAt: t, doneAt: t, mode: cut(b.mode, 20), direct: true }, t); return json(200, { id }); }
    if (b.action === 'devis') {
      const c = personne(b.client); if (c.nom.length < 2) return json(400, { error: 'Indiquez le nom de la cliente.' }); if (c.email && !mailOk(c.email)) return json(400, { error: 'E-mail non reconnu.' });
      const lignes = (Array.isArray(b.lignes) ? b.lignes : []).slice(0, 40).map((x) => ({ nom: cut(x.nom, 140), q: Math.max(1, ent(x.q, 999)), prix: num(x.prix), seances: ent(x.seances, 50) })).filter((x) => x.nom); if (!lignes.length) return json(400, { error: 'Ajoutez au moins une ligne.' });
      const brut = Math.round(lignes.reduce((s, x) => s + x.q * x.prix * 100, 0)) / 100, remise = Math.min(brut, num(b.remise)), total = Math.round((brut - remise) * 100) / 100, fin = /^\d{4}-\d\d-\d\d$/.test(b.fin || '') ? b.fin : '';
      const old = b.id ? await lire('bndevis', b.id) : null; if (b.id && !old) return json(404, { error: 'Devis introuvable' }); if (old && old.status === 'accepted') return json(409, { error: 'Ce devis est accepté : créez-en un nouveau.' });
      const id = old ? old.id : nid(), at = old ? old.at : Date.now(), o = { client: c, titre: cut(b.titre, 90) || 'Devis', lignes, remise, total, note: cut(b.note, 1500), fin, num: old ? old.num : `D${new Date().getFullYear()}-${id.slice(0, 5).toUpperCase()}` };
      await ecrire('bndevis', id, c.email, 'sent', o, at); const url = `${SITE}/?devis=${id}`;
      const envoye = c.email && b.envoyer !== false ? await mail(c.email, c.nom, `Votre devis Bella Nails Concept : ${eur(total)}`, o.titre, `Bonjour ${c.nom},\n\nIsabelle vous a préparé un devis de ${eur(total)}.${fin ? ` Il est valable jusqu’au ${fin.split('-').reverse().join('/')}.` : ''}\n\nVous pouvez le lire et l’accepter en ligne.`, 'Lire mon devis', url) : null;
      return json(200, { id, url, mail: envoye });
    }
    if (b.action === 'devisSuppr') { const d = await lire('bndevis', b.id); if (d) await K.fsDel('bndevis/' + d.id); return json(200, { ok: true }); }
    if (b.action === 'cure') { const c = personne(b.client), n = ent(b.n, 50); if (c.nom.length < 2) return json(400, { error: 'Indiquez le nom de la cliente.' }); if (c.email && !mailOk(c.email)) return json(400, { error: 'E-mail non reconnu.' }); if (n < 2) return json(400, { error: 'Une cure compte au moins 2 séances.' });
      if (okId(b.devis)) { let ok = false; await K.fsEdit('bndevis/' + b.devis, (x) => { const j = lit(x); if (j.cureOk) return null; ok = true; return { json: JSON.stringify({ ...j, cureOk: true }) }; }); if (!ok) return json(409, { error: 'La cure de ce devis est déjà créée.' }); }
      return json(200, { id: await nouvelleCure(c, cut(b.nom, 90) || 'Cure', n, num(b.prix), ent(b.mois, 60), okId(b.devis) ? b.devis : '') }); }
    if (b.action === 'seance') { let r = null, err = ''; if (!okId(b.id)) return json(404, { error: 'Cure introuvable' });
      const x = await K.fsEdit('bncures/' + b.id, (d) => { const j = lit(d), S = j.seances || []; err = ''; if (b.annuler) { if (!S.length) return null; S.pop(); } else { if (S.length >= j.n) { err = 'Toutes les séances sont déjà faites.'; return null; } if (S.length !== ent(b.vu, 99)) { err = 'Cette cure a changé. Rechargez.'; return null; } S.push(/^\d{4}-\d\d-\d\d$/.test(b.date || '') ? b.date : new Date().toISOString().slice(0, 10)); } r = S.length; return { status: S.length >= j.n ? 'finie' : 'active', json: JSON.stringify({ ...j, seances: S }) }; });
      return x === false ? json(404, { error: 'Cure introuvable' }) : err ? json(409, { error: err }) : json(200, { faites: r }); }
    if (b.action === 'cureSuppr') { if (okId(b.id)) await K.fsDel('bncures/' + b.id); return json(200, { ok: true }); }
    return json(400, { error: 'Action inconnue' });
  } catch (e) { console.error('bella', e.message); return json(500, { error: 'Service indisponible pour le moment. Réessayez.' }); }
}
