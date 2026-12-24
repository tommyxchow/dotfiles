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
[ "${BASH_SOURCE[0]}" != "$0" ] || untouched
