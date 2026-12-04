"use client";
import { useState } from "react";
import { AnalysisPayload } from "@/lib/analysisTypes";
import { runAnalysisInWorker } from "@/lib/workerClient";
import { fmtBytes } from "@/lib/analyze";

export default function CompareTwoFiles({ primary }: { primary: AnalysisPayload }) {
  const [secondary, setSecondary] = useState<AnalysisPayload | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [drag, setDrag] = useState(false);

  const loadSecond = async (file: File) => {
    if (file.size > 25 * 1024 * 1024) {
      setErr("Comparison files are limited to 25 MB.");
      return;
    }
    setBusy(true);
    setErr("");
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const res = await runAnalysisInWorker(bytes, file.name);
      setSecondary(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const bestOf = (d: AnalysisPayload) => d.results.reduce((a, b) => (b.data.length < a.data.length ? b : a));
  const bestA = bestOf(primary);
  const bestB = secondary ? bestOf(secondary) : null;

  return (
    <section className="panel">
      <div className="sec-head">
        <div>
          <p className="sec-label lbl"><b>07d</b> / Side-by-side comparison</p>
          <h2 className="glitch">Compare against another file</h2>
        </div>
        {secondary && (
          <button type="button" className="chip" onClick={() => setSecondary(null)}>
            Clear File B
          </button>
        )}
      </div>

      {!secondary ? (
        <>
          <label
            className={"format-file-drop" + (drag ? " drag" : "")}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void loadSecond(f);
            }}
          >
            <input
              type="file"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void loadSecond(f);
              }}
            />
            <span>{busy ? "Analysing File B…" : `Drop a second file to compare against ${primary.name}`}</span>
            <span className="pill dark">{busy ? "Working…" : "Choose File B"}</span>
          </label>
          {err && <p className="error" role="alert">{err}</p>}
        </>
      ) : (
        <>
          <div className="summary">
            <div><span className="k">File A</span><b className="v name">{primary.name}</b><small>{fmtBytes(primary.size)} · {primary.entropy.toFixed(2)} b/B · Best: {bestA.algo}</small></div>
            <div><span className="k">File B</span><b className="v name">{secondary.name}</b><small>{fmtBytes(secondary.size)} · {secondary.entropy.toFixed(2)} b/B · Best: {bestB!.algo}</small></div>
            <div><span className="k">Entropy delta</span><b className="v">{(secondary.entropy - primary.entropy >= 0 ? "+" : "") + (secondary.entropy - primary.entropy).toFixed(2)}</b><small>bits/byte (B − A)</small></div>
            <div><span className="k">Best saved diff</span><b className="v">{(bestB!.saved - bestA.saved >= 0 ? "+" : "") + (bestB!.saved - bestA.saved).toFixed(1)}%</b><small>{bestB!.saved >= bestA.saved ? "File B more compressible" : "File A more compressible"}</small></div>
          </div>

          <div className="scroll" style={{ marginTop: "1.4rem" }}>
            <table className="small">
              <thead>
                <tr>
                  <th>Method</th>
                  <th>{primary.name} (size / saved)</th>
                  <th>{secondary.name} (size / saved)</th>
                  <th>Ratio A vs B</th>
                </tr>
              </thead>
              <tbody>
                {primary.results.map((ra, i) => {
                  const rb = secondary.results[i];
                  return (
                    <tr key={ra.algo}>
                      <td><b>{ra.algo}</b></td>
                      <td>{fmtBytes(ra.data.length)} ({ra.saved.toFixed(1)}%)</td>
                      <td>{fmtBytes(rb.data.length)} ({rb.saved.toFixed(1)}%)</td>
                      <td>{ra.ratio.toFixed(2)}:1 vs {rb.ratio.toFixed(2)}:1</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
