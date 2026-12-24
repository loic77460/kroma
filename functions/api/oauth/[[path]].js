import { handle } from '../../../lib/connect.mjs';
export const onRequest = (ctx) => handle(ctx.request, ctx.env);
