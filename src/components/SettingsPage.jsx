import { useState } from 'react';
import { Settings, Save } from 'lucide-react';
import { api } from '../services/api';
import { INDIAN_STATES } from '../utils/gst';
import PageHeader from './PageHeader';
import { toast } from './Toast';

export default function SettingsPage({ company, onUpdated }) {
  const [form, setForm] = useState(() => ({
    business_name: company?.business_name || '',
    gstin: company?.gstin || '',
    pan: company?.pan || '',
    address: company?.address || '',
    state: company?.state || 'Maharashtra',
    phone: company?.phone || '',
    email: company?.email || '',
    upi_id: company?.upi_id || '',
    bank_name: company?.bank_name || '',
    bank_account_number: company?.bank_account_number || '',
    bank_ifsc: company?.bank_ifsc || '',
    invoice_prefix: company?.invoice_prefix || 'INV',
    gemini_api_key: '',
  }));
  const [saving, setSaving] = useState(false);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await api.companies.update(company.id, form);
      toast('Company settings saved to PostgreSQL', 'success');
      onUpdated(updated);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="dashboard-container" style={{ maxWidth: 960 }}>
      <PageHeader icon={<Settings size={22} />} title="Settings" subtitle="Company profile, GSTIN, invoice numbering prefix, and bank/UPI details" />

      <form onSubmit={handleSave} className="glass-panel" style={{ padding: '1.5rem' }}>
        <div className="grid-2">
          <div className="form-group">
            <label className="form-label">Business Name *</label>
            <input className="form-input" required value={form.business_name} onChange={(e) => setForm({ ...form, business_name: e.target.value })} />
          </div>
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
          <div className="form-group">
            <label className="form-label">Invoice Prefix</label>
            <input className="form-input" value={form.invoice_prefix} onChange={(e) => setForm({ ...form, invoice_prefix: e.target.value.toUpperCase() })} />
          </div>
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

        <div className="grid-3">
          <div className="form-group">
            <label className="form-label">UPI ID (for Invoice QR)</label>
            <input className="form-input" value={form.upi_id} onChange={(e) => setForm({ ...form, upi_id: e.target.value })} placeholder="name@upi" />
          </div>
          <div className="form-group">
            <label className="form-label">Bank Name</label>
            <input className="form-input" value={form.bank_name} onChange={(e) => setForm({ ...form, bank_name: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="form-label">Account # / IFSC</label>
            <input className="form-input" value={form.bank_account_number} onChange={(e) => setForm({ ...form, bank_account_number: e.target.value })} />
          </div>
        </div>

        <div className="form-group" style={{ marginTop: '0.5rem', paddingTop: '0.9rem', borderTop: '1px solid var(--border)' }}>
          <label className="form-label">
            Gemini API Key (Optional — Free from aistudio.google.com)
            {company?.has_gemini_key && <span style={{ color: 'var(--primary)', marginLeft: 8 }}>✓ Key Saved</span>}
          </label>
          <input
            type="password"
            className="form-input"
            value={form.gemini_api_key}
            onChange={(e) => setForm({ ...form, gemini_api_key: e.target.value })}
            placeholder={company?.has_gemini_key ? 'Leave blank to keep existing key, or paste new key' : 'AIza... (optional if GEMINI_API_KEY is set in .env)'}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Save size={16} /> {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}
