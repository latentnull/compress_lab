"use client";
import { useState } from "react";
import { AnalysisPayload } from "@/lib/analysisTypes";
import { fmtBytes } from "@/lib/analyze";

function downloadText(content: string, filename: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildMarkdown(d: AnalysisPayload): string {
  const lines = [
    `# Compression Lab Benchmark — ${d.name}`,
    "",
    `- **Detected type:** ${d.info.label}`,
    `- **Original size:** ${fmtBytes(d.size)} (${d.size} B)`,
    `- **Distinct bytes:** ${d.unique} / 256`,
    `- **Shannon entropy:** ${d.entropy.toFixed(3)} bits/byte`,
    `- **Symbol-coding lower bound:** ${fmtBytes(Math.ceil((d.entropy * d.size) / 8))}`,
    "",
    "## Algorithm Comparison",
    "",
    "| Method | Compressed | Ratio | Saved | Encode (ms) | Decode (ms) | Verified |",
    "| --- | ---: | ---: | ---: | ---: | ---: | --- |",
    ...d.results.map(
      (r) =>
        `| ${r.algo} | ${fmtBytes(r.data.length)} | ${r.ratio.toFixed(2)}:1 | ${r.saved.toFixed(1)}% | ${r.encMs.toFixed(2)} | ${r.decMs.toFixed(2)} | ${r.lossless ? "Yes" : "No"} |`,
    ),
  ];
  return lines.join("\n");
}

export default function ReportExporter({ data }: { data: AnalysisPayload }) {
  const [copied, setCopied] = useState(false);

  const exportJson = () => {
    const payload = {
      file: data.name,
      sizeBytes: data.size,
      detectedType: data.info.label,
      distinctBytes: data.unique,
      entropyBitsPerByte: Number(data.entropy.toFixed(4)),
      results: data.results.map((r) => ({
        algo: r.algo,
        ext: r.ext,
        compressedBytes: r.data.length,
        ratio: Number(r.ratio.toFixed(4)),
        savedPct: Number(r.saved.toFixed(2)),
        encMs: Number(r.encMs.toFixed(3)),
        decMs: Number(r.decMs.toFixed(3)),
        lossless: r.lossless,
      })),
      deflateSweep: data.sweep,
    };
    downloadText(JSON.stringify(payload, null, 2), `${data.name}-report.json`, "application/json");
  };

  const exportCsv = () => {
    const header = "algo,compressed_bytes,ratio,saved_pct,encode_ms,decode_ms,lossless";
    const rows = data.results.map((r) =>
      [r.algo, r.data.length, r.ratio.toFixed(4), r.saved.toFixed(2), r.encMs.toFixed(3), r.decMs.toFixed(3), r.lossless].join(","),
    );
    downloadText([header, ...rows].join("\n"), `${data.name}-report.csv`, "text/csv");
  };

  const exportMd = () => {
    downloadText(buildMarkdown(data), `${data.name}-report.md`, "text/markdown");
  };

  const copyMd = async () => {
    try {
      await navigator.clipboard.writeText(buildMarkdown(data));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  return (
    <div className="export-bar">
      <span className="lbl">Export report</span>
      <button type="button" className="chip" onClick={exportJson}>JSON</button>
      <button type="button" className="chip" onClick={exportCsv}>CSV</button>
      <button type="button" className="chip" onClick={exportMd}>Markdown</button>
      <button type="button" className="chip" onClick={() => { void copyMd(); }}>
        {copied ? "Copied!" : "Copy MD"}
      </button>
    </div>
  );
}
