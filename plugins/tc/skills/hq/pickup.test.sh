#!/usr/bin/env bash
# Tests for pickup.sh: the pushes CI failed, which closes to read, what
# inbox-check.sh prints, and which agents and how much memory it counts.
# Run: bash plugins/tc/skills/hq/pickup.test.sh
# pickup.sh runs from a temp copy with a fake hc and gh. The activity command is
# the real one, on a log in a throwaway home folder, so the two can't drift.
. "$(dirname "$0")/../../../../.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
# In the shell's own form, since the colon of a C:/ path would split PATH.
tmp="$(mktemp -d)" && tmp="$(cd "$tmp" && pwd)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0
# In a time zone where it's about noon now, as herdr-app/test/midday.mjs does, so a push written as today's is never yesterday's by
# the time it's read.
ahead=$((12 - 10#$(date -u +%H)))
[ "$ahead" -lt 0 ] && export TZ="Etc/GMT+${ahead#-}" || export TZ="Etc/GMT-$ahead"
# From Git Bash, Node on Windows never gets it, so past 4pm in California the two were a day apart.
[ "$(node -p 'new Date().getHours()' | tr -d '\r')" = "$((10#$(date +%H)))" ] || unset TZ
export INBOX_CHECK_AGAIN=1 # No second look, which only waits for Docs to share what is new.

hq="$tmp/hq"
stub="$tmp/stub"
state="$tmp/home/.local/state"
mkdir -p "$hq" "$stub/bin" "$state/activity" "$state/hq/closes/seen" "$tmp/home/.config/herdr-app"
cp "$here/pickup.sh" "$here/hq-waits.sh" "$here/inbox-check.sh" "$here/board.sh" "$hq/"
[ -f "$here/process-table.sh" ] && cp "$here/process-table.sh" "$hq/"
echo 'console.log("Starts next: pins");' >"$hq/schedule.mjs"
echo 'console.log("the chat of all but " + process.argv[2]);' >"$hq/last-chat.mjs"

# hc get gives a terminal's label from $STUB/label-<address>, hq by default. $STUB/fails names
# a call that fails, as "ls" or "get <address>".
cat >"$stub/bin/hc" <<'EOF'
#!/bin/bash
if grep -qx "$*\|$1 $2" "$STUB/fails" 2>/dev/null; then exit 1; fi
case "$1" in
  get) printf '{"labels":{"tc.agent":"%s"%s}}\n' "$(cat "$STUB/label-$2" 2>/dev/null || echo hq)" "$(sed 's/.*/,"tc.goal":"&"/' "$STUB/goal-$2" 2>/dev/null)" ;; # An empty one is a cleared label.
  ls) if [ "$2" = --label ]; then echo '{"terminals":[]}'; else cat "$STUB/ls.json"; fi ;;
esac
EOF
printf '#!/bin/bash\nexit 0\n' >"$stub/bin/gh"
printf '#!/bin/bash\necho '"'"'[{"pid": 5, "name": "hq", "sessionId": "s5", "cwd": "/x/me"}, {"pid": 7, "name": "hq", "cwd": "/x/old"}]'"'"'\n' >"$stub/bin/claude"
# Node on Windows needs a drive path, both for the script and for home.
native() { if command -v cygpath >/dev/null 2>&1; then cygpath -m "$1"; else printf '%s' "$1"; fi; }
printf '#!/bin/bash\nexec node "%s" "$@"\n' "$(native "$here/../../../../bin/activity.mjs")" >"$stub/bin/activity"
printf '#!/bin/bash\n[ "$*" = "look all" ] && echo "The installer: 2 min now"\n' >"$stub/bin/slow-steps"
chmod +x "$stub/bin/slow-steps" "$stub/bin/hc" "$stub/bin/claude" "$stub/bin/gh" "$stub/bin/activity"
[ "$(PATH="$stub/bin:$PATH"; command -v hc)" = "$stub/bin/hc" ] || { echo "FAIL  the fake hc isn't the one found, so nothing ran" >&2; exit 1; }
echo '{"terminals":[]}' >"$stub/ls.json"

home=$(native "$tmp/home")
run() {
  (cd "$tmp" && HOME="$tmp/home" USERPROFILE="$home" HERDR_APP_HOME="" STUB="$stub" HC_TERMINAL_ID=t1 CLAUDE_PID=5 PATH="$stub/bin:$PATH" bash "$hq/pickup.sh" 2>&1)
}
# section <how its heading starts>: the lines up to the next heading.
section() { printf '%s\n' "$out" | awk -v want="== $1" '/^== / { on = index($0, want) == 1; next } on'; }

# push <passed|failed> <days ago> <repo> <first letter of its sha> <title>: a
# line as push-watch has activity.mjs write it.
push() {
  local day
  day=$(date -d "$2 days ago" +%F 2>/dev/null || date -v-"$2"d +%F)
  jq -nc --arg p "$1" --argjson d "$2" --arg r "$3" --arg c "$4" --arg t "$5" \
    '($c * 40) as $sha | {id: "push-\($sha[0:12])", push: $p, sha: $sha, repo: $r, branch: "main", by: "nav", title: $t,
      links: ["https://github.com/me/\($r)/actions/runs/1"], at: (now - $d * 86400 | todate)}' >>"$state/activity/$day.jsonl"
}
push failed 1 herdr a "older fix"
push failed 1 app b "fix the menu"
push passed 0 app c "fix the menu again"
push failed 0 dotfiles d "fix the nav flicker"
jq -nc '{id: "note-1", kind: "decided", title: "use pickup for red runs", at: (now | todate)}' >>"$state/activity/$(date +%F).jsonl"
date +%s >"$state/hq/autopilot"
out=$(run)
rm -f "$state/hq/autopilot"
printf '%s\n' "$out" | grep -qE '^Autopilot has been on since [0-9]{2}:[0-9]{2}[AP]M\. Read autopilot\.md\.$' || { echo "FAIL  it says when autopilot is on"; failed=1; }
[ "$(printf '%s\n' "$out" | grep -c '^Another live session is named hq too (process 7)')" = 1 ] && printf '%s\n' "$out" | grep -q 'session name hq,' || { echo "FAIL  a second live hq is said, and its own isn't, got: $(section You)"; failed=1; }
pushes=$(section "Pushes to main that CI failed" | sort)
[ "$pushes" = "CI failed on a push to main in dotfiles, by nav: fix the nav flicker https://github.com/me/dotfiles/actions/runs/1
CI failed on a push to main in herdr, by nav: older fix https://github.com/me/herdr/actions/runs/1" ] ||
  { echo "FAIL  the pushes CI failed today and yesterday are listed, but for one that passed since, got: $pushes"; failed=1; }
[ "$(section "Schedule")" = "Starts next: pins" ] || { echo "FAIL  the schedule is printed: $(section "Schedule")"; failed=1; }
[ "$(section "Inbox against the board")" = "nothing to report" ] || { echo "FAIL  with no board the Inbox check has nothing to report"; failed=1; }

rm -f "$tmp"/home/.local/state/activity/*.jsonl
printf '## Needs you\n- 3. nav: menu (a: one / b, pick: two)\n\n## Workers\n- on-board: app, a fix\n' >"$state/hq/board.md"
echo '{ "tc.docs.needs": [] }' >"$tmp/home/.config/herdr-app/shared.json"
# As with a window open, whatever this computer's is.
herdr-app() { :; }
export -f herdr-app
# A live session with no board line has a close to read, and the one hq read is
# kept, by its hc name or its label. One a gone session left may hold news nobody
# read, so it's never to delete. A server isn't an agent, though hc gives its program as one.
echo '{"terminals":[{"address":"t2","name":"unlisted","parent":"t9","agent":"claude-code","status":"done","turn":2,"state":"live","cwd":"/x/a"},
  {"address":"t3","name":null,"parent":null,"agent":"claude-code","status":"idle","turn":2,"state":"live","cwd":"/x/b"},
  {"address":"t4","name":"starting","parent":"t1","agent":"opencode","status":null,"turn":0,"state":"live","cwd":"/x/c"},
  {"address":"t5","name":"dev-server","parent":"t2","agent":"pnpm","status":null,"turn":0,"state":"live","cwd":"/x/a"}]}' >"$stub/ls.json"
echo picked-up >"$stub/label-t3"
echo "A menu" >"$stub/goal-t3"
for name in unlisted on-board gone; do echo "Done." >"$state/hq/closes/$name.md"; done
for name in picked-up long-gone; do echo "Done." >"$state/hq/closes/seen/$name.md"; done
out=$(run)
closes=$(section "Close files")
[ "$closes" = "gone (untracked: read it) on-board (tracked) unlisted (live with no board line: read it)
seen/ holds closes of untracked workers (archive): long-gone" ] || { echo "FAIL  a gone session's close is to read, or to archive once read, got: $closes"; failed=1; }
[ "$(section "Slower than usual")" = "The installer: 2 min now" ] || { echo "FAIL  a step that got slower today is listed"; failed=1; }
section "Inbox against the board" | grep -q "^Question 3 on the board has b as its pick" || { echo "FAIL  what inbox-check.sh finds is printed under its heading"; failed=1; }
[ "$(section "Pushes to main that CI failed")" = none ] || { echo "FAIL  no failed pushes prints none, got: $(section "Pushes to main that CI failed")"; failed=1; }
agents=$(section "Live agents" | cut -d' ' -f1 | tr '\n' ' ')
[ "$agents" = "t2 t3 t4 " ] || { echo "FAIL  a starting agent is listed and a server isn't, got: $agents"; failed=1; }
section "Live agents" | grep '^t3 ' | grep -q "not yours" || { echo "FAIL  one HQ gave a goal was picked up, so it isn't my own"; failed=1; }
# With no goal it's mine, whatever other label it has, and so is a helper of its.
rm "$stub/goal-t3"
cp "$stub/ls.json" "$stub/ls.was"
jq -c '.terminals += [{address: "t6", name: "helper", parent: "t3", agent: "claude-code", status: "working", turn: 1, state: "live", cwd: "/Users/t/Documents/private-one"},
  {address: "t7", name: "orphan", parent: "t99", agent: "claude-code", status: "working", turn: 1, state: "live", cwd: "/Users/t/Documents/private-two"},
  {address: "t8", name: "nav", parent: "t1", agent: "claude-code", status: "working", turn: 1, state: "live", cwd: "C:\\Users\\t\\Developer\\shop"}]' "$stub/ls.was" >"$stub/ls.json"
echo 'console.log(process.argv[2] === "list" ? "\"look\" (t3): at rest" : "");' >"$hq/own-sessions.mjs"
out=$(run)
section "Live agents" | grep -q '^t3 ' && { echo "FAIL  one with no parent and no goal is my own, got: $(section "Live agents")"; failed=1; }
[ "$(section "Live agents" | cut -d' ' -f1 | tr '\n' ' ')" = "t2 t4 t7 t8 " ] || { echo "FAIL  a helper of my own is mine too, got: $(section "Live agents")"; failed=1; }
grep -q private <<<"$out" && { echo "FAIL  a folder outside my code ones was printed, got: $out"; failed=1; }
section "Live agents" | grep -q '^t8 .*, shop$' || { echo "FAIL  a folder of my code is printed, got: $(section "Live agents")"; failed=1; }
# HQ can have been started from one of mine, and its workers are its own all the same.
jq -c '.terminals += [{address: "t1", parent: "t3", agent: "claude-code", status: "working"}]' "$stub/ls.was" >"$stub/ls.json"
out=$(run)
section "Live agents" | grep -q '^t4 ' || { echo "FAIL  a worker of an HQ with a parent is listed, got: $(section "Live agents")"; failed=1; }
cp "$stub/ls.was" "$stub/ls.json"
out=$(run)
[ "$(section "Sessions Tommy started")" = '"look" (t3): at rest' ] || { echo "FAIL  how my own sessions stand is printed, got: $(section "Sessions Tommy started")"; failed=1; }
section "Machine" | grep -qE '^3 live agents, [0-9]+ GB disk free, [0-9]+ GB memory free' || { echo "FAIL  this machine's agents, disk and memory are counted, got: $(section "Machine")"; failed=1; }

# With a session's name unknown, its close can't be told from one a gone session left.
echo "get t3" >"$stub/fails"
closes=$(out=$(run); section "Close files")
case "$closes" in *untracked*) echo "FAIL  no close is untracked while a live session's name can't be read, got: $closes"; failed=1 ;; esac
echo "ls --json" >"$stub/fails"
grep -A1 -x "== What Tommy told the last HQ" <<<"$out" | grep -qx "the chat of all but s5" || { echo "FAIL  it reads the last HQ's chat and not this one's"; failed=1; }
[ "$(run)" = "pickup: hc ls failed" ] || { echo "FAIL  a failed listing never reads as nothing running"; failed=1; }
rm "$stub/fails"

[ "$failed" = 0 ] && echo "All pickup tests pass."
exit "$failed"
