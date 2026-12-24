import { handle } from '../../lib/backup.mjs';
export const onRequest = (ctx) => handle(ctx.request, ctx.env);
