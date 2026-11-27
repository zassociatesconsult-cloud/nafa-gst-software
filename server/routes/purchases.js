import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db/pool.js';
import { requireAuth, requireCompany } from '../middleware/auth.js';
import { getStateInfo } from '../utils/gstCalc.js';

const router = Router();
router.use(requireAuth, requireCompany);

const purchaseSchema = z.object({
  supplierName: z.string().trim().min(1),
  supplierGstin: z.string().trim().max(20).optional().default(''),
  supplierState: z.string().trim().max(80).optional().default(''),
  billNumber: z.string().trim().min(1).max(60),
  billDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(['unpaid', 'paid', 'partial']).optional().default('unpaid'),
  notes: z.string().max(1000).optional().default(''),
  items: z.array(
    z.object({
      productId: z.string().uuid().nullable().optional(),
      name: z.string().trim().min(1),
      hsn: z.string().trim().max(20).optional().default(''),
      quantity: z.coerce.number().positive(),
      unit: z.string().trim().max(20).optional().default('Nos'),
      rate: z.coerce.number().min(0),
      taxPercent: z.coerce.number().min(0).max(100).default(18),
      cessPercent: z.coerce.number().min(0).max(100).default(0),
    })
  ).min(1),
});

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

router.get('/', async (req, res, next) => {
  try {
    const { rows } = await query(
      'SELECT * FROM purchases WHERE company_id=$1 ORDER BY bill_date DESC, created_at DESC',
      [req.company.id]
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const parsed = purchaseSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid purchase payload' });
    }
    const d = parsed.data;
    const compInfo = getStateInfo(req.company.state) || getStateInfo(req.company.gstin);
    const supInfo = getStateInfo(d.supplierState) || getStateInfo(d.supplierGstin);
    const isInter = Boolean(compInfo && supInfo && compInfo.code !== supInfo.code);

    let taxable = 0;
    let cgst = 0;
    let sgst = 0;
    let igst = 0;
    let cess = 0;

    const lines = d.items.map((it) => {
      const base = r2(it.quantity * it.rate);
      const t = r2((base * it.taxPercent) / 100);
      const c = r2((base * it.cessPercent) / 100);
      taxable = r2(taxable + base);
      if (isInter) igst = r2(igst + t);
      else {
        cgst = r2(cgst + r2(t / 2));
        sgst = r2(sgst + r2(t / 2));
      }
      cess = r2(cess + c);
      return { ...it, lineTotal: r2(base + t + c) };
    });

    const grandTotal = r2(taxable + cgst + sgst + igst + cess);

    const created = await withTransaction(async (client) => {
      const resP = await client.query(
        `INSERT INTO purchases (
          company_id, supplier_name, supplier_gstin, supplier_state, bill_number, bill_date,
          taxable_amount, cgst_total, sgst_total, igst_total, cess_total, grand_total, paid_amount, status, notes
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
        [
          req.company.id, d.supplierName, d.supplierGstin.toUpperCase(), d.supplierState,
          d.billNumber, d.billDate, taxable, cgst, sgst, igst, cess, grandTotal,
          d.status === 'paid' ? grandTotal : 0, d.status, d.notes,
        ]
      );
      const purchase = resP.rows[0];
      for (const it of lines) {
        await client.query(
          `INSERT INTO purchase_items (purchase_id, product_id, name, hsn, quantity, unit, rate, tax_percent, cess_percent, line_total)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [purchase.id, it.productId || null, it.name, it.hsn, it.quantity, it.unit, it.rate, it.taxPercent, it.cessPercent, it.lineTotal]
        );
        if (it.productId) {
          await client.query(
            'UPDATE products SET stock = stock + $1, updated_at = NOW() WHERE id = $2 AND company_id = $3',
            [it.quantity, it.productId, req.company.id]
          );
        }
      }
      return purchase;
    });

    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const deleted = await withTransaction(async (client) => {
      const existing = await client.query('SELECT * FROM purchases WHERE id=$1 AND company_id=$2', [req.params.id, req.company.id]);
      if (!existing.rows.length) return false;
      const items = (await client.query('SELECT product_id, quantity FROM purchase_items WHERE purchase_id=$1', [req.params.id])).rows;
      for (const it of items) {
        if (it.product_id) {
          await client.query(
            'UPDATE products SET stock = stock - $1 WHERE id = $2 AND company_id = $3',
            [Number(it.quantity), it.product_id, req.company.id]
          );
        }
      }
      await client.query('DELETE FROM purchases WHERE id=$1', [req.params.id]);
      return true;
    });
    if (!deleted) return res.status(404).json({ error: 'Purchase not found' });
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

export default router;
