#!/usr/bin/env bash
# Tests for finished-workers.sh: pausing on a PR.
# finished-workers.fixture.sh has the rest of its parts and what they share.
. "$(dirname "$0")/finished-workers.fixture.sh" || exit 1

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
kept="$kept t954 t43 t44 t45 t46 t47 t48 t49 t50 t51 t52"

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
stopped
unasked t46

finish
