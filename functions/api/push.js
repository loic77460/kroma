import { handle } from '../../lib/push.mjs';
export const onRequest = (ctx) => handle(ctx.request, ctx.env);
