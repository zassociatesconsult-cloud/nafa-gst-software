import crypto from 'crypto';
import { query } from '../db/pool.js';

export const SESSION_COOKIE = 'zofo_session';
const SESSION_TTL_DAYS = 14;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  const a = Buffer.from(crypto.scryptSync(String(password), salt, 64).toString('hex'), 'hex');
  const b = Buffer.from(hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function createSession(userId, client = null) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 86400 * 1000);
  const runner = client || { query };
  await runner.query(
    'INSERT INTO sessions (token, user_id, expires_at) VALUES ($1, $2, $3)',
    [token, userId, expiresAt]
  );
  return { token, expiresAt };
}

export function setSessionCookie(res, token, expiresAt) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE === 'true',
    expires: expiresAt,
    path: '/',
  });
}

export async function requireAuth(req, res, next) {
  try {
    const token = req.cookies?.[SESSION_COOKIE];
    if (!token) return res.status(401).json({ error: 'Authentication required' });

    const { rows } = await query(
      `SELECT u.id, u.name, u.email, u.role, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = $1`,
      [token]
    );
    if (!rows.length || new Date(rows[0].expires_at) < new Date()) {
      return res.status(401).json({ error: 'Session expired. Please sign in again.' });
    }
    req.user = rows[0];
    next();
  } catch (err) {
    next(err);
  }
}

export async function requireCompany(req, res, next) {
  try {
    const companyId = req.headers['x-company-id'] || req.query.companyId;
    if (!companyId) {
      return res.status(400).json({ error: 'Missing X-Company-Id header' });
    }
    const { rows } = await query(
      'SELECT * FROM companies WHERE id = $1 AND owner_id = $2',
      [companyId, req.user.id]
    );
    if (!rows.length) {
      return res.status(404).json({ error: 'Company not found or access denied' });
    }
    req.company = rows[0];
    next();
  } catch (err) {
    next(err);
  }
}

export async function writeAudit(runner, { companyId, userId, action, entityType, entityId, details = {} }) {
  await runner.query(
    `INSERT INTO audit_logs (company_id, user_id, action, entity_type, entity_id, details)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [companyId || null, userId || null, action, entityType, entityId ? String(entityId) : null, JSON.stringify(details)]
  );
}
