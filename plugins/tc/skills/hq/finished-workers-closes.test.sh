#!/usr/bin/env bash
# Tests for finished-workers.sh: what a close, a board line or a last turn says.
# finished-workers.fixture.sh has the rest of its parts and what they share.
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
# One that showed a version waits for Tommy's next words, also after a later note, and its full close ends that.
worktree version;   worker t961 version  "$tmp/wt/version"   claude-code done
close version "First version is live: the cards are closer."
worktree tuned;     worker t962 tuned    "$tmp/wt/tuned"     claude-code done
close tuned "CI passed."
printf '**Next version is live**, with your gap.\n' >"$state/closes/reports/tuned-t962.md"
worktree settled;   worker t963 settled  "$tmp/wt/settled"   claude-code done
close settled "CI passed."
printf 'The cards are closer. First version is live since 3pm.\n\nChecks: all ran.\n' >"$state/closes/reports/settled-t963.md"
# Another upload, straight from its agent (pid 1929) and in another folder.
worktree upload-own; worker t929 upload-own "$tmp/wt/upload-own" claude-code done
close upload-own "The upload is still running, and takes about an hour."
kept="$kept t929 t961 t962" gone="$gone t963"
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

worktree ci;        worker t29 ci        "$tmp/wt/ci"        claude-code done
close ci "Pushed to main; watching CI run 123 in the background."
echo t29 >"$stub/busy"

# A close whose last line holds "should i" inside "should include".
worktree include;   worker t65 include   "$tmp/wt/include"   claude-code done
close include "Pushed. That fix had no review, so step 1's review should include it."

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

gone="$gone t38 t40 t54 t63 t65"
kept="$kept t13 t14 t15 t16 t17 t19 t23 t26 t27 t28 t29 t35 t39 t90"

# Processes started outside hc: an upload under its agent, and the drove
# worker's MCP server, which is no server left up for Tommy.
procs <<EOF
1929|1|03:00:00|/usr/local/bin/claude|$tmp/wt/upload-own|claude --name upload-own
2929|1929|00:30:00|/usr/bin/curl|$tmp/videos|curl -T talk.mp4 https://example.com/up
1038|1|03:00:00|/usr/local/bin/claude|$tmp/wt/drove|claude --name drove
2020|1038|03:00:00|/usr/local/bin/node|$tmp/wt/drove|node /usr/local/lib/node_modules/@playwright/mcp/cli.js
EOF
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
expect keep  server     "a close that leaves a server up for Tommy keeps it"
expect check ci         "background work still running means it isn't finished"
expect end   include    "should include isn't a question"
expect end   drove      "a local URL with no server left running asks nothing, its MCP server included"
expect keep  upload     "a close that says something is still running keeps it"
expect keep  upload-own "whatever program it is, and wherever"
expect keep  lan        "so does one that gives an address on the network"
expect keep  told       "so does the full close before a note, naming the terminal"
expect keep  version    "a first version stays up for Tommy's next words"
expect keep  tuned      "so does one whose CI note came after it"
expect end   settled    "and its full close ends that"
expect end   ci-words   "one that says only CI still runs doesn't"
expect end   cmd-words  "nor does a command or a hyphenated word that holds one of the words"
expect end   review-words "nor one that says a review still runs"
expect keep  dev-words  "one that says a dev server was left running does"
expect keep  tick-words "so does one that names what runs in backticks"
expect keep  queued     "an OpenCode worker with a queued message stays"
expect keep  tile-colors "a review queued under Next keeps a worker with unpushed changes"
expect keep  tile-labels "a review queued under Waits on Tommy or a date keeps its worker"
expect keep  tile-icons  "a review queued under Next up keeps its worker"
expect end   queued-jobs "a worker whose name holds queued still ends"
expect check oc-failed  "an OpenCode worker whose last turn failed isn't judged by an older close"
expect check oc-stopped "nor by the notice it left"
expect check limit      "a close older than its last turn, like one a usage limit stopped, isn't judged"
expect check stopped    "a read notice that its turn stopped on an error isn't judged as a close"
expect check bg-note    "nor is a read note that it waits on background work"
expect end   mentioned  "another worker's board line that mentions it isn't its own"

stopped 2020
unasked t23 t26 t945
grep -q '^t90 ' "$state/ended" 2>/dev/null && { echo "FAIL  a worker --apply left alone isn't noted as ended"; failed=1; }
# What's live already waits on nobody, so its line keeps no worker.
sed 's/^- \*\*4\.\*\* waiting:/- **4.** waiting, 12\/26 (live now):/' "$state/board.md" >"$tmp/board.live" && cp "$state/board.md" "$tmp/board.asks" && mv "$tmp/board.live" "$state/board.md"
cp -p "${keep[0]}" "$old"
bash "$script" | grep "waiting (t19" | grep -q "Needs you" && { echo "FAIL  a (live now) line under Needs you doesn't keep a worker"; failed=1; }
[ -f "$old" ] || { echo "FAIL  a preview removed a report copy"; failed=1; }
mv "$tmp/board.asks" "$state/board.md"
grep -q "^t19${tab}3${tab}1${tab}until${tab}" "$state/kept" || { echo "FAIL  --apply writes that Needs you named a worker, as a quiet reason"; failed=1; }

# Whether a close says something still runs, on the function alone, since each would take a worker of its own
# above. still-running.test.mjs has the many ways to say it.
eval "$(sed -n -e '/^nl=/p' -e '/^slurp() {/,/^}/p' -e '/^split() {/,/^}/p' -e '/^any_line() {/,/^}/p' \
  -e '/^an_address=/p' -e '/^close_leaves_running() {/,/^}/p' "$script")"
here=$(dirname "$script")
. "$here/board.sh"
says_running() {
  printf '%s\n' "$1" >"$tmp/said.md"
  (closes="$tmp/none" name=x address=t0 server_list=""; close_leaves_running "$tmp/said.md")
}
for said in "The upload is still running." "Try it at http://myhost:5173 first." "It serves on ports 3000 and 3001."; do
  says_running "$said" || { echo "FAIL  this says something still runs: $said"; failed=1; }
done
says_running "The server checks write access." && { echo "FAIL  a server that only does something isn't one left running"; failed=1; }
says_running "CI is still running on main." && { echo "FAIL  CI alone counts as something of mine"; failed=1; }
(here="$tmp/none"; says_running "All done.") || { echo "FAIL  a reader that can't run counts as something running"; failed=1; }

finish
