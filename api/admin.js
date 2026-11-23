import analytics from '../server/admin/analytics.js';
import announcements from '../server/admin/announcements.js';
import audit from '../server/admin/audit.js';
import collections from '../server/admin/collections.js';
import content from '../server/admin/content.js';
import members from '../server/admin/members.js';
import platform from '../server/admin/platform.js';
import { send } from '../server/auth.js';

const handlers = { analytics, announcements, audit, collections, content, members, platform };

export default function handler(req, res) {
  const resource = req.query?.resource;
  if (typeof resource !== 'string' || !Object.hasOwn(handlers, resource)) return send(res, 404, { error: 'Admin route not found.' });
  return handlers[resource](req, res);
}
