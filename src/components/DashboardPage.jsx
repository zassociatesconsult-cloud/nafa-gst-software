import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  IndianRupee, ShoppingCart, Coins, Layers, BarChart3, Scale, Zap, FilePlus, Package,
  RefreshCw, Building2, CalendarDays, Search, CheckCircle2, Trash2, Printer, Plus, ChevronDown, X,
} from 'lucide-react';
import { api } from '../services/api';
import { formatINR, getFYOptions, fyMonths, INDIAN_STATES } from '../utils/gst';
import { toast } from './Toast';

export default function DashboardPage({
  company,
  companies,
  onSelectCompany,
  onCompanyCreated,
  onNewInvoice,
  onNavigate,
}) {
  const fyOptions = useMemo(() => getFYOptions(), []);
  const [fy, setFy] = useState(fyOptions[0].value);
  const [monthIdx, setMonthIdx] = useState(null);
  const months = useMemo(() => fyMonths(fy), [fy]);

  const [summary, setSummary] = useState(null);
  const [invoicesData, setInvoicesData] = useState({ items: [], total: 0, page: 1, limit: 15 });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [addModal, setAddModal] = useState(false);
  const [newComp, setNewComp] = useState({ business_name: '', gstin: '', state: 'Maharashtra', upi_id: '' });

  const period = useMemo(() => {
    if (monthIdx != null) return { from: months[monthIdx].from, to: months[monthIdx].to };
    return { from: months[0].from, to: months[11].to };
  }, [monthIdx, months]);

  const loadData = useCallback(async () => {
    if (!company?.id) return;
    try {
      const [sum, inv] = await Promise.all([
        api.dashboard.summary({ fyStart: fy, from: period.from, to: period.to }),
        api.invoices.list({ q: search, status: statusFilter, from: period.from, to: period.to, page, limit: 15 }),
      ]);
      setSummary(sum);
      setInvoicesData(inv);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [company?.id, fy, period.from, period.to, search, statusFilter, page]);

  useEffect(() => {
    let active = true;
    if (!company?.id) return undefined;
    Promise.all([
      api.dashboard.summary({ fyStart: fy, from: period.from, to: period.to }),
      api.invoices.list({ q: search, status: statusFilter, from: period.from, to: period.to, page, limit: 15 }),
    ])
      .then(([sum, inv]) => {
        if (!active) return;
        setSummary(sum);
        setInvoicesData(inv);
      })
      .catch((err) => { if (active) toast(err.message, 'error'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [company?.id, fy, period.from, period.to, search, statusFilter, page]);

  const salesMap = useMemo(() => new Map((summary?.monthlySales || []).map((r) => [r.ym, Number(r.total)])), [summary]);
  const purchMap = useMemo(() => new Map((summary?.monthlyPurchases || []).map((r) => [r.ym, Number(r.total)])), [summary]);
  const chartSeries = useMemo(
    () => months.map((m) => ({ ...m, sales: salesMap.get(m.ym) || 0, purchases: purchMap.get(m.ym) || 0 })),
    [months, salesMap, purchMap]
  );
  const chartMax = useMemo(
    () => Math.max(1000, ...chartSeries.map((s) => Math.max(s.sales, s.purchases))),
    [chartSeries]
  );

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';
  const k = summary?.kpis || {};
  const initials = (company?.business_name || 'ZN')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  const handleStatus = async (id, status) => {
    try {
      await api.invoices.setStatus(id, status);
      toast(`Invoice marked ${status}`, 'success');
      loadData();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleDelete = async (inv) => {
    if (!window.confirm(`Delete invoice ${inv.invoice_number}? Stock will be restored.`)) return;
    try {
      await api.invoices.remove(inv.id);
      toast('Invoice deleted & stock restored', 'success');
      loadData();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleCreateCompany = async (e) => {
    e.preventDefault();
    try {
      const created = await api.companies.create(newComp);
      setAddModal(false);
      setNewComp({ business_name: '', gstin: '', state: 'Maharashtra', upi_id: '' });
      toast('Company added', 'success');
      onCompanyCreated(created);
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <div className="dashboard-container">
      <section className="nafa-overview">
        <div className="nafa-topbar">
          <div className="nafa-greet">
            <h1>{greeting}, {company?.business_name || 'Business'}</h1>
            <p>Here&apos;s your live PostgreSQL business overview for FY {fy}-{String((Number(fy) + 1) % 100).padStart(2, '0')}</p>
          </div>

          <div className="nafa-topbar-controls">
            <div className="nafa-cs">
              <button type="button" className="nafa-pill" onClick={() => setMenuOpen((o) => !o)}>
                <Building2 size={17} />
                <span style={{ fontWeight: 700, maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {company?.business_name}
                </span>
                <ChevronDown size={15} />
              </button>
              {menuOpen && (
                <div className="nafa-cs-menu">
                  {companies.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`nafa-cs-item ${c.id === company?.id ? 'on' : ''}`}
                      onClick={() => { onSelectCompany(c); setMenuOpen(false); }}
                    >
                      <span style={{ flex: 1 }}>
                        <strong style={{ display: 'block', fontSize: '0.88rem' }}>{c.business_name}</strong>
                        <small style={{ color: 'var(--text-secondary)' }}>{c.gstin || c.state}</small>
                      </span>
                    </button>
                  ))}
                  <button
                    type="button"
                    className="nafa-cs-item"
                    style={{ borderTop: '1px solid var(--border)', color: 'var(--primary)', fontWeight: 700, marginTop: 4 }}
                    onClick={() => { setMenuOpen(false); setAddModal(true); }}
                  >
                    <Plus size={16} /> Add New Company
                  </button>
                </div>
              )}
            </div>

            <label className="nafa-pill">
              <select value={fy} onChange={(e) => { setFy(e.target.value); setMonthIdx(null); setPage(1); }}>
                {fyOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>

            <label className={`nafa-pill ${monthIdx != null ? 'nafa-pill-on' : ''}`}>
              <CalendarDays size={17} />
              <select
                value={monthIdx == null ? '' : String(monthIdx)}
                onChange={(e) => { setMonthIdx(e.target.value === '' ? null : Number(e.target.value)); setPage(1); }}
              >
                <option value="">All Months</option>
                {months.map((m) => <option key={m.ym} value={String(m.idx)}>{m.label}</option>)}
              </select>
            </label>

            <button type="button" className="nafa-round" onClick={loadData} title="Refresh">
              <RefreshCw size={18} className={loading ? 'spin' : ''} />
            </button>
            <span className="nafa-avatar">{initials}</span>
          </div>
        </div>

        <div className="nafa-cards">
          <div className="nafa-card nafa-card-sales">
            <span className="nafa-card-icon"><IndianRupee size={26} /></span>
            <div className="nafa-card-body">
              <span className="nafa-card-title">Sales <small>(before GST)</small></span>
              <strong className="nafa-card-value">{formatINR(k.salesTaxable)}</strong>
              <span className="nafa-card-sub">Taxable outward supply</span>
            </div>
          </div>
          <div className="nafa-card nafa-card-purchases">
            <span className="nafa-card-icon"><ShoppingCart size={26} /></span>
            <div className="nafa-card-body">
              <span className="nafa-card-title">Purchases <small>(before GST)</small></span>
              <strong className="nafa-card-value">{formatINR(k.purchasesTaxable)}</strong>
              <span className="nafa-card-sub">Inward bills recorded</span>
            </div>
          </div>
          <div className="nafa-card nafa-card-output">
            <span className="nafa-card-icon"><Coins size={26} /></span>
            <div className="nafa-card-body">
              <span className="nafa-card-title">GST Collected</span>
              <strong className="nafa-card-value">{formatINR(k.outputGst)}</strong>
              <span className="nafa-card-sub">From your customers</span>
            </div>
          </div>
          <div className="nafa-card nafa-card-input">
            <span className="nafa-card-icon"><Layers size={26} /></span>
            <div className="nafa-card-body">
              <span className="nafa-card-title">GST You Can Claim</span>
              <strong className="nafa-card-value">{formatINR(k.inputGst)}</strong>
              <span className="nafa-card-sub">Input Tax Credit (ITC)</span>
            </div>
          </div>
        </div>

        <div className="nafa-grid">
          <div className="nafa-main">
            <div className="nafa-row">
              <div className="nafa-panel">
                <div className="nafa-panel-head">
                  <BarChart3 size={20} />
                  <h3>Sales &amp; Purchases</h3>
                  <span className="nafa-legend"><i className="s" />Sales <i className="p" />Purchases</span>
                </div>
                <div className="nafa-chart-wrap">
                  <div className="nafa-yaxis">
                    <span>{Math.round(chartMax).toLocaleString('en-IN')}</span>
                    <span>{Math.round(chartMax / 2).toLocaleString('en-IN')}</span>
                    <span>0</span>
                  </div>
                  <div className="nafa-chart">
                    {chartSeries.map((v) => (
                      <button
                        key={v.ym}
                        type="button"
                        className={`nafa-bar-group ${monthIdx === v.idx ? 'on' : ''}`}
                        onClick={() => setMonthIdx(monthIdx === v.idx ? null : v.idx)}
                        title={`${v.label}: Sales ${formatINR(v.sales)} | Purchases ${formatINR(v.purchases)}`}
                      >
                        <span className="nafa-bars">
                          <span className="nafa-bar s" style={{ height: `${(v.sales / chartMax) * 100}%` }} />
                          <span className="nafa-bar p" style={{ height: `${(v.purchases / chartMax) * 100}%` }} />
                        </span>
                        <span className="nafa-bar-label">{v.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="nafa-panel">
                <div className="nafa-panel-head">
                  <Scale size={20} />
                  <h3>GST Summary <small>({monthIdx != null ? months[monthIdx].label : 'This FY'})</small></h3>
                </div>
                <div className="nafa-gst-line"><span>Output GST</span><strong>{formatINR(k.outputGst)}</strong></div>
                <div className="nafa-gst-line"><span>Input Tax Credit</span><strong>{formatINR(k.inputGst)}</strong></div>
                <div className="nafa-gst-line"><span>Expenses Recorded</span><strong>{formatINR(k.totalExpenses)}</strong></div>
                <div className="nafa-gst-net"><span>Net GST to Pay</span><strong>{formatINR(k.netGstPayable)}</strong></div>
              </div>
            </div>

            <div className="nafa-row3">
              <div className="nafa-panel">
                <div className="nafa-panel-head"><h3>Top Customers</h3></div>
                {(summary?.topCustomers || []).length ? (
                  summary.topCustomers.map((c, idx) => (
                    <div key={c.name} className="nafa-rank">
                      <span className="nafa-rank-n">{idx + 1}</span>
                      <span className="nafa-rank-name">{c.name}</span>
                      <strong>{formatINR(c.amount)}</strong>
                    </div>
                  ))
                ) : (
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem' }}>No sales in this period.</p>
                )}
              </div>

              <div className="nafa-panel">
                <div className="nafa-panel-head"><h3>Low Stock Alerts</h3></div>
                {(summary?.lowStock || []).length ? (
                  summary.lowStock.map((p) => (
                    <div key={p.id} className="nafa-rank">
                      <span className="nafa-rank-name">{p.name}</span>
                      <span className="status-pill pill-overdue">{p.stock} {p.unit}</span>
                    </div>
                  ))
                ) : (
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem' }}>All stock levels healthy.</p>
                )}
              </div>

              <div className="nafa-panel">
                <div className="nafa-panel-head"><h3>Recent Activity</h3></div>
                {(summary?.recentAudit || []).length ? (
                  summary.recentAudit.slice(0, 5).map((a, idx) => (
                    <div key={idx} className="nafa-rank">
                      <span className="nafa-rank-name" style={{ fontSize: '0.82rem' }}>
                        {a.action.toUpperCase()} {a.entity_type} {a.details?.invoiceNumber || ''}
                      </span>
                    </div>
                  ))
                ) : (
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem' }}>No activity yet.</p>
                )}
              </div>
            </div>
          </div>

          <div className="nafa-side">
            <div className="nafa-panel">
              <div className="nafa-panel-head"><Zap size={20} style={{ color: '#E59A0C' }} /><h3>Quick Actions</h3></div>
              <div className="nafa-actions">
                <button type="button" className="nafa-qa nafa-qa-primary" onClick={onNewInvoice}>
                  <FilePlus size={18} /> New Sales Invoice
                </button>
                <button type="button" className="nafa-qa nafa-qa-blue" onClick={() => onNavigate('purchases')}>
                  <ShoppingCart size={18} /> New Purchase Bill
                </button>
                <button type="button" className="nafa-qa" onClick={() => onNavigate('products')}>
                  <Package size={18} /> Add Product / Service
                </button>
              </div>
            </div>

            <div className="nafa-panel">
              <div className="nafa-panel-head"><h3>Money to Receive &amp; Pay</h3></div>
              <div className="nafa-mini nafa-mini-in">
                <span>To Receive</span>
                <strong>{formatINR(k.receivable)}</strong>
              </div>
              <div className="nafa-mini nafa-mini-out">
                <span>To Pay (Purchases)</span>
                <strong>{formatINR(k.payable)}</strong>
              </div>
              <div className="nafa-mini nafa-mini-red">
                <span>Overdue ({k.overdueCount || 0})</span>
                <strong>{formatINR(k.overdueAmount)}</strong>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Invoices Table */}
      <div className="glass-panel">
        <div className="filters-bar">
          <h3 style={{ marginRight: 'auto', fontSize: '1rem' }}>Invoices ({invoicesData.total})</h3>
          <div className="search-box" style={{ maxWidth: 280 }}>
            <Search size={16} className="search-icon" />
            <input
              className="search-input"
              placeholder="Search invoice # or client..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            />
          </div>
          <select className="filter-select" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
            <option value="all">All Status</option>
            <option value="unpaid">Unpaid</option>
            <option value="partial">Partial</option>
            <option value="paid">Paid</option>
            <option value="overdue">Overdue</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <button type="button" className="btn btn-primary" onClick={onNewInvoice}>
            <Plus size={16} /> Create Invoice
          </button>
        </div>

        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Invoice #</th>
                <th>Date</th>
                <th>Client</th>
                <th>Type</th>
                <th style={{ textAlign: 'right' }}>Total</th>
                <th style={{ textAlign: 'right' }}>Paid</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {invoicesData.items.length ? (
                invoicesData.items.map((inv) => {
                  const isOverdue = ['unpaid', 'partial'].includes(inv.status) && inv.due_date && inv.due_date.slice(0, 10) < new Date().toLocaleDateString('sv-SE');
                  return (
                    <tr key={inv.id}>
                      <td><strong>{inv.invoice_number}</strong></td>
                      <td>{String(inv.invoice_date).slice(0, 10)}</td>
                      <td>{inv.client_name}</td>
                      <td>{inv.invoice_type}</td>
                      <td style={{ textAlign: 'right' }}><strong>{formatINR(inv.grand_total)}</strong></td>
                      <td style={{ textAlign: 'right' }}>{formatINR(inv.paid_amount)}</td>
                      <td>
                        <span className={`status-pill pill-${isOverdue ? 'overdue' : inv.status}`}>
                          {isOverdue ? 'overdue' : inv.status}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                          {inv.status !== 'paid' && inv.status !== 'cancelled' && (
                            <button type="button" className="icon-btn icon-btn-blue" title="Mark Paid" onClick={() => handleStatus(inv.id, 'paid')}>
                              <CheckCircle2 size={15} />
                            </button>
                          )}
                          <button type="button" className="icon-btn icon-btn-blue" title="Print" onClick={() => window.print()}>
                            <Printer size={15} />
                          </button>
                          <button type="button" className="icon-btn icon-btn-red" title="Delete" onClick={() => handleDelete(inv)}>
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-secondary)' }}>
                    No invoices yet. Click <strong>Create Invoice</strong> to issue your first PostgreSQL-backed GST invoice.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {addModal && (
        <div className="modal-overlay" onClick={() => setAddModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h2 style={{ fontSize: '1.15rem' }}>Add New Company</h2>
              <button type="button" onClick={() => setAddModal(false)} style={{ background: 'none', border: 0, cursor: 'pointer', color: 'var(--text-secondary)' }}><X size={18} /></button>
            </div>
            <form onSubmit={handleCreateCompany}>
              <div className="form-group">
                <label className="form-label">Business Name</label>
                <input className="form-input" required value={newComp.business_name} onChange={(e) => setNewComp({ ...newComp, business_name: e.target.value })} />
              </div>
              <div className="grid-2">
                <div className="form-group">
                  <label className="form-label">GSTIN</label>
                  <input className="form-input" value={newComp.gstin} onChange={(e) => setNewComp({ ...newComp, gstin: e.target.value.toUpperCase() })} />
                </div>
                <div className="form-group">
                  <label className="form-label">State</label>
                  <select className="form-input" value={newComp.state} onChange={(e) => setNewComp({ ...newComp, state: e.target.value })}>
                    {INDIAN_STATES.map((s) => <option key={s.code} value={s.name}>{s.name}</option>)}
                  </select>
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">UPI ID (Optional)</label>
                <input className="form-input" value={newComp.upi_id} onChange={(e) => setNewComp({ ...newComp, upi_id: e.target.value })} placeholder="business@upi" />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setAddModal(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Create Company</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
