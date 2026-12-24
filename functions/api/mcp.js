import { handle } from '../../lib/mcp.mjs';
export const onRequest = (ctx) => handle(ctx.request, ctx.env);
