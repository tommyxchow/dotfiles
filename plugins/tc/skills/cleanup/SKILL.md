---
name: cleanup
description: 'Tidies a repo: finished worktrees, merged or stale branches, dead refs, a bloated object store. Use for clean up branches, old worktrees, remove this worktree, prune, tidy this repo, or what is safe to delete here. Asks before any deletion except a clean worktree and branch already on the default branch, or a branch whose PR merged at its tip. Not for committing pending work (pass) or a loose "clean this up" with uncommitted code (polish).'
argument-hint: "[<repo path>] [apply]"
---

# Cleanup

Clean up a repo that has collected months of dead refs and finished worktrees.

`$ARGUMENTS` holds an optional repo path, which defaults to the current repo, and the word `apply` to request cleanup. With or without `apply`, the run starts with a read-only survey and uses the approval flow in section 5.

## 1. Survey first

Identify the repository, the remote, the default branch, and the matching local and remote-tracking refs separately. Use the remote's advertised HEAD (`git ls-remote --symref <remote> HEAD`) when it is available. A cached remote HEAD is only provisional. When the default or the remote is ambiguous, ask rather than guess `main` or `master`. When there is no remote, use an explicitly established local default and report only local ancestry evidence.

Without changing anything, count worktrees and their registrations (`git worktree list --porcelain` and `git worktree prune --dry-run --verbose`), each linked worktree's branch, lock, and `git -C <path> status --porcelain`, branches merged into the identified default ref, missing upstreams, stashes, and loose objects (`git count-objects -v`). Record the candidate refs and their full tip SHAs. Cached refs may be stale. A missing tracking ref alone does not prove the branch was deleted on the remote. Read remote refs and forge metadata where they are available, but don't fetch or prune during the survey.

Report the counts and evidence before proposing any deletions. For a clean repo, one sentence is enough.

## 2. Worktrees

**Finished worktree folders go by `finished-folders.mjs` in this skill's folder**, never by checks run by hand. `node ~/.claude/skills/cleanup/finished-folders.mjs <repo>` only looks, and says which linked worktrees may go and why each other one stays. One may go when its last commit is on the default branch or is the exact tip of a merged PR, nothing in it is uncommitted, stashed, locked, open in a terminal or used in the last hour, and every ignored file in it is one the script knows can be made again.

Those go without a pick. With `--move` after the repo it moves them to `~/.herdr/held` for 7 days and prints how to put each one back, and `--empty` in place of the repo deletes what has been held that long, once the same checks pass again, with each branch that is all on the default branch. Commits that only a folder's own log had are kept 90 more days, under the ref it prints. Report both. When auto mode blocks one of these, move the folder to the pick list rather than retrying.

**Every folder it keeps waits for the pick in section 5**, with the reason it gave. An ignored file it doesn't know, like a database or a render, may exist nowhere else, so name it. When a harmless kind keeps folders again and again, add it to the script's list with a test. A folder that stays only for a dev server or an idle shell is listed as one item with ending that terminal, and after approval `hc kill <t>` comes first. One with an agent in its terminal is in use and stays.

When a worktree's branch has landed but its tree is dirty, keep the worktree and report it with the file names, never their contents.

List the folder and its branch as one item, to be removed in that order. State the side effect: ignored files such as env copies, dependencies, and build output go with the folder. Name any ignored env file that differs from the main checkout's copy, since that edit exists nowhere else.

After approval, run `git -c core.longpaths=true worktree remove <path>` without `--force`, since on Windows a plain remove fails with "Filename too long" on a folder that holds dependencies or a build. If git refuses, which it does for modified files, untracked files, or submodules, keep the worktree and report why. When the remove errors any other way, check `git worktree list` before retrying: a failed remove can already have dropped the registration, so a retry only says it is not a working tree, and the folder left behind is removed by hand and reported.

**Dead registrations.** Propose removing only the registrations of worktrees that were actually deleted. A missing path can mean a moved folder, or network or removable storage that is currently unavailable. Keep uncertain or locked entries, and explain `repair` or `lock` where appropriate.

Pruning removes administrative files, not just a display entry. It is also a batch operation, so immediately before running it, repeat the dry run with the same expiry options. Run it only if every entry it would remove was approved and is still eligible. If the user selected a subset that prune can't isolate, skip pruning and explain why. Never delete `.git/worktrees` entries by hand to work around that.

## 3. Branches, where the care goes

Never propose deleting the default branch, the current branch, a branch checked out in a worktree that is staying, or a branch the user asked to keep. Classify a branch whose worktree is a section 2 candidate the same way. Classify each branch by its evidence, with its name in single quotes in every command you run, since a name can hold `$(...)`, which would run:

- **Ancestor of the default ref.** Establish this explicitly with `git merge-base --is-ancestor <tip> <default-ref>`. Use `git branch -d` only after approval. Its own check uses the branch's upstream, or HEAD when there is no upstream, which is not necessarily the default: a branch pushed by sha straight to the default branch has no upstream, and a main checkout behind its remote then refuses it. So once the ancestor check passes, run `git branch --set-upstream-to=<default-ref> <branch>` before `git branch -d`, which stays a plain delete. If it refuses, keep the branch and report why. Don't escalate to `-D` automatically.
- **Upstream gone, but not an ancestor.** A squash merge is one possible explanation, not proof. Use the repo's forge tool to verify the source repository and branch, the merged state, a PR head SHA equal to the current local tip, and a merge-result commit reachable from the intended default ref. A merged PR with the same name is not enough, because the branch may have new commits or its name may have been reused. Only exact, complete evidence makes the branch a candidate for `-D`, with explicit approval, or without a pick as **A merged PR's branch** below says.
- **Landed under other hashes.** `git cherry <default-ref> <tip>` marks every commit `-`, and `git rev-list --merges <default-ref>..<tip>` prints nothing, since `git cherry` skips merge commits. Each change is then already on the default ref, the way a cherry-pick, a rebase merge, or a squash of a single commit leaves it, so the branch is a candidate for `-D`, and only with explicit approval. A squash of several commits still shows `+` and needs the forge evidence above.
- **A merged PR's branch goes without a pick**, except the default and any the user asked to keep. After section 5's refresh, run this block as one Bash call from the main checkout. If it says `goes`, use its full SHA as `inspected` and repeat with `act=remove`. Report the commit it prints. Keep a checked-out branch and put the folder on the pick list. When auto mode blocks removal, put the branch there too.

  ```sh
  b='<branch>' base='<default-ref>' act=look inspected='' bash <<'SH'
  stay() { echo "stays: $b, $1"; exit 1; }
  set -f; nl=$'\n'; IFS=$nl
  ref="refs/heads/$b"
  tip=$(git rev-parse --verify -q "$ref") || stay "no such branch"
  git symbolic-ref -q "$ref" >/dev/null; [ "$?" = 1 ] || stay "the name isn't a direct branch"
  merge=$(gh pr list --head "$b" --state merged --json headRefOid,mergeCommit,isCrossRepository \
    --jq "[.[] | select(.headRefOid == \"$tip\" and (.isCrossRepository | not)) | .mergeCommit.oid][0] // empty") || stay "GitHub didn't answer"
  [ -n "$merge" ] || stay "no PR merged with this tip"
  git merge-base --is-ancestor "$merge" "$base" || stay "its merge isn't on $base"
  stashes=$(git stash list --format=%gs) || stay "the stashes can't be read"
  case "$stashes" in *"WIP on $b:"* | *"On $b:"*) stay "a stash was made on it" ;; esac
  folders=$(git worktree list --porcelain) || stay "the worktrees can't be read"
  case "$nl$folders$nl" in *"${nl}branch $ref$nl"*) stay "a folder has it checked out" ;; esac
  common=$(git rev-parse --path-format=absolute --git-common-dir) || stay "can't check rebases"
  if [ -e "$common/worktrees" ]; then
    [ -r "$common/worktrees" ] && [ -x "$common/worktrees" ] && [ ! -L "$common/worktrees" ] || stay "can't check rebases"
  fi
  set +f
  shopt -s nullglob dotglob
  for admin in "$common" "$common"/worktrees/*; do
    [ -d "$admin" ] && [ -r "$admin" ] && [ ! -L "$admin" ] || stay "can't check $admin"
    for op in rebase-merge rebase-apply; do
      [ -e "$admin/$op" ] || [ -L "$admin/$op" ] || continue
      rebasing=$(cat "$admin/$op/head-name") && [[ $rebasing == refs/heads/?* && $rebasing != "$ref" ]] &&
        git check-ref-format "$rebasing" && continue
      stay "check $admin for unfinished work"
    done
  done
  set -f
  # A branch stacked on it needs its log to find where it began, also after an amend. Where it was made isn't its own.
  log=$(git reflog show --format='%H %gs' "$ref") || stay "its log can't be read"
  parents=()
  for line in "$tip" $log; do
    old=${line%% *}
    case "$line" in "$old branch: Created from"*) git merge-base --is-ancestor "$old" "$tip" && continue ;; esac
    git merge-base --is-ancestor "$old" "$base" && continue
    parents+=(-p "$old")
    on=$(git for-each-ref --format='%(refname)' --contains "$old" refs/heads) || stay "the branches can't be read"
    [ -z "$on" ] || [ "$on" = "$ref" ] || stay "another branch is built on it"
  done
  [ "$(git rev-parse "$ref")" = "$tip" ] || stay "it moved"
  [ "$act" = remove ] || { echo "goes: $b at $tip"; exit; }
  [ "$tip" = "$inspected" ] || stay "set inspected to the exact SHA from the look, and check it hasn't moved"
  if [ "${#parents[@]}" -gt 0 ]; then
    saved=$(git -c commit.gpgsign=false commit-tree "$tip^{tree}" "${parents[@]}" -m "the log of $b") || stay "can't save its log"
    recovery="refs/finished-folders/${saved:0:12}"
    git update-ref --no-deref "$recovery" "$saved" "" || stay "can't keep its log"
    echo "saved: git log $recovery"
  fi
  git update-ref --no-deref -d "$ref" "$tip" || stay "couldn't delete the inspected tip"
  echo "gone: $b at $tip, back with: git branch '$b' $tip"
  SH
  ```
- **Missing or mismatched evidence.** Keep the branch. A closed, unmerged PR, unavailable historical head evidence, no PR tool, or a failed network lookup does not justify force-deletion.

## 4. Objects and remote refs

List the exact stale remote-tracking refs by comparing the selected remote's advertised branches with its fetch mappings. Inspect refspecs and prune settings. Tags, mirror mappings, and custom namespaces are not ordinary branch cleanup. Keep ambiguous mappings. Never delete remote branches or tags.

Don't use an unrestricted `git fetch --prune`, because it can prune more than the approved list. Exclude symbolic refs, including remote HEAD aliases. After approval, recheck each stale ref against a successful remote lookup, and confirm it is still a direct ref in the verified remote-tracking namespace. Delete only that ref, with `git update-ref --no-deref -d <ref> <approved-old-sha>`. The old-SHA guard rejects a changed value, and `--no-deref` keeps git from following a symbolic pointer. If the SHA changed or the lookup failed, skip that ref.

Report loose objects and offer `git gc` when it would help, and run it only on the user's yes to that offer. Say in the offer what a plain run also removes: unreachable objects older than two weeks, reflog entries past git's 30- and 90-day defaults, and worktree registrations stale for three months. Run it plain, with no `--prune=now` and no `--aggressive`.

## 5. Ask, then recheck and apply

Show the exact names, worktree paths, branch tip SHAs, evidence, and proposed operation. Group them as finished worktrees with their branches, other local branches, worktree registrations, and stale remote-tracking refs. Explain which branch deletions need force, that each deleted branch's reflog goes with it, and what goes with each worktree folder. Ask following the global Session flow rules for question tools and the text fallback. Let the user choose individual items or explicitly listed groups, and include an option to keep everything. Wait for the user's selection. Neither `apply`, nor a general cleanup request, nor showing the list counts as approval to delete. The exceptions are the kinds sections 2 and 3 remove without a pick, which still get the refresh and recheck below.

Make every choice name its targets in full, like "Remove worktree `~/.herdr/worktrees/app/new-nav` and branch `new-nav`", so the user's pick itself says what gets deleted. Claude Code's auto mode lets a deletion through only when the user's own answer names that target, and a bare `1` or `all` against a list you wrote may not count. On a question card, give each item its own option and allow several picks, splitting across questions when one card can't hold them all.

When auto mode still blocks an approved deletion, don't hand the user a command to run themselves. Say which item was blocked and that they can retry it from the Recently blocked tab in `/permissions` by pressing `r`, or reply with the exact action, like "delete the new-nav worktree and branch".

Before deleting approved branches, refresh only the selected remote's default-branch ref. For ordinary mappings, use `git fetch --no-all --no-tags --no-prune --no-prune-tags --no-recurse-submodules --no-auto-maintenance --refmap= <remote> refs/heads/<default>:refs/remotes/<remote>/<default>`. The empty refmap keeps configured mappings from widening the fetch. Maintenance is disabled to avoid incidental pruning. Recompute ancestry, `git cherry`, and forge evidence against that refreshed ref. If the refresh fails, don't make deletions that rely on remote evidence. A local-only repo uses its established local default instead.

Immediately before deleting, recheck each approved tip, a detached worktree's evidence, the default ref, which worktrees hold which branches, each approved worktree's status and running terminals, and protection. Remove an approved worktree before its branch, and keep the branch when the worktree could not be removed. If the evidence changed, new commits appeared, new items became eligible, or the operation would be broader, show a new preview and get approval again. Run only the selected items that are still valid. If something fails unexpectedly, stop and report the operations that completed. Don't retry with force or widen the selection.

Never drop stashes, explicitly expire or delete reflogs, or touch working files, ignored files, build output, or dependencies outside an approved worktree folder. An approved worktree folder is removed whole. Deleting an approved branch removes that branch's reflog as an unavoidable side effect.

## 6. Report

Follow the global Communication and Session flow rules. After the approved operations run, say what actually ran, what was removed, and what was kept or failed.

```
One finished worktree and one branch are candidates. The worktree at `~/.herdr/worktrees/app/new-nav` is clean and no terminal is running in it, and its branch `new-nav` at <sha> matches the head of merged PR #12, whose merge commit is in `origin/main`. Removing it deletes the folder with its env copies and `node_modules`, then force-deletes the branch. `fix/login` at <sha> is an ancestor of `origin/main`. Both branch deletions remove their reflogs. Nothing has been deleted. Which would you like to remove?
```
