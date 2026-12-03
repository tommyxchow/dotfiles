#!/usr/bin/env bash
# For hq: lists its done or idle workers, one line each, with a hint on whether
# the worker can end. On its own it only reads. With --apply it then ends each
# worker marked end whose status and turn haven't moved since the listing: it
# stops the worker's child terminals and any server left in its worktree, ends
# it with hc kill and hc rm, and moves its close to closes-archive/. It never
# deletes a worktree or branch, edits the board, or fetches. It must stay
# portable to Git Bash on Windows and bash 3.2 on macOS.
#
#   end    finished, its close is saved, no PR of its is open, the board's
#          Needs you doesn't name it, its close asks nothing, and nothing of
#          its own is unpushed
#   keep   a PR of its is open, Needs you names it, its close asks something,
#          or its board line says its goal is still on
#   check  anything this script can't judge, like a worker that hasn't
#          finished a turn, no close, a failed lookup, or unpushed work
#
# Finished means hc shows it done. OpenCode reports idle and never done, so an
# idle OpenCode worker with a close counts as finished too.
#
# hq ends a worker marked end without asking, so every doubt comes out as check.
# A worker's PRs are the ones on its checkout's branch plus every PR link in its
# close, on any GitHub host.

apply=""
case "$1" in
  --apply) apply=1 ;;
  "") ;;
  *) echo "usage: finished-workers.sh [--apply]" >&2; exit 2 ;;
esac

if [ -z "$HC_TERMINAL_ID" ]; then
  echo "finished-workers: HC_TERMINAL_ID is not set, so there is no hq to list workers for" >&2
  exit 1
fi

# Without this, a failed gh lookup would hide behind the jq that reads it.
set -o pipefail

state="$HOME/.local/state/hq"
closes="$state/closes"
board="$state/board.md"
pr_fields='.[] | "\(.state) \(.number) \(.url)"'

# A worker is a child of this terminal that runs an agent, which leaves out the
# dev servers a worker or hq started.
workers=$(hc ls --json | jq -r --arg me "$HC_TERMINAL_ID" '
  .terminals[]
  | select(.parent == $me and .agent != null and (.status == "done" or .status == "idle"))
  | [.address, (.name // .address), .cwd, .agent, .status, (.turn | tostring)] | @tsv') || exit 1
workers=$(printf '%s' "$workers" | tr -d '\r' | tr '\\' '/')

if [ -z "$workers" ]; then
  echo "No done or idle workers."
  exit 0
fi

# The lines of stdin that name $1 as a whole word, so nav-flicker doesn't match
# nav-flicker-test. index() matches literally, whatever the name holds.
lines_naming() {
  awk -v name="$1" '{
    start = 1
    while ((i = index(substr($0, start), name)) > 0) {
      at = start + i - 1
      before = at > 1 ? substr($0, at - 1, 1) : ""
      after = substr($0, at + length(name), 1)
      if (before !~ /[A-Za-z0-9_-]/ && after !~ /[A-Za-z0-9_-]/) { print; next }
      start = at + 1
    }
  }'
}

# One section of the board, from its header to the next one.
section() { [ -f "$board" ] && awk -v want="## $1" '/^## / { on = ($0 == want) } on' "$board" | tr -d '\r'; }
needs_you=$(section "Needs you")
worker_lines=$(section "Workers")

# Whether a close asks me something: a Next block anywhere, or a question or an
# ask in its last paragraph. A status report that only names another worker as
# blocked asks nothing.
close_asks() {
  local last
  grep -qE '^[*_ ]*Next( \(|:|[*_ ]*$)' "$1" && return 0
  last=$(tr -d '\r' <"$1" | awk 'BEGIN { RS = "" } { last = $0 } END { print last }')
  printf '%s\n' "$last" |
    grep -qiE "\?([[:space:]\"')*_]|$)|tell me|let me know|still open|want me to|should I|do you want|shall I"
}

# The numbers of this worker's PRs in one state, like "#41, #44".
numbers() { printf '%s\n' "$prs" | awk -v state="$1" '$1 == state { printf "%s#%s", sep, $2; sep = ", " }'; }

# A checkout's remote default branch, like origin/main, or nothing when it
# can't be told.
default_ref() {
  local ref
  ref=$(git -C "$1" symbolic-ref --short refs/remotes/origin/HEAD 2>/dev/null)
  if [ -n "$ref" ]; then
    printf '%s' "$ref"
  elif git -C "$1" rev-parse --verify --quiet origin/main >/dev/null 2>&1; then
    printf 'origin/main'
  elif git -C "$1" rev-parse --verify --quiet origin/master >/dev/null 2>&1; then
    printf 'origin/master'
  fi
}

# A linked worktree belongs to one worker. A main checkout may be shared with
# me and other sessions, so its loose changes can't be pinned on this worker.
is_own_worktree() {
  local dirs
  dirs=$(git -C "$1" rev-parse --path-format=absolute --git-dir --git-common-dir 2>/dev/null | tr -d '\r') || return 1
  [ "$(printf '%s\n' "$dirs" | sed -n 1p)" != "$(printf '%s\n' "$dirs" | sed -n 2p)" ]
}

# Sets $unpushed when the checkout at $1 holds work of this worker's that no
# remote has. $2 is set for a path only the close names.
unpushed_in() {
  local path="$1" sha
  if ! git -C "$path" rev-parse --git-dir >/dev/null 2>&1; then
    # Nothing was inspected, so it can't pass as clean: a path from the close
    # may be a real worktree that was parsed wrong, and a worker whose own
    # folder isn't a checkout did its work somewhere this script can't see.
    if [ -n "$2" ]; then
      unpushed="its close names $path, which can't be read as a checkout"
    else
      unpushed="its folder $path isn't a checkout, so unpushed work can't be ruled out"
    fi
    return
  fi
  if is_own_worktree "$path"; then
    # --no-optional-locks keeps status from taking the index lock, which could
    # fail a commit another session is making. Finder's .DS_Store isn't work.
    if [ -n "$(git --no-optional-locks -C "$path" status --porcelain 2>/dev/null |
      grep -vE '^\?\? (.*/)?\.DS_Store$' | head -n 1)" ]; then
      unpushed="uncommitted changes in $path"
    elif [ "$(git -C "$path" rev-list --count HEAD --not --remotes 2>/dev/null || echo 1)" -gt 0 ]; then
      unpushed="commits in $path that no remote has"
    fi
    return
  fi
  # A shared checkout is judged only by the commits the close names.
  [ -f "$close" ] || return
  for sha in $(tr -d '\r' <"$close" | grep -owE '[0-9a-f]{7,40}' | sort -u); do
    git -C "$path" cat-file -e "$sha^{commit}" 2>/dev/null || continue
    if [ -z "$(git -C "$path" branch -r --contains "$sha" 2>/dev/null | head -n 1)" ]; then
      unpushed="commit $sha in $path, which its close names, is on no remote"
      return
    fi
  done
}

# --apply: end the worker at $address unless it moved since the listing.
end_worker() {
  local now extra t ended=""
  now=$(hc get "$address" --json | jq -r '"\(.status.state // "") \(.turn)"' | tr -d '\r') || now=""
  if [ "$now" != "$status $turn" ]; then
    echo "      not ended: $name is ${now%% *} at turn ${now##* } now, not $status at turn $turn"
    return
  fi
  # Its children, like a dev server it started, and any server still running
  # in its own worktree. A shared checkout's servers may be someone else's.
  extra=$(hc ls --json | jq -r --arg w "$address" --arg me "$HC_TERMINAL_ID" --arg cwd "$cwd" --arg own "$own" '
    .terminals[]
    | (.cwd | gsub("\\\\"; "/")) as $at
    | select(.parent == $w
        or ($own == "1" and .agent == null and (.parent == $me or .parent == $w)
            and ($at == $cwd or ($at | startswith($cwd + "/")))))
    | .address' | tr -d '\r')
  for t in $extra; do
    hc kill "$t" >/dev/null 2>&1
    hc rm "$t" >/dev/null 2>&1 && ended="$ended $t"
  done
  hc kill "$address" >/dev/null 2>&1
  if ! hc rm "$address" >/dev/null 2>&1; then
    echo "      not ended: hc rm $address failed, so $name may still be running"
    return
  fi
  mkdir -p "$state/closes-archive" &&
    mv -f "$close" "$state/closes-archive/$name-$(date +%Y-%m-%d-%H%M%S).md"
  echo "      ended $name ($address)${ended:+, and its terminals$ended}; its close is in closes-archive/"
}

# The list comes in on its own descriptor so no command in the loop can read it.
while IFS=$'\t' read -r address name cwd agent status turn <&3; do
  close="$closes/$name.md"
  prs=""
  named=""
  lookup_failed=""
  line=$(printf '%s\n' "$worker_lines" | grep '^- ' | lines_naming "$name")

  finished=""
  if [ "$status" = done ]; then
    finished=1
  elif [ "$agent" = opencode ] && [ -f "$close" ] && ! printf '%s' "$line" | grep -qi 'goal on'; then
    finished=1
  fi

  # The default branch is skipped, since a fork's PR can also come from a
  # branch called main and would be counted as this worker's.
  branch=$(git -C "$cwd" branch --show-current 2>/dev/null)
  if [ -n "$finished" ] && [ -n "$branch" ] && [ "origin/$branch" != "$(default_ref "$cwd")" ]; then
    found=$(cd "$cwd" && gh pr list --head "$branch" --state all \
      --json number,state,url | jq -r "$pr_fields") || lookup_failed=1
    prs="$found"
  fi

  if [ -n "$finished" ] && [ -f "$close" ]; then
    for url in $(grep -oE 'https://[A-Za-z0-9.-]+/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/pull/[0-9]+' "$close" | sort -u); do
      found=$(gh pr view "$url" --json number,state,url | jq -r "[.] | $pr_fields") || lookup_failed=1
      prs=$(printf '%s\n%s' "$prs" "$found")
    done
    # Worktree paths the close names, in either slash style, with the markup
    # and punctuation around them trimmed off.
    named=$(tr '\\' '/' <"$close" |
      grep -oE "[^[:space:]\`'\"()]*\.herdr/worktrees/[^[:space:]\`'\"()/]+/[^[:space:]\`'\"()/]+" |
      sed -e 's|^[^A-Za-z~/]*||' -e "s|^~|$HOME|" -e 's|[^A-Za-z0-9_-]*$||' | grep . | sort -u)
  fi
  prs=$(printf '%s\n' "$prs" | tr -d '\r' | grep . | sort -u)

  unpushed=""
  own=""
  if [ -n "$finished" ]; then
    is_own_worktree "$cwd" && own=1
    unpushed_in "$cwd"
    while IFS= read -r path; do
      [ -z "$unpushed" ] || break
      [ -z "$path" ] || unpushed_in "$path" named
    done <<EOF
$named
EOF
  fi

  open=$(numbers OPEN)
  merged=$(numbers MERGED)

  if [ -z "$finished" ] && printf '%s' "$line" | grep -qi 'goal on'; then
    hint=keep why="its board line says its goal is still on"
  elif [ -z "$finished" ] && [ "$agent" = opencode ]; then
    hint=check why="idle with no close, so it may not have finished"
  elif [ -z "$finished" ]; then
    hint=check why="idle without finishing a turn"
  elif [ ! -f "$close" ]; then
    hint=check why="no close file, so its result can't be judged"
  elif [ -n "$open" ]; then
    hint=keep why="PR $open is still open"
  elif [ -n "$(printf '%s\n' "$needs_you" | lines_naming "$name")" ]; then
    hint=keep why="Needs you on the board still names it"
  elif close_asks "$close"; then
    hint=keep why="its close asks you something"
  elif [ -n "$lookup_failed" ]; then
    hint=check why="a PR lookup failed, so its PRs are unknown"
  elif [ -n "$unpushed" ]; then
    hint=check why="$unpushed"
  else
    hint=end why="done with its close saved, no open PR, and nothing unpushed${merged:+ (PR $merged merged)}"
  fi

  printf '%-5s %s (%s): %s\n' "$hint" "$name" "$address" "$why"
  [ -n "$apply" ] && [ "$hint" = end ] && end_worker
done 3<<EOF
$workers
EOF
