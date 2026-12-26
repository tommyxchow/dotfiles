#!/usr/bin/env bash
# Tests for activity-said.sh. Run: bash .claude/hooks/activity-said.test.sh
# What counts as an answer is herdr-app/shared/chat-answers.test.mjs's to test;
# this is only that the hook hands over what may count, quietly, and nothing else.
hook="$(cd "$(dirname "$0")" && pwd)/activity-said.sh"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0
mkdir -p "$tmp/.local/bin" "$tmp/repo"
export HOME="$tmp" HC_TERMINAL_ID=t1 CLAUDE_CODE_ENTRYPOINT=cli

# check <name> <handed over or nothing> <stdin>
check() {
  rm -f "$tmp/got"
  out=$(printf '%s' "$3" | bash "$hook" 2>&1); code=$?
  got=$(cat "$tmp/got" 2>/dev/null)
  if [ "$code" = 0 ] && [ -z "$out" ] && [ "$got" = "$2" ]; then echo "PASS  $1"
  else echo "FAIL  $1 (exit $code, said \"$out\", handed over \"$got\")"; failed=1; fi
}

pick='{"session_id":"4f2a","cwd":"C:\\\\x9","prompt":"20c, \\"yes\\" é"}'
check "a machine without the log" "" "$pick"
cat >"$tmp/repo/activity" <<'STUB'
const fs = require("node:fs");
fs.writeFileSync(`${process.env.HOME}/got`, process.argv[2] + " " + fs.readFileSync(0, "utf8"));
STUB
# A plain file there isn't ours, and says nothing of where run-js is. The folder a session is in never does.
cp "$tmp/repo/activity" "$tmp/.local/bin/activity"
mkdir "$tmp/theirs" && cd "$tmp/theirs" || exit 1
printf '#!/bin/sh\necho theirs >"$HOME/got"\n' >run-js && chmod +x run-js
check "a log that isn't the installer's" "" "$pick"
rm "$tmp/.local/bin/activity"
# Nor does a link that names no full address, which would be looked for in that folder.
cp "$tmp/repo/activity" "$tmp/.local/bin/theirs.mjs"
(cd "$tmp/.local/bin" && MSYS=winsymlinks:nativestrict ln -s theirs.mjs activity)
check "a link that depends on the folder" "" "$pick"
rm "$tmp/.local/bin/activity"
# Linked, as the installer does, with the repo's run-js beside the real one and not on PATH.
cp "$(dirname "$hook")/../../bin/run-js" "$tmp/repo/"
MSYS=winsymlinks:nativestrict ln -s "$tmp/repo/activity" "$tmp/.local/bin/activity"
check "a message with a number, whole" "said $pick" "$pick"
check "a message with none" "" '{"session_id":"4f2a","prompt":"looks good"}'
check "no input" "" ""
CLAUDE_CODE_ENTRYPOINT=sdk-cli check "a claude -p that a session runs" "" "$pick"
HC_TERMINAL_ID="" check "outside Herdr" "" "$pick"
exit "$failed"
