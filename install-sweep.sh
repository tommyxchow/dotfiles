# Checks that run after everything is linked. install.sh sources this file
# and calls sweep_managed, then check_hook_files and check_skill_frontmatter;
# install-sweep.test.sh runs each against a throwaway HOME or skill folder.
#
# In the folders this installer manages, a link is pruned when it points into
# this repo but this run didn't link it, or when it dangles into a deleted
# dotfiles checkout. Links to anything else are not ours and stay. Expects
# DOTFILES, LINKED, HOME, and HERDR_APP_DIR to be set.

sweep() {
  local path t
  for path in "$@"; do
    [ -L "$path" ] || continue
    case "$LINKED" in *"|$path|"*) continue ;; esac
    t="$(readlink "$path")"
    if [ "${t#"$DOTFILES/"}" != "$t" ] || { [ ! -e "$path" ] && [ "${t#*dotfiles}" != "$t" ]; }; then
      rm -f "$path"
      printf "  PRUNE %s\n" "$path"
    fi
  done
}

# Hooks and bin helpers are linked one file at a time, so a hook or helper
# removed from the repo would otherwise leave a dead link behind.
sweep_managed() {
  sweep "$HOME"/.claude/* "$HOME"/.claude/skills/* "$HOME"/.claude/agents/* \
    "$HOME"/.claude/hooks/* "$HOME"/.local/bin/* "$HOME"/.agents/skills/* \
    "$HOME"/.config/opencode/* "$HOME"/.config/opencode/skills/* "$HOME"/.config/opencode/commands/* \
    "$HOME"/.config/opencode/themes/* \
    "$HOME"/.codex/* "$HERDR_APP_DIR"/mods/*/*
}

# A skill whose frontmatter doesn't parse still loads, listed by its heading
# with no description, so nothing picks it by meaning: on 12/12 a bare
# apostrophe inside uat's single-quoted description did that until someone
# noticed. Every first-party skill keeps one `key: value` per line, so this
# reads that subset strictly rather than parsing all of YAML.
# check_skill_frontmatter <SKILL.md>...: one WARN per broken file.
check_skill_frontmatter() {
  local skill name
  for skill in "$@"; do
    [ -f "$skill" ] || continue
    name="$(basename "$(dirname "$skill")")"
    awk -v q="'" -v name="$name" '
      function warn(why) { printf "  WARN  %s skill frontmatter %s\n", name, why; bad = 1; exit }
      NR == 1 { if ($0 != "---") warn("is missing; SKILL.md has to open with a --- line"); next }
      $0 == "---" { closed = 1; exit }
      {
        if (!match($0, /^[A-Za-z0-9_-]+:([ \t]|$)/)) warn("line " NR " is not a key: value line on its own")
        key = substr($0, 1, index($0, ":") - 1)
        value = substr($0, index($0, ":") + 1); sub(/^[ \t]+/, "", value); sub(/[ \t]+$/, "", value)
        if (substr(value, 1, 1) == q) {
          if (value !~ ("^" q "([^" q "]|" q q ")*" q "([ \t]+#.*)?$")) warn("line " NR " has a bare " q " inside its single-quoted " key " or no closing " q "; write one inside as " q q)
          text = substr(value, 2, length(value) - 2)
        } else if (substr(value, 1, 1) == "\"") {
          if (value !~ /^"([^"\\]|\\.)*"([ \t]+#.*)?$/) warn("line " NR " has a bare \" inside its double-quoted " key " or no closing \"")
          text = substr(value, 2, length(value) - 2)
        } else {
          if (index(value, ": ")) warn("line " NR " has \": \" in its unquoted " key "; put the value in quotes")
          text = value
        }
        if (key == "description") description = text
      }
      END {
        if (bad) exit
        if (!closed) { printf "  WARN  %s skill frontmatter has no closing --- line\n", name; exit }
        if (description == "") printf "  WARN  %s skill has no description, so it lists with no trigger words and nothing picks it by meaning\n", name
      }
    ' "$skill"
  done
}

# Every hook command skips its script when the file is missing, so a hook that
# settings still name after its script was removed or never linked does
# nothing and says nothing. This names each such script once.
check_hook_files() {
  local settings="$1" rel
  [ -f "$settings" ] || return 0
  grep -o '\$HOME/[^\\"]*' "$settings" | sort -u | while IFS= read -r rel; do
    rel="${rel#\$HOME/}"
    [ -f "$HOME/$rel" ] ||
      printf "  WARN  settings run ~/%s, which is missing, so it does nothing; link it again or drop it from .claude/settings.json\n" "$rel"
  done
}
