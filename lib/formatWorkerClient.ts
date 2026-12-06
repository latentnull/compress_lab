import type { FormatTask, FormatTaskOutput } from "@/lib/formatTasks";

type Pending = { resolve: (v: FormatTaskOutput) => void; reject: (e: Error) => void };

// One long-lived worker: WebAssembly codecs stay compiled between runs, so moving a slider doesn't reload them.
let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, Pending>();

function getWorker(): Worker | null {
  if (worker) return worker;
  try {
    worker = new Worker(new URL("./format.worker.ts", import.meta.url));
  } catch {
    return null;
  }
  worker.onmessage = (event: MessageEvent<{ id: number; ok: boolean; result?: FormatTaskOutput; message?: string }>) => {
    const p = pending.get(event.data.id);
    if (!p) return;
    pending.delete(event.data.id);
    if (event.data.ok && event.data.result !== undefined) p.resolve(event.data.result);
    else p.reject(new Error(event.data.message || "Format worker failed"));
  };
  worker.onerror = (err) => {
    // A crashed worker (for example out of memory) fails every job in flight; the next task starts a fresh one.
    const e = new Error(err.message || "Format worker error");
    pending.forEach((p) => p.reject(e));
    pending.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
}

export function runFormatTask<T extends FormatTaskOutput = FormatTaskOutput>(task: FormatTask): Promise<T> {
  const w = typeof Worker === "undefined" ? null : getWorker();
  if (!w) return import("@/lib/formatTasks").then((m) => m.executeFormatTask(task) as Promise<T>);
  return new Promise<T>((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve: resolve as (v: FormatTaskOutput) => void, reject });
    w.postMessage({ id, task });
  });
}
