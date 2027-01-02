#!/usr/bin/env bash
# For hq: the background wait HQ runs while a child works, started with the
# Bash tool's background flag. It returns only for news: what
# `hc wait --children any` prints for a child's news,
# "reason: moved" when a child's turn or status, checked every two minutes,
# changed while the wait stayed silent, which a real wait once did for
# 52 minutes, "reason: answered" with my words when I answered a child's
# question in Docs, in the sidebar, or in its own terminal, "reason: away" once
# I have left the computer for 20 minutes, "reason: slow" with each step of the
# work that got slower, repeat failures and late replies every ten minutes, "reason: error"
# with each way one of our Herdr panels failed to draw, once a day, and one that
# is only slow and not new just with the next return, "reason: quiet"
# with a child that reads as working but has written nothing for 45 minutes,
# once per silence, since its background job can hang, "reason: close" with a
# close HQ hasn't read, also from a child that still reads as working because
# its CI watch runs, "reason: cloud" with a
# cloud session that waits on me, or when nobody has looked at one for a while,
# since only HQ's own ListAgents can (bin/cloud-sessions.mjs), "reason: own"
# with a session I started myself that needs me, finished or failed
# (own-sessions.mjs), "reason: loose"
# with each thing nobody has in hand, looked for once an hour
# (inbox-check.sh loose), "reason: today" once so much happened since HQ
# summed the day up that its words no longer hold, at most once an hour and
# never within ten minutes of something I typed to HQ, "reason: landed" with the code that went live on this
# repo's main and that no review has read for three hours, "reason: idle"
# when no child is working, blocked, or starting, no cloud session or one of
# my own may still have news, and none has a question open in Docs, "reason: again" when hc couldn't list
# the children at the end or one went back to work just then, or the wait's own `"reason":"timeout"` after two hours. As it starts it
# also prints what inbox-check.sh finds, which ends no wait. Herdr lists a session
# that only holds a background shell under Waiting, so a wait held with
# nothing to hear would show HQ waiting all day; that is why it returns
# idle, at the start after a short grace and at any check after. The checks
# run in this shell, so waiting costs HQ no model calls. A message typed to HQ
# ends hc's own wait too, but it reaches HQ by itself, in both harnesses, so
# the wait goes on instead of adding an empty turn. Portable to Git Bash
# and bash 3.2 on macOS.
#
# The two hours run as a loop of short waits, because on hc 0.1.23 a stopped
# `hc wait` keeps running inside the core until its own --timeout and takes
# the next child's news. Every stop below, and HQ's, leaves such a ghost, and
# a short wait keeps its life short. News a ghost takes is still caught by
# the moved check, and news it took between two runs by the first comparison,
# since each run leaves the next a list of its children as HQ was last told of
# them. That list says what was told, never what was seen, it's saved as soon as
# it's there, and nothing counts as told before it's printed: a run can be ended
# at any point, and told twice is better than never. A newer hc returns at
# once with an empty list when no child is working; the loop then reads the
# children itself, returns idle when none works, and otherwise asks again at
# the next check rather than spin or wake HQ.
#
# It starts again with HQ's process id as its argument, so the id is on its
# command line: hq-waits.sh counts this script as HQ's wait by that id, since
# on Windows the parent chain from this script up to HQ breaks.
foreground() { hc get "$HC_TERMINAL_ID" --json 2>/dev/null | jq -r '.foreground.pid // empty' 2>/dev/null | tr -d '\r'; }
owner="$1"
if [ -z "$owner" ]; then
  owner=$(foreground)
  [ -n "$owner" ] && exec bash "$0" "$owner"
fi

# Seconds between checks, seconds one hc wait runs, and seconds in all; tests
# set them lower. A restart costs one hc call, so the inner wait is as short
# as that allows without churning.
every="${HQ_WATCH_EVERY:-120}"
inner="${HQ_WAIT_INNER:-300}"
total="${HQ_WAIT_TOTAL:-7200}"
# Seconds a wait started with nothing working looks again before it returns
# idle, since a worker HQ just started or messaged takes a few to report, and
# hc holds a message to a worker someone is typing into for up to 60. And
# seconds a quiet look mid-run waits for a second one, since a worker whose
# background shell ended reads done for a moment before its next turn.
grace="${HQ_IDLE_GRACE:-90}"
confirm="${HQ_IDLE_CONFIRM:-5}"
# Seconds with no key, no mouse, and nothing typed to HQ before I count as away.
away_after="${HQ_AWAY_AFTER:-1200}"
# Minutes a working child writes nothing before HQ is told of it.
quiet_after=45
# One folder for all this run notes, since naming each file by itself started a program for each. With none, they'd go in the root.
made=$(mktemp -d) && [ -n "$made" ] || { echo "hq-wait: no temp folder could be made" >&2; exit 1; }
out="$made/out" before="$made/before" moved="$made/moved" nap="$made/nap" stop="$made/stop" halt="$made/halt"
step="$made/step"       # the pid of the loop's running hc wait or pause
idle="$made/idle"       # made when no child is working, blocked, or starting
empty="$made/empty"     # made when nobody is at the computer
answers="$made/answers" # what I answered, as HQ is told it
silent="$made/silent"   # children gone quiet, as "<its silence><tab><what to say>"
looked="$made/looked" errors_looked="$made/errors-looked" # their times are when the activity log, and the panels' errors, were last read
for file in "$out" "$before" "$moved" "$nap" "$step" "$answers" "$silent"; do : >"$file"; done
touch -t 200001010000 "$looked" "$errors_looked"
cleanup() { rm -rf "${made:?}"; }
# The children as HQ was last told of them, kept while HQ's state folder exists.
handoff="$HOME/.local/state/hq/wait-children"
# What a wait said, for news.mjs, each in a file of its own since two can end at once.
wait_said="$HOME/.local/state/hq/wait-said-$(date +%s)-$$"
# What slow-steps found and HQ hasn't heard. It's a file, so one found as a wait ends is told by the next.
slow="$HOME/.local/state/hq/slow"
# The same for what's to say of the cloud sessions.
cloud="$HOME/.local/state/hq/cloud"
# The same for the sessions I started myself.
own="$HOME/.local/state/hq/own"
# And for what nobody has in hand.
loose="$HOME/.local/state/hq/loose"
# A run ended as it printed one of those leaves it as "-now", and nobody heard it.
for left in "$slow" "$cloud" "$own" "$loose"; do
  [ ! -f "$left-now" ] || { cat "$left-now" >>"$left" && rm -f "$left-now"; }
done
# Tool checks run hourly, or every five minutes while confirming or clearing trouble.
# Each is a program of its own, or hq-waits.sh would take what is left of it for a wait.
look_loose() {
  if [ -f "${loose%/*}/job-times.jsonl" ]; then
    node "$(dirname "$0")/job-times.mjs" "${loose%/*}" sample </dev/null >/dev/null 2>&1 &
  fi
  if [ -d "${loose%/*}" ] && [ -z "$(find "${loose%/*}/tool-health.json" -mmin -5 2>/dev/null)" ]; then
    node "$(dirname "$0")/tool-health.mjs" wait "${loose%/*}" </dev/null >/dev/null 2>&1 &
  fi
  [ -d "${loose%/*}" ] && [ -z "$(find "$loose-looked" -mmin -60 2>/dev/null)" ] || return 0
  : >"$loose-looked"
  bash "$(dirname "$0")/inbox-check.sh" loose "$loose" >/dev/null 2>&1 </dev/null &
}
# And what's new on Today since HQ wrote its words there (`activity today --behind`). It's told an hour after the last time at the soonest.
today="$HOME/.local/state/hq/today"
look_today() {
  [ -d "${today%/*}" ] && [ -z "$(find "$today-looked" -mmin -10 2>/dev/null)" ] && [ -z "$(find "$today-told" -mmin -60 2>/dev/null)" ] &&
    command -v activity >/dev/null || return 0
  : >"$today-looked"
  # One that fails or has nothing to say leaves nothing, also of what an earlier look found.
  { activity today --behind >"$today-new" </dev/null || : >"$today-new"; mv -f "$today-new" "$today"; } >/dev/null 2>&1 &
}
# new_today: whether there's something to say of it, and I'm not talking with HQ, since it can wait and an answer can't.
new_today() {
  local typed
  [ -s "$today" ] || return 1
  # HQ wrote its words after that look, so there's nothing to ask for.
  [ ! "$HOME/.local/state/today/told.json" -nt "$today" ] || return 1
  typed=$(since_typed)
  case "$typed" in "" | *[!0-9]*) return 0 ;; esac
  [ "$typed" -ge 600 ]
}
# may_run <file> <command...>: whether something HQ has no news of from hc may still run, asked at most once a minute. The command
# exits 0 with something to say, which goes to <file>, 3 while one may still run, and 1 with none. The checker and the loop both ask.
may_run() {
  local code now at="" last="" failed="" to="$1"
  shift
  [ ! -f "$to-looked" ] || read -r last at failed <"$to-looked"
  now=$(date +%s)
  # One of the two asks at a time, or both would hear the same news. The other goes by the last answer, and with none yet one may run.
  # A lock older than two minutes is of a wait that was stopped.
  [ -z "$(find "$to-asking" -maxdepth 0 -mmin +2 2>/dev/null)" ] || rmdir "$to-asking" 2>/dev/null
  if [ $((now - ${at:-0})) -lt 60 ]; then :
  elif ! mkdir "$to-asking" 2>/dev/null; then last=${last:-3}
  else
    # Straight to its file, since it counts as told from here on.
    "$@" >>"$to" 2>/dev/null </dev/null
    code=$?
    # Only 1 says there's none. One that failed says nothing, so one may still run, until ten in a row have.
    failed=$((${failed:-0} + 1))
    case "$code" in
      0 | 1 | 3) last=$code failed=0 ;;
      *) [ "$failed" -lt 10 ] && last=3 || last=1 ;;
    esac
    echo "$last $now $failed" >"$to-looked"
    rmdir "$to-asking"
  fi
  case "${last:-1}" in 0 | 3) return 0 ;; *) return 1 ;; esac
}
in_cloud() {
  [ -d "${cloud%/*}" ] && command -v cloud-sessions >/dev/null || return 1
  # Only Claude Code has the tool that looks.
  may_run "$cloud" cloud-sessions wait ${CLAUDE_CODE_SESSION_ID:+--looks}
}
his_own() {
  [ -d "${own%/*}" ] || return 1
  may_run "$own" node "$(dirname "$0")/own-sessions.mjs" wait
}
# Where Herdr's panels log a draw that failed (herdr-app/shared/error-log.js), and which HQ was told of, by the day.
errors="$HOME/.local/state/herdr-errors.jsonl"
errors_told="$HOME/.local/state/hq/errors-told"
# Each not told yet, as "<its key> <its day><tab><what to say>". A day starts at 5am here, as slow-steps has it. With `urgent`, only
# those that end a wait: all but one that is only slow and that HQ was told of on another day, which comes with the next return.
new_errors() {
  [ -s "$errors" ] && [ -d "${errors_told%/*}" ] || return 0
  tr -d '\r' <"$errors" |
    jq -r '"\(.key) \(.last | sub("\\.[0-9]+Z$"; "Z") | fromdateiso8601 - 18000 | strflocaltime("%Y-%m-%d"))\t\(.panel): \(.says)\(if .drawing == "" then "" else ", drawing " + .drawing end), \(.count) in all, last \(.last)\(if .trace[0] then ". At " + .trace[0] else "" end)"' 2>/dev/null |
    tr -d '\r' | TOLD="$errors_told" URGENT="$1" awk -F '\t' '
      function kind(key) { sub(/ [^ ]*$/, "", key); return key }
      BEGIN { while ((getline line < ENVIRON["TOLD"]) > 0) { told[line] = 1; known[kind(line)] = 1 } }
      ($1 in told) || (ENVIRON["URGENT"] != "" && kind($1) in known && $1 ~ / \| (stopped at Herdr.s [0-9]+ms limit for one draw|the window keeps standing still for over [0-9]+ms)/) { next }
      { print }'
}
# new_landed: the code on this repo's main since the last commit a review read, which HQ keeps in $reviewed, once three hours have
# passed since then and since HQ was last told. With none noted, it's all since landed-review.txt began. origin/main is
# as the last push or fetch here left it, so nothing asks GitHub.
reviewed="$HOME/.local/state/hq/landed-reviewed"
new_landed() {
  local repo head last count
  [ -d "${reviewed%/*}" ] && [ -z "$(find "$reviewed" "$reviewed-told" -mmin -180 2>/dev/null)" ] || return 0
  repo="$(cd "$(dirname "$0")" && pwd -P)/../../../.."
  head=$(git -C "$repo" rev-parse --verify --quiet origin/main 2>/dev/null) || return 0
  if [ -e "$reviewed" ]; then last=$(tr -d '\r\n' <"$reviewed")
  else
    last=$(git -C "$repo" log -1 --diff-filter=A --format=%H "$head" -- plugins/tc/skills/hq/landed-review.txt 2>/dev/null)
    [ -n "$last" ] || return 0
  fi
  # Git takes nothing at all, or a name like HEAD, for wherever this checkout is.
  case "$last" in "" | *[!0-9a-f]*) count="" ;; *) count=$(git -C "$repo" rev-list --count "$last..$head" -- . ':(exclude)*.md' 2>/dev/null) ;; esac
  if [ -z "$count" ]; then
    echo "No commit \"$last\" is here, so write the last one a review read to $reviewed"
  elif [ "$count" != 0 ]; then
    echo "$count commit$([ "$count" = 1 ] || echo s) with code went live since the last review: $last..$head"
  fi
}
# gone_quiet <list>: the working children in it whose transcript, and their helpers', stood still that long, once per silence.
# Between turns each still has a job in the background, or it wouldn't read as working. One that sent its full close
# since it was last given something has finished, with a server or a CI watch left on, and one with a question open waits
# for me, so neither counts.
# A transcript only grows, so its size says which silence it is. Only Claude Code's sessions have one here.
quiet_told="$HOME/.local/state/hq/quiet-told"
gone_quiet() {
  local sessions address name turn status id file silence
  [ -d "${quiet_told%/*}" ] && grep -q ' working$' "$1" || return 0
  sessions=$(cat "$HOME/.claude/sessions"/*.json 2>/dev/null | jq -r '"\(.sessionId) \(.name)"' 2>/dev/null | tr -d '\r')
  while read -r address name turn status; do
    [ "$status" = working ] || continue
    silence=""
    for id in $(awk -v name="$name" '$2 == name { print $1 }' <<<"$sessions"); do
      for file in "$HOME/.claude/projects"/*/"$id.jsonl"; do
        [ -f "$file" ] || continue
        [ -z "$(find "$file" "${file%.jsonl}" -name '*.jsonl' -mmin "-$quiet_after" 2>/dev/null | head -n 1)" ] || continue 3
        tail -c 1000000 "$file" | jq -nR 'reduce (inputs | fromjson? | objects) as $line (false;
          if (($line.attachment // $line).origin.kind? // "") | IN("human", "peer") then false
          elif $line.type == "assistant" and any($line.message.content[]?.text? // ""; test("(^|\n)[*_` ]*checks:"; "i")) then true
          else . end)' 2>/dev/null | grep -q true && continue 3
        silence="$id $(wc -c <"$file" | tr -d ' ')"
      done
    done
    [ -n "$silence" ] && ! grep -qxF "$silence" "$quiet_told" 2>/dev/null || continue
    echo "$address $name $turn $status" >"$silent.one"
    asking "$silent.one" || printf '%s\t%s\n' "$silence" "$address $name: reads as working but has written nothing for $quiet_after minutes or more, so look at what it waits for"
  done <"$1"
}
# new_closes: each close HQ hasn't read and wasn't told of, as "<name>: <file>". A worker that closed while something it started
# still runs, like a CI watch, reads as working until that ends, so hc has no news of it (2026-12-31). save-close.sh writes them, and
# HQ moves one it has read to seen/. $closes_told names those there when HQ was last told, and its time is from before that look, so
# one written since is new, also under the same name.
closes="$HOME/.local/state/hq/closes"
closes_told="$HOME/.local/state/hq/closes-told"
new_closes() {
  local file name first lock here told="" now=""
  { IFS= read -r -d '' told <"$closes_told"; } 2>/dev/null
  for file in "$closes"/*.md; do
    [ -s "$file" ] || continue
    name=${file##*/}
    name=${name%.md}
    # The pending copy appears before the writer takes its lock. After
    # that grace period a slow writer can still be joining the reply.
    if [[ $name =~ -pending-([0-9]{10})[0-9]{3}-[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$ ]]; then
      now=${now:-${EPOCHSECONDS:-$(date +%s)}}
      (( now - 10#${BASH_REMATCH[1]} < 10 )) && continue
      lock="$closes/.${name%-pending-*}.lock"
      if [ -e "$lock" ]; then
        here=$(cd "$(dirname "$0")" && pwd -P) || continue
        node "$here/../../../../herdr-app/mods/tc-side/owner-lock.mjs" check "$lock" || continue
      fi
      [ -s "$file" ] || continue # Joined while we checked.
    fi
    # A Mac's bash 3.2 compares whole seconds only, so a close from the same second as the last one told is neither newer nor older
    # there, and was never told. find knows the rest of the time, and only such a tie asks it.
    if [ ! "$file" -nt "$closes_told" ] && { [ "$file" -ot "$closes_told" ] || [ -z "$(find "$file" -newer "$closes_told" 2>/dev/null)" ]; }; then
      case $'\n'"$told" in *$'\n'"$name"$'\n'*) continue ;; esac
    fi
    first=""
    { IFS= read -r first <"$file"; } 2>/dev/null
    # Its full close is still to come, and takes this one's place.
    case "$first" in "Turn waits on background work"*) continue ;; esac
    echo "$name: $file"
  done
}
# Terminals HQ or finished-workers.sh ended on purpose, one "<address>
# <seconds>" each, written just before hc kill. Their exit is no news, so
# neither a moved line nor a wait entry for one wakes HQ, while a child that
# exits with no entry, like a crash, still does. Entries count for a day,
# well past any wait, and hc doesn't reuse an address that soon. Each reader
# asks for itself: in one file for all, the checker emptied the list just as the
# loop read it, and HQ was woken for a worker it had ended (2026-12-26).
ended="$HOME/.local/state/hq/ended"
# With `ever` an entry counts however old it is: the list the last run left has no age limit, and finished-workers.sh keeps the entry of
# each one still in it.
ended_recently() {
  [ -f "$ended" ] || return 0
  tr -d '\r' <"$ended" | awk -v now="$(date +%s)" -v ever="$1" '$2 ~ /^[0-9]+$/ && (ever != "" || now - $2 < 86400) { print $1 }'
}

# HQ's children as "<address> <name> <turn> <status>". hc ls marks no news
# seen, unlike hc get on a child, so reading it leaves the wait its news. An
# agent with no status on its first turn is starting. A server has no status
# either and shows "-": hc 0.1.23 names its program, like node or pnpm, as its
# agent, so an agent is told by name. A terminal that is no longer live shows
# "ended", so a launch that died before it reported never reads as starting.
children() {
  local listed
  listed=$(hc ls --json 2>/dev/null) && [ -n "$listed" ] || return 1
  # jq on Windows can end lines with CRLF, which Git Bash drops only inside
  # $(...), so output bound for a file is stripped too. pipefail keeps jq's
  # failure as the function's.
  (
    set -o pipefail
    printf '%s\n' "$listed" | tr -d '\r' |
      jq -r --arg me "$HC_TERMINAL_ID" '.terminals[] | select(.parent == $me) |
        "\(.address) \(.name // "-") \(.turn // 0) \(
          if (.state // "live") != "live" then "ended"
          elif .status != null then .status
          elif (.agent // "" | test("^(claude|opencode|codex)")) and (.turn // 0) == 0 then "starting"
          else "-" end)"' | tr -d '\r'
  )
}
# What I answered. bin/activity.mjs writes each answer into the activity log
# with the terminal of the session that asked. $answers_told keeps when HQ was
# last told of one, so an answer given since then still comes back, however long ago.
log="$HOME/.local/state/activity"
answers_told="$HOME/.local/state/hq/answers-told"
if read -r last_at _ since 2>/dev/null <"$answers_told" && [ "$last_at" = "$HC_TERMINAL_ID" ] && [ -n "$since" ]; then
  first_run=""
else
  first_run=1 since=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
fi
# answered: whether I answered a child since then, leaving the words in
# $answers. A look with nothing new only compares the files' times. An answer
# typed to HQ itself is no news to it. A file as old as the last look is read
# again, since bash 3.2 compares whole seconds.
answered() {
  local file days=() fresh="" all=true
  [ -s "$answers" ] && return 0
  for file in "$log"/*.jsonl; do
    [ -f "$file" ] || continue
    [ "$looked" -nt "$file" ] || fresh=1
    days+=("$file")
  done
  [ -n "$fresh" ] || return 1
  touch "$looked"
  # Each day written to since HQ was last told, and at least the two newest, since midnight can fall between an answer and this.
  while [ "${#days[@]}" -gt 2 ] && [ ! "$days" -nt "$answers_told" ]; do days=("${days[@]:1}"); done
  cat "${days[@]}" | tr -d '\r' |
    jq -cR --arg since "$since" --arg me "$HC_TERMINAL_ID" 'fromjson?
      | select(type == "object" and .at > $since) | .at as $at
      | if .kept != true and ((.id // "") | tostring | test("^ask-[0-9]+$")) and
          ((.offer and .ask == "next") or (.forAsk and .position)) then
          (.id | ltrimstr("ask-")) as $n |
          {at:$at, request:.id, press:(.press // $at), home: (if .forAsk then "request \($n) moved" + (if .offer then " (Started from Ideas)" else "" end)
            else "started request \($n) from Ideas" end)}
        else select((.answers | type) == "array") | .answers[]
          | select(type == "object" and (.to // "") != "" and .typed != $me) | . + {at: $at}
        end' 2>/dev/null >"$answers.new"
  [ -s "$answers.new" ] || return 1
  # Those HQ knows of too, for when hc can't list them, or one has gone since. Then one for a child nobody knows yet has all of them
  # wait for the next look, or the later ones would have HQ's time go past it.
  { cat "$before"; children; } >"$answers.to" || { touch -t 200001010000 "$looked"; all=false; }
  jq -rs --argjson all "$all" --rawfile children "$answers.to" '
    ($children | split("\n") | map(split(" ") | select(length > 1) | {key: .[0], value: .[1]}) | from_entries) as $names
    | select($all or all(.[]; .home or $names[.to] != null))
    | map(select(.home or $names[.to] != null)) | select(. != [])
    | (map(.at) | max), (.[] | select(.home) | "Home: \(.home). Read `activity ask order`."),
      (map(select(.to)) | group_by(.to)[] | "\(.[0].to) \($names[.[0].to])", (.[]
      | "  \(.id // "")\(.pick // "")\(if .back then " sent back with a note, no pick" else "" end)\(if .marked then " (the worker marked this itself, so ask me before anything that cannot be undone rests on it)" else "" end): \(.title // "")",
        (select((.note // "") != "") | "    my note: \(.note | gsub("\n"; "\n      "))"),
        (select((.doc // "") != "") | "    in \(.doc)")))' "$answers.new" 2>/dev/null | tr -d '\r' >"$answers.said"
  [ -s "$answers.said" ] || return 1
  head -n 1 "$answers.said" >"$answers.at"
  tail -n +2 "$answers.said" >"$answers"
}
# asking <list>: whether a child in a children list has a question open in
# Docs, which keeps that list in the app's shared state. My answer is news, so
# a wait holds for it though the child itself is done.
shared="${HERDR_APP_HOME:-$HOME/.config/herdr-app}/shared.json"
asking() {
  [ -f "$shared" ] || return 1
  jq -e --rawfile children "$1" '
    ($children | split("\n") | map(split(" ") | select(length > 3 and .[3] != "ended") | .[0])) as $mine
    | any(."tc.docs.questions"[]?; .needs and (.to.address as $to | $mine | index([$to]) != null))' "$shared" >/dev/null 2>&1
}

# Autopilot is on while this file holds the time it started, in seconds, and I
# have typed nothing to HQ since. HQ writes it when I say I'm leaving, and this
# script when it finds me gone, so it says so once. This one's has a second line
# that says so: once I'm at the computer again, Herdr rings during it
# (herdr-app/shared/tell-outside.js).
autopilot="$HOME/.local/state/hq/autopilot"
. "$(dirname "$0")/untouched.sh"
# since_typed: seconds since I last typed to HQ, from its Claude Code
# transcript, since a message from my phone touches nothing on the computer. The
# session's own id comes first, since the recorded one names the HQ before this
# until a new HQ first compacts.
since_typed() {
  local id
  id="$CLAUDE_CODE_SESSION_ID"
  [ -n "$id" ] || id=$(tr -d '\r\n' 2>/dev/null <"$HOME/.local/state/hq/session-id")
  [ -n "$id" ] || return
  cat "$HOME/.claude/projects"/*/"$id.jsonl" 2>/dev/null | grep -F '"kind":"human"' | tail -n 1 |
    jq -r '.timestamp | sub("\\.[0-9]+Z$"; "Z") | now - fromdateiso8601 | floor' 2>/dev/null | tr -d '\r'
}
# away: whether I have left. Its next look comes when I could first have been
# gone long enough, so it starts a program about once in that time.
away_due=0
away() {
  local quiet typed started
  [ -d "${autopilot%/*}" ] && [ "$SECONDS" -ge "$away_due" ] || return 1
  away_due=$((SECONDS + away_after))
  quiet=$(untouched)
  remember_away "${autopilot%/*}" "$quiet"
  case "$quiet" in "" | *[!0-9]*) return 1 ;; esac
  if [ "$quiet" -ge "$away_after" ]; then
    typed=$(since_typed)
    case "$typed" in "" | *[!0-9]*) typed="" ;; esac
    if [ -f "$autopilot" ]; then
      started=$(head -n 1 "$autopilot" | tr -d '\r\n')
      case "$started" in "" | *[!0-9]*) started=0 ;; esac
      [ -z "$typed" ] || [ "$started" -ge $(($(date +%s) - typed)) ] && return 1
    fi
    [ -n "$typed" ] && [ "$typed" -lt "$quiet" ] && quiet=$typed
  fi
  [ "$quiet" -ge "$away_after" ] && return 0
  away_due=$((SECONDS + away_after - quiet))
  return 1
}

# What Home and HQ's row in Herdr go by when they say "You can go"
# (herdr-app/shared/leave.js): which children this wait listens for, each with
# its turn, and whether the computer sleeps once they're done. Herdr holds it
# against the sessions as they are, so it only has to be true when written, and
# one that stops coming counts as nothing after five minutes.
can_go="$HOME/.local/state/hq/can-go.json"
# sleeps: true when the computer sleeps by itself, "early" when it can do that
# in the middle of the work, which on battery it can, and null when it isn't sure. While I need it awake, HQ keeps a file
# stay-awake (autopilot.md), which makes it false.
sleeps() {
  local after times battery
  [ -f "${can_go%/*}/stay-awake" ] && { echo false; return; }
  case "$(uname -s)" in
    # Its list ends with the time plugged in and the one on battery, which a
    # computer with no battery has too. With one, the sooner of the two counts.
    MINGW* | MSYS* | CYGWIN*)
      times=$(powercfg.exe //query SCHEME_CURRENT SUB_SLEEP STANDBYIDLE 2>/dev/null | tr -d '\r' | awk '/ 0x[0-9a-f]+$/ { print $NF }' | tail -n 2)
      battery=1
      reg.exe query 'HKLM\SYSTEM\CurrentControlSet\Enum\ACPI\PNP0C0A' >/dev/null 2>&1 || { battery="" times=$(printf '%s\n' "$times" | head -n 1); }
      for times in $times; do
        times=$((times))
        [ "$times" -gt 0 ] || { after=null; break; }
        [ "$times" -ge "$away_after" ] || after='"early"'
        after=${after:-true}
      done
      # With no battery the wait holds it while a child works, so it can't sleep before the work ends.
      [ -n "$battery" ] || [ "$after" != '"early"' ] || after=true ;;
    # In minutes. Claude Code can hold it awake while it works, with caffeinate.
    Darwin) after=$(pmset -g 2>/dev/null | awk -v least="$away_after" '$1 == "sleep" { found = $2; held = /caffeinate/ } END { print (found == 0) ? "null" : (held || found * 60 >= least) ? "true" : "\"early\"" }') ;;
  esac
  echo "${after:-null}"
}
# say_can_go [ended]: writes it. Ended, it holds only once HQ's next turn is
# over, since what the wait ended with is HQ's to look at first. The turn it's
# in the middle of doesn't count as that one.
say_can_go() {
  local listed next=""
  [ -d "${can_go%/*}" ] && listed=$(hc ls --json 2>/dev/null) && [ -n "$listed" ] || return 0
  # A partial write, or a note left by a different HQ, changes none of the wait facts.
  if [ -f "${can_go%/*}/next" ]; then IFS= read -r next 2>/dev/null <"${can_go%/*}/next" || next=""; fi
  [ "${#next}" -le 512 ] || next=""
  printf '%s\n' "$listed" | jq -c --arg me "$HC_TERMINAL_ID" --arg next "$next" --arg ended "$1" --argjson at "$(date +%s)" --argjson sleeps "$(sleeps)" '
    .terminals as $all | ($next | rtrimstr("\r") | split("\t")) as $n |
    ($n[0] | tonumber? // 0) as $written |
    {at: $at, hq: $me,
      after: (if $ended == "" then null else ([$all[] | select(.address == $me) | (.turn // 0) + (if .status == "working" then 1 else 0 end)] | first) end),
      busy: ([$all[] | select(.parent == $me and (.state // "live") == "live")
        | select(.status == "working" or (.status == null and (.agent // "" | test("^(claude|opencode|codex)")) and (.turn // 0) == 0))
        | {(.address): (.turn // 0)}] | add // {}),
      sleeps: $sleeps} +
    (if (($n | length) == 6 or ($n | length) == 7) and ($n[3:6] | join("") | length) <= 240 and
        $n[1] == $me and $written <= $at and $written >= $at - 3600 and
        any($all[]; .address == $n[2] and .parent == $me and (.state // "live") == "live")
      then {next: {at: $written, address: $n[2], what: $n[3], when: $n[4], why: $n[5], until: ($n[6] | tonumber? // null)}}
      else {} end)' 2>/dev/null >"$can_go.$$"
  if [ -s "$can_go.$$" ]; then mv -f "$can_go.$$" "$can_go"; else rm -f "$can_go.$$"; fi
}

# While a child works the computer is held awake, by hold-awake.sh, which goes by what this writes and stays on a while
# once nothing works, for the gap until HQ's next wait. Only the checker says so, beside the wait, so the wait starts no later.
awake="$HOME/.local/state/hq/awake"
holder=""
# This was `hold` until 2026-12-31, which other programs read as HQ asking them to pause.
! grep -qxE '[0-9]+ (work|rest)' "${awake%/*}/hold" 2>/dev/null || rm -f "${awake%/*}/hold"
# hold_awake <list>
hold_awake() {
  local status works=""
  [ -d "${awake%/*}" ] || return 0
  while read -r _ _ _ status; do case "$status" in working | starting) works=1 ;; esac done 2>/dev/null <"$1"
  if [ -n "$works" ]; then
    echo "$$ work" >"$awake"
    : >"$made/held"
    [ -n "$holder" ] && kill -0 "$holder" 2>/dev/null && return 0
    bash "$(dirname "$0")/hold-awake.sh" $$ "$awake" </dev/null >/dev/null 2>&1 &
    holder=$!
  elif [ -e "$made/held" ]; then
    echo "$$ rest" >"$awake"
  fi
}

# works <list>: whether any child in a children list can still bring news.
# busy.jq holds the same rule for the hooks.
works() { awk '$4 == "working" || $4 == "blocked" || $4 == "starting" { found = 1 } END { exit !found }' "$1"; }
# show_side: a child stopped at what only I can clear, like a permission prompt, opens on my right, and goes once it's
# answered (side.mjs). It starts Node only while one is blocked or open, and nothing else before that, since it looks every five seconds.
side="$HOME/.local/state/hq/side"
show_side() {
  local open="" status
  { IFS= read -r -d '' open <"$side"; } 2>/dev/null
  case "$open" in *'"address"'*) ;; *)
    while read -r _ _ _ status _; do [ "$status" != blocked ] || break; done 2>/dev/null <"$1"
    [ "$status" = blocked ] || return 0 ;;
  esac
  node "$(dirname "$0")/side.mjs" sync ${2:+"$2"}
}
# busy also counts one with a question I haven't answered, a session in the cloud, and one I started myself.
busy() { works "$1" || asking "$1" || in_cloud || his_own; }
# only_asking: whether my answer is all that is left to hear. Waking HQ every
# two hours for that would cost a turn and tell it nothing.
only_asking() { children >"$moved.main" && ! works "$moved.main" && asking "$moved.main"; }
# quiet_twice <list>: whether no child in the list is busy, and none still is
# when the children are listed again a few seconds later, into the same file.
quiet_twice() {
  busy "$1" && return 1
  # In the background, so HQ's stop runs the trap at once, as run() does, and
  # with its output nowhere, so a sleep left behind can't hold the task open.
  sleep "$confirm" >/dev/null 2>&1 &
  wait $!
  children >"$1" && ! busy "$1"
}
# The children whose turn moved, that blocked, hit an error, or ended, or that
# are gone, between two lists; a child new since the first counts from turn 0.
# One HQ ended on purpose is left out once it has ended or gone.
changed() {
  awk 'FILENAME == ARGV[1] { turn[$1] = $3; status[$1] = $4; name[$1] = $2; next }
    { seen[$1] = 1; was = ($1 in turn) ? turn[$1] : 0 }
    $3 != was { print $1 " " $2 ": turn " was " to " $3 ", " $4; next }
    ($4 == "blocked" || $4 == "error" || $4 == "ended") && status[$1] != $4 { print $1 " " $2 ": " $4 }
    END { for (a in turn) if (!(a in seen)) print a " " name[a] ": exited" }' "$1" "$2" |
    GONE="$(ended_recently)" awk 'BEGIN { n = split(ENVIRON["GONE"], all); for (i = 1; i <= n; i++) gone[all[i]] = 1 }
      !(($1 in gone) && / (ended|exited)$/)'
}
# Ends the loop from the checker. The loop reads $halt after it records each
# step, so a step it starts while this runs is stopped either here or there.
end_loop() {
  touch "$halt"
  kill "$(cat "$step" 2>/dev/null)" 2>/dev/null
}
# What a finished wait printed: timeout, idle (the empty list a newer hc
# gives when no child is working), ended (only the exits of children HQ
# ended on purpose), message (someone typed to HQ, with no child in it), none,
# or news, which covers a failure and anything this doesn't recognize, so
# nothing unknown loops.
kind() {
  [ -n "$(tr -d ' \r\n' <"$out")" ] || { echo none; return; }
  { tr -d '\r' <"$out" | jq -r --arg gone "$(ended_recently ever)" '
    ($gone | split("\n") | map(select(. != ""))) as $gone
    | if .reason == "timeout" then "timeout"
    elif .reason == "children" and .children == [] then "idle"
    elif .reason == "message" and (.children // []) == [] then "message"
    elif .reason == "children" and all(.children[];
      (.terminal as $t | $gone | index([$t]) != null)
      and (.reason == "exit" or .exit_code != null or .signal != null)) then "ended"
    else "news" end' 2>/dev/null || echo news; } | tr -d '\r'
}
news=""
code=0
# keep <list>: leaves it to the next run. A name of its own for each shell that saves, since the checker does too.
saved_by=""
keep() {
  [ -d "${handoff%/*}" ] || return 0
  { echo "$HC_TERMINAL_ID ${owner:-${saved_by:--}}"; cat "$1"; } >"$handoff.$$${checks:-}" && mv -f "$handoff.$$${checks:-}" "$handoff"
}
# carry <what hc's news named, as "<address> <turn> <status>"> <what this run reported moved> <the children now>: prints the first list
# with what HQ was told put in. One it has heard nothing of yet is in it as starting, so it's told if that one goes, and with a fourth word
# a plain program is left out, since one HQ ran for a moment is no news. One at work again after
# a prompt or an error it was told of is at work there too, so the next one is news. One told as gone is left out.
carry() {
  awk -v agents="$4" 'function put(address, name, was, stood) {
      if (address in told) {
        if (as[address] == "-" && !(address in status)) { if (at[address] == "ended") print address, name, now[address], "ended"; return }
        # hc can still tell of a turn before the last one HQ heard of.
        if (told[address] == "-" || told[address] + 0 >= was + 0) stood = as[address]
        if (told[address] + 0 > was + 0) was = told[address]
      }
      if (address in status) {
        if (status[address] == "exited") return
        # A count can go back too, like after an agent started over.
        if (address in turn) was = turn[address]
        stood = status[address]
      }
      # hc can list a new one before it knows that an agent runs in it.
      if (stood == "-" && (address in at) && at[address] != "-") stood = "starting"
      # Seen as anything but stopped since, even done, so a second prompt in the same turn is news.
      if (stood ~ /^(blocked|error)$/ && (address in at) && at[address] !~ /^(blocked|error|ended|exited|-)$/ && now[address] == was) stood = "working"
      print address, name, was, stood
    }
    FILENAME == ARGV[1] { told[$1] = $2; as[$1] = $3; next }
    FILENAME == ARGV[2] { if ($3 == "turn") turn[$1] = $6 + 0; status[$1] = ($3 == "turn") ? $7 : $3; next }
    FILENAME == ARGV[3] { called[$1] = $2; now[$1] = $3; at[$1] = $4; next }
    { known[$1] = 1; put($1, $2, $3, $4) }
    END { for (a in at) if (!(a in known) && (agents == "" || at[a] != "-")) put(a, called[a], 0, (at[a] == "-") ? "-" : "starting") }' "$1" "$2" "$3" "$before"
}
# go_on <the children now> [agents]: brings the first list up to them, for this run and the next.
go_on() { carry /dev/null /dev/null "$1" "$2" >"$before.new" && mv -f "$before.new" "$before" && keep "$before"; }
# take_up <the children now>: makes the first list, from the first look that worked. It's what the last run left when that was this HQ's (same
# terminal and process, or one hc couldn't name), however long ago, so a child that moved since, while no wait ran or a ghost took its news, shows as moved at once.
# An agent gone since stays in, so a crash between two runs shows as exited, unless HQ ended it; a server that is gone is no news.
# With nothing left, all start from now.
take_up() {
  local last_at last_owner
  [ ! -e "$before.ok" ] || return 0
  if read -r last_at last_owner _ 2>/dev/null <"$handoff" && [ "$last_at" = "$HC_TERMINAL_ID" ] &&
    { [ "$last_owner" = "$owner" ] || [ -z "$owner" ] || [ "$last_owner" = - ]; }; then
    saved_by=$last_owner
    GONE="$(ended_recently ever)" awk 'BEGIN { n = split(ENVIRON["GONE"], all); for (i = 1; i <= n; i++) gone[all[i]] = 1 }
      FILENAME == ARGV[1] { here[$1] = 1; next }
      FNR > 1 && (($1 in here) || (!($1 in gone) && !/ (-|ended)$/))' "$1" "$handoff" >"$before"
    go_on "$1"
  else
    cat "$1" >"$before"
    keep "$before"
  fi
  touch "$before.ok"
}
# A list hc couldn't give is taken at the next check, so a failed hc ls never reads as every child gone, nor as idle.
if children >"$moved.now"; then
  take_up "$moved.now"
  changed "$before" "$moved.now" >"$moved"
  # News hc still holds for a child that moved comes back from a short
  # wait, which ends on its own and so leaves no ghost.
  if [ -s "$moved" ]; then
    hc wait --children any --timeout 2 >"$out" 2>&1
    code=$?
    [ "$(kind)" != news ] || news=1
    touch "$halt"
  fi
fi
# keep_since: leaves the next run the time of the last answer HQ was told of,
# or of this run's start when there was none. Only the Home presses in the
# actual report count as heard. The hourly check looks for the last one per request.
keep_since() {
  local heard="$since"
  [ -d "${answers_told%/*}" ] || return 0
  [ -s "$answers.at" ] && heard=$(cat "$answers.at")
  {
    printf '%s %s %s\n' "$HC_TERMINAL_ID" "$(date +%s)" "$heard"
    {
      [ ! -s "$answers_told" ] || tail -n +2 "$answers_told"
      [ ! -s "$answers.at" ] || jq -r 'select(.home) | [.request,.press] | @tsv' "$answers.new"
    } | tr -d '\r' | awk -F '\t' 'NF == 2 { last[$1] = $0 } END { for (n in last) print last[n] }'
  } >"$answers_told.$$" && mv "$answers_told.$$" "$answers_told"
}
[ -z "$first_run" ] || keep_since

# When HQ stops this task, stop the wait too, though hc 0.1.23 keeps it
# running in the core until its inner timeout. Before the checker starts,
# $watch_pid is empty, and the kill skips it.
# $! is the step under way, known before $step holds it, so a stop just as a
# wait starts can't leave it running to take the next news. What HQ was told by
# the run before is saved already, and all this one found is still to tell.
# Stopped while it notes what it told, those notes go back to what they were,
# since HQ may never read what a stopped run printed.
noting=""
# The other notes a stopped run takes back, each as it was, or gone where there was none.
notes() {
  printf '%s\n' "$errors_told" "$quiet_told" "$today-told" "$reviewed-told"
  [ ! -e "$empty" ] || printf '%s\n' "$autopilot"
}
unnote() {
  local note
  while IFS= read -r note; do
    if [ -f "$made/${note##*/}" ]; then cp -p "$made/${note##*/}" "$note"; else rm -f "$note"; fi
  done < <(notes)
}
trap 'kill "$!" "$watch_pid" 2>/dev/null; rm -f "$can_go" "$can_go.$$"
  [ -z "$noting" ] || { cp "$made/list-was" "$handoff"; cp "$made/answers-were" "$answers_told"; unnote; } 2>/dev/null
  [ ! -e "$made/held" ] || { read -r by _ <"$awake" && [ "$by" != $$ ] || rm -f "$awake"; } 2>/dev/null
  cleanup; exit 143' TERM INT HUP

# Here too, since a wait with nothing at work ends before its first check.
look_loose
look_today

# Beside the wait, so it starts no later for it.
bash "$(dirname "$0")/inbox-check.sh" | tee "$made/inbox" &
inbox_pid=$!

say_can_go

# An answer from between two runs needs no wait. A child that moved then too is
# told beside it below.
[ ! -e "$halt" ] && { answered || [ -n "$(new_closes)" ]; } && touch "$halt"

# A wait started with nothing working looks again for a while, then returns
# idle. A child that moved between runs, or news hc still held for one, is
# reported instead, so a start that already has either skips this.
if [ ! -e "$halt" ] && [ ! -s "$moved" ] && [ -e "$before.ok" ] && ! busy "$moved.now"; then
  quiet_until=$((SECONDS + grace))
  touch "$idle"
  while [ "$SECONDS" -lt "$quiet_until" ]; do
    show_side /dev/null >/dev/null 2>&1
    sleep 2 >/dev/null 2>&1 &
    wait $!
    if answered || [ -n "$(new_closes)" ]; then
      rm -f "$idle"
      touch "$halt"
      break
    fi
    if children >"$moved.now" && busy "$moved.now"; then
      rm -f "$idle"
      break
    fi
  done
  # Herdr can still hold news of a child that crashed before this run, which
  # hc ls no longer lists. A short wait hands it over, as above.
  if [ -e "$idle" ]; then
    hc wait --children any --timeout 2 >"$out" 2>&1
    code=$?
    if [ "$code" = 0 ] && [ "$(kind)" = news ]; then
      rm -f "$idle"
      news=1
    else
      code=0
    fi
    touch "$halt"
  fi
fi

# The checker's output goes nowhere, so a sleep it leaves behind can't hold
# the background task's output open after this script ends. It stops the loop
# itself and ends when HQ is gone, since this script can be killed outright
# with no chance to run its trap.
# It naps five seconds at a time, so once this script is gone it stops the
# wait within seconds, and hq-waits.sh stops counting it.
(
  checks=.checks
  hold_awake "$moved.now"
  show_side "$moved.now"
  while :; do
    waited=0
    while [ "$waited" -lt "$every" ]; do
      chunk=$((every - waited))
      [ "$chunk" -gt 5 ] && chunk=5
      sleep "$chunk" &
      echo $! >"$nap"
      [ -e "$stop" ] && kill $! 2>/dev/null
      wait $!
      [ -e "$stop" ] && exit 0
      kill -0 $$ 2>/dev/null || { end_loop; exit 0; }
      if answered || [ -n "$(new_closes)" ]; then
        end_loop
        exit 0
      fi
      show_side /dev/null
      waited=$((waited + chunk))
    done
    now=$(foreground)
    if [ -n "$owner" ] && [ -n "$now" ] && [ "$now" != "$owner" ]; then
      end_loop
      exit 0
    fi
    if children >"$moved.now"; then
      hold_awake "$moved.now"
      take_up "$moved.now"
      changed "$before" "$moved.now" >"$moved"
      if [ -s "$moved" ]; then
        end_loop
        exit 0
      fi
      go_on "$moved.now" agents
      # The last working child went quiet without news, like one whose
      # background shell ended, so nothing is left to hear. A child that
      # moved during the second look is told as moved instead.
      if quiet_twice "$moved.now"; then
        [ -e "$stop" ] && exit 0
        changed "$before" "$moved.now" >"$moved"
        [ -s "$moved" ] || touch "$idle"
        end_loop
        exit 0
      fi
    fi
    if away; then
      touch "$empty"
      end_loop
      exit 0
    fi
    # It can ask GitHub, so the checks don't wait for it.
    if [ -d "${slow%/*}" ] && [ -z "$(find "$slow-looked" -mmin -10 2>/dev/null)" ] && command -v slow-steps; then
      : >"$slow-looked"
      { slow-steps look >"$slow-new"; [ ! -s "$slow-new" ] || cat "$slow-new" >>"$slow"; rm -f "$slow-new"; } &
    fi
    look_loose
    look_today
    # Its time is taken before the read, so one logged meanwhile is read at the next look.
    if [ "$errors_looked" -nt "$errors" ]; then found=
    else touch "$errors_looked"; found=$(new_errors urgent)
    fi
    gone_quiet "$moved.now" >"$silent"
    in_cloud
    his_own
    if [ -s "$slow" ] || [ -s "$cloud" ] || [ -s "$own" ] || [ -s "$loose" ] || new_today || [ -n "$found" ] || [ -n "$(new_landed)" ] || [ -s "$silent" ]; then
      end_loop
      exit 0
    fi
    say_can_go
  done
) >/dev/null 2>&1 &
watch_pid=$!

# run <file> <command...>: one step of the loop, in the background so the
# checker can stop it and HQ's stop reaches this shell at once.
run() {
  local to="$1" pid
  shift
  # The step notes its own pid, so the checker can stop it even when this shell is
  # killed outright just now. Then it looks at $halt, since a checker that fired
  # before that found no pid to stop. Only the small shell inside asks for the pid,
  # which bash 3.2 can't say itself: were hc started through it, a stop of the whole
  # tree on Windows would lose track of hc and leave it running.
  (
    sh -c 'echo $PPID >"$0"; [ ! -e "$1" ]' "$step" "$halt" || exit 1
    exec "$@"
  ) >"$to" 2>&1 &
  pid=$!
  wait "$pid"
}
deadline=$((SECONDS + total))
while [ ! -e "$halt" ]; do
  left=$((deadline - SECONDS))
  if [ "$left" -le 0 ] && only_asking; then
    deadline=$((SECONDS + total))
    continue
  fi
  if [ "$left" -le 0 ]; then
    # The deadline fell in a pause after an idle return, so it is reported
    # the way a wait that timed out reports it.
    jq -c '.reason = "timeout" | .ended = false' <"$out" >"$out.end" 2>/dev/null && mv "$out.end" "$out"
    news=1
    break
  fi
  [ "$left" -lt "$inner" ] && this=$left || this=$inner
  run "$out" hc wait --children any --timeout "$this"
  code=$?
  what=$(kind)
  # News that lands as the checker fires was marked seen, so it is kept.
  if [ -e "$halt" ]; then
    [ "$code" = 0 ] && [ "$what" = news ] && news=1
    break
  fi
  case "$what" in
    timeout) [ "$SECONDS" -ge "$deadline" ] && ! only_asking && { news=1; break; } ;;
    ended) ;;
    # hc can say it again until HQ takes the message, so this doesn't spin.
    message) run /dev/null sleep "$confirm" ;;
    idle)
      # hc says nothing works; a child that moved is still told as moved,
      # and with none working the wait returns idle. With no first list yet,
      # nobody can say what is left to tell, so the checker has to look first.
      if [ -e "$before.ok" ] && children >"$moved.main"; then
        changed "$before" "$moved.main" >"$moved.main.diff"
        if [ ! -s "$moved.main.diff" ] && quiet_twice "$moved.main"; then
          changed "$before" "$moved.main" >"$moved.main.diff"
          [ -s "$moved.main.diff" ] || touch "$idle"
        fi
        if [ -s "$moved.main.diff" ]; then
          mv "$moved.main.diff" "$moved"
          break
        fi
        [ -e "$idle" ] && break
      fi
      [ "$left" -lt "$every" ] && pause=$left || pause=$every
      run /dev/null sleep "$pause"
      ;;
    *) news=1; break ;;
  esac
done
rm -f "$out.end" "$moved.main.diff"

# A check already under way is let finish, since it writes the lists read
# below: only the checker's sleep is cut short.
touch "$stop"
kill "$(cat "$nap")" 2>/dev/null
wait "$watch_pid"

# It can take a few seconds, so all that's told is looked at after it.
wait "$inbox_pid"

# What hc's news names. An answer says nothing of its worker's turn, and has its own time in keep_since.
: >"$moved.told"
[ -n "$news" ] && tr -d '\r' <"$out" | jq -r 'select(.reason != "timeout") | .children[]? | select(.ended != false) | "\(.terminal) \(.turn // "-") \(.status // "-")"' 2>/dev/null | tr -d '\r' >"$moved.told"
# Only now has the checker finished writing moves. It can see the same turn
# as either wait, even when the short wait already had the news at startup.
# A child can still end another turn, block, fail or exit after that news. An exit hc already
# reported has no status ("-").
if [ -s "$moved.told" ] && [ -s "$moved" ]; then
  awk 'FILENAME == ARGV[1] { told[$1] = $3; turn[$1] = $2; next }
    !($1 in told) || (told[$1] != "-" && (($3 == "turn" && $6 + 0 > turn[$1] + 0) || ($NF ~ /^(blocked|error|ended|exited)$/ && told[$1] != $NF)))' "$moved.told" "$moved" >"$moved.main" &&
    mv "$moved.main" "$moved"
fi
shown=$(show_side "$moved.now" last 2>&1)
say_can_go ended
# The last look, after everything slow. HQ starts no new wait once none works, so what this leaves out may never be told: it's tried three
# times, and all that HQ wouldn't know after what's about to be printed is told too, of the same worker as well. With nothing to tell it's
# tried as long as a check is apart, or HQ would be woken every few seconds while hc is down.
listed="" looks=3
[ -s "$moved.told" ] || [ -s "$moved" ] || [ -s "$answers" ] || [ "$every" -le $((3 * confirm)) ] || looks=$((every / confirm))
while :; do
  if children >"$moved.now"; then listed=1; break; fi
  looks=$((looks - 1))
  [ "$looks" -gt 0 ] || break
  sleep "$confirm" >/dev/null 2>&1 & wait $!
done
if [ -n "$listed" ]; then
  take_up "$moved.now"
  carry "$moved.told" "$moved" "$moved.now" >"$moved.main"
  changed "$moved.main" "$moved.now" >"$moved.main.diff"
  cat "$moved.main.diff" >>"$moved"
fi
# And for an answer. Docs drops the question a moment before it writes mine, and the second look at the children, a few seconds on, leaves
# it time. One found before is read again, with what came since.
if [ -s "$answers" ]; then
  mv "$answers" "$answers.was"
  : >"$answers"
  touch -t 200001010000 "$looked"
  answered || mv "$answers.was" "$answers"
else answered
fi

# First all of it is printed, and only then is it noted as told. A copy of it is for news.mjs.
exec 3>&1 >"$made/said" || exit 1
[ -n "$news" ] && cat "$out"
if [ -s "$answers" ]; then
  echo "reason: answered"
  cat "$answers"
  code=0
fi
if [ -s "$moved" ]; then
  echo "reason: moved"
  cat "$moved"
  code=0
fi
: >"$made/closes-at"
closed=$(new_closes)
if [ -n "$closed" ]; then
  echo "reason: close"
  printf '%s\n' "$closed"
  code=0
fi
if [ -e "$empty" ]; then
  echo "reason: away"
  code=0
fi
[ -z "$shown" ] || printf '%s\n' "$shown"
for reason in slow cloud own loose; do
  if [ -s "${slow%/*}/$reason" ] && mv "${slow%/*}/$reason" "${slow%/*}/$reason-now"; then
    echo "reason: $reason"
    cat "${slow%/*}/$reason-now"
    code=0
  fi
done
day=""
if new_today; then
  day=1
  echo "reason: today"
  cat "$today"
  code=0
fi
landed=$(new_landed)
if [ -n "$landed" ]; then
  echo "reason: landed"
  printf '%s\n' "$landed"
  code=0
fi
failed=$(new_errors)
if [ -n "$failed" ]; then
  echo "reason: error"
  printf '%s\n' "$failed" | cut -f2-
  echo "All of them, with their traces: $errors"
  code=0
fi
if [ -s "$silent" ]; then
  echo "reason: quiet"
  cut -f2- "$silent"
  code=0
fi
if [ -z "$listed" ]; then
  echo "reason: again"
  echo "hc couldn't list the workers just now, so news of one may be left out. Start the next wait, whoever works."
elif [ -e "$idle" ] && [ -z "$news" ] && [ ! -s "$moved" ] && [ ! -s "$answers" ]; then
  if works "$moved.now"; then
    echo "reason: again"
    echo "All were quiet, and one went back to work just now. Start the next wait."
  else echo "reason: idle"
  fi
  code=0
fi

exec >&3 3>&-
cat "$made/said" || { cleanup; exit 1; }
if [ -d "${handoff%/*}" ]; then
  cat "$made/inbox" "$made/said" >"${wait_said%/*}/.${wait_said##*/}" && mv -f "${wait_said%/*}/.${wait_said##*/}" "$wait_said" || { cleanup; exit 1; }
  # A session that never runs news.mjs leaves no pile.
  find "${handoff%/*}" -maxdepth 1 \( -name 'wait-said-*' -o -name '.wait-said-*' \) -mtime +2 -exec rm -f {} +
fi
# All of it is out, so now it's noted as told.
cp "$handoff" "$made/list-was" 2>/dev/null
cp "$answers_told" "$made/answers-were" 2>/dev/null
# A note's age decides when Today and the next review are due.
while IFS= read -r note; do cp -p "$note" "$made/${note##*/}" 2>/dev/null; done < <(notes)
noting=1
[ ! -e "$before.ok" ] || { carry "$moved.told" "$moved" "$moved.now" >"$before.new" && keep "$before.new"; }
keep_since
[ ! -e "$empty" ] || printf '%s\nby itself\n' "$(date +%s)" >"$autopilot"
[ -z "$day" ] || : >"$today-told"
[ -z "$landed" ] || : >"$reviewed-told"
[ -z "$failed" ] || { { tail -n 200 "$errors_told" 2>/dev/null; printf '%s\n' "$failed" | cut -f1; } >"$errors_told.new" && mv "$errors_told.new" "$errors_told"; }
[ ! -s "$silent" ] || { { tail -n 200 "$quiet_told" 2>/dev/null; cut -f1 "$silent"; } >"$quiet_told.new" && mv "$quiet_told.new" "$quiet_told"; }
# One step for the rest, since from here a stop would come after the end.
trap '' TERM INT HUP
[ -z "$day" ] || rm -f "$today"
[ ! -e "$made/held" ] || echo "$$ rest" >"$awake"
if [ -n "$closed" ]; then
  # With those told before and still there, by name. One that came since the look isn't among them.
  { cat "$closes_told" 2>/dev/null; printf '%s\n' "$closed" | sed 's/: .*//'; } | sort -u | while IFS= read -r name; do
    [ ! -e "$closes/$name.md" ] || echo "$name"
  done >"$closes_told.new" && touch -r "$made/closes-at" "$closes_told.new" && mv -f "$closes_told.new" "$closes_told"
fi
rm -rf "$slow-now" "$cloud-now" "$own-now" "$loose-now" "${made:?}"
exit "$code"
