// Cloudflare : toute adresse qui n'est pas un fichier du site (ex. /salon-lea, /pro) ouvre l'espace Kroma.
export const onRequest = (ctx) => {
  const u = new URL(ctx.request.url);
  u.pathname = '/espace';
  return ctx.env.ASSETS.fetch(new Request(u, ctx.request));
};
