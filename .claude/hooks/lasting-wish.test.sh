#!/usr/bin/env bash
# Tests for lasting-wish.sh, run the way settings.json runs it. Run: bash .claude/hooks/lasting-wish.test.sh
. "$(dirname "$0")/../../.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)" && tmp="$(cd "$tmp" && pwd)" || exit 1
trap 'rm -rf "${tmp:?}"' EXIT
failed=0
mkdir -p "$tmp/.claude/hooks" "$tmp/bin"
cp "$here/lasting-wish.sh" "$tmp/.claude/hooks/"
command=$(jq -r '.hooks.UserPromptSubmit[].hooks[] | select(.command | contains("lasting-wish")) | select(.async != true) | .command' "$here/../settings.json" | tr -d '\r')
[ -n "$command" ] || { echo "FAIL  settings.json doesn't run it, or runs it async"; exit 1; }
printf '#!/bin/bash\n[ "$*" = "ls --label tc.agent=hq --json" ] || exit 1\necho "{\\"terminals\\":[{\\"address\\":\\"t1\\",\\"agent\\":\\"claude-code\\"}]}"\n' >"$tmp/bin/hc"
chmod +x "$tmp/bin/hc"
export HOME="$tmp" PATH="$tmp/bin:$PATH" HC_TERMINAL_ID=t1 CLAUDE_CODE_ENTRYPOINT=cli

# check <name> <nudge or quiet> <message>
check() {
  out=$(jq -nc --arg prompt "$3" '{session_id: "4f2a", prompt: $prompt, session_title: "never, we should always"}' | bash -c "$command" 2>&1); code=$?
  got=quiet; [ -z "$out" ] || got=nudge
  case "$out" in "" | "This message may hold a lasting wish."*) ;; *) got="\"$out\"" ;; esac
  if [ "$code" = 0 ] && [ "$got" = "$2" ]; then echo "PASS  $1"
  else echo "FAIL  $1 (exit $code, $got, wanted $2)"; failed=1; fi
}

# The seven wishes HQ is known to have missed or nearly missed.
check "retries" nudge "Should do exponential back offs n in general in case of disconnect."
check "links that leave" nudge "Generally, when we have in the UI, when we have things that link to other places, I usually like to have like an accompany icon."
check "accounts" nudge "Is there anything else I should set up? I'd rather not make like random accounts, by the way."
check "choices" nudge "Isn't that too narrow? In general, for my choices, we always want to be flexible."
check "a full computer" nudge "Shouldn’t this also still be even if we're at 100% CPU though, because Chrome is totally fine"
check "resizing" nudge "And yeah any resizes or editing ui in general reizability should be performant too in general"
check "typing" nudge "Typing and any interactions should never be laggy too it’s not limited to just those btw"
check "one that starts a new line" nudge $'ok that works\nFrom now on push it yourself'
check "one beside a paste" nudge $'<pasted_content id="1">\nlog\n</pasted_content id="1">\nwe should always see these'

long=$(printf 'a "quoted" line\n%.0s' {1..1000})
check "one beside a long paste" nudge "look <pasted_content id=\"1\">$long</pasted_content id=\"1\"> we should always see these"
check "a long paste that has one" quiet "look <pasted_content id=\"1\">$long we should always see these</pasted_content id=\"1\">"

check "an ordinary message" quiet "looks good, can you check the sidebar again?"
check "a lasting word that isn't a wish" quiet "I never saw that before. Is it always this slow in general?"
check "a wish and a lasting word in two sentences" quiet "We should fix it. It never worked."
check "another session's words" quiet $'<hc from="t3">\nyou should always rebase\n</hc>'
check "a task notice" quiet "<task-notification>you should never wait</task-notification>"
check "a pasted block" quiet $'what is this\n<pasted_content id="1">\nwe should always wait\n</pasted_content id="1">'
check "an answer by number" quiet "20c 21a, and it should never move"
check "a note on a question" quiet "170: always show it, please"
check "one with a dash" quiet "170 - always show it, please"
check "one after a word or two" quiet "ok go with 20c, and it should never move"
check "one in bold on a later line" quiet $'thanks\n**20c** and it should never move'
check "one after a paste" quiet $'<pasted_content id="1">\nlog\n</pasted_content id="1">20c, and it should never move'
check "a wish on the line after an answer" nudge $'20c 21a\n\nAlso from now on push it yourself'
check "a wish between two pastes" nudge $'<pasted_content id="1">\na\n</pasted_content id="1"> from now on push it <pasted_content id="2">\nb\n</pasted_content id="2">'
check "answers sent from Docs" quiet $'20c\nwe should always do this\n\nAnswered in Docs.'
HC_TERMINAL_ID=t11 check "a session that isn't HQ" quiet "from now on push it yourself"
HC_TERMINAL_ID="" check "outside Herdr" quiet "from now on push it yourself"
# A slow hc costs a few seconds, never the hook's whole time, after which its reminder is lost anyway.
cp "$tmp/bin/hc" "$tmp/hc.kept"
printf '#!/bin/bash\nexec sleep 30\n' >"$tmp/bin/hc"
start=$SECONDS
check "an hc that hangs" quiet "from now on push it yourself"
[ $((SECONDS - start)) -lt 8 ] || { echo "FAIL  an hc that hangs held the message $((SECONDS - start))s"; failed=1; }
printf '#!/bin/bash\nexit 2\n' >"$tmp/bin/hc"
check "an hc that fails" quiet "from now on push it yourself"
echo 'if then (' >"$tmp/.claude/hooks/lasting-wish.sh"
check "a broken hook lets the message through" quiet "from now on push it yourself"
rm "$tmp/.claude/hooks/lasting-wish.sh"
check "so does a missing one" quiet "from now on push it yourself"
exit "$failed"
