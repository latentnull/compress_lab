// Format-aware compression using real libraries (all run in the browser).
import type { ZipOptions, Zippable } from "fflate";
import UPNG from "upng-js";
import { minifyMarkup } from "@/lib/markup";
import { sfntToWoff } from "@/lib/fontWoff";

export type Kind =
  | "image"
  | "ico"
  | "pdf"
  | "svg"
  | "js"
  | "css"
  | "json"
  | "markup"
  | "text"
  | "audio"
  | "font"
  | "zip"
  | "container";

export interface Item { name: string; bytes: Uint8Array }

export interface Opts {
  imageFormat: "webp" | "jpeg" | "png";
  quality: number;
  colors: number;
  maxWidth: number;
  bitrate: number;
  level: number;
  stripMeta: boolean;
  optimizeEntries: boolean;
}

export const defaultOpts: Opts = {
  imageFormat: "webp",
  quality: 75,
  colors: 64,
  maxWidth: 0,
  bitrate: 128,
  level: 9,
  stripMeta: true,
  optimizeEntries: true,
};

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
  image: { label: "Image", lib: "Canvas encoder + upng-js" },
  ico: { label: "ICO icon", lib: "PNG-in-ICO + upng-js" },
  pdf: { label: "PDF document", lib: "pdf-lib + image downsampler" },
  svg: { label: "SVG vector", lib: "svgo" },
  js: { label: "JavaScript", lib: "terser" },
  css: { label: "CSS", lib: "csso" },
  json: { label: "JSON", lib: "JSON.parse + stringify" },
  markup: { label: "HTML / XML", lib: "context-aware minifier" },
  text: { label: "Text file", lib: "fflate (GZIP)" },
  audio: { label: "Audio", lib: "Web Audio + lamejs (MP3)" },
  font: { label: "Font (TTF/OTF → WOFF)", lib: "sfnt + fflate zlib" },
  zip: { label: "Batch & ZIP builder", lib: "fflate + format optimizers" },
  container: { label: "ZIP / EPUB / Office container", lib: "fflate + embedded optimizers" },
};

const MIME: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
  gif: "image/gif", bmp: "image/bmp", avif: "image/avif",
};

const CONTAINER_EXTS = ["zip", "cbz", "epub", "docx", "xlsx", "pptx", "odt"];

const ext = (n: string) => (n.split(".").pop() || "").toLowerCase();
const text = (b: Uint8Array) => new TextDecoder().decode(b);
const bytes = (s: string) => new TextEncoder().encode(s);
const url = (b: Uint8Array, t: string) => URL.createObjectURL(new Blob([b as BlobPart], { type: t }));

export function kindOf(files: Item[]): Kind | null {
  if (files.length > 1) return "zip";
  if (!files.length) return null;
  const e = ext(files[0].name);
  if (e === "ico") return "ico";
  if (MIME[e]) return "image";
  if (e === "pdf") return "pdf";
  if (e === "svg") return "svg";
  if (e === "js" || e === "mjs") return "js";
  if (e === "css") return "css";
  if (e === "json") return "json";
  if (["html", "htm", "xml", "xhtml", "rels"].includes(e)) return "markup";
  if (["txt", "text", "md", "log", "csv"].includes(e)) return "text";
  if (["wav", "mp3", "ogg", "flac", "m4a", "aac"].includes(e)) return "audio";
  if (e === "ttf" || e === "otf") return "font";
  if (CONTAINER_EXTS.includes(e)) return "container";
  return null;
}

type Out = Omit<FormatResult, "ms">;

async function image(f: Item, o: Opts, keepOriginalFormat = false): Promise<Out> {
  const srcExt = ext(f.name);
  const type = MIME[srcExt] || "image/png";
  const bmp = await createImageBitmap(new Blob([f.bytes as BlobPart], { type }));
  const origDims = { w: bmp.width, h: bmp.height };
  const s = o.maxWidth && bmp.width > o.maxWidth ? o.maxWidth / bmp.width : 1;
  const w = Math.max(1, Math.round(bmp.width * s)), h = Math.max(1, Math.round(bmp.height * s));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const ctx = c.getContext("2d")!;
  const targetFmt = keepOriginalFormat
    ? (srcExt === "png" ? "png" : srcExt === "webp" ? "webp" : "jpeg")
    : o.imageFormat;

  if (targetFmt === "jpeg") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); }
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();

  let data: Uint8Array, mime: string, e: string, note: string;
  if (targetFmt === "png") {
    const px = ctx.getImageData(0, 0, w, h);
    const png = UPNG.encode([px.data.buffer as ArrayBuffer], w, h, o.colors >= 256 ? 0 : o.colors);
    data = new Uint8Array(png); mime = "image/png"; e = "png";
    note = o.colors >= 256 ? "Lossless PNG re-encode." : `Palette reduced to ${o.colors} colours with upng-js.`;
  } else {
    mime = targetFmt === "jpeg" ? "image/jpeg" : "image/webp"; e = targetFmt === "jpeg" ? "jpg" : "webp";
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, mime, o.quality / 100));
    if (!blob || blob.type !== mime) throw new Error(`This browser can't encode ${e.toUpperCase()}. Try JPEG or PNG.`);
    data = new Uint8Array(await blob.arrayBuffer()); note = `Re-encoded at quality ${o.quality}.`;
  }
  note += " Metadata is dropped." + (srcExt === "gif" ? " Animated GIFs keep only the first frame." : "");
  return {
    data,
    ext: e,
    mime,
    note,
    origUrl: url(f.bytes, type),
    previewUrl: url(data, mime),
    origDims,
    outDims: { w, h },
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
  const png = new Uint8Array(UPNG.encode([px.data.buffer as ArrayBuffer], w, h, o.colors >= 256 ? 0 : o.colors));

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
    note: `Re-encoded as PNG-compressed ICO (${w}×${h}, ${o.colors >= 256 ? "lossless" : `${o.colors} colours`}).`,
    origUrl: url(f.bytes, "image/x-icon"),
    previewUrl: url(png, "image/png"),
    origDims,
    outDims: { w, h },
  };
}

async function font(f: Item, o: Opts): Promise<Out> {
  const { woff, tables, compressedTables } = sfntToWoff(f.bytes, o.level);
  return {
    data: woff,
    ext: "woff",
    mime: "font/woff",
    note: `Converted to WOFF 1.0 (${compressedTables}/${tables} sfnt tables zlib-compressed at level ${o.level}).`,
  };
}

async function pdf(f: Item, o: Opts): Promise<Out> {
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

async function code(kind: Kind, f: Item): Promise<Out> {
  const src = text(f.bytes); let out = src, mime = "text/plain", e = ext(f.name), note = "";
  if (kind === "js") {
    const { minify } = await import("terser");
    const r = await minify(src, { compress: true, mangle: true });
    out = r.code ?? src; mime = "text/javascript"; note = "Minified and mangled with terser.";
  } else if (kind === "css") {
    const csso = await import("csso");
    out = csso.minify(src).css; mime = "text/css"; note = "Restructured and minified with csso.";
  } else if (kind === "json") {
    out = JSON.stringify(JSON.parse(src)); mime = "application/json"; note = "Whitespace removed. Values untouched.";
  } else if (kind === "svg") {
    const { optimize } = await import("svgo/browser");
    out = optimize(src, { multipass: true }).data; mime = "image/svg+xml"; note = "Optimised with svgo.";
  } else {
    out = minifyMarkup(src);
    mime = "text/html";
    note = "Comments and extra whitespace removed safely (pre, code, textarea, script, style, and CDATA preserved).";
  }
  const data = bytes(out);
  return { data, ext: e, mime, note, previewUrl: kind === "svg" ? url(data, mime) : undefined, origUrl: kind === "svg" ? url(f.bytes, mime) : undefined };
}

async function audio(f: Item, o: Opts): Promise<Out> {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AC();
  const buf = await ctx.decodeAudioData(f.bytes.slice().buffer as ArrayBuffer);
  ctx.close();
  const { Mp3Encoder } = await import("@breezystack/lamejs");
  const ch = Math.min(buf.numberOfChannels, 2);
  const pcm = (i: number) => {
    const x = buf.getChannelData(i), out = new Int16Array(x.length);
    for (let k = 0; k < x.length; k++) { const v = Math.max(-1, Math.min(1, x[k])); out[k] = v < 0 ? v * 0x8000 : v * 0x7fff; }
    return out;
  };
  const L = pcm(0), R = ch > 1 ? pcm(1) : undefined;
  const enc = new Mp3Encoder(ch, buf.sampleRate, o.bitrate);
  const parts: Uint8Array[] = []; let len = 0;
  const add = (c: Uint8Array) => { if (c.length) { parts.push(new Uint8Array(c)); len += c.length; } };
  for (let i = 0; i < L.length; i += 1152)
    add(R ? enc.encodeBuffer(L.subarray(i, i + 1152), R.subarray(i, i + 1152)) : enc.encodeBuffer(L.subarray(i, i + 1152)));
  add(enc.flush());
  const data = new Uint8Array(len); let p = 0;
  for (const c of parts) { data.set(c, p); p += c.length; }
  const origMime = ext(f.name) === "wav" ? "audio/wav" : "audio/mpeg";
  return {
    data,
    ext: "mp3",
    mime: "audio/mpeg",
    note: `Lossy MP3 at ${o.bitrate} kbps, ${ch === 1 ? "mono" : "stereo"}.`,
    origUrl: url(f.bytes, origMime),
    previewUrl: url(data, "audio/mpeg"),
  };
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
      const r = await pdf({ name, bytes: raw }, o);
      if (r.data.length < raw.length) return { name, bytes: r.data, changed: true };
    }
  } catch {
    // Keep original bytes if an embedded asset fails to parse
  }
  return { name, bytes: raw, changed: false };
}

async function zip(files: Item[], o: Opts): Promise<Out> {
  const { zipSync } = await import("fflate");
  const obj: Zippable = Object.create(null);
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
    while (Object.hasOwn(obj, uniqueName)) uniqueName = `${stem} (${duplicate++})${suffix}`;
    obj[uniqueName] = opt.bytes;
  }

  const data = zipSync(obj, { level: o.level as ZipOptions["level"] });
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
  const { unzipSync, zipSync } = await import("fflate");
  const entries = unzipSync(f.bytes);
  const names = Object.keys(entries);
  const out: Zippable = Object.create(null);
  const fileExt = ext(f.name) || "zip";
  let optimizedCount = 0;
  let fileCount = 0;

  for (const entryName of names) {
    const entryBytes = entries[entryName];
    if (entryName.endsWith("/") && entryBytes.length === 0) {
      out[entryName] = entryBytes;
      continue;
    }
    fileCount++;
    // EPUB/ODT spec requires mimetype to be stored uncompressed first
    if (entryName === "mimetype" && (fileExt === "epub" || fileExt === "odt")) {
      out[entryName] = [entryBytes, { level: 0 }];
      continue;
    }
    const opt = await tryOptimizeEntry(entryName, entryBytes, o, true);
    if (opt.changed) optimizedCount++;
    out[entryName] = opt.bytes;
  }

  const data = zipSync(out, { level: o.level as ZipOptions["level"] });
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

async function compressTextFile(f: Item, o: Opts): Promise<Out> {
  const { gzipSync } = await import("fflate");
  return {
    data: gzipSync(f.bytes, { level: o.level as ZipOptions["level"] }),
    ext: "gz",
    mime: "application/gzip",
    note: `GZIP compressed with Deflate level ${o.level}.`,
  };
}

export async function compressFormat(kind: Kind, files: Item[], o: Opts): Promise<FormatResult> {
  const t = performance.now(), f = files[0];
  const r =
    kind === "image" ? await image(f, o) :
    kind === "ico" ? await ico(f, o) :
    kind === "pdf" ? await pdf(f, o) :
    kind === "audio" ? await audio(f, o) :
    kind === "font" ? await font(f, o) :
    kind === "zip" ? await zip(files, o) :
    kind === "container" ? await container(f, o) :
    kind === "text" ? await compressTextFile(f, o) :
    await code(kind, f);
  return { ...r, ms: performance.now() - t };
}
