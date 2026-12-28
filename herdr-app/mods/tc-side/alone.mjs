// The sessions that work with no terminal of their own, like one started with `claude -p` in a worktree, for cloud.mjs to say beside
// those in the cloud. Herdr lists none of them, so what one was given read as waiting for someone, and Home said no agents were running.
//
// The sign that one runs is its transcript, or one of its helpers', which grows with each step. Only the newest file's time is read, never what's in
// it. A single step can take ten minutes, so it counts as at work for a little longer than that.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export const GREW_MS = 11 * 60_000;

const list = (folder, of = {}) => {
  try {
    return readdirSync(folder, of);
  } catch {
    return [];
  }
};
const changed = (path) => {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return 0;
  }
};
const newest = (folder) =>
  list(folder)
    .filter((name) => name.endsWith(".jsonl"))
    .map((name) => ({ name, at: changed(join(folder, name)) }))
    .reduce((a, b) => (b.at > a.at ? b : a), { name: "", at: 0 });

// The branch a worktree is on, without its owner: `tommyxchow/look-over` is what `look-over` works on.
function nameIn(worktree) {
  try {
    const [, git] = /^gitdir: (.+)$/m.exec(readFileSync(join(worktree, ".git"), "utf8")),
      [, branch] = /^ref: refs\/heads\/(.+)$/m.exec(readFileSync(join(git.trim(), "HEAD"), "utf8"));
    return branch.trim().split("/").at(-1);
  } catch {
    return null;
  }
}

// Those whose transcript grew lately, as [{ name, project, folder, grew }]. One with a terminal is among them too, which only the panel can tell.
export function aloneNow(home, now = Date.now()) {
  const worktrees = join(home, ".herdr/worktrees"),
    transcripts = [".claude", ".claude2"].map((dir) => join(home, dir, "projects")).filter(existsSync),
    found = [];
  if (!transcripts.length) return found;
  for (const repo of list(worktrees, { withFileTypes: true })) {
    if (!repo.isDirectory()) continue;
    for (const one of list(join(worktrees, repo.name), { withFileTypes: true })) {
      if (!one.isDirectory()) continue;
      const worktree = join(worktrees, repo.name, one.name),
        project = worktree.replace(/[^A-Za-z0-9]/g, "-");
      let grew = 0;
      for (const root of transcripts) {
        const kept = join(root, project),
          last = newest(kept);
        if (!last.at) continue;
        const helpers = newest(join(kept, last.name.replace(/\.jsonl$/, ""), "subagents")).at;
        grew = Math.max(grew, last.at, helpers);
      }
      if (!grew || now - grew > GREW_MS) continue;
      const name = nameIn(worktree);
      if (name) found.push({ name, project: repo.name, folder: worktree, grew });
    }
  }
  return found;
}
