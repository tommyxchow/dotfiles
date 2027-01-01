#!/usr/bin/env bash
# Tests for push-watch: the push itself: ones that don't land, branches, remotes and the push guard.
# push-watch.fixture.sh has the rest of its parts and what they share.
. "$(dirname "$0")/push-watch.fixture.sh" || exit 1

# A checkout failed and left five unfinished commits on top of the intended
# one. With no origin, even looking for the remote before checking HEAD fails.
git init -q --template= intended
cd intended || exit 1
git commit -q --allow-empty -m ready
ready=$(git rev-parse HEAD)
for i in 1 2 3 4 5; do git commit -q --allow-empty -m "unfinished $i"; done
actual=$(git rev-parse HEAD)
expect 2 "NOT PUSHED: expected $ready but HEAD is $actual. Nothing was pushed this time, and origin wasn't asked." "a failed checkout can't send unfinished work" --expect "$ready" main 480
expect 2 "NOT PUSHED: this repo has no origin remote." "a matching commit reaches the remote check" --expect "$actual" main 480
for invalid in "" HEAD "${actual:0:7}"; do
  expect 64 'usage: *' "the intended commit must be a full hash" --expect "$invalid"
done
expect 64 'usage: *' "a missing commit never means HEAD" --expect

# A short read at a command boundary used to run the prefix and exit 0.
sed '/^short=/,$d' "$cmd" >"$tmp/cut"
chmod +x "$tmp/cut"
if "$tmp/cut" --help >"$tmp/said" 2>/dev/null || [ -s "$tmp/said" ]; then
  echo "FAIL  a cut watcher ran its prefix or reported success"
  failed=1
fi
# Even with a complete file, a clean exit halfway through isn't a verdict.
sed 's/^short=.*/exit 0/' "$cmd" >"$tmp/stopped"
chmod +x "$tmp/stopped"
cmd="$tmp/stopped" expect 3 'NO RESULT: *' "a silent stop cannot mean success"
cd "$tmp" || exit 1

# Pushes that don't land, or can't be confirmed.
for mode in empty partial crash; do
  ci_passes
  git remote set-url origin git@github.com:tommyxchow/dotfiles.git
  case "$mode" in
    empty) : >"$tmp/leak-check.mjs" ;;
    partial) echo 'if (!process.argv[2]) console.log("leak-check: clean (stdin)")' >"$tmp/leak-check.mjs" ;;
    crash) echo 'throw Error("checker broke")' >"$tmp/leak-check.mjs" ;;
  esac
  FAKE_REPO=github.com/tommyxchow/dotfiles expect 2 'NOT PUSHED: *leak check*' "$mode checker stops a public push"
  case "$out" in *crashed*|*"no verdict"*) ;; *) fail "no explanation for a checker without a verdict" ;; esac
  remote_at main "$(git rev-parse HEAD~)"; never_asked_gh
done

ci_passes
git remote set-url origin git@github.com:tommyxchow/dotfiles.git
mkdir bin
echo 'if (process.argv[2] === "outgoing") process.exit(2)' >bin/leak-check.mjs
cp "$(dirname "$real")/leak-check.mjs" "$tmp/"
FAKE_REPO=github.com/tommyxchow/dotfiles expect 0 'GREEN:*' "a push from an older checkout uses the installed checker"
remote_at main "$(git rev-parse HEAD)"

fresh
git remote set-url origin git@github.com:tommyxchow/dotfiles.git
mkdir bin
cp "$(dirname "$real")/leak-check.mjs" bin/
echo Quuxcorp >"$tmp/denylist"
echo Quuxcorp >>README.md; git commit -q -am notes
LEAK_CHECK_DENYLIST="$tmp/denylist" expect 2 'NOT PUSHED: *leak check*' "even without a hook, private commits stay here"
remote_at main "$(git rev-parse HEAD~2)"; never_asked_gh

fresh
printf '#!/bin/sh\necho "leak found" >&2\nexit 1\n' >.git/hooks/pre-push; chmod +x .git/hooks/pre-push
expect 2 'NOT PUSHED: *refused*' "a pre-push hook that stops the push"
has "leak found"; remote_at main "$(git rev-parse HEAD~)"; never_asked_gh

fresh
git switch -q -c other HEAD~; echo theirs >theirs; git add theirs; git commit -q -m theirs
git push -q origin other:main 2>/dev/null; theirs=$(git rev-parse other); git switch -q main
expect 2 'NOT PUSHED: *refused*' "a branch that moved on isn't forced"
remote_at main "$theirs"; never_asked_gh
# The same, while another session fetches in this folder and leaves its own FETCH_HEAD.
printf '#!/bin/bash\nPATH=${PATH#*:}\ngit "$@"; status=$?\n[[ " $* " != *" fetch "* ]] || git rev-parse main >"$(git rev-parse --git-path FETCH_HEAD)"\nexit $status\n' >"$tmp/bin/git"; chmod +x "$tmp/bin/git"
expect 2 'NOT PUSHED: *refused*' "another fetch in the same folder doesn't answer for this one"
rm "$tmp/bin/git"; remote_at main "$theirs"; never_asked_gh

fresh; mkdir -p .git/objects/info/commit-graphs; : >.git/objects/info/commit-graphs/commit-graph-chain.lock
git config fetch.writeCommitGraph true; look 1 "[$passed]"; jobs 1 "$mac"
expect 0 'GREEN: *' "another fetch holding the commit graph's lock doesn't stop the push"

fresh; : >"$FAKE/offline"
expect 3 "NO RESULT: couldn't reach origin*" "an unreachable origin"
never_asked_gh

fresh; : >"$FAKE/drop-after"; look 1 "[$passed]"; jobs 1 "$mac"
expect 0 'GREEN: *' "a push that landed before the network dropped is still watched"
has "couldn't be asked again"; remote_at main "$sha"
fresh; : >"$FAKE/drop-during"
expect 3 'NO RESULT: git push failed*' "a push cut off midway doesn't claim either way"

# Someone else's push landing on top doesn't hide that this one did.
fresh; git push -q origin main 2>/dev/null
echo top >>README.md; git commit -q -am top; git push -q origin main 2>/dev/null; git reset -q --hard HEAD~
look 1 "[$passed]"; jobs 1 "$mac"
expect 0 'GREEN: *' "a commit under a later push is watched, not pushed"

# Branches.
fresh; git switch -q -c topic
look 1 '[{"databaseId": 1, "headBranch": "topic", "status": "completed", "conclusion": "success"}]'; jobs 1 "$mac"
expect 0 'GREEN: *(topic)*' "a new branch is created and watched"
remote_at topic "$sha"; remote_at main "$(git rev-parse HEAD~)"
[ "$(git rev-parse --abbrev-ref '@{upstream}')" = origin/topic ] || fail "the branch has no upstream"

fresh; git switch -q -c topic; look 1 "[$passed]"; jobs 1 "$mac"
expect 0 'GREEN: *(main)*' "a worktree's branch can push straight to main" main
remote_at main "$sha"; remote_at topic ""
expect 2 'NOT PUSHED: *no branch mian*' "a misspelled branch isn't created" mian
remote_at mian ""

fresh; git switch -q --detach
expect 64 '*detached*' "a detached HEAD needs a branch named"
remote_at main "$(git rev-parse HEAD~)"
# A branch can be all digits, so a number alone is never a deadline.
fresh; git push -q origin HEAD~:refs/heads/123 2>/dev/null
look 1 '[{"databaseId": 1, "headBranch": "123", "status": "completed", "conclusion": "success"}]'; jobs 1 "$mac"
expect 0 'GREEN: *(123)*' "a branch named with digits is pushed to, not the current one" 123
remote_at 123 "$sha"; remote_at main "$(git rev-parse HEAD~)"
fresh
expect 2 'NOT PUSHED: *no branch 600*push-watch main 600' "a deadline with no branch pushes nothing, and says how to give one" 600
remote_at main "$(git rev-parse HEAD~)"; never_asked_gh
for args in "--force" "HEAD:main" "main 5x"; do
  # shellcheck disable=SC2086
  expect 64 'usage: *' "bad arguments: $args" $args
done

fresh; git switch -q -c v2; git tag v2
look 1 '[{"databaseId": 1, "headBranch": "v2", "status": "completed", "conclusion": "success"}]'; jobs 1 "$mac"
expect 0 'GREEN: *(v2)*' "a tag with the branch's name doesn't change where it goes"
remote_at v2 "$sha"; remote_at heads/v2 ""

for host in github-personal; do
  fresh; git remote set-url origin "$host:o/r.git"; look 1 "[$passed]"; jobs 1 "$mac"
  expect 0 'GREEN: *' "the ssh alias $host still finds the repo on GitHub"
done

for url in ssh://git@ssh.github.com:443/o/r.git; do
  fresh; git remote set-url origin "$url"; look 1 "[$passed]"; jobs 1 "$mac"
  expect 0 'GREEN: *' "$url, GitHub's SSH on port 443, still finds the repo"
  grep -q -- '-R github.com/o/r ' "$FAKE/gh.log" || fail "gh was asked about another host"
done

fresh; git remote set-url --push origin git@github.com:o/r.git; git remote set-url origin git@github.com:other/parent.git
look 1 "[$passed]"; jobs 1 "$mac"
git init -q --bare "$tmp/parent.git"; git remote set-url origin "$tmp/parent.git"
expect 0 'GREEN: *' "a separate push URL is where it looks for the commit"

# The push guard is asked, and its no is final.
fresh; mkdir -p "$HOME/.claude/hooks"
printf 'jq -e ".tool_input.command == \\"git push origin HEAD\\"" >/dev/null && echo "Blocked: shared main" >&2 && exit 2\n' >"$HOME/.claude/hooks/push-guard.sh"
expect 2 'NOT PUSHED: the push guard*' "the push guard can stop it"
has "Blocked: shared main"; remote_at main "$(git rev-parse HEAD~)"
git switch -q -c topic; look 1 "[$passed]"; jobs 1 "$mac"
expect 0 'GREEN: *' "a worker's own branch going to main isn't guarded" main

finish
