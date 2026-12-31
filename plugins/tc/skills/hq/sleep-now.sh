#!/usr/bin/env bash
# Puts the computer to sleep a minute after HQ starts it, so HQ's last message goes out first. Someone can come back or a
# session can start in that minute, so it looks right before: autopilot is on, stay-awake isn't there, no key or mouse for
# ten minutes, and no other session at work. Anything it can't read keeps the computer awake. It says which it was.
# It must stay portable to Git Bash on Windows and bash 3.2 on macOS.
state="$HOME/.local/state/hq"
. "$(dirname "$0")/untouched.sh"
stay() { echo "Stayed awake: $1."; exit 3; }

sleep 60

[ -f "$state/autopilot" ] || stay "autopilot is off"
[ ! -e "$state/stay-awake" ] || stay "stay-awake is there"
# HQ is left out, since it reads as working while this runs under it. busy.jq tells an agent that is starting the same way.
working=$(hc ls --json 2>/dev/null | jq -er --arg me "$HC_TERMINAL_ID" '[.terminals[]
  | select(.address != $me and (.state // "live") == "live")
  | select(.status == "working" or (.status == null and (.agent // "" | test("^(claude|opencode|codex)")) and (.turn // 0) == 0))
  | .name // .address] | join(", ")' 2>/dev/null | tr -d '\r'; exit "${PIPESTATUS[1]}") || stay "hc didn't say what is at work"
[ -z "$working" ] || stay "$working is at work"
# hc lists only what runs in Herdr.
working=$(node "$(dirname "$0")/own-sessions.mjs" outside 2>/dev/null </dev/null | tr -d '\r'; exit "${PIPESTATUS[0]}") || stay "what is at work outside Herdr can't be read"
[ -z "$working" ] || stay "${working//$'\n'/, } is at work"
quiet=$(untouched)
[ "${quiet:-0}" -ge 600 ] 2>/dev/null || stay "a key or the mouse was used in the last ten minutes, or that can't be read"

# The wait's hold ends here, or it would keep the computer awake for a while after it wakes.
rm -f "$state/awake"
echo "Going to sleep."
case "$(uname -s)" in
  Darwin) pmset sleepnow ;;
  *) powershell.exe -NoProfile -NonInteractive -Command 'Add-Type -AssemblyName System.Windows.Forms; [void][System.Windows.Forms.Application]::SetSuspendState("Suspend", $false, $false)' ;;
esac
