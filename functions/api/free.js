import { handle } from '../../lib/free.mjs';
export const onRequest = (ctx) => handle(ctx.request, ctx.env);
