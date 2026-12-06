"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AnalysisPayload, ProgressInfo } from "@/lib/analysisTypes";
import { runAnalysisInWorker } from "@/lib/workerClient";
import { isCompressedName } from "@/lib/compress";
import { isInspectableArchive } from "@/components/DecompressInspector";
import { STREAM_MAX } from "@/components/StreamCompressor";
import type { Item } from "@/lib/formats";

export const MAX = 25 * 1024 * 1024;
/** Kept in step with VIDEO_EXTS in lib/formats (not imported, to keep codec code out of the shell bundle). */
const VIDEO_EXTS = ["mp4", "mov", "m4v", "webm", "mkv"];
export const enc = (s: string) => new TextEncoder().encode(s);

export const SAMPLES: { label: string; name: string; make: () => Uint8Array }[] = [
  { label: "ABRACADABRA", name: "abracadabra.txt", make: () => enc("ABRACADABRA") },
  { label: "Repeated text", name: "repeated.txt", make: () => enc("Data structures make compression possible. ".repeat(200)) },
  { label: "One letter", name: "same-letter.txt", make: () => enc("a".repeat(5000)) },
  { label: "Random bytes", name: "random.bin", make: () => crypto.getRandomValues(new Uint8Array(8000)) },
];

interface LabState {
  data: AnalysisPayload | null;
  busy: boolean;
  progress: ProgressInfo;
  error: string;
  uploadError: string;
  multi: Item[] | null;
  streamFile: File | null;
  inspectFile: { name: string; bytes: Uint8Array; seq: number } | null;
  /** Analyse bytes in the worker. Navigates to /results unless `stay` is set. */
  process: (bytes: Uint8Array, name: string, opts?: { stay?: boolean }) => Promise<void>;
  onFiles: (list?: FileList | File[] | null) => Promise<void>;
  cancel: () => void;
  clear: () => void;
  clearStream: () => void;
}

const LabContext = createContext<LabState | null>(null);

export function useLab(): LabState {
  const ctx = useContext(LabContext);
  if (!ctx) throw new Error("useLab must be used inside <LabProvider>");
  return ctx;
}

export function LabProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [data, setData] = useState<AnalysisPayload | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ProgressInfo>({ stage: "Starting", pct: 0 });
  const [error, setError] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [multi, setMulti] = useState<Item[] | null>(null);
  const [streamFile, setStreamFile] = useState<File | null>(null);
  const [inspectFile, setInspectFile] = useState<LabState["inspectFile"]>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => { abortRef.current?.abort(); }, []);

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
  }, []);

  const clear = useCallback(() => {
    cancel();
    setData(null); setMulti(null); setStreamFile(null); setError(""); setUploadError("");
  }, [cancel]);

  const process = useCallback(async (bytes: Uint8Array, name: string, opts?: { stay?: boolean }) => {
    if (bytes.length > MAX) { setUploadError("Files over 25 MB use streaming mode. Drop the file instead of pasting it."); return; }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setUploadError(""); setStreamFile(null); setMulti(null); setError("");
    setBusy(true);
    setProgress({ stage: "Starting worker", pct: 2 });
    if (!opts?.stay) router.push("/results");
    try {
      const payload = await runAnalysisInWorker(bytes, name, setProgress, controller.signal);
      if (!controller.signal.aborted) setData(payload);
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      setError("Compression failed: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      if (abortRef.current === controller) setBusy(false);
    }
  }, [router]);

  const onFiles = useCallback(async (list?: FileList | File[] | null) => {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    const total = files.reduce((n, f) => n + f.size, 0);

    // A large video goes straight to the video encoder on Formats instead of the byte-level streaming lab.
    if (files.length === 1 && files[0].size > MAX && VIDEO_EXTS.includes(files[0].name.split(".").pop()?.toLowerCase() ?? "")) {
      if (files[0].size > STREAM_MAX) { setUploadError("Videos can be up to 500 MB."); return; }
      const item = { name: files[0].name, bytes: new Uint8Array(await files[0].arrayBuffer()) };
      cancel();
      setUploadError(""); setStreamFile(null); setError(""); setData(null); setMulti([item]);
      router.push("/formats");
      return;
    }
    if (files.length === 1 && files[0].size > MAX) {
      if (files[0].size > STREAM_MAX) { setUploadError("Streaming mode handles files up to 500 MB."); return; }
      cancel();
      setUploadError(""); setError(""); setData(null); setMulti(null);
      setStreamFile(files[0]);
      router.push("/results");
      return;
    }
    if (total > MAX) { setUploadError("A batch of files can be up to 25 MB in total."); return; }
    setUploadError("");

    if (files.length === 1) {
      const bytes = new Uint8Array(await files[0].arrayBuffer());
      const name = files[0].name;
      if (isCompressedName(name) || isInspectableArchive(name)) setInspectFile({ name, bytes, seq: Date.now() });
      if (isCompressedName(name)) { router.push("/restore"); return; }
      void process(bytes, name);
      return;
    }

    const items = await Promise.all(files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
    cancel();
    setStreamFile(null); setError(""); setData(null); setMulti(items);
    router.push("/formats");
  }, [cancel, process, router]);

  // Escape cancels a running job anywhere in the app.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && busy && !(e.target as HTMLElement).closest("textarea,input,select")) cancel();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [busy, cancel]);

  const value = useMemo<LabState>(() => ({
    data, busy, progress, error, uploadError, multi, streamFile, inspectFile,
    process, onFiles, cancel, clear, clearStream: () => setStreamFile(null),
  }), [data, busy, progress, error, uploadError, multi, streamFile, inspectFile, process, onFiles, cancel, clear]);

  return <LabContext.Provider value={value}>{children}</LabContext.Provider>;
}
