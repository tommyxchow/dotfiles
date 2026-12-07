#!/usr/bin/env bash
# Checks the worker start command in references/dispatch.md step 4. Run:
# bash plugins/tc/skills/hq/dispatch.test.sh
# A claude flag that takes a list reads every word after it up to the next
# flag, so a prompt right after one becomes more of that list and the worker
# starts idle with no task, which lost HQ two worker starts.
here="$(cd "$(dirname "$0")" && pwd)"
failed=0

# The list-taking flags in `claude --help` (2.1.337), the ones shown as <name...>.
lists=" --add-dir --allowedTools --allowed-tools --betas --disallowedTools --disallowed-tools --file --mcp-config --tools "

# flags_ok <command line>: fails when the prompt, "$msg", is read into a list.
flags_ok() {
  local word in_list="" seen=""
  set -f
  for word in $1; do
    case "$word" in
      -*) case "$lists" in *" $word "*) in_list="$word" ;; *) in_list="" ;; esac ;;
      '"$msg"')
        seen=1
        [ -z "$in_list" ] || { echo "the prompt is read as part of $in_list"; set +f; return 1; }
        ;;
    esac
  done
  set +f
  [ -n "$seen" ] || { echo "no \"\$msg\" prompt in it"; return 1; }
}

# The fenced block's hc run line, with its backslash continuations joined.
start=$(awk '/^ *```sh$/ { on = 1; next } /^ *```$/ { on = 0 } on' "$here/references/dispatch.md" |
  sed -e ':a' -e '/\\$/N' -e 's/\\\n//' -e 'ta' | grep -E '^ *hc run .* claude ')
if [ -z "$start" ]; then
  echo "FAIL  no hc run ... claude line in dispatch.md's start block"
  failed=1
elif ! why=$(flags_ok "$start"); then
  echo "FAIL  dispatch.md's worker start: $why: $start"
  failed=1
fi

# The check itself, on the broken shape it was written for.
flags_ok 'claude --name n --model opus --effort high --disallowedTools "mcp__claude-artifacts" "$msg"' >/dev/null &&
  { echo "FAIL  a prompt right after --disallowedTools should fail"; failed=1; }
flags_ok 'claude --name n --disallowedTools "mcp__claude-artifacts" --model opus --effort high "$msg"' >/dev/null ||
  { echo "FAIL  a prompt after a single-value flag should pass"; failed=1; }

[ "$failed" = 0 ] && echo "dispatch.md start command: all passed"
exit "$failed"
