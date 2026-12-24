import { handle } from '../../lib/stripe.mjs';
export const onRequest = (ctx) => handle(ctx.request, ctx.env);
