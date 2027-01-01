#!/usr/bin/env bash
# Tests for finished-workers.sh: what a close leaves running, and a last turn that was cut short.
# finished-workers.fixture.sh has the rest of its parts and what they share.
. "$(dirname "$0")/finished-workers.fixture.sh" || exit 1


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
worktree ci;        worker t29 ci        "$tmp/wt/ci"        claude-code done
close ci "Pushed to main; watching CI run 123 in the background."
echo t29 >"$stub/busy"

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

gone="$gone t38"
kept="$kept t28 t29 t35 t90"

# Processes started outside hc: an upload under its agent, and the drove
# worker's MCP server, which is no server left up for Tommy.
procs <<EOF
1929|1|03:00:00|/usr/local/bin/claude|$tmp/wt/upload-own|claude --name upload-own
2929|1929|00:30:00|/usr/bin/curl|$tmp/videos|curl -T talk.mp4 https://example.com/up
1038|1|03:00:00|/usr/local/bin/claude|$tmp/wt/drove|claude --name drove
2020|1038|03:00:00|/usr/local/bin/node|$tmp/wt/drove|node /usr/local/lib/node_modules/@playwright/mcp/cli.js
EOF
listing
apply

expect keep  server     "a close that leaves a server up for Tommy keeps it"
expect check ci         "background work still running means it isn't finished"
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
expect check oc-failed  "an OpenCode worker whose last turn failed isn't judged by an older close"
expect check oc-stopped "nor by the notice it left"
expect check limit      "a close older than its last turn, like one a usage limit stopped, isn't judged"
expect check stopped    "a read notice that its turn stopped on an error isn't judged as a close"
expect check bg-note    "nor is a read note that it waits on background work"

stopped 2020
grep -q '^t90 ' "$state/ended" 2>/dev/null && { echo "FAIL  a worker --apply left alone isn't noted as ended"; failed=1; }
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
