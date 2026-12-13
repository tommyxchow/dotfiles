#!/usr/bin/env bash
# Tests for install-sweep.sh. Run: bash install-sweep.test.sh
# Plants links in a throwaway HOME, runs sweep_managed with a fake repo, and
# checks which links it prunes and which it leaves alone.
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failed=0
# Real NTFS symlinks on Windows, as install.sh makes them, so a link to a
# missing file stays a link instead of failing or becoming a copy.
export MSYS=winsymlinks:nativestrict

HOME="$tmp/home"
DOTFILES="$tmp/dotfiles"
HERDR_APP_DIR="$HOME/.config/herdr-app"
. "$here/install-sweep.sh"

mkdir -p "$DOTFILES/.claude/hooks" "$DOTFILES/bin" "$tmp/elsewhere" \
  "$HOME/.claude/hooks" "$HOME/.claude/skills" "$HOME/.claude/agents" "$HOME/.local/bin"
printf 'x\n' > "$DOTFILES/.claude/hooks/push-guard.sh"
printf 'x\n' > "$DOTFILES/bin/wait-for"
printf 'x\n' > "$tmp/elsewhere/my-hook.sh"

# plant <link> <target>: the target may be missing, which is the point.
plant() { ln -s "$2" "$1" 2>/dev/null || { echo "FAIL  could not plant $1"; failed=1; }; }

# Removed from the repo, so their links dangle into it.
plant "$HOME/.claude/hooks/old-guard.sh" "$DOTFILES/.claude/hooks/old-guard.sh"
plant "$HOME/.local/bin/old-tool"         "$DOTFILES/bin/old-tool"
plant "$HOME/.claude/skills/gone"         "$DOTFILES/plugins/tc/skills/gone"
plant "$HOME/.claude/agents/old.md"       "$DOTFILES/.claude/agents/old.md"
# Left by a dotfiles checkout that was deleted.
plant "$HOME/.local/bin/stale"            "$tmp/old-dotfiles/bin/stale"
# Linked by this run, made on this machine, or dangling into something else.
plant "$HOME/.claude/hooks/push-guard.sh" "$DOTFILES/.claude/hooks/push-guard.sh"
plant "$HOME/.local/bin/wait-for"         "$DOTFILES/bin/wait-for"
plant "$HOME/.claude/hooks/my-hook.sh"    "$tmp/elsewhere/my-hook.sh"
plant "$HOME/.local/bin/other-missing"    "$tmp/elsewhere/missing"

LINKED="|$HOME/.claude/hooks/push-guard.sh|$HOME/.local/bin/wait-for|"
out="$(sweep_managed 2>&1)"

expect_pruned() {
  if [ -L "$1" ]; then echo "FAIL  $2: $1 is still there"; failed=1; fi
  case "$out" in
    *"PRUNE $1"*) ;;
    *) echo "FAIL  $2: no PRUNE line for $1, got: $out"; failed=1 ;;
  esac
}
expect_kept() {
  [ -L "$1" ] || { echo "FAIL  $2: $1 was removed"; failed=1; }
}

expect_pruned "$HOME/.claude/hooks/old-guard.sh" "a hook removed from the repo is pruned"
expect_pruned "$HOME/.local/bin/old-tool"         "a bin helper removed from the repo is pruned"
expect_pruned "$HOME/.claude/skills/gone"         "a skill removed from the repo is pruned"
expect_pruned "$HOME/.claude/agents/old.md"       "an agent removed from the repo is pruned"
expect_pruned "$HOME/.local/bin/stale"            "a link into a deleted dotfiles checkout is pruned"
expect_kept   "$HOME/.claude/hooks/push-guard.sh" "a hook this run linked stays"
expect_kept   "$HOME/.local/bin/wait-for"         "a helper this run linked stays"
expect_kept   "$HOME/.claude/hooks/my-hook.sh"    "a hook made on this machine stays"
expect_kept   "$HOME/.local/bin/other-missing"    "a dead link into something else stays"

# Settings name a hook that's linked, one whose link the sweep just pruned,
# and the same missing script twice, the way two entries can share one.
mkdir -p "$HOME/.claude/skills/hq"
printf 'x\n' > "$HOME/.claude/skills/hq/save-close.sh"
cat > "$tmp/settings.json" <<'JSON'
{
  "hooks": {
    "Stop": [{ "hooks": [{ "command": "s=\"$HOME/.claude/skills/hq/save-close.sh\"; if [ -f \"$s\" ]; then bash \"$s\"; fi" }] }],
    "PreToolUse": [
      { "hooks": [{ "command": "s=\"$HOME/.claude/hooks/old-guard.sh\"; if [ -f \"$s\" ]; then bash \"$s\"; fi" }] },
      { "hooks": [{ "command": "s=\"$HOME/.claude/hooks/old-guard.sh\"; if [ -f \"$s\" ]; then bash \"$s\" notice; fi" }] }
    ]
  },
  "statusLine": { "command": "bash \"$HOME/.claude/statusline-command.sh\"" }
}
JSON
warned="$(check_hook_files "$tmp/settings.json")"
expected='  WARN  settings run ~/.claude/hooks/old-guard.sh, which is missing, so it does nothing; link it again or drop it from .claude/settings.json
  WARN  settings run ~/.claude/statusline-command.sh, which is missing, so it does nothing; link it again or drop it from .claude/settings.json'
[ "$warned" = "$expected" ] || { echo "FAIL  each missing hook script warns once and a present one is quiet, got: $warned"; failed=1; }
printf 'x\n' > "$HOME/.claude/statusline-command.sh"
mkdir -p "$HOME/.claude/hooks" && printf 'x\n' > "$HOME/.claude/hooks/old-guard.sh"
warned="$(check_hook_files "$tmp/settings.json")"
[ -z "$warned" ] || { echo "FAIL  no warning when every hook script is there, got: $warned"; failed=1; }

[ "$failed" = 0 ] && echo "PASS  install-sweep"
exit "$failed"
