import { useState, useEffect, useCallback } from 'react';
import { ShoppingCart, Plus, Trash2 } from 'lucide-react';
import { api } from '../services/api';
import { INDIAN_STATES, formatINR, localToday } from '../utils/gst';
import PageHeader from './PageHeader';
import { toast } from './Toast';

export default function PurchasesPage({ company }) {
  const [purchases, setPurchases] = useState([]);
  const [products, setProducts] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    supplierName: '',
    supplierGstin: '',
    supplierState: company?.state || 'Maharashtra',
    billNumber: '',
    billDate: localToday(),
    status: 'paid',
    productId: '',
    itemName: '',
    quantity: 1,
    rate: 0,
    taxPercent: 18,
  });

  const load = useCallback(() => {
    Promise.all([api.purchases.list(), api.products.list()])
      .then(([p, pr]) => { setPurchases(p); setProducts(pr); })
      .catch((e) => toast(e.message, 'error'));
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      const prod = products.find((p) => p.id === form.productId);
      await api.purchases.create({
        supplierName: form.supplierName,
        supplierGstin: form.supplierGstin,
        supplierState: form.supplierState,
        billNumber: form.billNumber,
        billDate: form.billDate,
        status: form.status,
        items: [{
          productId: form.productId || null,
          name: form.itemName || prod?.name || 'Purchased Item',
          quantity: form.quantity,
          rate: form.rate,
          taxPercent: form.taxPercent,
        }],
      });
      setShowAdd(false);
      toast('Purchase bill saved & stock updated', 'success');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <div className="dashboard-container">
      <PageHeader icon={<ShoppingCart size={22} />} title="Purchase Bills" subtitle="Supplier bills, Input Tax Credit (ITC), and stock inward" meta={`${purchases.length} bills`}>
        <button type="button" className="btn btn-primary" onClick={() => setShowAdd(true)}><Plus size={16} /> Add Purchase</button>
      </PageHeader>

      <div className="glass-panel table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Bill #</th>
              <th>Date</th>
              <th>Supplier</th>
              <th>GSTIN</th>
              <th style={{ textAlign: 'right' }}>Taxable</th>
              <th style={{ textAlign: 'right' }}>Total</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {purchases.length ? purchases.map((p) => (
              <tr key={p.id}>
                <td><strong>{p.bill_number}</strong></td>
                <td>{String(p.bill_date).slice(0, 10)}</td>
                <td>{p.supplier_name}</td>
                <td>{p.supplier_gstin || '—'}</td>
                <td style={{ textAlign: 'right' }}>{formatINR(p.taxable_amount)}</td>
                <td style={{ textAlign: 'right' }}><strong>{formatINR(p.grand_total)}</strong></td>
                <td><span className={`status-pill pill-${p.status}`}>{p.status}</span></td>
                <td style={{ textAlign: 'right' }}>
                  <button type="button" className="icon-btn icon-btn-red" onClick={async () => { await api.purchases.remove(p.id); load(); }}>
                    <Trash2 size={15} />
                  </button>
                </td>
              </tr>
            )) : (
              <tr><td colSpan={8} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>No purchases recorded yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {showAdd && (
        <div className="modal-overlay" onClick={() => setShowAdd(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: '1rem' }}>Record Purchase Bill</h2>
            <form onSubmit={handleSave}>
              <div className="grid-2">
                <div className="form-group">
                  <label className="form-label">Supplier Name *</label>
                  <input className="form-input" required value={form.supplierName} onChange={(e) => setForm({ ...form, supplierName: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Supplier GSTIN</label>
                  <input className="form-input" value={form.supplierGstin} onChange={(e) => setForm({ ...form, supplierGstin: e.target.value.toUpperCase() })} />
                </div>
              </div>
              <div className="grid-3">
                <div className="form-group">
                  <label className="form-label">Bill Number *</label>
                  <input className="form-input" required value={form.billNumber} onChange={(e) => setForm({ ...form, billNumber: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Date</label>
                  <input type="date" className="form-input" value={form.billDate} onChange={(e) => setForm({ ...form, billDate: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Supplier State</label>
                  <select className="form-input" value={form.supplierState} onChange={(e) => setForm({ ...form, supplierState: e.target.value })}>
                    {INDIAN_STATES.map((s) => <option key={s.code} value={s.name}>{s.name}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid-2">
                <div className="form-group">
                  <label className="form-label">Link Product (updates stock)</label>
                  <select className="form-input" value={form.productId} onChange={(e) => {
                    const p = products.find((x) => x.id === e.target.value);
                    setForm({ ...form, productId: e.target.value, itemName: p?.name || form.itemName, rate: p ? Number(p.rate) : form.rate });
                  }}>
                    <option value="">-- Optional --</option>
                    {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Item Description *</label>
                  <input className="form-input" required value={form.itemName} onChange={(e) => setForm({ ...form, itemName: e.target.value })} />
                </div>
              </div>
              <div className="grid-3">
                <div className="form-group">
                  <label className="form-label">Qty</label>
                  <input type="number" step="any" className="form-input" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Rate (₹)</label>
                  <input type="number" step="any" className="form-input" value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">GST %</label>
                  <input type="number" step="any" className="form-input" value={form.taxPercent} onChange={(e) => setForm({ ...form, taxPercent: e.target.value })} />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowAdd(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Purchase</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
