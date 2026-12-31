# Sourced by install.sh. Keeps what's marked personal only in outside-tools.txt from being suggested or set up on a work copy of
# this repo. bin/work-tools.mjs is the other half: it checks what a sync brings in. Expects DOTFILES and HOME.

# is_work_copy: true unless this looks like home, since a wrong yes only leaves a tool out and a wrong no can send work's data
# to a company nobody approved. At home every address this clone fetches from or pushes to is this repo on github.com itself. An
# SSH alias, a mirror, a second remote, no remote at all, the leak check's list of work names, or picks for work in the repo
# each make it a work copy. What it can't tell from home is a plain clone of the public repo on a work computer that has
# neither file yet: the first sync writes the picks, which settles it.
is_work_copy() {
  local urls url names name
  [ ! -e "$DOTFILES/work-tools.txt" ] || return 0
  [ ! -e "$HOME/.config/leak-check/denylist.txt" ] || return 0
  # With the machine's own rewrites applied, so a company's mirror shows as what it is. A cloud session has a proxy of its own
  # in GitHub's place, so there it's the address as it was written.
  if [ "${CLAUDE_CODE_REMOTE:-}" = true ]; then
    urls="$(git -C "$DOTFILES" config --get-regexp '^remote\..*\.(url|pushurl)$' 2>/dev/null | sed 's/^[^ ]* //')"
  else
    names="$(git -C "$DOTFILES" remote 2>/dev/null)" || return 0
    # A remote's name has no spaces in it.
    urls="$(for name in $names; do
      git -C "$DOTFILES" remote get-url --all "$name" 2>/dev/null || echo unreadable
      git -C "$DOTFILES" remote get-url --push --all "$name" 2>/dev/null || echo unreadable
    done)"
  fi
  [ -n "$urls" ] || return 0
  while IFS= read -r url; do
    printf '%s\n' "$url" | grep -qiE '^(https://([^/@]+@)?github\.com/|(ssh://)?git@(ssh\.)?github\.com(:[0-9]+/|[:/]))tommyxchow/dotfiles(\.git)?/?$' || return 0
  done <<URLS
$urls
URLS
  return 1
}

# left_out <tool>: true when nothing here may suggest it or set it up. At home that's never. On a work copy it's one that's
# personal only, or that the list doesn't have, unless work-tools.txt has a "fine" for the row as it is now. An "out" there wins
# over everything.
left_out() {
  local row
  is_work_copy || return 1
  row="$(awk -F'|' -v name="$1" '$1 == name { sub(/\r$/, ""); print; exit }' "$DOTFILES/outside-tools.txt" 2>/dev/null)" || true
  if [ -f "$DOTFILES/work-tools.txt" ]; then
    if tr -d '\r' < "$DOTFILES/work-tools.txt" | awk -F'|' -v name="$1" '$1 == "out" && $2 == name { found = 1 } END { exit !found }'; then return 0; fi
    if [ -n "$row" ] && tr -d '\r' < "$DOTFILES/work-tools.txt" | grep -xF -- "fine|$row" > /dev/null; then return 1; fi
  fi
  case "$row" in "$1|open|"*) return 1 ;; esac
  return 0
}

# check_work_tools: on a work copy, a line for each tool that's on the computer and shouldn't be. It only reports.
check_work_tools() {
  is_work_copy || return 0
  if ! command -v node > /dev/null 2>&1; then
    printf "  NOTE  node is missing, so nothing looked for personal-only tools on this computer\n"
    return 0
  fi
  node "$DOTFILES/bin/work-tools.mjs" look --brief "$DOTFILES/work-tools.txt" ||
    printf "  WARN  the look for personal-only tools on this computer couldn't run\n"
}
