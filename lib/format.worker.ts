import { executeFormatTask, FormatTask } from "@/lib/formatTasks";

self.onmessage = async (event: MessageEvent<{ id: number; task: FormatTask }>) => {
  const { id, task } = event.data;
  try {
    const result = await executeFormatTask(task);
    self.postMessage({ id, ok: true, result });
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      message: err instanceof Error ? err.message : String(err),
    });
  }
};
