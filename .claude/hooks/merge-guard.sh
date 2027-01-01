#!/usr/bin/env bash
# A Claude Code PreToolUse hook for Bash and PowerShell. Before each
# `gh pr merge`, or the same merge through `gh api`, it reads the PR's body
# and, when the body names a step someone has to do around the merge, like a
# migration, a release step, a data load, or the Risk and rollback section `pr`
# writes for a risky change, it asks for permission and says what it found.
# merge-guard.jq lists what counts.
#
# It reads the body the way the merge would find its PR: in the folder the
# `cd`s and `pushd`s before the merge lead to, with the env words in front of
# it or exported before it that name a GitHub or a sign-in, like GH_HOST, so it
# reads the same repo's PR.
#
# It asks the person only what they have to judge, that step, or to install what is
# missing, like gh. What the agent can put right it refuses, with what to do
# instead: a PR in a variable, a command it can't read, or a gh that fails or
# takes more than 10 seconds. An ask there was a prompt nobody could judge, and
# in a session nobody watches a bare no. With both in one command it refuses, and
# asks once that is fixed. It never prints the body.
#
# Either goes to stdout as Claude Code's permission decision. checked ends every run
# that got to its end, and tells guards.sh so; any other exit means a step failed,
# and guards.sh blocks on it. It must stay portable to Git Bash on Windows and bash 3.2 on macOS.
# MERGE_GUARD_TIMEOUT overrides the 10 seconds, for the tests.

# cat, not $(</dev/stdin), which Git Bash can't open when a Windows program
# like Claude Code pipes the input.
checked() { exit "${GUARD_CHECKED:-0}"; }
input=$(cat) || exit 1
tool_input="${input#*\"tool_input\"}"
if ! [[ $input == *gh*merge* || $tool_input == *pr*merge* || $tool_input == *pulls/*merge* ||
        $tool_input == *mergePullRequest* || $tool_input == *enablePullRequestAutoMerge* ]]; then
  [[ $input == *'}' ]] && checked
  exit 1
fi

ask() { decide ask "$1"; }
refuse() { decide deny "$1"; }
# Written without jq: a jq that didn't start here once left no question at all.
decide() {
  local reason="${2//\\/\\\\}"
  reason="${reason//\"/\\\"}"
  reason="${reason//[[:cntrl:]]/ }"
  printf '{"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "%s", "permissionDecisionReason": "merge-guard: %s"}}\n' "$1" "$reason" || exit 1
  checked
}

plain="Write the merge as one plain command with the PR's number, like \`gh pr merge 12 --squash\`, in a call of its own"
unclear="Couldn't tell which repo to check from the folder or a variable. Run the merge from a known folder or name the repo and PR, like \`gh pr merge 12 -R owner/repo --squash\`."

# unparsed <ask or refuse> <why>: with no parse to go on, only text that looks
# like a PR merge, or has gh as a word of its own before "merge", counts, since the
# filter above lets through words like "highlight" too.
gh_word='(^|\\[nt]|[^A-Za-z0-9_.-])gh([.]exe)?[^A-Za-z0-9_.-].*merge'
unparsed() {
  case "$input" in *"pr merge"* | *pulls/*merge*) "$1" "$2" ;; esac
  case "$tool_input" in *pr*merge*|*pulls/*merge*|*mergePullRequest*|*enablePullRequestAutoMerge*) "$1" "$2" ;; esac
  [[ ! $input =~ $gh_word ]] || "$1" "$2"
  [[ $input != *'}' ]] || checked
  exit 1
}
command -v jq >/dev/null 2>&1 ||
  unparsed ask "jq isn't installed, so this can't check the PR for a migration or release step before merging."

case "${BASH_SOURCE[0]}" in
  */*) here="${BASH_SOURCE[0]%/*}" ;;
  *) here=. ;;
esac
parsed=$(jq -r -R -s -L "$here" --arg mode parse -f "$here/merge-guard.jq" <<<"$input" 2>/dev/null) ||
  unparsed refuse "couldn't read this command, so it can't check the PR for a migration or release step before merging. $plain."

cwd=
first=true
end=
merges=()
while IFS= read -r line; do
  line="${line%$'\r'}"
  if [ "$line" = end ]; then
    end=1
  elif [ "$first" = true ]; then
    cwd="${line//\\//}"
    first=false
  elif [ "$line" = indirect ]; then
    refuse "This merge uses an indirect command, so the PR can't be checked safely. $plain."
  elif [ "$line" = unknown-repo ]; then
    refuse "$unclear"
  else
    merges+=("$line")
  fi
done <<<"$parsed"
[ -n "$end" ] || exit 1
[ "${#merges[@]}" -gt 0 ] || checked

# resolve <base> <path>: the path read from base, the way cd reads it.
resolve() {
  local path="${2//\\//}"
  case "$path" in
    '') printf '%s' "$1" ;;
    '~') printf '%s' "$HOME" ;;
    '~/'*) printf '%s' "$HOME/${path#'~/'}" ;;
    /* | [A-Za-z]:*) printf '%s' "$path" ;;
    *) printf '%s' "$1/$path" ;;
  esac
}

limit="${MERGE_GUARD_TIMEOUT:-10}"
tmp="${TMPDIR:-/tmp}/merge-guard.$$"
trap 'rm -f "$tmp.body" "$tmp.err"' EXIT
reasons=()
refusals=()

view() {
  cd "$dir" &&
    env ${env_words[@]+"${env_words[@]}"} gh "${args[@]}" >"$tmp.body" 2>"$tmp.err"
}

for merge in "${merges[@]}"; do
  IFS=$'\037' read -r cd_dir pr repo env_line <<<"$merge" || exit 1
  env_words=() given=()
  [ -z "$env_line" ] || IFS=$'\036' read -r -a given <<<"$env_line" || exit 1
  # Only what says which GitHub to ask, and as whom. Another, like LD_PRELOAD, could run a program
  # of its own here, before anyone has said yes to the command.
  for word in ${given[@]+"${given[@]}"}; do
    case "$word" in
      GH_HOST=* | GH_REPO=* | GH_TOKEN=* | GITHUB_TOKEN=* | GH_ENTERPRISE_TOKEN=* | GITHUB_ENTERPRISE_TOKEN=* | GH_CONFIG_DIR=*) env_words+=("$word") ;;
    esac
  done
  # A missing folder may be created by an earlier command. Don't guess its repo.
  dir=$(resolve "$cwd" "$cd_dir") || exit 1
  if [ ! -d "$dir" ]; then
    [[ ( -n "$repo" && -n "$pr" ) || $pr =~ ^https?://[^/]+/[^/]+/[^/]+/pull/[0-9]+ ]] || refuse "$unclear"
    dir="$cwd"
  fi
  if [ -z "$pr" ]; then name="the current branch's PR"; else name="PR $pr"; fi
  if [ "$pr" = "?" ]; then
    refusals+=("couldn't tell which PR \`gh pr merge\` names, since it's a variable, so it couldn't check the body for a migration or release step. $plain")
    continue
  fi
  if ! command -v gh >/dev/null 2>&1; then
    reasons+=("gh isn't installed, so it couldn't read $name's body to check for a migration or release step")
    continue
  fi

  args=(pr view)
  [ -n "$pr" ] && args+=("$pr")
  [ -n "$repo" ] && args+=(--repo "$repo")
  # A shortened file list can't settle whether the final text needs agreement.
  args+=(--json body,files,changedFiles)

  # Past the limit gh is left to finish, since any gh command can first renew
  # the sign-in, and one stopped halfway signs you out. It has none of the
  # hook's own streams, so it can't hold the hook open.
  status=
  if [[ $OSTYPE == msys* || $OSTYPE == cygwin* ]] && ((BASH_VERSINFO[0] * 100 + BASH_VERSINFO[1] >= 501)); then
    # Git Bash has exited silently at the timed pipe read below. Wait for
    # the process itself instead. Only the timer may ever be stopped.
    : >"$tmp.body" || exit 1
    sleep "$limit" </dev/null >/dev/null 2>&1 &
    timer=$!
    view </dev/null >/dev/null 2>&1 &
    reader=$!
    wait -n -p finished "$reader" "$timer"
    result=$?
    if [ "$finished" = "$reader" ]; then
      status=$result
      kill "$timer" 2>/dev/null
      wait "$timer" 2>/dev/null
    fi
  else
    IFS= read -r -t "$limit" status < <(
      exec 2>/dev/null </dev/null
      view
      echo $?
    ) || status=
  fi
  if [ -z "$status" ]; then
    # GitHub isn't answering, and waiting on each merge would outlast the hook.
    refusals+=("gh took more than $limit seconds to read $name, so it couldn't check the body for a migration or release step, there or in any merge after it. Try again once \`gh pr view\` answers, and tell the user if it doesn't")
    break
  fi
  if [ "$status" != 0 ]; then
    error=
    IFS= read -r error <"$tmp.err"
    error="${error%$'\r'}"
    refusals+=("gh couldn't read $name (${error:0:150}), so it couldn't check the body for a migration or release step. Get \`gh pr view\` to show that PR first, and tell the user if it won't")
    continue
  fi

  found=$(jq -r -R -s -L "$here" --arg mode scan -f "$here/merge-guard.jq" <"$tmp.body" 2>/dev/null) || found=
  found=$'\n'"${found//$'\r'/}"
  if [[ $found != *$'\n'end ]]; then
    refusals+=("couldn't read $name's body and files to the end. Check the response from gh pr view before trying again")
    continue
  fi
  found="${found%$'\n'end}"
  if [[ $found == $'\nshort '* ]]; then
    found="${found#$'\nshort '}"
    count="${found%%$'\n'*}"
    reasons+=("GitHub showed only $count for $name. Check the rest for standards and decisions and confirm the final text before merging")
    found="${found#"$count"}"
  fi
  if [[ $found == $'\n'record* ]]; then
    reasons+=("$name changes a standard or decision record. Confirm you agree to the final text before merging")
    found="${found#$'\n'record}"
  fi
  if [ -n "$found" ]; then
    found="${found#$'\n'}"
    list=
    while IFS= read -r hit; do
      list="${list:+$list, }\"$hit\""
    done <<<"$found"
    reasons+=("$name's body has $list. Check that step is done or planned before merging")
  fi
done

# join <reason...>: the reasons as sentences.
join() {
  local reason joined=
  for reason in "$@"; do joined="${joined:+$joined }$reason."; done
  printf '%s' "$joined"
}
[ "${#refusals[@]}" = 0 ] || refuse "$(join "${refusals[@]}")"
[ "${#reasons[@]}" = 0 ] || ask "$(join "${reasons[@]}")"
checked
