import { handle } from '../../lib/attente.mjs';
export const onRequest = (ctx) => handle(ctx.request, ctx.env);
