import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { one } from './db.js';
import { HttpError, wrap } from './util.js';

export const signToken = (userId, remember) =>
  jwt.sign({ sub: userId }, config.jwtSecret, { expiresIn: remember ? '30d' : '1d' });

// Loads the user fresh from the DB on every request so role / restaurant changes apply immediately.
export const auth = wrap(async (req, _res, next) => {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) throw new HttpError(401, 'Sign in required');
  let payload;
  try { payload = jwt.verify(token, config.jwtSecret); } catch { throw new HttpError(401, 'Session expired. Sign in again.'); }
  const user = await one(
    `SELECT u.id, u.name, u.email, u.phone, u.role, u.restaurant_id,
            COALESCE(r.owner_id, u.id) AS owner_id
       FROM users u LEFT JOIN restaurants r ON r.id = u.restaurant_id WHERE u.id = $1`, [payload.sub]);
  if (!user) throw new HttpError(401, 'Account not found');
  req.user = { id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role, restaurantId: user.restaurant_id, ownerId: user.owner_id };
  next();
});

export const requireRole = (...roles) => (req, _res, next) =>
  roles.includes(req.user.role) ? next() : next(new HttpError(403, 'You do not have permission for this action'));

export async function getActiveSubscription(ownerId) {
  return one(
    `SELECT id, plan, starts_at, expires_at FROM subscriptions
      WHERE user_id = $1 AND starts_at <= now() AND expires_at > now()
      ORDER BY expires_at DESC LIMIT 1`, [ownerId]);
}

// Blocks paid features when the restaurant owner's subscription is not active.
export const requireSubscription = wrap(async (req, _res, next) => {
  const sub = await getActiveSubscription(req.user.ownerId);
  if (!sub) throw new HttpError(402, 'Your subscription is not active. Renew to continue.', { code: 'SUBSCRIPTION_REQUIRED' });
  req.subscription = sub;
  next();
});

export const requireRestaurant = (req, _res, next) =>
  req.user.restaurantId ? next() : next(new HttpError(409, 'Create your restaurant profile first', { code: 'RESTAURANT_REQUIRED' }));
