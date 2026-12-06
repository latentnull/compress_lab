"use client";
import { useEffect, useState } from "react";
import { decompressByName, isCompressedName } from "@/lib/compress";
import { fmtBytes } from "@/lib/analyze";
import { ZipEntryInfo, inspectZipArchive } from "@/lib/formats";

const ZIP_LIKE_EXTS = ["zip", "cbz", "epub", "docx", "xlsx", "pptx", "odt"];

export function isInspectableArchive(name: string): boolean {
  const ext = (name.split(".").pop() || "").toLowerCase();
  return ZIP_LIKE_EXTS.includes(ext);
}

export default function DecompressInspector({
  initialFile,
  onSendToLab,
}: {
  initialFile?: { name: string; bytes: Uint8Array } | null;
  onSendToLab: (bytes: Uint8Array, name: string) => void;
}) {
  const [fileName, setFileName] = useState(initialFile?.name ?? "");
  const [origSize, setOrigSize] = useState(initialFile?.bytes.length ?? 0);
  const [mode, setMode] = useState<"idle" | "stream" | "archive">("idle");
  const [streamInfo, setStreamInfo] = useState<{ algo: string; data: Uint8Array; suggestedName: string; ms: number } | null>(null);
  const [entries, setEntries] = useState<ZipEntryInfo[]>([]);
  const [error, setError] = useState("");
  const [drag, setDrag] = useState(false);

  const inspectBytes = async (bytes: Uint8Array, name: string) => {
    setFileName(name);
    setOrigSize(bytes.length);
    setError("");
    setStreamInfo(null);
    setEntries([]);

    try {
      if (isInspectableArchive(name)) {
        const list = await inspectZipArchive(bytes);
        setEntries(list);
        setMode("archive");
      } else if (isCompressedName(name)) {
        const ext = (name.split(".").pop() || "").toLowerCase();
        let res;
        if (ext === "br" || ext === "zst") {
          // WebAssembly codecs load only when a Brotli or Zstandard file is opened.
          const { brotli, zstd } = await import("@/lib/codecs");
          const t = performance.now();
          const data = ext === "br" ? (await brotli()).decompress(bytes) : (await zstd()).decompress(bytes);
          const idx = name.lastIndexOf(".");
          res = { algo: ext === "br" ? "Brotli" : "Zstandard", data, suggestedName: idx > 0 ? name.slice(0, idx) : `${name}.out`, ms: performance.now() - t };
        } else {
          res = decompressByName(bytes, name);
        }
        setStreamInfo(res);
        setMode("stream");
      } else {
        setMode("idle");
        setError("Drop a .rle, .huf, .lzss, .lzw, .bwt, .deflate, .gz, .br, .zst, or .zip/.cbz/.epub/.docx file to decompress or inspect.");
      }
    } catch (e) {
      setMode("idle");
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    if (initialFile) void inspectBytes(initialFile.bytes, initialFile.name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFile]);

  const downloadBytes = (bytes: Uint8Array, outName: string) => {
    const url = URL.createObjectURL(new Blob([bytes as BlobPart]));
    const a = document.createElement("a");
    a.href = url;
    a.download = outName;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const previewText = (b: Uint8Array): string => {
    const sample = b.subarray(0, 400);
    let bad = 0;
    for (let i = 0; i < sample.length; i++) if (sample[i] < 9 || (sample[i] > 13 && sample[i] < 32)) bad++;
    if (sample.length && bad / sample.length < 0.05) {
      return new TextDecoder().decode(sample) + (b.length > 400 ? "…" : "");
    }
    return Array.from(b.subarray(0, 48), (x) => x.toString(16).toUpperCase().padStart(2, "0")).join(" ") + (b.length > 48 ? " …" : "");
  };

  return (
    <section className="panel" id="decompress">
      <div className="sec-head">
        <div>
          <h2 className="sub-h">Drop a compressed file or archive</h2>
        </div>
        <span className="lbl">Supports .rle .huf .lzss .lzw .bwt .deflate .gz .br .zst and .zip, .epub, .docx</span>
      </div>

      <label
        className={"format-file-drop" + (drag ? " drag" : "")}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={async (e) => {
          e.preventDefault();
          setDrag(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void inspectBytes(new Uint8Array(await f.arrayBuffer()), f.name);
        }}
      >
        <input
          type="file"
          hidden
          accept=".rle,.huf,.lzss,.lzw,.bwt,.deflate,.gz,.zip,.cbz,.epub,.docx,.xlsx,.pptx,.odt"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void inspectBytes(new Uint8Array(await f.arrayBuffer()), f.name);
          }}
        />
        <span>{fileName ? `Loaded: ${fileName} (${fmtBytes(origSize)})` : "Drop a compressed file or archive to decode or inspect its contents"}</span>
        <span className="pill dark">Choose archive / stream</span>
      </label>

      {error && <p className="error" role="alert">{error}</p>}

      {mode === "stream" && streamInfo && (
        <div className="fresult">
          <div className="summary">
            <div><span className="k">Method</span><b className="v">{streamInfo.algo}</b></div>
            <div><span className="k">Compressed</span><b className="v">{fmtBytes(origSize)}</b></div>
            <div><span className="k">Restored</span><b className="v">{fmtBytes(streamInfo.data.length)}</b></div>
            <div><span className="k">Decode time</span><b className="v">{streamInfo.ms < 1 ? "<1 ms" : `${streamInfo.ms.toFixed(1)} ms`}</b></div>
          </div>
          <pre className="restore-preview">{previewText(streamInfo.data)}</pre>
          <div className="cta">
            <button type="button" className="pill dark" onClick={() => downloadBytes(streamInfo.data, streamInfo.suggestedName)}>
              Download {streamInfo.suggestedName}
            </button>
            <button type="button" className="pill light" onClick={() => onSendToLab(streamInfo.data, streamInfo.suggestedName)}>
              Analyse restored file in Lab
            </button>
          </div>
        </div>
      )}

      {mode === "archive" && (
        <div className="archive-list">
          <p className="note top0">
            Found <b>{entries.length}</b> entries in <code>{fileName}</code> ({fmtBytes(origSize)} compressed · {fmtBytes(entries.reduce((s, e) => s + e.size, 0))} uncompressed).
          </p>
          <div className="scroll">
            <table className="small">
              <thead>
                <tr><th>Entry path</th><th>Uncompressed</th><th /></tr>
              </thead>
              <tbody>
                {entries.slice(0, 100).map((entry) => {
                  const base = entry.name.split("/").pop() || entry.name;
                  return (
                    <tr key={entry.name}>
                      <td><code>{entry.name}</code></td>
                      <td>{fmtBytes(entry.size)}</td>
                      <td className="archive-actions">
                        <button type="button" className="chip" onClick={() => downloadBytes(entry.bytes, base)}>Extract</button>
                        <button type="button" className="chip" onClick={() => onSendToLab(entry.bytes, base)}>Inspect</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {entries.length > 100 && <p className="note">Showing first 100 of {entries.length} entries.</p>}
          </div>
        </div>
      )}
    </section>
  );
}
