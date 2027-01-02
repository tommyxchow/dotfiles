#!/usr/bin/env bash
# Tests for hq's hooks, wait-guard.sh and session-start.sh, and the wait
# counter they share. Run: bash plugins/tc/skills/hq/hooks.test.sh
# The hooks run from a temp copy of this folder, where process-table.sh and
# finished-workers.sh are stand-ins that print fixtures, and fake hc and
# claude commands answer from files.
. "$(dirname "$0")/../../../../.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
# In the shell's own form, since the colon of a C:/ path would split PATH.
tmp="$(mktemp -d)" && tmp="$(cd "$tmp" && pwd)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0
# Hook launches dominate on Windows. Run independent groups beside each
# other, each with its own home. Keep the cases that share a record in order.
parts="${parts:-waits sessions closes}" # hooks-start.test.sh runs the rest.
if [ $# = 0 ]; then
  for part in $parts; do
    bash "$0" "$part" >"$tmp/$part" 2>&1 || echo "$part" >>"$tmp/failed" &
  done
  wait
  for part in $parts; do cat "$tmp/$part"; done
  [ ! -e "$tmp/failed" ] || exit 1
  echo "All hq hook tests pass."
  exit 0
fi
case " $parts " in *" $1 "*) ;; *) echo "Unknown hook test group: $1" >&2; exit 64 ;; esac
# In a time zone where it's about noon now, as herdr-app/test/midday.mjs does, since a retro is asked for once a day that starts at 5am.
ahead=$((12 - 10#$(date -u +%H)))
[ "$ahead" -lt 0 ] && export TZ="Etc/GMT+${ahead#-}" || export TZ="Etc/GMT-$ahead"

hq="$tmp/hq"
stub="$tmp/stub"
mkdir -p "$hq" "$stub/bin" "$tmp/home/.local/state/hq"
cp "$here/wait-guard.sh" "$here/session-start.sh" "$here/hq-waits.sh" "$here/reminders.sh" "$here/board.sh" "$here/busy.jq" "$hq/"
echo 'printf "%s\n" "$(<"$STUB/procs")"' >"$hq/process-table.sh"
echo 'printf "%s\n" "$(<"$STUB/finished")"' >"$hq/finished-workers.sh"
cat >"$stub/bin/hc" <<'EOF'
#!/bin/bash
case "$1" in
  get) printf '%s\n' "$(<"$STUB/me.json")" ;;
  ls)
    file="$STUB/ls.json"
    if [ "$2" = --label ]; then
      file="$STUB/label-${3#tc.agent=}.json"
      [ -f "$file" ] || { echo '{"terminals":[]}'; exit 0; }
    fi
    printf '%s\n' "$(<"$file")" ;;
esac
EOF
cat >"$stub/bin/claude" <<'EOF'
#!/bin/bash
[ "$1" = agents ] && printf '%s\n' "$(<"$STUB/agents.json")"
EOF
chmod +x "$stub/bin/hc" "$stub/bin/claude"
export STUB="$stub" PATH="$stub/bin:$PATH" HOME="$tmp/home" HC_TERMINAL_ID=t1
[ "$(command -v hc)" = "$stub/bin/hc" ] || { echo "FAIL  the fake hc isn't the one found, so nothing ran" >&2; exit 1; }
board="$HOME/.local/state/hq/board.md"

# me <tc.agent label>: HQ's terminal, whose foreground process is pid 100.
# What the cases feed the hooks is written by bash alone, since starting a jq for each is slow on Windows.
me() { printf '{"address": "t1", "labels": {"tc.agent": "%s"}, "foreground": {"pid": 100}}\n' "$1" >"$stub/me.json"; }
# children <status>...: HQ's children, one per status, named w2, w3, and on.
# server has no status, starting is an agent that hasn't reported one yet,
# and dead is a launch that ended before it reported one.
children() {
  local s is n=1
  {
    printf '{"terminals": ['
    for s in "$@"; do
      n=$((n + 1))
      case "$s" in
        server) is='"status": null, "agent": "pnpm", "turn": 0, "state": "live"' ;;
        starting) is='"status": null, "agent": "claude-code", "turn": 0, "state": "live"' ;;
        dead) is='"status": null, "agent": "claude-code", "turn": 0, "state": "finished"' ;;
        *) is="\"status\": \"$s\", \"agent\": \"claude-code\", \"turn\": 1, \"state\": \"live\"" ;;
      esac
      printf '{"address": "t%s", "name": "w%s", "parent": "t1", %s},\n' "$n" "$n" "$is"
    done
    echo '{"address": "t1", "parent": null, "status": "working"}]}'
  } >"$stub/ls.json"
}
closes="$HOME/.local/state/hq/closes"
mkdir -p "$closes/seen"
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
  out=$(bash "$hq/wait-guard.sh" <<<"{\"stop_hook_active\": $1}" 2>&1)
  code=$?
  [ "$code" = 0 ] || { echo "FAIL  wait guard, $2: exited $code"; failed=1; }
  if [ "$3" = quiet ]; then
    [ -z "$out" ] || { echo "FAIL  wait guard, $2: wanted no output, got: $out"; failed=1; }
  elif ! grep -qE "$3" <<<"$out"; then
    echo "FAIL  wait guard, $2: wanted /$3/, got: ${out:-nothing}"
    failed=1
  fi
}

me hq
children working done server
if [ "$1" = waits ]; then
procs "$claude_exe" "$wrapper" "$inner" "$wait_here"
guard false "a worker working and a wait running keep it quiet" quiet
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
guard false "a worker working, with only another terminal's wait and a single-worker wait" '"additionalContext": *"No background hc wait --children is running for HQ, so 1 worker\(s\) working or blocked \(w2\) could finish unnoticed\. Start one now with the Bash tool.s run_in_background: bash .*/hq-wait\.sh"'
guard false "the message also goes to me" '"systemMessage": *"No background'
guard false "the hook event is named" '"hookEventName": *"Stop"'
: >"$HOME/.local/state/hq/restarting"
guard false "a restart on its way asks for no wait" quiet
touch -t 202601010000 "$HOME/.local/state/hq/restarting"
guard false "one that was cut off long ago doesn't count" 'No background hc wait'
rm -f "$HOME/.local/state/hq/restarting"
fi

if [ "$1" = sessions ]; then
procs "$claude_exe" "$wrapper" "$inner" "$single_wait" "$wait_elsewhere"
# With no child at work, a session I started myself asks for a wait too, and one in the cloud.
cp "$stub/ls.json" "$stub/ls.was"
children idle
echo 'if (process.argv[2] === "working") console.log("look\nnav");' >"$hq/own-sessions.mjs"
guard false "one of my own at work with no wait running" 'a session the user started \(look, nav\) finishes or needs them'
procs "$claude_exe" "$hq_wait" "$hq_wait_fork"
guard false "one of my own at work with a wait running" quiet
procs "$claude_exe" "$wrapper" "$inner" "$single_wait" "$wait_elsewhere"
rm "$hq/own-sessions.mjs"
guard false "none of my own at work asks for no wait" quiet
cp "$stub/ls.was" "$stub/ls.json"
printf '#!/bin/bash\necho "$*" >>"$STUB/cloud.asked"\ncat "$STUB/cloud.json"\n' >"$stub/bin/cloud-sessions"
chmod +x "$stub/bin/cloud-sessions"
cp "$stub/ls.json" "$stub/ls.was"
children idle
mkdir -p "$HOME/.local/state/cloud-sessions/noted"
: >"$HOME/.local/state/cloud-sessions/noted/session_a.json"
echo '{"sessions": [{"name": "lists"}]}' >"$stub/cloud.json"
guard false "a cloud session with no wait running" 'a session in the cloud \(lists\) needs the user'
echo '{"sessions": [{"name": "nav", "state": "idle", "place": "Boxes"}, {"name": "lists", "state": "running"}]}' >"$stub/cloud.json"
guard false "an idle one in the cloud isn't waited for" 'a session in the cloud \(lists\) needs the user'
echo '{"sessions": [{"name": "nav", "state": "idle"}]}' >"$stub/cloud.json"
guard false "with only idle ones in the cloud there's nothing to wait for" quiet
echo '{"sessions": []}' >"$stub/cloud.json"
guard false "none in the cloud asks for no wait" quiet
rm -rf "$HOME/.local/state/cloud-sessions"
echo '{"sessions": [{"name": "lists"}]}' >"$stub/cloud.json"
guard false "with none noted nobody is asked" quiet
mkdir -p "$HOME/.config"
echo '{"cloud": {"start": ["a"], "list": ["b"]}}' >"$HOME/.config/cloud-sessions.json"
guard false "another system lists its own, so none is noted" 'a session in the cloud \(lists\) needs the user'
grep -qx "list --soon" "$stub/cloud.asked" || { echo "FAIL  the hook has ten seconds, so it asks for a list that's there soon"; failed=1; }
echo '{"sessions": [{"name": "lists", "place": "Boxes"}, {"name": "nav", "place": "Boxes"}]}' >"$stub/cloud.json"
guard false "a cloud with a name of its own is called that" 'a session in Boxes \(lists, nav\) needs the user'
rm "$stub/cloud.asked"
procs "$claude_exe" "$hq_wait" "$hq_wait_fork"
guard false "with a wait running there's nothing to say, so nobody is asked" quiet
[ ! -e "$stub/cloud.asked" ] || { echo "FAIL  a list was asked for though a wait runs"; failed=1; }
procs "$claude_exe" "$wrapper" "$inner" "$single_wait" "$wait_elsewhere"
rm "$HOME/.config/cloud-sessions.json"
mv "$stub/ls.was" "$stub/ls.json"
# A question in HQ's Next block that the Inbox can't show. The real script runs
# here, since it reads the Inbox's own reader beside it.
asked() {
  local out
  printf '## Needs you\n%s\n' "$1" >"$board"
  out=$(jq -n --arg m "$2" '{stop_hook_active: false, last_assistant_message: $m}' | bash "$here/wait-guard.sh" 2>&1 | jq -r '.hookSpecificOutput.additionalContext // empty' 2>/dev/null)
  if [ "$3" = quiet ]; then printf '%s' "$out" | grep -q Inbox && { echo "FAIL  wait guard, $4: said $out"; failed=1; }
  elif ! printf '%s' "$out" | grep -qE "$3"; then echo "FAIL  wait guard, $4: wanted /$3/, got: ${out:-nothing}"; failed=1; fi
}
next=$(printf 'Live now.\n\nNext (reply 138a)\n- **138.** hq: which line?')
asked '- OPEN **138** hq (12/22): which line: a (pick): dry / b: none' "$next" 'does not show 138 from your Next block.*`- \*\*7\.\*\* name: words\? a \(pick\) choice, why' "a question in a shape the Inbox can't read is said"
asked '- 138. hq: which line? (a, pick: dry / b: none)' "$next" 'shows 138 with no reason' "and so is a pick with no reason"
asked '- **138.** hq: which line? a (pick) dry, since it lasts / b none' "$next" quiet "one it shows with its reason is fine"
asked '' 'Next I will wait. Nothing needs you.' quiet "a message with no question says nothing"
: >"$board"

# retro <when I last typed> <pattern or quiet> <what the case shows>
mkdir -p "$tmp/retro"
due() { echo "console.log(process.argv[2] === 'due' ? '$1' : '')" >"$tmp/retro/day.mjs" && rm -f "$HOME/.local/state/retro/asked"; }
due 2026-12-22
retro() {
  local out
  printf '{"type":"user","timestamp":"%s","origin":{"kind":"human"}}\n' "$1" >"$tmp/typed.jsonl"
  out=$(jq -n --arg t "$tmp/typed.jsonl" '{stop_hook_active: false, transcript_path: $t}' | bash "$hq/wait-guard.sh" 2>&1 | jq -r '.hookSpecificOutput.additionalContext // empty')
  if [ "$2" = quiet ]; then ! printf '%s' "$out" | grep -q retro; else printf '%s' "$out" | grep -qE "$2"; fi ||
    { echo "FAIL  wait guard, $3: got ${out:-nothing}"; failed=1; }
}
retro 2026-01-01T12:00:00.000Z quiet "no retro before I've written that day"
retro "$(jq -nr 'now | todate | sub("Z$"; ".000Z")')" 'The retro for 2026-12-22 is due' "the last busy day's retro is due once I've written"
retro "$(jq -nr 'now | todate | sub("Z$"; ".000Z")')" quiet "it says so once a day"
due '2026-12-22 recap'
retro "$(jq -nr 'now | todate | sub("Z$"; ".000Z")')" 'The recap of 2026-12-22 lacks .* second pass' "a recap that work came after"
due '2026-12-22 quiet'
retro "$(jq -nr 'now | todate | sub("Z$"; ".000Z")')" '2026-12-22 was a quiet day .* yourself' "a quiet day is HQ's own to write"
fi

if [ "$1" = waits ]; then
printf '%s' '{"stop_hook_active": fal' | bash "$hq/wait-guard.sh" 2>/dev/null | grep -q 'No background hc wait' ||
  { echo "FAIL  wait guard, HQ still hears of a missing wait when what Claude Code sent can't be read"; failed=1; }
procs "$claude_exe" "$wrapper" "$inner"
guard false "shells whose command lines name the wait aren't the wait" 'No background hc wait'
HC_SESSION=try-1-2 guard false "one labeled hq in a private test window" quiet
guard true "stop_hook_active set" quiet
procs
guard false "a process list that can't be read" quiet

procs "$claude_exe"
children done idle server
guard false "no worker working and no wait" quiet
children blocked done
guard false "a worker blocked mid-turn needs a wait too" 'so 1 worker\(s\) working or blocked \(w2\) could'
children starting
guard false "a worker still starting up needs a wait too" 'so 1 worker\(s\) working or blocked \(w2\) could'
children working done working
guard false "every working worker is named" 'so 2 worker\(s\) working or blocked \(w2, w4\) could'
children dead done
guard false "a launch that died before reporting doesn't count" quiet
children server
guard false "only server children" quiet
children
guard false "no children" quiet
fi

if [ "$1" = closes ]; then
procs "$claude_exe"
# A close file left directly in closes/ is one HQ hasn't read, like a worker
# the user typed into while no wait ran.
children done
id=01234567-89ab-4cde-8123-456789abcdef
now=$(date +%s)
pending=w2-pending-${now}000-$id
echo "Saving." >"$closes/$pending.md"
echo "- w2: reading $pending.md" >"$board"
guard false "a pending file mentioned on the board stays quiet during the save" quiet
mv "$closes/$pending.md" "$closes/w2-pending-$((now-20))000-$id.md"
guard false "a done child's interrupted save is named by its pending file" 'closes/: w2-pending-.*\.md\.'
mv "$closes"/w2-pending-*.md "$closes/seen/"
rm -f "$board"
echo "close" >"$closes/w2.md"
guard false "an unread close with nothing working" '"additionalContext": *"Unread close file\(s\) in ~/\.local/state/hq/closes/: w2\.md\. '
children done working
procs "$claude_exe" "$wrapper" "$inner" "$wait_here"
guard false "a done worker's close is named even while a wait runs" 'Unread close file\(s\) in ~/\.local/state/hq/closes/: w2\.md\.'
procs "$claude_exe"
guard false "an unread close and a worker with no wait share one message" 'could finish unnoticed\. Start one now with .*hq-wait\.sh Unread close file\(s\)'
# A close written while the worker is still working is a progress note, so it
# waits until the worker is done rather than calling HQ into a turn now.
children working
procs "$claude_exe" "$wrapper" "$inner" "$wait_here"
guard false "a working worker's close is a progress note and stays quiet" quiet
children done
procs "$claude_exe"
guard false "a worker the user typed into that went from working to done with no wait is named" 'closes/: w2\.md\.'
procs "$claude_exe" "$wrapper" "$inner" "$wait_here"
children blocked
guard false "a blocked worker's close is named" 'closes/: w2\.md\.'
children working idle
echo "close" >"$closes/w3.md"
guard false "only the finished worker's close is named beside a working one's" 'closes/: w3\.md\. '
rm -f "$closes/w3.md"
procs "$claude_exe"
mv "$closes/w2.md" "$closes/seen/w2.md"
children done
guard false "a close already moved to seen/ is quiet" quiet
echo "close" >"$closes/helper.md"
guard false "a close from a session HQ doesn't track is quiet" quiet
echo "- helper · dotfiles · picked up · me" >"$board"
guard false "a close from a session the board tracks is named" 'closes/: helper\.md\.'
echo '{"terminals":[{"address":"t9","status":"working","state":"live"}]}' >"$stub/label-helper.json"
guard false "a picked-up session's close while it works is a progress note" quiet
echo '{"terminals":[{"address":"t9","status":"idle","state":"live"}]}' >"$stub/label-helper.json"
guard false "a picked-up session's close is named once it is done" 'closes/: helper\.md\.'
rm -f "$stub/label-helper.json"
echo "- helper · not tracked" >"$board"
guard false "a close from a session the board marks not tracked is quiet" quiet
rm -f "$closes/helper.md" "$board"
echo "close" >"$closes/w3.md"
guard true "stop_hook_active set, with an unread close" quiet
rm -f "$closes/w3.md"
fi

if [ "$1" = kept ]; then
# A worker whose close was read a while ago and that still sits open.
kept="$HOME/.local/state/hq/kept"
told="$HOME/.local/state/hq/kept-told"
rm -f "$closes/seen/"*.md "$told"
children done done working
echo "close" >"$closes/seen/w2.md"
printf 't2\t1\t0\t0\tits close asks you something\n' >"$kept"
procs "$claude_exe" "$wrapper" "$inner" "$wait_here"
guard false "a close read moments ago is no reason to speak up" quiet
touch -t 202001010000 "$closes/seen/w2.md"
guard true "stop_hook_active set, with a finished worker still open" quiet
guard false "a finished worker still open is named with why" '"additionalContext": *"w2 is done and its close is read, but its session is still open: its close asks you something\. Settle it as finishing\.md says\."'
guard false "and said once, not every turn" quiet
awk -F'\t' '{ print $1 - 7200 "\t" $2 }' "$told" >"$told.old" && mv "$told.old" "$told"
guard false "and again two hours later" 'w2 is done'
printf 't2\t1\t0\t0\tuncommitted changes in /x\n' >"$kept"
guard false "or when the reason changes" 'still open: uncommitted changes in /x\.'
printf 't2\t1\t0\t1\tPR #4 is still open\n' >"$kept"
guard false "a quiet reason stays quiet" quiet
printf 't2\t1\t0\tuntil\tits close is unread\n' >"$kept"
guard false "a close read since --apply found it unread no longer keeps it quiet" "w2 is done.*--apply hasn't looked at it since"
# HQ writes the question on the board after --apply, and deletes it once I
# answer, with no --apply between.
rm -f "$told"
printf 't2\t1\t0\t0\tits close asks you something\n' >"$kept"
printf '## Needs you\n\n- **7.** w2: drop the page?\n\n## Workers\n' >"$board"
guard false "a worker Needs you names is quiet" quiet
grep -q "^t2$(printf '\t')1$(printf '\t')1$(printf '\t')" "$kept" || { echo "FAIL  wait guard notes that Needs you named w2 at this turn"; failed=1; }
printf '## Needs you\n\n## Workers\n' >"$board"
guard false "and named once the question is gone" "w2 is done.*--apply hasn't looked at it since"
# An open PR that Needs you named for a while is still an open PR.
rm -f "$told"
printf 't2\t1\t0\t1\tPR #4 is still open\n' >"$kept"
printf '## Needs you\n\n- **8.** w2: merge its PR?\n' >"$board"
guard false "a worker with an open PR that Needs you names is quiet" quiet
printf '## Needs you\n' >"$board"
guard false "and stays quiet once Needs you stops naming it" quiet
rm -f "$board" "$told"
printf 't2\t9\t0\t0\tits close asks you something\n' >"$kept"
guard false "a worker --apply hasn't looked at since its last turn is named" "w2 is done.*--apply hasn't looked at it since"
rm -f "$told"
echo "close" >"$closes/w2.md"
guard false "with a newer close unread, only that is named" 'Unread close file\(s\) in [^:]*: w2\.md\.[^:]*only this way\."'
rm -f "$closes/w2.md"
children working done
guard false "one that went back to work is quiet" quiet
children server done
guard false "one that ended is quiet" quiet
rm -f "$closes/seen/"*.md "$kept" "$told"

children working
me hq-retired
guard false "a terminal that isn't HQ" quiet
me hq
(unset HC_TERMINAL_ID; jq -n '{stop_hook_active: false}' | bash "$hq/wait-guard.sh" >"$tmp/out" 2>&1)
[ -s "$tmp/out" ] && { echo "FAIL  wait guard outside the desktop app is quiet"; failed=1; }
fi

if [ "$1" = startup ] || [ "$1" = reminders ]; then
# start <source> <session id> [notice]: runs the startup hook, checks its exit
# code. settings.json runs it once with notice, for the Read line, and once
# without, for everything else.
start() {
  out=$(bash "$hq/session-start.sh" $3 <<<"{\"source\": \"$1\", \"session_id\": \"$2\"}" 2>&1)
  local code=$?
  [ "$code" = 0 ] || { echo "FAIL  session start ($1 $3): exited $code"; failed=1; }
}
has() { grep -qE "$1" <<<"$out" || { echo "FAIL  session start, $2: wanted /$1/, got: ${out:-nothing}"; failed=1; }; }
lacks() { grep -qE "$1" <<<"$out" && { echo "FAIL  session start, $2: didn't want /$1/, got: $out"; failed=1; }; }

echo '[{"pid": 100, "sessionId": "s1", "name": "hq"}, {"pid": 9, "sessionId": "s2", "name": "hq-old"}]' >"$stub/agents.json"
finished_worker() {
  printf 'end   nav-flicker (t4): done\n      ended nav-flicker (t4); its close is in closes-archive/\n' >"$stub/finished"
}
children working
procs "$claude_exe" "$wrapper" "$inner" "$wait_here"
: >"$board"
fi

if [ "$1" = startup ]; then
finished_worker
out=$(bash "$hq/session-start.sh" <<<'{"source":"compact","session_id":"s1","agent_id":"agent-test","agent_type":"Explore"}')
[ -z "$out" ] && [ ! -f "$HOME/.local/state/hq/session-id" ] || { echo "FAIL  a compacting subagent ran HQ startup"; failed=1; }
echo "No done or idle workers." >"$stub/finished"
start compact s1 notice
has "^This is HQ after a compact\. Use the Read tool on .*/hq/SKILL\.md now" "after a compaction it says to Read the core"
lacks "rename|finished-workers|board is|background hc wait|recorded" "the notice run prints only the Read line"
start resume s1 notice
has "^This is HQ after a resume\." "after a resume too"
start startup s1 notice
has "^This terminal is HQ\. The hq skill's core is .*/hq/SKILL\.md\.$" "on startup it gives the core's path"

start startup s1
[ -z "$out" ] || { echo "FAIL  session start, a healthy HQ's plain run is quiet, got: $out"; failed=1; }

# A second live session named hq, as an old HQ that was never renamed.
cp "$stub/agents.json" "$stub/one.json"
jq '. + [{pid: 7, sessionId: "s0", name: "hq", cwd: "/x/old"}]' "$stub/one.json" >"$stub/agents.json"
start startup s1
has "^Another live session is named hq too \(process 7\)" "a second live hq is said"
cp "$stub/one.json" "$stub/agents.json"

start compact s2
has "session name is hq-old, not hq.*/rename hq" "a wrong session name asks for /rename hq"
start compact s3
lacks "rename" "a session claude agents doesn't list gets no rename line"

finished_worker
session_file="$HOME/.local/state/hq/session-id"
start resume s9
has "this session \(s9\) isn't the one HQ recorded \(s1\)" "a resume of another conversation is warned about"
lacks "finished-workers.sh --apply ran" "and ends no workers"
start clear s7
lacks "recorded" "/clear records the new session"
[ "$(tr '\n' ' ' <"$HOME/.local/state/hq/session-ids")" = "s1 s7 " ] || { echo "FAIL  session start, the last HQ's chat can still be found after a /clear, got: $(cat "$HOME/.local/state/hq/session-ids")"; failed=1; }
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
HC_SESSION=try-1-2 start startup s4
[ -z "$out" ] && [ "$(cat "$session_file")" = s1 ] || { echo "FAIL  session start, one labeled hq in a private test window leaves HQ's record alone, got: $out, $(cat "$session_file")"; failed=1; }
fi

if [ "$1" = reminders ]; then
# Resume a healthy HQ with a worker that --apply just ended.
echo s1 >"$HOME/.local/state/hq/session-id"
echo t1 >"$HOME/.local/state/hq/session-terminal"
finished_worker
start compact s1
has "^finished-workers.sh --apply ran" "it reports what --apply did"
has "ended nav-flicker \(t4\)" "with the ended worker"

procs "$claude_exe" "$wrapper" "$inner" "$wait_here" "$wait_unix"
start compact s1
has "^2 background hc wait --children are running for HQ" "it warns about a second wait"
procs "$claude_exe" "$wrapper" "$inner"
start resume s1
has "^No background hc wait --children is running for HQ, so 1 worker\(s\) working or blocked \(w2\) could finish unnoticed" "it says when a worker works with no wait"
children done idle
start resume s1
lacks "background hc wait" "nothing working, no wait needed"
echo "close" >"$closes/w2.md"
start resume s1
has "^Unread close file\(s\) in ~/\.local/state/hq/closes/: w2\.md\." "it names an unread close"
children working
procs "$claude_exe" "$wrapper" "$inner" "$wait_here"
start resume s1
lacks "Unread close" "a working worker's close is a progress note it leaves alone"
procs "$claude_exe" "$wrapper" "$inner"
children done idle
rm -f "$closes/w2.md"
children
start resume s1
lacks "background hc wait" "no children, no wait needed"

for i in $(seq 1 101); do echo "line $i"; done >"$board"
start compact s1
has "^The board is 101 lines, over 100\." "it warns about a long board"
lacks "utopilot" "it says nothing of autopilot while that is off"
date +%s >"$HOME/.local/state/hq/autopilot"
start compact s1
has "^Autopilot has been on since [0-9][0-9]:[0-9][0-9][AP]M\. Read autopilot\.md\.$" "it says when autopilot is on"
rm -f "$HOME/.local/state/hq/autopilot"
sed -i.bak '$d' "$board"
start compact s1
lacks "board is" "a 100-line board is fine"

me hq-retired
start compact s1
[ -z "$out" ] || { echo "FAIL  session start outside HQ is quiet, got: $out"; failed=1; }
fi

[ "$failed" = 0 ] && echo "HQ hooks $1: all passed"
exit "$failed"
