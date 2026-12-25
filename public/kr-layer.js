
// ===== Kroma en ligne : données enregistrées (Firebase) =====
if (window.__KRM === 'pro') document.documentElement.classList.add('kr-pro');
const KRM = window.__KRM || null, KRU = window.__KRU || {}, KK = window.__K || null;
const KR_AKEYS = ['cpt', 'cptBy', 'cptOwner', 'posterKind', 'posterFmt', 'sms', 'scKey', 'me', 'icsOpt', 'icsKey', 'iaKey', 'theme', 'teamCost', 'notDup', 'iaTexts', 'iaOn', 'fisc', 'bill', 'struct', 'ref', 'payslips', 'opts', 'mergeLog', 'iaApp', 'gifts', 'cnotes', 'cinv', 'cdob', 'cesu', 'delReq', 'msgSeed', 'giftGone'];
const krPick = (o, keys) => { const r = {}; if (!o) return r; keys.forEach((k) => { if (o[k] !== undefined) r[k] = o[k]; }); return r; };
const krSet = (arr, v) => { if (Array.isArray(v)) arr.splice(0, arr.length, ...v); };
const krObj = (o, v) => { if (v && typeof v === 'object') { Object.keys(o).forEach((k) => delete o[k]); Object.assign(o, v); } };
const krNoImg = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => !(typeof v === 'string' && v.startsWith('data:')) && k !== 'gallery'));
// Images et pièces jointes : rangées à part (photos du site : publiques ; le reste : privé), le dossier garde seulement leur référence
const KM = window.__KM || (window.__KM = new Map());
const krShrink = (d) => new Promise((res) => { if (!/^data:image\//.test(d) || d.length < 800000) return res(d); const img = new Image(); img.onload = () => { const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); let q = 0.85, o = c.toDataURL('image/jpeg', q); while (o.length > 800000 && q > 0.4) { q -= 0.1; o = c.toDataURL('image/jpeg', q); } res(o); }; img.onerror = () => res(''); img.src = d; });
// Accès direct à la base par requêtes simples, avec délai maximum (rien ne peut rester figé)
const krRest = (() => { const B = 'https://firestore.googleapis.com/v1/projects/kroma-beta/databases/(default)/documents/';
  const V = (v) => typeof v === 'number' ? { integerValue: String(Math.round(v)) } : typeof v === 'boolean' ? { booleanValue: v } : { stringValue: String(v ?? '') };
  const call = async (path, method, body) => { const c = new AbortController(), t = setTimeout(() => c.abort(), 25000);
    try { const tk = await Promise.race([KK.auth.currentUser.getIdToken(), new Promise((_, ko) => setTimeout(() => ko(new Error('connexion lente')), 12000))]);
      const q = await fetch(B + path, { method, signal: c.signal, cache: 'no-store', headers: { Authorization: 'Bearer ' + tk, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
      if (q.status === 404 && method === 'GET') return null; const j = await q.json().catch(() => ({})); if (!q.ok) { const e = new Error(`erreur ${q.status}${j.error && j.error.status ? ' ' + j.error.status : ''}`); e.status = q.status; throw e; } return j;
    } catch (e) { if (e.name === 'AbortError' || e instanceof TypeError) throw new Error('réseau'); throw e; } finally { clearTimeout(t); } };
  const F = (o) => ({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, V(v)])) });
  return { head: async (p) => { const j = await call(p + '?mask.fieldPaths=at&mask.fieldPaths=ver', 'GET'); if (!j) return null; const f = j.fields || {}, n = (x) => x ? +(x.integerValue ?? x.doubleValue ?? 0) : 0; return { at: n(f.at), ver: n(f.ver), ut: j.updateTime }; },
    set: (p, o, pre) => call(p + (pre ? '?' + Object.entries(pre).filter(([, v]) => v).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&') : ''), 'PATCH', F(o)),
    add: async (c, o) => String((await call(c, 'POST', F(o))).name).split('/').pop() }; })();
const krPack = async (str, coll) => { const found = new Set(); let i = 0; while ((i = str.indexOf('"data:', i)) !== -1) { const j = str.indexOf('"', i + 1); if (j === -1) break; if (j - i > 6000 && str.slice(i + 1, i + 80).includes(';base64,')) found.add(str.slice(i + 1, j)); i = j + 1; }
  for (const d of found) { const pk = coll === 'media' && /^kmedia:pmedia/.test(KM.get(d) || '') ? 'pub:' + d : d; let ref = KM.get(pk);
    if (ref === undefined) { let v = await krShrink(d); const ok = coll === 'media' ? /^data:image\/(png|jpeg|webp);/.test(v) : /^data:(image\/(png|jpeg|webp)|application\/pdf);/.test(v);
      if (!v || v.length > 880000 || !ok) { ref = ''; console.warn('Kroma : fichier trop lourd ou format non pris en charge, ignoré'); }
      else { try { ref = 'kmedia:' + coll + '/' + await krRest.add(coll, { owner: KRU.uid, site: KRU.slug, data: v, at: Date.now() }); } catch (e) { console.error('Kroma : image non enregistrée', e); continue; } }
      KM.set(pk, ref); }
    str = str.split('"' + d + '"').join(JSON.stringify(ref)); }
  return str; };
// Client bloqué ? Au démarrage, les réglages ne sont pas encore en place : on lit alors la dernière version enregistrée
const krBlk = (w) => { const A = window.__KA, L = (A && A.opts && A.opts.blocked) || (window.__KRS && window.__KRS.A && window.__KRS.A.opts && window.__KRS.A.opts.blocked) || [], k = (t) => String(t || '').replace(/\D/g, '').slice(-9), p = k(w.phone), e = String(w.email || '').toLowerCase(); return L.find((x) => (w.uid && x.uid === w.uid) || (e && String(x.email || '').toLowerCase() === e) || (p.length === 9 && k(x.phone) === p)); };
// Mode santé : choisi à l'inscription, modifiable dans Plus › Ma présentation (enregistré avec les réglages)
if (KRM) try { SANTE = typeof KT_SANTE !== 'undefined' && KT_SANTE; } catch (e) { /* */ }
if (KRM === 'pro' && window.__KRS) {
  const S0 = window.__KRS;
  try { const h0 = +(((S0.A || {}).opts || {}).cancelH); if (h0 > 0) CANCEL_HOURS = h0; } catch (e) { /* */ }
  try { const o0 = S0.A && S0.A.opts; if (o0 && typeof o0.sante === 'boolean') SANTE = o0.sante; } catch (e) { /* */ }
  if (S0.db) Object.assign(DEMO.db, S0.db);
  if (S0.tarifs) Object.assign(DEMO.tarifs, S0.tarifs);
  if (S0.SITE_EDIT) Object.assign(SITE_EDIT, S0.SITE_EDIT);
  if (S0.PROFIL) PROFIL = S0.PROFIL;
  if (S0.TEAM) TEAM = S0.TEAM;
  if (S0.RES) RES = S0.RES;
  if (S0.SVC_RES) SVC_RES = S0.SVC_RES;
  if (S0.LIEUX) LIEUX = S0.LIEUX;
  krObj(SVC_COLORS, S0.SVC_COLORS); krObj(SVC_DEP, S0.SVC_DEP); krObj(SVC_OPT, S0.SVC_OPT);
  krSet(MSGS, S0.MSGS); krSet(PACKS_SOLD, S0.PACKS_SOLD); krSet(WAITLIST, S0.WAITLIST); krSet(SEANCES, S0.SEANCES); krSet(SERVICES, S0.SERVICES);
  setTimeout(() => { try { krSet(REVIEWS, S0.REVIEWS); } catch (e) { /* */ } }, 0);
}
if (KRM === 'site' && window.__KRP) {
  const P = window.__KRP;
  if (+P.cancelH > 0) CANCEL_HOURS = +P.cancelH;
  if (typeof P.sante === 'boolean') SANTE = P.sante;
  if (P.services && P.services.length) krSet(SERVICES, P.services);
  if (P.tarifs) Object.assign(DEMO.tarifs, P.tarifs);
  if (P.siteEdit) Object.assign(SITE_EDIT, P.siteEdit);
  if (P.settings) Object.assign(DEMO.db.settings, P.settings);
  DEMO.db.openings = P.openings || []; DEMO.db.closures = P.closures || [];
  DEMO.db.bookings = (P.busy || []).map(([date, start, end], i) => ({ id: 'busy' + i, date, start, end, serviceId: '', serviceName: '', status: 'confirmed', busy: true }));
  if (P.hours) setHours(P.hours);
  if (P.svcOpt) krObj(SVC_OPT, P.svcOpt);
  if (P.svcDep) krObj(SVC_DEP, P.svcDep);
  if (P.profil) PROFIL = P.profil;
  if (Array.isArray(P.lieux)) LIEUX = P.lieux;
  if (Array.isArray(P.seances)) krSet(SEANCES, P.seances);
  // cours collectifs : la séance et ses places déjà prises (sans données personnelles)
  if (Array.isArray(P.groups)) for (const g of P.groups) { DEMO.db.bookings = DEMO.db.bookings.filter((b) => !(b.busy && b.date === g.date && b.start === g.start && b.end === g.end));
    DEMO.db.bookings.push({ id: g.id, date: g.date, start: g.start, end: g.end, serviceId: g.serviceId, serviceName: g.serviceName, proId: g.proId, group: g.group, status: 'confirmed', name: '' });
    for (let i = 0; i < (+g.taken || 0); i++) DEMO.db.bookings.push({ id: g.id + '_t' + i, groupOf: g.id, date: g.date, start: g.start, end: g.end, serviceId: g.serviceId, status: 'confirmed', busy: true }); }
  window.__KRpay = /^https:\/\/(buy|checkout)\.stripe\.com\//.test(P.pay || '') ? P.pay : '';
}
// Site client : l'installation se fait depuis l'espace client (tous les RDV), pas depuis le site
if (KRM === 'site') { const rmI = () => document.querySelectorAll('#client [data-install]').forEach((b) => b.remove()); rmI(); document.addEventListener('DOMContentLoaded', rmI); }
// Coordonnées et réseaux sociaux à jour (adresse, téléphone, bas de page)
try { krApplyCoords(); } catch (e) { /* */ }
setTimeout(() => { try { krApplyCoords(); } catch (e) { /* */ } }, 0);
document.addEventListener('DOMContentLoaded', () => { try { krApplyCoords(); } catch (e) { /* */ } });
// E-mails (Brevo, côté serveur) : confirmation, nouvelle réservation, annulation
// Boutique (click & collect) : commandes vérifiées par le serveur (/api/order)
window.__krStripe = async (body) => { const u = KK && KK.auth.currentUser; const r = await fetch('/api/stripe', { method: 'POST', headers: { 'content-type': 'application/json', ...(u && !u.isAnonymous ? { Authorization: 'Bearer ' + await u.getIdToken() } : {}) }, body: JSON.stringify(body) }); let j = {}; try { j = await r.json(); } catch (e) { j = { error: 'Service indisponible' }; } return j; };
window.__krOrder = async (body) => { const u = KK && KK.auth.currentUser; if (!u || u.isAnonymous) return { error: 'Connectez-vous à votre compte Kroma.' };
  const r = await fetch('/api/order', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + await u.getIdToken() }, body: JSON.stringify(body) }); let j = {}; try { j = await r.json(); } catch (e) { j = { error: 'Service indisponible, réessayez.' }; } return j; };
const krPost = async (path, body) => { const u = KK && KK.auth.currentUser; const r = await fetch('/api/' + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(u && !u.isAnonymous ? { Authorization: 'Bearer ' + await u.getIdToken() } : {}) }, body: JSON.stringify(body) }); let j = {}; try { j = await r.json(); } catch (e) { j = { error: 'Service indisponible' }; } if (!r.ok && !j.error) j.error = 'Service indisponible'; return j; };
// Notifications sur le téléphone du pro (vraies notifications, appli fermée comprise) et pastille sur l'icône
if (KRM === 'pro' && KK) {
  const okP = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const u8 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const subNow = async () => { const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((_, ko) => setTimeout(() => ko(new Error('Fermez puis rouvrez l’appli, et réessayez.')), 8000))]);
    const k = await krPost('push', { action: 'key' }); if (!k.key) throw new Error(k.error || 'Service indisponible, réessayez.');
    let s = await reg.pushManager.getSubscription(); if (s && s.options && s.options.applicationServerKey) { const a = new Uint8Array(s.options.applicationServerKey), b = u8(k.key); if (a.length !== b.length || a.some((x, i) => x !== b[i])) { await s.unsubscribe(); s = null; } }
    if (!s) s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(k.key) });
    const r = await krPost('push', { action: 'sub', sub: s.toJSON() }); if (!r.ok) throw new Error(r.error || 'Activation impossible, réessayez.'); return s; };
  DEMO.agenda.pushStatus = async () => { if (!okP()) return 'no'; if (Notification.permission === 'denied') return 'denied'; if (Notification.permission !== 'granted') return 'off'; try { const reg = await navigator.serviceWorker.getRegistration('/'); return reg && await reg.pushManager.getSubscription() ? 'on' : 'off'; } catch (e) { return 'off'; } };
  DEMO.agenda.enablePush = async () => { if (!okP()) throw new Error('Ouvrez Kroma depuis l’icône de votre écran d’accueil (iPhone : iOS 16.4 ou plus récent).');
    const p = await Notification.requestPermission(); if (p !== 'granted') throw new Error('Notifications refusées. Sur iPhone : Réglages › Notifications › Kroma Pro › Autoriser.'); await subNow(); const t = await krPost('push', { action: 'test' });
    return t.sent ? 'Notifications activées : une notification d’essai vient de partir.' : 'Activées, mais l’essai n’est pas parti' + (t.errs && t.errs.length ? ' (' + t.errs.join(', ') + ')' : '') + '.'; };
  DEMO.agenda.testPush = () => krPost('push', { action: 'test' });
  const seen = () => { if (document.visibilityState !== 'visible') return; try { navigator.serviceWorker?.controller?.postMessage('kr-vu'); navigator.clearAppBadge && navigator.clearAppBadge().catch(() => {}); } catch (e) { /* */ } };
  addEventListener('visibilitychange', seen); setTimeout(seen, 2000);
  setTimeout(() => { if (okP() && Notification.permission === 'granted') subNow().catch(() => {}); }, 6000); // abonnement renouvelé à chaque ouverture
  krPost('free', {}).then((f) => { if (f && typeof f.until === 'number') window.__KRfree = f; }).catch(() => {});
  const aller = (p) => { if (/^[a-z]{3,12}$/.test(p || '') && window.__KRgo) window.__KRgo(p); };
  navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data && e.data.kr === 'aller') aller(e.data.p); });
  try { if (localStorage.getItem('krWelcome') === KRU.slug) { const iv = setInterval(() => { if (window.__KA && window.__KA.data && window.__KRgoogle) { clearInterval(iv); localStorage.removeItem('krWelcome'); window.__KRgoogle(); } }, 300); setTimeout(() => clearInterval(iv), 20000); } } catch (e) { /* */ }
  const pa = new URLSearchParams(location.search).get('aller'); if (pa) { const iv = setInterval(() => { if (window.__KA && window.__KA.data && window.__KRgo) { clearInterval(iv); aller(pa); } }, 300); setTimeout(() => clearInterval(iv), 15000); }
}
const krMail = async (type, id) => { try { const u = KK && KK.auth.currentUser; if (!u || !id) return; const t = await u.getIdToken(); await fetch('/api/mail', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ type, booking: id }) }); } catch (e) { /* l'e-mail ne bloque jamais la réservation */ } };
// Réservation d'un client : enregistrée dans la base, le créneau est bloqué pour les autres
// Déplacer un rendez-vous : plus possible en ligne à moins de 72 h, il faut appeler le pro
const krLate = async (id) => { try { const d = await KK.getDoc(KK.doc(KK.db, 'bookings', id)), o = d.exists() ? d.data() : null; return o && o.status === 'confirmed' && hoursUntil(o.date, o.start) < CANCEL_HOURS ? `Votre rendez-vous a lieu dans moins de ${CANCEL_HOURS} h : il ne peut plus être déplacé en ligne. Appelez directement le ${PHONE}.` : ''; } catch (e) { return ''; } };
if (KRM === 'site' && KK) { const mv = new URLSearchParams(location.search).get('deplacer'); if (mv && /^[A-Za-z0-9]{1,40}$/.test(mv)) { let done = false; KK.onAuthStateChanged(KK.auth, async (u) => { if (done || !u || u.isAnonymous) return; done = true; const m = await krLate(mv); if (m) setTimeout(() => { try { psheet(`<h3>Trop tard pour déplacer en ligne</h3><p>${esc(m)}</p><a class="btn" href="tel:${esc(String(PHONE).replace(/[^\d+]/g, ''))}">📞 Appeler</a>`); } catch (e) { /* */ } }, 1200); }); } }
window.__KRbook = async (body) => {
  if (KRM !== 'site' || !KK) return { ok: true };
  try {
    if (!KK.auth.currentUser || KK.auth.currentUser.isAnonymous) return { ok: false, error: 'Connectez-vous à votre compte Kroma pour réserver.' };
    { const bk = await Promise.race([krPost('block', { action: 'check', slug: KRU.slug, phone: body.phone || '' }).catch(() => ({})), new Promise((ok) => setTimeout(() => ok({}), 6000))]); if (bk && bk.rdv) return { ok: false, error: 'La réservation en ligne n’est pas disponible pour votre compte. Contactez directement le professionnel.' }; }
    const s = findService(body.serviceId), dur = (body.end && body.end > body.start) ? body.end - body.start : (s ? s.duration : 60);
    const sl = await KK.getDocs(KK.query(KK.collection(KK.db, 'slots'), KK.where('site', '==', KRU.slug)));
    const busy = sl.docs.map((d) => d.data()).concat((window.__KRP?.busy || []).map(([date, start, end]) => ({ date, start, end })));
    if (!body.groupOf && busy.some((x) => x.date === body.date && body.start < x.end && x.start < body.start + dur)) return { ok: false, error: 'Ce créneau vient d’être pris, merci d’en choisir un autre.' };
    const ref = KK.doc(KK.collection(KK.db, 'bookings')), sid = `${KRU.slug}_${body.date}_${body.start}`;
    const data = { site: KRU.slug, siteName: KRU.nom || SITE_EDIT.heroTitle || '', owner: KRU.owner, client: KK.auth.currentUser.uid, date: body.date, start: body.start, end: body.start + dur,
      serviceId: body.serviceId || '', serviceName: s ? s.name : (body.serviceName || ''), price: s ? s.price : '', firstName: body.firstName || '', lastName: body.lastName || '',
      email: body.email || '', phone: body.phone || '', address: body.address || '', zip: body.zip || '', city: body.city || '', note: SANTE ? '' : (body.note || ''),
      optIn: !!body.optIn, status: 'confirmed', source: 'en ligne', slot: body.groupOf ? '' : sid, groupOf: body.groupOf || '', ...(body.packId && /^ps[0-9]{6,20}$/.test(body.packId) ? { packId: body.packId } : {}), ...(body.packId && /^ab_sub_[A-Za-z0-9]{6,40}$/.test(body.packId) ? { aboId: body.packId.slice(3) } : {}), ...(body.packId && /^qv_q[a-z0-9]{6,30}_/.test(body.packId) ? { quote: body.packId.split('_')[1] } : {}), createdAt: Date.now() };
    try { const cd = await KK.getDoc(KK.doc(KK.db, 'clients', KK.auth.currentUser.uid)); const av = cd.exists() && cd.data().avatar; if (av && /^data:image\/(jpeg|png|webp);base64,/.test(av) && av.length < 60000) data.avatar = av; } catch (e) { /* */ }
    const dep = (window.__KRpay && s && !body.packId && typeof depOfSvc === 'function') ? Math.max(0, +depOfSvc(s) || 0) : 0;
    if (dep > 0) { data.depositDue = dep; data.depositPaid = false; }
    const mv = new URLSearchParams(location.search).get('deplacer');
    if (mv && /^[A-Za-z0-9]{10,40}$/.test(mv)) { const late = await krLate(mv); if (late) return { ok: false, error: late }; }
    const wb = KK.writeBatch(KK.db);
    wb.set(ref, data);
    if (!body.groupOf) wb.set(KK.doc(KK.db, 'slots', sid), { site: KRU.slug, owner: KRU.owner, client: data.client, booking: ref.id, date: data.date, start: data.start, end: data.end });
    await wb.commit();
    window.__KRlastDep = dep > 0 ? { dep, link: window.__KRpay } : null;
    // déplacement : l'ancien rendez-vous est libéré une fois le nouveau enregistré
    if (mv && /^[A-Za-z0-9]{10,40}$/.test(mv)) { try { const od = await KK.getDoc(KK.doc(KK.db, 'bookings', mv)); const o = od.exists() ? od.data() : null;
      if (o && o.client === KK.auth.currentUser.uid && o.status === 'confirmed') { await KK.updateDoc(KK.doc(KK.db, 'bookings', mv), { status: 'cancelled', cancelledBy: 'client', cancelReason: 'Déplacé par le client', movedTo: ref.id, cancelledAt: Date.now() }); if (o.slot) KK.deleteDoc(KK.doc(KK.db, 'slots', o.slot)).catch(() => {}); }
      history.replaceState(null, '', location.pathname + location.hash); } catch (e) { console.error(e); } }
    try { localStorage.setItem('kroma.mes', JSON.stringify([...(JSON.parse(localStorage.getItem('kroma.mes') || '[]')), ref.id].slice(-50))); } catch (e) { /* */ }
    krMail('booking', ref.id);
    return { ok: true, id: ref.id };
  } catch (e) { console.error(e); return { ok: false, error: e && e.code === 'permission-denied' ? 'Ce créneau vient d’être pris, merci d’en choisir un autre.' : 'La réservation n’a pas pu être enregistrée. Vérifiez votre connexion et réessayez.' }; }
};
// Comptes clients Kroma : vrais comptes (e-mail + mot de passe), valables sur tous les sites Kroma
if (KRM === 'site' && KK) {
  DEMO.client.othersFor = () => [];
  const prof = async (u) => { let x = {}; try { const d = await KK.getDoc(KK.doc(KK.db, 'clients', u.uid)); if (d.exists()) x = d.data(); } catch (e) { /* */ }
    return { id: u.uid, first: x.first || '', last: x.last || '', birth: x.birth || '', email: u.email || x.email || '', phone: x.phone || '', address: x.address || '', zip: x.zip || '', city: x.city || '', optIn: !!x.optIn, verified: true }; };
  KK.onAuthStateChanged(KK.auth, async (u) => { if (u && !u.isAnonymous && !CLIENT_ME) meFrom(await prof(u)); });
  authBind = function (el, tab, onDone, again) { const q1 = (x) => el.querySelector(x);
    el.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => again(b.dataset.tab));
    const err = (t, ok) => { q1('#mo-e').innerHTML = `<div class="msg ${ok ? 'ok' : 'err'}">${t}</div>`; };
    const lab = el.querySelector('label[for="mo-i"]'); if (lab) lab.textContent = 'E-mail';
    const lab2 = el.querySelector('label[for="mu-i"]'); if (lab2) lab2.textContent = 'E-mail';
    q1('#mo-in')?.addEventListener('submit', async (e) => { e.preventDefault(); const v = q1('#mo-i').value.trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return err('Indiquez votre adresse e-mail.');
      try { const c = await KK.signInWithEmailAndPassword(KK.auth, v, q1('#mo-w').value); onDone(await prof(c.user)); } catch (x) { err(KK.errFr(x)); } });
    q1('#mo-fg')?.addEventListener('click', async () => { const v = q1('#mo-i').value.trim(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return err('Indiquez d’abord votre e-mail.');
      try { await KK.sendPasswordResetEmail(KK.auth, v, {url: location.origin + location.pathname}); err('E-mail envoyé : suivez le lien pour choisir un nouveau mot de passe (pensez aux indésirables).', true); } catch (x) { err(KK.errFr(x)); } });
    q1('#mo-up')?.addEventListener('submit', async (e) => { e.preventDefault(); const f = q1('#mu-f').value.trim(), l = q1('#mu-l').value.trim(), bd = q1('#mu-b')?.value || '', v = q1('#mu-i').value.trim(), w = q1('#mu-w').value;
      if (!f || !l) return err('Prénom et nom, s’il vous plaît.'); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return err('Indiquez une adresse e-mail valide.');
      if (w.length < 8) return err('Le mot de passe doit faire au moins 8 caractères.'); if (q1('#mu-w2') && w !== q1('#mu-w2').value) return err('Les deux mots de passe ne sont pas identiques.'); if (q1('#mu-c') && !q1('#mu-c').checked) return err('Cochez la case pour créer votre compte.');
      try { const c = await KK.createUserWithEmailAndPassword(KK.auth, v, w); const a = { first: f, last: l, birth: bd, email: v, phone: '', optIn: false, at: Date.now() };
        await KK.setDoc(KK.doc(KK.db, 'clients', c.user.uid), a); KK.sendEmailVerification(c.user, {url: location.origin + location.pathname}).catch(() => {}); onDone({ id: c.user.uid, ...a, verified: true }); } catch (x) { err(KK.errFr(x)); } }); };
  moiList = function () { moiPage(); };
}
// « Mes RDV » côté client : ses rendez-vous chez tous les pros Kroma
if (KRM === 'site') {
  moiPage = async function () {
    if (!KK.auth.currentUser || KK.auth.currentUser.isAnonymous) { setPage('moi'); q('#app').className = 'wrap narrow'; return moiLogin(); }
    setPage('moi'); const app = q('#app'); app.className = 'wrap narrow';
    app.innerHTML = '<span class="eyebrow">Mes rendez-vous</span><h1>Mes RDV</h1><p class="muted">Chargement…</p>';
    let L = [];
    try { const s = await KK.getDocs(KK.query(KK.collection(KK.db, 'bookings'), KK.where('client', '==', KK.auth.currentUser.uid))); L = s.docs.map((d) => ({ id: d.id, ...d.data() })); } catch (e) { L = null; }
    if (L === null) { app.innerHTML = '<span class="eyebrow">Mes rendez-vous</span><h1>Mes RDV</h1><p class="muted">Impossible de charger vos rendez-vous pour le moment.</p>'; return; }
    const t = parisNow().date, up = L.filter((b) => b.date >= t && b.status !== 'cancelled').sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start), past = L.filter((b) => !(b.date >= t && b.status !== 'cancelled')).sort((a, b) => b.date.localeCompare(a.date));
    const row = (b, fut) => { const h = hoursUntil(b.date, b.start); return `<div class="card" style="margin:8px 0"><b>${esc(b.serviceName)}</b><br>${capFirst(longDate(b.date))} à ${hhmm(b.start)}<br><span class="muted">${esc(b.siteName || '')}${b.status === 'cancelled' ? ' · annulé' : ''}</span>
      ${fut ? (h >= CANCEL_HOURS ? `<div style="margin-top:8px"><button class="btn ghost small" data-kx="${b.id}">Annuler ce rendez-vous</button></div>` : `<p class="muted" style="margin:6px 0 0">Moins de ${CANCEL_HOURS} h avant : pour annuler, appelez le ${esc(PHONE)}.</p>`) : ''}</div>`; };
    app.innerHTML = `<span class="eyebrow">Mes rendez-vous</span><h1>Mes RDV</h1><p class="muted">Connecté(e) : ${esc(KK.auth.currentUser.email || '')} · <button class="linkbtn" id="kOut">Me déconnecter</button></p>${up.length ? up.map((b) => row(b, true)).join('') : '<p>Aucun rendez-vous à venir.</p>'}${past.length ? '<h3>Historique</h3>' + past.slice(0, 20).map((b) => row(b, false)).join('') : ''}<button class="btn" id="kNew" style="margin-top:14px">Prendre un rendez-vous</button><p style="margin-top:14px"><a href="/compte">Tout mon espace client Kroma : mes rendez-vous chez tous mes pros, mon profil →</a></p>`;
    q('#kNew').onclick = () => mountClient(); q('#kOut').onclick = async () => { await KK.signOut(KK.auth); CLIENT_ME = null; moiPage(); };
    app.querySelectorAll('[data-kx]').forEach((x) => x.onclick = async () => { if (x.dataset.sure !== '1') { x.dataset.sure = '1'; x.textContent = 'Touchez encore pour confirmer'; return; }
      const b = L.find((y) => y.id === x.dataset.kx); x.disabled = true;
      try { await KK.updateDoc(KK.doc(KK.db, 'bookings', b.id), { status: 'cancelled', cancelledBy: 'client', cancelledAt: Date.now() }); await KK.deleteDoc(KK.doc(KK.db, 'slots', b.slot)).catch(() => {}); krMail('cancel', b.id); moiPage(); } catch (e) { x.textContent = 'Annulation impossible, réessayez.'; } });
  };
}
// Espace pro : enregistrement automatique, réception des réservations en ligne, disponibilités publiques
if (KRM === 'pro' && KK) {
  const snap = () => ({ v: 1, db: DEMO.db, tarifs: DEMO.tarifs, SITE_EDIT, PROFIL, TEAM, RES, SVC_RES, LIEUX, SVC_COLORS, SVC_DEP, SVC_OPT, MSGS, PACKS_SOLD, WAITLIST, SEANCES, SERVICES, REVIEWS, A: krPick(window.__KA, KR_AKEYS) });
  // TVA : prix HT du pro affichés TTC sur le site une fois assujetti
  const T1 = () => (window.__krTvaOn && window.__krTvaOn()) ? 1.2 : 1, fmtE = (n) => { const r = Math.round(n * 100) / 100; return r.toLocaleString('fr-FR', { minimumFractionDigits: r % 1 ? 2 : 0, maximumFractionDigits: 2 }); }; const _fx = (n) => fmtE(n).replace(/\u202f/g, ' ');
  const strTTC = (s, id) => T1() === 1 || (id && tvaOfSvc(id) === 0) ? s : noSp(s).replace(/(\d+(?:[.,]\d{1,2})?)\s*€/g, (m, n) => `${fmtE(parseFloat(n.replace(',', '.')) * 1.2)} €`);
  const pub = () => { const t = parisNow().date, act = DEMO.db.bookings.filter((b) => isActive(b) && b.date >= addDays(t, -1));
    return { busy: act.map((b) => [b.date, b.start, b.end]), openings: DEMO.db.openings.filter((o) => o.date >= t), closures: DEMO.db.closures, settings: DEMO.db.settings, hours: DEMO.tarifs.horaires || null,
      services: T1() === 1 ? SERVICES : SERVICES.map((s) => ({ ...s, price: strTTC(s.price, s.id) })), tarifs: { sections: T1() === 1 ? DEMO.tarifs.sections : DEMO.tarifs.sections.map((sec) => ({ ...sec, lignes: (sec.lignes || []).map((l) => { const sv = SERVICES.find((x) => x.tarif && normSearch(x.tarif) === normSearch(l.libelle)); return { ...l, prix: !sv && l.tva === 0 ? l.prix : strTTC(l.prix, sv && sv.id) }; }) })) }, tvaTTC: T1() !== 1, cancelH: CANCEL_HOURS, siteEdit: {}, svcOpt: SVC_OPT, svcDep: SVC_DEP, profil: PROFIL, sante: SANTE, lieux: LIEUX, seances: SEANCES.filter((x) => x.online !== false).map((x) => T1() === 1 || ((x.svcs || [])[0] && tvaOfSvc(x.svcs[0]) === 0) ? x : { ...x, price: Math.round((+x.price || 0) * 1.2 * 100) / 100 }), groups: DEMO.db.bookings.filter((b) => b.group && b.status === 'confirmed' && b.date >= t).map((b) => ({ id: b.id, serviceId: b.serviceId, serviceName: b.serviceName, date: b.date, start: b.start, end: b.end, proId: b.proId, group: b.group, taken: DEMO.db.bookings.filter((x) => x.groupOf === b.id && isActive(x)).length })), pay: (window.__KA && window.__KA.opts && window.__KA.opts.stripeLink) || '', wero: (window.__KA && window.__KA.opts && window.__KA.opts.weroQr) || '', weroTel: (window.__KA && window.__KA.opts && window.__KA.opts.weroTel) || '', iban: (window.__KA && window.__KA.opts && window.__KA.opts.iban) || '', ibanName: (window.__KA && window.__KA.opts && window.__KA.opts.ibanName) || '', stripeOn: !!(window.__KA && window.__KA.opts && window.__KA.opts.stripeOn), promos: (window.__KA && window.__KA.opts && window.__KA.opts.promos) || [], banner: (window.__KA && window.__KA.opts && window.__KA.opts.banner) || '',
      fid: (() => { const F = (window.__KA && window.__KA.opts && window.__KA.opts.fid) || {}; return F.on ? { n: +F.n || 10, reward: String(F.reward || '') } : null; })(), gift: (() => { const G = (window.__KA && window.__KA.opts && window.__KA.opts.gift) || {}; return G.on ? { amounts: (G.amounts || []).map(Number).filter((n) => n >= 5).slice(0, 12), months: +G.months || 12 } : null; })(),
      abos: ((window.__KA && window.__KA.opts && window.__KA.opts.abos && window.__KA.opts.abos.plans) || []).filter((x) => x.name && x.price > 0).map((x) => ({ id: x.id, name: x.name, price: Math.round(x.price * T1() * 100) / 100, per: x.per || 1, svc: x.svc || '', desc: x.desc || '' })),
      shop: (() => { const O = (window.__KA && window.__KA.opts && window.__KA.opts.products) || [], K = window.__KORD || []; const held = (id) => K.filter((o) => ['pending', 'paid', 'ready'].includes(o.status) && (o.status !== 'pending' || o.declared || !o.needPay)).reduce((a, o) => a + (o.items || []).filter((x) => x.id === id).reduce((c, x) => c + x.q, 0), 0);
        return O.filter((x) => x.online !== false && x.name && x.price > 0).map((x) => ({ id: x.id, name: x.name, desc: x.desc || '', photo: x.photo || '', price: Math.round(x.price * T1() * 100) / 100, stock: x.stock || 0, left: Math.max(0, (x.stock || 0) - held(x.id)) })); })() }; };
  let last = '', lastPub = '', saving = false, bkAt = 0;
  // Plusieurs appareils (iPhone, iPad, ordinateur) : un appareil resté ouvert avec d'anciennes données
  // ne doit jamais écraser ce qui a été enregistré ailleurs. myAt = date de la version qu'on a sous les yeux.
  const KR_VER = 20261226; // version de l'appli : un appareil resté sur une ancienne version se met à jour avant d'enregistrer
  let myAt = +KRU.stAt || 0, stale = false;
  // Sauvegardes locales (sur cet appareil) : une copie de vos données toutes les 10 minutes, les 30 dernières, pour pouvoir revenir en arrière
  const bkDb = () => new Promise((ok, ko) => { const r = indexedDB.open('kroma-bk', 1); r.onupgradeneeded = () => r.result.createObjectStore('snaps', { keyPath: 'at' }); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
  const krBackup = async (s, at) => { try { const db = await bkDb(), tx = db.transaction('snaps', 'readwrite'), st = tx.objectStore('snaps');
      const slot = Math.floor(at / 600000) * 600000, old = await new Promise((ok) => { const r = st.get(slot); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); });
      st.put({ at: old && old.json.length > s.length + 100 ? at : slot, saved: at, uid: KRU.uid, json: s }); /* une copie plus pauvre ne remplace jamais une copie plus complète */ const all = await new Promise((ok) => { const r = st.getAllKeys(); r.onsuccess = () => ok(r.result || []); r.onerror = () => ok([]); }); all.sort((a, b) => a - b).slice(0, Math.max(0, all.length - 30)).forEach((k) => st.delete(k)); } catch (e) { /* */ } };
  window.__krBackups = async () => { try { const db = await bkDb(); return await new Promise((ok) => { const r = db.transaction('snaps').objectStore('snaps').getAll(); r.onsuccess = () => ok((r.result || []).filter((x) => x.uid === KRU.uid).map((x) => ({ at: x.saved || x.at, size: x.json.length, json: x.json })).sort((a, b) => b.at - a.at)); r.onerror = () => ok([]); }); } catch (e) { return []; } };
  window.__krRestore = async (json) => { const at = Date.now(); myAt = at; stale = true; try { const h = await krRest.head('state/' + KRU.uid); await krRest.set('state/' + KRU.uid, { json, at, ver: KR_VER, base: h ? h.at : 0 }, h ? { 'currentDocument.updateTime': h.ut } : null); } catch (e) { stale = false; throw e; } await drPut(null); location.reload(); };
  // Récupération : on complète les données actuelles avec ce qui a disparu, retrouvé dans les copies de cet appareil (rien d'existant n'est remplacé)
  window.__krRecover = async (before) => { const B = (await window.__krBackups()).filter((b) => !before || b.at < before); if (!B.length) return null;
    const d = await KK.getDoc(KK.doc(KK.db, 'state', KRU.uid)); if (!d.exists()) return null; const c = JSON.parse(d.data().json), out = [], has = (v) => Array.isArray(v) ? v.length > 0 : v && typeof v === 'object' ? Object.keys(v).length > 0 : v !== undefined && v !== null && v !== '';
    c.A = c.A || {}; c.A.opts = c.A.opts || {}; const O = c.A.opts, key = (x) => String((x && (x.id || x.name || x.adr)) || JSON.stringify(x)), nm = (x) => String((x && (x.name || x.title || x.nom || x.adr || x.ville)) || '').trim().toLowerCase();
    const add = (get, set, src, lab) => { const cur = get() || [], miss = (src || []).filter((x) => x && x.id !== 'pk-presso' && !cur.some((y) => key(y) === key(x) || (nm(x) && nm(y) === nm(x)))); if (!miss.length) return; set([...cur, ...miss]); miss.forEach((x) => out.push(lab + ((x.name || x.title || x.nom || x.adr || x.client) ? ' : ' + (x.name || x.title || x.nom || x.adr || x.client) : ''))); };
    for (const b of B) { let s; try { s = JSON.parse(b.json); } catch (e) { continue; } const o = (s.A && s.A.opts) || {};
      add(() => O.products, (v) => { O.products = v; }, o.products, '📦 Produit'); add(() => O.quotes, (v) => { O.quotes = v; }, o.quotes, '✍️ Devis / cure'); add(() => O.promos, (v) => { O.promos = v; }, o.promos, '🏷️ Promotion');
      add(() => (O.abos || {}).plans, (v) => { O.abos = { subs: [], ...(O.abos || {}), plans: v }; }, (o.abos || {}).plans, '🔁 Abonnement'); add(() => O.clients, (v) => { O.clients = v; }, o.clients, '👤 Client(e)');
      add(() => c.LIEUX, (v) => { c.LIEUX = v; }, s.LIEUX, '📍 Lieu'); add(() => c.SEANCES, (v) => { c.SEANCES = v; }, s.SEANCES, '🎟️ Forfait'); add(() => c.PACKS_SOLD, (v) => { c.PACKS_SOLD = v; }, s.PACKS_SOLD, '🎟️ Forfait vendu');
      for (const [k, l] of [['banner', '📣 Bandeau'], ['weroQr', 'QR Wero'], ['weroTel', 'Téléphone Wero'], ['iban', 'IBAN'], ['ibanName', 'Titulaire du compte'], ['goal', 'Objectif annuel'], ['cancelH', 'Délai d’annulation'], ['fid', 'Fidélité'], ['gift', 'Bons cadeaux'], ['stripeLink', 'Lien de paiement']]) if (!has(O[k]) && has(o[k])) { O[k] = o[k]; out.push(l); }
      for (const [k, l] of [['PROFIL', '🙋 Présentation'], ['SITE_EDIT', '🖼️ Mon site']]) { c[k] = c[k] || {}; let n = 0; for (const x in (s[k] || {})) if (!has(c[k][x]) && c[k][x] !== false && has(s[k][x])) { c[k][x] = s[k][x]; n++; } if (n) out.push(`${l} (${n} élément${n > 1 ? 's' : ''})`); }
      const sc = (s.A || {}).cpt; if (sc) { if (!c.A.cpt) { c.A.cpt = sc; out.push('📒 Compta'); } else for (const [k, l] of [['factures', '🧾 Factures'], ['recettes', '📒 Recettes'], ['charges', '📒 Dépenses']]) if (!has(c.A.cpt[k]) && has(sc[k])) { c.A.cpt[k] = sc[k]; out.push(l); } } }
    return out.length ? { items: [...new Set(out)], json: JSON.stringify(c) } : null; };
  window.__krRecoverAsk = async (before) => { const R = await window.__krRecover(before); if (!R) return false; document.getElementById('kr-rec')?.remove(); const o = document.createElement('div'); o.id = 'kr-rec'; o.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(10,10,20,.6);display:flex;align-items:flex-end;justify-content:center';
    o.innerHTML = `<div style="background:var(--surface);color:var(--ink);width:100%;max-width:520px;max-height:82vh;overflow-y:auto;border-radius:22px 22px 0 0;padding:22px 20px calc(22px + env(safe-area-inset-bottom,0px))"><h3 style="margin:0 0 8px">Retrouver ce qui a disparu ?</h3><p class="muted" style="margin:0 0 10px">Ces éléments manquent dans votre espace, mais ils sont dans les copies de ce téléphone. Rien de ce que vous avez aujourd’hui ne sera remplacé.</p><ul style="margin:0 0 14px;padding-left:18px">${R.items.slice(0, 40).map((x) => `<li>${esc(x)}</li>`).join('')}</ul><button type="button" class="btn" data-y style="width:100%">Tout récupérer</button><button type="button" class="btn ghost" data-n style="width:100%;margin-top:8px">Non merci</button></div>`;
    document.body.appendChild(o); o.querySelector('[data-n]').onclick = () => { o.remove(); try { localStorage.setItem('krRecNo2', '1'); } catch (e) { /* */ } };
    o.querySelector('[data-y]').onclick = async (e) => { const b = e.target; b.disabled = true; b.textContent = 'Récupération…'; try { const F = await window.__krRecover(before); if (F) { stale = true; await window.__krRestore(F.json); } else o.remove(); } catch (x) { stale = false; b.disabled = false; b.textContent = 'Réessayer'; } }; return true; };
  // proposé une fois, pour les pertes d'avant la correction du 24/12/2026
  setTimeout(() => { let m = 0, no = 0; try { m = sessionStorage.getItem('krMerge'); sessionStorage.removeItem('krMerge'); no = localStorage.getItem('krRecNo2'); } catch (e) { /* */ } if (!window.__KA || !window.__KA.data) return; if (m) window.__krRecoverAsk().catch(() => {}); else if (!no) window.__krRecoverAsk(1798107151000).catch(() => {}); }, 5000);
  window.__krSrvBackups = () => krPost('backup', { action: 'list' }); window.__krSrvBackup = (slot) => krPost('backup', { action: 'get', slot });
  window.__krLive = async () => { const d = await KK.getDoc(KK.doc(KK.db, 'avail', KRU.slug)); return d.exists() ? JSON.parse(d.data().json) : null; };
  const krSaveErr = (m) => { let d = document.getElementById('kr-saveerr'); if (!m) { if (d) d.remove(); return; } if (!d) { d = document.createElement('div'); d.id = 'kr-saveerr'; d.style.cssText = 'position:fixed;left:10px;right:10px;top:calc(8px + env(safe-area-inset-top));z-index:99998;background:#b91c1c;color:#fff;border-radius:12px;padding:10px 12px;font:600 13px/1.35 system-ui'; document.body.appendChild(d); }
    d.textContent = '⚠️ Vos dernières modifications ne sont pas encore enregistrées (' + m.slice(0, 60) + '). Nouvel essai automatique… Gardez l’appli ouverte.'; };
  const krStale = () => { if (stale) return; stale = true; const go = () => location.reload();
    if (document.visibilityState === 'hidden') { go(); return; }
    const d = document.createElement('div'); d.id = 'kr-stale'; d.style.cssText = 'position:fixed;left:12px;right:12px;top:calc(10px + env(safe-area-inset-top));z-index:99999;background:#0b0b12;color:#fff;border-radius:14px;padding:12px 14px;font:600 14px/1.35 system-ui;box-shadow:0 8px 30px rgba(0,0,0,.3);display:flex;gap:10px;align-items:center';
    d.innerHTML = '<span style="flex:1">Des modifications ont été faites sur un autre appareil. Mise à jour…</span>'; document.body.appendChild(d); setTimeout(go, 1200); };
  const synced = {};
  // ENREGISTREMENT. 1) copie immédiate sur le téléphone (brouillon), 2) envoi au serveur par requête simple : la connexion permanente
  // de Firebase peut rester figée après une mise en veille de l'iPhone, et tout se perdait sans message, 3) au démarrage, un brouillon non envoyé est repris.
  let rawSent = null, rawDraft = null, tryAt = 0, okOnce = false;
  const drDb = () => new Promise((ok, ko) => { const r = indexedDB.open('kroma-draft', 1); r.onupgradeneeded = () => r.result.createObjectStore('d', { keyPath: 'uid' }); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
  const drKey = KRU.uid + '|' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); // un brouillon par fenêtre ouverte
  const drPut = async (v) => { try { const db = await drDb(); await new Promise((ok) => { const t = db.transaction('d', 'readwrite'); v ? t.objectStore('d').put(v) : t.objectStore('d').delete(drKey); if (!v && window.__KRdraftKey) t.objectStore('d').delete(window.__KRdraftKey); t.oncomplete = ok; t.onerror = ok; t.onabort = ok; }); db.close(); } catch (e) { /* stockage indisponible : l'envoi au serveur continue */ } };
  const krOk = () => { if (!okOnce) { okOnce = true; return; } document.getElementById('kr-ok')?.remove(); const d = document.createElement('div'); d.id = 'kr-ok'; d.textContent = '✓ Enregistré'; d.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(84px + env(safe-area-inset-bottom,0px));z-index:9990;background:#065f46;color:#fff;border-radius:99px;padding:6px 14px;font:600 13px system-ui;pointer-events:none'; document.body.appendChild(d); setTimeout(() => d.remove(), 1600); };
  const save = async (force) => { if (saving || stale) return; const A0 = window.__KA, L0 = (window.__KRS && window.__KRS.A) || {};
    // L'espace pro doit être ENTIÈREMENT chargé avant d'enregistrer : sinon produits, devis, abonnements, bandeau et compta partiraient vides
    if (!A0 || !A0.data || KR_AKEYS.some((k) => L0[k] != null && A0[k] == null && ['opts', 'cpt'].includes(k))) return;
    saving = true; try { await save0(force); } catch (e) { console.error('Kroma : enregistrement impossible', e); krSaveErr(String(e && (e.code || e.message) || e)); } finally { saving = false; } };
  const save0 = async (force) => {
    const raw = JSON.stringify(snap()); let s = null, p = null, se = null;
    if (raw !== rawSent && raw !== rawDraft) { await drPut({ uid: drKey, base: myAt, t: Date.now(), json: raw }); rawDraft = raw; }
    if (raw !== rawSent) { se = JSON.parse(await krPack(JSON.stringify(SITE_EDIT), 'media')); s = await krPack(JSON.stringify({ ...JSON.parse(raw), SITE_EDIT: se }), 'pmedia'); }
    if (s !== null && s !== last) {
      const size = new Blob([s]).size; if (size > 1040000) { krSaveErr(`données trop lourdes : ${Math.round(size / 1024)} Ko, retirez une photo`); return; }
      const cur = await krRest.head('state/' + KRU.uid); // date et version de ce qui est sur le serveur
      if (cur && tryAt && cur.at === tryAt) myAt = tryAt; // notre dernier envoi était bien arrivé, seule la réponse s'était perdue
      if (cur && (cur.at !== myAt || cur.ver > KR_VER)) { await krBackup(s, Date.now()); try { sessionStorage.setItem('krMerge', '1'); } catch (e) { /* */ } await drPut(null); krStale(); return; }
      const at = Date.now(), pAt = myAt; tryAt = at; myAt = at;
      try { await krRest.set('state/' + KRU.uid, { json: s, at, ver: KR_VER, base: cur ? cur.at : 0 }, cur ? { 'currentDocument.updateTime': cur.ut } : { 'currentDocument.exists': 'false' }); } catch (e) {
        if (e.status === 403) { try { await krRest.set('state/' + KRU.uid, { json: s, at }, cur ? { 'currentDocument.updateTime': cur.ut } : null); } catch (x) { myAt = pAt; throw x; } } // anciennes règles Firebase : sans les champs ajoutés
        else { myAt = pAt; throw e; } }
      last = s; krBackup(s, at); krOk(); if (Date.now() - bkAt > 3300000) { bkAt = Date.now(); krPost('backup', { action: 'save' }).catch(() => {}); } }
    if (raw !== rawSent) { rawSent = raw; if (JSON.stringify(snap()) === raw) { await drPut(null); rawDraft = null; } }
    // Site public : indépendant, une erreur ici n'empêche jamais d'enregistrer les données du pro
    if (!se) se = JSON.parse(await krPack(JSON.stringify(SITE_EDIT), 'media')); p = await krPack(JSON.stringify({ ...pub(), siteEdit: se }), 'media');
    if (p !== lastPub) { await krRest.set('avail/' + KRU.slug, { json: p, owner: KRU.uid, at: Date.now() }); lastPub = p; }
    krSaveErr('');
      for (const b of DEMO.db.bookings) { if (!b.fb) continue; const k = [b.status, b.date, b.start, b.end].join('|'); if (synced[b.fb] === k) continue;
        try { await KK.updateDoc(KK.doc(KK.db, 'bookings', b.fb), { status: b.status, date: b.date, start: b.start, end: b.end }); synced[b.fb] = k; if (b.status === 'cancelled') { if (b.slot) KK.deleteDoc(KK.doc(KK.db, 'slots', b.slot)).catch(() => {}); if (b.cancelledBy !== 'client') krMail('cancel', b.fb); } } catch (e) { synced[b.fb] = k; } }
  };
  // chaque geste est enregistré tout de suite (pas seulement toutes les 4 s)
  { let tm = 0; const soon = () => { clearTimeout(tm); tm = setTimeout(() => save(), 500); }; ['click', 'change', 'submit'].forEach((ev) => document.addEventListener(ev, soon, true)); }
  if (!window.__KRdraft) try { rawSent = JSON.stringify(snap()); } catch (e) { /* */ } // après un brouillon repris : on l'envoie
  window.__Ksave = () => save(true);
  // Commandes de la boutique en ligne : relevées toutes les minutes (et à l'ouverture)
  window.__KORD = window.__KORD || [];
  const ordPoll = async () => { try { if (document.visibilityState === 'hidden' && window.__KORDseen) return; const j = await window.__krOrder({ action: 'list' }); if (!j || !Array.isArray(j.orders)) return;
    const sig = (L) => JSON.stringify(L.map((o) => [o.id, o.status, o.declared || ''])), ch = sig(j.orders) !== sig(window.__KORD), seenO = (o) => o.status === 'paid' || (o.status === 'pending' && (o.declared || !o.needPay)), fresh = j.orders.filter((o) => seenO(o) && !window.__KORD.some((x) => x.id === o.id && seenO(x)));
    window.__KORD = j.orders;
    // commandes payées sans facture (avant la mise à jour, ou payées ailleurs) : la facture est éditée et envoyée à l'espace client
    for (const o of j.orders) if (['paid', 'ready', 'done'].includes(o.status) && o.payMode === 'Carte (Stripe)' && window.__KRorderStripe) try { window.__KRorderStripe(o); } catch (e) { /* */ }
    for (const o of j.orders) if (['paid', 'ready', 'done'].includes(o.status) && (!o.inv || /Prénom Nom|Votre institut|rue de l’Exemple/.test(JSON.stringify(o.inv.seller || {}))) && window.__KRinvSnap) { try { const snap = window.__KRinvSnap(o); const r = await window.__krOrder({ action: 'set', id: o.id, status: o.status, inv: snap }); if (r && r.ok) o.inv = JSON.parse(snap); } catch (e) { /* */ } }
    if (ch) { try { window.__Krefresh && window.__Krefresh(); } catch (e) { /* */ } }
    if (fresh.length && window.__KORDseen) try { const t = document.getElementById('toast'); if (t) { t.innerHTML = `<div class="t ok">🛍️ Nouvelle commande en ligne : ${fresh[0].name}</div>`; setTimeout(() => { t.innerHTML = ''; }, 5000); } } catch (e) { /* */ }
    window.__KORDseen = true; } catch (e) { /* */ } };
  // Cures achetées et payées sur le site : ajoutées aux forfaits du pro (la recette suit dans Compta), séances déjà réservées décomptées
  const packPoll = async () => { try { if (!window.__KA || !window.__KA.data || document.visibilityState === 'hidden') return; const q = await KK.getDocs(KK.query(KK.collection(KK.db, 'packs'), KK.where('owner', '==', KRU.uid))); let nw = null;
    for (const d of q.docs) { const x = d.data(); if (x.source !== 'en ligne' || !(x.stripeSession || x.order) || PACKS_SOLD.some((p) => p.id === x.id)) continue;
      if (!SEANCES.some((s) => s.id === x.packId)) SEANCES.push({ id: x.packId, name: x.label, svcs: x.svcs || [], n: +x.n, price: +x.price || 0, months: 12, online: false });
      const ps = { id: x.id, packId: x.packId, name: x.name || x.email, phone: x.phone || '', email: x.email || '', label: x.label, svcs: x.svcs || [], n: +x.n || 0, used: +x.used || 0, date: x.date, exp: x.exp, price: +x.price || 0, mode: x.mode || 'Carte bancaire', source: 'en ligne' };
      for (const b of DEMO.db.bookings) if (b.packWait === x.id && b.status === 'confirmed' && ps.used < ps.n) { b.packId = x.id; delete b.packWait; ps.used++; } PACKS_SOLD.push(ps); nw = ps; }
    if (nw) { try { window.__Krefresh && window.__Krefresh(); } catch (e) { /* */ } await save(true); const t = document.getElementById('toast'); if (t) { t.innerHTML = `<div class="t ok">💳 Cure vendue en ligne : ${esc(nw.name)}</div>`; setTimeout(() => { t.innerHTML = ''; }, 5000); } } } catch (e) { console.error(e); } };
  // Bons cadeaux vendus sur le site : ajoutés à la liste du pro, avec leur recette
  const giftPoll = async () => { try { const A = window.__KA; if (!A || !A.data || document.visibilityState === 'hidden' || !(A.opts && A.opts.gift && A.opts.gift.on)) return; const j = await window.__krStripe({ action: 'gifts' }); if (!j || !Array.isArray(j.gifts)) return; A.gifts = A.gifts || []; let nw = 0;
    for (const g of j.gifts) { if (A.gifts.some((x) => x.code === g.code) || (A.giftGone || []).includes(g.code)) continue; A.gifts.push({ code: g.code, amount: +g.amount, rest: +g.amount, buyer: g.buyer, for: g.for, date: g.date, exp: g.exp, mode: 'Carte bancaire', email: g.email, web: true });
      const C = A.cpt = A.cpt || {}; C.recettes = C.recettes || []; if (!C.recettes.some((x) => x.id === 'r' + g.code)) C.recettes.push({ id: 'r' + g.code, date: g.date, who: g.buyer || 'Bon cadeau', lib: 'Bon cadeau ' + g.code + ' (site)', mode: 'Carte bancaire', m: +g.amount }); nw++; }
    if (nw) { await save(true); try { window.__Krefresh && window.__Krefresh(); } catch (e) { /* */ } } } catch (e) { console.error(e); } };
  setTimeout(giftPoll, 4500); setInterval(giftPoll, 60000);
  window.__KPKpoll = packPoll; setTimeout(packPoll, 3500); setInterval(packPoll, 60000); addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') packPoll(); });
  window.__krBlockSync = () => krPost('block', { action: 'set', list: ((window.__KA && window.__KA.opts && window.__KA.opts.blocked) || []).map((x) => ({ uid: x.uid, email: x.email, phone: x.phone, rdv: x.rdv, msg: x.msg })) });
  setTimeout(() => { if (window.__KA && window.__KA.opts && window.__KA.opts.blocked) window.__krBlockSync().catch(() => {}); }, 7000);
  window.__KORDpoll = ordPoll;
  if (/[?&]stripe=(ok|retry)/.test(location.search)) setTimeout(() => { try { history.replaceState(null, '', location.pathname); document.querySelector('[data-t="encaisser"]')?.click(); } catch (e) { /* */ } }, 1500); setTimeout(ordPoll, 2500); setInterval(ordPoll, 60000); addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') ordPoll(); });
  try { KK.onSnapshot(KK.doc(KK.db, 'state', KRU.uid), (d) => { if (!d.exists() || (d.metadata && d.metadata.hasPendingWrites)) return; const at = +d.data().at || 0; if (at > myAt && d.data().json !== last) krStale(); }, () => {}); } catch (e) { /* */ }
  // Retour dans l'appli : on compare tout de suite avec le serveur (rechargement seulement si une version plus récente existe)
  let hidAt = 0; addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') hidAt = Date.now(); else if (hidAt && Date.now() - hidAt > 20000 && !stale) KK.getDoc(KK.doc(KK.db, 'state', KRU.uid)).then((d) => { if (d.exists() && (+d.data().at || 0) > myAt && d.data().json !== last) krStale(); }).catch(() => {}); }, true);
  window.__KSITE = SITE_EDIT; window.__KPACKS = PACKS_SOLD; window.__KMSGS = MSGS;
  setInterval(save, 4000);
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(true); });
  setTimeout(() => save(true), 1500);
  // Réservations faites sur le site
  KK.onSnapshot(KK.query(KK.collection(KK.db, 'bookings'), KK.where('owner', '==', KRU.uid)), (sn) => {
    let changed = false;
    sn.docs.forEach((d) => { const x = d.data(); let b = DEMO.db.bookings.find((y) => y.fb === d.id);
      // client bloqué : une réservation faite après le blocage est refusée et le créneau libéré
      if (!b && x.status === 'confirmed') { const bl = krBlk({ uid: x.client, email: x.email, phone: x.phone }); if (bl && bl.rdv && (+x.createdAt || 0) > bl.at) { KK.updateDoc(KK.doc(KK.db, 'bookings', d.id), { status: 'cancelled', cancelledBy: 'pro', cancelReason: 'Réservation en ligne indisponible', cancelledAt: Date.now() }).catch(() => {}); if (x.slot) KK.deleteDoc(KK.doc(KK.db, 'slots', x.slot)).catch(() => {}); return; } }
      if (!b && x.status === 'confirmed') { DEMO.db.bookings.push({ id: 'w' + d.id, fb: d.id, slot: x.slot, date: x.date, start: x.start, end: x.end, serviceId: x.serviceId, serviceName: x.serviceName, price: x.price,
        firstName: x.firstName, lastName: x.lastName, name: [x.firstName, x.lastName].filter(Boolean).join(' '), email: x.email, phone: x.phone, address: x.address, zip: x.zip, city: x.city, note: x.note, optIn: x.optIn, depositDue: x.depositDue || 0, depositPaid: !!x.depositPaid, clientUid: x.client || '', avatar: x.avatar || '', ...(x.groupOf ? { groupOf: x.groupOf } : {}), ...(x.aboId ? { aboId: x.aboId } : {}), ...(() => { if (x.quote && !x.packId) { try { const q = (window.__KA && window.__KA.opts && window.__KA.opts.quotes || []).find((k) => k.id === x.quote); if (q && !q.done && window.__KRpackFromQuote) window.__KRpackFromQuote(q); const ps = PACKS_SOLD.find((y) => y.quote === x.quote && y.used < y.n && ((SEANCES.find((k) => k.id === y.packId) || {}).svcs || []).includes(x.serviceId)); if (ps) { ps.used++; return { packId: ps.id }; } } catch (e) { /* */ } return { quote: x.quote }; } const ps = x.packId && PACKS_SOLD.find((y) => y.id === x.packId && y.used < y.n && (!y.email || !x.email || String(y.email).toLowerCase() === String(x.email).toLowerCase())); if (!ps) return x.packId ? { packWait: x.packId } : {}; ps.used++; return { packId: ps.id }; })(),
        status: 'confirmed', source: 'en ligne', createdAt: x.createdAt || Date.now(), accepted: { at: x.createdAt || Date.now() } }); synced[d.id] = ['confirmed', x.date, x.start, x.end].join('|'); changed = true; }
      else if (b && x.status === 'cancelled' && b.status !== 'cancelled') { b.status = 'cancelled'; b.cancelledBy = x.cancelledBy || 'client'; if (x.cancelledAt) b.hoursBefore = Math.round((new Date(b.date + 'T00:00:00').getTime() + b.start * 60000 - x.cancelledAt) / 360000) / 10; synced[d.id] = ['cancelled', b.date, b.start, b.end].join('|'); changed = true; } });
    if (changed) { try { window.__Krefresh && window.__Krefresh(); } catch (e) { /* */ } save(); }
  }, (e) => console.error(e));
}
// Espace pro : adresse publique du site et déconnexion, bien visibles
if (KRM === 'pro' && KK) {
  const addBar = () => { const kb = document.querySelector('#admin .kband'); if (!kb || kb.querySelector('.krlink')) return;
    const url = location.origin + '/' + KRU.slug, sp = document.createElement('span'); sp.className = 'krlink'; sp.style.cssText = 'margin-left:auto;display:flex;gap:10px;align-items:center;flex-wrap:wrap';
    sp.innerHTML = `<a href="${url}" target="_blank" rel="noopener" style="color:#fff;text-decoration:underline">Mon site : ${esc(url.replace(/^https?:\/\//, ''))}</a><button type="button" id="krCopy" style="background:rgba(255,255,255,.2);border:0;border-radius:999px;color:#fff;padding:3px 9px;cursor:pointer;font:inherit">Copier</button><button type="button" id="krOut" style="background:rgba(255,255,255,.2);border:0;border-radius:999px;color:#fff;padding:3px 9px;cursor:pointer;font:inherit">Déconnexion</button>`;
    kb.style.flexWrap = 'wrap'; kb.appendChild(sp);
    sp.querySelector('#krCopy').onclick = () => navigator.clipboard?.writeText(url).then(() => { sp.querySelector('#krCopy').textContent = 'Copié ✓'; });
    sp.querySelector('#krOut').onclick = async () => { try { await (window.__Ksave ? window.__Ksave() : null); } catch (e) { /* */ } await KK.signOut(KK.auth); location.href = '/pro'; }; };
  addEventListener('load', () => setTimeout(addBar, 500)); setTimeout(addBar, 1500);
}
// Messagerie avec l'équipe Kroma (console) et annonces de Kroma dans l'espace pro
if (KRM === 'pro' && KK) {
  const sref = KK.doc(KK.db, 'support', KRU.uid); let supSeen = null;
  KK.onSnapshot(sref, (d) => { const S = window.__KRSUP; if (!S || !d.exists()) return; const x = d.data();
    S.msgs.splice(1, S.msgs.length - 1, ...(x.msgs || []).map((m) => ({ from: m.from === 'kroma' ? 'kroma' : 'me', at: m.at, txt: m.txt })));
    if (typeof x.seenPro === 'number') { supSeen = x.seenPro; S.seen = Math.max(1, x.seenPro); }
    try { const v = document.querySelector('#sup-th'); if (v && window.__KRsupRefresh) window.__KRsupRefresh(); } catch (e) { /* */ } }, () => {});
  const supDoc = (S, extra) => ({ owner: KRU.uid, slug: KRU.slug, nom: KRU.nom || (SITE_EDIT && SITE_EDIT.heroTitle) || '', email: KRU.email || '', msgs: S.msgs.slice(1).map((m) => ({ from: m.from === 'kroma' ? 'kroma' : 'pro', at: m.at, txt: m.txt })), at: Date.now(), ...extra });
  window.__KRsupSend = async (S) => { try { await KK.setDoc(sref, supDoc(S, { unreadAdmin: true, seenPro: S.seen }), { merge: true }); krPost('push', { action: 'sup' }).catch(() => {}); } catch (e) { console.error('Kroma : message non envoyé', e); try { toast('Message non envoyé : vérifiez votre connexion', 'err'); } catch (x) { /* */ } } };
  window.__KRsupOpen = (S) => { if (supSeen !== S.seen && S.msgs.length > 1) { supSeen = S.seen; KK.setDoc(sref, { owner: KRU.uid, seenPro: S.seen }, { merge: true }).catch(() => {}); } };
  // Annonces publiées depuis la console
  const showAnn = (list) => { const t = parisNow().date, act = (list || []).filter((a) => (!a.fin || a.fin >= t) && (!a.ou || a.ou === 'pro' || a.ou === 'tous')), id = 'krAnn'; let el = document.getElementById(id);
    if (!act.length) { if (el) el.remove(); return; } const host = document.querySelector('#admin'); if (!host) return;
    if (!el) { el = document.createElement('div'); el.id = id; el.style.cssText = 'padding:8px 14px;font-size:.88rem;display:grid;gap:4px;background:color-mix(in srgb,var(--plum) 10%,var(--surface));border-bottom:1px solid var(--line)'; const kb = host.querySelector('.kband'); kb ? kb.after(el) : host.prepend(el); }
    const C = { info: '#2b7bbf', nouveaute: '#7c3aed', maintenance: '#b7791f', panne: '#b42318' };
    el.innerHTML = act.map((a) => `<div><b style="color:${C[a.type] || 'inherit'}">${esc(a.t || '')}</b> · ${esc(a.m || '')}</div>`).join(''); };
  let ANN = [];
  KK.onSnapshot(KK.doc(KK.db, 'config', 'annonces'), (d) => { try { ANN = d.exists() ? JSON.parse(d.data().list || '[]') : []; } catch (e) { ANN = []; } showAnn(ANN); }, () => {});
  setInterval(() => { if (ANN.length && !document.getElementById('krAnn')) showAnn(ANN); }, 2000);
}
// Messages clientes ↔ pro (fils « cl: ») et forfaits visibles dans l'espace client Kroma
if (KRM === 'pro' && KK) {
  const TH = {}, sentIds = new Set(); let packLast = '';
  const msgUniq = (L) => { const k = new Set(); return (L || []).filter((m) => { const i = m.who + '|' + m.at + '|' + m.txt; if (k.has(i)) return false; k.add(i); return true; }); };
  try { if (window.__KA) window.__KA.msgSeed = true; } catch (e) { /* */ } setTimeout(() => { try { if (window.__KA) window.__KA.msgSeed = true; const i = MSGS.findIndex((m) => m.id === 'mseed'); if (i > -1) MSGS.splice(i, 1); } catch (e) { /* */ } }, 0);
  KK.onSnapshot(KK.query(KK.collection(KK.db, 'cmsg'), KK.where('owner', '==', KRU.uid)), (sn) => { let ch = false;
    sn.docs.forEach((d) => { const x = d.data(); TH[x.thread] = d.id;
      // copies d'un même message (anciennes versions de Kroma) : retirées du fil
      const uq = msgUniq(x.msgs); if (uq.length < (x.msgs || []).length) KK.updateDoc(KK.doc(KK.db, 'cmsg', d.id), { msgs: uq }).catch(() => {}); x.msgs = uq;
      MSGS.forEach((y) => { if (y.who === 'pro' && y.thread === x.thread && uq.some((m) => m.who === 'pro' && m.at === y.at && m.txt === y.txt)) sentIds.add(y.id); }); // déjà envoyé : ne jamais renvoyer
      (x.msgs || []).forEach((m) => { const id = 'k' + d.id + '_' + m.at; if (MSGS.some((y) => y.id === id || (y.who === m.who && y.at === m.at && y.thread === x.thread))) return;
        if (m.who === 'client') { const bl = krBlk({ uid: x.client, email: x.clientEmail, phone: x.clientPhone }); if (bl && bl.msg && m.at > bl.at) return; } // client bloqué : message ignoré
        MSGS.push({ id, thread: x.thread, who: m.who, name: m.name || (m.who === 'client' ? x.clientName : ''), txt: m.txt, at: m.at, read: m.who === 'pro', ...(m.who === 'client' ? { cu: x.client || '', ce: x.clientEmail || '', cp: x.clientPhone || '' } : {}) }); sentIds.add(id); ch = true; }); });
    if (ch) { try { window.__Krefresh && window.__Krefresh(); } catch (e) { /* */ } } }, () => {});
  setInterval(async () => {
    for (const m of MSGS) { if (m.who !== 'pro' || !String(m.thread).startsWith('cl:') || sentIds.has(m.id)) continue; const id = TH[m.thread]; if (!id) continue; sentIds.add(m.id);
      try { const d = await KK.getDoc(KK.doc(KK.db, 'cmsg', id)); const x = d.data() || {}; if ((x.msgs || []).some((y) => y.who === 'pro' && y.at === m.at && y.txt === m.txt)) continue; await KK.updateDoc(KK.doc(KK.db, 'cmsg', id), { msgs: [...msgUniq(x.msgs), { who: 'pro', name: m.name || '', txt: m.txt, at: m.at }], unreadClient: true, unreadPro: false, at: Date.now() }); } catch (e) { sentIds.delete(m.id); } }
    // forfaits vendus avec un e-mail : visibles par la cliente dans son espace
    try { const L = PACKS_SOLD.filter((p) => p.email).map((p) => ({ id: p.id, email: String(p.email).toLowerCase().trim(), name: p.name || '', label: p.label || (SEANCES.find((s) => s.id === p.packId) || {}).name || 'Forfait', svcs: (SEANCES.find((s) => s.id === p.packId) || {}).svcs || p.svcs || [], quote: p.quote || '', n: +p.n || 0, used: +p.used || 0, exp: p.exp || '', date: p.date || '' }));
      const j = JSON.stringify(L); if (j !== packLast) { for (const p of L) await KK.setDoc(KK.doc(KK.db, 'packs', KRU.uid + '_' + p.id), { ...p, owner: KRU.uid, site: KRU.slug, siteName: KRU.nom || '', at: +(String(p.id).match(/^ps(1\d{12})/) || [])[1] || Date.parse(p.date || '') || 1 }, { merge: true }); packLast = j; } } catch (e) { /* */ }
  }, 5000);
}
// Site public : on arrive sur l'accueil (sauf lien direct vers une page)
if (KRM === 'site') {
  addEventListener('load', () => setTimeout(() => { const h = (location.hash || '').slice(1); if (h && /^[a-z0-9-]{2,30}$/.test(h) && !h.startsWith('reserver') && !new URLSearchParams(location.search).get('forfait') && !new URLSearchParams(location.search).get('devis')) { const l = document.querySelector(`#nav a[href="#${h}"], #nav a[data-page="${h}"]`); if (l) { l.click(); return; } } if (location.hash && location.hash.length > 1) return; const a = document.querySelector('#nav a[data-page="accueil"]') || document.querySelector('a.brand[data-page="accueil"]'); if (a) a.click(); }, 60));
}

// Réglage « Pressothérapie » (spécifique à certains instituts) masqué si aucune prestation ne l'utilise
if (KRM === 'pro') setInterval(() => { try { const pe = document.getElementById('p-edit'); if (pe && !SERVICES.some((x) => x.presso)) { const c = pe.closest('.card') || pe.parentElement; if (c && c.style.display !== 'none') c.style.display = 'none'; } } catch (e) { /* */ } }, 700);
// Rappels SMS par le raccourci iPhone : la liste du jour est préparée ici, lue par /api/sms-rappels avec la clé personnelle
if (KRM === 'pro' && KK) {
  const qref = KK.doc(KK.db, 'smsq', KRU.uid); let qLast = '';
  setInterval(async () => { try { if (!window.__KRrem || !window.__KA) return; const items = window.__KRrem(), key = window.__KA.scKey || ''; const j = JSON.stringify([key, items]);
    if (j !== qLast) { await KK.setDoc(qref, { owner: KRU.uid, site: KRU.slug, key, items, at: Date.now() }, { merge: true }); qLast = j; } } catch (e) { /* */ } }, 6000);
  KK.onSnapshot(qref, (d) => { try { const acks = (d.exists() && d.data().acks) || []; if (acks.length && window.__KRremDone && window.__KRremDone(acks)) { window.__Ksave && window.__Ksave(); window.__Krefresh && window.__Krefresh(); } } catch (e) { /* */ } }, () => {});
}
// Pendant une reprise (ex. Isabelle avant la bascule) : la réservation renvoie vers son site actuel
if (KRM === 'site' && window.__KRREDIR && /^https:\/\//.test(window.__KRREDIR)) {
  document.addEventListener('click', (e) => { const a = e.target.closest('a[href="#reserver"],a[href="#rdv"],[data-page="rdv"],[data-page="moi"]'); if (!a) return; e.preventDefault(); e.stopPropagation(); location.href = window.__KRREDIR; }, true);
}

// Annonces de Kroma destinées aux clientes : bandeau en haut du site du pro
if (KRM === 'site' && KK) {
  KK.getDoc(KK.doc(KK.db, 'config', 'annonces')).then((d) => { let L = []; try { L = d.exists() ? JSON.parse(d.data().list || '[]') : []; } catch (e) { L = []; }
    const t = parisNow().date, act = L.filter((a) => (!a.fin || a.fin >= t) && (a.ou === 'client' || a.ou === 'tous')); if (!act.length) return;
    const el = document.createElement('div'); el.id = 'krAnnC'; el.setAttribute('role', 'status');
    el.style.cssText = 'padding:8px 14px;font-size:.88rem;text-align:center;background:color-mix(in srgb,var(--plum) 12%,var(--surface));color:var(--ink);border-bottom:1px solid var(--line)';
    el.innerHTML = act.map((a) => `<div><b>${esc(a.t || '')}</b> · ${esc(a.m || '')}</div>`).join('');
    const host = document.querySelector('#site') || document.querySelector('#phone') || document.body; host.prepend(el); }).catch(() => {});
}
// Appli installée sur l'écran d'accueil : plus de bandeaux, ça ressemble à une vraie appli
(() => { const sa = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  const st = document.createElement('style');
  st.textContent = '#mD{display:none!important}' + (sa ? '.kband,.demo-switch{display:none!important}' : '');
  document.head.appendChild(st);
  if (sa) document.documentElement.classList.add('kr-app'); })();
// Espace pro : « Mon site client » ouvre le vrai site (avec vraies réservations et vrais comptes), jamais un aperçu de démonstration
if (KRM === 'pro') {
  const siteHref = '/' + encodeURIComponent(KRU.slug || '');
  setTimeout(() => { const mc = document.getElementById('mC');
    // (un clic du pro ouvre son site ; les clics automatiques du programme, après « Enregistrer », n'ouvrent rien)
    if (mc) mc.onclick = (e) => { e.preventDefault(); if (e.isTrusted) window.open(siteHref, '_blank', 'noopener'); };
    try { if (document.getElementById('phone')?.classList.contains('mode-client')) document.getElementById('mA')?.click(); } catch (e) { /* */ } }, 0);
}
// IA Kroma (Gemini intégré) : appel du serveur avec la connexion du pro
if (KRM === 'pro' && KK) {
  window.__krIA = async (kind, data) => {
    const u = KK.auth.currentUser; if (!u) throw new Error('Reconnectez-vous pour utiliser l’IA.');
    const r = await fetch('/api/ia-pro', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + await u.getIdToken() }, body: JSON.stringify({ kind, ...data }) });
    let j = {}; try { j = await r.json(); } catch (e) { /* */ }
    if (!r.ok) throw new Error(j.error || 'L’IA n’a pas répondu, réessayez.');
    return j;
  };
}
// Assistant IA : la clé API du pro reste côté serveur (/api/ai)
if (KRM === 'pro' && KK) {
  window.__krAIcall = async (action, body) => {
    const u = KK.auth.currentUser; if (!u) throw new Error('Reconnectez-vous pour utiliser votre IA.');
    const r = await fetch('/api/ai', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + await u.getIdToken() }, body: JSON.stringify({ action, ...(body || {}) }) });
    let j = {}; try { j = await r.json(); } catch (e) { /* */ }
    if (!r.ok) { const e = new Error(j.error || 'Votre IA n’a pas répondu, réessayez.'); e.code = j.code; throw e; }
    return j;
  };
}
// Liste d'attente : le pro voit les inscriptions de ses client(e)s et leur propose un créneau
if (KRM === 'pro' && KK) {
  window.__KWAIT = [];
  KK.onSnapshot(KK.query(KK.collection(KK.db, 'waitlist'), KK.where('owner', '==', KRU.uid)), (sn) => {
    window.__KWAIT = sn.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.at || 0) - (b.at || 0));
    try { window.__KRwaitChanged && window.__KRwaitChanged(); } catch (e) { /* */ } }, (e) => console.error(e));
  window.__KRwait = {
    offer: async (id, o) => { await KK.updateDoc(KK.doc(KK.db, 'waitlist', id), { status: 'offered', offer: o, offerAt: Date.now() }); krWaitMail(id); },
    remove: async (id) => { await KK.deleteDoc(KK.doc(KK.db, 'waitlist', id)); },
  };
}
const krWaitMail = async (id) => { try { const u = KK.auth.currentUser; const t = await u.getIdToken(); await fetch('/api/mail', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ type: 'wait', wait: id }) }); } catch (e) { /* */ } };
// Prestations à domicile : adresses géolocalisées pour les temps de route
if (KRM === 'pro') setTimeout(async () => { try { const t = parisNow().date, L = DEMO.db.bookings.filter((b) => b.home && b.address && b.date >= t && b.date <= addDays(t, 14) && isActive(b));
  if (!L.length) return; await geoFetch(HOME.base); for (const b of L) await geoFetch([b.address, b.zip, b.city].filter(Boolean).join(', ')); window.__Krefresh && window.__Krefresh(); } catch (e) { /* */ } }, 2500);
// Bon cadeau envoyé par e-mail, aux couleurs Kroma
if (KRM === 'pro' && KK) window.__krQuoteMail = async (id) => { const u = KK.auth.currentUser; const r = await fetch('/api/mail', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + await u.getIdToken() }, body: JSON.stringify({ type: 'quote', quote: id }) }); return r.ok; };
if (KRM === 'pro' && KK) window.__krGiftMail = async (g) => { const u = KK.auth.currentUser; const r = await fetch('/api/mail', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + await u.getIdToken() }, body: JSON.stringify({ type: 'gift', gift: { code: g.code, amount: g.amount, exp: g.exp, for: g.for || '', buyer: g.buyer || '', to: g.email, site: KRU.slug, nom: KRU.nom || (SITE_EDIT && SITE_EDIT.heroTitle) || '' } }) }); if (!r.ok) throw new Error('mail'); };
// Parrainage : les filleul(e)s inscrits avec mon code (enregistré à l'inscription)
// Code, filleul(e)s et mois gagnés viennent du serveur (/api/parrain). À la première ouverture après l'inscription, le parrain indiqué est enregistré.
if (KRM === 'pro' && KK) {
  window.__krParrain = async () => { const A = window.__KA, r = await krPost('parrain', { action: 'moi', souhait: (A && A.ref && A.ref.code) || '' }); if (r && r.code) { window.__KRparr = r; if (A) A.ref = { code: r.code, list: r.list || [] }; return r; } throw new Error('code'); };
  setTimeout(async () => { try { let p = null; try { p = JSON.parse(localStorage.getItem('krParrainDe') || 'null'); } catch (e) { /* */ }
    if (p && p.u === KRU.uid && p.c) { const r = await krPost('parrain', { action: 'lier', code: p.c }); if (r && 'ok' in r) { localStorage.removeItem('krParrainDe'); localStorage.removeItem('krParrain'); } } } catch (e) { /* nouvel essai à la prochaine ouverture */ } }, 4000);
}
// Parrainage sur chaque site de pro : un encart sur la page d'accueil, une simple ligne sur les autres pages. Le lien garde le pro comme parrain.
if (KRM === 'site' && KRU.slug) { const h = (x) => String(x || '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'), url = '/?parrain=' + encodeURIComponent(KRU.slug);
  const st = document.createElement('style'); st.textContent = '.kr-ment{margin-top:18px;padding-top:12px;border-top:1px solid color-mix(in srgb,currentColor 18%,transparent);font-size:.85rem;text-align:center;line-height:1.6}footer.site .kr-ment a{display:inline-block;padding:4px 2px;color:inherit;text-decoration:underline}.kr-pub{margin-top:24px}.kr-pub>div{display:flex;flex-wrap:wrap;gap:14px 24px;align-items:center;justify-content:space-between;background:linear-gradient(115deg,#1e1b4b,#4338ca 60%,#9333ea);color:#fff;border-radius:18px;padding:18px 20px}.kr-pub p{margin:0;flex:1 1 250px;line-height:1.45;font-size:.95rem;color:#fff}.kr-pub b{display:block;font-size:1.15rem;line-height:1.25;margin-bottom:3px;color:#fff}footer.site .kr-pub a{background:#fff;color:#312e81;font-weight:700;font-size:1rem;text-decoration:none;border-radius:12px;padding:12px 18px;min-height:46px;display:inline-flex;align-items:center}'; document.head.appendChild(st);
  const ment = () => { const pg = document.querySelector('#nav a[aria-current="page"]'), home = !!pg && pg.dataset.page === 'accueil';
    document.querySelectorAll('footer.site').forEach((f) => { if (f.closest('#admin')) return; let a = f.querySelector('.kr-pub'), l = f.querySelector('.kr-ment');
      if (!l) { a = document.createElement('div'); a.className = 'wrap kr-pub'; a.innerHTML = `<div><p><b>Vous êtes indépendant(e) ?</b>Votre site, vos rendez-vous et votre compta au même endroit avec Kroma. ${KRU.nom ? 'De la part de ' + h(KRU.nom) + ', un' : 'Un'} mois offert dès votre premier paiement.</p><a href="${url}" target="_blank" rel="noopener">Découvrir Kroma</a></div>`;
        l = document.createElement('div'); l.className = 'wrap kr-ment'; l.innerHTML = `Site et rendez-vous en ligne avec <b>Kroma</b>. <a href="${url}" target="_blank" rel="noopener">Vous êtes indépendant(e) ? Un mois offert</a>`; f.append(a, l); }
      if (a.hidden !== !home) a.hidden = !home; if (l.hidden !== home) l.hidden = home; }); };
  const go = () => { ment(); const n = document.querySelector('#nav'); if (n) new MutationObserver(ment).observe(n, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-current'] }); }; go(); addEventListener('load', ment); }
// Devis en ligne : publiés pour être lus et acceptés par la client(e) (lien secret)
if (KRM === 'pro' && KK) {
  window.__KRquote = { publish: (q) => KK.setDoc(KK.doc(KK.db, 'quotes', q.id), { owner: KRU.uid, site: KRU.slug, siteName: KRU.nom || (SITE_EDIT && SITE_EDIT.heroTitle) || '', client: q.client, email: String(q.email || '').trim().toLowerCase(), title: q.title, svcName: q.svcName, unit: q.unit, n: q.n, sess: !!(q.svcs && q.svcs.length) || !!(q.lines && q.lines.some((l) => l.kind === 'svc' || l.kind === 'custom')), ...(q.psIds && q.psIds.length ? { psIds: q.psIds, psId: q.psIds[0] } : q.psId ? { psId: q.psId, psIds: [q.psId] } : {}), svcId: (q.svcs || [])[0] || '', lines: (q.lines || []).map((l) => ({ kind: l.kind, id: l.id || '', name: l.name, unit: Math.round(l.unit * (q.tvaF || 1) * 100) / 100, n: l.n, dur: l.dur || 0 })), detail: (q.detail || []).map((l) => ({ name: l.name, n: l.n, unit: Math.round(l.unit * (q.tvaF || 1) * 100) / 100 })), dur: q.dur || 0, ht: q.ht || 0, tva: (q.tvaF || 1) > 1 && q.ht ? Math.round((q.total - q.ht) * 100) / 100 : 0, tva0: !!q.tva0, ttc: (q.tvaF || 1) > 1, disc: q.disc, total: q.total, inst: q.inst, msg: q.msg || '', status: q.status === 'accepted' ? 'accepted' : 'sent', at: q.at, pay: (window.__KA && window.__KA.opts && window.__KA.opts.stripeLink) || '', wero: (window.__KA && window.__KA.opts && window.__KA.opts.weroQr) || '', weroTel: (window.__KA && window.__KA.opts && window.__KA.opts.weroTel) || '', iban: (window.__KA && window.__KA.opts && window.__KA.opts.iban) || '', ibanName: (window.__KA && window.__KA.opts && window.__KA.opts.ibanName) || '', stripeOn: !!(window.__KA && window.__KA.opts && window.__KA.opts.stripeOn), ...((q.paid || 0) > 0 ? { payState: 'ok', paidPro: Math.max(0, Math.round(((q.paid || 0) - (q.stripeRec || 0)) * 100) / 100) } : {}) }, { merge: true }),
    remove: (id) => KK.deleteDoc(KK.doc(KK.db, 'quotes', id)) };
  KK.onSnapshot(KK.query(KK.collection(KK.db, 'quotes'), KK.where('owner', '==', KRU.uid)), (sn) => { sn.docs.forEach((d) => { const x = d.data(); if ((+x.stripePaid || 0) > 0) try { window.__KRquoteStripe && window.__KRquoteStripe(d.id, +x.stripePaid); } catch (e) { /* */ } if (x.payState === 'pending' || x.payState === 'card') try { window.__KRquotePay && window.__KRquotePay(d.id, x.payState, x.payMethod); } catch (e) { /* */ } if (x.status === 'refused') try { window.__KRquoteRefused && window.__KRquoteRefused(d.id, x.refusedAt); } catch (e) { /* */ } if (x.status === 'accepted') try { window.__KRquoteAccepted && window.__KRquoteAccepted(d.id, x.signed, x.acceptedAt, x); } catch (e) { /* */ } }); }, () => {});
}
// Documents partagés avec la client(e) (comptes rendus hors mode santé)
if (KRM === 'pro' && KK) window.__KRdoc = async (client, title, text, old) => { if (old) { try { await KK.deleteDoc(KK.doc(KK.db, 'docs', old)); } catch (e) { /* */ } }
  const r = await KK.addDoc(KK.collection(KK.db, 'docs'), { owner: KRU.uid, client, site: KRU.slug, siteName: KRU.nom || (SITE_EDIT && SITE_EDIT.heroTitle) || '', title: String(title).slice(0, 120), text: String(text).slice(0, 19000), at: Date.now() }); return r.id; };
// Cartes de fidélité : un tampon par prestation réalisée, pour chaque client(e) ayant un compte Kroma
if (KRM === 'pro' && KK) {
  let cardLast = '';
  setInterval(async () => { try { const A = window.__KA; const F = A && A.opts && A.opts.fid; if (!F || !F.on) return; const t = parisNow().date, by = {};
    for (const b of DEMO.db.bookings) { if (!b.fb || !b.clientUid || b.status !== 'confirmed' || b.noshow || b.date > t || b.groupOf) continue; const z = by[b.clientUid] = by[b.clientUid] || { n: 0, s: {} }; if (b.packId || b.packWait || b.aboId || b.quote) continue; z.n++; if (b.serviceId) (z.s[b.serviceId] = z.s[b.serviceId] || { name: (SERVICES.find((q) => q.id === b.serviceId) || {}).name || b.serviceName || '', c: 0 }).c++; }
    const j = JSON.stringify([F, by]); if (j === cardLast) return; cardLast = j;
    for (const [cl, v] of Object.entries(by)) await KK.setDoc(KK.doc(KK.db, 'cards', KRU.uid + '_' + cl), { owner: KRU.uid, client: cl, site: KRU.slug, siteName: KRU.nom || (SITE_EDIT && SITE_EDIT.heroTitle) || '', stamps: v.n, by: Object.values(v.s), goal: Math.max(2, +F.n || 10), reward: `La ${Math.max(2, +F.n || 10) + 1}e séance offerte, pour la même prestation`, at: Date.now() });
  } catch (e) { console.error(e); } }, 15000);
}
// Site : promotions (prix barrés), bandeau d'annonce, cœur « favori », inscription en liste d'attente
if (KRM === 'site') {
  const P = window.__KRP || {}, t = parisNow().date, promos = (P.promos || []).filter((x) => x && x.from <= t && x.to >= t);
  window.__KRpromos = promos;
  const fmt = (n) => `${(Math.round(n * 100) / 100).toLocaleString('fr-FR', { minimumFractionDigits: n % 1 ? 2 : 0 })} €`;
  for (const pr of promos) for (const sid of pr.svcs || []) { const sv = SERVICES.find((x) => x.id === sid); const n = sv && priceNum(sv.price); if (!n) continue;
    const nv = Math.round(n * (100 - pr.pct)) / 100; sv.oldPrice = sv.price; sv.price = fmt(nv); sv.promo = pr.title + ' −' + pr.pct + ' %';
    for (const sec of DEMO.tarifs.sections || []) for (const l of sec.lignes || []) if (normSearch(l.libelle) === normSearch(sv.name) && !l.old) { l.old = l.prix; l.prix = `${fmt(nv)} (au lieu de ${l.old})`; } }
  const addUI = () => { const cl = document.getElementById('client'); if (!cl || document.getElementById('kr-ban')) return;
    const msg = P.banner || (promos[0] ? `${promos[0].title} : −${promos[0].pct} % sur ${promos[0].svcs.map((x) => (SERVICES.find((y) => y.id === x) || {}).name).filter(Boolean).join(', ')} jusqu’au ${new Date(promos[0].to).toLocaleDateString('fr-FR')}` : '');
    if (msg) { const d = document.createElement('div'); d.id = 'kr-ban'; d.style.cssText = 'background:linear-gradient(90deg,#4f46e5,#a855f7,#ec4899);color:#fff;text-align:center;padding:10px 14px;font:700 15px/1.35 system-ui,sans-serif;text-shadow:0 1px 2px rgba(0,0,0,.35);letter-spacing:.01em'; d.textContent = msg; if (!document.getElementById('kr-ban-css')) { const st = document.createElement('style'); st.id = 'kr-ban-css'; st.textContent = 'nav.main{z-index:30}'; document.head.appendChild(st); } const hd = cl.querySelector('header.site'); if (hd) hd.appendChild(d); else cl.insertBefore(d, cl.firstChild); }
    const h = cl.querySelector('.hactions'); if (h && KK && !document.getElementById('kr-fav')) { const b = document.createElement('button'); b.id = 'kr-fav'; b.type = 'button'; b.className = 'ibtn'; b.title = 'Ajouter à mes favoris'; b.textContent = '♡'; b.style.fontSize = '1.2rem';
      const paint = (on) => { b.textContent = on ? '♥' : '♡'; b.style.color = on ? '#e11d48' : ''; b.setAttribute('aria-label', on ? 'Retirer de mes favoris' : 'Ajouter à mes favoris'); };
      const me = async () => { const u = KK.auth.currentUser; if (!u || u.isAnonymous) return null; const d = await KK.getDoc(KK.doc(KK.db, 'clients', u.uid)); return d.exists() ? d.data() : {}; };
      me().then((c) => paint(!!(c && (c.favs || []).includes(KRU.slug)))).catch(() => {});
      b.onclick = async () => { const u = KK.auth.currentUser; if (!u || u.isAnonymous) { alert('Connectez-vous à votre espace client Kroma (menu › Mon espace client) pour ajouter ce site à vos favoris.'); return; }
        try { const c = await me(), f = new Set(c.favs || []), on = !f.has(KRU.slug); on ? f.add(KRU.slug) : f.delete(KRU.slug); await KK.setDoc(KK.doc(KK.db, 'clients', u.uid), { favs: [...f] }, { merge: true }); paint(on); } catch (e) { alert('Impossible pour le moment, réessayez.'); } };
      h.insertBefore(b, h.firstChild); } };
  addUI(); document.addEventListener('DOMContentLoaded', addUI); setTimeout(addUI, 800);
  // Forfaits du client connecté (séances déjà réglées) : réservables sans acompte, seulement pour leur prestation
  if (KK) { const loadPacks = async (u) => { if (!u || u.isAnonymous || !u.email) return [];
      const q2 = await KK.getDocs(KK.query(KK.collection(KK.db, 'packs'), KK.where('email', '==', String(u.email).toLowerCase()))); const L = q2.docs.map((d) => d.data()).filter((p) => p.site === KRU.slug);
      // séances déjà réservées, même si le pro n'a pas encore ouvert son appli
      if (L.length) try { const bq = await KK.getDocs(KK.query(KK.collection(KK.db, 'bookings'), KK.where('client', '==', u.uid))); const B = bq.docs.map((d) => d.data()).filter((x) => x.status === 'confirmed' && x.packId); for (const p of L) p.used = Math.max(+p.used || 0, B.filter((x) => x.packId === p.id).length); } catch (e) { /* */ }
      for (const p of L) { if (!p.id || PACKS_SOLD.some((x) => x.id === p.id)) continue; const pid = 'kp_' + p.id;
        if (!SEANCES.some((x) => x.id === pid)) SEANCES.push({ id: pid, name: p.label || 'Forfait', svcs: (p.svcs && p.svcs.length) ? p.svcs : null, n: +p.n || 0, online: false, mine: true });
        PACKS_SOLD.push({ id: p.id, packId: pid, mine: true, name: p.name || '', phone: '', email: p.email, n: +p.n || 0, used: +p.used || 0, exp: p.exp || '9999-12-31', date: p.date || '' }); }
      return L; };
    window.__krPacksReady = new Promise((res) => KK.onAuthStateChanged(KK.auth, async (u) => { try { res(await loadPacks(u)); } catch (e) { res([]); } }));
    const fid = new URLSearchParams(location.search).get('forfait');
    if (fid) { const start = async () => { const u = KK.auth.currentUser; if (!u || u.isAnonymous) { try { authSheet(async () => { try { await loadPacks(KK.auth.currentUser); } catch (e) { /* */ } start(); }, 'in'); } catch (e) { location.href = '/compte#packs'; } return; }
        await window.__krPacksReady; const ids = fid.split(',').filter(Boolean), pks = PACKS_SOLD.filter((x) => ids.includes(x.id) && x.mine), pk = pks[0], sv = pk && SEANCES.find((x) => x.id === pk.packId);
        if (!pk) { try { psheet(`<h3>Forfait introuvable</h3><p>Ce forfait n’est pas rattaché à votre compte (${String(u.email)}). Connectez-vous avec l’adresse e-mail donnée à votre pro, ou contactez-le.</p><button class="btn" data-x>OK</button>`, (o) => { o.querySelector('[data-x]').onclick = () => o.remove(); }); } catch (e) { /* */ } return; }
        const open = pks.filter((x) => x.used < x.n), left = open.reduce((a, x) => a + (x.n - x.used), 0); if (!left) { location.href = '/compte#packs'; return; }
        const svcs = [...new Set(open.flatMap((x) => (SEANCES.find((k) => k.id === x.packId) || {}).svcs || []))];
        window.KR_PACKMODE = { psId: open[0].id, psIds: open.map((x) => x.id), svcs: svcs.length ? svcs : null, label: open.length > 1 ? 'Votre cure' : ((sv && sv.name) || 'Votre forfait'), left }; mountClient(); };
      setTimeout(() => window.__krPacksReady.then(start), 900); }
    // Devis accepté : réservation directe des séances du devis (même si le pro n'a pas encore ouvert son appli)
    const qid = new URLSearchParams(location.search).get('devis');
    if (qid && /^q[a-z0-9]{6,30}$/.test(qid)) { const startQ = async () => { const u = KK.auth.currentUser; if (!u || u.isAnonymous) { try { authSheet(() => startQ(), 'in'); } catch (e) { location.href = '/compte#devis'; } return; }
        const msg = (t) => { try { psheet(`<h3>Réservation impossible</h3><p>${t}</p><button class="btn" data-x>OK</button>`, (o) => { o.querySelector('[data-x]').onclick = () => o.remove(); }); } catch (e) { /* */ } };
        let q = null; try { const d = await KK.getDoc(KK.doc(KK.db, 'quotes', qid)); q = d.exists() ? d.data() : null; } catch (e) { q = null; }
        if (!q || q.site !== KRU.slug) return msg('Ce devis est introuvable.'); if (q.status !== 'accepted') return msg('Acceptez d’abord le devis pour réserver vos séances.');
        if (!['card', 'ok'].includes(q.payState)) return msg(q.payState === 'pending' ? `Votre paiement est en cours de vérification par ${String(q.siteName || 'votre pro')}. Vous pourrez réserver vos séances dès qu’il sera validé. Merci de votre patience !` : `Réglez d’abord votre devis pour réserver vos séances : <a href="/devis?id=${qid}">voir les moyens de paiement</a>.`);
        if (q.email && String(q.email).toLowerCase() !== String(u.email || '').toLowerCase()) return msg(`Ce devis est au nom d’une autre adresse e-mail. Connectez-vous avec ${q.email}.`);
        const G = {}; for (const l of (q.lines || [])) if (l.kind === 'svc' && l.id) G[l.id] = (G[l.id] || 0) + (+l.n || 0);
        if (!Object.keys(G).length) return msg('Ce devis ne contient pas de séances à réserver.');
        let mine = []; try { const b = await KK.getDocs(KK.query(KK.collection(KK.db, 'bookings'), KK.where('client', '==', u.uid))); mine = b.docs.map((d) => d.data()).filter((x) => x.quote === qid && x.status === 'confirmed'); } catch (e) { mine = []; }
        const ids = []; for (const [sid, n] of Object.entries(G)) { const id = `qv_${qid}_${sid}`, used = mine.filter((x) => x.serviceId === sid).length, sv = (SERVICES.find((x) => x.id === sid) || {});
          if (!SEANCES.some((x) => x.id === 'k' + id)) SEANCES.push({ id: 'k' + id, name: sv.name || 'Séance', svcs: [sid], n, online: false, mine: true });
          const ex = PACKS_SOLD.find((x) => x.id === id); if (ex) ex.used = used; else PACKS_SOLD.push({ id, packId: 'k' + id, mine: true, name: '', phone: '', email: u.email, n, used, exp: '9999-12-31' }); if (used < n) ids.push(id); }
        const left = ids.reduce((a, id) => { const x = PACKS_SOLD.find((y) => y.id === id); return a + (x.n - x.used); }, 0); if (!left) return msg('Toutes les séances de ce devis sont déjà réservées. Retrouvez-les dans votre espace client.');
        window.KR_PACKMODE = { psId: ids[0], psIds: ids, svcs: [...new Set(ids.map((id) => id.split('_').slice(2).join('_')))], label: q.title || 'Votre devis', left }; mountClient(); };
      setTimeout(() => (window.__krPacksReady || Promise.resolve()).then(startQ), 900); }
  }
  // Créneaux pris depuis la dernière ouverture de l'appli du pro : retirés tout de suite du calendrier
  if (KK) (async () => { try { const t0 = parisNow().date, q = await KK.getDocs(KK.query(KK.collection(KK.db, 'slots'), KK.where('site', '==', KRU.slug))); q.docs.forEach((d) => { const x = d.data(); if (x.date >= t0 && !DEMO.db.bookings.some((b) => b.date === x.date && b.start === x.start)) DEMO.db.bookings.push({ id: 'sl' + d.id, date: x.date, start: x.start, end: x.end, serviceId: '', serviceName: '', status: 'confirmed', busy: true }); }); } catch (e) { /* vérifié de toute façon au moment de réserver */ } })();
  // Wero et virement : coordonnées du pro + case « j'ai payé » (le pro vérifie, puis valide)
  const canW = () => !!(P.wero || P.weroTel || P.iban);
  window.__KRdecl = (od) => { const E = (s) => esc(String(s ?? '')), M = fmtEur(od.total); if (!canW()) return '';
    if (od.declared) return `<div class="msg ok" style="margin-top:12px">⏳ Merci ! Vous avez indiqué avoir payé ${M} par ${od.declared === 'wero' ? 'Wero' : 'virement'}. Votre pro vérifie, vous recevez un e-mail dès que c’est validé.</div>`;
    return `<div data-decl="${E(od.id)}">${P.wero || P.weroTel ? `<div class="card" style="margin-top:12px"><b>📱 Par Wero</b><p style="margin:4px 0 8px">Depuis l’appli de votre banque, envoyez <b>${M}</b>${P.weroTel ? ` au <b>${E(P.weroTel)}</b>` : ''}${P.wero ? (P.weroTel ? ', ou scannez ce QR code' : ' en scannant ce QR code') : ''}.</p>${/^data:image\//.test(P.wero || '') ? `<img src="${P.wero}" alt="QR code Wero" style="width:180px;max-width:100%;border-radius:12px;background:#fff;padding:8px;display:block;margin-bottom:8px">` : ''}<label class="check"><input type="checkbox" data-dm="wero"><span><b>J’ai bien envoyé ${M} par Wero</b></span></label></div>` : ''}
      ${P.iban ? `<div class="card" style="margin-top:12px"><b>🏦 Par virement</b><p style="margin:4px 0 8px">${M} à ${E(P.ibanName || '')}<br>IBAN <b style="word-break:break-all">${E(P.iban)}</b><br>Référence : <b>${E(String(od.id).slice(-6).toUpperCase())}</b></p><label class="check"><input type="checkbox" data-dm="virement"><span><b>J’ai bien fait le virement de ${M}</b></span></label></div>` : ''}
      <div data-de></div><button type="button" class="btn" data-dk disabled style="margin-top:12px;width:100%;opacity:.5">Confirmer mon paiement</button><p class="muted" style="margin:6px 0 0">Pas encore payé ? Vous pourrez le faire plus tard, depuis votre espace client, Compte › Commandes.</p></div>`; };
  document.addEventListener('change', (e) => { const c = e.target; if (!c.matches || !c.matches('[data-dm]')) return; const w = c.closest('[data-decl]'); w.querySelectorAll('[data-dm]').forEach((x) => { if (x !== c) x.checked = false; }); const b = w.querySelector('[data-dk]'); b.disabled = !c.checked; b.style.opacity = c.checked ? '' : '.5'; });
  document.addEventListener('click', async (e) => { const b = e.target.closest && e.target.closest('[data-dk]'); if (!b) return; const w = b.closest('[data-decl]'), c = w.querySelector('[data-dm]:checked'); if (!c) return; b.disabled = true; b.textContent = 'Envoi…';
    const r = await window.__krOrder({ action: 'declare', id: w.dataset.decl, method: c.dataset.dm }).catch(() => ({})); if (r && r.ok) { w.innerHTML = `<div class="msg ok" style="margin-top:12px">✅ C’est noté ! Votre pro vérifie la réception de votre ${c.dataset.dm === 'wero' ? 'Wero' : 'virement'}. Vous recevez un e-mail dès que c’est validé.</div>`; return; }
    b.disabled = false; b.textContent = 'Confirmer mon paiement'; w.querySelector('[data-de]').innerHTML = `<div class="msg err">${esc((r && r.error) || 'Connexion impossible, réessayez.')}</div>`; });
  // cure ou séance réglée par Wero / virement
  window.__KRpackW = async (o, sel, eb) => { const a = (typeof CLIENT_ME !== 'undefined' && CLIENT_ME && CLIENT_ME.acc) || {}, r = await window.__krOrder({ action: 'createPack', slug: KRU.slug, ...sel, name: [a.first, a.last].filter(Boolean).join(' '), phone: a.phone || '' }).catch(() => ({}));
    if (!r || !r.order) { eb.innerHTML = `<div class="msg err">${esc((r && r.error) || 'Connexion impossible, réessayez.')}</div>`; return; } const od = r.order, bx = o.querySelector('.isheet-box') || o;
    bx.innerHTML = `<h3>${esc(od.pack.label)}</h3><p><b>${fmtEur(od.total)}</b> · ${od.pack.n} séance${od.pack.n > 1 ? 's' : ''}. Elles se débloquent dès que votre pro a validé le paiement.</p>${window.__KRdecl(od)}<button type="button" class="btn ghost" data-x style="width:100%;margin-top:8px">Fermer</button>`; bx.querySelector('[data-x]').onclick = () => o.remove(); };
  // Achat d'une cure (plusieurs séances) : paiement en une fois, par carte, Wero ou virement
  window.__KRbuyPack = (id) => { const p = SEANCES.find((x) => x.id === id); if (!p) return; const E = (s) => esc(String(s ?? ''));
    if (!P.stripeOn && !canW()) return psheet(`<h3>${E(p.name)}</h3><p>${+p.n} séances · <b>${fmtEur(p.price)}</b></p><p class="muted">Le paiement en ligne n’est pas encore ouvert. Demandez cette cure lors de votre prochain rendez-vous.</p><button class="btn" data-x>OK</button>`, (o) => { o.querySelector('[data-x]').onclick = () => o.remove(); });
    const go = () => psheet(`<h3>${E(p.name)}</h3><p>${+p.n} séances · <b>${fmtEur(p.price)}</b> · valable ${+p.months || 12} mois</p><p class="muted">Vous payez en une fois. Une fois le paiement confirmé, vous choisissez vos dates : placez-en quelques-unes maintenant et les autres plus tard, depuis votre espace client.</p><div id="pk-err"></div>${P.stripeOn ? `<button class="btn" data-pay style="width:100%">Payer ${fmtEur(p.price)} par carte</button>` : ''}${canW() ? `<button class="btn${P.stripeOn ? ' ghost' : ''}" data-pw style="width:100%;margin-top:8px">Payer par ${[(P.wero || P.weroTel) && 'Wero', P.iban && 'virement'].filter(Boolean).join(' ou ')}</button>` : ''}<button class="btn ghost" data-x style="width:100%;margin-top:8px">Annuler</button>`, (o) => { o.querySelector('[data-x]').onclick = () => o.remove();
      o.querySelector('[data-pw]')?.addEventListener('click', (e) => { e.currentTarget.disabled = true; window.__KRpackW(o, { pack: p.id }, o.querySelector('#pk-err')).finally(() => { const z = o.querySelector('[data-pw]'); if (z) z.disabled = false; }); });
      if (o.querySelector('[data-pay]')) o.querySelector('[data-pay]').onclick = async (e) => { const b = e.currentTarget, l = b.textContent; b.disabled = true; b.textContent = 'Ouverture du paiement sécurisé…'; const a = (typeof CLIENT_ME !== 'undefined' && CLIENT_ME && CLIENT_ME.acc) || {};
        const j = await window.__krStripe({ action: 'checkout', kind: 'pack', slug: KRU.slug, pack: p.id, name: [a.first, a.last].filter(Boolean).join(' '), phone: a.phone || '' }).catch(() => ({})); if (j.url) { location.href = j.url; return; }
        b.disabled = false; b.textContent = l; o.querySelector('#pk-err').innerHTML = `<div class="msg err">${E(j.error || 'Paiement indisponible, réessayez.')}</div>`; }; });
    const u = KK && KK.auth.currentUser; if (!u || u.isAnonymous) { try { authSheet(() => go(), 'in'); } catch (e) { location.href = '/compte'; } } else go(); };
  // Séance de plus, à l'unité : au prix de la prestation, par carte tout de suite ou sur place
  window.__KRextra = (sid, intro) => { const sv = SERVICES.find((x) => x.id === sid), E = (s) => esc(String(s ?? '')); if (!sv) return; const fix = /^\s*\d+(?:[.,]\d{1,2})?\s*€\s*$/.test(String(sv.price || ''));
    psheet(`<h3>Une séance de plus ?</h3>${intro ? `<p>${E(intro)}</p>` : ''}<p><b>${E(sv.name)}</b>${sv.price ? ` · ${E(sv.price)} la séance` : ''}</p><div id="kx-e"></div>${P.stripeOn && fix ? `<button class="btn" data-pay style="width:100%">Payer ${E(sv.price)} par carte et réserver</button>` : ''}${canW() && fix ? `<button class="btn ghost" data-pw style="width:100%;margin-top:8px">Payer par ${[(P.wero || P.weroTel) && 'Wero', P.iban && 'virement'].filter(Boolean).join(' ou ')}</button>` : ''}<button class="btn ghost" data-sp style="width:100%;margin-top:8px">Réserver et régler sur place</button><button class="btn ghost" data-x style="width:100%;margin-top:8px">Plus tard</button>`, (o) => {
      o.querySelector('[data-pw]')?.addEventListener('click', () => { const go = () => window.__KRpackW(o, { svc: sid }, o.querySelector('#kx-e')); const u = KK && KK.auth.currentUser; if (!u || u.isAnonymous) authSheet(() => go(), 'in'); else go(); });
      o.querySelector('[data-x]').onclick = () => o.remove(); o.querySelector('[data-sp]').onclick = () => { location.href = location.pathname + '?s=' + encodeURIComponent(sid) + '#reserver'; };
      o.querySelector('[data-pay]')?.addEventListener('click', (e) => { const b = e.currentTarget, l = b.textContent; const go = async () => { b.disabled = true; b.textContent = 'Ouverture du paiement sécurisé…'; const a = (typeof CLIENT_ME !== 'undefined' && CLIENT_ME && CLIENT_ME.acc) || {};
        const j = await window.__krStripe({ action: 'checkout', kind: 'pack', slug: KRU.slug, svc: sid, name: [a.first, a.last].filter(Boolean).join(' '), phone: a.phone || '' }).catch(() => ({})); if (j.url) { location.href = j.url; return; }
        b.disabled = false; b.textContent = l; o.querySelector('#kx-e').innerHTML = `<div class="msg err">${E(j.error || 'Paiement indisponible, réessayez.')}</div>`; };
        const u = KK && KK.auth.currentUser; if (!u || u.isAnonymous) authSheet(() => go(), 'in'); else go(); }); }); };
  { const qs = new URLSearchParams(location.search), enc = qs.get('encore'), cs = qs.get('cure') || qs.get('abonne'), isA = !!qs.get('abonne');
    if (enc) setTimeout(() => window.__KRextra(enc), 1000);
    if (qs.get('s') && SERVICES.some((x) => x.id === qs.get('s'))) setTimeout(() => { try { mountClient(qs.get('s')); } catch (e) { /* */ } }, 900);
    // Retour de paiement : dès que Stripe confirme, on enchaîne sur le choix des dates
    if (cs && /^cs_[A-Za-z0-9_]{5,120}$/.test(cs) && KK) { let n = 0, box = null; const later = isA ? '/compte#abos' : '/compte#packs';
      const wait = async () => { const u = KK.auth.currentUser; if (!u || u.isAnonymous) { if (n++ < 4) return setTimeout(wait, 700); n = 0; try { authSheet(() => wait(), 'in'); } catch (e) { location.href = later; } return; }
        if (!box) psheet('<h3>✅ Merci, c’est payé !</h3><p id="kw-t">Nous préparons vos séances… Vous allez pouvoir choisir vos dates dans quelques secondes.</p>', (o) => { box = o; });
        let hit = ''; try { if (isA) { const j = await window.__krStripe({ action: 'mysubs', slug: KRU.slug }); hit = ((j.subs || []).find((x) => x.cs === cs) || {}).id || ''; } else { const q = await KK.getDocs(KK.query(KK.collection(KK.db, 'packs'), KK.where('email', '==', String(u.email || '').toLowerCase()))); hit = (q.docs.map((d) => d.data()).find((x) => x.stripeSession === cs) || {}).id || ''; } } catch (e) { /* nouvel essai */ }
        if (hit) { location.replace(`${location.pathname}?${isA ? 'abo' : 'forfait'}=${encodeURIComponent(hit)}#reserver`); return; }
        if (n++ < 25) return setTimeout(wait, 2500); const t = document.getElementById('kw-t'); if (t) t.innerHTML = `La confirmation prend plus de temps que prévu. Vos séances apparaîtront dans <a href="${later}">votre espace client</a>.`; };
      setTimeout(wait, 1200); } }
  // Abonnements mensuels par carte (Stripe) : page « Abonnements » et réservation des séances du mois
  const ABOP = (P.abos || []).filter((x) => x && x.id && x.price > 0);
  if (ABOP.length && typeof SITE_VIEWS !== 'undefined') {
    const ee2 = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])), eu2 = (n) => `${(Math.round(n * 100) / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
    const navA = () => { const nav = document.getElementById('nav'); if (!nav || nav.querySelector('[data-page="abonnements"]')) return; const a = document.createElement('a'); a.href = '#abonnements'; a.dataset.page = 'abonnements'; a.textContent = 'Abonnements'; const ct = nav.querySelector('[data-page="contact"]'); ct ? nav.insertBefore(a, ct) : nav.appendChild(a); };
    navA(); document.addEventListener('DOMContentLoaded', navA);
    SITE_VIEWS.abonnements = () => `<section class="view"><span class="eyebrow">Abonnements</span><h1>Nos abonnements</h1><span class="bar" aria-hidden="true"></span><p class="lead" style="margin-top:14px">Vos séances chaque mois, réglées automatiquement par carte. Sans engagement : résiliable à tout moment depuis votre espace client.</p>
      <div class="cards">${ABOP.map((x) => { const sv = SERVICES.find((s) => s.id === x.svc); return `<div class="card"><div class="in"><h3>${ee2(x.name)}</h3><p><b>${eu2(x.price)} / mois</b> · ${x.per} séance${x.per > 1 ? 's' : ''} par mois${sv ? ' de ' + ee2(sv.name) : ''}</p>${x.desc ? `<p>${ee2(x.desc)}</p>` : ''}${P.stripeOn ? `<button type="button" class="btn" data-abo="${ee2(x.id)}">S’abonner</button>` : `<p class="muted" style="margin:8px 0 0">Souscription en ligne bientôt disponible : renseignez-vous lors de votre prochain rendez-vous.</p>`}</div></div>`; }).join('')}</div>
      <div class="cbox" style="margin:22px 0 0"><h3 style="margin-top:0">Comment ça marche ?</h3><ol style="margin:6px 0 0;padding-left:20px;line-height:1.6"><li>Choisissez votre formule et touchez « S’abonner » (avec votre compte client Kroma).</li><li>Réglez par carte : le paiement se renouvelle chaque mois automatiquement.</li><li>Réservez vos séances du mois depuis votre espace client, onglet « Abonnements ». Si la carte n’est plus valable, l’abonnement s’arrête.</li></ol></div></section>`;
    document.addEventListener('click', async (e) => { const b = e.target.closest && e.target.closest('[data-abo]'); if (!b) return; e.preventDefault();
      const go = async () => { b.disabled = true; b.textContent = 'Ouverture du paiement sécurisé…'; const a = (typeof CLIENT_ME !== 'undefined' && CLIENT_ME && CLIENT_ME.acc) || {}; const j = await window.__krStripe({ action: 'checkout', kind: 'abo', slug: KRU.slug, plan: b.dataset.abo, name: [a.first, a.last].filter(Boolean).join(' ') }).catch(() => ({}));
        if (j.url) { location.href = j.url; return; } b.disabled = false; b.textContent = j.error || 'Indisponible, réessayez'; };
      const u = KK && KK.auth.currentUser; if (!u || u.isAnonymous) { try { authSheet(() => go(), 'in'); } catch (x) { location.href = '/compte'; } } else go(); });
  }
  // Réservation des séances d'un abonnement (?abo=…) : quota du mois, sans prix ni acompte
  const aboId = new URLSearchParams(location.search).get('abo');
  if (aboId && /^sub_[A-Za-z0-9]{6,40}$/.test(aboId) && KK) { const startA = async () => { const u = KK.auth.currentUser; if (!u || u.isAnonymous) { try { authSheet(() => startA(), 'in'); } catch (e) { location.href = '/compte#abos'; } return; }
      const msg = (t) => { try { psheet(`<h3>Réservation impossible</h3><p>${t}</p><button class="btn" data-x>OK</button>`, (o) => { o.querySelector('[data-x]').onclick = () => o.remove(); }); } catch (e) { /* */ } };
      const j = await window.__krStripe({ action: 'mysubs', slug: KRU.slug }).catch(() => ({})); const sub = (j.subs || []).find((x) => x.id === aboId); if (!sub) return msg('Abonnement introuvable sur votre compte.');
      if (sub.status !== 'active') return msg(sub.status === 'failed' ? 'Le dernier paiement de votre abonnement a été refusé : vos séances sont suspendues. Mettez à jour votre carte ou contactez votre pro.' : 'Cet abonnement est arrêté.');
      // mois d'abonnement : du jour de souscription au même jour du mois suivant (ce que le client vient de payer)
      const per = (window.__KRper = (since, today) => { const d0 = new Date(since), D = d0.getDate(), at = (k) => { const y = d0.getFullYear(), m = d0.getMonth() + k, last = new Date(y, m + 1, 0).getDate(), x = new Date(y, m, Math.min(D, last), 12); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; }; let k = 0; while (k < 600 && at(k + 1) <= today) k++; return [at(k), at(k + 1)]; })(+sub.since || Date.now(), parisNow().date);
      let mine = []; try { const b = await KK.getDocs(KK.query(KK.collection(KK.db, 'bookings'), KK.where('client', '==', u.uid))); mine = b.docs.map((d) => d.data()).filter((x) => x.aboId === aboId && x.status === 'confirmed' && x.date >= per[0] && x.date < per[1]); } catch (e) { return msg('Connexion impossible pour le moment, réessayez.'); }
      const id = 'ab_' + aboId, used = mine.length, n = +sub.per || 1, nx = new Date(per[1] + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
      if (used >= n) { if (sub.svc) return window.__KRextra(sub.svc, `Vous avez déjà placé vos ${n} séance${n > 1 ? 's' : ''} de ce mois. Les suivantes s’ouvrent le ${nx}.`); return msg(`Vous avez déjà placé vos ${n} séance${n > 1 ? 's' : ''} de ce mois. Les suivantes s’ouvrent le ${nx}.`); }
      if (!SEANCES.some((x) => x.id === 'k' + id)) SEANCES.push({ id: 'k' + id, name: sub.planName || 'Abonnement', svcs: sub.svc ? [sub.svc] : null, n, online: false, mine: true });
      const ex = PACKS_SOLD.find((x) => x.id === id); if (ex) ex.used = used; else PACKS_SOLD.push({ id, packId: 'k' + id, mine: true, name: '', phone: '', email: u.email, n, used, exp: '9999-12-31' });
      window.KR_PACKMODE = { psId: id, psIds: [id], svcs: sub.svc ? [sub.svc] : null, label: `${sub.planName || 'Votre abonnement'} (jusqu’au ${nx})`, left: n - used, abo: true, n, max: per[1] }; mountClient(); };
    setTimeout(startA, 1000); }
  // Boutique : produits à commander en ligne, réglés à l'avance, retirés au cabinet
  const SHOP = (P.shop || []).filter((x) => x && x.id && x.price > 0);
  if (SHOP.length && typeof SITE_VIEWS !== 'undefined') {
    const ee = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])), eu = (n) => `${(Math.round(n * 100) / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
    const navAdd = () => { const nav = document.getElementById('nav'); if (!nav || nav.querySelector('[data-page="boutique"]')) return; const a = document.createElement('a'); a.href = '#boutique'; a.dataset.page = 'boutique'; a.textContent = 'Boutique'; const ct = nav.querySelector('[data-page="contact"]'); ct ? nav.insertBefore(a, ct) : nav.appendChild(a); };
    navAdd(); document.addEventListener('DOMContentLoaded', navAdd);
    const where = () => { try { return [ADDRESS, ''].join('') || ''; } catch (e) { return ''; } };
    SITE_VIEWS.boutique = () => `<section class="view"><span class="eyebrow">Boutique</span><h1>Nos produits</h1><span class="bar" aria-hidden="true"></span>
      <p class="lead" style="margin-top:14px">Commandez et réglez en ligne, puis venez chercher votre commande au cabinet.</p>
      <div class="cards">${SHOP.map((x) => `<div class="card">${x.photo ? `<img src="${x.photo}" alt="${ee(x.name)}">` : ''}<div class="in"><h3>${ee(x.name)}</h3>${x.desc ? `<p>${ee(x.desc)}</p>` : ''}<p><b>${eu(x.price)}</b>${x.left > 0 ? (x.left <= 3 ? ` · <span class="muted">plus que ${x.left}</span>` : '') : ' · <span class="muted">rupture de stock</span>'}</p>
        ${x.left > 0 ? `<div style="display:flex;gap:8px;align-items:center"><label class="muted" for="q-${ee(x.id)}">Quantité</label><select id="q-${ee(x.id)}" style="width:auto">${Array.from({ length: Math.min(10, x.left) }, (_, i) => `<option>${i + 1}</option>`).join('')}</select><button type="button" class="btn small" data-buy="${ee(x.id)}">Commander</button></div>` : ''}</div></div>`).join('')}</div>
      <div class="cbox" style="margin:22px 0 0"><h3 style="margin-top:0">Comment ça marche ?</h3><ol style="margin:6px 0 0;padding-left:20px;line-height:1.6"><li>Choisissez vos produits et touchez « Commander » (avec votre compte client Kroma).</li><li>Réglez votre commande en ligne : une fois le paiement reçu, elle est <b>réservée à votre nom</b>.</li><li>Venez la chercher au cabinet${where() ? ' (' + ee(where().replace(/<br>/g, ', ')) + ')' : ''}. Vous êtes prévenu(e) quand elle est prête.</li></ol><p class="muted" style="margin:8px 0 0">Le suivi de vos commandes est dans votre espace client, rubrique Compte › Commandes.</p></div></section>`;
    const buy = (id) => { const x = SHOP.find((y) => y.id === id); if (!x) return; const n = +(document.getElementById('q-' + id)?.value || 1);
      const go = () => { const a = (typeof CLIENT_ME !== 'undefined' && CLIENT_ME && CLIENT_ME.acc) || {};
        psheet(`<h3>Commander</h3><p><b>${n} × ${ee(x.name)}</b> · ${eu(x.price * n)}</p><label for="ob-n">Nom</label><input id="ob-n" value="${ee([a.first, a.last].filter(Boolean).join(' '))}" autocomplete="name"><label for="ob-p">Téléphone (pour vous prévenir quand c’est prêt)</label><input id="ob-p" type="tel" value="${ee(a.phone || '')}" autocomplete="tel"><label for="ob-x">Message (facultatif)</label><input id="ob-x" maxlength="300">
          <p class="muted" style="margin:10px 0 0">Après la commande, vous la réglez en ligne : elle est alors réservée à votre nom, à retirer au cabinet.</p><div id="ob-e"></div><button type="button" class="btn" data-ok style="margin-top:10px">Valider la commande</button><button type="button" class="btn ghost" data-x style="margin-top:8px">Annuler</button>`, (o) => {
          o.querySelector('[data-x]').onclick = () => o.remove();
          o.querySelector('[data-ok]').onclick = async (ev) => { const b = ev.currentTarget; b.disabled = true; b.textContent = 'Envoi…';
            const r = await window.__krOrder({ action: 'create', slug: KRU.slug, items: [{ id: x.id, q: n }], name: o.querySelector('#ob-n').value, phone: o.querySelector('#ob-p').value, note: o.querySelector('#ob-x').value }).catch(() => ({ error: 'Connexion impossible, réessayez.' }));
            if (!r || r.error || !r.order) { b.disabled = false; b.textContent = 'Valider la commande'; o.querySelector('#ob-e').innerHTML = `<div class="msg err">${ee((r && r.error) || 'Commande impossible, réessayez.')}</div>`; return; }
            const od = r.order; o.querySelector('.isheet-box').innerHTML = `<h3>${od.needPay ? 'Plus qu’à régler' : 'Commande enregistrée 🎉'}</h3><p>${n} × ${ee(x.name)} · <b>${eu(od.total)}</b></p>
              ${od.stripe || od.pay || P.wero || P.weroTel || P.iban ? `<p>Réglez maintenant <b>${eu(od.total)}</b>. Par carte, la commande est validée tout de suite. Par Wero ou virement, elle l’est quand vous cochez « J’ai payé ».</p>${od.stripe ? `<button type="button" class="btn" data-ostripe="${ee(od.id)}">Payer ${eu(od.total)} par carte</button><p class="muted" style="margin:6px 0 0">Paiement sécurisé par Stripe, montant déjà rempli : votre commande est réservée dès le paiement accepté.</p>` : od.pay ? `<a class="btn" href="${ee(od.pay)}" target="_blank" rel="noopener">Payer ${eu(od.total)} par carte</a><p class="muted" style="margin:6px 0 0">Saisissez le montant de ${eu(od.total)} sur la page de paiement sécurisée.</p>` : ''}` : '<p>Le paiement en ligne n’est pas encore activé par le cabinet : votre commande est enregistrée et le cabinet vous contacte pour le règlement. Elle sera réservée dès le paiement reçu.</p>'}${window.__KRdecl(od)}
              <p class="muted" style="margin-top:12px">Dès que le paiement est reçu, votre commande est réservée à votre nom : venez la chercher au cabinet. Vous la retrouvez dans votre espace client, rubrique Compte › Commandes.</p><a class="btn ghost" href="/compte#ord" style="margin-top:8px">Mes commandes</a><button type="button" class="btn ghost" data-x style="margin-top:8px">Fermer</button>`;
            o.querySelector('[data-x]').onclick = () => o.remove(); o.querySelector('[data-ostripe]')?.addEventListener('click', async (ev) => { const b = ev.currentTarget; b.disabled = true; b.textContent = 'Ouverture du paiement sécurisé…'; const j = await window.__krStripe({ action: 'checkout', kind: 'order', id: od.id }).catch(() => ({})); if (j.url) { location.href = j.url; return; } b.disabled = false; b.textContent = j.error || 'Paiement indisponible, réessayez'; }); }; }); };
      const u = KK && KK.auth.currentUser; if (!u || u.isAnonymous) { try { authSheet(() => go(), 'in'); } catch (e) { location.href = '/compte'; } } else go(); };
    document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-buy]'); if (b) { e.preventDefault(); buy(b.dataset.buy); } });
  }
  // Bons cadeaux, carte de fidélité, et rappel sur l'accueil de tout ce qui est en vente
  if (typeof SITE_VIEWS !== 'undefined') { const e3 = (s) => esc(String(s ?? '')), G = P.gift && (P.gift.amounts || []).length ? P.gift : null, F = P.fid, PKS = SEANCES.filter((x) => x.online && x.price > 0), low = (L) => fmtEur(Math.min(...L.map((x) => +x.price)));
    const navX = (id, t) => { const f = () => { const nav = document.getElementById('nav'); if (!nav || nav.querySelector(`[data-page="${id}"]`)) return; const a = document.createElement('a'); a.href = '#' + id; a.dataset.page = id; a.textContent = t; const ct = nav.querySelector('[data-page="contact"]'); ct ? nav.insertBefore(a, ct) : nav.appendChild(a); }; f(); document.addEventListener('DOMContentLoaded', f); };
    if (G) { navX('cadeaux', 'Bons cadeaux'); const okG = new URLSearchParams(location.search).get('cadeau') === 'ok';
      SITE_VIEWS.cadeaux = () => `<section class="view"><span class="eyebrow">Bons cadeaux</span><h1>Offrir un bon cadeau</h1><span class="bar" aria-hidden="true"></span>${okG ? '<div class="msg ok" style="margin-top:14px">🎁 Merci ! Votre paiement est reçu. Le bon cadeau arrive par e-mail d’ici quelques minutes (pensez aux courriers indésirables).</div>' : ''}
        <p class="lead" style="margin-top:14px">Un bon à utiliser sur la prestation de son choix, valable ${+G.months || 12} mois.</p>
        ${P.stripeOn ? `<form class="cbox" id="kg-f"><label for="kg-a">Montant</label><select id="kg-a">${G.amounts.map((x) => `<option value="${+x}">${fmtEur(x)}</option>`).join('')}</select><label for="kg-b">Votre nom</label><input id="kg-b" required maxlength="80" autocomplete="name"><label for="kg-e">Votre e-mail (pour recevoir le bon)</label><input id="kg-e" type="email" required maxlength="120" autocomplete="email"><label for="kg-p">Pour qui ? (facultatif)</label><input id="kg-p" maxlength="80"><div id="kg-m"></div><button class="btn" style="margin-top:12px;width:100%">Payer par carte</button></form>`
          : `<div class="cbox"><p style="margin:0"><b>${G.amounts.map((x) => fmtEur(x)).join(' · ')}</b></p><p class="muted" style="margin:6px 0 0">En vente sur place, lors de votre prochain rendez-vous.</p></div>`}</section>`;
      document.addEventListener('submit', async (ev) => { if (ev.target.id !== 'kg-f') return; ev.preventDefault(); const v = (i) => document.getElementById(i).value.trim(), b = ev.target.querySelector('button'); b.disabled = true; b.textContent = 'Ouverture du paiement sécurisé…';
        const j = await window.__krStripe({ action: 'checkout', kind: 'gift', slug: KRU.slug, amount: +v('kg-a'), buyer: v('kg-b'), email: v('kg-e'), for: v('kg-p') }).catch(() => ({})); if (j.url) { location.href = j.url; return; } b.disabled = false; b.textContent = 'Payer par carte'; document.getElementById('kg-m').innerHTML = `<div class="msg err">${e3(j.error || 'Paiement indisponible, réessayez.')}</div>`; }); }
    const HB = [SHOP.length && ['boutique', '🛍️', 'Boutique', SHOP.slice(0, 3).map((x) => x.name).join(', ') + (SHOP.length > 3 ? '…' : ''), 'Voir les produits'],
      PKS.length && ['honoraires', '🎟️', 'Cures et forfaits', `${PKS.slice(0, 2).map((x) => x.name).join(', ')}${PKS.length > 2 ? '…' : ''} · dès ${low(PKS)}`, 'Voir les cures'],
      ABOP.length && ['abonnements', '🔁', 'Abonnements', `Vos séances chaque mois, dès ${low(ABOP)}`, 'Voir les formules'],
      G && ['cadeaux', '🎁', 'Bons cadeaux', `De ${fmtEur(Math.min(...G.amounts))} à ${fmtEur(Math.max(...G.amounts))}`, 'Offrir un bon'],
      F && ['', '💎', 'Carte de fidélité', `${+F.n} séances de la même prestation payées à l’unité, la ${+F.n + 1}e offerte (la même). Hors cures, forfaits et abonnements.`, 'Voir ma carte']].filter(Boolean);
    if (HB.length) { const base = SITE_VIEWS.accueil; SITE_VIEWS.accueil = () => { const X = `<div class="block" id="kr-plus"><span class="eyebrow">À découvrir</span><div class="cards">${HB.map(([id, ic, t2, d, bt]) => `<div class="card"><div class="in"><h3>${ic} ${e3(t2)}</h3><p>${e3(d)}</p>${id ? `<button type="button" class="btn small" data-krgo="${id}">${bt}</button>` : `<a class="btn small" href="/compte#fid">${bt}</a>`}</div></div>`).join('')}</div></div>`, h = base(); return h.includes('<!--kr-plus-->') ? h.replace('<!--kr-plus-->', () => X) : h + X; };
      document.addEventListener('click', (ev) => { const b = ev.target.closest && ev.target.closest('[data-krgo]'); if (!b) return; ev.preventDefault(); const n = document.querySelector(`#nav [data-page="${b.dataset.krgo}"]`); if (n) n.click(); window.scrollTo(0, 0); }); } }
  // inscription en liste d'attente (depuis la page de réservation)
  window.__KRwaitJoin = async (svcId, comment) => { const u = KK && KK.auth.currentUser; if (!u || u.isAnonymous) return { ok: false, error: 'Connectez-vous à votre compte Kroma pour vous inscrire.' };
    try { const c = (await KK.getDoc(KK.doc(KK.db, 'clients', u.uid))).data() || {}, sv = SERVICES.find((x) => x.id === svcId);
      await KK.addDoc(KK.collection(KK.db, 'waitlist'), { client: u.uid, owner: KRU.owner, site: KRU.slug, siteName: KRU.nom || SITE_EDIT.heroTitle || '', svcId: svcId || '', svcName: sv ? sv.name : '', comment: String(comment || '').slice(0, 500), name: [c.first || c.firstName || '', c.last || c.lastName || ''].join(' ').trim() || u.email, phone: c.phone || '', email: u.email || c.email || '', avatar: c.avatar || '', status: 'waiting', at: Date.now() }); krPost('push', { action: 'wait' }).catch(() => {});
      return { ok: true }; } catch (e) { console.error(e); return { ok: false, error: 'Inscription impossible pour le moment.' }; } };
}
// Avis vérifiés : laissés par les clientes après un vrai rendez-vous (onglet Mes RDV de leur compte), affichés sur le site et dans l'espace pro
if ((KRM === 'site' || KRM === 'pro') && KK) {
  setTimeout(async () => { try { if (typeof REVIEWS === 'undefined') return;
    const q = KRM === 'site' ? KK.where('site', '==', KRU.slug || '') : KK.where('owner', '==', KRU.uid || '');
    const s = await KK.getDocs(KK.query(KK.collection(KK.db, 'reviews'), q));
    s.docs.forEach((d) => { const r = d.data(); if (REVIEWS.some((x) => x.id === 'fb_' + d.id)) return;
      REVIEWS.push({ id: 'fb_' + d.id, pro: 'bella', stars: Math.max(1, Math.min(5, +r.stars || 5)), text: String(r.text || ''), name: String(r.name || 'Client(e)'), svc: String(r.svc || ''), date: String(r.date || ''), reply: r.reply || '', hidden: !!r.hidden, fb: d.id }); });
    if (KRM === 'site') { const el = document.getElementById('kr-rv'); if (el && typeof krReviewsBlock === 'function') el.innerHTML = krReviewsBlock(); }
  } catch (e) { /* pas d'avis lisibles : rien à afficher */ } }, 0);
}
// Bandeau Kroma : le logo et le nom ramènent à la page de vente
setTimeout(() => { document.querySelectorAll('.kband').forEach((k) => { [k.querySelector('svg'), k.querySelector('b')].forEach((el) => { if (!el) return;
  el.style.cursor = 'pointer'; el.setAttribute('role', 'link'); el.setAttribute('title', 'Kroma : la page de vente'); el.tabIndex = 0;
  const go = (e) => { e.preventDefault(); e.stopPropagation(); if (KRM === 'pro') window.open('/', '_blank', 'noopener'); else location.href = '/'; };
  el.addEventListener('click', go); el.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(e); }); }); }); }, 0);
// Espace pro : mon compte (mot de passe, déconnexion) — aussi dans Plus, car le bandeau est caché dans l'appli installée
if (KRM === 'pro' && KK) {
  window.__krAccount = {
    email: () => (KK.auth.currentUser && KK.auth.currentUser.email) || KRU.email || '',
    url: location.origin + '/' + (KRU.slug || ''),
    pw: () => KK.sendPasswordResetEmail(KK.auth, (KK.auth.currentUser && KK.auth.currentUser.email) || KRU.email, { url: location.origin + '/pro' }),
    out: async () => { try { await (window.__Ksave ? window.__Ksave() : null); } catch (e) { /* */ } await KK.signOut(KK.auth); location.href = '/pro'; },
  };
}
