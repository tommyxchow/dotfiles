// The branch a session landing several of them together took this checkout's work into, for the pipeline (badge.mjs) and
// "Close finished" (finish.mjs). It notes "<full sha> <its branch> <destination sha>" in ~/.local/state/hq/joined for the last commit it took
// from each, and the hq skill's finished-workers.sh goes by the same note. Comparing the changes can't tell, since a
// conflict changes them.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

// Null unless it's sure: a file changed or a commit made since is the session's own again, and a branch that's gone may never have landed.
export function joinedInto(folder, sha, own) {
  let into, destination;
  try {
    for (const line of readFileSync(join(homedir(), ".local/state/hq/joined"), "utf8").split("\n")) {
      const [taken, branch, tip] = line.trim().split(/\s+/);
      if (taken === sha) [into, destination] = [branch, tip ?? taken];
    }
  } catch {
    return null;
  } // Nothing was ever landed that way here.
  if (!into || into === own || !/^[a-f0-9]{40}$/.test(destination)) return null;
  const git = (...args) =>
    spawnSync("git", ["-C", folder, ...args], {
      encoding: "utf8",
      windowsHide: true,
      env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" },
    });
  if (
    git("check-ref-format", `refs/heads/${into}`).status !== 0 ||
    git("merge-base", "--is-ancestor", destination, `refs/heads/${into}`).status !== 0
  )
    return null;
  const { status, stdout } = git("status", "--porcelain");
  return status === 0 && !stdout.split("\n").some((line) => line && !/^\?\? (.*\/)?\.DS_Store\r?$/.test(line))
    ? into
    : null;
}
