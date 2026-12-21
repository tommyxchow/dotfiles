#!/usr/bin/env bash
# Tests for the labels statusline-command.sh writes in the Herdr desktop app. Run: bash .claude/statusline-command.test.sh
set -u
here=$(cd "$(dirname "$0")" && pwd)
S=$(mktemp -d)
trap 'rm -rf "${S:?}"' EXIT
fails=0

# An hc that writes down what it was asked, one argument a line.
mkdir "$S/bin"
printf '#!/usr/bin/env bash\nprintf "%%s\\n" "$@" > "%s/part" && mv "%s/part" "%s/said"\n' "$S" "$S" "$S" > "$S/bin/hc"
chmod +x "$S/bin/hc"

# The value of label $2 after a statusline drawn with rate limits $1.
label() {
  rm -f "$S/said"
  printf '{"model":{"display_name":"Opus"},"workspace":{"current_dir":"%s"}%s}' "$S" "$1" |
    HOME="$S" HC_TERMINAL_ID=t1 PATH="$S/bin:$PATH" bash "$here/statusline-command.sh" >/dev/null 2>&1
  # The label goes out in the background.
  for _ in $(seq 100); do [ -f "$S/said" ] && break; sleep 0.1; done
  sed -n "s/^$2=//p" "$S/said"
}
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: got '$2', wanted '$3'"; fails=1; fi; }

both=',"rate_limits":{"five_hour":{"used_percentage":81.6,"resets_at":1766273400},"seven_day":{"used_percentage":40,"resets_at":1766613600}}'
week=',"rate_limits":{"seven_day":{"used_percentage":104,"resets_at":1766613600}}'
check "both windows with their resets" "$(label "$both" limits)" "5h:81:1766273400 7d:40:1766613600"
check "a plan with only a weekly window" "$(label "$week" limits)" "7d:100:1766613600"
check "one with no reset yet" "$(label ',"rate_limits":{"seven_day":{"used_percentage":3}}' limits)" "7d:3:"
check "API pricing has none" "$(label '' limits)" ""
exit "$fails"
