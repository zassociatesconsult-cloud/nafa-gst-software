import { useState, useEffect, useCallback } from 'react';
import { Package, Plus, Trash2, Search } from 'lucide-react';
import { api } from '../services/api';
import { formatINR } from '../utils/gst';
import PageHeader from './PageHeader';
import { toast } from './Toast';

export default function ProductsPage() {
  const [products, setProducts] = useState([]);
  const [q, setQ] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ name: '', hsn: '', unit: 'Nos', rate: 0, tax_percent: 18, stock: 0, low_stock_threshold: 5 });

  const load = useCallback(() => {
    api.products.list(q).then(setProducts).catch((e) => toast(e.message, 'error'));
  }, [q]);

  useEffect(() => { load(); }, [load]);

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      await api.products.create(form);
      setShowAdd(false);
      setForm({ name: '', hsn: '', unit: 'Nos', rate: 0, tax_percent: 18, stock: 0, low_stock_threshold: 5 });
      toast('Product saved', 'success');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <div className="dashboard-container">
      <PageHeader icon={<Package size={22} />} title="Products &amp; Inventory" subtitle="Catalog, HSN/SAC codes, GST slabs, and live stock" meta={`${products.length} items`}>
        <button type="button" className="btn btn-primary" onClick={() => setShowAdd(true)}><Plus size={16} /> Add Product</button>
      </PageHeader>

      <div className="glass-panel">
        <div className="filters-bar">
          <div className="search-box">
            <Search size={16} className="search-icon" />
            <input className="search-input" placeholder="Search product or HSN..." value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Item Name</th>
                <th>HSN / SAC</th>
                <th>Unit</th>
                <th style={{ textAlign: 'right' }}>Rate</th>
                <th style={{ textAlign: 'right' }}>GST %</th>
                <th style={{ textAlign: 'right' }}>Stock</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {products.length ? products.map((p) => (
                <tr key={p.id}>
                  <td><strong>{p.name}</strong></td>
                  <td>{p.hsn || '—'}</td>
                  <td>{p.unit}</td>
                  <td style={{ textAlign: 'right' }}>{formatINR(p.rate)}</td>
                  <td style={{ textAlign: 'right' }}>{p.tax_percent}%</td>
                  <td style={{ textAlign: 'right' }}>
                    <span className={`status-pill ${Number(p.stock) <= Number(p.low_stock_threshold) ? 'pill-overdue' : 'pill-paid'}`}>
                      {p.stock} {p.unit}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <button type="button" className="icon-btn icon-btn-red" onClick={async () => { await api.products.remove(p.id); load(); }}>
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              )) : (
                <tr><td colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>No products yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showAdd && (
        <div className="modal-overlay" onClick={() => setShowAdd(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: '1rem' }}>New Product / Service</h2>
            <form onSubmit={handleSave}>
              <div className="form-group">
                <label className="form-label">Name *</label>
                <input className="form-input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="grid-3">
                <div className="form-group">
                  <label className="form-label">HSN / SAC</label>
                  <input className="form-input" value={form.hsn} onChange={(e) => setForm({ ...form, hsn: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Unit</label>
                  <input className="form-input" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">GST %</label>
                  <input type="number" step="any" className="form-input" value={form.tax_percent} onChange={(e) => setForm({ ...form, tax_percent: e.target.value })} />
                </div>
              </div>
              <div className="grid-3">
                <div className="form-group">
                  <label className="form-label">Rate (₹)</label>
                  <input type="number" step="any" className="form-input" value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Opening Stock</label>
                  <input type="number" step="any" className="form-input" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Low Alert At</label>
                  <input type="number" step="any" className="form-input" value={form.low_stock_threshold} onChange={(e) => setForm({ ...form, low_stock_threshold: e.target.value })} />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowAdd(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Product</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
