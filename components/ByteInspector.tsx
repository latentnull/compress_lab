"use client";
import { useMemo, useState } from "react";
import { AlgoResult, buildCodes, buildTree, symLabel } from "@/lib/compress";
import { fmtBytes } from "@/lib/analyze";

const PAGE = 256;

export default function ByteInspector({
  bytes,
  freq,
  results,
}: {
  bytes: Uint8Array;
  freq: Uint32Array;
  results: AlgoResult[];
}) {
  const [tab, setTab] = useState<"hist" | "hex">("hist");
  const [source, setSource] = useState<string>("Original");
  const [viewMode, setViewMode] = useState<"hex" | "bits">("hex");
  const [page, setPage] = useState(0);
  const [hoverByte, setHoverByte] = useState<number | null>(null);
  const [selectedByte, setSelectedByte] = useState<number | null>(null);

  const codes = useMemo(() => buildCodes(buildTree(freq)), [freq]);

  const maxFreq = useMemo(() => {
    let m = 1;
    for (let i = 0; i < 256; i++) if (freq[i] > m) m = freq[i];
    return m;
  }, [freq]);

  const byteStats = useMemo(() => {
    let printable = 0, whitespace = 0, high = 0;
    for (let b = 0; b < 256; b++) {
      const c = freq[b];
      if (!c) continue;
      if (b === 9 || b === 10 || b === 13 || b === 32) whitespace += c;
      else if (b > 32 && b < 127) printable += c;
      else if (b >= 128) high += c;
    }
    const n = Math.max(1, bytes.length);
    return {
      printablePct: ((printable / n) * 100).toFixed(1),
      whitespacePct: ((whitespace / n) * 100).toFixed(1),
      highPct: ((high / n) * 100).toFixed(1),
    };
  }, [freq, bytes.length]);

  const activeBytes = useMemo(() => {
    if (source === "Original") return bytes;
    return results.find((r) => r.algo === source)?.data ?? bytes;
  }, [source, bytes, results]);

  const totalPages = Math.max(1, Math.ceil(activeBytes.length / PAGE));
  const safePage = Math.min(page, totalPages - 1);
  const sliceStart = safePage * PAGE;
  const slice = activeBytes.subarray(sliceStart, sliceStart + PAGE);

  const rows = useMemo(() => {
    const out: { offset: number; chunk: Uint8Array }[] = [];
    for (let i = 0; i < slice.length; i += 16) {
      out.push({ offset: sliceStart + i, chunk: slice.subarray(i, i + 16) });
    }
    return out;
  }, [slice, sliceStart]);

  return (
    <section className="panel">
      <div className="sec-head">
        <div>
          <p className="sec-label lbl"><b>06b</b> / Byte inspector</p>
          <h2 className="glitch">Distribution &amp; Hex / Bitstream</h2>
        </div>
        <div className="compare-tabs">
          <button type="button" className={"chip" + (tab === "hist" ? " on" : "")} onClick={() => setTab("hist")}>
            256-byte histogram
          </button>
          <button type="button" className={"chip" + (tab === "hex" ? " on" : "")} onClick={() => setTab("hex")}>
            Hex &amp; bitstream
          </button>
        </div>
      </div>

      {tab === "hist" ? (
        <div className="hist-wrap">
          <div className="hist-meta lbl">
            <span>Printable ASCII: {byteStats.printablePct}% · Whitespace: {byteStats.whitespacePct}% · High bytes (0x80–0xFF): {byteStats.highPct}%</span>
            <span>
              {hoverByte !== null
                ? `Byte 0x${hoverByte.toString(16).toUpperCase().padStart(2, "0")} (${symLabel(hoverByte)}): ${freq[hoverByte]} (${((freq[hoverByte] / Math.max(1, bytes.length)) * 100).toFixed(2)}%)`
                : "Hover any bar for exact byte count"}
            </span>
            {selectedByte !== null && (
              <span className="lbl">
                Selected 0x{selectedByte.toString(16).toUpperCase().padStart(2, "0")} ({symLabel(selectedByte)}) · code {codes[selectedByte] || "—"} · click bar again to clear
              </span>
            )}
          </div>
          <div className="hist-bars" role="img" aria-label="256-byte frequency histogram">
            {Array.from({ length: 256 }, (_, b) => {
              const c = freq[b];
              const hPct = c ? Math.max(2, (c / maxFreq) * 100) : 0;
              const isSelected = selectedByte === b;
              return (
                <div
                  key={b}
                  className={"hist-col" + (hoverByte === b ? " on" : "") + (isSelected ? " selected" : "")}
                  onMouseEnter={() => setHoverByte(b)}
                  onMouseLeave={() => setHoverByte(null)}
                  onClick={() => setSelectedByte((cur) => (cur === b ? null : b))}
                >
                  <i style={{ height: `${hPct}%` }} />
                </div>
              );
            })}
          </div>
          <div className="hist-axis lbl">
            <span>0x00 (NUL)</span>
            <span>0x20 (space)</span>
            <span>0x41 (A)</span>
            <span>0x61 (a)</span>
            <span>0x7F (DEL)</span>
            <span>0xFF</span>
          </div>
        </div>
      ) : (
        <div className="hex-wrap">
          <div className="hex-toolbar">
            <div className="compare-tabs">
              {["Original", ...results.map((r) => r.algo)].map((s) => (
                <button
                  key={s}
                  type="button"
                  className={"chip" + (source === s ? " on" : "")}
                  onClick={() => { setSource(s); setPage(0); }}
                >
                  {s}
                </button>
              ))}
            </div>
            <div className="compare-tabs">
              <button type="button" className={"chip" + (viewMode === "hex" ? " on" : "")} onClick={() => setViewMode("hex")}>
                Hex + ASCII
              </button>
              <button type="button" className={"chip" + (viewMode === "bits" ? " on" : "")} onClick={() => setViewMode("bits")}>
                Binary bits
              </button>
            </div>
          </div>

          <div className="hex-pager lbl">
            <span>
              {source} · {fmtBytes(activeBytes.length)} · Showing bytes {sliceStart}–{Math.max(sliceStart, sliceStart + slice.length - 1)}
            </span>
            <div className="compare-tabs">
              <button type="button" className="chip" disabled={safePage <= 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
                Prev 256 B
              </button>
              <span className="lbl">Page {safePage + 1} / {totalPages}</span>
              <button type="button" className="chip" disabled={safePage >= totalPages - 1} onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}>
                Next 256 B
              </button>
            </div>
          </div>

          <div className="hex-dump">
            {rows.map((row) => (
              <div key={row.offset} className="hex-row">
                <span className="hex-off">{row.offset.toString(16).toUpperCase().padStart(6, "0")}</span>
                {viewMode === "hex" ? (
                  <>
                    <span className="hex-bytes">
                      {Array.from(row.chunk, (b, i) => (
                        <>
                          <span
                            key={i}
                            className={"hex-cell" + (selectedByte === b ? " selected" : "")}
                            title={symLabel(b)}
                          >
                            {b.toString(16).toUpperCase().padStart(2, "0")}
                          </span>
                          {i < row.chunk.length - 1 && " "}
                        </>
                      ))}
                    </span>
                    <span className="hex-ascii">
                      {Array.from(row.chunk, (b, i) => (
                        <>
                          <span
                            key={i}
                            className={"hex-cell" + (selectedByte === b ? " selected" : "")}
                            title={symLabel(b)}
                          >
                            {b >= 32 && b < 127 ? String.fromCharCode(b) : "·"}
                          </span>
                          {i < row.chunk.length - 1 && " "}
                        </>
                      ))}
                    </span>
                  </>
                ) : (
                  <span className="hex-bits">
                    {Array.from(row.chunk, (b, i) => (
                      <>
                        <span
                          key={i}
                          className={"hex-cell" + (selectedByte === b ? " selected" : "")}
                          title={symLabel(b)}
                        >
                          {b.toString(2).padStart(8, "0")}
                        </span>
                        {i < row.chunk.length - 1 && " "}
                      </>
                    ))}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
