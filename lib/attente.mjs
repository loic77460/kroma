// Kroma : liste d'attente publique (ouverture des inscriptions, métier à ajouter).
// POST /api/attente { mail, metier, statut, type: 'ouverture' | 'metier', ok: true }. Rangée dans « attente », lisible seulement par le serveur.
import { orderKit } from './order.mjs';
import { pushTo, KROMA } from './push.mjs';
import { ligne, mailOk, cle, paris } from './props.mjs';
const json = (code, b) => new Response(JSON.stringify(b), { status: code, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
export async function handle(req, env) {
  if (req.method !== 'POST') return json(405, { error: 'POST attendu' });
  const o = req.headers.get('origin'); if (o && o !== new URL(req.url).origin) return json(403, { error: 'Origine refusée' });
  let b; try { b = JSON.parse((await req.text()).slice(0, 4000)) || {}; } catch (e) { return json(400, { error: 'Demande illisible' }); }
  if (b.site) return json(200, { ok: true }); // champ piège rempli : robot
  const mail = String(b.mail || '').trim().toLowerCase(), metier = ligne(b.metier, 80), type = b.type === 'metier' ? 'metier' : 'ouverture';
  if (!mailOk(mail)) return json(400, { error: 'Vérifiez votre adresse e-mail.' }); if (metier.length < 2) return json(400, { error: 'Indiquez votre métier.' }); if (b.ok !== true) return json(400, { error: 'Cochez la case pour être prévenu(e).' });
  try { const K = orderKit(env), id = await cle(`${type}|${mail}|${metier.toLowerCase()}`); if (await K.fsGet('attente/' + id)) return json(200, { ok: true });
    const c = (await K.fsGet('srvconf/attente')) || {}, j = paris().date, n = c.jour === j ? +c.n || 0 : 0; if (n >= 200) return json(429, { error: 'Trop de demandes aujourd’hui, réessayez demain.' });
    await K.fsSet('srvconf/attente', { jour: j, n: n + 1 }); await K.fsSet('attente/' + id, { mail, metier, statut: ligne(b.statut, 80), type, at: Date.now() });
    if (n < 20) await pushTo(env, KROMA, { title: type === 'metier' ? '🧩 Métier demandé' : '⏳ Nouvel inscrit en liste d’attente', body: metier, url: '/console?aller=claude', tag: 'attente' });
    return json(200, { ok: true });
  } catch (e) { return json(500, { error: 'Service indisponible, réessayez.' }); }
}
