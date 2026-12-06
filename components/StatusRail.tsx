"use client";
import Link from "next/link";
import { useLab } from "@/lib/labStore";
import { fmtBytes } from "@/lib/analyze";

/** One line under the tabs that says what is loaded, on every page. While a job runs it turns into a progress line. */
export default function StatusRail() {
  const { data, busy, progress, streamFile, multi, cancel, clear } = useLab();

  if (busy) {
    return (
      <div className="rail is-busy" role="status" aria-live="polite">
        <span className="rail-dot" aria-hidden />
        <span className="rail-file">{progress.stage}</span>
        <span className="rail-num">{progress.pct}%</span>
        <button type="button" className="rail-act" onClick={cancel}>Cancel</button>
        <i className="rail-progress" style={{ transform: `scaleX(${progress.pct / 100})` }} aria-hidden />
      </div>
    );
  }

  let label: string | null = null;
  let meta: React.ReactNode = null;
  if (streamFile) {
    label = streamFile.name;
    meta = <>{fmtBytes(streamFile.size)} <span className="rail-mut">streaming mode</span></>;
  } else if (multi) {
    label = multi.length === 1 ? multi[0].name : `${multi.length} files`;
    meta = <span className="rail-mut">batch in Formats</span>;
  } else if (data) {
    const best = data.results.reduce((a, b) => (b.data.length < a.data.length ? b : a));
    const gain = best.data.length < data.size;
    label = data.name;
    meta = (
      <>
        <span className="rail-mut">{fmtBytes(data.size)}</span>
        <span className="rail-sep" aria-hidden />
        <span className="rail-mut">Best</span> {gain ? <>{best.algo} <b>{best.ratio.toFixed(2)} : 1</b></> : "no gain"}
      </>
    );
  }

  if (!label) {
    return (
      <div className="rail is-empty">
        <span className="rail-dot" aria-hidden />
        <span className="rail-mut">No file loaded.</span>
        <Link href="/" className="rail-act">Choose a file</Link>
      </div>
    );
  }

  return (
    <div className="rail">
      <span className="rail-dot on" aria-hidden />
      <span className="rail-file" title={label}>{label}</span>
      <span className="rail-meta">{meta}</span>
      <button type="button" className="rail-act" onClick={clear}>Clear</button>
    </div>
  );
}
