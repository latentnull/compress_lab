"use client";
import { useEffect, useRef, useState } from "react";
import FitTitle from "@/components/FitTitle";
import { SAMPLES, enc, useLab } from "@/lib/labStore";

export default function Start() {
  const { process, onFiles, uploadError, error } = useLab();
  const [text, setText] = useState("");
  const [liveText, setLiveText] = useState(false);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // Live mode re-runs the analysis as you type, but stays on this page.
  useEffect(() => {
    if (!liveText || !text) return;
    const t = window.setTimeout(() => { void process(enc(text), "live-text.txt", { stay: true }); }, 260);
    return () => window.clearTimeout(t);
  }, [text, liveText, process]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("textarea,input,select")) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "o") { e.preventDefault(); input.current?.click(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= SAMPLES.length) { const s = SAMPLES[n - 1]; void process(s.make(), s.name); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [process]);

  return (
    <main className="start">
      <section className="start-hero">
        <div className="fit-box"><FitTitle lines={["Compression", "Lab"]} dot="." /></div>
        <p className="start-sub">
          Compare eight lossless algorithms on your own file, then watch how each one works.
          Everything runs in this browser tab.
        </p>
      </section>

      <section className="start-input" aria-label="Choose input">
        <label
          className={"drop" + (drag ? " drag" : "")}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); void onFiles(e.dataTransfer.files); }}
        >
          <input ref={input} type="file" multiple hidden onChange={(e) => { void onFiles(e.target.files); e.target.value = ""; }} />
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" aria-hidden><path d="M12 16V4M7 9l5-5 5 5M4 20h16" /></svg>
          <strong>Drop a file or browse</strong>
          <span>Up to 25 MB, or 500 MB in streaming mode. Several files open in Formats.</span>
        </label>
        {(uploadError || error) && <p className="error" role="alert">{uploadError || error}</p>}

        <div className="start-block">
          <h2 className="start-h">Or try a sample</h2>
          <div className="samples">
            {SAMPLES.map((s, i) => (
              <button key={s.label} className="sample" onClick={() => { void process(s.make(), s.name); }}>
                <span className="sample-name">{s.label}</span>
                <kbd>{i + 1}</kbd>
              </button>
            ))}
          </div>
        </div>

        <div className="start-block">
          <div className="start-row">
            <h2 className="start-h">Or type some text</h2>
            <label className="check">
              <input type="checkbox" checked={liveText} onChange={(e) => setLiveText(e.target.checked)} />
              Update as I type
            </label>
          </div>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} placeholder="Paste or type anything" />
          <button className="pill dark" disabled={!text} onClick={() => { void process(enc(text), "typed-text.txt"); }}>
            Compress text
          </button>
        </div>
      </section>
    </main>
  );
}
