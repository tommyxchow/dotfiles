#!/usr/bin/env bash
# Tests for start-worker.sh: names, other repos, a worker's doc, settings and brief (brief-words.md), who is refused,
# and who else is in the repo.
# Run: bash plugins/tc/skills/hq/start-worker.test.sh
# start-worker.fixture.sh has what the suites share.
. "$(dirname "$0")/start-worker.fixture.sh" || exit 1

echo "99 1" >"$tmp/load"
echo claude >"$tmp/cloud"
start --load
[[ "$said" = *start-cloud.sh* ]] || fail "a full computer mentions the available cloud: $said"
start --in "$tmp/app" busy "$tmp/brief.md" high g
[[ $code = 3 && "$said" = *start-cloud.sh* ]] || fail "a refused start offers the same choice: $said"
CLAUDE_CONFIG_DIR="$HOME/.claude2" start --load
[[ "$said" != *start-cloud.sh* ]] || fail "Claude's cloud isn't on the second account"
echo another >"$tmp/cloud"
CLAUDE_CONFIG_DIR="$HOME/.claude2" start --load
[[ "$said" = *start-cloud.sh* ]] || fail "another cloud works on either account"
echo off >"$tmp/cloud"
start --load
[[ "$said" != *start-cloud.sh* ]] || fail "no suggestion where the cloud is off"
echo "20 60" >"$tmp/load"

for bad in menu-fixes2 one-two-three-four-five; do
  start --reserve-opencode "$bad"
  [[ $code = 1 && "$said" = *"name what changes"* ]] || fail "OpenCode refused $bad: $said"
  start --in "$tmp/app" "$bad" "$tmp/brief.md" high g
  [[ $code = 1 && "$said" = *"name what changes"* && ! $ran ]] || fail "Claude refused $bad: $said"
done
start --reserve-opencode --version-name zod-4
[ "$code" = 0 ] || fail "OpenCode accepts a real version: $said"
start --in "$tmp/app" --version-name zod-4 "$tmp/brief.md" high g
[ "$code" = 0 ] || fail "Claude accepts a real version: $said"

# A worker for another repo, started from this one. Its default branch has another name.
git init -q --bare -b main "$tmp/blog.git"
git clone -q "$tmp/blog.git" "$tmp/blog" 2>/dev/null
git -C "$tmp/blog" commit -q --allow-empty -m "first post"
git -C "$tmp/blog" push -q origin HEAD:main
git -C "$tmp/blog" remote set-head origin main
blog=$(git -C "$tmp/blog" rev-parse --path-format=absolute --git-common-dir) && blog=${blog%/.git}
trust "$blog" true
start --repo "$tmp/blog" dark-mode-blog "$tmp/brief.md" high "The blog has the dark mode of the app"
[ "$code" = 0 ] || fail "a worker starts in another repo: $said"
elsewhere="$HOME/.herdr/worktrees/blog/me-dark-mode-blog"
[ "$(git -C "$elsewhere" log -1 --format=%s 2>/dev/null)" = "first post" ] || fail "a worker for another repo starts from that repo's default branch"
[ "$(git -C "$elsewhere" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" = "$blog/.git" ] || fail "its worktree is that repo's"
case "$(word_after --cwd)" in *"/.herdr/worktrees/blog/me-dark-mode-blog") ;; *) fail "it runs there: $(word_after --cwd)" ;; esac
[ -z "$(git -C "$tmp/app" branch --list 'me/*')" ] || fail "the repo it was started from gets no branch"
trust "$blog" false
start --repo "$tmp/blog" blog-menu "$tmp/brief.md" high "The menu opens"
[ "$code" = 1 ] && case "$said" in *"doesn't trust"*blog*) true ;; *) false ;; esac || fail "it's the other repo's trust that counts: $code $said"
trust "$main" true

echo "old" >"$HOME/.local/state/hq/closes/seen/nav.md"
echo "unread" >"$HOME/.local/state/hq/closes/nav.md"
echo "other" >"$HOME/.local/state/hq/closes/nav-two.md"
cat "$tmp/brief.md" >"$tmp/nav.md"
printf '1. First\n2) Second\n- A detail\n' >>"$tmp/nav.md"
start --size small --guess 10-25 nav "$tmp/nav.md" high "The list keeps its place"
[ "$code" = 0 ] && [ "$(printf '%s\n' "$said" | tail -1)" = t9 ] || fail "a start prints the address last: $code $said"
jq -se 'last | .size == "small" and .guess == [10,25] and .address == "t9" and .parts == 2' "$HOME/.local/state/hq/job-times.jsonl" >/dev/null || fail "a start keeps its estimate"
[ "$(git -C "$worktrees/me-nav" log -1 --format=%s 2>/dev/null)" = first ] || fail "the worktree starts from origin's default branch"
[ "$(git -C "$worktrees/me-nav" branch --show-current)" = me/nav ] || fail "the branch is the GitHub user and the name"
[ -z "$(git -C "$worktrees/me-nav" config branch.me/nav.merge)" ] || fail "the branch tracks nothing"
[ ! -e "$HOME/.local/state/hq/closes/seen/nav.md" ] && [ ! -e "$HOME/.local/state/hq/closes/nav.md" ] || fail "the old closes are out of the way"
[ "$(cat "$HOME"/.local/state/hq/closes-archive/nav-*.md 2>/dev/null | sort | tr '\n' ' ')" = "old unread " ] || fail "both old closes are kept in the archive"
[ -f "$HOME/.local/state/hq/closes/nav-two.md" ] || fail "another worker's close stays"
case "$(word_after --cwd)" in *"/.herdr/worktrees/app/me-nav") ;; *) fail "it runs in the worktree: $(word_after --cwd)" ;; esac
[ "$(word_after --label)" = "tc.goal=The list keeps its place" ] || fail "the goal is its label"
printf '%s\n' "$ran" | grep -qx "tc.step=plan" || fail "new work starts at Plan"
[ "$(word_after --model) $(word_after --effort)" = "opus high" ] || fail "the model and effort"

settings_are '{"autoContinueAtUsageLimit":false}' || fail "worker should stay off Remote Control, deny prompts and wait at a usage limit: $(word_after --settings)"
[[ "$ran" = *"closing message"*"denied"* ]] || fail "a worker knows how to ask HQ about denied calls"
[ "$(word_after --disallowedTools)" = "Artifact,ReportFindings,ScheduleWakeup,Workflow,mcp__claude-in-chrome" ] || fail "the tools it goes without: $(word_after --disallowedTools)"
for flag in --bg --outlive-parent --no-notify; do printf '%s\n' "$ran" | grep -qx -- "$flag" || fail "hc run gets $flag"; done
case "$(printf '%s\n' "$ran" | tail -1)" in 'Goal: do "it" for $5.||/usr/bin stays as written.|1. First|2) Second|- A detail||Your one doc is ~/docs/nav/plan.md. It only says that you just started.'*) ;; *) false ;; esac || fail "the brief arrives word for word: $(printf '%s\n' "$ran" | tail -1)"
case "$ran" in *"your own scratchpad"*|*"under 20,000 characters"*|*"memory note"*) fail "the main account got the second account's warnings" ;; esac
[[ "$ran" == *'git worktree add --detach <your scratchpad>/<name> <commit>'*"undo your edits"* ]] || fail "the brief says how to make and leave a clean scratch worktree"
[[ "$ran" == *"~/.claude/references/testing.md"* ]] || fail "the Claude brief points to the testing rules"
# A flag that takes a list reads every word up to the next flag, so the brief
# after one becomes more tool names. That lost HQ two starts.
[ "$(printf '%s\n' "$ran" | grep '^--' | tail -1)" = --effort ] || fail "a flag with one value comes right before the brief"
case "$(uname -s)" in
  MINGW* | MSYS*) grep -q "4242.*BelowNormal" "$tmp/priority" 2>/dev/null || fail "on Windows its priority is lowered" ;;
  *) grep -qx -- "-n 5 -p 4242" "$tmp/priority" 2>/dev/null || fail "on a Mac and Linux its priority is lowered" ;;
esac

# Its doc is there from the start, and one its subject has already is carried on.
doc="$HOME/docs/nav/plan.md"
printf '%s\n' "$ran" | grep -qx 'tc.plan=~/docs/nav/plan.md' || fail "its doc is its label"
[ "$(sed -n 1p "$doc" 2>/dev/null)" = "# The list keeps its place" ] || fail "the goal is its doc's title: $(cat "$doc" 2>&1)"
grep -qx "Verdict: good, nothing for you: with HQ, just started" "$doc" || fail "its doc asks nothing yet"
grep -qE 'HQ started `nav` on this at [1-9][0-9]?:[0-9]{2}[ap]m\.$' "$doc" || fail "its doc says since when: $(cat "$doc")"
[ "$(tail -3 "$doc" | tr '\n' ' ')" = "## Details  Nothing here yet. " ] || fail "its doc has the place for the rest"
echo "# Menus" >"$doc"
start --doc nav menus "$tmp/brief.md" high "g"
[ "$code" = 0 ] && [ "$(cat "$doc")" = "# Menus" ] && [ ! -e "$HOME/docs/menus" ] || fail "--doc leaves the doc that's there as it is: $said"
printf '%s\n' "$ran" | grep -qx 'tc.plan=~/docs/nav/plan.md' || fail "--doc is its label"
case "$(printf '%s\n' "$ran" | tail -1)" in *"earlier session"*) ;; *) fail "it's told to carry the doc on" ;; esac
start --doc ../nav up "$tmp/brief.md" high "g"
[ "$code" = 1 ] && [ -z "$ran" ] || fail "--doc takes no path"
start --doc "../nav.md" up "$tmp/brief.md" high "g"
[ "$code" = 1 ] && [ -z "$ran" ] || fail "nor one to a doc outside ~/docs"
start --doc "nav/../../x.md" up "$tmp/brief.md" high "g"
[ "$code" = 1 ] && [ -z "$ran" ] || fail "nor one that leaves its folder"
# A skill that names its own doc has that one from the start, and no second one that stays at "just started".
start --doc "retro/Retro 2026-12-24.md" retro "$tmp/brief.md" medium "g"
[ "$code" = 0 ] && [ -f "$HOME/docs/retro/Retro 2026-12-24.md" ] && [ ! -e "$HOME/docs/retro/plan.md" ] || fail "--doc takes a doc's own name: $said"
printf '%s\n' "$ran" | grep -qx 'tc.plan=~/docs/retro/Retro 2026-12-24.md' || fail "and it's its label"
case "$ran" in *"Your one doc is ~/docs/retro/Retro 2026-12-24.md."*) ;; *) fail "and it's told which" ;; esac
touch "$tmp/run.fails"
start gone-doc "$tmp/brief.md" high "g"
[ "$code" = 1 ] && [ ! -e "$HOME/docs/gone-doc" ] || fail "a start that failed leaves no doc: $code $said"
start --doc nav again "$tmp/brief.md" high "g"
[ "$(cat "$doc")" = "# Menus" ] || fail "nor takes one that was there"
rm -f "$tmp/run.fails"

touch "$tmp/gh.old" "$tmp/gh.full"
refused 1 "GitHub didn't say who you are" "GitHub's error in place of a name" new "$tmp/brief.md" high g
rm "$tmp/gh.old"
start --anyway no-call "$tmp/brief.md" high g
[ "$code" = 0 ] && git -C "$tmp/app" show-ref -q --verify refs/heads/me/no-call || fail "gh's own settings say who you are when GitHub answers nobody: $said"
rm "$tmp/gh.full"

refused 1 "t1 already has the name" "a live name" taken "$tmp/brief.md" high g
# A session outside hc, or renamed since, which hc doesn't know by that name.
refused 1 "in /x/other already has the name" "a name only Claude Code knows" renamed "$tmp/brief.md" high g
touch "$tmp/claude.down"
refused 1 "Claude Code didn't answer" "no list of sessions" new "$tmp/brief.md" high g
rm "$tmp/claude.down"
longest=faster-home-keyboard-presses
refused 1 "at most 28" "a 29-character name" "${longest}x" "$tmp/brief.md" high g
refused 1 "lowercase slug" "a name with a path in it" ../new "$tmp/brief.md" high g
refused 1 "close isn't saved" "a throwaway session's name" test-trim "$tmp/brief.md" high g
refused 1 "no effort" "an effort that isn't one" new "$tmp/brief.md" fast g
refused 1 "empty or can't be read" "no brief with a valid 28-character name" "$longest" "$tmp/none.md" high g
refused 1 "couldn't make the worktree" "a start point that isn't there" --from nowhere new "$tmp/brief.md" high g
mkdir -p "$worktrees/me-new/node_modules"
refused 1 "holds files" "a leftover folder" new "$tmp/brief.md" high g
rm -r "$worktrees/me-new"
git -C "$tmp/app" branch me/new
refused 1 "me/new is already there" "a branch that's taken" new "$tmp/brief.md" high g
git -C "$tmp/app" branch -q -D me/new
refused 2 "start-worker.sh --screen|--no-screen [options]" "a missing goal" new "$tmp/brief.md" high
touch "$tmp/hc.down"
refused 1 "hc didn't answer" "no hc" new "$tmp/brief.md" high g
rm "$tmp/hc.down"
# Claude Code's auto mode denied HQ's key press into a trust prompt twice on
# 12/12, so a folder it doesn't trust is Tommy's to open first.
printf '{"projects":' >"$HOME/.claude.json"
refused 1 "couldn't read whether Claude Code trusts" "unreadable trust never launches a worker" --in "$tmp/app" trust-check "$tmp/brief.md" high g
trust "$main" false
refused 1 "doesn't trust" "a repo that isn't trusted" new "$tmp/brief.md" high g
trust "$main-two" true
refused 1 "doesn't trust" "a repo beside a trusted one" new "$tmp/brief.md" high g
trust "$(printf '%s/' "$main" | tr '/a-z' '\\A-Z')" true
start spelled "$tmp/brief.md" high g
[ "$code" = 0 ] || fail "trust counts in any case and with either slash: $said"

# The cases above leave the repo trusted under another spelling.
trust "$main" true

# Others in this repo and their worktrees are read as it starts. HQ and other repos aren't named.
# The folders as git names them: GitHub's Windows runner has a second, short name for its temp folder.
jq -n --arg app "$(git -C "$tmp/app" rev-parse --show-toplevel)" --arg wt "$(git -C "$worktrees/me-nav" rev-parse --show-toplevel)" --arg blog "$tmp/blog" '{terminals: [
  {address: "t1", name: "hq", agent: "claude-code", cwd: $app},
  {address: "t2", name: "nav", agent: "claude-code", cwd: $wt},
  {address: "t3", name: "server", agent: null, cwd: $app},
  {address: "t4", name: "blogger", agent: "claude-code", cwd: $blog}]}' >"$tmp/terminals"
start --in "$tmp/app" newcomer "$tmp/brief.md" high g
[[ "$(last)" = *"Other sessions are in this repo: "*"nav"*"me-nav"* ]] || fail "it's told who else is here: $(last)"
case "$(last)" in *blogger* | *"server ("* | *'`hq`'*) fail "only other agents of this repo: $(last)" ;; esac
start --report-only --in "$tmp/app" reader "$tmp/brief.md" high g
[[ "$code" = 0 && "$(last)" = *"Report only"*"Never touch Tommy's own window"* ]] || fail "a report keeps the safety instructions"
brief=$(last)
case "${brief//<commit>/}" in *"rebase"* | *"push"* | *"install"* | *"commit"*) fail "other workers don't turn a report into a build" ;; esac
rm "$tmp/terminals"
start --in "$tmp/app" alone "$tmp/brief.md" high g
[[ "$(last)" != *"Other sessions are in this repo"* ]] || fail "alone, nothing is said of others"
# This repo had 523 worktrees on 2026-12-31. Their paths pass the 32 KB Windows allows a command, and no worker could start.
# Only the file Git names each one's folder in is faked.
many="${main%/*}/a-worktree-whose-folder-has-a-long-name" # as Git writes it, C:/ on Windows
folders=("$main"/.git/worktrees/many-{1..700})
mkdir -p "${folders[@]}"
for i in {1..700}; do echo "$many-$i/.git" >"$main/.git/worktrees/many-$i/gitdir"; done
jq -n --arg wt "$many-650" '{terminals: [{address: "t5", name: "far", agent: "claude-code", cwd: $wt}]}' >"$tmp/terminals"
start --in "$tmp/app" crowded "$tmp/brief.md" high g
[ "$code" = 0 ] && [[ "$(last)" = *"Other sessions are in this repo: "*far*"long-name-650"* ]] || fail "a repo with hundreds of worktrees starts a worker and names who is in them: $code $said"
rm -r "${folders[@]}" "$tmp/terminals"

[ "$failed" = 0 ] && echo "start-worker: all cases pass"
exit "$failed"
