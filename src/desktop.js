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
    if (pending) return;
    pending = true;
    try {
      const ready = canReceive();
      const job = await invoke("next_job", {
        watch: ready && watchEnabled(),
        ready,
      });
      if (!job) return;
      let result;
      try {
        const outcome =
          job.op !== "status"
            ? await handle(job, () => invoke("job_bytes", { id: job.id }))
            : null;
        result = { ...status(), ...outcome };
      } catch (e) {
        result = { error: e instanceof Error ? e.message : String(e) };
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
