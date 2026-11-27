import { useState } from 'react';
import { Database, Lock, AlertTriangle } from 'lucide-react';
import { api } from '../services/api';
import { INDIAN_STATES } from '../utils/gst';
import { toast } from './Toast';

export default function AuthScreen({ health, onAuthenticated }) {
  const [mode, setMode] = useState('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    businessName: '',
    gstin: '',
    state: 'Maharashtra',
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data =
        mode === 'login'
          ? await api.auth.login({ email: form.email, password: form.password })
          : await api.auth.register(form);
      toast(mode === 'login' ? 'Welcome back!' : 'Workspace created in PostgreSQL!', 'success');
      onAuthenticated(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app-lock-screen">
      <div className="glass-panel app-lock-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              background: 'var(--nafa-navy)',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
            }}
          >
            ZN
          </div>
          <div>
            <h1 style={{ fontSize: '1.25rem', fontWeight: 800 }}>Zofo-New</h1>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              NAFA-style GST Billing · PostgreSQL Edition
            </p>
          </div>
        </div>

        {health && !health.connected && (
          <div
            style={{
              padding: '0.75rem 0.9rem',
              borderRadius: 10,
              marginBottom: '1rem',
              background: 'var(--warn-bg)',
              border: '1px solid var(--warn-border)',
              color: 'var(--warn-text)',
              fontSize: '0.82rem',
              display: 'flex',
              gap: '0.5rem',
            }}
          >
            <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>PostgreSQL not connected yet.</strong> Start Postgres (`docker compose up -d`) or set{' '}
              <code>DATABASE_URL</code> in <code>.env</code> (Supabase / Neon / Railway / local).
            </div>
          </div>
        )}

        {health?.connected && (
          <div
            style={{
              padding: '0.55rem 0.85rem',
              borderRadius: 10,
              marginBottom: '1rem',
              background: 'var(--info-bg)',
              border: '1px solid var(--info-border)',
              color: 'var(--info-text)',
              fontSize: '0.8rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
            }}
          >
            <Database size={15} /> PostgreSQL connected &amp; ready
          </div>
        )}

        <div className="type-selector" style={{ marginBottom: '1rem' }}>
          <button
            type="button"
            className={`type-chip ${mode === 'login' ? 'type-chip-active' : ''}`}
            onClick={() => { setMode('login'); setError(''); }}
          >
            Sign In
          </button>
          <button
            type="button"
            className={`type-chip ${mode === 'register' ? 'type-chip-active' : ''}`}
            onClick={() => { setMode('register'); setError(''); }}
          >
            Create Business Account
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          {mode === 'register' && (
            <>
              <div className="form-group">
                <label className="form-label">Your Name</label>
                <input
                  className="form-input"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Zafar Sadiq"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Business / Company Name</label>
                <input
                  className="form-input"
                  required
                  value={form.businessName}
                  onChange={(e) => setForm({ ...form, businessName: e.target.value })}
                  placeholder="e.g. Z & Associates"
                />
              </div>
              <div className="grid-2">
                <div className="form-group">
                  <label className="form-label">GSTIN (Optional)</label>
                  <input
                    className="form-input"
                    value={form.gstin}
                    onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                    placeholder="27AAAAA0000A1Z5"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">State</label>
                  <select
                    className="form-input"
                    value={form.state}
                    onChange={(e) => setForm({ ...form, state: e.target.value })}
                  >
                    {INDIAN_STATES.map((s) => (
                      <option key={s.code} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </>
          )}

          <div className="form-group">
            <label className="form-label">Email</label>
            <input
              type="email"
              className="form-input"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="owner@company.com"
            />
          </div>

          <div className="form-group">
            <label className="form-label">Password</label>
            <input
              type="password"
              className="form-input"
              required
              minLength={6}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="At least 6 characters"
            />
          </div>

          {error && (
            <p style={{ color: 'var(--danger)', fontSize: '0.84rem', marginBottom: '0.75rem' }}>{error}</p>
          )}

          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={busy}>
            <Lock size={16} />
            {busy ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account & Start'}
          </button>
        </form>
      </div>
    </div>
  );
}
