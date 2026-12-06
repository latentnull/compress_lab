// Compression algorithms written from scratch (no libraries) for the demo, plus fflate Deflate/GZIP.
import { deflateSync, gunzipSync, inflateSync } from "fflate";
import type { DeflateOptions } from "fflate";

export type AlgoName = "RLE" | "Huffman" | "LZSS" | "LZW" | "BWT+MTF" | "Deflate" | "Brotli" | "Zstandard";

/** A codec that can join the benchmark. Brotli and Zstandard are WebAssembly codecs supplied by the worker. */
export interface Codec { algo: AlgoName; ext: string; enc: (s: Uint8Array) => Uint8Array; dec: (d: Uint8Array) => Uint8Array }

export interface HNode {
  id: number;
  freq: number;
  byte?: number; // set on leaves only
  left?: HNode;
  right?: HNode;
}

export interface HuffmanStep {
  step: number;
  leftLabel: string;
  rightLabel: string;
  mergedFreq: number;
  mergedId: number;
  leftId: number;
  rightId: number;
  text: string;
  /** Byte values in the left and right subtrees for interactive highlighting */
  leftBytes: number[];
  rightBytes: number[];
}

export type LzssToken =
  | { type: "lit"; pos: number; byte: number }
  | { type: "match"; pos: number; offset: number; length: number };

export interface DeflateLevelPoint {
  level: number;
  size: number;
  ratio: number;
  saved: number;
  ms: number;
}

/** Min Heap / priority queue: always gives the lowest-frequency node. */
class MinHeap {
  private a: HNode[] = [];
  get size() { return this.a.length; }
  private less(x: HNode, y: HNode) { return x.freq < y.freq || (x.freq === y.freq && x.id < y.id); }
  push(n: HNode) {
    const a = this.a; a.push(n);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(a[i], a[p])) break;
      [a[i], a[p]] = [a[p], a[i]]; i = p;
    }
  }
  pop(): HNode {
    const a = this.a, top = a[0], last = a.pop()!;
    if (a.length) {
      a[0] = last; let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < a.length && this.less(a[l], a[m])) m = l;
        if (r < a.length && this.less(a[r], a[m])) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]]; i = m;
      }
    }
    return top;
  }
}

export function symLabel(b: number): string {
  if (b === 32) return "space";
  if (b === 10) return "\\n";
  if (b === 13) return "\\r";
  if (b === 9) return "\\t";
  if (b > 32 && b < 127) return String.fromCharCode(b);
  return "0x" + b.toString(16).toUpperCase().padStart(2, "0");
}

/** Hash Map / frequency table: byte -> count */
export function countFreq(src: Uint8Array): Uint32Array {
  const f = new Uint32Array(256);
  for (let i = 0; i < src.length; i++) f[src[i]]++;
  return f;
}

function collectBytes(n: HNode, out: number[] = []): number[] {
  if (n.byte !== undefined) { out.push(n.byte); return out; }
  if (n.left) collectBytes(n.left, out);
  if (n.right) collectBytes(n.right, out);
  return out;
}

/** Greedy Huffman tree build. `steps` / `richSteps` optionally record each merge for the visualiser. */
export function buildTree(freq: Uint32Array, steps?: string[], richSteps?: HuffmanStep[]): HNode | null {
  const heap = new MinHeap(); let id = 0;
  for (let b = 0; b < 256; b++) if (freq[b]) heap.push({ id: id++, freq: freq[b], byte: b });
  if (heap.size === 0) return null;
  const lab = (n: HNode) => (n.byte !== undefined ? `${symLabel(n.byte)}(${n.freq})` : `[${n.freq}]`);
  let stepIdx = 0;
  while (heap.size > 1) {
    const a = heap.pop(), b = heap.pop();
    const n: HNode = { id: id++, freq: a.freq + b.freq, left: a, right: b };
    const text = `${lab(a)} + ${lab(b)} → ${n.freq}`;
    steps?.push(text);
    richSteps?.push({
      step: stepIdx++,
      leftLabel: lab(a),
      rightLabel: lab(b),
      mergedFreq: n.freq,
      mergedId: n.id,
      leftId: a.id,
      rightId: b.id,
      text,
      leftBytes: collectBytes(a),
      rightBytes: collectBytes(b),
    });
    heap.push(n);
  }
  return heap.pop();
}

/** Binary tree traversal -> dictionary byte -> code string ("0"/"1") */
export function buildCodes(root: HNode | null): string[] {
  const codes: string[] = new Array(256).fill("");
  const walk = (n: HNode, p: string) => {
    if (n.byte !== undefined) { codes[n.byte] = p || "0"; return; }
    walk(n.left!, p + "0"); walk(n.right!, p + "1");
  };
  if (root) walk(root, "");
  return codes;
}

/* ---------- RLE: (count, byte) pairs ---------- */
export function rleEncode(src: Uint8Array): Uint8Array {
  const out = new Uint8Array(src.length * 2);
  let o = 0, i = 0;
  while (i < src.length) {
    const b = src[i]; let n = 1;
    while (i + n < src.length && src[i + n] === b && n < 255) n++;
    out[o++] = n; out[o++] = b; i += n;
  }
  return out.slice(0, o);
}

export function rleDecode(src: Uint8Array): Uint8Array {
  if (src.length % 2 !== 0) throw new Error("Invalid RLE stream (odd byte count).");
  let total = 0;
  for (let i = 0; i < src.length; i += 2) total += src[i];
  const out = new Uint8Array(total); let o = 0;
  for (let i = 0; i < src.length; i += 2) { out.fill(src[i + 1], o, o + src[i]); o += src[i]; }
  return out;
}

/* ---------- Huffman: header (length + frequency table) + bit stream ---------- */
export function huffmanEncode(src: Uint8Array): Uint8Array {
  const freq = countFreq(src);
  const codes = buildCodes(buildTree(freq));
  const syms: number[] = []; let bits = 0;
  for (let b = 0; b < 256; b++) if (freq[b]) { syms.push(b); bits += freq[b] * codes[b].length; }
  const head = 6 + syms.length * 5;
  const out = new Uint8Array(head + Math.ceil(bits / 8));
  const dv = new DataView(out.buffer);
  dv.setUint32(0, src.length); dv.setUint16(4, syms.length);
  syms.forEach((b, k) => { out[6 + k * 5] = b; dv.setUint32(7 + k * 5, freq[b]); });
  let o = head, acc = 0, nb = 0;
  for (let i = 0; i < src.length; i++) {
    const c = codes[src[i]];
    for (let k = 0; k < c.length; k++) {
      acc = (acc << 1) | (c.charCodeAt(k) - 48);
      if (++nb === 8) { out[o++] = acc; acc = 0; nb = 0; }
    }
  }
  if (nb > 0) out[o++] = acc << (8 - nb);
  return out;
}

export function huffmanDecode(src: Uint8Array): Uint8Array {
  if (src.length < 6) throw new Error("Invalid Huffman stream (header too short).");
  const dv = new DataView(src.buffer, src.byteOffset, src.byteLength);
  const len = dv.getUint32(0), n = dv.getUint16(4);
  if (src.length < 6 + n * 5) throw new Error("Invalid Huffman stream (truncated table).");
  const out = new Uint8Array(len);
  if (n === 0 || len === 0) return out;
  const freq = new Uint32Array(256);
  for (let k = 0; k < n; k++) freq[src[6 + k * 5]] = dv.getUint32(7 + k * 5);
  const root = buildTree(freq);
  if (!root) throw new Error("Invalid Huffman stream (empty tree).");
  if (root.byte !== undefined) { out.fill(root.byte); return out; }
  let node = root, p = 0;
  for (let i = 6 + n * 5; i < src.length && p < len; i++) {
    for (let bit = 7; bit >= 0; bit--) {
      node = ((src[i] >> bit) & 1 ? node.right : node.left)!;
      if (node.byte !== undefined) { out[p++] = node.byte; node = root; if (p === len) break; }
    }
  }
  if (p !== len) throw new Error("Invalid Huffman stream (unexpected EOF).");
  return out;
}

/* ---------- LZSS (LZ77 family): sliding window, 12-bit offset, length 3..18 ---------- */
const LZSS_TABLE = 1 << 15;
const LZSS_HASH_MASK = 0x7fff;
const LZSS_MAX_OFFSET = 4096;
const LZSS_MIN_MATCH = 3;
const LZSS_MAX_MATCH = 18;

function lzssHash(src: Uint8Array, i: number): number {
  return ((src[i] << 10) ^ (src[i + 1] << 5) ^ src[i + 2]) & LZSS_HASH_MASK;
}

/** Best back-reference at position i, or null when none qualifies. */
function lzssFindMatch(src: Uint8Array, head: Int32Array, i: number): { off: number; len: number } | null {
  if (i + 2 >= src.length) return null;
  const c = head[lzssHash(src, i)];
  if (c < 0 || i - c >= LZSS_MAX_OFFSET) return null;
  let len = 0;
  while (len < LZSS_MAX_MATCH && i + len < src.length && src[c + len] === src[i + len]) len++;
  if (len < LZSS_MIN_MATCH) return null;
  return { off: i - c, len };
}

export function lzssEncode(src: Uint8Array): Uint8Array {
  const n = src.length;
  const out = new Uint8Array(4 + n + Math.ceil(n / 8) + 8);
  new DataView(out.buffer).setUint32(0, n);
  const head = new Int32Array(LZSS_TABLE).fill(-1);
  let o = 4, i = 0, cnt = 0, flagPos = 0;
  while (i < n) {
    if (cnt === 0) { flagPos = o++; out[flagPos] = 0; }
    const match = lzssFindMatch(src, head, i);
    let step = 1;
    if (match) {
      const { off, len } = match;
      out[flagPos] |= 1 << cnt;
      out[o++] = (off >> 4) & 0xff; out[o++] = ((off & 15) << 4) | (len - 3);
      step = len;
    } else out[o++] = src[i];
    for (let k = 0; k < step; k++) if (i + k + 2 < n) head[lzssHash(src, i + k)] = i + k;
    i += step;
    cnt = (cnt + 1) & 7;
  }
  return out.slice(0, o);
}

export function lzssDecode(src: Uint8Array): Uint8Array {
  if (src.length < 4) throw new Error("Invalid LZSS stream (header too short).");
  const n = new DataView(src.buffer, src.byteOffset, src.byteLength).getUint32(0);
  const out = new Uint8Array(n);
  let i = 4, p = 0;
  while (p < n && i < src.length) {
    const flags = src[i++];
    for (let bit = 0; bit < 8 && p < n && i < src.length; bit++) {
      if (flags & (1 << bit)) {
        if (i + 1 >= src.length) throw new Error("Invalid LZSS stream (truncated match).");
        const off = (src[i] << 4) | (src[i + 1] >> 4), len = (src[i + 1] & 15) + 3; i += 2;
        if (off === 0 || off > p) throw new Error("Invalid LZSS stream (bad back-reference offset).");
        for (let k = 0; k < len && p < n; k++, p++) out[p] = out[p - off];
      } else out[p++] = src[i++];
    }
  }
  if (p !== n) throw new Error("Invalid LZSS stream (unexpected EOF).");
  return out;
}

/** Extract LZSS tokens from `src` (capped to `maxBytes` for UI visualisation). */
export function lzssInspect(src: Uint8Array, maxBytes = 1200): LzssToken[] {
  const n = Math.min(src.length, maxBytes);
  const head = new Int32Array(LZSS_TABLE).fill(-1);
  const tokens: LzssToken[] = [];
  let i = 0;
  while (i < n) {
    const match = lzssFindMatch(src, head, i);
    let step = 1;
    if (match) {
      tokens.push({ type: "match", pos: i, offset: match.off, length: match.len });
      step = match.len;
    } else {
      tokens.push({ type: "lit", pos: i, byte: src[i] });
    }
    for (let k = 0; k < step; k++) if (i + k + 2 < n) head[lzssHash(src, i + k)] = i + k;
    i += step;
  }
  return tokens;
}

/* ---------- LZW: adaptive dictionary, variable 9..12-bit codes with CLEAR (256) ---------- */
export function lzwEncode(src: Uint8Array): Uint8Array {
  const n = src.length;
  if (n === 0) return new Uint8Array(4);
  const CLEAR = 256;
  const MAX_DICT = 4096;
  const HASH_SIZE = 16384; // power of 2, load factor <= 0.25
  const hKey = new Int32Array(HASH_SIZE).fill(-1);
  const hVal = new Int16Array(HASH_SIZE);

  const out = new Uint8Array(4 + Math.ceil((n * 12) / 8) + 64);
  new DataView(out.buffer).setUint32(0, n);
  let o = 4, acc = 0, nb = 0;
  const writeBits = (code: number, width: number) => {
    acc = (acc << width) | code;
    nb += width;
    while (nb >= 8) {
      nb -= 8;
      out[o++] = (acc >> nb) & 0xff;
      acc &= (1 << nb) - 1;
    }
  };

  let nextCode = 257, bits = 9;
  let w = src[0];
  for (let i = 1; i < n; i++) {
    const k = src[i];
    const key = (w << 8) | k;
    let slot = (Math.imul(key, 2654435761) >>> 18) & (HASH_SIZE - 1);
    let found = -1;
    while (hKey[slot] !== -1) {
      if (hKey[slot] === key) { found = hVal[slot]; break; }
      slot = (slot + 1) & (HASH_SIZE - 1);
    }
    if (found !== -1) {
      w = found;
    } else {
      writeBits(w, bits);
      if (nextCode < MAX_DICT) {
        hKey[slot] = key;
        hVal[slot] = nextCode++;
        if (nextCode > (1 << bits) && bits < 12) bits++;
      } else {
        writeBits(CLEAR, bits);
        hKey.fill(-1);
        nextCode = 257;
        bits = 9;
      }
      w = k;
    }
  }
  writeBits(w, bits);
  if (nb > 0) out[o++] = (acc << (8 - nb)) & 0xff;
  return out.slice(0, o);
}

export function lzwDecode(src: Uint8Array): Uint8Array {
  if (src.length < 4) throw new Error("Invalid LZW stream (header too short).");
  const n = new DataView(src.buffer, src.byteOffset, src.byteLength).getUint32(0);
  if (n === 0) return new Uint8Array(0);
  const out = new Uint8Array(n);
  const CLEAR = 256;
  const MAX_DICT = 4096;
  const prefix = new Int16Array(MAX_DICT).fill(-1);
  const suffix = new Uint8Array(MAX_DICT);
  const firstByte = new Uint8Array(MAX_DICT);
  const lenTable = new Uint16Array(MAX_DICT);
  for (let b = 0; b < 256; b++) { suffix[b] = b; firstByte[b] = b; lenTable[b] = 1; }

  let i = 4, acc = 0, nb = 0;
  const readBits = (width: number): number => {
    while (nb < width && i < src.length) {
      acc = (acc << 8) | src[i++];
      nb += 8;
    }
    if (nb < width) return -1;
    nb -= width;
    const val = (acc >> nb) & ((1 << width) - 1);
    acc &= (1 << nb) - 1;
    return val;
  };

  const emit = (code: number, pos: number): number => {
    const l = lenTable[code];
    let cur = code;
    for (let k = l - 1; k >= 0; k--) {
      if (pos + k < n) out[pos + k] = suffix[cur];
      cur = prefix[cur];
    }
    return pos + l;
  };

  let nextCode = 257, bits = 9, prev = -1, p = 0;
  while (p < n) {
    const code = readBits(bits);
    if (code < 0) throw new Error("Invalid LZW stream (unexpected EOF).");
    if (code === CLEAR) {
      nextCode = 257;
      bits = 9;
      prev = -1;
      continue;
    }
    if (prev === -1) {
      if (code >= 256) throw new Error("Invalid LZW stream (bad initial code).");
      p = emit(code, p);
      prev = code;
      continue;
    }
    if (code < nextCode) {
      p = emit(code, p);
      if (nextCode < MAX_DICT) {
        prefix[nextCode] = prev;
        suffix[nextCode] = firstByte[code];
        firstByte[nextCode] = firstByte[prev];
        lenTable[nextCode] = lenTable[prev] + 1;
        nextCode++;
        if (nextCode === (1 << bits) && bits < 12) bits++;
      }
      prev = code;
    } else if (code === nextCode) {
      if (nextCode >= MAX_DICT) throw new Error("Invalid LZW stream (dictionary overflow).");
      prefix[nextCode] = prev;
      suffix[nextCode] = firstByte[prev];
      firstByte[nextCode] = firstByte[prev];
      lenTable[nextCode] = lenTable[prev] + 1;
      nextCode++;
      p = emit(code, p);
      if (nextCode === (1 << bits) && bits < 12) bits++;
      prev = code;
    } else {
      throw new Error("Invalid LZW stream (unknown code).");
    }
  }
  return out;
}

/* ---------- BWT + MTF + RLE + Huffman (bzip2-style block transform) ---------- */
const BWT_BLOCK = 32768;

function bwtForwardBlock(block: Uint8Array): { transformed: Uint8Array; primary: number } {
  const m = block.length;
  if (m <= 1) return { transformed: block.slice(), primary: 0 };
  const sa = new Int32Array(m);
  let rk = new Int32Array(m);
  let tmp = new Int32Array(m);
  const sa2 = new Int32Array(m);
  const cnt = new Int32Array(Math.max(256, m));

  for (let i = 0; i < m; i++) {
    rk[i] = block[i];
    cnt[rk[i]]++;
  }
  for (let i = 1; i < 256; i++) cnt[i] += cnt[i - 1];
  for (let i = m - 1; i >= 0; i--) sa[--cnt[rk[i]]] = i;

  // Cyclic prefix-doubling suffix array in O(m log m)
  let alphabet = 256;
  for (let k = 1; k < m; k <<= 1) {
    for (let i = 0; i < m; i++) {
      let s = sa[i] - k;
      if (s < 0) s += m;
      sa2[i] = s;
    }
    cnt.fill(0, 0, alphabet);
    for (let i = 0; i < m; i++) cnt[rk[sa2[i]]]++;
    for (let i = 1; i < alphabet; i++) cnt[i] += cnt[i - 1];
    for (let i = m - 1; i >= 0; i--) sa[--cnt[rk[sa2[i]]]] = sa2[i];

    tmp[sa[0]] = 0;
    let classes = 1;
    for (let i = 1; i < m; i++) {
      const cur = sa[i], prev = sa[i - 1];
      const cur2 = cur + k >= m ? cur + k - m : cur + k;
      const prev2 = prev + k >= m ? prev + k - m : prev + k;
      if (rk[cur] !== rk[prev] || rk[cur2] !== rk[prev2]) classes++;
      tmp[cur] = classes - 1;
    }
    [rk, tmp] = [tmp, rk];
    alphabet = classes;
    if (classes === m) break;
  }

  const transformed = new Uint8Array(m);
  let primary = 0;
  for (let i = 0; i < m; i++) {
    const idx = sa[i];
    if (idx === 0) primary = i;
    transformed[i] = block[idx === 0 ? m - 1 : idx - 1];
  }
  return { transformed, primary };
}

function bwtInverseBlock(transformed: Uint8Array, primary: number): Uint8Array {
  const m = transformed.length;
  if (m === 0) return new Uint8Array(0);
  if (primary >= m) throw new Error("Invalid BWT block (bad primary index).");
  const count = new Uint32Array(256);
  const rank = new Uint32Array(m);
  for (let i = 0; i < m; i++) {
    const b = transformed[i];
    rank[i] = count[b];
    count[b]++;
  }
  const start = new Uint32Array(256);
  let sum = 0;
  for (let b = 0; b < 256; b++) { start[b] = sum; sum += count[b]; }

  const out = new Uint8Array(m);
  let row = primary;
  for (let i = m - 1; i >= 0; i--) {
    const b = transformed[row];
    out[i] = b;
    row = start[b] + rank[row];
  }
  return out;
}

function mtfEncode(src: Uint8Array): Uint8Array {
  const list = new Uint8Array(256);
  for (let i = 0; i < 256; i++) list[i] = i;
  const out = new Uint8Array(src.length);
  for (let i = 0; i < src.length; i++) {
    const b = src[i];
    let pos = 0;
    while (list[pos] !== b) pos++;
    out[i] = pos;
    for (let k = pos; k > 0; k--) list[k] = list[k - 1];
    list[0] = b;
  }
  return out;
}

function mtfDecode(src: Uint8Array): Uint8Array {
  const list = new Uint8Array(256);
  for (let i = 0; i < 256; i++) list[i] = i;
  const out = new Uint8Array(src.length);
  for (let i = 0; i < src.length; i++) {
    const pos = src[i];
    const b = list[pos];
    out[i] = b;
    for (let k = pos; k > 0; k--) list[k] = list[k - 1];
    list[0] = b;
  }
  return out;
}

export function bwtEncode(src: Uint8Array): Uint8Array {
  const n = src.length;
  const blockCount = n === 0 ? 0 : Math.ceil(n / BWT_BLOCK);
  const primaries = new Uint32Array(blockCount);
  const mtfAll = new Uint8Array(n);
  let off = 0;
  for (let b = 0; b < blockCount; b++) {
    const end = Math.min(n, off + BWT_BLOCK);
    const { transformed, primary } = bwtForwardBlock(src.subarray(off, end));
    primaries[b] = primary;
    mtfAll.set(mtfEncode(transformed), off);
    off = end;
  }
  const payload = huffmanEncode(rleEncode(mtfAll));
  const head = 8 + blockCount * 4;
  const out = new Uint8Array(head + payload.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, n);
  dv.setUint32(4, blockCount);
  for (let b = 0; b < blockCount; b++) dv.setUint32(8 + b * 4, primaries[b]);
  out.set(payload, head);
  return out;
}

export function bwtDecode(src: Uint8Array): Uint8Array {
  if (src.length < 8) throw new Error("Invalid BWT stream (header too short).");
  const dv = new DataView(src.buffer, src.byteOffset, src.byteLength);
  const n = dv.getUint32(0);
  const blockCount = dv.getUint32(4);
  const head = 8 + blockCount * 4;
  if (src.length < head) throw new Error("Invalid BWT stream (truncated block table).");
  if (n === 0) return new Uint8Array(0);
  const primaries = new Uint32Array(blockCount);
  for (let b = 0; b < blockCount; b++) primaries[b] = dv.getUint32(8 + b * 4);
  const mtfAll = rleDecode(huffmanDecode(src.subarray(head)));
  if (mtfAll.length !== n) throw new Error("Invalid BWT stream (length mismatch).");
  const out = new Uint8Array(n);
  let off = 0;
  for (let b = 0; b < blockCount; b++) {
    const end = Math.min(n, off + BWT_BLOCK);
    const transformed = mtfDecode(mtfAll.subarray(off, end));
    out.set(bwtInverseBlock(transformed, primaries[b]), off);
    off = end;
  }
  return out;
}

export interface BwtStagePreview {
  sampleLength: number;
  rotations: { row: string; lastChar: string; isPrimary: boolean }[];
  lastColumn: string;
  primary: number;
  mtf: number[];
  rlePairs: { count: number; value: number }[];
  fullSliceZeroPct: number;
}

/** Stage-by-stage BWT -> MTF -> RLE preview for the interactive visualizer. */
export function bwtInspect(src: Uint8Array, maxBytes = 20): BwtStagePreview {
  const sample = src.subarray(0, Math.min(src.length, maxBytes));
  const m = sample.length;
  const charOf = (b: number) => (b >= 32 && b < 127 ? String.fromCharCode(b) : "·");

  let rotations: { row: string; lastChar: string; isPrimary: boolean }[] = [];
  let primary = 0;
  let lastColumn = "";
  let mtf: number[] = [];
  let rlePairs: { count: number; value: number }[] = [];

  if (m > 0) {
    const indices = Array.from({ length: m }, (_, i) => i);
    indices.sort((a, b) => {
      for (let k = 0; k < m; k++) {
        const va = sample[(a + k) % m];
        const vb = sample[(b + k) % m];
        if (va !== vb) return va - vb;
      }
      return 0;
    });
    const lastBytes = new Uint8Array(m);
    rotations = indices.map((idx, rowIdx) => {
      if (idx === 0) primary = rowIdx;
      let row = "";
      for (let k = 0; k < m; k++) row += charOf(sample[(idx + k) % m]);
      const lastB = sample[(idx + m - 1) % m];
      lastBytes[rowIdx] = lastB;
      return { row, lastChar: charOf(lastB), isPrimary: idx === 0 };
    });
    lastColumn = Array.from(lastBytes, charOf).join("");
    const mtfBytes = mtfEncode(lastBytes);
    mtf = Array.from(mtfBytes);
    const rle = rleEncode(mtfBytes);
    for (let i = 0; i < rle.length; i += 2) {
      rlePairs.push({ count: rle[i], value: rle[i + 1] });
    }
  }

  // Also measure zero concentration across up to 4 KB
  const big = src.subarray(0, Math.min(src.length, 4096));
  let zeroPct = 0;
  if (big.length > 0) {
    const { transformed } = bwtForwardBlock(big);
    const bigMtf = mtfEncode(transformed);
    let zeros = 0;
    for (let i = 0; i < bigMtf.length; i++) if (bigMtf[i] === 0) zeros++;
    zeroPct = (zeros / bigMtf.length) * 100;
  }

  return {
    sampleLength: m,
    rotations,
    lastColumn,
    primary,
    mtf,
    rlePairs,
    fullSliceZeroPct: zeroPct,
  };
}

/* ---------- Deflate sweep (levels 1..9) ---------- */
export function deflateSweep(src: Uint8Array): DeflateLevelPoint[] {
  const pts: DeflateLevelPoint[] = [];
  for (let level = 1; level <= 9; level++) {
    const t = performance.now();
    const out = deflateSync(src, { level: level as DeflateOptions["level"] });
    const ms = performance.now() - t;
    pts.push({
      level,
      size: out.length,
      ratio: out.length ? src.length / out.length : 1,
      saved: src.length ? (1 - out.length / src.length) * 100 : 0,
      ms,
    });
  }
  return pts;
}

/* ---------- Benchmark all algorithms ---------- */
export interface AlgoResult {
  algo: AlgoName; ext: string; data: Uint8Array;
  ratio: number; saved: number; encMs: number; decMs: number; lossless: boolean;
}

const ALGOS: Codec[] = [
  { algo: "RLE" as AlgoName, ext: "rle", enc: rleEncode, dec: rleDecode },
  { algo: "Huffman" as AlgoName, ext: "huf", enc: huffmanEncode, dec: huffmanDecode },
  { algo: "LZSS" as AlgoName, ext: "lzss", enc: lzssEncode, dec: lzssDecode },
  { algo: "LZW" as AlgoName, ext: "lzw", enc: lzwEncode, dec: lzwDecode },
  { algo: "BWT+MTF" as AlgoName, ext: "bwt", enc: bwtEncode, dec: bwtDecode },
  // Industry standard (LZ77 + Huffman) from the fflate library, for comparison with our own code
  { algo: "Deflate" as AlgoName, ext: "deflate", enc: (s: Uint8Array) => deflateSync(s, { level: 9 }), dec: (d: Uint8Array) => inflateSync(d) },
];

function same(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export function runAll(
  src: Uint8Array,
  onProgress?: (algo: AlgoName, index: number, total: number) => void,
  extra: Codec[] = [],
): AlgoResult[] {
  const all = [...ALGOS, ...extra];
  return all.map(({ algo, ext, enc, dec }, index) => {
    onProgress?.(algo, index, all.length);
    let t = performance.now();
    const data = enc(src);
    const encMs = performance.now() - t;
    t = performance.now();
    const back = dec(data);
    const decMs = performance.now() - t;
    return {
      algo, ext, data, encMs, decMs,
      ratio: data.length ? src.length / data.length : 1,
      saved: src.length ? (1 - data.length / src.length) * 100 : 0,
      lossless: same(src, back),
    };
  });
}

export interface DecompressResult {
  algo: string;
  data: Uint8Array;
  suggestedName: string;
  ms: number;
}

export function isCompressedName(name: string): boolean {
  const ext = (name.split(".").pop() || "").toLowerCase();
  return ["rle", "huf", "lzss", "lzw", "bwt", "deflate", "gz", "br", "zst"].includes(ext);
}

export function decompressByName(bytes: Uint8Array, name: string): DecompressResult {
  const lower = name.toLowerCase();
  const ext = lower.split(".").pop() || "";
  const stripExt = (n: string) => {
    const idx = n.lastIndexOf(".");
    return idx > 0 ? n.slice(0, idx) : `${n}.out`;
  };
  const t = performance.now();
  let data: Uint8Array;
  let algo: string;
  if (ext === "rle") { algo = "RLE"; data = rleDecode(bytes); }
  else if (ext === "huf") { algo = "Huffman"; data = huffmanDecode(bytes); }
  else if (ext === "lzss") { algo = "LZSS"; data = lzssDecode(bytes); }
  else if (ext === "lzw") { algo = "LZW"; data = lzwDecode(bytes); }
  else if (ext === "bwt") { algo = "BWT+MTF"; data = bwtDecode(bytes); }
  else if (ext === "deflate") { algo = "Deflate"; data = inflateSync(bytes); }
  else if (ext === "gz") { algo = "GZIP"; data = gunzipSync(bytes); }
  else throw new Error(`Unsupported compressed extension ".${ext}".`);

  return {
    algo,
    data,
    suggestedName: stripExt(name),
    ms: performance.now() - t,
  };
}
