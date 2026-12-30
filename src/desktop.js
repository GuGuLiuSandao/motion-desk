import { invoke, isTauri } from "@tauri-apps/api/core";

// Only the native side can resolve a local path. The webview gets a one-job
// identifier, a display name, and (only for imports) a binary GLB response.
export function serveDesktop({
  canReceive,
  watchEnabled,
  handle,
  status,
  report,
}) {
  if (!isTauri()) return;
  let pending = false;
  async function poll() {
    if (pending || !canReceive()) return;
    pending = true;
    try {
      const job = await invoke("next_job", { watch: watchEnabled() });
      if (!job) return;
      let result;
      try {
        if (job.op !== "status")
          await handle(job, () => invoke("job_bytes", { id: job.id }));
        result = status();
      } catch (e) {
        result = { error: String(e) };
        report(result.error);
      }
      await invoke("job_done", { id: job.id, result });
    } catch (e) {
      console.error(e);
    } finally {
      pending = false;
    }
  }
  poll();
  setInterval(poll, 700);
}
