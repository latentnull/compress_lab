# File Compression Lab

Compression you can see. Drop in a file, compare six lossless algorithms side by side, step through the Huffman tree, LZSS sliding window, and BWT+MTF pipeline, inspect byte distributions and hex/bitstreams, restore compressed files or extract archives, and squeeze real images, ICOs, PDFs, audio, code, TTF/OTF fonts, and ZIP-based containers in the browser.

Everything runs **in your browser** (with Web Worker offloading and offline PWA support). Files are never uploaded anywhere.

## Features

- **Algorithm comparison:** RLE, Huffman, LZSS, LZW, BWT+MTF+RLE, and Deflate (`fflate`) run on the same file inside a Web Worker with live progress and cancellation, plus a Deflate level 1–9 size-vs-speed sweep.
- **Verified lossless:** every result is decompressed and checked byte by byte against the original.
- **Interactive visualizers:**
  - **Huffman tree playback:** step through min-heap merges (`Play`/`Pause`/`Prev`/`Next`/scrubber) and click any leaf to highlight its bit path.
  - **LZSS token stream:** inspect literals vs `[offset, length]` back-references and click any match to highlight its source window bytes.
  - **BWT → MTF → RLE stages:** inspect sorted cyclic rotations, last column `L`, Move-to-Front zero concentration, and RLE pairs.
  - **Byte inspector:** 256-byte frequency histogram plus paginated Hex + ASCII and Binary bitstream viewer across Original and compressed outputs.
- **Live text mode & two-file comparator:** watch entropy and winners update as you type, or compare two files side by side.
- **Decompress & Archive Inspector:** drop `.rle`, `.huf`, `.lzss`, `.lzw`, `.bwt`, `.deflate`, or `.gz` files to restore and download them, or browse and extract entries inside `.zip`, `.cbz`, `.epub`, `.docx`, `.xlsx`, `.pptx`, and `.odt` archives.
- **Large-file streaming (> 25 MB up to 500 MB):** chunked streaming GZIP/Deflate compression and GZIP decompression via `CompressionStream`/`DecompressionStream` (with `fflate` streaming fallback).
- **Format-aware compression & previews:**
  - Interactive **Before/After image split slider** with zoom and pixel dimensions for WebP, JPEG, PNG (`upng-js`), ICO (PNG-in-ICO), and SVG (`svgo`).
  - **PDF optimization:** object-stream rewrite, metadata stripping, and embedded JPEG recompression/downsampling (`pdf-lib`).
  - **Font compression:** convert `.ttf`/`.otf` sfnt fonts to `.woff` 1.0 (`fflate` zlib per table).
  - **Context-aware HTML/XML minification:** protects `<pre>`, `<code>`, `<textarea>`, `<script>`, `<style>`, and CDATA blocks.
  - **Original vs MP3 A/B audio player** (`lamejs`, 64–192 kbps).
  - **Batch & container optimization:** pre-optimize embedded images, SVG, CSS, JS, JSON, and XML when creating a ZIP or repackaging `.zip`, `.cbz`, `.epub`, `.docx`, `.xlsx`, `.pptx`, and `.odt`.
  - **Custom presets** saved to `localStorage`.
- **Exportable reports:** download benchmark + entropy reports as JSON, CSV, or Markdown (or copy Markdown to clipboard).
- **Offline PWA & self-hosted fonts:** bundled fonts via `next/font/google` plus web manifest and service worker.

## Getting started

Requires Node.js 18.17 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:3000.

To verify types, unit tests, and production build:

```bash
npx tsc --noEmit
npm test
npm run build && npm start
```

## Tech stack

Next.js 14 (App Router), React 18, TypeScript. Core algorithms live in `lib/compress.ts`, worker runners in `lib/compress.worker.ts` and `lib/format.worker.ts`, format handlers in `lib/formats.ts`, `lib/markup.ts`, and `lib/fontWoff.ts`, and unit tests in `tests/compress.test.ts`.
