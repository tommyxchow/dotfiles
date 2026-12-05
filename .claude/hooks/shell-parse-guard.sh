#!/usr/bin/env bash
# A Claude Code PreToolUse hook for the Bash tool. It parses the command with
# `zsh -n` first and blocks one that doesn't parse, since a quoting or heredoc
# mistake otherwise runs part of a command, or nothing, and the agent learns
# that only from confusing output. zsh gets the options Claude Code's shell
# sets before it evals a command; without no_equals, `echo ====` would fail
# the check though it runs fine. It must stay portable to Git Bash on Windows
# and bash 3.2 on macOS.
#
# Exit 2 blocks the command and shows stderr to the agent; exit 0 lets it run.
# It decides by whether zsh printed an error, not by its exit code, since a
# command ending in `! cmd` exits 1 under -n with no error. Every doubt exits
# 0: no jq, no zsh (so it does nothing on a machine without zsh), a Claude
# Code shell that isn't zsh, bad input, or another tool.

input=$(cat)
command -v jq >/dev/null 2>&1 || exit 0
command -v zsh >/dev/null 2>&1 || exit 0
# Claude Code runs commands in CLAUDE_CODE_SHELL, else SHELL. Under bash, a
# bash-only line like `;;&` in a case would fail zsh's check yet run fine.
case "${CLAUDE_CODE_SHELL:-$SHELL}" in *zsh*) ;; *) exit 0 ;; esac
[ "$(printf '%s' "$input" | jq -r '.tool_name // empty' 2>/dev/null)" = Bash ] || exit 0
command=$(printf '%s' "$input" | jq -r '.tool_input.command // empty' 2>/dev/null)
[ -n "$command" ] || exit 0

# -n reads without running, so a setopt inside the script would never take
# effect; the options go on zsh's own command line.
parse() {
  zsh -f -n -o no_extended_glob -o no_bare_glob_qual -o no_brace_ccl \
    -o no_magic_equal_subst -o no_rc_quotes -o no_equals 2>&1 >/dev/null
}
# A zsh that rejects one of those options would fail every command, so an
# empty script that doesn't parse cleanly lets everything run.
[ -z "$(printf '\n' | parse)" ] || exit 0
error=$(printf '%s\n' "$command" | parse)
[ -n "$error" ] || exit 0

echo "This command doesn't parse, so none of it ran. zsh says: $error. Fix the quoting, heredoc, or bracket it points at and run it again." >&2
exit 2
