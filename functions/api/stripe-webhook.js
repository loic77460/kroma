import { webhook } from '../../lib/stripe.mjs';
export const onRequest = (ctx) => webhook(ctx.request, ctx.env);
