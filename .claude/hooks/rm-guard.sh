#!/usr/bin/env bash
# A Claude Code PreToolUse hook for the Bash tool. Claude Code stops some deletes
# at a permission prompt even in auto mode, and the person had to get up and
# answer it, or it ran out of time. This stops the same ones first and says how to
# write them, so the agent fixes it alone. rm-guard.jq lists them. PowerShell's
# deletes are refused there without a prompt, so they aren't this hook's.
#
# It also stops a delete between two shell -c scripts, which Claude Code misreads,
# and a command Claude Code can't read, which it asks about in case a
# delete is hidden in it. rm-guard.jq says which, and when that can go.
#
# Exit 2 blocks the command and shows stderr to the agent. checked lets it run, and
# tells guards.sh this got to its end. Any other exit means a step failed, and
# guards.sh blocks on it. It must stay portable to Git Bash on Windows and
# bash 3.2 on macOS.
checked() { exit "${GUARD_CHECKED:-0}"; }

input=$(cat) && [[ $input == *'}' ]] || exit 1
case "$input" in *rm*[\$\*]* | *rm*..* | *rm*sh* | *sh*rm* | *'$${'* | *'$$('*) ;; *) checked ;; esac
here="${BASH_SOURCE[0]%/*}"
found=$(jq -r -L "$here" -f "$here/rm-guard.jq" <<<"$input") || exit 1
found="${found//$'\r'/}"
[ "$found" != end ] || checked
[[ $found == *$'\n'end ]] || exit 1
found="${found%$'\n'end}"
if [ "$found" = '$$' ]; then
  echo 'Blocked, and nothing ran: Claude Code can'"'"'t read `$${` or `$$(` in a command and would stop to ask. Write that text with the Write tool.' >&2
  exit 2
fi
if [ "$found" = between ]; then
  echo 'Blocked, and nothing ran: Claude Code can'"'"'t read the `-c` script after this delete and would stop to ask, whatever the path. Run the delete in a command of its own, with the folder'"'"'s full path.' >&2
  exit 2
fi
case $'\n'"$found"$'\n' in *$'\n'body$'\n'*)
  echo 'Blocked, and nothing ran: Claude Code can'"'"'t read a function or a `case` that runs a shell, deletes, and has a flag like the `-c` in `grep -c` or `git -c`, and would stop to ask. Run the delete outside it, or in a command of its own.' >&2
  exit 2 ;;
esac
target=${found%%$'\n'*}
case "$target" in
  *\$*) ;;
  *..*)
    echo "Blocked, and nothing ran: Claude Code would stop this delete at a permission prompt, since it can't tell where the \`..\` in \`$target\` leads. Write the full path without it." >&2
    exit 2 ;;
  *)
    echo "Blocked, and nothing ran: Claude Code would stop this delete at a permission prompt, since it can't tell which folder \`$target\` is in. Write the folder's full path in the delete, like \`rm -f C:/work/out/*\`." >&2
    exit 2 ;;
esac
echo "Blocked, and nothing ran: Claude Code would stop this delete at a permission prompt, since \`$target\` could mean far more than you intend if a variable is empty. Write the folder's full path, or guard every variable in it, like \`\"\${DIR:?}/\${name:?}\"\` or \`\"\${DIR:?}\"/*\`." >&2
exit 2
