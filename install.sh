#!/usr/bin/env bash
# Dotfiles installer: links files from this repo into their real locations.
# One script for macOS, Linux, and Windows under Git Bash. Windows needs
# Developer Mode (Settings > System > For developers) so an unelevated shell
# can create symlinks; the installer stops with that hint when it cannot.
# Usage: ./install.sh
set -e

DOTFILES="$(cd "$(dirname "$0")" && pwd -P)"
WINDOWS=0

case "$(uname -s)" in
  Darwin)
    VSCODE_USER="$HOME/Library/Application Support/Code/User"
    CURSOR_USER="$HOME/Library/Application Support/Cursor/User"
    ;;
  Linux)
    VSCODE_USER="$HOME/.config/Code/User"
    CURSOR_USER="$HOME/.config/Cursor/User"
    ;;
  MINGW*|MSYS*|CYGWIN*)
    WINDOWS=1
    # Git Bash copies the file when asked for a symlink unless told otherwise.
    # nativestrict makes ln -s create a real NTFS symlink, and fail rather
    # than copy when Windows refuses.
    export MSYS=winsymlinks:nativestrict
    appdata="$(cygpath -u "$APPDATA")"
    VSCODE_USER="$appdata/Code/User"
    CURSOR_USER="$appdata/Cursor/User"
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
  mkdir -p "$(dirname "$target")"

  if [ -L "$target" ] && [ "$(readlink "$target")" = "$src" ]; then
    printf "  OK    %s\n" "$target"
    clean_bak "$src" "$target"
    return
  fi

  if [ -e "$target" ] && [ ! -L "$target" ]; then
    mv "$target" "$target.bak"
    printf "  BAK   %s -> %s\n" "$target" "$target.bak"
  fi

  ln -sfn "$src" "$target"
  printf "  LINK  %s -> %s\n" "$target" "$rel"
  clean_bak "$src" "$target"
}

link "git/.gitconfig"                "$HOME/.gitconfig"
link "git/ignore"                    "$HOME/.config/git/ignore"
link "vscode/settings.json"          "$VSCODE_USER/settings.json"
link "vscode/keybindings.json"       "$VSCODE_USER/keybindings.json"
link "vscode/settings.json"          "$CURSOR_USER/settings.json"
link "vscode/keybindings.json"       "$CURSOR_USER/keybindings.json"
if [ "$WINDOWS" = 1 ]; then
  printf "  SKIP  ghostty/config (macOS and Linux only)\n"
else
  link "ghostty/config"              "$HOME/.config/ghostty/config"
fi
link ".claude/settings.json"         "$HOME/.claude/settings.json"
link ".claude/CLAUDE.md"             "$HOME/.claude/CLAUDE.md"
link ".claude/CLAUDE.md"             "$HOME/.config/opencode/AGENTS.md"
link ".claude/statusline-command.sh" "$HOME/.claude/statusline-command.sh"
link ".claude/references"            "$HOME/.claude/references"
link "CLAUDE.md"                     "$DOTFILES/AGENTS.md"
link "opencode/cli.json"             "$HOME/.config/opencode/cli.json"
link "opencode/tc-context"           "$HOME/.config/opencode/tc-context"

# Agent helpers on PATH. ~/.local/bin is on PATH by default on most Linux
# shells and on none of macOS zsh or Git Bash, so warn with the line to add
# rather than editing a shell profile this repo does not own.
link "bin/wait-for"                  "$HOME/.local/bin/wait-for"
link "bin/token-spend.mjs"           "$HOME/.local/bin/token-spend"
link "bin/leak-check.mjs"            "$HOME/.local/bin/leak-check"
case ":$PATH:" in
  *":$HOME/.local/bin:"*) printf "  OK    ~/.local/bin on PATH\n" ;;
  *) printf "  WARN  ~/.local/bin not on PATH; add export PATH=\"\$HOME/.local/bin:\$PATH\" to your shell profile so wait-for, token-spend, and leak-check resolve\n" ;;
esac

for skill_dir in "$DOTFILES"/plugins/tc/skills/*/; do
  [ -d "$skill_dir" ] || continue
  name="$(basename "$skill_dir")"
  link "plugins/tc/skills/$name" "$HOME/.claude/skills/$name"
done

# Claude Code agent definitions. Linked one file at a time, so agents made on
# this machine can sit in the same folder.
for agent in "$DOTFILES"/.claude/agents/*.md; do
  [ -f "$agent" ] || continue
  name="$(basename "$agent")"
  link ".claude/agents/$name" "$HOME/.claude/agents/$name"
done

# Claude Code hook scripts that .claude/settings.json runs, and the jq programs
# they read from beside them. Linked one file at a time, so hooks made on this
# machine can sit in the same folder, and tests stay in the repo.
for hook in "$DOTFILES"/.claude/hooks/*.sh "$DOTFILES"/.claude/hooks/*.jq; do
  [ -f "$hook" ] || continue
  name="$(basename "$hook")"
  case "$name" in *.test.sh) continue ;; esac
  link ".claude/hooks/$name" "$HOME/.claude/hooks/$name"
done

# This repo's own git hooks: pre-commit stops a commit that grows the global
# file past its budget, and pre-push stops a push to the public repo that
# leak-check flags. They go in whatever hooks folder git uses for this
# checkout, which its worktrees share, but only when that folder is inside this
# repo's .git: a machine-wide core.hooksPath, like a work machine's secret
# scanner, would otherwise lose its own hooks for every repo. hook-target.sh
# decides, and prints the outside folder when it says no.
link_repo_hooks() {
  local hooks outside
  if hooks="$(bash "$DOTFILES/git/hooks/hook-target.sh" "$DOTFILES" 2>/dev/null)"; then
    link "git/hooks/pre-commit" "$hooks/pre-commit"
    link "git/hooks/pre-push" "$hooks/pre-push"
  else
    outside="$(bash "$DOTFILES/git/hooks/hook-target.sh" "$DOTFILES" 2>&1 >/dev/null)"
    printf "  WARN  git uses a hooks folder outside this repo (%s), so the budget and leak hooks aren't linked; call git/hooks/pre-commit and git/hooks/pre-push from that folder's hooks\n" "$outside"
  fi
}
link_repo_hooks

# The Herdr desktop app's sidebar mods. Copied, not linked, because the app
# reloads a mod only when a file in its own folder changes; badge.mjs is
# linked, since node reads it fresh each run.
HERDR_APP_DIR="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
# Only tc-side runs the badge script; the sweep below prunes links an older run
# left in the other mod folders.
link_herdr_badge() {
  if [ "$1" = tc-side ]; then
    link "herdr-app/badge.mjs" "$HERDR_APP_DIR/mods/$1/badge.mjs"
  fi
}
# Copies one mod file to where the app reads it; $3 names its source in the COPY line.
copy_herdr_file() {
  # A link from an earlier run would make cp write through it into the repo.
  [ -L "$2" ] && rm -f "$2"
  if cmp -s "$1" "$2"; then
    printf "  OK    %s\n" "$2"
  else
    cp "$1" "$2"
    printf "  COPY  %s -> %s\n" "$2" "$3"
  fi
}
# The herdr-app/shared files the mod folder $1 imports, directly or through
# another shared file, one name per line.
herdr_shared_imports() {
  local src file wanted="" grew=1
  while [ "$grew" = 1 ]; do
    grew=0
    for src in "$DOTFILES"/herdr-app/shared/*.js; do
      file="$(basename "$src")"
      case " $wanted " in *" $file "*) continue ;; esac
      if grep -qF "\"./shared/$file\"" "$1"/*.js ||
        { [ -n "$wanted" ] && (cd "$DOTFILES/herdr-app/shared" && grep -qF "\"./$file\"" $wanted); }; then
        wanted="$wanted $file"
        grew=1
      fi
    done
  done
  printf '%s\n' $wanted
}
# Herdr's own check on the installed mod $1: a load or render error, or any
# warning it prints, like a timer it reports as stranded, is a WARN here.
check_herdr_mod() {
  local out line
  if ! out="$(herdr-app check "$HERDR_APP_DIR/mods/$1" 2>&1)"; then
    printf "  WARN  herdr-app check failed on %s:\n" "$1"
    printf '%s\n' "$out" | tr -d '\r' | grep -v '^$' | sed 's/^/          /'
    return
  fi
  printf '%s\n' "$out" | tr -d '\r' | grep 'WARN' | while IFS= read -r line; do
    printf "  WARN  herdr-app check on %s: %s\n" "$1" "${line#WARN  }"
  done
}
# True when version $1 sorts before $2. An unknown version is never older.
version_older() {
  [ -n "$1" ] && [ -n "$2" ] && [ "$1" != "$2" ] &&
    [ "$(printf '%s\n%s\n' "$1" "$2" | sort -V | head -n 1)" = "$1" ]
}
copy_herdr_app_mods() {
  local dir name file src target shared app_version mod_version held=""
  if ! command -v herdr-app >/dev/null 2>&1; then
    printf "  SKIP  herdr-app mods (herdr-app not on PATH)\n"
    # Still repoint the badge link in tc-side's folder if an earlier run made it, so
    # an old link into a deleted path gets fixed and the sweep below keeps it.
    for dir in "$DOTFILES"/herdr-app/mods/*/; do
      [ -f "${dir}mod.json" ] || continue
      name="$(basename "$dir")"
      [ -d "$HERDR_APP_DIR/mods/$name" ] || continue
      link_herdr_badge "$name"
    done
    return
  fi
  app_version="$(herdr-app --version 2>/dev/null | tr -d '\r' | awk '{print $NF}')"
  for dir in "$DOTFILES"/herdr-app/mods/*/; do
    # A mod deleted from the repo can leave its gitignored typings behind.
    [ -f "${dir}mod.json" ] || continue
    name="$(basename "$dir")"
    mod_version="$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "${dir}mod.json")"
    # A copy uses what Herdr added up to the version it was ported from, so an
    # older app can't load it. What is installed stays until Herdr updates,
    # and a mod that was never installed gets no folder, which the app would
    # report as a mod without a main.js.
    if version_older "$app_version" "$mod_version"; then
      if [ -f "$HERDR_APP_DIR/mods/$name/main.js" ]; then
        printf "  WARN  %s is ported from Herdr %s and this app is %s; update Herdr and re-run (kept the installed copy)\n" "$name" "$mod_version" "$app_version"
        link_herdr_badge "$name"
      else
        printf "  WARN  %s is ported from Herdr %s and this app is %s; update Herdr and re-run (not installed)\n" "$name" "$mod_version" "$app_version"
      fi
      held="$held $name"
      continue
    fi
    mkdir -p "$HERDR_APP_DIR/mods/$name"
    if version_older "$mod_version" "$app_version"; then
      printf "  NOTE  %s is ported from Herdr %s and this app is %s; docs/resync.md says how to port\n" "$name" "$mod_version" "$app_version"
    fi
    # The helpers the mods share go into each one's shared/ folder, since the app
    # refuses a mod's import from outside its own folder. Only the ones it imports,
    # since the app reloads a mod when any file in its folder changes, and before
    # the mod's own files, so a new import never loads ahead of its file.
    shared="$(herdr_shared_imports "$DOTFILES/herdr-app/mods/$name")"
    for file in $shared; do
      mkdir -p "$HERDR_APP_DIR/mods/$name/shared"
      copy_herdr_file "$DOTFILES/herdr-app/shared/$file" "$HERDR_APP_DIR/mods/$name/shared/$file" "herdr-app/shared/$file"
    done
    # One the mod stopped importing would otherwise sit there unupdated.
    for target in "$HERDR_APP_DIR/mods/$name/shared"/*.js; do
      [ -f "$target" ] || continue
      case " $(echo $shared) " in *" $(basename "$target") "*) continue ;; esac
      rm -f "$target"
      printf "  PRUNE %s (no longer imported)\n" "$target"
    done
    # Every file the mod loads; its Node tests stay in the repo.
    for src in "$DOTFILES/herdr-app/mods/$name"/*; do
      file="$(basename "$src")"
      case "$file" in *.test.*) continue ;; esac
      copy_herdr_file "$src" "$HERDR_APP_DIR/mods/$name/$file" "herdr-app/mods/$name/$file"
    done
    # tc-changes' own copy of the fade, before it moved to shared/.
    if [ "$name" = tc-changes ] && [ -f "$HERDR_APP_DIR/mods/$name/fade.js" ]; then
      rm -f "$HERDR_APP_DIR/mods/$name/fade.js"
      printf "  PRUNE %s (moved to shared/)\n" "$HERDR_APP_DIR/mods/$name/fade.js"
    fi
    link_herdr_badge "$name"
    check_herdr_mod "$name"
  done
  # Themes are copied like the mods; a linked theme reloading is untested.
  mkdir -p "$HERDR_APP_DIR/themes"
  for src in "$DOTFILES"/herdr-app/themes/*.json; do
    name="$(basename "$src")"
    target="$HERDR_APP_DIR/themes/$name"
    if cmp -s "$src" "$target"; then
      printf "  OK    %s\n" "$target"
    else
      cp "$src" "$target"
      printf "  COPY  %s -> herdr-app/themes/%s\n" "$target" "$name"
    fi
  done
  # Under set -e an unguarded node failure would end the whole install here.
  if command -v node >/dev/null 2>&1 && ! node "$DOTFILES/herdr-app/check-themes.mjs" "$HERDR_APP_DIR" "$app_version" "$DOTFILES"/herdr-app/themes/*.json; then
    printf "  WARN  herdr-app themes not checked: check-themes.mjs failed\n"
  fi
  write_herdr_app_layout "$app_version" "$held"
}
# The tc layout is the app's own main layout with our mods in its places, built
# fresh each run so Herdr's layout changes arrive with its updates. It names
# every mod above, so it waits while one is held back. The mods it replaced go
# only after the layout stops naming them, and only by name, since a mod
# duplicated in Herdr, like tc-side-copy, is the person's own.
write_herdr_app_layout() {
  local app_version="$1" held="$2" dir name
  local main="$HERDR_APP_DIR/layouts/main.json" target="$HERDR_APP_DIR/layouts/tc.json"
  if [ -n "$held" ]; then
    printf "  SKIP  herdr-app tc layout (waits for%s, see the WARN above)\n" "$held"
    return
  fi
  if [ ! -f "$main" ]; then
    printf "  WARN  herdr-app tc layout not written: %s is missing; open Herdr once and re-run\n" "$main"
    return
  fi
  if ! command -v node >/dev/null 2>&1; then
    printf "  WARN  herdr-app tc layout not written: node is not on PATH\n"
    return
  fi
  if ! node "$DOTFILES/herdr-app/make-layout.mjs" "$main" "$app_version" > "$target.new"; then
    rm -f "$target.new"
    printf "  WARN  herdr-app tc layout not written: make-layout.mjs failed on %s\n" "$main"
    return
  fi
  if cmp -s "$target.new" "$target"; then
    rm -f "$target.new"
    printf "  OK    %s\n" "$target"
  else
    mv "$target.new" "$target"
    printf "  WRITE %s (from main.json, Herdr %s)\n" "$target" "$app_version"
  fi
  for name in tc-agents tc-spaces; do
    dir="$HERDR_APP_DIR/mods/$name"
    [ -d "$dir" ] || continue
    rm -rf "$dir"
    printf "  PRUNE %s (replaced by tc-side)\n" "$dir"
  done
}
copy_herdr_app_mods

# Links from older layouts: in the folders this installer manages, anything
# that points into this repo but was not linked above, plus dangling links
# left by a deleted dotfiles checkout. Links to anything else are not ours.
sweep() {
  local path t
  for path in "$@"; do
    [ -L "$path" ] || continue
    case "$LINKED" in *"|$path|"*) continue ;; esac
    t="$(readlink "$path")"
    if [ "${t#"$DOTFILES"}" != "$t" ] || { [ ! -e "$path" ] && [ "${t#*dotfiles}" != "$t" ]; }; then
      rm -f "$path"
      printf "  PRUNE %s\n" "$path"
    fi
  done
}
sweep "$HOME"/.claude/* "$HOME"/.claude/skills/* "$HOME"/.claude/agents/* "$HOME"/.agents/skills/* \
  "$HOME"/.config/opencode/* "$HOME"/.config/opencode/skills/* "$HOME"/.config/opencode/commands/* \
  "$HOME"/.codex/* "$HERDR_APP_DIR"/mods/*/*
for dir in "$HOME/.agents/skills" "$HOME/.agents" "$HOME/.config/opencode/skills" "$HOME/.config/opencode/commands"; do
  rmdir "$dir" 2>/dev/null || true
done

# An earlier installer generated this folder for Cursor. Remove it only when
# its manifest is exactly the one that installer wrote.
prune_cursor_plugin() {
  local dest="$HOME/.cursor/plugins/local/tc"
  local manifest="$dest/.cursor-plugin/plugin.json"
  local generated='{"name":"tc","description":"Personal global instructions from dotfiles"}'
  [ -f "$manifest" ] || return 0
  if [ "$(tr -d '\r\n' < "$manifest")" = "$generated" ]; then
    rm -rf "$dest"
    printf "  PRUNE %s\n" "$dest"
  fi
}
prune_cursor_plugin

# The typescript-lsp Claude Code plugin starts this server from PATH and
# fails without a message when it is missing.
check_typescript_lsp() {
  if command -v typescript-language-server >/dev/null 2>&1; then
    printf "  OK    typescript-language-server on PATH\n"
  else
    printf "  WARN  typescript-language-server not on PATH; run pnpm add -g typescript-language-server typescript\n"
  fi
}
check_typescript_lsp

# The Agent Skills spec caps description at 1024 characters and Claude Code
# allows more, so an over-cap description passes here and only misbehaves in
# the other harnesses reading the same files.
check_skill_descriptions() {
  local over=0
  local skill name desc len
  for skill in "$DOTFILES"/plugins/tc/skills/*/SKILL.md; do
    [ -f "$skill" ] || continue
    name="$(basename "$(dirname "$skill")")"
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
    len="$(printf '%s' "$desc" | wc -c | tr -d ' ')"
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
# file is followed worse, so growth past the budget has to be a decision
# rather than drift. .claude/references/instruction-files.md says how the
# budget is met. Raise the number only on purpose.
GLOBAL_FILE_BUDGET=52000
check_global_file_size() {
  local src="$DOTFILES/.claude/CLAUDE.md"
  local len
  [ -f "$src" ] || return 0
  len="$(wc -c < "$src" | tr -d ' ')"
  if [ "$len" -gt "$GLOBAL_FILE_BUDGET" ]; then
    printf "  WARN  .claude/CLAUDE.md is %s bytes, over its %s budget; move a procedure into a skill or cut a duplicate\n" "$len" "$GLOBAL_FILE_BUDGET"
  else
    printf "  OK    .claude/CLAUDE.md is within its %s-byte budget (%s bytes)\n" "$GLOBAL_FILE_BUDGET" "$len"
  fi
}
check_global_file_size

# Claude Code keeps only the first 5K tokens of a loaded skill through a
# compaction, and hq runs for days, so its core has to fit inside that or the
# rules past the cut drop out unseen. 18,000 bytes is about 5K tokens of this
# prose. A rule that doesn't fit moves to the reference for its moment.
HQ_CORE_BUDGET=18000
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
  for ref in $(grep -rhoE '~/\.claude/references/[A-Za-z0-9._-]+' "$DOTFILES/.claude/CLAUDE.md" "$DOTFILES/plugins/tc/skills" | sort -u); do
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

# On Amazon Bedrock and Google Cloud's Agent Platform the sonnet and haiku
# aliases resolve to older models than the Anthropic API gives, so lookups and
# cheap workers would quietly run on them. The ids differ per provider, so
# each machine pins its own, in its environment or in the env block of its
# settings file. A session that runs this script passes on whatever its
# settings files set, managed ones included; a bare shell only shows its own
# exports, so no line there doesn't mean pinned.
check_model_pins() {
  local settings="$DOTFILES/.claude/settings.json"
  local provider="" missing="" var
  for var in CLAUDE_CODE_USE_BEDROCK CLAUDE_CODE_USE_VERTEX; do
    if [ -n "${!var}" ] || grep -q "\"$var\"" "$settings" 2>/dev/null; then
      provider="$var"
    fi
  done
  [ -n "$provider" ] || return 0
  for var in ANTHROPIC_DEFAULT_SONNET_MODEL ANTHROPIC_DEFAULT_HAIKU_MODEL; do
    if [ -z "${!var}" ] && ! grep -q "\"$var\"" "$settings" 2>/dev/null; then
      missing="$missing $var"
    fi
  done
  if [ -n "$missing" ]; then
    printf "  WARN  %s is set without%s; sonnet and haiku resolve to older models there, so pin each to the newest id your provider lists\n" "$provider" "$missing"
  else
    printf "  OK    sonnet and haiku are pinned for %s\n" "$provider"
  fi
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

printf "\n"
printf "Done.\n"
