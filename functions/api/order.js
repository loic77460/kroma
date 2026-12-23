import { handle } from '../../lib/order.mjs';
export const onRequest = (ctx) => handle(ctx.request, ctx.env);
