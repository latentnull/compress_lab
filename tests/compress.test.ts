import test from "node:test";
import assert from "node:assert/strict";
import {
  bwtDecode,
  bwtEncode,
  bwtInspect,
  countFreq,
  decompressByName,
  deflateSweep,
  huffmanDecode,
  huffmanEncode,
  lzssDecode,
  lzssEncode,
  lzssInspect,
  lzwDecode,
  lzwEncode,
  rleDecode,
  rleEncode,
  runAll,
} from "../lib/compress";
import { detectType, entropy } from "../lib/analyze";
import { minifyMarkup } from "../lib/markup";
import { sfntToWoff, woffToSfnt } from "../lib/fontWoff";
import { parseStl, writeBinaryStl } from "../lib/stl";

const enc = (s: string) => new TextEncoder().encode(s);

function pseudoRandom(len: number, seed = 1337): Uint8Array {
  const out = new Uint8Array(len);
  let x = seed >>> 0;
  for (let i = 0; i < len; i++) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    out[i] = (x >>> 24) & 0xff;
  }
  return out;
}

const CASES: [string, Uint8Array][] = [
  ["empty", new Uint8Array(0)],
  ["single-byte", enc("Z")],
  ["abracadabra", enc("ABRACADABRA")],
  ["single-run", enc("a".repeat(5000))],
  ["repeated-text", enc("Data structures make compression possible. ".repeat(400))],
  ["random-25kb", pseudoRandom(25000)],
  ["all-bytes", Uint8Array.from({ length: 4096 }, (_, i) => i & 0xff)],
];

test("all compression algorithms round-trip losslessly across edge and stress inputs", () => {
  const codecs = [
    ["RLE", rleEncode, rleDecode],
    ["Huffman", huffmanEncode, huffmanDecode],
    ["LZSS", lzssEncode, lzssDecode],
    ["LZW", lzwEncode, lzwDecode],
    ["BWT+MTF", bwtEncode, bwtDecode],
  ] as const;

  for (const [caseName, input] of CASES) {
    for (const [algo, encode, decode] of codecs) {
      const encoded = encode(input);
      const decoded = decode(encoded);
      assert.deepEqual(decoded, input, `${algo} round-trip failed for ${caseName}`);
    }
  }
});

test("runAll verifies lossless flag and deflateSweep covers levels 1..9", () => {
  const sample = enc("Compression lab benchmark text! ".repeat(80));
  const results = runAll(sample);
  assert.equal(results.length, 6);
  for (const r of results) {
    assert.equal(r.lossless, true, `${r.algo} should verify lossless`);
  }
  const sweep = deflateSweep(sample);
  assert.equal(sweep.length, 9);
  assert.equal(sweep[0].level, 1);
  assert.equal(sweep[8].level, 9);
  assert.ok(sweep[8].size <= sweep[0].size);
});

test("decompressByName restores lab extensions", () => {
  const src = enc("Hello Compression Lab! ".repeat(20));
  for (const r of runAll(src)) {
    const restored = decompressByName(r.data, `sample.txt.${r.ext}`);
    assert.deepEqual(restored.data, src);
    assert.equal(restored.suggestedName, "sample.txt");
  }
});

test("lzssInspect finds back-references on repeated text", () => {
  const src = enc("ABRACADABRA ABRACADABRA ABRACADABRA");
  const tokens = lzssInspect(src);
  assert.ok(tokens.some((t) => t.type === "match"));
});

test("bwtInspect exposes sorted rotations, MTF indices, and RLE pairs", () => {
  const stage = bwtInspect(enc("ABRACADABRA"), 11);
  assert.equal(stage.sampleLength, 11);
  assert.equal(stage.rotations.length, 11);
  assert.equal(stage.mtf.length, 11);
  assert.ok(stage.rlePairs.length > 0);
});

test("entropy and detectType classify inputs accurately", () => {
  const single = enc("aaaa");
  assert.equal(entropy(countFreq(single), single.length), 0);
  assert.equal(detectType("doc.epub", new Uint8Array([0x50, 0x4b, 0x03, 0x04])).category, "Ebook");
  assert.equal(detectType("stream.lzw", new Uint8Array([1, 2, 3])).category, "Compressed");
});

test("minifyMarkup strips comments/whitespace while protecting pre, code, script, and style", () => {
  const html = `
    <!-- remove me -->
    <div>
      <p> Hello   world </p>
      <pre>  line 1
    line 2  </pre>
      <script>
        const x = "  keep   spaces  ";
      </script>
      <style>
        .a   { color:   red; }
      </style>
    </div>
  `;
  const min = minifyMarkup(html);
  assert.ok(!min.includes("remove me"));
  assert.ok(min.includes("<pre>  line 1\n    line 2  </pre>"));
  assert.ok(min.includes('const x = "  keep   spaces  ";'));
  assert.ok(min.includes(".a   { color:   red; }"));
  assert.ok(min.includes("<div><p> Hello world </p>"));
});

test("sfntToWoff packages a minimal TTF sfnt into a valid WOFF 1.0 header", () => {
  const tableData = new Uint8Array(256).fill(0x41);
  const raw = new Uint8Array(12 + 16 + tableData.length);
  const dv = new DataView(raw.buffer);
  dv.setUint32(0, 0x00010000); // TTF flavor
  dv.setUint16(4, 1); // 1 table
  dv.setUint32(12, 0x676c7966); // 'glyf'
  dv.setUint32(16, 0x12345678); // checksum
  dv.setUint32(20, 28); // offset
  dv.setUint32(24, tableData.length);
  raw.set(tableData, 28);

  const { woff, tables, compressedTables } = sfntToWoff(raw, 9);
  const wv = new DataView(woff.buffer);
  assert.equal(wv.getUint32(0), 0x774f4646); // "wOFF"
  assert.equal(tables, 1);
  assert.equal(compressedTables, 1);
  assert.ok(woff.length < raw.length);
});

test("woffToSfnt restores the exact table bytes packed by sfntToWoff", () => {
  const tableA = new Uint8Array(300).fill(0x42);
  const tableB = Uint8Array.from({ length: 64 }, (_, i) => (i * 37) & 0xff);
  const raw = new Uint8Array(12 + 32 + 300 + 64);
  const dv = new DataView(raw.buffer);
  dv.setUint32(0, 0x00010000);
  dv.setUint16(4, 2);
  dv.setUint32(12, 0x676c7966); dv.setUint32(16, 1); dv.setUint32(20, 44); dv.setUint32(24, 300); // 'glyf'
  dv.setUint32(28, 0x68656164); dv.setUint32(32, 2); dv.setUint32(36, 344); dv.setUint32(40, 64); // 'head'
  raw.set(tableA, 44);
  raw.set(tableB, 344);

  const sfnt = woffToSfnt(sfntToWoff(raw, 9).woff);
  const sv = new DataView(sfnt.buffer, sfnt.byteOffset, sfnt.byteLength);
  assert.equal(sv.getUint32(0), 0x00010000);
  assert.equal(sv.getUint16(4), 2);
  const tables = new Map<number, Uint8Array>();
  for (let i = 0; i < 2; i++) {
    const b = 12 + i * 16;
    tables.set(sv.getUint32(b), sfnt.subarray(sv.getUint32(b + 8), sv.getUint32(b + 8) + sv.getUint32(b + 12)));
  }
  assert.deepEqual(tables.get(0x676c7966), tableA);
  assert.deepEqual(tables.get(0x68656164), tableB);
});

test("STL: ASCII parses to triangles and round-trips through binary STL", () => {
  const ascii = `solid t
facet normal 0 0 1
 outer loop
  vertex 0 0 0
  vertex 1 0 0
  vertex 0 1 0
 endloop
endfacet
facet normal 0 0 1
 outer loop
  vertex 1 0 0
  vertex 1 1 0
  vertex 0 1 0
 endloop
endfacet
endsolid t`;
  const { positions } = parseStl(enc(ascii));
  assert.equal(positions.length, 18);
  const bin = writeBinaryStl(positions);
  assert.equal(bin.length, 84 + 2 * 50);
  assert.deepEqual(parseStl(bin).positions, positions);
});
