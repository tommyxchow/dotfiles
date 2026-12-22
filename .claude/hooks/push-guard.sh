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
# A worker is a terminal with an ancestor in herdr-core that carries the label
# tc.agent=hq or tc.agent=hq-retired: hq is the parent of every worker and
# every session a worker hands off to, a worker is the parent of a terminal it
# starts, and a retired HQ keeps its workers. A worker's own terminal carries
# no tc.agent label. HQ itself and the user's own sessions pass.
#
# Exit 2 blocks the command and shows stderr to the agent; exit 0 lets it run.
# Every doubt exits 0: outside the Herdr app, without jq or hc, when a lookup
# fails, or for a push inside $(...), which the parser reads as one word. It
# must stay portable to Git Bash on Windows and bash 3.2 on macOS.

# cat, not $(</dev/stdin), which Git Bash can't open when a Windows program
# like Claude Code pipes the input. A case filters it, so a command that
# isn't a push starts no other process.
input=$(cat)
case "$input" in
  *git*push*) ;;
  *) exit 0 ;;
esac
[ -n "$HC_TERMINAL_ID" ] || exit 0
command -v jq >/dev/null 2>&1 || exit 0
command -v hc >/dev/null 2>&1 || exit 0

case "${BASH_SOURCE[0]}" in
  */*) here="${BASH_SOURCE[0]%/*}" ;;
  *) here=. ;;
esac
[ -f "$here/push-guard.jq" ] || exit 0
parsed=$(jq -r -L "$here" -f "$here/push-guard.jq" <<<"$input" 2>/dev/null) || exit 0

cwd=
pushes=()
first=1
while IFS= read -r line; do
  line="${line%$'\r'}"
  if [ -n "$first" ]; then
    cwd="${line//\\//}"
    first=
  else
    pushes+=("$line")
  fi
done <<<"$parsed"
[ "${#pushes[@]}" -gt 0 ] || exit 0

# hc ls, not hc get: hc get on a worker marks its news seen, which can take a
# finish HQ's wait hasn't reported yet. The walk up the parents stops after
# 20, in case of a loop.
hqs=$(hc ls --label tc.agent=hq --json 2>/dev/null | jq -c '[.terminals[].address]' 2>/dev/null)
[ -n "$hqs" ] || exit 0
# HQ itself passes, even a successor started under the HQ it replaced, which
# relabels itself hq-retired and keeps its workers.
[ "$(jq -r --arg me "$HC_TERMINAL_ID" 'index($me) != null' <<<"$hqs" 2>/dev/null | tr -d '\r')" = false ] || exit 0
retired=$(hc ls --label tc.agent=hq-retired --json 2>/dev/null | jq -c '[.terminals[].address]' 2>/dev/null)
hqs=$(jq -c --argjson retired "${retired:-[]}" '. + $retired' <<<"$hqs" 2>/dev/null) || exit 0
under_hq=$(hc ls --json 2>/dev/null | jq -r --arg me "$HC_TERMINAL_ID" --argjson hqs "$hqs" '
  (.terminals | map({key: .address, value: (.parent // null)}) | from_entries) as $parents
  | [limit(21; $me | recurse($parents[.] // empty))][1:]
  | any(.[]; . as $address | $hqs | index($address) != null)' 2>/dev/null)
[ "${under_hq%$'\r'}" = true ] || exit 0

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
  IFS=$'\037' read -r cd_dir c_dir remote sources <<<"$push"
  dir=$(resolve "$cwd" "$cd_dir")
  dir=$(resolve "$dir" "$c_dir")
  [ -d "$dir" ] || continue

  default=$(git -C "$dir" symbolic-ref -q --short refs/remotes/origin/HEAD 2>/dev/null)
  default="${default#*/}"
  [ -n "$default" ] || default=main
  current=
  case "$sources" in
    bare* | head* | *$'\t'bare* | *$'\t'head*)
      current=$(git -C "$dir" symbolic-ref -q --short HEAD 2>/dev/null) ;;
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
  case "$url" in /* | [A-Za-z]:[/\\]* | '~'* | .* | file:* | *'$'* | *'`'*) continue ;; esac

  if [ "$how" = all ]; then
    echo "Blocked: this push sends every matching branch, including \`$default\`, which every hq worker shares, so it can carry another worker's commits; push only your own commit by its sha, like \`git push $remote <sha>:$default\`." >&2
  else
    echo "Blocked: this push publishes \`$default\` by $how, and every hq worker shares that ref, so it can carry another worker's commits; push your own commit by its sha instead, like \`git push $remote <sha>:${dest:-$default}\`." >&2
  fi
  exit 2
done
exit 0
