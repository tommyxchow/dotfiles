#!/usr/bin/env bash
# Tests for finished-workers.sh: whether a close asks something, and what a board line says of its worker.
# finished-workers.fixture.sh has the rest of its parts and what they share.
# It reads the board through board.sh, named here so a change to it runs this suite.
. "$(dirname "$0")/finished-workers.fixture.sh" || exit 1

# The first worker's new reply arrives at the second listing, just before closing.
worktree late; worker t946 late "$tmp/wt/late" opencode idle
close late "Done."
touch "$stub/new-reply"
kept="$kept t946"

# A worker hq started gives its choice with no number and no Next header,
# since hq numbers it.
echo '{"names":["Atlas"]}' >"$state/tool-health.json"
worktree choice;    worker t13 choice    "$tmp/wt/choice"    claude-code done
close choice "Pushed, and the CI run is green.

How often a failed save retries.
  - **a.** Three times. *Recommended: the plan says so, unchecked.*
  - **b.** Once, then an error.

Checks: the local check ran. Atlas needs a sign-in."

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

worktree waiting;   worker t19 waiting   "$tmp/wt/waiting"   claude-code done
close waiting "Plan written."

worktree noclose;   worker t23 noclose   "$tmp/wt/noclose"   claude-code done

worktree unread;    worker t26 unread    "$tmp/wt/unread"    claude-code done
close unread "An older close."
unread_close unread "Done, and pushed."

# HQ read the previous reply 30 seconds ago. Windows kept the newer one under its pending name.
worktree nav; worker t945 nav "$tmp/wt/nav" opencode idle
close nav "Done, and pushed."
node -e 'const then = new Date(Date.now() - 30000); require("node:fs").utimesSync(process.argv[1], then, then)' "$state/closes/seen/nav.md" || exit 1
unread_close nav-pending-1798761600000-01234567-89ab-4cde-8123-456789abcdef "One more thing."
kept="$kept t945"
# A worker whose name starts the same way has its own replies.
unread_close vetoable-pending-look "Still working."
unread_close vetoable-pending-1798761600000-short "Still working."

worktree bold;      worker t27 bold      "$tmp/wt/bold"      claude-code done
close bold "Pushed.

**Next** (reply 5a or 5b)
- **5.** Follow-up."

# A repo's standing edit worker stays up between one-liners, finished or not.
worktree dotfiles-edits; worker t61 dotfiles-edits "$tmp/wt/dotfiles-edits" claude-code done
close dotfiles-edits "Committed the one-line rule edit on main."

worktree queued;    worker t39 queued    "$tmp/wt/queued"    opencode idle
close queued "First pass done."

for item in t942:tile-colors t943:tile-labels t944:tile-icons; do
  tile=${item#*:}
  worktree "$tile"; worker "${item%:*}" "$tile" "$tmp/wt/$tile" opencode idle
  close "$tile" "Ready for review."
  git -C "$tmp/wt/$tile" commit -q --allow-empty -m "tune tiles"
  kept="$kept ${item%:*}"
done

worktree queued-jobs; worker t40 queued-jobs "$tmp/wt/queued-jobs" opencode idle
close queued-jobs "Done."

# An OpenCode worker that another worker's board line mentions next to the
# word queued, which is that worker's news, not its own.
worktree mentioned; worker t54 mentioned "$tmp/wt/mentioned" opencode idle
close mentioned "Done."

# A close whose last line holds "should i" inside "should include".
worktree include;   worker t65 include   "$tmp/wt/include"   claude-code done
close include "Pushed. That fix had no review, so step 1's review should include it."

gone="$gone t40 t54 t63 t65"
kept="$kept t13 t14 t15 t16 t17 t19 t23 t26 t27 t39"

cat >"$state/board.md" <<'EOF'
# HQ board

## Needs you

- **4.** waiting: plan approval.

## Workers

- waiting (t19): app, plan. Waiting on me.
- queued (t39): app, sweep, follow-up queued for its next run.
- dotfiles-edits (t61): dotfiles, one-line instruction edits, standing. Waiting on worker.
- queued-jobs (t40): app, job list. Waiting on worker.
- other-job (t60): app, picks up where mentioned left off, follow-up queued.
- mentioned (t54): app, research. Waiting on worker.

## Next, in order

- tile-colors: app, review queued for tomorrow.
- queued-jobs: app, old review queued for yesterday.
- mentioned-extra: app, follow-up queued.

## Waits on Tommy or a date

- tile-labels: app, review queued for tomorrow.

## Next up

- tile-icons: app, review queued for tomorrow.
EOF
reports="$state/closes/reports"
mkdir -p "$reports/nested" "$reports/.folder.Abc123"
old="$reports/.worker-two_3.aB01cD"
keep=("$reports/.worker.aB01c" "$reports/.worker.aB01cDe" "$reports/.worker.aB01c-" "$reports/.bad.name.aB01cD"
  "$reports/worker.aB01cD" "$reports/nested/.worker.aB01cD" "$state/closes/.worker.aB01cD" "$reports/worker-t2.md")
touch "$old" "${keep[@]}" "$reports/.fresh.aB01cD"
MSYS=winsymlinks:nativestrict ln -s "${keep[0]}" "$reports/.link.aB01cD" || exit 1
node -e 'const then = new Date(Date.now() - 25 * 3600000); for (const path of process.argv.slice(1)) require("node:fs").utimesSync(path, then, then)' \
  "$old" "${keep[@]}" "$reports/.folder.Abc123" || exit 1
listing
apply
[ ! -e "$old" ] || { echo "FAIL  the interrupted report copy stayed past a day"; failed=1; }
[ -L "$reports/.link.aB01cD" ] || { echo "FAIL  a link to an old file was removed"; failed=1; }
for file in "${keep[@]}" "$reports/.fresh.aB01cD" "$reports/.folder.Abc123"; do
  [ -e "$file" ] || { echo "FAIL  the sweep took $file"; failed=1; }
done
[[ "$out" == *"Atlas: 1 close"* ]] || { echo "FAIL  a tool skipped in Checks reaches HQ"; failed=1; }

expect keep  choice     "options with one marked recommended ask, with no number or Next header"
expect keep  my-pick    "so do options with one marked as my pick"
expect keep  noted      "so does a question above a note that came after the close"
expect end   vetoable   "a list of picks to veto asks nothing"
expect keep  dotfiles-edits "the standing edit worker stays after finishing a one-liner"
expect check oc-quiet   "an idle OpenCode worker with no close isn't finished"
expect check fresh      "a Claude worker that never finished a turn isn't judged"
expect keep  asked      "a close with a Next block asks"
expect keep  trailing   "a question in the close's last paragraph asks"
expect keep  waiting    "Needs you naming the worker keeps it"
expect check noclose    "no close file means it can't be judged"
expect keep  unread     "an unread close keeps it until hq reads it"
expect keep  nav        "an unread pending reply keeps an idle OpenCode worker even after a seen close"
for row in "unread (t26)" "nav (t945)"; do
  [[ "$out" == *"$row: its close is unread: run news.mjs"* ]] ||
    { echo "FAIL  $row needs the command that reads the whole reply before filing it"; failed=1; }
done
expect keep  bold       "a bold Next header asks"
expect end   include    "should include isn't a question"
expect keep  queued     "an OpenCode worker with a queued message stays"
expect keep  tile-colors "a review queued under Next keeps a worker with unpushed changes"
expect keep  tile-labels "a review queued under Waits on Tommy or a date keeps its worker"
expect keep  tile-icons  "a review queued under Next up keeps its worker"
expect end   queued-jobs "a worker whose name holds queued still ends"
expect end   mentioned  "another worker's board line that mentions it isn't its own"

stopped
unasked t23 t26 t945
# What's live already waits on nobody, so its line keeps no worker.
sed 's/^- \*\*4\.\*\* waiting:/- **4.** waiting, 12\/26 (live now):/' "$state/board.md" >"$tmp/board.live" && cp "$state/board.md" "$tmp/board.asks" && mv "$tmp/board.live" "$state/board.md"
cp -p "${keep[0]}" "$old"
bash "$script" | grep "waiting (t19" | grep -q "Needs you" && { echo "FAIL  a (live now) line under Needs you doesn't keep a worker"; failed=1; }
[ -f "$old" ] || { echo "FAIL  a preview removed a report copy"; failed=1; }
mv "$tmp/board.asks" "$state/board.md"
grep -q "^t19${tab}3${tab}1${tab}until${tab}" "$state/kept" || { echo "FAIL  --apply writes that Needs you named a worker, as a quiet reason"; failed=1; }

finish
