import { unzlibSync, zlibSync } from "fflate";
import type { ZlibOptions } from "fflate";

/**
 * Compress an OpenType/TrueType (.ttf / .otf) sfnt buffer into a valid WOFF 1.0 container
 * by zlib-compressing each sfnt table (keeping uncompressed if a table does not shrink).
 */
export function sfntToWoff(raw: Uint8Array, level = 9): { woff: Uint8Array; tables: number; compressedTables: number } {
  if (raw.length < 12) throw new Error("Invalid font file (header too short).");
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const flavor = dv.getUint32(0);
  if (flavor !== 0x00010000 && flavor !== 0x4f54544f && flavor !== 0x74727565) {
    throw new Error("Unsupported font header (expected TTF or OTF sfnt).");
  }
  const numTables = dv.getUint16(4);
  if (raw.length < 12 + numTables * 16) throw new Error("Invalid font file (truncated table directory).");

  const pad4 = (n: number) => (n + 3) & ~3;
  let totalSfntSize = pad4(12 + numTables * 16);
  const entries: {
    tag: number;
    checksum: number;
    origLength: number;
    stored: Uint8Array;
    compLength: number;
  }[] = [];

  let compressedTables = 0;
  for (let i = 0; i < numTables; i++) {
    const base = 12 + i * 16;
    const tag = dv.getUint32(base);
    const checksum = dv.getUint32(base + 4);
    const offset = dv.getUint32(base + 8);
    const origLength = dv.getUint32(base + 12);
    if (offset + origLength > raw.length) throw new Error("Invalid font file (table out of bounds).");

    totalSfntSize += pad4(origLength);
    const slice = raw.subarray(offset, offset + origLength);
    const zipped = zlibSync(slice, { level: level as ZlibOptions["level"] });
    const useComp = zipped.length < origLength;
    if (useComp) compressedTables++;
    entries.push({
      tag,
      checksum,
      origLength,
      stored: useComp ? zipped : slice,
      compLength: useComp ? zipped.length : origLength,
    });
  }

  const headerSize = 44;
  const dirSize = numTables * 20;
  let totalWoffSize = headerSize + dirSize;
  for (const e of entries) totalWoffSize += pad4(e.compLength);

  const out = new Uint8Array(totalWoffSize);
  const ov = new DataView(out.buffer);
  ov.setUint32(0, 0x774f4646); // "wOFF"
  ov.setUint32(4, flavor);
  ov.setUint32(8, totalWoffSize);
  ov.setUint16(12, numTables);
  ov.setUint16(14, 0);
  ov.setUint32(16, totalSfntSize);
  ov.setUint16(20, 1);
  ov.setUint16(22, 0);

  let dataCursor = headerSize + dirSize;
  entries.forEach((e, i) => {
    const dirBase = headerSize + i * 20;
    ov.setUint32(dirBase, e.tag);
    ov.setUint32(dirBase + 4, dataCursor);
    ov.setUint32(dirBase + 8, e.compLength);
    ov.setUint32(dirBase + 12, e.origLength);
    ov.setUint32(dirBase + 16, e.checksum);
    out.set(e.stored, dataCursor);
    dataCursor += pad4(e.compLength);
  });

  return { woff: out, tables: numTables, compressedTables };
}

/**
 * Unpack a WOFF 1.0 file back into a plain sfnt (TTF/OTF) buffer, so it can be re-encoded as WOFF2.
 * Tables are inflated where compLength < origLength and laid out on 4-byte boundaries.
 */
export function woffToSfnt(woff: Uint8Array): Uint8Array {
  if (woff.length < 44) throw new Error("Invalid WOFF file (header too short).");
  const dv = new DataView(woff.buffer, woff.byteOffset, woff.byteLength);
  if (dv.getUint32(0) !== 0x774f4646) throw new Error("Not a WOFF 1.0 file (missing wOFF signature).");
  const flavor = dv.getUint32(4);
  const numTables = dv.getUint16(12);
  if (woff.length < 44 + numTables * 20) throw new Error("Invalid WOFF file (truncated table directory).");
  const pad4 = (n: number) => (n + 3) & ~3;

  const tables = Array.from({ length: numTables }, (_, i) => {
    const b = 44 + i * 20;
    const tag = dv.getUint32(b), offset = dv.getUint32(b + 4), compLength = dv.getUint32(b + 8);
    const origLength = dv.getUint32(b + 12), checksum = dv.getUint32(b + 16);
    if (offset + compLength > woff.length) throw new Error("Invalid WOFF file (table out of bounds).");
    const stored = woff.subarray(offset, offset + compLength);
    const data = compLength < origLength ? unzlibSync(stored) : stored;
    if (data.length !== origLength) throw new Error("Invalid WOFF file (table length mismatch).");
    return { tag, checksum, data };
  }).sort((a, b) => a.tag - b.tag); // sfnt directories are sorted by tag

  let size = 12 + numTables * 16;
  for (const t of tables) size = pad4(size) + t.data.length;
  const out = new Uint8Array(pad4(size));
  const ov = new DataView(out.buffer);
  let es = 0; while ((1 << (es + 1)) <= numTables) es++;
  const searchRange = (1 << es) * 16;
  ov.setUint32(0, flavor);
  ov.setUint16(4, numTables);
  ov.setUint16(6, searchRange);
  ov.setUint16(8, es);
  ov.setUint16(10, numTables * 16 - searchRange);

  let cursor = pad4(12 + numTables * 16);
  tables.forEach((t, i) => {
    const b = 12 + i * 16;
    ov.setUint32(b, t.tag);
    ov.setUint32(b + 4, t.checksum);
    ov.setUint32(b + 8, cursor);
    ov.setUint32(b + 12, t.data.length);
    out.set(t.data, cursor);
    cursor = pad4(cursor + t.data.length);
  });
  return out;
}
