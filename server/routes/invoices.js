import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db/pool.js';
import { requireAuth, requireCompany, writeAudit } from '../middleware/auth.js';
import { computeServerInvoiceTotals, getFinancialYearLabel, INVOICE_TYPES } from '../utils/gstCalc.js';

const router = Router();
router.use(requireAuth, requireCompany);

const itemSchema = z.object({
  productId: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(1),
  hsn: z.string().trim().max(20).optional().default(''),
  quantity: z.coerce.number().positive(),
  unit: z.string().trim().max(20).optional().default('Nos'),
  rate: z.coerce.number().min(0),
  discountPercent: z.coerce.number().min(0).max(100).optional().default(0),
  taxPercent: z.coerce.number().min(0).max(100).optional().default(18),
  cessPercent: z.coerce.number().min(0).max(100).optional().default(0),
});

const invoiceSchema = z.object({
  clientId: z.string().uuid().nullable().optional(),
  clientName: z.string().trim().min(1),
  clientGstin: z.string().trim().max(20).optional().default(''),
  clientState: z.string().trim().max(80).optional().default(''),
  clientAddress: z.string().trim().max(500).optional().default(''),
  isSEZ: z.boolean().optional().default(false),
  invoiceNumber: z.string().trim().max(60).optional().default(''),
  invoiceType: z.enum(['tax-invoice', 'bill-of-supply', 'proforma', 'quotation', 'credit-note', 'delivery-challan']).default('tax-invoice'),
  invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  placeOfSupply: z.string().trim().max(80).optional().default(''),
  reverseCharge: z.boolean().optional().default(false),
  taxInclusive: z.boolean().optional().default(false),
  currency: z.string().trim().max(10).optional().default('INR'),
  notes: z.string().max(2000).optional().default(''),
  terms: z.string().max(4000).optional().default(''),
  items: z.array(itemSchema).min(1),
});

function formatDocNumber(prefix, fyLabel, seq) {
  return `${prefix}/${fyLabel}/${String(seq).padStart(4, '0')}`;
}

router.get('/next-number', async (req, res, next) => {
  try {
    const docType = String(req.query.type || 'tax-invoice');
    const dateStr = String(req.query.date || new Date().toISOString().slice(0, 10));
    const fy = getFinancialYearLabel(dateStr);
    const typeCfg = INVOICE_TYPES[docType] || INVOICE_TYPES['tax-invoice'];
    const prefix = docType === 'tax-invoice' ? (req.company.invoice_prefix || 'INV') : typeCfg.prefix;

    const { rows } = await query(
      'SELECT last_number FROM invoice_counters WHERE company_id=$1 AND doc_type=$2 AND fy_label=$3',
      [req.company.id, docType, fy]
    );
    const nextSeq = (rows[0]?.last_number || 0) + 1;
    res.json({ nextNumber: formatDocNumber(prefix, fy, nextSeq), fy, nextSeq });
  } catch (err) {
    next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    const status = String(req.query.status || '').trim();
    const type = String(req.query.type || '').trim();
    const from = String(req.query.from || '').trim();
    const to = String(req.query.to || '').trim();
    const page = Math.max(1, parseInt(req.query.page || '1', 10));
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || '25', 10)));
    const offset = (page - 1) * limit;

    const params = [req.company.id];
    const where = ['company_id = $1', 'deleted_at IS NULL'];

    if (q) {
      params.push(`%${q}%`);
      where.push(`(invoice_number ILIKE $${params.length} OR client_name ILIKE $${params.length} OR client_gstin ILIKE $${params.length})`);
    }
    if (status && status !== 'all') {
      if (status === 'overdue') {
        where.push(`status IN ('unpaid', 'partial') AND due_date IS NOT NULL AND due_date < CURRENT_DATE`);
      } else {
        params.push(status);
        where.push(`status = $${params.length}`);
      }
    }
    if (type && type !== 'all') {
      params.push(type);
      where.push(`invoice_type = $${params.length}`);
    }
    if (from) {
      params.push(from);
      where.push(`invoice_date >= $${params.length}`);
    }
    if (to) {
      params.push(to);
      where.push(`invoice_date <= $${params.length}`);
    }

    const whereSql = where.join(' AND ');
    const countRes = await query(`SELECT COUNT(*)::int AS total FROM invoices WHERE ${whereSql}`, params);

    params.push(limit, offset);
    const { rows } = await query(
      `SELECT * FROM invoices WHERE ${whereSql} ORDER BY invoice_date DESC, created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    res.json({ items: rows, total: countRes.rows[0].total, page, limit });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const invRes = await query(
      'SELECT * FROM invoices WHERE id=$1 AND company_id=$2 AND deleted_at IS NULL',
      [req.params.id, req.company.id]
    );
    if (!invRes.rows.length) return res.status(404).json({ error: 'Invoice not found' });

    const itemsRes = await query(
      'SELECT * FROM invoice_items WHERE invoice_id=$1 ORDER BY line_order ASC',
      [req.params.id]
    );
    res.json({ ...invRes.rows[0], items: itemsRes.rows });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const parsed = invoiceSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid invoice payload' });
    }
    const d = parsed.data;

    const calc = computeServerInvoiceTotals({
      items: d.items,
      companyState: req.company.state,
      companyGstin: req.company.gstin,
      placeOfSupply: d.placeOfSupply,
      clientState: d.clientState,
      clientGstin: d.clientGstin,
      isSEZ: d.isSEZ,
      invoiceType: d.invoiceType,
      taxInclusive: d.taxInclusive,
      reverseCharge: d.reverseCharge,
    });

    const created = await withTransaction(async (client) => {
      let invNumber = d.invoiceNumber;
      const fy = getFinancialYearLabel(d.invoiceDate);
      const typeCfg = INVOICE_TYPES[d.invoiceType] || INVOICE_TYPES['tax-invoice'];
      const prefix = d.invoiceType === 'tax-invoice' ? (req.company.invoice_prefix || 'INV') : typeCfg.prefix;

      if (!invNumber) {
        const seqRes = await client.query(
          `INSERT INTO invoice_counters (company_id, doc_type, fy_label, last_number)
           VALUES ($1, $2, $3, 1)
           ON CONFLICT (company_id, doc_type, fy_label)
           DO UPDATE SET last_number = invoice_counters.last_number + 1
           RETURNING last_number`,
          [req.company.id, d.invoiceType, fy]
        );
        invNumber = formatDocNumber(prefix, fy, seqRes.rows[0].last_number);
      }

      const invRes = await client.query(
        `INSERT INTO invoices (
          company_id, client_id, client_name, client_gstin, client_state, client_address,
          invoice_number, invoice_type, invoice_date, due_date, place_of_supply,
          reverse_charge, tax_inclusive, currency,
          subtotal, discount_total, taxable_amount, cgst_total, sgst_total, utgst_total,
          igst_total, cess_total, round_off, grand_total, paid_amount, status, notes, terms, created_by
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,
          $15,$16,$17,$18,$19,$20,$21,$22,$23,$24,0,'unpaid',$25,$26,$27
        ) RETURNING *`,
        [
          req.company.id, d.clientId || null, d.clientName, d.clientGstin.toUpperCase(), d.clientState, d.clientAddress,
          invNumber, d.invoiceType, d.invoiceDate, d.dueDate || null, d.placeOfSupply || d.clientState || req.company.state,
          d.reverseCharge, d.taxInclusive, d.currency,
          calc.subtotal, calc.discountTotal, calc.taxableAmount, calc.cgstTotal, calc.sgstTotal, calc.utgstTotal,
          calc.igstTotal, calc.cessTotal, calc.roundOff, calc.grandTotal, d.notes, d.terms, req.user.id,
        ]
      );
      const invoice = invRes.rows[0];

      for (const it of calc.items) {
        await client.query(
          `INSERT INTO invoice_items (
            invoice_id, product_id, line_order, name, hsn, quantity, unit, rate,
            discount_percent, tax_percent, cess_percent, taxable_amount,
            cgst, sgst, utgst, igst, cess, line_total
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
          [
            invoice.id, it.productId, it.lineOrder, it.name, it.hsn, it.quantity, it.unit, it.rate,
            it.discountPercent, it.taxPercent, it.cessPercent, it.taxableAmount,
            it.cgst, it.sgst, it.utgst, it.igst, it.cess, it.lineTotal,
          ]
        );
        if (it.productId && typeCfg.countsAsSale) {
          await client.query(
            'UPDATE products SET stock = stock - $1, updated_at = NOW() WHERE id = $2 AND company_id = $3',
            [it.quantity, it.productId, req.company.id]
          );
        }
      }

      await writeAudit(client, {
        companyId: req.company.id,
        userId: req.user.id,
        action: 'create',
        entityType: 'invoice',
        entityId: invoice.id,
        details: { invoiceNumber: invNumber, grandTotal: calc.grandTotal },
      });

      return { ...invoice, items: calc.items };
    });

    res.status(201).json(created);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Invoice number already exists for this company' });
    }
    next(err);
  }
});

router.post('/:id/status', async (req, res, next) => {
  try {
    const status = String(req.body?.status || '');
    if (!['unpaid', 'partial', 'paid', 'cancelled'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }
    const updated = await withTransaction(async (client) => {
      const existing = await client.query(
        'SELECT * FROM invoices WHERE id=$1 AND company_id=$2 AND deleted_at IS NULL',
        [req.params.id, req.company.id]
      );
      if (!existing.rows.length) return null;
      const inv = existing.rows[0];
      const nextPaid = status === 'paid' ? inv.grand_total : status === 'unpaid' ? 0 : inv.paid_amount;

      const resInv = await client.query(
        'UPDATE invoices SET status=$1, paid_amount=$2, updated_at=NOW() WHERE id=$3 RETURNING *',
        [status, nextPaid, inv.id]
      );

      // Restore stock when transitioning into cancelled, deduct when un-cancelling
      const typeCfg = INVOICE_TYPES[inv.invoice_type];
      if (typeCfg?.countsAsSale && inv.status !== status && (inv.status === 'cancelled' || status === 'cancelled')) {
        const items = (await client.query('SELECT product_id, quantity FROM invoice_items WHERE invoice_id=$1', [inv.id])).rows;
        const sign = status === 'cancelled' ? 1 : -1;
        for (const it of items) {
          if (it.product_id) {
            await client.query(
              'UPDATE products SET stock = stock + $1 WHERE id = $2 AND company_id = $3',
              [sign * Number(it.quantity), it.product_id, req.company.id]
            );
          }
        }
      }
      return resInv.rows[0];
    });
    if (!updated) return res.status(404).json({ error: 'Invoice not found' });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const deleted = await withTransaction(async (client) => {
      const existing = await client.query(
        'SELECT * FROM invoices WHERE id=$1 AND company_id=$2 AND deleted_at IS NULL',
        [req.params.id, req.company.id]
      );
      if (!existing.rows.length) return null;
      const inv = existing.rows[0];
      const typeCfg = INVOICE_TYPES[inv.invoice_type];
      if (typeCfg?.countsAsSale && inv.status !== 'cancelled') {
        const items = (await client.query('SELECT product_id, quantity FROM invoice_items WHERE invoice_id=$1', [inv.id])).rows;
        for (const it of items) {
          if (it.product_id) {
            await client.query(
              'UPDATE products SET stock = stock + $1 WHERE id = $2 AND company_id = $3',
              [Number(it.quantity), it.product_id, req.company.id]
            );
          }
        }
      }
      await client.query('UPDATE invoices SET deleted_at=NOW(), updated_at=NOW() WHERE id=$1', [inv.id]);
      await writeAudit(client, {
        companyId: req.company.id,
        userId: req.user.id,
        action: 'delete',
        entityType: 'invoice',
        entityId: inv.id,
        details: { invoiceNumber: inv.invoice_number },
      });
      return inv;
    });
    if (!deleted) return res.status(404).json({ error: 'Invoice not found' });
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

export default router;
