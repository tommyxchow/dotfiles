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
# shows each guard's stderr to the agent. merge-guard asks or refuses on
# stdout, which goes through as it is, so no other guard may write there.
#
# A step that fails never lets a command through in silence: on a full computer jq or
# bash can fail to start, and a merge once would have run unasked (2026-12-28). A guard
# that got to its end exits with $GUARD_CHECKED, and any other exit blocks the
# command, an exit 0 too. settings.json's onFailure does the same for this file,
# for a hook that can't start, and for one that runs out of time.
here="${BASH_SOURCE[0]%/*}"
code=0

# A short read takes no program, where $(cat) starts three, but it goes a byte at
# a time, so the rest of a long command is left to cat. Not $(</dev/stdin), which
# Git Bash can't open when a Windows program like Claude Code pipes the input.
if IFS= read -r -d '' -n 4096 input; then
  # When cat had nothing, one more read tells the end of the input from a cat that failed.
  if rest=$(cat) && { [ -n "$rest" ] || ! IFS= read -r -d '' -n 1 rest; }; then input="$input$rest"; else input=; fi
fi
# The input is one JSON object, so without its last brace the rest never came, and
# there's no telling what the command was.
if [[ $input != *'}' && $input != *$'}\n' ]]; then
  echo "Blocked, and nothing ran: the check before each command got only part of this one, which can happen when the computer is full. Run it again." >&2
  exit 2
fi

guard() {
  GUARD_CHECKED=77 bash "$here/$1.sh" "${@:2}" <<<"$input"
  local status=$?
  case "$status" in
    77) ;;
    2) code=2 ;;
    *)
      echo "Blocked, and nothing ran: $1.sh stopped partway with exit $status, so this command wasn't checked. That can happen when the computer is full, so run it again. If it keeps stopping, see that \`jq\` runs and that ~/Developer/dotfiles/install.sh linked every file in ~/.claude/hooks, and tell the user." >&2
      code=2 ;;
  esac
}

# The ones that wait on nothing go first, since Claude Code drops all this said
# if its time runs out. merge-guard waits on GitHub, and has nothing to add once a
# command is blocked, so it's left out then.
#
# shell-parse-guard reads every Bash command, but only where Claude Code runs zsh. It
# goes by no words, so if it fails the command runs: zsh itself then says what's wrong.
case "${CLAUDE_CODE_SHELL:-$SHELL}" in *zsh*) bash "$here/shell-parse-guard.sh" <<<"$input"; [ $? != 2 ] || code=2 ;; esac
# `rm` is in many words, so its gate is a pattern, in a variable since bash 3.2
# reads a quoted one as plain text. A new line is \n in the input.
deletes='(^|\\n|\\t|[^A-Za-z0-9_.-])rm(dir)? [^|;&]*([$*]|[.][.])'
exe='(^|\\n|\\t|[^A-Za-z0-9_.-])[rR][mM]([dD][iI][rR])?([.][eE][xX][eE])?([^A-Za-z0-9_.|;&-]|$)'
exe_target=$exe'[^|;&]*([$*]|[.][.])'
# Text Claude Code can't read goes to the same guard.
unreadable='[$][$][{(]'
# And a delete between two shell -c scripts, or in a function or a case that starts
# a shell and has a -c flag, which can hold neither.
# Git Bash can spend 45 seconds matching .* across a long heredoc. Older
# Bash retries combinations of * on long lists, so keep its original regex.
between='sh .*c .*rm(dir)? .*sh .*c '
between_rm='*sh *c *rm *sh *c *'
between_rmdir='*sh *c *rmdir *sh *c *'
shell='sh([^A-Za-z0-9_.-]|$)'
flag='[^A-Za-z0-9_-]-[A-Za-z]*c'
body='[(][)] *[{(]|function |case .* in|(for|while|until) .*[(]'
# The words each needs come first, since a pattern takes longer to try.
if [[ ($input == *rm* && (
  (${BASH_VERSINFO[0]} -ge 5 && ($input == $between_rm || $input == $between_rmdir)) ||
  (${BASH_VERSINFO[0]} -lt 5 && $input =~ $between) ||
  $input =~ $deletes ||
  ($input =~ $shell && $input =~ $flag && $input =~ $body))) ||
  ($input == *'$$'* && $input =~ $unreadable) ]]; then
  guard rm-guard
elif [[ $input == *[rR][mM]* && (
  $input =~ $exe_target ||
  ($input =~ $exe && $input =~ $shell && $input =~ $flag)) ]]; then
  # Only check executable calls on this extra path. The original check
  # also reads a grep -c pattern as a script, even when it is just text.
  guard rm-guard exe
fi
case "$input" in *npm* | *npx* | *pnx* | *yarn*) guard package-guard ;; esac
# A check's name, then a pipe, then something that acts on an exit code.
checks='(--test|[.]test[.]sh|vitest|jest|pytest|mocha|playwright|tsc|lint|biome|prettier|check|(npm|pnpm|yarn|bun|cargo|go|flutter|dart) [^|]*(test|vet|analyze|clippy))[^|]*[|].*(&&|[|][|]|[$][{]?[?])'
[[ $input == *'|'* && $input =~ $checks ]] && guard pipe-guard
case "$input" in *git*push*) guard push-guard ;; esac
case "$input" in *gh*watch*|*gh*checks*"-w"*) guard watch-guard ;; esac
# Only a session in the desktop app can be a worker.
[ -z "$HC_TERMINAL_ID" ] || case "$input" in *herdr-app*' do '*) guard window-guard ;; esac
# Keep the original gh check even for malformed input. For the new patterns,
# skip the transcript path: "projects" would match pr before any local merge.
if [ "$code" != 2 ]; then
  tool_input="${input#*\"tool_input\"}"
  [[ $input == *gh*merge* || $tool_input == *pr*merge* || $tool_input == *pulls/*merge* ||
     $tool_input == *mergePullRequest* || $tool_input == *enablePullRequestAutoMerge* ]] && guard merge-guard
fi
# For slow-steps, which says when hooks got slow.
[ "$SECONDS" -lt 3 ] || [ "${HC_SESSION#try-}" != "${HC_SESSION-}" ] || [ ! -d "$HOME/.local/state/slow-steps" ] || date "+%s $SECONDS hooks" >>"$HOME/.local/state/slow-steps/$(date +%Y-%m)"
# An sh that isn't bash starts this as a program, and takes only this exit as its end.
[ "$code" != 0 ] || exit "${GUARD_CHECKED:-0}"
exit "$code"
