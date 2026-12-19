#!/usr/bin/env bash
# Tests for foreground-wait-guard.sh. Run: bash .claude/hooks/foreground-wait-guard.test.sh
# Each case feeds the guard the JSON Claude Code sends a PreToolUse hook and
# checks its exit code: 2 blocks the command, 0 lets it run.
guard="$(cd "$(dirname "$0")" && pwd)/foreground-wait-guard.sh"
failed=0

# `bash .claude/hooks/foreground-wait-guard.test.sh replay` runs the guard's
# program over every distinct foreground Bash command in this machine's Claude
# Code transcripts and prints each one it would block. Read every one: a block
# that isn't a real wait sends a session into a retry loop.
if [ "$1" = replay ]; then
  hooks="$(dirname "$guard")"
  commands="$(mktemp)"
  trap 'rm -f "$commands"' EXIT
  find "$HOME/.claude/projects" -name '*.jsonl' -exec grep -h '"name":"Bash"' {} + |
    jq -c 'select(.message.content | type == "array") | .message.content[]
      | select(.type == "tool_use" and .name == "Bash" and .input.run_in_background != true)
      | .input.command | strings' 2>/dev/null |
    jq -s 'unique' >"$commands"
  jq -c -L "$hooks" --arg mode replay -f "$hooks/foreground-wait-guard.jq" "$commands" | tee "$commands.blocked"
  echo "$(wc -l <"$commands.blocked" | tr -d ' ') of $(jq length "$commands") distinct foreground commands would be blocked"
  rm -f "$commands.blocked"
  exit 0
fi

# expect <exit code> <command> <what the case shows> [run_in_background]
expect() {
  local want="$1" command="$2" name="$3" background="${4:-false}" got
  jq -n --arg command "$command" --argjson background "$background" \
    '{tool_name: "Bash", cwd: ".", tool_input: ({command: $command} + if $background then {run_in_background: true} else {} end)}' |
    bash "$guard" 2>/dev/null
  got=$?
  if [ "$got" != "$want" ]; then
    echo "FAIL  $name: \`$command\` exited $got, expected $want"
    failed=1
  fi
}

# Waits on gh.
expect 2 'gh run watch 123 --exit-status'                  "gh run watch is blocked"
expect 2 'gh pr checks 7 --watch --fail-fast'               "gh pr checks --watch is blocked"
expect 2 'git push && gh pr checks --watch'                 "a watch after another command is blocked"
expect 2 'timeout 120 gh run watch 123'                     "a timeout past 60 seconds doesn't cap it enough"
expect 0 'timeout 60 gh run watch 123'                      "a 60-second timeout caps a watch"
expect 0 'timeout --signal=KILL 45s gh pr checks --watch'   "timeout options and a unit are read"
expect 0 'gh run watch --help'                              "help for gh run watch runs"
expect 0 'gh pr checks 7'                                   "gh pr checks without --watch runs"
expect 0 'gh run view 123 --log-failed'                     "other gh run commands run"
expect 0 'gh run watch 123 --exit-status' "a watch run in the background runs" true
expect 0 'gh run watch 123 &'                               "a watch ended with & runs"

# gh's repo flag, wherever it sits, doesn't make a watch shorter.
expect 2 'gh -R o/r run watch 1'                            "-R before the subcommand is skipped"
expect 2 'gh --repo o/r run watch 1 --exit-status'          "--repo before the subcommand is skipped"
expect 2 'gh -Ro/r run watch 1'                             "-R joined to its value is skipped"
expect 2 'gh --repo=o/r pr checks 7 --watch'                "--repo= before pr checks is skipped"
expect 2 'gh run -R o/r watch 1'                            "-R between run and watch is skipped"
expect 2 'gh pr --repo o/r checks 7 --watch'                "--repo between pr and checks is skipped"
expect 2 'gh run watch -R o/r 1'                            "-R after the subcommand still blocks"
expect 2 'GH_REPO=o/r gh run watch 1'                       "an env word before gh still blocks"
expect 2 'env GH_HOST=example.com gh -R o/r run watch 1'    "env and a repo flag together still block"
expect 2 'gh -R "o/r" run watch 1'                          "a quoted repo value is skipped"
expect 0 'timeout 60 gh -R o/r run watch 1'                 "a 60-second timeout caps a watch with a repo flag"
expect 0 'gh -R o/r run watch --help'                       "help with a repo flag runs"
expect 0 'gh -R o/r run view 1'                             "other gh run commands with a repo flag run"
expect 0 'gh --repo o/r pr checks 7'                        "pr checks with a repo flag and no --watch runs"
expect 0 'gh -R run watch'                                  "a repo flag whose value is run leaves no watch"

# Loops with no bound.
expect 2 'while true; do sleep 5; done'                     "an endless loop with sleep is blocked"
expect 2 'until grep -q "real exit" "$f" 2>/dev/null; do sleep 3; done; cat "$f"' "until with sleep has no bound"
expect 2 'while ! curl -sf localhost:3000; do sleep 1; done' "while with a negated condition has no bound"
expect 2 'while sleep 10; do gh run list; done'             "a sleep in the condition counts"
expect 2 'while true; do sleep "$delay"; done'              "a sleep of unknown length in an endless loop is blocked"
expect 2 'while true; do
  if [ -f done ]; then break; fi
  sleep 2
done'                                                       "a loop across lines is read"
expect 0 'cat list | while read -r l; do sleep 5; done'     "while read counts as one pass"
expect 0 'while IFS= read -r line; do sleep 2; done < file' "while read with IFS counts as one pass"
expect 0 'while true; do echo hi; break; done'              "a loop without sleep runs"
expect 0 'while true; do sleep 5; done &'                   "a loop ended with & runs"

# Counted loops: passes times the sleeps in one pass.
expect 2 'for i in {1..30}; do sleep 5; done'               "a brace range of 30 with 5-second sleeps is 150 seconds"
expect 2 'for i in $(seq 1 20); do curl -sf x && break; sleep 5; done' "a seq of 20 with 5-second sleeps is 100 seconds"
expect 2 'for i in $(seq 5 2 45); do sleep 4; done'         "seq with a step counts 21 passes"
expect 2 'for i in a b c d e f g; do sleep 10; done'        "a word list of 7 with 10-second sleeps is 70 seconds"
expect 2 'for ((i = 0; i < 100; i++)); do sleep 1; done'    "an arithmetic for of 100 is counted"
expect 2 'for i in 1 2 3; do for j in {1..5}; do sleep 5; done; done' "nested loops multiply to 75 seconds"
expect 2 'for i in 1 2
do
  sleep 40
done'                                                       "a for across lines is read"
expect 2 'for i in 1 2 3; do sleep 1m; done'                "sleep units count"
expect 0 'for i in 1 2 3; do sleep 1; done'                 "three 1-second passes run"
expect 0 'for i in $(seq 1 10); do herdr-app status && break; sleep 1; done' "a seq of 10 with 1-second sleeps runs"
expect 0 'for i in a b; do for j in {1..20}; do sleep 1; done; done' "nested loops totalling 40 seconds run"
expect 0 'for i in {a,b,c}; do sleep 20; done'              "a comma brace list of 3 with 20-second sleeps is 60 seconds"
expect 0 'for f in *.png; do sleep 30; done'                "a for over a glob counts as one pass"
expect 0 'for f in $(ls); do sleep 30; done'                "a for over other command output counts as one pass"
expect 0 'for i in {1..100}; do curl -s x; done'            "a loop without sleep runs"
expect 0 'echo "until it is done"; sleep 5'                 "a sleep outside a loop runs"

# A timeout around a shell caps the loop inside it.
expect 0 "timeout 50 bash -c 'while true; do sleep 5; done'" "a 50-second timeout caps an endless loop"
expect 2 "timeout 100 bash -c 'until [ -f x ]; do sleep 3; done'" "a 100-second timeout is past 60"
expect 2 "bash -c 'while true; do sleep 5; done'"           "a loop in bash -c without a timeout is blocked"

# An until loop under a timeout of 30 to 60 seconds is one long wait chunked
# into calls that each stay under the line (note-import 12/9, note-guards 12/7).
expect 2 "timeout 55 bash -c 'until grep -q \"real exit\" \"\$f\" 2>/dev/null; do sleep 3; done'; cat \"\$f\"" "a 55-second timeout around until is a chunked wait"
expect 2 "timeout 30 bash -c 'until [ -s out.txt ]; do sleep 2; done'" "a 30-second timeout around until is blocked"
expect 2 "timeout 1m bash -c 'until [ -s out.txt ]; do sleep 2; done'" "a timeout with a unit is read"
expect 2 "cd x && timeout 58 bash -c 'until [ \"\$(cat st)\" = done ]; do sleep 5; done'" "a chunked wait after another command is blocked"
expect 0 "timeout 25 bash -c 'until [ -s out.txt ]; do sleep 2; done'" "a timeout under 30 seconds runs"
expect 0 "timeout 55 bash -c 'until [ -s out.txt ]; do cat out.txt; done'" "an until without sleep runs"
expect 0 "timeout 55 bash -c 'for i in 1 2 3; do sleep 5; done'" "a counted loop under a timeout runs"
expect 0 "timeout 600 bash -c 'until [ -s out.txt ]; do sleep 2; done'" "a chunked wait run in the background runs" true
expect 0 "timeout 55 bash -c 'until [ -f x ]; do sleep 1; done &'" "an until loop ended with & inside the script runs"
expect 0 "timeout 55 bash -c '(until [ -f x ]; do sleep 1; done) &'" "an until subshell ended with & inside the script runs"
expect 0 "timeout 45 bash -c 'until [ -f x ]; do sleep 1; done' &" "a chunked wait ended with & runs"

# Text that isn't code.
expect 0 'git commit -m "while true; do sleep 5; done"'     "a loop in a quoted message is not code"
expect 0 'git commit -m "$(cat <<'"'"'EOF'"'"'
fix: stop the gh run watch loop

while true; do sleep 5; done
gh pr checks --watch
EOF
)"'                                                         "a loop in a commit heredoc is not code"
expect 0 "cat > poll.sh <<'EOF'
while true; do sleep 5; done
EOF"                                                        "a heredoc written to a file is not code"
expect 2 "bash <<'EOF'
while true; do sleep 5; done
EOF"                                                        "a heredoc a shell reads is code"
expect 0 "node -e 'for (let i = 0; i < 99; i++) { await sleep(200) }'" "a node script is not shell"
expect 0 "python - <<'PY'
while True:
    time.sleep(5)
PY"                                                         "a python heredoc is not shell"
expect 0 'grep -rn "gh run watch" docs'                     "gh run watch as a search pattern is not a command"
expect 0 "git commit -m 'docs: say to run \`gh run watch\` in the background'" "backticks in single quotes are text"
expect 0 "grep -rn '\`gh run watch\`' .claude"              "a backticked search pattern is text"
expect 0 'git commit -m "docs: say to run \`gh run watch\` in the background"' "escaped backticks in double quotes are text"
expect 0 'git commit -m "feat: block \`while true; do sleep 5; done\` loops"' "an escaped loop in a message is text"
expect 0 "echo 'x=\$(gh run watch 1)'"                      "a substitution in single quotes is text"
expect 2 'out=$(gh run watch 1)'                            "a watch in an assignment is blocked"
expect 2 'out=$(for i in 1 2 3; do sleep 30; done)'         "a loop in an assignment is blocked"
expect 2 'echo "run: $(gh run watch 1)"'                    "a substitution in double quotes runs"
expect 2 "echo \$(for x in 'a' 'b'; do sleep 40; done)"     "quoted words inside a substitution still count"
expect 2 "echo \$(bash -c 'while true; do sleep 1; done')"  "a bash -c inside a substitution is read"
expect 2 'out="$(gh run watch "$id" --exit-status)"'       "quotes inside a quoted substitution don't end it"
expect 2 'x="$(for f in "a" "b"; do sleep 40; done)"'       "a quoted loop inside a quoted substitution counts"
expect 0 '# while true; do sleep 5; done
ls'                                                         "a comment is not code"

# push-watch, which waits on CI by itself.
expect 2 'push-watch main'                                  "push-watch is blocked"
expect 2 'push-watch'                                       "push-watch with no arguments is blocked"
expect 2 'push-watch main 1800'                             "a long deadline of its own is blocked"
expect 2 'push-watch main 61'                               "a deadline just past the line is blocked"
expect 0 'push-watch main 60'                               "a 60-second deadline of its own runs"
expect 0 'timeout 60 push-watch main'                       "a 60-second timeout caps push-watch"
expect 2 'git commit -m x && bin/push-watch main | tail -1' "push-watch by path, in a chain and a pipe, is blocked"
expect 2 'bash bin/push-watch main'                         "push-watch handed to bash is blocked"
expect 2 '"$HOME/Developer/dotfiles/bin/push-watch" main | tail -1' "push-watch by a quoted path is blocked"
expect 2 'bash "bin/push-watch" main'                       "a quoted path handed to bash is blocked"
expect 2 'bash -x -eo pipefail bin/push-watch main'         "shell options before push-watch are skipped"
expect 0 'bash -n bin/push-watch'                           "a syntax check of push-watch runs"
expect 2 '(cd app && push-watch main)'                      "push-watch in a subshell is blocked"
expect 0 'files=(bin/push-watch bin/wait-for); shellcheck "${files[@]}"' "push-watch in an array is only named"
expect 2 'files=(a b); push-watch main'                     "push-watch after an array is blocked"
expect 0 'case $x in a) echo a ;; push-watch) echo hi ;; esac' "push-watch as a case pattern is only named"
expect 2 'case $x in a) echo a ;; b) push-watch main ;; esac' "push-watch run by a case is blocked"
expect 0 'push-watch() { echo stub; }; type push-watch'     "defining a push-watch function runs"
expect 2 'out=$(push-watch main)'                           "push-watch in a substitution is blocked"
expect 0 'push-watch main' "push-watch in the background runs" true
expect 0 'push-watch main &'                                "push-watch ended with & runs"
expect 0 'push-watch --help'                                "help for push-watch runs"
expect 0 'command -v push-watch && echo found'               "asking whether push-watch is installed runs"
expect 2 'command push-watch main'                          "push-watch behind \`command\` is blocked"
expect 0 'bash bin/push-watch.test.sh'                      "its test suite runs"
expect 0 'cat bin/push-watch; grep -n "push-watch main" README.md' "reading about push-watch runs"
expect 0 "git commit -m 'docs: run push-watch main'"        "push-watch in a message is text"

printf 'not json, but it says while true; do sleep 5; done' | bash "$guard" 2>/dev/null
if [ $? != 0 ]; then echo "FAIL  input that is not JSON is let through"; failed=1; fi

# A Monitor until-loop, as Claude Code 2.1.346 sent it on 2026-12-12, with the
# machine paths and session ids neutralised. The first fixture is what a hook
# group matching "Bash|Monitor" gets; the second is what a group matching only
# "Bash" gets for the same call, renamed to Bash with no timeout_ms, which
# nothing can tell from a foreground loop.
fixtures="$(dirname "$guard")/fixtures"
bash "$guard" <"$fixtures/monitor-pretooluse.json" 2>/dev/null
if [ $? != 0 ]; then echo "FAIL  a captured Monitor script is let through"; failed=1; fi
bash "$guard" <"$fixtures/monitor-seen-as-bash-pretooluse.json" 2>/dev/null
if [ $? != 2 ]; then echo "FAIL  the same Monitor call seen through a Bash-only matcher is blocked"; failed=1; fi

# So the guard must run only from groups whose matcher takes Monitor by name,
# which matchers do as an anchored regex.
settings="$(dirname "$guard")/../settings.json"
wiring=$(jq '[.hooks.PreToolUse[] | select(any(.hooks[]; .command | contains("foreground-wait-guard.sh"))) | .matcher]
  | length > 0 and all(.[]; . as $m | all("Bash", "Monitor"; test("^(" + $m + ")$")))' "$settings")
if [ "$wiring" != true ]; then echo "FAIL  settings.json runs the guard only under matchers that take both Bash and Monitor"; failed=1; fi

blocked_message=$(jq -n '{tool_input: {command: "gh run watch 1"}}' | bash "$guard" 2>&1 >/dev/null)
case "$blocked_message" in
  *run_in_background*) ;;
  *) echo "FAIL  a blocked command says to rerun it in the background, got: $blocked_message"; failed=1 ;;
esac

push_message=$(jq -n '{tool_input: {command: "push-watch main"}}' | bash "$guard" 2>&1 >/dev/null)
case "$push_message" in
  *"gh run watch"* | *wait-for*) echo "FAIL  a blocked push-watch gets advice meant for another wait, got: $push_message"; failed=1 ;;
  *push-watch*run_in_background*) ;;
  *) echo "FAIL  a blocked push-watch says to rerun it in the background, got: $push_message"; failed=1 ;;
esac

chunked_message=$(jq -n --arg c "timeout 55 bash -c 'until [ -s x ]; do sleep 3; done'" '{tool_input: {command: $c}}' | bash "$guard" 2>&1 >/dev/null)
case "$chunked_message" in
  *"cap the wait"*) echo "FAIL  a chunked wait isn't told to cap itself at 60 seconds, got: $chunked_message"; failed=1 ;;
  *"under 30"*) echo "FAIL  a chunked wait isn't told where the line is, got: $chunked_message"; failed=1 ;;
  *run_in_background*timeout\ 600*) ;;
  *) echo "FAIL  a chunked wait says to rerun it in the background with the whole wait as its timeout, got: $chunked_message"; failed=1 ;;
esac

# Advice to cap a loop at 60 seconds would lead straight into the chunk block.
loop_message=$(jq -n '{tool_input: {command: "until [ -f x ]; do sleep 1; done"}}' | bash "$guard" 2>&1 >/dev/null)
case "$loop_message" in
  *"timeout 60"*) echo "FAIL  an unbounded loop isn't told to cap itself at 60 seconds, got: $loop_message"; failed=1 ;;
  *run_in_background*) ;;
  *) echo "FAIL  an unbounded loop is told to rerun in the background, got: $loop_message"; failed=1 ;;
esac

# A loop that polls a URL with curl or wget is pointed at wait-for. The fixture
# is the command beach-scene sent on 2026-12-16, which fell back to plain
# sleeps after a block that only said to rerun it in the background.
url_message=$(bash "$guard" <"$fixtures/curl-loop-pretooluse.json" 2>&1 >/dev/null)
case "$url_message" in
  *"wait-for <url> <seconds>"*"Otherwise rerun"*run_in_background*) ;;
  *) echo "FAIL  beach-scene's curl loop is pointed at wait-for, got: $url_message"; failed=1 ;;
esac
wget_message=$(jq -n '{tool_input: {command: "while ! wget -q -O- localhost:3000; do sleep 2; done"}}' | bash "$guard" 2>&1 >/dev/null)
case "$wget_message" in
  *"wait-for <url>"*) ;;
  *) echo "FAIL  a wget loop on a URL is pointed at wait-for, got: $wget_message"; failed=1 ;;
esac
var_message=$(jq -n --arg c 'URL=http://localhost:3000; until curl -s "$URL"; do sleep 2; done' '{tool_input: {command: $c}}' | bash "$guard" 2>&1 >/dev/null)
case "$var_message" in
  *"wait-for <url>"*) ;;
  *) echo "FAIL  a curl loop on a URL kept in a variable is pointed at wait-for, got: $var_message"; failed=1 ;;
esac
case "$loop_message" in
  *wait-for*) echo "FAIL  a loop with no URL isn't pointed at wait-for, got: $loop_message"; failed=1 ;;
esac
gh_curl_message=$(jq -n '{tool_input: {command: "curl -s http://x; gh run watch 1"}}' | bash "$guard" 2>&1 >/dev/null)
case "$gh_curl_message" in
  *wait-for*) echo "FAIL  a gh watch beside a curl keeps the gh message, got: $gh_curl_message"; failed=1 ;;
esac

[ "$failed" = 0 ] && echo "foreground-wait-guard: all cases pass"
exit "$failed"
