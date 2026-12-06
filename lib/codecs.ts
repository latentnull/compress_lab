// Heavy third-party codecs, loaded on demand (normally inside the format Web Worker).
// Every import here is dynamic, so a codec's JS and WebAssembly are only downloaded the first time it is used.

export interface RawImage { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number }

const toImageData = (img: RawImage): ImageData =>
  typeof ImageData !== "undefined"
    ? new ImageData(img.data, img.width, img.height)
    : (img as unknown as ImageData);

const once = <T>(fn: () => Promise<T>) => {
  let p: Promise<T> | null = null;
  return () => (p ??= fn().catch((e) => { p = null; throw e; }));
};

/* ───────────── images (jSquash: MozJPEG, libwebp, libavif, libjxl, OxiPNG) ─────────────
   Each codec finds its .wasm via `new URL(..., import.meta.url)`, which webpack bundles as an asset. */

const jpegEnc = once(async () => (await import("@jsquash/jpeg")).encode);
const webpEnc = once(async () => (await import("@jsquash/webp")).encode);
const avifEnc = once(async () => (await import("@jsquash/avif")).encode);
const jxlEnc = once(async () => (await import("@jsquash/jxl")).encode);
const jxlDec = once(async () => (await import("@jsquash/jxl")).decode);
const pngEnc = once(async () => (await import("@jsquash/png")).encode);
const oxipng = once(async () => (await import("@jsquash/oxipng")).optimise);

export type ImageTarget = "jpeg" | "webp" | "avif" | "jxl" | "png";

export async function encodeImage(img: RawImage, fmt: ImageTarget, quality: number, colors: number): Promise<Uint8Array> {
  const id = toImageData(img);
  if (fmt === "jpeg") {
    const enc = await jpegEnc();
    return new Uint8Array(await enc(id, { quality, progressive: true, optimize_coding: true }));
  }
  if (fmt === "webp") {
    const enc = await webpEnc();
    return new Uint8Array(await enc(id, { quality, method: 6, lossless: quality >= 100 ? 1 : 0 }));
  }
  if (fmt === "avif") {
    const enc = await avifEnc();
    // libavif: quality 0–100 (100 = lossless); speed 6 keeps it interactive.
    return new Uint8Array(await enc(id, { quality, speed: 6, lossless: quality >= 100 }));
  }
  if (fmt === "jxl") {
    const enc = await jxlEnc();
    return new Uint8Array(await enc(id, { quality, effort: 7, lossless: quality >= 100 }));
  }
  // PNG: optional palette quantisation (upng-js), then lossless OxiPNG pass.
  let png: ArrayBuffer;
  if (colors < 256) {
    const UPNG = (await import("upng-js")).default;
    png = UPNG.encode([img.data.slice().buffer as ArrayBuffer], img.width, img.height, colors);
  } else {
    png = await (await pngEnc())(id);
  }
  const opt = await oxipng();
  return new Uint8Array(await opt(png, { level: 3, interlace: false, optimiseAlpha: true }));
}

/** Lossless OxiPNG pass over an existing PNG file. */
export async function optimisePng(bytes: Uint8Array): Promise<Uint8Array> {
  const opt = await oxipng();
  return new Uint8Array(await opt(bytes.slice().buffer as ArrayBuffer, { level: 3, interlace: false, optimiseAlpha: true }));
}

/** Decoders for formats browsers cannot open themselves. */
export async function decodeImage(bytes: Uint8Array, fmt: "tiff" | "heic" | "jxl"): Promise<RawImage> {
  if (fmt === "tiff") {
    const UTIF = (await import("utif")).default;
    const buf = bytes.slice().buffer as ArrayBuffer;
    const ifds = UTIF.decode(buf);
    // Pick the largest page (TIFFs often carry a thumbnail first).
    const page = ifds.reduce((a, b) => ((b.width ?? 0) * (b.height ?? 0) > (a.width ?? 0) * (a.height ?? 0) ? b : a), ifds[0]);
    if (!page) throw new Error("No image found in this TIFF.");
    UTIF.decodeImage(buf, page);
    const rgba = UTIF.toRGBA8(page);
    return { data: new Uint8ClampedArray(rgba.buffer as ArrayBuffer, rgba.byteOffset, rgba.byteLength), width: page.width, height: page.height };
  }
  if (fmt === "jxl") {
    const dec = await jxlDec();
    const id = await dec(bytes.slice().buffer as ArrayBuffer);
    return { data: id.data as Uint8ClampedArray<ArrayBuffer>, width: id.width, height: id.height };
  }
  const libheif = (await import("libheif-js/wasm-bundle")).default;
  const decoder = new libheif.HeifDecoder();
  const images = decoder.decode(bytes);
  if (!images.length) throw new Error("No image found in this HEIC file.");
  const image = images[0];
  const width = image.get_width(), height = image.get_height();
  const out = await new Promise<RawImage>((resolve, reject) => {
    const target = { data: new Uint8ClampedArray(width * height * 4), width, height };
    image.display(target, (d: RawImage | null) => (d ? resolve(d) : reject(new Error("HEIC decode failed."))));
  });
  image.free?.();
  return out;
}

/* ───────────── general-purpose: Brotli, Zstandard ───────────── */

export const brotli = once(async () => {
  const m = await (await import("brotli-wasm")).default;
  return {
    compress: (b: Uint8Array, quality = 11) => m.compress(b, { quality }),
    decompress: (b: Uint8Array) => m.decompress(b),
  };
});

export const zstd = once(async () => {
  const m = await import("@bokuweb/zstd-wasm");
  await m.init();
  return {
    compress: (b: Uint8Array, level = 19) => m.compress(b, level),
    decompress: (b: Uint8Array) => m.decompress(b),
  };
});

/* ───────────── fonts: WOFF2 (Google woff2 via woff2-encoder) ───────────── */

export async function woff2Compress(sfnt: Uint8Array): Promise<Uint8Array> {
  const { compress } = await import("woff2-encoder");
  return compress(sfnt);
}
export async function woff2Decompress(woff2: Uint8Array): Promise<Uint8Array> {
  const { decompress } = await import("woff2-encoder");
  return decompress(woff2);
}

/* ───────────── 3D: glTF-Transform + meshoptimizer ───────────── */

export async function optimiseMesh(bytes: Uint8Array, fromStl: boolean, quantizeMesh: boolean): Promise<{ glb: Uint8Array; note: string }> {
  const [{ WebIO, Document }, fns, ext, mo] = await Promise.all([
    import("@gltf-transform/core"),
    import("@gltf-transform/functions"),
    import("@gltf-transform/extensions"),
    import("meshoptimizer"),
  ]);
  await mo.MeshoptEncoder.ready;
  const io = new WebIO().registerExtensions(ext.ALL_EXTENSIONS).registerDependencies({
    "meshopt.encoder": mo.MeshoptEncoder,
    "meshopt.decoder": mo.MeshoptDecoder,
  });

  const { parseStl } = await import("@/lib/stl");
  let doc: InstanceType<typeof Document>;
  let triangles = 0;
  if (fromStl) {
    const mesh = parseStl(bytes);
    triangles = mesh.positions.length / 9;
    doc = new Document();
    const buffer = doc.createBuffer();
    const position = doc.createAccessor().setType("VEC3").setArray(mesh.positions).setBuffer(buffer);
    const prim = doc.createPrimitive().setAttribute("POSITION", position);
    doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(prim)));
  } else {
    doc = await io.readBinary(bytes);
  }

  const steps = [fns.dedup(), fns.prune(), fns.weld()];
  if (quantizeMesh) steps.push(fns.quantize());
  await doc.transform(...steps, fns.reorder({ encoder: mo.MeshoptEncoder }));
  doc.createExtension(ext.EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: ext.EXTMeshoptCompression.EncoderMethod.QUANTIZE });

  const glb = await io.writeBinary(doc);
  const note = fromStl
    ? `Converted ${triangles.toLocaleString()} STL triangles to GLB: shared vertices welded${quantizeMesh ? ", positions quantised" : ""}, meshopt-compressed.`
    : `Deduplicated, pruned and welded${quantizeMesh ? ", quantised" : ""}, then meshopt-compressed (EXT_meshopt_compression).`;
  return { glb, note };
}

/* ───────────── PDF / EPS: Ghostscript (GhostPDL WASM, AGPL-3.0) ───────────── */

export type GsPreset = "screen" | "ebook" | "printer" | "prepress";

export async function ghostscript(bytes: Uint8Array, input: "pdf" | "eps", preset: GsPreset): Promise<Uint8Array> {
  const loadWASM = (await import("@okathira/ghostpdl-wasm")).default;
  // A fresh instance per job: Ghostscript's callMain is not re-entrant once it exits.
  const gs = await loadWASM({ print: () => {}, printErr: () => {} } as Parameters<typeof loadWASM>[0]);
  const inName = input === "eps" ? "in.eps" : "in.pdf";
  gs.FS.writeFile(inName, bytes);
  const args = [
    "-sDEVICE=pdfwrite",
    "-dCompatibilityLevel=1.6",
    `-dPDFSETTINGS=/${preset}`,
    "-dDetectDuplicateImages=true",
    "-dCompressFonts=true",
    "-dSubsetFonts=true",
    "-dNOPAUSE", "-dBATCH", "-dQUIET", "-dSAFER",
    ...(input === "eps" ? ["-dEPSCrop"] : []),
    "-sOutputFile=out.pdf",
    inName,
  ];
  const code = gs.callMain(args);
  let out: Uint8Array;
  try {
    out = gs.FS.readFile("out.pdf", { encoding: "binary" }) as Uint8Array;
  } catch {
    throw new Error(`Ghostscript could not process this ${input.toUpperCase()} (exit code ${code}).`);
  }
  if (!out.length) throw new Error(`Ghostscript produced an empty file (exit code ${code}).`);
  return new Uint8Array(out);
}
