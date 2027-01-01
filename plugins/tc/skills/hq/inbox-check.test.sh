#!/usr/bin/env bash
# Tests for inbox-check.sh, on a made-up board and Herdr shared state in a temp
# home. Run: bash plugins/tc/skills/hq/inbox-check.test.sh
. "$(dirname "$0")/../../../../.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0

home="$tmp/home"
mkdir -p "$home/.local/state/hq" "$home/.config/herdr-app"
board="$home/.local/state/hq/board.md"
shared="$home/.config/herdr-app/shared.json"
# Docs writes paths the way Windows programs do.
native="$home"
command -v cygpath >/dev/null 2>&1 && native=$(cygpath -m "$home")

# No time passes: a sleep only notes how long it was asked for, and shares what waits in $LATER.
export LATER="$tmp/later.json" SHARED="$shared" SLEPT="$tmp/slept"
sleep() { echo "$1" >>"$SLEPT"; [ ! -f "$LATER" ] || cp "$LATER" "$SHARED"; }
export -f sleep
# The window that keeps shared.json fresh is open unless a case says otherwise, whatever this computer's is.
export CLOSED="$tmp/closed"
herdr-app() { [ ! -f "$CLOSED" ] || { echo "herdr-app: no Herdr window at x" >&2; return 2; }; }
export -f herdr-app
run() { HOME="$home" HERDR_APP_HOME="" INBOX_CHECK_AGAIN="${once-1}" bash "$here/inbox-check.sh"; }
has() { printf '%s\n' "$out" | grep -qF -- "$1" || { echo "FAIL  $2, got: $out"; failed=1; }; }
lacks() { printf '%s\n' "$out" | grep -qF -- "$1" && { echo "FAIL  $2, got: $out"; failed=1; }; }

# With the window closed, what it last wrote is old, so nothing of it is said.
printf '## Needs you\n- 3. nav: a list (a, pick: one / b: two). See ~/docs/nav/plan.md\n' >"$home/.local/state/hq/board.md"
echo '{ "tc.docs.needs": [] }' >"$home/.config/herdr-app/shared.json"
out=$(run) && [ -n "$out" ] || { echo "FAIL  with the window open the two are compared, got: $out"; failed=1; }
: >"$CLOSED"
out=$(run) && [ -z "$out" ] || { echo "FAIL  with no window it says nothing, got: $out"; failed=1; }
rm "$CLOSED"

cat >"$board" <<'BOARD'
# HQ board

## Needs you
- 3. nav: Fix the menu, one list or two (a, pick: one / b: two). See ~/docs/nav/plan.md
- **4.** login: Which button leads (a: blue / b, pick: green). See ~/docs/login/My picks.md
- 5. export: push it now (a, pick: yes / b: later)
- 6. words: Three lines (a, pick: yes / b: no). Picture ~/docs/words/before-after.png, options in ~/docs/words/plan.md
- 7. feed: Which feed (a, pick: new / b: old). Built from ~/docs/feed/plan.md, options in ~/docs/feed/picks.md
- 8. gone: Which gone (a, pick: x / b: y). Picture ~/docs/gone/one.png, options in ~/docs/gone/plan.md
- **9.** hold: does it go live (a, pick: yes / b: no). See ~/docs/hold/plan.md
- **10.** retro: does it push (a, pick: yes / b: no). Built from ~/docs/hold/plan.md, options in ~/docs/retro/Retro 1.md
- **11.** retro: does it build (a, pick: yes / b: no). See ~/docs/retro/Retro 1.md
- **12.** retro: does it wait (a, pick: yes / b: no). See ~/docs/retro/Retro 1.md
- **13.** retro: does it stay (a, pick: yes / b: no). See ~/docs/retro/Retro 1.md
- **14.** retro: does it go (a, pick: yes / b: no). See ~/docs/retro/Retro 1.md
- 15 (12/24): retro: does it end? a (pick) yes / b no. See ~/docs/retro/Retro 1.md
- **16.** week (live now): which week (a, pick: calm / b: full). See ~/docs/week/plan.md
- **17.** month (live now): which month (a, pick: calm / b: full). See ~/docs/month/plan.md
- **18.** year (live now): which year (a, pick: calm / b: full). See ~/docs/week/plan.md
- **19.** hq: which line: a (pick): dry / b: none
- **20.** hq: which group? a (pick) a small one, since it fits / b none
- **21.** words: which words? a (pick): dry / b: none. See ~/docs/words/plan.md
Last question this session: 21

## Workers
- old: its choice was settled, ~/docs/old/plan.md · worker
BOARD
now=$(($(date +%s) * 1000))
# Docs shares nothing about a doc whose only question it can't read.
mkdir -p "$home/docs/old" "$home/docs/nav"
cat >"$home/docs/old/plan.md" <<'DOC'
# Old choice
## Which dates?
- **c. Friday.** Recommended: the plan says so.
- **b. Thursday.**
- **a. Monday.**
## Built this way, say if not
- **d.** A blue button in the recommended size. You'd get green instead.
- **e.** A short label. You'd get a long one instead.
```
- **x. Not a choice.**
- **y. Nor this.**
```
**20. Which size?**
- **a. Small.** Recommended: it fits.
- **b. Large.**

**21. Which side?**
- **b. Left (recommended).**
- **a. Right.**
DOC
cat >"$home/docs/nav/plan.md" <<'DOC'
## 3. One list or two?
- **3a. One.** Recommended: shorter.
- **3b. Two.**
- **4a. Blue.** Recommended: ours.
- **4b. Green.**
DOC
# A worker's doc HQ named on the board without adding the question to it.
mkdir -p "$home/docs/hold" "$home/docs/retro"
cat >"$home/docs/hold/plan.md" <<'DOC'
# Hold
Verdict: good, nothing for you: with HQ
## 1. What was built
```
## 9. Does it go live?
- **a. Yes.** Recommended: it works.
```
- **a. Yes.** Recommended: it works.
- **b. No.**
DOC
cat >"$home/docs/retro/Retro 1.md" <<'DOC'
# Retro
### 10. Does it push?
#### Choices
- **a. Yes.** Recommended: it works.
- **b. No.**

**11. Does it build?**
- **11a (recommended): yes.** It works.
- **11b. No.**
## 12. Does it wait?
Nobody wrote the choices.
## Details
- **a. Yes.** Recommended: it works.
- **b. No.**
## 13. Does it stay?
### Built this way, say if not
- **a.** A blue button. You'd get green instead.
- **b.** A short label. You'd get a long one instead.
### 14. Does it go?
### Options
- **a. Yes.** Recommended: it works.
- **b. No.**
DOC
# Docs leaves a doc out of its needs when every question in it waits on nobody, like one about a look that's live already.
mkdir -p "$home/docs/week" "$home/docs/month"
for n in "16 week" "17 month"; do
  printf '## %s. Which?\n- **a. Calm.** Recommended: it reads.\n- **b. Full.**\n' "${n% *}" >"$home/docs/${n#* }/plan.md"
done
cat >"$shared" <<JSON
{
  "tc.side.at-rest": [
    { "path": "$native/docs/week/plan.md", "key": "k16", "id": "16" },
    { "path": "$native/docs/month/plan.md", "key": "k17", "id": "17" }
  ],
  "tc.docs.needs": [
    { "path": "$native/docs/retro/Retro 1.md", "title": "Retro", "at": $now },
    { "path": "$native/docs/nav/plan.md", "title": "The menu", "at": $now },
    { "path": "$native/docs/words/plan.md", "title": "Words", "at": $now },
    { "path": "$native/docs/feed/picks.md", "title": "Feed", "at": $now },
    { "path": "$native/docs/old/plan.md", "title": "Old choice", "at": $now },
    { "path": "$native/docs/last-week/plan.md", "title": "Last week", "at": $((now - 9 * 86400000)) },
    { "path": "$native/docs/edited/plan.md", "title": "Edited since", "at": $now, "asked": $((now - 9 * 86400000)) }
  ],
  "tc.docs.questions": [
    { "path": "$native/docs/nav/plan.md", "title": "The menu", "at": $now, "needs": true, "whole": true, "questions": [
      { "title": "One list or two?", "options": [{ "letter": "a", "recommended": true }, { "letter": "b", "recommended": false }] },
      { "title": "Which icon?", "options": [{ "letter": "a", "recommended": false }, { "letter": "b", "recommended": true }] },
      { "title": "Which name?", "options": [{ "letter": "a", "recommended": false }, { "letter": "b", "recommended": false }] }
    ] },
    { "path": "$native/docs/words/plan.md", "title": "Words", "at": $now, "needs": true, "whole": true, "questions": [
      { "id": "21", "title": "Which words?", "options": [{ "letter": "a", "recommended": true }, { "letter": "b", "recommended": false }] },
      { "id": "6", "title": "Three lines", "picture": { "file": "$native/docs/words/before-after.png", "index": 1 }, "options": [{ "letter": "a", "recommended": true }, { "letter": "b", "recommended": false }] }
    ] },
    { "path": "$native/docs/week/plan.md", "title": "Week", "at": $now, "needs": true, "whole": true, "questions": [
      { "id": "16", "title": "Which?", "options": [{ "letter": "a", "recommended": true }, { "letter": "b", "recommended": false }] }
    ] },
    { "path": "$native/docs/month/plan.md", "title": "Month", "at": $now, "needs": false, "whole": true, "questions": [
      { "id": "17", "title": "Which?", "options": [{ "letter": "a", "recommended": true }, { "letter": "b", "recommended": false }] }
    ] },
    { "path": "$native/docs/done/plan.md", "title": "Answered", "at": $now, "needs": false, "whole": false, "questions": [
      { "title": "Settled", "options": [{ "letter": "a", "recommended": false }, { "letter": "b", "recommended": true }] }
    ] }
  ]
}
JSON
out=$(run)
has '"Old choice" asks in the Inbox' "a doc only another section names is listed"
has "herdr-app do 'tc-docs.mark-done=$native/docs/old/plan.md'." "its line has the command that clears it"
lacks '"The menu" asks in the Inbox' "a doc a Needs you line names is not listed"
has 'Question 4 on the board names ~/docs/login/My picks.md' "a line whose doc no longer asks is listed, with a space in its name and a bold number"
lacks 'Question 3 on the board names' "a line whose doc still asks is not listed"
lacks 'Question 16' "one that waits on nobody is not listed while its doc still asks it"
lacks 'Question 17' "nor is one live already whose doc says it needs nobody"
has 'Question 18 on the board names ~/docs/week/plan.md, which has no heading with that number' "one that its doc doesn't ask is"
lacks 'Question 5' "a line with no doc and a as its pick is not listed"
has 'Question 4 on the board has b as its pick' "a board pick that isn't a is listed"
lacks 'Question 3 on the board has' "a board pick of a is not listed"
has '"The menu" recommends b for "Which icon?"' "a doc question that recommends b is listed"
lacks 'One list or two?' "one that recommends a is not listed"
lacks 'Which name?' "one that recommends nothing is not listed"
has '"Old choice" has a question whose first option is c, under "Which dates?"' "a doc question lettered c, b, a is listed"
has 'first option is b, under "21. Which side?"' "a question titled in bold is its own"
lacks 'first option is d' "a list of what was built, with letters of its own, is not listed"
lacks 'first option is x' "letters inside code are not listed"
lacks '"The menu" has a question' "two questions under one heading that each start at a are not listed"
lacks 'Question 6' "a line that names a picture and then the doc that asks is not listed"
lacks 'Question 7' "nor one that names another doc before it"
has 'Question 8 on the board names ~/docs/gone/plan.md,' "a path after a picture's is named alone"
has 'Question 8 on the board names a picture' "and a picture its doc's question doesn't have is listed"
has 'Question 9 on the board names ~/docs/hold/plan.md, which has no heading with that number' "a question its doc doesn't have is listed"
lacks 'Question 10 ' "one whose doc has it as ### is not, though the line names another doc first"
lacks 'Question 11 ' "nor one titled in bold"
has 'Question 12 on the board names ~/docs/retro/Retro 1.md, which has no heading with that number' "a heading with no choices of its own is listed"
has 'Question 13 on the board' "so is one over a list of what was built"
lacks 'Question 14 ' "one with its choices under a heading of their own is not"
has 'Question 15 on the board' "a number with no dot after it is a question too"
lacks 'Last week' "a doc saved before yesterday isn't in the Inbox, so it is not listed"
lacks 'Edited since' "nor is one that asked before yesterday and was only saved again since"
lacks 'Answered' "a doc that asks nothing now is not listed"
has 'Question 19 on the board marks a pick, but' "one whose choices the Inbox can't read is listed"
lacks 'Question 20' "one whose choices it reads is not"
lacks 'Question 21 on the board marks' "nor one whose doc has the choices"
[ "$(printf '%s\n' "$out" | wc -l | tr -d ' ')" = 15 ] || { echo "FAIL  each finding is one line, got: $out"; failed=1; }

# Docs takes a few seconds to share what was just written, so it looks once more before it complains.
cp "$shared" "$tmp/later.json"
grep -v '"path": "$native/docs/words/plan.md", "title": "Words", "at": '"$now"' }' "$tmp/later.json" | sed '/docs\/words\/plan.md", "title": "Words", "at": [0-9]* },/d' >"$shared"
out=$(run)
has 'Question 6 on the board names ~/docs/words/plan.md' "a doc that Docs hasn't shared as asking is listed"
# Only a board or doc written in the last minute is looked at twice, and a busy machine can take that long to get here.
touch "$board"
out=$(once="" run)
lacks 'Question 6 on the board names ~/docs/words/plan.md' "one that it shares a moment later isn't"
[ "$(cat "$SLEPT" 2>/dev/null)" = 5 ] || { echo "FAIL  it waits once, five seconds, before the second look, slept: $(cat "$SLEPT" 2>/dev/null)"; failed=1; }
# HQ reaches it through a link to the skill's folder, and Docs' reader is found from where it really is.
MSYS=winsymlinks:nativestrict ln -s "$here" "$tmp/skill" || { echo "FAIL  no link could be made"; failed=1; }
[ "$(HOME="$home" HERDR_APP_HOME="" bash "$tmp/skill/inbox-check.sh")" = "$out" ] || { echo "FAIL  through a link it should find the same"; failed=1; }
mkdir "$tmp/alone"
cp "$here/inbox-check.sh" "$here/board.sh" "$tmp/alone/"
out=$(HOME="$home" HERDR_APP_HOME="" bash "$tmp/alone/inbox-check.sh")
has "The docs the board names couldn't be read" "without Docs' reader it says so"

printf '## Needs you\nNothing open.\n' >"$board"
echo '{ "tc.docs.needs": [], "tc.docs.questions": [] }' >"$shared"
[ -z "$(run)" ] || { echo "FAIL  an empty board and Inbox say nothing"; failed=1; }
# Docs never ran, so nothing is known about what it shows.
printf '## Needs you\n- 3. nav: menu (a, pick: one / b: two). See ~/docs/nav/plan.md\n' >"$board"
echo '{}' >"$shared"
out=$(run); [ "$out" = "Docs hasn't said which docs need Tommy, so the Inbox wasn't compared with the board." ] ||
  { echo "FAIL  without Docs' list it says nothing was compared, got: $out"; failed=1; }
echo 'not json' >"$shared"
out=$(run) && has "couldn't be compared" "a shared file that can't be read is said, not taken for a match"
rm "$shared"
out=$(run) && [ -z "$out" ] || { echo "FAIL  no shared file says nothing, got: $out"; failed=1; }

# ---- loose: what nobody has in hand, with a made-up GitHub, log and sessions
unset -f sleep
stub="$tmp/stub"
home="$tmp/loose-home" hq="$tmp/loose-home/.local/state/hq"
mkdir -p "$stub/bin" "$stub/ahead" "$hq/closes" "$home/.local/state/activity"
export STUB="$stub"
cat >"$stub/bin/gh" <<'EOF2'
#!/usr/bin/env bash
echo "$*" >>"$STUB/asked"
[ ! -f "$STUB/hangs" ] || exec sleep 20
[ ! -f "$STUB/away" ] || { echo '{"message": "no"}'; exit 1; }
case "$*" in
  *user/repos*) cat "$STUB/repos" ;;
  *actions/runs*) cat "$STUB/runs" ;;
  *"viewer {"*) cat "$STUB/refs" ;;
  *"compare(headRef"*)
    for field in "$@"; do
      case "$field" in b[0-9]*=*) name=${field#*=}; [ -f "$STUB/ahead/${name//\//-}" ] || exit 1; printf '{"%s": %s}\n' "${field%%=*}" "$(cat "$STUB/ahead/${name//\//-}")" ;; esac
    done | jq -s '{data: {repository: {defaultBranchRef: add}}} + if any(.[][]; . == null) then {errors: [{message: "Something went wrong"}]} else {} end' ;;
  *"history("*) cat "$STUB/main" ;;
  */activity*) jq -nr 'now - 3 * 3600 | todate' ;;
esac
EOF2
printf '#!/usr/bin/env bash\ncat "$STUB/terminals"\n' >"$stub/bin/hc"
printf '#!/usr/bin/env bash\ncase "$1" in list) cat "$STUB/cloud" ;; unread) cat "$STUB/unread" ;; esac\n' >"$stub/bin/cloud-sessions"
printf '#!/usr/bin/env bash\n[ "$1" = over ] && cat "$STUB/disk"\n' >"$stub/bin/disk-care"
printf 'disk scratch 3\tdisk: Scratch of sessions takes 184 GB\n' >"$stub/disk"
cat >"$stub/bin/node" <<'EOF2'
#!/usr/bin/env bash
if [[ "$1" == *holding.mjs && "$2" == --windows ]]; then cat "$STUB/windows"; exit $?; fi
exec "$REAL_NODE" "$@"
EOF2
export REAL_NODE="$(command -v node)"
printf 'windows 1 638\tWindowsTerminal has 638 visible windows.\n' >"$stub/windows"
chmod +x "$stub/bin"/*
loose() { HOME="$home" HERDR_APP_HOME="" HC_TERMINAL_ID=t1 PATH="$stub/bin:$PATH" bash "$here/inbox-check.sh" loose "$@"; }

jq -n '[{full_name: "me/app", default_branch: "main", pushed_at: (now | todate)}, {full_name: "me/old", default_branch: "main", pushed_at: (now - 86400 * 40 | todate)}]' >"$stub/repos"
# runs <the id of mac's newest failure>
runs() {
  jq -n --argjson id "$1" 'def run($id; $name; $end; $ago; $more): {id: $id, workflow_id: ($name | length), name: $name, conclusion: $end, event: "push", path: ".github/workflows/x.yml",
      html_url: "https://github.com/me/app/actions/runs/\($id)", created_at: (now - $ago * 3600 | todate), updated_at: (now - $ago * 3600 | todate)} + $more;
    {workflow_runs: [run(9; "mac"; "cancelled"; 1; {}), run($id; "mac"; "failure"; 2; {}), run(7; "mac"; "failure"; 5; {}), run(6; "mac"; "success"; 6; {}),
      run(5; "check"; "success"; 1; {}), run(4; "check"; "failure"; 2; {}),
      run(3; "a fork"; "failure"; 1; {event: "pull_request"}), run(2; "one package"; "failure"; 1; {path: "dynamic/dependabot/dependabot-updates"})]}' >"$stub/runs"
}
runs 8
jq -n 'def ref($name; $ago; $prs): {name: $name, target: {oid: "sha-\($name)", committedDate: (now - $ago * 3600 | todate)}, associatedPullRequests: {nodes: $prs}};
  {data: {viewer: {repositories: {nodes: [{nameWithOwner: "me/app", defaultBranchRef: {name: "main"}, refs: {nodes: [
    ref("main"; 1; []), ref("me/forgotten"; 5; []), ref("me/landed"; 5; []), ref("me/squashed"; 5; []), ref("me/nav"; 5; []), ref("me/feed"; 5; []), ref("me/in-cloud"; 5; []), ref("me/in-box"; 5; []),
    ref("me/paused"; 5; []), ref("me/whole"; 5; []), ref("me/on-board"; 5; []), ref("me/one-shape"; 5; []), ref("me/all-done"; 5; []), ref("me/fresh"; 1; []), ref("me/ancient"; 900; []), ref("me/merged"; 5; [{state: "MERGED", headRefOid: "sha-me/merged"}]),
    ref("me/open"; 5; [{state: "OPEN", headRefOid: "x"}]), ref("me/in-open"; 5; [])]}}]}}}}' >"$stub/refs"
ahead() { # <branch> <title>...
  local file="$stub/ahead/${1//\//-}"
  shift
  jq -n '{commits: {nodes: [$ARGS.positional[] | {message: "\(.)\n\nwhy", authoredDate: (now - 6 * 3600 | todate), parents: {totalCount: 1}}]}}' --args "$@" >"$file"
}
ahead me/forgotten "feat: one shape" "fix: its edge"
ahead me/landed "feat: landed"
ahead me/all-done "feat: finished, and nobody lands it"
ahead me/squashed "feat: folded in"
ahead me/open "feat: open" "feat: held by it"
ahead me/in-open "feat: held by it"
jq -n '{data: {repository: {defaultBranchRef: {target: {history: {nodes: [{message: "feat: landed\n\nwhy"}, {message: "feat: many (#1)\n\n* feat: folded in\n\nwhy"}]}}}}}}' >"$stub/main"
# On one by its name, and on another by the branch of the folder it's in.
git init -q "$tmp/feed" && git -C "$tmp/feed" symbolic-ref HEAD refs/heads/me/feed
jq -n --arg feed "$tmp/feed" '{terminals: [{address: "t1", name: "hq", state: "live", status: "working"}, {address: "t2", name: "nav", state: "live", status: "working", cwd: "/nowhere"},
  {address: "t3", name: "reader", state: "live", status: "idle", cwd: $feed}, {address: "t4", name: "gone", state: "exited"}]}' >"$stub/terminals"
echo '{"sessions": [{"name": "clouds", "branch": "me/in-cloud", "repo": {"owner": "me", "repo": "app"}}, {"name": "box", "branch": "me/in-box", "repo": null}]}' >"$stub/cloud"
printf 'session_a 5\tNobody has read the last words of lists\n' >"$stub/unread"
printf 'me-paused on hold until Monday\nme/whole its whole name\n' >"$hq/kept-branches"
cat >"$hq/board.md" <<'BOARD'
# HQ board
## Workers
- soon (QUEUED, asks 11, 12 and the old 13, asks 20 to 22): lands me/on-board · HQ's queue
- land-one-shape (QUEUED second) · HQ's queue
- all-done (CLOUD, session_x): DONE 1:07pm, on branch me/all-done · HQ
- later: a gym (23), since 30 minutes was too long
BOARD
node -e '
  const [file] = process.argv.slice(1), HOUR = 3600000, lines = [];
  const ask = (n, stands, ago, more = "", by = "") => lines.push({ id: `ask-${n}`, ask: stands, asked: "2026-01-01T00:00:00.000Z", title: `Wish ${n}`, ...(more && { more }), ...(by && { by }), at: new Date(Date.now() - ago * HOUR).toISOString() });
  for (const n of [11, 13, 21, 23]) ask(n, "next", 5);
  ask(30, "next", 5); ask(31, "working", 5, "Partly done", "gone"); ask(32, "working", 5, "", "nav"); ask(33, "working", 5, "", "clouds"); ask(34, "next", 0.5);
  ask(35, "next", 50, "Waits until there is a server"); ask(36, "next", 5, "First after tonight\u0027s sessions"); ask(37, "next", 50, "First after tonight\u0027s sessions");
  ask(38, "live", 5); ask(39, "working", 5, "Being built", "hq"); ask(40, "next", 200, "Waits until there is a server");
  ask(41, "working", 5, "They stop after you used one twice", "gone"); ask(42, "working", 5, "It runs now and doesn\u0027t wait for this PC"); ask(43, "working", 5, "Built, and it waits for the test build");
  lines.at(-2).offer = "idea-42";
  ask(44, "working", 5, "Paused while the rest comes first");
  ask(45, "next", 2);
  lines.at(-1).offer = "idea-9";
  const move = (n, ago, position) => lines.push({id:`ask-${n}`,at:new Date(Date.now()-ago*HOUR).toISOString(),forAsk:Date.parse("2026-01-01T00:00:00.000Z"),position});
  ask(46, "next", 4, "", "nav");
  ask(47, "next", 4); ask(48, "next", 4); lines.at(-1).offer = "idea-48"; ask(49, "next", 4);
  ask(50, "next", 4); Object.assign(lines.at(-1), {offer:"idea-10", press:"start-50"});
  move(47, 3, -1); lines.at(-1).press = "move-47";
  require("fs").writeFileSync(process.argv[2], `t1 123 ${new Date().toISOString()}\nask-47\tmove-47\nask-50\tstart-50\nask-48\tearlier-48\n`);
  move(48, 2, -2); move(49, 2, -3); move(46, 2, -4); move(11, 2, -5);
  ask(51, "next", 4); move(51, 0, -6);
  require("fs").writeFileSync(file, lines.map((one) => JSON.stringify(one)).join("\n") + "\n");
' "$(command -v cygpath >/dev/null 2>&1 && cygpath -m "$home" || echo "$home")/.local/state/activity/2026-01-01.jsonl" "$hq/answers-told"
echo done >"$hq/closes/old.md" && echo done >"$hq/closes/nav.md" && echo done >"$hq/closes/new.md"
touch -t 202001010000 "$hq/closes/old.md" "$hq/closes/nav.md"

out=$(loose)
has "WindowsTerminal has 638 visible windows." "one program holding many visible windows is named"
has "disk: Scratch of sessions takes 184 GB" "what our own setup piles up is named"
has "Home: request 45 from Ideas" "Start with no HQ waits for pickup"
lacks "Home: request 11 " "the board already names the request"
lacks "Home: request 46 " "a live worker has the request"
lacks "Home: request 47 " "the wait reported the move"
lacks "Home: request 50 " "the wait already reported Start"
lacks "Home: request 51 " "the wait has the first hour to report a press"
has "Home: request 48 moved" "a different move on the same request has its own notice"
has "Home: request 48 moved (Started from Ideas)" "a move keeps where it came from"
has '"Wish 42" (Started from Ideas)' "a missing worker notice keeps where the request came from"
has "Home: request 49 moved" "the next move has a different notice"
has 'me/app: mac is red on main, for 5 hours and 2 finished runs: https://github.com/me/app/actions/runs/8' "a workflow whose newest finished run failed is named, with since when"
[ "$(grep -c ' is red on ' <<<"$out")" = 1 ] || { echo "FAIL  no other workflow is red, got: $out"; failed=1; }
has 'nobody is on the branch me/forgotten, pushed 3 hours ago, and 2 of its commits aren'"'"'t on main, the last "fix: its edge"' "a branch nobody is on is named"
has 'nobody is on the branch me/all-done' "a board line that only says it's done has nobody on it either"
[ "$(grep -c 'nobody is on the branch' <<<"$out")" = 2 ] || { echo "FAIL  each other branch landed, is new, old, kept, open, or has somebody, got: $out"; failed=1; }
[ "$(sed -n 's/^Request \([0-9]*\) on Home.*/\1/p' <<<"$out" | sort | tr '\n' ' ')" = "30 31 37 39 40 41 42 47 50 " ] || { echo "FAIL  requests still need a worker an hour after HQ heard the press, got: $out"; failed=1; }
has 'Request 31 on Home is working with no session, queued job or board line behind it: "Wish 31". Its note: Partly done' "a request comes with its note"
has "Nobody has read the close of old for over an hour" "an unread close is named"
[ "$(grep -c 'read the close' <<<"$out")" = 1 ] || { echo "FAIL  neither a new one nor one whose worker works, got: $out"; failed=1; }
has "Nobody has read the last words of lists" "a cloud session's last words are named"
[ ! -e "$hq/loose-told" ] || { echo "FAIL  a look by hand notes nothing"; failed=1; }

# For the wait, each once until it changes.
told="$tmp/told-to-hq"
loose "$told"
[ "$(sort "$told")" = "$(sort <<<"$out")" ] || { echo "FAIL  the first look for the wait tells all of it, got: $(cat "$told")"; failed=1; }
: >"$told"
: >"$stub/asked"
echo '{"id":"ask-49","ask":"working","asked":"2026-01-01T00:00:00.000Z","at":"2026-01-02T00:00:00.000Z","by":"nav"}' >>"$home/.local/state/activity/2026-01-01.jsonl"
loose "$told"
[ ! -s "$told" ] || { echo "FAIL  nothing is told twice, got: $(cat "$told")"; failed=1; }
! grep -q 'b[0-9]*=me/\(landed\|forgotten\)' "$stub/asked" || { echo "FAIL  a branch that stands as it did is asked about once"; failed=1; }
runs 10
printf 'windows 1 639\tWindowsTerminal has 639 visible windows.\n' >"$stub/windows"
loose "$told"
out=$(cat "$told")
has "actions/runs/10" "red again after another run is told again"
has "WindowsTerminal has 639 visible windows." "a changed count is reported again"
[ "$(wc -l <"$told" | tr -d ' ')" = 2 ] || { echo "FAIL  and nothing else is, got: $out"; failed=1; }
# GitHub is away: nothing of it is said, the rest still is, and what was told stays told.
: >"$told"
touch "$stub/away"
printf 'session_b 5\tNobody has read the last words of maps\n' >"$stub/unread"
loose "$told"
[ "$(cat "$told")" = "Nobody has read the last words of maps" ] || { echo "FAIL  with GitHub away only the rest is told, got: $(cat "$told")"; failed=1; }
rm "$stub/away"
: >"$told"
loose "$told"
[ ! -s "$told" ] || { echo "FAIL  back again, it says nothing twice, got: $(cat "$told")"; failed=1; }
# One that hangs is given up on, and the others are still told.
touch "$stub/hangs"
began=$SECONDS
out=$(LOOSE_LIMIT=8 loose)
has "Request 30 on Home" "a look that hangs doesn't keep the others back"
[ $((SECONDS - began)) -lt 19 ] || { echo "FAIL  it waited for one that hangs: $((SECONDS - began))s"; failed=1; }
rm "$stub/hangs"
# A comparison GitHub couldn't make settles nothing, and neither does an open pull request that then closes.
mv "$stub/ahead/me-forgotten" "$tmp/kept-ahead"
echo null >"$stub/ahead/me-forgotten"
rm "$hq/loose-told"
: >"$told"
loose "$told"
out=$(cat "$told")
lacks "me/forgotten" "one that couldn't be compared isn't named"
mv "$tmp/kept-ahead" "$stub/ahead/me-forgotten"
jq '(.data.viewer.repositories.nodes[0].refs.nodes[] | select(.name == "me/open").associatedPullRequests.nodes) = [{state: "CLOSED", headRefOid: "sha-me/open"}]' "$stub/refs" >"$stub/refs.new" && mv "$stub/refs.new" "$stub/refs"
: >"$told"
loose "$told"
out=$(cat "$told")
has "me/forgotten" "and is named by the next look"
has "me/in-open" "what only an open pull request held is named once that's closed"
[ "$(wc -l <"$told" | tr -d ' ')" = 2 ] || { echo "FAIL  with no pull request open, what landed is still known, got: $out"; failed=1; }

# On a computer with no HQ, no log and nothing of Herdr's.
printf '#!/usr/bin/env bash\nexit 1\n' | tee "$stub/bin/hc" >"$stub/bin/gh"
: >"$stub/disk"
: >"$stub/windows"
home="$tmp/nothing"
mkdir -p "$home"
out=$(loose) && [ -z "$out" ] || { echo "FAIL  with nothing there it says nothing, got: $out"; failed=1; }

[ "$failed" = 0 ] && echo "inbox-check: all passed"
exit "$failed"
