import { handle } from '../../lib/admin.mjs';
export default (req) => handle(req, process.env);
