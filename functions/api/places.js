import { handle } from '../../lib/places.mjs';
export const onRequest = (ctx) => handle(ctx.request, ctx.env);
