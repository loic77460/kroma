import { handle } from '../../lib/ia-site.mjs';
export const onRequest = (ctx) => handle(ctx.request, ctx.env);
