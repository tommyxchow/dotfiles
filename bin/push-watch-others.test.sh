#!/usr/bin/env bash
# Tests for push-watch: checks other apps post beside CI, like a deploy.
# push-watch.fixture.sh has the rest of its parts and what they share.
. "$(dirname "$0")/push-watch.fixture.sh" || exit 1

ci_passes
expect 0 "GREEN: CI passed on ${sha:0:7} (main) https://github.com/o/r/runs/1" "with no other app's checks the verdict is only about CI"
[ "$(grep -c graphql "$FAKE/gh.log")" = 1 ] || fail "looked for other checks more than once"

ci_passes; others 1 "$(on "$(posted IN_PROGRESS)")"; others 2 "$(on "$(posted SUCCESS)")"
expect 0 'GREEN: *Cloudflare / site passed*runs/1 https://dash.example/site' "a deploy still going is waited for and named"
has "Cloudflare / site: success"
noted "*--link https://github.com/o/r/runs/1 --link https://dash.example/site"

for bad in FAILURE STALE; do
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
expect 3 "NO RESULT: CI passed *Cloudflare / site*never*" "a deploy that never posts is given up on and named" main 1
noted ''
ci_passes; others 1 "$(on)" "$(on)" "$(on)" "$(on)" "$(on "$(posted SUCCESS)")"
expect 0 'GREEN: *' "an app gone from the last three pushes isn't waited for"
ci_passes; others 1 "$(on)" "$(at=topic on "$(posted SUCCESS)")"
expect 0 'GREEN: *' "a check only another branch's push had isn't waited for"

ci_passes; others 1 "$(on "$(posted IN_PROGRESS)")"
expect 3 "NO RESULT: CI passed *Cloudflare / site hadn't finished*" "a deploy still going at the deadline isn't green" main 1
ci_passes; others 1 "$(on "$(posted IN_PROGRESS)")"; others 2 hang
LEAST=1 expect 3 "NO RESULT: CI passed *Cloudflare / site hadn't finished*" "nor when the last look at it stalls" main 20

# The commit was on another branch first, whose own result says nothing of this push.
ci_passes
others 1 "$(on "$(old)")" "$(on "$(posted SUCCESS)")"; others 2 "$(on "$(posted FAILURE)")"
expect 1 'RED: *' "a result from before this push doesn't count"
rm "$FAKE/others/2.json"
expect 3 'NO RESULT: *Cloudflare / site*never*' "nor when the commit is only watched" main 1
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
expect 1 'RED: *Cloudflare / site failure*' "a failed deploy is red when no workflow ran" main 1
ci_passes; look 1 '[]'; others 1 "$(on "$(posted SUCCESS)")"
expect 3 'NO RESULT: *no CI run*' "a deploy that passed doesn't stand in for CI" main 1
ci_passes; look 1 fail; others 1 "$(on "$(posted IN_PROGRESS)")"
expect 3 "NO RESULT: *couldn't read its CI*" "with CI unreadable, a deploy still going isn't waited for" main 100
[ "$(grep -c graphql "$FAKE/gh.log")" = 1 ] || fail "looked for other checks more than once"

deploy() { echo "{\"contexts\": [{\"context\": \"deploy/site\", \"state\": \"$1\", \"targetUrl\": null, \"createdAt\": \"2099-01-01T00:00:00Z\"}]}"; }
ci_passes; others 1 "$(statuses=$(deploy PENDING) on)"; others 2 "$(statuses=$(deploy SUCCESS) on)"
expect 0 'GREEN: *deploy/site passed*' "a commit status is waited for too"
noted "pushed passed *--link https://github.com/o/r/runs/1 --link https://github.com/o/r/commit/$sha"
ci_passes; others 1 "$(statuses=$(deploy ERROR) on)"
expect 1 'RED: *deploy/site error*' "a commit status that errored is red"
noted "pushed failed *--link https://github.com/o/r/runs/1 --link https://github.com/o/r/commit/$sha"
ci_passes; others 1 "$(on)" "$(statuses=$(deploy SUCCESS) on)"
expect 3 "NO RESULT: *deploy/site*never*" "a status an earlier push had is waited for" main 1

ci_passes; others 1 fail; others 2 "$(on "$(posted SUCCESS)")"
expect 0 'GREEN: *site passed*' "one failed read of the other checks is retried"
ci_passes; others 1 fail
expect 3 "NO RESULT: CI passed *couldn't read*" "other checks that can't be read aren't green"
[ "$(grep -c graphql "$FAKE/gh.log")" = 6 ] || fail "went on looking for checks it can't read"
ci_passes; others 1 hang
LEAST='tries ? 1 : 12' expect 3 "NO RESULT: CI passed *couldn't read*" "a hung read of the other checks stops near the deadline" main 1

finish
