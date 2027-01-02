// Files and Changes watch their own folders and share one Git status per checkout.
// Adapted by tc from Herdr's files and changes mods under Apache 2.0 (herdr-app/LICENSE).
import { exec, window } from "herdr";
import { watchFolder } from "./where.js";

// The panels share data in one VM, but their host tasks belong to separate copies.
const scans = (globalThis[Symbol.for("herdr.repoStatus.v2")] ??= new Map());

export async function repoStatus(root, on, { after, visiting, urgent, allowInactive }, cx, current) {
  const repo = JSON.stringify([on, root]),
    now = Date.now();
  for (const [key, scan] of scans) {
    if (scan.pollAt <= now || (!scan.pollAt && scan.task.is_done())) scans.delete(key);
  }
  while (current()) {
    let scan = scans.get(repo);
    const pending = scan && !scan.pollAt && !scan.task.is_done();
    const reusable =
      scan?.status?.code === 0 &&
      Date.now() < scan.pollAt &&
      (scan.started >= after || (!urgent && Date.now() < scan.watchAt));
    if (!reusable && (!pending || (visiting && scan.started !== undefined && scan.started < after))) {
      if (!allowInactive && window()?.active === false) return null;
      const next = {};
      next.task = cx.spawn(async (cx) => {
        await cx.sleep(25); // Let both listeners for a watch batch join before starting Git.
        if (!allowInactive && window()?.active === false) return;
        next.started = Date.now();
        try {
          next.status = await exec(
            "git",
            [
              "--no-optional-locks",
              "-c",
              "core.fsmonitor=false",
              "status",
              "--porcelain=v1",
              "-z",
              "--no-renames",
              "--untracked-files=all",
            ],
            { cwd: root, on },
          );
        } catch (error) {
          next.error = error;
        } finally {
          const finished = Date.now(),
            duration = finished - next.started;
          const delay = duration < 500 ? 0 : Math.min(60000, 5 * duration);
          next.watchAt = finished + delay;
          next.pollAt = finished + Math.max(10000, delay);
          if (next.status?.code !== 0 && scans.get(repo) === next) scans.delete(repo);
        }
      });
      scans.set(repo, next);
      scan = next;
    }
    // Resume through our own host task, so another copy's close cannot cancel our follow-up work.
    while (current() && !scan.pollAt && !scan.task.is_done()) await cx.sleep(50);
    if (!current()) return null;
    if (!scan.pollAt) continue; // The scanning copy closed or reloaded.
    return scan;
  }
  return null;
}

export function refreshIfDue(panel, cx) {
  const active = window()?.active !== false,
    context = panel.context;
  const refocused = active && panel.windowActive === false;
  panel.windowActive = active;
  if (!context) return;
  if (refocused && (context.dirtyAt || !context.watch)) context.catchUp = true;
  if (!active || panel.loading) return;
  const now = Date.now(),
    due = context.catchUp || (context.dirtyAt && now >= context.watchAt) || now >= context.pollAt;
  // A session's commit would move the rows as you go to press one.
  if (!panel.still.waits(due) && due) panel.refresh(cx);
}

export function watchRepo(panel, root, context, cx) {
  if (context.on || context.watch?.root === root) return;
  context.watch?.pending?.cancel();
  const watch = { root };
  context.watch = watch;
  cx.spawn(async (cx) => {
    try {
      while (panel.context === context && context.watch === watch) {
        watch.pending = watchFolder(root, watch);
        const paths = await watch.pending;
        panel.noteChanged(context, root, paths);
        if (paths.length && context.watch === watch && panel.current(context)) {
          context.dirtyAt = Date.now() + 1;
          panel.refreshIfDue(cx);
        }
      }
    } catch {
      if (context.watch === watch) context.watch = null;
    }
  });
}
