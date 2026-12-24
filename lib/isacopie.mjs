// Reprise d'Isabelle (Bella Nails) : copie de son ancienne base vers Kroma.
// L'ancienne base n'est JAMAIS modifiée : on n'y fait que des lectures, et la clé de Kroma n'y a qu'un accès « lecteur ».
// La copie est rangée telle quelle dans isacopie/ (illisible depuis les navigateurs), en attendant la bascule.
const SRC = 'https://firestore.googleapis.com/v1/projects/bella-nails-concept/databases/(default)/documents';
const DST = 'projects/kroma-beta/databases/(default)/documents', DAPI = 'https://firestore.googleapis.com/v1/' + DST;
const PRENDRE = ['bookings', 'openings', 'settings', 'site', 'stats'];
const LAISSER = ['push']; // abonnements aux notifications : liés à l'ancien site, inutilisables ailleurs
const SECRETS = ['settings/vapid']; // clé privée des notifications de l'ancien site : jamais recopiée
async function lire(tok, base, coll) {
  const out = []; let page = '';
  do {
    const r = await fetch(`${base}/${coll}?pageSize=300${page ? '&pageToken=' + encodeURIComponent(page) : ''}`, { headers: { Authorization: 'Bearer ' + tok } });
    if (r.status === 403) throw Object.assign(new Error('Accès en lecture à l’ancienne base pas encore donné'), { code: 403 });
    if (!r.ok) throw new Error(`Lecture de ${coll} impossible (${r.status})`);
    const j = await r.json(); (j.documents || []).forEach((d) => out.push({ id: d.name.split('/').pop(), fields: d.fields || {}, maj: d.updateTime || '' })); page = j.nextPageToken || '';
  } while (page && out.length < 5000);
  return out;
}
export async function etat(tok) {
  const r = await fetch(`${SRC}:listCollectionIds`, { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: '{}' });
  if (r.status === 403) return { acces: false }; if (!r.ok) throw new Error('Ancienne base injoignable (' + r.status + ')');
  const ids = (await r.json()).collectionIds || []; return { acces: true, inconnues: ids.filter((c) => !PRENDRE.includes(c) && !LAISSER.includes(c)) };
}
export async function copier(tok) {
  const e = await etat(tok); if (!e.acces) throw Object.assign(new Error('Accès en lecture à l’ancienne base pas encore donné'), { code: 403 });
  const at = Date.now(), docs = [], compte = {};
  for (const c of [...PRENDRE, ...e.inconnues]) { const L = (await lire(tok, SRC, c)).filter((d) => !SECRETS.includes(`${c}/${d.id}`)); compte[c] = L.length; L.forEach((d) => docs.push({ c, ...d })); }
  const S = (v) => ({ stringValue: String(v) });
  for (let i = 0; i < docs.length; i += 200) {
    const writes = docs.slice(i, i + 200).map((d) => ({ update: { name: `${DST}/isacopie/${d.c}__${d.id}`, fields: { coll: S(d.c), doc: S(d.id), fields: S(JSON.stringify(d.fields)), maj: S(d.maj), at: { integerValue: String(at) } } } }));
    const r = await fetch(`${DAPI}:commit`, { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: JSON.stringify({ writes }) });
    if (!r.ok) throw new Error('Écriture de la copie impossible (' + r.status + ')');
  }
  // Relecture : chaque document doit être présent et identique
  const C = new Map((await lire(tok, DAPI, 'isacopie')).map((d) => [d.id, d.fields.fields && d.fields.fields.stringValue]));
  const ecarts = docs.filter((d) => C.get(`${d.c}__${d.id}`) !== JSON.stringify(d.fields)).length;
  return { at, compte, total: docs.length, ecarts, inconnues: e.inconnues };
}
