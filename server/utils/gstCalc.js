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
  'tax-invoice': { label: 'Tax Invoice', prefix: 'INV', showGST: true, countsAsSale: true },
  'bill-of-supply': { label: 'Bill of Supply', prefix: 'BOS', showGST: false, countsAsSale: true },
  'proforma': { label: 'Proforma Invoice', prefix: 'PRO', showGST: true, countsAsSale: false },
  'quotation': { label: 'Quotation', prefix: 'QUO', showGST: true, countsAsSale: false },
  'credit-note': { label: 'Credit Note', prefix: 'CN', showGST: true, countsAsSale: false },
  'delivery-challan': { label: 'Delivery Challan', prefix: 'DC', showGST: false, countsAsSale: false },
};

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export function getStateInfo(nameOrGstin) {
  const s = String(nameOrGstin || '').trim();
  if (!s) return null;
  if (/^\d{2}[A-Z]{5}/i.test(s)) {
    const code = s.slice(0, 2);
    return INDIAN_STATES.find((st) => st.code === code) || null;
  }
  return INDIAN_STATES.find((st) => st.name.toLowerCase() === s.toLowerCase()) || null;
}

export function getFinancialYearLabel(dateInput = new Date()) {
  const d = typeof dateInput === 'string' ? new Date(`${dateInput}T00:00:00`) : new Date(dateInput);
  const year = d.getFullYear();
  const month = d.getMonth(); // 0-indexed: Apr = 3
  const startYear = month >= 3 ? year : year - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}

export function computeServerInvoiceTotals({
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
  roundOffEnabled = true,
}) {
  const typeCfg = INVOICE_TYPES[invoiceType] || INVOICE_TYPES['tax-invoice'];
  const showGST = typeCfg.showGST;

  const compInfo = getStateInfo(companyState) || getStateInfo(companyGstin);
  const posInfo = getStateInfo(placeOfSupply) || getStateInfo(clientState) || getStateInfo(clientGstin);
  const isInterstate = Boolean(
    isSEZ || (compInfo && posInfo && compInfo.code !== posInfo.code)
  );
  const isIntraUT = Boolean(
    !isInterstate && compInfo && posInfo && compInfo.code === posInfo.code && posInfo.ut
  );

  let subtotal = 0;
  let discountTotal = 0;
  let taxableAmount = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let utgstTotal = 0;
  let igstTotal = 0;
  let cessTotal = 0;

  const computedItems = items.map((it, idx) => {
    const qty = Math.max(0, Number(it.quantity) || 0);
    const rate = Math.max(0, Number(it.rate) || 0);
    const discPct = Math.min(100, Math.max(0, Number(it.discountPercent) || 0));
    const taxPct = showGST ? Math.max(0, Number(it.taxPercent) || 0) : 0;
    const cessPct = showGST ? Math.max(0, Number(it.cessPercent) || 0) : 0;

    const gross = r2(qty * rate);
    const disc = r2((gross * discPct) / 100);
    const afterDisc = Math.max(0, r2(gross - disc));
    const lineTaxable =
      showGST && taxInclusive && taxPct > 0
        ? r2(afterDisc / (1 + taxPct / 100))
        : afterDisc;

    const lineTax = showGST ? r2((lineTaxable * taxPct) / 100) : 0;
    const lineCess = showGST ? r2((lineTaxable * cessPct) / 100) : 0;
    const half = r2(lineTax / 2);

    const cgst = !isInterstate ? half : 0;
    const sgst = !isInterstate && !isIntraUT ? half : 0;
    const utgst = isIntraUT ? half : 0;
    const igst = isInterstate ? lineTax : 0;

    const lineTotal = reverseCharge
      ? lineTaxable
      : r2(lineTaxable + cgst + sgst + utgst + igst + lineCess);

    subtotal = r2(subtotal + gross);
    discountTotal = r2(discountTotal + disc);
    taxableAmount = r2(taxableAmount + lineTaxable);
    cgstTotal = r2(cgstTotal + cgst);
    sgstTotal = r2(sgstTotal + sgst);
    utgstTotal = r2(utgstTotal + utgst);
    igstTotal = r2(igstTotal + igst);
    cessTotal = r2(cessTotal + lineCess);

    return {
      productId: it.productId || null,
      lineOrder: idx,
      name: String(it.name || '').trim(),
      hsn: String(it.hsn || '').trim(),
      quantity: qty,
      unit: String(it.unit || 'Nos').trim(),
      rate,
      discountPercent: discPct,
      taxPercent: taxPct,
      cessPercent: cessPct,
      taxableAmount: lineTaxable,
      cgst: reverseCharge ? 0 : cgst,
      sgst: reverseCharge ? 0 : sgst,
      utgst: reverseCharge ? 0 : utgst,
      igst: reverseCharge ? 0 : igst,
      cess: reverseCharge ? 0 : lineCess,
      lineTotal,
    };
  });

  const payableTax = reverseCharge ? 0 : r2(cgstTotal + sgstTotal + utgstTotal + igstTotal + cessTotal);
  const rawGrand = r2(taxableAmount + payableTax);
  const roundOff = roundOffEnabled ? r2(Math.round(rawGrand) - rawGrand) : 0;
  const grandTotal = r2(rawGrand + roundOff);

  return {
    subtotal,
    discountTotal,
    taxableAmount,
    cgstTotal: reverseCharge ? 0 : cgstTotal,
    sgstTotal: reverseCharge ? 0 : sgstTotal,
    utgstTotal: reverseCharge ? 0 : utgstTotal,
    igstTotal: reverseCharge ? 0 : igstTotal,
    cessTotal: reverseCharge ? 0 : cessTotal,
    roundOff,
    grandTotal,
    isInterstate,
    isIntraUT,
    items: computedItems,
  };
}
