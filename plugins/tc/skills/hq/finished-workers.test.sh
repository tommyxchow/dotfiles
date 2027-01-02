#!/usr/bin/env bash
# Tests for finished-workers.sh: what a look says, and all --apply does to a worker it ends.
# finished-workers.fixture.sh has the rest of its parts and what they share.
. "$(dirname "$0")/finished-workers.fixture.sh" || exit 1

if [ "$1" = review ]; then
  tab=$'\t'
  : >"$stub/log"
  suffix=pending-1798761600000-01234567-89ab-4cde-8123-456789abcdef
  for n in {1..5}; do
    worktree "pending-$n"
    worker "t8$n" "pending-$n" "$tmp/wt/pending-$n" opencode done
    if [ "$n" = 2 ]; then old_close pending-2 "Shall I ship it?"; fi
    if [ "$n" -le 2 ]; then close "pending-$n-$suffix" "Done."; else close "pending-$n" "Done."; fi
    # The later reply came half a second after the question, which a Mac's bash 3.2 can't tell.
    if [ "$n" = 2 ]; then
      touch -d 2027-01-01T07:00:00.2 "$state/closes/seen/pending-2.md" && touch -d 2027-01-01T07:00:00.7 "$state/closes/seen/pending-2-$suffix.md" || failed=1
    fi
    gone="$gone t8$n"
  done
  for n in 3 4 5; do
    case "$n" in 3) cmd='"pnpm","run","dev:web"' ;; 4) cmd='"npx","vite"' ;; 5) cmd='"pnpm","--filter","web","dev"' ;; esac
    add "{\"address\":\"t9$n\",\"parent\":\"t8$n\",\"agent\":\"pnpm\",\"argv\":[$cmd],\"turn\":0,\"cwd\":\"$tmp/wt/pending-$n\"}"
    gone="$gone t9$n"
  done
  worktree waiting
  worker t86 waiting "$tmp/wt/waiting" opencode done
  close waiting "Done."
  add "{\"address\":\"t96\",\"parent\":\"t86\",\"agent\":\"vim\",\"argv\":[\"vim\"],\"turn\":0,\"cwd\":\"$tmp/wt/waiting\"}"
  kept="t86 t96"
  printf 't86\t3\t1\tuntil\tprevious hold\n' >"$state/kept"
  touch "$state/kept.2147483646" "$state/kept.mine" "$state/kept.$$"
  for n in 7 8; do
    worktree "exit-$n"
    worker "t8$n" "exit-$n" "$tmp/wt/exit-$n" claude-code done
    close "exit-$n" "Done."
    printf /exit >"$stub/box-t8$n"
    echo Done. >"$state/.finishing-t8$n-1000-exit-$n.3"
  done
  touch "$stub/away-t88"
  gone="$gone t87"
  kept="$kept t88"
  listing
  apply
  [ "$(cat "$stub/sent-t87" 2>/dev/null)" = /exit ] && [ ! -e "$stub/sent-t88" ] || { echo "FAIL  interrupted /exit"; failed=1; }
  [ ! -f "$state/kept.2147483646" ] && [ -f "$state/kept.mine" ] && [ -f "$state/kept.$$" ] || { echo "FAIL  old sweep files"; failed=1; }
  grep -q "^t86${tab}3${tab}1${tab}0${tab}.*server t96" "$state/kept" || { echo "FAIL  server reason and named hold"; failed=1; }
  finish
fi

if [ "$1" = budget ]; then
  worktree later
  worker t87 later "$tmp/wt/later" opencode done
  close later "Done."
  listing
  : >"$stub/log"
  out=$(bash -c 'SECONDS=40; source "$0" --apply' "$script")
  [ ! -s "$stub/log" ] && grep -q 'next sweep' <<<"$out" && grep -q '^t87' "$state/kept" ||
    { echo "FAIL  the next sweep gets the remaining worker"; failed=1; }
  finish
fi

if [ "$1" = recovery ]; then
  worktree recovered
  worker t400 recovered "$tmp/wt/recovered" opencode done
  close recovered "Done."
  server t401 t400 "$tmp/wt/recovered"
  add "{\"address\":\"t402\",\"parent\":\"t400\",\"agent\":\"node\",\"argv\":[\"node\",\"server.js\"],\"turn\":0,\"cwd\":\"$tmp/wt/recovered\"}"
  touch "$stub/wrapper-t401" "$stub/wrapper-t402"
  listing
  mkdir "$state/kept.lock"
  touch "$state/kept.lock/2147483646-1-01234567-89ab-4cde-8123-456789abcdef"
  apply
  if [ -d "$state/kept.lock" ]; then
    echo "FAIL  a dead sweep still blocks the next run"; failed=1
    mv "$state/kept.lock" "$stub/stale"
    apply
  fi
  gone="t400 t401 t402"
  finish
fi

if [ "$1" = random ]; then
  seed=${2:-27}
  SECONDS=0
  echo "Worker recovery seed $seed"
  : >"$stub/log"
  # Bash seeds differ between releases. Use the same sequence on every platform.
  next() { seed=$(((seed * 16807) % 2147483647)); }
  worktree cut
  worker t60 cut "$tmp/wt/cut" claude-code done
  server t70 t60 "$tmp/wt/cut"
  close cut "Report before interruption."
  listing
  # A child server exits between the two checks of the worker's checkout.
  echo "$tmp/wt/cut/late.txt" >"$stub/on-kill-t70"
  apply
  [ -s "$tmp/wt/cut/late.txt" ] && ! grep -q '^keys t60' "$stub/log" || { echo "FAIL  new work during sweep"; failed=1; }
  grep -q "^t60.*reply or checkout changed" "$state/kept" || { echo "FAIL  checkout hold reason"; failed=1; }
  mv "$tmp/wt/cut/late.txt" "$stub/late"
  terminals="[]"
  worker t60 cut "$tmp/wt/cut" claude-code done
  listing
  touch "$stub/before-enter-t60"
  apply
  [ "$(cat "$stub/box-t60")" = "/exit later" ] && [ ! -f "$stub/sent-t60" ] || { echo "FAIL  words arrived before Enter"; failed=1; }
  grep -q "^t60.*words unsent" "$state/kept" || { echo "FAIL  input hold reason"; failed=1; }
  mv "$stub/box-t60" "$stub/typed"
  # Kill only the test's own sweep, after its receipt and before the final remove.
  bash -c 'trap '\''if [[ $BASH_COMMAND == "remove_finished \"\$address\""* && -f "$STUB/sent-t60" ]]; then kill -KILL "$$"; fi'\'' DEBUG
    set -T; source "$0" --apply' "$script" >"$stub/cut" 2>&1
  [ "$?" = 137 ] || { echo "FAIL  never interrupted the sweep"; failed=1; }
  # Same lifetime and report, but this terminal finished a later turn on its own.
  for saved in "$state"/.finishing-t60-*; do
    cp "$saved" "$state/.finishing-t69-${saved##*/.finishing-t60-}" || exit 1
  done
  add '{"address":"t69","created_ms":1000,"turn":4,"state":"finished","name":"cut"}'
  echo "keys t69 enter" >>"$stub/log"
  listing
  apply
  if grep -qx 'rm t69' "$stub/log"; then echo "FAIL  an old receipt removed a later turn"; failed=1; fi
  grep -qx 'rm t60' "$stub/log" && grep -qx "Report before interruption." "$state/closes-archive"/cut-*.md ||
    { echo "FAIL  lost interrupted worker or report"; failed=1; }
  terminals="[]"
  for n in {1..7}; do
    t=t6$n name=round-$n
    worktree "$name"
    if ((n%2)); then app=claude-code; else app=opencode; fi
    worker "$t" "$name" "$tmp/wt/$name" "$app" done
    close "$name" "Finished $name."
    next
    if ((seed % 2)); then server "t7$n" "$t" "$tmp/wt/$name"; gone="$gone t7$n"; fi
    next
    case $(((seed+n)%4)) in
      0) echo "draft $n" >"$stub/box-$t" ;;
      1) git -C "$tmp/wt/$name" commit -q --allow-empty -m "local $n" || exit 1 ;;
      2) echo "$t" >>"$stub/busy" ;;
      3) echo "late $n" >"$state/closes/$name-pending-1798761600000-01234567-89ab-4cde-8123-456789abcdef.md" ;;
    esac
    kept="$kept $t"
  done
  listing
  apply
  for t in $kept; do
    n=${t#t6} name=round-$n
    if grep -qE "^(keys|kill|rm) $t( |$)" "$stub/log"; then echo "FAIL  touched protected $t"; failed=1; fi
    grep -qx "Finished $name." "$state/closes/seen/$name.md" || exit 1
    if [ -f "$stub/box-$t" ]; then
      grep -qx "draft $n" "$stub/box-$t" || exit 1
      mv "$stub/box-$t" "$stub/saved-$t"
    fi
    git -C "$tmp/wt/$name" update-ref "refs/remotes/origin/$name" HEAD || exit 1
    for pending in "$state/closes/$name"-pending-*.md; do
      [ ! -f "$pending" ] || { grep -qx "late $n" "$pending" && mv "$pending" "$stub/"; } || exit 1
    done
  done
  : >"$stub/busy"
  # Fail one fake operation for each worker, including after a server has ended.
  for t in $kept; do
    next
    echo $((1+seed%5)) >"$stub/interrupt-$t"
  done
  apply
  for t in $kept; do
    name=round-${t#t6}
    grep -qx "Finished $name." "$state/closes/seen/$name.md" || exit 1
    rm -f "$stub/interrupt-$t"
  done
  # A fresh listing no longer contains a removed server.
  jq --rawfile log "$stub/log" '.terminals |= map(select(.address as $t | ($log|split("\n")|index("rm "+$t))==null))' "$stub/ls.json" >"$stub/restart" &&
    mv "$stub/restart" "$stub/ls.json" || exit 1
  apply
  for t in $kept; do
    name=round-${t#t6}
    grep -qx "Finished $name." "$state/closes-archive/$name-"*.md || { echo "FAIL  missing $name"; failed=1; }
  done
  gone="$gone $kept" kept=""
  echo "Seven workers recovered in $SECONDS seconds."
  finish
fi

if [ "$1" = twelve ]; then
  real_clock=1
  for n in {1..12}; do
    worktree "done-$n"
    worker "t5$n" "done-$n" "$tmp/wt/done-$n" claude-code done
    close "done-$n" "Done."
    gone="$gone t5$n"
  done
  listing
  SECONDS=0
  apply
  took=$SECONDS gets=$(wc -l <"$stub/gets")
  echo "First sweep: $took seconds, $gets detail reads."
  if grep -q 'next sweep' <<<"$out"; then
    jq --rawfile log "$stub/log" '.terminals |= map(select(.address as $t | ($log|split("\n")|index("rm "+$t))==null))' "$stub/ls.json" >"$stub/restart" &&
      mv "$stub/restart" "$stub/ls.json" || exit 1
    apply
  fi
  echo "Twelve workers: $SECONDS seconds, $(wc -l <"$stub/gets") detail reads."
  for t in $gone; do
    [ "$(grep -cx "rm $t" "$stub/log")" = 1 ] || { echo "FAIL  expected exactly one removal for $t"; failed=1; }
  done
  [ "$gets" -le 84 ] || { echo "FAIL  more than seven detail reads per worker"; failed=1; }
  finish
fi

worktree clean;     worker t10 clean     "$tmp/wt/clean"     claude-code done
turn_ended t10 241 # Four minutes after the fixture's creation time of 1000ms.
close clean "Done. Pushed and merged as https://github.com/me/app/pull/7."
echo "https://github.com/me/app/pull/7 MERGED 7 clean $(git -C "$tmp/wt/clean" rev-parse HEAD)" >>"$stub/prs"

# A folder whose repo has no remote has no PRs to ask about.
git init -q "$tmp/lone" && git -C "$tmp/lone" commit -q --allow-empty -m init && git -C "$tmp/lone" checkout -q -b side
worker t990 lone "$tmp/lone" claude-code done
close lone "Done."

worktree oc-done;   worker t12 oc-done   "$tmp/wt/oc-done"   opencode idle
close oc-done "Research saved to notes.md."

worktree reporter;  worker t18 reporter  "$tmp/wt/reporter"  claude-code done
close reporter "Report written to report.md.

nav-flicker is still blocked on its review, so I left its branch alone."

worktree junk;      worker t20 junk      "$tmp/wt/junk"      claude-code done
close junk "Done."
touch "$tmp/wt/junk/.DS_Store"

# A close that leaves up a server it started outside hc, from a background
# shell, which --apply would now stop with it.
worktree outside;   worker t62 outside   "$tmp/wt/outside"   claude-code done
close outside "The dev server is up at localhost:3005 for you to try."

worktree paused;        worker t41 paused        "$tmp/wt/paused"        claude-code done
old_close paused "$(open_pr paused 41)"
# The same question, settled: the next session in its worktree has closed since.
worktree moot;      worker t77 moot      "$tmp/wt/moot"      claude-code done
old_close moot "Should I also drop the old page?"
worker t78 moot-next "$tmp/wt/moot" claude-code done
close moot-next "Dropped the old page, and pushed."
# Half a second later, which a Mac's bash 3.2 can't tell.
touch -d 2027-01-01T07:00:00.2 "$state/closes/seen/moot.md" && touch -d 2027-01-01T07:00:00.7 "$state/closes/seen/moot-next.md" || failed=1
# And settled on the board: the last --apply saw Needs you name it, at this
# turn for answered and at an earlier one for asked-anew.
worktree answered;  worker t79 answered  "$tmp/wt/answered"  claude-code done
close answered "Should I also drop the old page?"
worktree asked-anew; worker t80 asked-anew "$tmp/wt/asked-anew" claude-code done
close asked-anew "Should I also drop the old page?"
printf 't79\t3\t1\t1\tNeeds you on the board still names it\nt80\t2\t1\t1\tNeeds you on the board still names it\n' >"$state/kept"
# A session hq picked up, so not its child, done beside a live one.
handoff t83 picked "Handed off."
terminals=$(jq -c 'map(if .address == "t83" then .parent = "t2" else . end)' <<<"$terminals")

# One whose close was saved as its turn ended still ends.
worktree turn-ok;   worker t91 turn-ok   "$tmp/wt/turn-ok"   claude-code done
close turn-ok "Done, and pushed."
turn_ended t91 "$(date +%s)"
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
gone="$gone t10 t30 t12 t18 t24 t41 t77 t78 t79 t91"
kept="$kept t31"
kept="$kept t62 t20 t25 t32 t53 t80 t83"

# Two in another repo, whose default branch has another name. One landed there, and one's commit is only in its worktree.
git init -q --bare -b trunk "$tmp/blog.git"
git clone -q "$tmp/blog.git" "$tmp/blog" 2>/dev/null
git -C "$tmp/blog" commit -q --allow-empty -m "first post"
git -C "$tmp/blog" push -q origin HEAD:trunk 2>/dev/null
git -C "$tmp/blog" remote set-head origin trunk
for name in dark-mode-blog blog-menu; do
  git -C "$tmp/blog" worktree add -q -b "$name" "$tmp/wt/$name" 2>/dev/null
  git -C "$tmp/wt/$name" commit -q --allow-empty -m "$name work"
done
git -C "$tmp/wt/dark-mode-blog" push -q origin HEAD:trunk 2>/dev/null
worker t95 dark-mode-blog "$tmp/wt/dark-mode-blog" claude-code done
close dark-mode-blog "Dark mode is live on the blog."
worker t96 blog-menu "$tmp/wt/blog-menu" claude-code done
close blog-menu "The menu opens now."
gone="$gone t95"
kept="$kept t96"

listing

# Processes started outside hc: the clean worker's dev server, run from a
# shell under its agent (pid 1010); a server in the shared main checkout;
# one in the junk worker's worktree, which moves before --apply can end it;
# and the server the outside worker's close leaves up for Tommy.
procs <<EOF
1010|1|03:00:00|/usr/local/bin/claude|$tmp/wt/clean|claude --name clean
2000|1010|02:00:00|/bin/bash|$tmp/wt/clean|/bin/bash -c node server.js
2001|2000|02:00:00|/usr/local/bin/node|$tmp/wt/clean|node server.js
2002|1|1-00:00:00|/usr/local/bin/node|$tmp/main|node server.js --port 3000
2003|1|1-00:00:00|/usr/local/bin/node|$tmp/wt/junk|node server.js --port 3004
1062|1|03:00:00|/usr/local/bin/claude|$tmp/wt/outside|claude --name outside
2010|1062|02:00:00|/usr/local/bin/node|$tmp/wt/outside|node server.js --port 3005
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
  "2064|1064|02:00:00|/usr/local/bin/node|$tmp/main|node server.js --port 3006" | procs
cat >"$state/board.md" <<'EOF'
# HQ board

## Needs you

- **7.** Is ABC-49 still wanted?

## Workers

- oc-done (t12): app, research on the long-standing scroll bug. Waiting on worker.
- paused (t41): app, export fix (ABC-41) · Alex
- pause-shared (t53): app, export fix · Alex
EOF

# Looking alone ends nothing. A few workers show that, since listing them all takes minutes on Windows.
cp "$stub/ls.json" "$stub/ls.all"
jq '.terminals |= map(select(.address | IN("t10", "t30", "t24", "t41", "t83", "t62", "t990")))' "$stub/ls.all" >"$stub/ls.json"
# The first look at what runs fails, which must not pass for nothing running.
touch "$stub/table-fails"
out=$(bash "$script")
[ ! -f "$stub/table-fails" ] || { echo "FAIL  the first look at what runs was never made"; failed=1; }

expect end   clean      "a worker that can end is listed so"
expect end   lone       "a repo with no remote isn't kept for a lookup that can't work"
expect keep  outside    "and one that stays, with no first look at what runs"
expect pause paused     "and one that can pause"

if printf '%s\n' "$out" | grep -q '^      ended'; then
  echo "FAIL  without --apply nothing is ended"
  failed=1
fi
[ -s "$stub/log" ] && { echo "FAIL  without --apply hc kill or rm ran"; failed=1; }
[ -s "$stub/killed" ] && { echo "FAIL  without --apply no process is stopped"; failed=1; }
[ "$(wc -l <"$state/kept" | tr -d ' ')" = 2 ] || { echo "FAIL  without --apply the kept file isn't rewritten"; failed=1; }
printf '%s\n' "$out" | grep -q "(t83)" && { echo "FAIL  a session hq picked up isn't listed"; failed=1; }
printf '%s\n' "$out" | grep -q '^orphan ' && { echo "FAIL  a process whose worktree has a live terminal isn't listed as an orphan"; failed=1; }

# A look for remotes that fails isn't a repo with none, so its open PR could be missed.
printf '#!/bin/sh\ncase "$*" in *" remote") exit 1 ;; esac\nexec "%s" "$@"\n' "$(command -v git)" >"$stub/bin/git"
chmod +x "$stub/bin/git"
jq '.terminals |= map(select(.address == "t10"))' "$stub/ls.all" >"$stub/ls.json"
bash "$script" | grep -qE "^check +clean \(" || { echo "FAIL  a failed look for remotes leaves the worker to check"; failed=1; }
rm "$stub/bin/git"
hash -r

# A board with no Needs you section settles nothing.
mv "$state/board.md" "$state/board.away"
jq '.terminals |= map(select(.name == "answered"))' "$stub/ls.all" >"$stub/ls.json"
bash "$script" | grep -qE "^keep +answered \(" || { echo "FAIL  with no board, a question Needs you once named stays open"; failed=1; }
mv "$state/board.away" "$state/board.md"
mv "$stub/ls.all" "$stub/ls.json"

# The clean, oc-done, turn-ok and paused workers' plans sit in tickets' folders, one with
# another worker's report in it and one with a file in its place. The reporter
# worker's label writes the home folder as ~, and its ticket has a doc. The moot
# worker's leaves ~/docs, and its branch is no ticket.
jq --arg plan "$tmp/home/docs/ABC-9/plan.md" '(.terminals[] | select(.address == "t12")).labels = {"tc.plan": $plan, "tc.session": "ses-open"}
  | (.terminals[] | select(.address == "t18")).labels = {"tc.plan": "~/docs/ABC-10/plan.md"}
  | (.terminals[] | select(.address == "t10")).labels = {"tc.plan": "~/docs/ABC-8/plan.md", "tc.session": "chat-clean"}
  | (.terminals[] | select(.address == "t91")).labels = {"tc.plan": "~/docs/ABC-7/plan.md"}
  | (.terminals[] | select(.address == "t41")).labels = {"tc.plan": "~/docs/ABC-41/plan.md", "tc.session": "chat-paused"}
  | (.terminals[] | select(.name == "junk")).labels = {"tc.session": "chat-junk"}
  | (.terminals[] | select(.address == "t77")).labels = {"tc.plan": "~/docs/../other/plan.md"}' "$stub/ls.json" >"$stub/ls.new" &&
  mv "$stub/ls.new" "$stub/ls.json"
mkdir -p "$HOME/docs/ABC-9" "$HOME/docs/ABC-10" && echo "in the way" >"$HOME/docs/ABC-7"
echo "# Report: other" >"$HOME/docs/ABC-9/report-other.md"
# As start-worker.sh made it, with nothing written in it since.
printf '# T\n\nVerdict: good, nothing for you: with HQ, just started\n' >"$HOME/docs/ABC-9/plan.md"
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
echo asks >"$stub/after-t91" # Its question about background work, the only thing that has one killed after /exit.
mkdir -p "$HOME/.claude/sessions" "$HOME/.claude2/sessions"
echo '{"sessionId":"aa-10","bridgeSessionId":"session_1"}' >"$HOME/.claude/sessions/1010.json"
echo '{"sessionId":"aa-91","bridgeSessionId":"session_2"}' >"$HOME/.claude2/sessions/1091.json"
printf '#!/bin/bash\necho "$*" >"%s/jobs.new" && mv "%s/jobs.new" "%s/jobs"\n' "$stub" "$stub" "$stub" >"$stub/bin/token-spend"
chmod +x "$stub/bin/token-spend"
# Two it ended over a day ago, one of them still in the list HQ's last wait left.
printf 't4r 100\nt901 old 3 done\n' >"$state/wait-children"
printf '%s\n' "t901 $(($(date +%s) - 90000))" "t90 $(($(date +%s) - 90000))" >"$state/ended"
# HQ's schedule has one that ends, one that got new work and stays, and one that waits.
jq -n '{lines: [{name: "clean", started: 1}, {name: "junk", started: 1}, {name: "waits-for-it", waits: {on: "job", job: "clean"}}] | map(. + {says: "g", part: "today"}), done: []}' >"$state/schedule.json"
node --input-type=module -e '
import { pathToFileURL } from "node:url";
import { join } from "node:path";
const { record } = await import(pathToFileURL(process.argv[2]));
for (const [name, address] of [["clean", "t10"], ["junk", "t20"]])
  await record(join(process.argv[1], "job-times.jsonl"), ["start", name, address, "app", "opus", "high", "0"], 1000, "Build");
' "$state" "${script%/*}/job-times.mjs" || exit 1
apply
jq -se '.[0].end == 241000 and .[0].min == 4 and (.[1].end == null)' "$state/job-times.jsonl" >/dev/null ||
  { echo "FAIL  only the worker that actually ended gets a finish time"; failed=1; }
[ "$(jq -r '[(.lines[].name), "|", (.done[].name)] | join(" ")' "$state/schedule.json" | tr -d '\r')" = "junk waits-for-it | clean" ] ||
  { echo "FAIL  --apply takes an ended worker off HQ's schedule, and only that one: $(cat "$state/schedule.json")"; failed=1; }

expect end   clean      "a pushed worker whose PR merged can end"
expect end   oc-done    "an idle OpenCode worker with a close counts as finished, even when its line says long-standing"
expect end   reporter   "naming another worker as blocked isn't a question"
expect end   junk       "an untracked .DS_Store isn't unpushed work"
expect end   moot       "a question is settled once the next session in its worktree has closed"
expect end   answered   "or once Needs you stops naming it"
expect keep  asked-anew "but not by a Needs you line from an earlier turn"
expect keep  outside    "a close that leaves up a server started outside hc keeps it"
expect keep  shared-try "a shared-checkout close that leaves up a server its agent started keeps it"
expect end   turn-ok    "a close saved as its last turn ended is"
expect end   shared-ok  "a shared checkout is judged by the commits its close names"
expect check shared-bad "a commit the close names that no remote has is unpushed"
expect pause paused     "done with its PR open, waiting on someone else, can pause"
expect keep  pause-shared "uncommitted work in a shared checkout keeps it"

stopped 2001 2027
printf '%s\n' "$out" | grep -A1 '^      ended shared-ok (t24)' | grep -q "^        stopped test run 2027 " ||
  { echo "FAIL  --apply says what it stopped under a shared-checkout worker"; failed=1; }
printf '%s\n' "$out" | grep -A1 '^      ended clean (t10)' | grep -q "^        stopped node 2001 in $tmp/wt/clean: node server.js$" ||
  { echo "FAIL  --apply says what it stopped under the worker it ended"; failed=1; }

# A Claude Code worker gets /exit and is killed only where that asks about background work, so
# it archives its Remote Control session; OpenCode and servers are killed.
printf '%s\n' "$log" | grep -qx "keys t10 enter" || { echo "FAIL  --apply types /exit into a Claude Code worker"; failed=1; }
printf '%s\n' "$log" | grep -qx "kill t10" && { echo "FAIL  --apply doesn't kill a worker that quit on /exit"; failed=1; }
printf '%s\n' "$log" | grep -qx "kill t91" || { echo "FAIL  --apply kills a worker that didn't quit on /exit"; failed=1; }
printf '%s\n' "$out" | grep -A3 '^      ended turn-ok (t91)' | grep -q "didn't quit on /exit, so it was killed" ||
  { echo "FAIL  --apply says when a Claude Code worker had to be killed"; failed=1; }
printf '%s\n' "$out" | grep -A4 '^      ended clean (t10)' | grep -q "didn't quit" &&
  { echo "FAIL  --apply says nothing extra for a worker that quit"; failed=1; }
# A killed one stays on the claude.ai list, so a helper takes it off.
[ "$(printf '%s\n' "$log" | grep -c -- '^run .*quit.sh --unlist ')" = 1 ] && printf '%s\n' "$log" | grep -q -- 'quit.sh --unlist aa-91$' ||
  { echo "FAIL  --apply takes a killed Claude Code worker, and no other, off the claude.ai list"; failed=1; }
for t in t12 t30; do
  printf '%s\n' "$log" | grep -q "^keys $t " && { echo "FAIL  --apply types nothing into $t, which isn't Claude Code"; failed=1; }
  printf '%s\n' "$log" | grep -qx "kill $t" || { echo "FAIL  --apply kills $t"; failed=1; }
done
[ "$(cat "$stub/sent-t10")" = /exit ] || { echo "FAIL  /exit goes out alone, got: $(cat "$stub/sent-t10")"; failed=1; }
# A session found gone at a later look did quit.
[ "$(bash "$(dirname "$script")/quit.sh" --unless-moved 3 t10 1)" = exited ] ||
  { echo "FAIL  quit.sh reports a session that quit between two looks as exited"; failed=1; }
# What it ends is noted first, so HQ's wait doesn't wake for the exit.
for t in t10 t30 t91; do
  grep -q "^$t [0-9]*$" "$state/ended" 2>/dev/null || { echo "FAIL  --apply notes $t as ended on purpose for hq's wait"; failed=1; }
done
grep -q '^t901 ' "$state/ended" || { echo "FAIL  an old note stays while HQ's wait still lists that worker"; failed=1; }
grep -q '^t90 ' "$state/ended" && { echo "FAIL  any other note goes after a day"; failed=1; }
# Why each worker stays, for wait-guard.sh: nothing for one that ended. The
# list before it stands until the new one is whole.
grep -q "^t80${tab}2$tab" "$stub/kept-meanwhile" && [ -z "$(find "$state" -name 'kept.*')" ] ||
  { echo "FAIL  the list of kept workers is there all the while --apply runs"; failed=1; }
grep -q "^t10$tab" "$state/kept" && { echo "FAIL  --apply writes nothing for a worker it ended"; failed=1; }
printf '%s\n' "$out" | grep -q "not ended: junk" || { echo "FAIL  --apply says why it skipped a worker that moved"; failed=1; }
printf '%s\n' "$out" | grep -qE "^      paused paused \(t41\).*wait on Alex ends.*closes-archive/paused-.*\.md$" ||
  { echo "FAIL  --apply says where a paused worker's close went, to restart it from"; failed=1; }
ls "$state/closes-archive" 2>/dev/null | grep -q '^clean-.*\.md$' || { echo "FAIL  --apply archives the close"; failed=1; }
[ -f "$state/closes/seen/clean.md" ] && { echo "FAIL  --apply moves the close out of closes/seen/"; failed=1; }
# Its asks are marked only once its work landed, or it made none.
for want in "clean live The page loads." "shared-ok live Committed"; do
  grep -q "^ended $want" "$stub/asks" || { echo "FAIL  --apply marks the asks as: $want"; failed=1; }
done
grep -qE "^ended (paused|junk) " "$stub/asks" && { echo "FAIL  --apply leaves the asks of one whose work waits, or that it left open"; failed=1; }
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
# What each ended Claude Code worker cost goes in the model table's log. That runs beside the rest.
for _ in {1..100}; do [ ! -e "$stub/jobs" ] || break; sleep 0.1; done
[ "$(cat "$stub/jobs" 2>/dev/null)" = "jobs add chat-clean chat-paused" ] ||
  { echo "FAIL  --apply logs the chats it ended and no other, got: $(cat "$stub/jobs" 2>&1)"; failed=1; }
[ -f "$state/closes/seen/junk.md" ] || { echo "FAIL  a skipped worker keeps its close"; failed=1; }

finish
