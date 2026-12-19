import { handle } from '../../lib/admin.mjs';
export const onRequest = (ctx) => handle(ctx.request, ctx.env);
