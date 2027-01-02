#!/usr/bin/env bash
# hq's pick-up snapshot: the read-only checks pickup.md needs, in one run of
# about 30 lines plus the board's handoff note, in place of a tool call per
# check. It only reads, and notes which of my own sessions it named, but for one
# thing: ended sessions still called hq are renamed (quit.sh --old-hqs). Written for
# Tommy's machines: Windows Git Bash first, with macOS and Linux where cheap.
[ -n "$HC_TERMINAL_ID" ] || { echo "pickup: HC_TERMINAL_ID is not set, so there is no hq" >&2; exit 1; }
# Without it a failed hc would hide behind tr and read as nothing running.
set -o pipefail
here="$(cd "$(dirname "$0")" && pwd)"
state="$HOME/.local/state/hq"
if [ -d "$state" ]; then
  node "$here/tool-health.mjs" start "$state" </dev/null >/dev/null 2>&1 &
  # In a terminal of its own, since each takes a while and this run ends first.
  bash=$BASH script="$here/quit.sh"
  [ -z "$WINDIR" ] || { bash=$(cygpath -m "$BASH") script=$(cygpath -m "$script"); }
  MSYS_NO_PATHCONV=1 hc run --bg --json --no-parent --no-notify --rm "$bash" "$script" --old-hqs >/dev/null 2>&1 </dev/null
fi
board="$state/board.md"

terminals=$(hc ls --json | tr -d '\r') || { echo "pickup: hc ls failed" >&2; exit 1; }
me=$(hc get "$HC_TERMINAL_ID" --json | tr -d '\r')
label() { hc get "$1" --json 2>/dev/null | jq -r --arg k "$2" '.labels[$k] // empty' | tr -d '\r'; }

# A folder outside my code ones is private, so it's never printed.
code_folder='def code_folder: gsub("\\\\"; "/") | select(test("^([A-Za-z]:)?/(Users|home)/[^/]+/(Developer|[.]herdr/worktrees)(/|$)"; "i") and (test("/[.][.](/|$)") | not));'

echo "== You"
session="unknown"
live=$(claude agents --json 2>/dev/null | tr -d '\r')
if [ -n "$CLAUDE_PID" ]; then
  session=$(printf '%s' "$live" | jq -r --arg p "$CLAUDE_PID" '.[] | select((.pid | tostring) == $p) | .name // "none"' | tr -d '\r')
fi
printf '%s, tc.agent=%s, session name %s, context %s\n' "$HC_TERMINAL_ID" \
  "$(printf '%s' "$me" | jq -r '.labels["tc.agent"] // "none"')" "${session:-unknown}" \
  "$(printf '%s' "$me" | jq -r '.labels.ctxhigh // .labels.ctx // "unknown"')"

# Messages go by name, so with two sessions named hq one can reach the wrong HQ.
printf '%s' "$live" | jq -r --arg p "$CLAUDE_PID" '.[] | select(.name == "hq" and (.pid | tostring) != $p)
  | "Another live session is named hq too (process \(.pid)), so a message to hq can reach either one. Tell the user in your first sentence, and see step 1 of pickup.md."' 2>/dev/null

# Autopilot outlives a compaction and the HQ that turned it on.
if [ -s "$state/autopilot" ]; then
  since=$(tr -dc '0-9' <"$state/autopilot")
  echo "Autopilot has been on since $(date -d "@$since" '+%I:%M%p' 2>/dev/null || date -r "$since" '+%I:%M%p'). Read autopilot.md."
fi

echo "== Other terminals labeled hq or hq-retired"
others=$(for l in hq hq-retired; do
  hc ls --label "tc.agent=$l" --json 2>/dev/null |
    jq -r --arg me "$HC_TERMINAL_ID" --arg l "$l" '.terminals[] | select(.address != $me) | "\(.address) \($l), status \(.status // "none")"'
done | tr -d '\r')
echo "${others:-none}"

echo "== Board"
if [ -f "$board" ]; then
  needs=$(awk '/^## / { on = ($0 == "## Needs you") } on && /^- / && !/Nothing open/' "$board" | wc -l | tr -d ' ')
  workers=$(awk '/^## / { on = ($0 == "## Workers") } on && /^- /' "$board" | wc -l | tr -d ' ')
  printf '%s lines, %s under Needs you, %s worker lines\n' "$(wc -l <"$board" | tr -d ' ')" "$needs" "$workers"
  # The handoff note a cleared HQ left, so the first turn needs no read of
  # the board to act on it.
  handoff=$(tr -d '\r' <"$board" | awk '/^## / { on = ($0 ~ /^## Handoff/) } on')
  [ -n "$handoff" ] && printf '%s\n' "$handoff"
else
  echo "no board yet"
fi

# What was only said in chat, which a cleared or crashed HQ never wrote down.
echo "== What Tommy told the last HQ"
chat=$(node "$here/last-chat.mjs" "$(printf '%s' "$live" | jq -r --arg p "$CLAUDE_PID" '.[] | select((.pid | tostring) == $p) | .sessionId // empty' 2>/dev/null | tr -d '\r')" 2>&1 | tr -d '\r')
echo "${chat:-none}"

echo "== Schedule"
node "$here/schedule.mjs" 2>&1 | tr -d '\r'

echo "== Inbox against the board"
mismatched=$(bash "$here/inbox-check.sh")
echo "${mismatched:-nothing to report}"

echo "== Pushes to main that CI failed today or yesterday and hasn't passed since"
if command -v activity >/dev/null 2>&1; then
  yesterday=$(date -d yesterday +%F 2>/dev/null || date -v-1d +%F 2>/dev/null)
  failed=$( { activity --json; [ -n "$yesterday" ] && activity --json "$yesterday"; } 2>/dev/null | tr -d '\r' |
    jq -r 'select(.kind == "wrong" and (.id | startswith("failed-")) and (.fixed | not))
      | "\(.title), by \(.by // "" | if . == "" then "an unnamed session" else . end): \(.more | split("\n")[0]) \(.links // [] | last // "")"')
  echo "${failed:-none}"
else
  echo "no activity log on this machine"
fi

echo "== Slower than usual today"
slower=$(slow-steps look all 2>/dev/null)
echo "${slower:-none}"

echo "== Close files"
# The names of the live sessions: an hc name, or for one an earlier HQ picked up,
# its label. A close of theirs is worth reading with no board line. A child of
# this HQ isn't asked for its label, for the reason given below. One that can't
# be told leaves a ? here, and then no close is called untracked.
# Each case pattern has its opening bracket, since bash 3.2 would otherwise end
# the substitution at the closing one.
live=$(printf '%s' "$terminals" | jq -r --arg me "$HC_TERMINAL_ID" '.terminals[]
  | select(.address != $me and .status != null and (.state // "live") == "live")
  | .name // (if .parent == $me then empty else "?\(.address)" end)' | tr -d '\r' | while IFS= read -r name; do
  case "$name" in (\?*) label "${name#?}" tc.agent || echo "?" ;; (*) printf '%s\n' "$name" ;; esac
done)
# The names board lines start with. Both lists are asked about in the shell, since
# a grep and a basename for each of a few hundred closes took 16 seconds on Windows.
on_board=$([ -f "$board" ] && tr -d '\r' <"$board" | awk '/^- [^ :(]+[ :(]/ { sub(/^- /, ""); sub(/[ :(].*/, ""); print }')
has_line() { case $'\n'"$1"$'\n' in *$'\n'"$2"$'\n'*) ;; *) return 1 ;; esac; }
found=""
for f in "$state"/closes/*.md; do
  [ -f "$f" ] || continue
  name=${f##*/} name=${name%.md}
  if has_line "$on_board" "$name"; then
    found="$found $name (tracked)"
  elif has_line "$live" "$name"; then
    found="$found $name (live with no board line: read it)"
  elif has_line "$live" "?"; then
    found="$found $name (a live session's name couldn't be read, so leave it)"
  else
    found="$found $name (untracked: read it)"
  fi
done
echo "${found# }" | sed 's/^$/none/'
seen=""
for f in "$state"/closes/seen/*.md; do
  [ -f "$f" ] || continue
  name=${f##*/} name=${name%.md}
  has_line "$on_board" "$name" || has_line "$live" "$name" || seen="$seen $name"
done
[ -z "$seen" ] || has_line "$live" "?" || echo "seen/ holds closes of untracked workers (archive):$seen"

echo "== Live agents other than you and Tommy's own"
# hc names a server's program, like pnpm, as its agent, so an agent is told as
# busy.jq tells one: by its status, or by name in its first seconds.
agents=$(printf '%s' "$terminals" | jq -r --arg me "$HC_TERMINAL_ID" "$code_folder"'
  (.terminals | map({(.address): .}) | add) as $all
  | def top: . as $k | if .address != $me and .parent and $all[.parent] then $all[.parent] | top else $k end;
  .terminals[] | select(.address != $me and (.status != null or (.agent // "" | test("^(claude|opencode|codex)"))))
  | [.address, (.name // "-"), .agent, (.status // "none"), (if .parent == $me then "child" else "not yours" end),
     (top | if .parent or .address == $me then "-" else .address end), ((.cwd // "") | code_folder // "-")] | @tsv')
count=0
shown=0
while IFS=$'\t' read -r address name agent status owner top cwd; do
  [ -n "$address" ] || continue
  count=$((count + 1))
  # One I started myself, and any helper of its, is mine, so own-sessions.mjs alone names it, below. HQ's have a goal.
  if [ "$top" != - ]; then
    whose=$(hc get "$top" --json 2>/dev/null | jq -r 'if .labels["tc.goal"] or (.labels["tc.agent"] // "" | test("^hq")) then "hq" else "mine" end' | tr -d '\r')
    [ "$whose" != mine ] || continue
  fi
  branch=$(git -C "$cwd" branch --show-current 2>/dev/null)
  # hc get marks a child's news seen, which would keep a worker that finished
  # around a /clear from waking the new HQ's wait, so a child, which carries
  # the hc name HQ gave it, isn't asked for its label.
  if [ "$owner" = child ]; then tag="(child)"; else tag=$(label "$address" tc.agent); fi
  shown=$((shown + 1))
  printf '%s %s, tc.agent=%s, %s %s, %s, %s%s\n' "$address" "$name" "$tag" \
    "$agent" "$status" "$owner" "${cwd##*/}" "${branch:+@$branch}"
done <<EOF
$agents
EOF
[ "$shown" -gt 0 ] || echo "none"

echo "== Sessions Tommy started himself"
own=$(node "$here/own-sessions.mjs" list 2>&1 | tr -d '\r')
echo "${own:-none}"

echo "== Background waits"
root=$(printf '%s' "$me" | jq -r '.foreground.pid // empty')
waits=$( [ -n "$root" ] && bash "$here/hq-waits.sh" "$root" 2>/dev/null)
echo "${waits:-unknown} hc wait --children under you"

echo "== Your open PRs in repos a worker line names"
prs=$(gh search prs --author=@me --state=open --json url,title --limit 20 \
  --jq '.[] | "\(.url) \(.title)"' 2>/dev/null | tr -d '\r') || prs="lookup failed"
if [ "$prs" = "lookup failed" ]; then
  echo "$prs"
else
  # Whole links only, so .../pull/1 doesn't read as carried by .../pull/12.
  board_prs=$([ -f "$board" ] && grep -oE 'https://[^[:space:])]+/pull/[0-9]+' "$board")
  # Lowercased because Git Bash's grep 3.0 aborts on -i.
  worker_lines=$([ -f "$board" ] && awk '/^## / { on = ($0 == "## Workers") } on' "$board" |
    tr -d '\r' | tr '[:upper:]' '[:lower:]')
  # A PR in a repo no worker line names isn't HQ's to raise, so it is left out.
  shown=$(printf '%s\n' "$prs" | while IFS= read -r line; do
    [ -n "$line" ] || continue
    url=${line%% *}
    repo=$(printf '%s' "$url" | cut -d/ -f5 | tr '[:upper:]' '[:lower:]')
    if printf '%s\n' "$board_prs" | grep -qxF "$url"; then echo "$line"
    elif printf '%s\n' "$worker_lines" | grep -qF -e ": $repo," -e "/$repo,"; then echo "$line (no board line)"
    fi
  done)
  echo "${shown:-none}"
fi

echo "== Machine"
free_gb=$(df -Pk "$HOME" 2>/dev/null | awk 'NR == 2 { print int($4 / 1048576) }')
case "$(uname -s)" in
  # Git Bash's own copy of what Windows counts as free, with no PowerShell to start.
  MINGW* | MSYS* | CYGWIN*) memory_gb=$(awk '/^MemFree:/ { print int($2 / 1048576) }' /proc/meminfo) ;;
  # What can be had without swapping, as psutil counts it on a Mac.
  Darwin) memory_gb=$(vm_stat | awk '
    /page size of/ { for (i = 1; i < NF; i++) if ($i == "of") size = $(i + 1) }
    /^Pages (free|inactive|speculative):/ { pages += $NF }
    END { print int(pages * size / 1073741824) }') ;;
  Linux) memory_gb=$(awk '/^MemAvailable:/ { print int($2 / 1048576) }' /proc/meminfo) ;;
esac
line="$count live agents, ${free_gb:-?} GB disk free, ${memory_gb:-?} GB memory free"
[ "$count" -gt 8 ] && line="$line. Over eight agents: check the load before starting more, as dispatch.md says"
[ -n "$free_gb" ] && [ "$free_gb" -lt 30 ] && line="$line. Disk under 30 GB: tell Tommy"
echo "$line"
