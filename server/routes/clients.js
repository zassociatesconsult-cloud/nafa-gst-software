import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { requireAuth, requireCompany } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireCompany);

const clientSchema = z.object({
  name: z.string().trim().min(1).max(160),
  gstin: z.string().trim().max(20).optional().default(''),
  phone: z.string().trim().max(30).optional().default(''),
  email: z.string().trim().max(120).optional().default(''),
  address: z.string().trim().max(500).optional().default(''),
  state: z.string().trim().max(80).optional().default(''),
  country: z.string().trim().max(80).optional().default('India'),
  is_sez: z.boolean().optional().default(false),
});

router.get('/', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    const params = [req.company.id];
    let sql = `
      SELECT c.*,
        COALESCE(SUM(CASE WHEN i.deleted_at IS NULL AND i.status != 'cancelled' AND i.invoice_type IN ('tax-invoice','bill-of-supply') THEN i.grand_total ELSE 0 END), 0) AS total_billed,
        COALESCE(SUM(CASE WHEN i.deleted_at IS NULL AND i.status != 'cancelled' AND i.invoice_type IN ('tax-invoice','bill-of-supply') THEN GREATEST(0, i.grand_total - i.paid_amount) ELSE 0 END), 0) AS total_outstanding,
        COUNT(CASE WHEN i.deleted_at IS NULL AND i.invoice_type IN ('tax-invoice','bill-of-supply') THEN 1 END)::int AS invoice_count
      FROM clients c
      LEFT JOIN invoices i ON i.client_id = c.id
      WHERE c.company_id = $1
    `;
    if (q) {
      params.push(`%${q}%`);
      sql += ` AND (c.name ILIKE $2 OR c.gstin ILIKE $2 OR c.phone ILIKE $2)`;
    }
    sql += ` GROUP BY c.id ORDER BY c.name ASC`;
    const { rows } = await query(sql, params);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const parsed = clientSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid client data' });
    }
    const d = parsed.data;
    const { rows } = await query(
      `INSERT INTO clients (company_id, name, gstin, phone, email, address, state, country, is_sez)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [req.company.id, d.name, d.gstin.toUpperCase(), d.phone, d.email, d.address, d.state, d.country, d.is_sez]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const parsed = clientSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid client data' });
    }
    const d = parsed.data;
    const { rows } = await query(
      `UPDATE clients SET name=$1, gstin=$2, phone=$3, email=$4, address=$5, state=$6, country=$7, is_sez=$8, updated_at=NOW()
       WHERE id=$9 AND company_id=$10 RETURNING *`,
      [d.name, d.gstin.toUpperCase(), d.phone, d.email, d.address, d.state, d.country, d.is_sez, req.params.id, req.company.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Client not found' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const { rowCount } = await query('DELETE FROM clients WHERE id=$1 AND company_id=$2', [req.params.id, req.company.id]);
    if (!rowCount) return res.status(404).json({ error: 'Client not found' });
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

export default router;
