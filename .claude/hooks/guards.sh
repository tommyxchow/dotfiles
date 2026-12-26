#!/usr/bin/env bash
# The one Claude Code PreToolUse hook for Bash and PowerShell. It reads the
# command once and starts only the guard whose words are in it, so an ordinary
# command costs no guard at all. Each guard used to be a hook of its own, which on
# Windows started 24 programs before every command, 23,000 commands on a busy day
# (2026-12-21). A guard keeps its own copy of its words, so it can run alone.
#
# settings.json sources it, so it starts no Bash of its own. A pull brings a new
# hook line before install.sh links the file it names, so that line falls back to
# the repo's own copy. On macOS the shell
# there is `sh`, which is bash 3.2 in POSIX mode. To add a check, write its guard
# beside this and give it a line below. Exit 2 blocks the command and
# shows each guard's stderr to the agent. merge-guard exits 0 and asks or refuses on
# stdout, which goes through as it is, so no other guard may write there. A guard
# that fails any other way lets the command run, as every guard does when in doubt.
# A syntax error is the exception: bash exits 2 on it, so one saved here or in a
# guard blocks every command that reaches it.
here="${BASH_SOURCE[0]%/*}"
code=0

# A short read takes no program, where $(cat) starts three, but it goes a byte at
# a time, so the rest of a long command is left to cat. Not $(</dev/stdin), which
# Git Bash can't open when a Windows program like Claude Code pipes the input.
IFS= read -r -d '' -n 4096 input && input="$input$(cat)"

guard() {
  [ -f "$here/$1.sh" ] || return 0
  bash "$here/$1.sh" <<<"$input"
  [ $? != 2 ] || code=2
}

# The ones that wait on nothing go first, since Claude Code drops all this said
# if its time runs out. merge-guard waits on GitHub, and has nothing to add once a
# command is blocked, so it's left out then.
#
# shell-parse-guard reads every Bash command, but only where Claude Code runs zsh.
case "${CLAUDE_CODE_SHELL:-$SHELL}" in *zsh*) guard shell-parse-guard ;; esac
# `rm` is in many words, so its gate is a pattern, in a variable since bash 3.2
# reads a quoted one as plain text. A new line is \n in the input.
deletes='(^|\\n|\\t|[^A-Za-z0-9_.-])rm(dir)? [^|;&]*([$*]|[.][.])'
# Text Claude Code can't read goes to the same guard.
unreadable='[$][$][{(]'
# And a delete between two shell -c scripts, or in a function or a case that starts
# a shell and has a -c flag, which can hold neither.
between='sh .*c .*rm(dir)? .*sh .*c '
shell='sh([^A-Za-z0-9_.-]|$)'
flag='[^A-Za-z0-9_-]-[A-Za-z]*c'
body='[(][)] *[{(]|function |case .* in|(for|while|until) .*[(]'
[[ $input =~ $deletes || $input =~ $unreadable || $input =~ $between ]] ||
  { [[ $input == *rm* && $input =~ $shell && $input =~ $flag && $input =~ $body ]]; } && guard rm-guard
case "$input" in *npm* | *npx* | *pnx* | *yarn*) guard package-guard ;; esac
# A check's name, then a pipe, then something that acts on an exit code.
checks='(--test|[.]test[.]sh|vitest|jest|pytest|mocha|playwright|tsc|lint|biome|prettier|check|(npm|pnpm|yarn|bun|cargo|go|flutter|dart) [^|]*(test|vet|analyze|clippy))[^|]*[|].*(&&|[|][|]|[$][{]?[?])'
[[ $input =~ $checks ]] && guard pipe-guard
case "$input" in *git*push*) guard push-guard ;; esac
# Only a session in the desktop app can be a worker.
[ -z "$HC_TERMINAL_ID" ] || case "$input" in *herdr-app*' do '*) guard window-guard ;; esac
[ "$code" = 2 ] || case "$input" in *gh*merge*) guard merge-guard ;; esac
# For slow-steps, which says when hooks got slow.
[ "$SECONDS" -lt 3 ] || [ "${HC_SESSION#try-}" != "${HC_SESSION-}" ] || [ ! -d "$HOME/.local/state/slow-steps" ] || date "+%s $SECONDS hooks" >>"$HOME/.local/state/slow-steps/$(date +%Y-%m)"
exit "$code"
