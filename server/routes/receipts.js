import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db/pool.js';
import { requireAuth, requireCompany } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireCompany);

const receiptSchema = z.object({
  invoiceId: z.string().uuid().nullable().optional(),
  clientId: z.string().uuid().nullable().optional(),
  receiptDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount: z.coerce.number().positive(),
  paymentMode: z.string().trim().max(40).default('UPI'),
  reference: z.string().trim().max(120).optional().default(''),
  notes: z.string().max(500).optional().default(''),
});

router.get('/', async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT r.*, i.invoice_number, COALESCE(c.name, i.client_name) AS party_name
       FROM receipts r
       LEFT JOIN invoices i ON i.id = r.invoice_id
       LEFT JOIN clients c ON c.id = r.client_id
       WHERE r.company_id = $1
       ORDER BY r.receipt_date DESC, r.created_at DESC`,
      [req.company.id]
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const parsed = receiptSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid receipt' });
    }
    const d = parsed.data;

    const receipt = await withTransaction(async (client) => {
      const seqRes = await client.query(
        `INSERT INTO invoice_counters (company_id, doc_type, fy_label, last_number)
         VALUES ($1, 'receipt', 'ALL', 1)
         ON CONFLICT (company_id, doc_type, fy_label)
         DO UPDATE SET last_number = invoice_counters.last_number + 1
         RETURNING last_number`,
        [req.company.id]
      );
      const receiptNumber = `RCP/${String(seqRes.rows[0].last_number).padStart(4, '0')}`;

      const ins = await client.query(
        `INSERT INTO receipts (company_id, invoice_id, client_id, receipt_number, receipt_date, amount, payment_mode, reference, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
        [req.company.id, d.invoiceId || null, d.clientId || null, receiptNumber, d.receiptDate, d.amount, d.paymentMode, d.reference, d.notes]
      );

      if (d.invoiceId) {
        const invRes = await client.query(
          'SELECT id, grand_total, paid_amount, status FROM invoices WHERE id=$1 AND company_id=$2 AND deleted_at IS NULL',
          [d.invoiceId, req.company.id]
        );
        if (invRes.rows.length && invRes.rows[0].status !== 'cancelled') {
          const inv = invRes.rows[0];
          const nextPaid = Math.round((Number(inv.paid_amount) + d.amount) * 100) / 100;
          const nextStatus = nextPaid >= Number(inv.grand_total) ? 'paid' : nextPaid > 0 ? 'partial' : 'unpaid';
          await client.query(
            'UPDATE invoices SET paid_amount=$1, status=$2, updated_at=NOW() WHERE id=$3',
            [nextPaid, nextStatus, inv.id]
          );
        }
      }
      return ins.rows[0];
    });

    res.status(201).json(receipt);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const deleted = await withTransaction(async (client) => {
      const existing = await client.query('SELECT * FROM receipts WHERE id=$1 AND company_id=$2', [req.params.id, req.company.id]);
      if (!existing.rows.length) return false;
      const r = existing.rows[0];
      if (r.invoice_id) {
        const invRes = await client.query('SELECT id, grand_total, paid_amount, status FROM invoices WHERE id=$1', [r.invoice_id]);
        if (invRes.rows.length && invRes.rows[0].status !== 'cancelled') {
          const inv = invRes.rows[0];
          const nextPaid = Math.max(0, Math.round((Number(inv.paid_amount) - Number(r.amount)) * 100) / 100);
          const nextStatus = nextPaid >= Number(inv.grand_total) ? 'paid' : nextPaid > 0 ? 'partial' : 'unpaid';
          await client.query('UPDATE invoices SET paid_amount=$1, status=$2, updated_at=NOW() WHERE id=$3', [nextPaid, nextStatus, inv.id]);
        }
      }
      await client.query('DELETE FROM receipts WHERE id=$1', [r.id]);
      return true;
    });
    if (!deleted) return res.status(404).json({ error: 'Receipt not found' });
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

export default router;
