# What the push-watch*.test.sh suites share. It's split so the parts can run side by side.
#   push-watch.test.sh         CI's own runs and jobs
#   push-watch-not-run.test.sh runs that never started, and runs it only names
#   push-watch-not-run-lost.test.sh jobs that never got a machine or were skipped
#   push-watch-others.test.sh  checks other apps post beside CI
#   push-watch-no-ci.test.sh   a repo with no workflow, and dating a push
#   push-watch-pushes.test.sh  the push itself: branches, remotes, the guard
#   push-watch-asks.test.sh    how often GitHub is asked, and its limit on that
# Each case really pushes, through a stub ssh, to a bare repo that stands in
# for github.com/o/r. A stub gh answers from JSON shaped like GitHub's, put
# through the command's own --jq filter. It runs a copy whose clock jumps ahead
# in place of each 10 seconds between looks, so what a case sees by its deadline
# doesn't hang on how fast this machine is. A case where something hangs waits its
# limit out, so it can cut that one: LEAST for a look at the deadline, AFTER for the
# runs only named, and TOLD for the activity log. LEAST can be a sum, so
# LEAST='looked ? 1 : 12' cuts it only once a look has worked, and what does answer
# keeps its time.
. "$(dirname "$0")/../.github/no-runaway.sh" watch "$@" || exit 1
real="$(cd "$(dirname "$0")" && pwd)/push-watch"
# In the shell's own form, since the colon of a C:/ path would split PATH.
tmp="$(mktemp -d)" && tmp="$(cd "$tmp" && pwd)" || exit 1
trap 'cd /; end_hung; rm -rf "$tmp"' EXIT
failed=0
mkdir -p "$tmp/bin" "$tmp/home"
cmd="$tmp/push-watch"
cp "$(dirname "$real")/leak-check.mjs" "$tmp/leak-check.mjs" || exit 1
sed -e 's/^least=12 /least=${LEAST:-12} /' -e 's/^told=20 /told=${TOLD:-20} /' \
  -e 's/limited 30 gh run list/limited "${AFTER:-30}" gh run list/' -e 's/sleep "\$poll"/SECONDS=$((SECONDS + poll))/' "$real" >"$cmd"
chmod +x "$cmd"
[ "$(grep -cE '^(least|told)=\$\{|limited "\$\{AFTER|SECONDS=\$\(\(SECONDS \+ poll' "$cmd")" = 7 ] && ! grep -q '^[^#]*sleep' "$cmd" ||
  { echo "FAIL  push-watch's limits or pauses have moved, so its waits can't be shortened" >&2; exit 1; }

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
# `api repos/o/r/actions/runs` answers looks/1.json, then 2, and repeats the last, and so does `run list`. A look that
# holds `fail` is an error, and one that holds `hang` never answers, with its process in $FAKE/hung. Runs are narrowed by commit and branch, as GitHub does.
# One that holds `spent <time>` is refused until then, as when the account has asked too often.
# `api repos/o/r/actions/runs/<id>/jobs` answers jobs-<id>.json, and from its second time jobs-<id>-next.json when there is one.
# Both have a tag, and with that sent back an answer that's still the same doesn't count. $FAKE/counted has a line for each
# request that does: gh makes two for `run list` and three for `run view`.
# `api graphql` answers others/1.json the same way: a list of commits, newest
# first, each shaped as GitHub's history gives it. With none, nothing else posted.
# Asked for the history of an earlier commit, it starts $FAKE/ahead of them down (1), or has none for `gone`.
# `api repos/o/r/check-runs/<job id>/annotations` answers notes-<job id>.json.
# `api repos/o/r/activity` answers activity.json, the branch's own record of its pushes.
# A file called <name>-once.json is an error the first time it's asked for,
# which the real one prints on stdout as well.
echo "$*" >>"$FAKE/gh.log"
once() { [ ! -e "$FAKE/$1-once.json" ] || { mv "$FAKE/$1-once.json" "$FAKE/$1.json"; echo '{"message": "Bad Gateway"}'; echo "gh: HTTP 502" >&2; exit 1; }; }
args=" $* "
verb=${2%%\?*} id=$3 at= repo= commit= branch= filter= looks=looks count=n had=
# answer <file> <to GitHub's own shape>: through the filter, with its headers, as `gh api -i` prints them.
answer() {
  local tag; tag="W/\"$(cksum <"$1" | tr -d ' \r')\""
  if [ "$had" = "$tag" ]; then printf 'HTTP/2.0 304 Not Modified\nEtag: %s\r\n\r\n' "$tag"; echo "unexpected end of JSON input" >&2; exit 1; fi
  echo "$verb" >>"$FAKE/counted"
  printf 'HTTP/2.0 200 OK\nEtag: %s\r\nX-Ratelimit-Remaining: 4000\r\n\r\n' "$tag"
  jq -r --arg stub_commit "$commit" --arg stub_branch "$branch" "$2 | $filter" "$1" | tr -d '\r'
}
while [ $# -gt 0 ]; do
  case "$1" in
    repos/*) at=${1#repos/} at=${at%%/activity*} at=${at%%/check-runs*} at=${at%%/actions/*} ;;
    -R) repo=$2 ;; --commit) commit=$2 ;; --branch) branch=$2 ;; --jq) filter=$2 ;;
    --hostname) repo=$2${at:+/$at} ;; owner=*) repo=$repo/${1#*=} ;; name=*) repo=$repo/${1#*=} ;;
    sha=*) sha=${1#*=} ;; from=*) from=${1#*=} ;;
    head_sha=*) commit=${1#*=} ;; branch=*) branch=${1#*=} ;; If-None-Match:*) had=${1#*: } ;;
  esac
  shift
done
[ "$repo" = "${FAKE_REPO:-github.com/o/r}" ] || { echo "gh: wrong repo $repo" >&2; exit 1; }
case "$args" in *" --event push "*) [ -f "$FAKE/group" ] || exit 1; jq -r "$filter" "$FAKE/group" | tr -d '\r'; exit ;; esac
case "$verb" in */jobs)
  id=${verb%/jobs} id=${id##*/}
  ! grep -q '^hang' "$FAKE/jobs-$id.json" || { echo $$ >>"$FAKE/hung"; exec sleep 300; }
  answer "$FAKE/jobs-$id.json" '{total_count: (.jobs | length), jobs: [.jobs[] | . + {id: .databaseId, completed_at: .completedAt, conclusion: (if .conclusion == "" then null else .conclusion end)}]}'
  [ ! -e "$FAKE/jobs-$id-next.json" ] || mv "$FAKE/jobs-$id-next.json" "$FAKE/jobs-$id.json"
  exit ;;
esac
case "$verb" in view) printf 'view\nview\nview\n' ;; list) printf 'list\nlist\n' ;; esac >>"$FAKE/counted"
if [ "$verb" = view ]; then once "jobs-$id"; jq -r "$filter" "$FAKE/jobs-$id.json" | tr -d '\r'; exit; fi
case "$verb" in */check-runs/*) verb=${verb%/annotations}; [ -e "$FAKE/notes-${verb##*/}.json" ] || { echo '{"message": "Not Found"}'; exit 1; }; jq -r "$filter" "$FAKE/notes-${verb##*/}.json" | tr -d '\r'; exit ;; */activity*)
  jq -r "$filter" "$FAKE/activity.json" | tr -d '\r'; exit ;;
esac
case "$verb" in list | */actions/runs) ;; *) looks=others count=others-n ;; esac
read -r n <"$FAKE/$count"; n=$((n + 1)); echo "$n" >"$FAKE/$count"
while [ ! -e "$FAKE/$looks/$n.json" ]; do
  [ "$n" -gt 1 ] || exit 1  # A suite that was stopped has taken its folder along, and this would look on forever.
  n=$((n - 1))
done
read -r said <"$FAKE/$looks/$n.json"
[ "$said" != hang ] || { echo $$ >>"$FAKE/hung"; exec sleep 300; }
[ "$said" != fail ] || { echo "gh: HTTP 502" >&2; exit 1; }
case "$said" in spent*)
  [ "$verb" = list ] || printf 'HTTP/2.0 403 Forbidden\nX-Ratelimit-Remaining: 0\r\nX-Ratelimit-Reset: %s\r\n\r\n{"message": "API rate limit exceeded"}' "${said#* }"
  echo "gh: API rate limit exceeded for user ID 1. (HTTP 403)" >&2; exit 1 ;;
esac
if [ "$verb" = graphql ]; then
  # The earlier commits come only when asked for, as they cost more to read.
  past=false; case "$args" in *" past=true "*) past=true ;; esac
  skip=0 gone=false; [ "$from" = "$sha" ] || read -r skip <"$FAKE/ahead"
  [ "$skip" != gone ] || skip=0 gone=true
  jq -r --argjson stub_past "$past" --argjson stub_skip "$skip" --argjson stub_gone "$gone" '{data: {repository: ({object: .[0]} + if $stub_past and $stub_gone then {past: null} elif $stub_past then {past: {history: {nodes: .[$stub_skip:][:50]}}} else {} end)}} | '"$filter" "$FAKE/others/$n.json" | tr -d '\r'; exit
fi
runs='map({headSha: $stub_commit, headBranch: "main", event: "push", createdAt: "2026-01-01T00:00:00Z", workflowName: "check", url: "https://github.com/o/r/runs/\(.databaseId)"} + .
    | select(.headSha == $stub_commit and .headBranch == $stub_branch))'
[ "$verb" = list ] || answer "$FAKE/looks/$n.json" "$runs"' | {workflow_runs: map({id: .databaseId, status, conclusion: (if .conclusion == "" then null else .conclusion end), event, html_url: .url, name: .workflowName, created_at: .createdAt})}'
[ "$verb" != list ] || jq -r --arg stub_commit "$commit" --arg stub_branch "$branch" "$runs | $filter" "$FAKE/looks/$n.json" | tr -d '\r'
STUB
# The activity log, which keeps what it's told.
printf '#!/bin/bash\necho "$*" >>"$FAKE/noted"\n[ ! -e "$FAKE/note-hang" ] || { echo $$ >>"$FAKE/hung"; exec sleep 300; }\necho noise; echo noise >&2\nexit "$(cat "$FAKE/note-exit" 2>/dev/null || echo 0)"\n' >"$tmp/bin/activity"
# And slow-steps, which has nothing to say until a case gives it something.
printf '#!/bin/bash\n[ "$*" != "ci github.com/o/r" ] || cat "$FAKE/slower" 2>/dev/null\n' >"$tmp/bin/slow-steps"
chmod +x "$tmp/bin/"*
# Out of the real checkout first, since a case that forgot `fresh` would push it for real.
cd "$tmp" || exit 1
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
  rm -rf remote.git clone looks others jobs-*.json notes-*.json offline drop-* gh.log counted noted note-exit note-hang home/.claude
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
mac='{"name": "test (macos)", "conclusion": "success", "steps": [{}]}'
win='{"name": "test (windows)", "conclusion": "success", "steps": [{}]}'
passed='{"databaseId": 1, "status": "completed", "conclusion": "success"}'
running='{"databaseId": 1, "status": "in_progress", "conclusion": ""}'

# Once on Windows the watcher exited 0 just after "Pushed", with no verdict.
# Record line numbers only, outside the process, even if it never runs an EXIT trap.
cat >"$tmp/trace" <<'TRACE'
unset BASH_ENV
exec 9>"$FAKE/lines"
set -T
trap 'if [ "$BASH_SUBSHELL" = 0 ]; then echo "$LINENO" >&9; fi' DEBUG
TRACE
fail() {
  echo "FAIL  $name: $1"
  sed 's/^/        /' <<<"$out"
  [ ! -s "$FAKE/lines" ] || echo "        Last line reached: push-watch:$(tail -n 1 "$FAKE/lines")"
  failed=1
}
# expect <exit code> <glob the last line matches> <name> [arguments...]
expect() {
  local want=$1 verdict=$2 got; name=$3; shift 3
  out=$(BASH_ENV="$FAKE/trace" "$cmd" "$@" 2>&1); got=$?
  [ "$got" = "$want" ] || fail "exited $got, expected $want"
  # shellcheck disable=SC2254
  case "$(tail -n 1 <<<"$out")" in $verdict) ;; *) fail "the last line isn't like: $verdict" ;; esac
}
has() { case "$out" in *"$1"*) ;; *) fail "no \"$1\" in the output" ;; esac; }
remote_at() { [ "$(git -C "$FAKE/remote.git" rev-parse -q --verify "refs/heads/$1")" = "$2" ] || fail "origin/$1 isn't at $2"; }
noted() { case "$(cat "$FAKE/noted" 2>/dev/null)" in $1) ;; *) fail "the activity log was told: $(cat "$FAKE/noted" 2>/dev/null)" ;; esac; }
never_asked_gh() { [ ! -s "$FAKE/gh.log" ] || fail "gh was called"; }
ci_passes() { fresh "$1"; look 1 "[$passed]"; jobs 1 "$mac"; }
old() { ended=2020-01-01T00:00:00Z posted SUCCESS; }  # a result from before any push here

finish() {
  [ "$failed" = 0 ] && echo "$(basename "$0" .test.sh): all cases pass"
  exit "$failed"
}
