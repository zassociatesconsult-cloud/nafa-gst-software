export const INDIAN_STATES = [
  { name: 'Jammu and Kashmir', code: '01', ut: false },
  { name: 'Himachal Pradesh', code: '02', ut: false },
  { name: 'Punjab', code: '03', ut: false },
  { name: 'Chandigarh', code: '04', ut: true },
  { name: 'Uttarakhand', code: '05', ut: false },
  { name: 'Haryana', code: '06', ut: false },
  { name: 'Delhi', code: '07', ut: false },
  { name: 'Rajasthan', code: '08', ut: false },
  { name: 'Uttar Pradesh', code: '09', ut: false },
  { name: 'Bihar', code: '10', ut: false },
  { name: 'Sikkim', code: '11', ut: false },
  { name: 'Arunachal Pradesh', code: '12', ut: false },
  { name: 'Nagaland', code: '13', ut: false },
  { name: 'Manipur', code: '14', ut: false },
  { name: 'Mizoram', code: '15', ut: false },
  { name: 'Tripura', code: '16', ut: false },
  { name: 'Meghalaya', code: '17', ut: false },
  { name: 'Assam', code: '18', ut: false },
  { name: 'West Bengal', code: '19', ut: false },
  { name: 'Jharkhand', code: '20', ut: false },
  { name: 'Odisha', code: '21', ut: false },
  { name: 'Chhattisgarh', code: '22', ut: false },
  { name: 'Madhya Pradesh', code: '23', ut: false },
  { name: 'Gujarat', code: '24', ut: false },
  { name: 'Dadra and Nagar Haveli and Daman and Diu', code: '26', ut: true },
  { name: 'Maharashtra', code: '27', ut: false },
  { name: 'Karnataka', code: '29', ut: false },
  { name: 'Goa', code: '30', ut: false },
  { name: 'Lakshadweep', code: '31', ut: true },
  { name: 'Kerala', code: '32', ut: false },
  { name: 'Tamil Nadu', code: '33', ut: false },
  { name: 'Puducherry', code: '34', ut: false },
  { name: 'Andaman and Nicobar Islands', code: '35', ut: true },
  { name: 'Telangana', code: '36', ut: false },
  { name: 'Andhra Pradesh', code: '37', ut: false },
  { name: 'Ladakh', code: '38', ut: true },
];

export const INVOICE_TYPES = {
  'tax-invoice': { label: 'Tax Invoice', prefix: 'INV', title: 'TAX INVOICE', showGST: true },
  'bill-of-supply': { label: 'Bill of Supply', prefix: 'BOS', title: 'BILL OF SUPPLY', showGST: false },
  'proforma': { label: 'Proforma Invoice', prefix: 'PRO', title: 'PROFORMA INVOICE', showGST: true },
  'quotation': { label: 'Quotation', prefix: 'QUO', title: 'QUOTATION', showGST: true },
  'credit-note': { label: 'Credit Note', prefix: 'CN', title: 'CREDIT NOTE', showGST: true },
  'delivery-challan': { label: 'Delivery Challan', prefix: 'DC', title: 'DELIVERY CHALLAN', showGST: false },
};

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export function localToday() {
  return new Date().toLocaleDateString('sv-SE');
}

export function formatINR(val) {
  const n = Number(val) || 0;
  return `${n < 0 ? '−' : ''}₹ ${Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function getStateInfo(nameOrGstin) {
  const s = String(nameOrGstin || '').trim();
  if (!s) return null;
  if (/^\d{2}[A-Z]{5}/i.test(s)) {
    return INDIAN_STATES.find((st) => st.code === s.slice(0, 2)) || null;
  }
  return INDIAN_STATES.find((st) => st.name.toLowerCase() === s.toLowerCase()) || null;
}

export function getFYOptions() {
  const now = new Date();
  const curStart = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return [0, 1, 2].map((offset) => {
    const y = curStart - offset;
    return { value: String(y), label: `FY ${y}-${String((y + 1) % 100).padStart(2, '0')}` };
  });
}

export function fyMonths(fyStartYear) {
  const y = Number(fyStartYear);
  const labels = ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'];
  return labels.map((label, idx) => {
    const calMonth = ((idx + 3) % 12) + 1;
    const calYear = idx < 9 ? y : y + 1;
    const ym = `${calYear}-${String(calMonth).padStart(2, '0')}`;
    const lastDay = new Date(calYear, calMonth, 0).getDate();
    return {
      idx,
      label,
      ym,
      from: `${ym}-01`,
      to: `${ym}-${String(lastDay).padStart(2, '0')}`,
    };
  });
}

export function computePreviewTotals({
  items = [],
  companyState = '',
  companyGstin = '',
  placeOfSupply = '',
  clientState = '',
  clientGstin = '',
  isSEZ = false,
  invoiceType = 'tax-invoice',
  taxInclusive = false,
  reverseCharge = false,
}) {
  const typeCfg = INVOICE_TYPES[invoiceType] || INVOICE_TYPES['tax-invoice'];
  const showGST = typeCfg.showGST;
  const compInfo = getStateInfo(companyState) || getStateInfo(companyGstin);
  const posInfo = getStateInfo(placeOfSupply) || getStateInfo(clientState) || getStateInfo(clientGstin);
  const isInterstate = Boolean(isSEZ || (compInfo && posInfo && compInfo.code !== posInfo.code));
  const isIntraUT = Boolean(!isInterstate && compInfo && posInfo && compInfo.code === posInfo.code && posInfo.ut);

  let subtotal = 0;
  let discountTotal = 0;
  let taxableAmount = 0;
  let cgst = 0;
  let sgst = 0;
  let utgst = 0;
  let igst = 0;
  let cess = 0;

  const lines = items.map((it) => {
    const qty = Math.max(0, Number(it.quantity) || 0);
    const rate = Math.max(0, Number(it.rate) || 0);
    const discPct = Math.min(100, Math.max(0, Number(it.discountPercent) || 0));
    const taxPct = showGST ? Math.max(0, Number(it.taxPercent) || 0) : 0;
    const cessPct = showGST ? Math.max(0, Number(it.cessPercent) || 0) : 0;

    const gross = r2(qty * rate);
    const disc = r2((gross * discPct) / 100);
    const afterDisc = Math.max(0, r2(gross - disc));
    const lineTaxable = showGST && taxInclusive && taxPct > 0 ? r2(afterDisc / (1 + taxPct / 100)) : afterDisc;
    const lineTax = showGST ? r2((lineTaxable * taxPct) / 100) : 0;
    const lineCess = showGST ? r2((lineTaxable * cessPct) / 100) : 0;
    const half = r2(lineTax / 2);

    const lCgst = !isInterstate ? half : 0;
    const lSgst = !isInterstate && !isIntraUT ? half : 0;
    const lUtgst = isIntraUT ? half : 0;
    const lIgst = isInterstate ? lineTax : 0;

    subtotal = r2(subtotal + gross);
    discountTotal = r2(discountTotal + disc);
    taxableAmount = r2(taxableAmount + lineTaxable);
    cgst = r2(cgst + lCgst);
    sgst = r2(sgst + lSgst);
    utgst = r2(utgst + lUtgst);
    igst = r2(igst + lIgst);
    cess = r2(cess + lineCess);

    return {
      ...it,
      taxableAmount: lineTaxable,
      lineTotal: reverseCharge ? lineTaxable : r2(lineTaxable + lCgst + lSgst + lUtgst + lIgst + lineCess),
    };
  });

  const taxPayable = reverseCharge ? 0 : r2(cgst + sgst + utgst + igst + cess);
  const rawGrand = r2(taxableAmount + taxPayable);
  const roundOff = r2(Math.round(rawGrand) - rawGrand);
  const grandTotal = r2(rawGrand + roundOff);

  return {
    subtotal,
    discountTotal,
    taxableAmount,
    cgst: reverseCharge ? 0 : cgst,
    sgst: reverseCharge ? 0 : sgst,
    utgst: reverseCharge ? 0 : utgst,
    igst: reverseCharge ? 0 : igst,
    cess: reverseCharge ? 0 : cess,
    roundOff,
    grandTotal,
    isInterstate,
    isIntraUT,
    lines,
  };
}
