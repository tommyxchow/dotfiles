# The random days themselves, shared by the hq-wait-random suites, which each run some of the seeds
# in $parts: made-up workers finish, stop at a prompt, fail, crash and go on, and Tommy answers them, while waits return, are
# stopped, are ended outright, can't list the workers or learn who HQ is, and find an old list.
. "$(dirname "$0")/../../../../.github/no-runaway.sh" watch "$@" || exit 1
. "$(dirname "$0")/hq-wait.fixture.sh" || exit 1
reset
RANDOM=$1
export HQ_WAIT_TOTAL=600
touch "$stub/keep-last"

# Workers a, b and c. One is working, done, blocked, error or gone. $owed says what HQ hasn't been told of it, and $unseen that no
# wait has listed it since it was started or HQ answered it. $asked holds the answers of Tommy's that HQ hasn't heard.
addresses=(t7a t7b t7c) turns=(0 0 0) states=(working working working) owed=("" "" "") unseen=(1 1 1) asked=()
steps=0 answers=0 wrapper=""
diary="$tmp/diary-$1"
note() { echo "$*" >>"$diary"; }
die() { echo "FAIL  seed $part: $1"; sed 's/^/        /' "$diary"; [ ! -s "$tmp/out" ] || sed 's/^/        said: /' "$tmp/out"; stop_wait KILL; exit 1; }

publish() {
  local i busy=false rows=""
  for i in 0 1 2; do
    [ -z "${owed[i]}" ] || busy=true
    case "${states[i]}" in gone) continue ;; working | blocked) busy=true ;; esac
    rows="$rows,{\"address\":\"${addresses[i]}\",\"name\":\"w$i\",\"agent\":\"claude-code\",\"parent\":\"t4r\",\"state\":\"live\",\"status\":\"${states[i]}\",\"turn\":${turns[i]}}"
  done
  echo "{\"busy\":$busy,\"terminals\":[{\"address\":\"t4r\",\"state\":\"live\",\"status\":\"done\",\"turn\":9}$rows]}" >"$stub/ls.new"
  mv -f "$stub/ls.new" "$stub/ls"
}
# news <worker> <status>: hc says so once, unless a stopped wait took it, as one in four here. Not where only hc can know: before the first
# wait has listed anyone, and for one no wait has listed since it was started or answered.
news() {
  local entry before=""
  [ $((RANDOM % 4)) != 0 ] || [ -n "${unseen[$1]}" ] || { note "  (nobody hears hc say it)"; return; }
  if [ "$2" = exit ]; then entry="{\"ended\":true,\"exit_code\":1,\"reason\":\"exit\",\"status\":null,\"terminal\":\"${addresses[$1]}\",\"turn\":${turns[$1]}}"
  else entry="{\"ended\":true,\"exit_code\":null,\"reason\":\"status\",\"status\":\"$2\",\"terminal\":\"${addresses[$1]}\",\"turn\":${turns[$1]}}"; fi
  if mv "$stub/news" "$stub/news.was" 2>/dev/null; then before=$(sed 's/^{"children":\[//; s/\],"ended":true,"reason":"children"}$/,/' "$stub/news.was"); fi
  touch "$stub/news-once"
  echo "{\"children\":[$before$entry],\"ended\":true,\"reason\":\"children\"}" >"$stub/news.new"
  mv -f "$stub/news.new" "$stub/news"
}
# act <worker>: something that can happen to it now, or to a session Tommy started himself, or to hc.
act() {
  local i=$1 said
  if [ $((RANDOM % 8)) = 0 ]; then
    answers=$((answers + 1)) said="Mine $answers."
    asked+=("$said")
    echo "$said" >>"$state/own"
    note "a session of Tommy's own: $said"
  fi
  if [ $((RANDOM % 6)) = 0 ]; then echo $((RANDOM % 2 + 1)) >"$stub/ls-fail"; note "hc can't list the workers for a moment"; fi
  if [ "${states[i]}" != gone ] && [ $((RANDOM % 4)) = 0 ]; then
    answers=$((answers + 1)) said="Question $answers?"
    asked+=("$said")
    jq -nc --arg to "${addresses[i]}" --arg title "$said" 'now as $at | {id: "x", kind: "decided", title: "Said", answers: [{id: "12", pick: "a", $title, $to}],
      at: "\($at | floor | todate | rtrimstr("Z")).\("00\($at * 1000 % 1000 | floor)"[-3:])Z"}' >>"$log/$(date +%Y-%m-%d).jsonl"
    note "Tommy answers w$i: $said"
    return
  fi
  case "${states[i]}" in
    working)
      case $((RANDOM % 8)) in
        0 | 1 | 2) said=finish; turns[i]=$((turns[i] + 1)); owed[i]=$said states[i]=done; publish; news "$i" "done" ;;
        3) said=prompt; owed[i]=$said states[i]=blocked; publish; news "$i" blocked ;;
        4) said=error; owed[i]=$said states[i]=error; publish; news "$i" error ;;
        5) said=crash; owed[i]=$said states[i]=gone; publish; news "$i" exit ;;
        *) return ;;
      esac ;;
    # One woken by its own work, whose last turn HQ may not have heard of.
    done) said="goes on by itself"; states[i]=working; publish ;;
    *) return ;;
  esac
  note "w$i $said, turn ${turns[i]}"
}
# News of one no wait has listed is lost with a run that's ended as it says it, so that's called off.
start_worker() { rm -f "$stub/end-at"; states[$1]=working turns[$1]=0 addresses[$1]="${addresses[$1]}x" unseen[$1]=1; note "HQ starts a new w$1"; publish; }

# Stopped the moment it starts, it would otherwise run this file's own clean-up.
start_wait() {
  local how=""
  rm -f "$stub/hc.pid" "$stub/end-at" "$stub/bin/cat" "$stub/ls-fail" "$stub/fg"
  if [ $((RANDOM % 5)) = 0 ]; then echo '""' >"$stub/fg"; (within 30 started; rm -f "$stub/fg") >/dev/null 2>&1 & how="$how, hc can't name HQ"; fi
  if [ $((RANDOM % 4)) = 0 ]; then echo $((RANDOM % 3 + 1)) >"$stub/ls-fail"; how="$how, hc can't list the workers $(cat "$stub/ls-fail") times"; fi
  # What the last run left, as it would be a day and more later.
  if [ $((RANDOM % 4)) = 0 ]; then
    for file in "$handoff" "$state/answers-told"; do
      [ ! -f "$file" ] || { awk -v file="$file" 'FNR == 1 { if (file ~ /children$/ && NF > 2) $3 -= 100000; if (file !~ /children$/) $2 -= 100000 } { print }' "$file" >"$file.old"; mv -f "$file.old" "$file"; }
    done
    [ ! -f "$state/ended" ] || { awk '{ print $1, $2 - 100000 }' "$state/ended" >"$state/ended.old"; mv -f "$state/ended.old" "$state/ended"; }
    how="$how, a day later"
  fi
  # Ended as it's about to say something, unless that's news only hc could know.
  if [ $((RANDOM % 4)) = 0 ] && ! only_hc_knows; then
    case $((RANDOM % 3)) in 0) end_at KILL '"children":[' ;; 1) end_at KILL ': ' ;; *) end_at TERM ': ' ;; esac
    how="$how, to be ended as it speaks ($(cat "$stub/end-at"))"
  fi
  (trap - EXIT; exec bash "$hq/hq-wait.sh") >"$tmp/out" 2>"$tmp/errors" & wrapper=$!
  note "the wait starts$how"
}
only_hc_knows() { local i; for i in 0 1 2; do [ -z "${unseen[i]}" ] || return 0; done; return 1; }
# stop_wait <signal>: HQ hears nothing of one that was stopped, and what one ended outright had printed.
stop_wait() {
  local code
  [ -n "$wrapper" ] || return 0
  kill -"$1" "$wrapper" 2>/dev/null
  wait "$wrapper" 2>/dev/null
  code=$?
  wrapper=""
  note "it's ended by $1 ($code)"
  [ "$code" = 143 ] || heard
}
is_owed() { [ -n "${owed[0]}${owed[1]}${owed[2]}" ] || [ "${#asked[@]}" != 0 ]; }
unsaid() { echo "${owed[*]} ${asked[*]}"; }
# heard: what of all that's owed the output says.
heard() {
  local i said one left=()
  for i in 0 1 2; do
    said=$(grep -oE "\"status\":(\"[a-z]*\"|null),\"terminal\":\"${addresses[i]}\",\"turn\":[0-9]+|^${addresses[i]} w$i: .*" "$tmp/out") || continue
    case "${owed[i]}" in
      finish) [ "$(grep -oE '[0-9]+(, [a-z]+)?$' <<<"$said" | grep -oE '^[0-9]+' | sort -n | tail -n 1)" -ge "${turns[i]}" ] 2>/dev/null || continue ;;
      prompt) grep -q blocked <<<"$said" || continue ;;
      error) grep -q error <<<"$said" || continue ;;
      crash) grep -qE 'null|exited|ended' <<<"$said" || continue ;;
    esac
    owed[i]=""
  done
  for one in "${asked[@]}"; do grep -qF "$one" "$tmp/out" || left+=("$one"); done
  asked=("${left[@]}")
}
# hear: HQ reads what the wait returned, and does something about each worker it names.
hear() {
  local i code
  wait "$wrapper" 2>/dev/null
  code=$?
  wrapper=""
  note "it returns ($code): $(tr '\n' ' ' <"$tmp/out" | cut -c1-300)"
  [ "$code" = 143 ] && return
  if grep -q '^reason: idle$' "$tmp/out" && grep -q '"busy":true' "$stub/last-ls"; then die "idle, with one at work or unsaid: $(unsaid)"; fi
  heard
  # Its last look lists everyone, unless hc couldn't.
  grep -q '^reason: again$' "$tmp/out" || [ "$code" = 137 ] || unseen=("" "" "")
  for i in 0 1 2; do
    grep -qE "\"terminal\":\"${addresses[i]}\"|^${addresses[i]} w$i: " "$tmp/out" && [ -z "${owed[i]}" ] || continue
    case "${states[i]}" in
      gone) start_worker "$i" ;;
      "done" | blocked | error)
        case $((RANDOM % 4)) in
          0) note "HQ leaves w$i as it is" ;;
          1) [ "${#asked[@]}" = 0 ] || continue
            end_on_purpose "${addresses[i]}"; states[i]=gone; note "HQ ends w$i" ;;
          *) states[i]=working unseen[i]=1; note "HQ answers w$i" ;;
        esac ;;
    esac
  done
  publish
}
returned() { gone "$wrapper"; }
# One with news at hand can be over before it ever starts hc, and waiting for that start sat out the whole deadline.
started_or_returned() { started || returned; }
# Two whole looks, or its end.
looked() {
  local failing=""
  [ ! -e "$stub/ls-fail" ] || failing=1
  count_lines "$stub/checks"
  within 60 looked_or_gone "$((count + 3))" || die "it stopped looking"
  returned || [ -n "$failing" ] || unseen=("" "" "")
}

publish
# HQ's first wait, since no wait can tell what came before that.
(trap - EXIT; exec bash "$hq/hq-wait.sh") >"$tmp/out" 2>"$tmp/errors" & wrapper=$!
within 30 started
looked
stop_wait TERM
while [ "$steps" -lt "${STEPS:-6}" ]; do
  steps=$((steps + 1))
  # Something can happen with no wait running, and HQ's own turn takes a while.
  [ $((RANDOM % 3)) != 0 ] || act $((RANDOM % 3))
  if ! grep -q '"busy":true' "$stub/ls"; then
    i=$((RANDOM % 3))
    if [ "${states[i]}" = gone ]; then start_worker "$i"; else states[i]=working unseen[i]=1; note "Tommy gives w$i more"; publish; fi
  fi
  start_wait
  # Up to four things happen while it waits, close together or far apart.
  for _ in 1 2 3 4; do
    [ $((RANDOM % 3)) = 0 ] || within 30 started_or_returned || die "it never started"
    i=$((RANDOM % 3))
    if [ "${states[i]}" = gone ] && [ -z "${owed[i]}" ] && [ $((RANDOM % 2)) = 0 ]; then start_worker "$i"; fi
    act "$i"
    if [ $((RANDOM % 2)) = 0 ] || is_owed; then looked; fi
    ! returned || break
    if [ $((RANDOM % 6)) = 0 ] && ! only_hc_knows; then
      if [ $((RANDOM % 2)) = 0 ]; then stop_wait TERM; else stop_wait KILL; fi
      start_wait
    fi
  done
  if is_owed || ! grep -q '"busy":true' "$stub/ls"; then
    within 60 returned || die "unsaid: $(unsaid)"
  fi
  if returned; then hear; elif only_hc_knows; then stop_wait TERM; else stop_wait KILL; fi
  # What one return leaves out, or one that was ended, the next has to say.
  for _ in 1 2 3 4; do
    is_owed || break
    start_wait
    within 60 returned || die "unsaid: $(unsaid)"
    hear
  done
  ! is_owed || die "unsaid after four more returns: $(unsaid)"
done
echo "$(basename "$0") $part: all passed"
