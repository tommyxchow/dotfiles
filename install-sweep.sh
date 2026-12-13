# Prunes links from older layouts. install.sh sources this file after linking
# everything and calls sweep_managed; install-sweep.test.sh runs the same
# folder list against a throwaway HOME.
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
