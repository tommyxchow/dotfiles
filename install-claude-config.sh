# Sourced by install.sh. Sets keys Claude Code reads only from its own state
# file, ~/.claude.json, which no link can carry: every session rewrites that
# file, and it holds this machine's sign-in and per-project trust.
#
# set_claude_global_config <key> <json value>
#   Writes the key only when it differs, so after the first run this is a read.
#   A running session picks the new value up within seconds and keeps it when
#   it saves (tried with 2.1.352 on 2026-12-17). The write is a temp file moved
#   into place, so a session never reads half a file; a session saving in the
#   moment between jq's read and the move would lose that one save.
set_claude_global_config() {
  local key="$1" value="$2"
  local file="$HOME/.claude.json"
  local tmp

  if ! command -v jq > /dev/null 2>&1; then
    printf "  WARN  jq is missing, so %s isn't set in ~/.claude.json; install jq and rerun\n" "$key"
    return 0
  fi
  if [ ! -f "$file" ]; then
    printf "  WARN  ~/.claude.json doesn't exist yet, so %s isn't set; start Claude Code once and rerun\n" "$key"
    return 0
  fi
  if ! jq -e . "$file" > /dev/null 2>&1; then
    printf "  WARN  ~/.claude.json isn't valid JSON, so %s isn't set; left the file alone\n" "$key"
    return 0
  fi
  if jq -e --arg k "$key" --argjson v "$value" '.[$k] == $v' "$file" > /dev/null; then
    printf "  OK    ~/.claude.json %s is %s\n" "$key" "$value"
    return 0
  fi

  # mktemp makes the file readable by this user only, as the original should be.
  # -e makes jq fail on an empty read, like a session's save caught between
  # truncating the file and writing it, so an empty file never replaces it.
  # An unguarded mktemp failure would end the whole install under its set -e.
  tmp="$(mktemp "$file.XXXXXX")" || tmp=""
  if [ -n "$tmp" ] && jq -e --arg k "$key" --argjson v "$value" '.[$k] = $v' "$file" > "$tmp" && mv "$tmp" "$file"; then
    printf "  SET   ~/.claude.json %s = %s\n" "$key" "$value"
  else
    [ -z "$tmp" ] || rm -f "$tmp"
    printf "  WARN  couldn't write %s to ~/.claude.json; the file is unchanged\n" "$key"
  fi
}
