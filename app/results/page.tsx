"use client";
import { zipSync } from "fflate";
import { useLab } from "@/lib/labStore";
import { AlgoResult, symLabel } from "@/lib/compress";
import { fmtBytes as fmt } from "@/lib/analyze";
import { PageHead, NeedsFile } from "@/components/PageHead";
import ReportExporter from "@/components/ReportExporter";
import DeflateSweepChart from "@/components/DeflateSweepChart";
import ByteInspector from "@/components/ByteInspector";
import StreamCompressor from "@/components/StreamCompressor";
import { toast } from "@/components/Toast";

const ms = (n: number) => (n < 1 ? "<1 ms" : `${n.toFixed(n < 10 ? 1 : 0)} ms`);

function save(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart]));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("success", `Downloaded ${name}`);
}

export default function Results() {
  const { data, busy, error, streamFile, clearStream } = useLab();

  if (streamFile) {
    return (
      <main>
        <PageHead title="Results" lede="Large files skip the benchmark and stream straight through GZIP or Deflate." />
        <StreamCompressor file={streamFile} onClear={clearStream} />
      </main>
    );
  }

  if (!data) {
    return (
      <main>
        <PageHead title="Results" lede="Six methods run on the same file and every output is decompressed and checked byte for byte." />
        {error ? <p className="error" role="alert">{error}</p>
          : busy ? <div className="needs-file" role="status"><p>Running the benchmark. Progress shows in the bar above.</p></div>
          : <NeedsFile what="Load a file or sample to see how each method compares." />}
      </main>
    );
  }

  const best = data.results.reduce((a, b) => (b.data.length < a.data.length ? b : a));
  const gain = best.data.length < data.size;

  const downloadAll = () => {
    const obj: Record<string, Uint8Array> = {};
    for (const r of data.results) obj[`${data.name}.${r.ext}`] = r.data;
    save(zipSync(obj, { level: 9 }), `${data.name}-all-results.zip`);
  };
  const download = (r: AlgoResult) => save(r.data, `${data.name}.${r.ext}`);

  return (
    <main aria-busy={busy}>
      <PageHead title="Results" lede="Every output was decompressed and checked byte for byte against the original.">
        <ReportExporter data={data} />
        <button type="button" className="chip" onClick={downloadAll}>Download all (.zip)</button>
      </PageHead>

      <section className="summary">
        <div><span className="k">File</span><b className="v name">{data.name}</b><small>{data.info.label}</small></div>
        <div><span className="k">Original size</span><b className="v">{fmt(data.size)}</b></div>
        <div><span className="k">Best result</span><b className="v">{gain ? fmt(best.data.length) : "No gain"}</b><small>{best.algo}</small></div>
        <div><span className="k">Ratio</span><b className="v">{best.ratio.toFixed(2)} : 1</b><small>{gain ? `${best.saved.toFixed(1)}% smaller` : "Output is not smaller"}</small></div>
      </section>

      <section className="panel">
        <h2 className="sub-h">Method comparison</h2>
        <div className="scroll">
          <table>
            <thead>
              <tr><th>Method</th><th>Size vs original</th><th>Compressed</th><th>Ratio</th><th>Saved</th><th>Compress</th><th>Decompress</th><th>Check</th><th /></tr>
            </thead>
            <tbody>
              {data.results.map((r) => {
                const pct = data.size ? (r.data.length / data.size) * 100 : 0;
                const isBest = r === best && gain;
                return (
                  <tr key={r.algo} className={isBest ? "best" : ""}>
                    <td><b>{r.algo}</b>{r.algo === "Deflate" && <small className="lib"> fflate</small>}{isBest && <em className="tag">best</em>}</td>
                    <td className="barcell">
                      <div className="bar"><i className={pct > 100 ? "over" : ""} style={{ width: Math.min(pct, 100) + "%" }} /></div>
                      <small>{pct.toFixed(0)}%</small>
                    </td>
                    <td>{fmt(r.data.length)}</td>
                    <td>{r.ratio.toFixed(2)} : 1</td>
                    <td className={r.saved < 0 ? "neg" : ""}>{r.saved.toFixed(1)}%</td>
                    <td>{ms(r.encMs)}</td>
                    <td>{ms(r.decMs)}</td>
                    <td>{r.lossless ? "Lossless" : "Mismatch"}</td>
                    <td><button className="chip" onClick={() => download(r)}>Download .{r.ext}</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <DeflateSweepChart sweep={data.sweep} originalSize={data.size} />
      </section>

      <section className="panel two">
        <div>
          <h2 className="sub-h">File analysis</h2>
          <dl>
            <dt>Detected type</dt><dd>{data.info.label}</dd>
            <dt>Distinct byte values</dt><dd>{data.unique} of 256</dd>
            <dt>Entropy</dt><dd>{data.entropy.toFixed(2)} bits per byte (8 means random)</dd>
            <dt>Symbol-coding limit</dt><dd>≈ {fmt(Math.ceil((data.entropy * data.size) / 8))} using byte frequencies alone</dd>
          </dl>
          <p className="tip">{data.info.tip}</p>
        </div>
        <div>
          <h2 className="sub-h">Most frequent symbols</h2>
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
    </main>
  );
}
