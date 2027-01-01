#!/usr/bin/env bash
# Tests for the pre-commit budget hook. Run: bash git/hooks/pre-commit.test.sh
# Each case builds a throwaway repo with a small budget, stages a change, and
# checks two things: the hook exits 0 every time (the budget is a guide, not a
# gate), and its NOTE line prints only when the staged file is over budget and
# grew.
. "$(dirname "$0")/../../.github/no-runaway.sh" watch "$@" || exit 1
hook="$(cd "$(dirname "$0")" && pwd)/pre-commit"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0

# fresh_repo <budget> <bytes in CLAUDE.md>: a repo with one commit holding both files
fresh_repo() {
  rm -rf "$tmp/repo"
  mkdir -p "$tmp/repo/.claude"
  cd "$tmp/repo" || exit 1
  git init -q
  git config user.email test@example.com
  git config user.name test
  printf 'GLOBAL_FILE_BUDGET=%s\n' "$1" > install.sh
  head -c "$2" /dev/zero | tr '\0' 'a' > .claude/CLAUDE.md
  echo readme > README.md
  git add install.sh .claude/CLAUDE.md README.md
  git commit -q -m base
}

# set_size <bytes>: rewrite CLAUDE.md at that size and stage it
set_size() {
  head -c "$1" /dev/zero | tr '\0' 'a' > .claude/CLAUDE.md
  git add .claude/CLAUDE.md
}

# expect <exit code> <what the case shows>: the hook's exit code
expect() {
  local got
  bash "$hook" 2>/dev/null
  got=$?
  if [ "$got" != "$1" ]; then
    echo "FAIL  $2: exited $got, expected $1"
    failed=1
  fi
}

# note_is <yes|no> <what the case shows>: whether the hook printed its NOTE
note_is() {
  local err got=no
  err="$(bash "$hook" 2>&1 >/dev/null)"
  case "$err" in *NOTE*) got=yes ;; esac
  if [ "$got" != "$1" ]; then
    echo "FAIL  $2: note $got, expected $1"
    failed=1
  fi
}

fresh_repo 100 90; set_size 101
expect 0 "growing the file past its budget passes"
note_is yes "growing the file past its budget is noted"

fresh_repo 100 90; set_size 100
expect 0 "landing exactly on the budget passes"
note_is no "landing exactly on the budget is quiet"

fresh_repo 100 90; set_size 120
printf 'GLOBAL_FILE_BUDGET=150\n' > install.sh; git add install.sh
expect 0 "raising the budget in the same commit passes"
note_is no "raising the budget in the same commit is quiet"

fresh_repo 100 90; set_size 120; git commit -q --no-verify -m over; set_size 110
expect 0 "shrinking a file still over the budget passes"
note_is no "shrinking a file still over the budget is quiet"

fresh_repo 100 90; set_size 120; git commit -q --no-verify -m over; set_size 130
expect 0 "growing a file already over the budget passes"
note_is yes "growing a file already over the budget is noted"

fresh_repo 100 90; set_size 120; git commit -q --no-verify -m over
echo more >> README.md; git add README.md
expect 0 "a commit that leaves CLAUDE.md alone passes"
note_is no "a commit that leaves CLAUDE.md alone is quiet"

fresh_repo 100 90; set_size 120; git reset -q -- .claude/CLAUDE.md
expect 0 "an unstaged edit doesn't count"
note_is no "an unstaged edit doesn't count"

fresh_repo 100 90; set_size 120
head -c 95 /dev/zero | tr '\0' 'a' > .claude/CLAUDE.md
expect 0 "the working file's size doesn't change the outcome"
note_is yes "the staged size counts, not the working file's"

fresh_repo 100 90; set_size 120
printf 'GLOBAL_FILE_BUDGET=150\n' > install.sh
expect 0 "an unstaged budget raise passes"
note_is yes "only a staged budget raise silences the note"

# The hook reads the budget from install.sh's own line; if that line's shape
# changed, the hook would quietly pass everything.
fresh_repo 100 90
cp "$(dirname "$hook")/../../install.sh" install.sh; git add install.sh; git commit -q -m real
budget="$(sed -n 's/^GLOBAL_FILE_BUDGET=\([0-9][0-9]*\).*/\1/p' install.sh)"
set_size "$((budget + 1))"
expect 0 "the real installer's budget line is found"
note_is yes "the real installer's budget line is found"

# hook-target.sh: where the installer links the hook.
target="$(dirname "$hook")/hook-target.sh"
export MSYS=winsymlinks:nativestrict # a real symlink on Git Bash, as install.sh makes

# expect_target <in|out> <what the case shows>
expect_target() {
  local got
  if bash "$target" "$tmp/repo" >/dev/null 2>&1; then got=in; else got=out; fi
  if [ "$got" != "$1" ]; then
    echo "FAIL  $2: hooks folder read as $got, expected $1"
    failed=1
  fi
}

fresh_repo 100 90
expect_target in "a repo with no core.hooksPath links into its own .git"

fresh_repo 100 90
hooks_dir="$(git rev-parse --path-format=absolute --git-common-dir)/hooks"
git config core.hooksPath "$(cygpath -w "$hooks_dir" 2>/dev/null || printf '%s' "$hooks_dir")"
expect_target in "a core.hooksPath naming its own .git/hooks, Windows-style here, still links"

fresh_repo 100 90
mkdir -p "$tmp/src" .git/hooks; echo '#!/bin/sh' > "$tmp/src/pre-commit"
if ln -s "$tmp/src/pre-commit" .git/hooks/pre-commit 2>/dev/null; then
  expect_target in "an already linked hook doesn't move the target to the link's source"
else
  echo "SKIP  symlink case: this shell can't make a symlink"
fi

fresh_repo 100 90
git config core.hooksPath "$tmp/machine-hooks"
expect_target out "a hooks folder outside the repo isn't taken over"

if [ "$failed" = 0 ]; then echo "PASS  pre-commit budget hook"; fi
exit "$failed"
