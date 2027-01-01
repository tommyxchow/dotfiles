#!/usr/bin/env bash
# Seconds since the last key or mouse on this computer, and nothing where neither command exists.
# Neither one asks for a permission. hq-wait.sh sources it, and side.mjs runs it.
untouched() {
  case "$(uname -s)" in
    MINGW* | MSYS* | CYGWIN*) powershell.exe -NoProfile -NonInteractive -Command - 2>/dev/null <<'PS' | tr -d '\r' ;;
$last = Add-Type -PassThru -Namespace HQ -Name Last -MemberDefinition '[DllImport("user32.dll")] public static extern bool GetLastInputInfo(uint[] info);'
$info = [uint32[]](8, 0)
if ($last::GetLastInputInfo($info)) { [math]::Floor((([Environment]::TickCount - $info[1]) -band 0xffffffffL) / 1000) }
PS
    Darwin) ioreg -c IOHIDSystem 2>/dev/null | awk '/"HIDIdleTime"/ { print int($NF / 1000000000); exit }' ;;
  esac
}
# After autopilot ends, --load still knows which programs started while nobody was here.
# Keep just the last stretch, through the last time we saw it, without recording any input.
remember_away() {
  local state="$1" quiet="$2" now start="" idle
  now=$(date +%s) || return
  if [ -f "$state/autopilot" ]; then
    IFS= read -r start <"$state/autopilot"
    start=${start%$'\r'}
    [[ "$start" =~ ^[1-9][0-9]{0,9}$ ]] && [ "$start" -le "$now" ] || start=""
  fi
  if [[ "$quiet" =~ ^[0-9]+$ ]] && [ "$quiet" -ge "${HQ_AWAY_AFTER:-1200}" ]; then
    idle=$((now - quiet))
    [ -n "$start" ] && [ "$start" -le "$idle" ] || start=$idle
  fi
  [ -z "$start" ] || printf '%s %s\n' "$start" "$now" >"$state/last-away"
}
if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  if [ "${1:-}" = --away ]; then
    remember_away "$2" "$(untouched)"
    [ ! -f "$2/last-away" ] || cat "$2/last-away"
  else untouched; fi
fi
