#!/usr/bin/env bash
# For hq: hands an OpenCode worker a message through its server, by the worker's name. HQ wrote it to a file, built the JSON and looked
# the session up by hand about 300 times in the week to 2027-01-01.
#   tell.sh <worker> <file>     or with the text on stdin: tell.sh <worker> <<'E' … E
# Exit 0 only once the server took it. A Claude worker gets SendMessage instead. Portable to Git Bash and bash 3.2 on macOS.
worker=$1
stop() { echo "NOT sent: $1" >&2; exit 1; }
[ -n "$worker" ] && [ $# -le 2 ] || { echo "usage: tell.sh <worker> [<file>], with the text in the file or on stdin" >&2; exit 64; }
if [ $# = 2 ]; then text=$(cat -- "$2") || stop "$2 can't be read"
else
  [ ! -t 0 ] || stop "there is no text. Name a file or give it on stdin"
  text=$(cat) || stop "the text on stdin can't be read"
fi
text=${text//$'\r'/}
[ -n "$(tr -d ' \n\t' <<<"$text")" ] || stop "the text is empty"
# A whole command may be 32,767 characters on Windows, and JSON makes the text longer.
[ "${#text}" -le 20000 ] || stop "${#text} characters is too long for one message. Save it in a file and send that file's path"

# Without HQ's own address, since hc takes a question from HQ about its worker as that news read, and then the wait never tells it.
me=$(env -u HC_TERMINAL_ID hc get "$worker" --json 2>/dev/null) || stop "no session is named $worker"
{ IFS= read -r state; IFS= read -r app; IFS= read -r session; } <<<"$(jq -r '(.state // "live"), (.status.app // ""), (.labels["tc.session"] // "")' <<<"$me" | tr -d '\r')"
[ "$state" = live ] || stop "$worker has ended"
case "$app" in *claude*) stop "$worker is a Claude worker, so use SendMessage" ;; esac
# A worker just started has no label yet, and its board line has the id.
[[ $session == ses_* ]] ||
  session=$(awk -v a="- $worker:" -v b="- $worker (" 'index($0, a) == 1 || index($0, b) == 1' "$HOME/.local/state/hq/board.md" 2>/dev/null | grep -oE 'ses_[A-Za-z0-9]+' | sort -u)
[[ $session != *$'\n'* ]] || stop "its board line names more than one session, so which one is $worker isn't clear"
[[ $session =~ ^ses_[A-Za-z0-9]+$ ]] || stop "$worker has no OpenCode session id, neither on its terminal nor on its board line"

# Marked as HQ's, so an answer it quotes isn't logged as one I typed there.
case "$text" in '<hc from='*) ;; *) text=$'<hc from="hq">\n'"$text"$'\n</hc>' ;; esac
body=$(jq -n --arg t "$text" '{text: $t}') || stop "jq couldn't build the message"
errors=$(mktemp) || stop "there is no room for a temp file"
trap 'rm -f "$errors"' EXIT
said=$(opencode api session.prompt --param "sessionID=$session" -d "$body" 2>"$errors")
if jq -e '(.data // .).id // empty' <<<"$said" >/dev/null 2>&1; then
  echo "Sent to $worker, ${#text} characters."
  exit 0
fi
why=$(printf '%s\n' "$said" "$(cat "$errors")" | grep . | head -c 600)
[[ ! $why =~ HTTP\ 4[0-9][0-9] ]] || stop "$why"
# Never sent again by itself, since one that arrived without an answer would be there twice.
echo "MAY NOT have arrived: ${why:-the server said nothing}. Read its screen before sending again." >&2
exit 1
