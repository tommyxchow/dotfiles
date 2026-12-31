#!/usr/bin/env bash
# HQ starts a Claude Code worker only after checking name, trust and capacity.
# A manual start ignored a full computer (2026-12-21). Git Bash and macOS bash 3.2.
#
#   start-worker.sh [options] <name> <brief file> <effort> "<goal>"
#   start-worker.sh --load
#   start-worker.sh --reserve-opencode <name>   check the name and reserve 20 seconds for an external start
#   --version-name     allow a version at the end of the name, like zod-4
#
#   --from <ref>       what the branch starts from, else origin's default branch
#   --branch <branch>  else <GitHub user>/<name>
#   --repo <folder>    the repo, else the one this is run in
#   --in <folder>      work in this folder as it is, with no new worktree
#   --doc <folder>     its subject's folder in ~/docs, else its branch's or its own name,
#                      or the doc in it that a skill names, like "retro/Retro 2026-12-24.md"
#   --model <alias>    else opus
#   --chrome           keep Tommy's Chrome within reach, for research
#   --workflow         let it run one dynamic workflow
#   --continue         let it carry on by itself after a usage limit
#   --shorten          a window of 250,000 tokens, so its chat is shortened near 217,000
#   --cache <5m|1h>    how long its chat stays cached, else 5m, with check-ins while it
#                      waits (docs/decisions.md). Set at the start only
#   --anyway           start even when the computer is full
#   --hooks            start from a branch that changes hooks, once Tommy has read them
#
# Keep the existing doc or create plan.md with the goal as its title.
#
# Prints the worker's address, like t7n. Exit 1 means nothing was started, 3
# that the computer is full or a worker is starting, and 4 that hc didn't say, so look for it first.
here="$(cd "$(dirname "$0")" && pwd -P)"
state="$HOME/.local/state/hq"
# The window --shorten sets (docs/decisions.md). Claude Code shortens a chat about 33,000 under it, and takes 100,000 or more.
shortens=250000
# A worker slows the rest once less than this is left. Percentages, so one pair
# fits a small Mac and a big PC.
max_busy=80
min_free=25
# What a worker comes to use, in MB, with its share of its windows and of the Linux
# that runs tests. Measured 12/24: free memory went from 51% to 3.5 GB of 31.1 while
# eight worked, 1.55 GB each. It takes about this many minutes to show in the free
# memory, so until then each one's room is kept. That counts what it already
# uses twice, which errs toward starting one later.
worker_mb=1600
settles=20
# Several starts can see the same session list before Claude Code reports even the first.
gap=20
starting="$state/starting"
claim=
clear_stale() {
  [ -d "$starting" ] || return 0
  local owners=("$starting"/owner-*)
  [ -n "$(find "$starting" -prune -mmin +1 2>/dev/null)" ] || return 0
  rm -f "${owners[@]}"
  rmdir "$starting" 2>/dev/null
}
refresh_start() {
  [ ! -f "$claim" ] || touch -c "$starting"
}
release_start() {
  [ ! -f "$claim" ] || { rm "$claim" && rmdir "$starting"; }
}
wait_message() { echo "a worker is just starting; try again in $1 second$([ "$1" = 1 ] || echo s)"; }
pause_reason() {
  local last worker left
  [ -f "$state/last-start" ] && read -r last worker <"$state/last-start" || return 1
  case "$last" in "" | *[!0-9]*) return 1 ;; esac
  left=$((last + gap - $(date +%s)))
  [ "$left" -gt 0 ] && [ "$left" -le "$gap" ] || return 1
  # OpenCode has no Claude name to wait for.
  if [ -n "$worker" ] && printf '%s' "$listed" | jq -e --arg n "$worker" 'any(.[]; .name == $n)' >/dev/null 2>&1; then return 1; fi
  wait_message "$left"
}
# Windows refuses memory once programs have reserved all of it and the page file, used or not, and
# then it stops things: on 12/25 a Blender render had reserved 19 GB, 0.9 of 55 GB was left, and
# HQ's background jobs went, while a quarter of the memory was still free.
min_reservable_mb=10000

usage() { sed -n '/^#   start-worker/,/^# Prints/p' "$here/start-worker.sh" | sed '$d; s/^# \{0,3\}//' >&2; exit 2; }
stop() { echo "start-worker: $1" >&2; exit "${2:-1}"; }

windows=
case "$(uname -s)" in MINGW* | MSYS* | CYGWIN*) windows=1 ;; esac

# Reads the processor over five seconds into $busy and the memory left into
# $free, as whole percentages, empty when they can't be read, all the memory
# there is into $total, in MB, and what can still be reserved into $reservable.
# That's empty on a Mac, which has no such limit. Its level also counts as free what
# programs use right now and only leaves out what's locked or compressed (Apple's
# vm_pageout.c, read 12/26), so it stays high for long. macOS's own word for short,
# from about half of that on, goes into $short: 1 is fine, 2 a warning, 4 critical.
sample() {
  busy="" free="" total="" reservable="" short=""
  if [ -n "$windows" ]; then
    local reading
    reading=$(powershell.exe -NoProfile -NonInteractive -Command '
      $ErrorActionPreference = "Stop"
      $busy = (Get-Counter "\Processor(_Total)\% Processor Time" -SampleInterval 5).CounterSamples[0].CookedValue
      $os = Get-CimInstance Win32_OperatingSystem
      "{0:0} {1:0} {2:0} {3:0}" -f $busy, (100 * $os.FreePhysicalMemory / $os.TotalVisibleMemorySize), ($os.TotalVisibleMemorySize / 1024), ($os.FreeVirtualMemory / 1024)' </dev/null 2>/dev/null) || reading=
    # read collapses blanks. A missing counter would put free memory in busy.
    reading=${reading%$'\r'}
    if [[ $reading =~ ^[0-9]+\ [0-9]+\ [0-9]+\ [0-9]+$ ]]; then
      read -r busy free total reservable <<<"$reading"
    fi
  else
    # The first reading covers the time since the Mac started.
    busy=$(LC_ALL=C top -l 2 -s 5 -n 0 2>/dev/null | awk '/^CPU usage/ { idle = $(NF - 1) } END { if (idle != "") printf "%.0f", 100 - idle }')
    free=$(sysctl -n kern.memorystatus_level 2>/dev/null)
    case "$(sysctl -n kern.memorystatus_vm_pressure_level 2>/dev/null)" in 2 | 4) short=1 ;; esac
    total=$(sysctl -n hw.memsize 2>/dev/null | awk '{ printf "%.0f", $1 / 1048576 }')
  fi
  case "$busy" in *[!0-9]*) busy="" ;; esac
  case "$free" in *[!0-9]*) free="" ;; esac
  case "$total" in "" | 0 | *[!0-9]*) total=16384 ;; esac
  case "$reservable" in *[!0-9]*) reservable="" ;; esac
}
# A worker runs on the account this session is on, which hc run alone can't do (run-as.mjs says why).
hc_run() {
  if [ -z "$CLAUDE_CONFIG_DIR" ]; then hc run "$@"; return; fi
  local script="$here/run-as.mjs"
  [ -z "$windows" ] || script=$(cygpath -m "$script")
  node "$script" "$@"
}
# Every live Claude Code session, as JSON, empty when Claude Code doesn't answer.
list_sessions() { listed=$(claude agents --json 2>/dev/null </dev/null | tr -d '\r'); }
# Samples, then says in $load how full the computer is. It fails when that is too
# full for one more worker. HQ and throwaway sessions aren't workers.
has_room() {
  local new count names
  sample
  load="the processor is ${busy:-?}% busy and ${free:-?}% of the memory is free"
  new=$(printf '%s' "$listed" | jq -r --argjson since "$((($(date +%s) - settles * 60) * 1000))" '[.[]
    | select((.startedAt // 0) > $since and (.name // "" | test("^(hq|hq-old|test-.*)$") | not)) | .name // "a session with no name"]
    | "\(length) \(join(", "))"' 2>/dev/null | tr -d '\r')
  count=${new%% *} names=${new#* }
  if [ -z "$new" ]; then
    load="$load, but Claude Code didn't say which workers just started"
  elif [ "$count" -gt 0 ] && [ -n "$free" ]; then
    free=$((free - (count * worker_mb * 100 + total - 1) / total))
    [ "$free" -ge 0 ] || free=0
    load="$load, $free% once room is left for what started in the last $settles minutes ($names)"
  fi
  if [ -n "$short" ]; then
    load="$load, but macOS says memory is short"
    return 1
  fi
  if [ -n "$reservable" ] && [ "$reservable" -lt "$min_reservable_mb" ]; then
    load="$load, but programs can still reserve $((reservable / 1000)) GB and a worker needs $((min_reservable_mb / 1000))"
    return 1
  fi
  [ -n "$busy" ] && [ "$busy" -lt "$max_busy" ] && [ "${free:-100}" -ge "$min_free" ]
}

cloud_hint() {
  local provider
  provider=$(cloud-sessions which </dev/null 2>/dev/null) || return
  # Match start-cloud.sh: only the main account has Claude's cloud set up.
  case "${provider%%$'\n'*}" in
    claude|claude$'\r') [ -z "$CLAUDE_CONFIG_DIR" ] || return ;;
    another|another$'\r') ;;
    *) return ;;
  esac
  printf ', or start-cloud.sh, for work that needs nothing from this computer'
}

reserve() {
  mkdir -p "$state" || stop "can't record starts; try again in $gap seconds" 3
  clear_stale
  if mkdir "$starting" 2>/dev/null; then
    claim="$starting/owner-$$"
    touch "$claim" || stop "can't record starts; try again in $gap seconds" 3
    trap release_start EXIT
  elif [ -z "$anyway" ]; then
    stop "$(wait_message "$gap")" 3
  fi
  [ -z "$anyway" ] || return 0
  list_sessions
  if reason=$(pause_reason); then stop "$reason" 3; fi
  if ! has_room; then
    [ -n "$busy" ] || stop "couldn't read how busy the computer is; try again in $gap seconds or use --anyway" 3
    stop "the computer is full: $load, and a worker needs under $max_busy% and at least $min_free%. Please try again in $gap seconds or use --anyway$(cloud_hint)" 3
  fi
}
record_start() {
  echo "$(date +%s) $1" >"$state/last-start" || echo "start-worker: couldn't record the start time" >&2
}

from="" branch="" repo=. folder="" subject="" model=opus chrome="" workflow="" continue="" shorten="" cache=5m anyway="" its_hooks="" opencode="" version_name=""
while :; do
  case "$1" in
    --from | --branch | --repo | --in | --doc | --model | --cache) [ $# -gt 1 ] && [ -n "$2" ] || usage ;;
  esac
  case "$1" in
    --reserve-opencode) opencode=1; shift ;;
    --version-name) version_name=1; shift ;;
    --load)
      clear_stale
      if [ -d "$starting" ]; then wait_message "$gap"; exit 0; fi
      list_sessions
      if reason=$(pause_reason); then echo "$reason"; exit 0; fi
      if has_room; then echo "there is room for a worker: $load"
      elif [ -n "$busy" ]; then echo "the computer is full: $load$(cloud_hint)"
      else echo "couldn't read how busy the computer is: $load"; fi
      exit 0 ;;
    --from) from=$2; shift 2 ;;
    --branch) branch=$2; shift 2 ;;
    --repo) repo=$2; shift 2 ;;
    --in) folder=$2; shift 2 ;;
    --doc) subject=$2; shift 2 ;;
    --model) model=$2; shift 2 ;;
    --chrome) chrome=1; shift ;;
    --workflow) workflow=1; shift ;;
    --continue) continue=1; shift ;;
    --shorten) shorten=1; shift ;;
    --cache) cache=$2; shift 2 ;;
    --anyway) anyway=1; shift ;;
    --hooks) its_hooks=1; shift ;;
    -*) usage ;;
    *) break ;;
  esac
done
if [ -n "$opencode" ]; then [ $# = 1 ] || usage
else [ $# = 4 ] || usage; fi
name=$1
[[ $name =~ ^[a-z0-9][a-z0-9-]{0,27}$ ]] || stop "\"$name\" has to be a lowercase slug of at most 28 characters"
case "$name" in
  test-*) stop "a name that starts with test- is for a throwaway session, whose close isn't saved; lead with what it changes" ;;
  *-*-*-*-*) stop "name what changes in four words or fewer" ;;
  *[0-9]) [ -n "$version_name" ] || stop "name what changes without a number at the end. For a version like zod-4, use --version-name" ;;
esac
if [ -n "$opencode" ]; then
  reserve
  record_start ""
  exit 0
fi
brief=$2 effort=$3 goal=$4
case "$effort" in low | medium | high | xhigh | max) ;; *) stop "there is no effort \"$effort\"" ;; esac
[ -n "$goal" ] || stop "the goal is empty"
case "$cache" in 5m | 1h) ;; *) stop "--cache takes 5m or 1h" ;; esac
# A ticket's doc is in the ticket's folder, whatever its worker is called.
[ -n "$subject" ] || case "${branch##*/}" in "" | .* | *[!A-Za-z0-9._-]*) subject=$name ;; *) subject=${branch##*/} ;; esac
doc_name=plan.md
case "$subject" in */*.md) doc_name=${subject#*/} subject=${subject%%/*} ;; esac
case "$doc_name" in .* | *[!A-Za-z0-9._\ -]*) stop "\"$doc_name\" has to be the name of a doc in ~/docs/$subject" ;; esac
case "$subject" in "" | .* | *[!A-Za-z0-9._-]*) stop "\"$subject\" has to be the name of a folder in ~/docs" ;; esac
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
list_sessions
sessions=$(printf '%s' "$listed" | jq -r --arg name "$name" '[.[] | select(.name == $name) | .cwd // "a folder it does not name"][0] // "none"' 2>/dev/null | tr -d '\r')
[ -n "$sessions" ] || stop "Claude Code didn't answer, so I can't tell whether the name is free"
[ "$sessions" = none ] || stop "a live Claude Code session in $sessions already has the name $name, so messages could reach the wrong one"

# Claude Code stops at a trust prompt in a folder it doesn't know, and that
# prompt is Tommy's to answer.
trusted=$(jq --arg p "$main" '($p | ascii_downcase | gsub("\\\\"; "/") | rtrimstr("/")) as $want
  | any(.projects // {} | to_entries[]; (.key | ascii_downcase | gsub("\\\\"; "/") | rtrimstr("/")) == $want and .value.hasTrustDialogAccepted == true)' \
  "${CLAUDE_CONFIG_DIR:-$HOME}/.claude.json" 2>/dev/null) || trusted=
trusted=${trusted%$'\r'}
[ "$trusted" != false ] || stop "Claude Code doesn't trust $main yet. Ask Tommy to open it there once and trust it"
[ "$trusted" = true ] || stop "I couldn't read whether Claude Code trusts $main. Check this account's .claude.json before starting a worker"

reserve

if [ -z "$folder" ]; then
  if [ -z "$branch" ]; then
    # From gh's own settings, which asks nobody. An older sign-in may not have it there, and `gh api` puts GitHub's error where the
    # answer goes: with the hour's requests used up, that became a branch's name (2026-12-24).
    user=$(gh config get -h github.com user 2>/dev/null </dev/null) || user=$(gh api user -q .login 2>/dev/null </dev/null) || user=
    user=${user%$'\r'}
    case "$user" in *[!A-Za-z0-9_-]*) user= ;; esac
    [ -n "$user" ] || stop "GitHub didn't say who you are; name the branch with --branch"
    branch="$user/$name"
  fi
  git -C "$main" fetch -q origin </dev/null 2>/dev/null || echo "start-worker: couldn't fetch, so this starts from what's here" >&2
  refresh_start
  default=$(git -C "$main" symbolic-ref -q --short refs/remotes/origin/HEAD) || default=origin/main
  from=${from:-$default}
  # Trust in the main checkout covers a new worktree, so hooks that someone's branch adds would run as the session starts,
  # with nothing asked, and a git hook kept in the repo as the branch is checked out. A folder's name is the same in any
  # case on Windows and a Mac. A branch this can't compare is stopped too, and one that isn't there fails below.
  if [ -z "$its_hooks" ] && git -C "$main" rev-parse -q --verify "$from^{commit}" >/dev/null; then
    known=$default
    git -C "$main" rev-parse -q --verify "$known^{commit}" >/dev/null || known=HEAD
    git_hooks=$(git -C "$main" config core.hooksPath)
    case "$git_hooks" in "" | /* | "~"* | [A-Za-z]:*) git_hooks=.claude ;; esac
    git -C "$main" diff --quiet "$known...$from" -- ":(top,icase).claude" ":(top,icase).mcp.json" ":(top,icase)${git_hooks#./}" 2>/dev/null ||
      stop "$from changes .claude, .mcp.json or a git hook, which would run at once. Unless it's a branch Tommy's own sessions made, have Tommy read those first. Then start it with --hooks"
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

# Archive older closes under the name and date that day.mjs reads.
kept="$state/closes-archive/$name-$(date +%Y-%m-%d-%H%M%S)"
[ ! -f "$state/closes/seen/$name.md" ] || { mkdir -p "$state/closes-archive" && mv "$state/closes/seen/$name.md" "${kept}_seen.md"; }
if [ -f "$state/closes/$name.md" ]; then
  mkdir -p "$state/closes-archive" && mv "$state/closes/$name.md" "$kept.md" && echo "start-worker: an unread close of an older $name is now $kept.md" >&2
fi

# Prepare the doc before the worker's card appears.
doc="$HOME/docs/$subject/$doc_name" wrote="" made_dir=""
if [ -e "$doc" ]; then
  about="It has what an earlier session wrote on this subject, so read it first and carry it on."
else
  [ -d "$HOME/docs/$subject" ] || made_dir=1
  mkdir -p "$HOME/docs/$subject" && printf '# %s\n\nVerdict: good, nothing for you: with HQ, just started\n\n## Where it stands\n\nJust started, reading what you asked for.\n\n**Why you have this:** HQ started `%s` on this at %s.\n\n## Details\n\nNothing here yet.\n' \
    "$goal" "$name" "$(LC_ALL=C date '+%I:%M%p' | sed 's/^0//' | tr '[:upper:]' '[:lower:]')" >"$doc" && wrote=1
  about="It only says that you just started."
fi
if [ -f "$doc" ]; then
  message="$message

Your one doc is ~/docs/$subject/$doc_name. $about It's on your card in Herdr and leads Tommy's Docs page, so the first sentence under \"Where it stands\" always says what you're doing now: change it when a step is done, never on a timer. ~/.claude/references/docs.md has the rest."
else
  echo "start-worker: couldn't make $doc, so $name starts without a doc" >&2
fi
case "${CLAUDE_CONFIG_DIR%[/\\]}" in
  *[/\\].claude2) message="$message

To avoid permission prompts on this account, redirect long output to a file in your own scratchpad and read it there.
Keep each command's output under 20,000 characters, and if a result says the full output was saved to a file, run the command again in parts and never open that file with a command, since that stops at a permission prompt.
Put anything worth saving in your close instead of writing a memory note." ;;
esac
message="$message

Before you write or change a test, read ~/.claude/references/testing.md.
Ask HQ any questions in your closing message. Question and plan tools are unavailable. Calls that need permission are denied, and 20 consecutive denials end the turn. Name each denied step and what it was for in your close. Never retry it another way."
# A turn that ends to wait would leave the cache to run out, and would wake HQ at each check-in.
[ "$cache" != 5m ] || message="$message

Your chat is cached for five minutes. While tests, CI, an install or a helper you started still runs and you have nothing else to do, don't end your turn: run \`wait-for --job\` in the Bash tool with a timeout of 300000, and again until that job's notice arrives. If it will run well past an hour, write your plan and stop instead. Once you've sent your close, don't check in."

# Tools a builder doesn't use, Tommy's Chrome among them, since it checks screens
# in a browser of its own. That takes about 17K tokens off every call (2.1.352).
off="Artifact,ReportFindings,ScheduleWakeup"
[ -n "$workflow" ] || off="$off,Workflow"
[ -n "$chrome" ] || off="$off,mcp__claude-in-chrome"
chosen=
if [ -n "$workflow" ]; then
  chosen='"ultracode":true'
elif [ -z "$continue" ]; then
  chosen='"autoContinueAtUsageLimit":false'
fi
chosen="$chosen${chosen:+,}\"promptCacheTtl\":\"$cache\""
# The variable beats a window saved in any settings.
env=
[ -z "$shorten" ] || env="\"CLAUDE_CODE_AUTO_COMPACT_WINDOW\":\"$shortens\""
# A check-in is a foreground command of almost four minutes, which the 60 seconds in settings.json would move to the background.
[ "$cache" != 5m ] || env="$env${env:+,}\"CLAUDE_CODE_AUTO_BACKGROUND_TIMEOUT_MS\":\"240000\""
[ -z "$env" ] || chosen="$chosen,\"env\":{$env}"
settings="{\"remoteControlAtStartup\":false,\"permissions\":{\"denyInsteadOfPrompting\":true},$chosen}"
# Git Bash otherwise rewrites what looks like a Unix path, in the brief too.
[ -z "$windows" ] || folder=$(cygpath -m "$folder")
# New work starts at its plan, so its row reads "Plan 1 of 5" until it says more.
# A session in a folder already there may only answer a question, which has no steps.
labels=(--label "tc.goal=$goal")
[ -z "$made" ] || labels+=(--label tc.step=plan)
[ ! -f "$doc" ] || labels+=(--label "tc.plan=~/docs/$subject/$doc_name")
# --disallowedTools takes a list, so a single-value flag follows it, or the brief
# would be read as more tool names.
errors=$(mktemp)
refresh_start
started=$(MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' hc_run --bg --json --outlive-parent --no-notify \
  --name "$name" --cwd "$folder" "${labels[@]}" \
  claude --name "$name" --disallowedTools "$off" --settings "$settings" \
  --model "$model" --effort "$effort" "$message" 2>"$errors" </dev/null)
address=$(printf '%s' "$started" | jq -r '.address // empty' 2>/dev/null | tr -d '\r')
started="$started $(cat "$errors")"
rm -f "$errors"
# A worker that did start keeps its worktree, whatever hc printed.
[ -n "$address" ] || address=$(address_of_name)
# An unanswered start may have succeeded. A definite refusal leaves the next start free.
if [ "$address" != none ]; then
  record_start "$name"
fi
[ -n "$address" ] || stop "hc didn't say whether it started, so look for $name before you try again: $started" 4
if [ "$address" = none ]; then
  # Only what this run made, so a second try can use the name. No worker ran there,
  # so any file in it is a checkout hook's.
  [ -z "$made" ] || { git -C "$main" worktree remove --force "$folder" && git -C "$main" branch -q -D "$branch"; } >/dev/null 2>&1
  [ -z "$wrote" ] || rm -f "$doc"
  [ -z "$made_dir" ] || rmdir "$HOME/docs/$subject" 2>/dev/null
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
if [ -n "$asks" ]; then
  where="$(node "$here/side.mjs" open "$address" 2>&1 </dev/null)" || where="It couldn't be opened on their right ($where), so tell them to open $name from the agents list."
  echo "start-worker: $address waits at a prompt about its repo's own servers ($asks), which only Tommy can answer. $where" >&2
fi
echo "$address"
