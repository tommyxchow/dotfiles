#!/usr/bin/env bash
# Tests for mac-photos.sh, with real Git and a stand-in for gh. Run: bash herdr-app/mac-photos.test.sh
. "$(dirname "$0")/../.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)" && tmp="$(cd "$tmp" && pwd)" || exit 1
trap 'cd /; rm -rf "${tmp:?}"' EXIT
failed=0
check() { if [ "$1" = "$2" ]; then printf 'ok    %s\n' "$3"; else printf 'FAIL  %s: got %s and not %s\n' "$3" "$1" "$2"; failed=1; fi; }
export HOME="$tmp/home" XDG_STATE_HOME="$tmp/state" GH="$tmp/gh" MAC_POLL=0 PATH="$tmp/bin:$PATH" GIT_CONFIG_GLOBAL="$tmp/gitconfig" LEAK_CHECK_DENYLIST="$tmp/denylist"
mkdir -p "$HOME" "$tmp/bin" "$GH" "$tmp/shop/herdr-app" "$tmp/shop/bin"
printf 'Quuxcorp\n' > "$tmp/denylist"
printf '[user]\n\tname = t\n\temail = t@example.com\n[core]\n\tautocrlf = false\n[init]\n\tdefaultBranch = main\n' > "$tmp/gitconfig"
# Each look at the run takes the next line of $GH/states, and the last one stays.
cat > "$tmp/bin/gh" <<'S'
#!/bin/bash
printf '%s\n' "$*" >> "$GH/log"
case "$*" in
  api*) git -C "$GH/../origin.git" for-each-ref --format='%(refname:short)' refs/heads/before-push > "$GH/branch"
        # Each start takes the next line of $GH/refuses, and says yes once there's none left.
        if [ -s "$GH/refuses" ]; then head -n 1 "$GH/refuses" >&2; sed 1d "$GH/refuses" > "$GH/left"; mv "$GH/left" "$GH/refuses"; exit 1; fi
        echo "a new gh is out" >&2; echo 77 ;;
  "run list "*)
    [[ "$*" = *"--workflow mac-window.yml"* && "$*" = *"--branch $(cat "$GH/branch")"* && "$*" = *"--commit $(git rev-parse HEAD)"* && "$*" = *"--event workflow_dispatch"* ]] || exit 1
    if [ -f "$GH/delayed" ]; then rm "$GH/delayed"; echo '[]'; else cat "$GH/runs"; fi ;;
  *"--json url"*) echo https://github.com/x/y/actions/runs/77 ;;
  *"--json jobs"*) now="$(head -n 1 "$GH/states")"
    jq -nr --arg state "$now" --arg ended "$(cat "$GH/ended")" '{jobs:[{name:"call it off when no Mac is free",status:"completed",conclusion:"success"},{name:"window (macos)",status:$state,conclusion:(if $state=="completed" then $ended else "" end)}]} | '"${!#}"
    [ "$(wc -l < "$GH/states")" -lt 2 ] || { sed 1d "$GH/states" > "$GH/left"; mv "$GH/left" "$GH/states"; } ;;
  *--log-failed*) printf 'window\tstep\tthe Docs photo failed\nwindow\tstep\tQuuxcorp adjacent\n' ;;
  "run download"*) [ ! -f "$GH/none" ] || exit 1; [ ! -f "$GH/blip" ] || { rm "$GH/blip"; exit 1; }; for f in docs-dark docs-light docs-screen; do echo png > "${!#}/$f.png"; done ;;
esac
S
chmod +x "$tmp/bin/gh"
git init -q --bare "$tmp/origin.git"
cp "$here/mac-photos.sh" "$tmp/shop/herdr-app/" && cp "$here/../bin/leak-check.mjs" "$tmp/shop/bin/"
cd "$tmp/shop" && git init -q && git add . && git commit -qm start && git remote add origin https://github.com/tommyxchow/dotfiles.git && git config --global "url.$tmp/origin.git.insteadOf" https://github.com/tommyxchow/dotfiles.git && git push -q origin main || exit 1
git commit -q --allow-empty -m change
mine="$tmp/state/herdr-photos/shop/mac"
set_up() { rm -rf "$GH" && mkdir "$GH" && printf '%s\n' "${1:-queued in_progress completed}" | tr ' ' '\n' > "$GH/states" && echo "${2:-success}" > "$GH/ended"; }
photos() { out="$(bash herdr-app/mac-photos.sh "$@" 2>&1)"; code=$?; }
branches() { git -C "$tmp/origin.git" for-each-ref --format='%(refname:short)' refs/heads; }

set_up; photos home docs
check "$code $(ls "$mine" | tr '\n' ' ')" "0 docs-dark.png docs-light.png docs-screen.png " "the pictures come here"
check "$(printf '%s' "$out" | tail -n 1)" "3 pictures from a Mac: $mine" "and it says how many and where"
check "$(grep -c 'inputs\[screens\]=home docs' "$GH/log") $(grep -c "ref=$(cat "$GH/branch")" "$GH/log")" "1 1" "the screens and the branch go to the workflow"
check "$(branches)" main "the branch is gone after"
check "$(grep -c 'run cancel' "$GH/log")" 0 "a run that ended isn't cancelled"
check "$(cat "$mine/../checkout")" "$PWD" "the checkout is written down, so the next photos.sh keeps them"

set_up "in_progress completed" failure; photos home
check "$(printf '%s' "$out" | grep -Ec 'Quuxcorp|adjacent')" 0 "private lines stay out of the failure"
check "$code $(printf '%s' "$out" | grep -c 'the Docs photo failed')" "1 1" "a run that failed fails, says why and still brings what there is"
set_up "completed" failure; touch "$GH/none"; photos home
check "$code $(ls "$mine" | wc -l | tr -d ' ') $(printf '%s' "$out" | grep -c 'the Docs photo failed')" "1 3 1" "with no pictures the last ones stay, and it says why"
set_up; touch "$GH/blip"; photos home
check "$code" 0 "pictures that don't come the first time are asked for again"

set_up queued; MAC_WAIT=0 photos home
check "$code $(printf '%s' "$out" | grep -c 'no Mac free') $(grep -c 'run cancel 77' "$GH/log") $(branches)" "1 1 1 main" "with no Mac free it calls the run off"
starts() { grep -c '^api' "$GH/log"; }
set_up; echo "HTTP 404" > "$GH/refuses"; photos home
check "$code $(printf '%s' "$out" | grep -c 'HTTP 404') $(starts) $(branches)" "1 1 1 main" "a refusal is told in GitHub's words"
set_up; printf 'No ref found (HTTP 422)\n' > "$GH/refuses"; photos home
check "$code $(starts)" "0 2" "only a missing branch is asked for again"
set_up; echo "Invalid inputs (HTTP 422)" > "$GH/refuses"; photos home
check "$code $(starts)" "1 1" "a validation error isn't retried"
set_up; echo "HTTP 502" > "$GH/refuses"; echo '[{"databaseId":77}]' > "$GH/runs"; touch "$GH/delayed"; photos home
check "$code $(starts) $(grep -c '^run download 77 ' "$GH/log")" "0 1 1" "a lost reply finds the one matching job, even when it appears late"
set_up; echo "connection reset" > "$GH/refuses"; photos home
check "$code $(starts)" "1 1" "with no word back it isn't, since a Mac may have started"
check "$(printf '%s' "$out" | grep -Fc "gh run list --workflow mac-window.yml --branch $(cat "$GH/branch")")" 1 "an uncertain start gives the lookup for this request"

set_up; photos kitchen
check "$code $(cat "$GH/log" 2>/dev/null)" "1 " "a screen there isn't is never sent"
echo edit > new; photos home
check "$code $(cat "$GH/log" 2>/dev/null)" "1 " "nor are edits that aren't committed"
git add new && git commit -qm "notes from Quuxcorp"
git update-ref refs/remotes/origin/old-work HEAD
photos home
check "$code $(cat "$GH/log" 2>/dev/null) $(branches)" "1  main" "nor a commit the leak check stops"
git reset -q --hard HEAD~1
git remote set-url origin https://github.com/someone/dotfiles.git; set_up; photos home
check "$code $(cat "$GH/log" 2>/dev/null)" "1 " "nor anything from a fork, which could pay for its Macs"
exit "$failed"
