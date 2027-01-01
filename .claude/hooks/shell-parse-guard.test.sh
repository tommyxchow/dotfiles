#!/usr/bin/env bash
# Tests for shell-parse-guard.sh. Run: bash .claude/hooks/shell-parse-guard.test.sh
# Each case feeds the guard the JSON Claude Code sends a PreToolUse hook and
# checks its exit code: 2 blocks the command, 0 lets it run. The cases that
# need zsh to parse are skipped on a machine without it, like Windows. This
# file is written with a file tool, never a shell heredoc, since a heredoc that
# ended early would run the broken commands below.
. "$(dirname "$0")/../../.github/no-runaway.sh" watch "$@" || exit 1
guard="$(cd "$(dirname "$0")" && pwd)/shell-parse-guard.sh"
bash_path="$(command -v bash)"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0

# expect <exit code> <tool> <command> <what the case shows>
expect() {
  local want="$1" tool="$2" command="$3" name="$4" got
  jq -n --arg tool "$tool" --arg command "$command" \
    '{tool_name: $tool, cwd: "/", tool_input: {command: $command}}' |
    CLAUDE_CODE_SHELL=/bin/zsh bash "$guard" 2>"$tmp/err"
  got=$?
  if [ "$got" != "$want" ]; then
    echo "FAIL  $name: \`$command\` exited $got, expected $want"
    failed=1
  fi
}

# Without zsh on PATH every command runs, even one that doesn't parse.
mkdir -p "$tmp/no-zsh"
ln -s "$(command -v jq)" "$tmp/no-zsh/jq"
ln -s "$(command -v cat)" "$tmp/no-zsh/cat"
got=$(jq -n '{tool_name: "Bash", tool_input: {command: "echo \"unclosed"}}' |
  PATH="$tmp/no-zsh" "$bash_path" "$guard" 2>/dev/null; echo $?)
[ "$got" = 0 ] || { echo "FAIL  without zsh the guard lets everything run, got exit $got"; failed=1; }

printf 'not json' | bash "$guard" 2>/dev/null || { echo "FAIL  input that isn't JSON runs"; failed=1; }

# A stand-in zsh that calls every non-empty script broken, so the shell check
# runs on a machine without zsh too: under zsh it blocks, under bash it doesn't.
mkdir -p "$tmp/fake-zsh"
printf '%s\n' '#!/bin/bash' 'script=$(cat | tr -d "\n")' \
  '[ -n "$script" ] && echo "zsh: parse error near x" >&2' 'exit 0' >"$tmp/fake-zsh/zsh"
chmod +x "$tmp/fake-zsh/zsh"
fake() {
  jq -n '{tool_name: "Bash", tool_input: {command: "echo hi"}}' |
    PATH="$tmp/fake-zsh:$PATH" CLAUDE_CODE_SHELL="$1" "$bash_path" "$guard" 2>/dev/null
  echo $?
}
[ "$(fake /bin/zsh)" = 2 ] || { echo "FAIL  under a zsh shell a command zsh rejects is blocked"; failed=1; }
[ "$(fake /bin/bash)" = 0 ] || { echo "FAIL  under a bash shell the guard lets everything run"; failed=1; }

if command -v zsh >/dev/null 2>&1; then
  expect 0 Bash 'git status && git diff --stat'      "a valid command runs"
  expect 0 Bash 'echo ===='                           "a run of equals signs runs, as Claude Code's no_equals allows"
  expect 0 Bash 'git diff --quiet; ! git diff --quiet' "a command ending in ! cmd runs, though zsh -n exits 1"
  expect 0 Bash 'cat > notes.txt <<EOF
it'"'"'s fine
EOF'                                                  "a heredoc with a stray quote in its body runs"
  expect 2 Bash 'echo "unclosed'                      "an unclosed quote is blocked"
  grep -q "doesn't parse, so none of it ran. zsh says: .*unmatched" "$tmp/err" ||
    { echo "FAIL  a blocked command shows zsh's error, got: $(cat "$tmp/err")"; failed=1; }
  expect 2 Bash 'if true; then echo hi'               "an if with no fi is blocked"
  expect 2 Bash 'echo hi )'                           "a stray paren is blocked"
  expect 0 PowerShell 'echo "unclosed'                "another tool is left alone"
else
  echo "SKIP  the parse cases, since zsh isn't installed here"
fi

[ "$failed" = 0 ] && echo "All shell-parse-guard tests pass."
exit "$failed"
