#!/usr/bin/env bash
# Tests for push-watch. Run: bash bin/push-watch.test.sh
# Each case really pushes, through a stub ssh, to a bare repo that stands in
# for github.com/o/r. A stub gh answers from JSON shaped like GitHub's, put
# through the command's own --jq filter, and a stub sleep skips the 10 seconds
# between looks.
cmd="$(cd "$(dirname "$0")" && pwd)/push-watch"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0
mkdir -p "$tmp/bin" "$tmp/home"

cat >"$tmp/bin/ssh" <<'STUB'
#!/usr/bin/env bash
# `ssh -G alias` resolves a host alias; anything else runs git's own side here.
if [ "$1" = -G ]; then echo "hostname github.com"; exit 0; fi
for last in "$@"; do :; done
[ ! -e "$FAKE/offline" ] || { echo "ssh: no route" >&2; exit 255; }
service=${last%% *}
case "$service" in *receive-pack)
  # drop-after: the push lands, then the network goes. drop-during: it goes first.
  [ ! -e "$FAKE/drop-during" ] || { : >"$FAKE/offline"; exit 255; }
  git receive-pack "$FAKE/remote.git"; status=$?
  [ ! -e "$FAKE/drop-after" ] || : >"$FAKE/offline"
  exit "$status" ;;
esac
exec git "${service#git-}" "$FAKE/remote.git"
STUB
cat >"$tmp/bin/gh" <<'STUB'
#!/usr/bin/env bash
# `run list` answers looks/1.json, then 2, and repeats the last. A look that
# holds `fail` is an error, and one that holds `hang` never answers. Runs are narrowed by commit and branch, as GitHub does.
echo "$*" >>"$FAKE/gh.log"
verb=$2 id=$3 repo= commit= branch= filter=
while [ $# -gt 0 ]; do
  case "$1" in
    -R) repo=$2 ;; --commit) commit=$2 ;; --branch) branch=$2 ;; --jq) filter=$2 ;;
  esac
  shift
done
[ "$repo" = github.com/o/r ] || { echo "gh: wrong repo $repo" >&2; exit 1; }
if [ "$verb" = view ]; then jq -r "$filter" "$FAKE/jobs-$id.json" | tr -d '\r'; exit; fi
n=$(($(cat "$FAKE/n") + 1)); echo "$n" >"$FAKE/n"
while [ ! -e "$FAKE/looks/$n.json" ]; do n=$((n - 1)); done
[ "$(cat "$FAKE/looks/$n.json")" != hang ] || exec sleep 300
[ "$(cat "$FAKE/looks/$n.json")" != fail ] || { echo "gh: HTTP 502" >&2; exit 1; }
jq --arg c "$commit" --arg b "$branch" \
  'map({headSha: $c, headBranch: "main", event: "push", workflowName: "check", url: "https://github.com/o/r/runs/\(.databaseId)"} + .
    | select(.headSha == $c and .headBranch == $b))' "$FAKE/looks/$n.json" | jq -r "$filter" | tr -d '\r'
STUB
printf '#!/usr/bin/env bash\n[ "$1" = 10 ] || PATH=${PATH#*:} exec sleep "$1"\n' >"$tmp/bin/sleep"
# The activity log, which keeps what it's told.
printf '#!/usr/bin/env bash\necho "$*" >>"$FAKE/noted"\necho noise; echo noise >&2\nexit "$(cat "$FAKE/note-exit" 2>/dev/null || echo 0)"\n' >"$tmp/bin/activity"
chmod +x "$tmp/bin/"*
export FAKE="$tmp" PATH="$tmp/bin:$PATH" GIT_SSH="$tmp/bin/ssh" GIT_SSH_VARIANT=ssh
export HOME="$tmp/home" USERPROFILE="$tmp/home" GIT_CONFIG_GLOBAL="$tmp/gitconfig"
git config --global user.email test@example.com
git config --global user.name test
git config --global init.defaultBranch main
git config --global core.autocrlf input

# fresh [no-ci]: an empty GitHub with one commit on main, and a clone one
# commit ahead of it
fresh() {
  cd "$tmp" || exit 1
  rm -rf remote.git clone looks jobs-*.json offline drop-* gh.log noted note-exit home/.claude
  mkdir looks; echo 0 >n; : >gh.log
  git init -q --bare remote.git
  git init -q clone; cd clone || exit 1
  git remote add origin git@github.com:o/r.git
  if [ "$1" != no-ci ]; then mkdir -p .github/workflows; echo "on: push" >.github/workflows/check.yml; fi
  echo base >README.md; git add .; git commit -q -m base
  git push -q origin main 2>/dev/null
  echo more >>README.md; git commit -q -am more
  sha=$(git rev-parse HEAD)
}
look() { printf '%s' "$2" >"$FAKE/looks/$1.json"; }
jobs() { printf '{"jobs": [%s]}' "$2" >"$FAKE/jobs-$1.json"; }
mac='{"name": "test (macos)", "conclusion": "success"}'
win='{"name": "test (windows)", "conclusion": "success"}'
passed='{"databaseId": 1, "status": "completed", "conclusion": "success"}'
running='{"databaseId": 1, "status": "in_progress", "conclusion": ""}'

fail() { echo "FAIL  $name: $1"; sed 's/^/        /' <<<"$out"; failed=1; }
# expect <exit code> <glob the last line matches> <name> [arguments...]
expect() {
  local want=$1 verdict=$2 got; name=$3; shift 3
  out=$("$cmd" "$@" 2>&1); got=$?
  [ "$got" = "$want" ] || fail "exited $got, expected $want"
  # shellcheck disable=SC2254
  case "$(tail -n 1 <<<"$out")" in $verdict) ;; *) fail "the last line isn't like: $verdict" ;; esac
}
has() { case "$out" in *"$1"*) ;; *) fail "no \"$1\" in the output" ;; esac; }
remote_at() { [ "$(git -C "$FAKE/remote.git" rev-parse -q --verify "refs/heads/$1")" = "$2" ] || fail "origin/$1 isn't at $2"; }
noted() { case "$(cat "$FAKE/noted" 2>/dev/null)" in $1) ;; *) fail "the activity log was told: $(cat "$FAKE/noted" 2>/dev/null)" ;; esac; }
never_asked_gh() { [ ! -s "$FAKE/gh.log" ] || fail "gh was called"; }

fresh
look 1 '[]'; look 2 "[$running]"; look 3 "[$passed]"; jobs 1 "$mac,$win"
expect 0 'GREEN: *runs/1' "a push waits for its run to appear and pass"
remote_at main "$sha"; has "check / test (windows): success"
noted "pushed passed --branch main --commit $sha --since [0-9]* --link https://github.com/o/r/runs/1"
expect 0 'GREEN: *' "running it again watches without a push"
has "nothing to push"

fresh
look 1 "[${passed/success/failure}]"; jobs 1 "$mac,${win/success/failure}"
expect 1 'RED: *check failure (test (windows) failure)*runs/1' "a job that failed on one platform is red and named"
has "check / test (macos): success"; has "gh run view 1 -R github.com/o/r --log-failed"
noted "pushed failed --branch main --commit $sha --since [0-9]* --link https://github.com/o/r/runs/1"

fresh; echo 1 >"$FAKE/note-exit"
look 1 "[$passed]"; jobs 1 "$mac"
expect 0 'GREEN: *' "an activity log that fails changes nothing"

fresh
look 1 "[$passed]"; look 2 "[$passed, {\"databaseId\": 2, \"status\": \"completed\", \"conclusion\": \"failure\", \"workflowName\": \"deploy\"}]"
jobs 1 "$mac"; jobs 2 ''
expect 1 'RED: *deploy failure*' "a second workflow that shows up late still counts"

for bad in cancelled timed_out startup_failure action_required; do
  fresh; look 1 "[${passed/success/$bad}]"; jobs 1 ''
  expect 1 "RED: *check $bad*" "a run that ended $bad is red"
done

fresh
look 1 "[${passed/success/skipped}]"; jobs 1 "${mac/success/skipped}"
expect 3 'NO RESULT: *skipped*' "a run that was skipped isn't green"

fresh
look 1 "[$passed]"; jobs 1 "$mac,${win/success/skipped}"
expect 0 'GREEN: *(test (windows) skipped)*' "a green run says which job was skipped"

for event in schedule issue_comment dynamic workflow_dispatch; do
  fresh; look 1 "[${passed/\{/\{\"event\": \"$event\",}]"
  expect 3 'NO RESULT: *no CI run*' "a passing $event run isn't this push's" main 2
done
fresh
look 1 "[{\"databaseId\": 3, \"headSha\": \"0000\", \"status\": \"completed\", \"conclusion\": \"success\"}, {\"databaseId\": 4, \"headBranch\": \"other\", \"status\": \"completed\", \"conclusion\": \"success\"}]"
expect 3 'NO RESULT: *no CI run*' "another commit's run and another branch's don't count" main 2

fresh; look 1 "[$running]"
expect 3 "NO RESULT: *hadn't finished*runs/1*" "a run still going at the deadline isn't green" main 2
noted ''

fresh; look 1 fail; look 2 "[$passed]"; jobs 1 "$mac"
expect 0 'GREEN: *' "one failed read is retried"
fresh; look 1 fail
expect 3 "NO RESULT: *couldn't read*" "gh failing every time isn't green"
has "HTTP 502"

fresh no-ci
expect 0 'NO CI: *nothing tested it*' "a repo with no workflow says so"
remote_at main "$sha"; never_asked_gh

fresh; look 1 hang; start=$SECONDS
expect 3 "NO RESULT: *couldn't read*" "a gh that hangs is stopped near the deadline" main 2
((SECONDS - start < 25)) || fail "took $((SECONDS - start))s for a 2-second deadline"

fresh; look 1 "[$passed]"; jobs 1 "$mac"
expect 0 'GREEN: *' "a run already finished at the deadline still gives its result" main 0

fresh; look 1 "[$passed]"; look 2 hang; jobs 1 "$mac"
expect 0 'GREEN: *' "a run seen finished counts when the second look hangs" main 4

# Pushes that don't land, or can't be confirmed.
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
printf '#!/usr/bin/env bash\nPATH=${PATH#*:}\ngit "$@"; status=$?\n[[ " $* " != *" fetch "* ]] || git rev-parse main >"$(git rev-parse --git-path FETCH_HEAD)"\nexit $status\n' >"$tmp/bin/git"; chmod +x "$tmp/bin/git"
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
for args in "main other" "--force" "HEAD:main" "main 5 6" "main 5x"; do
  # shellcheck disable=SC2086
  expect 64 'usage: *' "bad arguments: $args" $args
done

fresh; git switch -q -c v2; git tag v2
look 1 '[{"databaseId": 1, "headBranch": "v2", "status": "completed", "conclusion": "success"}]'; jobs 1 "$mac"
expect 0 'GREEN: *(v2)*' "a tag with the branch's name doesn't change where it goes"
remote_at v2 "$sha"; remote_at heads/v2 ""

for host in github-personal github.com-work; do
  fresh; git remote set-url origin "$host:o/r.git"; look 1 "[$passed]"; jobs 1 "$mac"
  expect 0 'GREEN: *' "the ssh alias $host still finds the repo on GitHub"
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

[ "$failed" = 0 ] && echo "push-watch: all cases pass"
exit "$failed"
