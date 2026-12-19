import { handle } from '../../lib/ia-pro.mjs';
export const onRequest = (ctx) => handle(ctx.request, ctx.env);
