import { performAnalysis, ProgressInfo } from "@/lib/analysisTypes";
import type { Codec } from "@/lib/compress";
import { brotli, zstd } from "@/lib/codecs";

interface WorkerRequest {
  id: number;
  bytes: Uint8Array;
  name: string;
}

/** Brotli (quality 11) and Zstandard (level 19) join the benchmark when their WebAssembly loads; if it can't, the six built-in methods still run. */
async function loadExtras(): Promise<Codec[]> {
  const out: Codec[] = [];
  try {
    const b = await brotli();
    out.push({ algo: "Brotli", ext: "br", enc: (s) => b.compress(s, 11), dec: (d) => b.decompress(d) });
  } catch { /* skip */ }
  try {
    const z = await zstd();
    out.push({ algo: "Zstandard", ext: "zst", enc: (s) => z.compress(s, 19), dec: (d) => z.decompress(d) });
  } catch { /* skip */ }
  return out;
}

if (typeof self !== "undefined") {
  self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
    const { id, bytes, name } = event.data;
    try {
      self.postMessage({ id, type: "progress", progress: { stage: "Loading Brotli and Zstandard", pct: 4 } });
      const extras = await loadExtras();
      const payload = performAnalysis(bytes, name, (progress: ProgressInfo) => {
        self.postMessage({ id, type: "progress", progress });
      }, extras);
      self.postMessage({ id, type: "done", payload });
    } catch (err) {
      self.postMessage({
        id,
        type: "error",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };
}
