"use client";
import { useRef, useState } from "react";

export default function ImageCompareSlider({
  origUrl,
  previewUrl,
  origDims,
  outDims,
}: {
  origUrl: string;
  previewUrl: string;
  origDims?: { w: number; h: number };
  outDims?: { w: number; h: number };
}) {
  const [split, setSplit] = useState(50);
  const [mode, setMode] = useState<"slider" | "side">("slider");
  const [zoom, setZoom] = useState(1);
  const stageRef = useRef<HTMLDivElement>(null);

  const updateFromClientX = (clientX: number) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width) return;
    const pct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    setSplit(pct);
  };

  return (
    <div className="compare-wrap">
      <div className="compare-bar">
        <div className="compare-tabs">
          <button
            type="button"
            className={"chip" + (mode === "slider" ? " on" : "")}
            onClick={() => setMode("slider")}
          >
            Split slider
          </button>
          <button
            type="button"
            className={"chip" + (mode === "side" ? " on" : "")}
            onClick={() => setMode("side")}
          >
            Side by side
          </button>
          <button
            type="button"
            className={"chip" + (zoom === 2 ? " on" : "")}
            onClick={() => setZoom((z) => (z === 1 ? 2 : 1))}
          >
            Zoom {zoom}x
          </button>
        </div>
        {(origDims || outDims) && (
          <span className="lbl">
            {origDims ? `${origDims.w}×${origDims.h}` : ""}
            {origDims && outDims ? " → " : ""}
            {outDims ? `${outDims.w}×${outDims.h} px` : ""}
          </span>
        )}
      </div>

      {mode === "side" ? (
        <div className="previews">
          <figure>
            <img src={origUrl} alt="Original" style={{ transform: `scale(${zoom})` }} />
            <figcaption>Original</figcaption>
          </figure>
          <figure>
            <img src={previewUrl} alt="Compressed" style={{ transform: `scale(${zoom})` }} />
            <figcaption>Compressed</figcaption>
          </figure>
        </div>
      ) : (
        <div className="slider-stage-wrap">
          <div
            ref={stageRef}
            className="slider-stage"
            onPointerDown={(e) => {
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              updateFromClientX(e.clientX);
            }}
            onPointerMove={(e) => {
              if (e.buttons === 1) updateFromClientX(e.clientX);
            }}
            role="slider"
            aria-label="Before and after image comparison"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(split)}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") setSplit((s) => Math.max(0, s - 5));
              if (e.key === "ArrowRight") setSplit((s) => Math.min(100, s + 5));
            }}
          >
            <img
              src={previewUrl}
              alt="Compressed"
              className="slider-img"
              style={{ transform: `scale(${zoom})` }}
              draggable={false}
            />
            <div className="slider-clip" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}>
              <img
                src={origUrl}
                alt="Original"
                className="slider-img"
                style={{ transform: `scale(${zoom})` }}
                draggable={false}
              />
            </div>
            <div className="slider-line" style={{ left: `${split}%` }}>
              <span className="slider-knob" aria-hidden>⇄</span>
            </div>
            <span className="slider-badge left lbl">Original</span>
            <span className="slider-badge right lbl">Compressed</span>
          </div>
          <input
            type="range"
            className="slider-range"
            min={0}
            max={100}
            value={Math.round(split)}
            onChange={(e) => setSplit(+e.target.value)}
            aria-label="Split position percentage"
          />
        </div>
      )}
    </div>
  );
}
