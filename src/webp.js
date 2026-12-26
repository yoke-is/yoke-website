/** A WebP picture's size, from its VP8, VP8L or extended VP8X chunk header. */
export function webpDimensions(bytes, name) {
  const at = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ascii = (from) => String.fromCharCode(...bytes.subarray(from, from + 4));
  const u24 = (from) => at.getUint16(from, true) | (at.getUint8(from + 2) << 16);
  if (bytes.length < 12 || ascii(0) !== "RIFF" || ascii(8) !== "WEBP") throw new Error(`${name}: expected WebP image`);
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const kind = ascii(offset);
    const length = at.getUint32(offset + 4, true);
    const start = offset + 8;
    if (start + length > bytes.length) break;
    if (kind === "VP8 " && length >= 10) return { width: at.getUint16(start + 6, true) & 0x3fff, height: at.getUint16(start + 8, true) & 0x3fff };
    if (kind === "VP8L" && length >= 5) {
      const bits = at.getUint32(start + 1, true);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    if (kind === "VP8X" && length >= 10) return { width: u24(start + 4) + 1, height: u24(start + 7) + 1 };
    offset = start + length + (length % 2);
  }
  throw new Error(`${name}: missing WebP dimensions`);
}
