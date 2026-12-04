"use client";
import { DeflateLevelPoint } from "@/lib/compress";
import { fmtBytes } from "@/lib/analyze";

export default function DeflateSweepChart({
  sweep,
  originalSize,
}: {
  sweep: DeflateLevelPoint[];
  originalSize: number;
}) {
  if (!sweep.length) return null;
  const minSize = Math.min(...sweep.map((p) => p.size));
  const maxSize = Math.max(...sweep.map((p) => p.size), 1);

  return (
    <div className="sweep-box">
      <div className="sweep-head">
        <span className="lbl">Deflate level 1–9 sweep (size vs speed)</span>
        <span className="lbl">Smallest: {fmtBytes(minSize)}</span>
      </div>
      <div className="sweep-grid">
        {sweep.map((p) => {
          const pctOfOrig = originalSize ? (p.size / originalSize) * 100 : 100;
          const relHeight = maxSize > minSize
            ? 35 + ((p.size - minSize) / (maxSize - minSize)) * 65
            : 100;
          const isBest = p.size === minSize;
          return (
            <div key={p.level} className={"sweep-col" + (isBest ? " best" : "")}>
              <div className="sweep-bar-wrap" title={`Level ${p.level}: ${fmtBytes(p.size)} (${p.saved.toFixed(1)}% saved, ${p.ms.toFixed(1)} ms)`}>
                <i style={{ height: `${Math.min(100, relHeight)}%` }} />
              </div>
              <b className="sweep-lvl">L{p.level}</b>
              <small className="lbl">{pctOfOrig.toFixed(0)}%</small>
              <small className="lbl">{p.ms < 1 ? "<1ms" : `${p.ms.toFixed(0)}ms`}</small>
            </div>
          );
        })}
      </div>
    </div>
  );
}
