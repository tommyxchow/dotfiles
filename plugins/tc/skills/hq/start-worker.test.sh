#!/usr/bin/env bash
# Tests for start-worker.sh. Run: bash plugins/tc/skills/hq/start-worker.test.sh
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
for name in hc claude gh top; do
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
echo "99 1" >"$tmp/load"
echo claude >"$tmp/cloud"
start --load
[[ "$said" = *start-cloud.sh* ]] || fail "a full computer mentions the available cloud: $said"
start --in "$tmp/app" busy "$tmp/brief.md" high g
[[ $code = 3 && "$said" = *start-cloud.sh* ]] || fail "a refused start offers the same choice: $said"
CLAUDE_CONFIG_DIR="$HOME/.claude2" start --load
[[ "$said" != *start-cloud.sh* ]] || fail "Claude's cloud isn't on the second account"
echo another >"$tmp/cloud"
CLAUDE_CONFIG_DIR="$HOME/.claude2" start --load
[[ "$said" = *start-cloud.sh* ]] || fail "another cloud works on either account"
echo off >"$tmp/cloud"
start --load
[[ "$said" != *start-cloud.sh* ]] || fail "no suggestion where the cloud is off"
echo "20 60" >"$tmp/load"

for bad in menu-fixes2 one-two-three-four-five; do
  start --reserve-opencode "$bad"
  [[ $code = 1 && "$said" = *"name what changes"* ]] || fail "OpenCode refused $bad: $said"
  start --in "$tmp/app" "$bad" "$tmp/brief.md" high g
  [[ $code = 1 && "$said" = *"name what changes"* && ! $ran ]] || fail "Claude refused $bad: $said"
done
start --reserve-opencode --version-name zod-4
[ "$code" = 0 ] || fail "OpenCode accepts a real version: $said"
start --in "$tmp/app" --version-name zod-4 "$tmp/brief.md" high g
[ "$code" = 0 ] || fail "Claude accepts a real version: $said"

# A worker for another repo, started from this one. Its default branch has another name.
git init -q --bare -b main "$tmp/blog.git"
git clone -q "$tmp/blog.git" "$tmp/blog" 2>/dev/null
git -C "$tmp/blog" commit -q --allow-empty -m "first post"
git -C "$tmp/blog" push -q origin HEAD:main
git -C "$tmp/blog" remote set-head origin main
blog=$(git -C "$tmp/blog" rev-parse --path-format=absolute --git-common-dir) && blog=${blog%/.git}
trust "$blog" true
start --repo "$tmp/blog" dark-mode-blog "$tmp/brief.md" high "The blog has the dark mode of the app"
[ "$code" = 0 ] || fail "a worker starts in another repo: $said"
elsewhere="$HOME/.herdr/worktrees/blog/me-dark-mode-blog"
[ "$(git -C "$elsewhere" log -1 --format=%s 2>/dev/null)" = "first post" ] || fail "a worker for another repo starts from that repo's default branch"
[ "$(git -C "$elsewhere" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" = "$blog/.git" ] || fail "its worktree is that repo's"
case "$(word_after --cwd)" in *"/.herdr/worktrees/blog/me-dark-mode-blog") ;; *) fail "it runs there: $(word_after --cwd)" ;; esac
[ -z "$(git -C "$tmp/app" branch --list 'me/*')" ] || fail "the repo it was started from gets no branch"
trust "$blog" false
start --repo "$tmp/blog" blog-menu "$tmp/brief.md" high "The menu opens"
[ "$code" = 1 ] && case "$said" in *"doesn't trust"*blog*) true ;; *) false ;; esac || fail "it's the other repo's trust that counts: $code $said"
trust "$main" true

echo "old" >"$HOME/.local/state/hq/closes/seen/nav.md"
echo "unread" >"$HOME/.local/state/hq/closes/nav.md"
echo "other" >"$HOME/.local/state/hq/closes/nav-two.md"
cat "$tmp/brief.md" >"$tmp/nav.md"
printf '1. First\n2) Second\n- A detail\n' >>"$tmp/nav.md"
start --size small --guess 10-25 nav "$tmp/nav.md" high "The list keeps its place"
[ "$code" = 0 ] && [ "$(printf '%s\n' "$said" | tail -1)" = t9 ] || fail "a start prints the address last: $code $said"
jq -se 'last | .size == "small" and .guess == [10,25] and .address == "t9" and .parts == 2' "$HOME/.local/state/hq/job-times.jsonl" >/dev/null || fail "a start keeps its estimate"
[ "$(git -C "$worktrees/me-nav" log -1 --format=%s 2>/dev/null)" = first ] || fail "the worktree starts from origin's default branch"
[ "$(git -C "$worktrees/me-nav" branch --show-current)" = me/nav ] || fail "the branch is the GitHub user and the name"
[ -z "$(git -C "$worktrees/me-nav" config branch.me/nav.merge)" ] || fail "the branch tracks nothing"
[ ! -e "$HOME/.local/state/hq/closes/seen/nav.md" ] && [ ! -e "$HOME/.local/state/hq/closes/nav.md" ] || fail "the old closes are out of the way"
[ "$(cat "$HOME"/.local/state/hq/closes-archive/nav-*.md 2>/dev/null | sort | tr '\n' ' ')" = "old unread " ] || fail "both old closes are kept in the archive"
[ -f "$HOME/.local/state/hq/closes/nav-two.md" ] || fail "another worker's close stays"
case "$(word_after --cwd)" in *"/.herdr/worktrees/app/me-nav") ;; *) fail "it runs in the worktree: $(word_after --cwd)" ;; esac
[ "$(word_after --label)" = "tc.goal=The list keeps its place" ] || fail "the goal is its label"
printf '%s\n' "$ran" | grep -qx "tc.step=plan" || fail "new work starts at Plan"
[ "$(word_after --model) $(word_after --effort)" = "opus high" ] || fail "the model and effort"
# A worker's chat is cached for five minutes, with foreground commands left alone long enough to check in.
five='{"promptCacheTtl":"5m","env":{"CLAUDE_CODE_AUTO_BACKGROUND_TIMEOUT_MS":"240000"}}'
settings_are() {
  jq -se --argjson expected "$1" --argjson five "$five" '. == [($five * $expected) + {remoteControlAtStartup:false, permissions:{denyInsteadOfPrompting:true}}]' <<<"$(word_after --settings)" >/dev/null
}
settings_are '{"autoContinueAtUsageLimit":false}' || fail "worker should stay off Remote Control, deny prompts and wait at a usage limit: $(word_after --settings)"
[[ "$ran" = *"closing message"*"denied"* ]] || fail "a worker knows how to ask HQ about denied calls"
[ "$(word_after --disallowedTools)" = "Artifact,ReportFindings,ScheduleWakeup,Workflow,mcp__claude-in-chrome" ] || fail "the tools it goes without: $(word_after --disallowedTools)"
for flag in --bg --outlive-parent --no-notify; do printf '%s\n' "$ran" | grep -qx -- "$flag" || fail "hc run gets $flag"; done
case "$(printf '%s\n' "$ran" | tail -1)" in 'Goal: do "it" for $5.||/usr/bin stays as written.|1. First|2) Second|- A detail||Your one doc is ~/docs/nav/plan.md. It only says that you just started.'*) ;; *) false ;; esac || fail "the brief arrives word for word: $(printf '%s\n' "$ran" | tail -1)"
case "$ran" in *"your own scratchpad"*|*"under 20,000 characters"*|*"memory note"*) fail "the main account got the second account's warnings" ;; esac
[[ "$ran" == *'git worktree add --detach <your scratchpad>/<name> <commit>'*"undo your edits"* ]] || fail "the brief says how to make and leave a clean scratch worktree"
[[ "$ran" == *"~/.claude/references/testing.md"* ]] || fail "the Claude brief points to the testing rules"
# A flag that takes a list reads every word up to the next flag, so the brief
# after one becomes more tool names. That lost HQ two starts.
[ "$(printf '%s\n' "$ran" | grep '^--' | tail -1)" = --effort ] || fail "a flag with one value comes right before the brief"
case "$(uname -s)" in
  MINGW* | MSYS*) grep -q "4242.*BelowNormal" "$tmp/priority" 2>/dev/null || fail "on Windows its priority is lowered" ;;
esac

# Its doc is there from the start, and one its subject has already is carried on.
doc="$HOME/docs/nav/plan.md"
printf '%s\n' "$ran" | grep -qx 'tc.plan=~/docs/nav/plan.md' || fail "its doc is its label"
[ "$(sed -n 1p "$doc" 2>/dev/null)" = "# The list keeps its place" ] || fail "the goal is its doc's title: $(cat "$doc" 2>&1)"
grep -qx "Verdict: good, nothing for you: with HQ, just started" "$doc" || fail "its doc asks nothing yet"
grep -qE 'HQ started `nav` on this at [1-9][0-9]?:[0-9]{2}[ap]m\.$' "$doc" || fail "its doc says since when: $(cat "$doc")"
[ "$(tail -3 "$doc" | tr '\n' ' ')" = "## Details  Nothing here yet. " ] || fail "its doc has the place for the rest"
echo "# Menus" >"$doc"
start --doc nav menus "$tmp/brief.md" high "g"
[ "$code" = 0 ] && [ "$(cat "$doc")" = "# Menus" ] && [ ! -e "$HOME/docs/menus" ] || fail "--doc leaves the doc that's there as it is: $said"
printf '%s\n' "$ran" | grep -qx 'tc.plan=~/docs/nav/plan.md' || fail "--doc is its label"
case "$(printf '%s\n' "$ran" | tail -1)" in *"earlier session"*) ;; *) fail "it's told to carry the doc on" ;; esac
start --doc ../nav up "$tmp/brief.md" high "g"
[ "$code" = 1 ] && [ -z "$ran" ] || fail "--doc takes no path"
start --doc "../nav.md" up "$tmp/brief.md" high "g"
[ "$code" = 1 ] && [ -z "$ran" ] || fail "nor one to a doc outside ~/docs"
start --doc "nav/../../x.md" up "$tmp/brief.md" high "g"
[ "$code" = 1 ] && [ -z "$ran" ] || fail "nor one that leaves its folder"
# A skill that names its own doc has that one from the start, and no second one that stays at "just started".
start --doc "retro/Retro 2026-12-24.md" retro "$tmp/brief.md" medium "g"
[ "$code" = 0 ] && [ -f "$HOME/docs/retro/Retro 2026-12-24.md" ] && [ ! -e "$HOME/docs/retro/plan.md" ] || fail "--doc takes a doc's own name: $said"
printf '%s\n' "$ran" | grep -qx 'tc.plan=~/docs/retro/Retro 2026-12-24.md' || fail "and it's its label"
case "$ran" in *"Your one doc is ~/docs/retro/Retro 2026-12-24.md."*) ;; *) fail "and it's told which" ;; esac
touch "$tmp/run.fails"
start gone-doc "$tmp/brief.md" high "g"
[ "$code" = 1 ] && [ ! -e "$HOME/docs/gone-doc" ] || fail "a start that failed leaves no doc: $code $said"
start --doc nav again "$tmp/brief.md" high "g"
[ "$(cat "$doc")" = "# Menus" ] || fail "nor takes one that was there"
rm -f "$tmp/run.fails"

start --from other --branch ABC-12 --model haiku --chrome --continue search "$tmp/brief.md" medium "g"
[ "$code" = 0 ] && [ "$(git -C "$worktrees/ABC-12" log -1 --format=%s 2>/dev/null)" = "only here" ] || fail "--from and --branch: $said"
printf '%s\n' "$ran" | grep -qx 'tc.plan=~/docs/ABC-12/plan.md' && [ -f "$HOME/docs/ABC-12/plan.md" ] && [ ! -e "$HOME/docs/search" ] || fail "a ticket's doc is in the ticket's folder"
[ "$(word_after --disallowedTools)" = "Artifact,ReportFindings,ScheduleWakeup,Workflow" ] || fail "--chrome leaves Chrome in"
settings_are '{}' && [ "$(word_after --model)" = haiku ] || fail "--continue and --model"
# --cache 1h is for a worker that goes back and forth with Tommy, so it has nothing to check in for.
[[ "$ran" = *"wait-for --job"* ]] || fail "a worker is told to check in while it waits"
start --cache 1h --in "$tmp/app" interview "$tmp/brief.md" high "g"
five='{"promptCacheTtl":"1h"}' settings_are '{"autoContinueAtUsageLimit":false}' || fail "--cache 1h keeps the hour: $code $(word_after --settings) $said"
[[ "$ran" != *"wait-for --job"* ]] || fail "a worker with the hour isn't told to check in"
start --cache 5m --in "$tmp/app" short-cache "$tmp/brief.md" high "g"
[ "$code" = 0 ] && settings_are '{"autoContinueAtUsageLimit":false}' || fail "--cache 5m is the default, named: $code $said"
start --cache 2h --in "$tmp/app" long-cache "$tmp/brief.md" high "g"
[ "$code" = 1 ] && [[ $said = *"5m or 1h"* && ! $ran ]] || fail "another lifetime starts nothing: $code $said"
# --shorten still works for an individual worker, with or without --continue.
start --shorten long "$tmp/brief.md" medium "g"
[ "$code" = 0 ] && settings_are '{"autoContinueAtUsageLimit":false,"env":{"CLAUDE_CODE_AUTO_COMPACT_WINDOW":"250000"}}' || fail "--shorten: $(word_after --settings) $said"
start --shorten --continue --in "$tmp/app" long-two "$tmp/brief.md" medium "g"
settings_are '{"env":{"CLAUDE_CODE_AUTO_COMPACT_WINDOW":"250000"}}' || fail "--shorten with --continue: $(word_after --settings)"
# A branch someone else made can bring hooks, which would run as its session starts, and a git hook as it's checked out.
branch_with() { # <branch> <file>
  git -C "$tmp/app" worktree add -q "$tmp/theirs" -b "$1" origin/trunk
  mkdir -p "$(dirname "$tmp/theirs/$2")" && echo '{}' >"$tmp/theirs/$2"
  git -C "$tmp/theirs" add -Af && git -C "$tmp/theirs" commit -qm "theirs" && git -C "$tmp/app" worktree remove --force "$tmp/theirs"
}
branch_with pr-41 .claude/settings.json
start --from pr-41 review-hooks "$tmp/brief.md" high "g"
[ "$code" = 1 ] && [ ! -e "$worktrees/me-review-hooks" ] || fail "a branch that changes hooks isn't started from: $code $said"
case "$said" in *"--hooks"*) ;; *) fail "and it says what to do: $said" ;; esac
start --from pr-41 --hooks review-hooks "$tmp/brief.md" high "g"
[ "$code" = 0 ] || fail "--hooks starts it: $said"
branch_with pr-42 .Claude/settings.json
start --from pr-42 review-settings "$tmp/brief.md" high "g"
[ "$code" = 1 ] || fail "nor under another case, which is the same folder on Windows and a Mac"
branch_with pr-43 .githooks/post-checkout
start --from pr-43 review-checkout "$tmp/brief.md" high "g"
[ "$code" = 0 ] || fail "a folder that holds no hooks here is only files: $said"
git -C "$tmp/app" config core.hooksPath .githooks
start --from pr-43 review-43b "$tmp/brief.md" high "g"
[ "$code" = 1 ] || fail "nor one that changes the repo's git hooks"
git -C "$tmp/app" config --unset core.hooksPath

start --workflow --in "$tmp/app" audit "$tmp/brief.md" high "g"
[ "$code" = 0 ] && settings_are '{"ultracode":true}' && [ ! -e "$worktrees/me-audit" ] || fail "--workflow, and --in makes no worktree: $said"
case "$(word_after --disallowedTools)" in *Workflow*) fail "--workflow lets it run one" ;; esac
printf '%s\n' "$ran" | grep -q "tc.step" && fail "a session in a folder already there says no step"

# The repo's own servers, which Claude Code asks about in every new checkout.
echo '{"mcpServers": {"docs": {}, "browser": {}}}' >"$tmp/app/.mcp.json"
start --in "$tmp/app" servers "$tmp/brief.md" high "g"
case "$said" in *"(browser, docs)"*) ;; *) fail "it says which servers wait for a yes: $said" ;; esac
[ "$code" = 0 ] && [ "$(printf '%s\n' "$said" | tail -1)" = t9 ] || fail "it still starts, and prints the address last: $code $said"
case "$said" in *"It couldn't be opened"*"so tell them to open servers"*) ;; *) fail "with no window to open it in, HQ says where it is: $said" ;; esac
mkdir "$tmp/hq" && cp "$script" "$here/brief-words.md" "$tmp/hq/" && echo 'console.log("Open at the right of HQ:", ...process.argv.slice(2))' >"$tmp/hq/side.mjs"
real_script=$script script="$tmp/hq/start-worker.sh"
start --in "$tmp/app" servers "$tmp/brief.md" high "g"
case "$said" in *"only Tommy can answer. Open at the right of HQ: open t9"*) ;; *) fail "it opens beside HQ: $said" ;; esac
script=$real_script
mkdir -p "$tmp/app/.claude"
echo '{"enabledMcpjsonServers": ["docs"], "disabledMcpjsonServers": ["browser"]}' >"$tmp/app/.claude/settings.local.json"
start --in "$tmp/app" servers "$tmp/brief.md" high "g"
case "$said" in *"own servers"*) fail "servers answered here wait for nothing: $said" ;; esac
echo '{"enableAllProjectMcpServers": true}' >"$tmp/app/.claude/settings.local.json"
start --in "$tmp/app" servers "$tmp/brief.md" high "g"
case "$said" in *"own servers"*) fail "nor where all are allowed: $said" ;; esac
rm -rf "$tmp/app/.mcp.json" "$tmp/app/.claude"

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
touch "$tmp/gh.old" "$tmp/gh.full"
refused 1 "GitHub didn't say who you are" "GitHub's error in place of a name" new "$tmp/brief.md" high g
rm "$tmp/gh.old"
start --anyway no-call "$tmp/brief.md" high g
[ "$code" = 0 ] && git -C "$tmp/app" show-ref -q --verify refs/heads/me/no-call || fail "gh's own settings say who you are when GitHub answers nobody: $said"
rm "$tmp/gh.full"
echo "80 60" >"$tmp/load"
refused 3 "80% busy" "a busy processor" new "$tmp/brief.md" high g
# A Mac has no such limit.
if [ -n "$WINDIR" ]; then
  echo "20 60" >"$tmp/load"; echo 9999 >"$tmp/reservable"
  refused 3 "still reserve 9 GB" "nearly all memory reserved, though much of it is free" new "$tmp/brief.md" high g
  echo 10000 >"$tmp/reservable"
fi
echo "20 24" >"$tmp/load"
refused 3 "24% of the memory" "little memory" new "$tmp/brief.md" high g
echo "" >"$tmp/load"
refused 3 "couldn't read how busy" "a load it can't read" new "$tmp/brief.md" high g
if [ -n "$WINDIR" ]; then
  for partial in " 60" " 60 32000 30000"; do
    echo "$partial" >"$tmp/partial"
    refused 3 "couldn't read how busy" "a missing processor reading can't shift memory into its place" --in "$tmp/app" low "$tmp/brief.md" high g
  done
  rm "$tmp/partial"
fi
echo "99 1" >"$tmp/load"
start --anyway pushy "$tmp/brief.md" high g
[ "$code" = 0 ] && [ -n "$ran" ] || fail "--anyway starts on a full computer: $said"
# Nine started in nine minutes on 12/24, each on a computer that looked fine, since
# the ones before it had opened nothing yet, and 30 minutes later its memory was full.
# began <name>=<minutes ago>...: the live sessions
began() {
  local one
  for one in "$@"; do printf '{"pid": 7, "name": "%s", "cwd": "/x", "startedAt": %s000}\n' "${one%=*}" "$(($(date +%s) - ${one#*=} * 60))"; done | jq -s . >"$tmp/sessions"
}
loads() { said=$(bash "$script" --load 2>&1); code=$?; }
echo "20 43" >"$tmp/load"
began list-a=1 list-b=4 list-c=12 list-d=19 hq=2 test-quit=3 older=25
refused 3 "43% of the memory is free, 23% once room is left for what started in the last 20 minutes (list-a, list-b, list-c, list-d)" "room is left for each worker that just started" new "$tmp/brief.md" high g
loads
[ "$code" = 0 ] && case "$said" in "the computer is full: "*"23% once room"*"(list-a, list-b, list-c, list-d)"*) ;; *) false ;; esac || fail "--load judges the same way: $code $said"
case "$said" in *"holding stand-in for "*".local/state/hq"*) ;; *) fail "a full computer is told what holds it: $said" ;; esac
start --anyway pushy-two "$tmp/brief.md" high g
[ "$code" = 0 ] && [ -n "$ran" ] || fail "--anyway starts one whatever just started: $said"
# A Mac laptop of 16 GB, where each worker's room is 10%, and macOS's own word that memory is short, which its level says late.
if [ -z "$WINDIR" ]; then
  echo 16384 >"$tmp/memory"; echo "20 60" >"$tmp/load"
  began list-a=1 list-b=4 list-c=12
  loads
  case "$said" in "there is room for a worker: "*"30% once room"*) ;; *) fail "a small Mac takes a fourth: $said" ;; esac
  began list-a=1 list-b=4 list-c=12 list-d=19
  refused 3 "20% once room" "and no fifth right after" new "$tmp/brief.md" high g
  began hq=2
  for level in 2 4; do
    echo "$level" >"$tmp/pressure"
    refused 3 "macOS says memory is short" "a Mac at pressure $level" new "$tmp/brief.md" high g
  done
  rm "$tmp/memory" "$tmp/pressure"; echo "20 43" >"$tmp/load"
fi
began list-a=1 list-b=4 list-c=12 list-d=21 hq=2 test-quit=3
loads
[ "$code" = 0 ] && case "$said" in "there is room for a worker: "*"28% once room"*"(list-a, list-b, list-c)"*) ;; *) false ;; esac || fail "after 20 minutes a worker's use shows by itself: $code $said"
start fits "$tmp/brief.md" high g
[ "$code" = 0 ] && [ -n "$ran" ] || fail "one more starts while the room lasts: $said"
began hq=2 test-quit=3 older=25
loads
[ "$said" = "there is room for a worker: the processor is 20% busy and 43% of the memory is free" ] || fail "HQ, a throwaway session and an older worker need no room: $said"
rm "$tmp/sessions"
touch "$tmp/claude.down"
loads
case "$said" in *"didn't say which workers just started"*) ;; *) fail "--load says when it can't tell what started: $said" ;; esac
rm "$tmp/claude.down"
echo "20 60" >"$tmp/load"
# Simulate a slow fetch and checkout, then another launch taking over while hc answers.
turn="$HOME/.local/state/hq/starting"
touch "$tmp/slow-start"
touch -t 202101010000 "$tmp/before"
git() {
  case "$*" in
    *"fetch -q origin"*) touch -t 202001010000 "$HOME/.local/state/hq/starting" ;;
    *"worktree add "*)
      [ "$HOME/.local/state/hq/starting" -nt "$FAKE/before" ] || echo "after fetch" >>"$FAKE/stale"
      touch -t 202001010000 "$HOME/.local/state/hq/starting" ;;
  esac
  command git "$@"
}
export -f git
start --branch me/slow slow "$tmp/brief.md" high g
unset -f git
[ "$code" = 0 ] && [ ! -s "$tmp/stale" ] || fail "the start refreshes its reservation: $(cat "$tmp/stale" 2>/dev/null) $said"
[ -d "$turn" ] || fail "the older launch leaves its successor's reservation alone"
rmdir "$turn" 2>/dev/null
rm "$tmp/slow-start"
burst=1
rm -f "$tmp/reserved"
start --anyway --in "$tmp/app" forced "$tmp/brief.md" high g
[ "$code" = 0 ] && [ -f "$tmp/reserved" ] && [ ! -d "$HOME/.local/state/hq/starting" ] || fail "a forced start reserves its turn through launch and releases it"
mkdir "$HOME/.local/state/hq/starting"
start --anyway --in "$tmp/app" forced-again "$tmp/brief.md" high g
[ "$code" = 0 ] && [ -d "$HOME/.local/state/hq/starting" ] || fail "a forced start leaves another launch's reservation alone"
NOW=$((NOW + 20))
refused 3 "try again" "another launch is still being prepared" --in "$tmp/app" overlap "$tmp/brief.md" high g
touch "$turn/owner-123"
touch -t 202001010000 "$HOME/.local/state/hq/starting"
loads
[[ $said = "there is room"* ]] && [ ! -d "$HOME/.local/state/hq/starting" ] || fail "--load frees a killed launch: $said"
mkdir -p "$HOME/.local/state/hq/starting"
touch -t 202001010000 "$HOME/.local/state/hq/starting"
start --in "$tmp/app" first "$tmp/brief.md" high g
[ "$code" = 0 ] || fail "the first start fits: $said"
NOW=$((NOW + 2))
refused 3 "a worker is just starting; try again in 18 seconds" "a second start before the first is listed" --in "$tmp/app" second "$tmp/brief.md" high g
loads
[ "$said" = "a worker is just starting; try again in 18 seconds" ] || fail "--load sees the same wait: $said"
refused 3 "try again in 18 seconds" "a third start before registration" --in "$tmp/app" third "$tmp/brief.md" high g
began first=0
loads
[[ $said = "there is room"*"(first)"* ]] || fail "a listed worker counts toward memory immediately: $said"
start --in "$tmp/app" listed "$tmp/brief.md" high g
[ "$code" = 0 ] || fail "the next worker starts once the first is listed: $said"
start --anyway --in "$tmp/app" override "$tmp/brief.md" high g
[ "$code" = 0 ] || fail "--anyway skips the wait: $said"
NOW=$((NOW + 19))
refused 3 "try again in 1 second" "a forced start counts too" --in "$tmp/app" fourth "$tmp/brief.md" high g
NOW=$((NOW + 1))
start --reserve-opencode menu-colors
[ "$code" = 0 ] || fail "OpenCode can claim the next start: $said"
start --reserve-opencode --anyway menu-colors
[ "$code" = 0 ] || fail "OpenCode accepts --anyway last: $said"
start --anyway --reserve-opencode menu-colors
[ "$code" = 0 ] || fail "OpenCode accepts --anyway first: $said"
NOW=$((NOW + 19))
refused 3 "try again in 1 second" "OpenCode keeps all 20 seconds" --in "$tmp/app" fifth "$tmp/brief.md" high g
NOW=$((NOW + 1))
rm "$tmp/sessions"
burst=
start --in "$tmp/app" ready "$tmp/brief.md" high g
[ "$code" = 0 ] || fail "a worker fits again after 20 seconds: $said"
refused 1 "t1 already has the name" "a live name" taken "$tmp/brief.md" high g
# A session outside hc, or renamed since, which hc doesn't know by that name.
refused 1 "in /x/other already has the name" "a name only Claude Code knows" renamed "$tmp/brief.md" high g
touch "$tmp/claude.down"
refused 1 "Claude Code didn't answer" "no list of sessions" new "$tmp/brief.md" high g
rm "$tmp/claude.down"
longest=faster-home-keyboard-presses
refused 1 "at most 28" "a 29-character name" "${longest}x" "$tmp/brief.md" high g
refused 1 "lowercase slug" "a name with a path in it" ../new "$tmp/brief.md" high g
refused 1 "close isn't saved" "a throwaway session's name" test-trim "$tmp/brief.md" high g
refused 1 "no effort" "an effort that isn't one" new "$tmp/brief.md" fast g
refused 1 "empty or can't be read" "no brief with a valid 28-character name" "$longest" "$tmp/none.md" high g
refused 1 "couldn't make the worktree" "a start point that isn't there" --from nowhere new "$tmp/brief.md" high g
mkdir -p "$worktrees/me-new/node_modules"
refused 1 "holds files" "a leftover folder" new "$tmp/brief.md" high g
rm -r "$worktrees/me-new"
git -C "$tmp/app" branch me/new
refused 1 "me/new is already there" "a branch that's taken" new "$tmp/brief.md" high g
git -C "$tmp/app" branch -q -D me/new
refused 2 "start-worker.sh --screen|--no-screen [options]" "a missing goal" new "$tmp/brief.md" high
touch "$tmp/hc.down"
refused 1 "hc didn't answer" "no hc" new "$tmp/brief.md" high g
rm "$tmp/hc.down"
# Claude Code's auto mode denied HQ's key press into a trust prompt twice on
# 12/12, so a folder it doesn't trust is Tommy's to open first.
printf '{"projects":' >"$HOME/.claude.json"
refused 1 "couldn't read whether Claude Code trusts" "unreadable trust never launches a worker" --in "$tmp/app" trust-check "$tmp/brief.md" high g
trust "$main" false
refused 1 "doesn't trust" "a repo that isn't trusted" new "$tmp/brief.md" high g
trust "$main-two" true
refused 1 "doesn't trust" "a repo beside a trusted one" new "$tmp/brief.md" high g
trust "$(printf '%s/' "$main" | tr '/a-z' '\\A-Z')" true
start spelled "$tmp/brief.md" high g
[ "$code" = 0 ] || fail "trust counts in any case and with either slash: $said"

# A required filter can fail before Git has finished making the worktree.
echo contents >"$tmp/app/filtered"
git -C "$tmp/app" add filtered && git -C "$tmp/app" commit -q -m filtered || exit 1
mkdir -p "$tmp/app/.git/info"
echo "filtered filter=broken" >"$tmp/app/.git/info/attributes"
GIT_CONFIG_COUNT=2 GIT_CONFIG_KEY_0=filter.broken.smudge GIT_CONFIG_VALUE_0=false \
  GIT_CONFIG_KEY_1=filter.broken.required GIT_CONFIG_VALUE_1=true \
  start --from HEAD filtered "$tmp/brief.md" high g
[[ $code = 1 && $said = *smudge* && ! $ran ]] || fail "a broken smudge filter stops the checkout: $said"
[ ! -e "$worktrees/me-filtered" ] && ! git -C "$tmp/app" show-ref -q --verify refs/heads/me/filtered || fail "a failed filter leaves no branch or folder: $said"
rm "$tmp/app/.git/info/attributes"
start --from HEAD filtered "$tmp/brief.md" high g
[[ $code = 0 && -f "$worktrees/me-filtered/filtered" ]] || fail "the same start works once the filter is fixed: $said"

# A checkout hook can fail once the worktree is there, or leave a file in it.
hook="$tmp/app/.git/hooks/post-checkout"
mkdir -p "${hook%/*}" && printf '#!/bin/sh\nexit 1\n' >"$hook" && chmod +x "$hook"
refused 1 "post-checkout hook" "a failing checkout hook" new "$tmp/brief.md" high g
[ ! -e "$worktrees/me-new" ] || fail "a failing checkout hook leaves no folder"
printf '#!/bin/sh\necho x >made-by-hook\n' >"$hook"
touch "$tmp/run.fails"
start new "$tmp/brief.md" high g
[ "$code" = 1 ] && [ -f "$worktrees/me-new/made-by-hook" ] && git -C "$tmp/app" show-ref -q --verify refs/heads/me/new || fail "refusal keeps work added during checkout: $said"
rm "$hook"
touch "$tmp/run.edited"
start edited "$tmp/brief.md" high g
[ "$code" = 1 ] && [ ! -e "$worktrees/me-edited" ] && ! git -C "$tmp/app" show-ref -q --verify refs/heads/me/edited && grep -qx new "$HOME/docs/edited/plan.md" || fail "a definite refusal undoes only the unchanged checkout: $said"
rm "$tmp/run.edited"
touch "$tmp/run.committed"
start ahead "$tmp/brief.md" high g
[ "$code" = 1 ] && [ "$(git -C "$worktrees/me-ahead" log -1 --format=%s)" = saved ] || fail "a clean checkout with a new commit stays: $said"
rm "$tmp/run.committed" "$tmp/run.fails"
touch "$tmp/run.lost"
start missing "$tmp/brief.md" high g
[ "$code" = 4 ] && [ -d "$worktrees/me-missing" ] && [ -f "$HOME/docs/missing/plan.md" ] || fail "an empty list after a disconnect proves nothing: $code $said"
[[ $said = *"connection reset"* && $said != *end-of-error* ]] || fail "a launch failure shows only the start of the error: $said"
rm "$tmp/run.lost"
mkdir "$worktrees/me-empty"
start empty "$tmp/brief.md" high g
[ "$code" = 0 ] && [ -f "$worktrees/me-empty/.git" ] || fail "an existing empty worktree folder is usable: $said"
mkdir "$worktrees/me-borrowed"
touch "$tmp/run.fails"
start borrowed "$tmp/brief.md" high g
[ "$code" = 1 ] && [ -n "$ran" ] && [ -d "$worktrees/me-borrowed" ] && [ ! -e "$HOME/docs/borrowed/plan.md" ] || fail "a refusal leaves a pre-existing folder in place: $said"
rm "$tmp/run.fails"

touch "$tmp/run.odd"
start odd "$tmp/brief.md" high g
[ "$code" = 0 ] && [ "$(printf '%s\n' "$said" | tail -1)" = t8 ] && [ -d "$worktrees/me-odd" ] || fail "a worker that runs is found by name when hc's answer can't be read: $said"

# From a session on another account the worker is on that one too, through hc's API, and it's that account's trust that counts.
rm -f "$tmp/run.odd" "$tmp/asked"
fake hc-connect <<'EOF'
#!/usr/bin/env node
require("readline").createInterface({ input: process.stdin }).on("line", (line) => {
  require("fs").writeFileSync(require("path").join(__dirname, "../asked"), line);
  console.log(JSON.stringify({ jsonrpc: "2.0", id: 0, method: "a note" }));
  console.log(JSON.stringify({ jsonrpc: "2.0", id: JSON.parse(line).id, result: { address: "t9" } }));
});
EOF
# Node starts only a real program on Windows, so the stand-in is put in its place there.
export NODE_OPTIONS="--require=$(cygpath -m "$tmp/hc.cjs" 2>/dev/null || echo "$tmp/hc.cjs")"
cat >"$tmp/hc.cjs" <<'EOF'
const child = require("child_process"), real = child.spawn;
child.spawn = (name, words, options) => name === "hc" && words[0] === "connect" ? real(process.execPath, [require("path").join(__dirname, "bin/hc-connect")], options) : real(name, words, options);
require("module").syncBuiltinESMExports();
EOF
mkdir "$HOME/.claude2"
export CLAUDE_CONFIG_DIR="$HOME/.claude2"
jq '.projects[].hasTrustDialogAccepted = false' "$HOME/.claude.json" >"$HOME/.claude2/.claude.json"
start second "$tmp/brief.md" high "It runs on that account"
[ "$code" = 1 ] && [ ! -e "$tmp/asked" ] && [ ! -e "$tmp/run" ] || fail "a repo only the main account trusts isn't started on another: $code $said"
cp "$HOME/.claude.json" "$HOME/.claude2/.claude.json"
start second "$tmp/brief.md" high "It runs on that account"
[ "$code" = 0 ] && [ "$(printf '%s\n' "$said" | tail -1)" = t9 ] && [ ! -e "$tmp/run" ] || fail "a worker starts on another account: $code $said"
jq -e '.params | (.env.CLAUDE_CONFIG_DIR | endswith(".claude2")) and .name == "second" and .outlive_parent and .no_notify and .labels["tc.goal"] == "It runs on that account"
  and .argv[:3] == ["claude", "--name", "second"] and (.argv[-1] | contains("do \"it\" for $5.\n\n/usr/bin stays"))' "$tmp/asked" >/dev/null 2>&1 || fail "it gets the account and the same words: $(cat "$tmp/asked" 2>/dev/null)"
case "$(jq -r '.params.argv[-1]' "$tmp/asked")" in
  *"long output"*"file"*"your own scratchpad"*"read"*"under 20,000 characters"*"run the command again in parts"*"never open that file with a command"*"close"*"memory note"*) ;;
  *) fail "the second account needs both the output and memory warnings" ;;
esac
[[ "$(jq -r '.params.argv[-1]' "$tmp/asked")" == *"~/.claude/references/testing.md"* ]] || fail "the second account gets the testing rules too"
[[ "$(jq -r '.params.argv[-1]' "$tmp/asked")" == *"git worktree add --detach"*"undo your edits"* ]] || fail "the second account gets the scratch worktree instructions too"
unset CLAUDE_CONFIG_DIR NODE_OPTIONS

# Each worker says whether it's screen work, and a brief holds only the task: the standing words are added.
last() { printf '%s\n' "$ran" | tail -1; }
start --unsaid --in "$tmp/app" unsaid "$tmp/brief.md" high g
[ "$code" = 2 ] && [ -z "$ran" ] || fail "neither --screen nor --no-screen starts nothing: $code $said"
start --in "$tmp/app" --screen looks "$tmp/brief.md" high g
[[ "$(last)" = *"references/ui.md"*"Mobbin"* ]] || fail "--screen adds the screen words: $(last)"
start --in "$tmp/app" plain "$tmp/brief.md" high g
[[ "$(last)" != *"references/ui.md"* && "$(last)" = *"Build what was asked"*"HQ reads your last message"* ]] || fail "--no-screen leaves them out and keeps the rest: $(last)"
case "$(last)" in *"{when}"* | *"{doc}"* | *"{about}"* | *"{others}"* | *"{hq}"*) fail "a blank was left unfilled: $(last)" ;; esac

# A repo of mine gets the word to push, and another's doesn't.
[[ "$(last)" = *"A red run is yours"*"this prompt is your authority to push"* ]] || fail "a repo of mine gets the push authority: $(last)"
start --report-only --in "$tmp/app" survey "$tmp/brief.md" high g
[[ "$code" = 0 && "$(last)" = *"Report only"*"HQ reads your last message"* && "$said" != *"what it may push"* ]] || fail "a report in my repo gets the task and reporting instructions: $said"
[[ "$(last)" = *"git worktree add --detach"*"never a clone"*"undo your edits"* ]] || fail "a report reproduces bugs in a scratch worktree"
case "$(last)" in *"Build what"* | *"push"* | *"careful lane"*) fail "a report gets no build or push instructions" ;; esac
git -C "$tmp/app" remote add upstream "$tmp/blog.git"
start --in "$tmp/app" forked "$tmp/brief.md" high g
[[ "$(last)" != *"authority to push"* && "$said" = *"say in the brief what it may push"* ]] || fail "a fork gets none, and HQ is told: $said"
git -C "$tmp/app" remote remove upstream
git -C "$tmp/app" remote set-url origin https://github.com/someone-else/app.git
start --in "$tmp/app" theirs "$tmp/brief.md" high g
[[ "$(last)" != *"authority to push"* ]] || fail "someone else's repo gets no push authority"
git -C "$tmp/app" remote set-url origin git@github.com:Me/app.git
start --in "$tmp/app" ours "$tmp/brief.md" high g
[[ "$(last)" = *"authority to push"* ]] || fail "my own repo on GitHub gets it, however the name is cased"
theirs() { start --in "$tmp/app" "$1" "$tmp/brief.md" high g; [[ "$code" = 0 && "$(last)" != *"authority to push"* && "$(last)" != *"Push each"* && "$(last)" != *"a push lands"* ]] || fail "$2 gets no word to push: $code $(last)"; }
git -C "$tmp/app" remote set-url origin work:someone-else/app.git
theirs aliased "an address it can't read"
git -C "$tmp/app" remote set-url origin git@ghe.example.com:me/app.git
theirs elsewhere "my name on another host"
git -C "$tmp/app" remote set-url origin "$tmp/app.git"
git -C "$tmp/app" remote add company https://github.com/someone-else/app.git
theirs company-remote "another remote that is someone else's"
git -C "$tmp/app" remote remove company
cp "$main/.git/config" "$tmp/config.was"
printf '[remote "company"]\n\turl=https://github.com/someone-else/app.git\n' >>"$main/.git/config"
theirs unspaced "a url written without spaces"
cp "$tmp/config.was" "$main/.git/config"
echo "me/forked yes" >"$HOME/.local/state/hq/mine-repos"
git -C "$tmp/app" remote set-url origin https://github.com/me/forked.git
echo true >"$tmp/fork"
theirs a-fork "a fork under my name"
echo '{"message":"Not Found"}' >"$tmp/fork"
git -C "$tmp/app" remote set-url origin https://github.com/me/unsure.git
theirs unsure "a repo GitHub can't vouch for"
rm "$tmp/fork" "$tmp/asked-gh"
git -C "$tmp/app" remote set-url origin https://github.com/me/own.git
start --in "$tmp/app" first-look "$tmp/brief.md" high g
LOGIN_AS=someone-else theirs switched "a different login after a successful lookup"
touch "$tmp/gh.old" "$tmp/gh.full"
theirs unknown-login "a missing login after a successful lookup"
[[ "$said" = *"GitHub didn't say who you are"* ]] || fail "HQ can tell a missing sign-in from someone else's repo"
rm "$tmp/gh.old" "$tmp/gh.full"
start --in "$tmp/app" second-look "$tmp/brief.md" high g
[[ "$(last)" = *"Push each"*"authority to push"* ]] && [ "$(wc -l <"$tmp/asked-gh")" -eq 1 ] || fail "GitHub is asked once for a repo of mine: $(cat "$tmp/asked-gh")"
git -C "$tmp/app" remote set-url origin https://github.com/me/another.git
LOGIN_AS=someone-else theirs first-other "a different login before the first lookup"
start --in "$tmp/app" back-again "$tmp/brief.md" high g
[[ "$(last)" = *"authority to push"* ]] || fail "switching back proves ownership again"
touch "$tmp/gh.old"
GH_HOST=other.example LOGIN_AS=someone-else theirs other-host-user "the login on another server"
rm "$tmp/gh.old"
git -C "$tmp/app" remote set-url origin https://github.com/me/another-fork.git
echo true >"$tmp/fork"
GH_HOST=other.example theirs other-host-fork "a fork that only the other server says is original"
rm "$tmp/fork"
git -C "$tmp/app" remote set-url origin "$tmp/app.git"

# Nothing unproven carries the word to push: a plain folder can hold other people's clones, and git may not answer.
mkdir -p "$tmp/parent" && git init -q "$tmp/parent/theirs" && git -C "$tmp/parent/theirs" remote add origin https://github.com/someone-else/app.git
trust_both() { jq -n --arg a "$main" --arg b "$(cd "$tmp/parent" && { pwd -W 2>/dev/null || pwd; })" '{projects: {($a): {hasTrustDialogAccepted: true}, ($b): {hasTrustDialogAccepted: true}}}' >"$HOME/.claude.json"; }
trust_both
unproven() { [[ "$code" = 0 && "$(last)" != *"authority to push"* && "$said" = *"say in the brief what it may push"* ]] || fail "$1 gets no word to push: $code $said"; }
start --in "$tmp/parent" plainly "$tmp/brief.md" high g
unproven "a folder outside git"
real_git=$(command -v git)
printf '#!/bin/bash\ncase "$*" in *"config --get-regexp"*) [ ! -f "$FAKE/git.fails" ] || exit 3 ;; esac\nexec "%s" "$@"\n' "$real_git" >"$tmp/bin/git" && chmod +x "$tmp/bin/git"
: >"$tmp/git.fails"
start --in "$tmp/app" unanswered "$tmp/brief.md" high g
unproven "a repo whose remotes git won't list"
rm "$tmp/git.fails" "$tmp/bin/git"
trust "$main" true

# Others in this repo and their worktrees are read as it starts. HQ and other repos aren't named.
# The folders as git names them: GitHub's Windows runner has a second, short name for its temp folder.
jq -n --arg app "$(git -C "$tmp/app" rev-parse --show-toplevel)" --arg wt "$(git -C "$worktrees/me-nav" rev-parse --show-toplevel)" --arg blog "$tmp/blog" '{terminals: [
  {address: "t1", name: "hq", agent: "claude-code", cwd: $app},
  {address: "t2", name: "nav", agent: "claude-code", cwd: $wt},
  {address: "t3", name: "server", agent: null, cwd: $app},
  {address: "t4", name: "blogger", agent: "claude-code", cwd: $blog}]}' >"$tmp/terminals"
start --in "$tmp/app" newcomer "$tmp/brief.md" high g
[[ "$(last)" = *"Other sessions are in this repo: "*"nav"*"me-nav"* ]] || fail "it's told who else is here: $(last)"
case "$(last)" in *blogger* | *"server ("* | *'`hq`'*) fail "only other agents of this repo: $(last)" ;; esac
start --report-only --in "$tmp/app" reader "$tmp/brief.md" high g
[[ "$code" = 0 && "$(last)" = *"Report only"*"Never touch Tommy's own window"* ]] || fail "a report keeps the safety instructions"
brief=$(last)
case "${brief//<commit>/}" in *"rebase"* | *"push"* | *"install"* | *"commit"*) fail "other workers don't turn a report into a build" ;; esac
rm "$tmp/terminals"
start --in "$tmp/app" alone "$tmp/brief.md" high g
[[ "$(last)" != *"Other sessions are in this repo"* ]] || fail "alone, nothing is said of others"
# This repo had 523 worktrees on 2026-12-31. Their paths pass the 32 KB Windows allows a command, and no worker could start.
# Only the file Git names each one's folder in is faked.
many="${main%/*}/a-worktree-whose-folder-has-a-long-name" # as Git writes it, C:/ on Windows
folders=("$main"/.git/worktrees/many-{1..700})
mkdir -p "${folders[@]}"
for i in {1..700}; do echo "$many-$i/.git" >"$main/.git/worktrees/many-$i/gitdir"; done
jq -n --arg wt "$many-650" '{terminals: [{address: "t5", name: "far", agent: "claude-code", cwd: $wt}]}' >"$tmp/terminals"
start --in "$tmp/app" crowded "$tmp/brief.md" high g
[ "$code" = 0 ] && [[ "$(last)" = *"Other sessions are in this repo: "*far*"long-name-650"* ]] || fail "a repo with hundreds of worktrees starts a worker and names who is in them: $code $said"
rm -r "${folders[@]}" "$tmp/terminals"

# An OpenCode worker, only where this computer's own notes say there is one.
fake opencode <<'EOF'
#!/bin/bash
case "$2" in
  session.create)
    printf '%s\n' "$4" >"$FAKE/oc.create"
    if [ -f "$FAKE/oc.refused" ]; then
      echo '{"_tag":"InvalidRequestError","message":"invalid model","kind":"Body"}'
      echo 'HTTP 400 Bad Request' >&2
      exit 1
    fi
    [ ! -f "$FAKE/oc.fails" ] || { printf 'lost response %0500d end-of-error\n' 0 >&2; exit 1; }
    echo '{"data": {"id": "ses_1"}}' ;;
  session.prompt)
    printf '%s\n' "$6" >>"$FAKE/oc.prompt"
    if [ -f "$FAKE/lost" ]; then
      echo work >"$HOME/.herdr/worktrees/app/me-lost/file"
      echo updated >"$HOME/docs/lost/plan.md"
      exit 1
    fi ;;
  session.remove) echo "$4" >>"$FAKE/oc.removed" ;;
esac
EOF
rm -f "$HOME/.local/state/hq/builders.md" "$tmp/oc.create"
start --in "$tmp/app" --opencode maker/model-x mini "$tmp/brief.md" medium "g"
[ "$code" = 1 ] && [ -z "$ran" ] && [ ! -e "$tmp/oc.create" ] || fail "without builders.md there is no OpenCode worker: $code $said"
: >"$HOME/.local/state/hq/builders.md"
HC_TERMINAL_ID=t77 start --report-only --in "$tmp/app" --opencode maker/model-x findings "$tmp/brief.md" medium g
text=$(jq -r .text "$tmp/oc.prompt")
[[ "$code" = 0 && "$text" = *"Report only"*"hc send t77"* ]] || fail "an OpenCode report can still reach HQ: $said"
[[ "$text" = *"git worktree add --detach"*"never a clone"*"undo your edits"* ]] || fail "an OpenCode report gets the scratch worktree instructions"
case "${text//<commit>/}" in *"Build what"* | *"commit"* | *"push"*) fail "OpenCode gets no instruction to ship a report" ;; esac
rm -f "$tmp/oc.prompt" "$tmp/oc.create"
start --in "$tmp/app" --opencode model-x mini "$tmp/brief.md" medium "g"
[ "$code" = 1 ] && [ -z "$ran" ] || fail "a model is named with its provider: $code $said"
touch "$tmp/delayed"
HC_TERMINAL_ID=t77 start --opencode maker/model-x mini "$tmp/brief.md" medium "The menu opens"
[ "$code" = 0 ] && [ "$(printf '%s\n' "$said" | tail -1)" = t9 ] || fail "an OpenCode worker starts: $code $said"
[[ "$said" = *ses_1* ]] || fail "HQ is told the session id: $said"
jq -e '.model == {providerID: "maker", id: "model-x", variant: "medium"} and (.location.directory | endswith("me-mini"))' "$tmp/oc.create" >/dev/null || fail "its session: $(cat "$tmp/oc.create")"
text=$(jq -r .text "$tmp/oc.prompt")
[[ "$text" = '<hc from="hq">'*'Goal: do "it" for $5.'*"/usr/bin stays"*"</hc>" ]] || fail "its brief is HQ's words, as typed: $text"
[[ "$text" = *"commit and stop without a review or push"*"Once HQ says it's reviewed and its findings are fixed, this prompt is your authority"* ]] || fail "it stops for the review, and pushes after: $text"
case "$text" in *"hc send t77"*) ;; *) fail "it reports to HQ's terminal: $text" ;; esac
case "$text" in *"Push each"* | *"final review"* | *"never type into HQ"*) fail "nothing tells OpenCode to push before the review, or not to report: $text" ;; esac
case "$text" in *'wait-for --job'* | *"Question and plan tools"*) fail "it gets OpenCode's words, not Claude's: $text" ;; esac
[[ "$ran" = *mini*-s*ses_1* && "$ran" = *'OPENCODE_CLI_CONFIG_CONTENT={"mini":{"tools":"show"}}'* ]] || fail "it opens in Mini with tool calls shown: $ran"
case "$(uname -s)" in
  MINGW* | MSYS*) grep -q "opencode" "$tmp/priority" 2>/dev/null || fail "on Windows OpenCode gives way to Tommy's window: $(cat "$tmp/priority" 2>/dev/null)" ;;
esac
: >"$tmp/oc.fails"
start --opencode maker/model-x nope "$tmp/brief.md" medium "g"
[ "$code" = 4 ] && [ -z "$ran" ] && [ -d "$worktrees/me-nope" ] && [ -f "$HOME/docs/nope/plan.md" ] || fail "a lost session creation reply leaves the checkout alone: $code $said"
[[ $said = *"lost response"* && $said != *end-of-error* ]] || fail "session creation shows only the start of the error: $said"
rm "$tmp/oc.fails"
touch "$tmp/oc.refused"
start --opencode maker/model-x invalid "$tmp/brief.md" medium g
[[ $code = 1 && -z $ran && $said = *"invalid model"* ]] && [ ! -e "$worktrees/me-invalid" ] && ! git -C "$tmp/app" show-ref -q --verify refs/heads/me/invalid && [ ! -e "$HOME/docs/invalid" ] || fail "a refused creation cleans up this launch: $code $said"
rm "$tmp/oc.refused"
# Once the launch is uncertain, leave the worker and everything it could have touched.
for how in gone unreadable reused lost; do
  rm -f "$tmp/oc.prompt" "$tmp/ended" "$tmp/oc.removed"
  : >"$tmp/$how"
  start --opencode maker/model-x "$how" "$tmp/brief.md" medium "g"
  [[ $code = 4 && $said = *t9*ses_1* ]] && [ -d "$worktrees/me-$how" ] && git -C "$tmp/app" show-ref -q --verify "refs/heads/me/$how" && [ -f "$HOME/docs/$how/plan.md" ] && [ ! -e "$tmp/ended" ] && [ ! -e "$tmp/oc.removed" ] || fail "$how keeps the worker and names it: $code $said"
  if [ "$how" = lost ]; then
    [ "$(wc -l <"$tmp/oc.prompt")" -eq 1 ] && [ -f "$worktrees/me-lost/file" ] && grep -qx updated "$HOME/docs/lost/plan.md" || fail "lost receipt keeps both edits and never repeats the brief"
  else
    [ ! -e "$tmp/oc.prompt" ] || fail "$how doesn't send a brief"
  fi
  rm "$tmp/$how"
done
# A branch that brings OpenCode plugins would run them as it starts.
git -C "$tmp/app" checkout -q -b brings-plugin origin/trunk && mkdir -p "$tmp/app/.opencode/plugins" && echo 1 >"$tmp/app/.opencode/plugins/x.js" &&
  git -C "$tmp/app" add .opencode && git -C "$tmp/app" commit -q -m plugin && git -C "$tmp/app" checkout -q -
start --from brings-plugin --opencode maker/model-x nope "$tmp/brief.md" medium "g"
[ "$code" = 1 ] && [[ "$said" = *.opencode/plugins/x.js*--hooks* ]] || fail "a branch with OpenCode plugins waits for --hooks and names them: $code $said"
# A busy processor alone holds no OpenCode worker, and short memory still does.
echo "95 60" >"$tmp/load"
start --opencode maker/model-x busy-pc "$tmp/brief.md" medium "g"
[ "$code" = 0 ] || fail "a busy processor alone starts an OpenCode worker: $code $said"
echo "95 10" >"$tmp/load"
start --opencode maker/model-x full-pc "$tmp/brief.md" medium "g"
[ "$code" = 3 ] || fail "short memory holds it: $code $said"
echo "20 60" >"$tmp/load"
# Its line in HQ's schedule is under way once it runs, and a start that fails leaves it as it was.
planned='{"lines":[{"name":"planned","says":"g","part":"today"},{"name":"other","says":"h","part":"today"}],"done":[]}'
echo "$planned" >"$HOME/.local/state/hq/schedule.json"
begun() { jq -r '[.lines[] | select(.started) | .name] | join(" ")' "$HOME/.local/state/hq/schedule.json" | tr -d '\r'; }
touch "$tmp/run.fails"
start --in "$tmp/app" planned "$tmp/brief.md" medium "g"
rm -f "$tmp/run.fails"
[ "$code" != 0 ] && [ -z "$(begun)" ] || fail "a failed start leaves the schedule alone: $code $(begun) $said"
start --in "$tmp/app" planned "$tmp/brief.md" medium "g"
[ "$code" = 0 ] && [ "$(begun)" = planned ] && [ "$said" = "${said%%$'\n'*}" ] || fail "a start marks its own line, and says no more than before: $code $(begun) $said"
rm -f "$HOME/.local/state/hq/schedule.json"
# An option for the other kind of worker is refused, not dropped.
start --in "$tmp/app" --plan planned "$tmp/brief.md" high g
[ "$code" != 0 ] && [ -z "$ran" ] || fail "--plan needs --opencode: $code $said"
for option in "--model sonnet" --workflow "--cache 1h" --chrome --continue --shorten; do
  start --in "$tmp/app" --opencode maker/model-x $option mixed "$tmp/brief.md" medium "g"
  [ "$code" != 0 ] && [ -z "$ran" ] || fail "OpenCode takes no $option: $code $said"
done

# dispatch.md gives HQ this script's own options, and leaves the trust prompt to Tommy.
for option in $(grep -oE -- '`--[a-z-]+' "$here/references/dispatch.md" | tr -d '`' | sort -u); do
  grep -qE -- "(^| )$option( [a-z|-]+)*\)( |$)" "$script" || grep -qE -- "^    $option \|.*\) |\| $option( \||\) )" "$script" || fail "dispatch.md names $option, which this script doesn't take"
done
grep 'hc keys' "$here/references/dispatch.md" | grep -qi trust && fail "dispatch.md answers a trust prompt with hc keys"

[ "$failed" = 0 ] && echo "start-worker: all cases pass"
exit "$failed"
