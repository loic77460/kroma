import { handle } from '../../lib/block.mjs';
export const onRequest = (ctx) => handle(ctx.request, ctx.env);
