
// ===== Kroma en ligne : données enregistrées (Firebase) =====
const KRM = window.__KRM || null, KRU = window.__KRU || {}, KK = window.__K || null;
const KR_AKEYS = ['cpt', 'cptBy', 'cptOwner', 'posterKind', 'posterFmt', 'sms', 'scKey', 'me', 'icsOpt', 'icsKey', 'iaKey', 'theme', 'teamCost', 'notDup', 'iaTexts', 'iaOn', 'fisc', 'bill', 'struct', 'ref', 'payslips', 'opts', 'mergeLog', 'iaApp', 'gifts', 'cnotes', 'cinv', 'cdob', 'cesu', 'delReq', 'msgSeed'];
const krPick = (o, keys) => { const r = {}; if (!o) return r; keys.forEach((k) => { if (o[k] !== undefined) r[k] = o[k]; }); return r; };
const krSet = (arr, v) => { if (Array.isArray(v)) arr.splice(0, arr.length, ...v); };
const krObj = (o, v) => { if (v && typeof v === 'object') { Object.keys(o).forEach((k) => delete o[k]); Object.assign(o, v); } };
const krNoImg = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => !(typeof v === 'string' && v.startsWith('data:')) && k !== 'gallery'));
if (KRM === 'pro' && window.__KRS) {
  const S0 = window.__KRS;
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
  if (P.services && P.services.length) krSet(SERVICES, P.services);
  if (P.tarifs) Object.assign(DEMO.tarifs, P.tarifs);
  if (P.siteEdit) Object.assign(SITE_EDIT, krNoImg(P.siteEdit));
  if (P.settings) Object.assign(DEMO.db.settings, P.settings);
  DEMO.db.openings = P.openings || []; DEMO.db.closures = P.closures || [];
  DEMO.db.bookings = (P.busy || []).map(([date, start, end], i) => ({ id: 'busy' + i, date, start, end, serviceId: '', serviceName: '', status: 'confirmed', busy: true }));
  if (P.hours) setHours(P.hours);
  if (P.svcOpt) krObj(SVC_OPT, P.svcOpt);
  if (P.svcDep) krObj(SVC_DEP, P.svcDep);
  if (P.profil) PROFIL = P.profil;
}
// E-mails (Brevo, côté serveur) : confirmation, nouvelle réservation, annulation
const krMail = async (type, id) => { try { const u = KK && KK.auth.currentUser; if (!u || !id) return; const t = await u.getIdToken(); await fetch('/.netlify/functions/mail', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ type, booking: id }) }); } catch (e) { /* l'e-mail ne bloque jamais la réservation */ } };
// Réservation d'un client : enregistrée dans la base, le créneau est bloqué pour les autres
window.__KRbook = async (body) => {
  if (KRM !== 'site' || !KK) return { ok: true };
  try {
    if (!KK.auth.currentUser || KK.auth.currentUser.isAnonymous) return { ok: false, error: 'Connectez-vous à votre compte Kroma pour réserver.' };
    const s = findService(body.serviceId), dur = (body.end && body.end > body.start) ? body.end - body.start : (s ? s.duration : 60);
    const sl = await KK.getDocs(KK.query(KK.collection(KK.db, 'slots'), KK.where('site', '==', KRU.slug)));
    const busy = sl.docs.map((d) => d.data()).concat((window.__KRP?.busy || []).map(([date, start, end]) => ({ date, start, end })));
    if (busy.some((x) => x.date === body.date && body.start < x.end && x.start < body.start + dur)) return { ok: false, error: 'Ce créneau vient d’être pris, merci d’en choisir un autre.' };
    const ref = KK.doc(KK.collection(KK.db, 'bookings')), sid = `${KRU.slug}_${body.date}_${body.start}`;
    const data = { site: KRU.slug, siteName: KRU.nom || SITE_EDIT.heroTitle || '', owner: KRU.owner, client: KK.auth.currentUser.uid, date: body.date, start: body.start, end: body.start + dur,
      serviceId: body.serviceId || '', serviceName: s ? s.name : (body.serviceName || ''), price: s ? s.price : '', firstName: body.firstName || '', lastName: body.lastName || '',
      email: body.email || '', phone: body.phone || '', address: body.address || '', zip: body.zip || '', city: body.city || '', note: KT_SANTE ? '' : (body.note || ''),
      optIn: !!body.optIn, status: 'confirmed', source: 'en ligne', slot: sid, createdAt: Date.now() };
    const wb = KK.writeBatch(KK.db);
    wb.set(ref, data);
    wb.set(KK.doc(KK.db, 'slots', sid), { site: KRU.slug, owner: KRU.owner, client: data.client, booking: ref.id, date: data.date, start: data.start, end: data.end });
    await wb.commit();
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
      try { await KK.sendPasswordResetEmail(KK.auth, v); err('E-mail envoyé : suivez le lien pour choisir un nouveau mot de passe (pensez aux indésirables).', true); } catch (x) { err(KK.errFr(x)); } });
    q1('#mo-up')?.addEventListener('submit', async (e) => { e.preventDefault(); const f = q1('#mu-f').value.trim(), l = q1('#mu-l').value.trim(), bd = q1('#mu-b')?.value || '', v = q1('#mu-i').value.trim(), w = q1('#mu-w').value;
      if (!f || !l) return err('Prénom et nom, s’il vous plaît.'); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return err('Indiquez une adresse e-mail valide.');
      if (w.length < 8) return err('Le mot de passe doit faire au moins 8 caractères.'); if (q1('#mu-w2') && w !== q1('#mu-w2').value) return err('Les deux mots de passe ne sont pas identiques.'); if (q1('#mu-c') && !q1('#mu-c').checked) return err('Cochez la case pour créer votre compte.');
      try { const c = await KK.createUserWithEmailAndPassword(KK.auth, v, w); const a = { first: f, last: l, birth: bd, email: v, phone: '', optIn: false, at: Date.now() };
        await KK.setDoc(KK.doc(KK.db, 'clients', c.user.uid), a); KK.sendEmailVerification(c.user).catch(() => {}); onDone({ id: c.user.uid, ...a, verified: true }); } catch (x) { err(KK.errFr(x)); } }); };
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
  const pub = () => { const t = parisNow().date, act = DEMO.db.bookings.filter((b) => isActive(b) && b.date >= addDays(t, -1));
    return { busy: act.map((b) => [b.date, b.start, b.end]), openings: DEMO.db.openings.filter((o) => o.date >= t), closures: DEMO.db.closures, settings: DEMO.db.settings, hours: DEMO.tarifs.horaires || null,
      services: SERVICES, tarifs: { sections: DEMO.tarifs.sections }, siteEdit: krNoImg(SITE_EDIT), svcOpt: SVC_OPT, svcDep: SVC_DEP, profil: PROFIL, at: Date.now() }; };
  let last = '', lastPub = '', saving = false;
  const synced = {};
  const save = async (force) => {
    if (saving) return; let s, p;
    try { s = JSON.stringify(snap()); p = JSON.stringify(pub()); } catch (e) { return; }
    if (!force && s === last && p === lastPub) return;
    saving = true;
    try {
      if (s !== last) { if (s.length > 950000) console.warn('Kroma : données volumineuses'); await KK.setDoc(KK.doc(KK.db, 'state', KRU.uid), { json: s, at: Date.now() }); last = s; }
      if (p !== lastPub) { await KK.setDoc(KK.doc(KK.db, 'avail', KRU.slug), { json: p, owner: KRU.uid, at: Date.now() }); lastPub = p; }
      for (const b of DEMO.db.bookings) { if (!b.fb) continue; const k = [b.status, b.date, b.start, b.end].join('|'); if (synced[b.fb] === k) continue;
        try { await KK.updateDoc(KK.doc(KK.db, 'bookings', b.fb), { status: b.status, date: b.date, start: b.start, end: b.end }); synced[b.fb] = k; if (b.status === 'cancelled') { if (b.slot) KK.deleteDoc(KK.doc(KK.db, 'slots', b.slot)).catch(() => {}); if (b.cancelledBy !== 'client') krMail('cancel', b.fb); } } catch (e) { synced[b.fb] = k; } }
    } catch (e) { console.error('Kroma : enregistrement impossible', e); }
    saving = false;
  };
  try { last = JSON.stringify(snap()); } catch (e) { /* */ }
  window.__Ksave = () => save(true);
  setInterval(save, 4000);
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(true); });
  setTimeout(() => save(true), 1500);
  // Réservations faites sur le site
  KK.onSnapshot(KK.query(KK.collection(KK.db, 'bookings'), KK.where('owner', '==', KRU.uid)), (sn) => {
    let changed = false;
    sn.docs.forEach((d) => { const x = d.data(); let b = DEMO.db.bookings.find((y) => y.fb === d.id);
      if (!b && x.status === 'confirmed') { DEMO.db.bookings.push({ id: 'w' + d.id, fb: d.id, slot: x.slot, date: x.date, start: x.start, end: x.end, serviceId: x.serviceId, serviceName: x.serviceName, price: x.price,
        firstName: x.firstName, lastName: x.lastName, name: [x.firstName, x.lastName].filter(Boolean).join(' '), email: x.email, phone: x.phone, address: x.address, zip: x.zip, city: x.city, note: x.note, optIn: x.optIn,
        status: 'confirmed', source: 'en ligne', createdAt: x.createdAt || Date.now(), accepted: { at: x.createdAt || Date.now() } }); synced[d.id] = ['confirmed', x.date, x.start, x.end].join('|'); changed = true; }
      else if (b && x.status === 'cancelled' && b.status !== 'cancelled') { b.status = 'cancelled'; b.cancelledBy = x.cancelledBy || 'client'; synced[d.id] = ['cancelled', b.date, b.start, b.end].join('|'); changed = true; } });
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
