// Kroma : e-mails reçus sur contact@kromapp.fr, lus dans la console éditeur.
// Cloudflare (Email Routing) remet chaque message à un petit programme (« Email Worker ») qui l'envoie ici tel quel.
// Ce serveur vérifie la clé, extrait le texte et range le message dans la collection « inbox », lisible seulement par le serveur.
import PostalMime from 'postal-mime';
import { orderKit } from './order.mjs';
import { pushTo, KROMA } from './push.mjs';
import { accuser } from './props.mjs';
const json = (code, body) => new Response(JSON.stringify(body), { status: code, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const te = new TextEncoder();
// Clé calculée à partir du compte de service : rien de plus à ajouter dans Cloudflare Pages
export async function inboxToken(env) {
  const sa = JSON.parse(env.FIREBASE_SA || 'null'); if (!sa || !sa.private_key) throw new Error('Clé serveur absente');
  const k = await crypto.subtle.importKey('raw', te.encode(sa.private_key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, te.encode('kroma-inbox-v1')));
}
const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
// Page HTML → texte simple : jamais affichée telle quelle dans la console
export const plain = (h) => String(h || '').replace(/<(style|script|head|title)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|li|h[1-6]|blockquote)>/gi, '\n').replace(/<li[^>]*>/gi, '• ').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/gi, ' ').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#0?39;|&apos;|&rsquo;/gi, '’').replace(/&eacute;/g, 'é').replace(/&egrave;/g, 'è').replace(/&agrave;/g, 'à').replace(/&ccedil;/g, 'ç').replace(/&#(\d+);/g, (x, n) => { try { return String.fromCodePoint(+n); } catch (e) { return ''; } }).replace(/&amp;/gi, '&')
  .replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const MAX_ATT = 700000;

// Réception branchée ? Vrai dès qu'un message est passé un jour, sinon on regarde si le domaine reçoit bien ses e-mails chez Cloudflare
export async function inboxReady(K) {
  try { if (await K.fsGet('srvconf/reception')) return true; } catch (e) { /* on regarde le domaine */ }
  try { const r = await fetch('https://cloudflare-dns.com/dns-query?name=kromapp.fr&type=MX', { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(3000) }); return ((await r.json()).Answer || []).some((x) => /\.mx\.cloudflare\.net\.?$/i.test(x.data || '')); } catch (e) { return null; }
}
export async function handle(req, env) {
  if (req.method !== 'POST') return json(405, { error: 'POST attendu' });
  try {
    if (!same(String(req.headers.get('x-kroma-key') || ''), await inboxToken(env))) return json(401, { error: 'Clé refusée' });
    const raw = await req.arrayBuffer(); if (!raw.byteLength) return json(400, { error: 'Message vide' });
    const m = await new PostalMime().parse(raw), K = orderKit(env);
    const from = String((m.from && m.from.address) || req.headers.get('x-from') || '').toLowerCase().slice(0, 200), rep = String(((m.replyTo || [])[0] || {}).address || '').toLowerCase().slice(0, 200);
    const id = 'e' + hex(await crypto.subtle.digest('SHA-256', m.messageId ? te.encode(m.messageId + '|' + from) : raw)).slice(0, 30);
    if (await K.fsGet('inbox/' + id)) return json(200, { ok: true, already: true }); // Cloudflare peut réessayer : jamais en double
    const att = [];
    for (const a of (m.attachments || []).slice(0, 10)) { const u8 = a.content instanceof ArrayBuffer ? new Uint8Array(a.content) : typeof a.content === 'string' ? te.encode(a.content) : a.content || new Uint8Array(); const n = String(a.filename || 'pièce jointe').slice(0, 120), ok = u8.length <= MAX_ATT;
      if (ok) await K.fsSet(`inboxatt/${id}_${att.length}`, { id, n, type: String(a.mimeType || 'application/octet-stream').slice(0, 100), b64: b64(u8) }); att.push({ n, size: u8.length, ok }); }
    let text = String(m.text || '').trim() || plain(m.html); const long = text.length > 60000; if (long) text = text.slice(0, 60000);
    await K.fsSet('inbox/' + id, { box: 'contact', from, name: String((m.from && m.from.name) || '').slice(0, 120), rep: rep && rep !== from ? rep : '', to: String(req.headers.get('x-to') || '').slice(0, 200), subject: String(m.subject || '').slice(0, 300), text, long, att: JSON.stringify(att), mid: String(m.messageId || '').slice(0, 300), at: Date.now(), read: false, done: false, reply: '', repliedAt: 0 });
    await K.fsSet('srvconf/reception', { at: Date.now() }).catch(() => {}); // une boîte vidée ne doit pas passer pour une boîte débranchée
    await pushTo(env, KROMA, { title: `✉️ ${String((m.from && m.from.name) || from || 'Nouvel e-mail').slice(0, 70)}`, body: String(m.subject || '(sans objet)').slice(0, 140), url: '/console?aller=inbox', tag: 'mail-' + id }); // ne bloque jamais l'enregistrement
    await accuser(env, K, { to: from, name: (m.from && m.from.name) || '', entetes: m.headers });
    return json(200, { ok: true });
  } catch (e) { console.error(e); return json(500, { error: 'Message non enregistré' }); }
}
