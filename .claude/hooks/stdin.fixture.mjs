import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { tempFolder } from "../../herdr-app/test/temp-folder.mjs";

export const here = path.dirname(fileURLToPath(import.meta.url));
// Git Bash, which Claude Code runs hooks with. On Windows a bare `bash` from
// PowerShell can be WSL's launcher, so it is found from git's own folder.
export function gitBash() {
  if (process.platform !== "win32") return "bash";
  try {
    const core = execFileSync("git", ["--exec-path"], { encoding: "utf8" }).trim();
    const bash = path.resolve(core, "..", "..", "..", "bin", "bash.exe");
    if (fs.existsSync(bash)) return bash;
  } catch {}
  return "bash";
}
export const bash = gitBash();
// Stub gh, hc, and zsh, first on PATH. gh serves a PR body that names a
// migration; hc puts t-worker under a terminal labeled tc.agent=hq; zsh calls
// a script with BROKEN in it a parse error.
export const bin = tempFolder("stdin-test-bin-");
fs.writeFileSync(
  path.join(bin, "gh"),
  '#!/bin/bash\n[ -z "$GH_ASKED" ] || : >"$GH_ASKED"\necho \'{"body":"## Migration","changedFiles":0,"files":[]}\'\n',
  { mode: 0o755 },
);
fs.writeFileSync(
  path.join(bin, "hc"),
  `#!/usr/bin/env bash
[ "$1" = ls ] || exit 1
if [ "$2" = --label ]; then
  echo '{"terminals": [{"address": "t-hq"}]}'
else
  echo '{"terminals": [{"address": "t-worker", "parent": "t-hq"}, {"address": "t-hq"}]}'
fi
`,
  { mode: 0o755 },
);
fs.writeFileSync(
  path.join(bin, "zsh"),
  "#!/usr/bin/env bash\ngrep -q BROKEN && echo 'zsh: parse error near BROKEN' >&2\nexit 0\n",
  { mode: 0o755 },
);
// The shell line settings.json runs before a command, with its hooks folder under
// a home of its own. Claude Code hands it to `sh -c` on macOS and Linux.
export const settings = JSON.parse(fs.readFileSync(path.join(here, "..", "settings.json"), "utf8"));
export const home = path.join(bin, "home");
fs.cpSync(here, path.join(home, ".claude", "hooks"), { recursive: true });
export const shell = process.platform === "win32" ? bash : "sh";
// A guard once vanished with exit 0 and no stderr on Windows. Keep the last
// line outside its process, since even an EXIT trap may never run. No commands.
// Skip the -c wrapper. Bash 3.2 only sets $0 to the script name after BASH_ENV.
export const trace = path.join(bin, "trace");
fs.writeFileSync(
  trace,
  `case "$-" in *c*) return ;; esac
unset BASH_ENV
exec 9>>"$GUARD_LINES"
set -T
trap 'if [ "$BASH_SUBSHELL" = 0 ]; then echo "\${0##*/}:$LINENO" >&9; fi' DEBUG
`,
);
// Everything a hook answered, for a failed check's message.
export const told = ({ status, signal, error, stdout, stderr, last }) =>
  `exit ${status ?? signal ?? error}, stdout: ${stdout || "(nothing)"}, stderr: ${stderr || "(nothing)"}${last ? `, last guard line: ${last}` : ""}`;
export function decision(result) {
  assert.equal(result.status, 0, told(result));
  try {
    return JSON.parse(result.stdout).hookSpecificOutput;
  } catch {
    return assert.fail(`no decision, or a cut one: ${told(result)}`);
  }
}
export function feed(...given) {
  const { program, args, options, cwd } = hookRun(...given);
  const lines = path.join(cwd, "guard-lines");
  if (given[0] === "settings") {
    options.env.BASH_ENV = trace.replaceAll("\\", "/");
    options.env.GUARD_LINES = lines.replaceAll("\\", "/");
  }
  const result = spawnSync(program, args, options);
  if (fs.existsSync(lines)) result.last = fs.readFileSync(lines, "utf8").trim().split("\n").at(-1);
  fs.rmSync(cwd, { recursive: true, force: true });
  return result;
}
// The same without holding up the others, for the many runs with a failing program.
export async function feedBeside(...given) {
  const { program, args, options, cwd } = hookRun(...given);
  const child = spawn(program, args, options);
  const result = { stdout: "", stderr: "" };
  for (const name of ["stdout", "stderr"]) child[name].setEncoding("utf8").on("data", (text) => (result[name] += text));
  // A hook that ends without reading its input closes the pipe.
  child.stdin.on("error", () => {});
  child.stdin.end(options.input);
  [result.status, result.signal] = await new Promise((done, failed) => {
    child.on("error", failed);
    child.on("close", (...how) => done(how));
  });
  fs.rmSync(cwd, { recursive: true, force: true });
  return result;
}
export function hookRun(guard, command, env = {}, files = [], tool = "Bash", raw = undefined) {
  const cwd = tempFolder("stdin-test-");
  for (const file of files) fs.writeFileSync(path.join(cwd, file), "");
  const input = JSON.stringify({ tool_name: tool, cwd, tool_input: { command } });
  // HC_TERMINAL_ID off unless a case sets it, so the push guard stops before
  // asking hc. The path takes forward slashes, as the live hook command gives
  // it, since a guard finds its .jq file by the folder in that path.
  const [program, args] =
    guard === "settings"
      ? [shell, ["-c", settings.hooks.PreToolUse[0].hooks[0].command]]
      : [bash, [path.join(here, guard).replaceAll("\\", "/")]];
  const options = {
    input: raw ?? input,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${bin}${path.delimiter}${process.env.PATH}`,
      HOME: home.replaceAll("\\", "/"),
      HC_TERMINAL_ID: "",
      SHELL: "/bin/zsh",
      CLAUDE_CODE_SHELL: "",
      ...env,
    },
    // What Claude Code gives it. A full computer can start no program for 20 seconds.
    timeout: settings.hooks.PreToolUse[0].hooks[0].timeout * 1000,
  };
  return { program, args, options, cwd };
}
// A step that fails never lets a command through in silence. On a full computer
// jq once didn't start, and a merge would have run with nobody asked. Each
// program the hook starts is made to fail in turn, each time it is started.
export const up = (p) => p.replaceAll("\\", "/").replace(/^([A-Za-z]):/, (_, drive) => `/${drive.toLowerCase()}`);
export const programs = Object.fromEntries(
  ["bash", "cat", "jq", "git", "node"].map((name) => [
    name,
    execFileSync(bash, ["-c", `command -v ${name}`], { encoding: "utf8" }).trim(),
  ]),
);
programs.gh = up(path.join(bin, "gh"));
programs.hc = up(path.join(bin, "hc"));
