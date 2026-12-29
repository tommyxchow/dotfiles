#!/usr/bin/env bash
# A Claude Code PreToolUse hook for the Bash tool. Claude Code stops some deletes
# at a permission prompt even in auto mode, and the person had to get up and
# answer it, or it ran out of time. This stops the same ones first and says how to
# write them, so the agent fixes it alone. rm-guard.jq lists them. PowerShell's
# deletes are refused there without a prompt, so they aren't this hook's.
#
# It also stops a delete between two shell -c scripts, which Claude Code misreads,
# and a command Claude Code can't read, which it asks about in case a
# delete is hidden in it. rm-guard.jq says which, and when that can go.
#
# Exit 2 blocks the command and shows stderr to the agent. checked lets it run, and
# tells guards.sh this got to its end. Any other exit means a step failed, and
# guards.sh blocks on it. It must stay portable to Git Bash on Windows and
# bash 3.2 on macOS.
checked() { exit "${GUARD_CHECKED:-0}"; }

# guards.sh has already read and filtered this input. Let jq read its
# copy directly. Only a standalone run needs its own filter.
mode=${1:-}
if [ -z "${GUARD_CHECKED:-}" ]; then
  mode=
  input=$(cat) && [[ $input == *'}' ]] || exit 1
  case "$input" in
    *rm*[\$\*]* | *rm*..* | *rm*sh* | *sh*rm* | *'$${'* | *'$$('*) ;;
    *[rR][mM]*)
      exe='(^|\\n|\\t|[^A-Za-z0-9_.-])[rR][mM]([dD][iI][rR])?([.][eE][xX][eE])?([^A-Za-z0-9_.|;&-]|$)'
      [[ $input =~ $exe ]] || checked
      mode=exe ;;
    *) checked ;;
  esac
  exec <<<"$input" || exit 1
fi

# Leave room in the hook's 45 seconds for other guards. Limit jq itself:
# one regex can take the whole time between two jq instructions.
timed() {
  local seconds=$1 program
  shift
  if [[ $OSTYPE == msys* || $OSTYPE == cygwin* ]]; then
    # Git Bash's timeout can report 124 only after a native program finishes.
    # Have Node start that exact executable and wait for it to die on timeout.
    # A shell script on PATH still needs Git Bash to run it.
    program=$(type -P "$1") || return 1
    if [[ -f $program.exe || $program == *.exe ]]; then
      shift
      NODE_OPTIONS= node -e '
        const [, seconds, program, ...args] = process.argv;
        const { spawn } = require("node:child_process");
        const tag = require("node:crypto").randomUUID();
        // A launcher can leave jq holding the hook open. Give it pipes
        // owned by this timer, so a timeout closes them with the launcher.
        const parser = spawn(program, ["--arg", "guardRun", tag, ...args], {
          stdio: ["inherit", "pipe", "pipe"],
        });
        // PowerShell startup alone took 4.6s under load. Only warm it for
        // slow checks. It may pin a handle early but needs our word to stop it.
        let helper;
        function prepare() {
          const shell = require("node:path").join(process.env.SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe");
          helper = spawn(shell, ["-NoProfile", "-NonInteractive", "-Command", `
            $ErrorActionPreference = "Stop"
            function findParser {
              $parent = "ParentProcessId = ${parser.pid}"
              foreach ($row in Get-CimInstance Win32_Process -Filter $parent) {
                if ($row.Name -ne "jq.exe" -or !$row.CommandLine.Contains("${tag}")) { continue }
                $p = [Diagnostics.Process]::GetProcessById($row.ProcessId)
                $null = $p.Handle
                $live = Get-CimInstance Win32_Process -Filter "$parent AND ProcessId = $($p.Id)"
                if ($live.Name -eq "jq.exe" -and $live.CommandLine.Contains("${tag}")) { return $p }
              }
            }
            $child = findParser
            if ([Console]::ReadLine() -cne "stop") { exit }
            if (!$child) { $child = findParser }
            if ($child) { $child.Kill(); $child.WaitForExit() }
          `], { stdio: ["pipe", "ignore", "ignore"] });
          // Missing or failed cleanup cannot change the verdict.
          helper.on("error", () => {});
          helper.stdin.on("error", () => {});
        }
        const limit = Number(seconds) * 1000;
        const end = performance.now() + limit;
        const warm = setTimeout(prepare, 2000);
        const deadline = setTimeout(() => finish(124), limit);
        const output = [];
        let remaining = 1024 * 1024; // Same combined output limit as spawnSync.
        for (const stream of [parser.stdout, parser.stderr]) {
          stream.on("error", () => finish(1));
          stream.on("data", chunk => {
            remaining -= chunk.length;
            if (remaining < 0) return finish(1);
            if (stream === parser.stdout) output.push(chunk);
            else process.stderr.write(chunk);
          });
        }
        parser.on("error", () => finish(1));
        parser.on("close", code => finish(performance.now() >= end ? 124 : code ?? 1, true));
        function finish(code, closed = false) {
          if (process.exitCode !== undefined) return;
          process.exitCode = code;
          clearTimeout(warm);
          clearTimeout(deadline);
          if (!code) process.stdout.write(Buffer.concat(output));
          if (closed || !parser.pid) return helper?.kill();
          parser.kill();
          parser.stdout.destroy();
          parser.stderr.destroy();
          if (!helper) prepare();
          helper.stdin.end("stop\n");
          setTimeout(() => helper.kill(), 6000).unref();
        }
      ' "$seconds" "$program" "$@"
      return $?
    fi
  fi
  if [[ $OSTYPE == darwin* ]]; then
    # exec preserves the alarm when the system Perl becomes jq.
    /usr/bin/perl -e 'alarm shift; exec @ARGV or die $!' "$seconds" "$@"
  else
    /usr/bin/timeout --foreground -s KILL "$seconds" "$@"
  fi
}
here="${BASH_SOURCE[0]%/*}"
found=$(timed 5 jq -r -L "$here" --arg mode "$mode" -f "$here/rm-guard.jq")
case $? in
  0) ;;
  124|137|142)
    echo "Blocked, and nothing ran: the deletion check took too long. Split a long command into smaller parts. If it's short, the computer may be busy, so run it again." >&2
    exit 2 ;;
  *) exit 1 ;;
esac
found="${found//$'\r'/}"
[ "$found" != end ] || checked
[[ $found == *$'\n'end ]] || exit 1
found="${found%$'\n'end}"
if [ "$found" = '$$' ]; then
  echo 'Blocked, and nothing ran: Claude Code can'"'"'t read `$${` or `$$(` in a command and would stop to ask. Write that text with the Write tool.' >&2
  exit 2
fi
if [ "$found" = between ]; then
  echo 'Blocked, and nothing ran: Claude Code can'"'"'t read the `-c` script after this delete and would stop to ask, whatever the path. Run the delete in a command of its own, with the folder'"'"'s full path.' >&2
  exit 2
fi
case $'\n'"$found"$'\n' in *$'\n'body$'\n'*)
  echo 'Blocked, and nothing ran: Claude Code can'"'"'t read a function or a `case` that runs a shell, deletes, and has a flag like the `-c` in `grep -c` or `git -c`, and would stop to ask. Run the delete outside it, or in a command of its own.' >&2
  exit 2 ;;
esac
target=${found%%$'\n'*}
case "$target" in
  *\$*) ;;
  *..*)
    echo "Blocked, and nothing ran: Claude Code would stop this delete at a permission prompt, since it can't tell where the \`..\` in \`$target\` leads. Write the full path without it." >&2
    exit 2 ;;
  *)
    echo "Blocked, and nothing ran: Claude Code would stop this delete at a permission prompt, since it can't tell which folder \`$target\` is in. Write the folder's full path in the delete, like \`rm -f C:/work/out/*\`." >&2
    exit 2 ;;
esac
echo "Blocked, and nothing ran: Claude Code would stop this delete at a permission prompt, since \`$target\` could mean far more than you intend if a variable is empty. Write the folder's full path, or guard every variable in it, like \`\"\${DIR:?}/\${name:?}\"\` or \`\"\${DIR:?}\"/*\`." >&2
exit 2
