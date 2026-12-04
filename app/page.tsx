"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnalysisPayload, ProgressInfo } from "@/lib/analysisTypes";
import { runAnalysisInWorker } from "@/lib/workerClient";
import { AlgoResult, isCompressedName, symLabel } from "@/lib/compress";
import { zipSync } from "fflate";
import { fmtBytes as fmt } from "@/lib/analyze";
import { Item } from "@/lib/formats";
import FormatCatalog from "@/components/FormatCatalog";
import HuffmanTree from "@/components/HuffmanTree";
import FormatLab from "@/components/FormatLab";
import FitTitle from "@/components/FitTitle";
import LzssVisualizer from "@/components/LzssVisualizer";
import BwtVisualizer from "@/components/BwtVisualizer";
import CompareTwoFiles from "@/components/CompareTwoFiles";
import ByteInspector from "@/components/ByteInspector";
import DecompressInspector, { isInspectableArchive } from "@/components/DecompressInspector";
import ReportExporter from "@/components/ReportExporter";
import DeflateSweepChart from "@/components/DeflateSweepChart";
import StreamCompressor, { STREAM_MAX } from "@/components/StreamCompressor";
import { toast } from "@/components/Toast";

const MAX = 25 * 1024 * 1024;
const enc = (s: string) => new TextEncoder().encode(s);

const SAMPLES: { label: string; name: string; make: () => Uint8Array }[] = [
  { label: "ABRACADABRA", name: "abracadabra.txt", make: () => enc("ABRACADABRA") },
  { label: "Repeated text", name: "repeated.txt", make: () => enc("Data structures make compression possible. ".repeat(200)) },
  { label: "One letter", name: "same-letter.txt", make: () => enc("a".repeat(5000)) },
  { label: "Random bytes", name: "random.bin", make: () => crypto.getRandomValues(new Uint8Array(8000)) },
];

const ms = (n: number) => (n < 1 ? "<1 ms" : `${n.toFixed(n < 10 ? 1 : 0)} ms`);

export default function Home() {
  const [data, setData] = useState<AnalysisPayload | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ProgressInfo>({ stage: "Starting", pct: 0 });
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [liveText, setLiveText] = useState(true);
  const [drag, setDrag] = useState(false);
  const [multi, setMulti] = useState<Item[] | null>(null);
  const [streamFile, setStreamFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState("");
  const [inspectFile, setInspectFile] = useState<{ name: string; bytes: Uint8Array; seq: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => { abortRef.current?.abort(); };
  }, []);

  useEffect(() => {
    if (!liveText || !text) return;
    const timer = window.setTimeout(() => {
      void process(enc(text), "live-text.txt");
    }, 260);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, liveText]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = !!target.closest("textarea,input,select");
      if (typing) return;
      if (e.ctrlKey || e.metaKey) {
        if (e.key === "o" || e.key === "O") {
          e.preventDefault();
          input.current?.click();
        }
        return;
      }
      if (e.key === "Escape") {
        if (busy) { cancelJob(); }
        else { setData(null); setMulti(null); setStreamFile(null); setError(""); }
        return;
      }
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= SAMPLES.length) {
        const s = SAMPLES[n - 1];
        void process(s.make(), s.name);
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [busy]);

  const formatFiles = useMemo(
    () => (data ? [{ name: data.name, bytes: data.bytes }] : []),
    [data],
  );

  const process = async (bytes: Uint8Array, name: string) => {
    if (bytes.length > MAX) { setError("Files are limited to 25 MB."); return; }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setUploadError("");
    setStreamFile(null);
    setBusy(true);
    setProgress({ stage: "Starting worker", pct: 2 });
    setError("");
    setMulti(null);

    try {
      const payload = await runAnalysisInWorker(
        bytes,
        name,
        (p) => setProgress(p),
        controller.signal,
      );
      if (!controller.signal.aborted) {
        setData(payload);
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      setError("Something went wrong while compressing: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      if (abortRef.current === controller) {
        setBusy(false);
      }
    }
  };

  const cancelJob = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
  };

  const onFiles = async (list?: FileList | null) => {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    const totalSize = files.reduce((n, f) => n + f.size, 0);
    if (files.length === 1 && files[0].size > MAX) {
      if (files[0].size > STREAM_MAX) {
        setUploadError("Files are limited to 500 MB in streaming mode.");
        return;
      }
      setUploadError("");
      setError("");
      setData(null);
      setMulti(null);
      setStreamFile(files[0]);
      document.getElementById("results")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (totalSize > MAX) { setUploadError("Batch multi-file uploads are limited to 25 MB total."); return; }
    setUploadError("");
    setStreamFile(null);
    if (files.length === 1) {
      const bytes = new Uint8Array(await files[0].arrayBuffer());
      const name = files[0].name;
      if (isCompressedName(name) || isInspectableArchive(name)) {
        setInspectFile({ name, bytes, seq: Date.now() });
      }
      if (isCompressedName(name)) {
        document.getElementById("decompress")?.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      void process(bytes, name);
      return;
    }
    const items = await Promise.all(files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
    setError(""); setData(null); setMulti(items);
  };

  const download = (r: AlgoResult) => {
    const url = URL.createObjectURL(new Blob([r.data as BlobPart]));
    const a = document.createElement("a");
    a.href = url; a.download = `${data!.name}.${r.ext}`; a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("success", `Downloaded ${data!.name}.${r.ext}`);
  };

  const downloadAll = () => {
    if (!data) return;
    const obj: Record<string, Uint8Array> = {};
    for (const r of data.results) {
      obj[`${data.name}.${r.ext}`] = r.data;
    }
    const zip = zipSync(obj, { level: 9 });
    const url = URL.createObjectURL(new Blob([zip as BlobPart]));
    const a = document.createElement("a");
    a.href = url; a.download = `${data.name}-all-results.zip`; a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("success", `Downloaded ${data.name}-all-results.zip`);
  };

  const best = data ? data.results.reduce((a, b) => (b.data.length < a.data.length ? b : a)) : null;
  const gain = !!data && !!best && best.data.length < data.size;

  return (
    <main className="wrap" id="top">
      <section className="hero">
        <div className="hero-l">
          <p className="sec-label lbl"><b>01</b> / Compression lab</p>
          <div className="hero-content">
            <FitTitle lines={["Compression", "Lab"]} dot="." />
            <p className="sub">Compress. Compare. Understand.</p>
            <div className="cta">
              <button className="pill dark" onClick={() => input.current?.click()}>Choose a file</button>
              <button className="pill light" onClick={() => { void process(enc("ABRACADABRA"), "abracadabra.txt"); }}>Try ABRACADABRA</button>
            </div>
          </div>
        </div>
      </section>

      <section className="upload-panel" id="upload">
        <div className="upload-title">
          <p className="sec-label lbl"><b>02</b> / Add files</p>
          <h2>Drop a file.</h2>
        </div>
        <label
          className={"drop" + (drag ? " drag" : "")}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); void onFiles(e.dataTransfer.files); }}
        >
          <input ref={input} type="file" multiple hidden onChange={(e) => { void onFiles(e.target.files); e.target.value = ""; }} />
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" aria-hidden><path d="M12 16V4M7 9l5-5 5 5M4 20h16" /></svg>
          <strong>Drop or browse</strong>
          <span>Up to 25 MB (or up to 500 MB streaming)</span>
        </label>
        {uploadError && <p className="error" role="alert">{uploadError}</p>}
      </section>

      <section className="panel lab" id="lab">
        <div>
          <div className="sec-head"><h2 className="glitch">Samples</h2></div>
          <div className="rec-head lbl"><span>No.</span><span>Record</span><span /></div>
          {SAMPLES.map((s, i) => (
            <button key={s.label} className="rec" onClick={() => { void process(s.make(), s.name); }}>
              <span className="n">{String(i + 1).padStart(2, "0")}</span>
              <span className="name">{s.label}</span>
              <span className="go" aria-hidden>↗</span>
            </button>
          ))}
        </div>
        <div>
          <div className="sec-head">
            <h2 className="glitch">Text input</h2>
            <label className="check lbl">
              <input type="checkbox" checked={liveText} onChange={(e) => setLiveText(e.target.checked)} />
              Live update
            </label>
          </div>
          <div className="txt-box">
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} placeholder="Type or paste text to see compression update live" />
            <button className="pill dark" disabled={!text} onClick={() => { void process(enc(text), "typed-text.txt"); }}>Compress text</button>
          </div>
        </div>
      </section>

      <DecompressInspector
        key={inspectFile ? `${inspectFile.name}:${inspectFile.seq}` : "empty-inspector"}
        initialFile={inspectFile}
        onSendToLab={(bytes, name) => {
          void process(bytes, name);
          document.getElementById("results")?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
      />

      <div id="results">
        {error && <p className="error" role="alert">{error}</p>}
        {busy && (
          <div className="worker-progress" role="status">
            <div className="worker-progress-top">
              <span className="lbl live">{progress.stage} ({progress.pct}%)</span>
              <button type="button" className="chip" onClick={cancelJob}>Cancel</button>
            </div>
            <div className="bar"><i style={{ width: `${progress.pct}%` }} /></div>
          </div>
        )}

        {streamFile && <StreamCompressor file={streamFile} onClear={() => setStreamFile(null)} />}

        {multi && <FormatLab key={multi.map((f) => `${f.name}:${f.bytes.length}`).join("|")} files={multi} />}

        {data && best && (
          <>
            <section className="panel summary">
              <div><span className="k">File</span><b className="v name">{data.name}</b><small>{data.info.label}</small></div>
              <div><span className="k">Original size</span><b className="v">{fmt(data.size)}</b></div>
              <div><span className="k">Best result</span><b className="v">{gain ? fmt(best.data.length) : "No gain"}</b><small>{best.algo}</small></div>
              <div><span className="k">Compression ratio</span><b className="v">{best.ratio.toFixed(2)} : 1</b><small>{gain ? `${best.saved.toFixed(1)}% smaller` : "Output is not smaller"}</small></div>
            </section>

            <section className="panel">
              <div className="sec-head">
                <div>
                  <p className="sec-label lbl"><b>03</b> / Comparison</p>
                  <h2 className="glitch">Comparison</h2>
                </div>
                <div style={{ display: "flex", gap: "0.6rem", alignItems: "center", flexWrap: "wrap" }}>
                  <ReportExporter data={data} />
                  <button type="button" className="chip" onClick={downloadAll}>Download all (.zip)</button>
                </div>
              </div>
              <div className="scroll">
                <table>
                  <thead>
                    <tr><th>Method</th><th>Size vs original</th><th>Compressed</th><th>Ratio</th><th>Saved</th><th>Compress</th><th>Decompress</th><th>Lossless</th><th /></tr>
                  </thead>
                  <tbody>
                    {data.results.map((r) => {
                      const pct = data.size ? (r.data.length / data.size) * 100 : 0;
                      return (
                        <tr key={r.algo} className={r === best && gain ? "best" : ""}>
                          <td><b>{r.algo}</b>{r.algo === "Deflate" && <small className="lib"> fflate</small>}{r === best && gain && <em className="tag">best</em>}</td>
                          <td className="barcell">
                            <div className="bar"><i className={pct > 100 ? "over" : ""} style={{ width: Math.min(pct, 100) + "%" }} /></div>
                            <small>{pct.toFixed(0)}%</small>
                          </td>
                          <td>{fmt(r.data.length)}</td>
                          <td>{r.ratio.toFixed(2)} : 1</td>
                          <td className={r.saved < 0 ? "neg" : ""}>{r.saved.toFixed(1)}%</td>
                          <td>{ms(r.encMs)}</td>
                          <td>{ms(r.decMs)}</td>
                          <td>{r.lossless ? "Verified" : "Mismatch"}</td>
                          <td><button className="chip" onClick={() => download(r)}>Download .{r.ext}</button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <DeflateSweepChart sweep={data.sweep} originalSize={data.size} />
            </section>

            <FormatLab key={`${data.name}:${data.size}`} files={formatFiles} />

            <section className="panel two">
              <div>
                <p className="sec-label lbl"><b>05</b> / Analysis</p>
                <h2 className="glitch" style={{ marginBottom: "1.2rem" }}>File analysis</h2>
                <dl>
                  <dt>Detected type</dt><dd>{data.info.label}</dd>
                  <dt>Distinct byte values</dt><dd>{data.unique} of 256</dd>
                  <dt>Entropy</dt><dd>{data.entropy.toFixed(2)} bits per byte (8 means random)</dd>
                  <dt>Symbol-coding limit</dt><dd>≈ {fmt(Math.ceil((data.entropy * data.size) / 8))} using byte frequencies alone</dd>
                </dl>
                <p className="tip">{data.info.tip}</p>
              </div>
              <div>
                <p className="sec-label lbl"><b>06</b> / Symbols</p>
                <h2 className="glitch" style={{ marginBottom: "1.2rem" }}>Most frequent symbols</h2>
                <table className="small">
                  <thead><tr><th>Symbol</th><th>Count</th><th>Share</th><th>Huffman code</th></tr></thead>
                  <tbody>
                    {data.rows.map((r) => (
                      <tr key={r.byte}>
                        <td><code>{symLabel(r.byte)}</code></td><td>{r.freq}</td><td>{r.pct.toFixed(1)}%</td>
                        <td><code className="bits">{r.code}</code></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <ByteInspector bytes={data.bytes} freq={data.freq} results={data.results} />

            {data.root && (
              <section className="panel">
                <p className="sec-label lbl"><b>07</b> / Tree</p>
                <h2 className="glitch" style={{ marginBottom: "0.6rem" }}>Huffman tree</h2>
                <p className="note">{data.simplified ? `Top 12 of ${data.unique} symbols` : `${data.unique} symbols`}</p>
                <div className="two tree-row">
                  <ol className="steps" start={0}>
                    {data.steps.length === 0 && <li>One symbol (code 0).</li>}
                    {data.steps.slice(0, 20).map((s, i) => <li key={i}>{s}</li>)}
                    {data.steps.length > 20 && <li>…and {data.steps.length - 20} more merges</li>}
                  </ol>
                  <HuffmanTree root={data.root} richSteps={data.richSteps} />
                </div>
              </section>
            )}

            <LzssVisualizer bytes={data.bytes} tokens={data.lzssTokens} />

            <BwtVisualizer bytes={data.bytes} />

            <CompareTwoFiles key={`${data.name}:${data.size}`} primary={data} />
          </>
        )}
        {!data && !streamFile && !multi && !busy && !error && (
          <div className="empty-state" role="status" aria-label="Empty state">
            <div className="empty-body">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </svg>
              <h2>Drop a file or try a sample</h2>
              <p>Compression runs entirely in your browser — nothing is uploaded.</p>
              <div className="empty-actions">
                <button className="pill dark" onClick={() => input.current?.click()}>Choose a file</button>
                <button className="pill light" onClick={() => { void process(enc("ABRACADABRA"), "abracadabra.txt"); }}>Try ABRACADABRA</button>
              </div>
            </div>
          </div>
        )}
      </div>

      <FormatCatalog />

      <section className="panel methods" id="info">
        <p className="sec-label lbl"><b>09</b> / Methods</p>
        <div className="method-list">
          <span>RLE</span><span>Huffman</span><span>LZSS</span><span>LZW</span><span>BWT+MTF</span><span>Deflate</span><span>GZIP</span>
        </div>
      </section>
      <p className="foot lbl"><span>File Compression Lab</span></p>
    </main>
  );
}
