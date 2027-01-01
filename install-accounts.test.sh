#!/usr/bin/env bash
# Tests for install-accounts.sh. Run: bash install-accounts.test.sh
# Runs link_second_account in a throwaway home, never the real one.
. "$(dirname "$0")/.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0
fail() { echo "FAIL  $1"; [ -z "$2" ] || printf '%s\n' "$2" | sed 's/^/        /'; failed=1; }
case "$(uname -s)" in MINGW* | MSYS* | CYGWIN*) export MSYS=winsymlinks:nativestrict ;; esac

H="$tmp/home"
DOTFILES="$tmp/repo"
mkdir -p "$DOTFILES/.claude/references" "$H/.claude"
for name in settings.json CLAUDE.md statusline-command.sh; do echo repo > "$DOTFILES/.claude/$name"; done
# The installer's own link and what it calls, without the rest of it.
eval "$(sed -n '/^clean_bak() {/,/^}/p; /^keep_bak() {/,/^}/p; /^link() {/,/^}/p' "$here/install.sh")"
LINKED="|"
. "$here/install-accounts.sh"
run() { out="$(HOME="$H" link_second_account 2>&1)"; }

run
case "$out" in *SKIP*) ;; *) fail "with one account there's nothing to link" "$out" ;; esac
[ ! -e "$H/.claude2" ] || fail "and no folder is made for a second"

# Made before the first sign-in, as docs/accounts.md says, or signed in with nothing said yet.
H="$tmp/fresh"
A="$H/.claude" B="$H/.claude2"
mkdir -p "$A" "$B/plans"
echo second > "$B/plans/own.md"
run
for name in projects sessions plans file-history paste-cache; do
  [ -d "$A/$name" ] || fail "$name exists before the first session"
  [ "$name" = plans ] || [ "$B/$name" -ef "$A/$name" ] || fail "$name is shared before the first session"
done
[ ! -L "$B/plans" ] && [ "$(cat "$B/plans/own.md")" = second ] || fail "plans of its own stay"
[ -f "$A/history.jsonl" ] && [ ! -s "$A/history.jsonl" ] && [ "$B/history.jsonl" -ef "$A/history.jsonl" ] || fail "prompt history is shared before the first prompt"
echo first > "$A/history.jsonl"
run
[ "$(cat "$B/history.jsonl")" = first ] || fail "an existing prompt history stays intact"
H="$tmp/home"
A="$H/.claude" B="$H/.claude2"
mkdir -p "$A/projects/app/memory" "$A/plugins" "$A/skills/hq" "$A/sessions" "$A/plans" "$B/projects/app" "$B/plugins"
echo main > "$A/projects/app/one.jsonl"; printf 'typed\n' > "$A/history.jsonl"
echo theirs > "$B/plugins/installed.json"; echo FAKE-sign-in > "$B/.credentials.json"; echo own > "$B/settings.json"
run
for name in projects sessions plans history.jsonl skills plugins; do [ "$B/$name" -ef "$A/$name" ] || fail "$name is the main account's" "$out"; done
echo later > "$B/projects/app/later.jsonl"
[ "$(cat "$A/projects/app/later.jsonl")" = later ] || fail "what the second writes is the main one's too"
[ "$(cat "$B/plugins.bak/installed.json")" = theirs ] && [ ! -e "$A/plugins/installed.json" ] || fail "plugins come from the main one, and its own are kept" "$out"
[ "$(cat "$B/.credentials.json")" = FAKE-sign-in ] && [ ! -L "$B/.credentials.json" ] && [ ! -e "$A/.credentials.json" ] || fail "each keeps its own sign-in" "$out"
[ "$B/settings.json" -ef "$DOTFILES/.claude/settings.json" ] && [ "$(cat "$B/settings.json.bak")" = own ] || fail "the settings are the repo's" "$out"
[ ! -e "$B/agents" ] && [ ! -L "$B/agents" ] || fail "what the main one doesn't have gets no dead link" "$out"

# History of its own is never touched, whatever is in it.
rm "$B/projects" "$B/history.jsonl"
mkdir -p "$B/projects/app/empty"; echo second > "$B/projects/app/two words.jsonl"; echo second > "$B/history.jsonl"
main="$(ls -lAR "$A")"
run
[ "$(cat "$B/projects/app/two words.jsonl")$(cat "$B/history.jsonl")" = secondsecond ] && [ ! -L "$B/projects" ] && [ -d "$B/projects/app/empty" ] && [ "$(ls -lAR "$A")" = "$main" ] || fail "a second account's own history stays where it is" "$out"
[ "$(printf '%s\n' "$out" | grep -c "NOTE .*its own history")" = 2 ] || fail "and it says so for each" "$out"
rm -r "$B/projects" "$B/history.jsonl"; run

# A link that can't be made doesn't end the install.
rm "$B/plans"
out="$(HOME="$H"; ln() { return 1; }; set -e; link_second_account 2>&1; echo went on)"
case "$out" in *"WARN  $B/plans"*"went on") ;; *) fail "a link that fails is told, and the rest goes on" "$out" ;; esac
# One a session makes again at that moment keeps what's in it, with no link left inside.
out="$(HOME="$H"; ln() { mkdir "$3" && echo new > "$3/p.md" && command ln "$@"; }; set -e; link_second_account 2>&1; echo went on)"
case "$out" in *"WARN  $B/plans"*"went on") ;; *) fail "a folder that comes back is told" "$out" ;; esac
[ "$(ls "$B/plans")" = p.md ] || fail "and holds only its own" "$(ls -la "$B/plans")"
rm -r "$B/plans"
# Neither does an old backup that can't be moved, and nothing is lost to it.
rm "$B/plugins"; mkdir "$B/plugins"; echo newer > "$B/plugins/installed.json"
out="$(HOME="$H"; mv() { return 1; }; set -e; link_second_account 2>&1; echo went on)"
case "$out" in *"WARN  $B/plugins"*"went on") ;; *) fail "a backup that can't move is told, and the rest goes on" "$out" ;; esac
[ "$(cat "$B/plugins/installed.json")$(cat "$B/plugins.bak/installed.json")" = newertheirs ] || fail "and both stay" "$(ls -lR "$B")"
run

before="$(ls -lAR "$H")"
run
[ "$(ls -lAR "$H")" = "$before" ] || fail "a rerun changes nothing" "$out"
case "$out" in *LINK* | *BAK* | *WARN*) fail "and says so" "$out" ;; esac

[ "$failed" = 0 ] && echo "install-accounts: all cases pass"
exit "$failed"
