// Kroma : ce que Claude prépare pour l'éditeur. Rien ne part et rien ne change sans la validation de l'administrateur dans la console.
// props/{id} : kind, state (attente | envoi | fait | refuse | remplace, et pour un bug : attente | pret | accepte | corrige | refuse), cible, qui, to, subject, text, data, at
import { orderKit } from './order.mjs';
import { mailKit } from './mail.mjs';
import { pushTo, KROMA } from './push.mjs';
const BASE = 'https://firestore.googleapis.com/v1/projects/kroma-beta/databases/(default)/documents';
const PUBLIC = 'contact@kromapp.fr', ADMIN = 'loic77460@live.fr', te = new TextEncoder();
export const MOISC = [0, 1, 3, 6, 12], STATUTS = ['ok', 'perturbe', 'panne'];
export const ligne = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
export const bloc = (s, n) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, n);
export const mailOk = (m) => /^[^@\s<>",;]+@[^@\s<>",;]+\.[^@\s<>",;]{2,}$/.test(m) && m.length < 200;
export const okId = (s) => /^p[0-9a-f]{32}$/.test(String(s || ''));
const nid = (p) => p + crypto.randomUUID().replace(/-/g, '');
export const cle = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', te.encode(s)))].slice(0, 16).map((x) => x.toString(16).padStart(2, '0')).join('');
export const paris = (t = Date.now()) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(t)).map((x) => [x.type, x.value])); return { date: `${p.year}-${p.month}-${p.day}`, dt: `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}` }; };
export const jourPlus = (n) => paris(Date.now() + n * 864e5).date;
export const noter = (K, txt, qui = 'claude') => K.fsSet('claudelog/' + nid('l'), { txt: ligne(txt, 200), qui, at: Date.now() }).catch(() => {});
const err = (m, code = 400) => Object.assign(new Error(m), { code, net: true });
const lit = (s, d) => { try { return JSON.parse(s) ?? d; } catch (e) { return d; } };

// Requête Firestore qui ne rapporte que les champs demandés
export async function requete(K, coll, champs, plus = {}) { const r = await fetch(`${BASE}:runQuery`, { method: 'POST', headers: { Authorization: 'Bearer ' + await K.saToken(), 'content-type': 'application/json' }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: coll }], select: { fields: champs.map((f) => ({ fieldPath: f })) }, limit: 2000, ...plus } }) });
  if (!r.ok) throw new Error('requête ' + coll); return (await r.json()).filter((x) => x.document).map((x) => ({ ...K.fields(x.document), id: x.document.name.split('/').pop() })); }

// ---------- Messages reçus ----------
const court = (s, n = 160) => ligne(s, n);
export async function boites(K) {
  const [P, V, E] = await Promise.all([K.fsLast('support', 200), K.fsLast('messages', 200), K.fsLast('inbox', 200)]);
  const pros = P.filter((x) => (x.msgs || []).length && !(x.trash && x.trashN >= x.msgs.length)).map((x) => { const m = x.msgs.at(-1); return { boite: 'pro', id: x.id, qui: x.nom || x.slug || 'Compte pro', date: m.at, texte: m.txt || '', attend: m.from === 'pro' }; });
  const vis = V.filter((x) => !x.trash && x.job !== 'Métier à ajouter').map((x) => ({ boite: 'visiteur', id: x.id, qui: x.mail || '', metier: x.job || '', date: paris(+x.at || 0).dt, texte: x.text || '', attend: !x.done && !x.reply }));
  const mails = E.filter((x) => !x.trash).map((x) => ({ boite: 'email', id: x.id, qui: x.name || x.from || '', adresse: x.from || '', objet: x.subject || '', date: paris(+x.at || 0).dt, texte: x.text || '', attend: !x.done && !x.reply, auto: !!x.auto }));
  return [...pros, ...vis, ...mails];
}
const BOITE = { pro: ['support', 'rep_pro'], visiteur: ['messages', 'rep_vis'], email: ['inbox', 'rep_mail'] };
export const idDoc = (s) => /^[A-Za-z0-9_-]{4,128}$/.test(String(s || ''));
export async function conversation(K, boite, id) { if (!BOITE[boite] || !idDoc(id)) return null; const d = await K.fsGet(`${BOITE[boite][0]}/${id}`); if (!d) return null;
  if (boite === 'pro') return { boite, id, qui: d.nom || d.slug || 'Compte pro', site: d.slug || '', n: (d.msgs || []).length, messages: (d.msgs || []).slice(-30).map((m) => ({ de: m.from === 'pro' ? 'pro' : 'kroma', date: m.at, texte: m.txt })) };
  const m = [{ de: boite, date: paris(+d.at || 0).dt, texte: d.text || '' }]; if (d.reply) m.push({ de: 'kroma', date: paris(+d.repliedAt || 0).dt, texte: d.reply });
  return boite === 'visiteur' ? { boite, id, qui: d.mail || '', metier: d.job || '', to: d.mail || '', objet: 'Votre question à Kroma', n: d.reply ? 1 : 0, messages: m } : { boite, id, qui: d.name || d.from || '', adresse: d.from || '', objetRecu: d.subject || '', to: d.from || '', objet: /^re\s*:/i.test(d.subject || '') ? d.subject : 'Re: ' + (d.subject || 'votre message'), autreAdresse: d.rep || '', pieces: lit(d.att, []).map((a) => a.n), n: d.reply ? 1 : 0, messages: m }; }

// ---------- Préparer ----------
export async function proposer(env, K, p) {
  const att = await K.fsWhere('state', 'attente', 'props'); if (att.length >= 60) throw err('Il y a déjà 60 propositions en attente : elles doivent être traitées avant.');
  if (p.cible) for (const x of att.filter((y) => y.cible === p.cible && y.kind === p.kind)) await K.fsEdit('props/' + x.id, (d) => (d.state === 'attente' ? { state: 'remplace', doneAt: Date.now() } : null));
  const id = nid('p'); await K.fsSet('props/' + id, { state: 'attente', cible: '', qui: '', to: '', subject: '', text: '', data: '{}', n: 0, at: Date.now(), ...p });
  const rest = att.filter((x) => !(p.cible && x.cible === p.cible && x.kind === p.kind)).length + 1;
  await pushTo(env, KROMA, { title: rest > 1 ? `✨ ${rest} choses à valider` : '✨ Claude a préparé quelque chose', body: `${LIB[p.kind] || 'Proposition'}${p.qui ? ' : ' + p.qui : ''}`, url: '/console?aller=claude', tag: 'claude' });
  return id;
}
export const LIB = { rep_pro: 'Réponse à un pro', rep_vis: 'Réponse à un visiteur', rep_mail: 'Réponse à un e-mail', mail: 'E-mail à un pro', code: 'Code d’invitation', annonce: 'Annonce', statut: 'Page de statut', bug: 'Problème signalé' };
export async function preparerReponse(env, K, { boite, id, texte }) { const c = await conversation(K, boite, id); if (!c) throw err('Conversation introuvable', 404); const t = bloc(texte, 6000); if (t.length < 2) throw err('Réponse vide');
  if (boite !== 'pro' && !mailOk(c.to)) throw err('Cette personne n’a pas laissé d’adresse valable'); const L = c.messages.at(-1);
  return proposer(env, K, { kind: BOITE[boite][1], cible: `${boite}:${id}`, qui: ligne(c.qui, 80), to: boite === 'pro' ? '' : c.to, subject: boite === 'pro' ? '' : ligne(c.objet, 150), text: t, n: c.n, data: JSON.stringify({ recu: bloc((c.messages.filter((m) => m.de !== 'kroma').at(-1) || L).texte, 1500) }) }); }

// ---------- E-mail au nom de Kroma ----------
export async function envoyerMail(env, K, { to, name, subject, text, quote, inbox }) {
  if (!env.BREVO_API_KEY || !env.MAIL_FROM) throw err('Envoi d’e-mails pas encore configuré dans Cloudflare', 503);
  if (String(env.MAIL_FROM).trim().toLowerCase() === ADMIN) throw err('L’adresse d’envoi réglée dans Cloudflare (MAIL_FROM) est ton adresse personnelle. Remplace-la par contact@kromapp.fr.', 409);
  const M = mailKit(env), q = quote ? `<div style="border-left:3px solid #d9d7f3;padding:2px 0 2px 12px;margin:18px 0 0;color:#6b7080;font-size:14px">Votre message :<br>${M.para(quote)}</div>` : '';
  await M.send(to, String(name || '').slice(0, 80), subject, M.layout({ pro: 'L’équipe Kroma', title: '', text: M.para(text) + q, btn: '', url: '', foot: `Pour nous répondre, répondez à cet e-mail ou écrivez à ${PUBLIC}.` }), PUBLIC);
  const at = Date.now(); if (inbox) await K.fsPatch('inbox/' + inbox, { done: true, read: true, reply: text.slice(0, 8000), repliedAt: at }).catch(() => {});
  await K.fsSet('sentbox/s' + crypto.randomUUID().replace(/-/g, ''), { to, name: String(name || '').slice(0, 80), subject, text, at }).catch(() => {}); // l'e-mail est parti : une panne ici ne doit pas faire croire le contraire
  return at;
}

// ---------- Page de statut ----------
export async function statut(K) { const d = await K.fsGet('srvconf/statut'); return { etat: d && STATUTS.includes(d.etat) ? d.etat : 'ok', texte: (d && d.texte) || '', at: (d && +d.at) || 0, hist: lit(d && d.hist, []) }; }
export async function mettreStatut(K, etat, texte) {
  if (!STATUTS.includes(etat)) throw err('État inconnu'); const t = bloc(texte, 400); if (etat !== 'ok' && t.length < 5) throw err('Explique le problème en une phrase'); const s = await statut(K), now = Date.now();
  let H = s.hist; if (etat !== 'ok') { if (s.etat === 'ok') H = [{ d: now, f: 0, e: etat, t }, ...H]; else if (H[0]) H = [{ ...H[0], e: etat, t }, ...H.slice(1)]; } else if (s.etat !== 'ok' && H[0]) H = [{ ...H[0], f: now, ...(t ? { r: t } : {}) }, ...H.slice(1)];
  await K.fsSet('srvconf/statut', { etat, texte: etat === 'ok' ? '' : t, at: now, hist: JSON.stringify(H.slice(0, 20)) });
  // Même information en bandeau dans l'espace des pros, retirée quand c'est réglé
  await annonces(K, (L) => { const R = L.filter((a) => a.st !== 1); return etat === 'ok' ? R : [{ t: 'Problème connu, on s’en occupe', m: t, type: 'panne', fin: jourPlus(30), cible: 'Toutes les abonnées', at: paris().date, ou: 'pro', st: 1 }, ...R]; });
  await noter(K, etat === 'ok' ? 'Statut : tout fonctionne' : 'Statut publié : ' + t, 'toi');
}
async function annonces(K, fn) { const f = (d) => ({ list: JSON.stringify(fn(lit(d.list, [])).slice(0, 60)), at: Date.now() }); if (!(await K.fsEdit('config/annonces', f))) await K.fsSet('config/annonces', f({})); }

// ---------- Valider (administrateur seulement, depuis la console) ----------
export async function valider(env, K, id, m = {}) {
  if (!okId(id)) throw err('Proposition inconnue'); const p = await K.fsGet('props/' + id); if (!p) throw err('Proposition introuvable', 404);
  if (p.kind === 'bug') { let ok = false; await K.fsEdit('props/' + id, (d) => { ok = d.state === 'pret'; return ok ? { state: 'accepte', okAt: Date.now() } : null; }); if (!ok) throw err('Cette correction n’est pas prête', 409); await noter(K, 'Correction acceptée : ' + p.subject, 'toi'); return { etat: 'accepte' }; }
  const texte = m.texte === undefined ? p.text : bloc(m.texte, 6000), objet = m.objet === undefined ? p.subject : ligne(m.objet, 150); if (['rep_pro', 'rep_vis', 'rep_mail', 'mail'].includes(p.kind) && texte.length < 2) throw err('Le message est vide');
  const [boite, cid] = String(p.cible).split(':');
  if (/^rep_/.test(p.kind) && !m.force) { const c = await conversation(K, boite, cid); if (!c) throw err('Cette conversation a été supprimée', 404); if (c.n !== p.n) throw Object.assign(err(p.kind === 'rep_pro' ? 'La conversation a avancé depuis : relis-la avant d’envoyer.' : 'Une réponse est déjà partie pour ce message.', 409), { perime: true }); }
  let pris = false; await K.fsEdit('props/' + id, (d) => { pris = d.state === 'attente'; return pris ? { state: 'envoi' } : null; }); if (!pris) throw err('Déjà traitée', 409); // deux appuis ne font jamais partir deux messages
  const D = lit(p.data, {}); let res = {}, parti = false;
  try {
    if (p.kind === 'rep_pro') { let msg = ''; const ok = await K.fsEdit('support/' + cid, (d) => { msg = texte; return { msgs: [...(d.msgs || []), { from: 'kroma', at: paris().dt, txt: texte }], unreadAdmin: false, at: Date.now() }; }); if (!ok) throw err('Cette conversation a été supprimée', 404); parti = true; await pushTo(env, cid, { title: '💬 L’équipe Kroma vous a répondu', body: msg.slice(0, 140), url: '/pro', tag: 'kroma' }); }
    else if (p.kind === 'rep_vis') { await envoyerMail(env, K, { to: p.to, name: '', subject: objet, text: texte, quote: D.recu }); parti = true; await K.fsPatch('messages/' + cid, { done: true, reply: texte.slice(0, 4000), repliedAt: Date.now() }); }
    else if (p.kind === 'rep_mail') { await envoyerMail(env, K, { to: p.to, name: p.qui, subject: objet, text: texte, quote: D.recu, inbox: cid }); parti = true; }
    else if (p.kind === 'mail') { await envoyerMail(env, K, { to: p.to, name: p.qui, subject: objet, text: texte }); parti = true; }
    else if (p.kind === 'code') { if (!MOISC.includes(+D.mois)) throw err('Durée invalide'); const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c; for (let i = 0; i < 5; i++) { c = 'KROMA-' + [...crypto.getRandomValues(new Uint8Array(6))].map((x) => A[x % A.length]).join(''); if (!(await K.fsGet('codes/' + c))) break; } await K.fsSet('codes/' + c, { label: ligne(D.pour, 60), on: true, mois: +D.mois, at: Date.now() }); parti = true; res = { code: c }; }
    else if (p.kind === 'annonce') { await annonces(K, (L) => [{ t: ligne(objet, 80), m: bloc(texte, 400), type: D.type, fin: D.fin, cible: 'Toutes les abonnées', at: paris().date, ou: D.ou }, ...L]); parti = true; }
    else if (p.kind === 'statut') { await mettreStatut(K, D.etat, texte); parti = true; }
    else throw err('Type inconnu');
  } catch (e) { if (!parti) { await K.fsPatch('props/' + id, { state: 'attente' }).catch(() => {}); throw e; } console.error('props', e.message); }
  await K.fsPatch('props/' + id, { state: 'fait', doneAt: Date.now(), modif: texte !== p.text || objet !== p.subject, text: texte, subject: objet, res: JSON.stringify(res) });
  await noter(K, `Validé : ${LIB[p.kind]}${p.qui ? ' : ' + p.qui : ''}`, 'toi'); return { etat: 'fait', ...res };
}
export async function refuser(K, id, etat = 'refuse') { if (!okId(id)) throw err('Proposition inconnue'); let ok = false, s = ''; const vu = await K.fsEdit('props/' + id, (d) => { ok = ['attente', 'pret', 'accepte'].includes(d.state) && (etat === 'refuse' || d.kind === 'bug'); s = d.subject || d.qui || LIB[d.kind]; return ok ? { state: etat, doneAt: Date.now() } : null; }); if (!vu) throw err('Proposition introuvable', 404); if (!ok) throw err('Déjà traitée', 409); await noter(K, (etat === 'corrige' ? 'Problème réglé : ' : 'Écarté : ') + s, 'toi'); }

// ---------- Liste d'attente ----------
export async function attente(K) { const [L, V] = await Promise.all([K.fsLast('attente', 1000), K.fsWhere('job', 'Métier à ajouter', 'messages').catch(() => [])]);
  // Demandes de métier envoyées avant la création de cette liste
  const anc = V.map((x) => ({ id: 'm:' + x.id, mail: x.mail || '', metier: ((/Métier : (.*)/.exec(x.text || '') || [])[1] || '').trim(), type: 'metier', statut: ((/Statut : (.*)/.exec(x.text || '') || [])[1] || '').trim(), at: +x.at || 0 }));
  return [...L, ...anc].sort((a, b) => b.at - a.at); }
export const parMetier = (L) => { const G = {}; for (const x of L) { const n = ligne(x.metier, 80) || 'Non précisé', k = n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); (G[k] = G[k] || { metier: n, nombre: 0 }).nombre++; } return Object.values(G).sort((a, b) => b.nombre - a.nombre); };

// ---------- Activité des pros : dates et nombres seulement, jamais les clients ni la compta ----------
export async function activite(K) { const J = 864e5, t = Date.now(), auj = paris().date, d60 = jourPlus(-60);
  const [S, P, E, B, A] = await Promise.all([requete(K, 'sites', ['owner', 'cfg.nom', 'cfg.fn', 'cfg.job', 'cfg.ville', 'createdAt', 'blocked']), requete(K, 'pros', ['email', 'slug']), requete(K, 'state', ['at']), requete(K, 'bookings', ['owner', 'date', 'status'], { where: { fieldFilter: { field: { fieldPath: 'date' }, op: 'GREATER_THAN_OR_EQUAL', value: { stringValue: d60 } } }, limit: 20000 }), requete(K, 'avail', ['at'])]);
  const by = (L) => Object.fromEntries(L.map((x) => [x.id, x])), p = by(P), e = by(E), a = by(A);
  return S.filter((s) => p[s.owner]).map((s) => { const c = s.cfg || {}, R = B.filter((b) => b.owner === s.owner && b.status !== 'cancelled'), venir = R.filter((b) => b.date >= auj).length, passes = R.length - venir, vu = Math.max(+(e[s.owner] || {}).at || 0, +(a[s.id] || {}).at || 0), age = Math.floor((t - (+s.createdAt || t)) / J), j = vu ? Math.floor((t - vu) / J) : age;
    const etat = s.blocked ? 'bloque' : age >= 3 && !R.length && (!vu || vu - (+s.createdAt || 0) < 36e5) ? 'demarrage' : j >= 21 ? 'inactif' : passes > 0 && !venir && j >= 7 ? 'baisse' : 'actif';
    return { uid: s.owner, slug: s.id, nom: c.nom || s.id, prenom: c.fn || '', metier: c.job || '', ville: c.ville || '', inscrit: paris(+s.createdAt || t).date, jours: j, passes, venir, etat, mail: p[s.owner].email || '' }; }).sort((x, y) => y.jours - x.jours); }
export const ETATS = { demarrage: 'n’a pas vraiment commencé', inactif: 'plus d’activité', baisse: 'plus de rendez-vous à venir', actif: 'actif', bloque: 'bloqué' };

// ---------- Accusé de réception : texte fixe, une fois par semaine et par adresse, 40 par jour au plus ----------
const ROBOT = /(^|[.\-_+])(no-?reply|ne-?pas-?repondre|donotreply|mailer-daemon|postmaster|bounces?|notifications?|newsletter)([.\-_+@]|$)/i;
export async function accuser(env, K, { to, name, entetes }) { try {
  to = String(to || '').trim().toLowerCase(); if (!mailOk(to) || ROBOT.test(to) || /@([\w-]+\.)*kromapp\.fr$/.test(to) || !env.BREVO_API_KEY || !env.MAIL_FROM) return false;
  const H = Object.fromEntries((entetes || []).map((h) => [String(h.key).toLowerCase(), String(h.value || '')])); if ((H['auto-submitted'] && !/^no\b/i.test(H['auto-submitted'])) || H['list-id'] || H['list-unsubscribe'] || H['x-auto-response-suppress'] || /bulk|list|junk/i.test(H.precedence || '') || /^<>$/.test(H['return-path'] || '')) return false;
  const c = (await K.fsGet('srvconf/accuses')) || {}, j = paris().date, n = c.jour === j ? +c.n || 0 : 0; if (c.on === false || n >= 40) return false;
  const doc = 'accuses/' + await cle('acc|' + to), d = await K.fsGet(doc); if (d && Date.now() - (+d.at || 0) < 7 * 864e5) return false;
  await K.fsSet(doc, { at: Date.now() }); await K.fsPatch('srvconf/accuses', { jour: j, n: n + 1 });
  const M = mailKit(env); await M.send(to, String(name || '').slice(0, 80), 'Bien reçu, on vous répond vite', M.layout({ pro: 'L’équipe Kroma', title: '', text: M.para('Bonjour,\n\nNous avons bien reçu votre message. Une vraie personne le lit et vous répond, en général dans la journée.\n\nL’équipe Kroma'), btn: '', url: '', foot: `Message automatique. Pour compléter votre demande, écrivez à ${PUBLIC}.` }), PUBLIC); return true;
} catch (e) { console.error('accusé', e.message); return false; } }
export const prevenir = (env, title, body) => pushTo(env, KROMA, { title, body: ligne(body, 140), url: '/console?aller=claude', tag: 'claude' });
