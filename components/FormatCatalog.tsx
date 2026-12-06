"use client";
import { ChangeEvent, DragEvent, useEffect, useRef, useState } from "react";
import FormatLab from "@/components/FormatLab";
import { Item, Kind } from "@/lib/formats";

interface FormatOption {
  id: string;
  supported: boolean;
  reason?: string;
  outputKind?: Kind;
}

interface FormatGroup {
  name: string;
  description: string;
  formats: FormatOption[];
}

const GROUPS: FormatGroup[] = [
  {
    name: "Images",
    description: "Re-encode to WebP, AVIF, JPEG XL, MozJPEG or OxiPNG.",
    formats: [
      { id: "JPG", supported: true }, { id: "JPEG", supported: true }, { id: "PNG", supported: true },
      { id: "WEBP", supported: true }, { id: "AVIF", supported: true }, { id: "JXL", supported: true },
      { id: "GIF", supported: true }, { id: "BMP", supported: true },
      { id: "TIFF", supported: true }, { id: "HEIC", supported: true },
      { id: "ICO", supported: true, outputKind: "ico" },
    ],
  },
  {
    name: "Documents",
    description: "Re-distil PDFs with Ghostscript, or repackage Office/ODT containers.",
    formats: [
      { id: "PDF", supported: true },
      { id: "DOCX", supported: true, outputKind: "container" },
      { id: "XLSX", supported: true, outputKind: "container" },
      { id: "PPTX", supported: true, outputKind: "container" },
      { id: "ODT", supported: true, outputKind: "container" },
    ],
  },
  {
    name: "Vector",
    description: "SVG is optimised in place; EPS is converted to a compact PDF.",
    formats: [
      { id: "SVG", supported: true }, { id: "EPS", supported: true, outputKind: "eps" },
    ],
  },
  {
    name: "Code & markup",
    description: "Minify source, or pack plain text with Brotli, Zstandard or GZIP.",
    formats: [
      { id: "HTML", supported: true }, { id: "CSS", supported: true }, { id: "JS", supported: true },
      { id: "XML", supported: true }, { id: "JSON", supported: true }, { id: "TXT", supported: true },
    ],
  },
  {
    name: "Audio",
    description: "Opus or MP3 output; decoding depends on browser codec support.",
    formats: [
      { id: "MP3", supported: true }, { id: "WAV", supported: true }, { id: "OGG", supported: true },
      { id: "FLAC", supported: true }, { id: "M4A", supported: true }, { id: "AAC", supported: true },
    ],
  },
  {
    name: "Video",
    description: "Transcode to H.264, VP9 or AV1 with the browser's WebCodecs.",
    formats: [
      { id: "MP4", supported: true, outputKind: "video" }, { id: "MOV", supported: true, outputKind: "video" },
      { id: "WEBM", supported: true, outputKind: "video" }, { id: "MKV", supported: true, outputKind: "video" },
    ],
  },
  {
    name: "Archives",
    description: "Batch-optimize files into ZIP, or recompress ZIP & CBZ archives.",
    formats: [
      { id: "Create ZIP", supported: true, outputKind: "zip" },
      { id: "ZIP", supported: true, outputKind: "container" },
      { id: "CBZ", supported: true, outputKind: "container" },
    ],
  },
  {
    name: "Fonts",
    description: "Convert TTF, OTF or WOFF to WOFF2 (Brotli) or WOFF 1.0.",
    formats: [
      { id: "TTF", supported: true, outputKind: "font" },
      { id: "OTF", supported: true, outputKind: "font" },
      { id: "WOFF", supported: true, outputKind: "font" },
      { id: "WOFF2", supported: true, outputKind: "font" },
    ],
  },
  {
    name: "Ebooks & 3D",
    description: "Repackage EPUB; weld and meshopt-compress GLB and STL models.",
    formats: [
      { id: "EPUB", supported: true, outputKind: "container" },
      { id: "GLB", supported: true, outputKind: "mesh" },
      { id: "STL", supported: true, outputKind: "mesh" },
    ],
  },
];

/** Video files can be far larger than the 25 MB limit used elsewhere. */
const VIDEO_MAX = 500 * 1024 * 1024;

const EXTENSIONS: Record<string, string[]> = {
  JPG: ["jpg"], JPEG: ["jpeg"], PNG: ["png"], WEBP: ["webp"], GIF: ["gif"],
  BMP: ["bmp"], AVIF: ["avif"], JXL: ["jxl"], TIFF: ["tif", "tiff"], HEIC: ["heic", "heif"],
  ICO: ["ico"], PDF: ["pdf"], EPS: ["eps", "ps"],
  TTF: ["ttf"], OTF: ["otf"], WOFF: ["woff"], WOFF2: ["woff2"],
  DOCX: ["docx"], XLSX: ["xlsx"], PPTX: ["pptx"], ODT: ["odt"],
  SVG: ["svg"], HTML: ["html", "htm"],
  CSS: ["css"], JS: ["js", "mjs"], XML: ["xml"], JSON: ["json"],
  TXT: ["txt", "text", "md", "log", "csv"],
  MP3: ["mp3"], WAV: ["wav"], OGG: ["ogg", "opus"], FLAC: ["flac"], M4A: ["m4a"], AAC: ["aac"],
  MP4: ["mp4", "m4v"], MOV: ["mov"], WEBM: ["webm"], MKV: ["mkv"],
  GLB: ["glb"], STL: ["stl"],
  ZIP: ["zip"], CBZ: ["cbz"], EPUB: ["epub"],
};

function extensionsFor(id: string) {
  return EXTENSIONS[id] ?? [id.toLowerCase()];
}

export default function FormatCatalog() {
  const [selected, setSelected] = useState<FormatOption | null>(null);
  const [files, setFiles] = useState<Item[]>([]);
  const [error, setError] = useState("");
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const workspace = useRef<HTMLElement>(null);
  const selectionId = useRef(0);

  useEffect(() => {
    workspace.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [selected]);

  const chooseFormat = (format: FormatOption) => {
    selectionId.current += 1;
    setSelected(format);
    setFiles([]);
    setError("");
  };

  const loadFiles = async (list: FileList | File[]) => {
    const incoming = Array.from(list);
    if (!incoming.length || !selected) return;
    const requestId = selectionId.current;
    const limit = selected.outputKind === "video" ? VIDEO_MAX : 25 * 1024 * 1024;
    if (incoming.reduce((size, file) => size + file.size, 0) > limit) {
      setError(selected.outputKind === "video" ? "Videos are limited to 500 MB." : "Files are limited to 25 MB total.");
      return;
    }

    const isArchiveBuilder = selected.outputKind === "zip";
    if (!isArchiveBuilder) {
      const expected = extensionsFor(selected.id);
      const invalid = incoming.find((file) => !expected.includes(file.name.split(".").pop()?.toLowerCase() ?? ""));
      if (invalid) {
        setError(`Choose a ${selected.id} file to use these settings.`);
        return;
      }
    } else if (incoming.length === 1 && incoming[0].name.toLowerCase().endsWith(".zip")) {
      setError("Choose source files, or select ZIP to recompress an existing archive.");
      return;
    }

    try {
      const next = await Promise.all(incoming.map(async (file) => ({
        name: file.name,
        bytes: new Uint8Array(await file.arrayBuffer()),
      })));
      if (requestId !== selectionId.current) return;
      setFiles(next);
      setError("");
    } catch (e) {
      if (requestId !== selectionId.current) return;
      setError(`Could not read the selected file: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    void loadFiles(Array.from(event.target.files ?? []));
    event.target.value = "";
  };

  const onDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setDrag(false);
    void loadFiles(Array.from(event.dataTransfer.files));
  };

  return (
    <section className="format-catalog panel" id="formats">
      <header className="catalog-heading">
        <h2 className="sub-h">Pick a format</h2>
        <p>Choose a format to open its settings. Every format runs locally; heavier codecs download the first time you use them.</p>
      </header>

      <div className="format-grid">
        {GROUPS.map((group) => (
          <article className="format-card" key={group.name}>
            <h3>{group.name}</h3>
            <p>{group.description}</p>
            <div className="format-chips">
              {group.formats.map((format) => (
                <button
                  type="button"
                  className={`format-chip${selected?.id === format.id ? " selected" : ""}${format.supported ? "" : " unavailable"}`}
                  key={format.id}
                  aria-pressed={selected?.id === format.id}
                  onClick={() => chooseFormat(format)}
                  title={format.supported ? `Open ${format.id} settings` : `${format.id}: not available`}
                >
                  {format.id}
                  {!format.supported && <span className="sr-only"> (not available)</span>}
                </button>
              ))}
            </div>
          </article>
        ))}
      </div>

      {selected && (
        <section className="format-workspace" aria-labelledby="format-workspace-title" ref={workspace}>
          <div className="workspace-head">
            <div>
              <h3 id="format-workspace-title">{selected.id}</h3>
            </div>
            <button type="button" className="chip" onClick={() => { selectionId.current += 1; setSelected(null); setFiles([]); setError(""); }}>
              Close
            </button>
          </div>

          {!selected.supported ? (
            <p className="format-unavailable" role="status">{selected.reason}</p>
          ) : files.length ? (
            <FormatLab
              key={`${selected.id}:${files.map((file) => `${file.name}:${file.bytes.length}`).join("|")}`}
              files={files}
              kindOverride={selected.outputKind}
              initialOpts={
                selected.id === "PNG" ? { imageFormat: "png" } :
                selected.id === "JPG" || selected.id === "JPEG" ? { imageFormat: "jpeg" } :
                selected.id === "AVIF" ? { imageFormat: "avif" } :
                selected.id === "JXL" ? { imageFormat: "jxl" } :
                undefined
              }
            />
          ) : (
            <>
              <label
                className={`format-file-drop${drag ? " drag" : ""}`}
                onDragOver={(event) => { event.preventDefault(); setDrag(true); }}
                onDragLeave={() => setDrag(false)}
                onDrop={onDrop}
              >
                <input
                  ref={input}
                  type="file"
                  accept={selected.outputKind === "zip" ? undefined : extensionsFor(selected.id).map((extension) => `.${extension}`).join(",")}
                  multiple={selected.outputKind === "zip"}
                  hidden
                  onChange={onChange}
                />
                <span>Choose or drop {selected.outputKind === "zip" ? "source files" : `a .${extensionsFor(selected.id)[0]} file`}</span>
                <span className="pill dark">Choose file</span>
              </label>
              {error && <p className="error" role="alert">{error}</p>}
            </>
          )}
        </section>
      )}
    </section>
  );
}
