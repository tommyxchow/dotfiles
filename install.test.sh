#!/usr/bin/env bash
# Tests for install.sh itself. Run: bash install.test.sh
# Runs the real installer from a small copy of this repo into a throwaway home,
# with no fonts or mods to install, so no case touches this machine's setup.
# The fixture copies these into each case's repo, named here so a change to one runs this suite:
# install-turn.pl, machine-tools.sh, install-mods.sh, fresh-engine.mjs, serifs.js, look.js, install-test-home.sh.
. "$(dirname "$0")/.github/no-runaway.sh" watch "$@" || exit 1
. "$(dirname "$0")/install.fixture.sh"

# A change to a linked command needs this part on Windows even when the full suite runs on Linux.
check_commands() {
  command -v cygpath > /dev/null || return 0
  cp -R "$here/bin" "$repo/"
  out="$(install "$tmp/plain.gitconfig")" || fail "an install with the commands succeeds" "$out"
  bin="$home/.local/bin"
  for command in "$bin"/*; do
    case "${command##*/}" in *.*) continue ;; esac
    [ -e "$command.ps1" ] || [ -e "$command.cmd" ] || fail "PowerShell can run ${command##*/}" "$(ls "$bin")"
  done
  # powershell <script line>: what it prints, then its exit code.
  powershell() { pwsh -NoProfile -NonInteractive -Command "$1; exit \$LASTEXITCODE" 2>&1 < /dev/null | tr -d '\r'; echo "exit ${PIPESTATUS[0]}"; }
  dir="$(cygpath -w "$bin")"
  got="$(powershell "& '$dir\\wait-for.ps1' 'http://127.0.0.1:1/?a=1&b=2' 1")"
  [ "$got" = "$(printf 'not up after 1s\nexit 1')" ] || fail "wait-for takes a URL with an & in PowerShell and passes on its exit code" "$got"
  got="$(powershell "'nothing private here' | & '$dir\\leak-check.ps1'")"
  case "$got" in "leak-check: clean"*"exit 0") ;; *) fail "leak-check reads what PowerShell pipes to it" "$got" ;; esac
  # A made-up host, in two parts so the leak check doesn't stop a push of this file over it.
  host="github.quillfeather-corp"
  got="$(powershell "'clone https://$host.com/x' | & '$dir\\leak-check.ps1'")"
  # It says what kind of thing it found and where, never the name itself.
  case "$got" in *quillfeather*) fail "leak-check keeps the name it found out of what it prints" "$got" ;; *"stdin:1  git host"*"exit 1") ;; *) fail "leak-check flags what PowerShell pipes to it" "$got" ;; esac
}

# The second account's command is only on a computer that has one. What's there and isn't this repo's stays.
check_second_account() {
  local home="$tmp/accounts" second="$tmp/accounts/.local/bin/claude2"
  cp "$here/bin/claude2" "$here/bin/claude2.ps1" "$repo/bin/"
  mkdir -p "$home/AppData/Roaming" "$home/AppData/Local" "$home/.claude2"
  out="$(install "$tmp/plain.gitconfig")" || fail "an install with a second account succeeds" "$out"
  [ "$second" -ef "$repo/bin/claude2" ] || fail "claude2 is linked where the second account is" "$out"
  ! command -v cygpath > /dev/null || [ "$second.ps1" -ef "$repo/bin/claude2.ps1" ] || fail "claude2 is linked for PowerShell too" "$out"
  rm -r "$home/.claude2"
  out="$(install "$tmp/plain.gitconfig")" || fail "an install with one account succeeds" "$out"
  [ ! -L "$second" ] && [ ! -L "$second.ps1" ] || fail "without the second account, its command goes" "$out"
  echo mine > "$second"
  out="$(install "$tmp/plain.gitconfig")" && [ "$(cat "$second")" = mine ] || fail "a claude2 that isn't this repo's stays" "$out"
}
if [ "$1" = --commands ]; then
  check_second_account
  check_commands
  exit "$failed"
fi

# PATH without the folders that hold a herdr-app.
no_herdr="$(printf '%s\n' "$PATH" | tr ':' '\n' | while IFS= read -r folder; do [ -e "$folder/herdr-app" ] || [ -e "$folder/herdr-app.exe" ] || [ -e "$folder/herdr-app.cmd" ] || printf '%s:' "$folder"; done)"

# Claude Code lets an empty setting switch off a provider inherited from the shell.
eval "$(sed -n '/^check_model_pins() {/,/^}/p' "$here/install.sh")"
pins() (
  unset CLAUDE_CODE_USE_VERTEX CLAUDE_CODE_USE_BEDROCK ANTHROPIC_DEFAULT_HAIKU_MODEL ANTHROPIC_DEFAULT_SONNET_MODEL
  DOTFILES="$tmp/pins"
  mkdir -p "$DOTFILES/.claude"
  printf '{"env":{%s}}\n' "$1" > "$DOTFILES/.claude/settings.json"
  shift
  [ "$#" = 0 ] || export "$@"
  check_model_pins
)
out="$(pins '"CLAUDE_CODE_USE_VERTEX":""')"
[ -z "$out" ] || fail "a disabled provider needs no pin" "$out"
out="$(pins '"CLAUDE_CODE_USE_BEDROCK":"1"' CLAUDE_CODE_USE_BEDROCK=)"
[ -z "$out" ] || fail "the running session can switch off a configured provider" "$out"
out="$(pins '"CLAUDE_CODE_USE_VERTEX":""' CLAUDE_CODE_USE_BEDROCK=1)"
case "$out" in *"WARN  CLAUDE_CODE_USE_BEDROCK"*) ;; *) fail "only the active provider needs a pin" "$out" ;; esac
out="$(pins '"CLAUDE_CODE_USE_VERTEX":"1"' ANTHROPIC_DEFAULT_HAIKU_MODEL=chosen)"
case "$out" in *"OK "*"CLAUDE_CODE_USE_VERTEX"*) ;; *) fail "a provider in settings sees a pin from the shell" "$out" ;; esac
out="$(pins '"CLAUDE_CODE_USE_BEDROCK":
  "1", "ANTHROPIC_DEFAULT_HAIKU_MODEL":"chosen"')"
case "$out" in *"OK "*"CLAUDE_CODE_USE_BEDROCK"*) ;; *) fail "a line break in settings keeps the provider active" "$out" ;; esac

# A reference named at the end of a sentence is found, and one that's missing still warns.
eval "$(sed -n '/^check_reference_paths() {/,/^}/p' "$here/install.sh")"
named() (
  DOTFILES="$tmp/named"
  mkdir -p "$DOTFILES/.claude/references" "$DOTFILES/plugins/tc/skills"
  : > "$DOTFILES/.claude/references/there.md"
  printf '%s\n' "$1" > "$DOTFILES/.claude/CLAUDE.md"
  check_reference_paths
)
out="$(named 'Before a test, read ~/.claude/references/there.md. Then write it.')"
case "$out" in *WARN*) fail "a reference at the end of a sentence is found" "$out" ;; esac
out="$(named 'Before a test, read ~/.claude/references/gone.md.')"
case "$out" in *"WARN  ~/.claude/references/gone.md is"*) ;; *) fail "a missing reference is warned about by its name" "$out" ;; esac

# A machine whose Git takes its hooks from one shared folder, set for every repo.
printf '[core]\n\thooksPath = %s\n' "$tmp/shared-hooks" > "$tmp/shared.gitconfig"
out="$(install "$tmp/shared.gitconfig")" || fail "a shared hooks folder doesn't fail the install" "$out"
finished "$out" || fail "an install with a shared hooks folder reaches its last line" "$out"
[ "$(printf '%s\n' "$out" | grep -c 'shared-hooks')" = 1 ] || fail "one line names the shared hooks folder" "$out"
[ ! -e "$tmp/shared-hooks" ] || fail "nothing is put in the shared hooks folder" "$(ls -la "$tmp/shared-hooks")"

# An ordinary machine, without Herdr, whose shell happens to have a name the installer uses for a folder it clears.
mkdir "$tmp/mine" && echo keep > "$tmp/mine/file"
out="$(PATH="$no_herdr" aside="$tmp/mine" snapshot="$tmp/mine" install "$tmp/plain.gitconfig")" || fail "an install succeeds" "$out"
[ -e "$tmp/mine/file" ] || fail "a folder named by the shell it runs in is left alone" "$out"
case "$out" in *"herdr-app not on PATH"*) ;; *) fail "this case ran without Herdr" "$out" ;; esac
finished "$out" || fail "an install reaches its last line" "$out"
[ -f "$home/AppData/Local/Google/cd4a/config.json" ] || [ -f "$home/.config/cd4a/config.json" ] || fail "chrome-devtools finds its settings" "$out"
[ -L "$repo/.git/hooks/pre-push" ] || fail "this repo's hooks are linked where Git looks for them" "$out"

# Three real files in turn where one link belongs, as an app leaves when it saves
# over the link. Each is kept, and .bak is the newest.
config="$home/.config/opencode"
for saved in first second third; do
  rm -f "$config/cli.json"
  printf '%s\n' "$saved" > "$config/cli.json"
  out="$(install "$tmp/plain.gitconfig")" || fail "an install over a real file succeeds" "$out"
done
[ -L "$config/cli.json" ] || fail "the link is back in place" "$(ls -la "$config")"
[ "$(cat "$config/cli.json.bak")" = third ] || fail "the newest backup is .bak" "$(ls -la "$config")"
[ "$(cat "$config"/cli.json.*.bak | sort | tr '\n' ' ')" = "first second " ] || fail "older backups are kept beside it" "$(ls -la "$config")"

# A folder of links that is itself a link into the repo: what's in it is the repo's own, so none of it moves.
rm -rf "$config" && { MSYS=winsymlinks:nativestrict ln -s "$repo/opencode" "$config" || fail "a folder is linked" "$(ls -la "$home/.config")"; }
out="$(install "$tmp/plain.gitconfig")" || fail "an install through a linked folder succeeds" "$out"
[ ! -L "$repo/opencode/cli.json" ] && [ "$(cat "$repo/opencode/cli.json")" = "from the repo" ] && [ ! -e "$repo/opencode/cli.json.bak" ] ||
  fail "the repo's own file is left as it is" "$(ls -la "$repo/opencode")"
rm -f "$config" && install "$tmp/plain.gitconfig" >/dev/null

check_second_account

# On Windows, PowerShell opens a "Pick an app" box for a command with no extension, so each one has a
# .ps1 or .cmd beside it. The box must never open here, so these run by their full .ps1 name.
check_commands

[ "$failed" = 0 ] && echo "all install tests passed"
exit "$failed"
