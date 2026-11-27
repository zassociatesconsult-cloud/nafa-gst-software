import { useState, useEffect } from 'react';
import {
  Home, Plus, Users, Package, Wallet, ShoppingCart, Receipt, FileSpreadsheet,
  Settings, Moon, Sun, LogOut, MapPin, CheckCircle2, Database, Menu, Sparkles,
} from 'lucide-react';
import { api, setApiCompanyId } from './services/api';
import ToastContainer, { toast } from './components/Toast';
import AuthScreen from './components/AuthScreen';
import DashboardPage from './components/DashboardPage';
import InvoiceEditor from './components/InvoiceEditor';
import ClientsPage from './components/ClientsPage';
import ProductsPage from './components/ProductsPage';
import PurchasesPage from './components/PurchasesPage';
import ExpensesPage from './components/ExpensesPage';
import ReceiptsPage from './components/ReceiptsPage';
import GstReturnsPage from './components/GstReturnsPage';
import SettingsPage from './components/SettingsPage';
import AiAssistantPage from './components/AiAssistantPage';

export default function App() {
  const [health, setHealth] = useState(null);
  const [user, setUser] = useState(null);
  const [companies, setCompanies] = useState([]);
  const [company, setCompany] = useState(null);
  const [booting, setBooting] = useState(true);
  const [view, setView] = useState('dashboard');
  const [aiDraft, setAiDraft] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('zofo_new_theme') === 'dark');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', darkMode ? 'dark' : 'light');
    localStorage.setItem('zofo_new_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    Promise.all([
      api.health().catch(() => ({ ok: false, connected: false })),
      api.auth.me().catch(() => null),
    ]).then(([h, me]) => {
      setHealth(h);
      if (me?.user) {
        setUser(me.user);
        setCompanies(me.companies || []);
        const first = me.companies?.[0] || null;
        setCompany(first);
        setApiCompanyId(first?.id);
      }
      setBooting(false);
    });
  }, []);

  const handleAuthenticated = ({ user: u, companies: comps }) => {
    setUser(u);
    setCompanies(comps || []);
    const first = comps?.[0] || null;
    setCompany(first);
    setApiCompanyId(first?.id);
    setHealth((h) => ({ ...(h || {}), connected: true }));
  };

  const handleSelectCompany = (c) => {
    setCompany(c);
    setApiCompanyId(c?.id);
  };

  const handleLogout = async () => {
    await api.auth.logout().catch(() => {});
    setUser(null);
    setCompany(null);
    setCompanies([]);
    setApiCompanyId('');
    toast('Signed out', 'info');
  };

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: Home },
    { id: 'ai', label: 'AI Assistant', icon: Sparkles, badge: 'AI' },
    { id: 'new', label: 'New Invoice', icon: Plus },
    { id: 'clients', label: 'Clients', icon: Users },
    { id: 'products', label: 'Products', icon: Package },
    { id: 'expenses', label: 'Expenses', icon: Wallet },
    { id: 'purchases', label: 'Purchases', icon: ShoppingCart },
    { id: 'receipts', label: 'Receipts', icon: Receipt },
    { id: 'filing', label: 'GST Returns', icon: FileSpreadsheet },
  ];

  if (booting) {
    return (
      <div className="app-lock-screen">
        <p style={{ color: 'var(--text-secondary)' }}>Loading Zofo-New...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <ToastContainer />
        <AuthScreen health={health} onAuthenticated={handleAuthenticated} />
      </>
    );
  }

  return (
    <div className="app-layout">
      <ToastContainer />

      <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-brand">
          <div className="sidebar-logo">ZN</div>
          <div>
            <h2 className="sidebar-title">ZOFO-NEW</h2>
            <p className="sidebar-subtitle">NAFA GST Style</p>
            <p className="sidebar-tagline">PostgreSQL Cloud Ready</p>
          </div>
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-btn ${view === item.id ? 'nav-btn-active' : ''}`}
                onClick={() => { if (item.id === 'new') setAiDraft(null); setView(item.id); setSidebarOpen(false); }}
              >
                <Icon size={18} />
                <span style={{ flex: 1 }}>{item.label}</span>
                {item.badge && (
                  <span style={{ fontSize: '0.65rem', fontWeight: 800, padding: '1px 6px', borderRadius: 999, background: 'rgba(95, 208, 122, 0.2)', color: '#5FD07A' }}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}

          <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '0.25rem', paddingTop: '0.75rem' }}>
            <button type="button" className="nav-btn" onClick={() => setDarkMode((d) => !d)}>
              {darkMode ? <Sun size={18} /> : <Moon size={18} />}
              <span>{darkMode ? 'Light Mode' : 'Dark Mode'}</span>
            </button>
            <button
              type="button"
              className={`nav-btn ${view === 'settings' ? 'nav-btn-active' : ''}`}
              onClick={() => { setView('settings'); setSidebarOpen(false); }}
            >
              <Settings size={18} />
              <span>Settings</span>
            </button>
            <button type="button" className="nav-btn" onClick={handleLogout}>
              <LogOut size={18} />
              <span>Sign Out ({user.name})</span>
            </button>

            <div className="nafa-india-badge">
              <MapPin size={20} />
              <span>GST Billing for<br />Indian Businesses</span>
            </div>
          </div>
        </nav>
      </aside>

      <main className="main-content">
        <div style={{ display: 'none' }} className="mobile-menu-trigger">
          <button type="button" className="btn btn-secondary" onClick={() => setSidebarOpen((o) => !o)}><Menu size={16} /></button>
        </div>

        {view === 'dashboard' && (
          <DashboardPage
            company={company}
            companies={companies}
            onSelectCompany={handleSelectCompany}
            onCompanyCreated={(c) => { setCompanies((prev) => [...prev, c]); handleSelectCompany(c); }}
            onNewInvoice={() => setView('new')}
            onNavigate={setView}
          />
        )}
        {view === 'ai' && (
          <AiAssistantPage
            key={company?.id}
            company={company}
            onOpenSettings={() => setView('settings')}
            onOpenInvoiceDraft={(draft) => { setAiDraft(draft); setView('new'); }}
          />
        )}
        {view === 'new' && (
          <InvoiceEditor company={company} initialDraft={aiDraft} onBack={() => { setAiDraft(null); setView('dashboard'); }} onSaved={() => { setAiDraft(null); setView('dashboard'); }} />
        )}
        {view === 'clients' && <ClientsPage key={company?.id} company={company} />}
        {view === 'products' && <ProductsPage key={company?.id} company={company} />}
        {view === 'purchases' && <PurchasesPage key={company?.id} company={company} />}
        {view === 'expenses' && <ExpensesPage key={company?.id} company={company} />}
        {view === 'receipts' && <ReceiptsPage key={company?.id} company={company} />}
        {view === 'filing' && <GstReturnsPage key={company?.id} company={company} />}
        {view === 'settings' && (
          <SettingsPage
            key={company?.id || 'default'}
            company={company}
            onUpdated={(updated) => {
              setCompany(updated);
              setCompanies((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
            }}
          />
        )}

        <footer className="nafa-statusbar">
          <span className="nafa-sb-item"><CheckCircle2 size={15} className="nafa-sb-ok" /> Ready</span>
          {company?.business_name && <span className="nafa-sb-item nafa-sb-sep">Company: {company.business_name}</span>}
          {company?.gstin && <span className="nafa-sb-item nafa-sb-sep">GSTIN: {company.gstin}</span>}
          <span className="nafa-sb-spacer" />
          <span className="nafa-sb-pill"><Database size={14} /> PostgreSQL</span>
          <span className="nafa-sb-pill">Zofo-New v1.0.0</span>
        </footer>
      </main>
    </div>
  );
}
