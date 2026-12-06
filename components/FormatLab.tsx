"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { fmtBytes } from "@/lib/analyze";
import { FormatResult, Item, KINDS, Kind, Opts, TEXT_MAX_LEVEL, compressFormat, defaultOpts, kindOf } from "@/lib/formats";
import ImageCompareSlider from "@/components/ImageCompareSlider";
import { toast } from "@/components/Toast";

interface Preset {
  name: string;
  opts: Partial<Opts>;
  builtin?: boolean;
}

const BUILTIN_PRESETS: Preset[] = [
  { name: "Web balanced", builtin: true, opts: { imageFormat: "webp", quality: 75, colors: 64, maxWidth: 1600, bitrate: 96, level: 9, stripMeta: true, optimizeEntries: true,
    textCodec: "brotli", audioCodec: "opus", videoCodec: "avc", videoBitrate: 1500, fontFormat: "woff2", pdfEngine: "ghostscript", gsPreset: "ebook", quantizeMesh: true } },
  { name: "Max shrink", builtin: true, opts: { imageFormat: "avif", quality: 50, colors: 32, maxWidth: 1200, bitrate: 48, level: 11, stripMeta: true, optimizeEntries: true,
    textCodec: "brotli", audioCodec: "opus", videoCodec: "av1", videoBitrate: 700, fontFormat: "woff2", pdfEngine: "ghostscript", gsPreset: "screen", quantizeMesh: true } },
  { name: "Lossless / high", builtin: true, opts: { imageFormat: "png", quality: 95, colors: 256, maxWidth: 0, bitrate: 192, level: 9, stripMeta: false, optimizeEntries: false,
    textCodec: "zstd", audioCodec: "opus", videoCodec: "avc", videoBitrate: 5000, fontFormat: "woff2", pdfEngine: "ghostscript", gsPreset: "prepress", quantizeMesh: false } },
];

const PRESET_KEY = "lab-format-presets-v1";

export default function FormatLab({ files, kindOverride, initialOpts }: {
  files: Item[];
  kindOverride?: Kind;
  initialOpts?: Partial<Opts>;
}) {
  const kind = kindOverride ?? kindOf(files);
  const [o, setO] = useState<Opts>(() => ({ ...defaultOpts, ...initialOpts }));
  const [res, setRes] = useState<FormatResult | null>(null);
  const [previousSize, setPreviousSize] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [customPresets, setCustomPresets] = useState<Preset[]>([]);
  const [presetName, setPresetName] = useState("");
  const [activeAudio, setActiveAudio] = useState<"orig" | "comp">("comp");
  const [presetOpen, setPresetOpen] = useState(true);
  const [flash, setFlash] = useState(false);
  const [pct, setPct] = useState<number | null>(null);
  const requestId = useRef(0);
  const lastSize = useRef<number | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(PRESET_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setCustomPresets(parsed);
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!res) return;
    setFlash(true);
    const t = setTimeout(() => setFlash(false), 600);
    return () => clearTimeout(t);
  }, [res]);

  const set = (p: Partial<Opts>) => {
    requestId.current += 1;
    setBusy(kind !== "video");
    setPct(null);
    setErr("");
    setRes(null);
    setO((current) => ({ ...current, ...p }));
  };

  const applyPreset = (p: Preset) => {
    set(p.opts);
  };

  const savePreset = () => {
    const clean = presetName.trim();
    if (!clean) return;
    const next = [
      ...customPresets.filter((p) => p.name.toLowerCase() !== clean.toLowerCase()),
      { name: clean, opts: { ...o } },
    ];
    setCustomPresets(next);
    setPresetName("");
    try { localStorage.setItem(PRESET_KEY, JSON.stringify(next)); } catch {}
    toast("success", `Preset "${clean}" saved`);
  };

  const deletePreset = (name: string) => {
    const next = customPresets.filter((p) => p.name !== name);
    setCustomPresets(next);
    try { localStorage.setItem(PRESET_KEY, JSON.stringify(next)); } catch {}
    toast("success", `Preset "${name}" deleted`);
  };

  const run = useCallback(async (options: Opts = o) => {
    if (!kind) return;
    const id = ++requestId.current;
    setBusy(true);
    setErr("");
    setPct(kind === "video" ? 0 : null);
    try {
      const next = await compressFormat(kind, files, options, (p) => { if (id === requestId.current) setPct(p); });
      if (id !== requestId.current) {
        if (next.origUrl) URL.revokeObjectURL(next.origUrl);
        if (next.previewUrl) URL.revokeObjectURL(next.previewUrl);
        return;
      }
      setPreviousSize(lastSize.current);
      lastSize.current = next.data.length;
      setRes(next);
    } catch (e) {
      if (id === requestId.current) setErr(e instanceof Error ? e.message : String(e));
    } finally {
      if (id === requestId.current) { setBusy(false); setPct(null); }
    }
  }, [files, kind, o]);

  useEffect(() => {
    requestId.current += 1;
    lastSize.current = null;
    setPreviousSize(null);
  }, [files]);

  // Everything previews live except video, which can take minutes: that runs only from the button.
  useEffect(() => {
    if (!kind || kind === "video") return;
    const timer = setTimeout(() => { void run(o); }, 250);
    return () => clearTimeout(timer);
  }, [kind, o, run]);

  useEffect(() => () => { requestId.current += 1; }, []);

  useEffect(() => {
    if (!res) return;
    return () => {
      if (res.origUrl) URL.revokeObjectURL(res.origUrl);
      if (res.previewUrl) URL.revokeObjectURL(res.previewUrl);
    };
  }, [res]);

  if (!kind) return null;

  const info = KINDS[kind];
  const total = files.reduce((s, f) => s + f.bytes.length, 0);
  const download = () => {
    if (!res) return;
    const base = files.length > 1 ? "archive" : files[0].name.replace(/\.[^.]+$/, "");
    const a = document.createElement("a");
    const url = URL.createObjectURL(new Blob([res.data as BlobPart], { type: res.mime }));
    a.href = url;
    a.download = `${base}-compressed.${res.ext}`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const saved = res ? (total ? (1 - res.data.length / total) * 100 : 0) : 0;
  const change = res && previousSize !== null ? ((res.data.length - previousSize) / Math.max(1, previousSize)) * 100 : null;
  const showVisualCompare = (kind === "image" || kind === "ico" || kind === "svg") && res?.previewUrl && res?.origUrl;
  const showAudioCompare = kind === "audio" && res?.previewUrl && res?.origUrl;

  return (
    <section className="panel format-panel" aria-busy={busy}>
      <div className="format-head">
        <div>
          <h2 className="sub-h">{info.label}</h2>
          <p className="note">Uses {info.lib}</p>
        </div>
        <span className="lbl" role="status">{busy ? "Updating preview…" : res ? "Live preview" : "Ready"}</span>
      </div>

      <div className="preset-bar">
        <button
          type="button"
          className="chip"
          onClick={() => setPresetOpen((o) => !o)}
          aria-label={presetOpen ? "Collapse presets" : "Expand presets"}
          style={{ padding: "0.15rem 0.5rem", fontSize: "0.6rem", marginRight: "0.5rem" }}
        >
          {presetOpen ? "▾" : "▸"}
        </button>
        <span className="lbl">Presets</span>
        {presetOpen && (
          <>
            <div className="preset-chips">
              {BUILTIN_PRESETS.map((p) => (
                <button key={p.name} type="button" className="chip" onClick={() => applyPreset(p)}>
                  {p.name}
                </button>
              ))}
              {customPresets.map((p) => (
                <span key={p.name} className="preset-custom">
                  <button type="button" className="chip" onClick={() => applyPreset(p)}>{p.name}</button>
                  <button type="button" className="chip preset-del" onClick={() => deletePreset(p.name)} aria-label={`Delete preset ${p.name}`}>×</button>
                </span>
              ))}
            </div>
            <div className="preset-save">
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="Preset name"
                aria-label="New preset name"
              />
              <button type="button" className="chip" onClick={savePreset} disabled={!presetName.trim()}>
                Save preset
              </button>
            </div>
          </>
        )}
      </div>

      <div className="opts">
        {kind === "image" && (<>
          <label>Output format
            <select value={o.imageFormat} onChange={(e) => set({ imageFormat: e.target.value as Opts["imageFormat"] })}>
              <option value="webp">WebP (libwebp)</option><option value="avif">AVIF (libavif)</option><option value="jxl">JPEG XL (libjxl)</option>
              <option value="jpeg">JPEG (MozJPEG)</option><option value="png">PNG (OxiPNG)</option>
            </select>
          </label>
          {o.imageFormat === "png" ? (
            <label>Colours: {o.colors >= 256 ? "lossless" : o.colors}
              <input type="range" min={2} max={256} step={2} value={o.colors} onChange={(e) => set({ colors: +e.target.value })} />
            </label>
          ) : (
            <label>Quality: {o.quality}{o.quality >= 100 && o.imageFormat !== "jpeg" ? " (lossless)" : ""}
              <input type="range" min={10} max={100} value={o.quality} onChange={(e) => set({ quality: +e.target.value })} />
            </label>
          )}
          <label>Max width
            <select value={o.maxWidth} onChange={(e) => set({ maxWidth: +e.target.value })}>
              <option value={0}>Original</option><option value={2400}>2400 px</option><option value={1600}>1600 px</option>
              <option value={1200}>1200 px</option><option value={800}>800 px</option>
            </select>
          </label>
        </>)}
        {kind === "ico" && (
          <label>Colours: {o.colors >= 256 ? "lossless" : o.colors}
            <input type="range" min={2} max={256} step={2} value={o.colors} onChange={(e) => set({ colors: +e.target.value })} />
          </label>
        )}
        {(kind === "pdf" || kind === "eps") && (<>
          {kind === "pdf" && (
            <label>Engine
              <select value={o.pdfEngine} onChange={(e) => set({ pdfEngine: e.target.value as Opts["pdfEngine"] })}>
                <option value="ghostscript">Ghostscript (re-distil)</option><option value="pdf-lib">pdf-lib (light touch)</option>
              </select>
            </label>
          )}
          {(kind === "eps" || o.pdfEngine === "ghostscript") && (
            <label>Ghostscript preset
              <select value={o.gsPreset} onChange={(e) => set({ gsPreset: e.target.value as Opts["gsPreset"] })}>
                <option value="screen">Screen, 72 dpi</option><option value="ebook">Ebook, 150 dpi</option>
                <option value="printer">Printer, 300 dpi</option><option value="prepress">Prepress, 300 dpi, colour kept</option>
              </select>
            </label>
          )}
        </>)}
        {kind === "pdf" && o.pdfEngine === "pdf-lib" && (<>
          <label className="check"><input type="checkbox" checked={o.stripMeta} onChange={(e) => set({ stripMeta: e.target.checked })} /> Remove metadata (title, author, producer)</label>
          <label className="check"><input type="checkbox" checked={o.optimizeEntries} onChange={(e) => set({ optimizeEntries: e.target.checked })} /> Recompress embedded JPEG images</label>
          {o.optimizeEntries && (
            <label>JPEG quality: {o.quality}
              <input type="range" min={25} max={95} value={o.quality} onChange={(e) => set({ quality: +e.target.value })} />
            </label>
          )}
        </>)}
        {kind === "audio" && (<>
          <label>Codec
            <select value={o.audioCodec} onChange={(e) => set({ audioCodec: e.target.value as Opts["audioCodec"] })}>
              <option value="opus">Opus (.opus)</option><option value="mp3">MP3 (lamejs)</option>
            </select>
          </label>
          <label>Bitrate
            <select value={o.bitrate} onChange={(e) => set({ bitrate: +e.target.value })}>
              {(o.audioCodec === "opus" ? [24, 32, 48, 64, 96, 128] : [64, 96, 128, 192]).map((b) => <option key={b} value={b}>{b} kbps</option>)}
              {o.audioCodec === "opus" && ![24, 32, 48, 64, 96, 128].includes(o.bitrate) && <option value={o.bitrate}>{o.bitrate} kbps</option>}
              {o.audioCodec === "mp3" && ![64, 96, 128, 192].includes(o.bitrate) && <option value={o.bitrate}>{o.bitrate} kbps</option>}
            </select>
          </label>
        </>)}
        {kind === "video" && (<>
          <label>Codec
            <select value={o.videoCodec} onChange={(e) => set({ videoCodec: e.target.value as Opts["videoCodec"] })}>
              <option value="avc">H.264 in MP4</option><option value="vp9">VP9 in WebM</option><option value="av1">AV1 in WebM</option>
            </select>
          </label>
          <label>Video bitrate
            <select value={o.videoBitrate} onChange={(e) => set({ videoBitrate: +e.target.value })}>
              {[500, 700, 1000, 1500, 2500, 4000, 6000].map((b) => <option key={b} value={b}>{b >= 1000 ? `${b / 1000} Mbps` : `${b} kbps`}</option>)}
              {![500, 700, 1000, 1500, 2500, 4000, 6000].includes(o.videoBitrate) && <option value={o.videoBitrate}>{o.videoBitrate} kbps</option>}
            </select>
          </label>
          <label>Max width
            <select value={o.maxWidth} onChange={(e) => set({ maxWidth: +e.target.value })}>
              <option value={0}>Original</option><option value={1920}>1920 px</option><option value={1280}>1280 px</option>
              <option value={854}>854 px</option><option value={640}>640 px</option>
            </select>
          </label>
        </>)}
        {kind === "font" && (
          <label>Output
            <select value={o.fontFormat} onChange={(e) => set({ fontFormat: e.target.value as Opts["fontFormat"] })}>
              <option value="woff2">WOFF2 (Brotli + transforms)</option><option value="woff">WOFF 1.0 (zlib)</option>
            </select>
          </label>
        )}
        {kind === "mesh" && (<>
          {files.some((f) => /\.stl$/i.test(f.name)) && (
            <label>Output
              <select value={o.meshOutput} onChange={(e) => set({ meshOutput: e.target.value as Opts["meshOutput"] })}>
                <option value="glb">GLB with meshopt</option><option value="stl">Binary STL</option>
              </select>
            </label>
          )}
          <label className="check"><input type="checkbox" checked={o.quantizeMesh} onChange={(e) => set({ quantizeMesh: e.target.checked })} /> Quantise vertex data (smaller, tiny precision loss)</label>
        </>)}
        {kind === "text" && (<>
          <label>Codec
            <select value={o.textCodec} onChange={(e) => {
              const c = e.target.value as Opts["textCodec"];
              set({ textCodec: c, level: c === "zstd" ? 19 : TEXT_MAX_LEVEL[c] });
            }}>
              <option value="brotli">Brotli (.br)</option><option value="zstd">Zstandard (.zst)</option><option value="gzip">GZIP (.gz)</option>
            </select>
          </label>
          <label>{o.textCodec === "brotli" ? "Quality" : "Level"}: {Math.min(o.level, TEXT_MAX_LEVEL[o.textCodec])}
            <input type="range" min={1} max={TEXT_MAX_LEVEL[o.textCodec]} value={Math.min(o.level, TEXT_MAX_LEVEL[o.textCodec])} onChange={(e) => set({ level: +e.target.value })} />
          </label>
        </>)}
        {(kind === "zip" || kind === "container" || (kind === "font" && o.fontFormat === "woff")) && (
          <label>{kind === "font" ? "Zlib level" : "Deflate level"}: {Math.min(9, o.level)}
            <input type="range" min={1} max={9} value={Math.min(9, o.level)} onChange={(e) => set({ level: +e.target.value })} />
          </label>
        )}
        {(kind === "zip" || kind === "container") && (
          <>
            <label className="check">
              <input type="checkbox" checked={o.optimizeEntries} onChange={(e) => set({ optimizeEntries: e.target.checked })} />
              Optimize embedded images, SVG, code &amp; XML
            </label>
            {o.optimizeEntries && (
              <label>Embedded image quality: {o.quality}
                <input type="range" min={20} max={100} value={o.quality} onChange={(e) => set({ quality: +e.target.value })} />
              </label>
            )}
          </>
        )}
        <button className="pill dark" onClick={() => { void run(); }} disabled={busy}>{busy ? (pct !== null ? `Encoding ${Math.round(pct * 100)}%` : "Updating…") : kind === "zip" ? "Create ZIP" : kind === "container" ? "Repackage" : kind === "video" ? "Encode video" : "Compress"}</button>
      </div>
      {busy && pct !== null && (
        <div className="fl-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct * 100)} aria-label="Video encoding progress">
          <i style={{ transform: `scaleX(${pct})` }} />
        </div>
      )}
      {kind === "video" && !res && !busy && !err && (
        <p className="note">Video encoding runs on your GPU or CPU through WebCodecs and can take a while, so it starts only when you press Encode video.</p>
      )}
      {err && <p className="error" role="alert">{err}</p>}
      {res && (
        <div className="fresult">
          <div className={`summary${busy ? " skeleton-panel" : ""}${flash ? " updated" : ""}`}>
            {busy ? (
              <>
                <div className="skeleton-line skeleton-title" />
                <div className="skeleton-line" style={{ width: "70%" }} />
                <div className="skeleton-line" style={{ width: "45%" }} />
                <div className="skeleton-line" style={{ width: "55%" }} />
              </>
            ) : (
              <>
                <div><span className="k">Original</span><b className="v">{fmtBytes(total)}</b></div>
                <div>
                  <span className="k">Compressed</span>
                  <b className="v">{fmtBytes(res.data.length)}</b>
                  <small>{change === null ? "Initial settings" : change === 0 ? "No size change" : `${Math.abs(change).toFixed(1)}% ${change < 0 ? "smaller" : "larger"} vs previous`}</small>
                </div>
                <div><span className="k">Ratio</span><b className="v">{(total / Math.max(1, res.data.length)).toFixed(2)} : 1</b></div>
                <div><span className="k">{saved >= 0 ? "Saved" : "Grew by"}</span><b className={"v" + (saved < 0 ? " neg" : "")}>{Math.abs(saved).toFixed(1)}%</b></div>
              </>
            )}
          </div>
          {!busy && (
            <p className="format-meta">{res.ext.toUpperCase()} · {res.ms < 1 ? "<1" : res.ms.toFixed(0)} ms · {res.note}</p>
          )}
          {showVisualCompare && res.origUrl && res.previewUrl && (
            <ImageCompareSlider
              origUrl={res.origUrl}
              previewUrl={res.previewUrl}
              origDims={res.origDims}
              outDims={res.outDims}
            />
          )}
          {showAudioCompare && res.origUrl && res.previewUrl && (
            <div className="audio-ab">
              <div className="compare-tabs">
                <button
                  type="button"
                  className={"chip" + (activeAudio === "orig" ? " on" : "")}
                  onClick={() => setActiveAudio("orig")}
                >
                  A · Original ({fmtBytes(total)})
                </button>
                <button
                  type="button"
                  className={"chip" + (activeAudio === "comp" ? " on" : "")}
                  onClick={() => setActiveAudio("comp")}
                >
                  B · {res.ext === "opus" ? "Opus" : "MP3"} {o.bitrate} kbps ({fmtBytes(res.data.length)})
                </button>
              </div>
              <audio
                key={activeAudio === "orig" ? res.origUrl : res.previewUrl}
                controls
                src={activeAudio === "orig" ? res.origUrl : res.previewUrl}
                className="audio-player"
              />
            </div>
          )}
          {kind === "video" && res.origUrl && res.previewUrl && (
            <div className="audio-ab">
              <div className="compare-tabs">
                <button type="button" className={"chip" + (activeAudio === "orig" ? " on" : "")} onClick={() => setActiveAudio("orig")}>
                  A · Original ({fmtBytes(total)})
                </button>
                <button type="button" className={"chip" + (activeAudio === "comp" ? " on" : "")} onClick={() => setActiveAudio("comp")}>
                  B · {res.ext.toUpperCase()} ({fmtBytes(res.data.length)})
                </button>
              </div>
              <video
                key={activeAudio === "orig" ? res.origUrl : res.previewUrl}
                controls
                playsInline
                src={activeAudio === "orig" ? res.origUrl : res.previewUrl}
                className="video-player"
              />
            </div>
          )}
          <button className="pill light" onClick={download}>Download .{res.ext}</button>
        </div>
      )}
    </section>
  );
}
