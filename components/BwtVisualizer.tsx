"use client";
import { useMemo, useState } from "react";
import { bwtInspect } from "@/lib/compress";

export default function BwtVisualizer({ bytes }: { bytes: Uint8Array }) {
  const [windowLen, setWindowLen] = useState(16);
  const stage = useMemo(() => bwtInspect(bytes, windowLen), [bytes, windowLen]);

  if (!bytes.length) return null;

  return (
    <section className="panel">
      <div className="sec-head">
        <div>
          <p className="sec-label lbl"><b>07c</b> / Block transform pipeline</p>
          <h2 className="glitch">BWT → MTF → RLE stages</h2>
        </div>
        <label className="tree-scrub">
          <span className="lbl">Preview slice: {stage.sampleLength} B</span>
          <input
            type="range"
            min={4}
            max={Math.min(24, Math.max(4, bytes.length))}
            value={Math.min(windowLen, Math.max(4, bytes.length))}
            onChange={(e) => setWindowLen(+e.target.value)}
          />
        </label>
      </div>
      <p className="note top0">
        BWT sorts cyclic rotations to group identical contexts in the last column <code>L</code>. Move-to-Front then turns repeated bytes into <code>0</code>s ({stage.fullSliceZeroPct.toFixed(1)}% zeros over the first {Math.min(bytes.length, 4096)} B), which RLE + Huffman pack tightly.
      </p>

      <div className="bwt-grid">
        <div className="bwt-card">
          <p className="lbl">1 · Sorted cyclic rotations (last col L = &quot;{stage.lastColumn}&quot;, primary #{stage.primary})</p>
          <div className="bwt-matrix">
            {stage.rotations.map((r, i) => (
              <div key={i} className={"bwt-row" + (r.isPrimary ? " primary" : "")}>
                <span className="bwt-idx">{String(i).padStart(2, "0")}</span>
                <span className="bwt-body">{r.row.slice(0, -1)}</span>
                <span className="bwt-last">{r.lastChar}</span>
                {r.isPrimary && <span className="tag">primary</span>}
              </div>
            ))}
          </div>
        </div>

        <div className="bwt-card">
          <p className="lbl">2 · Move-to-Front indices (0 = same as front)</p>
          <div className="lzss-stream">
            {stage.mtf.map((v, i) => (
              <span key={i} className={"lzss-tok" + (v === 0 ? " match" : " lit")}>{v}</span>
            ))}
          </div>
          <p className="lbl" style={{ marginTop: "1rem" }}>3 · RLE (count × MTF value)</p>
          <div className="lzss-stream">
            {stage.rlePairs.map((p, i) => (
              <span key={i} className={"lzss-tok" + (p.count > 1 ? " match" : " lit")}>
                {p.count}×{p.value}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
