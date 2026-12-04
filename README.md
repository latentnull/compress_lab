# File Compression Lab

Compression you can see. Drop in a file, compare six lossless algorithms side by side, step through the Huffman tree and LZSS sliding window, inspect byte distributions and hex/bitstreams, restore compressed files or extract archives, and squeeze real images, PDFs, audio, code, and ZIP-based containers in the browser.

Everything runs **in your browser** (with Web Worker offloading for non-blocking analysis). Files are never uploaded anywhere.

## Features

- **Algorithm comparison:** RLE, Huffman, LZSS, LZW, BWT+MTF+RLE, and Deflate (`fflate`) run on the same file inside a Web Worker with live progress and cancellation, plus a Deflate level 1–9 size-vs-speed sweep.
- **Verified lossless:** every result is decompressed and checked byte by byte against the original.
- **Interactive visualizers:**
  - **Huffman tree playback:** step through min-heap merges (`Play`/`Pause`/`Prev`/`Next`/scrubber) and click any leaf to highlight its bit path.
  - **LZSS token stream:** inspect literals vs `[offset, length]` back-references and click any match to highlight its source window bytes.
  - **Byte inspector:** 256-byte frequency histogram plus paginated Hex + ASCII and Binary bitstream viewer across Original and compressed outputs.
- **Decompress & Archive Inspector:** drop `.rle`, `.huf`, `.lzss`, `.lzw`, `.bwt`, `.deflate`, or `.gz` files to restore and download them, or browse and extract entries inside `.zip`, `.cbz`, `.epub`, `.docx`, `.xlsx`, `.pptx`, and `.odt` archives.
- **Format-aware compression & previews:**
  - Interactive **Before/After image split slider** with zoom and pixel dimensions for WebP, JPEG, PNG (`upng-js`), and SVG (`svgo`).
  - **Original vs MP3 A/B audio player** (`lamejs`, 64–192 kbps).
  - **Batch & container optimization:** pre-optimize embedded images, SVG, CSS, JS, JSON, and XML when creating a ZIP or repackaging `.zip`, `.cbz`, `.epub`, `.docx`, `.xlsx`, `.pptx`, and `.odt`.
  - **Custom presets** saved to `localStorage`.
- **Exportable reports:** download benchmark + entropy reports as JSON, CSV, or Markdown (or copy Markdown to clipboard).
- **Built-in samples:** ABRACADABRA, repeated text, a single repeated letter, and random bytes.
- **Light and dark themes** with a floating top dock, responsive from phones to 4K screens.

## Getting started

Requires Node.js 18.17 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:3000.

To build for production:

```bash
npm run build
npm start
```

## Tech stack

Next.js 14 (App Router), React 18, TypeScript. Core algorithms live in `lib/compress.ts`, Web Worker orchestration in `lib/analysisTypes.ts`, `lib/compress.worker.ts`, and `lib/workerClient.ts`, and format-specific handling in `lib/formats.ts`.
