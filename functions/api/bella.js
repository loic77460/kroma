import { handle } from '../../lib/bella.mjs';
export const onRequest = (ctx) => handle(ctx.request, ctx.env);
