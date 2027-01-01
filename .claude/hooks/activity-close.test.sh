#!/usr/bin/env bash
# Tests for activity-close.sh. Run: bash .claude/hooks/activity-close.test.sh
# What counts as a finished task is bin/activity.test.mjs's to test; this is
# only that the hook hands over what may count, quietly, and nothing else.
. "$(dirname "$0")/../../.github/no-runaway.sh" watch "$@" || exit 1
hook="$(cd "$(dirname "$0")" && pwd)/activity-close.sh"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0
mkdir -p "$tmp/.local/bin"
export HOME="$tmp"

# check <name> <handed over or nothing> <stdin>
check() {
  rm -f "$tmp/got"
  out=$(printf '%s' "$3" | bash "$hook" 2>&1); code=$?
  got=$(cat "$tmp/got" 2>/dev/null)
  if [ "$code" = 0 ] && [ -z "$out" ] && [ "$got" = "$2" ]; then echo "PASS  $1"
  else echo "FAIL  $1 (exit $code, said \"$out\", handed over \"$got\")"; failed=1; fi
}

done_='{"last_assistant_message":"It works.\\n\\nChecks: ran \\"it\\" é"}'
check "a machine without the log" "" "$done_"
cat >"$tmp/.local/bin/activity" <<'STUB'
const fs = require("node:fs");
fs.writeFileSync(`${process.env.HOME}/got`, process.argv[2] + " " + fs.readFileSync(0, "utf8"));
STUB
check "a finished task, whole" "close $done_" "$done_"
limit='{"hook_event_name":"StopFailure","error":"rate_limit"}'
check "a usage limit" "close $limit" "$limit"
check "a turn that finished nothing" "" '{"last_assistant_message":"Which one?"}'
check "no input" "" ""
exit "$failed"
