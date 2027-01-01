#!/usr/bin/env bash
# Tests for orphans.sh. Run: bash plugins/tc/skills/hq/orphans.test.sh
# Stubs make it a Mac whatever runs it: uname says Darwin, and ps and lsof
# answer from a fixture process table, so process-table.sh's macOS branch and
# every rule in orphans.sh run on the same processes. kill only logs. When the
# real machine is Windows, a last case reads its real process table.
. "$(dirname "$0")/../../../../.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
script="$here/orphans.sh"
# The stubs sit on PATH in the shell's own form, since the colon of a
# C:/ path would split it. The fixture's folders use a
# C:/ path on Windows, so none sits under /tmp, which the stubbed Mac counts as
# a temp folder.
base="$(mktemp -d)" && base="$(cd "$base" && pwd)" || exit 1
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
# Test runs the ending worker started through wrappers, which pass a walk up
# like a shell does. Written with printf, not the heredoc above, since a row
# holds a runnable command a heredoc that ended early would run.
printf '%s\n' \
  "710|200|02:00:00|/bin/zsh|$wt/ending|/bin/zsh -c lockf -t 120 /tmp/app-vitest.lock sh -c 'pnpm vitest run'" \
  "711|710|02:00:00|/usr/bin/lockf|$wt/ending|lockf -t 120 /tmp/app-vitest.lock sh -c 'pnpm vitest run'" \
  "712|711|02:00:00|/bin/sh|$wt/ending|sh -c pnpm vitest run" \
  "713|712|02:00:00|/usr/local/bin/node|$wt/ending|node node_modules/.bin/vitest run" \
  "714|200|02:00:00|/usr/bin/make|$wt/ending|make test" \
  "715|714|02:00:00|/usr/local/bin/node|$wt/ending|node --test" \
  "716|200|02:00:00|/usr/bin/caffeinate|$wt/ending|caffeinate -i node long-job.js" \
  "717|716|02:00:00|/usr/local/bin/node|$wt/ending|node long-job.js" \
  "718|200|02:00:00|/usr/bin/xargs|$wt/ending|xargs -n 1 node check.js" \
  "719|718|02:00:00|/usr/local/bin/node|$wt/ending|node check.js" \
  "720|200|02:00:00|/usr/bin/flock|$wt/ending|flock /tmp/app.lock node build.js" \
  "721|720|02:00:00|/usr/local/bin/node|$wt/ending|node build.js" >>"$stub/table"
# A worker in a shared main checkout (agent 800), and a sibling session of
# Tommy's in the same folder (agent 810) whose test run and dev server must
# stay up when the worker ends. 240 and 241, also in that folder, lost their
# parents and aren't the worker's either.
printf '%s\n' \
  "800|100|03:00:00|/usr/local/bin/claude|$tmp/main|claude --name shared" \
  "801|800|02:00:00|/bin/zsh|$tmp/main|/bin/zsh -c lockf -t 60 /tmp/main-vitest.lock sh -c 'pnpm vitest run'" \
  "802|801|02:00:00|/usr/bin/lockf|$tmp/main|lockf -t 60 /tmp/main-vitest.lock sh -c 'pnpm vitest run'" \
  "803|802|02:00:00|/bin/sh|$tmp/main|sh -c pnpm vitest run" \
  "804|803|02:00:00|/usr/local/bin/node|$tmp/main|node node_modules/.bin/vitest run" \
  "805|800|02:00:00|/usr/local/bin/node|$tmp/main/web|node node_modules/.bin/vite --port 5180" \
  "810|100|03:00:00|/usr/local/bin/claude|$tmp/main|claude --name sibling" \
  "811|810|02:00:00|/bin/zsh|$tmp/main|/bin/zsh -c lockf -t 60 /tmp/main-vitest.lock sh -c 'pnpm vitest run'" \
  "812|811|02:00:00|/usr/bin/lockf|$tmp/main|lockf -t 60 /tmp/main-vitest.lock sh -c 'pnpm vitest run'" \
  "813|812|02:00:00|/bin/sh|$tmp/main|sh -c pnpm vitest run" \
  "814|813|02:00:00|/usr/local/bin/node|$tmp/main|node node_modules/.bin/vitest run" \
  "815|810|02:00:00|/usr/local/bin/node|$tmp/main|node node_modules/.bin/vite --port 5181" \
  "820|500|01:00:00|/bin/zsh|$tmp/main|-zsh" \
  "821|820|01:00:00|/usr/local/bin/node|$tmp/main|node scratch.js" >>"$stub/table"

# The chrome-devtools helper on Tommy's real Chrome, wherever it was started, beside one that runs
# a clean test browser, which is a leftover like any other.
helper="/usr/local/lib/node_modules/chrome-devtools-mcp/out/Default/gen/src/daemon/daemon.js --viaCli"
printf '%s\n' \
  "830|1|01:00:00|/usr/local/bin/node|$wt/gone|node $helper --auto-connect" \
  "831|1|01:00:00|/usr/local/bin/node|$tmp/temp/chrome|node $helper --auto-connect" \
  "832|1|01:00:00|/usr/local/bin/node|$tmp/temp/clean|node $helper" \
  "833|200|01:00:00|/usr/local/bin/node|$wt/ending|node $helper --auto-connect" >>"$stub/table"

cat >"$stub/bin/uname" <<'EOF'
#!/bin/bash
echo Darwin
EOF
# ps: the comm listing when asked for comm, otherwise args.
cat >"$stub/bin/ps" <<'EOF'
#!/bin/bash
case "$*" in
  *lstart=*) awk -F'|' -v changed="$(cat "$STUB/reused" 2>/dev/null)" '{ printf "%5s Wed Jan  1 10:00:0%d 2025\n", $1, ($1 == changed) }' "$STUB/table" ;;
  *comm=*) awk -F'|' '{ printf "%5s %5s %11s %s\n", $1, $2, $3, $4 }' "$STUB/table" ;;
  *) awk -F'|' '{ printf "%5s %s\n", $1, $6 }' "$STUB/table" ;;
esac
EOF
cat >"$stub/bin/lsof" <<'EOF'
#!/bin/bash
awk -F'|' '{ printf "p%s\nfcwd\nn%s\n", $1, $5 }' "$STUB/table"
EOF
# kill: logs what it is asked to stop; every process is already gone when
# checked with -0, so nothing gets a KILL.
cat >"$stub/bin/kill" <<'EOF'
#!/bin/bash
[ "$1" != -0 ] || { [ -e "$STUB/reused" ]; exit; }
[ "$1" != -TERM ] || [ ! -e "$STUB/reuse" ] || echo "$2" >"$STUB/reused"
shift
printf '%s\n' "$@" >>"$STUB/killed"
EOF
cat >"$stub/bin/hc" <<'EOF'
#!/bin/bash
[ "$1" = ls ] && cat "$STUB/ls.json"
EOF
chmod +x "$stub/bin/"*
export STUB="$stub" PATH="$stub/bin:$PATH"
[ "$(command -v hc)" = "$stub/bin/hc" ] || { echo "FAIL  the fake hc isn't the one found, so nothing ran" >&2; exit 1; }

# The live terminals: hq, the worker being ended and its hc dev server, a
# worker still at work, one hc no longer runs, a terminal in a temp folder,
# and in the shared main checkout a finished worker and a session at work.
jq -n --arg wt "$wt" --arg home "$HOME" --arg temp "$tmp/temp" --arg main "$tmp/main" '{terminals: [
  {address: "t1", cwd: "\($home)/dev", state: "live", status: "working"},
  {address: "t2", cwd: "\($wt)/ending", state: "live", status: "done"},
  {address: "t4", cwd: "\($wt)/ending", state: "live", status: null},
  {address: "t3", cwd: "\($wt)/busy", state: "live", status: "working"},
  {address: "t5", cwd: "\($wt)/gone", state: "exited", status: null},
  {address: "t6", cwd: "\($temp)/job", state: "live", status: null},
  {address: "t7", cwd: "\($wt)/nodeagent", state: "live", status: "done"},
  {address: "t8", cwd: $main, state: "live", status: "done"},
  {address: "t9", cwd: $main, state: "live", status: "working"}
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
lists 832 "a clean test browser's helper, left in a temp folder"
skips 830 "the helper on Tommy's real Chrome, in a worktree"
skips 831 "the helper on Tommy's real Chrome, in a temp folder"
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
[ "$(printf '%s\n' "$out" | grep -c '^orphan ')" = 5 ] || fail "the listing has exactly five lines, got: $out"

# Ending the worker at pid 200 in $wt/ending, with its hc server t4.
: >"$stub/killed"
out=$(bash "$script" --end "$wt/ending" 200 t2 t4)
killed=$(sort -n "$stub/killed" | tr '\n' ' ')
[ "$killed" = "202 203 210 211 212 230 504 713 715 717 719 721 " ] ||
  fail "--end stops exactly the worker's leftovers in its worktree, wanted 202 203 210 211 212 230 504 713 715 717 719 721, got $killed"
printf '%s\n' "$out" | grep -q "^stopped node 210 in ~/.herdr/worktrees/app/ending: node node_modules/.bin/next dev --port 3002$" ||
  fail "--end says what it stopped, got: $out"
printf '%s\n' "$out" | grep -q "^stopped headless browser 212 " || fail "--end names a headless browser as one"
printf '%s\n' "$out" | grep -q "^stopped mcp server 203 " || fail "--end names an agent's MCP server as one"
[ "$(head -n 1 "$stub/killed")" = 211 ] || fail "--end stops a child before its parent, got $(tr '\n' ' ' <"$stub/killed")"
printf '%s\n' "$out" | grep -q "^stopped test run 713 " || fail "--end reaches a test run behind lockf and sh, got: $out"
# Why each of the rest stays: 201, 501, and 710-720 are shells and wrappers,
# 213 a renderer that dies with its browser, 220 and 221 hc's own server, 502
# Tommy's terminal, 505 another worktree, 240 and 241 a main checkout, 260
# another worker's.

# hc prints a Windows folder with backslashes, which a manual --end may pass on.
: >"$stub/killed"
bash "$script" --end "$(printf '%s' "$wt/ending" | tr / '\\')" 200 t2 t4 >/dev/null
[ "$(sort -n "$stub/killed" | tr '\n' ' ')" = "202 203 210 211 212 230 504 713 715 717 719 721 " ] ||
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

# A worker in a shared checkout stops only what its own agent started there,
# though a session at work shares the folder: never that session's test run
# behind the same lock or its server, Tommy's terminal there, or 240 and 241,
# whose parents ended.
: >"$stub/killed"
out=$(bash "$script" --end-shared "$tmp/main" 800 t8)
[ "$(sort -n "$stub/killed" | tr '\n' ' ')" = "804 805 " ] ||
  fail "--end-shared stops only the worker's own processes, wanted 804 805, got $(tr '\n' ' ' <"$stub/killed")"
printf '%s\n' "$out" | grep -q "^stopped test run 804 " || fail "--end-shared says what it stopped, got: $out"
: >"$stub/killed"
# --started, beside a live session: 251, up an hour, lost its parent, and 250
# runs under the agent (300).
out=$(bash "$script" --started "$wt/busy" 300 3600)
[ "$(printf '%s\n' "$out" | grep -c '^would stop ')" = 2 ] || fail "--started names what is under the agent and what is as old as its close, got: $out"
out=$(bash "$script" --started "$wt/busy" 300 3601)
[ "$(printf '%s\n' "$out" | grep -o '^would stop node [0-9]*')" = "would stop node 250" ] || fail "--started leaves out a parentless process newer than the close, got: $out"
out=$(bash "$script" --started "$wt/busy" 999 3601)
[ -z "$out" ] || fail "--started leaves out what runs under another agent, got: $out"
# Under the ending worker (200): a server in any language counts, and so does
# one whose folder can't be read. A bare shell, its MCP server with what that
# runs, a language server, and a process in another folder don't.
cp "$stub/table" "$stub/table.before"
printf '%s\n' \
  "730|200|01:00:00|/bin/zsh|$wt/ending|/bin/zsh -c go run ./cmd/server" \
  "731|730|01:00:00|/usr/local/bin/go|$wt/ending|go run ./cmd/server" \
  "732|200|01:00:00|/usr/bin/ruby||ruby app.rb" \
  "733|200|01:00:00|/bin/zsh|$wt/ending|/bin/zsh" \
  "734|203|01:00:00|/usr/local/bin/chrome|$wt/ending|chrome --headless" \
  "735|200|01:00:00|/usr/local/bin/node|$wt/ending|node node_modules/typescript-language-server/lib/cli.mjs --stdio" \
  "737|200|01:00:00|C:/Users/me/.local/bin/claude.exe|$wt/ending|rg --ant-search-server" \
  "736|200|01:00:00|/usr/local/bin/go|$tmp/main|go run ./other" >>"$stub/table"
# Servers whose options or folder only mention such a name, then helpers in the
# ways they are started.
printf '%s\n' \
  "750|200|01:00:00|/usr/local/bin/node|$wt/ending|node server.js --config configs/mcp-dev.json" \
  "751|200|01:00:00|/usr/local/bin/node|$wt/ending|node --require ./mcp-log.js server.js" \
  "752|200|01:00:00|/usr/local/bin/node|$wt/ending|node tools/mcp-board/server.js" \
  "753|200|01:00:00|/usr/local/bin/node|$wt/ending|node server.js --log language-server.log" \
  "754|200|01:00:00|/usr/local/bin/deno|$wt/ending|deno run --config mcp-dev.json server.ts" \
  "755|200|01:00:00|/usr/local/bin/node|$wt/ending|node --watch-path ./mcp server.js" \
  "756|200|01:00:00|/usr/local/bin/npm|$wt/ending|npm --workspace packages/mcp run dev" \
  "757|200|01:00:00|/usr/local/bin/pnpm|$wt/ending|pnpm run dev:mcp" \
  "758|200|01:00:00|/usr/local/bin/bun|$wt/ending|bun run mcp" \
  "759|200|01:00:00|/usr/local/bin/bun|$wt/ending|bun --config mcp.toml run server.ts" \
  "770|200|01:00:00|C:/Program Files/nodejs/node.exe|$wt/ending|\"C:\\Program Files\\nodejs\\node.exe\" server.js --config configs/mcp-dev.json" \
  "771|200|01:00:00|C:/Program Files/nodejs/node.exe|$wt/ending|\"C:\\Program Files\\nodejs\\node.exe\" \"C:\\my apps\\web\\server.js\" --log \"mcp.log\"" \
  "773|200|01:00:00|/usr/local/bin/node|$wt/ending|node /opt/pnpm/bin/pnpm.mjs mcp" \
  "774|200|01:00:00|/usr/local/bin/node|$wt/ending|node $wt/ending/.yarn/releases/yarn-4.1.0.cjs mcp" \
  "775|200|01:00:00|/usr/local/bin/node|$wt/ending|node server.js mcp" \
  "776|200|01:00:00|/usr/local/bin/node|$wt/ending|some-launcher mcp" \
  "777|200|01:00:00|/usr/local/bin/node|$wt/ending|npx @modelcontextprotocol/inspector" \
  "778|200|01:00:00|/usr/local/bin/node|$wt/ending|uvx fastmcp dev server.py" \
  "780|200|01:00:00|/usr/local/bin/node|$wt/ending|\"C:\\Program Files\\nodejs\\node.exe\" \"C:\\npm\\node_modules\\corepack\\dist\\pnpx.js\" @playwright/mcp@latest" \
  "781|200|01:00:00|/usr/local/bin/node|$wt/ending|node /opt/pnpm/bin/pnpm.mjs dlx @playwright/mcp@latest" \
  "782|200|01:00:00|/usr/local/bin/node|$wt/ending|node $wt/ending/.yarn/releases/yarn-4.1.0.cjs dlx @playwright/mcp" \
  "783|200|01:00:00|/usr/local/bin/node|$wt/ending|node $wt/ending/node_modules/shadcn/dist/index.js mcp" \
  "784|200|01:00:00|/usr/local/bin/node|$wt/ending|docker mcp gateway run" \
  "772|200|01:00:00|C:/Program Files/nodejs/node.exe|$wt/ending|\"C:\\Program Files\\nodejs\\node.exe\" \"C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npx-cli.js\" -y @playwright/mcp@latest" \
  "760|200|01:00:00|/usr/local/bin/node|$wt/ending|npx -y @modelcontextprotocol/server-filesystem ." \
  "761|200|01:00:00|/usr/local/bin/node|$wt/ending|npm exec shadcn@latest mcp" \
  "762|200|01:00:00|/usr/local/bin/python3|$wt/ending|python3 -m mcp_server_fetch" \
  "763|200|01:00:00|C:/Program Files/nodejs/node.exe|$wt/ending|\"C:\\Program Files\\nodejs\\node.exe\" \"C:\\My Tools\\figma-mcp\\dist\\index.js\"" \
  "765|200|01:00:00|/usr/local/bin/node|$wt/ending|npx -y @playwright/mcp@latest --headless" \
  "766|200|01:00:00|/usr/local/bin/pnpm|$wt/ending|pnpm dlx mcp-server-git" \
  "767|200|01:00:00|/usr/local/bin/uv|$wt/ending|uv run --with mcp fastmcp run /opt/notes/server.py" \
  "764|200|01:00:00|/usr/local/bin/dart|$wt/ending|dart language-server --protocol=lsp" >>"$stub/table"
out=$(bash "$script" --started "$wt/ending" 200 999999)
for pid in 731 732 202 713 750 751 752 753 754 755 756 757 758 759 770 771 773 774 775 776 777 778; do
  printf '%s\n' "$out" | grep -q " $pid in " || fail "--started names $pid, which ending the agent would stop, got: $out"
done
for pid in 730 733 203 734 735 736 737 760 761 762 763 764 765 766 767 772 780 781 782 783 784; do
  printf '%s\n' "$out" | grep -q " $pid in " && fail "--started leaves out $pid, which nobody else uses there"
done
# Asked about anywhere, one in another folder counts too, and a helper still doesn't.
out=$(ORPHANS_ANYWHERE=1 bash "$script" --started "$wt/ending" 200 999999)
printf '%s\n' "$out" | grep -q " 736 in " || fail "--started names one outside the folder when asked about anywhere, got: $out"
printf '%s\n' "$out" | grep -q " 735 in " && fail "--started leaves out a language server when asked about anywhere"
# A folder or a shell that only mentions such a name hides no server: in the
# worktree's path in either form, and in a log beside the server's folder.
unixy=$(printf '%s' "$wt" | sed 's|^\([A-Za-z]\):|/\1|')
for name in fix-mcp-auth fix-language-server; do
  cp "$stub/table.before" "$stub/table"
  printf '%s\n' \
    "740|200|01:00:00|/bin/bash|$wt/$name|bash -c cd $unixy/$name && node server.js" \
    "741|740|01:00:00|/usr/local/bin/node|$wt/$name|node server.js" \
    "742|200|01:00:00|/bin/bash|$wt/$name/web|bash -c node web.js > $wt/$name/dev.log" \
    "743|742|01:00:00|/usr/local/bin/node|$wt/$name/web|node $wt/$name/node_modules/vite/bin/vite.js" \
    "744|200|01:00:00|/usr/local/bin/node|$wt/$name|\"/opt/my node/bin/node\" \"$wt/$name/node_modules/vite/bin/vite.js\"" >>"$stub/table"
  out=$(bash "$script" --started "$wt/$name" 200 999999)
  for pid in 741 743 744; do
    printf '%s\n' "$out" | grep -q " $pid in " || fail "--started names $pid in $name, got: $out"
  done
done
mv "$stub/table.before" "$stub/table"
bash "$script" --started "$wt/busy" 0 1 >/dev/null 2>&1 && fail "--started with no agent pid fails rather than finding nothing"
[ -s "$stub/killed" ] && fail "--started stops nothing"

# With no agent to trace to, nothing in a shared checkout is the worker's.
for agent in 0 1 01 00 x; do
  : >"$stub/killed"
  bash "$script" --end-shared "$tmp/main" "$agent" t8 >/dev/null 2>&1
  [ -s "$stub/killed" ] && fail "--end-shared with agent pid $agent stops nothing, got $(tr '\n' ' ' <"$stub/killed")"
done

# Another worker's folder is never swept by this one's end.
: >"$stub/killed"
bash "$script" --end "$wt/gone" 999 >/dev/null
[ "$(sort -n "$stub/killed" | tr '\n' ' ')" = "260 261 262 " ] ||
  fail "--end in a worktree with no live terminal stops its leftovers, test runs of any age included"

# --stop ends one the listing names, with what runs under it at any age, and nothing else in or below its folder, where
# another session's may be.
cp "$stub/table" "$stub/table.before"
printf '%s\n' \
  "900|1|01:00:00|/usr/local/bin/node|$tmp/temp/left|node left.js" \
  "901|900|00:30|/usr/local/bin/node|$tmp/temp/left|node child.js" \
  "902|1|00:30|/usr/local/bin/node|$tmp/temp/left/other/work|node --test" \
  "903|1|01:00:00|/usr/local/bin/node|$tmp/temp/left/other/work|node server.js" >>"$stub/table"
stops() {
  : >"$stub/killed"
  out=$(bash "$script" --stop $1)
  [ "$(tr '\n' ' ' <"$stub/killed")" = "$2" ] || fail "--stop $1 $3, wanted ${2:-nothing}, got $(tr '\n' ' ' <"$stub/killed")"
}
stops 900 "901 900 " "ends that one and its child, and no other session's"
stops "260 903" "261 260 903 " "takes several"
stops 902 "" "leaves one too young for the listing"
printf '%s\n' "$out" | grep -q "^orphans: 902 isn't a leftover" || fail "--stop says what it left alone, got: $out"
stops 901 "" "goes by the lines of the listing"
stops 251 "" "leaves one where a live terminal works"
stops 830 "" "leaves the helper on Tommy's real Chrome"
stops 502 "" "leaves what runs in Tommy's own terminal"
bash "$script" --stop >/dev/null 2>&1 && fail "--stop with no pid fails"
bash "$script" --stop 900x >/dev/null 2>&1 && fail "--stop with something else fails"
mv "$stub/table.before" "$stub/table"

# No process table means no claims either way.
: >"$stub/killed"
touch "$stub/reuse"
out=$(bash "$script" --end "$wt/nodeagent" 600 t7)
[ "$(cat "$stub/killed")" = 601 ] || fail "a reused number never gets a second signal"
rm -f "$stub/reused" "$stub/reuse"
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
  "700	998	7200	node.exe	$win\	node server.js" \
  "701	700	7200	chrome-headless-shell.exe	$win\	chrome-headless-shell --headless" \
  "702	701	7200	chrome-headless-shell.exe	$win\	chrome-headless-shell --headless --type=renderer" \
  "703	0	7200	node.exe	$main_win\	node server.js --port 3000" \
  "704	0	7200	node.exe	$upper\	node node_modules/.bin/vite" \
  "706	0	7200	node.EXE	$win\	C:\\pnpm\\bin\\node.exe C:\\pnpm\\chrome-devtools-mcp\\out\\daemon\\daemon.js --viaCli --auto-connect" \
  "705	0	7200	node.exe	$win\	node stuck.js" >"$stub/wintable"
cat >"$stub/bin/uname" <<'EOF2'
#!/bin/bash
echo MINGW64_NT-10.0-26300
EOF2
cat >"$stub/bin/powershell.exe" <<'EOF2'
#!/bin/bash
echo read >>"$STUB/listings"
awk '{print $0 "\t123456789"}' "$STUB/wintable"
EOF2
cat >"$stub/bin/cygpath" <<'EOF2'
#!/bin/bash
shift
printf '%s\n' "${@#/gitbash}"
EOF2
cat >"$stub/bin/taskkill" <<'EOF2'
#!/bin/bash
for pid; do :; done
echo "$pid" >>"$STUB/killed"
[ "$pid" != 702 ] && [ "$pid" != 705 ]
EOF2
cat >"$stub/bin/tasklist" <<'EOF2'
#!/bin/bash
case "$*" in *"PID eq 705"*) echo '"node.exe","705","Console","1","40,000 K"' ;; esac
EOF2
chmod +x "$stub/bin/"*
: >"$stub/killed"
out=$(bash "$script" --end "$win" 999)
[ "$(wc -l <"$stub/listings")" -eq 4 ] || fail "one initial table and one per depth, got $(wc -l <"$stub/listings")"
[ "$(tr '\n' ' ' <"$stub/killed")" = "702 701 700 704 705 " ] ||
  fail "on Windows --end stops children first and folds case, never the main checkout, got $(tr '\n' ' ' <"$stub/killed")"
printf '%s\n' "$out" | grep -q '^stopped headless browser 702 ' ||
  fail "on Windows a process already gone when taskkill reaches it counts as stopped, got: $out"
printf '%s\n' "$out" | grep -q '^could not stop node 705 ' ||
  fail "on Windows a process still up after taskkill is said, got: $out"
# On my yes to one, and then to one with a child the listing doesn't count yet.
: >"$stub/killed"
bash "$script" --stop 704 >/dev/null
[ "$(tr '\n' ' ' <"$stub/killed")" = "704 " ] || fail "on Windows --stop ends only the one picked, got $(tr '\n' ' ' <"$stub/killed")"
rm "$stub/bin/uname" "$stub/bin/powershell.exe" "$stub/bin/cygpath" "$stub/bin/taskkill" "$stub/bin/tasklist"

# The real Windows table: a node process started in a folder shows that folder, and a parent whose number a newer program has by
# now is no parent, since ending what's under that one would take a stranger along.
case "$real_uname" in
  MINGW* | MSYS* | CYGWIN*)
    table=$(cygpath -w "$here/process-table.ps1")
    out=$(powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "function Get-CimInstance {
      foreach (\$row in @(900001, 900000, 0), @(900002, 900001, 2), @(900003, 900001, -2)) {
        [pscustomobject]@{ ProcessId = \$row[0]; ParentProcessId = \$row[1]; CreationDate = (Get-Date).AddMinutes(\$row[2] - 60); Name = 'x.exe'; CommandLine = 'x' }
      }
    }; . '$table'" | cut -f1,2 | tr '\t\r\n' ': ,' | tr -d ' ')
    [ "$out" = "900001:0,900002:900001,900003:0," ] ||
      fail "a program older than the one that has its parent's number has lost its parent, got $out"
    if command -v node >/dev/null; then
      rm -f "$stub/bin/uname" "$stub/bin/ps" "$stub/bin/lsof"
      mkdir -p "$tmp/real"
      # Named for this run, since the real table holds every run's, and what it finds here is stopped below.
      marker=orphans-test-marker-$$
      (cd "$tmp/real" && exec node -e 'setTimeout(() => {}, 60000)' "$marker") &
      runner=$!
      # Polled to a deadline, since a busy CI runner can take longer than ten
      # quick reads to list a process it just started.
      deadline=$((SECONDS + 30))
      while [ "$SECONDS" -lt "$deadline" ]; do
        row=$(bash "$here/process-table.sh" --full | awk -F'\t' -v marker="$marker" 'tolower($4) == "node.exe" && $6 ~ (marker "([^0-9]|$)")')
        [ -n "$row" ] && break
      done
      # -l expands a short 8.3 temp folder, like a CI runner's RUNNER~1,
      # to the long form Windows reports as the working folder.
      want=$(cygpath -m -l "$tmp/real")
      [ "$(printf '%s\n' "$row" | cut -f5 | tr 'A-Z' 'a-z')" = "$(printf '%s' "$want" | tr 'A-Z' 'a-z')" ] ||
        fail "the Windows table reads a process's working folder, wanted $want, got: $row"
      [ "$(printf '%s\n' "$row" | cut -f4 | tr 'A-Z' 'a-z')" = node.exe ] || fail "the Windows table names the program, got: $row"
      taskkill //F //PID "$(printf '%s\n' "$row" | cut -f1)" >/dev/null 2>&1
      kill "$runner" 2>/dev/null
    fi
    ;;
esac

[ "$failed" = 0 ] && echo "All orphans tests pass."
exit "$failed"
