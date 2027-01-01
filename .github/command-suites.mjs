// install.sh links bin/name.mjs as name, with a name.ps1 launcher beside it. A suite that
// calls the latter needs Windows even when the push didn't edit the suite itself.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

export function commandSuites(changed, cwd = process.cwd()) {
  const suites = new Set();
  const links = changed.split("\n").flatMap((file) => {
    // All the installed Node commands use this launcher under their own names.
    if (file === "bin/node-command.ps1" && existsSync(resolve(cwd, "install.test.sh"))) suites.add("install.test.sh");
    const command = /^bin\/([\w-]+)(?:\.(?:mjs|ps1))?$/.exec(file);
    return command ? ["-e", `${command[1]}.ps1`] : [];
  });
  if (!links.length) return "";
  try {
    const found = execFileSync("git", ["grep", "--untracked", "-lwF", ...links, "--", "*.test.sh", ":!.claude/hooks"], {
      cwd,
      encoding: "utf8",
      stdio: "pipe",
    });
    for (const file of found.trim().split("\n")) suites.add(file);
  } catch (error) {
    if (error.status !== 1) throw error;
  }
  return [...suites].join("\n");
}

if (import.meta.main) console.log(commandSuites(readFileSync(0, "utf8")));
