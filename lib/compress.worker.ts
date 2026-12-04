import { performAnalysis, ProgressInfo } from "@/lib/analysisTypes";

interface WorkerRequest {
  id: number;
  bytes: Uint8Array;
  name: string;
}

if (typeof self !== "undefined") {
  self.onmessage = (event: MessageEvent<WorkerRequest>) => {
    const { id, bytes, name } = event.data;
    try {
      const payload = performAnalysis(bytes, name, (progress: ProgressInfo) => {
        self.postMessage({ id, type: "progress", progress });
      });
      self.postMessage({ id, type: "done", payload });
    } catch (err) {
      self.postMessage({
        id,
        type: "error",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };
}
