#!/usr/bin/env bash
# Tests for go-reply.sh. Run: bash .claude/hooks/go-reply.test.sh
# Each case feeds the hook the JSON Claude Code sends a UserPromptSubmit hook
# and checks that it exits 0 and prints the context line only for a bare `g`
# or `go`.
hook="$(cd "$(dirname "$0")" && pwd)/go-reply.sh"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failed=0

# Runs the hook on raw stdin and sets $out and $code.
run_raw() {
  out=$(printf '%s' "$1" | bash "$hook" 2>"$tmp/err")
  code=$?
}
# Wraps a prompt, given as JSON string content, in the hook's input.
run() {
  run_raw "{\"session_id\":\"s1\",\"cwd\":\"/tmp\",\"hook_event_name\":\"UserPromptSubmit\",\"prompt\":\"$1\"}"
}

expect_line() { # name
  if [ "$code" -ne 0 ]; then
    echo "FAIL: $1: exited $code ($(cat "$tmp/err"))"; failed=1
  elif [ "$(printf '%s\n' "$out" | wc -l | tr -d ' ')" != 1 ] || [[ $out != *"takes the recommended option of every open choice in your latest Next block"* ]]; then
    echo "FAIL: $1: expected the one context line, got: $out"; failed=1
  fi
}
expect_nothing() { # name
  if [ "$code" -ne 0 ]; then
    echo "FAIL: $1: exited $code ($(cat "$tmp/err"))"; failed=1
  elif [ -n "$out" ]; then
    echo "FAIL: $1: expected nothing, got: $out"; failed=1
  fi
}

# A bare g or go, in any case, with whitespace around it or one trailing period.
for p in 'g' 'go' 'G' 'GO' 'Go' 'gO' ' g' 'go ' '\tgo\n' '\n  g \r\n' 'go.' 'G.' ' go. '; do
  run "$p"; expect_line "matches \"$p\""
done
# Claude Code may space its JSON differently.
run_raw '{"session_id": "s1", "prompt": "go"}'; expect_line "matches with spaced JSON"

# The line holds with no Next block open, and never widens approval.
run go
for part in 'restate each pick' 'plain go-ahead for what you just proposed' 'ask list' '`go` or `g` takes every `a`'; do
  [[ $out == *"$part"* ]] || { echo "FAIL: context line lacks \"$part\": $out"; failed=1; }
done

# Anything longer, or anything else, adds nothing.
for p in 'go ahead and push' 'g 36b' 'go!' 'go..' 'gg' 'goo' 'ok' 'a' 'yes go' '1a' '' '   ' 'g\ng' 'go go' 'no' 'Go ahead.'; do
  run "$p"; expect_nothing "ignores \"$p\""
done
# Only the prompt field counts, not another field that holds "go".
run_raw '{"session_id":"go","session_title":"go","prompt":"push it"}'; expect_nothing "ignores go in other fields"
run_raw '{"session_id":"s1","prompt":"tell me about \"prompt\": \"go\""}'; expect_nothing "ignores a quoted prompt key inside the prompt"

# Odd input never blocks and adds nothing.
run_raw ''; expect_nothing "empty input"
run_raw 'not json'; expect_nothing "not JSON"
run_raw '{"prompt": 7}'; expect_nothing "a number for the prompt"
run_raw '{"prompt": null}'; expect_nothing "a null prompt"
run_raw '{"prompt": "go"'; expect_nothing "cut-off JSON"
run_raw '["prompt", "go"]'; expect_nothing "a JSON array"

# Without jq it still never blocks, and adds nothing.
# PATH holds only a cat wrapper, since copying a Git Bash program out of its
# folder leaves its DLLs behind; bash runs by its full path.
real_bash=$(command -v bash) real_cat=$(command -v cat)
mkdir -p "$tmp/nojq"
printf '#!%s\nexec "%s" "$@"\n' "$real_bash" "$real_cat" >"$tmp/nojq/cat"
chmod +x "$tmp/nojq/cat"
out=$(printf '%s' '{"prompt":"go"}' | PATH="$tmp/nojq" "$real_bash" "$hook" 2>"$tmp/err")
code=$?
expect_nothing "no jq on PATH"

# A long message costs one bash match and no other process: with a jq stub
# that logs its runs first on PATH, a non-matching message never calls it.
mkdir -p "$tmp/stub"
printf '#!/usr/bin/env bash\necho ran >>"%s/jq.log"\nexit 1\n' "$tmp" >"$tmp/stub/jq"
chmod +x "$tmp/stub/jq"
long=$(printf 'push the fix %.0s' $(seq 1 2000))
PATH="$tmp/stub:$PATH" run "$long"; expect_nothing "a long message"
PATH="$tmp/stub:$PATH" run "go ahead"; expect_nothing "go ahead with a jq stub"
[ ! -f "$tmp/jq.log" ] || { echo "FAIL: a non-matching message ran jq"; failed=1; }

[ "$failed" -eq 0 ] && echo "go-reply: all passed"
exit "$failed"
