import { decouverte } from '../lib/connect.mjs';
// Cloudflare : toute adresse qui n'est pas un fichier du site (ex. /salon-lea, /pro) ouvre l'espace Kroma.
// Un vrai fichier (.js, .png…) oublié dans _routes.json est servi tel quel, jamais remplacé par la page de connexion.
export const onRequest = async (ctx) => {
  const u = new URL(ctx.request.url);
  if (u.pathname.startsWith('/.well-known/oauth-')) return decouverte(ctx.request); // connexion de Claude à la console
  if (/\.(js|css|png|jpe?g|svg|ico|webp|mp4|json|webmanifest)$/i.test(u.pathname)) return ctx.env.ASSETS.fetch(ctx.request);
  u.pathname = '/espace';
  return ctx.env.ASSETS.fetch(new Request(u, ctx.request));
};
