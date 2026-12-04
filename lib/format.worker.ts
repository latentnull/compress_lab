import { gzipSync, zipSync } from "fflate";
import type { ZipOptions, Zippable } from "fflate";
import UPNG from "upng-js";
import { minifyMarkup } from "@/lib/markup";
import { sfntToWoff } from "@/lib/fontWoff";

export type FormatTask =
  | { kind: "upng"; rgba: ArrayBuffer; width: number; height: number; colors: number }
  | { kind: "mp3"; left: Int16Array; right?: Int16Array; sampleRate: number; channels: number; bitrate: number }
  | { kind: "gzip"; bytes: Uint8Array; level: number }
  | { kind: "zip"; entries: { name: string; bytes: Uint8Array; level?: number }[]; level: number }
  | { kind: "font"; bytes: Uint8Array; level: number }
  | { kind: "code"; subkind: "js" | "css" | "json" | "svg" | "markup"; source: string };

export type FormatTaskOutput =
  | Uint8Array
  | { woff: Uint8Array; tables: number; compressedTables: number };

export async function executeFormatTask(task: FormatTask): Promise<FormatTaskOutput> {
  if (task.kind === "upng") {
    const png = UPNG.encode([task.rgba], task.width, task.height, task.colors >= 256 ? 0 : task.colors);
    return new Uint8Array(png);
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
  if (task.kind === "zip") {
    const obj: Zippable = Object.create(null);
    for (const e of task.entries) {
      obj[e.name] = e.level !== undefined ? [e.bytes, { level: e.level as ZipOptions["level"] }] : e.bytes;
    }
    return zipSync(obj, { level: task.level as ZipOptions["level"] });
  }
  if (task.kind === "font") {
    return sfntToWoff(task.bytes, task.level);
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
  return new TextEncoder().encode(minifyMarkup(task.source));
}

self.onmessage = async (event: MessageEvent<{ id: number; task: FormatTask }>) => {
  const { id, task } = event.data;
  try {
    const result = await executeFormatTask(task);
    self.postMessage({ id, ok: true, result });
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      message: err instanceof Error ? err.message : String(err),
    });
  }
};
