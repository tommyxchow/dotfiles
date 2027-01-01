#!/usr/bin/env bash
# Tests for the pre-push leak hook. Run: bash git/hooks/pre-push.test.sh
# Each case pushes from a throwaway clone to a bare remote, and checks that the
# push lands or is stopped. The work names in it are made up.
. "$(dirname "$0")/../../.github/no-runaway.sh" watch "$@" || exit 1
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
  mkdir -p bin .git/hooks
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
git remote add work "$tmp/work.git"
git init -q --bare "$tmp/work.git"
git push -q work topic || exit 1
# origin used to fetch from that fork too. Its old tracking ref is still here.
git update-ref refs/remotes/origin/old-work HEAD
if git push -q origin topic 2>/dev/null; then echo "FAIL  a new branch with a leak: push landed, expected stopped"; failed=1; fi

fresh git.qfcorp.net/tommyxchow/dotfiles.git
echo "clone https://github.quillfeather-corp.com/x" >> README.md; git commit -q -am "fix: follow QFP-4821"
expect landed "a push to a work fork with the same repo name on its own host is left alone"

# These addresses can't be pushed to here, so each case runs the hook itself
# with one as its URL and the leaky commit on stdin.
fresh github.com/tommyxchow/dotfiles.git
echo ok >> README.md; git commit -q -am "fix: follow QFP-4821"
leaky="refs/heads/main $(git rev-parse HEAD) refs/heads/main $(git rev-parse origin/main)"
# hook_on <stopped|landed> <url>
hook_on() {
  local got=landed
  bash .git/hooks/pre-push origin "$2" <<<"$leaky" 2>/dev/null || got=stopped
  [ "$got" = "$1" ] || { echo "FAIL  a push to $2: $got, expected $1"; failed=1; }
}
for url in git@github.com-personal:tommyxchow/dotfiles.git git@github-personal:tommyxchow/dotfiles.git ssh://git@github-personal/tommyxchow/dotfiles.git \
  ssh://git@ssh.github.com:443/tommyxchow/dotfiles.git ssh://git@github.com:22/TommyXChow/dotfiles \
  https://github.com:443/tommyxchow/dotfiles.git git@github.com:/tommyxchow/dotfiles.git; do
  hook_on stopped "$url"
done
for url in ssh://git@git.qfcorp.net:22/tommyxchow/dotfiles.git git@git.qfcorp.net:tommyxchow/dotfiles.git \
  git@github.quillfeather-corp.com:tommyxchow/dotfiles.git git@github.company.test:tommyxchow/dotfiles.git \
  ssh://git@github.com:22/someone/dotfiles.git ../tommyxchow/dotfiles.git; do
  hook_on landed "$url"
done

# What goes along with commits: the name of a branch, and what a tag says.
fresh github.com/tommyxchow/dotfiles.git
for ref in HEAD:refs/heads/QFP-4821-quillfeather-sso HEAD:refs/heads/topic; do
  if git push -q origin "$ref" 2>/dev/null; then got=landed; else got=stopped; fi
  case "$ref" in *QFP*) want=stopped ;; *) want=landed ;; esac
  [ "$got" = "$want" ] || { echo "FAIL  a branch named ${ref##*/}: $got, expected $want"; failed=1; }
done
git tag -a v1 -m "for QFP-4821"
if git push -q origin v1 2>/dev/null; then echo "FAIL  a tag whose message has a ticket landed"; failed=1; fi
git tag -a v1-again -m "clean outside" v1 2>/dev/null; git update-ref -d refs/tags/v1
if git push -q origin v1-again 2>/dev/null; then echo "FAIL  a tag of a tag whose message has a ticket landed"; failed=1; fi
git tag -d v1-again >/dev/null; git tag -a v2 -m "the second one"
git push -q origin v2 2>/dev/null || { echo "FAIL  a clean tag is stopped"; failed=1; }

fresh github.com/tommyxchow/dotfiles.git
echo 'if (process.argv[2] === "outgoing") process.exit(2)' >bin/leak-check.mjs
git add bin/leak-check.mjs && git commit -qm "old checkout"
git worktree add -q -b older "$tmp/older" HEAD || exit 1
git -C "$tmp/older" -c core.hooksPath="$here" push -q origin older 2>/dev/null ||
  { echo "FAIL  the installed hook uses the old worktree checker"; failed=1; }
zero=0000000000000000000000000000000000000000
out=$(bash "$hook" origin "$tmp/missing/github.com/tommyxchow/dotfiles.git" <<<"HEAD $(git rev-parse HEAD) refs/heads/older $zero" 2>&1)
[ $? != 0 ] && grep -q 'network or sign-in' <<<"$out" && ! grep -q reword <<<"$out" ||
  { echo "FAIL  an unavailable destination asks for a rewrite"; failed=1; }
for kind in branch tag; do
  ref=heads; [ "$kind" != tag ] || ref=tags
  out=$(bash "$hook" origin "$(git remote get-url origin)" <<<"HEAD $(git rev-parse HEAD) refs/$ref/QFP-4821 $zero" 2>&1)
  [ $? != 0 ] && grep -q "$kind name" <<<"$out" && grep -q reword <<<"$out" ||
    { echo "FAIL  a refused $kind name needs an explanation"; failed=1; }
done

fresh github.com/tommyxchow/dotfiles.git
echo more >>README.md; git commit -qam more
for mode in empty partial crash; do
  case "$mode" in
    empty) : >bin/leak-check.mjs ;;
    partial) echo 'if (!process.argv[2]) console.log("leak-check: clean (stdin)")' >bin/leak-check.mjs ;;
    crash) echo 'throw Error("checker broke")' >bin/leak-check.mjs ;;
  esac
  out=$(git push -q origin HEAD:main 2>&1)
  [ $? != 0 ] && grep -Eq 'crashed|no verdict' <<<"$out" && ! grep -q reword <<<"$out" ||
    { echo "FAIL  $mode checker gave no verdict"; failed=1; }
done

fresh github.com/tommyxchow/dotfiles.git
rm bin/leak-check.mjs; git commit -q -am "chore: drop the checker"
expect stopped "with the checker gone, the push fails closed"

# On 2027-01-01 a session pushed "$sha":main with nothing in $sha, which asks for main to be deleted.
for remote in github.com/tommyxchow/dotfiles.git git.qfcorp.net/tommyxchow/dotfiles.git; do
  fresh "$remote"
  git push -q origin HEAD:refs/heads/trunk HEAD:refs/heads/task HEAD:refs/heads/before-push/1-a HEAD:refs/heads/other/main 2>/dev/null || exit 1
  git -C "$tmp/remotes/$remote" symbolic-ref HEAD refs/heads/elsewhere # Git itself refuses only the one this names.
  git symbolic-ref refs/remotes/origin/HEAD refs/remotes/origin/trunk
  sha=
  for branch in main trunk; do
    out=$(git push origin "$sha":$branch 2>&1) && { echo "FAIL  an empty hash deleted $branch on $remote"; failed=1; }
    case "$out" in *"the hash before :$branch was empty"*) ;; *) echo "FAIL  it says why $branch stays, got: $out"; failed=1 ;; esac
  done
  out=$(git push origin :task HEAD:refs/heads/more :main 2>&1) && { echo "FAIL  main went along with others on $remote"; failed=1; }
  git ls-remote --exit-code origin refs/heads/main refs/heads/task >/dev/null || { echo "FAIL  main is gone on $remote"; failed=1; }
  for branch in task before-push/1-a other/main; do
    git push -q origin ":$branch" 2>/dev/null || { echo "FAIL  an ordinary delete of $branch on $remote is stopped"; failed=1; }
  done
done

[ "$failed" = 0 ] && echo "pre-push tests passed"
exit "$failed"
