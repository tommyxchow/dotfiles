#!/usr/bin/env bash
# Tests for orphans.sh. Run: bash plugins/tc/skills/hq/orphans.test.sh
# Stubs make it a Mac whatever runs it: uname says Darwin, and ps and lsof
# answer from a fixture process table, so process-table.sh's macOS branch and
# every rule in orphans.sh run on the same processes. kill only logs. When the
# real machine is Windows, a last case reads its real process table.
here="$(cd "$(dirname "$0")" && pwd)"
script="$here/orphans.sh"
# The stubs sit on PATH in the shell's own form. The fixture's folders use a
# C:/ path on Windows, so none sits under /tmp, which the stubbed Mac counts as
# a temp folder.
base="$(mktemp -d)"
trap 'rm -rf "$base"' EXIT
tmp=$base
command -v cygpath >/dev/null && tmp=$(cygpath -m "$base")
stub="$base/stub"
failed=0
real_uname=$(uname -s)

export HOME="$tmp/home" TMPDIR="$tmp/temp/"
unset TEMP TMP
mkdir -p "$stub/bin" "$tmp/temp"
wt="$HOME/.herdr/worktrees/app"

# The fixture, one process a line: pid|ppid|etime|comm|working folder|args.
cat >"$stub/table" <<EOF
1|0|30-00:00:00|/sbin/launchd|/|/sbin/launchd
100|1|2-00:00:00|/usr/local/bin/herdr-core|$HOME|herdr-core serve
200|100|03:00:00|/usr/local/bin/claude|$wt/ending|claude --name ending
201|200|02:00:00|/bin/bash|$wt/ending|/bin/bash -c pnpm dev --port 3001
202|201|02:00:00|/usr/local/bin/node|$wt/ending|node server.js
203|200|03:00:00|/usr/local/bin/node|$wt/ending|node /usr/local/lib/node_modules/@playwright/mcp/cli.js
210|1|22:00:00|/usr/local/bin/node|$wt/ending|node node_modules/.bin/next dev --port 3002
211|210|22:00:00|/usr/local/bin/node|$wt/ending|node node_modules/next/dist/server/lib/start-server.js
212|1|01:00:00|/Applications/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing|$wt/ending|Google Chrome for Testing --headless=new --remote-debugging-pipe
213|212|01:00:00|/Applications/Google Chrome for Testing.app/Contents/Frameworks/Google Chrome Helper (Renderer)|$wt/ending|Google Chrome Helper (Renderer) --type=renderer
220|100|04:00:00|/usr/local/bin/pnpm|$wt/ending|pnpm dev --port 3003
221|220|04:00:00|/usr/local/bin/node|$wt/ending|node node_modules/.bin/next dev --port 3003
230|1|01:00:00|/usr/local/bin/node|$wt/ending/web|node node_modules/.bin/vite
240|1|1-00:00:00|/usr/local/bin/node|$tmp/main|node server.js
241|1|1-00:00:00|/usr/local/bin/node|$tmp/main/web|node node_modules/.bin/vite --port 5173
250|300|01:00:00|/usr/local/bin/node|$wt/busy|node node_modules/.bin/next dev
251|1|01:00:00|/usr/local/bin/node|$wt/busy|node node_modules/.bin/vitest --watch
260|1|22:05:00|/usr/local/bin/node|$wt/gone|node server.js --port 4000
261|260|22:05:00|/usr/local/bin/esbuild|$wt/gone|esbuild --service=0.19.0 --ping
262|1|05:00|/usr/local/bin/node|$wt/gone|node node_modules/.bin/playwright test
270|1|01:00:00|/Users/me/Library/Caches/ms-playwright/chromium_headless_shell-1200/chrome-headless-shell|$tmp/temp/pw-123|chrome-headless-shell --headless --no-sandbox
271|1|01:00:00|/usr/local/bin/node|$tmp/temp/job|node build.js
272|1|1-00:00:00|/Applications/Google Chrome.app/Contents/MacOS/Google Chrome|/|Google Chrome
280|1|01:00:00|/bin/bash|$wt/gone|/bin/bash
300|100|03:00:00|/usr/local/bin/claude|$wt/busy|claude --name busy
500|1|5-00:00:00|/System/Applications/Utilities/Terminal.app/Contents/MacOS/Terminal|/|Terminal
501|500|01:00:00|/bin/zsh|$wt/ending|-zsh
502|501|01:00:00|/usr/local/bin/node|$wt/ending|node scratch.js
503|1|01:00:00|/usr/local/bin/node|$HOME/.herdr/worktrees/app|node stray.js
504|1|01:00:00|/usr/local/bin/python3|$wt/ending|python3 -m http.server 8000
505|1|01:00:00|/usr/local/bin/node|$wt/ending-two|node server.js
506|1|01:00:00|/usr/local/bin/node|$wt/fix-mcp-auth|node $wt/fix-mcp-auth/node_modules/next/dist/bin/next dev
600|100|01:00:00|/usr/local/bin/node|$wt/nodeagent|node /usr/local/lib/node_modules/@anthropic-ai/claude-code/cli.js
601|600|01:00:00|/usr/local/bin/node|$wt/nodeagent|node server.js
EOF

cat >"$stub/bin/uname" <<'EOF'
#!/usr/bin/env bash
echo Darwin
EOF
# ps: the comm listing when asked for comm, otherwise args.
cat >"$stub/bin/ps" <<'EOF'
#!/usr/bin/env bash
case "$*" in
  *comm=*) awk -F'|' '{ printf "%5s %5s %11s %s\n", $1, $2, $3, $4 }' "$STUB/table" ;;
  *) awk -F'|' '{ printf "%5s %s\n", $1, $6 }' "$STUB/table" ;;
esac
EOF
cat >"$stub/bin/lsof" <<'EOF'
#!/usr/bin/env bash
awk -F'|' '{ printf "p%s\nfcwd\nn%s\n", $1, $5 }' "$STUB/table"
EOF
# kill: logs what it is asked to stop; every process is already gone when
# checked with -0, so nothing gets a KILL.
cat >"$stub/bin/kill" <<'EOF'
#!/usr/bin/env bash
[ "$1" = -0 ] && exit 1
shift
printf '%s\n' "$@" >>"$STUB/killed"
EOF
cat >"$stub/bin/hc" <<'EOF'
#!/usr/bin/env bash
[ "$1" = ls ] && cat "$STUB/ls.json"
EOF
chmod +x "$stub/bin/"*
export STUB="$stub" PATH="$stub/bin:$PATH"

# The live terminals: hq, the worker being ended and its hc dev server, a
# worker still at work, one hc no longer runs, and a terminal in a temp folder.
jq -n --arg wt "$wt" --arg home "$HOME" --arg temp "$tmp/temp" '{terminals: [
  {address: "t1", cwd: "\($home)/dev", state: "live", status: "working"},
  {address: "t2", cwd: "\($wt)/ending", state: "live", status: "done"},
  {address: "t4", cwd: "\($wt)/ending", state: "live", status: null},
  {address: "t3", cwd: "\($wt)/busy", state: "live", status: "working"},
  {address: "t5", cwd: "\($wt)/gone", state: "exited", status: null},
  {address: "t6", cwd: "\($temp)/job", state: "live", status: null},
  {address: "t7", cwd: "\($wt)/nodeagent", state: "live", status: "done"}
]}' >"$stub/ls.json"

fail() { echo "FAIL  $1"; failed=1; }

# The listing.
: >"$stub/killed"
out=$(bash "$script")
[ -s "$stub/killed" ] && fail "the listing stops nothing"
lists() { printf '%s\n' "$out" | grep -q "^orphan .* $1, " || fail "the listing names $1: $2"; }
skips() { printf '%s\n' "$out" | grep -q "^orphan .* $1, " && fail "the listing leaves out $1: $2"; }
lists 260 "another worker's leftover dev server, its worktree's terminal exited"
lists 270 "a headless browser in a temp folder no terminal works in"
lists 505 "a worktree whose name starts with another's is its own"
lists 506 "a dev server in a worktree named for MCP"
printf '%s\n' "$out" | grep -q "^orphan node 506, " || fail "a worktree named for MCP doesn't make its dev server an MCP server"
printf '%s\n' "$out" | grep -q '^orphan node 260, up 22h 5m, in ~/.herdr/worktrees/app/gone, and 1 more under it: node server.js --port 4000$' ||
  fail "a listing line says what, how long, where, and how many more under it"
printf '%s\n' "$out" | grep -q '^orphan headless browser 270, ' || fail "a headless browser is named as one"
skips 261 "a process under a listed one is counted on its line"
skips 262 "a test run up under 10 minutes may still have a parent finishing"
skips 251 "a worktree where a live terminal works isn't orphaned"
for pid in 202 203 210 211 212 230 504; do skips "$pid" "the ended worker's terminal is still live during a listing"; done
skips 240 "a main checkout never counts"
skips 241 "nor its subfolders"
skips 271 "a temp folder a live terminal works in"
skips 272 "a browser that isn't headless"
skips 280 "a bare shell isn't a dev tool"
skips 503 "a repo folder above the worktrees isn't a worktree"
[ "$(printf '%s\n' "$out" | grep -c '^orphan ')" = 4 ] || fail "the listing has exactly four lines, got: $out"

# Ending the worker at pid 200 in $wt/ending, with its hc server t4.
: >"$stub/killed"
out=$(bash "$script" --end "$wt/ending" 200 t2 t4)
killed=$(sort -n "$stub/killed" | tr '\n' ' ')
[ "$killed" = "202 203 210 211 212 230 504 " ] ||
  fail "--end stops exactly the worker's leftovers in its worktree, wanted 202 203 210 211 212 230 504, got $killed"
printf '%s\n' "$out" | grep -q "^stopped node 210 in ~/.herdr/worktrees/app/ending: node node_modules/.bin/next dev --port 3002$" ||
  fail "--end says what it stopped, got: $out"
printf '%s\n' "$out" | grep -q "^stopped headless browser 212 " || fail "--end names a headless browser as one"
printf '%s\n' "$out" | grep -q "^stopped mcp server 203 " || fail "--end names an agent's MCP server as one"
[ "$(head -n 1 "$stub/killed")" = 211 ] || fail "--end stops a child before its parent, got $(tr '\n' ' ' <"$stub/killed")"
# Why each of the rest stays: 201 and 501 are shells, 213 a renderer that dies
# with its browser, 220 and 221 hc's own server, 502 Tommy's terminal, 505
# another worktree, 240 and 241 a main checkout, 260 another worker's.

# Asking first stops nothing and names the same processes.
: >"$stub/killed"
out=$(bash "$script" --would-end "$wt/ending" 200 t2 t4)
[ -s "$stub/killed" ] && fail "--would-end stops nothing"
[ "$(printf '%s\n' "$out" | grep -c '^would stop ')" = 7 ] || fail "--would-end names what --end would stop, got: $out"

# hc prints a Windows folder with backslashes, which a manual --end may pass on.
: >"$stub/killed"
bash "$script" --end "$(printf '%s' "$wt/ending" | tr / '\\')" 200 t2 t4 >/dev/null
[ "$(sort -n "$stub/killed" | tr '\n' ' ')" = "202 203 210 211 212 230 504 " ] ||
  fail "--end takes a worktree written with backslashes, got $(tr '\n' ' ' <"$stub/killed")"

# A worktree another live terminal works in keeps everything.
: >"$stub/killed"
out=$(bash "$script" --end "$wt/ending" 200 t2)
[ -s "$stub/killed" ] && fail "--end stops nothing while a terminal not being ended works in the worktree"
[ -z "$out" ] || fail "--end with nothing to stop prints nothing, got: $out"

# An agent that is itself node is never one of its own leftovers.
: >"$stub/killed"
bash "$script" --end "$wt/nodeagent" 600 t7 >/dev/null
[ "$(tr '\n' ' ' <"$stub/killed")" = "601 " ] || fail "--end spares the agent process, got $(tr '\n' ' ' <"$stub/killed")"

# Another worker's folder is never swept by this one's end.
: >"$stub/killed"
bash "$script" --end "$wt/gone" 999 >/dev/null
[ "$(sort -n "$stub/killed" | tr '\n' ' ')" = "260 261 262 " ] ||
  fail "--end in a worktree with no live terminal stops its leftovers, test runs of any age included"

# No process table means no claims either way.
mv "$stub/table" "$stub/table.off"
: >"$stub/table"
out=$(bash "$script")
[ $? = 1 ] && printf '%s\n' "$out" | grep -q "couldn't read the process table" ||
  fail "an unreadable process table is said, not taken as no orphans"
mv "$stub/table.off" "$stub/table"

# The Windows branch, stubbed: powershell.exe prints what process-table.ps1
# would, with backslashes, a trailing one, and a parent of 0 for one that
# ended; taskkill logs and fails for 702 and 705, and tasklist still shows 705.
win="$(printf '%s' "$wt/win" | tr / '\\')"
upper="$(printf '%s' "$wt/WIN/sub" | tr / '\\')"
main_win="$(printf '%s' "$tmp/main" | tr / '\\')"
printf '%s\n' \
  "10	0	900000	System		" \
  "700	0	7200	node.exe	$win\	node server.js" \
  "701	700	7200	chrome-headless-shell.exe	$win\	chrome-headless-shell --headless" \
  "702	701	7200	chrome-headless-shell.exe	$win\	chrome-headless-shell --headless --type=renderer" \
  "703	0	7200	node.exe	$main_win\	node server.js --port 3000" \
  "704	0	7200	node.exe	$upper\	node node_modules/.bin/vite" \
  "705	0	7200	node.exe	$win\	node stuck.js" >"$stub/wintable"
cat >"$stub/bin/uname" <<'EOF2'
#!/usr/bin/env bash
echo MINGW64_NT-10.0-26300
EOF2
cat >"$stub/bin/powershell.exe" <<'EOF2'
#!/usr/bin/env bash
cat "$STUB/wintable"
EOF2
cat >"$stub/bin/cygpath" <<'EOF2'
#!/usr/bin/env bash
shift
printf '%s\n' "$@"
EOF2
cat >"$stub/bin/taskkill" <<'EOF2'
#!/usr/bin/env bash
for pid; do :; done
echo "$pid" >>"$STUB/killed"
[ "$pid" != 702 ] && [ "$pid" != 705 ]
EOF2
cat >"$stub/bin/tasklist" <<'EOF2'
#!/usr/bin/env bash
case "$*" in *"PID eq 705"*) echo '"node.exe","705","Console","1","40,000 K"' ;; esac
EOF2
chmod +x "$stub/bin/"*
: >"$stub/killed"
out=$(bash "$script" --end "$win" 999)
[ "$(tr '\n' ' ' <"$stub/killed")" = "702 701 700 704 705 " ] ||
  fail "on Windows --end stops children first and folds case, never the main checkout, got $(tr '\n' ' ' <"$stub/killed")"
printf '%s\n' "$out" | grep -q '^stopped headless browser 702 ' ||
  fail "on Windows a process already gone when taskkill reaches it counts as stopped, got: $out"
printf '%s\n' "$out" | grep -q '^could not stop node 705 ' ||
  fail "on Windows a process still up after taskkill is said, got: $out"
rm "$stub/bin/uname" "$stub/bin/powershell.exe" "$stub/bin/cygpath" "$stub/bin/taskkill" "$stub/bin/tasklist"

# The real Windows table: a node process started in a folder shows that folder.
case "$real_uname" in
  MINGW* | MSYS* | CYGWIN*)
    if command -v node >/dev/null; then
      rm -f "$stub/bin/uname" "$stub/bin/ps" "$stub/bin/lsof"
      mkdir -p "$tmp/real"
      (cd "$tmp/real" && exec node -e 'setTimeout(() => {}, 30000)' orphans-test-marker) &
      runner=$!
      for _ in 1 2 3 4 5 6 7 8 9 10; do
        row=$(bash "$here/process-table.sh" --full | awk -F'\t' '$4 == "node.exe" && $6 ~ /orphans-test-marker/')
        [ -n "$row" ] && break
      done
      # -l expands a short 8.3 temp folder, like a CI runner's RUNNER~1,
      # to the long form Windows reports as the working folder.
      want=$(cygpath -m -l "$tmp/real")
      [ "$(printf '%s\n' "$row" | cut -f5 | tr 'A-Z' 'a-z')" = "$(printf '%s' "$want" | tr 'A-Z' 'a-z')" ] ||
        fail "the Windows table reads a process's working folder, wanted $want, got: $row"
      [ "$(printf '%s\n' "$row" | cut -f4)" = node.exe ] || fail "the Windows table names the program, got: $row"
      taskkill //F //PID "$(printf '%s\n' "$row" | cut -f1)" >/dev/null 2>&1
      kill "$runner" 2>/dev/null
    fi
    ;;
esac

[ "$failed" = 0 ] && echo "All orphans tests pass."
exit "$failed"
