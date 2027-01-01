#!/usr/bin/env bash
# Tests for install.sh: what it leaves alone, like npm's settings and a worktree, and folder backups. Run: bash install-backups.test.sh
# install.fixture.sh has the home it runs into, and install.test.sh the ordinary install.
# The fixture copies these into each case's repo, named here so a change to one runs this suite:
# install-turn.pl, machine-tools.sh, install-mods.sh, fresh-engine.mjs, serifs.js, look.js, install-test-home.sh.
. "$(dirname "$0")/.github/no-runaway.sh" watch "$@" || exit 1
. "$(dirname "$0")/install.fixture.sh"

# An ordinary install first, as the cases here find a machine that has had one.
install "$tmp/plain.gitconfig" >/dev/null
# From a worktree it changes nothing and names the main checkout. Links into one die when it's removed.
real="$repo"
cp -R "$repo" "$tmp/main"
tree_git() { GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL="$tmp/plain.gitconfig" git -C "$tmp/main" -c user.name=x -c user.email=x@example.test -c core.hooksPath=/dev/null "$@" 2>&1; }
out="$(tree_git add -A && tree_git commit -qm one && tree_git worktree add -q --detach "$tmp/tree")" || fail "the worktree is made" "$out"
before="$(ls -lR "$home")"
repo="$tmp/tree"
out="$(install "$tmp/plain.gitconfig")" && fail "an install from a worktree fails" "$out"
[ "$(ls -lR "$home")" = "$before" ] || fail "an install from a worktree changes nothing" "$out"
case "$out" in *"$(git -C "$tmp/main" rev-parse --show-toplevel)"*) ;; *) fail "it names the main checkout" "$out" ;; esac
repo="$real"

# npm's own settings file can hold a sign-in, so the wait is added to it, once, and only by an npm that knows it.
mkdir "$tmp/npm"
npm_says() { printf '#!/bin/sh\necho %s\n' "$1" > "$tmp/npm/npm" && chmod +x "$tmp/npm/npm"; }
printf '//registry.example.test/:_authToken=FAKE-not-a-token' > "$home/.npmrc"
npm_says undefined
out="$(PATH="$tmp/npm:$PATH" install "$tmp/plain.gitconfig")" || fail "an install with an old npm succeeds" "$out"
[ "$(cat "$home/.npmrc")" = '//registry.example.test/:_authToken=FAKE-not-a-token' ] || fail "an old npm's settings are left alone" "$(cat "$home/.npmrc")"
npm_says null
for _ in 1 2; do out="$(PATH="$tmp/npm:$PATH" install "$tmp/plain.gitconfig")" || fail "an install that sets npm's wait succeeds" "$out"; done
[ "$(cat "$home/.npmrc")" = "$(printf '//registry.example.test/:_authToken=FAKE-not-a-token\nmin-release-age=3')" ] ||
  fail "npm's wait is added once, on a line of its own, beside the sign-in" "$(cat "$home/.npmrc")"
# The one day an earlier install wrote becomes three, beside whatever else is there, and a wait of his own stays.
printf 'min-release-age=1\n//registry.example.test/:_authToken=FAKE-not-a-token\n' > "$home/.npmrc"
out="$(PATH="$tmp/npm:$PATH" install "$tmp/plain.gitconfig")" || fail "an install over the older wait succeeds" "$out"
[ "$(cat "$home/.npmrc")" = "$(printf 'min-release-age=3\n//registry.example.test/:_authToken=FAKE-not-a-token')" ] ||
  fail "the older one-day wait becomes three" "$(cat "$home/.npmrc")"
echo 'min-release-age=14' > "$home/.npmrc"
out="$(PATH="$tmp/npm:$PATH" install "$tmp/plain.gitconfig")" && [ "$(cat "$home/.npmrc")" = min-release-age=14 ] || fail "a longer wait stays" "$(cat "$home/.npmrc")"
rm "$home/.npmrc"
# One that can't be written, here since it's a folder, doesn't end the install.
mkdir "$home/.npmrc"
out="$(PATH="$tmp/npm:$PATH" install "$tmp/plain.gitconfig")" && finished "$out" || fail "a .npmrc that can't be written doesn't stop the install" "$out"
rmdir "$home/.npmrc"
npm_says 7
out="$(PATH="$tmp/npm:$PATH" install "$tmp/plain.gitconfig")" && [ ! -e "$home/.npmrc" ] || fail "a wait set somewhere else stays" "$out"

# pnpm saves its own wait, once. One set already stays, and a pnpm too old to wait is told.
[ "$(cat "$home/pnpm-wait")" = 4320 ] || fail "pnpm waits three days" "$(ls -la "$home")"
echo 10080 > "$home/pnpm-wait"
out="$(install "$tmp/plain.gitconfig")" && [ "$(cat "$home/pnpm-wait")" = 10080 ] || fail "a wait pnpm has already stays" "$out"
# One before 10.16 saves the line and then doesn't wait.
rm "$home/pnpm-wait" && echo 10.15.1 > "$home/pnpm-version"
out="$(install "$tmp/plain.gitconfig")" && finished "$out" || fail "a pnpm that can't wait doesn't stop the install" "$out"
case "$out" in *"NOTE  pnpm here"*) ;; *) fail "a pnpm that can't wait is told" "$out" ;; esac
rm "$home/pnpm-version"

# The same for a folder, which mv would put inside the older one.
mkdir -p "$repo/plugins/tc/skills/demo" "$home/.claude/skills"
printf 'from the repo\n' > "$repo/plugins/tc/skills/demo/notes.md"
for saved in first second; do
  rm -f "$home/.claude/skills/demo"
  mkdir "$home/.claude/skills/demo"
  printf '%s\n' "$saved" > "$home/.claude/skills/demo/notes.md"
  out="$(install "$tmp/plain.gitconfig")" || fail "an install over a real folder succeeds" "$out"
done
[ "$(cat "$home/.claude/skills/demo.bak/notes.md")" = second ] || fail "the newest folder backup is .bak" "$(ls -laR "$home/.claude/skills")"
[ "$(cat "$home/.claude/skills"/demo.*.bak/notes.md)" = first ] || fail "the older folder backup is kept beside it" "$(ls -laR "$home/.claude/skills")"

[ "$failed" = 0 ] && echo "all install backup tests passed"
exit "$failed"
