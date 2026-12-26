#!/usr/bin/env bash
# Tests for push-watch: CI's own runs and jobs.
# push-watch.fixture.sh has the rest of its parts and what they share.
. "$(dirname "$0")/push-watch.fixture.sh" || exit 1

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

fresh; echo "Slower than usual: CI" >"$FAKE/slower"
look 1 "[$passed]"; jobs 1 "$mac"
expect 0 'GREEN: *' "CI that got slower is told above the verdict"
has "Slower than usual: CI"; rm "$FAKE/slower"

fresh; echo 1 >"$FAKE/note-exit"
look 1 "[$passed]"; jobs 1 "$mac"
expect 0 'GREEN: *' "an activity log that fails changes nothing"
fresh; : >"$FAKE/note-hang"; look 1 "[$passed]"; jobs 1 "$mac"; start=$SECONDS
TOLD=1 expect 0 'GREEN: *' "nor does one that hangs"
((SECONDS - start < 90)) || fail "it held the output open for $((SECONDS - start))s"

fresh
look 1 "[$passed]"; look 2 "[$passed, {\"databaseId\": 2, \"status\": \"completed\", \"conclusion\": \"failure\", \"workflowName\": \"deploy\"}]"
jobs 1 "$mac"; jobs 2 ''
expect 1 'RED: *deploy failure*' "a second workflow that shows up late still counts"

# A job that failed while the rest of its run goes on.
going='{"name": "shell 2", "databaseId": 8, "conclusion": "", "steps": [{}]}'
broke='{"name": "shell 1", "databaseId": 7, "conclusion": "failure", "completedAt": "2026-01-01T00:00:00Z", "steps": [{}]}'
fresh; look 1 "[$running]"; jobs 1 "$going,$broke"
echo '[{"annotation_level": "failure", "message": "Process completed with exit code 1."}, {"annotation_level": "warning", "message": "old"}, {"annotation_level": "failure", "message": "a.test.sh failed: FAIL  it broke"}]' >"$FAKE/notes-7.json"
expect 1 'RED: *check / shell 1 failed*so run this again*runs/1' "a job that failed is said while the others run"
has $'\na.test.sh failed: FAIL  it broke\nIts log'; case "$out" in *"exit code 1"* | *old*) fail "says more than the job's own errors" ;; esac
noted "pushed failed *"
look 2 "[${passed/success/failure}]"; jobs 1 "$broke,${going/\"conclusion\": \"\"/\"conclusion\": \"success\"}"; echo 0 >"$FAKE/n"
expect 1 'RED: *check failure (shell 1 failure)*' "and running it again waits for the rest"
has "check / shell 2: success"
fresh; look 1 "[$running]"; jobs 1 "$going,$broke"
expect 1 'RED: *shell 1 failed*' "and when what it said can't be read"
case "$out" in *"Not Found"*) fail "gives GitHub's error as the test's" ;; esac
fresh; look 1 "[$running]"; jobs 1 "$going"
expect 3 "NO RESULT: *hadn't finished*" "jobs that only run say nothing yet" main 1
# One allowed to fail looks failed, in a run that ends green.
for allowed in '    "continue-on-error": true' '    "uses": o/shared/.github/workflows/test.yml@v1'; do
  fresh; printf 'jobs:\n  a:\n%s\n' "$allowed" >>.github/workflows/check.yml; git commit -qam allowed
  look 1 "[$running]"; look 2 "[$passed]"; jobs 1 "$mac,$broke"
  expect 0 'GREEN: *' "one that may be allowed to fail isn't red before its run says so"
done
look 1 "[${passed/success/failure}, ${running/1/2}]"; rm "$FAKE/looks/2.json"; jobs 2 "$going"; echo more >>README.md; git commit -qam again
expect 1 'RED: *check / shell 1 failed*' "but a run that ended red is, while another runs"

for event in schedule dynamic; do
  fresh; look 1 "[${passed/\{/\{\"event\": \"$event\",}]"
  expect 3 'NO RESULT: *no CI run*' "a passing $event run isn't this push's" main 1
done
fresh
look 1 "[{\"databaseId\": 3, \"headSha\": \"0000\", \"status\": \"completed\", \"conclusion\": \"success\"}, {\"databaseId\": 4, \"headBranch\": \"other\", \"status\": \"completed\", \"conclusion\": \"success\"}]"
expect 3 'NO RESULT: *no CI run*' "another commit's run and another branch's don't count" main 1

fresh; look 1 '[]'; look 2 hang
LEAST='looked ? 1 : 12' expect 3 'NO RESULT: *no CI run*' "a look that stalls at the deadline doesn't replace the last answer" main 10

fresh; look 1 "[$running]"
expect 3 "NO RESULT: *hadn't finished*runs/1*" "a run still going at the deadline isn't green" main 1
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
LEAST=1 expect 3 "NO RESULT: *couldn't read*" "a gh that hangs is stopped near the deadline" main 1
((SECONDS - start < 40)) || fail "took $((SECONDS - start))s for a 2-second deadline"
end_hung || fail "a gh that hangs was stopped, which signs you out when it was renewing the sign-in"

fresh; look 1 "[$passed]"; jobs 1 "$mac"
expect 0 'GREEN: *' "a run already finished at the deadline still gives its result" main 0

fresh; look 1 "[$passed]"; look 2 hang; jobs 1 "$mac"; start=$SECONDS
LEAST='looked && !tries ? 1 : 12' AFTER=1 expect 0 'GREEN: *' "a run seen finished counts when the second look hangs" main 10
((SECONDS - start < 90)) || fail "it held the output open for $((SECONDS - start))s"

# The log's first line looks for run-js, which is beside the real push-watch, while the one on PATH is a link the installer made.
fresh; look 1 "[$passed]"; jobs 1 "$mac"
printf '#!/bin/bash\nexit 0\n' >"$tmp/run-js"; chmod +x "$tmp/run-js"; mkdir "$tmp/linked"
MSYS=winsymlinks:nativestrict ln -s "$tmp/push-watch" "$tmp/linked/push-watch"
printf '#!/bin/bash\n[ "$1" != pushed ] || run-js && echo "$1" >>"$FAKE/noted"\n' >"$tmp/bin/activity"
cmd="$tmp/linked/push-watch" expect 0 'GREEN: *' "a push is logged before the installer has linked run-js"
noted pushed
# Started by its bare name it says nothing of where it is, and the folder it's started in is never looked in.
printf '#!/bin/bash\necho theirs >>"$FAKE/noted"\n' >"$FAKE/clone/run-js"; chmod +x "$FAKE/clone/run-js"
printf '#!/bin/bash\nPATH="$tmp/linked:$PATH" exec bash push-watch "$@"\n' >"$tmp/by-name"; chmod +x "$tmp/by-name"
export tmp; cmd="$tmp/by-name" expect 0 'GREEN: *' "it works by its bare name"
case "$(cat "$FAKE/noted")" in *theirs*) fail "the folder it's in gave it a run-js" ;; esac

finish
