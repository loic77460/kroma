// Kroma : rédaction des textes du site d'un pro par Gemini (offre gratuite de Google).
// Seules des infos publiques passent ici (métier, ville, spécialités, noms de prestations) : jamais de données clientes ni de compta.
// La clé reste sur le serveur : variable GEMINI_API_KEY (secret Cloudflare).
let env = {};
const json = (code, body) => new Response(JSON.stringify(body), { status: code, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const cut = (s, n) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const OK_HOST = /(^|\.)kromapp\.fr$|\.pages\.dev$|^localhost$|^127\.0\.0\.1$/;

export async function handle(req, e) {
  env = e || {};
  if (req.method !== 'POST') return json(405, { error: 'POST attendu' });
  const origin = req.headers.get('origin') || '';
  try { if (origin && !OK_HOST.test(new URL(origin).hostname)) return json(403, { error: 'Origine refusée' }); } catch (x) { return json(403, { error: 'Origine refusée' }); }
  if (!env.GEMINI_API_KEY) return json(501, { error: 'IA non configurée' });
  let b = {}; try { b = await req.json(); } catch (x) { /* */ }
  const d = {
    metier: cut(b.metier, 60), nom: cut(b.nom, 80), prenom: cut(b.prenom, 40), ville: cut(b.ville, 60), ans: Math.max(0, Math.min(60, +b.ans || 0)),
    specialites: (Array.isArray(b.specs) ? b.specs : []).slice(0, 12).map((x) => cut(x, 50)).filter(Boolean),
    pages: (Array.isArray(b.cats) ? b.cats : []).slice(0, 10).map((c) => ({ titre: cut(c && c.t, 50), prestations: (Array.isArray(c && c.items) ? c.items : []).slice(0, 15).map((x) => cut(x, 60)).filter(Boolean) })),
  };
  const prompt = `Tu rédiges les textes du site web d'un professionnel indépendant qui travaille sur rendez-vous, en français, au vouvoiement côté client et à la première personne côté pro.
Ton : chaleureux, simple, professionnel, sans exagération ni promesse médicale, sans emoji, sans inventer de diplôme, de prix ni d'information absente.
Données (« ans » = années d'expérience du pro, pas l'ancienneté du lieu ; n'invente pas depuis quand il est installé) : ${JSON.stringify(d)}
Réponds uniquement en JSON : {"slogan": "une phrase courte (max 90 caractères)", "about": "présentation du pro, 2 à 3 phrases (max 380 caractères)", "engage": "son engagement envers les clients, 1 à 2 phrases (max 200 caractères)", "pages": ["un texte de 1 à 2 phrases (max 260 caractères) pour chaque page, dans le même ordre que les pages données"], "specialites": [{"nom": "le nom exact de la spécialité donnée", "texte": "3 à 4 phrases (max 600 caractères) qui expliquent simplement au client ce que c'est, comment se passe une séance, pour qui c'est adapté et ce qu'il peut en attendre, sans promesse de résultat ni de guérison"}]}
Donne une entrée dans "specialites" pour chaque spécialité de la liste, dans le même ordre ; si la liste est vide, renvoie [].`;
  const model = env.GEMINI_MODEL || 'gemini-flash-lite-latest';
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.8, maxOutputTokens: 8192 } }),
    });
    if (r.status === 429) return json(429, { error: 'Limite du jour atteinte' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return json(502, { error: 'IA indisponible', detail: cut(j.error && j.error.message, 200) });
    const txt = (((j.candidates || [])[0] || {}).content || {}).parts?.map((p) => p.text || '').join('') || '';
    const fin = (((j.candidates || [])[0] || {}).finishReason) || '';
    let o; try { o = JSON.parse(txt.replace(/^```(json)?|```$/g, '').trim()); } catch (x) { return json(502, { error: fin === 'MAX_TOKENS' ? 'Réponse trop longue' : 'Réponse illisible', fin }); }
    return json(200, { slogan: cut(o.slogan, 120), about: cut(o.about, 500), engage: cut(o.engage, 280), pages: (Array.isArray(o.pages) ? o.pages : []).slice(0, d.pages.length).map((x) => cut(x, 340)),
      specialites: (Array.isArray(o.specialites) ? o.specialites : []).slice(0, d.specialites.length).map((x) => ({ nom: cut(x && x.nom, 60), texte: cut(x && x.texte, 760) })).filter((x) => x.nom && x.texte) });
  } catch (x) { return json(502, { error: 'IA indisponible' }); }
}
