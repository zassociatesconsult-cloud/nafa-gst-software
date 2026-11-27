import { useState, useEffect } from 'react';
import { FileSpreadsheet, Download } from 'lucide-react';
import { api } from '../services/api';
import { formatINR } from '../utils/gst';
import PageHeader from './PageHeader';
import { toast } from './Toast';

export default function GstReturnsPage({ company }) {
  const [gstr1, setGstr1] = useState(null);
  const [summary, setSummary] = useState(null);

  useEffect(() => {
    Promise.all([api.dashboard.gstr1(), api.dashboard.summary()])
      .then(([g1, sum]) => { setGstr1(g1); setSummary(sum); })
      .catch((e) => toast(e.message, 'error'));
  }, [company?.id]);

  const downloadJson = () => {
    if (!gstr1) return;
    const blob = new Blob([JSON.stringify(gstr1, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GSTR1_${company?.gstin || 'export'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const k = summary?.kpis || {};
  const split = k.gstSplit || {};

  return (
    <div className="dashboard-container">
      <PageHeader icon={<FileSpreadsheet size={22} />} title="GST Returns" subtitle="GSTR-1 B2B / B2CS summary & portal JSON export" meta={`${gstr1?.invoiceCount || 0} tax invoices`}>
        <button type="button" className="btn btn-primary" onClick={downloadJson}>
          <Download size={16} /> Export GSTR-1 JSON
        </button>
      </PageHeader>

      <div className="nafa-cards" style={{ marginBottom: '1.25rem' }}>
        <div className="nafa-card nafa-card-sales">
          <div className="nafa-card-body">
            <span className="nafa-card-title">CGST Output</span>
            <strong className="nafa-card-value">{formatINR(split.cgst)}</strong>
          </div>
        </div>
        <div className="nafa-card nafa-card-purchases">
          <div className="nafa-card-body">
            <span className="nafa-card-title">SGST + UTGST Output</span>
            <strong className="nafa-card-value">{formatINR((split.sgst || 0) + (split.utgst || 0))}</strong>
          </div>
        </div>
        <div className="nafa-card nafa-card-output">
          <div className="nafa-card-body">
            <span className="nafa-card-title">IGST Output</span>
            <strong className="nafa-card-value">{formatINR(split.igst)}</strong>
          </div>
        </div>
        <div className="nafa-card nafa-card-input">
          <div className="nafa-card-body">
            <span className="nafa-card-title">Net Payable (after ITC)</span>
            <strong className="nafa-card-value">{formatINR(k.netGstPayable)}</strong>
          </div>
        </div>
      </div>

      <div className="glass-panel" style={{ padding: '1.25rem' }}>
        <h3 style={{ marginBottom: '0.75rem' }}>B2B Supplies ({gstr1?.b2b?.length || 0} GSTIN parties)</h3>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Buyer GSTIN</th>
                <th>Invoice #</th>
                <th>Date</th>
                <th>Place of Supply</th>
                <th style={{ textAlign: 'right' }}>Taxable</th>
                <th style={{ textAlign: 'right' }}>Invoice Total</th>
              </tr>
            </thead>
            <tbody>
              {(gstr1?.b2b || []).flatMap((party) =>
                party.inv.map((inv) => (
                  <tr key={`${party.ctin}-${inv.inum}`}>
                    <td><strong>{party.ctin}</strong></td>
                    <td>{inv.inum}</td>
                    <td>{String(inv.idt).slice(0, 10)}</td>
                    <td>{inv.pos}</td>
                    <td style={{ textAlign: 'right' }}>{formatINR(inv.txval)}</td>
                    <td style={{ textAlign: 'right' }}><strong>{formatINR(inv.val)}</strong></td>
                  </tr>
                ))
              )}
              {!(gstr1?.b2b || []).length && (
                <tr><td colSpan={6} style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-secondary)' }}>No B2B invoices with 15-char buyer GSTIN yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
