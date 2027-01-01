#!/usr/bin/env bash
# Tests for install-sweep.sh. Run: bash install-sweep.test.sh
# Plants links in a throwaway HOME, runs sweep_managed with a fake repo, and
# checks which links it prunes and which it leaves alone.
. "$(dirname "$0")/.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0
# Real NTFS symlinks on Windows, as install.sh makes them, so a link to a
# missing file stays a link instead of failing or becoming a copy.
export MSYS=winsymlinks:nativestrict

HOME="$tmp/home"
DOTFILES="$tmp/dotfiles"
HERDR_APP_DIR="$HOME/.config/herdr-app"
. "$here/install-sweep.sh"

mkdir -p "$DOTFILES/.claude/hooks" "$DOTFILES/bin" "$tmp/elsewhere" "$HOME/.config/opencode/plugins" \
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
plant "$HOME/.config/opencode/plugins/old.js" "$DOTFILES/opencode/old/server.js"
plant "$HOME/.config/opencode/plugins/local.js" "$tmp/elsewhere/local.js"
# Left by a dotfiles checkout that was deleted.
plant "$HOME/.local/bin/stale"            "$tmp/old-dotfiles/bin/stale"
# Another checkout whose name starts the same, like a work fork beside this one.
mkdir -p "$DOTFILES-work/bin"
printf 'x\n' > "$DOTFILES-work/bin/work-tool"
plant "$HOME/.local/bin/work-tool"        "$DOTFILES-work/bin/work-tool"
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
expect_pruned "$HOME/.config/opencode/plugins/old.js" "an OpenCode plugin removed from the repo is pruned"
expect_kept   "$HOME/.config/opencode/plugins/local.js" "a local OpenCode plugin stays"
expect_pruned "$HOME/.local/bin/stale"            "a link into a deleted dotfiles checkout is pruned"
expect_kept   "$HOME/.claude/hooks/push-guard.sh" "a hook this run linked stays"
expect_kept   "$HOME/.local/bin/wait-for"         "a helper this run linked stays"
expect_kept   "$HOME/.claude/hooks/my-hook.sh"    "a hook made on this machine stays"
expect_kept   "$HOME/.local/bin/work-tool"        "a working link into a folder named like this one stays"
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

# A hook can change to its skill's folder before running the script.
cat > "$tmp/settings.json" <<'JSON'
{"command":"cd \"$HOME/.claude/skills/hq\" && bash \"$HOME/.claude/skills/hq/save-close.sh\""}
JSON
warned="$(check_hook_files "$tmp/settings.json")"
[ -z "$warned" ] || { echo "FAIL  the hook's working folder exists, got: $warned"; failed=1; }
cat > "$tmp/settings.json" <<'JSON'
{"command":"cd \"$HOME/.claude/skills/gone\" && bash \"$HOME/.claude/skills/hq/save-close.sh\""}
JSON
warned="$(check_hook_files "$tmp/settings.json")"
case "$warned" in *"WARN  "*"~/.claude/skills/gone, which is missing"*) ;; *) echo "FAIL  a missing working folder still warns: $warned"; failed=1 ;; esac

# skill <name> <frontmatter line>...: a SKILL.md with those lines between ---.
skill() {
  local name="$1"; shift
  mkdir -p "$tmp/skills/$name"
  { echo "---"; printf '%s\n' "$@"; echo "---"; echo "# ${name}"; } > "$tmp/skills/$name/SKILL.md"
}
# uat's description as 6a75bd2 left it: the apostrophe in "session's" ended
# the quoted string, so Claude Code listed uat as just its heading.
skill uat "name: uat" "description: 'Checks a finished change in a real browser. A session's own browser drive that runs the UI reference's checks and its critic is the browser check without this skill.'" 'argument-hint: "[<what to check>]"'
warned="$(check_skill_frontmatter "$tmp/skills/uat/SKILL.md")"
expected="  WARN  uat skill frontmatter line 3 has a bare ' inside its single-quoted description or no closing '; write one inside as ''"
[ "$warned" = "$expected" ] || { echo "FAIL  a bare apostrophe in a single-quoted description warns, got: $warned"; failed=1; }

skill fixed "name: fixed" "description: 'Checks a finished change. A session''s own browser drive is the browser check.'" "disable-model-invocation: true" 'argument-hint: "[<what to check>]"'
warned="$(check_skill_frontmatter "$tmp/skills/fixed/SKILL.md")"
[ -z "$warned" ] || { echo "FAIL  a doubled apostrophe, a plain value, and a double-quoted value are quiet, got: $warned"; failed=1; }

skill nodesc "name: nodesc" 'argument-hint: "[quick]"'
skill emptydesc "name: emptydesc" "description: ''"
warned="$(check_skill_frontmatter "$tmp/skills/nodesc/SKILL.md" "$tmp/skills/emptydesc/SKILL.md")"
expected='  WARN  nodesc skill has no description, so it lists with no trigger words and nothing picks it by meaning
  WARN  emptydesc skill has no description, so it lists with no trigger words and nothing picks it by meaning'
[ "$warned" = "$expected" ] || { echo "FAIL  a missing or empty description warns, got: $warned"; failed=1; }

skill colon "name: colon" "description: Use when: the user says go"
warned="$(check_skill_frontmatter "$tmp/skills/colon/SKILL.md")"
expected='  WARN  colon skill frontmatter line 3 has ": " in its unquoted description; put the value in quotes'
[ "$warned" = "$expected" ] || { echo "FAIL  an unquoted value holding \": \" warns, got: $warned"; failed=1; }

mkdir -p "$tmp/skills/open"
printf 'name: open\ndescription: no fence\n' > "$tmp/skills/open/SKILL.md"
mkdir -p "$tmp/skills/unclosed"
printf -- '---\nname: unclosed\ndescription: never closed\n# unclosed\n' > "$tmp/skills/unclosed/SKILL.md"
warned="$(check_skill_frontmatter "$tmp/skills/open/SKILL.md" "$tmp/skills/unclosed/SKILL.md")"
expected='  WARN  open skill frontmatter is missing; SKILL.md has to open with a --- line
  WARN  unclosed skill frontmatter line 4 is not a key: value line on its own'
[ "$warned" = "$expected" ] || { echo "FAIL  a missing or unclosed frontmatter fence warns, got: $warned"; failed=1; }

warned="$(check_skill_frontmatter "$here"/plugins/tc/skills/*/SKILL.md)"
[ -z "$warned" ] || { echo "FAIL  every first-party skill's frontmatter parses, got: $warned"; failed=1; }

[ "$failed" = 0 ] && echo "PASS  install-sweep"
exit "$failed"
