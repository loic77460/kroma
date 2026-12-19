import { handle } from '../../lib/sms-rappels.mjs';
export const onRequest = (ctx) => handle(ctx.request, ctx.env);
