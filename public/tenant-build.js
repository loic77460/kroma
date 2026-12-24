// Kroma : construit l'application complète (site + espace pro d'Isabelle) pour un nouveau pro,
// à partir du modèle « app.html » et des réponses de l'inscription. Tout se fait dans le navigateur.
(function () {
  const PAL = ['#6e2a62', '#b0477f', '#9a7fc1', '#b48a4f', '#3f7d6e', '#3b6ea8', '#c0603a', '#8d7f86'];
  const THEMES = {
    bella: ['#f7f3f6', '#fff', '#2b1a29', '#6f5a6c', '#e6dbe3', '#6e2a62', '#f1e3ee', '#b48a4f', '#fff', '"Italiana",Georgia,serif', '"Jost",system-ui,sans-serif'],
    rose: ['#fbf3f4', '#fff', '#3a2329', '#7a6066', '#efdde0', '#c0697a', '#f8e4e8', '#c9a07a', '#fff', '"DM Serif Display",serif', '"Jost",system-ui,sans-serif'],
    sauge: ['#f2f4ee', '#fff', '#26302a', '#5f6b62', '#dde3d8', '#55705a', '#e3eadf', '#a8955d', '#fff', '"Fraunces",serif', '"Outfit",system-ui,sans-serif'],
    nuit: ['#17141a', '#211c24', '#f2e8d8', '#b9ab98', '#382f3b', '#c9a45c', '#2c2530', '#c9a45c', '#17141a', '"Italiana",Georgia,serif', '"Jost",system-ui,sans-serif'],
    corail: ['#ffffff', '#fff7f4', '#1e1a1a', '#6b5f5c', '#f2dcd5', '#f2503f', '#ffe7e2', '#f2a03f', '#fff', '"Syne",sans-serif', '"Outfit",system-ui,sans-serif'],
    terracotta: ['#fbf5f0', '#fff', '#3a2418', '#7a6052', '#eedfd4', '#c0603a', '#f6e3d8', '#d49a5a', '#fff', '"DM Serif Display",Georgia,serif', '"Outfit",system-ui,sans-serif'],
    lavande: ['#f7f5fc', '#fff', '#2a2540', '#6b6585', '#e4dff2', '#7d68c4', '#ece7f9', '#b39ddb', '#fff', '"Outfit",system-ui,sans-serif', '"Outfit",system-ui,sans-serif'],
    marine: ['#f6f8fb', '#fff', '#0f1f3a', '#55627a', '#dde3ec', '#1f3a6e', '#e5ebf5', '#c8a24a', '#fff', '"Outfit",system-ui,sans-serif', '"Outfit",system-ui,sans-serif'],
    emeraude: ['#f3f8f6', '#fff', '#10291f', '#4f6a5e', '#d8e7df', '#0f7a57', '#e0f2ea', '#c9a227', '#fff', '"DM Serif Display",Georgia,serif', '"Outfit",system-ui,sans-serif'],
    taupe: ['#f6f3ef', '#fff', '#2b2724', '#6e655d', '#e5ddd4', '#8a7a6a', '#ece5dd', '#b59a7a', '#fff', '"Oswald",Impact,sans-serif', '"Outfit",system-ui,sans-serif'],
  };
  // Texte sûr dans une chaîne JS entre apostrophes ou backquotes, et dans du HTML
  const js = (s) => String(s ?? '').replace(/[\\'`$<>\n\r]/g, (c) => ({ '\\': '\\\\', "'": '’', '`': '’', $: '＄', '<': '‹', '>': '›', '\n': ' ', '\r': ' ' }[c]));
  const html = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toMin = (t) => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
  const eur = (p) => (p === '' || p == null ? 'Sur devis' : (+p === 0 ? 'Selon convention' : String(Number(p).toFixed(2)).replace('.', ',').replace(',00', '') + ' €'));
  const durTxt = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}` : `${m} min`);
  const vowel = (s) => /^[aeiouyàâéèêëîïôöûüh]/i.test(String(s || ''));

  function build(src, T) {
    const fn = (T.fn || 'Votre prénom').trim(), nom = (T.nom || 'Mon activité').trim(), sous = (T.sous || '').trim();
    const ville = (T.ville || '').trim(), cityOnly = ville.replace(/^\d{5}\s*/, '') || ville, adr = (T.adr || '').trim();
    const tel = (T.tel || '').trim(), telIntl = '+33' + tel.replace(/\D/g, '').replace(/^0/, ''), mail = (T.mail || '').trim() || 'contact@exemple.fr';
    const cats = (T.cats || []).filter((c) => c && (c.l || []).length);
    let s = src;
    const rep = (a, b) => { s = s.split(a).join(b); };
    const reRep = (re, b) => { if (!re.test(s)) console.warn('Kroma build : motif absent', re); s = s.replace(re, () => b); };


    // Mode « reprise » (Isabelle) : on garde tout son site et son agenda tels quels, on branche seulement la version en ligne
    if (T.keep) {
      s = s.split('\n').filter((l) => !l.includes("cat: 'Exemple d’un autre métier · ménage à domicile'") && !l.includes('exemple de la démo : vernis des pieds à domicile')).join('\n');
      reRep(/openings: \[\{ id: id\(\), date: biz\[0\][^\n]*\],/, 'openings: [],');
      reRep(/closures: \[\{ id: biz\[8\][^\n]*\],/, 'closures: [],');
      reRep(/const REVIEWS = \[[^\n]*\];/, 'const REVIEWS = [];'); reRep(/const DEMO_RATINGS = \{[^\n]*\};/, 'const DEMO_RATINGS = {};'); // pas de faux avis
      reRep(/bookings: \[\n[\s\S]*?\n    \],\n  \};/, 'bookings: [],\n  };');
      reRep(/\/\/ Historique fictif sur 4 mois pour les statistiques\n  \(\(\) => \{/, '// Historique : repris depuis sa base\n  (() => { return;');
    // 6 bis. Nouveau compte : aucune donnée d'exemple (compta, avis, notes de frais, prêts…)
    reRep(/immos: \[\{ id: 'im1'[^\n]*?\], charges: \[ch\(3, [^\n]*?'Logiciel, abonnement \(agenda, site\)'\)\] \};/, "immos: [], charges: [] };");
    reRep(/C\.ndf = C\.ndf \|\| \[\{ id: 'n1'[^\n]*\];/, 'C.ndf = C.ndf || [];');
    reRep(/C\.veh = C\.veh \|\| \{ cv: 4, mode: 'bareme', trips: \[[^\n]*\] \};/, "C.veh = C.veh || { cv: 4, mode: 'bareme', trips: [] };");
    reRep(/C\.loans = C\.loans \|\| \[\{ id: 'l1'[^\n]*\];/, 'C.loans = C.loans || [];');
    reRep(/C\.prev = C\.prev \|\| \{ y: String\(Number\(t\.slice\(0, 4\)\) - 1\), rec: 31250, dep: 9840,/, 'C.prev = C.prev || { y: String(Number(t.slice(0, 4)) - 1), rec: 0, dep: 0,');
    reRep(/C\.tres = C\.tres \|\| \{ solde: 3000, n: 6 \};/, 'C.tres = C.tres || { solde: 0, n: 6 };');
    rep("if (!V.odo[yr] && yr === now().date.slice(0, 4) && !V._seeded)", "if (false)"); // pas de compteur kilométrique d'exemple
    rep("weeks[m] = { l0: 10 + (k % 3), l1: 3, l2: 0, l3: k % 2 ? 2 : 1, l4: 4 };", "void m;"); // pas de semaines de linge d'exemple
      reRep(/\nfunction sitePage\(p\) \{/, '\n' + (T.real && window.__KR_LAYER ? window.__KR_LAYER : '') + 'function sitePage(p) {');
      rep('`https://bella-nails-concept.netlify.app/api/sms-rappels?cle=${A.scKey}`', '`${location.origin}/api/sms-rappels?site=${encodeURIComponent((window.__KRU || {}).slug || "")}&cle=${A.scKey}`');
      rep('@bella-nails-concept`', '@kroma`');
      reRep(/const IAT = \(\) => A\.iaTexts \|\| \(A\.iaTexts = \[[^\n]*\]\);/, 'const IAT = () => A.iaTexts || (A.iaTexts = []);');
      rep('<button type="button" id="mC" class="on">Site · Réserver</button>', '<button type="button" id="mC" class="on">🌐 Mon site client</button>');
      if (T.real) {
        // Hooks de la version en ligne (données enregistrées)
        reRep(/  const A = \{ tab: 'jour', day: now\(\)\.date, services: \[\], data: null, add: \{\}, openDay: null \};/, "  const A = { tab: 'jour', day: now().date, services: [], data: null, add: {}, openDay: null };\n  if (window.__KRS && window.__KRS.A) Object.assign(A, window.__KRS.A); window.__KA = A;");
        reRep(/  \/\/ Barre des jours : on garde la position/, '  window.__Krefresh = refresh;\n  // Barre des jours : on garde la position');
        reRep(/    o\.querySelectorAll\('\[data-p\]'\)\.forEach\(\(b\) => b\.onclick = \(\) => \{\n      o\.remove\(\);\n      if \(!DEMO\.booking\.free\(body\)\) return resolve\(\{ error: 'Ce créneau vient d’être pris, merci d’en choisir un autre\.', status: 409 \}\);\n      DEMO\.booking\.create\(body\); resolve\(\{\}\);/,
          "    o.querySelectorAll('[data-p]').forEach((b) => b.onclick = async () => {\n      b.disabled = true; b.textContent = 'Enregistrement…';\n      const kr = window.__KRbook ? await window.__KRbook(body) : { ok: true };\n      o.remove();\n      if (!kr.ok) return resolve({ error: kr.error, status: 409 });\n      DEMO.booking.create(body); resolve({});");
        rep('<h3>Paiement sécurisé</h3><p class="muted">Simulation de la page Stripe : aucun débit dans la démo. Reçu envoyé à ${esc(body.email)}.</p>', '<h3>Confirmer votre rendez-vous</h3>');
        rep('<div class="pay"><button class="ap" data-p>Apple Pay</button><button data-p>Google Pay</button><button data-p>Carte bancaire</button><button data-p>Wero</button></div>', '<div class="pay"><button class="ap" data-p>Confirmer le rendez-vous</button></div>');
        rep('<div class="recap" style="margin:8px 0"><b>Acompte – ${esc(s.name)}</b><br>${fmtEur(depOfSvc(s))}<br><span class="muted">${esc(depositLine({ price: body.price }))}</span></div>', '<div class="recap" style="margin:8px 0"><b>${esc(s.name)}</b><br>${capFirst(longDate(body.date))} à ${hhmm(body.start)}<br><span class="muted">Règlement sur place</span></div>');
        rep('${body.packId ? "part" : "et le reçu Stripe partent"}', '${body.packId ? "part" : "part"}');
        rep('<h3>Ajouter à mon agenda</h3><div class="acts"><a href="#" id="d-ics">', '${window.__KRlastDep ? `<div class="card" style="margin:12px 0;border:2px solid var(--gold)"><b>Acompte à régler : ${fmtEur(window.__KRlastDep.dep)}</b><p class="muted" style="margin:6px 0 10px">Votre rendez-vous est réservé. Réglez l’acompte maintenant par carte, Apple Pay ou Google Pay sur la page sécurisée Stripe de votre pro (saisissez ${fmtEur(window.__KRlastDep.dep)}).</p><a class="btn" href="${esc(window.__KRlastDep.link)}" target="_blank" rel="noopener">Payer l’acompte de ${fmtEur(window.__KRlastDep.dep)}</a></div>` : ""}<h3>Ajouter à mon agenda</h3><div class="acts"><a href="#" id="d-ics">');
        rep(': `Pour déplacer ou annuler votre rendez-vous, faites-le <b>au moins ${CANCEL_HOURS} h à l’avance</b> : passé ce délai, l’acompte de ${fmtEur(depOfSvc(s))} est perdu.`}', ': `Pour déplacer ou annuler votre rendez-vous, faites-le <b>au moins ${CANCEL_HOURS} h à l’avance</b>${window.__KRlastDep ? ` : passé ce délai, l’acompte de ${fmtEur(window.__KRlastDep.dep)} est perdu` : ""}.`}');
        rep('<span class="muted">Règlement sur place</span></div>', '<span class="muted">${window.__KRpay && depOfSvc(s) > 0 && !body.packId ? `Acompte de ${fmtEur(depOfSvc(s))} à régler juste après (page sécurisée Stripe), le reste sur place` : "Règlement sur place"}</span></div>');
        reRep(/const DEPOSIT = \d+;/, 'const DEPOSIT = 0;');
        // Installation sur le téléphone (vraie appli : écran d'accueil iPhone, invite d'installation Android)
        rep("phone.querySelectorAll('[data-install]').forEach((btn) => btn.onclick = () => {", "phone.querySelectorAll('[data-install]').forEach((btn) => btn.onclick = async () => { if (window.__bip) { const e = window.__bip; window.__bip = null; e.prompt(); try { await e.userChoice; } catch (x) { /* */ } return; }");
        rep(' Dans cette démo l’installation n’est pas possible : elle marchera une fois en ligne sur le site.', '');
        rep('</head>', `<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="${html(nom).slice(0, 20)}"><link rel="apple-touch-icon" href="${T.start === 'pro' ? '/icon-pro-180.png' : '/icon-client-180.png'}"><link rel="icon" href="/favicon.png">${T.start === 'pro' ? '<link rel="manifest" href="/manifest-pro.webmanifest">' : ''}<script>addEventListener('beforeinstallprompt',(e)=>{e.preventDefault();window.__bip=e});if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});<\/script>\n</head>`);
        rep('Choisissez votre prestation puis votre créneau. Un acompte réglé par carte, Apple Pay ou Google Pay confirme la réservation ; il est déduit du prix.', 'Choisissez votre prestation puis votre créneau. Le règlement se fait sur place.');
        rep('<br><span class="muted">À régler maintenant : acompte de ${DEPOSIT} €</span>', '');
      }
    // 7. Ouvre directement l'espace pro après la création du compte
      if (T.start === 'site') rep('</body>', `<style>#mA,.demo-switch{display:none!important}</style>\n</body>`);
      if (T.start === 'pro') rep('</body>', `<script>addEventListener('load',()=>setTimeout(()=>{const b=document.getElementById('mA');if(b)b.click();const p=document.getElementById('dl-p'),f=document.getElementById('dlogin');if(p&&f){p.value='kroma';f.requestSubmit()}},350))<\/script>\n</body>`);
      return s;
    }

    // 1. Prestations, couleurs, horaires, tarifs, données de démonstration
    const svcs = [];
    cats.forEach((c, ci) => (c.l || []).forEach((p, i) => svcs.push({ id: `c${ci}-${i}`, cat: c.t, name: p.n, tarif: p.n, duration: Math.max(5, +p.d || 30), price: eur(p.p), info: durTxt(+p.d || 30), desc: p.desc || `${p.n}. Comptez environ ${durTxt(+p.d || 30)}.` })));
    reRep(/const SERVICES = \[[\s\S]*?\n\];/, 'const SERVICES = ' + JSON.stringify(svcs).replace(/</g, '\\u003c') + ';');
    reRep(/const COLORS = \{[\s\S]*?\n\};\nfunction colorKey\(serviceId\) \{[\s\S]*?\n\}/,
      'const COLORS = ' + JSON.stringify(Object.fromEntries(cats.map((c, ci) => ['c' + ci, { bg: PAL[ci % PAL.length], fg: '#fff', label: c.t }]))) +
      ';\nfunction colorKey(serviceId) { const m = /^c(\\d+)-/.exec(serviceId || \'\'); return m && COLORS[\'c\' + m[1]] ? \'c\' + m[1] : Object.keys(COLORS)[0]; }');
    const H = {};
    (T.hours || []).forEach((h, i) => { if (!h || !h.open) return; const w = (i + 1) % 7; const r = [[toMin(h.a), toMin(h.b)], [toMin(h.c), toMin(h.d)]].filter(([a, b]) => b > a); if (r.length) H[w] = r; });
    reRep(/const HOURS = \{[\s\S]*?\n\};/, 'const HOURS = ' + JSON.stringify(H) + ';');
    reRep(/const EXTRA_HOURS = \{[^\n]*\};/, 'const EXTRA_HOURS = {};');
    reRep(/const PRESSO_HOURS = \{[\s\S]*?\]\] \};/, 'const PRESSO_HOURS = {};');
    reRep(/const SEANCES = \[[^\n]*\];/, 'const SEANCES = [];');
    reRep(/let SVC_RES = \{[^\n]*\};/, 'let SVC_RES = {};');
    const tarifs = cats.map((c) => ({ titre: c.t, lignes: c.l.map((p) => ({ libelle: p.n, detail: durTxt(+p.d || 30), prix: eur(p.p) })) }));
    reRep(/const tarifs = \{ sections: \[[\s\S]*?\]\.map\(\(s\) => \(\{ titre: s\.titre, lignes: s\.lignes\.map\(\(\[libelle, detail, prix\]\) => \(\{ libelle, detail, prix \}\)\) \}\)\) \};/,
      'const tarifs = { sections: ' + JSON.stringify(tarifs).replace(/</g, '\\u003c') + ' };');
    // agenda vide : un nouveau compte démarre sans rendez-vous
    reRep(/openings: \[\{ id: id\(\), date: biz\[0\][^\n]*\],/, 'openings: [],');
    reRep(/closures: \[\{ id: biz\[8\][^\n]*\],/, 'closures: [],');
    const norm = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const imp = (T.imported || []).slice(0, 3000).map((x, i) => {
      const parts = String(x.title || '').split(/\s+[-–·|]\s+|\s*·\s*/).map((y) => y.trim()).filter(Boolean);
      const sv = svcs.find((v) => parts.some((pp) => norm(pp).includes(norm(v.name)) || norm(v.name).includes(norm(pp)) && pp.length > 3)) || null;
      const who = parts.filter((pp) => !sv || !(norm(pp).includes(norm(sv.name)) || norm(sv.name).includes(norm(pp)))).join(' ') || 'Client';
      const [first, ...last] = who.split(/\s+/);
      const d = Math.max(5, +x.dur || (sv ? sv.duration : 60));
      return { id: 'imp' + i, date: x.date, start: x.start, end: x.start + d, serviceId: sv ? sv.id : (svcs[0] ? svcs[0].id : ''), serviceName: sv ? sv.name : (x.title || 'Rendez-vous'), price: sv ? sv.price : '',
        firstName: first || '', lastName: last.join(' '), name: who, phone: x.phone || '', note: x.note || '', status: 'confirmed', source: 'import', createdAt: Date.now(), accepted: { at: Date.now() } };
    }).filter((b) => /^\d{4}-\d{2}-\d{2}$/.test(b.date) && b.start >= 0 && b.start < 1440);
    reRep(/bookings: \[\n[\s\S]*?\n    \],\n  \};/, 'bookings: ' + JSON.stringify(imp).replace(/</g, '\\u003c') + ',\n  };');
    reRep(/\/\/ Historique fictif sur 4 mois pour les statistiques\n  \(\(\) => \{/, '// Historique : aucun pour un nouveau compte\n  (() => { return;');

    // 2. Textes et images du site (écran « Mon site » prérempli)
    const P = T.photos || [], firstCat = cats[0] || { t: 'Mes prestations' };
    const siteEdit = { heroEyebrow: sous || cityOnly, heroTitle: nom, heroLead: T.slogan || '', chips: cats.map((c) => c.t).join(', '),
      aboutTitle: T.aboutTitle || `À propos`, aboutText: T.about || T.slogan || '', engage: T.engage || 'Un accueil attentif, des produits de qualité et le respect strict des règles d’hygiène.',
      adresse: adr, ville, tel, seoTitle: [nom, sous || cityOnly].filter(Boolean).join(' · '), seoDesc: ((T.slogan || '') + ' Réservation en ligne 24 h/24.').trim() };
    { const ig = String(T.ig || '').trim().replace(/^@/, ''); if (ig) siteEdit.soc = { instagram: /^https?:\/\//.test(ig) ? ig : 'https://www.instagram.com/' + ig.replace(/^.*instagram\.com\//, '').replace(/\/$/, '') }; }
    if (P[0]) siteEdit.heroImg = P[0];
    if (P[1]) siteEdit.aboutImg = P[1];
    if (P.length > 2) siteEdit.gallery = P.slice(2);
    reRep(/const SITE_EDIT = \{\};/, 'const SITE_EDIT = ' + JSON.stringify(siteEdit).replace(/</g, '\\u003c') + ';');

    // 3. Pages du site : accueil générique et une page de présentation par catégorie (sans prix : les prix sont dans Tarifs)
    const pages = cats.map((c, ci) => ({ key: 'p' + ci, t: c.t, txt: c.txt || '', photos: c.photos || [] }));
    const pagesJs = `
const KT_PAGES = ${JSON.stringify(pages).replace(/</g, '\\u003c')};
const KT_SANTE = ${T.sante ? 'true' : 'false'};
(() => {
  const e = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ktTxt = (p) => { const k = (SITE_EDIT.kedit || {})[p.key]; return k && typeof k.txt === 'string' ? k.txt : p.txt; };
  const ktPh = (p) => { const k = (SITE_EDIT.kedit || {})[p.key]; return k && k.img ? [k.img].concat((p.photos || []).slice(1)) : (p.photos || []); };
  const paras = (t) => String(t || '').split(/\\n\\s*\\n|\\n/).map((x) => x.trim()).filter(Boolean).map((x) => '<p>' + e(x) + '</p>').join('');
  delete SITE_VIEWS.ongles; delete SITE_VIEWS.pressotherapie;
  SITE_VIEWS.accueil = () => \`<section class="view">
  <div class="hero"><div class="txt"><span class="eyebrow">\${e(SITE_EDIT.heroEyebrow)}</span><h1>\${e(SITE_EDIT.heroTitle)}</h1><span class="bar" aria-hidden="true"></span>
    <p class="lead">\${e(SITE_EDIT.heroLead)}</p><div class="chips">\${String(SITE_EDIT.chips || '').split(',').map((c) => c.trim()).filter(Boolean).map((c) => '<span class="chip">' + e(c) + '</span>').join('')}</div>
    <div class="btns"><a class="btn" href="#reserver">Prendre rendez-vous</a><a class="btn ghost" href="#honoraires">Voir les tarifs</a></div></div>
    \${SITE_EDIT.heroImg ? '<figure><img src="' + SITE_EDIT.heroImg + '" alt="Photo de ' + e(SITE_EDIT.heroTitle) + '"></figure>' : ''}</div>
  \${(SITE_EDIT.aboutText || profilCard('inner')) ? '<div class="block"><div class="two">' + (SITE_EDIT.aboutImg ? '<img src="' + SITE_EDIT.aboutImg + '" alt="Photo à propos">' : '') + '<div style="display:grid;gap:14px;align-content:start"><span class="eyebrow">À propos</span>' + (SITE_EDIT.aboutTitle ? '<h2>' + e(SITE_EDIT.aboutTitle) + '</h2>' : '') + (SITE_EDIT.aboutText ? '<p class="lead">' + e(SITE_EDIT.aboutText) + '</p>' : '') + (profilCard('inner') ? '<div class="profil-c">' + profilCard('inner') + '</div>' : '') + '</div></div></div>' : ''}
  <div class="block"><span class="eyebrow">Mes prestations</span><h2>Ce que je vous propose</h2><div class="cards">\${KT_PAGES.map((p) => '<a class="card" href="#' + p.key + '" style="text-decoration:none;color:inherit">' + (ktPh(p)[0] ? '<img src="' + ktPh(p)[0] + '" alt="' + e(p.t) + '">' : '') + '<div class="in"><h3>' + e(p.t) + '</h3><p>' + e(String(ktTxt(p) || '').slice(0, 140)) + (String(ktTxt(p) || '').length > 140 ? '…' : '') + '</p><span class="btn small ghost" style="justify-self:start">Découvrir</span></div></a>').join('')}</div></div>
  <!--kr-plus-->
  \${(SITE_EDIT.gallery || []).length ? '<div class="block"><span class="eyebrow">Réalisations</span><div class="gallery">' + SITE_EDIT.gallery.map((u, i) => '<img src="' + u + '" alt="Réalisation ' + (i + 1) + '">').join('') + '</div></div>' : ''}
  <div id="kr-rv">\${typeof krReviewsBlock === 'function' ? krReviewsBlock() : ''}</div>
  <div class="block engage"><span class="eyebrow">Mon engagement</span><p class="lead" style="color:var(--ink)">\${e(SITE_EDIT.engage)}</p></div>
</section>\`;
  KT_PAGES.forEach((p) => { SITE_VIEWS[p.key] = () => \`<section class="view"><div class="hero"><div class="txt"><span class="eyebrow">\${e(SITE_EDIT.heroTitle)}</span><h1>\${e(p.t)}</h1><span class="bar" aria-hidden="true"></span>\${paras(ktTxt(p)) || '<p class="lead">Présentation à compléter dans Plus › Mon site.</p>'}
    <div class="btns"><a class="btn" href="#reserver">Prendre rendez-vous</a><a class="btn ghost" href="#honoraires">Voir les tarifs</a></div></div>\${ktPh(p)[0] ? '<figure><img src="' + ktPh(p)[0] + '" alt="' + e(p.t) + '"></figure>' : ''}</div>
    \${ktPh(p).length > 1 ? '<div class="block"><div class="gallery">' + ktPh(p).slice(1).map((u, i) => '<img src="' + u + '" alt="' + e(p.t) + ' ' + (i + 2) + '">').join('') + '</div></div>' : ''}</section>\`; });
  // pages ajoutées par le pro dans Plus › Mon site (spécialité, cabinet, offre…)
  window.ktSync = () => { const xp = (SITE_EDIT.xpages || []).filter((x) => x && String(x.t || '').trim());
    Object.keys(SITE_VIEWS).filter((k) => /^x\d+$/.test(k)).forEach((k) => delete SITE_VIEWS[k]);
    xp.forEach((x, i) => { SITE_VIEWS['x' + i] = () => \`<section class="view"><div class="hero"><div class="txt"><span class="eyebrow">\${e(SITE_EDIT.heroTitle)}</span><h1>\${e(x.t)}</h1><span class="bar" aria-hidden="true"></span>\${paras(x.txt) || ''}
      <div class="btns"><a class="btn" href="#reserver">Prendre rendez-vous</a><a class="btn ghost" href="#honoraires">Voir les tarifs</a></div></div></div></section>\`; });
    const nav = document.getElementById('nav'); if (!nav) return; nav.querySelectorAll('[data-xp]').forEach((a) => a.remove());
    const before = nav.querySelector('[data-page="honoraires"]');
    xp.forEach((x, i) => { const a = document.createElement('a'); a.href = '#x' + i; a.dataset.page = 'x' + i; a.dataset.xp = '1'; a.textContent = String(x.t).slice(0, 40); nav.insertBefore(a, before); }); };
  try { window.ktSync(); } catch (x) { /* */ }
})();
`;
    reRep(/\nfunction sitePage\(p\) \{/, '\n' + pagesJs + (T.real && window.__KR_LAYER ? window.__KR_LAYER : '') + 'function sitePage(p) { try { window.ktSync && window.ktSync(); } catch (x) { /* */ }');

    // agenda ouvert en ligne sur tous les horaires dès le départ ; vocabulaire de l'agenda sans « ongles »
    reRep(/settings: \{ autoOpen: false,/, 'settings: { autoOpen: true,');
    rep("'ongles ouverts en ligne (tous vos horaires)'", "'ouvert en ligne (tous vos horaires)'");
    rep("'ongles en ligne : '", "'en ligne : '");
    rep("'ongles fermés en ligne'", "'fermé en ligne'");
    rep('Ouvrir tous mes horaires ongles', 'Ouvrir tous mes horaires en ligne');
    rep('Par défaut, les ongles sont fermés en ligne.', 'Si l’ouverture automatique est coupée, rien n’est réservable en ligne.');
    rep("'Tous vos horaires ongles sont ouverts en ligne.'", "'Tous vos horaires sont ouverts en ligne.'");
    rep("'Ongles fermés en ligne, sauf les créneaux que vous ouvrez.'", "'Fermé en ligne, sauf les créneaux que vous ouvrez.'");
    reRep(/\['ongles', 'Ongles'\], \['pressotherapie', 'Presso'\], /, cats.map((c, ci) => `['p${ci}', '${js(c.t).slice(0, 18)}'], `).join(''));
    rep('<meta name="description" content="Démo complète d\'un institut d\'ongles', '<meta name="description" content="' + html(nom));

    // 4. En-tête, menu, pied de page du site
    const logo = T.logo ? `<img src="${T.logo}" alt="" style="height:34px;width:auto;max-width:60px;object-fit:contain;vertical-align:middle;margin-right:8px;border-radius:6px">` : '';
    reRep(/<a class="brand" href="#" data-page="accueil"><b>Bella Nails Concept<\/b><small>by Isabelle · Paucourt<\/small><\/a>/,
      `<a class="brand" href="#" data-page="accueil"><b>${logo}${html(nom)}</b><small>${html(sous || cityOnly)}</small></a>`);
    reRep(/<nav class="main" id="nav">[\s\S]*?<\/nav>/, `<nav class="main" id="nav"><a href="#accueil" data-page="accueil">Accueil</a>${cats.map((c, ci) => `<a href="#p${ci}" data-page="p${ci}">${html(c.t)}</a>`).join('')}<a href="#honoraires" data-page="honoraires">Tarifs</a><a href="#contact" data-page="contact">Contact</a><a href="/compte">Mon espace client</a><a class="rdv" href="#reserver" data-page="rdv" aria-current="page">Réserver</a></nav>`);
    rep('<span class="eyebrow">Honoraires</span><h1>Tarifs</h1><p class="muted">Page Honoraires du site : elle suit les tarifs modifiés dans l’agenda d’Isabelle (Plus → Tarifs).</p>', '<span class="eyebrow">Tarifs</span><h1>Tarifs</h1>');
    const review = /^https:\/\//.test(T.review || '') ? T.review : '';
    reRep(/<a class="gbtn" href="https:\/\/search\.google\.com\/local\/writereview\?placeid=[^"]*" target="_blank" rel="noopener">★ Laisser un avis Google<\/a>/, review ? `<a class="gbtn" href="${html(review)}" target="_blank" rel="noopener">★ Laisser un avis Google</a>` : '');
    reRep(/const GOOGLE_PLACE_ID = '[^']*';/, "const GOOGLE_PLACE_ID = '';");
    // page Contact : réseaux du pro seulement s'ils sont remplis, bouton d'avis seulement si son lien Google est connu
    rep('<a class="btn ghost" href="https://instagram.com/isabelletouchet" target="_blank" rel="noopener">Instagram</a>', '${[["instagram","Instagram"],["facebook","Facebook"],["tiktok","TikTok"]].map(([k,l]) => { const a = document.querySelector(`[data-social="${k}"]`); return a && !a.hidden && a.href ? `<a class="btn ghost" href="${esc(a.href)}" target="_blank" rel="noopener">${l}</a>` : ""; }).join("")}');
    rep('<a class="btn ghost" href="https://search.google.com/local/writereview?placeid=ChIJHYz8DceB70cR5yItBJ9JLQE" target="_blank" rel="noopener">★ Laisser un avis</a>', '${GOOGLE_REVIEW_URL ? `<a class="btn ghost" href="${esc(GOOGLE_REVIEW_URL)}" target="_blank" rel="noopener">★ Laisser un avis</a>` : ""}');
    reRep(/let GOOGLE_REVIEW_URL = `[^`]*`;/, 'let GOOGLE_REVIEW_URL = ' + JSON.stringify(review) + ';');

    // 5. Nom, prénom, adresse, téléphone, e-mail partout (site, agenda, SMS, e-mails, factures)
    rep(' d’Isabelle', vowel(fn) ? ` d’${js(fn)}` : ` de ${js(fn)}`);
    rep('data-install="l’Agenda Bella"', `data-install="l’agenda ${html(nom)}"`);
    rep('data-install="Bella Nails"', `data-install="${html(nom)}"`);
    rep('Agenda Bella', 'Agenda ' + js(nom));
    rep('Bella Nails Concept (Isabelle)', js(nom));
    rep('Bella Nails Concept', js(nom));
    rep('Bella Nails', js(nom));
    rep('bella-nails.concept@hotmail.com', js(mail));
    // liens et réglages propres à chaque pro (jamais ceux d'Isabelle)
    rep('bella-nails-concept.netlify.app/rdv', js(T.siteUrl || 'mon site Kroma'));
    rep('`https://bella-nails-concept.netlify.app/api/sms-rappels?cle=${A.scKey}`', '`${location.origin}/api/sms-rappels?site=${encodeURIComponent((window.__KRU || {}).slug || "")}&cle=${A.scKey}`');
    rep('@bella-nails-concept`', '@kroma`');
    rep('<p class="maj">À moins de 10 minutes en voiture de Montargis.</p>', '');
    rep('Ouvrir un créneau ongles', 'Ouvrir un créneau en ligne');
    rep('Par défaut, les ongles sont fermés en ligne.', 'Par défaut, ces créneaux sont fermés en ligne.');
    rep('rien n’est réservable en ligne pour les ongles.', 'rien n’est réservable en ligne.');
    rep('Aucune réservation en ligne ce jour-là, pressothérapie comprise.', 'Aucune réservation en ligne ce jour-là.');
    reRep(/const IAT = \(\) => A\.iaTexts \|\| \(A\.iaTexts = \[[^\n]*\]\);/, 'const IAT = () => A.iaTexts || (A.iaTexts = []);');
    reRep(/let RES = \[\{ id: 'r1', n: 'Cabine 1', q: 1 \}, \{ id: 'r2', n: 'Cabine 2', q: 1 \}, \{ id: 'r3', n: 'Bottes de pressothérapie Normatec', q: 1 \}\];/, 'let RES = ' + JSON.stringify(Array.isArray(T.res) ? T.res : []).replace(/</g, '\\u003c') + ';');
    rep("d'Isabelle", vowel(fn) ? `d'${js(fn)}` : `de ${js(fn)}`);
    rep('Isabelle', js(fn));
    rep('17 rue de la Chapelle Saint-Sépulcre, 45200 Paucourt', js([adr, ville].filter(Boolean).join(', ')));
    rep('17 rue de la Chapelle St Sépulcre<br>45200 Paucourt', html(adr) + '<br>' + html(ville));
    rep('17 rue de la Chapelle Saint-Sépulcre', js(adr));
    rep('17 rue de la Chapelle St Sépulcre', js(adr));
    rep('45200 Paucourt', js(ville));
    rep('Paucourt', js(cityOnly));
    rep('06 69 73 86 73', js(tel));
    rep('06.69.73.86.73', js(tel));
    rep('+33669738673', telIntl);
    rep('33669738673', telIntl.slice(1));

    // 6. Couleurs et polices du thème choisi
    const th = THEMES[T.theme] || THEMES.bella;
    const vars = `--bg:${th[0]};--surface:${th[1]};--ink:${th[2]};--muted:${th[3]};--line:${th[4]};--plum:${th[5]};--plum-soft:${th[6]};--gold:${th[7]};--on-plum:${th[8]};--f-display:${th[9]};--f-body:${th[10]}${/^#[0-3]/.test(th[0]) ? ';--hatch:rgba(255,255,255,.07);--ok:#7fcf9f;--ok-soft:#1d2b22;--warn:#f0a07f' : ';--hatch:color-mix(in srgb,var(--line) 70%,transparent);--ok:#2f7a4f;--ok-soft:#e5f2ea;--warn:#a14a2b'}`;
    rep('</head>', `<link href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600&family=Fraunces:opsz,wght@9..144,500&family=DM+Serif+Display&family=Syne:wght@600;700&family=Oswald:wght@500;600&display=swap" rel="stylesheet"><style id="kroma-theme">:root{${vars}}@media (prefers-color-scheme:dark){:root{${vars};color-scheme:${T.theme === 'nuit' ? 'dark' : 'light'}}}</style>\n</head>`);

    // 6 bis. Nouveau compte : aucune donnée d'exemple (compta, avis, notes de frais, prêts…)
    reRep(/immos: \[\{ id: 'im1'[^\n]*?\], charges: \[ch\(3, [^\n]*?'Logiciel, abonnement \(agenda, site\)'\)\] \};/, "immos: [], charges: [] };");
    reRep(/C\.ndf = C\.ndf \|\| \[\{ id: 'n1'[^\n]*\];/, 'C.ndf = C.ndf || [];');
    reRep(/C\.veh = C\.veh \|\| \{ cv: 4, mode: 'bareme', trips: \[[^\n]*\] \};/, "C.veh = C.veh || { cv: 4, mode: 'bareme', trips: [] };");
    reRep(/C\.loans = C\.loans \|\| \[\{ id: 'l1'[^\n]*\];/, 'C.loans = C.loans || [];');
    reRep(/C\.prev = C\.prev \|\| \{ y: String\(Number\(t\.slice\(0, 4\)\) - 1\), rec: 31250, dep: 9840,/, 'C.prev = C.prev || { y: String(Number(t.slice(0, 4)) - 1), rec: 0, dep: 0,');
    reRep(/C\.tres = C\.tres \|\| \{ solde: 3000, n: 6 \};/, 'C.tres = C.tres || { solde: 0, n: 6 };');
    rep("if (!V.odo[yr] && yr === now().date.slice(0, 4) && !V._seeded)", "if (false)"); // pas de compteur kilométrique d'exemple
    rep("weeks[m] = { l0: 10 + (k % 3), l1: 3, l2: 0, l3: k % 2 ? 2 : 1, l4: 4 };", "void m;"); // pas de semaines de linge d'exemple
    reRep(/const REVIEWS = \[[^\n]*\];/, 'const REVIEWS = [];');
    reRep(/const DEMO_RATINGS = \{[^\n]*\};/, 'const DEMO_RATINGS = {};');
    if (T.real) {
      // Hooks de la version en ligne (données enregistrées)
      reRep(/  const A = \{ tab: 'jour', day: now\(\)\.date, services: \[\], data: null, add: \{\}, openDay: null \};/, "  const A = { tab: 'jour', day: now().date, services: [], data: null, add: {}, openDay: null };\n  if (window.__KRS && window.__KRS.A) Object.assign(A, window.__KRS.A); window.__KA = A;");
      reRep(/  \/\/ Barre des jours : on garde la position/, '  window.__Krefresh = refresh;\n  // Barre des jours : on garde la position');
      reRep(/    o\.querySelectorAll\('\[data-p\]'\)\.forEach\(\(b\) => b\.onclick = \(\) => \{\n      o\.remove\(\);\n      if \(!DEMO\.booking\.free\(body\)\) return resolve\(\{ error: 'Ce créneau vient d’être pris, merci d’en choisir un autre\.', status: 409 \}\);\n      DEMO\.booking\.create\(body\); resolve\(\{\}\);/,
        "    o.querySelectorAll('[data-p]').forEach((b) => b.onclick = async () => {\n      b.disabled = true; b.textContent = 'Enregistrement…';\n      const kr = window.__KRbook ? await window.__KRbook(body) : { ok: true };\n      o.remove();\n      if (!kr.ok) return resolve({ error: kr.error, status: 409 });\n      DEMO.booking.create(body); resolve({});");
      rep('<h3>Paiement sécurisé</h3><p class="muted">Simulation de la page Stripe : aucun débit dans la démo. Reçu envoyé à ${esc(body.email)}.</p>', '<h3>Confirmer votre rendez-vous</h3>');
      rep('<div class="pay"><button class="ap" data-p>Apple Pay</button><button data-p>Google Pay</button><button data-p>Carte bancaire</button><button data-p>Wero</button></div>', '<div class="pay"><button class="ap" data-p>Confirmer le rendez-vous</button></div>');
      rep('<div class="recap" style="margin:8px 0"><b>Acompte – ${esc(s.name)}</b><br>${fmtEur(depOfSvc(s))}<br><span class="muted">${esc(depositLine({ price: body.price }))}</span></div>', '<div class="recap" style="margin:8px 0"><b>${esc(s.name)}</b><br>${capFirst(longDate(body.date))} à ${hhmm(body.start)}<br><span class="muted">Règlement sur place</span></div>');
      rep('${body.packId ? "part" : "et le reçu Stripe partent"}', '${body.packId ? "part" : "part"}');
      rep('<h3>Ajouter à mon agenda</h3><div class="acts"><a href="#" id="d-ics">', '${window.__KRlastDep ? `<div class="card" style="margin:12px 0;border:2px solid var(--gold)"><b>Acompte à régler : ${fmtEur(window.__KRlastDep.dep)}</b><p class="muted" style="margin:6px 0 10px">Votre rendez-vous est réservé. Réglez l’acompte maintenant par carte, Apple Pay ou Google Pay sur la page sécurisée Stripe de votre pro (saisissez ${fmtEur(window.__KRlastDep.dep)}).</p><a class="btn" href="${esc(window.__KRlastDep.link)}" target="_blank" rel="noopener">Payer l’acompte de ${fmtEur(window.__KRlastDep.dep)}</a></div>` : ""}<h3>Ajouter à mon agenda</h3><div class="acts"><a href="#" id="d-ics">');
      rep(': `Pour déplacer ou annuler votre rendez-vous, faites-le <b>au moins ${CANCEL_HOURS} h à l’avance</b> : passé ce délai, l’acompte de ${fmtEur(depOfSvc(s))} est perdu.`}', ': `Pour déplacer ou annuler votre rendez-vous, faites-le <b>au moins ${CANCEL_HOURS} h à l’avance</b>${window.__KRlastDep ? ` : passé ce délai, l’acompte de ${fmtEur(window.__KRlastDep.dep)} est perdu` : ""}.`}');
      rep('<span class="muted">Règlement sur place</span></div>', '<span class="muted">${window.__KRpay && depOfSvc(s) > 0 && !body.packId ? `Acompte de ${fmtEur(depOfSvc(s))} à régler juste après (page sécurisée Stripe), le reste sur place` : "Règlement sur place"}</span></div>');
      reRep(/const DEPOSIT = \d+;/, 'const DEPOSIT = 0;');
      // Installation sur le téléphone (vraie appli : écran d'accueil iPhone, invite d'installation Android)
      rep("phone.querySelectorAll('[data-install]').forEach((btn) => btn.onclick = () => {", "phone.querySelectorAll('[data-install]').forEach((btn) => btn.onclick = async () => { if (window.__bip) { const e = window.__bip; window.__bip = null; e.prompt(); try { await e.userChoice; } catch (x) { /* */ } return; }");
      rep(' Dans cette démo l’installation n’est pas possible : elle marchera une fois en ligne sur le site.', '');
      rep('</head>', `<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="${html(nom).slice(0, 20)}"><link rel="apple-touch-icon" href="${T.start === 'pro' ? '/icon-pro-180.png' : '/icon-client-180.png'}"><link rel="icon" href="/favicon.png">${T.start === 'pro' ? '<link rel="manifest" href="/manifest-pro.webmanifest">' : ''}<script>addEventListener('beforeinstallprompt',(e)=>{e.preventDefault();window.__bip=e});if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});<\/script>\n</head>`);
      rep('Choisissez votre prestation puis votre créneau. Un acompte réglé par carte, Apple Pay ou Google Pay confirme la réservation ; il est déduit du prix.', 'Choisissez votre prestation puis votre créneau. Le règlement se fait sur place.');
      rep('<br><span class="muted">À régler maintenant : acompte de ${DEPOSIT} €</span>', '');
    }

    // 7. Annuaire Kroma (recherche des clients) : le nouveau pro y figure ; accès à son site depuis l'espace pro
    const cp = (ville.match(/\d{5}/) || [''])[0];
    reRep(/\{ id: 'bella', own: true, n: '[^']*', m: '[^']*', tags: '[^']*', v: '[^']*', cp: '[^']*', d: '[^']*', c: '#6e2a62' \}/,
      `{ id: 'moi', own: true, n: '${js(nom)}', m: '${js(sous.split('·')[0].trim() || (cats[0] ? cats[0].t : ''))}', tags: '${js(cats.map((c) => c.t + ' ' + c.l.map((x) => x.n).join(' ')).join(' ').toLowerCase())}', v: '${js(cityOnly)}', cp: '${js(cp)}', d: '${js(T.slogan || '')}', c: '${th[5]}' }`);
    rep('<button type="button" id="mC" class="on">Site · Réserver</button>', '<button type="button" id="mC" class="on">🌐 Mon site client</button>');

    // 7. Ouvre directement l'espace pro après la création du compte
    if (T.start === 'site') rep('</body>', `<style>#mA,.demo-switch{display:none!important}</style>\n</body>`);
    if (T.start === 'pro') rep('</body>', `<script>addEventListener('load',()=>setTimeout(()=>{const b=document.getElementById('mA');if(b)b.click();const p=document.getElementById('dl-p'),f=document.getElementById('dlogin');if(p&&f){p.value='kroma';f.requestSubmit()}},350))<\/script>\n</body>`);
    return s;
  }
  window.KromaBuild = { build };
})();
