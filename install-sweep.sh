# Checks that run after everything is linked. install.sh sources this file
# and calls sweep_managed, then check_hook_files; install-sweep.test.sh runs
# both against a throwaway HOME.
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
    if [ "${t#"$DOTFILES"}" != "$t" ] || { [ ! -e "$path" ] && [ "${t#*dotfiles}" != "$t" ]; }; then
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
