#!/usr/bin/env bash
# Tests for hq's hooks, wait-guard.sh and session-start.sh, and the wait
# counter they share. Run: bash plugins/tc/skills/hq/hooks.test.sh
# The hooks run from a temp copy of this folder, where process-table.sh and
# finished-workers.sh are stand-ins that print fixtures, and fake hc and
# claude commands answer from files.
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failed=0

hq="$tmp/hq"
stub="$tmp/stub"
mkdir -p "$hq" "$stub/bin" "$tmp/home/.local/state/hq"
cp "$here/wait-guard.sh" "$here/session-start.sh" "$here/hq-waits.sh" "$hq/"
echo 'cat "$STUB/procs"' >"$hq/process-table.sh"
echo 'cat "$STUB/finished"' >"$hq/finished-workers.sh"
cat >"$stub/bin/hc" <<'EOF'
#!/usr/bin/env bash
case "$1" in
  get) cat "$STUB/me.json" ;;
  ls) cat "$STUB/ls.json" ;;
esac
EOF
cat >"$stub/bin/claude" <<'EOF'
#!/usr/bin/env bash
[ "$1" = agents ] && cat "$STUB/agents.json"
EOF
chmod +x "$stub/bin/hc" "$stub/bin/claude"
export STUB="$stub" PATH="$stub/bin:$PATH" HOME="$tmp/home" HC_TERMINAL_ID=t1
board="$HOME/.local/state/hq/board.md"

# me <tc.agent label>: HQ's terminal, whose foreground process is pid 100.
me() { jq -n --arg l "$1" '{address: "t1", labels: {"tc.agent": $l}, foreground: {pid: 100}}' >"$stub/me.json"; }
# children <status>...: HQ's children, one per status; null is a server.
children() {
  local s list="[]"
  for s in "$@"; do
    list=$(jq -c --argjson s "$s" '. + [{address: "t\(length + 2)", parent: "t1", status: $s}]' <<<"$list")
  done
  jq -n --argjson t "$list" '{terminals: ($t + [{address: "t1", parent: null, status: "working"}])}' >"$stub/ls.json"
}
# procs <line>...: the process table, as "<pid> <parent> <command line>".
procs() { printf '%s\n' "$@" >"$stub/procs"; }
claude_exe='100 1 "C:\Users\me\.local\bin\claude.exe"'
wrapper='201 100 "C:\Program Files\Git\bin\bash.exe" -c "eval '"'"'hc wait --children any --timeout 7200'"'"'"'
inner='202 201 "C:\Program Files\Git\usr\bin\bash.exe" -c "eval '"'"'hc wait --children any --timeout 7200'"'"'"'
wait_here='203 202 C:\Users\me\AppData\Local\Programs\herdr-core\hc.exe wait --children any --timeout 7200'
wait_unix='204 202 /usr/local/bin/hc wait --children any --timeout 7200'
single_wait='205 202 C:\Users\me\AppData\Local\Programs\herdr-core\hc.exe wait t9 --timeout 7200'
wait_elsewhere='302 301 C:\Users\me\AppData\Local\Programs\herdr-core\hc.exe wait --children any --timeout 7200'
# hq-wait.sh as the Bash tool runs it on Windows, carrying HQ's pid: the shell
# that started it handed over and exited, so its parent (400) is gone.
hq_wait='401 400 "C:\Program Files\Git\usr\bin\bash.exe" /c/Users/me/.claude/skills/hq/hq-wait.sh 100'
hq_wait_fork='402 401 "C:\Program Files\Git\usr\bin\bash.exe" /c/Users/me/.claude/skills/hq/hq-wait.sh 100'
wait_in_hq_wait='403 402 C:\Users\me\AppData\Local\Programs\herdr-core\hc.exe wait --children any --timeout 7200'

# guard <stop_hook_active> <what the case shows> <expected output: "quiet" or a pattern>
guard() {
  local out code
  out=$(jq -n --argjson a "$1" '{stop_hook_active: $a}' | bash "$hq/wait-guard.sh" 2>&1)
  code=$?
  [ "$code" = 0 ] || { echo "FAIL  wait guard, $2: exited $code"; failed=1; }
  if [ "$3" = quiet ]; then
    [ -z "$out" ] || { echo "FAIL  wait guard, $2: wanted no output, got: $out"; failed=1; }
  elif ! printf '%s' "$out" | grep -qE "$3"; then
    echo "FAIL  wait guard, $2: wanted /$3/, got: ${out:-nothing}"
    failed=1
  fi
}

me hq
children '"working"' '"done"' null
procs "$claude_exe" "$wrapper" "$inner" "$wait_here"
guard false "a wait under HQ keeps it quiet" quiet
procs "$claude_exe" "$wrapper" "$inner" "$wait_unix"
guard false "a wait whose hc runs from a Unix path counts" quiet
procs "$claude_exe" "$hq_wait" "$hq_wait_fork" "$wait_in_hq_wait"
guard false "the wait inside hq-wait.sh counts after its starting shell is gone" quiet
procs "$claude_exe" "$wrapper" "$inner" "$wait_here" "$hq_wait" "$hq_wait_fork" "$wait_in_hq_wait"
[ "$(bash "$hq/hq-waits.sh" 100)" = 2 ] || { echo "FAIL  a bare wait beside hq-wait.sh's should count as two, got $(bash "$hq/hq-waits.sh" 100)"; failed=1; }
procs "$claude_exe" "$hq_wait" "$hq_wait_fork" "$wait_in_hq_wait"
[ "$(bash "$hq/hq-waits.sh" 100)" = 1 ] || { echo "FAIL  hq-wait.sh with its subshell and its wait should count as one, got $(bash "$hq/hq-waits.sh" 100)"; failed=1; }
procs "$claude_exe" "$hq_wait" "$hq_wait_fork"
guard false "hq-wait.sh between two of its short waits, or pausing, still counts" quiet
# hq-wait.sh that couldn't learn HQ's pid, as the Bash tool runs it on macOS.
bash_tool='501 100 /bin/zsh -c "eval '"'"'bash ~/.claude/skills/hq/hq-wait.sh'"'"' < /dev/null && pwd -P >| /tmp/cwd"'
unowned='502 501 bash /Users/me/.claude/skills/hq/hq-wait.sh'
unowned_fork='503 502 bash /Users/me/.claude/skills/hq/hq-wait.sh'
procs "$claude_exe" "$bash_tool" "$unowned" "$unowned_fork"
[ "$(bash "$hq/hq-waits.sh" 100)" = 1 ] || { echo "FAIL  hq-wait.sh with no pid under HQ should count as one, got $(bash "$hq/hq-waits.sh" 100)"; failed=1; }
procs "$claude_exe" "${unowned/ 501 / 999 }" "$unowned_fork"
[ "$(bash "$hq/hq-waits.sh" 100)" = 0 ] || { echo "FAIL  hq-wait.sh with no pid outside HQ shouldn't count, got $(bash "$hq/hq-waits.sh" 100)"; failed=1; }
procs "$claude_exe" "${hq_wait% 100} 999" "${hq_wait_fork% 100} 999" "$wait_in_hq_wait"
guard false "an hq-wait.sh left by another HQ isn't this HQ's wait" 'No background hc wait'

procs "$claude_exe" "$wrapper" "$inner" "$single_wait" "$wait_elsewhere"
guard false "only another terminal's wait and a single-worker wait" '"additionalContext": *"No background hc wait --children is running for HQ, so 2 agent\(s\)'
guard false "the message also goes to me" '"systemMessage": *"No background'
guard false "the hook event is named" '"hookEventName": *"Stop"'
procs "$claude_exe" "$wrapper" "$inner"
guard false "shells whose command lines name the wait aren't the wait" 'No background hc wait'
guard true "stop_hook_active set" quiet
procs
guard false "a process list that can't be read" quiet

children null
guard false "only server children" quiet
children
guard false "no children" quiet
children '"working"'
me hq-retired
guard false "a terminal that isn't HQ" quiet
me hq
(unset HC_TERMINAL_ID; jq -n '{stop_hook_active: false}' | bash "$hq/wait-guard.sh" >"$tmp/out" 2>&1)
[ -s "$tmp/out" ] && { echo "FAIL  wait guard outside the desktop app is quiet"; failed=1; }

# start <source> <session id> [notice]: runs the startup hook, checks its exit
# code. settings.json runs it once with notice, for the Read line, and once
# without, for everything else.
start() {
  out=$(jq -n --arg s "$1" --arg id "$2" '{source: $s, session_id: $id}' | bash "$hq/session-start.sh" $3 2>&1)
  local code=$?
  [ "$code" = 0 ] || { echo "FAIL  session start ($1 $3): exited $code"; failed=1; }
}
has() { printf '%s\n' "$out" | grep -qE "$1" || { echo "FAIL  session start, $2: wanted /$1/, got: ${out:-nothing}"; failed=1; }; }
lacks() { printf '%s\n' "$out" | grep -qE "$1" && { echo "FAIL  session start, $2: didn't want /$1/, got: $out"; failed=1; }; }

echo '[{"pid": 100, "sessionId": "s1", "name": "hq"}, {"pid": 9, "sessionId": "s2", "name": "hq-old"}]' >"$stub/agents.json"
echo "No done or idle workers." >"$stub/finished"
children '"working"'
procs "$claude_exe" "$wrapper" "$inner" "$wait_here"
: >"$board"

start compact s1 notice
has "^This is HQ after a compact\. Use the Read tool on .*/hq/SKILL\.md now" "after a compaction it says to Read the core"
lacks "rename|finished-workers|board is|background hc wait|recorded" "the notice run prints only the Read line"
start resume s1 notice
has "^This is HQ after a resume\." "after a resume too"
start startup s1 notice
has "^This terminal is HQ\. The hq skill's core is .*/hq/SKILL\.md\.$" "on startup it gives the core's path"

start startup s1
[ -z "$out" ] || { echo "FAIL  session start, a healthy HQ's plain run is quiet, got: $out"; failed=1; }

start compact s2
has "session name is hq-old, not hq.*/rename hq" "a wrong session name asks for /rename hq"
start compact s3
lacks "rename" "a session claude agents doesn't list gets no rename line"

printf 'end   nav-flicker (t4): done\n      ended nav-flicker (t4); its close is in closes-archive/\n' >"$stub/finished"
session_file="$HOME/.local/state/hq/session-id"
start resume s9
has "this session \(s9\) isn't the one HQ recorded \(s1\)" "a resume of another conversation is warned about"
lacks "finished-workers.sh --apply ran" "and ends no workers"
start clear s7
lacks "recorded" "/clear records the new session"
start resume s7
has "^finished-workers.sh --apply ran" "so resuming it later counts as HQ"
rm -f "$session_file"
start resume s8
has "^finished-workers.sh --apply ran" "with nothing recorded, the first session counts as HQ"
[ "$(cat "$session_file")" = s8 ] || { echo "FAIL  session start, first use records the session, got: $(cat "$session_file")"; failed=1; }
start startup s1
# A new HQ is labeled by /hq after its startup run, so it first gets here on a
# compaction or resume, in a terminal the record doesn't name.
HC_TERMINAL_ID=t5 start compact s5
has "^finished-workers.sh --apply ran" "a new HQ terminal's first compaction counts as HQ"
[ "$(cat "$session_file")" = s5 ] || { echo "FAIL  session start, a new HQ terminal records its session, got: $(cat "$session_file")"; failed=1; }
HC_TERMINAL_ID=t5 start resume s6
has "this session \(s6\) isn't the one HQ recorded \(s5\)" "then another conversation resumed in that terminal is warned about"
start startup s1

start compact s1
has "^finished-workers.sh --apply ran" "it reports what --apply did"
has "ended nav-flicker \(t4\)" "with the ended worker"

procs "$claude_exe" "$wrapper" "$inner" "$wait_here" "$wait_unix"
start compact s1
has "^2 background hc wait --children are running for HQ" "it warns about a second wait"
procs "$claude_exe" "$wrapper" "$inner"
start resume s1
has "^No background hc wait --children is running for HQ, so 1 agent" "it says when no wait is running"
children
start resume s1
lacks "background hc wait" "no children, no wait needed"

for i in $(seq 1 101); do echo "line $i"; done >"$board"
start compact s1
has "^The board is 101 lines, over 100\." "it warns about a long board"
sed -i.bak '$d' "$board"
start compact s1
lacks "board is" "a 100-line board is fine"

me hq-retired
start compact s1
[ -z "$out" ] || { echo "FAIL  session start outside HQ is quiet, got: $out"; failed=1; }

[ "$failed" = 0 ] && echo "All hq hook tests pass."
exit "$failed"
