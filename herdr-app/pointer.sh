#!/usr/bin/env bash
# pointer.ps1 for the virtual screen of cloud.sh, for stress.mjs and win.mjs: pointer.sh <process id>. It reads the same lines and answers the
# same `ok`. A screen has one pointer, so it works on no screen but that one, where nobody has a hand on it. Two windows there share the
# pointer too, so drive one at a time.
set -u
[ -n "${HERDR_CLOUD_SCREEN:-}" ] && [ "${DISPLAY:-}" = "$HERDR_CLOUD_SCREEN" ] || {
  echo "pointer.sh: it would move your own pointer here, so run this through herdr-app/cloud.sh" >&2
  exit 1
}
window="$(xdotool search --onlyvisible --pid "$1" 2>/dev/null | tail -n 1)"
[ -n "$window" ] || { echo "pointer.sh: that program has no window" >&2; exit 1; }
# The two dashes are for a spot left of the window, whose minus would be an option.
to() { xdotool mousemove --window "$window" -- "$@"; }
# Ctrl stays down until the next line, or what it lights up would be gone before a photo of it.
ctrl=""
let_go() { [ -z "$ctrl" ] || xdotool keyup ctrl; ctrl=""; }
# The screen lives on after this, and win.mjs and stress.mjs stop it with a kill. So no key or button stays down for the next window, and the
# pointer goes out of the way, or it would light up a row there.
trap 'xdotool keyup ctrl mousemove 9999 9999 mouseup 1 mouseup 3' EXIT
trap 'exit 0' TERM INT HUP
echo ready
while IFS= read -r line; do
  let_go
  read -r what x y notches <<< "$line"
  case "$what" in
    active) xdotool windowraise "$window" windowfocus --sync "$window" ;;
    down) to "$x" "$y" mousedown 1 ;;
    up) to "$x" "$y" mouseup 1 ;;
    right-down) to "$x" "$y" mousedown 3 ;;
    right-up) to "$x" "$y" mouseup 3 ;;
    # A notch is a press of button 4 for up and 5 for down. None is no press.
    wheel)
      button=4
      [ "$notches" -ge 0 ] || button=5 notches=$((-notches))
      to "$x" "$y"
      [ "$notches" = 0 ] || xdotool click --repeat "$notches" --delay 8 "$button" ;;
    # As it's written, spaces and all. A letter no US key has gets a spare key for the moment, which Herdr misses when it's gone too soon
    # (one of thirty at 100 ms). In a locale of its own, since a cloud session has none and xdotool then stops at the first such letter.
    type)
      delay=12
      [ -z "$(printf '%s' "$line" | LC_ALL=C tr -d ' -~')" ] || delay=250
      LC_ALL=C.UTF-8 xdotool type --delay "$delay" -- "${line#type }" ;;
    key)
      case "$x" in enter) x=Return ;; escape) x=Escape ;; backspace) x=BackSpace ;; tab) x=Tab ;; up) x=Up ;; down) x=Down ;; end) x=End ;; esac
      xdotool key "${x//-/+}" ;;
    ctrl-move) xdotool keydown ctrl && ctrl=down; to "$x" "$y" ;;
    # Herdr has to have read each part before the next, as in pointer.ps1.
    ctrl-click) xdotool keydown ctrl && ctrl=down; to "$x" "$y" sleep 0.08 mousedown 1 sleep 0.08 mouseup 1 sleep 0.08 ;;
    # To the corner first, since what hangs over the screen's edge is out of the pointer's reach.
    size) xdotool windowmove "$window" 0 0 windowsize "$window" "$x" "$y" ;;
    *) to "$what" "$x" ;;
  esac
  echo ok
done
