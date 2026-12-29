#!/usr/bin/env bash
# Tests for push-watch: jobs that never got a machine, were skipped or called off, and runs it only names.
# push-watch.fixture.sh has the rest of its parts and what they share.
. "$(dirname "$0")/push-watch.fixture.sh" || exit 1

# A Mac run no machine has started yet, which calls itself off later, beside one that passed.
macs='{"databaseId": 2, "status": "queued", "conclusion": "", "workflowName": "mac"}'
off='{"name": "call it off when no Mac is free", "status": "in_progress", "conclusion": "", "steps": [{}]}'
queued='{"name": "test (macos)", "status": "queued", "conclusion": "", "steps": []}'
fresh; look 1 "[$running, $macs]"; look 2 "[$passed, $macs]"; jobs 1 "$win"; jobs 2 "$queued,$off"
expect 0 'GREEN: CI passed *(no Mac has started test (macos), so the nightly run covers it)*runs/1' "a Mac that never started isn't waited for"
noted "pushed passed *runs/1"
jobs 2 "${queued/queued/pending},$off"
expect 3 "NO RESULT: *hadn't finished*" "one behind another push's run is, since a Mac is coming" main 1
fresh; look 1 "[$passed, ${macs/queued/in_progress}]"; jobs 1 "$win"; jobs 2 "${queued/queued/in_progress},$off"
expect 3 "NO RESULT: *hadn't finished*" "one that runs is" main 1
jobs 2 "$queued"
expect 3 "NO RESULT: *hadn't finished*" "and so is one whose run is never called off" main 1
fresh; look 1 "[${passed/success/skipped}, $macs]"; jobs 1 "$win"; jobs 2 "$queued,$off"
expect 3 "NO RESULT: *hadn't finished*" "with nothing passed yet the rest is waited for" main 1

for bad in cancelled action_required; do
  fresh; look 1 "[${passed/success/$bad}]"; jobs 1 ''
  expect 1 "RED: *check $bad*" "a run that ended $bad is red"
done

for workflow in "empty room" check "another suite"; do
  fresh
  look 1 "[{\"databaseId\": 1, \"workflowName\": \"$workflow\", \"status\":\"completed\", \"conclusion\":\"cancelled\"}]"
  jobs 1 ''
  echo '[{"databaseId":1,"workflowDatabaseId":9,"createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:01:01Z"},{"databaseId":2,"workflowDatabaseId":9,"createdAt":"2026-01-01T00:01:00Z","url":"https://github.com/o/r/runs/2"}]' >"$FAKE/group"
  expect 3 "NO RESULT: *replaced by *runs/2*" "a newer $workflow run replaced the waiting one"
  look 1 "[{\"databaseId\":1,\"workflowName\":\"$workflow\",\"status\":\"completed\",\"conclusion\":\"cancelled\"},{\"databaseId\":3,\"workflowName\":\"lint\",\"status\":\"completed\",\"conclusion\":\"success\"}]"
  jobs 3 "$win"
  expect 3 "NO RESULT: *replaced by *runs/2*" "passing lint cannot stand in for replaced tests"
  noted ''
  jobs 1 "${win/success/failure}"
  expect 1 "RED: *$workflow cancelled*" "a failed job in $workflow still counts"
  rm -f "$FAKE/group"
done

# A job GitHub found no machine for: cancelled with no step run, in a run that says failure, or that
# called itself off first and says cancelled.
lost='{"name": "test (macos)", "conclusion": "cancelled", "steps": []}'
fresh; look 1 "[${passed/success/failure}]"; jobs 1 "$lost,$win"
expect 0 'GREEN: *(test (macos) never started)*runs/1' "a job with no machine is named, and the one that ran counts"
has "check / test (macos): never started"; has "check / test (windows): success"
noted "pushed passed *"
mv "$FAKE/jobs-1.json" "$FAKE/jobs-1-once.json"
expect 0 'GREEN: *never started*' "one failed read of its jobs is retried"
fresh; look 1 "[$passed, {\"databaseId\": 2, \"status\": \"completed\", \"conclusion\": \"cancelled\", \"workflowName\": \"mac\"}]"
jobs 1 "$win"; jobs 2 "$lost,${win/success/cancelled}"
expect 0 'GREEN: *test (macos) never started*' "nor is a run that called itself off"
jobs 2 ''
expect 0 'GREEN: *mac never started*' "a newer push replaced the waiting Mac run before it had jobs"
fresh; look 1 "[${passed/success/failure}]"; jobs 1 "$lost"
expect 3 "NO RESULT: GitHub never started test (macos) on ${sha:0:7} (main)*runs/1" "with no other job there is no result"
case "$out" in *"Failed log"*) fail "points at the log of a job that has none" ;; esac
noted ''
look 1 "[${passed/success/failure}, {\"databaseId\": 2, \"status\": \"completed\", \"conclusion\": \"cancelled\", \"workflowName\": \"mac\"}]"; jobs 1 "${lost/macos/windows}"; jobs 2 "$lost,${off/\"conclusion\": \"\"/\"conclusion\": \"success\"}"
expect 3 'NO RESULT: GitHub never started *' "the job that looks for a Mac tested nothing"
fresh; look 1 "[${passed/success/failure}]"; jobs 1 "$lost"
others 1 "$(on "$(posted SUCCESS)")"
expect 3 'NO RESULT: *never started*' "and a deploy that passed doesn't stand in for it"

fresh; look 1 "[${passed/success/failure}]"; jobs 1 "$lost,${win/success/failure}"
expect 1 'RED: *check failure (test (macos) never started, test (windows) failure)*' "a real failure beside it is still red"
noted "pushed failed *"
fresh; look 1 "[${passed/success/failure}]"; jobs 1 "${mac/success/cancelled},$win"
expect 1 'RED: *(test (macos) cancelled)*' "a job cancelled once it ran is still red"
fresh; look 1 "[${passed/success/failure}]"; jobs 1 "$lost,${win/success/cancelled}"
expect 1 'RED: *test (windows) cancelled*' "and one that hit its time limit isn't excused by a job with no machine"
fresh; look 1 "[${passed/success/failure}, {\"databaseId\": 2, \"status\": \"completed\", \"conclusion\": \"failure\", \"workflowName\": \"deploy\"}]"
jobs 1 "$lost"; jobs 2 "${win/success/failure}"
expect 1 'RED: CI did not pass on * (main): deploy failure (*' "another workflow that failed is red, and the only one blamed"
fresh; look 1 "[${passed/success/failure}]"; jobs 1 "$lost,$win"; others 1 "$(on "$(posted FAILURE)")"
expect 1 'RED: *Cloudflare / site failure*' "a failed deploy is red when a job never got a machine"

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

finish
