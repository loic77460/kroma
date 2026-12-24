import { handle } from '../../lib/statut.mjs';
export const onRequest = (ctx) => handle(ctx.request, ctx.env);
