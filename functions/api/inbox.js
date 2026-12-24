import { handle } from '../../lib/inbox.mjs';
export const onRequest = (ctx) => handle(ctx.request, ctx.env);
