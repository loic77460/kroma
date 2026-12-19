import { handle } from '../../lib/mail.mjs';
export default (req) => handle(req, process.env);
