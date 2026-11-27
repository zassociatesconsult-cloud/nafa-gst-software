import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { requireAuth, requireCompany } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireCompany);

const productSchema = z.object({
  name: z.string().trim().min(1).max(160),
  hsn: z.string().trim().max(20).optional().default(''),
  unit: z.string().trim().max(20).optional().default('Nos'),
  rate: z.coerce.number().min(0).default(0),
  tax_percent: z.coerce.number().min(0).max(100).default(18),
  cess_percent: z.coerce.number().min(0).max(100).default(0),
  stock: z.coerce.number().default(0),
  low_stock_threshold: z.coerce.number().min(0).default(5),
});

router.get('/', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    const params = [req.company.id];
    let sql = 'SELECT * FROM products WHERE company_id = $1';
    if (q) {
      params.push(`%${q}%`);
      sql += ' AND (name ILIKE $2 OR hsn ILIKE $2)';
    }
    sql += ' ORDER BY name ASC';
    const { rows } = await query(sql, params);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const parsed = productSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid product data' });
    }
    const d = parsed.data;
    const { rows } = await query(
      `INSERT INTO products (company_id, name, hsn, unit, rate, tax_percent, cess_percent, stock, low_stock_threshold)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [req.company.id, d.name, d.hsn, d.unit, d.rate, d.tax_percent, d.cess_percent, d.stock, d.low_stock_threshold]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const parsed = productSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid product data' });
    }
    const d = parsed.data;
    const { rows } = await query(
      `UPDATE products SET name=$1, hsn=$2, unit=$3, rate=$4, tax_percent=$5, cess_percent=$6, stock=$7, low_stock_threshold=$8, updated_at=NOW()
       WHERE id=$9 AND company_id=$10 RETURNING *`,
      [d.name, d.hsn, d.unit, d.rate, d.tax_percent, d.cess_percent, d.stock, d.low_stock_threshold, req.params.id, req.company.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Product not found' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const { rowCount } = await query('DELETE FROM products WHERE id=$1 AND company_id=$2', [req.params.id, req.company.id]);
    if (!rowCount) return res.status(404).json({ error: 'Product not found' });
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

export default router;
