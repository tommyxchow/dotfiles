#!/usr/bin/env bash
# A Claude Code PreToolUse hook for Bash and PowerShell. It blocks an hq
# worker's `git push` that publishes the repo's default branch by name, like
# `git push origin main`, a bare `git push` or `git push origin HEAD` while on
# it, or `--all`, wherever it lands. Every worker's checkout, worktrees
# included, shares one local `main`, since workers fast-forward the main
# checkout to install, so a push by name can carry another worker's commit
# that nobody cleared. `git push origin <sha>:main` publishes only the
# pusher's own. A task branch by name, a sha, --delete, --dry-run, tags, and
# a push to a folder on this machine, like a test's throwaway remote, all pass. push-guard.jq does the parsing. PowerShell's simple forms parse
# the same way; anything the parser can't read gets through.
#
# under-hq.sh says who counts as a worker. HQ itself and the user's own sessions
# pass.
#
# Exit 2 blocks the command and shows stderr to the agent. checked lets it run, and
# tells guards.sh this got to its end. Any other exit means a step failed, and
# guards.sh blocks on it. A push outside the Herdr app, or inside $(...), which
# the parser reads as one word, gets through. It must stay portable to Git Bash on
# Windows and bash 3.2 on macOS.
checked() { exit "${GUARD_CHECKED:-0}"; }

# cat, not $(</dev/stdin), which Git Bash can't open when a Windows program
# like Claude Code pipes the input. A case filters it, so a command that
# isn't a push starts no other process.
input=$(cat) && [[ $input == *'}' ]] || exit 1
case "$input" in
  *git*push*) ;;
  *) checked ;;
esac
[ -n "$HC_TERMINAL_ID" ] || checked

case "${BASH_SOURCE[0]}" in
  */*) here="${BASH_SOURCE[0]%/*}" ;;
  *) here=. ;;
esac
parsed=$(jq -r -L "$here" -f "$here/push-guard.jq" <<<"$input") || exit 1

cwd=
pushes=()
first=1
end=
while IFS= read -r line; do
  line="${line%$'\r'}"
  if [ "$line" = end ]; then
    end=1
  elif [ -n "$first" ]; then
    cwd="${line//\\//}"
    first=
  else
    pushes+=("$line")
  fi
done <<<"$parsed"
[ -n "$end" ] || exit 1
[ "${#pushes[@]}" -gt 0 ] || checked

. "$here/under-hq.sh" || exit 1
under_hq
worker=$?
[ "$worker" != 1 ] || checked

# resolve <base> <path>: the path read from base, the way cd and -C read it.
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

for push in "${pushes[@]}"; do
  IFS=$'\037' read -r cd_dir c_dir remote sources <<<"$push" || exit 1
  dir=$(resolve "$cwd" "$cd_dir") || exit 1
  dir=$(resolve "$dir" "$c_dir") || exit 1
  [ -d "$dir" ] || continue

  # A git that breaks can exit with the same number as one that doesn't know origin's
  # default or is outside a repo, so only its words count.
  outside=
  default=$(LC_ALL=C git -C "$dir" symbolic-ref refs/remotes/origin/HEAD 2>&1)
  case "$?:$default" in
    0:refs/remotes/origin/?*) default="${default#refs/remotes/origin/}" ;;
    128:*"is not a symbolic ref"*) default=main ;;
    128:*"not a git repository"*) default=main outside=1 ;;
    *) exit 1 ;;
  esac
  current=
  case "$sources" in
    bare* | head* | *$'\t'bare* | *$'\t'head*)
      current=$(git -C "$dir" symbolic-ref -q HEAD 2>/dev/null)
      case "$?:$current" in
        0:refs/heads/?*) current="${current#refs/heads/}" ;;
        128:) [ -n "$outside" ] || exit 1 ;;
        # 1 is off any branch, or a git that died, so ask in a way that answers.
        1:) off=$(git -C "$dir" rev-parse --symbolic-full-name HEAD 2>/dev/null) && [ "$off" = HEAD ] || exit 1 ;;
        *) exit 1 ;;
      esac ;;
  esac

  how=
  dest=
  for source in $sources; do
    kind="${source%%$'\036'*}"
    dest="${source#*$'\036'}"
    [ -n "$dest" ] || dest="$current"
    case "$kind" in
      all) how=all ;;
      bare) [ "$current" = "$default" ] && how="a bare \`git push\` on it" ;;
      head) [ "$current" = "$default" ] && how="HEAD on it" ;;
      "name:$default") how="its name" ;;
    esac
    [ -n "$how" ] && break
  done
  [ -n "$how" ] || continue
  # A remote the guard can't know, like one from mktemp, gets the benefit of the doubt.
  url=$(git -C "$dir" remote get-url --push "$remote" 2>/dev/null) || url="$remote"
  # An address can hold a token, and the advice below goes into the transcript.
  case "$remote" in *:*) remote="<remote>" ;; esac
  case "$url" in /* | [A-Za-z]:[/\\]* | '~'* | .* | file:* | *'$'* | *'`'*) continue ;; esac

  if [ "$worker" != 0 ]; then
    echo "Blocked: this push publishes \`$default\`, and \`hc ls\` didn't say whether this terminal is an hq worker's, which may not push it by name. Run it again, or push your own commit by its sha, like \`git push $remote <sha>:${dest:-$default}\`." >&2
  elif [ "$how" = all ]; then
    echo "Blocked: this push sends every matching branch, including \`$default\`, which every hq worker shares, so it can carry another worker's commits; push only your own commit by its sha, like \`git push $remote <sha>:$default\`." >&2
  else
    echo "Blocked: this push publishes \`$default\` by $how, and every hq worker shares that ref, so it can carry another worker's commits; push your own commit by its sha instead, like \`git push $remote <sha>:${dest:-$default}\`." >&2
  fi
  exit 2
done
checked
