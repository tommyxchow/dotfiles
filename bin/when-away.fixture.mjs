import fs from "node:fs";
import path from "node:path";

// The hook writes this before spawning the below-normal priority worker. Only the worker's finally
// removes it, after the last job exits. Git was still running at 60s on a busy Windows machine.
export async function dailyFinished(t, history) {
  const waiting = path.join(history, "docs-history.waiting"),
    done = Promise.withResolvers();
  const check = () => {
    if (!fs.existsSync(waiting)) done.resolve();
  };
  const watch = fs.watch(history, { signal: t.signal }, check);
  watch.on("error", done.reject);
  // A Mac starts watching a moment after fs.watch returns, so an end just before that is never reported.
  const again = setInterval(check, 500).unref();
  try {
    check(); // A fast job may have finished before the watch started.
    await done.promise;
  } finally {
    clearInterval(again);
    watch.close();
  }
}
