// Format-aware compression using real libraries (all run in the browser).
import type { FontTaskResult, MeshTaskResult } from "@/lib/formatTasks";
import type { GsPreset, ImageTarget, RawImage } from "@/lib/codecs";
import type { TextCodec, FontTarget } from "@/lib/formatTasks";
import { runFormatTask } from "@/lib/formatWorkerClient";

export type Kind =
  | "image"
  | "ico"
  | "pdf"
  | "eps"
  | "svg"
  | "js"
  | "css"
  | "json"
  | "markup"
  | "text"
  | "audio"
  | "video"
  | "font"
  | "mesh"
  | "zip"
  | "container";

export interface Item { name: string; bytes: Uint8Array }

export interface Opts {
  imageFormat: ImageTarget;
  quality: number;
  colors: number;
  maxWidth: number;
  bitrate: number;
  level: number;
  stripMeta: boolean;
  optimizeEntries: boolean;
  textCodec: TextCodec;
  audioCodec: "opus" | "mp3";
  videoCodec: "avc" | "vp9" | "av1";
  videoBitrate: number;
  fontFormat: FontTarget;
  pdfEngine: "ghostscript" | "pdf-lib";
  gsPreset: GsPreset;
  meshOutput: "glb" | "stl";
  quantizeMesh: boolean;
}

export const defaultOpts: Opts = {
  imageFormat: "webp",
  quality: 75,
  colors: 256,
  maxWidth: 0,
  bitrate: 96,
  level: 9,
  stripMeta: true,
  optimizeEntries: true,
  textCodec: "brotli",
  audioCodec: "opus",
  videoCodec: "avc",
  videoBitrate: 1500,
  fontFormat: "woff2",
  pdfEngine: "ghostscript",
  gsPreset: "ebook",
  meshOutput: "glb",
  quantizeMesh: true,
};

/** Highest level each general-purpose codec accepts. */
export const TEXT_MAX_LEVEL: Record<TextCodec, number> = { gzip: 9, brotli: 11, zstd: 22 };

export interface FormatResult {
  data: Uint8Array;
  ext: string;
  mime: string;
  note: string;
  ms: number;
  origUrl?: string;
  previewUrl?: string;
  origDims?: { w: number; h: number };
  outDims?: { w: number; h: number };
}

export interface ZipEntryInfo {
  name: string;
  size: number;
  bytes: Uint8Array;
}

export const KINDS: Record<Kind, { label: string; lib: string }> = {
  image: { label: "Image", lib: "jSquash (MozJPEG, libwebp, libavif, libjxl, OxiPNG), UTIF.js, libheif" },
  ico: { label: "ICO icon", lib: "PNG-in-ICO with upng-js and OxiPNG" },
  pdf: { label: "PDF document", lib: "Ghostscript or pdf-lib" },
  eps: { label: "EPS / PostScript", lib: "Ghostscript (EPS to PDF)" },
  svg: { label: "SVG vector", lib: "svgo" },
  js: { label: "JavaScript", lib: "terser" },
  css: { label: "CSS", lib: "csso" },
  json: { label: "JSON", lib: "JSON.parse + stringify" },
  markup: { label: "HTML / XML", lib: "context-aware minifier" },
  text: { label: "Text file", lib: "Brotli, Zstandard or GZIP" },
  audio: { label: "Audio", lib: "Mediabunny (Opus) or lamejs (MP3)" },
  video: { label: "Video", lib: "Mediabunny + WebCodecs" },
  font: { label: "Font", lib: "woff2 (Brotli) or WOFF 1.0 (zlib)" },
  mesh: { label: "3D model (GLB / STL)", lib: "glTF-Transform + meshoptimizer" },
  zip: { label: "Batch & ZIP builder", lib: "fflate + format optimizers" },
  container: { label: "ZIP / EPUB / Office container", lib: "fflate + embedded optimizers" },
};

const MIME: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
  gif: "image/gif", bmp: "image/bmp", avif: "image/avif",
  tif: "image/tiff", tiff: "image/tiff", heic: "image/heic", heif: "image/heif", jxl: "image/jxl",
};
const OUT_MIME: Record<ImageTarget, string> = { jpeg: "image/jpeg", webp: "image/webp", avif: "image/avif", jxl: "image/jxl", png: "image/png" };
const OUT_EXT: Record<ImageTarget, string> = { jpeg: "jpg", webp: "webp", avif: "avif", jxl: "jxl", png: "png" };

const CONTAINER_EXTS = ["zip", "cbz", "epub", "docx", "xlsx", "pptx", "odt"];
export const VIDEO_EXTS = ["mp4", "mov", "m4v", "webm", "mkv"];

const ext = (n: string) => (n.split(".").pop() || "").toLowerCase();
const text = (b: Uint8Array) => new TextDecoder().decode(b);
const url = (b: Uint8Array, t: string) => URL.createObjectURL(new Blob([b as BlobPart], { type: t }));

export function kindOf(files: Item[]): Kind | null {
  if (files.length > 1) return "zip";
  if (!files.length) return null;
  const e = ext(files[0].name);
  if (e === "ico") return "ico";
  if (MIME[e]) return "image";
  if (e === "pdf") return "pdf";
  if (e === "eps" || e === "ps") return "eps";
  if (e === "svg") return "svg";
  if (e === "js" || e === "mjs") return "js";
  if (e === "css") return "css";
  if (e === "json") return "json";
  if (["html", "htm", "xml", "xhtml", "rels"].includes(e)) return "markup";
  if (["txt", "text", "md", "log", "csv"].includes(e)) return "text";
  if (["wav", "mp3", "ogg", "opus", "flac", "m4a", "aac"].includes(e)) return "audio";
  if (VIDEO_EXTS.includes(e)) return "video";
  if (["ttf", "otf", "woff", "woff2"].includes(e)) return "font";
  if (e === "glb" || e === "stl") return "mesh";
  if (CONTAINER_EXTS.includes(e)) return "container";
  return null;
}

type Out = Omit<FormatResult, "ms">;

/* ───────────── images ───────────── */

/** Decode any supported image to RGBA. Browsers handle the common formats; TIFF and HEIC go through WebAssembly decoders. */
async function decodeToRaw(f: Item): Promise<RawImage> {
  const e = ext(f.name);
  if (e === "tif" || e === "tiff") return runFormatTask<RawImage>({ kind: "decodeImage", bytes: f.bytes, fmt: "tiff" });
  if (e === "heic" || e === "heif") return runFormatTask<RawImage>({ kind: "decodeImage", bytes: f.bytes, fmt: "heic" });
  if (e === "jxl") return runFormatTask<RawImage>({ kind: "decodeImage", bytes: f.bytes, fmt: "jxl" });
  const bmp = await createImageBitmap(new Blob([f.bytes as BlobPart], { type: MIME[e] || "image/png" }));
  const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  const id = ctx.getImageData(0, 0, c.width, c.height);
  return { data: id.data, width: id.width, height: id.height };
}

/** Resize to maxWidth and, for JPEG, flatten transparency onto white. */
function prepare(img: RawImage, maxWidth: number, flatten: boolean): RawImage {
  const s = maxWidth && img.width > maxWidth ? maxWidth / img.width : 1;
  if (s === 1 && !flatten) return img;
  const w = Math.max(1, Math.round(img.width * s)), h = Math.max(1, Math.round(img.height * s));
  const src = document.createElement("canvas"); src.width = img.width; src.height = img.height;
  src.getContext("2d")!.putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const ctx = c.getContext("2d")!;
  if (flatten) { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); }
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, w, h);
  const id = ctx.getImageData(0, 0, w, h);
  return { data: id.data, width: w, height: h };
}

/** PNG object URL of raw pixels, for previewing formats the browser cannot display (TIFF, HEIC, JPEG XL). */
async function rawPreviewUrl(img: RawImage): Promise<string> {
  const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
  c.getContext("2d")!.putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/png"));
  return URL.createObjectURL(blob!);
}

const browserShows = (e: string) => ["jpg", "jpeg", "png", "webp", "gif", "bmp", "avif"].includes(e);

async function image(f: Item, o: Opts, keepOriginalFormat = false): Promise<Out> {
  const srcExt = ext(f.name);
  const raw = await decodeToRaw(f);
  const target: ImageTarget = keepOriginalFormat
    ? (srcExt === "png" ? "png" : srcExt === "webp" ? "webp" : srcExt === "avif" ? "avif" : "jpeg")
    : o.imageFormat;
  const img = prepare(raw, o.maxWidth, target === "jpeg");

  const data = await runFormatTask<Uint8Array>({ kind: "encodeImage", image: img, fmt: target, quality: o.quality, colors: o.colors });
  const mime = OUT_MIME[target];

  let note =
    target === "png" ? (o.colors >= 256 ? "Lossless PNG, then optimised with OxiPNG." : `Palette reduced to ${o.colors} colours (upng-js), then OxiPNG.`)
    : target === "jpeg" ? `MozJPEG at quality ${o.quality} (progressive, optimised Huffman tables).`
    : target === "webp" ? (o.quality >= 100 ? "Lossless WebP (libwebp)." : `libwebp at quality ${o.quality}.`)
    : target === "avif" ? (o.quality >= 100 ? "Lossless AVIF (libavif)." : `AVIF (libavif) at quality ${o.quality}.`)
    : o.quality >= 100 ? "Lossless JPEG XL (libjxl)." : `JPEG XL (libjxl) at quality ${o.quality}.`;
  if (srcExt === "heic" || srcExt === "heif") note += " Decoded with libheif.";
  if (srcExt === "tif" || srcExt === "tiff") note += " Decoded with UTIF.js.";
  note += " Metadata is dropped." + (srcExt === "gif" ? " Animated GIFs keep only the first frame." : "");
  if (target === "jxl") note += " Most browsers can't display JPEG XL yet, so the preview is decoded here.";

  if (keepOriginalFormat) return { data, ext: OUT_EXT[target], mime, note };

  const origUrl = browserShows(srcExt) ? url(f.bytes, MIME[srcExt]) : await rawPreviewUrl(raw);
  const previewUrl = target === "jxl"
    ? await rawPreviewUrl(await runFormatTask<RawImage>({ kind: "decodeImage", bytes: data, fmt: "jxl" }))
    : url(data, mime);
  return {
    data, ext: OUT_EXT[target], mime, note, origUrl, previewUrl,
    origDims: { w: raw.width, h: raw.height },
    outDims: { w: img.width, h: img.height },
  };
}

async function ico(f: Item, o: Opts): Promise<Out> {
  const bmp = await createImageBitmap(new Blob([f.bytes as BlobPart], { type: "image/x-icon" }));
  const origDims = { w: bmp.width, h: bmp.height };
  const w = Math.min(256, bmp.width);
  const h = Math.min(256, bmp.height);
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();

  const px = ctx.getImageData(0, 0, w, h);
  const png = await runFormatTask<Uint8Array>({
    kind: "encodeImage",
    image: { data: px.data, width: w, height: h },
    fmt: "png",
    quality: 100,
    colors: o.colors,
  });

  const out = new Uint8Array(22 + png.length);
  const dv = new DataView(out.buffer);
  dv.setUint16(0, 0, true); // reserved
  dv.setUint16(2, 1, true); // type = ICO
  dv.setUint16(4, 1, true); // count = 1
  out[6] = w >= 256 ? 0 : w;
  out[7] = h >= 256 ? 0 : h;
  out[8] = 0;
  out[9] = 0;
  dv.setUint16(10, 1, true);
  dv.setUint16(12, 32, true);
  dv.setUint32(14, png.length, true);
  dv.setUint32(18, 22, true);
  out.set(png, 22);

  return {
    data: out,
    ext: "ico",
    mime: "image/x-icon",
    note: `Re-encoded as PNG-compressed ICO (${w}×${h}, ${o.colors >= 256 ? "lossless" : `${o.colors} colours`}), optimised with OxiPNG.`,
    origUrl: url(f.bytes, "image/x-icon"),
    previewUrl: url(png, "image/png"),
    origDims,
    outDims: { w, h },
  };
}

/* ───────────── fonts ───────────── */

async function font(f: Item, o: Opts): Promise<Out> {
  const e = ext(f.name);
  const input = e === "woff" ? "woff" : e === "woff2" ? "woff2" : "sfnt";
  const r = await runFormatTask<FontTaskResult>({ kind: "font", bytes: f.bytes, level: o.level, target: o.fontFormat, input });
  const from = input === "sfnt" ? e.toUpperCase() : input.toUpperCase();
  return o.fontFormat === "woff2"
    ? { data: r.data, ext: "woff2", mime: "font/woff2", note: `${from} to WOFF2: glyph tables transformed and Brotli-compressed (Google woff2).` }
    : { data: r.data, ext: "woff", mime: "font/woff", note: `${from} to WOFF 1.0 (${r.compressedTables}/${r.tables} tables zlib-compressed at level ${o.level}).` };
}

/* ───────────── PDF / EPS ───────────── */

async function pdfLib(f: Item, o: Opts): Promise<Out> {
  const { PDFDocument, PDFName, PDFNumber, PDFRawStream } = await import("pdf-lib");
  const doc = await PDFDocument.load(f.bytes, { updateMetadata: false });
  if (o.stripMeta) {
    doc.setTitle(""); doc.setAuthor(""); doc.setSubject(""); doc.setKeywords([]);
    doc.setProducer(""); doc.setCreator("");
  }

  let downsampled = 0;
  if (o.optimizeEntries) {
    const imageSubtype = PDFName.of("Image");
    const dctFilter = PDFName.of("DCTDecode");
    for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
      if (!(obj instanceof PDFRawStream)) continue;
      if (obj.dict.get(PDFName.of("Subtype")) !== imageSubtype) continue;
      if (obj.dict.get(PDFName.of("Filter")) !== dctFilter) continue;
      if (obj.dict.get(PDFName.of("SMask")) || obj.dict.get(PDFName.of("Mask"))) continue;
      try {
        const bmp = await createImageBitmap(new Blob([obj.contents as BlobPart], { type: "image/jpeg" }));
        const cap = o.maxWidth || 1600;
        const scale = bmp.width > cap ? cap / bmp.width : 1;
        const w = Math.max(1, Math.round(bmp.width * scale));
        const h = Math.max(1, Math.round(bmp.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(bmp, 0, 0, w, h);
        bmp.close();
        const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", o.quality / 100));
        if (!blob) continue;
        const nextBytes = new Uint8Array(await blob.arrayBuffer());
        if (nextBytes.length < obj.contents.length) {
          const nextDict = obj.dict.clone(doc.context);
          nextDict.set(PDFName.of("Width"), PDFNumber.of(w));
          nextDict.set(PDFName.of("Height"), PDFNumber.of(h));
          nextDict.set(PDFName.of("Length"), PDFNumber.of(nextBytes.length));
          doc.context.assign(ref, PDFRawStream.of(nextDict, nextBytes));
          downsampled++;
        }
      } catch {
        // Leave unsupported embedded image streams untouched
      }
    }
  }

  const data = await doc.save({ useObjectStreams: true });
  return {
    data, ext: "pdf", mime: "application/pdf",
    note: "Re-saved with object streams" +
      (o.stripMeta ? ", metadata removed" : "") +
      (downsampled > 0 ? `, and ${downsampled} embedded JPEG image${downsampled === 1 ? "" : "s"} recompressed.` : "."),
  };
}

async function pdf(f: Item, o: Opts): Promise<Out> {
  if (o.pdfEngine === "pdf-lib") return pdfLib(f, o);
  const data = await runFormatTask<Uint8Array>({ kind: "gs", bytes: f.bytes, input: "pdf", preset: o.gsPreset });
  if (data.length >= f.bytes.length) {
    const fallback = await pdfLib(f, o);
    return { ...fallback, note: `Ghostscript's /${o.gsPreset} output wasn't smaller, so this uses pdf-lib instead. ${fallback.note}` };
  }
  return {
    data, ext: "pdf", mime: "application/pdf",
    note: `Re-distilled with Ghostscript using the /${o.gsPreset} preset: images resampled, fonts subset and compressed, duplicate images merged.`,
  };
}

async function eps(f: Item, o: Opts): Promise<Out> {
  const data = await runFormatTask<Uint8Array>({ kind: "gs", bytes: f.bytes, input: "eps", preset: o.gsPreset });
  return {
    data, ext: "pdf", mime: "application/pdf",
    note: `Converted from ${ext(f.name).toUpperCase()} to a compressed, cropped PDF with Ghostscript (/${o.gsPreset}).`,
    previewUrl: url(data, "application/pdf"),
  };
}

/* ───────────── code & text ───────────── */

async function code(kind: Kind, f: Item): Promise<Out> {
  const src = text(f.bytes); let mime = "text/plain"; const e = ext(f.name); let note = "";
  const subkind = kind === "js" || kind === "css" || kind === "json" || kind === "svg" ? kind : "markup";
  if (subkind === "js") {
    mime = "text/javascript"; note = "Minified and mangled with terser.";
  } else if (subkind === "css") {
    mime = "text/css"; note = "Restructured and minified with csso.";
  } else if (subkind === "json") {
    mime = "application/json"; note = "Whitespace removed. Values untouched.";
  } else if (subkind === "svg") {
    mime = "image/svg+xml"; note = "Optimised with svgo.";
  } else {
    mime = "text/html"; note = "Comments and extra whitespace removed safely (pre, code, textarea, script, style, and CDATA preserved).";
  }
  const data = await runFormatTask<Uint8Array>({ kind: "code", subkind, source: src });
  return { data, ext: e, mime, note, previewUrl: kind === "svg" ? url(data, mime) : undefined, origUrl: kind === "svg" ? url(f.bytes, mime) : undefined };
}


async function compressTextFile(f: Item, o: Opts): Promise<Out> {
  const level = Math.min(o.level, TEXT_MAX_LEVEL[o.textCodec]);
  const data = await runFormatTask<Uint8Array>({ kind: "pack", codec: o.textCodec, bytes: f.bytes, level });
  if (o.textCodec === "brotli") return { data, ext: "br", mime: "application/x-brotli", note: `Brotli at quality ${level} (Google's codec, used by browsers for HTTP).` };
  if (o.textCodec === "zstd") return { data, ext: "zst", mime: "application/zstd", note: `Zstandard at level ${level} (Meta's codec, fast to decompress).` };
  return { data, ext: "gz", mime: "application/gzip", note: `GZIP with Deflate level ${level}.` };
}

/* ───────────── audio & video (Mediabunny over WebCodecs) ───────────── */

async function audio(f: Item, o: Opts): Promise<Out> {
  const origMime = ext(f.name) === "wav" ? "audio/wav" : MIME_AUDIO[ext(f.name)] ?? "audio/mpeg";
  if (o.audioCodec === "opus") {
    const mb = await import("mediabunny");
    if (await mb.canEncodeAudio("opus")) {
      const input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(new Blob([f.bytes as BlobPart])) });
      const output = new mb.Output({ format: new mb.OggOutputFormat(), target: new mb.BufferTarget() });
      const conv = await mb.Conversion.init({ input, output, video: { discard: true }, audio: { codec: "opus", bitrate: o.bitrate * 1000, forceTranscode: true } });
      if (conv.isValid) {
        await conv.execute();
        const data = new Uint8Array(output.target.buffer!);
        return { data, ext: "opus", mime: "audio/ogg", note: `Opus at ${o.bitrate} kbps in an Ogg container (encoded by the browser via WebCodecs).`, origUrl: url(f.bytes, origMime), previewUrl: url(data, "audio/ogg") };
      }
    }
    // Fall through to MP3 if this browser can't read the file or encode Opus.
  }
  const r = await mp3(f, o);
  if (o.audioCodec === "opus") r.note = "This browser can't encode Opus here, so MP3 was used. " + r.note;
  return { ...r, origUrl: url(f.bytes, origMime) };
}

const MIME_AUDIO: Record<string, string> = { mp3: "audio/mpeg", ogg: "audio/ogg", opus: "audio/ogg", flac: "audio/flac", m4a: "audio/mp4", aac: "audio/aac" };

async function mp3(f: Item, o: Opts): Promise<Out> {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AC();
  const buf = await ctx.decodeAudioData(f.bytes.slice().buffer as ArrayBuffer);
  ctx.close();
  const ch = Math.min(buf.numberOfChannels, 2);
  const pcm = (i: number) => {
    const x = buf.getChannelData(i), out = new Int16Array(x.length);
    for (let k = 0; k < x.length; k++) { const v = Math.max(-1, Math.min(1, x[k])); out[k] = v < 0 ? v * 0x8000 : v * 0x7fff; }
    return out;
  };
  const L = pcm(0), R = ch > 1 ? pcm(1) : undefined;
  const data = await runFormatTask<Uint8Array>({ kind: "mp3", left: L, right: R, sampleRate: buf.sampleRate, channels: ch, bitrate: o.bitrate });
  return { data, ext: "mp3", mime: "audio/mpeg", note: `MP3 at ${o.bitrate} kbps (lamejs), ${ch === 1 ? "mono" : "stereo"}.`, previewUrl: url(data, "audio/mpeg") };
}

async function video(f: Item, o: Opts, onProgress?: (p: number) => void): Promise<Out> {
  const mb = await import("mediabunny");
  if (typeof VideoEncoder === "undefined") throw new Error("This browser has no WebCodecs video encoder. Use a recent Chrome, Edge or Safari.");
  if (!(await mb.canEncodeVideo(o.videoCodec))) {
    throw new Error(`This browser can't encode ${o.videoCodec === "avc" ? "H.264" : o.videoCodec.toUpperCase()}. Try another codec.`);
  }
  const mp4 = o.videoCodec === "avc";
  const audioCodec = mp4 && (await mb.canEncodeAudio("aac")) ? "aac" : "opus";
  const input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(new Blob([f.bytes as BlobPart])) });
  const output = new mb.Output({ format: mp4 ? new mb.Mp4OutputFormat({ fastStart: "in-memory" }) : new mb.WebMOutputFormat(), target: new mb.BufferTarget() });
  const conv = await mb.Conversion.init({
    input, output,
    video: (track) => {
      const w = o.maxWidth && track.displayWidth > o.maxWidth ? o.maxWidth - (o.maxWidth % 2) : undefined;
      return { codec: o.videoCodec, bitrate: o.videoBitrate * 1000, width: w, forceTranscode: true };
    },
    audio: { codec: audioCodec, bitrate: 96_000 },
  });
  if (!conv.isValid) throw new Error("This video can't be converted here: " + conv.discardedTracks.map((d) => d.reason).join(", "));
  const hasAudio = conv.utilizedTracks.some((t) => t.isAudioTrack());
  conv.onProgress = (p) => onProgress?.(p);
  await conv.execute();
  const data = new Uint8Array(output.target.buffer!);
  const mime = mp4 ? "video/mp4" : "video/webm";
  const name = o.videoCodec === "avc" ? "H.264" : o.videoCodec === "vp9" ? "VP9" : "AV1";
  return {
    data, ext: mp4 ? "mp4" : "webm", mime,
    note: `${name} at ${o.videoBitrate} kbps${o.maxWidth ? `, max ${o.maxWidth} px wide` : ""}${hasAudio ? `, audio ${audioCodec === "aac" ? "AAC" : "Opus"} 96 kbps` : ", no audio track"}. Encoded by the browser via WebCodecs.`,
    origUrl: url(f.bytes, f.name.toLowerCase().endsWith(".webm") ? "video/webm" : "video/mp4"),
    previewUrl: url(data, mime),
  };
}

/* ───────────── 3D ───────────── */

async function mesh(f: Item, o: Opts): Promise<Out> {
  const fromStl = ext(f.name) === "stl";
  const output = fromStl ? o.meshOutput : "glb";
  const r = await runFormatTask<MeshTaskResult>({ kind: "mesh", bytes: f.bytes, fromStl, quantize: o.quantizeMesh, output });
  return output === "stl"
    ? { data: r.data, ext: "stl", mime: "model/stl", note: r.note }
    : { data: r.data, ext: "glb", mime: "model/gltf-binary", note: r.note + " Viewers need meshopt decoding (three.js, Babylon.js and model-viewer support it)." };
}

/** Optimize a single entry safely for batch/container packing; keeps whichever is smaller. */
async function tryOptimizeEntry(name: string, raw: Uint8Array, o: Opts, keepExt: boolean): Promise<{ name: string; bytes: Uint8Array; changed: boolean }> {
  if (!o.optimizeEntries || raw.length === 0) return { name, bytes: raw, changed: false };
  const e = ext(name);
  try {
    if (["jpg", "jpeg", "png", "webp", "bmp"].includes(e)) {
      const r = await image({ name, bytes: raw }, o, keepExt);
      if (r.origUrl) URL.revokeObjectURL(r.origUrl);
      if (r.previewUrl) URL.revokeObjectURL(r.previewUrl);
      if (r.data.length < raw.length) {
        const nextName = keepExt ? name : name.replace(/\.[^.]+$/, `.${r.ext}`);
        return { name: nextName, bytes: r.data, changed: true };
      }
    } else if (["svg", "js", "mjs", "css", "json", "html", "htm", "xml", "xhtml", "rels"].includes(e)) {
      const k = e === "svg" ? "svg" : e === "js" || e === "mjs" ? "js" : e === "css" ? "css" : e === "json" ? "json" : "markup";
      const r = await code(k, { name, bytes: raw });
      if (r.origUrl) URL.revokeObjectURL(r.origUrl);
      if (r.previewUrl) URL.revokeObjectURL(r.previewUrl);
      if (r.data.length < raw.length) return { name, bytes: r.data, changed: true };
    } else if (e === "pdf") {
      const r = await pdfLib({ name, bytes: raw }, o);
      if (r.data.length < raw.length) return { name, bytes: r.data, changed: true };
    }
  } catch {
    // Keep original bytes if an embedded asset fails to parse
  }
  return { name, bytes: raw, changed: false };
}

async function zip(files: Item[], o: Opts): Promise<Out> {
  const entries: { name: string; bytes: Uint8Array }[] = [];
  const seen = new Set<string>();
  let optimizedCount = 0;

  for (let index = 0; index < files.length; index++) {
    const f = files[index];
    const baseName = f.name || `file-${index + 1}`;
    const opt = await tryOptimizeEntry(baseName, f.bytes, o, false);
    if (opt.changed) optimizedCount++;
    const name = opt.name;
    const dot = name.lastIndexOf(".");
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const suffix = dot > 0 ? name.slice(dot) : "";
    let uniqueName = name;
    let duplicate = 2;
    while (seen.has(uniqueName)) uniqueName = `${stem} (${duplicate++})${suffix}`;
    seen.add(uniqueName);
    entries.push({ name: uniqueName, bytes: opt.bytes });
  }

  const data = await runFormatTask<Uint8Array>({ kind: "zip", entries, level: o.level });
  const optNote = o.optimizeEntries
    ? ` (${optimizedCount} of ${files.length} pre-optimized before zipping)`
    : "";
  return {
    data,
    ext: "zip",
    mime: "application/zip",
    note: `${files.length} files bundled with Deflate level ${o.level}${optNote}.`,
  };
}

async function container(f: Item, o: Opts): Promise<Out> {
  const { unzipSync } = await import("fflate");
  const rawEntries = unzipSync(f.bytes);
  const names = Object.keys(rawEntries);
  const entries: { name: string; bytes: Uint8Array; level?: number }[] = [];
  const fileExt = ext(f.name) || "zip";
  let optimizedCount = 0;
  let fileCount = 0;

  for (const entryName of names) {
    const entryBytes = rawEntries[entryName];
    if (entryName.endsWith("/") && entryBytes.length === 0) {
      entries.push({ name: entryName, bytes: entryBytes });
      continue;
    }
    fileCount++;
    if (entryName === "mimetype" && (fileExt === "epub" || fileExt === "odt")) {
      entries.push({ name: entryName, bytes: entryBytes, level: 0 });
      continue;
    }
    const opt = await tryOptimizeEntry(entryName, entryBytes, o, true);
    if (opt.changed) optimizedCount++;
    entries.push({ name: entryName, bytes: opt.bytes });
  }

  const data = await runFormatTask<Uint8Array>({ kind: "zip", entries, level: o.level });
  return {
    data,
    ext: fileExt,
    mime: "application/zip",
    note: `Repacked ${fileCount} entries at Deflate level ${o.level}` +
      (o.optimizeEntries ? ` (${optimizedCount} embedded assets optimized).` : "."),
  };
}

export async function inspectZipArchive(raw: Uint8Array): Promise<ZipEntryInfo[]> {
  const { unzipSync } = await import("fflate");
  const entries = unzipSync(raw);
  return Object.entries(entries)
    .filter(([name, b]) => !(name.endsWith("/") && b.length === 0))
    .map(([name, bytes]) => ({ name, size: bytes.length, bytes }));
}

export async function compressFormat(kind: Kind, files: Item[], o: Opts, onProgress?: (p: number) => void): Promise<FormatResult> {
  const t = performance.now(), f = files[0];
  const r =
    kind === "image" ? await image(f, o) :
    kind === "ico" ? await ico(f, o) :
    kind === "pdf" ? await pdf(f, o) :
    kind === "eps" ? await eps(f, o) :
    kind === "audio" ? await audio(f, o) :
    kind === "video" ? await video(f, o, onProgress) :
    kind === "font" ? await font(f, o) :
    kind === "mesh" ? await mesh(f, o) :
    kind === "zip" ? await zip(files, o) :
    kind === "container" ? await container(f, o) :
    kind === "text" ? await compressTextFile(f, o) :
    await code(kind, f);
  return { ...r, ms: performance.now() - t };
}
