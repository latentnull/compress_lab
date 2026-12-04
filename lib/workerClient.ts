import { AnalysisPayload, ProgressInfo, performAnalysis } from "@/lib/analysisTypes";

export function runAnalysisInWorker(
  bytes: Uint8Array,
  name: string,
  onProgress?: (p: ProgressInfo) => void,
  signal?: AbortSignal,
): Promise<AnalysisPayload> {
  if (typeof Worker === "undefined") {
    return Promise.resolve(performAnalysis(bytes, name, onProgress));
  }

  return new Promise<AnalysisPayload>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }

    let worker: Worker;
    try {
      worker = new Worker(new URL("./compress.worker.ts", import.meta.url));
    } catch {
      resolve(performAnalysis(bytes, name, onProgress));
      return;
    }

    let settled = false;
    const id = Date.now();

    const cleanup = () => {
      signal?.removeEventListener("abort", onAbort);
      worker.terminate();
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new DOMException("Aborted", "AbortError"));
    };

    signal?.addEventListener("abort", onAbort, { once: true });

    worker.onmessage = (event: MessageEvent<{ id: number; type: string; progress?: ProgressInfo; payload?: AnalysisPayload; message?: string }>) => {
      const msg = event.data;
      if (msg.id !== id || settled) return;
      if (msg.type === "progress" && msg.progress) {
        onProgress?.(msg.progress);
      } else if (msg.type === "done" && msg.payload) {
        settled = true;
        cleanup();
        resolve(msg.payload);
      } else if (msg.type === "error") {
        settled = true;
        cleanup();
        reject(new Error(msg.message || "Worker compression failed"));
      }
    };

    worker.onerror = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(err.message || "Compression worker error"));
    };

    worker.postMessage({ id, bytes, name });
  });
}
