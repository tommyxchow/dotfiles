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

# No time passes: a sleep only notes how long it was asked for, and shares what waits in $LATER.
export LATER="$tmp/later.json" SHARED="$shared" SLEPT="$tmp/slept"
sleep() { echo "$1" >>"$SLEPT"; [ ! -f "$LATER" ] || cp "$LATER" "$SHARED"; }
export -f sleep
run() { HOME="$home" HERDR_APP_HOME="" INBOX_CHECK_AGAIN="${once-1}" bash "$here/inbox-check.sh"; }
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
has 'Question 17 on the board names ~/docs/month/plan.md' "one whose doc settled it is, though it was at rest"
has 'Question 18 on the board names ~/docs/week/plan.md' "and so is one that its doc doesn't ask"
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
[ "$(printf '%s\n' "$out" | wc -l | tr -d ' ')" = 17 ] || { echo "FAIL  each finding is one line, got: $out"; failed=1; }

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

[ "$failed" = 0 ] && echo "inbox-check: all passed"
exit "$failed"
