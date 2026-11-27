import { Router } from 'express';
import { query } from '../db/pool.js';
import { requireAuth, requireCompany } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireCompany);

router.get('/summary', async (req, res, next) => {
  try {
    const fyStartYear = parseInt(req.query.fyStart || String(new Date().getFullYear() - (new Date().getMonth() < 3 ? 1 : 0)), 10);
    const fyFrom = `${fyStartYear}-04-01`;
    const fyTo = `${fyStartYear + 1}-03-31`;
    const from = String(req.query.from || fyFrom);
    const to = String(req.query.to || fyTo);

    const [salesAgg, purchAgg, expAgg, monthlySales, monthlyPurch, topCustomers, recentInvoices, lowStock, audit] = await Promise.all([
      query(
        `SELECT
          COALESCE(SUM(taxable_amount), 0) AS sales_taxable,
          COALESCE(SUM(cgst_total), 0) AS cgst,
          COALESCE(SUM(sgst_total), 0) AS sgst,
          COALESCE(SUM(utgst_total), 0) AS utgst,
          COALESCE(SUM(igst_total), 0) AS igst,
          COALESCE(SUM(cess_total), 0) AS cess,
          COALESCE(SUM(cgst_total + sgst_total + utgst_total + igst_total + cess_total), 0) AS output_gst,
          COALESCE(SUM(GREATEST(0, grand_total - paid_amount)), 0) AS receivable,
          COALESCE(SUM(CASE WHEN status IN ('unpaid','partial') AND due_date IS NOT NULL AND due_date < CURRENT_DATE THEN GREATEST(0, grand_total - paid_amount) ELSE 0 END), 0) AS overdue_amount,
          COUNT(CASE WHEN status IN ('unpaid','partial') AND due_date IS NOT NULL AND due_date < CURRENT_DATE THEN 1 END)::int AS overdue_count
         FROM invoices
         WHERE company_id=$1 AND deleted_at IS NULL AND status != 'cancelled'
           AND invoice_type IN ('tax-invoice','bill-of-supply')
           AND invoice_date BETWEEN $2 AND $3`,
        [req.company.id, from, to]
      ),
      query(
        `SELECT
          COALESCE(SUM(taxable_amount), 0) AS purchases_taxable,
          COALESCE(SUM(cgst_total + sgst_total + igst_total + cess_total), 0) AS input_gst,
          COALESCE(SUM(GREATEST(0, grand_total - paid_amount)), 0) AS payable
         FROM purchases
         WHERE company_id=$1 AND bill_date BETWEEN $2 AND $3`,
        [req.company.id, from, to]
      ),
      query(
        `SELECT COALESCE(SUM(amount), 0) AS total_expenses, COALESCE(SUM(gst_amount), 0) AS expense_gst
         FROM expenses WHERE company_id=$1 AND expense_date BETWEEN $2 AND $3`,
        [req.company.id, from, to]
      ),
      query(
        `SELECT TO_CHAR(invoice_date, 'YYYY-MM') AS ym, COALESCE(SUM(taxable_amount), 0) AS total
         FROM invoices
         WHERE company_id=$1 AND deleted_at IS NULL AND status != 'cancelled'
           AND invoice_type IN ('tax-invoice','bill-of-supply')
           AND invoice_date BETWEEN $2 AND $3
         GROUP BY ym`,
        [req.company.id, fyFrom, fyTo]
      ),
      query(
        `SELECT TO_CHAR(bill_date, 'YYYY-MM') AS ym, COALESCE(SUM(taxable_amount), 0) AS total
         FROM purchases WHERE company_id=$1 AND bill_date BETWEEN $2 AND $3
         GROUP BY ym`,
        [req.company.id, fyFrom, fyTo]
      ),
      query(
        `SELECT client_name AS name, COALESCE(SUM(grand_total), 0) AS amount
         FROM invoices
         WHERE company_id=$1 AND deleted_at IS NULL AND status != 'cancelled'
           AND invoice_type IN ('tax-invoice','bill-of-supply')
           AND invoice_date BETWEEN $2 AND $3
         GROUP BY client_name ORDER BY amount DESC LIMIT 5`,
        [req.company.id, from, to]
      ),
      query(
        `SELECT id, invoice_number, invoice_type, client_name, invoice_date, due_date, grand_total, paid_amount, status
         FROM invoices
         WHERE company_id=$1 AND deleted_at IS NULL AND invoice_date BETWEEN $2 AND $3
         ORDER BY invoice_date DESC, created_at DESC LIMIT 5`,
        [req.company.id, from, to]
      ),
      query(
        `SELECT id, name, stock, low_stock_threshold, unit
         FROM products WHERE company_id=$1 AND stock <= low_stock_threshold
         ORDER BY stock ASC LIMIT 8`,
        [req.company.id]
      ),
      query(
        `SELECT action, entity_type, details, created_at
         FROM audit_logs WHERE company_id=$1 ORDER BY created_at DESC LIMIT 8`,
        [req.company.id]
      ),
    ]);

    const s = salesAgg.rows[0];
    const p = purchAgg.rows[0];
    const e = expAgg.rows[0];
    const outputGst = Number(s.output_gst || 0);
    const inputGst = Number(p.input_gst || 0) + Number(e.expense_gst || 0);

    res.json({
      kpis: {
        salesTaxable: Number(s.sales_taxable),
        purchasesTaxable: Number(p.purchases_taxable),
        outputGst,
        inputGst,
        netGstPayable: Math.max(0, outputGst - inputGst),
        itcCarryForward: Math.max(0, inputGst - outputGst),
        gstSplit: {
          cgst: Number(s.cgst),
          sgst: Number(s.sgst),
          utgst: Number(s.utgst),
          igst: Number(s.igst),
          cess: Number(s.cess),
        },
        receivable: Number(s.receivable),
        payable: Number(p.payable),
        overdueAmount: Number(s.overdue_amount),
        overdueCount: s.overdue_count,
        totalExpenses: Number(e.total_expenses),
      },
      monthlySales: monthlySales.rows,
      monthlyPurchases: monthlyPurch.rows,
      topCustomers: topCustomers.rows,
      recentInvoices: recentInvoices.rows,
      lowStock: lowStock.rows,
      recentAudit: audit.rows,
    });
  } catch (err) {
    next(err);
  }
});

// GSTR-1 JSON export (live from PostgreSQL)
router.get('/gstr1', async (req, res, next) => {
  try {
    const from = String(req.query.from || '');
    const to = String(req.query.to || '');
    const params = [req.company.id];
    let dateFilter = '';
    if (from && to) {
      params.push(from, to);
      dateFilter = 'AND invoice_date BETWEEN $2 AND $3';
    }
    const { rows } = await query(
      `SELECT * FROM invoices
       WHERE company_id=$1 AND deleted_at IS NULL AND status != 'cancelled'
         AND invoice_type = 'tax-invoice' ${dateFilter}
       ORDER BY invoice_date ASC`,
      params
    );

    const b2bMap = new Map();
    const b2cs = [];

    for (const inv of rows) {
      const gstin = (inv.client_gstin || '').trim();
      const total = Number(inv.grand_total);
      const taxable = Number(inv.taxable_amount);
      if (gstin.length === 15) {
        if (!b2bMap.has(gstin)) b2bMap.set(gstin, { ctin: gstin, inv: [] });
        b2bMap.get(gstin).inv.push({
          inum: inv.invoice_number,
          idt: inv.invoice_date,
          val: total,
          pos: inv.place_of_supply,
          rchrg: inv.reverse_charge ? 'Y' : 'N',
          txval: taxable,
          camt: Number(inv.cgst_total),
          samt: Number(inv.sgst_total) + Number(inv.utgst_total),
          iamt: Number(inv.igst_total),
          csamt: Number(inv.cess_total),
        });
      } else {
        b2cs.push({
          pos: inv.place_of_supply,
          txval: taxable,
          camt: Number(inv.cgst_total),
          samt: Number(inv.sgst_total) + Number(inv.utgst_total),
          iamt: Number(inv.igst_total),
          csamt: Number(inv.cess_total),
        });
      }
    }

    res.json({
      gstin: req.company.gstin || '',
      fp: from ? `${from.slice(5, 7)}${from.slice(0, 4)}` : '',
      b2b: Array.from(b2bMap.values()),
      b2cs,
      invoiceCount: rows.length,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
