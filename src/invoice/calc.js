// EN 16931 calculation model (BR-CO-10 … BR-CO-17, BR-S/Z/E/AE/K/G/O-08):
// line net amounts, document totals and the VAT breakdown, in exact decimals.
import { Dec, D } from '../core/decimal.js';

const ZERO = Dec.int(0);
const HUNDRED = Dec.int(100);
export const ZERO_TAX_CATEGORIES = new Set(['Z', 'E', 'AE', 'K', 'G', 'O']);
const r2 = (d) => d.roundHalfUp(2);
const num = (v) => (v === '' || v == null ? null : D(v));

/** BT-131 = round(qty × net price ÷ base quantity, 2) + Σ line charges − Σ line allowances */
export function lineNet(line) {
  const qty = num(line.quantity) || ZERO;
  const price = num(line.price) || ZERO;
  const base = num(line.baseQuantity);
  let net = qty.mul(price);
  if (base && !base.isZero()) net = net.div(base);
  net = r2(net);
  for (const ac of line.allowanceCharges || []) {
    const a = r2(num(ac.amount) || ZERO);
    net = ac.charge ? net.add(a) : net.sub(a);
  }
  return net;
}

/** Net price from gross price and discount (BT-146 = BT-148 − BT-147). */
export function netPrice(gross, discount) {
  return D(gross || 0).sub(D(discount || 0));
}

const key = (cat, rate) => `${cat}|${ZERO_TAX_CATEGORIES.has(cat) ? '0' : D(rate || 0).toString()}`;

/**
 * @param {{lines: Array, allowanceCharges?: Array, prepaid?: string, rounding?: string}} m
 */
export function calculate(m) {
  // useStatedLineAmounts: document totals are derived from the line amounts as
  // stated (BR-CO-10), as a receiver would; otherwise they are recalculated.
  const lines = (m.lines || []).map((l) => ({ ...l, calcNet: lineNet(l), net: m.useStatedLineAmounts && l.lineExtension !== '' && l.lineExtension != null ? D(l.lineExtension) : lineNet(l) }));
  const lineExtension = lines.reduce((s, l) => s.add(l.net), ZERO);
  const docAC = (m.allowanceCharges || []).map((ac) => ({ ...ac, amt: r2(num(ac.amount) || ZERO) }));
  const allowanceTotal = docAC.filter((a) => !a.charge).reduce((s, a) => s.add(a.amt), ZERO);
  const chargeTotal = docAC.filter((a) => a.charge).reduce((s, a) => s.add(a.amt), ZERO);

  const groups = new Map();
  const g = (cat, rate) => {
    const k = key(cat, rate);
    if (!groups.has(k)) groups.set(k, { category: cat, rate: ZERO_TAX_CATEGORIES.has(cat) ? ZERO : D(rate || 0), taxable: ZERO });
    return groups.get(k);
  };
  for (const l of lines) { const x = g(l.vatCategory || 'S', l.vatRate); x.taxable = x.taxable.add(l.net); }
  for (const a of docAC) { const x = g(a.vatCategory || 'S', a.vatRate); x.taxable = a.charge ? x.taxable.add(a.amt) : x.taxable.sub(a.amt); }

  const breakdown = Array.from(groups.values()).map((x) => ({
    ...x,
    tax: ZERO_TAX_CATEGORIES.has(x.category) ? ZERO : r2(x.taxable.mul(x.rate).div(HUNDRED)),
  }));
  const taxTotal = breakdown.reduce((s, b) => s.add(b.tax), ZERO);
  const taxExclusive = lineExtension.sub(allowanceTotal).add(chargeTotal);
  const taxInclusive = taxExclusive.add(taxTotal);
  const prepaid = r2(num(m.prepaid) || ZERO);
  const rounding = r2(num(m.rounding) || ZERO);
  const payable = taxInclusive.sub(prepaid).add(rounding);
  return { lines, lineExtension, allowanceTotal, chargeTotal, breakdown, taxTotal, taxExclusive, taxInclusive, prepaid, rounding, payable, hasAllowances: docAC.some((a) => !a.charge), hasCharges: docAC.some((a) => a.charge) };
}

/**
 * Recalculate an existing parsed invoice (from parser.js) and list the
 * differences against the amounts stated in the document.
 */
export function checkTotals(inv) {
  const model = {
    lines: inv.lines.map((l) => ({ ...l })),
    allowanceCharges: inv.allowanceCharges,
    prepaid: inv.totals.prepaid, rounding: inv.totals.rounding, useStatedLineAmounts: true,
  };
  const c = calculate(model);
  const diffs = [];
  const cmp = (label, term, stated, calc) => {
    if (stated === '' || stated == null) return;
    const sd = D(stated);
    if (!sd.eq(calc)) diffs.push({ label, term, stated: sd.toString(), calculated: calc.toFixed(2), delta: sd.sub(calc).toString() });
  };
  c.lines.forEach((l, i) => cmp(`Line ${inv.lines[i].id} net amount (quantity × price ± allowances/charges)`, 'BT-131', inv.lines[i].lineExtension, l.calcNet));
  cmp('Sum of line net amounts', 'BT-106', inv.totals.lineExtension, c.lineExtension);
  cmp('Invoice total without VAT', 'BT-109', inv.totals.taxExclusive, c.taxExclusive);
  cmp('Invoice total VAT amount', 'BT-110', inv.taxTotal, c.taxTotal);
  cmp('Invoice total with VAT', 'BT-112', inv.totals.taxInclusive, c.taxInclusive);
  cmp('Amount due for payment', 'BT-115', inv.totals.payable, c.payable);
  return { calc: c, diffs };
}
