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
case ":$PATH:" in
  *":$HOME/.local/bin:"*) printf "  OK    ~/.local/bin on PATH\n" ;;
  *) printf "  WARN  ~/.local/bin not on PATH; add export PATH=\"\$HOME/.local/bin:\$PATH\" to your shell profile so wait-for resolves\n" ;;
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

# Claude Code hook scripts that .claude/settings.json runs. Linked one file at
# a time, so hooks made on this machine can sit in the same folder, and tests
# stay in the repo.
for hook in "$DOTFILES"/.claude/hooks/*.sh; do
  [ -f "$hook" ] || continue
  name="$(basename "$hook")"
  case "$name" in *.test.sh) continue ;; esac
  link ".claude/hooks/$name" "$HOME/.claude/hooks/$name"
done

# The Herdr desktop app's sidebar mods. Copied, not linked, because the app
# reloads a mod only when a file in its own folder changes; badge.mjs is
# linked, since node reads it fresh each run.
HERDR_APP_DIR="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
# True when version $1 sorts before $2. An unknown version is never older.
version_older() {
  [ -n "$1" ] && [ -n "$2" ] && [ "$1" != "$2" ] &&
    [ "$(printf '%s\n%s\n' "$1" "$2" | sort -V | head -n 1)" = "$1" ]
}
copy_herdr_app_mods() {
  local dir name file src target app_version mod_version
  if ! command -v herdr-app >/dev/null 2>&1; then
    printf "  SKIP  herdr-app mods (herdr-app not on PATH)\n"
    # Still repoint the badge link in each mod folder an earlier run made, so an
    # old link into a deleted path gets fixed and the sweep below keeps it.
    for dir in "$DOTFILES"/herdr-app/mods/*/; do
      name="$(basename "$dir")"
      [ -d "$HERDR_APP_DIR/mods/$name" ] || continue
      link "herdr-app/badge.mjs" "$HERDR_APP_DIR/mods/$name/badge.mjs"
    done
    return
  fi
  app_version="$(herdr-app --version 2>/dev/null | tr -d '\r' | awk '{print $NF}')"
  for dir in "$DOTFILES"/herdr-app/mods/*/; do
    name="$(basename "$dir")"
    mod_version="$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "${dir}mod.json")"
    # A copy uses what Herdr added up to the version it was ported from, so an
    # older app can't load it. What is installed stays until Herdr updates,
    # and a mod that was never installed gets no folder, which the app would
    # report as a mod without a main.js.
    if version_older "$app_version" "$mod_version"; then
      if [ -f "$HERDR_APP_DIR/mods/$name/main.js" ]; then
        printf "  WARN  %s is ported from Herdr %s and this app is %s; update Herdr and re-run (kept the installed copy)\n" "$name" "$mod_version" "$app_version"
        link "herdr-app/badge.mjs" "$HERDR_APP_DIR/mods/$name/badge.mjs"
      else
        printf "  WARN  %s is ported from Herdr %s and this app is %s; update Herdr and re-run (not installed)\n" "$name" "$mod_version" "$app_version"
      fi
      continue
    fi
    mkdir -p "$HERDR_APP_DIR/mods/$name"
    if version_older "$mod_version" "$app_version"; then
      printf "  NOTE  %s is ported from Herdr %s and this app is %s; docs/resync.md says how to port\n" "$name" "$mod_version" "$app_version"
    fi
    for file in main.js mod.json; do
      src="$DOTFILES/herdr-app/mods/$name/$file"
      target="$HERDR_APP_DIR/mods/$name/$file"
      # A link from an earlier run would make cp write through it into the repo.
      [ -L "$target" ] && rm -f "$target"
      if cmp -s "$src" "$target"; then
        printf "  OK    %s\n" "$target"
      else
        cp "$src" "$target"
        printf "  COPY  %s -> herdr-app/mods/%s/%s\n" "$target" "$name" "$file"
      fi
    done
    link "herdr-app/badge.mjs" "$HERDR_APP_DIR/mods/$name/badge.mjs"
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

# Cursor loads a symlinked local plugin only when it points inside
# ~/.cursor/plugins/local, and the rule file needs alwaysApply frontmatter
# that .claude/CLAUDE.md does not carry. Write a real
# directory under ~/.cursor/plugins/local and copy CLAUDE.md into an
# alwaysApply rule. Re-run the installer after editing .claude/CLAUDE.md, then
# Developer: Reload Window. Do not put a description on the rule; Cursor has
# mapped alwaysApply + description to agent-requestable.
write_cursor_plugin() {
  local src="$DOTFILES/.claude/CLAUDE.md"
  local dest="$HOME/.cursor/plugins/local/tc"
  local manifest="$dest/.cursor-plugin/plugin.json"
  local rule="$dest/rules/global.mdc"
  local tmp

  if [ ! -f "$src" ]; then
    printf "  SKIP  .claude/CLAUDE.md (not in repo)\n"
    return
  fi

  mkdir -p "$dest/.cursor-plugin" "$dest/rules"
  local desired_manifest='{"name":"tc","description":"Personal global instructions from dotfiles"}'
  if [ "$(cat "$manifest" 2>/dev/null | tr -d '\n')" != "$desired_manifest" ]; then
    printf '%s\n' "$desired_manifest" > "$manifest"
  fi

  tmp="$(mktemp)"
  printf '%s\n' '---' 'alwaysApply: true' '---' '' > "$tmp"
  cat "$src" >> "$tmp"
  if [ -f "$rule" ] && cmp -s "$tmp" "$rule"; then
    rm -f "$tmp"
    printf "  OK    %s\n" "$rule"
    return
  fi
  mv "$tmp" "$rule"
  printf "  WRITE %s\n" "$rule"
}
write_cursor_plugin

# Grok Build reads ~/.grok/config.toml and writes runtime state back into it
# (marketplace bookkeeping, pinned sessions), so it is never symlinked. Seed a
# missing config from grok/config.toml; otherwise patch only the keys we set
# in place, leaving everything Grok wrote untouched.
grok_toml_set() { # file section key value
  local file="$1" sec="$2" key="$3" val="$4"
  local tmp
  tmp="$(mktemp)"
  awk -v want="[$sec]" -v key="$key" -v val="$val" \
      -v pat="^[[:space:]]*${key}[[:space:]]*=" '
    BEGIN { insec = 0; seen = 0; done = 0; last = "x" }
    function emit(s) { print s; last = s }
    insec && /^\[/ && !done { emit(key " = " val); done = 1 }
    {
      if (!seen && $0 == want) { seen = 1; insec = 1; emit($0); next }
      if (insec && !done && $0 ~ pat) {
        cur = $0
        sub(/^[^=]*=[[:space:]]*/, "", cur)
        gsub(/[[:space:]]/, "", cur)
        wnt = val
        gsub(/[[:space:]]/, "", wnt)
        if (cur == wnt) emit($0)
        else emit(key " = " val)
        done = 1
        next
      }
      emit($0)
    }
    END {
      if (!seen) {
        if (last != "") print ""
        print want
        print key " = " val
      } else if (!done) {
        print key " = " val
      }
    }
  ' "$file" > "$tmp"
  if cmp -s "$tmp" "$file"; then
    rm -f "$tmp"
    return 1
  fi
  mv "$tmp" "$file"
  return 0
}

write_grok_config() {
  local seed="$DOTFILES/grok/config.toml"
  local dest="$HOME/.grok/config.toml"

  if [ ! -f "$seed" ]; then
    printf "  SKIP  grok/config.toml (not in repo)\n"
    return
  fi
  if [ ! -d "$HOME/.grok" ]; then
    printf "  SKIP  %s (no ~/.grok)\n" "$dest"
    return
  fi
  if [ ! -f "$dest" ]; then
    cp "$seed" "$dest"
    printf "  SEED  %s\n" "$dest"
    return
  fi

  local changed=0
  grok_toml_set "$dest" memory enabled true && changed=1
  grok_toml_set "$dest" features lsp_tools true && changed=1
  grok_toml_set "$dest" features two_pass_compaction true && changed=1
  grok_toml_set "$dest" ui theme '"auto"' && changed=1
  grok_toml_set "$dest" ui auto_dark_theme '"oscura-midnight"' && changed=1
  grok_toml_set "$dest" models default_reasoning_effort '"high"' && changed=1
  if [ "$changed" = 1 ]; then
    printf "  PATCH %s\n" "$dest"
  else
    printf "  OK    %s\n" "$dest"
  fi
}
write_grok_config

# Seed user-scoped LSP definitions once and leave an existing file alone. The
# repo file names the bare binary; a Windows npm-style install exposes a .cmd
# shim instead, so that one field is rewritten on seed there.
write_grok_lsp() {
  local seed="$DOTFILES/grok/lsp.json"
  local dest="$HOME/.grok/lsp.json"

  if [ ! -f "$seed" ]; then
    printf "  SKIP  grok/lsp.json (not in repo)\n"
    return
  fi
  if [ ! -d "$HOME/.grok" ]; then
    printf "  SKIP  %s (no ~/.grok)\n" "$dest"
    return
  fi
  if [ ! -f "$dest" ]; then
    if [ "$WINDOWS" = 1 ]; then
      sed 's/"typescript-language-server"/"typescript-language-server.cmd"/' "$seed" > "$dest"
    else
      cp "$seed" "$dest"
    fi
    printf "  SEED  %s\n" "$dest"
  else
    printf "  OK    %s\n" "$dest"
  fi
  if command -v typescript-language-server >/dev/null 2>&1; then
    printf "  OK    typescript-language-server on PATH\n"
  else
    printf "  WARN  typescript-language-server not on PATH; run pnpm add -g typescript-language-server typescript\n"
  fi
}
write_grok_lsp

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

printf "\n"
printf "Done.\n"
