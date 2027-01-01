#!/usr/bin/env bash
# Tests for linux.sh and linux-inside.sh, with a stand-in for WSL. Run: bash linux.test.sh
. "$(dirname "$0")/.github/no-runaway.sh" watch "$@" || exit 1
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d) || exit 1
trap 'cd /; rm -rf "${tmp:?}"' EXIT
failed=0
fail() { echo "FAIL  $1"; sed 's/^/        /' <<<"$out"; failed=1; }
export GIT_CONFIG_GLOBAL="$tmp/gitconfig" GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com
export HOME="$tmp/home" USERPROFILE="$tmp/home" STUB="$tmp" PATH="$tmp/bin:$PATH" USERNAME="Ann B"
git config --global core.autocrlf input
mkdir -p "$tmp/bin" "$HOME" "$tmp/repo" && cd "$tmp/repo" && git init -q -b main || exit 1
cp "$here/linux.sh" "$here/linux-inside.sh" "$here/install-turn.pl" .
echo 1.5.0 >.bun-version
printf '#!/bin/sh\necho "  OK    all"; echo "  WARN  start Claude Code once"; [ ! -e "$STUB/breaks" ] || { echo "it broke"; exit 1; }\n' >install.sh
chmod +x install.sh
git add . && git commit -qm base && git remote add origin https://me:FAKE-SECRET@example.com/me/dotfiles.git

# A WSL that keeps its Linuxes in $STUB/names, each with an id as in Windows' registry, and notes all it's asked to run. $STUB/whole has
# the ids of those with their first settings, and one of anybody else's has none.
cat >"$tmp/bin/wsl.exe" <<'STUB'
#!/bin/bash
id() { sed -n "s/^$1 //p" "$STUB/names" 2>/dev/null; }
case "$*" in
  --version) [ ! -e "$STUB/no-wsl" ] ;;
  --install*)
    echo "$*" >>"$STUB/asked"
    [ ! -e "$STUB/no-net" ] || { echo "no network"; exit 1; }
    [ -z "$(id "$4")" ] || { echo "that name is taken"; exit 1; }
    echo "$4 {$RANDOM-$RANDOM}" >>"$STUB/names"
    if [ -e "$STUB/slow" ]; then sleep 2; fi ;;
  --unregister*) echo "$*" >>"$STUB/asked"; grep -v "^$2 " "$STUB/names" >"$STUB/left"; mv "$STUB/left" "$STUB/names" ;;
  --terminate*) echo "$*" >>"$STUB/asked"; [ ! -e "$STUB/dies-then" ] || kill -9 "$PPID" ;;
  *"bash -s")
    read -r first; cat >/dev/null; part=${first#set -- }
    if [ "$part" = whose ]; then
      [ ! -e "$STUB/busy" ] || exit 1
      if grep -qF "$(id "$2")" "$STUB/whole" 2>/dev/null; then echo "user annb"; else echo nobody; fi
      exit
    fi
    echo "$4 $part" >>"$STUB/asked"
    [ ! -e "$STUB/fails-${part:0:5}" ] || exit 1
    [ "${part%% *}" != first ] || id "$2" >>"$STUB/whole" ;;
  *" sh -c "*) cat >"$STUB/bundle" ;;
esac
STUB
cat >"$tmp/bin/reg.exe" <<'STUB'
#!/bin/bash
[ ! -e "$STUB/busy" ] && [ -e "$STUB/names" ] || exit 1
while read -r name id; do
  printf '\r\nHKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Lxss\\%s\r\n    DistributionName    REG_SZ    %s\r\n' "$id" "$name"
done <"$STUB/names"
STUB
printf '#!/bin/bash\necho MINGW64_NT-10.0\n' >"$tmp/bin/uname"
printf '#!/bin/bash\nexit 0\n' >"$tmp/bin/curl"
chmod +x "$tmp"/bin/*
asked() { sed -E 's/-[0-9]+\.bundle/.bundle/' "$tmp/asked" 2>/dev/null; rm -f "$tmp/asked"; }

out=$(bash linux.sh dotfiles-tests 2>&1) && fail "the test Linux is reserved"
[ ! -s "$tmp/asked" ] || fail "the personal installer never restarts the test Linux"
out=$(bash linux.sh box 2>&1) || fail "it makes one"
out=$(asked); [ "$out" = "--install Ubuntu-26.04 --name box --no-launch
root first annb
--terminate box
root tools 1.5.0
annb dotfiles /tmp/dotfiles.bundle https://example.com/me/dotfiles.git" ] || fail "from Ubuntu's image, with a user, its programs and this repo, and no sign-in in its address"
out=$(git bundle verify "$tmp/bundle" 2>&1) || fail "the repo it sends is whole"
out=$(bash linux.sh box 2>&1) || fail "a second time works too"
out=$(asked); grep -q -- "--install\|--unregister\|first" <<<"$out" && fail "and makes and removes nothing"
grep -q "root tools" <<<"$out" || fail "but brings its programs up to date"
echo '{other}' >"$HOME/.local/state/linux/box/making"
out=$(bash linux.sh box 2>&1)
out=$(asked); if grep -Eq 'terminate|unregister' <<<"$out"; then fail "a stale marker does not stop a replacement"; fi

export bundle="$tmp/my-bundle"
touch "$bundle"
echo "theirs {1-1}" >>"$tmp/names"
out=$(bash linux.sh theirs 2>&1) && fail "one that somebody else made is refused"
[ -f "$bundle" ] || fail "a refusal leaves an inherited bundle alone"
out=$(asked); [ -z "$out" ] || fail "and nothing in it is touched"

touch "$tmp/fails-first"
out=$(bash linux.sh half 2>&1) && fail "a first step that fails says so"
rm "$tmp/fails-first"; asked >/dev/null
out=$(bash linux.sh half 2>&1) || fail "and the next run gets through"
out=$(asked); [ "$(head -n 2 <<<"$out")" = "--unregister half
--install Ubuntu-26.04 --name half --no-launch" ] || fail "by starting over"
out=$(bash linux.sh half 2>&1); out=$(asked); grep -q unregister <<<"$out" && fail "which it doesn't do to one that's whole"

# A Linux with somebody's work in it is never deleted, whatever a run left behind.
kept() { out="$(asked)"; if grep -q unregister <<<"$out"; then fail "$1"; fi; }
touch "$tmp/no-net"
out=$(bash linux.sh later 2>&1) && fail "with no network it fails"
grep -q "no network" <<<"$out" || fail "and says why"
rm "$tmp/no-net"; echo "later {2-2}" >>"$tmp/names"
out=$(bash linux.sh later 2>&1) && fail "one made under that name since isn't this one's"
kept "and isn't taken for half-made"
touch "$tmp/fails-first"; out=$(bash linux.sh again 2>&1); rm "$tmp/fails-first"
grep -v "^again " "$tmp/names" >"$tmp/left"; mv "$tmp/left" "$tmp/names"; echo "again {3-3}" >>"$tmp/names"; asked >/dev/null
out=$(bash linux.sh again 2>&1) && fail "one made by hand where a half-made one was isn't this one's either"
kept "and stays"
touch "$tmp/busy"
out=$(bash linux.sh box 2>&1) && fail "when WSL doesn't answer it fails"
rm "$tmp/busy"; asked >/dev/null
out=$(bash linux.sh box 2>&1) || fail "and the next run goes on"
kept "with the whole one still there"
touch "$tmp/dies-then"; out=$(bash linux.sh cut 2>&1) && fail "one that's killed right after the first settings fails"
rm "$tmp/dies-then"; asked >/dev/null
out=$(bash linux.sh cut 2>&1) || fail "and the next run finishes it"
kept "without starting over"

touch "$tmp/slow"
bash linux.sh twice >/dev/null 2>&1 & one=$!
out=$(bash linux.sh twice 2>&1) || fail "of two at once the second waits and gets through"
wait "$one" || fail "as does the first"
rm "$tmp/slow"; out=$(asked); [ "$(grep -c -- --install <<<"$out")" = 1 ] || fail "and only one Linux is made"
out=$(bash linux.sh '../x' 2>&1) && fail "a name that's a path is refused"
touch "$tmp/no-wsl"; out=$(bash linux.sh box 2>&1) && fail "with no WSL it fails"
grep -q "wsl --install --no-distribution" <<<"$out" || fail "and says what puts it there"
rm "$tmp/no-wsl" "$tmp/bin/uname"
printf '#!/bin/bash\necho Darwin\n' >"$tmp/bin/uname"; chmod +x "$tmp/bin/uname"; asked >/dev/null
out=$(bash linux.sh 2>&1) && [ ! -e "$tmp/asked" ] || fail "on a Mac there's nothing to do"

# The part in there that puts this repo in, with a home of its own.
in_there() { git -C "$tmp/repo" bundle create -q "$tmp/sent" HEAD && HOME="$tmp/there" USERPROFILE="$tmp/there" bash linux-inside.sh dotfiles "$tmp/sent" "$tmp/hub" 2>&1; }
its="$tmp/there/Developer/dotfiles"; mkdir -p "$tmp/there/Developer/.dotfiles-new/.git"
echo mine >"$tmp/there/Developer/.dotfiles-new/saved"
stage="$tmp/there/Developer/.dotfiles-new.123456"
# Only the Ubuntu script needs these options. Don't probe stat in this shell:
# Bash would remember the original path even after we install the stand-in.
if [[ $OSTYPE == darwin* ]]; then
  printf '#!/bin/bash\nexec /usr/bin/stat -f "%%i:%%B" "$3"\n' >"$tmp/bin/stat"
  cat >"$tmp/bin/mv" <<'STUB'
#!/bin/bash
if [ "$1" = -Tn ]; then
  [ ! -e "$3" ] && [ ! -L "$3" ] || exit 0
  shift
  exec /bin/mv -n "$@"
fi
exec /bin/mv "$@"
STUB
  chmod +x "$tmp/bin/stat" "$tmp/bin/mv"
fi
mkdir "$stage" "$stage.other" "$tmp/there/Developer/.dotfiles-new.abcdef"
identity=$(stat -c '%i:%W' "$stage" 2>/dev/null || stat -f '%i:%B' "$stage") || exit 1
printf '%s %s\n' "${stage##*/}" "$identity" >"$tmp/there/Developer/.dotfiles-stage"
printf '#!/bin/bash\nexit 0\n' >"$tmp/bin/flock"
chmod +x "$tmp/bin/flock"
git clone -q --bare . "$tmp/hub"
out=$(in_there) && [[ $out == *"keeping unverified "*"new.abcdef"* ]] && [ "${out##*$'\n'}" = "  WARN  start Claude Code once" ] && [ -x "$its/install.sh" ] || fail "the repo is there after a cut-off run and an unrecorded stage is reported"
[ -f "$tmp/there/Developer/.dotfiles-new/saved" ] || fail "an earlier staging folder survives"
[ ! -e "$stage" ] && [ -d "$stage.other" ] || fail "only a recorded interrupted stage is retired"
out=$(cat "$tmp/there/.profile"); in_there >/dev/null; [ "$out" = "$(cat "$tmp/there/.profile")" ] || fail "a second time adds nothing to the profile"
[ "$(git -C "$its" rev-parse origin/main)" = "$(git rev-parse HEAD)" ] || fail "and Git there knows what is pushed"
echo new >more && git add more && git commit -qm more
echo mine >"$its/.bun-version"
out=$(in_there) || fail "with edits in there it goes on"
[ "$(cat "$its/.bun-version")" = mine ] && [ ! -e "$its/more" ] || fail "and leaves them"
git -C "$its" checkout -q .bun-version
out=$(in_there) && [ -e "$its/more" ] || fail "without any, it's brought up to date"
echo folded >more && git commit -q --amend -am folded
out=$(in_there) && [ "$(cat "$its/more")" = folded ] || fail "also when what was sent before has been folded into another commit since"
newest=$(git rev-parse HEAD); git reset -q --hard HEAD~1; out=$(in_there) && [ -e "$its/more" ] || fail "an older copy of this repo leaves the newer one in there alone"
git reset -q --hard "$newest"
echo hidden >>.gitignore; git add .gitignore; git commit -qm hides; in_there >/dev/null
echo mine >"$its/hidden"; echo ours >hidden; git add -f hidden; git commit -qm tracks
out=$(in_there); [ "$(cat "$its/hidden")" = mine ] && grep -q "hidden is in there already" <<<"$out" || fail "a file in there that Git ignores isn't written over"
rm "$its/hidden"; in_there >/dev/null; [ "$(cat "$its/hidden")" = ours ] || fail "and once it's gone the rest comes"
git -C "$its" commit -q --allow-empty -m theirs; echo newer >more && git commit -qam newer
out=$(in_there) || fail "with a commit of its own in there it goes on"
grep -q "commits of their own" <<<"$out" && [ "$(cat "$its/more")" = folded ] || fail "and says it left that"
printf '#!/bin/bash\nexit 22\n' >"$tmp/bin/curl"
out=$(in_there) && fail "without Herdr's core it isn't ready"
printf '#!/bin/bash\nexit 0\n' >"$tmp/bin/curl"
touch "$tmp/breaks"; out=$(in_there) && fail "an installer that fails, fails it"
grep -q "it broke" <<<"$out" || fail "with what it said"

[ "$failed" = 0 ] && echo "linux.sh: all good"
exit "$failed"
