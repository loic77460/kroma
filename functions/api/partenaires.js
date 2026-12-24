import { handle } from '../../lib/partenaires.mjs';
export const onRequest = (ctx) => handle(ctx.request, ctx.env);
