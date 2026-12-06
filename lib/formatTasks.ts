import { gzipSync, zipSync } from "fflate";
import type { ZipOptions, Zippable } from "fflate";
import UPNG from "upng-js";
import { minifyMarkup } from "@/lib/markup";
import { sfntToWoff, woffToSfnt } from "@/lib/fontWoff";
import type { GsPreset, ImageTarget, RawImage } from "@/lib/codecs";

export type TextCodec = "gzip" | "brotli" | "zstd";
export type FontTarget = "woff2" | "woff";

export type FormatTask =
  | { kind: "upng"; rgba: ArrayBuffer; width: number; height: number; colors: number }
  | { kind: "encodeImage"; image: RawImage; fmt: ImageTarget; quality: number; colors: number }
  | { kind: "decodeImage"; bytes: Uint8Array; fmt: "tiff" | "heic" | "jxl" }
  | { kind: "mp3"; left: Int16Array; right?: Int16Array; sampleRate: number; channels: number; bitrate: number }
  | { kind: "gzip"; bytes: Uint8Array; level: number }
  | { kind: "pack"; codec: TextCodec; bytes: Uint8Array; level: number }
  | { kind: "zip"; entries: { name: string; bytes: Uint8Array; level?: number }[]; level: number }
  | { kind: "font"; bytes: Uint8Array; level: number; target: FontTarget; input: "sfnt" | "woff" | "woff2" }
  | { kind: "mesh"; bytes: Uint8Array; fromStl: boolean; quantize: boolean; output: "glb" | "stl" }
  | { kind: "gs"; bytes: Uint8Array; input: "pdf" | "eps"; preset: GsPreset }
  | { kind: "code"; subkind: "js" | "css" | "json" | "svg" | "markup"; source: string };

export interface FontTaskResult { data: Uint8Array; tables: number; compressedTables: number }
export interface MeshTaskResult { data: Uint8Array; note: string }

export type FormatTaskOutput = Uint8Array | RawImage | FontTaskResult | MeshTaskResult;

export async function executeFormatTask(task: FormatTask): Promise<FormatTaskOutput> {
  if (task.kind === "upng") {
    const png = UPNG.encode([task.rgba], task.width, task.height, task.colors >= 256 ? 0 : task.colors);
    return new Uint8Array(png);
  }
  if (task.kind === "encodeImage") {
    const { encodeImage } = await import("@/lib/codecs");
    return encodeImage(task.image, task.fmt, task.quality, task.colors);
  }
  if (task.kind === "decodeImage") {
    const { decodeImage } = await import("@/lib/codecs");
    return decodeImage(task.bytes, task.fmt);
  }
  if (task.kind === "mp3") {
    const { Mp3Encoder } = await import("@breezystack/lamejs");
    const enc = new Mp3Encoder(task.channels, task.sampleRate, task.bitrate);
    const parts: Uint8Array[] = [];
    let len = 0;
    const add = (c: Uint8Array) => {
      if (c.length) {
        parts.push(new Uint8Array(c));
        len += c.length;
      }
    };
    for (let i = 0; i < task.left.length; i += 1152) {
      add(
        task.right
          ? enc.encodeBuffer(task.left.subarray(i, i + 1152), task.right.subarray(i, i + 1152))
          : enc.encodeBuffer(task.left.subarray(i, i + 1152)),
      );
    }
    add(enc.flush());
    const out = new Uint8Array(len);
    let p = 0;
    for (const c of parts) {
      out.set(c, p);
      p += c.length;
    }
    return out;
  }
  if (task.kind === "gzip") {
    return gzipSync(task.bytes, { level: task.level as ZipOptions["level"] });
  }
  if (task.kind === "pack") {
    if (task.codec === "gzip") return gzipSync(task.bytes, { level: Math.min(9, task.level) as ZipOptions["level"] });
    const { brotli, zstd } = await import("@/lib/codecs");
    return task.codec === "brotli"
      ? (await brotli()).compress(task.bytes, Math.min(11, task.level))
      : (await zstd()).compress(task.bytes, Math.min(22, task.level));
  }
  if (task.kind === "zip") {
    const obj: Zippable = Object.create(null);
    for (const e of task.entries) {
      obj[e.name] = e.level !== undefined ? [e.bytes, { level: e.level as ZipOptions["level"] }] : e.bytes;
    }
    return zipSync(obj, { level: task.level as ZipOptions["level"] });
  }
  if (task.kind === "font") {
    const codecs = await import("@/lib/codecs");
    const sfnt =
      task.input === "woff" ? woffToSfnt(task.bytes)
      : task.input === "woff2" ? await codecs.woff2Decompress(task.bytes)
      : task.bytes;
    if (task.target === "woff2") {
      const data = await codecs.woff2Compress(sfnt);
      const tables = new DataView(sfnt.buffer, sfnt.byteOffset, sfnt.byteLength).getUint16(4);
      return { data, tables, compressedTables: tables };
    }
    const r = sfntToWoff(sfnt, task.level);
    return { data: r.woff, tables: r.tables, compressedTables: r.compressedTables };
  }
  if (task.kind === "mesh") {
    if (task.output === "stl") {
      if (!task.fromStl) throw new Error("STL output needs an STL input. Choose GLB for glTF files.");
      const { parseStl, writeBinaryStl } = await import("@/lib/stl");
      const { positions } = parseStl(task.bytes);
      return { data: writeBinaryStl(positions), note: `Rewritten as binary STL (${(positions.length / 9).toLocaleString()} triangles, 50 bytes each).` };
    }
    const { optimiseMesh } = await import("@/lib/codecs");
    const { glb, note } = await optimiseMesh(task.bytes, task.fromStl, task.quantize);
    return { data: glb, note };
  }
  if (task.kind === "gs") {
    const { ghostscript } = await import("@/lib/codecs");
    return ghostscript(task.bytes, task.input, task.preset);
  }
  if (task.subkind === "js") {
    const { minify } = await import("terser");
    const r = await minify(task.source, { compress: true, mangle: true });
    return new TextEncoder().encode(r.code ?? task.source);
  }
  if (task.subkind === "css") {
    const csso = await import("csso");
    return new TextEncoder().encode(csso.minify(task.source).css);
  }
  if (task.subkind === "json") {
    return new TextEncoder().encode(JSON.stringify(JSON.parse(task.source)));
  }
  if (task.subkind === "svg") {
    const { optimize } = await import("svgo/browser");
    return new TextEncoder().encode(optimize(task.source, { multipass: true }).data);
  }
  if (task.subkind === "markup") {
    return new TextEncoder().encode(minifyMarkup(task.source));
  }
  throw new Error(`Unknown code subkind: ${task.subkind}`);
}
