#!/usr/bin/env bash
# For hq: starts one Claude Code worker, in a new worktree of its own. It looks
# before it acts, since a start typed by hand once went ahead although the check
# in the same command said the computer was full (2026-12-21): the name has to be
# free in hc and in Claude Code, the repo trusted, and the computer to have room, or nothing is made.
# It must stay portable to Git Bash on Windows and bash 3.2 on macOS.
#
#   start-worker.sh [options] <name> <brief file> <effort> "<goal>"
#   start-worker.sh --load
#
#   --from <ref>       what the branch starts from, else origin's default branch
#   --branch <branch>  else <GitHub user>/<name>
#   --repo <folder>    the repo, else the one this is run in
#   --in <folder>      work in this folder as it is, with no new worktree
#   --model <alias>    else opus
#   --chrome           keep Tommy's Chrome within reach, for research
#   --workflow         let it run one dynamic workflow
#   --continue         let it carry on by itself after a usage limit
#   --anyway           start even when the computer is full
#
# Prints the worker's address, like t7n. Exit 1 means nothing was started, 3
# that the computer is full, and 4 that hc didn't say, so look for it first. --load only prints the five-second sample.
here="$(cd "$(dirname "$0")" && pwd -P)"
state="$HOME/.local/state/hq"
# A worker slows the rest once less than this is left. Percentages, so one pair
# fits a small Mac and a big PC.
max_busy=80
min_free=25

usage() { sed -n '/^#   start-worker/,/^# Prints/p' "$here/start-worker.sh" | sed '$d; s/^# \{0,3\}//' >&2; exit 2; }
stop() { echo "start-worker: $1" >&2; exit "${2:-1}"; }

windows=
case "$(uname -s)" in MINGW* | MSYS* | CYGWIN*) windows=1 ;; esac

# Reads the processor over five seconds into $busy and the memory left into
# $free, as whole percentages, empty when they can't be read.
sample() {
  busy="" free=""
  if [ -n "$windows" ]; then
    read -r busy free <<<"$(powershell.exe -NoProfile -NonInteractive -Command '
      $busy = (Get-Counter "\Processor(_Total)\% Processor Time" -SampleInterval 5).CounterSamples[0].CookedValue
      $os = Get-CimInstance Win32_OperatingSystem
      "{0:0} {1:0}" -f $busy, (100 * $os.FreePhysicalMemory / $os.TotalVisibleMemorySize)' </dev/null 2>/dev/null | tr -d '\r')"
  else
    # The first reading covers the time since the Mac started.
    busy=$(LC_ALL=C top -l 2 -s 5 -n 0 2>/dev/null | awk '/^CPU usage/ { idle = $(NF - 1) } END { if (idle != "") printf "%.0f", 100 - idle }')
    free=$(sysctl -n kern.memorystatus_level 2>/dev/null)
  fi
  case "$busy" in *[!0-9]*) busy="" ;; esac
  case "$free" in *[!0-9]*) free="" ;; esac
}
say_load() { echo "the processor is ${busy:-?}% busy and ${free:-?}% of the memory is free"; }

from="" branch="" repo=. folder="" model=opus chrome="" workflow="" continue="" anyway=""
while :; do
  case "$1" in
    --from | --branch | --repo | --in | --model) [ $# -gt 1 ] && [ -n "$2" ] || usage ;;
  esac
  case "$1" in
    --load) sample; say_load; exit 0 ;;
    --from) from=$2; shift 2 ;;
    --branch) branch=$2; shift 2 ;;
    --repo) repo=$2; shift 2 ;;
    --in) folder=$2; shift 2 ;;
    --model) model=$2; shift 2 ;;
    --chrome) chrome=1; shift ;;
    --workflow) workflow=1; shift ;;
    --continue) continue=1; shift ;;
    --anyway) anyway=1; shift ;;
    -*) usage ;;
    *) break ;;
  esac
done
[ $# = 4 ] || usage
name=$1 brief=$2 effort=$3 goal=$4

# The sidebar shows 16 characters of a name.
printf '%s' "$name" | grep -qE '^[a-z0-9][a-z0-9-]{0,15}$' || stop "\"$name\" has to be a lowercase slug of at most 16 characters"
# save-close.sh skips these, so the worker's close would be lost.
case "$name" in test-*) stop "a name that starts with test- is for a throwaway session, whose close isn't saved; lead with what it changes" ;; esac
case "$effort" in low | medium | high | xhigh | max) ;; *) stop "there is no effort \"$effort\"" ;; esac
[ -n "$goal" ] || stop "the goal is empty"
message=$(cat "$brief" 2>/dev/null) && [ -n "$message" ] || stop "the brief $brief is empty or can't be read"

[ -z "$folder" ] || [ -d "$folder" ] || stop "there is no folder $folder"
[ -z "$folder" ] || repo=$folder
# The main checkout, whose trust covers its worktrees.
if git_dir=$(git -C "$repo" rev-parse --path-format=absolute --git-common-dir 2>/dev/null); then
  main=${git_dir%/.git}
elif [ -n "$folder" ]; then
  main=$(cd "$folder" && { pwd -W 2>/dev/null || pwd; })
else
  stop "$repo isn't in a git repo"
fi

# The address of the live terminal with this name, "none", or nothing when hc
# doesn't answer.
address_of_name() {
  hc ls --json 2>/dev/null </dev/null | jq -r --arg name "$name" '[.terminals[] | select(.name == $name) | .address][0] // "none"' | tr -d '\r'
}
live=$(address_of_name)
[ -n "$live" ] || stop "hc didn't answer, so I can't tell whether the name is free"
[ "$live" = none ] || stop "$live already has the name $name"
# Messages go by Claude Code's own name, which a session outside hc, or one
# renamed since, holds without hc knowing.
sessions=$(claude agents --json 2>/dev/null </dev/null | jq -r --arg name "$name" '[.[] | select(.name == $name) | .cwd // "a folder it does not name"][0] // "none"' 2>/dev/null | tr -d '\r')
[ -n "$sessions" ] || stop "Claude Code didn't answer, so I can't tell whether the name is free"
[ "$sessions" = none ] || stop "a live Claude Code session in $sessions already has the name $name, so messages could reach the wrong one"

# Claude Code stops at a trust prompt in a folder it doesn't know, and that
# prompt is Tommy's to answer.
trusted=$(jq --arg p "$main" '($p | ascii_downcase | gsub("\\\\"; "/") | rtrimstr("/")) as $want
  | any(.projects // {} | to_entries[]; (.key | ascii_downcase | gsub("\\\\"; "/") | rtrimstr("/")) == $want and .value.hasTrustDialogAccepted == true)' \
  "$HOME/.claude.json" 2>/dev/null | tr -d '\r')
[ "$trusted" != false ] || stop "Claude Code doesn't trust $main yet. Ask Tommy to open it there once and trust it"

if [ -z "$anyway" ]; then
  sample
  [ -n "$busy" ] || stop "couldn't read how busy the computer is; --anyway starts it without looking" 3
  [ "$busy" -lt "$max_busy" ] && [ "${free:-100}" -ge "$min_free" ] ||
    stop "the computer is full: $(say_load), and a worker needs under $max_busy% and at least $min_free%. Wait, or use --anyway" 3
fi

if [ -z "$folder" ]; then
  if [ -z "$branch" ]; then
    user=$(gh api user -q .login 2>/dev/null </dev/null | tr -d '\r')
    [ -n "$user" ] || stop "GitHub didn't say who you are; name the branch with --branch"
    branch="$user/$name"
  fi
  git -C "$main" fetch -q origin </dev/null 2>/dev/null || echo "start-worker: couldn't fetch, so this starts from what's here" >&2
  if [ -z "$from" ]; then
    from=$(git -C "$main" symbolic-ref -q --short refs/remotes/origin/HEAD) || from=origin/main
  fi
  folder="$HOME/.herdr/worktrees/${main##*/}/$(printf '%s' "$branch" | tr / -)"
  # git makes the branch before it looks at the folder, so both are checked first
  # and a branch left by a failure is this run's own.
  ! git -C "$main" show-ref -q --verify "refs/heads/$branch" || stop "couldn't make the worktree: the branch $branch is already there"
  [ ! -d "$folder" ] || [ -z "$(ls -A "$folder")" ] || stop "couldn't make the worktree: $folder is already there and holds files"
  why=$(git -C "$main" worktree add -q --no-track "$folder" -b "$branch" "$from" 2>&1) || {
    # A repo's own checkout hook can fail after the worktree is made.
    [ "$(git -C "$folder" branch --show-current 2>/dev/null)" != "$branch" ] || git -C "$main" worktree remove --force "$folder" >/dev/null 2>&1
    git -C "$main" branch -q -D "$branch" >/dev/null 2>&1
    stop "couldn't make the worktree: ${why:-git gave no reason, so a post-checkout hook may have failed}"
  }
  made=1
fi

# An old close under this name would read as this worker's, so it moves to the
# archive. The retro reads the worker's name off the front, so the suffix keeps
# the shape closeWorker in its day.mjs takes.
kept="$state/closes-archive/$name-$(date +%Y-%m-%d-%H%M%S)"
[ ! -f "$state/closes/seen/$name.md" ] || { mkdir -p "$state/closes-archive" && mv "$state/closes/seen/$name.md" "${kept}_seen.md"; }
if [ -f "$state/closes/$name.md" ]; then
  mkdir -p "$state/closes-archive" && mv "$state/closes/$name.md" "$kept.md" && echo "start-worker: an unread close of an older $name is now $kept.md" >&2
fi

# Tools a builder doesn't use, Tommy's Chrome among them, since it checks screens
# in a browser of its own. That takes about 17K tokens off every call (2.1.352).
off="Artifact,ReportFindings,ScheduleWakeup"
[ -n "$workflow" ] || off="$off,Workflow"
[ -n "$chrome" ] || off="$off,mcp__claude-in-chrome"
settings=()
if [ -n "$workflow" ]; then
  settings=(--settings '{"ultracode":true}')
elif [ -z "$continue" ]; then
  settings=(--settings '{"autoContinueAtUsageLimit":false}')
fi
# Git Bash otherwise rewrites what looks like a Unix path, in the brief too.
[ -z "$windows" ] || folder=$(cygpath -m "$folder")
# New work starts at its plan, so its row reads "Plan 1 of 5" until it says more.
# A session in a folder already there may only answer a question, which has no steps.
step=()
[ -z "$made" ] || step=(--label tc.step=plan)
# --disallowedTools takes a list, so a single-value flag follows it, or the brief
# would be read as more tool names.
errors=$(mktemp)
started=$(MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' hc run --bg --json --outlive-parent --no-notify \
  --name "$name" --cwd "$folder" --label "tc.goal=$goal" ${step[@]+"${step[@]}"} \
  claude --name "$name" --disallowedTools "$off" ${settings[@]+"${settings[@]}"} \
  --model "$model" --effort "$effort" "$message" 2>"$errors" </dev/null)
address=$(printf '%s' "$started" | jq -r '.address // empty' 2>/dev/null | tr -d '\r')
started="$started $(cat "$errors")"
rm -f "$errors"
# A worker that did start keeps its worktree, whatever hc printed.
[ -n "$address" ] || address=$(address_of_name)
[ -n "$address" ] || stop "hc didn't say whether it started, so look for $name before you try again: $started" 4
if [ "$address" = none ]; then
  # Only what this run made, so a second try can use the name. No worker ran there,
  # so any file in it is a checkout hook's.
  [ -z "$made" ] || { git -C "$main" worktree remove --force "$folder" && git -C "$main" branch -q -D "$branch"; } >/dev/null 2>&1
  stop "hc didn't start it: $started"
fi

# So a build or a test it runs gives way to the window Tommy is using.
if [ -n "$windows" ]; then
  pid=$(hc get "$address" --json 2>/dev/null </dev/null | jq -r '.pid // empty' | tr -d '\r')
  powershell.exe -NoProfile -NonInteractive -Command "(Get-Process -Id $pid -ErrorAction Stop).PriorityClass = 'BelowNormal'" </dev/null >/dev/null 2>&1 ||
    echo "start-worker: $address runs, but its priority couldn't be lowered" >&2
fi
# A repo's own servers wait for a yes in each new worktree, since the yes is kept
# in the checkout it was given in.
asks=$(cat "$folder/.claude/settings.json" "$folder/.claude/settings.local.json" "$HOME/.claude/settings.json" "$HOME/.claude/settings.local.json" 2>/dev/null |
  jq -rs --slurpfile servers "$folder/.mcp.json" 'if any(.[]; .enableAllProjectMcpServers == true) then empty
    else [($servers[0].mcpServers // {} | keys[])] - [.[] | (.enabledMcpjsonServers, .disabledMcpjsonServers) // [] | .[]] | select(length > 0) | join(", ") end' 2>/dev/null | tr -d '\r')
[ -z "$asks" ] || echo "start-worker: $address waits at a prompt about its repo's own servers ($asks), which only Tommy can answer. Tell them to open $name and answer it" >&2
echo "$address"
