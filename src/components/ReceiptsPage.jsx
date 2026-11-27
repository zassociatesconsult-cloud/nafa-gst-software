import { useState, useEffect, useCallback } from 'react';
import { Receipt, Plus, Trash2 } from 'lucide-react';
import { api } from '../services/api';
import { formatINR, localToday } from '../utils/gst';
import PageHeader from './PageHeader';
import { toast } from './Toast';

export default function ReceiptsPage() {
  const [receipts, setReceipts] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    invoiceId: '',
    receiptDate: localToday(),
    amount: 0,
    paymentMode: 'UPI',
    reference: '',
    notes: '',
  });

  const load = useCallback(() => {
    Promise.all([api.receipts.list(), api.invoices.list({ limit: 100 })])
      .then(([r, inv]) => {
        setReceipts(r);
        setInvoices((inv.items || []).filter((i) => i.status !== 'cancelled'));
      })
      .catch((e) => toast(e.message, 'error'));
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      const inv = invoices.find((i) => i.id === form.invoiceId);
      await api.receipts.create({
        invoiceId: form.invoiceId || null,
        clientId: inv?.client_id || null,
        receiptDate: form.receiptDate,
        amount: form.amount,
        paymentMode: form.paymentMode,
        reference: form.reference,
        notes: form.notes,
      });
      setShowAdd(false);
      toast('Receipt recorded & invoice balance updated', 'success');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <div className="dashboard-container">
      <PageHeader icon={<Receipt size={22} />} title="Receipts" subtitle="Record payments received and reconcile invoice dues" meta={`${receipts.length} receipts`}>
        <button type="button" className="btn btn-primary" onClick={() => setShowAdd(true)}><Plus size={16} /> Record Receipt</button>
      </PageHeader>

      <div className="glass-panel table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Receipt #</th>
              <th>Date</th>
              <th>Party</th>
              <th>Invoice #</th>
              <th>Mode</th>
              <th>Reference</th>
              <th style={{ textAlign: 'right' }}>Amount</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {receipts.length ? receipts.map((r) => (
              <tr key={r.id}>
                <td><strong>{r.receipt_number}</strong></td>
                <td>{String(r.receipt_date).slice(0, 10)}</td>
                <td>{r.party_name || '—'}</td>
                <td>{r.invoice_number || 'Advance / On Account'}</td>
                <td>{r.payment_mode}</td>
                <td>{r.reference || '—'}</td>
                <td style={{ textAlign: 'right' }}><strong>{formatINR(r.amount)}</strong></td>
                <td style={{ textAlign: 'right' }}>
                  <button type="button" className="icon-btn icon-btn-red" onClick={async () => { await api.receipts.remove(r.id); load(); }}>
                    <Trash2 size={15} />
                  </button>
                </td>
              </tr>
            )) : (
              <tr><td colSpan={8} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>No receipts yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {showAdd && (
        <div className="modal-overlay" onClick={() => setShowAdd(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: '1rem' }}>Record Payment Receipt</h2>
            <form onSubmit={handleSave}>
              <div className="form-group">
                <label className="form-label">Link to Invoice</label>
                <select
                  className="form-input"
                  value={form.invoiceId}
                  onChange={(e) => {
                    const inv = invoices.find((x) => x.id === e.target.value);
                    const due = inv ? Math.max(0, Number(inv.grand_total) - Number(inv.paid_amount)) : 0;
                    setForm({ ...form, invoiceId: e.target.value, amount: due || form.amount });
                  }}
                >
                  <option value="">-- Advance / Unlinked --</option>
                  {invoices.filter((i) => i.status !== 'paid').map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.invoice_number} — {i.client_name} (Due {formatINR(Number(i.grand_total) - Number(i.paid_amount))})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid-3">
                <div className="form-group">
                  <label className="form-label">Date</label>
                  <input type="date" className="form-input" value={form.receiptDate} onChange={(e) => setForm({ ...form, receiptDate: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Amount (₹) *</label>
                  <input type="number" step="any" required className="form-input" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Mode</label>
                  <select className="form-input" value={form.paymentMode} onChange={(e) => setForm({ ...form, paymentMode: e.target.value })}>
                    <option>UPI</option>
                    <option>NEFT / RTGS</option>
                    <option>Cash</option>
                    <option>Cheque</option>
                  </select>
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">UTR / Reference</label>
                <input className="form-input" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowAdd(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Receipt</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
