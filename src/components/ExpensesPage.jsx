import { useState, useEffect, useCallback } from 'react';
import { Wallet, Plus, Trash2 } from 'lucide-react';
import { api } from '../services/api';
import { formatINR, localToday } from '../utils/gst';
import PageHeader from './PageHeader';
import { toast } from './Toast';

export default function ExpensesPage() {
  const [expenses, setExpenses] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    category: 'Office & Rent',
    vendor_name: '',
    description: '',
    amount: 0,
    gst_amount: 0,
    expense_date: localToday(),
    payment_mode: 'UPI',
  });

  const load = useCallback(() => {
    api.expenses.list().then(setExpenses).catch((e) => toast(e.message, 'error'));
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      await api.expenses.create(form);
      setShowAdd(false);
      setForm({ category: 'Office & Rent', vendor_name: '', description: '', amount: 0, gst_amount: 0, expense_date: localToday(), payment_mode: 'UPI' });
      toast('Expense saved', 'success');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <div className="dashboard-container">
      <PageHeader icon={<Wallet size={22} />} title="Expenses" subtitle="Track operating expenses and claimable GST" meta={`${expenses.length} entries`}>
        <button type="button" className="btn btn-primary" onClick={() => setShowAdd(true)}><Plus size={16} /> Add Expense</button>
      </PageHeader>

      <div className="glass-panel table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Category</th>
              <th>Description</th>
              <th>Vendor</th>
              <th>Mode</th>
              <th style={{ textAlign: 'right' }}>Amount</th>
              <th style={{ textAlign: 'right' }}>GST</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {expenses.length ? expenses.map((ex) => (
              <tr key={ex.id}>
                <td>{String(ex.expense_date).slice(0, 10)}</td>
                <td>{ex.category}</td>
                <td><strong>{ex.description}</strong></td>
                <td>{ex.vendor_name || '—'}</td>
                <td>{ex.payment_mode}</td>
                <td style={{ textAlign: 'right' }}><strong>{formatINR(ex.amount)}</strong></td>
                <td style={{ textAlign: 'right' }}>{formatINR(ex.gst_amount)}</td>
                <td style={{ textAlign: 'right' }}>
                  <button type="button" className="icon-btn icon-btn-red" onClick={async () => { await api.expenses.remove(ex.id); load(); }}>
                    <Trash2 size={15} />
                  </button>
                </td>
              </tr>
            )) : (
              <tr><td colSpan={8} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>No expenses logged yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {showAdd && (
        <div className="modal-overlay" onClick={() => setShowAdd(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: '1rem' }}>New Expense</h2>
            <form onSubmit={handleSave}>
              <div className="grid-2">
                <div className="form-group">
                  <label className="form-label">Category</label>
                  <select className="form-input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                    <option>Office &amp; Rent</option>
                    <option>Utilities &amp; Internet</option>
                    <option>Travel &amp; Fuel</option>
                    <option>Salaries &amp; Wages</option>
                    <option>Software &amp; Subscriptions</option>
                    <option>General</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Date</label>
                  <input type="date" className="form-input" value={form.expense_date} onChange={(e) => setForm({ ...form, expense_date: e.target.value })} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Description *</label>
                <input className="form-input" required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>
              <div className="grid-3">
                <div className="form-group">
                  <label className="form-label">Amount (₹) *</label>
                  <input type="number" step="any" required className="form-input" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">GST Paid (₹)</label>
                  <input type="number" step="any" className="form-input" value={form.gst_amount} onChange={(e) => setForm({ ...form, gst_amount: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Mode</label>
                  <select className="form-input" value={form.payment_mode} onChange={(e) => setForm({ ...form, payment_mode: e.target.value })}>
                    <option>UPI</option>
                    <option>Bank Transfer</option>
                    <option>Cash</option>
                    <option>Card</option>
                  </select>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowAdd(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Expense</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
