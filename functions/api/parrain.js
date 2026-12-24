import { handle } from '../../lib/parrain.mjs';
export const onRequest = (ctx) => handle(ctx.request, ctx.env);
