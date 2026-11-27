import { Router } from 'express';
import { query } from '../db/pool.js';
import { requireAuth, requireCompany } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireCompany);

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
const FALLBACK_MODELS = [
  GEMINI_MODEL,
  'gemini-3.8-flash',
  'gemini-3.7-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-flash-latest',
].filter((m, idx, arr) => m && arr.indexOf(m) === idx);

function parseModelJson(text) {
  const cleaned = String(text || '{}')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  return JSON.parse(cleaned || '{}');
}

function resolveApiKey(company) {
  return (company?.gemini_api_key || process.env.GEMINI_API_KEY || '').trim();
}

async function callGemini(apiKey, payload) {
  let lastErr = null;
  for (const model of FALLBACK_MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return data;

    const msg = data?.error?.message || `Gemini API error (${res.status})`;
    const retryable =
      res.status === 503 ||
      res.status === 429 ||
      res.status === 404 ||
      /no longer available|high demand|overloaded/i.test(msg);
    lastErr = new Error(msg);
    lastErr.status = res.status === 429 ? 429 : 502;
    if (!retryable) throw lastErr;
  }
  throw lastErr || new Error('All Gemini models failed.');
}

async function logAiUsage(companyId, userId, feature) {
  try {
    await query(
      'INSERT INTO ai_usage_logs (company_id, user_id, feature) VALUES ($1, $2, $3)',
      [companyId, userId, feature]
    );
  } catch {
    // non-fatal
  }
}

// Safe, read-only PostgreSQL tools scoped strictly to companyId
async function runBookTool(companyId, name, args = {}) {
  switch (name) {
    case 'get_business_summary': {
      const from = args.from || '2000-01-01';
      const to = args.to || '2099-12-31';
      const [sales, purch, exp] = await Promise.all([
        query(
          `SELECT COUNT(*)::int AS invoice_count,
                  COALESCE(SUM(taxable_amount), 0) AS sales_taxable,
                  COALESCE(SUM(cgst_total + sgst_total + utgst_total + igst_total + cess_total), 0) AS output_gst,
                  COALESCE(SUM(grand_total), 0) AS sales_total,
                  COALESCE(SUM(GREATEST(0, grand_total - paid_amount)), 0) AS receivable
           FROM invoices
           WHERE company_id=$1 AND deleted_at IS NULL AND status != 'cancelled'
             AND invoice_type IN ('tax-invoice','bill-of-supply')
             AND invoice_date BETWEEN $2 AND $3`,
          [companyId, from, to]
        ),
        query(
          `SELECT COUNT(*)::int AS purchase_count,
                  COALESCE(SUM(taxable_amount), 0) AS purchases_taxable,
                  COALESCE(SUM(cgst_total + sgst_total + igst_total + cess_total), 0) AS input_gst,
                  COALESCE(SUM(GREATEST(0, grand_total - paid_amount)), 0) AS payable
           FROM purchases WHERE company_id=$1 AND bill_date BETWEEN $2 AND $3`,
          [companyId, from, to]
        ),
        query(
          `SELECT COUNT(*)::int AS expense_count,
                  COALESCE(SUM(amount), 0) AS total_expenses,
                  COALESCE(SUM(gst_amount), 0) AS expense_gst
           FROM expenses WHERE company_id=$1 AND expense_date BETWEEN $2 AND $3`,
          [companyId, from, to]
        ),
      ]);
      const s = sales.rows[0];
      const p = purch.rows[0];
      const e = exp.rows[0];
      const outputGst = Number(s.output_gst);
      const inputGst = Number(p.input_gst) + Number(e.expense_gst);
      return {
        period: { from, to },
        ...s,
        ...p,
        ...e,
        net_gst_payable: Math.max(0, outputGst - inputGst),
        itc_carry_forward: Math.max(0, inputGst - outputGst),
      };
    }
    case 'get_overdue_invoices': {
      const { rows } = await query(
        `SELECT invoice_number, client_name, invoice_date, due_date, grand_total, paid_amount,
                (grand_total - paid_amount) AS balance_due,
                (CURRENT_DATE - due_date) AS days_overdue
         FROM invoices
         WHERE company_id=$1 AND deleted_at IS NULL
           AND status IN ('unpaid', 'partial')
           AND due_date IS NOT NULL AND due_date < CURRENT_DATE
         ORDER BY due_date ASC LIMIT 25`,
        [companyId]
      );
      return { overdue: rows };
    }
    case 'get_low_stock_products': {
      const { rows } = await query(
        `SELECT name, hsn, unit, stock, low_stock_threshold, rate
         FROM products
         WHERE company_id=$1 AND stock <= low_stock_threshold
         ORDER BY stock ASC LIMIT 25`,
        [companyId]
      );
      return { low_stock: rows };
    }
    case 'get_recent_invoices': {
      const limit = Math.min(20, Math.max(1, Number(args.limit) || 10));
      const { rows } = await query(
        `SELECT invoice_number, invoice_type, client_name, invoice_date, due_date, grand_total, paid_amount, status
         FROM invoices
         WHERE company_id=$1 AND deleted_at IS NULL
         ORDER BY invoice_date DESC, created_at DESC LIMIT $2`,
        [companyId, limit]
      );
      return { invoices: rows };
    }
    case 'get_top_clients': {
      const { rows } = await query(
        `SELECT client_name,
                COUNT(*)::int AS invoice_count,
                COALESCE(SUM(grand_total), 0) AS total_billed,
                COALESCE(SUM(GREATEST(0, grand_total - paid_amount)), 0) AS outstanding
         FROM invoices
         WHERE company_id=$1 AND deleted_at IS NULL AND status != 'cancelled'
           AND invoice_type IN ('tax-invoice','bill-of-supply')
         GROUP BY client_name ORDER BY total_billed DESC LIMIT 10`,
        [companyId]
      );
      return { clients: rows };
    }
    default:
      return { error: `Unknown tool: ${name}` };
  }
}

const BOOK_TOOLS = [
  {
    functionDeclarations: [
      {
        name: 'get_business_summary',
        description: 'Get total sales, purchases, expenses, output GST, input tax credit (ITC), net GST payable, receivables, and payables for a date range (YYYY-MM-DD).',
        parameters: {
          type: 'OBJECT',
          properties: {
            from: { type: 'STRING', description: 'Start date YYYY-MM-DD (optional)' },
            to: { type: 'STRING', description: 'End date YYYY-MM-DD (optional)' },
          },
        },
      },
      {
        name: 'get_overdue_invoices',
        description: 'List unpaid or partially paid invoices that are past their due date, with balance due and days overdue.',
        parameters: { type: 'OBJECT', properties: {} },
      },
      {
        name: 'get_low_stock_products',
        description: 'List products whose stock is at or below their low stock threshold.',
        parameters: { type: 'OBJECT', properties: {} },
      },
      {
        name: 'get_recent_invoices',
        description: 'List the most recent invoices with client name, amount, and payment status.',
        parameters: {
          type: 'OBJECT',
          properties: {
            limit: { type: 'INTEGER', description: 'Number of invoices to return (default 10, max 20)' },
          },
        },
      },
      {
        name: 'get_top_clients',
        description: 'Get top customers ranked by total billed amount and their outstanding balance.',
        parameters: { type: 'OBJECT', properties: {} },
      },
    ],
  },
];

// Status endpoint so UI knows whether Gemini key is configured
router.get('/status', (req, res) => {
  const hasCompanyKey = Boolean(req.company?.gemini_api_key?.trim());
  const hasEnvKey = Boolean(process.env.GEMINI_API_KEY?.trim());
  res.json({
    configured: hasCompanyKey || hasEnvKey,
    source: hasCompanyKey ? 'company' : hasEnvKey ? 'server' : 'none',
    model: GEMINI_MODEL,
  });
});

// 1. Ask Your Books (Chat + PostgreSQL Tool Calling)
router.post('/chat', async (req, res, next) => {
  try {
    const apiKey = resolveApiKey(req.company);
    if (!apiKey) {
      return res.status(400).json({
        error: 'Gemini API key not configured. Add GEMINI_API_KEY in .env or paste your free AI Studio key in Settings.',
      });
    }
    const question = String(req.body?.message || '').trim();
    if (!question) return res.status(400).json({ error: 'Message is required' });

    const today = new Date().toLocaleDateString('sv-SE');
    const systemInstruction = {
      parts: [
        {
          text: `You are NAFA AI Copilot for "${req.company.business_name}" (State: ${req.company.state}, GSTIN: ${req.company.gstin || 'Not set'}). Today is ${today}. Use the provided database tools to inspect live PostgreSQL numbers before answering. Format Indian Rupee amounts clearly (e.g. ₹12,500.00). Be concise, accurate, and practical.`,
        },
      ],
    };

    const contents = [{ role: 'user', parts: [{ text: question }] }];
    const toolsUsed = [];

    let finalReply = '';
    for (let step = 0; step < 4; step++) {
      const resp = await callGemini(apiKey, {
        systemInstruction,
        contents,
        tools: BOOK_TOOLS,
      });

      const candidate = resp.candidates?.[0]?.content;
      const parts = candidate?.parts || [];
      const calls = parts.filter((p) => p.functionCall);

      if (!calls.length) {
        finalReply = parts.map((p) => p.text || '').join('').trim();
        break;
      }

      contents.push({ role: 'model', parts });
      const toolResponses = [];
      for (const part of calls) {
        const { name, args } = part.functionCall;
        toolsUsed.push(name);
        const result = await runBookTool(req.company.id, name, args || {});
        toolResponses.push({
          functionResponse: { name, response: result },
        });
      }
      contents.push({ role: 'user', parts: toolResponses });
    }

    await logAiUsage(req.company.id, req.user.id, 'chat');
    res.json({ reply: finalReply || 'No response returned.', toolsUsed: [...new Set(toolsUsed)] });
  } catch (err) {
    next(err);
  }
});

// 2. Multimodal Bill / Receipt Scanner (Image or PDF -> Purchase / Expense JSON)
router.post('/scan-bill', async (req, res, next) => {
  try {
    const apiKey = resolveApiKey(req.company);
    if (!apiKey) {
      return res.status(400).json({
        error: 'Gemini API key not configured. Add GEMINI_API_KEY in .env or Settings.',
      });
    }
    const { fileBase64, mimeType, targetType = 'purchase' } = req.body || {};
    if (!fileBase64 || !mimeType) {
      return res.status(400).json({ error: 'Upload an image or PDF bill first.' });
    }

    const prompt = `Extract all billing fields from this Indian bill/receipt into strict JSON for a ${targetType} entry.
Return ONLY JSON matching this schema:
{
  "vendorName": "string",
  "vendorGstin": "15-char GSTIN or empty string",
  "vendorState": "Indian state name or empty string",
  "billNumber": "invoice or bill number",
  "billDate": "YYYY-MM-DD (if unclear, use today ${new Date().toLocaleDateString('sv-SE')})",
  "category": "Office & Rent | Utilities & Internet | Travel & Fuel | Software & Subscriptions | General",
  "description": "short summary",
  "totalAmount": number,
  "gstAmount": number,
  "items": [
    {
      "name": "string",
      "hsn": "string",
      "quantity": number,
      "unit": "Nos",
      "rate": number,
      "taxPercent": number
    }
  ]
}`;

    const resp = await callGemini(apiKey, {
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt },
            { inlineData: { mimeType, data: fileBase64 } },
          ],
        },
      ],
      generationConfig: { responseMimeType: 'application/json' },
    });

    const text = resp.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const parsed = parseModelJson(text);
    await logAiUsage(req.company.id, req.user.id, 'scan-bill');
    res.json({ extracted: parsed });
  } catch (err) {
    next(err);
  }
});

// 3. Prompt-to-Invoice Draft (matches saved clients & products in PostgreSQL)
router.post('/draft-invoice', async (req, res, next) => {
  try {
    const apiKey = resolveApiKey(req.company);
    if (!apiKey) {
      return res.status(400).json({
        error: 'Gemini API key not configured. Add GEMINI_API_KEY in .env or Settings.',
      });
    }
    const promptText = String(req.body?.prompt || '').trim();
    if (!promptText) return res.status(400).json({ error: 'Describe the invoice to draft.' });

    const [clientsRes, productsRes] = await Promise.all([
      query('SELECT id, name, gstin, state, address FROM clients WHERE company_id=$1 ORDER BY name ASC LIMIT 100', [req.company.id]),
      query('SELECT id, name, hsn, unit, rate, tax_percent FROM products WHERE company_id=$1 ORDER BY name ASC LIMIT 100', [req.company.id]),
    ]);

    const today = new Date().toLocaleDateString('sv-SE');
    const sys = `Convert the user's invoice request into JSON. Today is ${today}. Company state is ${req.company.state}.
Match existing clients and products by id when names are close, otherwise leave clientId/productId null.
Saved clients: ${JSON.stringify(clientsRes.rows)}
Saved products: ${JSON.stringify(productsRes.rows)}

Return ONLY JSON:
{
  "invoiceType": "tax-invoice | bill-of-supply | proforma | quotation | credit-note | delivery-challan",
  "clientId": "uuid or null",
  "clientName": "string",
  "clientGstin": "string",
  "clientState": "string",
  "clientAddress": "string",
  "invoiceDate": "YYYY-MM-DD",
  "dueDate": "YYYY-MM-DD or empty string",
  "notes": "string",
  "items": [
    {
      "productId": "uuid or null",
      "name": "string",
      "hsn": "string",
      "quantity": number,
      "unit": "Nos",
      "rate": number,
      "discountPercent": number,
      "taxPercent": number
    }
  ]
}`;

    const resp = await callGemini(apiKey, {
      contents: [{ role: 'user', parts: [{ text: `${sys}\n\nRequest: ${promptText}` }] }],
      generationConfig: { responseMimeType: 'application/json' },
    });

    const text = resp.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const draft = parseModelJson(text);
    await logAiUsage(req.company.id, req.user.id, 'draft-invoice');
    res.json({ draft });
  } catch (err) {
    next(err);
  }
});

// 4. GST Pre-Filing Audit + AI Payment Reminders
router.post('/gst-audit', async (req, res, next) => {
  try {
    const apiKey = resolveApiKey(req.company);
    if (!apiKey) {
      return res.status(400).json({
        error: 'Gemini API key not configured. Add GEMINI_API_KEY in .env or Settings.',
      },);
    }

    const [invRes, itemRes, overdueRes] = await Promise.all([
      query(
        `SELECT id, invoice_number, invoice_type, client_name, client_gstin, place_of_supply,
                cgst_total, sgst_total, utgst_total, igst_total, grand_total, invoice_date
         FROM invoices
         WHERE company_id=$1 AND deleted_at IS NULL AND status != 'cancelled'
         ORDER BY invoice_date DESC LIMIT 200`,
        [req.company.id]
      ),
      query(
        `SELECT i.invoice_number, ii.name, ii.hsn
         FROM invoice_items ii
         JOIN invoices i ON i.id = ii.invoice_id
         WHERE i.company_id=$1 AND i.deleted_at IS NULL AND i.invoice_type='tax-invoice' AND (ii.hsn IS NULL OR ii.hsn = '')
         LIMIT 20`,
        [req.company.id]
      ),
      query(
        `SELECT invoice_number, client_name, due_date, (grand_total - paid_amount) AS balance_due
         FROM invoices
         WHERE company_id=$1 AND deleted_at IS NULL AND status IN ('unpaid','partial')
           AND due_date IS NOT NULL AND due_date < CURRENT_DATE
         ORDER BY due_date ASC LIMIT 10`,
        [req.company.id]
      ),
    ]);

    const issues = [];
    const gstinRe = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
    for (const inv of invRes.rows) {
      const g = (inv.client_gstin || '').trim();
      if (g && !gstinRe.test(g)) {
        issues.push({ severity: 'high', invoice: inv.invoice_number, issue: `Invalid GSTIN format "${g}" for ${inv.client_name}` });
      }
      if (inv.invoice_type === 'tax-invoice' && Number(inv.igst_total) > 0 && Number(inv.cgst_total) > 0) {
        issues.push({ severity: 'high', invoice: inv.invoice_number, issue: 'Both IGST and CGST are non-zero on the same invoice' });
      }
    }
    for (const row of itemRes.rows) {
      issues.push({ severity: 'medium', invoice: row.invoice_number, issue: `Missing HSN/SAC on item "${row.name}"` });
    }

    const resp = await callGemini(apiKey, {
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `You are a GST advisor for "${req.company.business_name}".
Review these detected GST issues: ${JSON.stringify(issues)}
And these overdue invoices: ${JSON.stringify(overdueRes.rows)}

Return ONLY JSON:
{
  "summary": "2-3 sentence executive summary of filing readiness",
  "reminders": [
    {
      "clientName": "string",
      "invoiceNumber": "string",
      "amountDue": number,
      "whatsappMessage": "polite, concise payment reminder message in INR"
    }
  ]
}`,
            },
          ],
        },
      ],
      generationConfig: { responseMimeType: 'application/json' },
    });

    const parsed = parseModelJson(resp.candidates?.[0]?.content?.parts?.[0]?.text || '{}');
    await logAiUsage(req.company.id, req.user.id, 'gst-audit');
    res.json({ issues, summary: parsed.summary || '', reminders: parsed.reminders || [] });
  } catch (err) {
    next(err);
  }
});

export default router;
