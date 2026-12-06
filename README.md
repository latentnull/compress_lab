# File Compression Lab

Compression you can see. Drop in a file, compare eight lossless algorithms side by side, step through the Huffman tree, LZSS sliding window, and BWT+MTF pipeline, inspect byte distributions and hex/bitstreams, restore compressed files or extract archives, and squeeze real images (including TIFF, HEIC and JPEG XL), PDFs and EPS, audio, video, code, fonts, 3D models and ZIP-based containers in the browser.

Everything runs **in your browser** (with Web Worker offloading and offline PWA support). Files are never uploaded anywhere.

## Features

- **Algorithm comparison:** RLE, Huffman, LZSS, LZW, BWT+MTF+RLE, Deflate (`fflate`), Brotli (`brotli-wasm`) and Zstandard (`zstd-wasm`) run on the same file inside a Web Worker with live progress and cancellation, plus a Deflate level 1–9 size-vs-speed sweep.
- **Verified lossless:** every result is decompressed and checked byte by byte against the original.
- **Interactive visualizers:**
  - **Huffman tree playback:** step through min-heap merges (`Play`/`Pause`/`Prev`/`Next`/scrubber) and click any leaf to highlight its bit path.
  - **LZSS token stream:** inspect literals vs `[offset, length]` back-references and click any match to highlight its source window bytes.
  - **BWT → MTF → RLE stages:** inspect sorted cyclic rotations, last column `L`, Move-to-Front zero concentration, and RLE pairs.
  - **Byte inspector:** 256-byte frequency histogram plus paginated Hex + ASCII and Binary bitstream viewer across Original and compressed outputs.
- **Live text mode & two-file comparator:** watch entropy and winners update as you type, or compare two files side by side.
- **Decompress & Archive Inspector:** drop `.rle`, `.huf`, `.lzss`, `.lzw`, `.bwt`, `.deflate`, `.gz`, `.br` or `.zst` files to restore and download them, or browse and extract entries inside `.zip`, `.cbz`, `.epub`, `.docx`, `.xlsx`, `.pptx`, and `.odt` archives.
- **Large-file streaming (> 25 MB up to 500 MB):** chunked streaming GZIP/Deflate compression and GZIP decompression via `CompressionStream`/`DecompressionStream` (with `fflate` streaming fallback).
- **Format-aware compression & previews:**
  - **Images:** WebP (libwebp), AVIF (libavif), JPEG XL (libjxl), MozJPEG and OxiPNG via jSquash, with an interactive Before/After split slider. TIFF (UTIF.js) and HEIC (libheif) inputs are decoded in WebAssembly. ICO is PNG-in-ICO; SVG uses `svgo`.
  - **PDF & EPS:** Ghostscript (`pdfwrite`, screen/ebook/printer/prepress presets) re-distils PDFs and converts EPS/PS to PDF; `pdf-lib` remains as a light mode and fallback.
  - **Video:** MP4/MOV/WebM/MKV transcoded to H.264, VP9 or AV1 with the browser's WebCodecs encoders via Mediabunny, with bitrate and width controls (files up to 500 MB).
  - **Audio:** Opus in Ogg via WebCodecs + Mediabunny, or MP3 (`lamejs`), with an Original vs compressed A/B player.
  - **Fonts:** TTF/OTF/WOFF/WOFF2 to WOFF2 (Google's woff2 via `woff2-encoder`) or WOFF 1.0.
  - **3D:** GLB and STL welded, quantised and meshopt-compressed with glTF-Transform + meshoptimizer; STL can also be rewritten as binary STL.
  - **Text:** Brotli, Zstandard or GZIP at any level.
  - **Context-aware HTML/XML minification:** protects `<pre>`, `<code>`, `<textarea>`, `<script>`, `<style>`, and CDATA blocks.
  - **Batch & container optimization:** pre-optimize embedded images, SVG, CSS, JS, JSON, and XML when creating a ZIP or repackaging `.zip`, `.cbz`, `.epub`, `.docx`, `.xlsx`, `.pptx`, and `.odt`.
  - **Custom presets** saved to `localStorage`.
- **Methods tab:** every algorithm and codec in use, with its authors, licence and repository link.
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

Heavy codecs live in `lib/codecs.ts` and are loaded on demand inside the format worker, so each WebAssembly module is only downloaded the first time it is used.

## Credits & licensing

The full list of third-party codecs, their authors and repository links is on the **Methods** tab (`lib/methods.ts`). Most are MIT, Apache-2.0 or BSD licensed; libheif and lamejs are LGPL-3.0, Mediabunny is MPL-2.0, and Ghostscript (`@okathira/ghostpdl-wasm`) is **AGPL-3.0**. Because the site ships Ghostscript, a public deployment must make its source available under AGPL-compatible terms.
