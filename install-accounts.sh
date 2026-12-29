# Sourced by install.sh, after everything is linked into ~/.claude. A second Claude account has a folder of its own, ~/.claude2, which
# `claude2` starts Claude Code with. It keeps that account's sign-in, and the rest of it is the main folder's, through links, so
# either account can carry on what the other began. docs/accounts.md says what's shared and why. Expects link, keep_bak and HOME.

# What Claude Code itself writes, shared only where the second account has none of its own. The rest always comes from the main one.
ACCOUNT_HISTORY="projects sessions plans file-history paste-cache"
ACCOUNT_PARTS="agents hooks skills plugins"

# share_with_account <name>: ~/.claude2/<name> becomes a link to the main one.
# What Claude Code wrote there is never moved: a session can be open and writing, and an install can stop halfway.
share_with_account() {
  local held name="$1" ours="$HOME/.claude/$1" theirs="$HOME/.claude2/$1"
  # Link history before either account first writes it. Never truncate a file created meanwhile.
  if [ "$name" = history.jsonl ] && [ ! -e "$ours" ] && [ ! -L "$ours" ]; then
    if ! (set -C; : > "$ours") && [ ! -f "$ours" ]; then
      printf "  WARN  %s couldn't be created, so it isn't shared\n" "$ours"
      return 0
    fi
  fi
  case " $ACCOUNT_HISTORY " in
    *" $name "*)
      if [ ! -d "$ours" ] && ! mkdir -p "$ours"; then
        printf "  WARN  %s couldn't be created, so it isn't shared\n" "$ours"
        return 0
      fi
      ;;
  esac
  if [ ! -e "$ours" ]; then
    printf "  SKIP  %s (the main account has none yet)\n" "$theirs"
    return 0
  fi
  if [ "$theirs" -ef "$ours" ]; then
    printf "  OK    %s\n" "$theirs"
    return 0
  fi
  if [ -e "$theirs" ] && [ ! -L "$theirs" ]; then
    case " $ACCOUNT_HISTORY history.jsonl " in
      *" $name "*)
        # Only one with no file anywhere in it goes, and rmdir takes only an empty folder, so nothing written meanwhile goes with it.
        if [ -d "$theirs" ] && held=$(find "$theirs" ! -type d 2>&1) && [ -z "$held" ]; then
          find "$theirs" -depth -type d -exec rmdir {} \; 2>/dev/null || true
        fi
        if [ -e "$theirs" ]; then
          printf "  NOTE  %s has its own history, so it isn't shared (docs/accounts.md)\n" "$theirs"
          return 0
        fi
        ;;
      *)
        if ! keep_bak "$theirs" || [ -e "$theirs.bak" ] || ! mv "$theirs" "$theirs.bak"; then
          printf "  WARN  %s is in use, so it isn't shared yet; close the sessions on that account and rerun\n" "$theirs"
          return 0
        fi
        printf "  BAK   %s.bak\n" "$theirs"
        ;;
    esac
  fi
  # A link that leads somewhere else is replaced. Without -f, a file that came back is never written over.
  [ ! -L "$theirs" ] || rm "$theirs"
  if ln -s "$ours" "$theirs" && [ "$theirs" -ef "$ours" ]; then
    printf "  LINK  %s -> %s\n" "$theirs" "$ours"
  else
    # A folder that came back at that moment gets the link inside it instead.
    [ ! -L "$theirs/$name" ] || rm "$theirs/$name"
    printf "  WARN  %s couldn't be linked; close the sessions on that account and rerun\n" "$theirs"
  fi
}

link_second_account() {
  local name
  if [ ! -d "$HOME/.claude2" ]; then
    printf "  SKIP  a second Claude account (only for a personal computer with two: docs/accounts.md)\n"
    return 0
  fi
  link "bin/claude2" "$HOME/.local/bin/claude2"
  [ "${WINDOWS:-}" != 1 ] || link "bin/claude2.ps1" "$HOME/.local/bin/claude2.ps1"
  # Straight to the repo, as the main folder's are, since a program that saves over a link follows only one.
  for name in settings.json CLAUDE.md statusline-command.sh references; do
    link ".claude/$name" "$HOME/.claude2/$name"
  done
  for name in $ACCOUNT_PARTS $ACCOUNT_HISTORY history.jsonl; do
    share_with_account "$name"
  done
}
