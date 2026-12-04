"use client";
import { useEffect, useRef, useState } from "react";
import { fmtBytes } from "@/lib/analyze";

export const STREAM_MAX = 500 * 1024 * 1024;

export default function StreamCompressor({
  file,
  onClear,
}: {
  file: File;
  onClear: () => void;
}) {
  const isGz = file.name.toLowerCase().endsWith(".gz");
  const [algo, setAlgo] = useState<"gzip" | "deflate">("gzip");
  const [busy, setBusy] = useState(false);
  const [readBytes, setReadBytes] = useState(0);
  const [outBlob, setOutBlob] = useState<{ blob: Blob; ext: string; ms: number } | null>(null);
  const [error, setError] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const readBytesRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  const flushReadBytes = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setReadBytes(readBytesRef.current);
  };

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const runStream = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError("");
    setOutBlob(null);
    setReadBytes(0);

    const t0 = performance.now();
    try {
      const hasNative = isGz
        ? typeof DecompressionStream !== "undefined"
        : typeof CompressionStream !== "undefined";

      let doneBytes = 0;
      const meter = new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, ctrl) {
          doneBytes += chunk.byteLength;
          readBytesRef.current = doneBytes;
          if (!rafRef.current) {
            rafRef.current = requestAnimationFrame(() => {
              rafRef.current = null;
              setReadBytes(readBytesRef.current);
            });
          }
          ctrl.enqueue(chunk);
        },
      });

      if (hasNative) {
        const codec = isGz ? new DecompressionStream("gzip") : new CompressionStream(algo);
        const piped = file.stream()
          .pipeThrough(meter, { signal: controller.signal })
          .pipeThrough(codec as unknown as TransformStream<Uint8Array, Uint8Array>);
        const chunks: Uint8Array[] = [];
        const reader = piped.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) chunks.push(value);
        }
        const blob = new Blob(chunks as BlobPart[]);
        const ext = isGz ? "restored" : algo === "gzip" ? "gz" : "deflate";
        flushReadBytes();
        setOutBlob({ blob, ext, ms: performance.now() - t0 });
      } else {
        // Fallback using fflate streaming classes when native CompressionStream is unavailable
        const { Gzip, Gunzip, Deflate } = await import("fflate");
        const chunks: Uint8Array[] = [];
        const stream = isGz
          ? new Gunzip((c) => chunks.push(c))
          : algo === "gzip"
            ? new Gzip({ level: 6 }, (c) => chunks.push(c))
            : new Deflate({ level: 6 }, (c) => chunks.push(c));
        const reader = file.stream().getReader();
        for (;;) {
          if (controller.signal.aborted) throw new DOMException("Aborted", "AbortError");
          const { done, value } = await reader.read();
          if (done) {
            stream.push(new Uint8Array(0), true);
            break;
          }
          if (value) {
            doneBytes += value.byteLength;
            readBytesRef.current = doneBytes;
            if (!rafRef.current) {
              rafRef.current = requestAnimationFrame(() => {
                rafRef.current = null;
                setReadBytes(readBytesRef.current);
              });
            }
            stream.push(value, false);
          }
        }
        const blob = new Blob(chunks as BlobPart[]);
        const ext = isGz ? "restored" : algo === "gzip" ? "gz" : "deflate";
        flushReadBytes();
        setOutBlob({ blob, ext, ms: performance.now() - t0 });
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (abortRef.current === controller) setBusy(false);
    }
  };

  const download = () => {
    if (!outBlob) return;
    const url = URL.createObjectURL(outBlob.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = isGz ? file.name.replace(/\.gz$/i, "") : `${file.name}.${outBlob.ext}`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const pct = file.size ? Math.min(100, Math.round((readBytes / file.size) * 100)) : 0;

  return (
    <section className="panel format-panel">
      <div className="format-head">
        <div>
          <p className="sec-label lbl"><b>02c</b> / Large-file streaming mode (&gt; 25 MB, up to 500 MB)</p>
          <h2>{file.name} ({fmtBytes(file.size)})</h2>
        </div>
        <button type="button" className="chip" onClick={onClear}>Clear</button>
      </div>
      <p className="note top0">
        Files over 25 MB switch to chunked streaming via <code>{isGz ? "DecompressionStream" : "CompressionStream"}</code> (with <code>fflate</code> fallback) so the browser stays responsive.
      </p>

      <div className="opts">
        {!isGz && (
          <label>Stream format
            <select value={algo} onChange={(e) => setAlgo(e.target.value as "gzip" | "deflate")} disabled={busy}>
              <option value="gzip">GZIP (.gz)</option>
              <option value="deflate">Deflate (.deflate)</option>
            </select>
          </label>
        )}
        <button type="button" className="pill dark" disabled={busy} onClick={() => { void runStream(); }}>
          {busy ? `Streaming… ${pct}%` : isGz ? "Decompress stream" : "Compress stream"}
        </button>
        {busy && (
          <button type="button" className="chip" onClick={() => abortRef.current?.abort()}>
            Cancel
          </button>
        )}
      </div>

      {busy && (
        <div className="bar" style={{ marginTop: "1rem" }}>
          <i style={{ width: `${pct}%` }} />
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {outBlob && (
        <div className="fresult">
          <div className="summary">
            <div><span className="k">Input</span><b className="v">{fmtBytes(file.size)}</b></div>
            <div><span className="k">Output</span><b className="v">{fmtBytes(outBlob.blob.size)}</b></div>
            <div><span className="k">Ratio</span><b className="v">{(file.size / Math.max(1, outBlob.blob.size)).toFixed(2)} : 1</b></div>
            <div><span className="k">Elapsed</span><b className="v">{outBlob.ms.toFixed(0)} ms</b></div>
          </div>
          <button type="button" className="pill light" onClick={download}>
            Download {isGz ? file.name.replace(/\.gz$/i, "") : `${file.name}.${outBlob.ext}`}
          </button>
        </div>
      )}
    </section>
  );
}
