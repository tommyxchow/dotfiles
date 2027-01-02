# Shared by the start-worker suites, which test start-worker.sh. Each sources this and gets a home and a repo of its own.
# Everything it could start, ask, or measure is a stand-in first on PATH, and the
# home folder is a throwaway one, so no worker starts and no real close is touched.
. "$(dirname "$0")/../../../../.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
script="$here/start-worker.sh"
tmp="$(mktemp -d)" && tmp="$(cd "$tmp" && pwd)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0
fail() { echo "FAIL  $1"; failed=1; }

mkdir -p "$tmp/bin" "$tmp/home/.local/state/hq/closes/seen"
export HOME="$tmp/home" FAKE="$tmp" PATH="$tmp/bin:$PATH"
unset HC_TERMINAL_ID CLAUDE_CONFIG_DIR
fake() { cat >"$tmp/bin/$1" && chmod +x "$tmp/bin/$1"; }
# hc keeps each word of a start on a line of its own, with a brief's line ends as |.
fake hc <<'EOF'
#!/bin/bash
case "$1" in
  ls)
    [ ! -f "$FAKE/hc.down" ] || exit 1
    [ ! -f "$FAKE/terminals" ] || { cat "$FAKE/terminals"; exit 0; }
    if [ -f "$FAKE/run.odd" ] && [ -f "$FAKE/run" ]; then echo '{"terminals": [{"address": "t8", "name": "odd"}]}'
    else echo '{"terminals": [{"address": "t1", "name": "taken"}]}'; fi ;;
  get)
    if [ -f "$FAKE/gone" ] && node -e 'process.exit(Date.now() - require("node:fs").statSync(process.argv[1]).mtimeMs >= 1000 ? 0 : 1)' "$FAKE/run"; then
      echo '{"state":"finished"}'
      exit
    fi
    if [ -f "$FAKE/delayed" ]; then rm "$FAKE/delayed"; exit 1; fi
    [ ! -f "$FAKE/unreadable" ] || exit 1
    session=ses_1
    [ ! -f "$FAKE/reused" ] || session=ses_other
    name=$(awk '/^--name$/{getline; print; exit}' "$FAKE/run")
    echo "{\"pid\":4242,\"state\":\"live\",\"address\":\"t9\",\"name\":\"$name\",\"argv\":[\"opencode\",\"mini\",\"-s\",\"$session\"]}" ;;
  kill | rm) echo "$1 $2" >>"$FAKE/ended" ;;
  run)
    if [ -d "$HOME/.local/state/hq/starting" ]; then touch "$FAKE/reserved"; fi
    if [ -e "$FAKE/slow-start" ]; then
      turn="$HOME/.local/state/hq/starting"
      [ "$turn" -nt "$FAKE/before" ] || echo "before hc" >>"$FAKE/stale"
      mv "$turn" "$FAKE/previous"
      mkdir "$turn"
    fi
    nl=$'\n'
    for word in "$@"; do printf '%s\n' "${word//$nl/|}"; done >"$FAKE/run"
    [ ! -f "$FAKE/run.lost" ] || { printf 'connection reset %0500d end-of-error\n' 0 >&2; exit 1; }
    [ ! -f "$FAKE/run.edited" ] || echo new >"$HOME/docs/edited/plan.md"
    if [ -f "$FAKE/run.committed" ]; then
      unset MSYS_NO_PATHCONV MSYS2_ARG_CONV_EXCL
      git -C "$HOME/.herdr/worktrees/app/me-ahead" commit -q --allow-empty -m saved
    fi
    [ ! -f "$FAKE/run.fails" ] || { echo '{"error":{"kind":"spawn_failed"}}' >&2; exit 1; }
    echo "a note" >&2
    [ ! -f "$FAKE/run.odd" ] || { echo "not json"; exit 0; }
    echo '{"address": "t9"}' ;;
esac
EOF
# The live Claude Code sessions, or a failure with $FAKE/claude.down.
fake claude <<'EOF'
#!/bin/bash
[ "$1" = agents ] && [ ! -f "$FAKE/claude.down" ] || exit 1
[ ! -f "$FAKE/sessions" ] || { cat "$FAKE/sessions"; exit 0; }
echo '[{"pid": 1, "name": "renamed", "cwd": "/x/other"}, {"pid": 2, "cwd": "/x/none"}]'
EOF
# Signed in as me, which its settings say, but not with $FAKE/gh.old. GitHub's error comes where the answer would, with $FAKE/gh.full.
fake gh <<'EOF'
#!/bin/bash
[ "$1" != config ] || { [ ! -f "$FAKE/gh.old" ] && echo "${LOGIN_AS:-me}"; exit; }
# The other host knows me and says every repo is my own.
if [[ $GH_HOST = other.example && " $* " != *" --hostname github.com "* ]]; then
  case "$*" in *repos/*) echo false ;; *) echo me ;; esac
  exit
fi
[ ! -f "$FAKE/gh.full" ] || { echo '{"message":"API rate limit exceeded for user ID 1."}'; exit 1; }
case "$*" in *repos/*) echo "$*" >>"$FAKE/asked-gh"; cat "$FAKE/fork" 2>/dev/null || echo false; exit ;; esac
echo "${LOGIN_AS:-me}"
EOF
# The load comes from $FAKE/load, as "<busy> <free>", and what can still be reserved from $FAKE/reservable, in each system's own shape, on
# a computer with 32000 MB, where each worker's room is 5%.
echo "20 60" >"$tmp/load"
echo 30000 >"$tmp/reservable"
# What holds a full computer is holding.mjs's own work, which ends processes, so here it only says it ran.
REAL_NODE=$(command -v node) && export REAL_NODE
fake node <<'EOF'
#!/bin/bash
case "$1" in *holding.mjs) echo "holding stand-in for $2" ;; *) exec "$REAL_NODE" "$@" ;; esac
EOF
fake powershell.exe <<'EOF'
#!/bin/bash
case "$*" in *Get-Counter*)
  if [ -f "$FAKE/partial" ]; then cat "$FAKE/partial"; exit; fi
  read -r load <"$FAKE/load"; echo "$load${load:+ 32000 $(cat "$FAKE/reservable")}" ;; *) echo "$*" >>"$FAKE/priority" ;; esac
EOF
fake renice <<'EOF'
#!/bin/bash
echo "$*" >>"$FAKE/priority"
EOF
fake top <<'EOF'
#!/bin/bash
read -r busy _ <"$FAKE/load"
[ -n "$busy" ] || exit 1
echo "CPU usage: 99.0% user, 1.0% sys, 0.0% idle"
echo "CPU usage: $busy.0% user, 0.0% sys, $((100 - busy)).0% idle"
EOF
fake sysctl <<'EOF'
#!/bin/bash
case "$*" in
  *hw.memsize*) echo $(($(cat "$FAKE/memory" 2>/dev/null || echo 32000) * 1048576)); exit ;;
  *vm_pressure_level*) cat "$FAKE/pressure" 2>/dev/null || echo 1; exit ;;
esac
read -r _ free <"$FAKE/load"
echo "$free"
EOF
# The clock stands still, so a worker that started 19 minutes ago isn't past 20 by the time a busy machine looks.
export NOW=$(date +%s)
date() { if [ "$1" = +%s ]; then echo "$NOW"; else command date "$@"; fi; }
export -f date
for name in hc claude gh top renice; do
  [ "$(command -v "$name")" = "$tmp/bin/$name" ] || { echo "FAIL  the fake $name isn't the one found, so nothing ran"; exit 1; }
done

export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.com GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.com
git init -q --bare -b trunk "$tmp/app.git"
git clone -q "$tmp/app.git" "$tmp/app" 2>/dev/null
git -C "$tmp/app" commit -q --allow-empty -m first
git -C "$tmp/app" push -q origin HEAD:trunk
git -C "$tmp/app" remote set-head origin trunk
git -C "$tmp/app" commit -q --allow-empty -m "only here"
git -C "$tmp/app" branch other
main=$(git -C "$tmp/app" rev-parse --path-format=absolute --git-common-dir) && main=${main%/.git}
trust() { jq -n --arg p "$1" --argjson t "$2" '{projects: {($p): {hasTrustDialogAccepted: $t}}}' >"$HOME/.claude.json"; }
trust "$main" true
printf 'Goal: do "it" for $5.\n\n/usr/bin stays as written.\n' >"$tmp/brief.md"

# start <arguments>: runs the script in the repo; what it says and its exit code
# go to $said and $code, and the words it gave hc to $ran.
start() {
  rm -f "$tmp/run" "$tmp/priority"
  # Every worker says whether it's screen work. The cases that are about that say so themselves.
  case " $* " in *" --load "* | *" --reserve-opencode "* | *" --screen "* | *" --no-screen "* | *" --unsaid "*) ;; *) set -- --no-screen "$@" ;; esac
  [ "$1" != --unsaid ] || shift
  said=$(cd "$tmp/app" && bash "$script" "$@" 2>&1)
  code=$?
  ran=$(cat "$tmp/run" 2>/dev/null)
  # Independent cases start with no recent launch. The burst below shares its clock and state.
  [ -n "$burst" ] || rm -f "$HOME/.local/state/hq/last-start"
}
# word_after <flag>: what follows it in $ran.
word_after() { printf '%s\n' "$ran" | awk -v flag="$1" 'on { print; exit } $0 == flag { on = 1 }'; }
worktrees="$HOME/.herdr/worktrees/app"

fake cloud-sessions <<'EOF'
#!/bin/bash
[ "$1" = which ] && cat "$FAKE/cloud"
EOF
# Off, until a case turns a cloud on.
echo off >"$tmp/cloud"

# A worker's chat is cached for five minutes, with foreground commands left alone long enough to check in.
five='{"promptCacheTtl":"5m","env":{"CLAUDE_CODE_AUTO_BACKGROUND_TIMEOUT_MS":"240000"}}'
settings_are() {
  jq -se --argjson expected "$1" --argjson five "$five" '. == [($five * $expected) + {remoteControlAtStartup:false, permissions:{denyInsteadOfPrompting:true}}]' <<<"$(word_after --settings)" >/dev/null
}

last() { printf '%s\n' "$ran" | tail -1; }

# refused <exit code> <words it says> <what the case shows> <arguments>: nothing
# is started or made, and a close under the name stays.
refused() {
  local want=$1 words=$2 shows=$3 before
  shift 3
  echo "mine" >"$HOME/.local/state/hq/closes/seen/new.md"
  before=$(git -C "$tmp/app" worktree list; git -C "$tmp/app" branch)
  start "$@"
  case "$said" in *"$words"*) ;; *) fail "$shows: said $said" ;; esac
  [ "$code" = "$want" ] || fail "$shows: exit $code, expected $want"
  [ -z "$ran" ] || fail "$shows: it started one"
  [ "$before" = "$(git -C "$tmp/app" worktree list; git -C "$tmp/app" branch)" ] || fail "$shows: it left a worktree or branch"
  [ -f "$HOME/.local/state/hq/closes/seen/new.md" ] || fail "$shows: it took a close"
}
