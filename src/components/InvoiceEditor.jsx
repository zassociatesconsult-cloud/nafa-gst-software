import { useState, useEffect, useMemo } from 'react';
import { ArrowLeft, Plus, Trash2, Save, Printer } from 'lucide-react';
import QRCode from 'qrcode';
import { api } from '../services/api';
import { INDIAN_STATES, INVOICE_TYPES, computePreviewTotals, formatINR, localToday } from '../utils/gst';
import { toast } from './Toast';

const emptyItem = () => ({
  id: `${Date.now()}-${Math.random()}`,
  productId: null,
  name: '',
  hsn: '',
  quantity: 1,
  unit: 'Nos',
  rate: 0,
  discountPercent: 0,
  taxPercent: 18,
  cessPercent: 0,
});

export default function InvoiceEditor({ company, initialDraft = null, onBack, onSaved }) {
  const [clients, setClients] = useState([]);
  const [products, setProducts] = useState([]);
  const [saving, setSaving] = useState(false);
  const [qrUrl, setQrUrl] = useState('');

  const [invoiceType, setInvoiceType] = useState(initialDraft?.invoiceType || 'tax-invoice');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(initialDraft?.invoiceDate || localToday());
  const [dueDate, setDueDate] = useState(initialDraft?.dueDate || '');
  const [clientId, setClientId] = useState(initialDraft?.clientId || '');
  const [clientName, setClientName] = useState(initialDraft?.clientName || '');
  const [clientGstin, setClientGstin] = useState(initialDraft?.clientGstin || '');
  const [clientState, setClientState] = useState(initialDraft?.clientState || company?.state || 'Maharashtra');
  const [clientAddress, setClientAddress] = useState(initialDraft?.clientAddress || '');
  const [placeOfSupply, setPlaceOfSupply] = useState(initialDraft?.clientState || company?.state || 'Maharashtra');
  const [taxInclusive, setTaxInclusive] = useState(false);
  const [reverseCharge, setReverseCharge] = useState(false);
  const [notes, setNotes] = useState(initialDraft?.notes || '');
  const [terms, setTerms] = useState('Payment due within 15 days. Goods once sold will not be taken back.');
  const [items, setItems] = useState(() =>
    initialDraft?.items?.length
      ? initialDraft.items.map((it, idx) => ({ ...emptyItem(), ...it, id: `${Date.now()}-${idx}` }))
      : [emptyItem()]
  );

  useEffect(() => {
    Promise.all([api.clients.list(), api.products.list()])
      .then(([cls, prods]) => {
        setClients(cls);
        setProducts(prods);
      })
      .catch(() => {});
  }, [company?.id]);

  useEffect(() => {
    api.invoices
      .nextNumber(invoiceType, invoiceDate)
      .then((d) => setInvoiceNumber(d.nextNumber))
      .catch(() => {});
  }, [invoiceType, invoiceDate, company?.id]);

  const totals = useMemo(
    () =>
      computePreviewTotals({
        items,
        companyState: company?.state,
        companyGstin: company?.gstin,
        placeOfSupply,
        clientState,
        clientGstin,
        invoiceType,
        taxInclusive,
        reverseCharge,
      }),
    [items, company?.state, company?.gstin, placeOfSupply, clientState, clientGstin, invoiceType, taxInclusive, reverseCharge]
  );

  useEffect(() => {
    if (!company?.upi_id || totals.grandTotal <= 0) return;
    let active = true;
    const uri = `upi://pay?pa=${encodeURIComponent(company.upi_id)}&pn=${encodeURIComponent(company.business_name)}&am=${totals.grandTotal.toFixed(2)}&cu=INR`;
    QRCode.toDataURL(uri, { width: 120, margin: 1 })
      .then((u) => { if (active) setQrUrl(u); })
      .catch(() => { if (active) setQrUrl(''); });
    return () => { active = false; };
  }, [company?.upi_id, company?.business_name, totals.grandTotal]);

  const handleSelectClient = (id) => {
    setClientId(id);
    const c = clients.find((x) => x.id === id);
    if (c) {
      setClientName(c.name);
      setClientGstin(c.gstin || '');
      setClientState(c.state || company?.state || '');
      setPlaceOfSupply(c.state || company?.state || '');
      setClientAddress(c.address || '');
    }
  };

  const handlePickProduct = (rowId, productId) => {
    const p = products.find((x) => x.id === productId);
    if (!p) return;
    setItems((prev) =>
      prev.map((it) =>
        it.id === rowId
          ? {
              ...it,
              productId: p.id,
              name: p.name,
              hsn: p.hsn || '',
              unit: p.unit || 'Nos',
              rate: Number(p.rate) || 0,
              taxPercent: Number(p.tax_percent) || 0,
              cessPercent: Number(p.cess_percent) || 0,
            }
          : it
      )
    );
  };

  const updateItem = (rowId, field, value) => {
    setItems((prev) => prev.map((it) => (it.id === rowId ? { ...it, [field]: value } : it)));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!clientName.trim()) return toast('Enter client name', 'error');
    const validItems = items.filter((it) => it.name.trim());
    if (!validItems.length) return toast('Add at least one item', 'error');

    setSaving(true);
    try {
      await api.invoices.create({
        clientId: clientId || null,
        clientName: clientName.trim(),
        clientGstin,
        clientState,
        clientAddress,
        invoiceNumber: invoiceNumber.trim(),
        invoiceType,
        invoiceDate,
        dueDate: dueDate || null,
        placeOfSupply,
        reverseCharge,
        taxInclusive,
        notes,
        terms,
        items: validItems,
      });
      toast('Invoice saved to PostgreSQL!', 'success');
      onSaved();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const typeCfg = INVOICE_TYPES[invoiceType] || INVOICE_TYPES['tax-invoice'];

  return (
    <div className="dashboard-container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
        <button type="button" className="btn btn-secondary" onClick={onBack}>
          <ArrowLeft size={16} /> Back to Dashboard
        </button>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
            <Printer size={16} /> Print / PDF
          </button>
          <button type="button" className="btn btn-primary" disabled={saving} onClick={handleSave}>
            <Save size={16} /> {saving ? 'Saving...' : 'Save Invoice'}
          </button>
        </div>
      </div>

      <div className="split-view">
        {/* Left: Form */}
        <form onSubmit={handleSave} className="glass-panel" style={{ padding: '1.25rem' }}>
          <div className="type-selector">
            {Object.entries(INVOICE_TYPES).map(([id, cfg]) => (
              <button
                key={id}
                type="button"
                className={`type-chip ${invoiceType === id ? 'type-chip-active' : ''}`}
                onClick={() => setInvoiceType(id)}
              >
                {cfg.label}
              </button>
            ))}
          </div>

          <div className="grid-3">
            <div className="form-group">
              <label className="form-label">Invoice Number</label>
              <input className="form-input" value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label">Invoice Date</label>
              <input type="date" className="form-input" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label">Due Date</label>
              <input type="date" className="form-input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
          </div>

          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">Saved Client (Optional)</label>
              <select className="form-input" value={clientId} onChange={(e) => handleSelectClient(e.target.value)}>
                <option value="">-- Enter manually or select --</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name} {c.gstin ? `(${c.gstin})` : ''}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Bill To Name *</label>
              <input className="form-input" required value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Customer / Business name" />
            </div>
          </div>

          <div className="grid-3">
            <div className="form-group">
              <label className="form-label">Client GSTIN</label>
              <input className="form-input" value={clientGstin} onChange={(e) => setClientGstin(e.target.value.toUpperCase())} placeholder="15-char GSTIN" />
            </div>
            <div className="form-group">
              <label className="form-label">Client State</label>
              <select className="form-input" value={clientState} onChange={(e) => { setClientState(e.target.value); setPlaceOfSupply(e.target.value); }}>
                {INDIAN_STATES.map((s) => <option key={s.code} value={s.name}>{s.name}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Place of Supply</label>
              <select className="form-input" value={placeOfSupply} onChange={(e) => setPlaceOfSupply(e.target.value)}>
                {INDIAN_STATES.map((s) => <option key={s.code} value={s.name}>{s.name}</option>)}
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '1.25rem', marginBottom: '1rem', fontSize: '0.84rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={taxInclusive} onChange={(e) => setTaxInclusive(e.target.checked)} />
              Prices include tax
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={reverseCharge} onChange={(e) => setReverseCharge(e.target.checked)} />
              Reverse Charge (RCM)
            </label>
          </div>

          <h3 style={{ fontSize: '0.92rem', marginBottom: '0.6rem' }}>Line Items</h3>
          {items.map((it) => (
            <div key={it.id} style={{ padding: '0.75rem', border: '1px solid var(--border)', borderRadius: 10, marginBottom: '0.65rem' }}>
              <div className="grid-2" style={{ marginBottom: '0.5rem' }}>
                <select className="form-input" value={it.productId || ''} onChange={(e) => handlePickProduct(it.id, e.target.value)}>
                  <option value="">-- Pick saved product (optional) --</option>
                  {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({formatINR(p.rate)})</option>)}
                </select>
                <input className="form-input" placeholder="Item / Service name *" value={it.name} onChange={(e) => updateItem(it.id, 'name', e.target.value)} required />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 0.8fr 0.7fr 1fr 0.8fr 0.8fr auto', gap: '0.45rem', alignItems: 'end' }}>
                <div>
                  <label className="form-label">HSN/SAC</label>
                  <input className="form-input" value={it.hsn} onChange={(e) => updateItem(it.id, 'hsn', e.target.value)} />
                </div>
                <div>
                  <label className="form-label">Qty</label>
                  <input type="number" step="any" min="0.001" className="form-input" value={it.quantity} onChange={(e) => updateItem(it.id, 'quantity', e.target.value)} />
                </div>
                <div>
                  <label className="form-label">Unit</label>
                  <input className="form-input" value={it.unit} onChange={(e) => updateItem(it.id, 'unit', e.target.value)} />
                </div>
                <div>
                  <label className="form-label">Rate</label>
                  <input type="number" step="any" min="0" className="form-input" value={it.rate} onChange={(e) => updateItem(it.id, 'rate', e.target.value)} />
                </div>
                <div>
                  <label className="form-label">Disc %</label>
                  <input type="number" step="any" min="0" max="100" className="form-input" value={it.discountPercent} onChange={(e) => updateItem(it.id, 'discountPercent', e.target.value)} />
                </div>
                <div>
                  <label className="form-label">GST %</label>
                  <input type="number" step="any" min="0" max="100" className="form-input" value={it.taxPercent} onChange={(e) => updateItem(it.id, 'taxPercent', e.target.value)} />
                </div>
                <button
                  type="button"
                  className="icon-btn icon-btn-red"
                  onClick={() => setItems((prev) => (prev.length > 1 ? prev.filter((x) => x.id !== it.id) : prev))}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
          <button type="button" className="btn btn-secondary" onClick={() => setItems((prev) => [...prev, emptyItem()])}>
            <Plus size={15} /> Add Line Item
          </button>

          <div className="grid-2" style={{ marginTop: '1rem' }}>
            <div className="form-group">
              <label className="form-label">Notes</label>
              <textarea className="form-input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Terms &amp; Conditions</label>
              <textarea className="form-input" rows={2} value={terms} onChange={(e) => setTerms(e.target.value)} />
            </div>
          </div>
        </form>

        {/* Right: Live A4 Preview */}
        <div id="invoice-print-sheet" className="invoice-sheet">
          <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '2px solid #0E2A47', paddingBottom: '0.85rem', marginBottom: '1rem' }}>
            <div>
              <h2 style={{ fontSize: '1.2rem', color: '#0E2A47', margin: 0 }}>{company?.business_name}</h2>
              {company?.gstin && <p style={{ fontSize: '0.78rem', color: '#475569' }}>GSTIN: {company.gstin}</p>}
              <p style={{ fontSize: '0.78rem', color: '#64748b' }}>{company?.address || company?.state}</p>
            </div>
            <div style={{ textAlign: 'right' }}>
              <span style={{ display: 'inline-block', padding: '0.2rem 0.65rem', borderRadius: 6, background: '#EAF7EE', color: '#1E7A34', fontWeight: 800, fontSize: '0.8rem' }}>
                {typeCfg.title}
              </span>
              <p style={{ fontWeight: 700, marginTop: '0.35rem' }}>{invoiceNumber}</p>
              <p style={{ fontSize: '0.78rem', color: '#64748b' }}>Date: {invoiceDate}</p>
            </div>
          </div>

          <div style={{ background: '#f8fafc', padding: '0.75rem', borderRadius: 8, marginBottom: '1rem' }}>
            <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: '#64748b', fontWeight: 700 }}>Bill To</div>
            <strong>{clientName || 'Customer Name'}</strong>
            {clientGstin && <div style={{ fontSize: '0.78rem' }}>GSTIN: {clientGstin}</div>}
            <div style={{ fontSize: '0.78rem', color: '#475569' }}>Place of Supply: {placeOfSupply}</div>
          </div>

          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', marginBottom: '1rem' }}>
            <thead>
              <tr style={{ background: '#0E2A47', color: '#fff' }}>
                <th style={{ padding: '0.45rem', textAlign: 'left' }}>Item</th>
                <th style={{ padding: '0.45rem', textAlign: 'right' }}>Qty</th>
                <th style={{ padding: '0.45rem', textAlign: 'right' }}>Rate</th>
                <th style={{ padding: '0.45rem', textAlign: 'right' }}>GST%</th>
                <th style={{ padding: '0.45rem', textAlign: 'right' }}>Total</th>
              </tr>
            </thead>
            <tbody>
              {totals.lines.map((l) => (
                <tr key={l.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                  <td style={{ padding: '0.45rem' }}>{l.name || '—'}</td>
                  <td style={{ padding: '0.45rem', textAlign: 'right' }}>{l.quantity} {l.unit}</td>
                  <td style={{ padding: '0.45rem', textAlign: 'right' }}>{formatINR(l.rate)}</td>
                  <td style={{ padding: '0.45rem', textAlign: 'right' }}>{l.taxPercent}%</td>
                  <td style={{ padding: '0.45rem', textAlign: 'right' }}>{formatINR(l.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '1rem' }}>
            <div>
              {company?.upi_id && totals.grandTotal > 0 && qrUrl && (
                <div>
                  <img src={qrUrl} alt="UPI QR" style={{ width: 88, height: 88 }} />
                  <div style={{ fontSize: '0.7rem', color: '#64748b' }}>Scan to pay via UPI</div>
                </div>
              )}
              {terms && <p style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.5rem' }}>{terms}</p>}
            </div>

            <div style={{ minWidth: 220, fontSize: '0.82rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.2rem 0' }}><span>Taxable Value</span><span>{formatINR(totals.taxableAmount)}</span></div>
              {totals.cgst > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.2rem 0' }}><span>CGST</span><span>{formatINR(totals.cgst)}</span></div>}
              {totals.sgst > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.2rem 0' }}><span>SGST</span><span>{formatINR(totals.sgst)}</span></div>}
              {totals.utgst > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.2rem 0' }}><span>UTGST</span><span>{formatINR(totals.utgst)}</span></div>}
              {totals.igst > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.2rem 0' }}><span>IGST</span><span>{formatINR(totals.igst)}</span></div>}
              {totals.roundOff !== 0 && <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.2rem 0' }}><span>Round Off</span><span>{formatINR(totals.roundOff)}</span></div>}
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.45rem 0', borderTop: '2px solid #0E2A47', fontWeight: 800, fontSize: '1rem', marginTop: '0.25rem' }}>
                <span>Grand Total</span>
                <span style={{ color: '#1E7A34' }}>{formatINR(totals.grandTotal)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
