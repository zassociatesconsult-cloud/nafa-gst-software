import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { requireAuth, requireCompany } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireCompany);

const expenseSchema = z.object({
  category: z.string().trim().min(1).max(80).default('General'),
  vendor_name: z.string().trim().max(120).optional().default(''),
  description: z.string().trim().min(1).max(300),
  amount: z.coerce.number().positive(),
  gst_amount: z.coerce.number().min(0).default(0),
  expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  payment_mode: z.string().trim().max(40).optional().default('UPI'),
});

router.get('/', async (req, res, next) => {
  try {
    const { rows } = await query(
      'SELECT * FROM expenses WHERE company_id=$1 ORDER BY expense_date DESC, created_at DESC',
      [req.company.id]
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const parsed = expenseSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid expense data' });
    }
    const d = parsed.data;
    const { rows } = await query(
      `INSERT INTO expenses (company_id, category, vendor_name, description, amount, gst_amount, expense_date, payment_mode)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [req.company.id, d.category, d.vendor_name, d.description, d.amount, d.gst_amount, d.expense_date, d.payment_mode]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const { rowCount } = await query('DELETE FROM expenses WHERE id=$1 AND company_id=$2', [req.params.id, req.company.id]);
    if (!rowCount) return res.status(404).json({ error: 'Expense not found' });
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

export default router;
