#!/usr/bin/env bash
# Claude Code Stop hook for hq. When HQ ends a turn, it passes on what
# reminders.sh prints: the workers working, blocked, or starting while no
# background `hc wait --children` runs, so none finishes unnoticed, and any
# close file left unread by a worker no longer working, which is how a worker
# that finished with no wait running still reaches HQ. It also names a worker
# whose close was read but whose session still sits open, with why
# finished-workers.sh --apply kept it. And it names each question in HQ's Next
# block that the sidebar's Inbox can't show, or shows with no reason under the
# pick, since four sat elsewhere on the board unseen (2026-12-22). And once a
# day it says when a retro is due. With every worker idle and none of those, it
# says nothing, since HQ then runs no wait and its row in Herdr goes quiet.
# Quiet in every other session. It adds at most one continuation a turn, since
# it stays quiet when stop_hook_active is set, and it always exits 0, since a
# Stop hook that exits 2 keeps Claude working. settings.json runs it; portable
# to Git Bash and bash 3.2 on macOS.
[ -n "$HC_TERMINAL_ID" ] || { cat >/dev/null; exit 0; }
# One labeled hq in a private test window (herdr-app/try.sh) isn't the real HQ.
case "${HC_SESSION:-}" in try-*) exit 0 ;; esac
# Every session in Herdr runs this, so it notes for slow-steps when the end of a turn got slow.
trap '[ "$SECONDS" -lt 3 ] || [ ! -d "$HOME/.local/state/slow-steps" ] || date "+%s $SECONDS hooks" >>"$HOME/.local/state/slow-steps/$(date +%Y-%m)"' EXIT
# Every session runs this at each turn's end, so one that isn't HQ is told apart
# with one jq. It reads the terminal, then what Claude Code sent, or the
# terminal alone when that can't be read.
who='"\(.[0].labels["tc.agent"] == "hq") \(.[1].stop_hook_active // false) \(.[0].foreground.pid // "")"'
terminal() { hc get "$HC_TERMINAL_ID" --json 2>/dev/null || echo null; }
input=$(cat)
read -r is_hq active root <<<"$({ terminal; printf '%s' "$input"; } | jq -rs "$who" 2>/dev/null || terminal | jq -rs "$who" 2>/dev/null)"
[ "$is_hq" = true ] && [ "${active%$'\r'}" != true ] || exit 0
root=${root%$'\r'}
here="$(cd "$(dirname "$0")" && pwd)"
run_js="$(cd "$here" && pwd -P)/../../../../bin/run-js" # What this repo's scripts run on.
. "$here/board.sh" || exit 0
# restart.sh is about to close this session, so a wait started now would hold it.
[ -z "$(find "$HOME/.local/state/hq/restarting" -mmin -12 2>/dev/null)" ] || exit 0

# One line for each child done with its close read five minutes ago or more,
# unless the reason in `kept` is a quiet one or Needs you names it. Each reason
# is said once every two hours, since every message here costs HQ a turn.
# session-start.sh has no use for it, since the --apply it runs lists the same
# workers.
left_open() {
  local state="$HOME/.local/state/hq" board now needs_you address name turn close quiet why key
  board="$state/board.md"
  now=$(date +%s)
  [ -d "$state/closes/seen" ] || return
  touch "$state/kept" "$state/kept-told"
  needs_you=$(section "Needs you")
  hc ls --json 2>/dev/null | jq -r --arg me "$HC_TERMINAL_ID" '.terminals[]
    | select(.parent == $me and .agent != null and (.state // "live") == "live" and (.status == "done" or .status == "idle"))
    | [.address, (.name // .address), (.turn | tostring)] | @tsv' 2>/dev/null | tr -d '\r' |
    while IFS=$'\t' read -r address name turn; do
      close="$state/closes/seen/$name.md"
      [ -f "$close" ] && [ ! -f "$state/closes/$name.md" ] || continue
      # HQ edits the board after --apply, so this is where a question it just
      # wrote down is noted, for --apply to see once it is gone again.
      if [ -n "$(printf '%s\n' "$needs_you" | lines_naming "$name")" ]; then
        # A lasting quiet reason, like an open PR, stays as it is.
        awk -F'\t' -v OFS='\t' -v a="$address" -v t="$turn" '
          $1 != a { print; next }
          $2 == t && $4 == "1" { $3 = 1; print; kept = 1 }
          END { if (!kept) print a, t, 1, "until", "Needs you on the board still names it" }' "$state/kept" >"$state/kept.$$" &&
          mv -f "$state/kept.$$" "$state/kept"
        continue
      fi
      [ -n "$(find "$close" -mmin +4 2>/dev/null)" ] || continue
      quiet="" why=""
      IFS=$'\t' read -r quiet why <<<"$(awk -F'\t' -v a="$address" -v t="$turn" '$1 == a && $2 == t { print $4 "\t" $5 }' "$state/kept")"
      case "$quiet" in
        1) continue ;;
        0) ;;
        *) why="finished-workers.sh --apply hasn't looked at it since" ;;
      esac
      key="$address $turn $why"
      awk -F'\t' -v now="$now" 'now - $1 < 7200 { print $2 }' "$state/kept-told" | grep -xF "$key" >/dev/null && continue
      printf '%s\t%s\n' "$now" "$key" >>"$state/kept-told"
      echo "$name is done and its close is read, but its session is still open: $why. Settle it as finishing.md says."
    done
  awk -F'\t' -v now="$now" 'now - $1 < 7200' "$state/kept-told" >"$state/kept-told.$$" &&
    mv -f "$state/kept-told.$$" "$state/kept-told"
}

# The Inbox's own reader decides, so the two can't disagree.
not_in_inbox() {
  local said reader
  said=$(printf '%s' "$input" | jq -r '.last_assistant_message // empty' 2>/dev/null | tr -d '\r')
  case "$said" in *Next*) ;; *) return ;; esac
  reader="$(cd "$here" && pwd -P)/../../../../herdr-app/mods/tc-side/asks.js"
  ! command -v cygpath >/dev/null 2>&1 || reader=$(cygpath -m "$reader")
  printf '%s' "$said" | BOARD="$HOME/.local/state/hq/board.md" READER="$reader" "$run_js" -e '
    import { existsSync, readFileSync } from "node:fs";
    import { pathToFileURL } from "node:url";
    const { notShown } = await import(pathToFileURL(process.env.READER));
    const { missing, bare } = notShown(readFileSync(0, "utf8"), existsSync(process.env.BOARD) ? readFileSync(process.env.BOARD, "utf8") : "");
    const shape = "`- **7.** name: words? a (pick) choice, why; drops what / b choice, why`";
    if (missing.length) console.log(`The Inbox does not show ${missing.join(", ")} from your Next block, so Tommy can miss it there. Write each on the board under \`## Needs you\` as ${shape}. Do not send the message again.`);
    if (bare.length) console.log(`The Inbox shows ${bare.join(", ")} with no reason under the recommended choice. Put the reason after a comma, as in ${shape}. Do not send the message again.`);
  ' 2>/dev/null | tr -d '\r'
}
# Once Tommy has written on a new day, which starts at 5am as the retro's does:
# that the last day's retro or recap is due. `asked` holds the last day this
# looked, so the rest of a day costs one read.
retro_due() {
  local asked="$HOME/.local/state/retro/asked" script="$here/../retro/day.mjs" day start typed due
  day=$(date -d '5 hours ago' +%F 2>/dev/null || date -v-5H +%F)
  [ "$(cat "$asked" 2>/dev/null)" != "$day" ] && [ -f "$script" ] || return
  start=$(date -d "$day 05:00" +%s 2>/dev/null || date -j -f '%Y-%m-%d %H:%M:%S' "$day 05:00:00" +%s)
  typed=$(printf '%s' "$input" | jq -r '.transcript_path // empty' 2>/dev/null | tr -d '\r')
  [ -f "$typed" ] || return
  typed=$(grep -F '"kind":"human"' "$typed" | tail -n 1 | jq -r '.timestamp | sub("\\.[0-9]+Z$"; "Z") | fromdateiso8601' 2>/dev/null | tr -d '\r')
  [ "${typed:-0}" -ge "$start" ] 2>/dev/null || return
  due=$("$run_js" "$script" due 2>/dev/null) || return
  mkdir -p "${asked%/*}" && echo "$day" >"$asked"
  due=${due%$'\r'}
  case "$due" in
    '') return ;;
    *' recap') due="The recap of ${due% *} lacks what shipped after it. Start its second pass" ;;
    *' quiet') due="${due% *} was a quiet day with no recap yet. Write it yourself" ;;
    *) due="The retro for $due is due. Start it in the background" ;;
  esac
  echo "$due, as \"The day's retro\" in finishing.md says."
}
message=$({ bash "$here/reminders.sh" "$root"; left_open; not_in_inbox; retro_due; } | awk 'NR > 1 { printf " " } { printf "%s", $0 }')
[ -n "$message" ] || exit 0
jq -n --arg m "$message" '{systemMessage: $m, hookSpecificOutput: {hookEventName: "Stop", additionalContext: $m}}' 2>/dev/null
exit 0
