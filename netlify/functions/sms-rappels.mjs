import { handle } from '../../lib/sms-rappels.mjs';
export default (req) => handle(req, process.env);
