// Everything the lab uses to compress, with credit to the people who wrote it. Shown on the Methods tab.

export interface Credit { name: string; href: string }

export interface LabMethod {
  name: string;
  how: string;
  /** Where the code comes from: this project, or a library. */
  source: Credit[];
  licence: string;
}

export interface FormatMethod {
  formats: string;
  method: string;
  detail: string;
  /** The packaged library, then the upstream project it wraps (if different). */
  credits: Credit[];
  licence: string;
}

const SELF: Credit = { name: "Compression Lab (this project)", href: "https://github.com/latentnull/compress_lab" };

/** The eight general-purpose algorithms raced against each other on the Results tab. */
export const LAB_METHODS: LabMethod[] = [
  { name: "RLE", how: "Replaces runs of one repeated byte with a count and the byte.", source: [SELF], licence: "Project licence" },
  { name: "Huffman", how: "Gives frequent bytes shorter bit codes, built from a frequency tree.", source: [SELF], licence: "Project licence" },
  { name: "LZSS", how: "Replaces repeats with (distance, length) pointers back into a sliding window.", source: [SELF], licence: "Project licence" },
  { name: "LZW", how: "Grows a dictionary of seen strings and emits dictionary indexes.", source: [SELF], licence: "Project licence" },
  { name: "BWT+MTF", how: "Burrows–Wheeler transform groups similar bytes, move-to-front turns them into small numbers, then RLE.", source: [SELF], licence: "Project licence" },
  { name: "Deflate", how: "LZ77 matches plus Huffman coding: the algorithm inside ZIP, GZIP and PNG. Level 9.", source: [{ name: "fflate by 101arrowz", href: "https://github.com/101arrowz/fflate" }], licence: "MIT" },
  { name: "Brotli", how: "LZ77 with context modelling and a built-in web dictionary; quality 11. Used for HTTP compression.", source: [{ name: "brotli-wasm by HTTP Toolkit", href: "https://github.com/httptoolkit/brotli-wasm" }, { name: "google/brotli", href: "https://github.com/google/brotli" }], licence: "Apache-2.0 / MIT" },
  { name: "Zstandard", how: "LZ77 with finite-state entropy coding; level 19. Fast to decompress at any level.", source: [{ name: "zstd-wasm by bokuweb", href: "https://github.com/bokuweb/zstd-wasm" }, { name: "facebook/zstd", href: "https://github.com/facebook/zstd" }], licence: "MIT / BSD-3-Clause" },
];

const JSQUASH: Credit = { name: "jSquash by Jamie Sinclair", href: "https://github.com/jamsinclair/jSquash" };
const SQUOOSH: Credit = { name: "Squoosh codecs (GoogleChromeLabs)", href: "https://github.com/GoogleChromeLabs/squoosh" };

/** Format-specific codecs used on the Formats tab, grouped roughly as the format catalog is. */
export const FORMAT_METHODS: FormatMethod[] = [
  {
    formats: "Images to JPEG", method: "MozJPEG",
    detail: "Progressive JPEG with trellis quantisation and optimised Huffman tables, typically 5–15% smaller than a standard encoder at the same quality.",
    credits: [JSQUASH, { name: "mozilla/mozjpeg", href: "https://github.com/mozilla/mozjpeg" }, SQUOOSH], licence: "Apache-2.0 / BSD-style (IJG)",
  },
  {
    formats: "Images to WebP", method: "libwebp",
    detail: "Google's reference encoder at method 6 (slowest, smallest). Quality 100 switches to lossless WebP.",
    credits: [JSQUASH, { name: "webmproject/libwebp", href: "https://chromium.googlesource.com/webm/libwebp" }], licence: "Apache-2.0 / BSD-3-Clause",
  },
  {
    formats: "Images to AVIF", method: "libavif (AV1 still image)",
    detail: "AV1 intra-frame coding. Usually the smallest lossy output here, around half the size of JPEG at similar quality.",
    credits: [JSQUASH, { name: "AOMediaCodec/libavif", href: "https://github.com/AOMediaCodec/libavif" }], licence: "Apache-2.0 / BSD-2-Clause",
  },
  {
    formats: "Images to JPEG XL", method: "libjxl",
    detail: "JPEG XL at effort 7, lossy or lossless. Excellent compression, but only some browsers can display it yet.",
    credits: [JSQUASH, { name: "libjxl/libjxl", href: "https://github.com/libjxl/libjxl" }], licence: "Apache-2.0 / BSD-3-Clause",
  },
  {
    formats: "PNG, ICO", method: "OxiPNG + UPNG palette",
    detail: "Optional colour quantisation to a palette (UPNG.js), then OxiPNG tries filter and Deflate strategies for the smallest lossless PNG.",
    credits: [JSQUASH, { name: "shssoichiro/oxipng", href: "https://github.com/shssoichiro/oxipng" }, { name: "UPNG.js by Photopea", href: "https://github.com/photopea/UPNG.js" }], licence: "MIT / Apache-2.0",
  },
  {
    formats: "TIFF input", method: "UTIF.js",
    detail: "Decodes TIFF (including multi-page; the largest page is used) so it can be re-encoded to a web format.",
    credits: [{ name: "UTIF.js by Photopea", href: "https://github.com/photopea/UTIF.js" }], licence: "MIT",
  },
  {
    formats: "HEIC / HEIF input", method: "libheif",
    detail: "Decodes iPhone HEIC photos (HEVC stills) so they can be re-encoded to WebP, AVIF or JPEG.",
    credits: [{ name: "libheif-js by catdad", href: "https://github.com/catdad-experiments/libheif-js" }, { name: "strukturag/libheif", href: "https://github.com/strukturag/libheif" }], licence: "LGPL-3.0",
  },
  {
    formats: "SVG", method: "SVGO",
    detail: "Multipass optimisation: removes editor metadata, merges paths, rounds numbers, without rasterising.",
    credits: [{ name: "svg/svgo", href: "https://github.com/svg/svgo" }], licence: "MIT",
  },
  {
    formats: "PDF, EPS / PS", method: "Ghostscript (pdfwrite)",
    detail: "Re-distils the document: resamples images to the preset's DPI, subsets and compresses fonts, merges duplicate images. EPS is converted to a cropped PDF.",
    credits: [{ name: "ghostpdl-wasm by okathira", href: "https://github.com/okathira/ghostpdl-wasm" }, { name: "Artifex GhostPDL", href: "https://github.com/ArtifexSoftware/ghostpdl" }], licence: "AGPL-3.0",
  },
  {
    formats: "PDF (light mode)", method: "pdf-lib",
    detail: "Rewrites with object streams, optionally strips metadata and recompresses embedded JPEGs. Also the fallback when Ghostscript's output isn't smaller.",
    credits: [{ name: "Hopding/pdf-lib", href: "https://github.com/Hopding/pdf-lib" }], licence: "MIT",
  },
  {
    formats: "Audio", method: "Opus via WebCodecs",
    detail: "The browser's own Opus encoder, muxed into Ogg by Mediabunny. Opus at 64 kbps is roughly on par with MP3 at 128 kbps.",
    credits: [{ name: "Mediabunny by Vanilagy", href: "https://github.com/Vanilagy/mediabunny" }, { name: "xiph/opus", href: "https://github.com/xiph/opus" }], licence: "MPL-2.0 / BSD-3-Clause",
  },
  {
    formats: "Audio (fallback)", method: "LAME MP3",
    detail: "JavaScript port of the LAME encoder, used when you pick MP3 or the browser can't encode Opus.",
    credits: [{ name: "@breezystack/lamejs", href: "https://github.com/shijinyu/lamejs" }, { name: "zhuker/lamejs", href: "https://github.com/zhuker/lamejs" }], licence: "LGPL-3.0",
  },
  {
    formats: "MP4, MOV, WEBM, MKV", method: "H.264, VP9 or AV1 via WebCodecs",
    detail: "Mediabunny demuxes, the browser's hardware or software encoder transcodes at your bitrate and width, and Mediabunny muxes MP4 or WebM.",
    credits: [{ name: "Mediabunny by Vanilagy", href: "https://github.com/Vanilagy/mediabunny" }], licence: "MPL-2.0",
  },
  {
    formats: "TTF, OTF, WOFF to WOFF2", method: "Google woff2 (Brotli)",
    detail: "Transforms glyf/loca and hmtx tables, then compresses the whole font as one Brotli stream: usually ~30% smaller than WOFF 1.0.",
    credits: [{ name: "woff2-encoder by Kyedo", href: "https://github.com/itskyedo/woff2-encoder" }, { name: "google/woff2", href: "https://github.com/google/woff2" }], licence: "MIT",
  },
  {
    formats: "TTF, OTF to WOFF 1.0", method: "WOFF packer",
    detail: "Each sfnt table compressed with zlib, written by this project's own WOFF writer.",
    credits: [SELF, { name: "fflate by 101arrowz", href: "https://github.com/101arrowz/fflate" }], licence: "Project licence / MIT",
  },
  {
    formats: "GLB, STL", method: "glTF-Transform + meshoptimizer",
    detail: "Deduplicates, welds shared vertices, optionally quantises, reorders for cache locality and writes EXT_meshopt_compression. STL is converted to GLB, or rewritten as binary STL.",
    credits: [{ name: "glTF-Transform by Don McCurdy", href: "https://github.com/donmccurdy/glTF-Transform" }, { name: "meshoptimizer by Arseny Kapoulkine", href: "https://github.com/zeux/meshoptimizer" }], licence: "MIT",
  },
  {
    formats: "Plain text", method: "Brotli, Zstandard or GZIP",
    detail: "The same Brotli and Zstandard builds as the lab, plus GZIP from fflate, with the full level range of each.",
    credits: [{ name: "brotli-wasm", href: "https://github.com/httptoolkit/brotli-wasm" }, { name: "zstd-wasm", href: "https://github.com/bokuweb/zstd-wasm" }, { name: "fflate", href: "https://github.com/101arrowz/fflate" }], licence: "Apache-2.0 / MIT",
  },
  {
    formats: "JavaScript", method: "Terser",
    detail: "Parses, compresses and mangles names.",
    credits: [{ name: "terser/terser", href: "https://github.com/terser/terser" }], licence: "BSD-2-Clause",
  },
  {
    formats: "CSS", method: "CSSO",
    detail: "Structural optimisation: merges rules and shortens values, not just whitespace removal.",
    credits: [{ name: "css/csso", href: "https://github.com/css/csso" }], licence: "MIT",
  },
  {
    formats: "HTML, XML, JSON", method: "Minifiers",
    detail: "A context-aware markup minifier that leaves pre, code, script and CDATA alone; JSON is re-serialised without whitespace.",
    credits: [SELF], licence: "Project licence",
  },
  {
    formats: "ZIP, CBZ, EPUB, DOCX, XLSX, PPTX, ODT", method: "Deflate repackaging",
    detail: "Recompresses each entry at your level, optimising images, SVG, code and XML inside; already-compressed media is stored. EPUB's mimetype stays first and uncompressed.",
    credits: [{ name: "fflate by 101arrowz", href: "https://github.com/101arrowz/fflate" }, SELF], licence: "MIT",
  },
];
