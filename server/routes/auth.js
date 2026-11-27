import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db/pool.js';
import {
  hashPassword,
  verifyPassword,
  createSession,
  setSessionCookie,
  requireAuth,
  SESSION_COOKIE,
} from '../middleware/auth.js';

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(6).max(128),
  businessName: z.string().trim().min(2).max(140),
  gstin: z.string().trim().max(20).optional().default(''),
  state: z.string().trim().min(2).max(80).optional().default('Maharashtra'),
});

const loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1),
});

const COMPANY_SAFE_COLS = `id, owner_id, business_name, gstin, pan, address, state, country, phone, email, upi_id, bank_name, bank_account_number, bank_ifsc, invoice_prefix, is_default, (COALESCE(gemini_api_key, '') <> '') AS has_gemini_key, created_at, updated_at`;

router.post('/register', async (req, res, next) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid input' });
    }
    const { name, email, password, businessName, gstin, state } = parsed.data;

    const existing = await query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const result = await withTransaction(async (client) => {
      const userRes = await client.query(
        `INSERT INTO users (name, email, password_hash, role)
         VALUES ($1, $2, $3, 'owner')
         RETURNING id, name, email, role, created_at`,
        [name, email, hashPassword(password)]
      );
      const user = userRes.rows[0];

      const compRes = await client.query(
        `INSERT INTO companies (owner_id, business_name, gstin, state, is_default)
         VALUES ($1, $2, $3, $4, TRUE)
         RETURNING ${COMPANY_SAFE_COLS}`,
        [user.id, businessName, gstin.toUpperCase(), state]
      );
      const company = compRes.rows[0];

      const session = await createSession(user.id, client);
      return { user, company, session };
    });

    setSessionCookie(res, result.session.token, result.session.expiresAt);
    res.status(201).json({ user: result.user, companies: [result.company] });
  } catch (err) {
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid email and password are required' });
    }
    const { email, password } = parsed.data;

    const { rows } = await query('SELECT * FROM users WHERE email = $1', [email]);
    const user = rows[0];
    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const session = await createSession(user.id);
    setSessionCookie(res, session.token, session.expiresAt);

    const companies = (
      await query(
        `SELECT ${COMPANY_SAFE_COLS} FROM companies WHERE owner_id = $1 ORDER BY is_default DESC, created_at ASC`,
        [user.id]
      )
    ).rows;

    res.json({
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
      companies,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', async (req, res, next) => {
  try {
    const token = req.cookies?.[SESSION_COOKIE];
    if (token) {
      await query('DELETE FROM sessions WHERE token = $1', [token]);
    }
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const companies = (
      await query(
        `SELECT ${COMPANY_SAFE_COLS} FROM companies WHERE owner_id = $1 ORDER BY is_default DESC, created_at ASC`,
        [req.user.id]
      )
    ).rows;
    res.json({
      user: { id: req.user.id, name: req.user.name, email: req.user.email, role: req.user.role },
      companies,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
