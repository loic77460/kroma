// Kroma : état du service, public. GET /api/statut → { etat, texte, at, hist, base }
import { orderKit } from './order.mjs';
import { statut } from './props.mjs';
export async function handle(req, env) {
  let b; try { b = { ...(await statut(orderKit(env))), base: true }; } catch (e) { b = { etat: 'panne', texte: 'La base de données ne répond pas en ce moment. Les réservations peuvent être indisponibles.', at: Date.now(), hist: [], base: false }; }
  return new Response(JSON.stringify(b), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': b.base ? 'public, max-age=30' : 'no-store' } });
}
