#!/usr/bin/env bash
# Tests for the pre-push leak hook. Run: bash git/hooks/pre-push.test.sh
# Each case pushes from a throwaway clone to a bare remote, and checks that the
# push lands or is stopped. The work names in it are made up.
here="$(cd "$(dirname "$0")" && pwd)"
hook="$here/pre-push"
checker="$here/../../bin/leak-check.mjs"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0
export LEAK_CHECK_DENYLIST="$tmp/no-denylist.txt"

# fresh <remote folder name>: a bare remote under that name and a clone of it
# with this hook and the checker in place
fresh() {
  rm -rf "$tmp/remotes" "$tmp/clone"
  mkdir -p "$tmp/remotes/github.com/tommyxchow" "$tmp/remotes/git.qfcorp.net/tommyxchow"
  git init -q --bare "$tmp/remotes/$1"
  git clone -q "$tmp/remotes/$1" "$tmp/clone" 2>/dev/null
  cd "$tmp/clone" || exit 1
  git config user.email test@example.com
  git config user.name test
  mkdir -p bin
  cp "$checker" bin/leak-check.mjs
  cp "$hook" .git/hooks/pre-push
  echo base > README.md
  git add . && git commit -q -m "chore: base" && git push -q origin HEAD:main 2>/dev/null
}

# expect <landed|stopped> <what the case shows>
expect() {
  local got
  if git push -q origin HEAD:main 2>/dev/null; then got=landed; else got=stopped; fi
  if [ "$got" != "$1" ]; then
    echo "FAIL  $2: push $got, expected $1"
    failed=1
  fi
}

fresh github.com/tommyxchow/dotfiles.git
echo "see https://github.com/tommyxchow/dotfiles" >> README.md; git commit -q -am "docs: link the repo"
expect landed "a clean commit reaches the public repo"

fresh github.com/tommyxchow/dotfiles.git
echo "clone https://github.quillfeather-corp.com/x" >> README.md; git commit -q -am "docs: add mirror"
expect stopped "an enterprise Git host in an added line is stopped"

fresh github.com/tommyxchow/dotfiles.git
echo ok >> README.md; git commit -q -am "fix: follow QFP-4821"
expect stopped "a ticket id in a message is stopped"

fresh github.com/tommyxchow/dotfiles.git
echo "clone https://github.quillfeather-corp.com/x" >> README.md; git commit -q -am "docs: add mirror"
echo ok >> README.md; git commit -q -am "docs: more"
expect stopped "a leak in an earlier commit of the push is still stopped"

fresh github.com/tommyxchow/dotfiles.git
echo ok >> README.md; git -c user.email=sam@quillfeather-corp.com commit -q -am "docs: more"
expect stopped "a clean commit made under a work email is stopped"

fresh github.com/tommyxchow/dotfiles.git
git switch -q -c topic; echo ok >> README.md; git commit -q -am "fix: follow QFP-4821"
if git push -q origin topic 2>/dev/null; then echo "FAIL  a new branch with a leak: push landed, expected stopped"; failed=1; fi

fresh git.qfcorp.net/tommyxchow/dotfiles.git
echo "clone https://github.quillfeather-corp.com/x" >> README.md; git commit -q -am "fix: follow QFP-4821"
expect landed "a push to a work fork with the same repo name on its own host is left alone"

# An SSH host alias can't be pushed to here, so this case runs the hook itself
# with the alias as its URL and the leaky commit on stdin.
fresh github.com/tommyxchow/dotfiles.git
echo ok >> README.md; git commit -q -am "fix: follow QFP-4821"
if printf 'refs/heads/main %s refs/heads/main %s\n' "$(git rev-parse HEAD)" "$(git rev-parse origin/main)" |
  bash .git/hooks/pre-push origin git@github-personal:tommyxchow/dotfiles.git 2>/dev/null; then
  echo "FAIL  a push through an SSH host alias wasn't checked"; failed=1
fi

fresh github.com/tommyxchow/dotfiles.git
rm bin/leak-check.mjs; git commit -q -am "chore: drop the checker"
expect stopped "with the checker gone, the push fails closed"

[ "$failed" = 0 ] && echo "pre-push tests passed"
exit "$failed"
