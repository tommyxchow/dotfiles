#!/usr/bin/env bash
# Checks the worker start command and the folder-trust lookup in references/dispatch.md step 4. Run:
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
flags_ok 'claude --name n --model opus --effort high --disallowedTools "Artifact,Workflow" "$msg"' >/dev/null &&
  { echo "FAIL  a prompt right after --disallowedTools should fail"; failed=1; }
flags_ok 'claude --name n --disallowedTools "Artifact,Workflow" --model opus --effort high "$msg"' >/dev/null ||
  { echo "FAIL  a prompt after a single-value flag should pass"; failed=1; }

# Step 4's folder-trust lookup, run as written against a made-up
# ~/.claude.json. Claude Code's auto mode denied HQ's key press into a trust
# prompt twice on 12/12, so the prompt is Tommy's and HQ only looks.
lookup=$(awk '/^ *```sh$/ { on = 1; block = ""; next } /^ *```$/ { if (on && block ~ /hasTrustDialogAccepted/) print block; on = 0 } on { block = block $0 "\n" }' "$here/references/dispatch.md")
if [ -z "$lookup" ]; then
  echo "FAIL  no hasTrustDialogAccepted lookup in dispatch.md's start step"
  failed=1
else
  home=$(mktemp -d) || exit 1
  printf '%s' '{"projects":{"C:\\Users\\Tommy\\Developer\\frosty":{"hasTrustDialogAccepted":true},"c:/Users/Tommy/Developer/maple":{"hasTrustDialogAccepted":true},"C:/Users/Tommy":{"hasTrustDialogAccepted":false}}}' > "$home/.claude.json"
  trusted() {
    HOME="$home" bash -c "${lookup//<main checkout>/$1}"
  }
  for case in "C:/Users/Tommy/Developer/frosty=true" "C:/Users/Tommy/Developer/maple/=true" "C:/Users/Tommy=false" "C:/Users/Tommy/Developer/frosty-two=false" "C:/Users/Tommy/Developer=false"; do
    folder=${case%=*} want=${case##*=}
    got=$(trusted "$folder")
    [ "$got" = "$want" ] || { echo "FAIL  trust lookup for $folder printed '$got', expected $want"; failed=1; }
  done
  rm -r "$home"
fi
if grep -n 'hc keys' "$here/references/dispatch.md" | grep -qi 'trust'; then
  echo "FAIL  dispatch.md answers a folder-trust prompt with hc keys; that prompt is Tommy's"
  failed=1
fi

[ "$failed" = 0 ] && echo "dispatch.md start command and trust lookup: all passed"
exit "$failed"
