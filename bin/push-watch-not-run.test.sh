#!/usr/bin/env bash
# Tests for push-watch: runs that never started, were called off or replaced, and ones it only names.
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

after='"databaseId": 2, "event": "workflow_run", "workflowName": "deploy"'
fresh; jobs 1 "$mac"
look 1 "[$passed, {$after, \"status\": \"completed\", \"conclusion\": \"failure\"}, {$after, \"status\": \"completed\", \"conclusion\": \"success\"}]"
expect 0 'GREEN: *runs/1 - not waited for: deploy failure https://github.com/o/r/runs/2' "a deploy CI started is named with its latest result"
fresh; jobs 1 "$mac"
look 1 "[$passed, {\"databaseId\": 3, \"event\": \"dynamic\", \"workflowName\": \"pages-build-deployment\", \"status\": \"in_progress\", \"conclusion\": \"\"}, {\"databaseId\": 4, \"event\": \"dynamic\", \"workflowName\": \"CodeQL\", \"status\": \"completed\", \"conclusion\": \"success\"}]"
expect 0 'GREEN: *runs/1 - not waited for: pages-build-deployment in_progress https://github.com/o/r/runs/3' "a Pages build still going is named, and CodeQL isn't"

finish
