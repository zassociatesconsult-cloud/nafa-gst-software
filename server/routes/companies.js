import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

const companySchema = z.object({
  business_name: z.string().trim().min(2).max(140),
  gstin: z.string().trim().max(20).optional().default(''),
  pan: z.string().trim().max(20).optional().default(''),
  address: z.string().trim().max(500).optional().default(''),
  state: z.string().trim().min(2).max(80).default('Maharashtra'),
  country: z.string().trim().max(80).optional().default('India'),
  phone: z.string().trim().max(30).optional().default(''),
  email: z.string().trim().max(120).optional().default(''),
  upi_id: z.string().trim().max(120).optional().default(''),
  bank_name: z.string().trim().max(120).optional().default(''),
  bank_account_number: z.string().trim().max(60).optional().default(''),
  bank_ifsc: z.string().trim().max(20).optional().default(''),
  invoice_prefix: z.string().trim().min(1).max(12).optional().default('INV'),
  gemini_api_key: z.string().trim().max(300).optional(),
  clear_gemini_key: z.boolean().optional(),
});

const COMPANY_SAFE_COLS = `id, owner_id, business_name, gstin, pan, address, state, country, phone, email, upi_id, bank_name, bank_account_number, bank_ifsc, invoice_prefix, is_default, (COALESCE(gemini_api_key, '') <> '') AS has_gemini_key, created_at, updated_at`;

router.get('/', async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT ${COMPANY_SAFE_COLS} FROM companies WHERE owner_id = $1 ORDER BY is_default DESC, created_at ASC`,
      [req.user.id]
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const parsed = companySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid company details' });
    }
    const d = parsed.data;
    const { rows } = await query(
      `INSERT INTO companies (
        owner_id, business_name, gstin, pan, address, state, country,
        phone, email, upi_id, bank_name, bank_account_number, bank_ifsc, invoice_prefix
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
      RETURNING ${COMPANY_SAFE_COLS}`,
      [
        req.user.id, d.business_name, d.gstin.toUpperCase(), d.pan.toUpperCase(),
        d.address, d.state, d.country, d.phone, d.email, d.upi_id,
        d.bank_name, d.bank_account_number, d.bank_ifsc.toUpperCase(), d.invoice_prefix.toUpperCase(),
      ]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const parsed = companySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid company details' });
    }
    const d = parsed.data;
    const { rows } = await query(
      `UPDATE companies SET
        business_name=$1, gstin=$2, pan=$3, address=$4, state=$5, country=$6,
        phone=$7, email=$8, upi_id=$9, bank_name=$10, bank_account_number=$11,
        bank_ifsc=$12, invoice_prefix=$13,
        gemini_api_key = CASE WHEN $14::boolean THEN '' WHEN $15 <> '' THEN $15 ELSE gemini_api_key END,
        updated_at=NOW()
       WHERE id=$16 AND owner_id=$17
       RETURNING id, owner_id, business_name, gstin, pan, address, state, country, phone, email, upi_id, bank_name, bank_account_number, bank_ifsc, invoice_prefix, is_default, (COALESCE(gemini_api_key, '') <> '') AS has_gemini_key, created_at, updated_at`,
      [
        d.business_name, d.gstin.toUpperCase(), d.pan.toUpperCase(), d.address, d.state,
        d.country, d.phone, d.email, d.upi_id, d.bank_name, d.bank_account_number,
        d.bank_ifsc.toUpperCase(), d.invoice_prefix.toUpperCase(),
        Boolean(d.clear_gemini_key), d.gemini_api_key || '',
        req.params.id, req.user.id,
      ]
    );
    if (!rows.length) return res.status(404).json({ error: 'Company not found' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

export default router;
