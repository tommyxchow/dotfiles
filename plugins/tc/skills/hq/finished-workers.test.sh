#!/usr/bin/env bash
# Tests for finished-workers.sh. Run: bash plugins/tc/skills/hq/finished-workers.test.sh
# Fake hc and gh commands answer from files in a temp folder, and each worker
# gets a real git checkout there, so the hints come from real git state.
script="$(cd "$(dirname "$0")" && pwd)/finished-workers.sh"
# The stubs sit on PATH in the shell's own form, since the colon of a
# C:/ path would split it. Folders use a C:/ path on
# Windows, so none sits under /tmp, which the orphan sweep's stubbed Mac
# counts as a temp folder.
base="$(mktemp -d)" && base="$(cd "$base" && pwd)" || exit 1
trap 'rm -rf "$base"' EXIT
tmp=$base
command -v cygpath >/dev/null && tmp=$(cygpath -m "$base")
failed=0
# The workers a case adds that --apply leaves alone, and the ones it removes.
kept="" gone=""

export HOME="$tmp/home" HC_TERMINAL_ID=t1
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com
export GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com
# git/.gitconfig turns core.fsmonitor on, which would leave a daemon running
# for every scratch repo this test makes.
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.fsmonitor GIT_CONFIG_VALUE_0=false
stub="$base/stub"
state="$HOME/.local/state/hq"
mkdir -p "$stub/bin" "$state/closes"

# hc: ls and get answer from files, kill and rm are logged, and so is each
# get, since get marks a worker's news seen. A terminal listed in $stub/moved
# shows a later turn from the second ls of a run on, as if it got new work
# after the listing, and one listed in $stub/busy has a background job still
# working. A terminal's agent pid is 1000 plus its number. keys are logged
# too. A terminal that got /exit and enter shows as finished in hc get's
# state, which quit.sh waits for, unless $stub/stuck lists it. Terminals in
# $stub/arrived.json show from the second ls of a run on, like a session
# started after the listing. "<worker> <terminal>" in $stub/resumes puts the
# worker at work on its next turn once that terminal is killed, as if a message
# reached it while --apply was stopping its leftovers. attach draws a terminal's
# input box with the words in $stub/box-<terminal>, which keys change, and enter
# moves to sent-<terminal>. $stub/joins-<terminal> holds words someone types
# just before the next keys, and $stub/menu-<terminal> hides the box.
cat >"$stub/bin/hc" <<'EOF'
#!/bin/bash
case "$1" in
  ls)
    calls=$(cat "$STUB/ls-calls" 2>/dev/null || echo 0)
    echo $((calls + 1)) >"$STUB/ls-calls"
    moved=/dev/null arrived=/dev/null
    [ "$calls" -gt 0 ] && [ -s "$STUB/moved" ] && moved="$STUB/moved"
    [ "$calls" -gt 0 ] && [ -s "$STUB/arrived.json" ] && arrived="$STUB/arrived.json"
    jq --rawfile moved "$moved" --slurpfile arrived "$arrived" '.terminals |= (map(
      .address as $a | if ($moved | split("\n") | any(. == $a)) then .turn += 1 else . end) + ($arrived[0] // []))' "$STUB/ls.json" ;;
  get)
    echo "$2" >>"$STUB/gets"
    busy=false
    grep -qx "$2" "$STUB/busy" 2>/dev/null && busy=true
    quit=false
    grep -qx "keys $2 enter" "$STUB/log" 2>/dev/null && ! grep -qx "$2" "$STUB/stuck" 2>/dev/null && quit=true
    resumed=false
    child=$(awk -v t="$2" '$1 == t { print $2 }' "$STUB/resumes" 2>/dev/null)
    [ -n "$child" ] && grep -qx "kill $child" "$STUB/log" 2>/dev/null && resumed=true
    jq --arg t "$2" --argjson busy "$busy" --argjson quit "$quit" --argjson resumed "$resumed" '.terminals[] | select(.address == $t)
      | if $resumed then .status = "working" | .turn += 1 else . end
      | {address, status: (if $quit then null else {state: .status, app: .agent} end), turn, status_ms, pid: (1000 + (.address[1:] | tonumber)), foreground: {pid: (1000 + (.address[1:] | tonumber))},
         state: (if $quit then "finished" else "live" end),
         labels: (.labels // {}), records: (if $busy then {job1: {state: "working", title: "Watch CI"}} else {} end)}' "$STUB/ls.json" ;;
  kill | rm) echo "$1 $2" >>"$STUB/log" ;;
  run) echo "$*" >>"$STUB/log" ;;
  keys)
    shift
    echo "keys $*" >>"$STUB/log"
    t=$1
    shift
    words=$(cat "$STUB/joins-$t" "$STUB/box-$t" 2>/dev/null)
    rm -f "$STUB/joins-$t"
    for key in "$@"; do
      case $key in
        enter) echo "$words" >"$STUB/sent-$t"; words="" ;;
        backspace) words=${words%?} ;;
        *) words=$words$key ;;
      esac
    done
    printf '%s' "$words" >"$STUB/box-$t" ;;
  attach) # --observe <terminal>
    rule=$(printf '%030d' 0 | sed 's/0/─/g')
    if [ -f "$STUB/menu-$3" ]; then echo "Pick a model"; else printf '%s\n❯ %s\n%s\n' "$rule" "$(cat "$STUB/box-$3" 2>/dev/null)" "$rule"; fi
    exec sleep 30 ;;
esac
EOF
# A stubbed Mac process table for the orphan sweep: ps and lsof answer from
# $stub/table (pid|ppid|etime|comm|folder|args), and kill logs what it stops.
cat >"$stub/bin/uname" <<'EOF'
#!/bin/bash
echo Darwin
EOF
cat >"$stub/bin/ps" <<'EOF'
#!/bin/bash
case "$*" in
  *comm=*) [ ! -f "$STUB/table-fails" ] || { rm "$STUB/table-fails"; exit 1; }
    awk -F'|' '{ printf "%5s %5s %11s %s\n", $1, $2, $3, $4 }' "$STUB/table" ;;
  *) awk -F'|' '{ printf "%5s %s\n", $1, $6 }' "$STUB/table" ;;
esac
EOF
cat >"$stub/bin/lsof" <<'EOF'
#!/bin/bash
awk -F'|' '{ printf "p%s\nfcwd\nn%s\n", $1, $5 }' "$STUB/table"
EOF
cat >"$stub/bin/kill" <<'EOF'
#!/bin/bash
[ "$1" = -0 ] && exit 1
shift
printf '%s\n' "$@" >>"$STUB/killed"
EOF
chmod +x "$stub/bin/uname" "$stub/bin/ps" "$stub/bin/lsof" "$stub/bin/kill"
# The Claude Code sessions of t10 and t91, by their process.
cat >"$stub/bin/claude" <<'EOF'
#!/bin/bash
[ "$1" = agents ] && echo '[{"pid": 1010, "sessionId": "aa-10"}, {"pid": 1091, "sessionId": "aa-91"}]'
EOF
chmod +x "$stub/bin/claude"
# gh: pr view answers from $stub/prs ("<url> <state> <number> [<branch> [<commit>
# [<author>]]]", by me unless it says); pr list finds nothing.
cat >"$stub/bin/gh" <<'EOF'
#!/bin/bash
# What Close finished would read just now.
cat "$HOME/.local/state/hq/kept" >"$STUB/kept-meanwhile" 2>/dev/null
case "$1 $2" in
  "auth status")
    who=me; [ "$4" = github.com ] || who=me-at-work
    printf '%s\n  \342\234\223 Logged in to %s account %s (keyring)\n' "$4" "$4" "$who" ;;
  "pr list") echo '[]' ;;
  "pr view")
    line=$(grep -F "$3 " "$STUB/prs") || exit 1
    set -- $line
    jq -n --arg url "$1" --arg state "$2" --argjson number "$3" --arg head "$4" --arg oid "$5" --arg by "${6:-me}" '{author: {login: $by}, url: $url, state: $state, number: $number, headRefName: $head, headRefOid: $oid}' ;;
esac
EOF
chmod +x "$stub/bin/hc" "$stub/bin/gh"
export STUB="$stub" PATH="$stub/bin:$PATH"
[ "$(command -v hc)" = "$stub/bin/hc" ] || { echo "FAIL  the fake hc isn't the one found, so nothing ran" >&2; exit 1; }
: >"$stub/prs"

# One remote and its main checkout, which counts as shared.
git init -q --bare "$tmp/remote.git"
git clone -q "$tmp/remote.git" "$tmp/main" 2>/dev/null
git -C "$tmp/main" commit -q --allow-empty -m init
git -C "$tmp/main" push -q origin HEAD:main 2>/dev/null
git -C "$tmp/main" remote set-head origin main 2>/dev/null

# worktree <name>: a linked worktree on its own branch, committed and pushed. A
# push leaves this ref behind, which is all the script reads, and costs ten
# times what writing the ref does.
worktree() {
  git -C "$tmp/main" worktree add -q -b "$1" "$tmp/wt/$1" 2>/dev/null
  git -C "$tmp/wt/$1" commit -q --allow-empty -m "$1 work"
  git -C "$tmp/wt/$1" update-ref "refs/remotes/origin/$1" HEAD
}

terminals="[]"
add() { if [ "$terminals" = "[]" ]; then terminals="[$1]"; else terminals="${terminals%]*},$1]"; fi; }
# worker <address> <name> <cwd> <agent> <status>
worker() {
  local cwd=${3//\\/\\\\} # One is in the C:\ form.
  add "{\"address\":\"$1\",\"name\":\"$2\",\"cwd\":\"$cwd\",\"agent\":\"$4\",\"status\":\"$5\",\"turn\":3,\"parent\":\"t1\"}"
}
# server <address> <parent> <cwd>: a terminal running no agent. hc names its
# program, like pnpm, as its agent and gives it no status.
server() {
  add "{\"address\":\"$1\",\"name\":null,\"cwd\":\"$3\",\"agent\":\"pnpm\",\"status\":null,\"turn\":0,\"parent\":\"$2\"}"
}
# close <name> <text>: a close hq has read; unread_close: one it hasn't.
mkdir -p "$state/closes/seen"
close() { printf '%s\n' "$2" >"$state/closes/seen/$1.md"; }
unread_close() { printf '%s\n' "$2" >"$state/closes/$1.md"; }

worktree clean;     worker t10 clean     "$tmp/wt/clean"     claude-code done
close clean "Done. Pushed and merged as https://github.com/me/app/pull/7."
echo "https://github.com/me/app/pull/7 MERGED 7" >>"$stub/prs"

worktree ghe;       worker t11 ghe       "$tmp/wt/ghe"       claude-code done
close ghe "Draft is up at https://github.example.com/team/app/pull/12."
echo "https://github.example.com/team/app/pull/12 OPEN 12" >>"$stub/prs"

# An open PR its close names, on someone else's branch and on its own, and one a
# worker in the shared checkout made from a worktree its close names.
worktree reviewed;  worker t938 reviewed "$tmp/wt/reviewed"  claude-code done
close reviewed "I reviewed https://github.com/me/app/pull/61 and found nothing."
echo "https://github.com/me/app/pull/61 OPEN 61 someone/export - someone" >>"$stub/prs"
worktree own-pr;    worker t939 own-pr   "$tmp/wt/own-pr"    claude-code done
close own-pr "The draft is up at https://github.com/me/app/pull/62."
echo "https://github.com/me/app/pull/62 OPEN 62 own-pr" >>"$stub/prs"
git -C "$tmp/main" worktree add -q -b from-main "$HOME/.herdr/worktrees/app/from-main" 2>/dev/null
git -C "$tmp/main" update-ref refs/remotes/origin/from-main from-main
worker t940 from-main "$tmp/main" claude-code done
close from-main "The draft is up at https://github.com/me/app/pull/63, from $HOME/.herdr/worktrees/app/from-main."
echo "https://github.com/me/app/pull/63 OPEN 63 from-main" >>"$stub/prs"
kept="$kept t939 t940" gone="$gone t938"
# One opened from a branch its worktree has left since, and two linked from the shared checkout with no worktree named, one
# on a branch of this repo and one on someone else's.
worktree moved-on;  worker t942 moved-on "$tmp/wt/moved-on"  claude-code done
git -C "$tmp/wt/moved-on" checkout -q --detach
close moved-on "The draft is up at https://github.com/me/app/pull/64."
echo "https://github.com/me/app/pull/64 OPEN 64 moved-on" >>"$stub/prs"
worker t943 unplaced "$tmp/main" claude-code done
close unplaced "The draft is up at https://github.com/me/app/pull/65."
echo "https://github.com/me/app/pull/65 OPEN 65 moved-on" >>"$stub/prs"
worker t944 only-read "$tmp/main" claude-code done
close only-read "I reviewed https://github.com/me/app/pull/66 and found nothing."
echo "https://github.com/me/app/pull/66 OPEN 66 someone/import - someone" >>"$stub/prs"
# And its own branch pushed under another name.
worktree renamed;   worker t945 renamed  "$tmp/wt/renamed"   claude-code done
close renamed "The draft is up at https://github.com/me/app/pull/67."
echo "https://github.com/me/app/pull/67 OPEN 67 ABC-123 $(git -C "$tmp/wt/renamed" rev-parse HEAD)" >>"$stub/prs"
# One made from the PR it reviewed holds the same commit, with nothing of its own.
git -C "$tmp/main" worktree add -q -b review-68 "$tmp/wt/review-68" renamed 2>/dev/null
git -C "$tmp/main" update-ref refs/remotes/origin/review-68 review-68
worker t946 review-68 "$tmp/wt/review-68" claude-code done
close review-68 "I reviewed https://github.com/me/app/pull/68 and found nothing."
echo "https://github.com/me/app/pull/68 OPEN 68 someone/header $(git -C "$tmp/wt/review-68" rev-parse HEAD) someone" >>"$stub/prs"
# And one whose only commit here was a revert, on top of the branch it fetched.
git -C "$tmp/main" worktree add -q -b undo-69 "$tmp/wt/undo-69" renamed 2>/dev/null
echo x >"$tmp/wt/undo-69/undone" && git -C "$tmp/wt/undo-69" add undone 2>/dev/null && git -C "$tmp/wt/undo-69" commit -q -m "to undo"
git -C "$tmp/wt/undo-69" reflog expire --expire=now HEAD
git -C "$tmp/wt/undo-69" revert --no-edit HEAD >/dev/null 2>&1
git -C "$tmp/main" update-ref refs/remotes/origin/undo-69 undo-69
worker t947 undo-69 "$tmp/wt/undo-69" claude-code done
close undo-69 "The draft is up at https://github.com/me/app/pull/69."
echo "https://github.com/me/app/pull/69 OPEN 69 ABC-124 $(git -C "$tmp/wt/undo-69" rev-parse HEAD)" >>"$stub/prs"
# And mine on a branch nothing here has, from a worktree since removed or another repo, though the close names a worktree.
worktree elsewhere; worker t948 elsewhere "$tmp/wt/elsewhere" claude-code done
close elsewhere "The draft is up at https://github.com/me/app/pull/70. It touches the same file as $HOME/.herdr/worktrees/app/other."
echo "https://github.com/me/app/pull/70 OPEN 70 part-2" >>"$stub/prs"
worktree at-work; worker t949 at-work "$tmp/wt/at-work" claude-code done
close at-work "The draft is up at https://github.example.com/team/app/pull/71."
echo "https://github.example.com/team/app/pull/71 OPEN 71 part-3 - me-at-work" >>"$stub/prs"
kept="$kept t942 t943 t945 t947 t948 t949" gone="$gone t944 t946"

worktree oc-done;   worker t12 oc-done   "$tmp/wt/oc-done"   opencode idle
close oc-done "Research saved to notes.md."

# A worker hq started gives its choice with no number and no Next header,
# since hq numbers it.
worktree choice;    worker t13 choice    "$tmp/wt/choice"    claude-code done
close choice "Pushed, and the CI run is green.

How often a failed save retries.
  - **a.** Three times. *Recommended: the plan says so, unchecked.*
  - **b.** Once, then an error.

Checks: the local check ran."

# One that says "my pick" for recommended, and one whose question sits above a
# note that came after it, as save-close.sh saves them.
worktree my-pick;   worker t907 my-pick  "$tmp/wt/my-pick"   claude-code done
close my-pick "Pushed.

- **a. Put it back as one line.** My pick; it adds about 45 words.
- **b. Leave it out.**

Checks: the local check ran."
worktree noted;     worker t908 noted    "$tmp/wt/noted"     claude-code done
close noted "Checks: the local check ran.

Should I also drop the old page?

## After that

CI passed."
kept="$kept t907 t908"

# The list of picks to veto opens its lines with the same letters.
worktree vetoable;  worker t63 vetoable  "$tmp/wt/vetoable"  claude-code done
close vetoable "Pushed, and the CI run is green.

Built this way, say if not:
- **a.** A failed save retries three times, where one try would show the error sooner.
- **b.** The label says Save, where you'd get Save changes.

Checks: the local check ran."

worktree oc-quiet;  worker t14 oc-quiet  "$tmp/wt/oc-quiet"  opencode idle

worktree fresh;     worker t15 fresh     "$tmp/wt/fresh"     claude-code idle

worktree asked;     worker t16 asked     "$tmp/wt/asked"     claude-code done
close asked "All green.

Next (reply 3a or 3b)
- **3.** Push it."

worktree trailing;  worker t17 trailing  "$tmp/wt/trailing"  claude-code done
close trailing "Saved the report.

Want me to start on the second half?"

worktree reporter;  worker t18 reporter  "$tmp/wt/reporter"  claude-code done
close reporter "Report written to report.md.

nav-flicker is still blocked on its review, so I left its branch alone."

worktree waiting;   worker t19 waiting   "$tmp/wt/waiting"   claude-code done
close waiting "Plan written."

worktree junk;      worker t20 junk      "$tmp/wt/junk"      claude-code done
close junk "Done."
touch "$tmp/wt/junk/.DS_Store"

worktree loose;     worker t21 loose     "$tmp/wt/loose"     claude-code done
close loose "Done."
touch "$tmp/wt/loose/notes.txt"

# Commits waiting in the branch of the session that lands them, which noted the
# last one it took: as it was, with a file changed since, with a commit made
# since, and with that branch gone.
git -C "$tmp/main" branch landing
for each in joined:t918 joined-dirty:t919 joined-later:t920 joined-lost:t921; do
  name=${each%:*}
  worktree "$name"; worker "${each#*:}" "$name" "$tmp/wt/$name" claude-code done
  close "$name" "Done."
  git -C "$tmp/wt/$name" commit -q --allow-empty -m "not pushed"
  into=landing
  [ "$name" = joined-lost ] && into=landing-gone
  echo "$(git -C "$tmp/wt/$name" rev-parse HEAD) $into" >>"$state/joined"
done
echo new >"$tmp/wt/joined-dirty/new.txt"
git -C "$tmp/wt/joined-later" commit -q --allow-empty -m "after it was taken"
kept="$kept t919 t920 t921" gone="$gone t918"

worktree local;     worker t22 local     "$tmp/wt/local"     claude-code done
close local "Done."
git -C "$tmp/wt/local" commit -q --allow-empty -m "never pushed"

worktree noclose;   worker t23 noclose   "$tmp/wt/noclose"   claude-code done

worktree unread;    worker t26 unread    "$tmp/wt/unread"    claude-code done
close unread "An older close."
unread_close unread "Done, and pushed."

worktree bold;      worker t27 bold      "$tmp/wt/bold"      claude-code done
close bold "Pushed.

**Next** (reply 5a or 5b)
- **5.** Follow-up."

worktree server;    worker t28 server    "$tmp/wt/server"    claude-code done
close server "The dev server stays up on port 3001 in pane t35 so you can try it."
server t35 t28 "$tmp/wt/server"

# Closes that leave something running in other words: an upload in its own
# terminal, a page at an IP address with no port, and a server only the full
# close before a note tells of.
worktree upload;    worker t909 upload   "$tmp/wt/upload"    claude-code done
close upload "The upload is still running, and takes about an hour."
server t910 t909 "$tmp/wt/upload"
worktree lan;       worker t911 lan      "$tmp/wt/lan"       claude-code done
close lan "Open http://127.0.0.1/demo to try it."
server t912 t911 "$tmp/wt/lan"
worktree told;      worker t913 told     "$tmp/wt/told"      claude-code done
close told "CI passed."
server t914 t913 "$tmp/wt/told"
mkdir -p "$state/closes/reports"
printf 'The new page is up in t914.\n\nChecks: all ran.\n' >"$state/closes/reports/told-t913.md"
# Another upload, straight from its agent (pid 1929) and in another folder.
worktree upload-own; worker t929 upload-own "$tmp/wt/upload-own" claude-code done
close upload-own "The upload is still running, and takes about an hour."
kept="$kept t929"
# And one that says only that CI does, with a server nobody mentions.
worktree ci-words;  worker t915 ci-words "$tmp/wt/ci-words"  claude-code done
close ci-words "Pushed, and CI is still running. Nothing else is left running."
server t916 t915 "$tmp/wt/ci-words"
kept="$kept t909 t910 t911 t912 t913 t914" gone="$gone t915 t916"

# Two real closes from work on 12/22 that name no server: a command whose name
# holds the word continue, and a review still running. Each leaves an MCP server.
worktree cmd-words; worker t930 cmd-words "$tmp/wt/cmd-words" claude-code done
close cmd-words "The rule is live. It sent a capped PR only to \`/continue-reviews\`, and the page is up-to-date."
server t931 t930 "$tmp/wt/cmd-words"
worktree review-words; worker t932 review-words "$tmp/wt/review-words" claude-code done
close review-words "The fix is pushed. A fresh review of it is still running."
server t933 t932 "$tmp/wt/review-words"
# And ones that do, in the same words: a server, and an upload in backticks.
worktree dev-words; worker t934 dev-words "$tmp/wt/dev-words" claude-code done
close dev-words "The fix is pushed. I left the dev server running for you."
server t935 t934 "$tmp/wt/dev-words"
worktree tick-words; worker t936 tick-words "$tmp/wt/tick-words" claude-code done
close tick-words "\`upload.sh\` is still running, and takes about an hour."
server t937 t936 "$tmp/wt/tick-words"
kept="$kept t934 t935 t936 t937" gone="$gone t930 t931 t932 t933"

# A close that names a local URL whose server is already gone.
worktree drove;     worker t38 drove     "$tmp/wt/drove"     claude-code done
close drove "I drove the sign-in flow at localhost:3001 and stopped the server."

# A close that leaves up a server it started outside hc, from a background
# shell, which --apply would now stop with it.
worktree outside;   worker t62 outside   "$tmp/wt/outside"   claude-code done
close outside "The dev server is up at localhost:3005 for you to try."

# A repo's standing edit worker stays up between one-liners, finished or not.
worktree dotfiles-edits; worker t61 dotfiles-edits "$tmp/wt/dotfiles-edits" claude-code done
close dotfiles-edits "Committed the one-line rule edit on main."

worktree queued;    worker t39 queued    "$tmp/wt/queued"    opencode idle
close queued "First pass done."

worktree queued-jobs; worker t40 queued-jobs "$tmp/wt/queued-jobs" opencode idle
close queued-jobs "Done."

# An OpenCode worker that another worker's board line mentions next to the
# word queued, which is that worker's news, not its own.
worktree mentioned; worker t54 mentioned "$tmp/wt/mentioned" opencode idle
close mentioned "Done."

# Pause: done with its close read and its PR open, waiting on someone else.
# paused meets every condition, and so does pause-fresh, whose close was saved a
# moment ago; each other pause-* worker fails exactly one.
# old_close <name> <text>: a read close saved long ago.
old_close() { close "$1" "$2"; touch -t 202001010000 "$state/closes/seen/$1.md"; }
# open_pr <worker> <number>: its close links an open PR.
open_pr() {
  echo "https://github.com/me/app/pull/$2 OPEN $2" >>"$stub/prs"
  printf 'Draft is up at https://github.com/me/app/pull/%s.\n' "$2"
}

worktree paused;        worker t41 paused        "$tmp/wt/paused"        claude-code done
old_close paused "$(open_pr paused 41)"
worktree pause-fresh;   worker t42 pause-fresh   "$tmp/wt/pause-fresh"   claude-code done
close pause-fresh "$(open_pr pause-fresh 42)"
worktree pause-worker;  worker t43 pause-worker  "$tmp/wt/pause-worker"  claude-code done
old_close pause-worker "$(open_pr pause-worker 43)"
worktree pause-nobody;  worker t44 pause-nobody  "$tmp/wt/pause-nobody"  claude-code done
old_close pause-nobody "$(open_pr pause-nobody 44)"
worktree pause-hq;      worker t45 pause-hq      "$tmp/wt/pause-hq"      claude-code done
old_close pause-hq "$(open_pr pause-hq 45)"
worktree pause-unread;  worker t46 pause-unread  "$tmp/wt/pause-unread"  claude-code done
unread_close pause-unread "$(open_pr pause-unread 46)"
touch -t 202001010000 "$state/closes/pause-unread.md"
worktree pause-asks;    worker t47 pause-asks    "$tmp/wt/pause-asks"    claude-code done
old_close pause-asks "$(open_pr pause-asks 47) Should I ask Alex for a review?"
worktree pause-named;   worker t48 pause-named   "$tmp/wt/pause-named"   claude-code done
old_close pause-named "$(open_pr pause-named 48)"
worktree pause-ticket;  worker t49 pause-ticket  "$tmp/wt/pause-ticket"  claude-code done
old_close pause-ticket "$(open_pr pause-ticket 49)"
worktree pause-pr;      worker t50 pause-pr      "$tmp/wt/pause-pr"      claude-code done
old_close pause-pr "$(open_pr pause-pr 50)"
worktree pause-dirty;   worker t51 pause-dirty   "$tmp/wt/pause-dirty"   claude-code done
old_close pause-dirty "$(open_pr pause-dirty 51)"
touch "$tmp/wt/pause-dirty/draft.txt"
worktree pause-local;   worker t52 pause-local   "$tmp/wt/pause-local"   claude-code done
old_close pause-local "$(open_pr pause-local 52)"
git -C "$tmp/wt/pause-local" commit -q --allow-empty -m "never pushed"

# A worker and the session it handed off to, both finished.
worktree pair;      worker t36 pair-a    "$tmp/wt/pair"      claude-code done
close pair-a "Handed off to pair-b."
worker t37 pair-b "$tmp/wt/pair" claude-code done
close pair-b "Finished the second half."

worktree ci;        worker t29 ci        "$tmp/wt/ci"        claude-code done
close ci "Pushed to main; watching CI run 123 in the background."
echo t29 >"$stub/busy"

# A close whose last line holds "should i" inside "should include".
worktree include;   worker t65 include   "$tmp/wt/include"   claude-code done
close include "Pushed. That fix had no review, so step 1's review should include it."

# Workers that handed off to a session still at work in the same worktree.
# handoff <address> <name> <close>: such a worker, done, and its successor, at
# ten times its address.
handoff() {
  worktree "$2"
  worker "$1" "$2" "$tmp/wt/$2" claude-code done
  old_close "$2" "$3"
  worker "${1}0" "$2-next" "$tmp/wt/$2" claude-code working
}
# The live session's loose work and servers are all its own: an uncommitted
# file, an unpushed commit, its dev server, one hq started for it, one under
# its agent, and one started since the close whose parent has ended.
handoff t33 handed "Handed off to handed-next."
touch "$tmp/wt/handed/half-done.txt"
git -C "$tmp/wt/handed" commit -q --allow-empty -m "not pushed yet"
server t66 t330 "$tmp/wt/handed"
server t67 t1 "$tmp/wt/handed"
# One whose close names the worktree they share, where the script finds paths.
shared_wt="$HOME/.herdr/worktrees/app/hand-path"
git -C "$tmp/main" worktree add -q -b hand-path "$shared_wt" 2>/dev/null
touch "$shared_wt/half-done.txt"
worker t88 hand-path "$shared_wt" claude-code done
old_close hand-path "Handed off to hand-path-next, in $shared_wt."
worker t880 hand-path-next "$shared_wt" claude-code working
# Each of these has one more reason to stay: a terminal of its own, a process
# under its agent, a server up since before its close whose parent has ended,
# a question, a board line that waits on me, and unpushed work elsewhere.
handoff t70 hand-term "Handed off."
server t76 t70 "$tmp/wt/hand-term"
handoff t71 hand-proc "Handed off."
handoff t72 hand-old "Handed off."
close hand-old "Handed off."
handoff t73 hand-asks "Handed off. Should I also drop the old page?"
handoff t74 hand-me "Handed off."
handoff t75 hand-else "Handed off. The other half is in $tmp/home/.herdr/worktrees/app/gone."
# A Windows handoff, as hc lists one: the first worker's folder with
# backslashes, its successor's with forward slashes and a lowercase drive, and
# the first worker's dev server, which the successor still uses, as its child.
worktree hand-win
worker t89 hand-win "$(printf '%s' "$tmp/wt/hand-win" | tr / '\\')" claude-code done
old_close hand-win "Handed off."
worker t890 hand-win-next "$(printf '%s' "$tmp/wt/hand-win" | awk '{ print tolower(substr($0, 1, 1)) substr($0, 2) }')" claude-code working
server t891 t89 "$tmp/wt/hand-win"

# What --apply must catch between the listing and the end: a worker that takes
# a new turn while its dev server is stopped, one whose successor starts in its
# worktree after the listing, and one that started an agent whose own agent is still at work.
worktree resumer;   worker t892 resumer   "$tmp/wt/resumer"   claude-code done
old_close resumer "Done. Pushed."
server t893 t892 "$tmp/wt/resumer"
echo "t892 t893" >"$stub/resumes"
worktree late;      worker t894 late      "$tmp/wt/late"      claude-code done
old_close late "Done. Pushed."
server t895 t894 "$tmp/wt/late"
# An agent has no status for its first seconds, which a server never gets.
worktree late-new;  worker t903 late-new  "$tmp/wt/late-new"  claude-code done
old_close late-new "Done. Pushed."
jq -n --arg c "$tmp/wt/late" '[{address: "t8940", name: "late-next", cwd: $c, agent: "claude-code", status: "working", turn: 1, parent: "t1"},
  {address: "t904", name: "late-start", cwd: ($c + "-new"), agent: "opencode", status: null, turn: 0, parent: "t1"}]' >"$stub/arrived.json"
worktree starter;   worker t905 starter   "$tmp/wt/starter"   claude-code done
old_close starter "Done. Pushed."
terminals=$(jq -c --arg c "$tmp/main" '. + [{address: "t906", name: "opening", cwd: $c, agent: "opencode", status: null, turn: 0, parent: "t905"}]' <<<"$terminals")
worktree parent;    worker t896 parent    "$tmp/wt/parent"    claude-code done
old_close parent "Done. Pushed."
terminals=$(jq -c --arg c "$tmp/main" '. + [
  {address: "t898", name: "between", cwd: $c, agent: "claude-code", status: "idle", turn: 1, parent: "t896"},
  {address: "t897", name: "helper", cwd: $c, agent: "claude-code", status: "working", turn: 1, parent: "t898"}]' <<<"$terminals")

# Someone's unsent words: in a worker's input, in that of an agent it started,
# typed as /exit goes in, and maybe under a menu. Nothing of theirs is sent or
# stopped, the first one's server included.
for each in typing:t922 typing-child:t924 joining:t926 menu:t927; do
  name=${each%:*}
  worktree "$name"; worker "${each#*:}" "$name" "$tmp/wt/$name" claude-code done
  close "$name" "Done. Pushed."
done
server t923 t922 "$tmp/wt/typing"
terminals=$(jq -c --arg c "$tmp/main" '. + [{address: "t925", name: "asked-by-it", cwd: $c, agent: "claude-code", status: "idle", turn: 1, parent: "t924"}]' <<<"$terminals")
printf 'also fix the nav' >"$stub/box-t922"
printf 'and the footer' >"$stub/box-t925"
printf 'wait, ' >"$stub/joins-t926"
touch "$stub/menu-t927"
kept="$kept t922 t923 t924 t925 t927"

# The same question, settled: the next session in its worktree has closed since.
worktree moot;      worker t77 moot      "$tmp/wt/moot"      claude-code done
old_close moot "Should I also drop the old page?"
worker t78 moot-next "$tmp/wt/moot" claude-code done
close moot-next "Dropped the old page, and pushed."
# And settled on the board: the last --apply saw Needs you name it, at this
# turn for answered and at an earlier one for asked-anew.
worktree answered;  worker t79 answered  "$tmp/wt/answered"  claude-code done
close answered "Should I also drop the old page?"
worktree asked-anew; worker t80 asked-anew "$tmp/wt/asked-anew" claude-code done
close asked-anew "Should I also drop the old page?"
printf 't79\t3\t1\t1\tNeeds you on the board still names it\nt80\t2\t1\t1\tNeeds you on the board still names it\n' >"$state/kept"

# Its question isn't settled while its board line waits on me, or when the next
# session's close is only a stop notice or one hq hasn't read.
worktree moot-me;   worker t84 moot-me   "$tmp/wt/moot-me"   claude-code done
old_close moot-me "Should I also drop the old page?"
worker t85 moot-me-b "$tmp/wt/moot-me" claude-code done
close moot-me-b "Done."
handoff t86 moot-stop "Should I also drop the old page?"
close moot-stop-next "Turn stopped on rate_limit, with no close: API Error: Rate limit reached"
handoff t87 moot-note "Should I also drop the old page?"
unread_close moot-note-next "Still building."

# Both sessions in this worktree are done, so its loose work is nobody's.
worktree ownerless; worker t81 ownerless "$tmp/wt/ownerless" claude-code done
close ownerless "Handed off."
worker t82 ownerless-b "$tmp/wt/ownerless" claude-code done
close ownerless-b "Done."
touch "$tmp/wt/ownerless/half-done.txt"

# A session hq picked up, so not its child, done beside a live one.
handoff t83 picked "Handed off."
terminals=$(jq -c 'map(if .address == "t83" then .parent = "t2" else . end)' <<<"$terminals")

# turn_ended <address> <seconds since the epoch>: when hc saw its last status
# change, which hc get gives as status_ms.
turn_ended() {
  terminals=$(jq -c --arg a "$1" --argjson ms "$(($2 * 1000))" 'map(if .address == $a then .status_ms = $ms else . end)' <<<"$terminals")
}
# A turn that ended on a usage limit runs no Stop hook, so the close in
# seen/ is from an earlier turn, long before hc's last status change.
worktree limit;     worker t90 limit     "$tmp/wt/limit"     claude-code done
old_close limit "Done, and pushed."
turn_ended t90 "$(date +%s)"
# OpenCode reads idle after a turn that failed, with the close of the one before.
worktree oc-failed; worker t917 oc-failed "$tmp/wt/oc-failed" opencode idle
old_close oc-failed "Done, and pushed."
turn_ended t917 "$(date +%s)"
kept="$kept t917"
# Or with a notice of its own, which hq has read, as fresh as the close was.
worktree oc-stopped; worker t928 oc-stopped "$tmp/wt/oc-stopped" opencode idle
close oc-stopped "Turn stopped on rate_limit, with no close: Slow down"
turn_ended t928 "$(date +%s)"
kept="$kept t928"
# One whose close was saved as its turn ended still ends.
worktree turn-ok;   worker t91 turn-ok   "$tmp/wt/turn-ok"   claude-code done
close turn-ok "Done, and pushed."
turn_ended t91 "$(date +%s)"
# save-close.sh saves a notice for such a stop, which hq reads and moves into
# seen/ like any close, so it is as new as the turn and only its text tells.
worktree stopped;   worker t92 stopped   "$tmp/wt/stopped"   claude-code done
close stopped "Turn stopped on rate_limit, with no close: API Error: Rate limit reached"
turn_ended t92 "$(date +%s)"
# So is a note from one that ended its turn to wait on its own background work,
# even once that work is over.
worktree bg-note;   worker t941 bg-note  "$tmp/wt/bg-note"   claude-code done
close bg-note "Turn waits on background work, with no close. It said:

The review still runs."
turn_ended t941 "$(date +%s)"

# Two workers in the shared main checkout, which also holds someone else's
# uncommitted file.
touch "$tmp/main/someone-elses.txt"
git -C "$tmp/main" commit -q --allow-empty -m "pushed fix"
git -C "$tmp/main" push -q origin HEAD:main 2>/dev/null
pushed=$(git -C "$tmp/main" rev-parse --short HEAD)
git -C "$tmp/main" commit -q --allow-empty -m "local fix"
unpushed=$(git -C "$tmp/main" rev-parse --short HEAD)
worker t24 shared-ok  "$tmp/main" claude-code done
close shared-ok "Committed $pushed and pushed it to main."
worker t25 shared-bad "$tmp/main" claude-code done
close shared-bad "Committed $unpushed on main."
worker t53 pause-shared "$tmp/main" claude-code done
old_close pause-shared "Committed $pushed. $(open_pr pause-shared 53)"
# A shared-checkout worker whose close leaves up a server it started outside
# hc, under its agent (pid 1064).
worker t64 shared-try "$tmp/main" claude-code done
close shared-try "Committed $pushed. The dev server is up at localhost:3006 for you to try."

# The clean worker's dev server, and a server hq left in its worktree.
server t30 t10 "$tmp/wt/clean"
server t31 t1 "$tmp/wt/clean/web"
# A server in the shared checkout, which --apply must leave alone.
server t32 t1 "$tmp/main"

jq -n --argjson t "$terminals" '{terminals: $t}' >"$stub/ls.json"

# Processes started outside hc: the clean worker's dev server, run from a
# shell under its agent (pid 1010); a server in the shared main checkout;
# one in the junk worker's worktree, which moves before --apply can end it;
# the server the outside worker's close leaves up for Tommy; the test run the
# resumer worker's new turn starts, which must stay up; and the drove
# worker's MCP server, which is no server left up for him.
TMPDIR="$tmp/temp/"
mkdir -p "$TMPDIR"
export TMPDIR
cat >"$stub/table" <<EOF
1|0|30-00:00:00|/sbin/launchd|/|/sbin/launchd
1010|1|03:00:00|/usr/local/bin/claude|$tmp/wt/clean|claude --name clean
1892|1|03:00:00|/usr/local/bin/claude|$tmp/wt/resumer|claude --name resumer
2892|1892|00:00:01|/usr/local/bin/node|$tmp/wt/resumer|node --test
2000|1010|02:00:00|/bin/bash|$tmp/wt/clean|/bin/bash -c node server.js
2001|2000|02:00:00|/usr/local/bin/node|$tmp/wt/clean|node server.js
2002|1|1-00:00:00|/usr/local/bin/node|$tmp/main|node server.js --port 3000
2003|1|1-00:00:00|/usr/local/bin/node|$tmp/wt/junk|node server.js --port 3004
1062|1|03:00:00|/usr/local/bin/claude|$tmp/wt/outside|claude --name outside
2010|1062|02:00:00|/usr/local/bin/node|$tmp/wt/outside|node server.js --port 3005
1929|1|03:00:00|/usr/local/bin/claude|$tmp/wt/upload-own|claude --name upload-own
2929|1929|00:30:00|/usr/bin/curl|$tmp/videos|curl -T talk.mp4 https://example.com/up
1038|1|03:00:00|/usr/local/bin/claude|$tmp/wt/drove|claude --name drove
2020|1038|03:00:00|/usr/local/bin/node|$tmp/wt/drove|node /usr/local/lib/node_modules/@playwright/mcp/cli.js
1033|1|03:00:00|/usr/local/bin/claude|$tmp/wt/handed|claude --name handed
2030|1033|03:00:00|/usr/local/bin/node|$tmp/wt/handed|node /usr/local/lib/node_modules/@playwright/mcp/cli.js
1330|1|03:00:00|/usr/local/bin/claude|$tmp/wt/handed|claude --name handed-next
2031|1330|02:00:00|/usr/local/bin/node|$tmp/wt/handed|node server.js --port 3010
2032|1|02:00:00|/usr/local/bin/node|$tmp/wt/handed|node server.js --port 3011
1071|1|03:00:00|/usr/local/bin/claude|$tmp/wt/hand-proc|claude --name hand-proc
2071|1071|02:00:00|/usr/local/bin/node|$tmp/wt/hand-proc|node server.js --port 3012
2072|1|02:00:00|/usr/local/bin/node|$tmp/wt/hand-old|node server.js --port 3013
EOF
# In the shared main checkout: the shared-ok worker (t24, pid 1024) left a
# test run behind a lock wrapper; a session of Tommy's there (pid 1099) runs
# its own behind the same lock and a dev server, which must stay up; and the
# shared-try worker left a server for Tommy. Written with printf, since a
# heredoc that ended early would run these rows.
printf '%s\n' \
  "1024|1|03:00:00|/usr/local/bin/claude|$tmp/main|claude --name shared-ok" \
  "2024|1024|02:00:00|/bin/zsh|$tmp/main|/bin/zsh -c lockf -t 60 /tmp/main-vitest.lock sh -c 'pnpm vitest run'" \
  "2025|2024|02:00:00|/usr/bin/lockf|$tmp/main|lockf -t 60 /tmp/main-vitest.lock sh -c 'pnpm vitest run'" \
  "2026|2025|02:00:00|/bin/sh|$tmp/main|sh -c pnpm vitest run" \
  "2027|2026|02:00:00|/usr/local/bin/node|$tmp/main|node node_modules/.bin/vitest run" \
  "1099|1|03:00:00|/usr/local/bin/claude|$tmp/main|claude --name sibling" \
  "2097|1099|02:00:00|/usr/bin/lockf|$tmp/main|lockf -t 60 /tmp/main-vitest.lock sh -c 'pnpm vitest run'" \
  "2098|2097|02:00:00|/usr/local/bin/node|$tmp/main|node node_modules/.bin/vitest run" \
  "2099|1099|02:00:00|/usr/local/bin/node|$tmp/main|node node_modules/.bin/vite --port 5181" \
  "1064|1|03:00:00|/usr/local/bin/claude|$tmp/main|claude --name shared-try" \
  "2064|1064|02:00:00|/usr/local/bin/node|$tmp/main|node server.js --port 3006" >>"$stub/table"
cat >"$state/board.md" <<'EOF'
# HQ board

## Needs you

- **4.** waiting: plan approval.
- **6.** pause-named: merge its PR?
- **7.** Is ABC-49 still wanted?
- **8.** Close #50 or keep it?

## Workers

- waiting (t19): app, plan. Waiting on me.
- queued (t39): app, sweep, follow-up queued for its next run.
- dotfiles-edits (t61): dotfiles, one-line instruction edits, standing. Waiting on worker.
- oc-done (t12): app, research on the long-standing scroll bug. Waiting on worker.
- queued-jobs (t40): app, job list. Waiting on worker.
- other-job (t60): app, picks up where mentioned left off, follow-up queued.
- mentioned (t54): app, research. Waiting on worker.
- paused (t41): app, export fix (ABC-41) · Alex
- pause-fresh (t42): app, export fix · Alex
- pause-worker (t43): app, export fix · worker
- pause-nobody (t44): app, export fix · nobody
- pause-hq (t45): app, export fix · HQ
- pause-unread (t46): app, export fix · Alex
- pause-asks (t47): app, export fix · Alex
- pause-named (t48): app, export fix · Alex
- pause-ticket (t49): app, export fix (ABC-49) · Alex
- pause-pr (t50): app, export fix · CI
- pause-dirty (t51): app, export fix · Alex
- pause-local (t52): app, export fix · Alex
- pause-shared (t53): app, export fix · Alex
- moot-me (t84): app, export fix · me
- hand-me (t74): app, export fix. Plan approval · me
EOF

# The first look at what runs fails, which must not pass for nothing running.
touch "$stub/table-fails"
out=$(bash "$script")
[ ! -f "$stub/table-fails" ] || { echo "FAIL  the first look at what runs was never made"; failed=1; }

# expect <hint> <name> <what the case shows>
expect() {
  if ! printf '%s\n' "$out" | grep -qE "^$1 +$2 \("; then
    echo "FAIL  $3: wanted $1 for $2, got: $(printf '%s\n' "$out" | grep -E " $2 \(" || echo nothing)"
    failed=1
  fi
}

expect end   clean      "a pushed worker whose PR merged can end"
expect keep  ghe        "an open PR on a GitHub Enterprise host keeps it"
expect end   reviewed   "an open PR it only reviewed doesn't"
expect keep  own-pr     "one on its own branch does"
expect keep  from-main  "and one a shared-checkout worker made from a worktree its close names"
expect keep  moved-on   "and one on a branch its worktree was on before"
expect keep  renamed    "and one its branch was pushed to under another name"
expect keep  undo-69    "and one whose only commit made there was a revert"
expect check elsewhere  "one of mine with nothing to say whose it is waits for HQ to look"
expect check at-work    "and one my account on another host opened"
expect end   review-68  "but not one its branch was only made from"
expect check unplaced   "one a shared-checkout worker links on a branch of this repo may be its own"
expect end   only-read  "one there on someone else's branch isn't"
expect end   oc-done    "an idle OpenCode worker with a close counts as finished, even when its line says long-standing"
expect keep  choice     "options with one marked recommended ask, with no number or Next header"
expect keep  my-pick    "so do options with one marked as my pick"
expect keep  noted      "so does a question above a note that came after the close"
expect end   vetoable   "a list of picks to veto asks nothing"
expect keep  dotfiles-edits "the standing edit worker stays after finishing a one-liner"
expect check oc-quiet   "an idle OpenCode worker with no close isn't finished"
expect check fresh      "a Claude worker that never finished a turn isn't judged"
expect keep  asked      "a close with a Next block asks"
expect keep  trailing   "a question in the close's last paragraph asks"
expect end   reporter   "naming another worker as blocked isn't a question"
expect keep  waiting    "Needs you naming the worker keeps it"
expect end   junk       "an untracked .DS_Store isn't unpushed work"
expect check loose      "an untracked file is"
expect check local      "a commit no remote has is unpushed"
expect end   joined     "unless the session landing it has taken it"
expect check joined-dirty "but not with a file changed since"
expect check joined-later "nor with a commit it didn't take"
expect check joined-lost "nor once the branch that took it is gone"
expect check noclose    "no close file means it can't be judged"
expect keep  unread     "an unread close keeps it until hq reads it"
expect keep  bold       "a bold Next header asks"
expect keep  server     "a close that leaves a server up for Tommy keeps it"
expect check ci         "background work still running means it isn't finished"
expect end   include    "should include isn't a question"
expect end   handed     "a finished session ends beside the live one it handed off to, whose loose work isn't its own"
expect end   hand-path  "and when its close names the worktree they share"
expect check hand-term  "unless a terminal it started still runs"
expect check hand-proc  "or a server under its agent does"
expect check hand-old   "or a server from before its close does, whoever started it"
expect keep  hand-asks  "or its close asks something"
expect check hand-me    "or its board line waits on me"
expect check hand-else  "or its close names a worktree that can't be read"
expect check hand-win   "a Windows successor counts whichever slashes and drive case hc gives each folder"
expect end   moot       "a question is settled once the next session in its worktree has closed"
expect end   answered   "or once Needs you stops naming it"
expect keep  asked-anew "but not by a Needs you line from an earlier turn"
expect keep  moot-me    "nor while its board line waits on me"
expect keep  moot-stop  "nor by a stop notice"
expect keep  moot-note  "nor by a close hq hasn't read"
expect check ownerless  "uncommitted work no live session owns is checked"
expect end   drove      "a local URL with no server left running asks nothing, its MCP server included"
expect keep  outside    "a close that leaves up a server started outside hc keeps it"
expect keep  upload     "a close that says something is still running keeps it"
expect keep  upload-own "whatever program it is, and wherever"
expect keep  lan        "so does one that gives an address on the network"
expect keep  told       "so does the full close before a note, naming the terminal"
expect end   ci-words   "one that says only CI still runs doesn't"
expect end   cmd-words  "nor does a command or a hyphenated word that holds one of the words"
expect end   review-words "nor one that says a review still runs"
expect keep  dev-words  "one that says a dev server was left running does"
expect keep  tick-words "so does one that names what runs in backticks"
expect keep  shared-try "a shared-checkout close that leaves up a server its agent started keeps it"
expect keep  queued     "an OpenCode worker with a queued message stays"
expect end   queued-jobs "a worker whose name holds queued still ends"
expect check oc-failed  "an OpenCode worker whose last turn failed isn't judged by an older close"
expect check oc-stopped "nor by the notice it left"
expect check limit      "a close older than its last turn, like one a usage limit stopped, isn't judged"
expect end   turn-ok    "a close saved as its last turn ended is"
expect check stopped    "a read notice that its turn stopped on an error isn't judged as a close"
expect check bg-note    "nor is a read note that it waits on background work"
expect end   pair-a     "a finished handoff doesn't block its finished successor"
expect end   pair-b     "nor the other way round"
expect end   shared-ok  "a shared checkout is judged by the commits its close names"
expect check shared-bad "a commit the close names that no remote has is unpushed"
expect end   mentioned  "another worker's board line that mentions it isn't its own"
expect pause paused     "done with its PR open, waiting on someone else, can pause"
expect pause pause-fresh  "a close saved a moment ago pauses too, once it is read"
expect keep  pause-worker "waiting on the worker keeps it"
expect keep  pause-nobody "waiting on nobody keeps it"
expect keep  pause-hq     "waiting on HQ keeps it"
expect keep  pause-unread "an unread close keeps it"
expect keep  pause-asks   "a close that asks keeps it"
expect keep  pause-named  "Needs you naming it keeps it"
expect keep  pause-ticket "Needs you naming its line's ticket keeps it"
expect keep  pause-pr     "Needs you naming its PR keeps it"
expect keep  pause-dirty  "uncommitted work in its worktree keeps it"
expect keep  pause-local  "an unpushed commit keeps it"
expect keep  pause-shared "uncommitted work in a shared checkout keeps it"

if printf '%s\n' "$out" | grep -q '^      ended'; then
  echo "FAIL  without --apply nothing is ended"
  failed=1
fi
[ -s "$stub/log" ] && { echo "FAIL  without --apply hc kill or rm ran"; failed=1; }
[ -s "$stub/killed" ] && { echo "FAIL  without --apply no process is stopped"; failed=1; }
[ "$(wc -l <"$state/kept" | tr -d ' ')" = 2 ] || { echo "FAIL  without --apply the kept file isn't rewritten"; failed=1; }
printf '%s\n' "$out" | grep -q "(t83)" && { echo "FAIL  a session hq picked up isn't listed"; failed=1; }
printf '%s\n' "$out" | grep -q '^orphan ' && { echo "FAIL  a process whose worktree has a live terminal isn't listed as an orphan"; failed=1; }

# A board with no Needs you section settles nothing. Only that worker is listed,
# since a listing of them all takes minutes on Windows.
mv "$state/board.md" "$state/board.away"
cp "$stub/ls.json" "$stub/ls.all"
jq '.terminals |= map(select(.name == "answered"))' "$stub/ls.all" >"$stub/ls.json"
bash "$script" | grep -qE "^keep +answered \(" || { echo "FAIL  with no board, a question Needs you once named stays open"; failed=1; }
mv "$state/board.away" "$state/board.md"
mv "$stub/ls.all" "$stub/ls.json"

# The clean, oc-done, turn-ok and paused workers' plans sit in tickets' folders, one with
# another worker's report in it and one with a file in its place. The reporter
# worker's label writes the home folder as ~, and its ticket has a doc. The moot
# worker's leaves ~/docs, and its branch is no ticket.
jq --arg plan "$tmp/home/docs/ABC-9/plan.md" '(.terminals[] | select(.address == "t12")).labels = {"tc.plan": $plan}
  | (.terminals[] | select(.address == "t18")).labels = {"tc.plan": "~/docs/ABC-10/plan.md"}
  | (.terminals[] | select(.address == "t10")).labels = {"tc.plan": "~/docs/ABC-8/plan.md"}
  | (.terminals[] | select(.address == "t91")).labels = {"tc.plan": "~/docs/ABC-7/plan.md"}
  | (.terminals[] | select(.address == "t41")).labels = {"tc.plan": "~/docs/ABC-41/plan.md"}
  | (.terminals[] | select(.address == "t77")).labels = {"tc.plan": "~/docs/../other/plan.md"}' "$stub/ls.json" >"$stub/ls.new" &&
  mv "$stub/ls.new" "$stub/ls.json"
mkdir -p "$HOME/docs/ABC-9" "$HOME/docs/ABC-10" && echo "in the way" >"$HOME/docs/ABC-7"
echo "# Report: other" >"$HOME/docs/ABC-9/report-other.md"
echo "# The plan" >"$HOME/docs/ABC-10/plan.md"
echo "mine" >"$HOME/report-moot.md"

# The clean worker's last message is a note after its full close, and the
# oc-done worker's is a full close itself.
mkdir -p "$state/closes/reports"
printf 'The page loads.\n\nChecks: all ran.\n' >"$state/closes/reports/clean-t10.md"
printf 'An old one.\n\nChecks: none.\n' >"$state/closes/reports/clean-t9.md"

# --apply, with the junk worker given new work between the listing and its end,
# and the turn-ok worker never quitting on /exit.
echo t20 >"$stub/moved"
echo t91 >"$stub/stuck"
mkdir -p "$HOME/.claude/sessions" && echo '{"bridgeSessionId": "session_1"}' | tee "$HOME/.claude/sessions/1010.json" >"$HOME/.claude/sessions/1091.json"
rm -f "$stub/ls-calls"
out=$(bash "$script" --apply)
log=$(cat "$stub/log")

killed=$(sort -n "$stub/killed" 2>/dev/null | tr '\n' ' ')
[ "$killed" = "2001 2020 2027 " ] ||
  { echo "FAIL  --apply stops only the ended workers' own leftovers, a shared-checkout worker's included, wanted 2001 2020 2027, got: $killed"; failed=1; }
printf '%s\n' "$out" | grep -A1 '^      ended shared-ok (t24)' | grep -q "^        stopped test run 2027 " ||
  { echo "FAIL  --apply says what it stopped under a shared-checkout worker"; failed=1; }
printf '%s\n' "$out" | grep -A1 '^      ended clean (t10)' | grep -q "^        stopped node 2001 in $tmp/wt/clean: node server.js$" ||
  { echo "FAIL  --apply says what it stopped under the worker it ended"; failed=1; }
# hc get marks a worker's news seen, so it never reaches one whose close is
# unread or missing.
for t in t23 t26 t46; do
  grep -qx "$t" "$stub/gets" && { echo "FAIL  hc get leaves $t's news for hq's wait"; failed=1; }
done

for t in $gone t10 t30 t31 t12 t18 t24 t33 t36 t37 t38 t40 t41 t42 t54 t63 t65 t77 t78 t79 t88 t91; do
  printf '%s\n' "$log" | grep -qx "rm $t" || { echo "FAIL  --apply removes $t"; failed=1; }
done
for t in $kept t903 t904 t905 t906 t892 t894 t895 t8940 t896 t897 t898 t11 t62 t13 t14 t15 t16 t17 t19 t20 t21 t22 t23 t25 t26 t27 t28 t29 t32 t35 t39 \
  t43 t44 t45 t46 t47 t48 t49 t50 t51 t52 t53 t66 t67 t70 t71 t72 t73 t74 t75 t76 t80 t81 t82 t83 t84 t86 t87 t89 t90 t330 t880 t890 t891; do
  printf '%s\n' "$log" | grep -q " $t\$" && { echo "FAIL  --apply leaves $t alone"; failed=1; }
done
# A Claude Code worker gets /exit and is killed only when it doesn't quit, so
# it archives its Remote Control session; OpenCode and servers are killed.
printf '%s\n' "$log" | grep -qx "keys t10 enter" || { echo "FAIL  --apply types /exit into a Claude Code worker"; failed=1; }
printf '%s\n' "$log" | grep -qx "kill t10" && { echo "FAIL  --apply doesn't kill a worker that quit on /exit"; failed=1; }
printf '%s\n' "$log" | grep -qx "kill t91" || { echo "FAIL  --apply kills a worker that didn't quit on /exit"; failed=1; }
printf '%s\n' "$out" | grep -A2 '^      ended turn-ok (t91)' | grep -q "didn't quit on /exit, so it was killed" ||
  { echo "FAIL  --apply says when a Claude Code worker had to be killed"; failed=1; }
printf '%s\n' "$out" | grep -A2 '^      ended clean (t10)' | grep -q "didn't quit" &&
  { echo "FAIL  --apply says nothing extra for a worker that quit"; failed=1; }
# A killed one stays on the claude.ai list, so a helper takes it off.
[ "$(printf '%s\n' "$log" | grep -c -- '^run .*quit.sh --unlist ')" = 1 ] && printf '%s\n' "$log" | grep -q -- 'quit.sh --unlist aa-91$' ||
  { echo "FAIL  --apply takes a killed Claude Code worker, and no other, off the claude.ai list"; failed=1; }
for t in t12 t30; do
  printf '%s\n' "$log" | grep -q "^keys $t " && { echo "FAIL  --apply types nothing into $t, which isn't Claude Code"; failed=1; }
  printf '%s\n' "$log" | grep -qx "kill $t" || { echo "FAIL  --apply kills $t"; failed=1; }
done
# Unsent words are never sent and never lost.
[ "$(cat "$stub/box-t922" "$stub/box-t925" "$stub/box-t926")" = "also fix the navand the footerwait, " ] && [ ! -e "$stub/sent-t926" ] &&
  ! printf '%s\n' "$log" | grep -qE "^(kill|rm) t926$" ||
  { echo "FAIL  words typed before /exit, or as it goes in, are neither sent nor lost"; failed=1; }
[ "$(cat "$stub/sent-t10")" = /exit ] || { echo "FAIL  /exit goes out alone, got: $(cat "$stub/sent-t10")"; failed=1; }
for case in "typing|: words wait unsent in the input of t922" "typing-child|: words wait unsent in the input of t925" "joining|not ended: joining has words unsent" "menu|or it can't be read"; do
  printf '%s\n' "$out" | grep -A1 "^[a-z]* *${case%%|*} (" | grep -q "${case#*|}" || { echo "FAIL  --apply says unsent words kept ${case%%|*} open"; failed=1; }
done
grep -q "^t922$(printf '\t')3$(printf '\t')0$(printf '\t')0$(printf '\t')words wait unsent" "$state/kept" || { echo "FAIL  and notes it for wait-guard.sh"; failed=1; }
# By hand, words still keep a session, and a menu doesn't.
quit() { bash "$(dirname "$script")/quit.sh" "$@"; }
[ "$(quit t922 1)" = typed ] && [ "$(quit t927 1)" = killed ] && ! grep -q "^\(kill\|keys\) t922" "$stub/log" ||
  { echo "FAIL  quit.sh by hand leaves unsent words, and ends one with a menu open"; failed=1; }
# A session found gone at a later look did quit.
[ "$(bash "$(dirname "$script")/quit.sh" --unless-moved 3 t10 1)" = exited ] ||
  { echo "FAIL  quit.sh reports a session that quit between two looks as exited"; failed=1; }
# What it ends is noted first, so HQ's wait doesn't wake for the exit.
for t in t10 t30 t91; do
  grep -q "^$t [0-9]*$" "$state/ended" 2>/dev/null || { echo "FAIL  --apply notes $t as ended on purpose for hq's wait"; failed=1; }
done
grep -q '^t90 ' "$state/ended" 2>/dev/null && { echo "FAIL  a worker --apply left alone isn't noted as ended"; failed=1; }
grep -q '^t892 ' "$state/ended" 2>/dev/null && { echo "FAIL  a worker that took a new turn isn't noted as ended, so its exit later reaches hq"; failed=1; }
for case in "resumer|took a new turn" "late|another agent started" "late-new|another agent started" "starter|opening, which it started, is at work" "parent|helper, which it started, is at work"; do
  printf '%s\n' "$out" | grep -A1 "^[a-z]* *${case%%|*} (" | grep -q "not ended: .*${case#*|}" ||
    { echo "FAIL  --apply says why it left ${case%%|*} open"; failed=1; }
done
# Why each worker stays, for wait-guard.sh: nothing for one that ended. The
# list before it stands until the new one is whole.
tab=$(printf '\t')
grep -q "^t80${tab}2$tab" "$stub/kept-meanwhile" && [ -z "$(find "$state" -name 'kept.*')" ] ||
  { echo "FAIL  the list of kept workers is there all the while --apply runs"; failed=1; }
grep -q "^t73${tab}3${tab}0${tab}0${tab}its close asks you something$" "$state/kept" || { echo "FAIL  --apply writes why it kept a worker"; failed=1; }
grep -q "^t19${tab}3${tab}1${tab}until${tab}" "$state/kept" || { echo "FAIL  --apply writes that Needs you named a worker, as a quiet reason"; failed=1; }
grep -q "^t10$tab" "$state/kept" && { echo "FAIL  --apply writes nothing for a worker it ended"; failed=1; }
printf '%s\n' "$out" | grep -q "not ended: junk" || { echo "FAIL  --apply says why it skipped a worker that moved"; failed=1; }
printf '%s\n' "$out" | grep -qE "^      paused paused \(t41\).*wait on Alex ends.*closes-archive/paused-.*\.md$" ||
  { echo "FAIL  --apply says where a paused worker's close went, to restart it from"; failed=1; }
ls "$state/closes-archive" 2>/dev/null | grep -q '^clean-.*\.md$' || { echo "FAIL  --apply archives the close"; failed=1; }
[ -f "$state/closes/seen/clean.md" ] && { echo "FAIL  --apply moves the close out of closes/seen/"; failed=1; }
# A finished worker's report is filed only in a ticket's folder with no doc in
# it, here by the folder its plan label names. A paused one isn't finished.
docs="$tmp/home/docs"
grep -qx "# Report: clean" "$docs/ABC-8/report-clean.md" 2>/dev/null && grep -q "^Done. Pushed and merged" "$docs/ABC-8/report-clean.md" ||
  { echo "FAIL  --apply files the report in its ticket's folder"; failed=1; }
[ "$(sed -n '3p;/^## After that/,$p' "$docs/ABC-8/report-clean.md" | head -4 | tr '\n' '|' | cut -c1-41)" = "The page loads.|## After that||Done. Push" ] &&
  [ ! -e "$state/closes/reports/clean-t10.md" ] && [ -e "$state/closes/reports/clean-t9.md" ] ||
  { echo "FAIL  --apply leads a report with the last full close, and puts a later note under it"; failed=1; }
[ -f "$docs/ABC-9/report-oc-done.md" ] && [ ! -e "$docs/oc-done" ] ||
  { echo "FAIL  --apply files the report in the folder its plan label names"; failed=1; }
[ ! -e "$docs/ABC-10/report-reporter.md" ] && [ ! -e "$docs/reporter" ] ||
  { echo "FAIL  --apply files no report beside a doc, found by a plan label that starts with ~"; failed=1; }
echo "mine" | cmp -s - "$HOME/report-moot.md" && [ ! -e "$docs/moot" ] ||
  { echo "FAIL  --apply files no report for a task with no ticket, or outside ~/docs"; failed=1; }
[ -e "$docs/ABC-41" ] && { echo "FAIL  --apply files no report for a paused worker"; failed=1; }
printf '%s\n' "$out" | grep -A4 '^      ended turn-ok (t91)' | grep -q "report couldn't be saved" && ls "$state/closes-archive" | grep -q '^turn-ok-' ||
  { echo "FAIL  --apply keeps the close and says so when the report can't be filed"; failed=1; }
[ -f "$state/closes/seen/junk.md" ] || { echo "FAIL  a skipped worker keeps its close"; failed=1; }

# The words that say something still runs, on the function alone, since each
# would take a worker of its own above.
eval "$(sed -n '/^close_leaves_running() {/,/^}/p' "$script")"
here=$(dirname "$script")
says_running() {
  printf '%s\n' "$1" >"$tmp/said.md"
  (closes="$tmp/none" name=x address=t0 server_list=""; close_leaves_running "$tmp/said.md")
}
while IFS= read -r said; do
  says_running "$said" || { echo "FAIL  this says something still runs: $said"; failed=1; }
done <<'EOF'
I left the dev server running so you can try it.
The dev server is now running in its own terminal.
Leaving the upload running overnight.
The upload keeps going in the background.
The tests pass and the dev server is still running.
CI is green, and the preview is still up.
The server is still running, so there is no need to start it.
The upload is still running and shouldn't be stopped.
Try it at http://myhost:5173 first.
It serves on ports 3000 and 3001.
No need to restart it: the dev server is still running.
The upload isn't done yet: it is still running in the background.
I didn't stop the dev server because it is still running for you.
Nothing to do on your side - the upload is still running.
Not finished (the upload is still running).
The server I started for the tests is still running.
The test server is still running.
The dev server still runs in its own terminal.
The export is still uploading.
The upload continues in the background.
The preview server stays open so you can try it.
The recording is still in progress.
I left the dev server up so you can try it.
I kept the preview server up.
I left the preview open in its own terminal.
It's running in its own terminal so you can try it.
The dev server’s running in its own terminal.
They're running in their own terminals.
The dev server runs in its own terminal.
The server remains running.
The background job is still uploading the backup, about an hour left.
A background task is still running the dev server for you.
The background job is still running, uploading the backup.
A background task is still running: the dev server for you.
A review is still running with the dev server I left up for it.
The code review is running on the preview server I kept up.
The tests are still running against the dev server I left up.
The preview server and a second review are still running.
The upload and the review are still running.
The upload and the tests are still running.
The upload, the review and the tests are still running.
The upload, the review, and the tests are still running.
The seed script and the review are still running.
The database seed and the tests are still running.
The shared upload and the review are still running.
The server I started and the tests are still running.
The dev server keeps running--try it.
The review `app` is still running.
- **The upload** and the review are still running.
Two uploads and the review are still running.
CI and the tests are still running, and the upload and the review are still running.
The upload of the edited photos and the review are still running.
The upload that I pushed and the tests are still running.
My newly shared upload and the review are still running.
The review is still running and so is the upload.
The review is still running. So is the upload.
The review is still running, and the upload is too.
CI is still running, as well as the upload.
The review, along with the upload, is still running.
The review is running and the upload has an hour left.
The upload isn't finished and the review is still running.
I started an upload and the review is still running.
The backup is uploading and CI is still running.
The PR preview is still open.
The PR is open for review with the emulator still open.
The PR is open and the preview server is running.
The review is still running, and the upload will finish overnight.
The review is still running, and I'm uploading the video.
The review is still running, and I kept the dev server for you.
The review is still running, and you can try it on the dev server.
The review is still running, and the server was restarted.
The review is still running, and the dev server works on your phone.
The review is still running while the upload waits its turn.
I left the dev server and the tunnel running.
Nothing is running except the dev server.
Nothing else is running, just the upload.
I left the server on.
I have a dev server running for you.
Dev server: running.
The upload is at 40%.
The upload isn't done yet.
The encode runs overnight.
| Dev server | up |
Nothing else is running, and the upload goes on overnight.
The upload that isn't done is still running.
EOF
while IFS= read -r said; do
  says_running "$said" && { echo "FAIL  this says nothing of mine runs: $said"; failed=1; }
done <<'EOF'
CI is still running on main.
The Windows tests are still running.
CI run 123 on main is still running.
CI still runs on the last push.
The tests are still running in CI.
CI is still running on the PR.
CI is still running on GitHub.
The final review is still running in the background.
A fresh review of the diff still runs.
The review of `main` is still running.
The final review and the tests are still running.
CI and a second review are still running.
The fix is pushed and the tests are still running.
The fix is pushed, and the review and the tests are still running.
The plan and the docs are updated.
The PR title and body are updated.
The screenshots and the video are uploaded.
The branch and the PR are up to date.
The PR and its ticket are open.
Everything works and the tests are still running.
Tests pass and the review and CI are still running.
Pushed, and no server is left running.
Nothing is running now.
The server isn't running any more.
The dev server is no longer running.
The docs are up to date.
The draft PR is open.
PR 41 is still open on GitHub.
Picks a to c are open to a veto.
Question 7 is still open.
It is live at https://example.com/demo.
Both commits landed, and CI is still running.
Live on main, and the Windows tests are still running.
The review is still running, so I'll wait for it.
CI is still running and takes about eight minutes.
CI is still running on it, and I'll fix or revert it if it turns red.
Picks a to c are still open to Tommy's veto tonight.
I have nothing left running.
The full test run is going again on that commit, and the push waits on it.
The balanced bars are live on both, with nothing left running.
EOF
# A line that goes on from the one above.
says_running "The upload
and the review are still running." || { echo "FAIL  a sentence over two lines is read whole"; failed=1; }
# A heading or a label above one isn't.
for said in "Verdict: good, nothing for you" "## Nothing left" "**No blockers**" "**Draft PR #12**" "Checks: local check ran, uat skipped because no screen"; do
  says_running "$said
The server is still up." || { echo "FAIL  this takes in the line under it: $said"; failed=1; }
done
(here="$tmp/none"; says_running "All done.") || { echo "FAIL  a reader that can't run counts as something running"; failed=1; }

if [ "$failed" = 0 ]; then
  echo "All finished-workers tests pass."
else
  printf '\nOutput of the last run:\n%s\n' "$out"
fi
exit "$failed"
