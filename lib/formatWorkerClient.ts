import { executeFormatTask, FormatTask, FormatTaskOutput } from "@/lib/format.worker";

export function runFormatTask(task: FormatTask): Promise<FormatTaskOutput> {
  if (typeof Worker === "undefined") {
    return executeFormatTask(task);
  }
  return new Promise<FormatTaskOutput>((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL("./format.worker.ts", import.meta.url));
    } catch {
      void executeFormatTask(task).then(resolve, reject);
      return;
    }
    const id = Date.now() + Math.random();
    let done = false;

    worker.onmessage = (event: MessageEvent<{ id: number; ok: boolean; result?: FormatTaskOutput; message?: string }>) => {
      if (event.data.id !== id || done) return;
      done = true;
      worker.terminate();
      if (event.data.ok && event.data.result !== undefined) resolve(event.data.result);
      else reject(new Error(event.data.message || "Format worker failed"));
    };

    worker.onerror = (err) => {
      if (done) return;
      done = true;
      worker.terminate();
      reject(new Error(err.message || "Format worker error"));
    };

    worker.postMessage({ id, task });
  });
}
