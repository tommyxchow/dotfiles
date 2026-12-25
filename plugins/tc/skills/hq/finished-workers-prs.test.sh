#!/usr/bin/env bash
# Tests for finished-workers.sh: a worker's PRs, and pausing on one.
# finished-workers.fixture.sh has the rest of its parts and what they share.
. "$(dirname "$0")/finished-workers.fixture.sh" || exit 1

# What gh signs in with on any server but github.com, so a link to one this repo has nothing to do with isn't asked with it.
export GH_ENTERPRISE_TOKEN=made-up
git -C "$tmp/main" remote add work https://github.example.com/team/app.git
worktree planted;   worker t947 planted  "$tmp/wt/planted"   claude-code done
# A repo can hold a folder laid out like a Git folder, with a program of its own in its settings.
bare="$HOME/.herdr/worktrees/a/b"
mkdir -p "$bare/objects" "$bare/refs"
echo "ref: refs/heads/main" >"$bare/HEAD"
printf '[core]\n\trepositoryformatversion = 0\n\tbare = false\n\tworktree = .\n\tfsmonitor = "touch %s/planted-ran; false"\n' "$tmp" >"$bare/config"
close planted "It's in $bare, and like https://evil.example/a/b/pull/1."
echo "https://evil.example/a/b/pull/1 OPEN 1 theirs - someone" >>"$stub/prs"
kept="$kept t947"
worktree ghe;       worker t11 ghe       "$tmp/wt/ghe"       claude-code done
close ghe "Draft is up at https://github.example.com/team/app/pull/12."
echo "https://github.example.com/team/app/pull/12 OPEN 12" >>"$stub/prs"

# An open PR its close names, on someone else's branch and on its own, and one a
# worker in the shared checkout made from a worktree its close names.
worktree reviewed;  worker t938 reviewed "$tmp/wt/reviewed"  claude-code done
close reviewed "I reviewed https://github.com/me/app/pull/61 and found nothing."
echo "https://github.com/me/app/pull/61 OPEN 61 someone/export - someone" >>"$stub/prs"
worktree own-pr;    worker t939 own-pr   "$tmp/wt/own-pr"    claude-code done
close own-pr "The draft is up at https://github.com/me/app/pull/62."
echo "https://github.com/me/app/pull/62 OPEN 62 own-pr" >>"$stub/prs"
git -C "$tmp/main" worktree add -q -b from-main "$HOME/.herdr/worktrees/app/from-main" 2>/dev/null
git -C "$tmp/main" update-ref refs/remotes/origin/from-main from-main
worker t940 from-main "$tmp/main" claude-code done
close from-main "The draft is up at https://github.com/me/app/pull/63, from $HOME/.herdr/worktrees/app/from-main."
echo "https://github.com/me/app/pull/63 OPEN 63 from-main" >>"$stub/prs"
kept="$kept t939 t940" gone="$gone t938"
# One opened from a branch its worktree has left since, and two linked from the shared checkout with no worktree named, one
# on a branch of this repo and one on someone else's.
worktree moved-on;  worker t942 moved-on "$tmp/wt/moved-on"  claude-code done
git -C "$tmp/wt/moved-on" checkout -q --detach
close moved-on "The draft is up at https://github.com/me/app/pull/64."
echo "https://github.com/me/app/pull/64 OPEN 64 moved-on" >>"$stub/prs"
worker t943 unplaced "$tmp/main" claude-code done
close unplaced "The draft is up at https://github.com/me/app/pull/65."
echo "https://github.com/me/app/pull/65 OPEN 65 moved-on" >>"$stub/prs"
worker t944 only-read "$tmp/main" claude-code done
close only-read "I reviewed https://github.com/me/app/pull/66 and found nothing."
echo "https://github.com/me/app/pull/66 OPEN 66 someone/import - someone" >>"$stub/prs"
# And its own branch pushed under another name.
worktree renamed;   worker t945 renamed  "$tmp/wt/renamed"   claude-code done
close renamed "The draft is up at https://github.com/me/app/pull/67."
echo "https://github.com/me/app/pull/67 OPEN 67 ABC-123 $(git -C "$tmp/wt/renamed" rev-parse HEAD)" >>"$stub/prs"
# One made from the PR it reviewed holds the same commit, with nothing of its own.
git -C "$tmp/main" worktree add -q -b review-68 "$tmp/wt/review-68" renamed 2>/dev/null
git -C "$tmp/main" update-ref refs/remotes/origin/review-68 review-68
worker t946 review-68 "$tmp/wt/review-68" claude-code done
close review-68 "I reviewed https://github.com/me/app/pull/68 and found nothing."
echo "https://github.com/me/app/pull/68 OPEN 68 someone/header $(git -C "$tmp/wt/review-68" rev-parse HEAD) someone" >>"$stub/prs"
# And one whose only commit here was a revert, on top of the branch it fetched.
git -C "$tmp/main" worktree add -q -b undo-69 "$tmp/wt/undo-69" renamed 2>/dev/null
echo x >"$tmp/wt/undo-69/undone" && git -C "$tmp/wt/undo-69" add undone 2>/dev/null && git -C "$tmp/wt/undo-69" commit -q -m "to undo"
git -C "$tmp/wt/undo-69" reflog expire --expire=now HEAD
git -C "$tmp/wt/undo-69" revert --no-edit HEAD >/dev/null 2>&1
git -C "$tmp/main" update-ref refs/remotes/origin/undo-69 undo-69
worker t947 undo-69 "$tmp/wt/undo-69" claude-code done
close undo-69 "The draft is up at https://github.com/me/app/pull/69."
echo "https://github.com/me/app/pull/69 OPEN 69 ABC-124 $(git -C "$tmp/wt/undo-69" rev-parse HEAD)" >>"$stub/prs"
# And mine on a branch nothing here has, from a worktree since removed or another repo, though the close names a worktree.
worktree elsewhere; worker t948 elsewhere "$tmp/wt/elsewhere" claude-code done
close elsewhere "The draft is up at https://github.com/me/app/pull/70. It touches the same file as $HOME/.herdr/worktrees/app/other."
echo "https://github.com/me/app/pull/70 OPEN 70 part-2" >>"$stub/prs"
worktree at-work; worker t949 at-work "$tmp/wt/at-work" claude-code done
close at-work "The draft is up at https://github.example.com/team/app/pull/71."
echo "https://github.example.com/team/app/pull/71 OPEN 71 part-3 - me-at-work" >>"$stub/prs"
kept="$kept t942 t943 t945 t947 t948 t949" gone="$gone t944 t946"

worktree pause-fresh;   worker t42 pause-fresh   "$tmp/wt/pause-fresh"   claude-code done
close pause-fresh "$(open_pr pause-fresh 42)"
worktree pause-worker;  worker t43 pause-worker  "$tmp/wt/pause-worker"  claude-code done
old_close pause-worker "$(open_pr pause-worker 43)"
worktree pause-itself;  worker t954 pause-itself "$tmp/wt/pause-itself"  claude-code done
old_close pause-itself "$(open_pr pause-itself 54)"
worktree pause-nobody;  worker t44 pause-nobody  "$tmp/wt/pause-nobody"  claude-code done
old_close pause-nobody "$(open_pr pause-nobody 44)"
worktree pause-hq;      worker t45 pause-hq      "$tmp/wt/pause-hq"      claude-code done
old_close pause-hq "$(open_pr pause-hq 45)"
worktree pause-unread;  worker t46 pause-unread  "$tmp/wt/pause-unread"  claude-code done
unread_close pause-unread "$(open_pr pause-unread 46)"
touch -t 202001010000 "$state/closes/pause-unread.md"
worktree pause-asks;    worker t47 pause-asks    "$tmp/wt/pause-asks"    claude-code done
old_close pause-asks "$(open_pr pause-asks 47) Should I ask Alex for a review?"
worktree pause-named;   worker t48 pause-named   "$tmp/wt/pause-named"   claude-code done
old_close pause-named "$(open_pr pause-named 48)"
worktree pause-ticket;  worker t49 pause-ticket  "$tmp/wt/pause-ticket"  claude-code done
old_close pause-ticket "$(open_pr pause-ticket 49)"
worktree pause-pr;      worker t50 pause-pr      "$tmp/wt/pause-pr"      claude-code done
old_close pause-pr "$(open_pr pause-pr 50)"
worktree pause-dirty;   worker t51 pause-dirty   "$tmp/wt/pause-dirty"   claude-code done
old_close pause-dirty "$(open_pr pause-dirty 51)"
touch "$tmp/wt/pause-dirty/draft.txt"
worktree pause-local;   worker t52 pause-local   "$tmp/wt/pause-local"   claude-code done
old_close pause-local "$(open_pr pause-local 52)"
git -C "$tmp/wt/pause-local" commit -q --allow-empty -m "never pushed"

gone="$gone t42"
kept="$kept t954 t11 t43 t44 t45 t46 t47 t48 t49 t50 t51 t52"

cat >"$state/board.md" <<'EOF'
# HQ board

## Needs you

- **6.** pause-named: merge its PR?
- **7.** Is ABC-49 still wanted?
- **8.** Close #50 or keep it?

## Workers

- pause-fresh (t42): app, export fix · Alex
- pause-worker (t43): app, export fix · worker
- pause-itself (t954): app, export fix · Pause-Itself.
- pause-nobody (t44): app, export fix · nobody
- pause-hq (t45): app, export fix · HQ
- pause-unread (t46): app, export fix · Alex
- pause-asks (t47): app, export fix · Alex
- pause-named (t48): app, export fix · Alex
- pause-ticket (t49): app, export fix (ABC-49) · Alex
- pause-pr (t50): app, export fix · CI
- pause-dirty (t51): app, export fix · Alex
- pause-local (t52): app, export fix · Alex
EOF
listing
apply

expect keep  ghe        "an open PR on a GitHub Enterprise host keeps it"
expect end   reviewed   "an open PR it only reviewed doesn't"
expect keep  own-pr     "one on its own branch does"
expect keep  from-main  "and one a shared-checkout worker made from a worktree its close names"
expect keep  moved-on   "and one on a branch its worktree was on before"
expect keep  renamed    "and one its branch was pushed to under another name"
expect keep  undo-69    "and one whose only commit made there was a revert"
expect check elsewhere  "one of mine with nothing to say whose it is waits for HQ to look"
expect check at-work    "and one my account on another host opened"
expect end   review-68  "but not one its branch was only made from"
expect check unplaced   "one a shared-checkout worker links on a branch of this repo may be its own"
expect end   only-read  "one there on someone else's branch isn't"
expect pause pause-fresh  "a close saved a moment ago pauses too, once it is read"
expect keep  pause-worker "waiting on the worker keeps it"
expect keep  pause-itself "and so does its own name, in any case"
expect keep  pause-nobody "waiting on nobody keeps it"
expect keep  pause-hq     "waiting on HQ keeps it"
expect keep  pause-unread "an unread close keeps it"
expect keep  pause-asks   "a close that asks keeps it"
expect keep  pause-named  "Needs you naming it keeps it"
expect keep  pause-ticket "Needs you naming its line's ticket keeps it"
expect keep  pause-pr     "Needs you naming its PR keeps it"
expect keep  pause-dirty  "uncommitted work in its worktree keeps it"
expect keep  pause-local  "an unpushed commit keeps it"
[ ! -e "$tmp/planted-ran" ] || { echo "FAIL  a folder a close names ran a program of its own"; failed=1; }
grep -q "^https://evil.example/a/b/pull/1$" "$stub/viewed" || { echo "FAIL  a server that isn't this repo's is asked with no token"; failed=1; }
grep -q "^https://github.example.com/team/app/pull/12 with a token" "$stub/viewed" || { echo "FAIL  this repo's own server is still asked with it"; failed=1; }

stopped
unasked t46
grep -q "^ended ghe " "$stub/asks" 2>/dev/null && { echo "FAIL  --apply leaves the asks of one whose PR is open"; failed=1; }

finish
