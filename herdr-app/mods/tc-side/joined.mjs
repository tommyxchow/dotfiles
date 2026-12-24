// The branch a session landing several of them together took this checkout's work into, for the pipeline (badge.mjs) and
// "Close finished" (finish.mjs). It notes "<full sha> <its branch>" in ~/.local/state/hq/joined for the last commit it took
// from each, and the hq skill's finished-workers.sh goes by the same note. Comparing the changes can't tell, since a
// conflict changes them.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

// Null unless it's sure: a file changed or a commit made since is the session's own again, and a branch that's gone may never have landed.
export function joinedInto(folder, sha, own) {
  let into;
  try {
    for (const line of readFileSync(join(homedir(), ".local/state/hq/joined"), "utf8").split("\n")) {
      const [taken, branch] = line.trim().split(/\s+/);
      if (taken === sha) into = branch;
    }
  } catch {
    return null;
  } // Nothing was ever landed that way here.
  if (!into || into === own) return null;
  const git = (...args) =>
    spawnSync("git", ["-C", folder, ...args], {
      encoding: "utf8",
      windowsHide: true,
      env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" },
    });
  if (git("rev-parse", "--verify", "--quiet", `refs/heads/${into}`).status !== 0) return null;
  const { status, stdout } = git("status", "--porcelain");
  return status === 0 && !stdout.split("\n").some((line) => line && !/^\?\? (.*\/)?\.DS_Store\r?$/.test(line))
    ? into
    : null;
}
