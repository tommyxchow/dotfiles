# Restack

`pr` section 5 loads this file only when a restack was explicitly requested. The global restack permission boundary applies.

Before rewriting anything, record each local tip and the full SHA from `git ls-remote --exit-code --refs origin "refs/heads/$branch"`. Stop on a missing or unexpected tip. Check that the local history includes that remote commit and that the local tip still matches before each rebase. Use `--no-update-refs` every time so Git leaves other branches alone.

**The parent moved forward and is still open.** If `git merge-base --is-ancestor <old tip> <new tip>` passes, run `git rebase --no-update-refs <new tip>` bottom-up. Git drops patches already on the parent. If the parent was amended, squashed or had a commit dropped, use the merged case below so those commits stay out.

**The parent merged.** A squash merge rewrites its commits into one new commit, so the child still carries originals that git can no longer match, and the base branch may be gone. The recipe below handles that case. An unstacked branch never gets here; it catches up with its base the way the global Git rules say.

Each rebase needs the old parent tip that bounds the child's own commits. Use a recorded SHA when one is available. Otherwise inspect `git reflog show <parent branch>` and identify the value immediately before the relevant rebase or rewrite. Branch reflogs are shared across worktrees, so another session can read that history. `<parent branch>@{1}` is only the immediately previous value. A commit after the rebase makes it the wrong boundary. Verify the candidate against the child's history, and inspect `<old tip>..<child>` to make sure it contains only the work to replay. If the boundary cannot be established, stop and name what is missing rather than guessing. When one session owns the whole stack, record every tip before moving any branch (`git rev-parse <each branch>`).

1. Read the parent's metadata (`gh pr view <parent> --json headRefOid,mergeCommit,baseRefName`) and new base, then run `git fetch`. Treat `headRefOid` as a candidate old tip, not as guaranteed merge-time history, and establish the boundary as above before rebasing.
2. Rebase bottom-up, one branch at a time: `git rebase --no-update-refs --onto <parent's new tip> <parent's recorded old tip> <branch>`. Use the SHA you inspected for the new base too.
3. Run each rebase from the worktree that has that branch checked out, since git refuses to touch a branch another worktree holds.
4. Resolve the conflicts you can resolve mechanically (the parent's own hunks reappearing). For anything that needs a judgment call, stop with the conflicting files named and wait.
5. Run the local check on each new tip. For each branch you alone push to, use its original remote SHA and the SHA you checked: `git push --force-with-lease="refs/heads/$branch:$original" origin "$checked:refs/heads/$branch"`. A fetch during the rebase must never change that lease. Stop on refusal and inspect what moved. Watch CI on each moved PR as Open step 7 of `pr` says.
6. Say which branches moved and onto what, and name any you could not move.

GitHub usually retargets a child PR when its base branch is deleted. Confirm with `gh pr view --json baseRefName`, and run `gh pr edit --base <newbase>` only if it didn't.

"Stack this PR" sets the PR's `--base` to the named parent. `~/.claude/references/worktrees.md` covers reparenting the branch. If the parent is named after the PR exists, that reparenting is this file plus `gh pr edit --base`.
