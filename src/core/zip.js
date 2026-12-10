// Minimal ZIP reader (no dependencies): lists the entries of a ZIP archive and
// extracts "stored" and "deflate" entries using the platform's built-in
// DecompressionStream('deflate-raw') (all current browsers, Node 18+).
// Encrypted entries, ZIP64 and multi-disk archives are not supported.

const SIG_EOCD = 0x06054b50, SIG_CEN = 0x02014b50, SIG_LOC = 0x04034b50;

export function isZip(bytes) {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

/** @returns {{name: string, size: number, method: number, encrypted: boolean, read: () => Promise<Uint8Array>}[]} */
export function listZip(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
    if (dv.getUint32(i, true) === SIG_EOCD) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Not a ZIP archive (end of central directory not found)');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  if (p === 0xffffffff) throw new Error('ZIP64 archives are not supported');
  const entries = [];
  const utf8 = new TextDecoder('utf-8'), cp = new TextDecoder('latin1');
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== SIG_CEN) throw new Error('Corrupt ZIP central directory');
    const flags = dv.getUint16(p + 8, true), method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = ((flags & 0x800) ? utf8 : cp).decode(bytes.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    if (name.endsWith('/')) continue;
    entries.push({
      name, size: usize, method, encrypted: !!(flags & 1),
      read: async () => {
        if (dv.getUint32(local, true) !== SIG_LOC) throw new Error(`Corrupt local header for ${name}`);
        const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
        const data = bytes.subarray(start, start + csize);
        if (flags & 1) throw new Error(`${name} is encrypted`);
        if (method === 0) return data;
        if (method !== 8) throw new Error(`${name}: compression method ${method} is not supported`);
        const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return new Uint8Array(await new Response(stream).arrayBuffer());
      },
    });
  }
  return entries;
}
