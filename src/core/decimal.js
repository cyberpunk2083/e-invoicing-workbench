// Arbitrary-precision decimal arithmetic based on BigInt.
// Used for xs:decimal / xs:integer semantics in the XPath 2.0 engine and for
// invoice amount calculations, so that 0.1 + 0.2 === 0.3 exactly.

const DIV_SCALE = 24;

export class Dec {
  /** @param {bigint} unscaled @param {number} scale  value = unscaled / 10^scale */
  constructor(unscaled, scale = 0, isInteger = false) {
    this.u = unscaled;
    this.s = scale;
    this.isInteger = isInteger;
    this._normalize();
  }

  _normalize() {
    while (this.s > 0 && this.u % 10n === 0n) {
      this.u /= 10n;
      this.s -= 1;
    }
    if (this.u === 0n) this.s = 0;
  }

  static parse(str, isInteger = false) {
    const m = /^\s*([+-]?)(\d*)(?:\.(\d*))?\s*$/.exec(String(str));
    if (!m || (m[2] === '' && (m[3] === undefined || m[3] === ''))) return null;
    if (isInteger && m[3] !== undefined) return null;
    const frac = m[3] || '';
    let u = BigInt((m[2] || '0') + frac);
    if (m[1] === '-') u = -u;
    return new Dec(u, frac.length, isInteger);
  }

  static fromNumber(n, isInteger = false) {
    if (!Number.isFinite(n)) return null;
    if (Number.isInteger(n) && Math.abs(n) < 2 ** 53) return new Dec(BigInt(n), 0, isInteger);
    // Use the shortest round-trip representation.
    let s = String(n);
    if (/e/i.test(s)) s = n.toFixed(20);
    return Dec.parse(s, isInteger);
  }

  static int(n) { return new Dec(BigInt(n), 0, true); }

  static _align(a, b) {
    const s = Math.max(a.s, b.s);
    return [a.u * 10n ** BigInt(s - a.s), b.u * 10n ** BigInt(s - b.s), s];
  }

  add(o) { const [x, y, s] = Dec._align(this, o); return new Dec(x + y, s, this.isInteger && o.isInteger); }
  sub(o) { const [x, y, s] = Dec._align(this, o); return new Dec(x - y, s, this.isInteger && o.isInteger); }
  mul(o) { return new Dec(this.u * o.u, this.s + o.s, this.isInteger && o.isInteger); }
  neg() { return new Dec(-this.u, this.s, this.isInteger); }
  abs() { return new Dec(this.u < 0n ? -this.u : this.u, this.s, this.isInteger); }
  isZero() { return this.u === 0n; }
  sign() { return this.u > 0n ? 1 : this.u < 0n ? -1 : 0; }

  div(o) {
    if (o.u === 0n) throw new Error('FOAR0001: Division by zero');
    const [x, y] = Dec._align(this, o);
    const scaled = x * 10n ** BigInt(DIV_SCALE);
    return new Dec(scaled / y, DIV_SCALE, false);
  }

  /** Integer division truncating toward zero (XPath idiv). */
  idiv(o) {
    if (o.u === 0n) throw new Error('FOAR0001: Division by zero');
    const [x, y] = Dec._align(this, o);
    return new Dec(x / y, 0, true);
  }

  /** XPath mod: sign follows the dividend. */
  mod(o) {
    if (o.u === 0n) throw new Error('FOAR0001: Division by zero');
    const [x, y, s] = Dec._align(this, o);
    return new Dec(x % y, s, this.isInteger && o.isInteger);
  }

  cmp(o) { const [x, y] = Dec._align(this, o); return x < y ? -1 : x > y ? 1 : 0; }
  eq(o) { return this.cmp(o) === 0; }

  floor() {
    if (this.s === 0) return new Dec(this.u, 0, this.isInteger);
    const d = 10n ** BigInt(this.s);
    let q = this.u / d;
    if (this.u < 0n && this.u % d !== 0n) q -= 1n;
    return new Dec(q, 0, this.isInteger);
  }

  ceiling() { return this.neg().floor().neg(); }

  /** fn:round – half rounds toward positive infinity. precision = digits after the point. */
  round(precision = 0) {
    if (this.s <= precision) return new Dec(this.u, this.s, this.isInteger);
    const shift = 10n ** BigInt(this.s - precision);
    const half = shift / 2n;
    let q = (this.u + half) / shift;
    // BigInt division truncates toward zero; correct for negatives.
    const r = (this.u + half) % shift;
    if (r < 0n) q -= 1n;
    return new Dec(q, precision, this.isInteger);
  }

  /** Commercial rounding (half away from zero), used for invoice amounts. */
  roundHalfUp(precision = 2) {
    if (this.s <= precision) return new Dec(this.u, this.s, this.isInteger);
    const a = this.abs().round(precision);
    return this.u < 0n ? a.neg() : a;
  }

  roundHalfEven(precision = 0) {
    if (this.s <= precision) return new Dec(this.u, this.s, this.isInteger);
    const shift = 10n ** BigInt(this.s - precision);
    const abs = this.u < 0n ? -this.u : this.u;
    let q = abs / shift;
    const r = abs % shift;
    const twice = r * 2n;
    if (twice > shift || (twice === shift && q % 2n === 1n)) q += 1n;
    return new Dec(this.u < 0n ? -q : q, precision, this.isInteger);
  }

  toNumber() { return Number(this.toString()); }

  toString() {
    let digits = (this.u < 0n ? -this.u : this.u).toString();
    const neg = this.u < 0n ? '-' : '';
    if (this.s === 0) return neg + digits;
    while (digits.length <= this.s) digits = '0' + digits;
    return neg + digits.slice(0, digits.length - this.s) + '.' + digits.slice(digits.length - this.s);
  }

  /** Fixed number of decimals (pads with zeros), e.g. for amounts in generated XML. */
  toFixed(n = 2) {
    const r = this.roundHalfUp(n);
    let str = r.toString();
    if (n === 0) return str;
    let [i, f = ''] = str.split('.');
    return i + '.' + f.padEnd(n, '0');
  }
}

export const D = (v) => (v instanceof Dec ? v : typeof v === 'number' ? Dec.fromNumber(v) : Dec.parse(v ?? '0') ?? Dec.int(0));
