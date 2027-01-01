#!/usr/bin/env bash
# Tests for install-claude-config.sh. Run: bash install-claude-config.test.sh
# Runs set_claude_global_config against a made-up ~/.claude.json in a
# throwaway HOME, never the real one.
. "$(dirname "$0")/.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0

HOME="$tmp/home"
mkdir -p "$HOME"
left_out() { return 1; } # As at home. install-outside-tools.test.sh has the work computer.
. "$here/install-claude-config.sh"

made_up_config='{
  "numStartups": 42,
  "projects": {
    "/made/up/repo": { "hasTrustDialogAccepted": true }
  }
}'

# First run on a machine: the key is added and nothing else changes.
printf '%s\n' "$made_up_config" > "$HOME/.claude.json"
out="$(set_claude_global_config leftArrowOpensAgents false)"
[ "$out" = "  SET   ~/.claude.json leftArrowOpensAgents = false" ] || { echo "FAIL  first run reports the write, got: $out"; failed=1; }
kept="$(jq -c '[.leftArrowOpensAgents, .numStartups, .projects["/made/up/repo"].hasTrustDialogAccepted]' "$HOME/.claude.json")"
[ "$kept" = "[false,42,true]" ] || { echo "FAIL  first run sets the key and keeps the rest, got: $kept"; failed=1; }
leftovers="$(ls -A "$HOME")"
[ "$leftovers" = ".claude.json" ] || { echo "FAIL  first run leaves no temp file behind, got: $leftovers"; failed=1; }

# Every later run: already set, so the file isn't rewritten.
cp "$HOME/.claude.json" "$tmp/expected.json"
out="$(set_claude_global_config leftArrowOpensAgents false)"
[ "$out" = "  OK    ~/.claude.json leftArrowOpensAgents is false" ] || { echo "FAIL  a rerun reports OK, got: $out"; failed=1; }
cmp -s "$HOME/.claude.json" "$tmp/expected.json" || { echo "FAIL  a rerun leaves the file byte for byte"; failed=1; }

# A second account's own file, which leaves the main one alone.
mkdir "$HOME/.claude2" && printf '%s\n' "$made_up_config" > "$HOME/.claude2/.claude.json"
out="$(set_claude_global_config leftArrowOpensAgents false "$HOME/.claude2/.claude.json")"
[ "$out" = "  SET   ~/.claude2/.claude.json leftArrowOpensAgents = false" ] || { echo "FAIL  a second account's file is set, got: $out"; failed=1; }
[ "$(jq -c '[.leftArrowOpensAgents, .numStartups]' "$HOME/.claude2/.claude.json")" = "[false,42]" ] || { echo "FAIL  the second account's file has the key"; failed=1; }
cmp -s "$HOME/.claude.json" "$tmp/expected.json" || { echo "FAIL  the main file is left alone"; failed=1; }
rm -r "$HOME/.claude2"

# Turned back on through /config: the repo's value wins again.
jq '.leftArrowOpensAgents = true' "$tmp/expected.json" > "$HOME/.claude.json"
out="$(set_claude_global_config leftArrowOpensAgents false)"
[ "$out" = "  SET   ~/.claude.json leftArrowOpensAgents = false" ] || { echo "FAIL  a key set to true is rewritten, got: $out"; failed=1; }
kept="$(jq -c '[.leftArrowOpensAgents, .numStartups]' "$HOME/.claude.json")"
[ "$kept" = "[false,42]" ] || { echo "FAIL  a key set to true becomes false, got: $kept"; failed=1; }

# A new machine where Claude Code hasn't run yet: no file is created.
rm -f "$HOME/.claude.json"
out="$(set_claude_global_config leftArrowOpensAgents false)"
[ "$out" = "  WARN  ~/.claude.json doesn't exist yet, so leftArrowOpensAgents isn't set; start Claude Code once and rerun" ] || { echo "FAIL  a missing file warns, got: $out"; failed=1; }
[ ! -e "$HOME/.claude.json" ] || { echo "FAIL  a missing file isn't created"; failed=1; }

# A file cut off mid-write: left exactly as it is.
printf '{"numStartups": 42, "projects": {' > "$HOME/.claude.json"
cp "$HOME/.claude.json" "$tmp/expected.json"
out="$(set_claude_global_config leftArrowOpensAgents false)"
[ "$out" = "  WARN  ~/.claude.json isn't valid JSON, so leftArrowOpensAgents isn't set; left the file alone" ] || { echo "FAIL  a broken file warns, got: $out"; failed=1; }
cmp -s "$HOME/.claude.json" "$tmp/expected.json" || { echo "FAIL  a broken file is left untouched"; failed=1; }

# A machine without jq: warns and leaves the file alone.
printf '%s\n' "$made_up_config" > "$HOME/.claude.json"
cp "$HOME/.claude.json" "$tmp/expected.json"
mkdir -p "$tmp/no-jq"
# bash 3.2 keeps jq's hashed path through a PATH prefix on a function call, so
# set PATH in the subshell and drop the hash table.
out="$(PATH="$tmp/no-jq"; hash -r; set_claude_global_config leftArrowOpensAgents false)"
[ "$out" = "  WARN  jq is missing, so leftArrowOpensAgents isn't set in ~/.claude.json; install jq and rerun" ] || { echo "FAIL  missing jq warns, got: $out"; failed=1; }
cmp -s "$HOME/.claude.json" "$tmp/expected.json" || { echo "FAIL  missing jq leaves the file untouched"; failed=1; }

# A home folder that takes no new files: warns, and the install around it, which
# runs under set -e, carries on.
out="$(set -e; mktemp() { return 1; }; set_claude_global_config leftArrowOpensAgents false; echo "carried on")"
[ "$out" = "  WARN  couldn't write leftArrowOpensAgents to ~/.claude.json; the file is unchanged
carried on" ] || { echo "FAIL  a failed temp file warns and carries on, got: $out"; failed=1; }

# A computer of one's own: the cloud step says nothing and makes no file.
parallel='{"type":"http","url":"https://mcp.parallel.ai/mcp"}'
rm -f "$HOME/.claude.json"
out="$(unset CLAUDE_CODE_REMOTE; set_claude_cloud_config)"
[ -z "$out" ] && [ ! -e "$HOME/.claude.json" ] || { echo "FAIL  the cloud step does nothing outside the cloud, got: $out"; failed=1; }
printf '%s\n' "$made_up_config" > "$HOME/.claude.json"
cp "$HOME/.claude.json" "$tmp/expected.json"
out="$(unset CLAUDE_CODE_REMOTE; set_claude_cloud_config)"
[ -z "$out" ] && cmp -s "$HOME/.claude.json" "$tmp/expected.json" || { echo "FAIL  the cloud step leaves an existing file alone outside the cloud, got: $out"; failed=1; }

# A new cloud computer: the file is made, and the next key goes in without a WARN.
rm -f "$HOME/.claude.json"
out="$(set -e; CLAUDE_CODE_REMOTE=true; set_claude_cloud_config; set_claude_global_config leftArrowOpensAgents false)"
[ "$out" = "  SET   ~/.claude.json mcpServers.parallel = $parallel
  SET   ~/.claude.json leftArrowOpensAgents = false" ] || { echo "FAIL  a new cloud home gets both keys, got: $out"; failed=1; }
kept="$(jq -c . "$HOME/.claude.json")"
[ "$kept" = "{\"mcpServers\":{\"parallel\":$parallel},\"leftArrowOpensAgents\":false}" ] || { echo "FAIL  a new cloud home holds just both keys, got: $kept"; failed=1; }

# A cloud home that has other keys and servers keeps them, and a second run
# doesn't rewrite the file.
jq '.mcpServers.other = {type: "http", url: "https://example.com/mcp"}' <<< "$made_up_config" > "$HOME/.claude.json"
CLAUDE_CODE_REMOTE=true set_claude_cloud_config > /dev/null
kept="$(jq -c '[.numStartups, .projects["/made/up/repo"].hasTrustDialogAccepted, .mcpServers.other.url, .mcpServers.parallel]' "$HOME/.claude.json")"
[ "$kept" = "[42,true,\"https://example.com/mcp\",$parallel]" ] || { echo "FAIL  a cloud home keeps its other keys and servers, got: $kept"; failed=1; }
cp "$HOME/.claude.json" "$tmp/expected.json"
out="$(CLAUDE_CODE_REMOTE=true; set_claude_cloud_config)"
[ "$out" = "  OK    ~/.claude.json mcpServers.parallel is $parallel" ] || { echo "FAIL  a second cloud run reports OK, got: $out"; failed=1; }
cmp -s "$HOME/.claude.json" "$tmp/expected.json" || { echo "FAIL  a second cloud run leaves the file byte for byte"; failed=1; }

[ "$failed" = 0 ] && echo "PASS  install-claude-config"
exit "$failed"
