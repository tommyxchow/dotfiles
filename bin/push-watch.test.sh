#!/usr/bin/env bash
# Tests for push-watch. Run: bash bin/push-watch.test.sh
# Each case really pushes, through a stub ssh, to a bare repo that stands in
# for github.com/o/r. A stub gh answers from JSON shaped like GitHub's, put
# through the command's own --jq filter, and a stub sleep skips the 10 seconds
# between looks. The limit on one look is never 10, or it would be skipped too.
cmd="$(cd "$(dirname "$0")" && pwd)/push-watch"
# In the shell's own form, since the colon of a C:/ path would split PATH.
tmp="$(mktemp -d)" && tmp="$(cd "$tmp" && pwd)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0
mkdir -p "$tmp/bin" "$tmp/home"

cat >"$tmp/bin/ssh" <<'STUB'
#!/bin/bash
# `ssh -G alias` resolves a host alias; anything else runs git's own side here.
if [ "$1" = -G ]; then case "$2" in *443 | ssh.*) echo "hostname ssh.github.com" ;; *) echo "hostname github.com" ;; esac; exit 0; fi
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
#!/bin/bash
# `run list` answers looks/1.json, then 2, and repeats the last. A look that
# holds `fail` is an error, and one that holds `hang` never answers, with its process in $FAKE/hung. Runs are narrowed by commit and branch, as GitHub does.
# `api graphql` answers others/1.json the same way: a list of commits, newest
# first, each shaped as GitHub's history gives it. With none, nothing else posted.
# Asked for the history of an earlier commit, it starts $FAKE/ahead of them down (1), or has none for `gone`.
# `api repos/o/r/activity` answers activity.json, the branch's own record of its pushes.
# `api repos/o/r/check-runs/<id>/annotations` answers a job's notes, from notes-<id>.json:
# none without the file. A file called <name>-once.json is an error the first time it's asked for,
# which the real one prints on stdout as well.
echo "$*" >>"$FAKE/gh.log"
once() { [ ! -e "$FAKE/$1-once.json" ] || { mv "$FAKE/$1-once.json" "$FAKE/$1.json"; echo '{"message": "Bad Gateway"}'; echo "gh: HTTP 502" >&2; exit 1; }; }
args=" $* "
verb=$2 id=$3 at= repo= commit= branch= filter= looks=looks count=n
while [ $# -gt 0 ]; do
  case "$1" in
    repos/*) at=${1#repos/} at=${at%%/check-runs/*} at=${at%%/activity*} ;;
    -R) repo=$2 ;; --commit) commit=$2 ;; --branch) branch=$2 ;; --jq) filter=$2 ;;
    --hostname) repo=$2${at:+/$at} ;; owner=*) repo=$repo/${1#*=} ;; name=*) repo=$repo/${1#*=} ;;
    sha=*) sha=${1#*=} ;; from=*) from=${1#*=} ;;
  esac
  shift
done
[ "$repo" = github.com/o/r ] || { echo "gh: wrong repo $repo" >&2; exit 1; }
if [ "$verb" = view ]; then once "jobs-$id"; jq -r "$filter" "$FAKE/jobs-$id.json" | tr -d '\r'; exit; fi
case "$verb" in */activity*)
  jq -r "$filter" "$FAKE/activity.json" | tr -d '\r'; exit ;;
*/annotations)
  id=${verb%/annotations} id=${id##*/}
  once "notes-$id"
  if [ -e "$FAKE/notes-$id.json" ]; then cat "$FAKE/notes-$id.json"; else echo '[]'; fi | jq -r "$filter" | tr -d '\r'; exit ;;
esac
[ "$verb" = list ] || { looks=others count=others-n; }
read -r n <"$FAKE/$count"; n=$((n + 1)); echo "$n" >"$FAKE/$count"
while [ ! -e "$FAKE/$looks/$n.json" ]; do n=$((n - 1)); done
read -r said <"$FAKE/$looks/$n.json"
[ "$said" != hang ] || { echo $$ >>"$FAKE/hung"; exec sleep 300; }
[ "$said" != fail ] || { echo "gh: HTTP 502" >&2; exit 1; }
if [ "$verb" = graphql ]; then
  # The earlier commits come only when asked for, as they cost more to read.
  past=false; case "$args" in *" past=true "*) past=true ;; esac
  skip=0 gone=false; [ "$from" = "$sha" ] || read -r skip <"$FAKE/ahead"
  [ "$skip" != gone ] || skip=0 gone=true
  jq -r --argjson stub_past "$past" --argjson stub_skip "$skip" --argjson stub_gone "$gone" '{data: {repository: ({object: .[0]} + if $stub_past and $stub_gone then {past: null} elif $stub_past then {past: {history: {nodes: .[$stub_skip:][:50]}}} else {} end)}} | '"$filter" "$FAKE/others/$n.json" | tr -d '\r'; exit
fi
jq -r --arg stub_commit "$commit" --arg stub_branch "$branch" \
  'map({headSha: $stub_commit, headBranch: "main", event: "push", createdAt: "2026-01-01T00:00:00Z", workflowName: "check", url: "https://github.com/o/r/runs/\(.databaseId)"} + .
    | select(.headSha == $stub_commit and .headBranch == $stub_branch)) | '"$filter" "$FAKE/looks/$n.json" | tr -d '\r'
STUB
printf '#!/bin/bash\n[ "$1" = 10 ] || PATH=${PATH#*:} exec sleep "$1"\n' >"$tmp/bin/sleep"
# The activity log, which keeps what it's told.
printf '#!/bin/bash\necho "$*" >>"$FAKE/noted"\n[ ! -e "$FAKE/note-hang" ] || { echo $$ >>"$FAKE/hung"; exec sleep 300; }\necho noise; echo noise >&2\nexit "$(cat "$FAKE/note-exit" 2>/dev/null || echo 0)"\n' >"$tmp/bin/activity"
chmod +x "$tmp/bin/"*
export FAKE="$tmp" PATH="$tmp/bin:$PATH" GIT_SSH="$tmp/bin/ssh" GIT_SSH_VARIANT=ssh
[ "$(command -v gh)" = "$tmp/bin/gh" ] || { echo "FAIL  the fake gh isn't the one found, so nothing ran" >&2; exit 1; }
export HOME="$tmp/home" USERPROFILE="$tmp/home" GIT_CONFIG_GLOBAL="$tmp/gitconfig"
git config --global user.email test@example.com
git config --global user.name test
git config --global init.defaultBranch main
git config --global core.autocrlf input

# Ends the ghs that never answer, and fails when one had been stopped already.
end_hung() {
  local pid all=0
  [ -e "$FAKE/hung" ] || return 0
  while read -r pid; do kill "$pid" 2>/dev/null || all=1; done <"$FAKE/hung"
  rm "$FAKE/hung"
  return "$all"
}

# fresh [no-ci]: an empty GitHub with one commit on main, and a clone one
# commit ahead of it. Each is made once and copied from then on, since making
# one takes a dozen gits and nearly every case starts with it.
fresh() {
  local kind=${1:-ci}
  cd "$tmp" || exit 1
  end_hung
  rm -rf remote.git clone looks others jobs-*.json notes-*.json offline drop-* gh.log noted note-exit note-hang home/.claude
  if [ ! -d "made-$kind" ]; then
    mkdir looks others; echo 0 >n; echo 1 >ahead; echo '[]' >activity.json; echo 0 >others-n; : >gh.log
    others 1 "$(on)"
    git init -q --bare --template= remote.git
    git init -q --template= clone; cd clone || exit 1
    mkdir .git/hooks
    git remote add origin git@github.com:o/r.git
    if [ "$kind" = ci ]; then mkdir -p .github/workflows; echo "on: push" >.github/workflows/check.yml; fi
    echo base >README.md; git add .; git commit -q -m base
    git push -q origin main 2>/dev/null
    echo more >>README.md; git commit -q -am more
    git rev-parse HEAD >"$tmp/sha"
    cd "$tmp" || exit 1
    mkdir "made-$kind"
    mv remote.git clone looks others n ahead activity.json others-n gh.log sha "made-$kind/"
  fi
  cp -Rp "made-$kind/." .
  read -r sha <sha
  cd clone || exit 1
}
look() { printf '%s' "$2" >"$FAKE/looks/$1.json"; }
jobs() { printf '{"jobs": [%s]}' "$2" >"$FAKE/jobs-$1.json"; }
others() {
  local n=$1 IFS=,; shift
  case "$1" in fail | hang) printf '%s' "$1" ;; *) printf '[%s]' "$*" ;; esac >"$FAKE/others/$n.json"
}
# on [<check>...]: a commit pushed to $at (main), where every installed app has a
# suite, empty or not, as GitHub makes them. posted <state> [<name>] is a check.
on() {
  local IFS=, suite="\"branch\": {\"name\": \"${at:-main}\"}, \"checkRuns\": {\"nodes\":"
  echo "{\"status\": ${statuses:-null}, \"checkSuites\": {\"nodes\": [
    {\"app\": {\"slug\": \"github-actions\", \"name\": \"GitHub Actions\"}, $suite [$(posted FAILURE nightly)]}},
    {\"app\": {\"slug\": \"claude\", \"name\": \"Claude\"}, $suite []}},
    {\"app\": {\"slug\": \"cloudflare\", \"name\": \"Cloudflare\"}, $suite [$*]}}]}}"
}
posted() {
  local status=COMPLETED conclusion="\"$1\"" ended="\"${ended:-2099-01-01T00:00:00Z}\""
  [ "$1" != IN_PROGRESS ] || status=$1 conclusion=null ended=null
  echo "{\"name\": \"${2:-site}\", \"status\": \"$status\", \"conclusion\": $conclusion, \"completedAt\": $ended, \"detailsUrl\": \"https://dash.example/${2:-site}\"}"
}
nothing='{"status": null, "checkSuites": {"nodes": []}}'  # a commit under the tip of a push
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
fresh; : >"$FAKE/note-hang"; look 1 "[$passed]"; jobs 1 "$mac"; start=$SECONDS
expect 0 'GREEN: *' "nor does one that hangs"
((SECONDS - start < 90)) || fail "it held the output open for $((SECONDS - start))s"

fresh
look 1 "[$passed]"; look 2 "[$passed, {\"databaseId\": 2, \"status\": \"completed\", \"conclusion\": \"failure\", \"workflowName\": \"deploy\"}]"
jobs 1 "$mac"; jobs 2 ''
expect 1 'RED: *deploy failure*' "a second workflow that shows up late still counts"

for bad in cancelled timed_out startup_failure action_required; do
  fresh; look 1 "[${passed/success/$bad}]"; jobs 1 ''
  expect 1 "RED: *check $bad*" "a run that ended $bad is red"
done

# A job GitHub found no machine for: cancelled with no step run, in a run that says failure.
no_runner() {
  echo '[{"annotation_level": "failure", "message": "The job was not acquired by Runner of type hosted even after multiple attempts"}, {"annotation_level": "notice", "message": "Due to capacity constraints, jobs targeting macOS arm64 runners may experience longer queue times."}]' >"$FAKE/notes-$1.json"
}
lost='{"name": "test (macos)", "conclusion": "cancelled", "databaseId": 11, "steps": []}'
fresh; look 1 "[${passed/success/failure}]"; jobs 1 "$lost,$win"; no_runner 11
expect 3 "NO RESULT: *never started test (macos) on ${sha:0:7} (main)*no runner was free*gh run rerun 1 -R github.com/o/r --failed*push-watch main*runs/1" "a job no runner was free for isn't a failure"
has "check / test (macos): never started"; has "check / test (windows): success"
case "$out" in *"Failed log"*) fail "points at the log of a job that has none" ;; esac
noted ''
for read in jobs-1 notes-11; do
  mv "$FAKE/$read.json" "$FAKE/$read-once.json"
  expect 3 'NO RESULT: *no runner was free*' "one failed read of $read is retried"
done
look 2 "[$running]"; look 3 "[$passed]"; echo 1 >"$FAKE/n"; jobs 1 "$mac,$win"
expect 0 'GREEN: *' "watching again after a rerun gives the rerun's result"
noted "pushed passed *"

fresh; look 1 "[${passed/success/failure}]"; jobs 1 "$lost,${win/success/failure}"; no_runner 11
expect 1 'RED: *check failure (test (macos) never started, test (windows) failure)*' "a real failure beside it is still red"
noted "pushed failed *"
fresh; look 1 "[${passed/success/failure}]"; jobs 1 "$lost,${win/success/}"; no_runner 11
expect 1 'RED: *test (windows) none*' "a job queued again since is still named"
fresh; look 1 "[${passed/success/failure}]"; jobs 1 "$lost,$win"
expect 1 'RED: *(test (macos) cancelled)*' "a job cancelled for any other reason is still red"
fresh; look 1 "[${passed/success/failure}]"; jobs 1 "${lost/cancelled/failure},$win"; no_runner 11
expect 1 'RED: *(test (macos) failure)*' "a job that failed is red, whatever its notes quote"
fresh; look 1 "[${passed/success/failure}, {\"databaseId\": 2, \"status\": \"completed\", \"conclusion\": \"failure\", \"workflowName\": \"deploy\"}]"
jobs 1 "$lost"; no_runner 11; jobs 2 "${win/success/failure}"
expect 1 'RED: CI did not pass on * (main): deploy failure (*' "another workflow that failed is red, and the only one blamed"
fresh; look 1 "[${passed/success/failure}]"; jobs 1 "$lost,$win"; no_runner 11; others 1 "$(on "$(posted FAILURE)")"
expect 1 'RED: *Cloudflare / site failure*' "a failed deploy is red when a job never got a runner"
others 1 "$(on "$(posted SUCCESS)")"
expect 3 'NO RESULT: *no runner was free*' "a deploy that passed doesn't stand in for the job"

fresh
look 1 "[${passed/success/skipped}]"; jobs 1 "${mac/success/skipped}"
expect 3 'NO RESULT: *skipped*' "a run that was skipped isn't green"

fresh
look 1 "[$passed]"; jobs 1 "$mac,${win/success/skipped}"
expect 0 'GREEN: *(test (windows) skipped)*' "a green run says which job was skipped"

after='"databaseId": 2, "event": "workflow_run", "workflowName": "deploy"'
fresh; jobs 1 "$mac"
look 1 "[$passed, {$after, \"status\": \"completed\", \"conclusion\": \"failure\"}, {$after, \"status\": \"completed\", \"conclusion\": \"success\"}]"
expect 0 'GREEN: *runs/1 - not waited for: deploy failure https://github.com/o/r/runs/2' "a deploy CI started is named with its latest result"
fresh; jobs 1 "$mac"
look 1 "[$passed, {\"databaseId\": 3, \"event\": \"dynamic\", \"workflowName\": \"pages-build-deployment\", \"status\": \"in_progress\", \"conclusion\": \"\"}, {\"databaseId\": 4, \"event\": \"dynamic\", \"workflowName\": \"CodeQL\", \"status\": \"completed\", \"conclusion\": \"success\"}]"
expect 0 'GREEN: *runs/1 - not waited for: pages-build-deployment in_progress https://github.com/o/r/runs/3' "a Pages build still going is named, and CodeQL isn't"

for event in schedule issue_comment dynamic workflow_dispatch; do
  fresh; look 1 "[${passed/\{/\{\"event\": \"$event\",}]"
  expect 3 'NO RESULT: *no CI run*' "a passing $event run isn't this push's" main 2
done
fresh
look 1 "[{\"databaseId\": 3, \"headSha\": \"0000\", \"status\": \"completed\", \"conclusion\": \"success\"}, {\"databaseId\": 4, \"headBranch\": \"other\", \"status\": \"completed\", \"conclusion\": \"success\"}]"
expect 3 'NO RESULT: *no CI run*' "another commit's run and another branch's don't count" main 2

fresh; look 1 '[]'; look 2 hang
expect 3 'NO RESULT: *no CI run*' "a look that stalls at the deadline doesn't replace the last answer" main 6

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
remote_at main "$sha"

fresh; look 1 hang; start=$SECONDS
expect 3 "NO RESULT: *couldn't read*" "a gh that hangs is stopped near the deadline" main 2
((SECONDS - start < 40)) || fail "took $((SECONDS - start))s for a 2-second deadline"
end_hung || fail "a gh that hangs was stopped, which signs you out when it was renewing the sign-in"

fresh; look 1 "[$passed]"; jobs 1 "$mac"
expect 0 'GREEN: *' "a run already finished at the deadline still gives its result" main 0

fresh; look 1 "[$passed]"; look 2 hang; jobs 1 "$mac"; start=$SECONDS
expect 0 'GREEN: *' "a run seen finished counts when the second look hangs" main 4
((SECONDS - start < 90)) || fail "it held the output open for $((SECONDS - start))s"

# Checks other apps post on the commit, like a deploy.
ci_passes() { fresh "$1"; look 1 "[$passed]"; jobs 1 "$mac"; }
ci_passes
expect 0 "GREEN: CI passed on ${sha:0:7} (main) https://github.com/o/r/runs/1" "with no other app's checks the verdict is only about CI"
[ "$(grep -c graphql "$FAKE/gh.log")" = 1 ] || fail "looked for other checks more than once"

ci_passes; others 1 "$(on "$(posted IN_PROGRESS)")"; others 2 "$(on "$(posted SUCCESS)")"
expect 0 'GREEN: *Cloudflare / site passed*runs/1 https://dash.example/site' "a deploy still going is waited for and named"
has "Cloudflare / site: success"
noted "*--link https://github.com/o/r/runs/1 --link https://dash.example/site"

for bad in FAILURE CANCELLED TIMED_OUT ACTION_REQUIRED STALE; do
  ci_passes; others 1 "$(on "$(posted IN_PROGRESS other)" "$(posted "$bad")")"
  expect 1 "RED: CI passed *Cloudflare / site $(tr '[:upper:]' '[:lower:]' <<<"$bad")*https://dash.example/site" "a deploy that ended $bad is red"
done
noted "*pushed failed *"

ci_passes; others 1 "$(on "$(posted NEUTRAL)")"
expect 0 'GREEN: *(Cloudflare / site neutral)*' "a neutral check doesn't fail the push, and is said"

ci_passes; others 1 "$(on)" "$nothing" "$(on)" "$(on)" "$(on "$(posted SUCCESS)")"; others 3 "$(on "$(posted SUCCESS)")"
expect 0 'GREEN: *Cloudflare / site passed*' "a deploy that posts late is waited for when an earlier push had it"
[ "$(grep -c past=true "$FAKE/gh.log")" = 1 ] || fail "read the earlier pushes more than once"
ci_passes; others 1 "$(on)" "$(on "$(posted SUCCESS)")"
expect 3 "NO RESULT: CI passed *Cloudflare / site*never*" "a deploy that never posts is given up on and named" main 2
noted ''
ci_passes; others 1 "$(on)" "$(on)" "$(on)" "$(on)" "$(on "$(posted SUCCESS)")"
expect 0 'GREEN: *' "an app gone from the last three pushes isn't waited for"
ci_passes; others 1 "$(on)" "$(at=topic on "$(posted SUCCESS)")"
expect 0 'GREEN: *' "a check only another branch's push had isn't waited for"

ci_passes; others 1 "$(on "$(posted IN_PROGRESS)")"
expect 3 "NO RESULT: CI passed *Cloudflare / site hadn't finished*" "a deploy still going at the deadline isn't green" main 2
ci_passes; others 1 "$(on "$(posted IN_PROGRESS)")"; others 2 hang
expect 3 "NO RESULT: CI passed *Cloudflare / site hadn't finished*" "nor when the last look at it stalls" main 6

# The commit was on another branch first, whose own result says nothing of this push.
ci_passes; old=$(ended=2020-01-01T00:00:00Z posted SUCCESS)
others 1 "$(on "$old")" "$(on "$(posted SUCCESS)")"; others 2 "$(on "$(posted FAILURE)")"
expect 1 'RED: *' "a result from before this push doesn't count"
rm "$FAKE/others/2.json"
expect 3 'NO RESULT: *Cloudflare / site*never*' "nor when the commit is only watched" main 2
others 1 "$(on "$(ended=2026-01-01T00:01:00Z posted SUCCESS)")" "$(on "$(posted SUCCESS)")"
expect 0 'GREEN: *Cloudflare / site passed*' "a commit pushed a while ago has the results posted since"
ci_passes; look 1 "[${passed/\{/{\"createdAt\": \"2099-01-02T00:00:00Z\", }]"; others 1 "$(on "$(posted FAILURE)")"
expect 1 'RED: *' "a deploy that failed before GitHub was done creating the run counts"
# Every app has one suite per commit, filed under the first branch, or none once
# that branch is gone. Actions has its own for each branch.
gone=$(on "$(posted SUCCESS)" | jq -c '.checkSuites.nodes[2].branch = null')
ci_passes; others 1 "$(on)" "$gone"; others 2 "$(on "$(posted FAILURE)")"
expect 1 'RED: *' "a deploy is waited for when earlier commits came through a branch"

ci_passes; look 1 '[]'; others 1 "$(on "$(posted FAILURE)")"
expect 1 'RED: *Cloudflare / site failure*' "a failed deploy is red when no workflow ran" main 2
ci_passes; look 1 '[]'; others 1 "$(on "$(posted SUCCESS)")"
expect 3 'NO RESULT: *no CI run*' "a deploy that passed doesn't stand in for CI" main 2
ci_passes; look 1 fail; others 1 "$(on "$(posted IN_PROGRESS)")"
expect 3 "NO RESULT: *couldn't read its CI*" "with CI unreadable, a deploy still going isn't waited for" main 20
[ "$(grep -c graphql "$FAKE/gh.log")" = 1 ] || fail "looked for other checks more than once"

deploy() { echo "{\"contexts\": [{\"context\": \"deploy/site\", \"state\": \"$1\", \"targetUrl\": null, \"createdAt\": \"2099-01-01T00:00:00Z\"}]}"; }
ci_passes; others 1 "$(statuses=$(deploy PENDING) on)"; others 2 "$(statuses=$(deploy SUCCESS) on)"
expect 0 'GREEN: *deploy/site passed*' "a commit status is waited for too"
noted "pushed passed *--link https://github.com/o/r/runs/1 --link https://github.com/o/r/commit/$sha"
ci_passes; others 1 "$(statuses=$(deploy ERROR) on)"
expect 1 'RED: *deploy/site error*' "a commit status that errored is red"
noted "pushed failed *--link https://github.com/o/r/runs/1 --link https://github.com/o/r/commit/$sha"
ci_passes; others 1 "$(on)" "$(statuses=$(deploy SUCCESS) on)"
expect 3 "NO RESULT: *deploy/site*never*" "a status an earlier push had is waited for" main 2

ci_passes; others 1 fail; others 2 "$(on "$(posted SUCCESS)")"
expect 0 'GREEN: *site passed*' "one failed read of the other checks is retried"
ci_passes; others 1 fail
expect 3 "NO RESULT: CI passed *couldn't read*" "other checks that can't be read aren't green"
ci_passes; others 1 hang
expect 3 "NO RESULT: CI passed *couldn't read*" "a hung read of the other checks stops near the deadline" main 2

ci_passes no-ci; others 1 "$(on "$(posted IN_PROGRESS)")"; others 2 "$(on "$(posted FAILURE)")"
expect 1 'RED: *Cloudflare / site failure*' "a repo with no workflow still waits for its deploy"
ci_passes no-ci; others 1 "$(on "$(posted SUCCESS)")"
expect 0 'GREEN: *Cloudflare / site passed*' "a deploy that passed is green with no workflow"
ci_passes no-ci; others 1 fail
expect 0 "NO CI: *couldn't be read*" "with no workflow, unreadable checks still say NO CI"
noted ''  # An earlier failure in the log would read as fixed.
mkdir "$tmp/no-gh"; cp "$tmp/bin/"{ssh,sleep,activity} "$tmp/no-gh/"
# This PATH without the folders that have a gh, since where git is differs by machine.
no_gh=$tmp/no-gh
while IFS= read -r -d : dir; do [ -x "$dir/gh" ] || [ -x "$dir/gh.exe" ] || no_gh=$no_gh:$dir; done <<<"$PATH:"
(PATH=$no_gh; command -v git && ! command -v gh) >/dev/null || fail "couldn't hide gh and keep git"
fresh no-ci
PATH="$no_gh" expect 0 "NO CI: *couldn't be read*" "nor does it take a missing gh for a pass"
remote_at main "$sha"; noted ''
fresh no-ci; git remote set-url origin "$FAKE/remote.git"
expect 0 "NO CI: *couldn't be read*" "a remote that isn't on GitHub has no checks to read"
noted "pushed passed *"
ci_passes no-ci; others 1 "$(on "$(posted NEUTRAL)")"
expect 0 "NO CI: *(Cloudflare / site neutral)*" "a neutral check with no workflow tested nothing"

ci_passes no-ci; others 1 "$(on "$(posted IN_PROGRESS)")"; others 2 fail
expect 3 "NO RESULT: *couldn't read whether Cloudflare / site finished*" "a deploy seen going isn't passed when the next looks fail"
noted ''
ci_passes no-ci; others 1 "$(on)" "$(on "$(posted SUCCESS)")"; others 2 fail
expect 3 "NO RESULT: *couldn't read whether Cloudflare / site finished*" "nor is one an earlier push had"

# With no workflow there is no run to date the push by, and its own record of pushes says when it was.
pushed_at() { printf '[{"before": "%s", "after": "%s", "timestamp": "%s"}, {"before": "0", "after": "1", "timestamp": "2019-01-01T00:00:00Z"}]' "$2" "$sha" "$1" >"$FAKE/activity.json"; }
none=$(printf '0%.0s' {1..40})
ci_passes no-ci; git push -q origin main 2>/dev/null; others 1 "$(at=topic on "$old")"
expect 3 "NO RESULT: *Cloudflare / site*another branch*" "another branch's old deploy isn't this one's when the push can't be dated"
noted ''
pushed_at 2026-01-01T00:00:00Z "$(git rev-parse HEAD~)"; others 2 "$(at=topic on "$(ended=2026-01-01T00:01:00Z posted SUCCESS)")"
echo 0 >"$FAKE/others-n"
expect 0 "NO CI: *" "nor when it was before the push"
expect 0 'GREEN: *Cloudflare / site passed*' "one that ended after the push is"
others 1 "$(on "$old")"; rm "$FAKE/others/2.json"; echo '[]' >"$FAKE/activity.json"
expect 0 'GREEN: *Cloudflare / site passed*' "an old one is when the commit was only ever on this branch"

# A push of so many commits that the one before it is out of reach from the tip.
many() { for _ in $(seq "$1"); do printf '%s,' "$nothing"; done; }
earlier="$(many 50)$(on "$(posted SUCCESS)")"
ci_passes; echo 51 >"$FAKE/ahead"; others 1 "$(on)" "$earlier"
expect 3 "NO RESULT: CI passed *Cloudflare / site*never*" "a deploy is waited for after a push of more than 50 commits" main 2
pushed_at 2026-01-01T00:00:00Z "$(git rev-parse HEAD~)"
expect 3 "NO RESULT: CI passed *Cloudflare / site*never*" "and when that push is only watched" main 2
echo '[]' >"$FAKE/activity.json"
expect 3 "NO RESULT: CI passed *no earlier push of main*" "and with no record of it the verdict says so" main 2
pushed_at 2026-01-01T00:00:00Z "${none//0/1}"; echo gone >"$FAKE/ahead"
expect 3 "NO RESULT: CI passed *no earlier push of main*" "or when GitHub no longer has where the branch was" main 2
echo 51 >"$FAKE/ahead"
pushed_at 2026-01-01T00:00:00Z "$none"
expect 0 'GREEN: *' "a branch's first push has none to look for" main 2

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

for url in ssh://git@ssh.github.com:443/o/r.git github-443:o/r.git; do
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

[ "$failed" = 0 ] && echo "push-watch: all cases pass"
exit "$failed"
