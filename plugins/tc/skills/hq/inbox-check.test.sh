#!/usr/bin/env bash
# Tests for inbox-check.sh, on a made-up board and Herdr shared state in a temp
# home. Run: bash plugins/tc/skills/hq/inbox-check.test.sh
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

run() { HOME="$home" HERDR_APP_HOME="" bash "$here/inbox-check.sh"; }
has() { printf '%s\n' "$out" | grep -qF -- "$1" || { echo "FAIL  $2, got: $out"; failed=1; }; }
lacks() { printf '%s\n' "$out" | grep -qF -- "$1" && { echo "FAIL  $2, got: $out"; failed=1; }; }

cat >"$board" <<'BOARD'
# HQ board

## Needs you
- 3. nav: Fix the menu, one list or two (a, pick: one / b: two). See ~/docs/nav/plan.md
- **4.** login: Which button leads (a: blue / b, pick: green). See ~/docs/login/My picks.md
- 5. export: push it now (a, pick: yes / b: later)
- 6. words: Three lines (a, pick: yes / b: no). Picture ~/docs/words/before-after.png, options in ~/docs/words/plan.md
- 7. feed: Which feed (a, pick: new / b: old). Built from ~/docs/feed/plan.md, options in ~/docs/feed/picks.md
- 8. gone: Which gone (a, pick: x / b: y). Picture ~/docs/gone/one.png, options in ~/docs/gone/plan.md
Last question this session: 8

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
cat >"$shared" <<JSON
{
  "tc.docs.needs": [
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
      { "id": "6", "title": "Three lines", "picture": { "file": "$native/docs/words/before-after.png", "index": 1 }, "options": [{ "letter": "a", "recommended": true }, { "letter": "b", "recommended": false }] }
    ] },
    { "path": "$native/docs/done/plan.md", "title": "Answered", "at": $now, "needs": false, "whole": false, "questions": [
      { "title": "Settled", "options": [{ "letter": "a", "recommended": false }, { "letter": "b", "recommended": true }] }
    ] }
  ]
}
JSON
out=$(run)
has '"Old choice" asks in the Inbox' "a doc only another section names is listed"
has "tc-docs.mark-done=$native/docs/old/plan.md" "its line has the command that clears it"
lacks '"The menu" asks in the Inbox' "a doc a Needs you line names is not listed"
has 'Question 4 on the board names ~/docs/login/My picks.md' "a line whose doc no longer asks is listed, with a space in its name and a bold number"
lacks 'Question 3 on the board names' "a line whose doc still asks is not listed"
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
lacks 'Last week' "a doc saved before yesterday isn't in the Inbox, so it is not listed"
lacks 'Edited since' "nor is one that asked before yesterday and was only saved again since"
lacks 'Answered' "a doc that asks nothing now is not listed"
[ "$(printf '%s\n' "$out" | wc -l | tr -d ' ')" = 8 ] || { echo "FAIL  each finding is one line, got: $out"; failed=1; }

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

[ "$failed" = 0 ] && echo "inbox-check: all passed"
exit "$failed"
