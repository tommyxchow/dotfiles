#!/usr/bin/env bash
# A Claude Code PreToolUse hook for Bash. It blocks a foreground command that
# would sit waiting for more than 60 seconds, which the global rule "wait on a
# signal, never on a sleep" asks for and agents still do:
#
# - `gh run watch` or `gh pr checks --watch` without `timeout N` (N <= 60)
#   around it, and
# - `push-watch`, unless its own deadline or a `timeout` is 60 seconds or less,
#   since a foreground call cut off partway never shows its verdict, and
# - a `for`, `while`, or `until` loop with `sleep` whose longest run is past
#   60 seconds, and
# - an `until` loop with `sleep` and no bound under a `timeout` of 30 to 60
#   seconds, which is one long wait split into calls that each stay under the
#   line.
#
# A loop's longest run is its passes times the sleeps in one pass, nested loops
# included. A `for` over `seq`, `{a..b}`, `{a,b}`, a word list, or a simple
# `((i=0; i<N; i++))` has a count; a `for` over anything else and `while read`
# count as one pass; any other `while` or `until` has no bound. A `timeout N`
# around the loop, which takes `timeout N bash -c '...'`, caps it.
#
# Only code counts: quoted arguments and heredoc bodies are data, except a
# `bash -c` script or a heredoc that a shell reads. A command run with the
# Bash tool's run_in_background, or ended with `&`, is let through.
#
# Exit 2 blocks the command and shows stderr to the agent; exit 0 lets it run.
# Every doubt exits 0, so a machine without jq runs everything. It must stay
# portable to Git Bash on Windows and bash 3.2 on macOS.

# cat, not $(</dev/stdin): when Claude Code, a Windows program, pipes the
# input, Git Bash has no /dev/stdin and the guard would read nothing. A case
# filters it, so a command without these words starts no other process.
input=$(cat)
case "$input" in
  *run*watch* | *push-watch*) ;;
  *--watch*) case "$input" in *checks*) ;; *) exit 0 ;; esac ;;
  *sleep*) case "$input" in *while* | *until* | *for*) ;; *) exit 0 ;; esac ;;
  *) exit 0 ;;
esac
command -v jq >/dev/null 2>&1 || exit 0

# The program sits beside this script in foreground-wait-guard.jq, with the
# parsing it shares in shell-words.jq. A file, since handing jq a program this
# long as an argument costs about 300ms in Git Bash.
case "${BASH_SOURCE[0]}" in
  */*) dir="${BASH_SOURCE[0]%/*}" ;;
  *) dir=. ;;
esac
[ -f "$dir/foreground-wait-guard.jq" ] || exit 0
reason=$(jq -r -L "$dir" -f "$dir/foreground-wait-guard.jq" <<<"$input" 2>/dev/null)
reason=${reason%$'\r'}
[ -n "$reason" ] || exit 0

case "$reason" in
  chunk:*)
    echo "Blocked: this command polls with an \`until\` loop under a ${reason#chunk:}-second timeout in the foreground, and a wait that needs more than one such call should be one background call instead. For a URL, \`wait-for <url> <seconds>\` waits on it directly. Otherwise rerun it once with the Bash tool's run_in_background set to true and the timeout raised to the whole wait, like \`timeout 600 bash -c '<the same loop>'\`, or start the loop as a Monitor script; you'll be notified when it exits, so don't poll or sleep while it runs." >&2
    exit 2
    ;;
esac

# The cap-at-60 advice is only for gh: a loop capped that way is the chunked
# wait above, so it would be blocked again.
case "$reason" in
  *gh*) keep=" To keep it in the foreground, cap the watch at 60 seconds or less, like \`timeout 60 gh run watch <id>\`." ;;
  *) keep="" ;;
esac
# A loop that polls a URL with curl or wget (beach-scene 12/16) gets the same
# `wait-for` line as the chunk message, since a background rerun alone led to
# plain sleeps.
case "$reason" in
  url:*) reason=${reason#url:} rerun="For a URL, \`wait-for <url> <seconds>\` waits on it directly. Otherwise rerun" ;;
  *) rerun="Rerun" ;;
esac
echo "Blocked: this command waits in the foreground on $reason. $rerun the same command with the Bash tool's run_in_background set to true; you'll be notified when it exits, so don't poll or sleep while it runs.$keep" >&2
exit 2
