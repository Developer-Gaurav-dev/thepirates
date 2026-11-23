import { requireViewing as requireActive, requireProfileAccess, requireSameOrigin, send, supabase } from '../server/auth.js';
import { handleWatchlist } from '../server/watchlist.js';

export default function handler(req, res) {
  if (req.method !== 'GET' && !requireSameOrigin(req, res)) return;
  return handleWatchlist(req, res, { requireActive, requireProfileAccess, send, supabase });
}
