#!/usr/bin/env bash
# Usage: orphans.sh
#        orphans.sh --end <worktree> <agent pid> [<address>...]
#        orphans.sh --end-shared <checkout> <agent pid> [<address>...]
#        orphans.sh --started <worktree> <agent pid> <seconds>
#        orphans.sh --stop <pid>...
#
# Finds what a worker started outside hc and left behind: dev servers, test
# runs, and headless browsers whose parents have ended. On its own it only
# lists them, one line per process tree, across every worktree under
# ~/.herdr/worktrees and the temp folder, and stops nothing. With --end, which
# finished-workers.sh --apply runs just before it ends a worker, it stops the
# ones in that worker's own worktree and prints a line for each. --end-shared
# does the same for a worker in a checkout other sessions share, like a main
# checkout, and stops only what that worker's own agent started. --started is
# for a worker that may have to stay up, like one whose worktree another live
# session still works in, or whose close leaves something running: it prints,
# and never stops, what the worker may have started there, since its end would
# take it along. That is anything that traces to its agent, whatever program
# it is, but for a bare shell and the helpers that serve only it, like its MCP
# and language servers, and a dev tool up at least <seconds>, the age of its close, whose parent
# has ended. --stop is for the ones Tommy said yes to: it stops each <pid> the
# listing would name right now, with what runs under it, and nothing beside it.
#
# A process counts when all of these hold:
#   - it is a dev tool (node, bun, deno, a package manager, esbuild, dart,
#     python) or a headless browser;
#   - its working folder is inside a worktree under ~/.herdr/worktrees or the
#     temp folder, so a main checkout never counts; with --end or
#     --end-shared, only inside <worktree> or <checkout>;
#   - walking up its parents through shells, wrappers like lockf or make, dev
#     tools, and browsers only reaches one that has ended (launchd on macOS)
#     or, with --end, the worker's own agent process at <agent pid>, so a
#     process Tommy started from his own terminal never counts; with
#     --end-shared, only the agent counts, since in a shared checkout a
#     process whose parent ended may be anyone's;
#   - no live hc terminal works in its worktree or temp folder; with --end,
#     the <address>es being ended with the worker don't count as live, and
#     --end-shared skips this, since the walk to the agent already proves
#     whose it is;
#   - the listing also wants it up 10 minutes or more, so a test run whose
#     parent is just finishing isn't listed.
# The chrome-devtools helper connected to Tommy's own Chrome never counts, in
# any mode: every session shares it, and ending it costs a new Allow.
# Portable to Git Bash on Windows and bash 3.2 on macOS.
self=${0//\\//}
case "$self" in */*) here=$(cd "${self%/*}" && pwd) ;; *) here=$PWD ;; esac
set -o pipefail

mode=list area="" agent="" min_age=600 since=0 picked=""
case "$1" in
  --end | --end-shared)
    [ -n "$2" ] && [ -n "$3" ] || { echo "usage: orphans.sh $1 <folder> <agent pid> [<address>...]" >&2; exit 2; }
    mode=end
    case "$1" in
      *-shared)
        mode=shared
        # Without a real agent to trace to, nothing in a shared checkout can
        # be pinned on the worker; pid 0 or 1, or one awk reads as either like 01,
        # would match every orphan.
        case "$3" in '' | *[!0-9]* | 0* | 1) exit 0 ;; esac
        ;;
    esac
    # awk would read a backslash in -v as an escape, so hc's C:\ form is
    # turned around here.
    area=${2//\\//} agent=$3 min_age=0
    shift 3
    ;;
  --started)
    # An agent pid of 0 or 1 would match every process whose parent ended.
    case "$3" in '' | *[!0-9]* | 0* | 1) echo "orphans: no agent pid to trace from" >&2; exit 2 ;; esac
    case "$4" in '' | *[!0-9]*) echo "usage: orphans.sh --started <worktree> <agent pid> <seconds>" >&2; exit 2 ;; esac
    mode=started min_age=0
    area=${2//\\//} agent=$3 since=$4
    shift 4
    ;;
  --stop)
    shift
    case "$*" in '' | *[!0-9\ ]*) echo "usage: orphans.sh --stop <pid>..." >&2; exit 2 ;; esac
    mode=stop picked=" $* "
    shift $#
    ;;
  "") ;;
  *)
    echo "usage: orphans.sh [--end | --end-shared <folder> <agent pid> [<address>...] | --started <folder> <agent pid> <seconds> | --stop <pid>...]" >&2
    exit 2
    ;;
esac
ending=" $* "

fold=""
export HQ_OS="${HQ_OS:-$(uname -s)}"
case "$HQ_OS" in
  MINGW* | MSYS* | CYGWIN*) fold=1 ;;
esac

# The worktrees root, home, and temp folders, in the form the process table
# and hc print them: C:/Users/... on Windows, all in one cygpath call.
set -- "$HOME/.herdr/worktrees" "$HOME"
for dir in "$TMPDIR" "$TEMP" "$TMP"; do [ -n "$dir" ] && set -- "$@" "$dir"; done
if [ -n "$fold" ]; then
  places=$(cygpath -m "$@")
  places=${places//$'\r'/}
else
  # On Windows /tmp is the user's temp folder, which TEMP already names.
  set -- "$@" /tmp /private/tmp
  case "$TMPDIR" in /var/*) set -- "$@" "/private$TMPDIR" ;; esac
  places=""
  for dir in "$@"; do places=$places$dir$'\n'; done
fi
# Folders a live terminal works in. A terminal hc no longer runs is exited,
# and the ones being ended with the worker don't count. --end-shared goes by the
# agent alone, but still stops nothing while hc doesn't answer.
live=""
case "$mode" in
  list | stop | end | shared)
    live=$(hc ls --json 2>/dev/null) || {
      echo "orphans: hc ls failed, so leftover processes weren't checked"
      exit 1
    }
    live=$(jq -r --arg ending "$ending" '.terminals[]
      | .address as $address
      | select((.state // "live") == "live" and ($ending | contains(" \($address) ") | not))
      | "live\t\(.cwd)"' <<<"$live") || exit 1
    live=${live//$'\r'/}
    ;;
esac

# The folders come before the process table, each under what it is. The table
# takes most of the time, so a caller with several sessions to look at can make
# it once, in $ORPHANS_TABLE. With $ORPHANS_ANYWHERE set, --started counts what
# the agent runs outside the folder too. This gives the listing, or in the other
# modes a row for each process, the deepest first, so a child is stopped before
# the parent whose end could take it along and free its pid for another process.
rows=$({
  printf '%s\n' "$live"
  n=0
  while IFS= read -r dir; do
    n=$((n + 1))
    # Bash 3.2 ends $( at a bare pattern's ), so each has both.
    case "$n" in (1) printf 'root\t%s\n' "$dir" ;; (2) printf 'home\t%s\n' "$dir" ;; (*) printf 'temp\t%s\n' "$dir" ;; esac
  done <<<"${places%$'\n'}"
  [ -n "$ORPHANS_TABLE" ] || bash "$here/process-table.sh" --full 2>/dev/null || :
} | awk -v mode="$mode" -v area="$area" -v agent="$agent" -v min_age="$min_age" -v since="$since" -v picked="$picked" -v anywhere="${ORPHANS_ANYWHERE:-}" -v fold="$fold" '
  # --stop goes by the rules of the listing, over every folder.
  BEGIN { FS = OFS = "\t"; wide = mode == "list" || mode == "stop" }
  function norm(path) {
    gsub(/\\/, "/", path)
    if (path != "/") sub(/\/+$/, "", path)
    return fold ? tolower(path) : path
  }
  function inside(path, dir) { return dir != "" && (path == dir || index(path, dir "/") == 1) }
  # Shells and the wrappers a test run is started through, like
  # `lockf -t 60 <lockfile> sh -c <test>`, which a walk up passes.
  function shell(p) { return name[p] ~ /^(bash|sh|zsh|dash|fish|cmd|pwsh|powershell|env|nohup|timeout|lockf|flock|make|caffeinate|xargs)$/ }
  function tool(p) { return name[p] ~ /^(node|bun|deno|pnpm|npm|npx|yarn|esbuild|dart|python|python3|py|uv|uvx)$/ }
  function browser(p) { return name[p] ~ /chrom|msedge|firefox|headless/ }
  function counts(p) { return tool(p) || (browser(p) && (name[p] ~ /headless/ || args[p] ~ /--headless/)) }
  # The worktree or temp folder a process works in, or nothing when it is
  # outside both. A worktree is two levels below the root: <repo>/<slug>.
  function area_of(p,   at, rest, t) {
    at = norm(cwd[p])
    if (at == "") return ""
    if (!wide) return inside(at, area) ? area : ""
    if (index(at, root "/") == 1) {
      rest = substr(at, length(root) + 2)
      return split(rest, seg, "/") >= 2 ? root "/" seg[1] "/" seg[2] : ""
    }
    for (t = 1; t <= ntemp; t++) {
      if (at == temp[t]) return at
      if (inside(at, temp[t])) {
        split(substr(at, length(temp[t]) + 2), seg, "/")
        return temp[t] "/" seg[1]
      }
    }
    return ""
  }
  function ended(p) { return p + 0 <= 1 || !(p in name) }
  # Reads what p runs into `program`, the script or package its runner was
  # given or else the program itself, and `verb`, the word right after it, both
  # in lower case, with `package` set when it is an installed one. Options stay out, so a dev server given --config
  # mcp-dev.json is not taken for an MCP server. So do the folders of a script
  # in the worktree, since a worktree like fix-mcp-auth names its task. Both
  # stay empty when it can only be guessed: after an option that may or may not
  # take a value, or for a script of the project, like `pnpm run dev:mcp`.
  function read_command(p,   line, word, skip, via, how) {
    line = tolower(args[p])
    gsub(/\\/, "/", line)
    program = verb = package = ""
    while (match(line, /^[ \t]*("[^"]*"|[^ \t"])+/)) {
      word = substr(line, 1, RLENGTH)
      line = substr(line, RLENGTH + 1)
      gsub(/^[ \t]+|"/, "", word)
      if (skip) { skip = 0; continue }
      if (program != "") { if (word !~ /^-/) verb = word; return }
      if (word ~ /^-/) {
        if (word ~ /=/ || word ~ /^(-y|--yes|-m|-s|--silent|-q|--quiet|-a|--allow-all|--bun|--no-install|--no-warnings|--enable-source-maps|--watch|--hot)$/) continue
        skip = word ~ /^(-r|--require|--import|--loader|--experimental-loader|--env-file|-c|--dir|--cwd|--directory|--project|--prefix|-f|--filter|-p|--package|--from|--with|--python)$/
        if (skip) continue
        return
      }
      if (word ~ /(^|\/)(node|bun|bunx|deno|pnpm|pnpx|pnx|npm|npx|yarn|dart|python[0-9.]*|py|uv|uvx)(\.exe|\.cmd)?$/ || word ~ /(^|\/)(npx-cli|npm-cli|pnpm|pnpx|pnx|yarn(pkg)?(-[0-9][0-9a-z.-]*)?)\.[cm]?js$/) {
        via = word
        sub(/^.*\//, "", via)
        sub(/(-cli)?\.(exe|cmd|[cm]?js)$/, "", via)
        sub(/^yarn.*/, "yarn", via)
        continue
      }
      if (word ~ /^(run|exec|dlx|x|tool)$/) { how = word; continue }
      if (via ~ /^(npm|pnpm|yarn)$/ && how !~ /^(exec|dlx|x)$/) return
      if (via == "bun" && how == "run" && word !~ /\//) return
      package = via ~ /^(npx|pnpx|pnx|bunx|uvx|npm|pnpm|yarn)$/ || how ~ /^(exec|dlx|x|tool)$/ || word ~ /(^|\/)(node_modules\/|docker(\.exe)?$)/
      program = named(word, tolower(norm(cwd[p])))
    }
  }
  # The part of a program that says what it is: all of an installed one, and of
  # a script in the worktree or its folder only the package or file name.
  function named(path, at) {
    if (path ~ /^\/[a-z]\//) path = substr(path, 2, 1) ":" substr(path, 3)
    if (path ~ /^(\/|[a-z]:\/)/ && !inside(path, at) && !inside(path, tolower(area))) return path
    if (path ~ /(^|\/)node_modules\//) sub(/^.*node_modules\//, "", path)
    else if (path !~ /^@/) sub(/^.*\//, "", path)
    return path
  }
  # An agent starts its MCP servers itself, like @playwright/mcp or a uvx
  # mcp-server-*, so finished-workers.sh can tell them from a server left up.
  # An inspector or `fastmcp dev` has a page someone may have open, so it is a
  # server. The word mcp after a project script or an unknown launcher may name
  # a script, so it counts only after an installed package, like `shadcn mcp`.
  function mcp(p) {
    read_command(p)
    if (program ~ /inspector/ || verb ~ /^(dev|inspect)$/) return 0
    return program ~ /(^|[^a-z0-9])(fast)?mcp([^a-z0-9]|$)|modelcontextprotocol/ || (package && verb ~ /^mcp(-server)?$/)
  }
  # What else it runs only for itself: language servers, and the search server
  # Claude Code keeps up as `rg --ant-search-server` (seen 2026-12-19). A
  # helper this misses counts as a server, which keeps the worker open.
  function helps(p) {
    return mcp(p) || program ~ /language-server|langserver|tsserver/ || verb == "language-server" || args[p] ~ /(^|[ "])--ant-search-server([ "]|$)/
  }
  # Whether p traces to the agent, for --started: 1 when ending the agent would
  # take something with it that others may use, 2 when p serves only the agent.
  # A folder that cannot be read counts as in the worktree.
  function started(p,   at, step, helper) {
    at = p
    for (step = 0; step < 30; step++) {
      # A shell only mentions what it runs, which has a process of its own.
      if (!shell(at) && helps(at)) helper = 1
      if (parent[at] == agent) {
        at = norm(cwd[p])
        return helper || shell(p) || name[p] == "conhost" || (!anywhere && at != "" && !inside(at, area)) ? 2 : 1
      }
      if (ended(parent[at])) return 0
      at = parent[at]
    }
    return 0
  }
  # The one helper that holds the connection to the real Chrome. One that runs a
  # clean test browser has no --auto-connect and is a leftover like any other.
  function real_chrome(p) {
    return name[p] == "node" && args[p] ~ /chrome-devtools-mcp[\/\\].*daemon[\/\\]daemon\.js/ && args[p] ~ /(^|[ "])--auto-connect([ "]|$)/
  }
  function kind(p) {
    if (mcp(p)) return "mcp server"
    if (args[p] ~ /vitest|jest|playwright|mocha|cypress|(^|[ "])--test([ "=]|$)/) return "test run"
    if (browser(p)) return "headless browser"
    return name[p]
  }
  function took(seconds) {
    if (seconds >= 86400) return int(seconds / 86400) "d " int(seconds % 86400 / 3600) "h"
    if (seconds >= 3600) return int(seconds / 3600) "h " int(seconds % 3600 / 60) "m"
    return int(seconds / 60) "m"
  }
  function shown(path,   n) {
    gsub(/\\/, "/", path)
    sub(/\/+$/, "", path)
    n = length(home)
    if (n && (fold ? tolower(substr(path, 1, n)) : substr(path, 1, n)) == home && (length(path) == n || substr(path, n + 1, 1) == "/"))
      return "~" substr(path, n + 1)
    return path
  }
  $0 == "" { next }
  $1 == "live" { live[++nlive] = norm($2); next }
  $1 == "root" { root = norm($2); next }
  $1 == "home" { home = norm($2); next }
  $1 == "temp" { temp[++ntemp] = norm($2); next }
  {
    p = $1
    parent[p] = $2
    age[p] = $3 + 0
    name[p] = tolower($4)
    sub(/\.exe$/, "", name[p])
    cwd[p] = $5
    args[p] = $6
    born[p] = $7
    order[++n] = p
  }
  END {
    if (!n) exit 3
    if (!wide) area = norm(area)
    for (i = 1; i <= n; i++) {
      p = order[i]
      if (real_chrome(p)) continue
      if (mode == "started" && p != agent && (own = started(p))) {
        if (own == 1) orphan[p] = 1
        continue
      }
      if (!counts(p) || p == agent || (mode != "stop" && age[p] < min_age)) continue
      a = area_of(p)
      if (a == "") continue
      # In a shared checkout other sessions work beside the worker, so a live
      # terminal there proves nothing; only the walk to its agent counts.
      busy = 0
      if (wide || mode == "end") for (l = 1; l <= nlive; l++) if (inside(live[l], a)) busy = 1
      if (busy) continue
      at = p
      left = 0
      for (step = 0; step < 30; step++) {
        up = parent[at]
        if (!wide && up == agent) { left = 1; break }
        if (ended(up)) { left = mode == "started" ? age[p] >= since + 0 : mode != "shared"; break }
        if (!(shell(up) || tool(up) || browser(up))) break
        at = up
      }
      if (left) orphan[p] = 1
    }
    for (i = 1; i <= n; i++) {
      p = order[i]
      if (!(p in orphan)) continue
      # One line per tree: the topmost orphan, with a count of the rest.
      # --end wants each one with how many orphans sit above it, so children
      # can go before their parents.
      head = p
      depth[p] = 0
      for (step = 0; step < 30 && (parent[head] in orphan); step++) { head = parent[head]; depth[p]++ }
      if (depth[p] > deepest) deepest = depth[p]
      if (head != p) under[head]++
      # What runs under a picked one goes with it at any age, but the picked one has to be on the listing itself.
      if (mode == "stop" && (!index(picked, " " head " ") || age[head] < min_age)) spared[p] = 1
    }
    if (mode != "list") {
      for (step = deepest + 0; step >= 0; step--) for (i = 1; i <= n; i++) {
        p = order[i]
        if ((p in orphan) && !(p in spared) && depth[p] == step) print p, kind(p), shown(cwd[p]), substr(args[p], 1, 100), born[p], step
      }
      exit
    }
    for (i = 1; i <= n; i++) {
      p = order[i]
      if (!(p in orphan) || (parent[p] in orphan)) continue
      extra = under[p] ? ", and " under[p] " more under it" : ""
      printf "orphan %s %s, up %s, in %s%s: %s\n", kind(p), p, took(age[p]), shown(cwd[p]), extra, substr(args[p], 1, 100)
    }
  }' - ${ORPHANS_TABLE:+"$ORPHANS_TABLE"} 2>/dev/null)
case "$?" in
  0) ;;
  3)
    echo "orphans: couldn't read the process table, so leftover processes weren't checked"
    exit 1
    ;;
  *)
    echo "orphans: couldn't sort the process table"
    exit 1
    ;;
esac
for pid in $picked; do
  case $'\n'$rows in *$'\n'"$pid"$'\t'*) ;; *) echo "orphans: $pid isn't a leftover the listing would name now, so it was left alone" ;; esac
done
[ -n "$rows" ] || exit 0

if [ "$mode" = list ]; then
  printf '%s\n' "$rows"
  exit 0
fi

if [ "$mode" = started ]; then
  while IFS=$'\t' read -r pid what at command born depth; do
    echo "would stop $what $pid in $at: $command"
  done <<<"$rows"
  exit 0
fi

# --end and --stop: stop each one, then say which are gone. On Windows taskkill takes
# native pids, which Git Bash's kill doesn't know, and a parent's death
# doesn't take its children with it, so each pid gets its own taskkill; one
# that fails counts as stopped once tasklist no longer shows it. Elsewhere
# TERM goes first, then KILL to whatever is still up after three seconds.
pids=""
same_process() {
  local was now
  was=$(awk -F'\t' -v p="$1" '$1 == p {print $5}' <<<"$rows")
  [ -n "$was" ] || return 1
  now=$(LC_ALL=C ps -p "$1" -o pid= -o lstart= | awk -v p="$1" '$1 == p && NF == 6 {print $2 $3 $4 $5 $6}') || return 1
  [ "$now" = "$was" ]
}
failed=" "
if [ -n "$fold" ]; then
  level=""
  while IFS=$'\t' read -r pid what at command born depth; do
    if [ "$level" != "$depth" ]; then
      level=$depth
      starts=$(bash "$here/process-table.sh" --full | awk -F'\t' 'NF==7 && $7 ~ /^[0-9]+$/ {print $1 ":" $7}') || starts=""
    fi
    case $'\n'$starts$'\n' in *$'\n'"$pid:$born"$'\n'*) ;; *) failed="$failed$pid "; continue ;; esac
    taskkill //F //PID "$pid" >/dev/null 2>&1 && continue
    tasklist //FI "PID eq $pid" //NH //FO CSV 2>/dev/null | grep -q "\"$pid\"" && failed="$failed$pid "
  done <<<"$rows"
else
  while IFS=$'\t' read -r pid _; do
    same_process "$pid" || { failed="$failed$pid "; continue; }
    env kill -TERM "$pid" 2>/dev/null
    pids="$pids $pid"
  done <<<"$rows"
  for _ in 1 2 3 4 5 6 7 8 9 10 11 12; do
    up=""
    for pid in $pids; do env kill -0 "$pid" 2>/dev/null && up="$up $pid"; done
    [ -z "$up" ] && break
    sleep 0.25
  done
  if [ -n "$up" ]; then
    for pid in $up; do
      same_process "$pid" || { failed="$failed$pid "; continue; }
      env kill -KILL "$pid" 2>/dev/null
      env kill -0 "$pid" 2>/dev/null && failed="$failed$pid "
    done
  fi
fi
while IFS=$'\t' read -r pid what at command born depth; do
  case "$failed" in
    *" $pid "*) echo "could not stop $what $pid in $at: $command" ;;
    *) echo "stopped $what $pid in $at: $command" ;;
  esac
done <<<"$rows"
