#!/usr/bin/env bash
# Dotfiles installer: links files from this repo into their real locations.
# One script for macOS, Linux, and Windows under Git Bash. Windows needs
# Developer Mode (Settings > System > For developers) so an unelevated shell
# can create symlinks; the installer stops with that hint when it cannot.
# Usage: ./install.sh [--now | --reopen <Herdr process id>]
# With --now Herdr's panels don't wait for your hands to leave the keys, half a minute at most (herdr-app/fresh-engine.mjs).
# It ends with 6 where all went in but Herdr's panels, and its last line says which version they stay on and why.
set -e

DOTFILES="$(cd "$(dirname "$0")" && pwd -P)"
say_kept() {
  local was new
  was="$(cut -c 1-9 "${HERDR_APP_HOME:-$HOME/.config/herdr-app}/commit.txt" 2>/dev/null)" || was=""
  new="$(git -C "$DOTFILES" rev-parse --short=9 HEAD 2>/dev/null)" || new=""
  printf "  KEPT  Herdr still runs the panels of %s, without %s: %s\n" "${was:-before}" "${new:-the new ones}" "$1"
}

# Every link would point into this folder, so from a worktree they'd all die when it's
# removed. A clone of any kind has a .git folder here; only a worktree has a file.
if [ -f "$DOTFILES/.git" ] && grep -q '/worktrees/' "$DOTFILES/.git"; then
  main="$(git -C "$DOTFILES" worktree list --porcelain 2>/dev/null | sed -n '1s/^worktree //p')"
  printf "This is a worktree, and the links made from it would break once it's removed. Nothing was changed. Run ./install.sh in the main checkout instead: %s\n" "$main" >&2
  exit 1
fi

# For an approved closed install only. The person or HQ closes Herdr separately.
# Don't hold the install lock during that wait or skip reopening on an install error.
if [ "${1:-}" = --reopen ]; then
  if [ "$#" != 2 ] || ! [[ $2 =~ ^[1-9][0-9]*$ ]]; then
    printf 'Usage: ./install.sh --reopen <Herdr process id>\n' >&2
    exit 2
  fi
  case "$(uname -s)" in
    MINGW*|MSYS*|CYGWIN*)
      place() { powershell.exe -NoProfile -NonInteractive -File "$DOTFILES/herdr-app/mods/tc-tabs/window-place.ps1" "$@"; }
      if ! bounds="$(place wait "$2")" || [ -z "$bounds" ]; then
        printf 'Could not confirm that Herdr closed. Nothing installed.\n' >&2
        exit 1
      fi
      reopen() {
        local result
        if result="$(place open "${bounds%$'\r'}")"; then return; fi
        printf 'WARN  Could not restore the Herdr window position.\n' >&2
        # A new process may still be starting even if status isn't answering yet.
        if [ "${result%$'\r'}" = started ] || herdr-app status >/dev/null 2>&1; then return 1; fi
        printf 'Opening Herdr with its own saved position.\n' >&2
        powershell.exe -NoProfile -NonInteractive -Command '
          $ErrorActionPreference = "Stop"
          $exe = (Get-Command herdr-app.exe -CommandType Application).Source
          (New-Object -ComObject WScript.Shell).Run(("`"" + $exe + "`""), 4, $false) | Out-Null' || return 1
        return 1
      } ;;
    Darwin)
      # Herdr saves its own Mac frame. Quit fully so Launch Services starts the same bundle.
      exe="$(ps -p "$2" -o comm=)" || exe=
      case "$exe" in /*.app/Contents/MacOS/Herdr) ;; *) printf 'Could not find Herdr at that process id. Nothing installed.\n' >&2; exit 1 ;; esac
      printf 'Waiting for Herdr to quit. The installer will not quit it.\n'
      until ! kill -0 "$2" 2>/dev/null; do
        if [ "$SECONDS" -ge 45 ]; then printf 'Herdr is still open. Nothing installed.\n' >&2; exit 1; fi
        sleep 0.2
      done
      reopen() { open -g --env "HERDR_APP_HOME=${HERDR_APP_HOME:-$HOME/.config/herdr-app}" "${exe%/Contents/MacOS/Herdr}"; } ;;
    *) printf 'Reopening Herdr is supported on Windows and macOS.\n' >&2; exit 2 ;;
  esac
  if herdr-app status >/dev/null 2>&1; then printf 'Herdr is already open. Nothing installed.\n' >&2; exit 1; fi
  status=0
  "$BASH" "$DOTFILES/install.sh" || status=$?
  if ! herdr-app status >/dev/null 2>&1; then
    # Panels inherit the launcher's environment. Don't attach them to the installer's terminal or agent.
    unset "${!HC_@}" "${!CLAUDE@}" "${!OPENCODE@}" "${!CODEX@}" "${!ANTHROPIC_@}" "${!OPENAI_@}"
    if ! reopen && [ "$status" = 0 ]; then status=1; fi
  fi
  exit "$status"
fi

# One install at a time: a second one waits here for the first, then runs this
# file from the top, so it installs what the repo holds by then. Ten minutes
# covers several in a row, at about a minute each. install-turn.pl says how.
if [ "${DOTFILES_INSTALL_TURN:-}" != taken ]; then
  if [ -x /usr/bin/perl ]; then
    # Whether Herdr's window is open, since on 2026-12-26 it ended in the middle of an install and nobody was told.
    app="${HERDR_APP_HOME:-$HOME/.config/herdr-app}" was_open="" status=0
    if command -v node > /dev/null 2>&1 && node "$DOTFILES/herdr-app/fresh-engine.mjs" "$app" --open 2> /dev/null; then was_open=yes; fi
    # Each install has its own, since another one can start while this one is at its last lines.
    kept="$(mktemp)"
    trap 'rm -f "$kept"' EXIT
    take_turn() {
      status=0
      : > "$kept"
      DOTFILES_PANELS_KEPT="$kept" DOTFILES_INSTALL_TURN=taken /usr/bin/perl "$DOTFILES/install-turn.pl" \
        "$HOME/.local/state/dotfiles/install.lock" 600 "$BASH" "$DOTFILES/install.sh" "$@" || status=$?
    }
    take_turn "$@"
    # The panels couldn't go in while you typed, or while Herdr had no room. That passes by itself, so it's tried twice more, out here, where no
    # other install waits for it. Each look waits up to four minutes for a pause of its own.
    for try in 1 2; do
      [ "$status" = 79 ] || break
      printf "  NOTE  trying Herdr's panels again in a minute, %s of 2\n" "$try"
      sleep "${PANELS_REST:-60}"
      take_turn "$@"
    done
    # Every install leaves its panels' code in Herdr's memory until they fail, so once some have piled up the panels start afresh.
    # Out here, since it can wait up to four minutes for you to pause, and the next install shouldn't. fresh-engine.mjs says more, and
    # when to take it out.
    if [ "$status" = 0 ] && command -v node > /dev/null 2>&1; then
      node "$DOTFILES/herdr-app/fresh-engine.mjs" "$app" || {
        if [ "$?" = 5 ]; then status=5; fi # A panel failed to come back.
      }
    fi
    [ -z "$was_open" ] || node "$DOTFILES/herdr-app/fresh-engine.mjs" "$app" --still-open || true
    # All but the panels went in, which is no success: twice an install that left them out was taken for one (2027-01-02).
    case "$status" in
      78 | 79)
        say_kept "$(cat "$kept" 2>/dev/null)"
        status=6 ;;
    esac
    exit "$status"
  fi
  printf "  NOTE  no /usr/bin/perl here, so two installs at once don't take turns\n"
fi
install_turn="${DOTFILES_INSTALL_TURN:-}"
unset DOTFILES_INSTALL_TURN

HERDR_APP_DIR="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
. "$DOTFILES/herdr-app/install-mods.sh"
begin_panel_checks

WINDOWS=0
PLATFORM=other
# Where chrome-devtools looks for its settings; Windows has its own place below.
CHROME_DEVTOOLS="${XDG_CONFIG_HOME:-$HOME/.config}/cd4a"

case "$(uname -s)" in
  Darwin)
    PLATFORM=macos
    VSCODE_USER="$HOME/Library/Application Support/Code/User"
    CURSOR_USER="$HOME/Library/Application Support/Cursor/User"
    ;;
  Linux)
    VSCODE_USER="$HOME/.config/Code/User"
    CURSOR_USER="$HOME/.config/Cursor/User"
    ;;
  MINGW*|MSYS*|CYGWIN*)
    WINDOWS=1
    PLATFORM=windows
    # Git Bash copies the file when asked for a symlink unless told otherwise.
    # nativestrict makes ln -s create a real NTFS symlink, and fail rather
    # than copy when Windows refuses.
    export MSYS=winsymlinks:nativestrict
    appdata="$(cygpath -u "$APPDATA")"
    VSCODE_USER="$appdata/Code/User"
    CURSOR_USER="$appdata/Cursor/User"
    CHROME_DEVTOOLS="$(cygpath -u "$LOCALAPPDATA")/Google/cd4a"
    ;;
  *)
    echo "Unsupported OS: $(uname -s)." >&2
    exit 1
    ;;
esac

if [ "$WINDOWS" = 1 ]; then
  probe="$(mktemp -d)"
  if ! ln -s "$DOTFILES/install.sh" "$probe/link" 2>/dev/null; then
    rm -rf "$probe"
    echo "Cannot create symlinks. Turn on Developer Mode (Settings > System > For developers) and re-run." >&2
    exit 1
  fi
  rm -rf "$probe"
fi

clean_bak() {
  local src="$1"
  local target="$2"
  if [ ! -e "$target.bak" ]; then
    return 0
  fi
  if [ -d "$src" ] && [ -d "$target.bak" ]; then
    if diff -rq "$target.bak" "$src" > /dev/null 2>&1; then
      rm -rf "$target.bak"
      printf "  CLEAN %s.bak (identical)\n" "$target"
    fi
  elif [ -f "$src" ] && [ -f "$target.bak" ]; then
    if cmp -s "$target.bak" "$src"; then
      rm -f "$target.bak"
      printf "  CLEAN %s.bak (identical)\n" "$target"
    fi
  fi
}

# Sets an older backup aside under today's date before a new one takes its name,
# so .bak is always the newest and none is lost.
keep_bak() {
  local target="$1"
  local day kept n=2
  if [ ! -e "$target.bak" ] && [ ! -L "$target.bak" ]; then
    return 0
  fi
  day="$(date +%Y-%m-%d)"
  kept="$target.$day.bak"
  while [ -e "$kept" ] || [ -L "$kept" ]; do
    kept="$target.$day-$n.bak"
    n=$((n + 1))
  done
  mv "$target.bak" "$kept"
  printf "  KEEP  %s -> %s (an older backup)\n" "$target.bak" "$kept"
}

# Every target this run links, so the sweep below knows what is current.
LINKED="|"

link() {
  local rel="$1"
  local target="$2"
  local src="$DOTFILES/$rel"

  if [ ! -e "$src" ]; then
    printf "  SKIP  %s (not in repo)\n" "$rel"
    return
  fi

  LINKED="$LINKED$target|"
  [ -d "${target%/*}" ] || mkdir -p "${target%/*}"

  # The same file through the link, which bash can tell by itself: a readlink for each was a tenth of an install. It's that
  # too where the folder it's in is a link into this repo, and moving it aside there would move the repo's own.
  if [ "$target" -ef "$src" ]; then
    printf "  OK    %s\n" "$target"
    clean_bak "$src" "$target"
    return
  fi

  if [ -e "$target" ] && [ ! -L "$target" ]; then
    keep_bak "$target"
    mv "$target" "$target.bak"
    printf "  BAK   %s -> %s\n" "$target" "$target.bak"
  fi

  ln -sfn "$src" "$target"
  printf "  LINK  %s -> %s\n" "$target" "$rel"
  clean_bak "$src" "$target"
}

link "git/.gitconfig"                "$HOME/.gitconfig"
link "git/ignore"                    "$HOME/.config/git/ignore"
link "bun/.bunfig.toml"              "$HOME/.bunfig.toml"
link "vscode/settings.json"          "$VSCODE_USER/settings.json"
link "vscode/keybindings.json"       "$VSCODE_USER/keybindings.json"
# Cursor makes its folder on first launch. Linking without it would leave a
# stray one behind on a machine that doesn't have Cursor.
if [ -d "$(dirname "$CURSOR_USER")" ]; then
  link "vscode/settings.json"        "$CURSOR_USER/settings.json"
  link "vscode/keybindings.json"     "$CURSOR_USER/keybindings.json"
else
  printf "  SKIP  Cursor settings (Cursor isn't set up here)\n"
fi
if [ "$WINDOWS" = 1 ]; then
  printf "  SKIP  ghostty/config (macOS and Linux only)\n"
else
  link "ghostty/config"              "$HOME/.config/ghostty/config"
fi
link "chrome-devtools/config.json"   "$CHROME_DEVTOOLS/config.json"
link ".claude/settings.json"         "$HOME/.claude/settings.json"
link ".claude/CLAUDE.md"             "$HOME/.claude/CLAUDE.md"
link ".claude/CLAUDE.md"             "$HOME/.config/opencode/AGENTS.md"
link ".claude/statusline-command.sh" "$HOME/.claude/statusline-command.sh"
link ".claude/references"            "$HOME/.claude/references"
link "CLAUDE.md"                     "$DOTFILES/AGENTS.md"
# Codex makes its folder on first launch, and asks you to trust a new or changed hook before it runs.
if [ -f "$HOME/.codex/hooks.json" ] && [ ! -L "$HOME/.codex/hooks.json" ] && ! cmp -s "$DOTFILES/codex/hooks.json" "$HOME/.codex/hooks.json"; then
  printf "  WARN  ~/.codex/hooks.json has hooks of its own, so it was left alone and Codex doesn't save the docs; add the ones in codex/hooks.json to it\n"
elif [ -d "$HOME/.codex" ]; then
  link "codex/hooks.json"            "$HOME/.codex/hooks.json"
else
  printf "  SKIP  codex/hooks.json (Codex isn't set up here)\n"
fi
link "opencode/cli.json"             "$HOME/.config/opencode/cli.json"
link "opencode/tc-context"           "$HOME/.config/opencode/tc-context"
link "opencode/tc-mini/server.js"    "$HOME/.config/opencode/plugins/tc-mini.js"
link "opencode/themes/flexoki-neutral.json" "$HOME/.config/opencode/themes/flexoki-neutral.json"

# Agent helpers on PATH. ~/.local/bin is on PATH by default on most Linux
# shells and on none of macOS zsh or Git Bash, so warn with the line to add
# rather than editing a shell profile this repo does not own.
link "bin/wait-for"                  "$HOME/.local/bin/wait-for"
link "bin/push-watch"                "$HOME/.local/bin/push-watch"
commands=(token-spend leak-check docs-history docs-backup activity phone-doc phone-picks slow-steps disk-care release-check cloud-sessions)
for name in "${commands[@]}"; do
  link "bin/$name.mjs" "$HOME/.local/bin/$name"
done
# PowerShell can't run a script with no extension, so each command also has a file it can.
if [ "$WINDOWS" = 1 ]; then
  link "bin/push-watch.cmd"          "$HOME/.local/bin/push-watch.cmd"
  link "bin/wait-for.ps1"            "$HOME/.local/bin/wait-for.ps1"
  for name in "${commands[@]}"; do
    link "bin/node-command.ps1"      "$HOME/.local/bin/$name.ps1"
  done
fi
case ":$PATH:" in
  *":$HOME/.local/bin:"*) printf "  OK    ~/.local/bin on PATH\n" ;;
  *) printf "  WARN  ~/.local/bin not on PATH; add export PATH=\"\$HOME/.local/bin:\$PATH\" to your shell profile so wait-for, push-watch, "
     printf '%s, ' "${commands[@]:0:${#commands[@]}-1}"
     printf 'and %s resolve\n' "${commands[${#commands[@]}-1]}" ;;
esac

for skill_dir in "$DOTFILES"/plugins/tc/skills/*/; do
  [ -d "$skill_dir" ] || continue
  name="${skill_dir%/}" name="${name##*/}"
  link "plugins/tc/skills/$name" "$HOME/.claude/skills/$name"
done

# The Claude Code mod that opens a file's link in Herdr. Claude Code loads any
# plugin in the skills folder by itself, so nothing has to be installed.
link "plugins/doc-links" "$HOME/.claude/skills/doc-links"

# Claude Code agent definitions. Linked one file at a time, so agents made on
# this machine can sit in the same folder.
for agent in "$DOTFILES"/.claude/agents/*.md; do
  [ -f "$agent" ] || continue
  name="${agent##*/}"
  link ".claude/agents/$name" "$HOME/.claude/agents/$name"
done

# Claude Code hook scripts that .claude/settings.json runs, and the jq programs
# they read from beside them. Linked one file at a time, so hooks made on this
# machine can sit in the same folder, and tests stay in the repo.
for hook in "$DOTFILES"/.claude/hooks/*.sh "$DOTFILES"/.claude/hooks/*.jq; do
  [ -f "$hook" ] || continue
  name="${hook##*/}"
  case "$name" in *.test.sh) continue ;; esac
  link ".claude/hooks/$name" "$HOME/.claude/hooks/$name"
done
# The package guard's name until 2026-12-26. This step can go in February 2027.
for name in pnpm-guard.sh pnpm-guard.jq; do
  [ ! -L "$HOME/.claude/hooks/$name" ] || [ -e "$HOME/.claude/hooks/$name" ] || rm "$HOME/.claude/hooks/$name"
done

# A second Claude account, where there is one.
. "$DOTFILES/install-accounts.sh"
link_second_account

# npm and pnpm wait three days before they take a new release, as Bun does through its linked file. Each is a line in the
# manager's own file and not a link, since both keep sign-ins there. A wait set anywhere else, like a work machine's,
# stays, and an npm before 11.10 can't wait.
wait_with_npm() {
  local rc="$HOME/.npmrc" now lines
  command -v npm > /dev/null 2>&1 || return 0
  # The one day this wrote until 2026-12-25. This step can go in February 2027.
  if grep -q '^min-release-age=1$' "$rc" 2>/dev/null; then
    lines="$(sed 's/^min-release-age=1$/min-release-age=3/' "$rc")" && { printf '%s\n' "$lines" > "$rc"; } 2>/dev/null || {
      printf "  NOTE  %s can't be written, so npm still waits only a day before it takes a new release\n" "$rc"
      return 0
    }
  fi
  if ! grep -q '^ *min-release-age *=' "$rc" 2>/dev/null; then
    now="$(cd "$HOME" && npm config get min-release-age 2>/dev/null)" || return 0
    case "$now" in
      undefined)
        printf "  NOTE  npm here is too old to wait three days before it takes a new release; to update it: npm install -g npm@11\n"
        return ;;
      null)
        # A work machine's can be one you may not write.
        { { [ ! -s "$rc" ] || [ -z "$(tail -c 1 "$rc")" ] || echo >> "$rc"; } && (umask 077 && echo "min-release-age=3" >> "$rc"); } 2>/dev/null || {
          printf "  NOTE  %s can't be written, so npm won't wait three days before it takes a new release\n" "$rc"
          return 0
        }
        printf "  SET   %s (npm waits three days)\n" "$rc"
        return ;;
    esac
  fi
  printf "  OK    npm waits before it takes a new release\n"
}
wait_with_npm

# In minutes. pnpm finds its own file, which is in another folder on each system, and says undefined while it's on its
# default of one day.
wait_with_pnpm() {
  local now version
  command -v pnpm > /dev/null 2>&1 || return 0
  now="$(cd "$HOME" && pnpm config get minimumReleaseAge 2>/dev/null < /dev/null)" || return 0
  if [ "$now" = undefined ]; then
    # One before 10.16 saves the line and never waits.
    version="$(cd "$HOME" && pnpm --version 2>/dev/null < /dev/null)" || true
    case "$version" in
      [0-9].* | 10.[0-9].* | 10.1[0-5].*)
        printf "  NOTE  pnpm here is too old to wait three days before it takes a new release: pnpm self-update updates it\n"
        return 0 ;;
    esac
    (cd "$HOME" && pnpm config set --global minimumReleaseAge 4320) > /dev/null 2>&1 < /dev/null || {
      printf "  NOTE  pnpm's settings can't be written, so it won't wait three days before it takes a new release\n"
      return 0
    }
    printf "  SET   pnpm waits three days before it takes a new release\n"
    return 0
  fi
  printf "  OK    pnpm waits before it takes a new release\n"
}
wait_with_pnpm

# This repo's own git hooks: pre-commit notes a commit that grows the global
# file past its budget, and pre-push stops a push to the public repo that
# leak-check flags. They go in whatever hooks folder git uses for this
# checkout, which its worktrees share, but only when that folder is inside this
# repo's .git: a machine-wide core.hooksPath, like a work machine's secret
# scanner, would otherwise lose its own hooks for every repo. hook-target.sh
# decides, and prints the outside folder when it says no. That no is an exit
# code, which under set -e would end the whole install here without a word.
link_repo_hooks() {
  local hooks outside
  if hooks="$(bash "$DOTFILES/git/hooks/hook-target.sh" "$DOTFILES" 2>/dev/null)"; then
    link "git/hooks/pre-commit" "$hooks/pre-commit"
    link "git/hooks/pre-push" "$hooks/pre-push"
  else
    outside="$(bash "$DOTFILES/git/hooks/hook-target.sh" "$DOTFILES" 2>&1 >/dev/null)" || true
    printf "  NOTE  git takes its hooks from a folder outside this repo (%s), which was left alone, so this repo's budget and leak checks don't run on a commit or push here\n" "$outside"
  fi
}
link_repo_hooks

# Blame here looks past the commits that only reformat, as GitHub's does. The file is optional, or blame would stop on a
# branch from before it, and a git too old to know that word (before 2.52) is left alone, since it would stop on it.
past=':(optional).git-blame-ignore-revs'
if git -C "$DOTFILES" -c blame.ignoreRevsFile="$past" blame -L1,1 -- install.sh > /dev/null 2>&1; then
  # Not worth stopping the install for, like when another session holds the lock on the settings.
  git -C "$DOTFILES" config blame.ignoreRevsFile "$past" 2>/dev/null || true
fi

# The Herdr desktop app's sidebar mods. Copied, not linked, because the app
# reloads a mod only when a file in its own folder changes; badge.mjs is
# linked, since node reads it fresh each run.
snapshot="$(mktemp -d)"
aside= # Set by copy_herdr_app_mods. One from the shell this runs in would name a folder of yours to delete.
trap 'rm -rf "$snapshot" ${aside:+"$aside"}' EXIT
snapshot_herdr_app "$snapshot"
panels_deferred=""
panels_failed=""
panels_kept=""
case " $* " in *" --now "*) PANELS_NOW=1 ;; *) PANELS_NOW="" ;; esac
copy_herdr_app_mods

# The fonts in fonts/, installed for this user. Where each platform keeps them
# and how it loads them is in install-fonts.sh.
. "$DOTFILES/install-fonts.sh"
install_fonts "$PLATFORM"

# Links from older layouts, in every folder this installer manages.
. "$DOTFILES/install-sweep.sh"
sweep_managed
check_hook_files "$DOTFILES/.claude/settings.json"
for dir in "$HOME/.agents/skills" "$HOME/.agents" "$HOME/.config/opencode/skills" "$HOME/.config/opencode/commands"; do
  rmdir "$dir" 2>/dev/null || true
done

# Which outside tools stay off a work computer. Everything below asks it first.
. "$DOTFILES/install-outside-tools.sh"

# Outside tools the repo calls. The list, and the install line for each
# platform, is in machine-tools.sh, so adding a tool is one line there.
. "$DOTFILES/machine-tools.sh"
check_tools "$PLATFORM"
check_work_tools

# Claude Code settings that live only in ~/.claude.json, so no link can carry
# them. Left at an empty prompt otherwise backgrounds the session and opens the
# agents view, and a stray press moves a running session like HQ out of its
# terminal and under a new name that cross-session messages don't reach.
. "$DOTFILES/install-claude-config.sh"
set_claude_cloud_config
set_claude_global_config leftArrowOpensAgents false
[ ! -f "$HOME/.claude2/.claude.json" ] || set_claude_global_config leftArrowOpensAgents false "$HOME/.claude2/.claude.json"

# The history that keeps older versions of the docs in ~/docs. Each turn's end
# saves into it, through the hook in settings.json, Codex's hooks.json or
# OpenCode's tc-context.
# It prints its own line, a WARN when it can't, and a missing node has its own.
if command -v node > /dev/null 2>&1; then
  node "$DOTFILES/bin/words.mjs" || true # Before the history, which then saves it.
  node "$DOTFILES/bin/docs-history.mjs" init || true
fi

# The Agent Skills spec caps description at 1024 characters and Claude Code
# allows more, so an over-cap description passes here and only misbehaves in
# the other harnesses reading the same files.
check_skill_descriptions() {
  local over=0
  local skill name desc len
  for skill in "$DOTFILES"/plugins/tc/skills/*/SKILL.md; do
    [ -f "$skill" ] || continue
    name="${skill%/*}" name="${name##*/}"
    desc="$(awk '/^description:/ { sub(/^description:[[:space:]]*/, ""); printf "%s", $0; exit }' "$skill")"
    # A folded or literal block would measure as its marker, so the cap would
    # never fire. Say so instead of reporting a passing two-byte description.
    case "$desc" in
      '' | '>'* | '|'*)
        printf "  WARN  %s description is empty or a YAML block; this check reads one line only\n" "$name"
        over=1
        continue
        ;;
    esac
    # In the C locale a length counts bytes.
    len="$(LC_ALL=C; echo ${#desc})"
    if [ "$len" -gt 1024 ]; then
      printf "  WARN  %s description is %s bytes, over the 1024 spec cap\n" "$name" "$len"
      over=1
    fi
  done
  if [ "$over" = 0 ]; then
    printf "  OK    skill descriptions within the 1024-char spec cap\n"
  fi
  return 0
}
check_skill_descriptions

frontmatter_warnings="$(check_skill_frontmatter "$DOTFILES"/plugins/tc/skills/*/SKILL.md)"
if [ -n "$frontmatter_warnings" ]; then
  printf "%s\n" "$frontmatter_warnings"
else
  printf "  OK    skill frontmatter parses, and every skill has a description\n"
fi

# grok.com's Customize Grok box holds 4000 characters and truncates silently
# past that. Nothing loads this file, so an over-length paste is only found by
# pasting it. Both counts here are bytes, not characters: `wc -m` counts
# characters only under a UTF-8 locale and silently falls back to bytes
# otherwise, so it would answer differently on each machine. Bytes are never
# fewer than characters, so this warns slightly early and never too late.
check_web_instructions() {
  local src="$DOTFILES/.claude/CLAUDE.web.md"
  local len
  [ -f "$src" ] || return 0
  len="$(wc -c < "$src" | tr -d ' ')"
  if [ "$len" -gt 4000 ]; then
    printf "  WARN  CLAUDE.web.md is %s bytes, over grok.com's 4000 limit\n" "$len"
  else
    printf "  OK    CLAUDE.web.md fits grok.com's 4000-char limit (%s bytes)\n" "$len"
  fi
}
check_web_instructions

# The global file loads into every session of every harness, and a longer
# file is followed worse, so the budget is a guide: past it the installer
# prints a NOTE, and no session stops, asks, or holds a push over it. The next
# retro trims the file. .claude/references/instruction-files.md says how.
# Raise the number only on purpose.
GLOBAL_FILE_BUDGET=50000
check_global_file_size() {
  local src="$DOTFILES/.claude/CLAUDE.md"
  local len
  [ -f "$src" ] || return 0
  len="$(wc -c < "$src" | tr -d ' ')"
  if [ "$len" -gt "$GLOBAL_FILE_BUDGET" ]; then
    printf "  NOTE  .claude/CLAUDE.md is %s bytes, past its %s-byte budget; a guide, so the next retro trims it\n" "$len" "$GLOBAL_FILE_BUDGET"
  else
    printf "  OK    .claude/CLAUDE.md is within its %s-byte budget (%s bytes)\n" "$GLOBAL_FILE_BUDGET" "$len"
  fi
}
check_global_file_size

# Claude Code keeps only the first 5K tokens of a loaded skill through a
# compaction, and hq runs for days, so its core has to fit inside that or the
# rules past the cut drop out unseen. 10,000 bytes is about 3K tokens of this
# prose, set just above the file's size after the 12/17 cuts so it can't grow
# back unnoticed. A rule that doesn't fit moves to the reference for its moment.
HQ_CORE_BUDGET=10000
check_hq_core_size() {
  local src="$DOTFILES/plugins/tc/skills/hq/SKILL.md"
  local len
  [ -f "$src" ] || return 0
  len="$(wc -c < "$src" | tr -d ' ')"
  if [ "$len" -gt "$HQ_CORE_BUDGET" ]; then
    printf "  WARN  hq's SKILL.md is %s bytes, over its %s budget; move a rule into the reference for its moment\n" "$len" "$HQ_CORE_BUDGET"
  else
    printf "  OK    hq's SKILL.md is within its %s-byte budget (%s bytes)\n" "$HQ_CORE_BUDGET" "$len"
  fi
}
check_hq_core_size

# The global file keeps situational rules (herdr, testing, instruction
# files) in reference files it tells the agent to read by path, and skills
# name them too. A path to a missing file fails silently, so check each.
check_reference_paths() {
  local missing=0
  local ref
  for ref in $(grep -rhoE '~/\.claude/references/[A-Za-z0-9._-]*[A-Za-z0-9_-]' "$DOTFILES/.claude/CLAUDE.md" "$DOTFILES/plugins/tc/skills" | sort -u); do
    if [ ! -f "$DOTFILES/.claude/references/${ref##*/}" ]; then
      printf "  WARN  %s is named in the global file or a skill but is not in .claude/references\n" "$ref"
      missing=1
    fi
  done
  if [ "$missing" = 0 ]; then
    printf "  OK    every reference file the global instructions and skills name exists\n"
  fi
}
check_reference_paths

# Deleting the end of a line with an agent's edit tool can take the line break
# with it, which has glued a bullet or a list step onto the line before it
# twice. The text is all still there, so nothing else notices: the step just
# drops out of its list.
check_joined_lines() {
  local found hit
  found="$(cd "$DOTFILES" && grep -nE '[a-z)"`]\.(- |[0-9]+\. )' \
    CLAUDE.md .claude/CLAUDE.md .claude/CLAUDE.web.md .claude/references/*.md \
    .claude/agents/*.md plugins/tc/skills/*/SKILL.md \
    plugins/tc/skills/*/references/*.md docs/*.md 2>/dev/null | cut -d: -f1,2)"
  if [ -z "$found" ]; then
    printf "  OK    no bullet or list step is joined onto the line before it\n"
    return 0
  fi
  for hit in $found; do
    printf "  WARN  %s has a bullet or list step joined onto the line before it; put it back on its own line\n" "$hit"
  done
}
check_joined_lines

# On Amazon Bedrock and Google Cloud's Agent Platform the haiku alias resolves
# to an older model than the Anthropic API gives, so cheap workers
# would quietly run on it. The sonnet alias did too until Claude Code 2.1.354,
# and a pin from then now holds it back. The ids differ per provider, so
# each machine pins its own, in its environment or in the env block of its
# settings file. A session that runs this script passes on whatever its
# settings files set, managed ones included; a bare shell only shows its own
# exports, so no line there doesn't mean pinned.
check_model_pins() {
  local settings="$DOTFILES/.claude/settings.json"
  local provider="" var haiku sonnet
  # A session passes on an empty value too: that's how Claude Code turns off
  # a provider set elsewhere (code.claude.com/docs/en/env-vars).
  configured() {
    if [ "${!1+x}" ]; then printf '%s' "${!1}"
    else jq -j --arg key "$1" '.env[$key] // empty' "$settings" 2>/dev/null || true
    fi
  }
  for var in CLAUDE_CODE_USE_BEDROCK CLAUDE_CODE_USE_VERTEX; do
    if [ -n "$(configured "$var")" ]; then
      provider="$var"
    fi
  done
  [ -n "$provider" ] || return 0
  haiku=$(configured ANTHROPIC_DEFAULT_HAIKU_MODEL)
  sonnet=$(configured ANTHROPIC_DEFAULT_SONNET_MODEL)
  if [ -n "$haiku" ]; then
    printf "  OK    haiku is pinned for %s\n" "$provider"
  else
    printf "  WARN  %s is set without ANTHROPIC_DEFAULT_HAIKU_MODEL; haiku resolves to an older model there, so pin it to the newest id your provider lists\n" "$provider"
  fi
  case "$sonnet" in
    eu.*|apac.*|jp.*|au.*) ;; # Bedrock can keep the alias on Sonnet 4.5 in these regions.
    *sonnet-4*|*sonnet-5|*sonnet-5-5*) printf "  WARN  ANTHROPIC_DEFAULT_SONNET_MODEL holds sonnet on %s; the alias means Sonnet 5.6 from Claude Code 2.1.354, so take the pin out\n" "$sonnet" ;;
  esac
}
check_model_pins

# CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS strips beta request fields for
# gateways that reject them, and that keeps MCP tool search off, so every MCP
# tool schema loads into each session up front; ENABLE_TOOL_SEARCH can't turn
# it back on (code.claude.com/docs/en/mcp, "Configure tool search"). It cost a
# work machine about 125K tokens a session. Like the pins above, only this
# shell's exports and the repo's settings file are visible here.
check_tool_search() {
  local settings="$DOTFILES/.claude/settings.json"
  local var=CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS
  if [ -n "${!var}" ] || grep -q "\"$var\"" "$settings" 2>/dev/null; then
    printf "  WARN  %s is set, which keeps MCP tool search off and loads every MCP tool schema up front; unset it unless a gateway rejects beta fields\n" "$var"
  else
    printf "  OK    MCP tool search is not turned off\n"
  fi
}
check_tool_search

# HQ's keep-awake file was `hold` until 2026-12-31, the name other programs read as HQ asking them to pause.
if grep -qxE '[0-9]+ (work|rest)' "$HOME/.local/state/hq/hold" 2>/dev/null; then
  rm -f "$HOME/.local/state/hq/hold"
fi

printf "\n"
node "$DOTFILES/bin/slow-steps.mjs" note install "$((SECONDS - panels_waited))" 2>/dev/null || true
finish_panel_checks
if [ "$panels_failed" = yes ]; then exit 5; fi
if [ -n "$panels_kept" ]; then
  printf "Done, all but Herdr's panels.\n"
  # Whoever waits for its turn says the last line, after any other try.
  if [ "$install_turn" != taken ]; then say_kept "$panels_kept"; exit 6; fi
  printf '%s\n' "$panels_kept" > "${DOTFILES_PANELS_KEPT:-/dev/null}" # An install from before this one may have waited for its turn.
  if [ "$panels_deferred" = yes ]; then exit 79; else exit 78; fi
fi
printf "Done.\n"
