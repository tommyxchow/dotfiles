# The cases of the hq-wait-notices suites, which each run the parts in $parts.
. "$(dirname "$0")/../../../../.github/no-runaway.sh" watch "$@" || exit 1
. "$(dirname "$0")/hq-wait.fixture.sh" || exit 1

if [ "$1" = notes ]; then
# Stop the wait on the very next command after it writes the note, even when the write is a shell builtin.
stop_after_note() {
  cat >"$stub/stop-after" <<'EOF'
unset BASH_ENV
trap 'if [[ ${BASHPID:-$$} = $$ && $stop_note -nt $stop_marker ]]; then trap - DEBUG; kill -TERM "$$"; fi' DEBUG
EOF
  touch -t 202101010000 "$stub/marker"
  stop_note="$1" stop_marker="$stub/marker" BASH_ENV="$stub/stop-after" HQ_WAIT_TOTAL=15 bash "$hq/hq-wait.sh" 100 >/dev/null
  [ "$?" = 143 ] || { echo "FAIL  did not stop after writing $1"; failed=1; }
}

reset
today="$state/today"
reviewed="$state/landed-reviewed"
echo '8 new on Today' >"$today"
: >"$today-looked"
repo() { git -C "$tmp/repo" -c user.name=me -c user.email=me@example.com "$@"; }
repo init -q
repo commit -qm first --allow-empty
repo rev-parse HEAD >"$reviewed"
echo 'let it be seen' >"$tmp/repo/panel.js"
repo add panel.js && repo commit -qm second && repo update-ref refs/remotes/origin/main HEAD
touch -t 202001010000 "$reviewed" "$reviewed-told" "$today-told"
# The child's news ends even a wait that wrongly thinks both notices were already told.
echo '{"children":[{"status":"done","terminal":"t3","turn":2}],"ended":true,"reason":"children"}' >"$stub/news"
stop_after_note "$today-told"
[ "$today-told" -ot "$stub/marker" ] || { echo "FAIL  Today lost the time of its earlier notice"; failed=1; }
stop_after_note "$reviewed-told"
out=$(HQ_WAIT_TOTAL=15 bash "$hq/hq-wait.sh"); code=$?
check "Today comes back after the wait stopped while noting it" 0 "^8 new on Today$" "$code" "$out"
check "the review comes back after the wait stopped while noting it" 0 "^1 commit with code " "$code" "$out"
fi

if [ "$1" = answers ]; then
# answer <to> <answer's other fields as JSON> [typed]: a line as activity.mjs
# writes it, given now, to the millisecond, since two can come within a second.
answer() {
  jq -nc --arg to "$1" --argjson more "$2" --arg typed "${3:-}" \
    'now as $now | "\($now | floor | todate | rtrimstr("Z")).\("00\([$now * 1000 % 1000 | floor, 1] | max)"[-3:])Z" as $at | {id: "x", kind: "decided", title: "Said", answers: [$more + {to: $to} + (if $typed == "" then {} else {typed: $typed} end)], at: $at}' >>"$log/$(date +%Y-%m-%d).jsonl"
}

# Start and Do next while HQ is away, then its first wait. That wait's start isn't a receipt for either press.
reset
children t7g stuck-watch 1 done >"$stub/ls"
jq -nc '(now - 7200 | floor) as $when | ($when | todate) as $at |
  {id:"ask-1",ask:"next",title:"Sort",offer:"idea-1",press:"start-1",asked:$at,at:$at},
  {id:"ask-2",ask:"next",title:"Pack",asked:$at,at:$at},
  {id:"ask-2",position:-2,forAsk:($when*1000),press:"move-2",at:$at}' >"$log/$(date +%Y-%m-%d).jsonl"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a fresh wait ends without hearing the old presses" 0 "^reason: idle$" "$code" "$out"
printf '#!/bin/bash\nexit 1\n' >"$stub/bin/gh"
chmod +x "$stub/bin/gh"
echo '{"sessions":[]}' >"$stub/cloud"
out=$(bash "$here/inbox-check.sh" loose); code=$?
check "pickup recovers Start before the first wait" 0 "Home: request 1 from Ideas" "$code" "$out"
check "pickup recovers Do next before the first wait" 0 "Home: request 2 moved" "$code" "$out"

# My answer to a worker reaches HQ in my words, though the worker still works.
reset
children t7g stuck-watch 1 working >"$stub/ls"
(within 30 started; answer t7g '{"id":"12","pick":"b","title":"Which one?","note":"the\nsecond","doc":"/d/a.md"}') &
out=$(bash "$hq/hq-wait.sh"); code=$?
check "an answer to a child ends the wait" 0 "^reason: answered$" "$code" "$out"
check "with whose it is" 0 "^t7g stuck-watch$" "$code" "$out"
check "with the number, the pick and the question" 0 "^  12b: Which one\?$" "$code" "$out"
check "with the note, line for line" 0 "^      second$" "$code" "$out"
check "with its doc" 0 "^    in /d/a.md$" "$code" "$out"
quiet_for "an answer HQ was told of came back again"
jq -nc 'now as $now | "\($now | floor | todate | rtrimstr("Z")).\("00\([$now * 1000 % 1000 | floor, 1] | max)"[-3:])Z" as $at |
  {at:$at,id:"idea-7",idea:"open",title:"An offer"},
  {at:$at,id:"ask-7",ask:"next",offer:"idea-7",title:"Sort the shelves"},
  {at:$at,id:"ask-7",offer:"idea-7",position:-2,forAsk:2},
  {at:$at,id:"ask-8",position:-3,forAsk:3,press:"move-8"}' >>"$log/$(date +%Y-%m-%d).jsonl"
answer t7g '{"id":"13","title":"And this?","note":"why","back":true}'
out=$(bash "$hq/hq-wait.sh"); code=$?
check "an answer given between two runs comes back at the next" 0 "^  13 sent back with a note, no pick: And this" "$code" "$out"
check "Start reaches HQ after the save" 0 "Home: started request 7 from Ideas" "$code" "$out"
check "a later move keeps the source" 0 "Home: request 7 moved .*Started from Ideas" "$code" "$out"
check "a move reaches HQ with the shared order to read" 0 "Home: request 8 moved.*activity ask order" "$code" "$out"
if grep -q 'An offer' <<<"$out"; then echo "FAIL  offering alone woke HQ"; failed=1; fi

answer t7g '{"id":"14","pick":"a","title":"Merge it?","marked":true}' t7g
out=$(bash "$hq/hq-wait.sh"); code=$?
check "an answer the worker marked itself says so" 0 "^  14a \(the worker marked this itself, .*\): Merge it" "$code" "$out"
answer t7g '{"id":"15","pick":"a","title":"Merge it?"}' t7g
out=$(bash "$hq/hq-wait.sh"); code=$?
check "one I typed to the worker doesn't" 0 "^  15a: Merge it" "$code" "$out"
grep -q 'move-8' "$state/answers-told" || { echo "FAIL  the move HQ heard is forgotten after another answer"; failed=1; }

reset
children t7g stuck-watch 1 working >"$stub/ls"
not_for_hq() { answer t9 '{"id":"1","pick":"a"}'; answer t7g '{"id":"2","pick":"a"}' t4r; echo 'not json' >>"$log/$(date +%Y-%m-%d).jsonl"; }
quiet_for "an answer to someone else's agent, or one typed to HQ, ended the wait" not_for_hq

# A worker that asked and stopped has nothing running, and my answer is still
# to come.
reset
children t7g stuck-watch 1 done >"$stub/ls"
asks t7g
export HQ_WAIT_INNER=1 HQ_WAIT_TOTAL=2
# Its fourth wait of a second starts past the two in all.
quiet_for "a wait on a worker's open question ended as idle or timed out" within 30 started_at_least 4
unset HQ_WAIT_INNER HQ_WAIT_TOTAL
asks t9
out=$(bash "$hq/hq-wait.sh"); code=$?
check "someone else's open question doesn't hold the wait" 0 "^reason: idle$" "$code" "$out"

# A worker whose turn ends as my answer comes in is news of its own.
reset
children t7g stuck-watch 7 working >"$stub/ls"
children t7g stuck-watch 8 done >"$stub/next"
echo 'ls "$HOME/.local/state/activity"/*.jsonl >/dev/null 2>&1 && [ -f "$STUB/next" ] && mv "$STUB/next" "$STUB/ls"' >"$stub/on-ls"
# It comes during a pause, after which the wrapper looks for one first. At any other time it can list the children before
# it finds the answer.
export -f answer
echo '[ ! -f "$STUB/hc.pid" ] || [ ! -f "$STUB/next" ] || log="$HOME/.local/state/activity" answer t7g "{\"id\":\"12\",\"pick\":\"b\",\"title\":\"Which one?\"}"' >"$stub/on-pause"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "the answer ends the wait" 0 "^reason: answered$" "$code" "$out"
check "and the turn that ended beside it is told with it, since HQ starts no new wait once none works" 0 "^t7g stuck-watch: turn 7 to 8, done$" "$code" "$out"

# Docs drops its question as it writes my answer, here just after a look at the
# log: the count-th time the children are listed once an hc wait has started. A
# worker with a $STUB/next goes on to it the first of those times.
answer_at_ls() {
  cat >"$stub/on-ls" <<'EOF'
[ -f "$STUB/hc.pid" ] || return 0
[ -f "$STUB/next" ] && mv "$STUB/next" "$STUB/ls"
if [ -f "$STUB/count" ]; then
  count=$(cat "$STUB/count")
  if [ "$count" -gt 1 ]; then echo $((count - 1)) >"$STUB/count"; else
    rm -f "$STUB/count" "$HOME/.config/herdr-app/shared.json"
    printf '{"id":"x","kind":"decided","title":"Said","answers":[{"id":"12","pick":"b","title":"Which one?","to":"t7g"}],"at":"%s"}\n' "$(date -u +%Y-%m-%dT%H:%M:%S.999Z)" >>"$HOME/.local/state/activity/$(date +%Y-%m-%d).jsonl"
  fi
fi
EOF
  echo "$1" >"$stub/count"
}
reset
children t7g stuck-watch 1 done >"$stub/ls"
asks t7g
answer_at_ls 1
out=$(bash "$hq/hq-wait.sh"); code=$?
check "an answer that comes in as the last question closes is told, not idle" 0 "^reason: answered$" "$code" "$out"
reset
children t7g stuck-watch 1 done >"$stub/ls"
answer_at_ls 1
out=$(bash "$hq/hq-wait.sh"); code=$?
check "and so is one at the very end of a start with nothing working" 0 "^reason: answered$" "$code" "$out"
# The check that finds it quiet lists the children twice, and the end once more.
reset
children t7g stuck-watch 1 working >"$stub/ls"
children t7g stuck-watch 1 done >"$stub/next"
answer_at_ls 3
out=$(bash "$hq/hq-wait.sh"); code=$?
check "and one at the very end of a wait whose last worker went quiet" 0 "^reason: answered$" "$code" "$out"
reset
children t7g stuck-watch 1 working >"$stub/ls"
answer_at_ls 1
(within 30 started; echo '{"children":[{"terminal":"t7g","turn":1}],"reason":"children"}' >"$stub/news") &
out=$(HQ_WATCH_EVERY=60 bash "$hq/hq-wait.sh"); code=$?
check "and one that lands as a worker's news ends the wait" 0 "^reason: answered$" "$code" "$out"
check "beside that news" 0 '"terminal":"t7g"' "$code" "$out"
fi

if [ "$1" = away ]; then
# typed <seconds ago>: HQ's transcript, with something I typed to it then and a
# worker's message and a tool's output since.
typed() {
  local at now
  now=$(date +%s)
  at=$(jq -nr --argjson t "$((now - $1))" '$t | todate | sub("Z$"; ".123Z")')
  echo 1234 >"$HOME/.local/state/hq/session-id"
  mkdir -p "$HOME/.claude/projects/C--repo"
  {
    jq -nc --arg at "$at" '{type: "user", origin: {kind: "human"}, message: {content: "hi"}, timestamp: $at}'
    jq -nc '{type: "user", origin: {kind: "peer"}, message: {content: "done, {\"kind\":\"human\"}"}, timestamp: (now | todate)}'
  } >"$HOME/.claude/projects/C--repo/1234.jsonl"
}
# A worker that works all along and says nothing.
reset
export HQ_AWAY_AFTER=1200
echo 1300 >"$stub/untouched"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "nobody at the computer for 20 minutes ends the wait" 0 "^reason: away$" "$code" "$out"
absence="$HOME/.local/state/hq/last-away"
read -r began ended <"$absence" && [ "$((ended - began))" = 1300 ] || { echo "FAIL  remember the time away from the last input"; failed=1; }
[ "$(tail -n 1 "$autopilot")" = "by itself" ] || { echo "FAIL  it should say that nobody asked for it"; failed=1; }
[ $(($(date +%s) - $(head -n 1 "$autopilot"))) -lt 60 ] || { echo "FAIL  autopilot should be on from now"; failed=1; }
quiet_for "autopilot already on was told again"
typed 1300
printf '%s\nby itself\n' $(($(date +%s) - 1200)) >"$autopilot"
quiet_for "one that came on by itself after I typed was told again"
echo $(($(date +%s) - 1400)) >"$autopilot"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "one I typed after is over, so leaving again is told" 0 "^reason: away$" "$code" "$out"
read -r began ended <"$absence" && [ "$((ended - began))" -ge 1400 ] || { echo "FAIL  remember an earlier manual autopilot"; failed=1; }

reset
export HQ_AWAY_AFTER=1200
echo 1300 >"$stub/untouched"
typed 100
quiet_for "typing to HQ from my phone counted as being away"
# A new HQ, with the one before it still recorded.
echo 0000 >"$HOME/.local/state/hq/session-id"
export CLAUDE_CODE_SESSION_ID=1234
quiet_for "typing to a new HQ from my phone counted as being away"
unset CLAUDE_CODE_SESSION_ID
echo 100 >"$stub/untouched"
rm -f "$HOME/.local/state/hq/session-id" "$stub/looks"
looked() { [ -s "$stub/looks" ]; }
quiet_for "someone at the computer counted as away" within 30 looked
[ "$(wc -l <"$stub/looks" | tr -d ' ')" = 1 ] || { echo "FAIL  it should look once until I could be gone, looked: $(wc -l <"$stub/looks")"; failed=1; }
rm -f "$stub/untouched"
quiet_for "a computer that can't say counted as away"
reset
export HQ_AWAY_AFTER=4
echo 2 >"$stub/untouched"
(within 30 test -s "$stub/looks"; echo 5 >"$stub/untouched") &
out=$(bash "$hq/hq-wait.sh"); code=$?
check "it looks again when I could be gone" 0 "^reason: away$" "$code" "$out"
read -r began ended <"$absence" && [ "$((ended - began))" = 5 ] && [ "$(wc -l <"$absence")" -eq 1 ] || { echo "FAIL  keep only the latest absence"; failed=1; }
unset HQ_AWAY_AFTER

reset
rm -f "$HOME/.local/state/hq/slow-looked" "$stub/slow-looks"
echo "The installer: 2 min now" >"$stub/slow"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a step that got slower ends the wait" 0 "^The installer: 2 min now$" "$code" "$out"
grep -qx "reason: slow" <<<"$out" || { echo "FAIL  and says that's why, got: $out"; failed=1; }
quiet_for "a slow step was told twice"
[ "$(wc -l <"$stub/slow-looks" | tr -d ' ')" = 1 ] || { echo "FAIL  it should look once in ten minutes"; failed=1; }

# What nobody has in hand ends the wait once, and it's looked for once an hour, beside it.
reset
rm -f "$HOME/.local/state/hq/loose-looked" "$stub/loose-looks"
echo "Request 7 has nobody" >"$stub/loose"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "something nobody has in hand ends the wait" 0 "^Request 7 has nobody$" "$code" "$out"
grep -qx "reason: loose" <<<"$out" || { echo "FAIL  and says that's why, got: $out"; failed=1; }
quiet_for "a loose end was told twice"
[ "$(wc -l <"$stub/loose-looks" | tr -d ' ')" = 1 ] || { echo "FAIL  it should look for loose ends once an hour"; failed=1; }
rm -f "$HOME/.local/state/hq/loose-looked" "$stub/loose"
touch "$stub/loose-hangs"
echo '{"children":[{"status":"done","terminal":"t3","turn":2}],"ended":true,"reason":"children"}' >"$stub/news"
start=$(date +%s)
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a look for loose ends that hangs doesn't hold up the news" 0 '"terminal":"t3"' "$code" "$out"
[ $(($(date +%s) - start)) -lt 50 ] || { echo "FAIL  the wait ended only with the look"; failed=1; }
rm -f "$stub/loose-hangs"

# Today's words that are behind end the wait, not while I'm talking with HQ, and an hour later at the soonest.
reset
rm -f "$HOME/.local/state/hq/today"*
echo "8 new on Today since your words of 9:10am" >"$stub/today"
typed 60
quiet_for "Today ended the wait while I talked with HQ"
typed 1300
out=$(bash "$hq/hq-wait.sh"); code=$?
check "words of HQ's that are behind the day end the wait" 0 "^8 new on Today since your words of 9:10am$" "$code" "$out"
grep -qx "reason: today" <<<"$out" || { echo "FAIL  and says that's why, got: $out"; failed=1; }
rm -f "$HOME/.local/state/hq/today-looked"
[ "$(head -n 1 <<<"$out")" = "reason: today" ] || { echo "FAIL  with nothing before it, got: $(head -n 1 <<<"$out")"; failed=1; }
quiet_for "Today was told twice in an hour"
rm -f "$HOME/.local/state/hq/today-told"
echo "8 new on Today since your words of 9:10am" >"$HOME/.local/state/hq/today"
touch -t 202001010000 "$HOME/.local/state/hq/today"
: >"$HOME/.local/state/hq/today-looked"
mkdir -p "$HOME/.local/state/today" && : >"$HOME/.local/state/today/told.json"
quiet_for "Today was told by a look from before HQ wrote its words"
rm -rf "$HOME/.local/state/today"
rm -f "$stub/today"
fi

if [ "$1" = landed ]; then
# Code that went live with no review yet ends the wait, three hours after the last review or the last time it was told.
reset
reviewed="$HOME/.local/state/hq/landed-reviewed"
repo() { git -C "$tmp/repo" -c user.name=me -c user.email=me@example.com "$@"; }
land() { # <file>: lands a commit with it, as a push from here leaves origin/main
  echo "$RANDOM" >>"$tmp/repo/$1"
  repo add "$1" && repo commit -qm "$1" && repo update-ref refs/remotes/origin/main HEAD
}
long_ago() { touch -t 202001010000 "$reviewed" "$reviewed-told"; }
main_now() { repo rev-parse HEAD; }
repo init -q
land panel.js
land plugins/tc/skills/hq/landed-review.txt
first=$(main_now)
quiet_for "what was live before these reviews began was told"
land panel.js
out=$(bash "$hq/hq-wait.sh"); code=$?
check "with no review noted, all since they began is told" 0 "^1 commit with code .*: $first\.\.$(main_now)$" "$code" "$out"
first=$(main_now)
echo "$first" >"$reviewed"
long_ago
land notes.md
quiet_for "a change of words alone was told"
land panel.js
touch "$reviewed"
quiet_for "what landed was told within three hours of a review"
long_ago
out=$(bash "$hq/hq-wait.sh"); code=$?
check "code nobody reviewed ends the wait, with its range" 0 "^1 commit with code .*: $first\.\.$(main_now)$" "$code" "$out"
grep -qx "reason: landed" <<<"$out" || { echo "FAIL  and says that's why, got: $out"; failed=1; }
[ "$(cat "$reviewed")" = "$first" ] || { echo "FAIL  only a review that reported moves the last reviewed commit"; failed=1; }
quiet_for "what landed was told twice"
# Three hours on with no report, and with nothing at work, so no wait is left to say it later.
long_ago
children t7g busy 1 done >"$stub/ls"
touch "$stub/idle"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a review that never reported is asked for again, as a wait ends idle too" 0 "^reason: landed$" "$code" "$out"
rm -f "$stub/ls" "$stub/idle"
# What a failed echo leaves, a word git knows, and a commit that isn't here.
repo checkout -q --detach
for bad in "" HEAD 1234567890; do
  echo "$bad" >"$reviewed"
  long_ago
  out=$(bash "$hq/hq-wait.sh"); code=$?
  check "\"$bad\" as the last reviewed commit is told, never taken for none landed" 0 "^No commit .*$reviewed" "$code" "$out"
done
rm -rf "$tmp/repo/.git" "$reviewed" "$reviewed-told"
fi

if [ "$1" = sessions ]; then
# A session in the cloud that waits on me, which no child's news says.
reset
echo "lists: waits on the person" >"$stub/cloud"
export CLAUDE_CODE_SESSION_ID=nobody
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a cloud session that waits on me ends the wait" 0 "^lists: waits on the person$" "$code" "$out"
grep -qx "reason: cloud" <<<"$out" || { echo "FAIL  and says that's why, got: $out"; failed=1; }
grep -qx "wait --looks" "$stub/cloud-asked" || { echo "FAIL  Claude Code can look, so it's asked for looks"; failed=1; }
quiet_for "a cloud session was told twice"
# With no child at work, one in the cloud still keeps the wait, and the last one's end lets it go.
reset
children t7g busy 1 done >"$stub/ls"
touch "$stub/idle" "$stub/cloud-runs"
quiet_for "a wait with only the cloud at work ended"
grep -qx "wait" "$stub/cloud-asked" || { echo "FAIL  only Claude Code has the tool that looks"; failed=1; }
grep -qE '^3 [0-9]+ 0$' "$HOME/.local/state/hq/cloud-looked" || { echo "FAIL  what it heard and when is kept"; failed=1; }
# One look that failed says nothing, so what was known stays.
touch "$stub/cloud-fails"
echo "3 1" >"$HOME/.local/state/hq/cloud-looked"
quiet_for "a wait whose look at the cloud failed ended"
rm -f "$stub/cloud-fails" "$stub/cloud-asked"
# The checker and the loop never ask at once, or both would hear the same news.
mkdir "$HOME/.local/state/hq/cloud-asking"
echo "3 1" >"$HOME/.local/state/hq/cloud-looked"
quiet_for "a wait ended while its other half asked"
[ ! -f "$stub/cloud-asked" ] || { echo "FAIL  the cloud was asked twice at once"; failed=1; }
rmdir "$HOME/.local/state/hq/cloud-asking"
rm -f "$stub/cloud-runs" "$HOME/.local/state/hq/cloud-looked"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "with none there it's idle" 0 "^reason: idle$" "$code" "$out"

# One I started myself is nobody's child, so only this says it finished. While it works, it keeps the wait as the cloud does.
reset
echo '"nav" in ~/Developer/shop: finished' >"$stub/own"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a session of my own that finished ends the wait" 0 '^"nav" in ~/Developer/shop: finished$' "$code" "$out"
grep -qx "reason: own" <<<"$out" || { echo "FAIL  and says that's why, got: $out"; failed=1; }
grep -qvx "wait" "$stub/own-asked" && { echo "FAIL  the wait asks for news alone, got: $(cat "$stub/own-asked")"; failed=1; }
quiet_for "a session of my own was told twice"
reset
children t7g busy 1 done >"$stub/ls"
touch "$stub/idle" "$stub/own-runs"
quiet_for "a wait with only a session of my own at work ended"
# A look that failed doesn't say there's none, whatever the last one said, but one that always fails doesn't hold the wait for good.
rm -f "$stub/own-runs"
touch "$stub/own-fails"
echo "1 1 0" >"$HOME/.local/state/hq/own-looked"
quiet_for "a look at my own that failed was taken for none"
echo "3 1 9" >"$HOME/.local/state/hq/own-looked"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "after ten failed looks it's idle" 0 "^reason: idle$" "$code" "$out"
rm -f "$stub/own-fails" "$HOME/.local/state/hq/own-looked"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "with none of mine at work it's idle" 0 "^reason: idle$" "$code" "$out"
fi

if [ "$1" = quiet ]; then
# A panel of ours that couldn't draw. The same one is told once a day, and another at once.
panel_error() { # <what it says> <day>
  printf '{"key":"tc-docs | %s","first":"2026-12-01T01:00:00.000Z","last":"%sT01:00:00.000Z","count":3,"panel":"tc-docs","drawing":"needs","says":"%s","trace":["card (mods/tc-docs/home-needs.js:251)"]}\n' "$1" "$2" "$1"
}
reset
rm -f "$HOME/.local/state/hq/errors-told"
panel_error "stopped at the limit" 2026-12-23 >"$HOME/.local/state/herdr-errors.jsonl"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a panel that couldn't draw ends the wait" 0 "^tc-docs: stopped at the limit, drawing needs, 3 in all, last 2026-12-23T01:00:00.000Z. At card \(mods/tc-docs/home-needs.js:251\)$" "$code" "$out"
grep -qx "reason: error" <<<"$out" || { echo "FAIL  and says that's why, got: $out"; failed=1; }
# With no pause: one logged in the second the last was told is told too.
{ panel_error "stopped at the limit" 2026-12-23; panel_error "no title" 2026-12-23; } >"$HOME/.local/state/herdr-errors.jsonl"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "another one ends the next" 0 "^tc-docs: no title" "$code" "$out"
grep -q "stopped at the limit" <<<"$out" && { echo "FAIL  the first was told again: $out"; failed=1; }
{ panel_error "stopped at the limit" 2026-12-23; panel_error "no title" 2026-12-23; } >"$HOME/.local/state/herdr-errors.jsonl"
quiet_for "an error told today was told again"
# A full engine can have no errors in Herdr's status. The sidebar reports it while the log still works.
memory_warning() {
  printf '{"key":"tc-side | %s","last":"2026-12-23T01:00:00.000Z","count":1,"panel":"tc-side","drawing":"","says":"%s","trace":["Engine %s"]}\n' "$2" "$2" "$1" >"$HOME/.local/state/herdr-errors.jsonl"
}
pressure="Panel memory is nearly full. Hold installs, keep the window open and protect unsaved drafts. Do not force a refresh."
memory_warning first "$pressure"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "memory wakes HQ before the panels fail" 0 "^tc-side: Panel memory .*Hold installs, keep the window open.*Do not force a refresh" "$code" "$out"
grep -qx "reason: error" <<<"$out" || { echo "FAIL  memory warning didn't end the wait: $out"; failed=1; }
memory_warning second "$pressure"
quiet_for "the same warning woke HQ for another engine"
memory_warning second "Panel restart limit reached. Hold installs and protect unsaved drafts. Do not force a refresh."
out=$(bash "$hq/hq-wait.sh"); code=$?
check "the limit wakes HQ even after a pressure warning" 0 "^tc-side: Panel restart limit reached" "$code" "$out"
memory_warning second "Panel memory is full. Hold installs. Copy any drafts you can. Some saves couldn’t be confirmed. Close Herdr’s window and open it again."
out=$(bash "$hq/hq-wait.sh"); code=$?
check "an unconfirmed save reaches HQ even after the limit" 0 "^tc-side: Panel memory is full.*Copy any drafts" "$code" "$out"
panel_error "no title" 2026-12-24 >"$HOME/.local/state/herdr-errors.jsonl"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "and one that's back another day is told again" 0 "^tc-docs: no title" "$code" "$out"
# One that's only slow ends a wait the first time. After that it comes with the next return.
slow="stopped at Herdr's 50ms limit for one draw"
panel_error "$slow" 2026-12-23 >"$HOME/.local/state/herdr-errors.jsonl"
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a panel that's slow for the first time" 0 "^tc-docs: stopped at Herdr's 50ms limit" "$code" "$out"
panel_error "$slow" 2026-12-24 >"$HOME/.local/state/herdr-errors.jsonl"
quiet_for "one known to be slow, back another day"
children t7g nav 1 working >"$stub/ls"
(within 30 started; children t7g nav 1 blocked >"$stub/ls") &
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a return for something else tells it" 0 "^tc-docs: stopped at Herdr's 50ms limit" "$code" "$out"
rm -f "$stub/ls"
# A wait stopped in the instant it notes what it told says it again.
reset
rm -f "$HOME/.local/state/hq/errors-told"
panel_error "stopped as noted" 2026-12-25 >"$HOME/.local/state/herdr-errors.jsonl"
real_mv=$(command -v mv)
printf '#!/bin/bash\n"%s" "$@"\ncase "$*" in *errors-told) kill -TERM "$PPID" ;; esac\n' "$real_mv" >"$stub/bin/mv"
chmod +x "$stub/bin/mv"
children t7g nav 1 working >"$stub/ls"
HQ_WAIT_TOTAL=15 bash "$hq/hq-wait.sh" >/dev/null 2>&1
rm "$stub/bin/mv"
out=$(HQ_WAIT_TOTAL=15 bash "$hq/hq-wait.sh"); code=$?
check "a panel error, in a run stopped as it noted it" 0 "^tc-docs: stopped as noted" "$code" "$out"
rm -f "$HOME/.local/state/herdr-errors.jsonl"

# A second prompt in one turn is news, when no look saw the worker at work after the first.
reset
children t7g nav 2 working t7c third 0 working >"$stub/ls"
(within 30 started; children t7g nav 2 blocked t7c third 0 working >"$stub/ls") &
out=$(bash "$hq/hq-wait.sh"); code=$?
check "the first prompt is told" 0 "^t7g nav: .*blocked$" "$code" "$out"
children t7g nav 2 done t7c third 0 working >"$stub/ls"
quiet_for "a worker done after its prompt was told"
children t7g nav 2 blocked t7c third 0 working >"$stub/ls"
out=$(HQ_WAIT_TOTAL=15 bash "$hq/hq-wait.sh"); code=$?
check "and so is the next one of the same turn" 0 "^t7g nav: .*blocked$" "$code" "$out"
rm -f "$stub/ls"

# last_said <minutes ago> <what>: how the transcript of the worker `busy` ends, with nothing after it.
last_said() {
  mkdir -p "$HOME/.claude/sessions" "$HOME/.claude/projects/C--w/77"
  echo '{"sessionId":"77","name":"busy"}' >"$HOME/.claude/sessions/10.json"
  {
    jq -nc --arg text "$2" '{type: "assistant", message: {stop_reason: "end_turn", content: [{type: "text", text: $text}]}}'
    echo '{"type":"system","subtype":"turn_duration"}'
  } >>"$HOME/.claude/projects/C--w/77.jsonl"
  aged "$1" "$HOME/.claude/projects/C--w/77.jsonl"
}
aged() { node -e 'const at = Date.now() / 1000 - process.argv[1] * 60; require("node:fs").utimesSync(process.argv[2], at, at)' "$1" "$2"; }
# Two real ones, whose sessions read as working all along (2026-12-24 at 5:37pm and 12-25 at 7:07am).
reset
last_said 46 'The timing is waiting in line for a private window: `main` and this branch take turns, twice each.'
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a worker whose job never came back ends the wait" 0 "^t7w busy: " "$code" "$out"
grep -qx "reason: quiet" <<<"$out" || { echo "FAIL  and says that's why, got: $out"; failed=1; }
quiet_for "the same silence was told twice"
last_said 117 'The tests are running. If both come back clean, I push and install right away.'
out=$(bash "$hq/hq-wait.sh"); code=$?
check "its next silence is told too" 0 "^t7w busy: " "$code" "$out"
last_said 40 'The tests are running.'
quiet_for "40 minutes was told as a silence"
last_said 50 'The final review is running.'
echo '{}' >"$HOME/.claude/projects/C--w/77/agent.jsonl"
quiet_for "a worker whose own helper is at work was told as silent"
aged 50 "$HOME/.claude/projects/C--w/77/agent.jsonl"
asks t7w
quiet_for "a worker that waits for my answer was told as silent"
rm -f "$HOME/.config/herdr-app/shared.json"
last_said 50 "$(printf 'It is live.\n\n`Checks:` all ran.')"
quiet_for "a worker that finished, with a server still running, was told as silent"
last_said 50 'CI passed on that push.'
quiet_for "a worker that added a line under its close was told as silent"
echo '{"type":"user","origin":{"kind":"peer"},"message":{"content":"One more thing."}}' >>"$HOME/.claude/projects/C--w/77.jsonl"
last_said 50 'The tests are running.'
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a silence in what it was given after its close is told" 0 "^t7w busy: " "$code" "$out"
rm -rf "$HOME/.claude/sessions" "$HOME/.claude/projects/C--w"

# The real command, on the machine this runs on.
real=$(PATH="$real_path" bash "$here/untouched.sh")
case "$(PATH="$real_path" uname -s)" in
  MINGW* | MSYS* | CYGWIN* | Darwin)
    case "$real" in "" | *[!0-9]*) echo "FAIL  this computer should say how long it has gone untouched, said: $real"; failed=1 ;; esac ;;
esac
fi

if [ "$1" = closes ]; then
# A worker that closed while its CI watch runs reads as working the whole time (tried 2026-12-31), so hc has no news of it.
closes="$state/closes"
mkdir -p "$closes/seen"
close() { printf '%s\n' "$2" >"$closes/.$1.new" && mv "$closes/.$1.new" "$closes/$1.md"; }
reset
# Before the hook marks a waiting note or removes the copy it has just
# joined, both look like unread replies. A killed hook leaves only its copy.
id=01234567-89ab-4cde-8123-456789abcdef
locks="$tmp/repo/herdr-app/mods/tc-side"
mkdir -p "$locks"
# macOS can give mktemp a path through /var. Like save-close.sh, run
# the lock command by its physical path so Node recognizes its entry point.
locks=$(cd "$locks" && pwd -P) || exit 1
cp "$here/../../../../herdr-app/mods/tc-side/owner-lock.mjs" "$locks/" || exit 1
# A slow writer is still joining when the grace period ends. Hold its
# lock until the reader has looked, independent of how long startup takes.
native=$$
[ ! -f "/proc/$$/winpid" ] || native=$(<"/proc/$$/winpid")
for name in waiting ready; do
  lock="$closes/.$name.lock"
  marker=$(PATH="$real_path" node "$locks/owner-lock.mjs" take "$lock" "$native") || exit 1
  [ -n "$marker" ] && [ -f "$lock/$marker" ] || { echo "FAIL  no live writer lock for $name"; exit 1; }
done
mkdir "$closes/.cut.lock"
: >"$closes/.cut.lock/2147483646-1-$id"
now=$(($(date +%s) - 20))
close "waiting-pending-${now}000-$id" "The review still runs."
close "ready-pending-${now}000-$id" "All done."
close ready "All done."
close "cut-pending-${now}000-$id" "Last words."
out=$(HQ_WAIT_TOTAL=15 bash "$hq/hq-wait.sh"); code=$?
check "a close is told by its real name" 0 "^ready: .*/closes/ready.md$" "$code" "$out"
check "a pending reply left by a kill 20 seconds ago is told" 0 "^cut-pending-.*: .*/closes/cut-pending-.*\\.md$" "$code" "$out"
[[ $out != *waiting-pending-* ]] || { echo "FAIL  a waiting note woke HQ mid-save"; failed=1; }
[[ $out != *ready-pending-* ]] || { echo "FAIL  the same close was told twice during publication"; failed=1; }
rm -rf "$closes/.waiting.lock" "$closes/.ready.lock"
mv "$closes"/*.md "$closes/seen/"
(within 30 started; close busy "It is live. Checks: all ran.") &
out=$(bash "$hq/hq-wait.sh"); code=$?
check "a close from a worker that still reads as working ends the wait" 0 "^busy: .*/closes/busy.md$" "$code" "$out"
grep -qx "reason: close" <<<"$out" || { echo "FAIL  and says that's why, got: $out"; failed=1; }
quiet_for "the same close was told twice"
close busy "It is live. Checks: all ran. ## After that: CI passed."
# Half a second after the last one was told. A Mac's bash 3.2 can't tell those two times apart, and the wait passed over the close for good.
touch -d 2027-01-01T07:00:00.2 "$HOME/.local/state/hq/closes-told" && touch -d 2027-01-01T07:00:00.7 "$closes/busy.md" || failed=1
out=$(HQ_WAIT_TOTAL=60 bash "$hq/hq-wait.sh"); code=$?
check "a second note under the same name is told, also one from between two waits" 0 "^busy: " "$code" "$out"
mv "$closes/busy.md" "$closes/seen/"
quiet_for "a close HQ moved to seen/ was told"
close busy "It is live. Checks: all ran."
out=$(HQ_WAIT_TOTAL=60 bash "$hq/hq-wait.sh"); code=$?
check "the next close after one HQ moved is told" 0 "^busy: " "$code" "$out"
mv "$closes/busy.md" "$closes/seen/"
quiet_for "a note that a worker waits on its own work was told" close busy "Turn waits on background work, with no close. It said:"
close busy "It is live. Checks: all ran."
out=$(HQ_WAIT_TOTAL=60 bash "$hq/hq-wait.sh"); code=$?
check "the full close that takes such a note's place is told" 0 "^busy: " "$code" "$out"
# Publish the close as the wait prints hc's news. Earlier, the close could stop hc before it
# picked up the news, and the next wait rightly returned that news alone.
: >"$stub/news-once"
echo '{"children":[{"status":"done","terminal":"t7g","turn":1}],"ended":true,"reason":"children","terminal":"t4r","turn":0}' >"$stub/news"
echo "Done. Checks: all ran." >"$closes/.nav.new"
cat >"$stub/bin/cat" <<'EOF'
#!/bin/bash
dir="$HOME/.local/state/hq/closes"
if [ -f "$dir/.nav.new" ] && [ -f "$1" ] && grep -q '"terminal":"t7g"' "$1"; then
  mv "$dir/.nav.new" "$dir/nav.md"
fi
exec "$REAL_CAT" "$@"
EOF
chmod +x "$stub/bin/cat"
out=$(bash "$hq/hq-wait.sh"); code=$?
rm -f "$stub/bin/cat"
check "a return for something else tells it too" 0 "^nav: " "$code" "$out"
check "the same return carries hc's news" 0 '"terminal":"t7g"' "$code" "$out"
quiet_for "a close told beside other news was told again"
rm -rf "$closes"
fi

[ "$failed" = 0 ] && echo "hq-wait.sh $1: all passed"
exit "$failed"
