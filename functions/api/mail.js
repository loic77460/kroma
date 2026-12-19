import { handle } from '../../lib/mail.mjs';
export const onRequest = (ctx) => handle(ctx.request, ctx.env);
