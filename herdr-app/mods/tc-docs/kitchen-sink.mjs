// Run by Docs as the Kitchen sink page opens: starts the script that draws it again if what it shows has changed, in the repo our panels
// were installed from, and doesn't wait for it. That one ends at once when there's nothing new.

import { spawn } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";

// The one file of ours that's linked to the repo and not copied out of it.
const repo = dirname(realpathSync(join(import.meta.dirname, "../tc-side/badge.mjs"))),
  script = join(repo, "kitchen-sink.mjs");
if (existsSync(script))
  spawn(process.execPath, [script, "--page"], {
    cwd: repo,
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  }).unref();
