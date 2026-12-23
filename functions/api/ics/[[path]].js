import { handle } from '../../../lib/ics.mjs';
export const onRequest = (ctx) => handle(ctx.request, ctx.env);
