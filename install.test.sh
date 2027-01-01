#!/usr/bin/env bash
# Tests for install.sh itself. Run: bash install.test.sh
# Runs the real installer from a small copy of this repo into a throwaway home,
# with no fonts or mods to install, so no case touches this machine's setup.
. "$(dirname "$0")/.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
unset XDG_CONFIG_HOME # GitHub's Linux has one set, and it would lead out of the home made here.
failed=0
fail() { echo "FAIL  $1"; printf '%s\n' "$2" | sed 's/^/        /'; failed=1; }

repo="$tmp/repo"
home="$tmp/home"
mkdir -p "$repo/chrome-devtools" "$repo/herdr-app/shared" "$repo/herdr-app/themes" "$repo/git" "$repo/bin" "$repo/opencode" "$home/AppData/Roaming" "$home/AppData/Local"
cp "$here"/install*.sh "$here/install-turn.pl" "$here/machine-tools.sh" "$here/outside-tools.txt" "$repo/"
cp "$here/chrome-devtools/config.json" "$repo/chrome-devtools/"
cp "$here/herdr-app/install-mods.sh" "$here/herdr-app/fresh-engine.mjs" "$repo/herdr-app/"
cp "$here/herdr-app/shared/serifs.js" "$here/herdr-app/shared/look.js" "$repo/herdr-app/shared/"
printf '{}\n' > "$repo/herdr-app/themes/demo.json"
cp -R "$here/git/hooks" "$repo/git/"
printf 'from the repo\n' > "$repo/opencode/cli.json"
git init -q "$repo" && git -C "$repo" remote add origin https://github.com/tommyxchow/dotfiles.git

. "$here/install-test-home.sh"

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
finished() { [ "$(printf '%s\n' "$1" | tail -n 1)" = "Done." ]; }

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

# On Windows, PowerShell opens a "Pick an app" box for a command with no extension, so each one has a
# .ps1 or .cmd beside it. The box must never open here, so these run by their full .ps1 name.
check_commands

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

# A pull that lands while a panel is being copied, as another session's can. The stand-in cp runs it at
# the first file of the panel, after the installer has listed what to copy. The app is a stand-in too.
bin="$tmp/bin"
panel="$home/herdr-app/mods/demo"
repo_git() { GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL="$tmp/plain.gitconfig" git -C "$1" -c user.name=x -c user.email=x@example.test -c core.autocrlf=false "${@:2}" 2>&1; }
mkdir -p "$bin" "$repo/herdr-app/mods/demo" "$repo/fonts/demo"
printf 'font\n' > "$repo/fonts/demo/demo.ttf"
printf '#!/bin/bash\n[ "$1" != --version ] || echo "herdr-app 0.1.21"\n' > "$bin/herdr-app"
cat > "$bin/cp" <<STUB
#!/bin/bash
case "\$2" in */demo/about.js) # Put aside there first.
  [ ! -e "$tmp/pull" ] || { rm "$tmp/pull"; GIT_CONFIG_GLOBAL="$tmp/plain.gitconfig" git -C "$repo" pull -q --ff-only "$tmp/next" HEAD > "$tmp/pulled" 2>&1 && echo pulled >> "$tmp/pulled"; } ;;
esac
exec $(command -v cp) "\$@"
STUB
chmod +x "$bin/herdr-app" "$bin/cp"
printf '{ "name": "demo", "version": "0.1.21" }\n' > "$repo/herdr-app/mods/demo/mod.json"
printf 'export const about = 1;\n' > "$repo/herdr-app/mods/demo/about.js"
printf 'import "./about.js";\n' > "$repo/herdr-app/mods/demo/main.js"
repo_git "$repo" add -A > /dev/null && out="$(repo_git "$repo" commit -qm one)" || fail "the first version is committed" "$out"
out="$(repo_git "$tmp" clone -q "$repo" "$tmp/next")" || fail "the next version has a clone" "$out"
printf 'export const said = 1;\n' > "$tmp/next/herdr-app/mods/demo/said.js"
printf 'import "./about.js"; import "./said.js";\n' > "$tmp/next/herdr-app/mods/demo/main.js"
repo_git "$tmp/next" add -A > /dev/null && out="$(repo_git "$tmp/next" commit -qm two)" || fail "the next version is committed" "$out"
: > "$tmp/pull"
out="$(PATH="$bin:$PATH" install "$tmp/plain.gitconfig")" || fail "an install with a pull in the middle succeeds" "$out"
[ "$(tail -n 1 "$tmp/pulled" 2>/dev/null)" = pulled ] || fail "the pull landed during the copy, or this case proves nothing" "$(cat "$tmp/pulled" 2>&1)"
[ "$(cat "$panel/main.js")" = 'import "./about.js";' ] || fail "a pull in the middle leaves the panel on the version the install started with" "$(ls "$panel"; cat "$panel/main.js")"
out="$(PATH="$bin:$PATH" install "$tmp/plain.gitconfig")" || fail "the install after the pull succeeds" "$out"
[ -s "$panel/said.js" ] && grep -q said "$panel/main.js" || fail "the next install brings the version that was pulled" "$(ls "$panel"; cat "$panel/main.js")"
case "$out" in *"aren't committed"*) fail "a clean repo gets no warning about uncommitted edits" "$out" ;; esac

# Edits nobody committed yet stay out, and the install says so.
printf 'export const said = 2;\n' > "$repo/herdr-app/mods/demo/said.js"
out="$(PATH="$bin:$PATH" install "$tmp/plain.gitconfig")" || fail "an install with uncommitted edits succeeds" "$out"
[ "$(cat "$panel/said.js")" = 'export const said = 1;' ] || fail "an uncommitted edit isn't installed" "$(cat "$panel/said.js")"
printf '%s\n' "$out" | grep -q "WARN .*aren't committed" || fail "an uncommitted edit is warned about" "$out"

# With no snapshot to copy from, the folder itself is used, and the install says that too.
printf '#!/bin/bash\necho "tar: disk full" >&2\nexit 1\n' > "$bin/tar"
chmod +x "$bin/tar"
out="$(PATH="$bin:$PATH" install "$tmp/plain.gitconfig")" || fail "an install with no snapshot succeeds" "$out"
[ "$(cat "$panel/said.js")" = 'export const said = 2;' ] || fail "with no snapshot the panels come from the folder" "$(cat "$panel/said.js")"
printf '%s\n' "$out" | grep -q "WARN .*tar: disk full" || fail "a failed snapshot is warned about, with why" "$out"
rm "$bin/tar"

repo_git "$repo" checkout -q -- . > /dev/null
pull="GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL='$tmp/plain.gitconfig' git -C '$repo' pull -q --ff-only '$tmp/next' HEAD"
next_says() { printf 'export const said = %s;\n' "$1" > "$tmp/next/herdr-app/mods/demo/said.js" && repo_git "$tmp/next" commit -qam "$1" > /dev/null; }

# What's being sent from Docs, and the word you're typing, get there before the panels' code changes (fresh-engine.test.mjs), and an install
# with nothing new has nothing to wait for. With --now it's told so.
cat > "$bin/node" <<STUB
#!/bin/bash
case "\$*" in
  *--room*) [ ! -f "$tmp/no-room" ] || exit 3; exit ;;
  *--still-open*) echo "  WARN  looked after it"; exit ;;
  *--open*) [ -f "$tmp/window" ]; exit ;;
esac
case "\$*" in *--sent*) { cat "$panel/said.js"; echo "\$*"; } > "$tmp/sent"; [ ! -f "$tmp/failed-while-waiting" ] || exit 3; exit ;; esac
exec "$(command -v node)" "\$@"
STUB
chmod +x "$bin/node"
was="$(cat "$panel/said.js")"
next_says 9 && eval "$pull"
out="$(PATH="$bin:$PATH" install "$tmp/plain.gitconfig")" || fail "an install during a send succeeds" "$out"
[ "$(head -n 1 "$tmp/sent" 2>/dev/null)" = "$was" ] && ! grep -q -- --now "$tmp/sent" && [ "$(cat "$panel/said.js")" = 'export const said = 9;' ] || fail "a send gets there before the panels change" "$(cat "$tmp/sent" "$panel/said.js" 2>&1)
$out"
rm -f "$tmp/sent"
out="$(PATH="$bin:$PATH" install "$tmp/plain.gitconfig")" || fail "a second install succeeds" "$out"
[ ! -f "$tmp/sent" ] || fail "with no new panel code it doesn't look" "$out"
badge="$home/herdr-app/mods/tc-side/badge.mjs"
mkdir -p "$tmp/next/herdr-app/mods/tc-side" && printf '{ "name": "tc-side", "version": "0.1.21" }\n' > "$tmp/next/herdr-app/mods/tc-side/mod.json"
printf 'export {};\n' | tee "$tmp/next/herdr-app/mods/tc-side/main.js" > "$tmp/next/herdr-app/badge.mjs"
repo_git "$tmp/next" add -A > /dev/null
next_says 10 && eval "$pull"
out="$(PATH="$bin:$PATH" install "$tmp/plain.gitconfig" --now)" || fail "an install with --now succeeds" "$out"
grep -q -- --now "$tmp/sent" && [ "$(cat "$panel/said.js")" = 'export const said = 10;' ] || fail "--now doesn't wait for your hands" "$(cat "$tmp/sent" "$panel/said.js" 2>&1)"

# A window that was open before is looked for once all is done, and code that could end it stays out (fresh-engine.test.mjs).
case "$out" in *"looked after it"*) fail "with no window open before, none is looked for" "$out" ;; esac
touch "$tmp/window" "$tmp/no-room"
next_says 11 && eval "$pull"
out="$(PATH="$bin:$PATH" install "$tmp/plain.gitconfig" --now)" || fail "an install with a window open succeeds" "$out"
[ "$(printf '%s\n' "$out" | tail -n 1)" = "  WARN  looked after it" ] || fail "a window that was open is looked for at the very end" "$out"
[ "$(cat "$panel/said.js")" = 'export const said = 10;' ] || fail "the panels stay as they are where new code could end the window" "$out"
[ -e "$badge" ] || fail "and the sidebar's link stays, since taking it away loads the sidebar again" "$out"
case "$out" in *"SKIP  herdr-app tc layout"*) ;; *) fail "and so does the layout, which could name a panel that isn't in yet" "$out" ;; esac
rm "$tmp/no-room"
touch "$tmp/failed-while-waiting"
out="$(PATH="$bin:$PATH" install "$tmp/plain.gitconfig" --now)" || fail "the window can run out during a send" "$out"
[ "$(cat "$panel/said.js")" = 'export const said = 10;' ] && [ -e "$badge" ] || fail "a refusal after waiting leaves the window alone too" "$out"
rm "$tmp/failed-while-waiting"
out="$(PATH="$bin:$PATH" install "$tmp/plain.gitconfig" --now)" || fail "the install after that succeeds" "$out"
[ "$(cat "$panel/said.js")" = 'export const said = 11;' ] || fail "and they come with the next one" "$out"

[ "$failed" = 0 ] && echo "all install tests passed"
exit "$failed"
