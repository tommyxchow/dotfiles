#!/usr/bin/env bash
# Tests for finished-workers.sh: worktrees two sessions share, a session that moves while it runs, and unpushed work.
# finished-workers.fixture.sh has the rest of its parts and what they share.
. "$(dirname "$0")/finished-workers.fixture.sh" || exit 1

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
  echo "$(git -C "$tmp/wt/$name" rev-parse HEAD) $into $(git -C "$tmp/main" rev-parse landing)" >>"$state/joined"
done
git -C "$tmp/main" branch landing-gone
git -C "$tmp/main" update-ref refs/heads/landing-gone "$(git -C "$tmp/main" commit-tree HEAD^{tree} -m replacement)"
echo new >"$tmp/wt/joined-dirty/new.txt"
git -C "$tmp/wt/joined-later" commit -q --allow-empty -m "after it was taken"
kept="$kept t919 t920 t921" gone="$gone t918"

worktree local;     worker t22 local     "$tmp/wt/local"     claude-code done
close local "Done."
git -C "$tmp/wt/local" commit -q --allow-empty -m "never pushed"

# cherry doesn't list a merge, even if its resolution added a file.
worktree resolution; worker t922 resolution "$tmp/wt/resolution" claude-code done
close resolution "Done."
(
  cd "$tmp/wt/resolution" || exit 1
  side=$(git commit-tree HEAD^{tree} -p HEAD^ -m side) || exit 1
  echo changed >resolution
  git add resolution
  merge=$(git commit-tree "$(git write-tree)" -p HEAD -p "$side" -m resolution) || exit 1
  git update-ref HEAD "$merge" && git update-ref refs/remotes/origin/resolution "$merge"
) || exit 1
gone="$gone t922"
worktree local-merge; worker t923 local-merge "$tmp/wt/local-merge" claude-code done
close local-merge "Done."
git -C "$tmp/wt/local-merge" merge -q --no-ff -m "local merge" resolution || exit 1
kept="$kept t923"

# A worker and the session it handed off to, both finished.
worktree pair;      worker t36 pair-a    "$tmp/wt/pair"      claude-code done
close pair-a "Handed off to pair-b."
worker t37 pair-b "$tmp/wt/pair" claude-code done
close pair-b "Finished the second half."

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
worktree oc-starter; worker t907 oc-starter "$tmp/wt/oc-starter" claude-code done
old_close oc-starter "Done. Pushed."
terminals=$(jq -c --arg c "$tmp/main" '. + [{address: "t906", name: "opening", cwd: $c, agent: "claude-code", status: null, turn: 0, parent: "t905"},
  {address: "t908", name: "oc-opening", cwd: $c, agent: "opencode", status: null, turn: 0, parent: "t907"}]' <<<"$terminals")
worktree parent;    worker t896 parent    "$tmp/wt/parent"    claude-code done
old_close parent "Done. Pushed."
terminals=$(jq -c --arg c "$tmp/main" '. + [
  {address: "t898", name: "between", cwd: $c, agent: "claude-code", status: "idle", turn: 1, parent: "t896"},
  {address: "t897", name: "helper", cwd: $c, agent: "claude-code", status: "working", turn: 1, parent: "t898"}]' <<<"$terminals")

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

gone="$gone t33 t36 t37 t88"
kept="$kept t903 t904 t905 t906 t907 t908 t892 t894 t895 t8940 t896 t897 t898 t21 t22 t66 t67 t70 t71 t72 t73 t74 t75 t76 t81 t82
  t84 t86 t87 t89 t330 t880 t890 t891"

# Processes started outside hc: the test run the resumer worker's new turn
# starts, which must stay up, and what runs in the handed-off worktrees.
procs <<EOF
1892|1|03:00:00|/usr/local/bin/claude|$tmp/wt/resumer|claude --name resumer
2892|1892|00:00:01|/usr/local/bin/node|$tmp/wt/resumer|node --test
1033|1|03:00:00|/usr/local/bin/claude|$tmp/wt/handed|claude --name handed
2030|1033|03:00:00|/usr/local/bin/node|$tmp/wt/handed|node /usr/local/lib/node_modules/@playwright/mcp/cli.js
1330|1|03:00:00|/usr/local/bin/claude|$tmp/wt/handed|claude --name handed-next
2031|1330|02:00:00|/usr/local/bin/node|$tmp/wt/handed|node server.js --port 3010
2032|1|02:00:00|/usr/local/bin/node|$tmp/wt/handed|node server.js --port 3011
1071|1|03:00:00|/usr/local/bin/claude|$tmp/wt/hand-proc|claude --name hand-proc
2071|1071|02:00:00|/usr/local/bin/node|$tmp/wt/hand-proc|node server.js --port 3012
2072|1|02:00:00|/usr/local/bin/node|$tmp/wt/hand-old|node server.js --port 3013
EOF
cat >"$state/board.md" <<'EOF'
# HQ board

## Needs you

- **7.** Is ABC-49 still wanted?

## Workers

- moot-me (t84): app, export fix · me
- hand-me (t74): app, export fix. Plan approval · me
EOF
add '{"address":"t9876","parent":"t9","state":"live","status":"working","agent":"opencode","cwd":"/other"}'
listing
printf 't9876\t1\t0\tuntil\tanother HQ\nt9877\t1\t0\tuntil\tgone\n' >"$state/kept"
apply
if grep -q '^t9877' "$state/kept"; then echo "FAIL  a vanished terminal still has a hold"; failed=1; fi
grep -q '^t9876.*another HQ$' "$state/kept" || { echo "FAIL  another HQ's hold stays"; failed=1; }

expect check loose      "an untracked file is"
expect check local      "a commit no remote has is unpushed"
expect end   joined     "unless the session landing it has taken it"
expect check joined-dirty "but not with a file changed since"
expect check joined-later "nor with a commit it didn't take"
expect check joined-lost "nor once the branch that took it is gone"
expect end resolution "a merge pushed to a remote branch is safe"
expect check local-merge "a merge only on this computer stays"
expect end   handed     "a finished session ends beside the live one it handed off to, whose loose work isn't its own"
expect end   hand-path  "and when its close names the worktree they share"
expect check hand-term  "unless a terminal it started still runs"
expect check hand-proc  "or a server under its agent does"
expect check hand-old   "or a server from before its close does, whoever started it"
expect keep  hand-asks  "or its close asks something"
expect check hand-me    "or its board line waits on me"
expect check hand-else  "or its close names a worktree that can't be read"
expect check hand-win   "a Windows successor counts whichever slashes and drive case hc gives each folder"
expect keep  moot-me    "nor while its board line waits on me"
expect keep  moot-stop  "nor by a stop notice"
expect keep  moot-note  "nor by a close hq hasn't read"
expect check ownerless  "uncommitted work no live session owns is checked"
expect end   pair-a     "a finished handoff doesn't block its finished successor"
expect end   pair-b     "nor the other way round"

stopped
grep -q '^t892 ' "$state/ended" 2>/dev/null && { echo "FAIL  a worker that took a new turn isn't noted as ended, so its exit later reaches hq"; failed=1; }
for case in "resumer|took a new turn" "late|another agent started" "late-new|another agent started" "starter|opening, which it started, is at work" "parent|helper, which it started, is at work"; do
  printf '%s\n' "$out" | grep -A1 "^[a-z]* *${case%%|*} (" | grep -q "not ended: .*${case#*|}" ||
    { echo "FAIL  --apply says why it left ${case%%|*} open"; failed=1; }
done
printf '%s\n' "$out" | grep -q "^keep  oc-starter (t907): words wait unsent in the input of t908, or it can't be read$" || { echo "FAIL  an OpenCode that's still opening keeps the worker that started it"; failed=1; }
grep -q "^t73${tab}3${tab}0${tab}0${tab}its close asks you something$" "$state/kept" || { echo "FAIL  --apply writes why it kept a worker"; failed=1; }
grep -qE "^ended (joined|late) " "$stub/asks" 2>/dev/null && { echo "FAIL  --apply leaves the asks of one whose work waits, or that it left open"; failed=1; }

finish
