#!/usr/bin/env bash
# Photographs our screens in the real Herdr window on GitHub's Mac, and brings the pictures here: photos.sh mac <screen>...
# It sends the commit checked out here to a branch of its own, starts mac-window.yml on it, waits, and deletes the branch.
# GitHub has few Macs, so it can wait up to 13 minutes for one. Its test is mac-photos.test.sh.
set -u
here="$(cd "$(dirname "$0")" && pwd)"
cd "$here/.." || exit 1
die() { printf 'photos.sh mac: %s\n' "$1" >&2; exit 1; }
[ $# -gt 0 ] || die "name the screens: sidebar home docs changes files search, or all"
for screen in "$@"; do
  case "$screen" in sidebar | home | docs | changes | files | search | all) ;; *) die "no screen called $screen" ;; esac
done
poll="${MAC_POLL:-10}" # Seconds between looks. The test sets 0.
out="${XDG_STATE_HOME:-$HOME/.local/state}/herdr-photos/$(basename "$PWD")/mac"

[ -z "$(git status --porcelain)" ] || die "there are edits that aren't committed, and GitHub gets commits only"
# Only the public repo's Macs are free, so a fork sends nothing, as in github-tests.mjs.
case "$(git config remote.origin.pushurl || git config remote.origin.url)" in
  *github.com[:/]tommyxchow/dotfiles | *github.com[:/]tommyxchow/dotfiles.git) ;;
  *) die "this checkout is of a fork, whose Macs could cost money, so nothing was sent" ;;
esac
sha="$(git rev-parse HEAD)" run="" got=""
# The repo is public. The pre-push hook reads it too, but only where it's installed.
node bin/leak-check.mjs outgoing "$sha" || die "nothing was sent, see what the leak check found"
# A branch under this name that was left behind is cleared by github-tests.mjs an hour later.
branch="before-push/$(date +%s)-mac$$-$(git rev-parse --short=7 HEAD)"
leave() {
  local code=$?
  [ -z "$run" ] || gh run cancel "$run" >/dev/null 2>&1
  git push -q origin --delete "$branch" >/dev/null 2>&1
  [ -z "$got" ] || rm -rf "$got"
  exit "$code"
}
trap 'exit 130' INT TERM HUP
trap leave EXIT
git push -q --no-follow-tags origin "$sha:refs/heads/$branch" || die "GitHub didn't get the commit"
git update-ref -d "refs/remotes/origin/$branch" 2>/dev/null

got="$(mktemp -d)" || die "couldn't prepare a folder for the pictures"
# A lost dispatch reply can still mean a Mac is on its way. Only repeat a
# definite missing-ref rejection. Otherwise look up this one dispatch.
for tries in 1 2 3 4; do
  if run="$(gh api -X POST 'repos/{owner}/{repo}/actions/workflows/mac-window.yml/dispatches' -f ref="$branch" -f "inputs[screens]=$*" \
    -F return_run_details=true --jq .workflow_run_id 2>"$got/said")"; then
    run="${run%$'\r'}"
    [[ "$run" =~ ^[1-9][0-9]*$ ]] && break
  fi
  run="" said="$(cat "$got/said")"
  case "$said" in
    *"No ref found"*"HTTP 422"*) [ "$tries" -lt 4 ] || break; sleep "$poll"; continue ;;
    *"HTTP 4"*) break ;;
  esac
  for look in 1 2 3 4; do
    if runs=$(gh run list --workflow mac-window.yml --branch "$branch" --commit "$sha" --event workflow_dispatch --json databaseId 2>/dev/null); then
      run=$(printf '%s' "$runs" | jq -r 'if length == 1 then .[0].databaseId else empty end' 2>/dev/null | tr -d '\r')
      [[ "$run" =~ ^[1-9][0-9]*$ ]] && break
      run=""
    fi
    [ "$look" = 4 ] || sleep "$poll"
  done
  [ -n "$run" ] || die "A Mac may have started. Check gh run list --workflow mac-window.yml --branch $branch before trying again."
  break
done
rm -f "$got/said"
[ -n "$run" ] || die "GitHub didn't start it: $said"
url="$(gh run view "$run" --json url --jq .url)"
echo "Waiting for a Mac: $url"

started="" since=$SECONDS state=""
until [ "$state" = completed ]; do
  sleep "$poll"
  # No answer is asked again, until time is up.
  # How the job ended comes with it, since the run itself ends a few seconds later.
  now="$(gh run view "$run" --json jobs --jq '.jobs[] | select(.name == "window (macos)") | "\(.status) \(.conclusion)"' 2>/dev/null)" && state="${now%% *}" ended="${now#* }"
  if [ -z "$started" ] && { [ "$state" = in_progress ] || [ "$state" = completed ]; }; then
    started=1 since=$SECONDS
    echo "A Mac has it. The pictures take about five minutes."
  fi
  [ -n "$started" ] || [ $((SECONDS - since)) -lt "${MAC_WAIT:-780}" ] || die "GitHub had no Mac free for 13 minutes, so there are no pictures"
  [ $((SECONDS - since)) -lt 1500 ] || die "it isn't done after 25 minutes: $url"
done
id="$run" run=""
why() { gh run view "$id" --log-failed 2>&1 | cut -f3- | node bin/leak-check.mjs redact | tail -n 15; }
for tries in 1 2 3; do
  gh run download "$id" --name mac-window --dir "$got" >/dev/null && break
  [ "$tries" -lt 3 ] || { why; die "the run ended in $ended, and no pictures came: $url"; }
  sleep "$poll"
done
rm -rf "${out:?}"
mkdir -p "$out" && cp "$got"/* "$out/" || die "couldn't save the pictures in $out"
printf '%s\n' "$PWD" > "$(dirname "$out")/checkout" # Or the next photos.sh takes them for a worktree's that is gone.
echo "$(ls "$out"/*.png 2>/dev/null | wc -l | tr -d ' ') pictures from a Mac: $out"
[ "$ended" = success ] || { why; die "the run ended in $ended, so some can be missing: $url"; }
