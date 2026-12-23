import { handle } from '../../lib/ai.mjs';
export const onRequest = (ctx) => handle(ctx.request, ctx.env);
