#!/usr/bin/env bash
# Tests for push-watch: a repo with no workflow, and telling when a push was made.
# push-watch.fixture.sh has the rest of its parts and what they share.
. "$(dirname "$0")/push-watch.fixture.sh" || exit 1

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
while IFS= read -r -d : dir; do
  if [ ! -x "$dir/gh" ] && [ ! -x "$dir/gh.exe" ]; then
    no_gh=$no_gh:$dir
  elif [ -x "$dir/git" ] && [ ! -e "$tmp/no-gh-there" ]; then
    # With git beside it, as on GitHub's Linux, everything there but gh.
    mkdir "$tmp/no-gh-there"; ln -s "$dir"/* "$tmp/no-gh-there/"; rm "$tmp/no-gh-there/gh"
    no_gh=$no_gh:$tmp/no-gh-there
  fi
done <<<"$PATH:"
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
ci_passes no-ci; git push -q origin main 2>/dev/null; others 1 "$(at=topic on "$(old)")"
expect 3 "NO RESULT: *Cloudflare / site*another branch*" "another branch's old deploy isn't this one's when the push can't be dated"
noted ''
pushed_at 2026-01-01T00:00:00Z "$(git rev-parse HEAD~)"; others 2 "$(at=topic on "$(ended=2026-01-01T00:01:00Z posted SUCCESS)")"
echo 0 >"$FAKE/others-n"
expect 0 "NO CI: *" "nor when it was before the push"
expect 0 'GREEN: *Cloudflare / site passed*' "one that ended after the push is"
others 1 "$(on "$(old)")"; rm "$FAKE/others/2.json"; echo '[]' >"$FAKE/activity.json"
expect 0 'GREEN: *Cloudflare / site passed*' "an old one is when the commit was only ever on this branch"

# A push of so many commits that the one before it is out of reach from the tip.
many() { for _ in $(seq "$1"); do printf '%s,' "$nothing"; done; }
earlier="$(many 50)$(on "$(posted SUCCESS)")"
ci_passes; echo 51 >"$FAKE/ahead"; others 1 "$(on)" "$earlier"
expect 3 "NO RESULT: CI passed *Cloudflare / site*never*" "a deploy is waited for after a push of more than 50 commits" main 1
pushed_at 2026-01-01T00:00:00Z "$(git rev-parse HEAD~)"
expect 3 "NO RESULT: CI passed *Cloudflare / site*never*" "and when that push is only watched" main 1
echo '[]' >"$FAKE/activity.json"
expect 3 "NO RESULT: CI passed *no earlier push of main*" "and with no record of it the verdict says so" main 1
pushed_at 2026-01-01T00:00:00Z "${none//0/1}"; echo gone >"$FAKE/ahead"
expect 3 "NO RESULT: CI passed *no earlier push of main*" "or when GitHub no longer has where the branch was" main 1
echo 51 >"$FAKE/ahead"
pushed_at 2026-01-01T00:00:00Z "$none"
expect 0 'GREEN: *' "a branch's first push has none to look for" main 1

finish
