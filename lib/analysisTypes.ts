import {
  AlgoName,
  AlgoResult,
  Codec,
  DeflateLevelPoint,
  HNode,
  HuffmanStep,
  LzssToken,
  buildCodes,
  buildTree,
  countFreq,
  deflateSweep,
  lzssInspect,
  runAll,
} from "@/lib/compress";
import { FileInfo, detectType, entropy } from "@/lib/analyze";

export interface SymbolRow {
  byte: number;
  freq: number;
  pct: number;
  code: string;
}

export interface AnalysisPayload {
  bytes: Uint8Array;
  name: string;
  size: number;
  info: FileInfo;
  unique: number;
  entropy: number;
  freq: Uint32Array;
  results: AlgoResult[];
  sweep: DeflateLevelPoint[];
  rows: SymbolRow[];
  steps: string[];
  richSteps: HuffmanStep[];
  root: HNode | null;
  simplified: boolean;
  lzssTokens: LzssToken[];
}

export interface ProgressInfo {
  stage: string;
  pct: number;
}

export function performAnalysis(
  bytes: Uint8Array,
  name: string,
  onProgress?: (p: ProgressInfo) => void,
  extraCodecs: Codec[] = [],
): AnalysisPayload {
  onProgress?.({ stage: "Counting byte frequencies", pct: 5 });
  const freq = countFreq(bytes);
  const codes = buildCodes(buildTree(freq));
  const syms = Array.from({ length: 256 }, (_, b) => b)
    .filter((b) => freq[b] > 0)
    .sort((a, b) => freq[b] - freq[a]);

  const simplified = syms.length > 14;
  const vis = new Uint32Array(256);
  (simplified ? syms.slice(0, 12) : syms).forEach((b) => {
    vis[b] = freq[b];
  });

  const steps: string[] = [];
  const richSteps: HuffmanStep[] = [];
  const root = buildTree(vis, steps, richSteps);

  const results = runAll(bytes, (algo: AlgoName, idx: number, total: number) => {
    onProgress?.({
      stage: `Running ${algo}`,
      pct: Math.round(12 + (idx / total) * 66),
    });
  }, extraCodecs);

  onProgress?.({ stage: "Sweeping Deflate levels 1–9", pct: 84 });
  const sweep = deflateSweep(bytes);

  onProgress?.({ stage: "Inspecting LZSS sliding window", pct: 95 });
  const lzssTokens = lzssInspect(bytes, 1200);

  return {
    bytes,
    name,
    size: bytes.length,
    info: detectType(name, bytes),
    unique: syms.length,
    entropy: entropy(freq, bytes.length),
    freq,
    results,
    sweep,
    rows: syms.slice(0, 10).map((b) => ({
      byte: b,
      freq: freq[b],
      pct: bytes.length ? (freq[b] / bytes.length) * 100 : 0,
      code: codes[b],
    })),
    steps,
    richSteps,
    root,
    simplified,
    lzssTokens,
  };
}
