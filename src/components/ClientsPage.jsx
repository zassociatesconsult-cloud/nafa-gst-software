import { useState, useEffect, useCallback } from 'react';
import { Users, Plus, Trash2, Search } from 'lucide-react';
import { api } from '../services/api';
import { INDIAN_STATES, formatINR } from '../utils/gst';
import PageHeader from './PageHeader';
import { toast } from './Toast';

export default function ClientsPage({ company }) {
  const [clients, setClients] = useState([]);
  const [q, setQ] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ name: '', gstin: '', phone: '', email: '', address: '', state: company?.state || 'Maharashtra' });

  const load = useCallback(() => {
    api.clients.list(q).then(setClients).catch((e) => toast(e.message, 'error'));
  }, [q]);

  useEffect(() => { load(); }, [load]);

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      await api.clients.create(form);
      setShowAdd(false);
      setForm({ name: '', gstin: '', phone: '', email: '', address: '', state: company?.state || 'Maharashtra' });
      toast('Client saved', 'success');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this client?')) return;
    try {
      await api.clients.remove(id);
      toast('Client deleted', 'success');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <div className="dashboard-container">
      <PageHeader icon={<Users size={22} />} title="Clients" subtitle="Customers, GSTINs, and outstanding balances" meta={`${clients.length} clients`}>
        <button type="button" className="btn btn-primary" onClick={() => setShowAdd(true)}><Plus size={16} /> Add Client</button>
      </PageHeader>

      <div className="glass-panel">
        <div className="filters-bar">
          <div className="search-box">
            <Search size={16} className="search-icon" />
            <input className="search-input" placeholder="Search by name, GSTIN, or phone..." value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>GSTIN</th>
                <th>State</th>
                <th>Phone</th>
                <th style={{ textAlign: 'right' }}>Total Billed</th>
                <th style={{ textAlign: 'right' }}>Outstanding</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {clients.length ? clients.map((c) => (
                <tr key={c.id}>
                  <td><strong>{c.name}</strong></td>
                  <td>{c.gstin || '—'}</td>
                  <td>{c.state || '—'}</td>
                  <td>{c.phone || '—'}</td>
                  <td style={{ textAlign: 'right' }}>{formatINR(c.total_billed)}</td>
                  <td style={{ textAlign: 'right' }}><strong>{formatINR(c.total_outstanding)}</strong></td>
                  <td style={{ textAlign: 'right' }}>
                    <button type="button" className="icon-btn icon-btn-red" onClick={() => handleDelete(c.id)}><Trash2 size={15} /></button>
                  </td>
                </tr>
              )) : (
                <tr><td colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>No clients yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showAdd && (
        <div className="modal-overlay" onClick={() => setShowAdd(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: '1rem' }}>New Client</h2>
            <form onSubmit={handleSave}>
              <div className="form-group">
                <label className="form-label">Client Name *</label>
                <input className="form-input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="grid-2">
                <div className="form-group">
                  <label className="form-label">GSTIN</label>
                  <input className="form-input" value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} />
                </div>
                <div className="form-group">
                  <label className="form-label">State</label>
                  <select className="form-input" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })}>
                    {INDIAN_STATES.map((s) => <option key={s.code} value={s.name}>{s.name}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid-2">
                <div className="form-group">
                  <label className="form-label">Phone</label>
                  <input className="form-input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Email</label>
                  <input className="form-input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Address</label>
                <textarea className="form-input" rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowAdd(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Client</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
