import { useState, useEffect } from 'react';
import {
  Sparkles, Send, ScanLine, FileText, ShieldCheck, Upload,
  CheckCircle2, AlertTriangle, Copy, ArrowRight, Settings,
} from 'lucide-react';
import { api } from '../services/api';
import { formatINR, localToday } from '../utils/gst';
import PageHeader from './PageHeader';
import { toast } from './Toast';

const SAMPLE_PROMPTS = [
  'How much net GST do I owe so far?',
  'Which customers have overdue invoices?',
  'Which products are low on stock?',
  'Summarize my top clients and total sales.',
];

export default function AiAssistantPage({ company, onOpenInvoiceDraft, onOpenSettings }) {
  const [tab, setTab] = useState('chat');
  const [aiStatus, setAiStatus] = useState({ configured: true, model: 'gemini-3.8-flash' });

  // Tab 1: Chat
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text: `Hi! I'm your NAFA AI Copilot for ${company?.business_name || 'your business'}. Ask me about your sales, GST payable, overdue invoices, or low stock—I read live data from PostgreSQL.`,
    },
  ]);
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);

  // Tab 2: Bill Scanner
  const [scanTarget, setScanTarget] = useState('purchase');
  const [scanBusy, setScanBusy] = useState(false);
  const [scanned, setScanned] = useState(null);
  const [savingScan, setSavingScan] = useState(false);

  // Tab 3: Prompt to Invoice
  const [invoicePrompt, setInvoicePrompt] = useState('');
  const [draftBusy, setDraftBusy] = useState(false);
  const [draftPreview, setDraftPreview] = useState(null);

  // Tab 4: GST Audit
  const [auditBusy, setAuditBusy] = useState(false);
  const [auditResult, setAuditResult] = useState(null);

  useEffect(() => {
    api.ai.status().then(setAiStatus).catch(() => {});
  }, [company?.id]);

  const sendChat = async (textOverride) => {
    const msg = (textOverride ?? chatInput).trim();
    if (!msg || chatBusy) return;
    setChatInput('');
    setMessages((prev) => [...prev, { role: 'user', text: msg }]);
    setChatBusy(true);
    try {
      const res = await api.ai.chat(msg);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: res.reply, toolsUsed: res.toolsUsed },
      ]);
    } catch (err) {
      setMessages((prev) => [...prev, { role: 'assistant', text: `Error: ${err.message}` }]);
    } finally {
      setChatBusy(false);
    }
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      return toast('File must be under 10 MB', 'error');
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.split(',')[1] || '';
      setScanBusy(true);
      setScanned(null);
      try {
        const res = await api.ai.scanBill({
          fileBase64: base64,
          mimeType: file.type || 'image/jpeg',
          targetType: scanTarget,
        });
        setScanned(res.extracted);
        toast('Bill scanned by Gemini Vision!', 'success');
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        setScanBusy(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveScanned = async () => {
    if (!scanned) return;
    setSavingScan(true);
    try {
      if (scanTarget === 'expense') {
        await api.expenses.create({
          category: scanned.category || 'General',
          vendor_name: scanned.vendorName || '',
          description: scanned.description || `Bill ${scanned.billNumber || ''}`.trim() || 'Scanned Expense',
          amount: Number(scanned.totalAmount) || 0,
          gst_amount: Number(scanned.gstAmount) || 0,
          expense_date: scanned.billDate || localToday(),
          payment_mode: 'UPI',
        });
        toast('Saved to Expenses in PostgreSQL!', 'success');
      } else {
        const items = (scanned.items?.length ? scanned.items : [{
          name: scanned.description || 'Purchased Item',
          quantity: 1,
          rate: Number(scanned.totalAmount) || 0,
          taxPercent: 18,
        }]).map((it) => ({
          name: it.name || 'Item',
          hsn: it.hsn || '',
          quantity: Number(it.quantity) || 1,
          unit: it.unit || 'Nos',
          rate: Number(it.rate) || 0,
          taxPercent: Number(it.taxPercent) || 0,
        }));
        await api.purchases.create({
          supplierName: scanned.vendorName || 'Supplier',
          supplierGstin: scanned.vendorGstin || '',
          supplierState: scanned.vendorState || company?.state || '',
          billNumber: scanned.billNumber || `PB-${Date.now()}`,
          billDate: scanned.billDate || localToday(),
          status: 'unpaid',
          items,
        });
        toast('Saved to Purchase Bills in PostgreSQL!', 'success');
      }
      setScanned(null);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSavingScan(false);
    }
  };

  const handleDraftInvoice = async (e) => {
    e.preventDefault();
    if (!invoicePrompt.trim()) return;
    setDraftBusy(true);
    setDraftPreview(null);
    try {
      const res = await api.ai.draftInvoice(invoicePrompt);
      setDraftPreview(res.draft);
      toast('Invoice draft ready!', 'success');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setDraftBusy(false);
    }
  };

  const runAudit = async () => {
    setAuditBusy(true);
    try {
      const res = await api.ai.gstAudit();
      setAuditResult(res);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setAuditBusy(false);
    }
  };

  return (
    <div className="dashboard-container">
      <PageHeader
        icon={<Sparkles size={22} />}
        title="NAFA AI Assistant"
        subtitle="Ask your PostgreSQL books, scan bills/PDFs, draft invoices, and audit GST compliance"
        meta={`Gemini (${aiStatus.model || 'gemini-2.5-flash'})`}
      />

      {!aiStatus.configured && (
        <div
          className="glass-panel"
          style={{
            padding: '1rem 1.25rem',
            marginBottom: '1rem',
            background: 'var(--warn-bg)',
            borderColor: 'var(--warn-border)',
            color: 'var(--warn-text)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            flexWrap: 'wrap',
          }}
        >
          <AlertTriangle size={20} />
          <div style={{ flex: 1, fontSize: '0.88rem' }}>
            <strong>Free Gemini API key needed:</strong> Get a free key from{' '}
            <a href="https://aistudio.google.com/" target="_blank" rel="noreferrer" style={{ color: 'inherit', fontWeight: 700 }}>
              aistudio.google.com
            </a>{' '}
            and paste it in <strong>Settings → AI Integration</strong> (or set <code>GEMINI_API_KEY</code> in <code>.env</code>).
          </div>
          <button type="button" className="btn btn-primary" onClick={onOpenSettings}>
            <Settings size={15} /> Open Settings
          </button>
        </div>
      )}

      <div className="type-selector" style={{ marginBottom: '1rem' }}>
        <button type="button" className={`type-chip ${tab === 'chat' ? 'type-chip-active' : ''}`} onClick={() => setTab('chat')}>
          <Sparkles size={14} style={{ marginRight: 5, verticalAlign: -2 }} /> Ask Your Books
        </button>
        <button type="button" className={`type-chip ${tab === 'scan' ? 'type-chip-active' : ''}`} onClick={() => setTab('scan')}>
          <ScanLine size={14} style={{ marginRight: 5, verticalAlign: -2 }} /> Scan Bill / Receipt
        </button>
        <button type="button" className={`type-chip ${tab === 'draft' ? 'type-chip-active' : ''}`} onClick={() => setTab('draft')}>
          <FileText size={14} style={{ marginRight: 5, verticalAlign: -2 }} /> Prompt to Invoice
        </button>
        <button type="button" className={`type-chip ${tab === 'audit' ? 'type-chip-active' : ''}`} onClick={() => setTab('audit')}>
          <ShieldCheck size={14} style={{ marginRight: 5, verticalAlign: -2 }} /> GST Audit &amp; Reminders
        </button>
      </div>

      {/* TAB 1: ASK YOUR BOOKS */}
      {tab === 'chat' && (
        <div className="glass-panel" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {SAMPLE_PROMPTS.map((p) => (
              <button key={p} type="button" className="btn btn-secondary" style={{ fontSize: '0.78rem', padding: '0.4rem 0.75rem' }} onClick={() => sendChat(p)}>
                {p}
              </button>
            ))}
          </div>

          <div
            style={{
              minHeight: 280,
              maxHeight: 420,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
              padding: '0.75rem',
              background: 'var(--bg-secondary)',
              borderRadius: 12,
              border: '1px solid var(--border)',
            }}
          >
            {messages.map((m, idx) => (
              <div
                key={idx}
                style={{
                  alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                  maxWidth: '82%',
                  padding: '0.75rem 1rem',
                  borderRadius: 12,
                  background: m.role === 'user' ? 'var(--primary)' : 'var(--card-bg)',
                  color: m.role === 'user' ? '#fff' : 'var(--text)',
                  border: m.role === 'user' ? 'none' : '1px solid var(--border)',
                  whiteSpace: 'pre-wrap',
                  fontSize: '0.9rem',
                }}
              >
                {m.text}
                {m.toolsUsed?.length > 0 && (
                  <div style={{ marginTop: '0.4rem', fontSize: '0.72rem', opacity: 0.7 }}>
                    Checked live PostgreSQL: {m.toolsUsed.join(', ')}
                  </div>
                )}
              </div>
            ))}
            {chatBusy && <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>Querying PostgreSQL &amp; thinking...</div>}
          </div>

          <form
            onSubmit={(e) => { e.preventDefault(); sendChat(); }}
            style={{ display: 'flex', gap: '0.6rem' }}
          >
            <input
              className="form-input"
              placeholder="Ask anything about your sales, GST, overdue invoices, or stock..."
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
            />
            <button type="submit" className="btn btn-primary" disabled={chatBusy}>
              <Send size={16} /> Ask
            </button>
          </form>
        </div>
      )}

      {/* TAB 2: SCAN BILL / RECEIPT */}
      {tab === 'scan' && (
        <div className="glass-panel" style={{ padding: '1.25rem' }}>
          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap' }}>
            <label className="form-label" style={{ margin: 0 }}>Save scanned bill as:</label>
            <select className="filter-select" value={scanTarget} onChange={(e) => setScanTarget(e.target.value)}>
              <option value="purchase">Purchase Bill (ITC + Inventory)</option>
              <option value="expense">Operating Expense</option>
            </select>
          </div>

          <label
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
              padding: '2rem',
              border: '2px dashed var(--border)',
              borderRadius: 12,
              cursor: 'pointer',
              background: 'var(--bg-secondary)',
            }}
          >
            <Upload size={26} style={{ color: 'var(--primary)' }} />
            <strong>{scanBusy ? 'Scanning bill with Gemini Vision...' : 'Click to upload bill photo or PDF'}</strong>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Supports JPG, PNG, WebP, and PDF up to 10 MB</span>
            <input type="file" accept="image/*,application/pdf" style={{ display: 'none' }} onChange={handleFileUpload} disabled={scanBusy} />
          </label>

          {scanned && (
            <div style={{ marginTop: '1.25rem', padding: '1rem', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--bg-secondary)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                <h3>Extracted Bill Details</h3>
                <button type="button" className="btn btn-primary" disabled={savingScan} onClick={handleSaveScanned}>
                  <CheckCircle2 size={16} /> {savingScan ? 'Saving...' : `Save to ${scanTarget === 'expense' ? 'Expenses' : 'Purchases'}`}
                </button>
              </div>
              <div className="grid-3" style={{ fontSize: '0.86rem', marginBottom: '0.75rem' }}>
                <div><strong>Vendor:</strong> {scanned.vendorName || '—'}</div>
                <div><strong>GSTIN:</strong> {scanned.vendorGstin || '—'}</div>
                <div><strong>Bill #:</strong> {scanned.billNumber || '—'} ({scanned.billDate})</div>
                <div><strong>Total:</strong> {formatINR(scanned.totalAmount)}</div>
                <div><strong>GST:</strong> {formatINR(scanned.gstAmount)}</div>
                <div><strong>Category:</strong> {scanned.category || 'General'}</div>
              </div>
              {scanned.items?.length > 0 && (
                <table className="data-table">
                  <thead>
                    <tr><th>Item</th><th>HSN</th><th>Qty</th><th>Rate</th><th>GST%</th></tr>
                  </thead>
                  <tbody>
                    {scanned.items.map((it, i) => (
                      <tr key={i}>
                        <td>{it.name}</td><td>{it.hsn || '—'}</td><td>{it.quantity} {it.unit}</td><td>{formatINR(it.rate)}</td><td>{it.taxPercent}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PROMPT TO INVOICE */}
      {tab === 'draft' && (
        <div className="glass-panel" style={{ padding: '1.25rem' }}>
          <form onSubmit={handleDraftInvoice}>
            <div className="form-group">
              <label className="form-label">Describe the invoice in plain English or Hinglish</label>
              <textarea
                className="form-input"
                rows={3}
                value={invoicePrompt}
                onChange={(e) => setInvoicePrompt(e.target.value)}
                placeholder="e.g. Create a tax invoice for Sharma Traders for 2 Office Chairs at 4500 each with 18% GST, due in 15 days"
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={draftBusy}>
              <Sparkles size={16} /> {draftBusy ? 'Drafting...' : 'Generate Invoice Draft'}
            </button>
          </form>

          {draftPreview && (
            <div style={{ marginTop: '1.25rem', padding: '1rem', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--bg-secondary)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                <div>
                  <h3>Draft Ready: {draftPreview.clientName}</h3>
                  <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    Type: {draftPreview.invoiceType} · Items: {draftPreview.items?.length || 0}
                  </p>
                </div>
                <button type="button" className="btn btn-primary" onClick={() => onOpenInvoiceDraft(draftPreview)}>
                  Open in Invoice Editor <ArrowRight size={16} />
                </button>
              </div>
              <table className="data-table">
                <thead>
                  <tr><th>Item</th><th>Qty</th><th>Rate</th><th>GST %</th></tr>
                </thead>
                <tbody>
                  {(draftPreview.items || []).map((it, i) => (
                    <tr key={i}>
                      <td>{it.name}</td><td>{it.quantity} {it.unit}</td><td>{formatINR(it.rate)}</td><td>{it.taxPercent}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: GST AUDIT & REMINDERS */}
      {tab === 'audit' && (
        <div className="glass-panel" style={{ padding: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <div>
              <h3>Pre-Filing GST Check &amp; Payment Reminders</h3>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                Checks GSTIN formats, HSN codes, and IGST/CGST splits, and writes WhatsApp follow-ups for overdue bills.
              </p>
            </div>
            <button type="button" className="btn btn-primary" disabled={auditBusy} onClick={runAudit}>
              <ShieldCheck size={16} /> {auditBusy ? 'Auditing...' : 'Run AI Audit'}
            </button>
          </div>

          {auditResult && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {auditResult.summary && (
                <div style={{ padding: '0.9rem 1rem', borderRadius: 10, background: 'var(--info-bg)', border: '1px solid var(--info-border)', color: 'var(--info-text)', fontSize: '0.9rem' }}>
                  {auditResult.summary}
                </div>
              )}

              <div>
                <h4 style={{ marginBottom: '0.5rem' }}>Compliance Checks ({auditResult.issues?.length || 0})</h4>
                {auditResult.issues?.length ? (
                  auditResult.issues.map((iss, i) => (
                    <div key={i} style={{ padding: '0.6rem 0.85rem', borderRadius: 8, background: 'var(--warn-bg)', border: '1px solid var(--warn-border)', color: 'var(--warn-text)', marginBottom: '0.4rem', fontSize: '0.85rem' }}>
                      <strong>[{iss.severity.toUpperCase()}] {iss.invoice}:</strong> {iss.issue}
                    </div>
                  ))
                ) : (
                  <p style={{ color: 'var(--primary)', fontWeight: 600 }}>No GST errors found across recent invoices!</p>
                )}
              </div>

              {auditResult.reminders?.length > 0 && (
                <div>
                  <h4 style={{ marginBottom: '0.5rem' }}>Overdue WhatsApp Reminder Drafts</h4>
                  {auditResult.reminders.map((r, i) => (
                    <div key={i} style={{ padding: '0.75rem', borderRadius: 10, border: '1px solid var(--border)', marginBottom: '0.5rem', background: 'var(--bg-secondary)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
                        <strong>{r.clientName} — {r.invoiceNumber} ({formatINR(r.amountDue)})</strong>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: '0.25rem 0.6rem', fontSize: '0.76rem' }}
                          onClick={() => { navigator.clipboard.writeText(r.whatsappMessage); toast('Reminder copied!', 'success'); }}
                        >
                          <Copy size={13} /> Copy
                        </button>
                      </div>
                      <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>{r.whatsappMessage}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
