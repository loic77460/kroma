import { SignJWT, importPKCS8 } from 'jose';
let env = {};
const PROJECT = 'kroma-beta', DB = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const json = (code, body) => new Response(JSON.stringify(body), { status: code, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
let cached = null;
async function token() {
  if (cached && cached.exp > Date.now() + 60000) return cached.tok;
  const sa = JSON.parse(env.FIREBASE_SA || 'null'); if (!sa) throw new Error('Clé serveur absente');
  const key = await importPKCS8(sa.private_key, 'RS256'), now = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/datastore' }).setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(sa.client_email).setAudience('https://oauth2.googleapis.com/token').setIssuedAt(now).setExpirationTime(now + 3600).sign(key);
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) });
  const j = await r.json(); if (!r.ok) throw new Error('Jeton refusé'); cached = { tok: j.access_token, exp: Date.now() + 3500000 }; return cached.tok;
}
const val = (v) => v == null ? null : 'stringValue' in v ? v.stringValue : 'integerValue' in v ? +v.integerValue : 'booleanValue' in v ? v.booleanValue : 'doubleValue' in v ? v.doubleValue
  : 'arrayValue' in v ? (v.arrayValue.values || []).map(val) : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, val(x)])) : null;
async function get(path) { const r = await fetch(`${DB}/${path}`, { headers: { Authorization: 'Bearer ' + await token() } }); if (r.status === 404) return null; if (!r.ok) throw new Error('Lecture ' + r.status); const j = await r.json(); return Object.fromEntries(Object.entries(j.fields || {}).map(([k, x]) => [k, val(x)])); }
const eq = (a, b) => { a = String(a); b = String(b); if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };


// Abonnement d'agenda (iPhone, Google) : GET /api/ics/SLUG/CLE.ics — lien secret propre à chaque pro
const icsEsc = (t) => String(t ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const fold = (l) => { const out = []; let x = l; while (x.length > 74) { out.push(x.slice(0, 74)); x = ' ' + x.slice(74); } out.push(x); return out.join('\r\n'); };
const dt = (d, m) => d.replace(/-/g, '') + 'T' + String(Math.floor(m / 60)).padStart(2, '0') + String(m % 60).padStart(2, '0') + '00';
export async function handle(req, e) {
  env = e || {};
  const parts = new URL(req.url).pathname.split('/').filter(Boolean); // api, ics, slug, cle.ics
  const slug = String(parts[2] || '').toLowerCase(), cle = String(parts[3] || '').replace(/\.ics$/, '');
  const txt = (code, body) => new Response(body, { status: code, headers: { 'content-type': code === 200 ? 'text/calendar; charset=utf-8' : 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
  if (!/^[a-z0-9-]{2,60}$/.test(slug) || !/^[a-f0-9]{16,64}$/.test(cle)) return txt(400, 'Lien incomplet');
  try {
    const site = await get(`sites/${slug}`); if (!site || !site.owner) return txt(404, 'Agenda inconnu');
    const st = await get(`state/${site.owner}`); const S = st && st.json ? JSON.parse(st.json) : null;
    if (!S || !S.A || !S.A.icsKey || !eq(S.A.icsKey, cle)) return txt(403, 'Lien expiré : créez-en un nouveau dans Kroma (Plus › Mon agenda)');
    const so = S.A && S.A.opts && S.A.opts.sante, sante = typeof so === 'boolean' ? so : !!(site.cfg && site.cfg.sante), names = !(S.A.icsOpt && S.A.icsOpt.names === false) && !sante;
    const E = S.SITE_EDIT || {}, adr = [E.adresse, E.ville].filter(Boolean).join(', ') || [site.cfg && site.cfg.adr, site.cfg && site.cfg.ville].filter(Boolean).join(', ');
    const from = new Date(Date.now() - 31 * 864e5).toISOString().slice(0, 10), stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
    const L = ((S.db && S.db.bookings) || []).filter((b) => b && b.status === 'confirmed' && !b.busy && !b.groupOf && b.date >= from && b.end > b.start);
    const ev = L.map((b) => { const first = b.firstName || String(b.name || '').split(' ')[0] || 'Client';
      const sum = sante ? `RDV · ${first}` : `${names ? (b.name || first) : first} · ${b.serviceName || 'Rendez-vous'}`;
      const where = b.home && b.address ? [b.address, b.zip, b.city].filter(Boolean).join(', ') : adr;
      const desc = [sante ? '' : b.serviceName, names && b.phone ? 'Tél. ' + b.phone : '', 'Ouvrir dans Kroma pour le détail'].filter(Boolean).join('\n');
      return ['BEGIN:VEVENT', `UID:${b.id}@kromapp.fr`, `DTSTAMP:${stamp}`, `DTSTART;TZID=Europe/Paris:${dt(b.date, b.start)}`, `DTEND;TZID=Europe/Paris:${dt(b.date, b.end)}`, `SUMMARY:${icsEsc(sum)}`, `LOCATION:${icsEsc(where)}`, `DESCRIPTION:${icsEsc(desc)}`, 'END:VEVENT'].map(fold).join('\r\n'); });
    return txt(200, ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Kroma//Agenda//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Kroma · mes rendez-vous', 'X-WR-TIMEZONE:Europe/Paris', 'REFRESH-INTERVAL;VALUE=DURATION:PT30M', 'X-PUBLISHED-TTL:PT30M',
      'BEGIN:VTIMEZONE', 'TZID:Europe/Paris', 'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'TZNAME:CEST', 'DTSTART:19700329T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT', 'BEGIN:STANDARD', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'TZNAME:CET', 'DTSTART:19701025T030000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD', 'END:VTIMEZONE',
      ...ev, 'END:VCALENDAR'].join('\r\n') + '\r\n');
  } catch (x) { return txt(502, 'Service indisponible'); }
}
