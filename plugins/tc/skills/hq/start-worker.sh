#!/usr/bin/env bash
# HQ starts a worker only after checking name, trust and capacity.
# A manual start ignored a full computer (2026-12-21). Git Bash and macOS bash 3.2.
#
#   start-worker.sh --screen|--no-screen [options] <name> <brief file> <effort> "<goal>"
#   start-worker.sh --load
#   start-worker.sh --reserve-opencode <name>   check the name and reserve 20 seconds for an external start
#   --version-name     allow a version at the end of the name, like zod-4
#
#   --screen           the work is on a screen, which adds the design words
#   --no-screen        it isn't
#   --report-only      give findings to HQ without changing the repo
#   --opencode <provider/model>  an OpenCode worker, only where ~/.local/state/hq/builders.md is
#   --plan             with --opencode, its plan waits for a yes, so it starts in the plan agent
#   --size small|medium|big   expected size at launch
#   --guess 10-30      HQ's low and high estimate in minutes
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
# A brief holds only the task. What every brief says is added from brief-words.md.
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

usage() { sed -n '/^#   start-worker/,/^# A brief holds/p' "$here/start-worker.sh" | sed '$d; s/^# \{0,3\}//' >&2; exit 2; }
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
  # Its work runs on another computer's models and gives way to Tommy's window, so only memory holds an OpenCode one.
  [ -n "$busy" ] && { [ -n "$opencode" ] || [ "$busy" -lt "$max_busy" ]; } && [ "${free:-100}" -ge "$min_free" ]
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

# From gh's own settings, which asks nobody. An older sign-in may not have it there, and `gh api` puts GitHub's error where the
# answer goes: with the hour's requests used up, that became a branch's name (2026-12-24).
github_user() {
  local user
  user=$(gh config get -h github.com user 2>/dev/null </dev/null) || user=$(gh api --hostname github.com user -q .login 2>/dev/null </dev/null) || user=
  user=${user%$'\r'}
  case "$user" in *[!A-Za-z0-9_-]*) user= ;; esac
  printf '%s' "$user"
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
    [ -n "$reserving" ] || node "$here/job-times.mjs" "$state" room "$name" </dev/null 2>/dev/null || :
    stop "the computer is full: $load, and a worker needs under $max_busy% and at least $min_free%. Please try again in $gap seconds or use --anyway$(cloud_hint)" 3
  fi
}
record_start() {
  echo "$(date +%s) $1" >"$state/last-start" || echo "start-worker: couldn't record the start time" >&2
}

size="" guess="" report=""
user="" from="" branch="" repo=. folder="" subject="" model=opus chrome="" workflow="" continue="" shorten="" cache=5m anyway="" its_hooks="" reserving="" version_name="" screen="" opencode="" plan="" claude_only="" left=""
while :; do
  case "$1" in
    --from | --branch | --repo | --in | --doc | --model | --cache | --opencode | --size | --guess) [ $# -gt 1 ] && [ -n "$2" ] || usage ;;
  esac
  case "$1" in
    --size) case "$2" in small | medium | big) size=$2; shift 2 ;; *) usage ;; esac ;;
    --guess)
      [[ $2 =~ ^(0|[1-9][0-9]{0,4})-([1-9][0-9]{0,4})$ ]] && [ "${2%-*}" -le "${2#*-}" ] || usage
      guess=$2; shift 2 ;;
    --reserve-opencode) reserving=1; shift ;;
    --screen) screen=1; shift ;;
    --no-screen) screen=0; shift ;;
    --report-only) report=1; shift ;;
    --opencode) opencode=$2; shift 2 ;;
    --plan) plan=1; shift ;;
    --version-name) version_name=1; shift ;;
    --load)
      clear_stale
      if [ -d "$starting" ]; then wait_message "$gap"; exit 0; fi
      list_sessions
      if reason=$(pause_reason); then echo "$reason"; exit 0; fi
      if has_room; then echo "there is room for a worker: $load"
      elif [ -n "$busy" ]; then
        echo "the computer is full: $load$(cloud_hint)"
        script="$here/holding.mjs" folder="$state"
        [ -z "$windows" ] || script=$(cygpath -m "$script") folder=$(cygpath -m "$folder")
        mkdir -p "$state" && node "$script" "$folder" </dev/null
      else echo "couldn't read how busy the computer is: $load"; fi
      exit 0 ;;
    --from) from=$2; shift 2 ;;
    --branch) branch=$2; shift 2 ;;
    --repo) repo=$2; shift 2 ;;
    --in) folder=$2; shift 2 ;;
    --doc) subject=$2; shift 2 ;;
    --model) claude_only=$1; model=$2; shift 2 ;;
    --chrome) claude_only=$1; chrome=1; shift ;;
    --workflow) claude_only=$1; workflow=1; shift ;;
    --continue) claude_only=$1; continue=1; shift ;;
    --shorten) claude_only=$1; shorten=1; shift ;;
    --cache) claude_only=$1; cache=$2; shift 2 ;;
    --anyway) anyway=1; shift ;;
    --hooks) its_hooks=1; shift ;;
    -*) usage ;;
    *) break ;;
  esac
done
if [ -n "$reserving" ]; then [ $# = 1 ] || usage
else [ $# = 4 ] && [ -n "$screen" ] || usage; fi
name=$1
[[ $name =~ ^[a-z0-9][a-z0-9-]{0,27}$ ]] || stop "\"$name\" has to be a lowercase slug of at most 28 characters"
case "$name" in
  test-*) stop "a name that starts with test- is for a throwaway session, whose close isn't saved; lead with what it changes" ;;
  *-*-*-*-*) stop "name what changes in four words or fewer" ;;
  *[0-9]) [ -n "$version_name" ] || stop "name what changes without a number at the end. For a version like zod-4, use --version-name" ;;
esac
if [ -n "$reserving" ]; then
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
[ -r "$here/brief-words.md" ] || stop "$here/brief-words.md, which every brief takes its standing words from, can't be read"
[ -z "$plan" ] || [ -n "$opencode" ] || stop "--plan is for --opencode workers"
if [ -n "$opencode" ]; then
  [ -z "$claude_only" ] || stop "an OpenCode worker takes no $claude_only"
  # Only a computer whose own notes name it has another provider's models.
  [ -f "$state/builders.md" ] || stop "there is no $state/builders.md, so this computer has no OpenCode workers"
  case "$opencode" in ?*/?*) ;; *) stop "--opencode takes the provider and the model, like provider/model" ;; esac
  command -v opencode >/dev/null || stop "OpenCode isn't installed"
fi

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
# One look answers both whether the name is free and who else is in this repo, in any of its worktrees.
trees=$main
for file in "$git_dir"/worktrees/*/gitdir; do
  [ -r "$file" ] && read -r path <"$file" && trees="$trees"$'\n'"${path%/.git}"
done
# The folders go in ahead of hc's answer, since as an argument they pass the 32 KB Windows allows a command: 523 worktrees did (2026-12-31).
seen=$({ printf '%s\n' "$trees" | jq -Rs .; hc ls --json 2>/dev/null </dev/null; } | jq -rs --arg me "$HC_TERMINAL_ID" --arg name "$name" '
  def plain: gsub("\\\\"; "/") | ascii_downcase | rtrimstr("/");
  (.[0] | split("\n") | map(rtrimstr("\r") | select(. != "") | {is: ., as: plain})) as $all
  | .[1]
  | ([.terminals[] | select(.name == $name) | .address][0] // "none"),
    ([.terminals[]
      | select((.state // "live") == "live" and .address != $me and .name != "hq" and .name != $name
          and (.labels["tc.agent"] // "") != "hq" and (.agent // "" | test("^(claude|opencode|codex)")))
      | ((.cwd // "") | plain) as $at
      | ([$all[] | select(.as as $tree | $at == $tree or ($at | startswith($tree + "/")))] | max_by(.as | length)) as $tree
      | select($tree != null) | "`\(.name // .address)` in \($tree.is)"]
    | join(", "))' 2>/dev/null)
seen=${seen//$'\r'/}
live=${seen%%$'\n'*} others=""
case "$seen" in *$'\n'*) others=${seen#*$'\n'} ;; esac
[ -n "$live" ] || stop "hc didn't answer, so I can't tell whether the name is free"
[ "$live" = none ] || stop "$live already has the name $name"
if [ -z "$opencode" ]; then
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
fi

[ -n "$report" ] || exec 4< <(git -C "${folder:-$main}" config --get-regexp '^remote\..*\.(push)?url$' 2>/dev/null; echo "exit $?")
reserve

# Even a failed checkout hook can leave work. Check ignored files too: Git's
# ordinary worktree removal would take those with it. Never force a removal.
undo_checkout() {
  local dirty
  [ -n "$made" ] || return
  # A failed filter can leave just our branch. Git may already have
  # removed the checkout, or left the empty directory we gave it.
  if [ "${1:-}" = incomplete ] && [ ! -L "$folder" ] &&
     { [ ! -e "$folder" ] ||
       { [ -n "$owned" ] && [ "$owned" != 0 ] &&
         [ "$(ls -di "$folder" 2>/dev/null | awk '{print $1}')" = "$owned" ] &&
         rmdir "$folder" 2>/dev/null; }; } &&
     git -C "$main" update-ref -d "refs/heads/$branch" "$tip"; then return; fi
  if [ -n "$owned" ] && [ "$owned" != 0 ] && [ -f "$folder/.git" ] &&
     [ "$(ls -di "$folder" 2>/dev/null | awk '{print $1}')" = "$owned" ] &&
     [ "$(git -C "$folder" symbolic-ref HEAD)" = "refs/heads/$branch" ] &&
     [ "$(git -C "$folder" rev-parse HEAD)" = "$tip" ] &&
     dirty=$(git -C "$folder" status --porcelain --ignored --untracked-files=all) && [ -z "$dirty" ] &&
     git -C "$main" worktree remove "$folder" &&
     git -C "$main" update-ref -d "refs/heads/$branch" "$tip"; then return; fi
  left="; check $folder and the branch $branch before trying again"
}
made="" wrote="" made_dir="" session=""
if [ -z "$folder" ]; then
  if [ -z "$branch" ]; then
    user=$(github_user)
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
    changed=$(git -C "$main" diff --name-only "$known...$from" -- ${opencode:+":(top,icase).opencode" ":(top,icase)opencode.json" ":(top,icase)opencode.jsonc"} ":(top,icase).claude" ":(top,icase).mcp.json" ":(top,icase)${git_hooks#./}" 2>/dev/null) ||
      changed="files it couldn't compare"
    [ -z "$changed" ] ||
      stop "$from changes ${changed//$'\n'/, }, which would run at once. Unless it's a branch Tommy's own sessions made, have Tommy read those first. Then start it with --hooks"
  fi
  folder="$HOME/.herdr/worktrees/${main##*/}/$(printf '%s' "$branch" | tr / -)"
  git check-ref-format "refs/heads/$branch" || stop "couldn't make the worktree: invalid branch name"
  tip=$(git -C "$main" rev-parse --verify --end-of-options "$from^{commit}" 2>/dev/null) || stop "couldn't make the worktree from $from"
  ! git -C "$main" show-ref -q --verify "refs/heads/$branch" || stop "couldn't make the worktree: the branch $branch is already there"
  owned=""
  if mkdir -p "${folder%/*}" && mkdir "$folder" 2>/dev/null; then
    owned=$(ls -di "$folder" | awk '{print $1}')
  elif [ ! -d "$folder" ] || [ -L "$folder" ] || ! inside=$(ls -A "$folder") || [ -n "$inside" ]; then
    stop "couldn't make the worktree: check whether $folder holds files or is unavailable"
  fi
  why=$(git -C "$main" branch --no-track -- "$branch" "$tip" 2>&1) || {
    [ -z "$owned" ] || rmdir "$folder" 2>/dev/null
    stop "couldn't make the worktree: $why"
  }
  made=1
  why=$(git -C "$main" worktree add -q "$folder" "$branch" 2>&1) || {
    undo_checkout incomplete
    stop "couldn't make the worktree: ${why:-git gave no reason, so a post-checkout hook may have failed}$left"
  }
fi

# Archive older closes under the name and date that day.mjs reads.
kept="$state/closes-archive/$name-$(date +%Y-%m-%d-%H%M%S)"
[ ! -f "$state/closes/seen/$name.md" ] || { mkdir -p "$state/closes-archive" && mv "$state/closes/seen/$name.md" "${kept}_seen.md"; }
if [ -f "$state/closes/$name.md" ]; then
  mkdir -p "$state/closes-archive" && mv "$state/closes/$name.md" "$kept.md" && echo "start-worker: an unread close of an older $name is now $kept.md" >&2
fi

# Prepare the doc before the worker's card appears.
doc="$HOME/docs/$subject/$doc_name"
if [ -e "$doc" ]; then
  about="It has what an earlier session wrote on this subject, so read it first and carry it on."
else
  mkdir -p "$HOME/docs" && mkdir "$HOME/docs/$subject" 2>/dev/null && made_dir=1
  initial=$(printf '# %s\n\nVerdict: good, nothing for you: with HQ, just started\n\n## Where it stands\n\nJust started, reading what you asked for.\n\n**Why you have this:** HQ started `%s` on this at %s.\n\n## Details\n\nNothing here yet.\n' \
    "$goal" "$name" "$(LC_ALL=C date '+%I:%M%p' | sed 's/^0//' | tr '[:upper:]' '[:lower:]')")
  if (set -C; printf '%s\n' "$initial" >"$doc"); then
    wrote=$(ls -di "$doc" | awk '{print $1}')
    about="It only says that you just started."
  else
    about="Read it first and carry it on."
  fi
fi
if [ ! -f "$doc" ]; then
  echo "start-worker: couldn't make $doc, so $name starts without a doc" >&2
fi

# The standing words: brief-words.md's sections that fit this worker, with their blanks filled.
want=" all "
[ ! -f "$doc" ] || want="$want doc "
[ "$screen" != 1 ] || want="$want screen "
if [ -n "$report" ]; then want="$want report "; else want="$want build "; fi
if [ -n "$opencode" ]; then
  want="$want opencode-note "
  [ -n "$report" ] || want="$want opencode "
  when="Once HQ says it's reviewed and its findings are fixed, "
else
  want="$want claude "
  when="From the start, "
  case "${CLAUDE_CONFIG_DIR%[/\\]}" in *[/\\].claude2) want="$want claude2 " ;; esac
  # A turn that ends to wait would leave the cache to run out, and would wake HQ at each check-in.
  if [ -z "$report" ]; then
    want="$want claude-build "
    [ "$cache" != 5m ] || want="$want cache "
  fi
fi
# A sign-in can change between starts. Only whether the repo is a fork belongs to the repo.
own_repo() {
  local repo verdict fork=""
  case "$1" in *[!A-Za-z0-9._/-]*) return 1 ;; esac
  [ -n "$user" ] || user=$(github_user)
  [ -n "$user" ] || { unknown_login=1; return 1; }
  shopt -s nocasematch
  [[ ${1%/*} = "$user" ]] || { shopt -u nocasematch; return 1; }
  [ ! -r "$state/repo-forks" ] || while read -r repo verdict; do
    [[ $repo != "$1" ]] || fork=${verdict%$'\r'}
  done <"$state/repo-forks"
  shopt -u nocasematch
  if [ -z "$fork" ]; then
    fork=$(gh api --hostname github.com "repos/$1" --jq .fork 2>/dev/null </dev/null) || return 1
    fork=${fork%$'\r'}
    case "$fork" in true|false) mkdir -p "$state" && echo "$1 $fork" >>"$state/repo-forks" ;; esac
  fi
  [ "$fork" = false ]
}
# A repo is mine when every remote is on this computer or is my own on github.com and no fork, with none called upstream.
# Anything it can't tell for sure counts as someone else's, since mine carries the word to push.
if [ -z "$report" ]; then
  proven=1 found="" unknown_login=""
  github='^(https://([^/@]*@)?|(ssh://)?git[@])github\.com[/:]([^/]+/[^/]+)/?$'
  while read -r key url <&4; do
    url=${url%$'\r'}
    case "$key" in exit) found=$url; continue ;; remote.upstream.*) proven= ;; esac
    case "$url" in "" | /* | ./* | ../* | [A-Za-z]:[/\\]* | file:///*) continue ;; esac
    [[ $url =~ $github ]] && own_repo "${BASH_REMATCH[4]%.git}" || proven=
  done
  exec 4<&-
  # Git must confirm the repo and every remote (exit 1 means no remote).
  if [ -n "$git_dir" ] && { [ "$found" = 0 ] || [ "$found" = 1 ]; } && [ -n "$proven" ]; then
    want="$want mine "
    if [ -n "$opencode" ]; then want="$want opencode-ci "; else want="$want claude-ci "; fi
  elif [ -n "$unknown_login" ]; then
    echo "start-worker: GitHub didn't say who you are, so say in the brief what it may push" >&2
  else
    echo "start-worker: this repo isn't one of yours by its remote, so say in the brief what it may push" >&2
  fi
  [ -z "$others" ] || want="$want others "
fi
words="" on=""
while IFS= read -r line || [ -n "$line" ]; do
  case "$line" in
    "## "*) case "$want" in *" ${line#\#\# } "*) on=1 ;; *) on= ;; esac ;;
    *) [ -z "$on" ] || [ -z "$words$line" ] || words="$words${line%$'\r'}"$'\n' ;;
  esac
done <"$here/brief-words.md"
while [[ $words = *$'\n' ]]; do words=${words%$'\n'}; done
note="$here/note.mjs"
[ -z "$windows" ] || note=$(cygpath -m "$note")
# A & in a value would stand for the blank itself (bash 5.2).
shopt -u patsub_replacement 2>/dev/null
words=${words//\{doc\}/"~/docs/$subject/$doc_name"}
words=${words//\{about\}/$about}
words=${words//\{others\}/$others}
words=${words//\{when\}/$when}
words=${words//\{note\}/$note}
words=${words//\{name\}/$name}
# Count the task before adding the standing instructions. Only the count
# and the first line of the goal go to the timing recorder.
parts=0 bullets=0
while IFS= read -r item; do
  if [[ $item =~ ^[0-9]+[.\)][[:space:]] ]]; then parts=$((parts + 1))
  elif [[ $item =~ ^[-*][[:space:]] ]]; then bullets=$((bullets + 1)); fi
done <<<"$message"
[ "$parts" -gt 0 ] || parts=$bullets
[ "$parts" -gt 0 ] || parts=1
message="$message

$words"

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
undo() {
  undo_checkout
  if [ -n "$wrote" ] && [ "$wrote" != 0 ] && [ -f "$doc" ] && [ ! -L "$doc" ] &&
     [ "$(ls -di "$doc" | awk '{print $1}')" = "$wrote" ] && printf '%s\n' "$initial" | cmp -s - "$doc"; then
    rm "$doc" && { [ -z "$made_dir" ] || rmdir "$HOME/docs/$subject" 2>/dev/null; }
  fi
}
# Git Bash would rewrite what looks like a path in the words and the settings.
asis() { MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' "$@"; }
errors=$(mktemp)
refresh_start
if [ -n "$opencode" ]; then
  # Its session first, then a window on it in Mini with tool calls shown, and only then the brief: nothing works
  # where the window didn't open.
  body=$(asis jq -nc --arg p "${opencode%%/*}" --arg m "${opencode#*/}" --arg v "$effort" --arg d "$folder" --arg plan "$plan" \
    '{model: {providerID: $p, id: $m, variant: $v}, location: {directory: $d}} + (if $plan == "1" then {agent: "plan"} else {} end)')
  reply=$(asis opencode api session.create -d "$body" 2>"$errors" </dev/null)
  result=$?
  session=$(jq -rs 'select(length == 1) | .[0].data.id | strings | select(test("^ses_[A-Za-z0-9_-]+$"))' <<<"$reply" 2>/dev/null | tr -d '\r')
  if [ "$result" != 0 ] || [ -z "$session" ]; then
    why=$(head -c 320 "$errors")
    rm -f "$errors"
    # OpenCode gives the validation error on stdout and the HTTP status on stderr.
    if [ "$result" != 0 ] && [[ $why = "HTTP 400 Bad Request"* ]] &&
       jq -es 'length == 1 and .[0]._tag == "InvalidRequestError" and (.[0].data.id == null)' <<<"$reply" >/dev/null 2>&1; then
      undo
      stop "OpenCode refused session creation: ${reply:0:320}$left"
    fi
    why=${why:-$reply}
    stop "OpenCode didn't confirm session creation. Look for $name in $folder before trying again. Kept $doc.${why:+ ${why:0:320}}" 4
  fi
  program=$(command -v env)
  [ -z "$windows" ] || program=$(cygpath -m "$program")
  started=$(asis hc run --bg --json --outlive-parent --no-notify --name "$name" --cwd "$folder" "${labels[@]}" \
    -- "$program" 'OPENCODE_CLI_CONFIG_CONTENT={"mini":{"tools":"show"}}' opencode mini -s "$session" 2>"$errors" </dev/null)
else
  # --disallowedTools takes a list, so a single-value flag follows it, or the brief
  # would be read as more tool names.
  started=$(asis hc_run --bg --json --outlive-parent --no-notify \
    --name "$name" --cwd "$folder" "${labels[@]}" \
    claude --name "$name" --disallowedTools "$off" --settings "$settings" \
    --model "$model" --effort "$effort" "$message" 2>"$errors" </dev/null)
fi
result=$?
address=$(printf '%s' "$started" | jq -r '.address | strings | select(test("^t[a-z0-9]+$"))' 2>/dev/null | tr -d '\r')
refused=""
if [ "$result" != 0 ] && [ -z "$started" ] && jq -es 'length == 1 and .[0].error.kind == "spawn_failed"' "$errors" >/dev/null 2>&1; then
  refused=1
fi
why=$(head -c 320 "$errors")
why=${why:-${started:0:320}}
rm -f "$errors"
# A worker that did start keeps its worktree, whatever hc printed.
[ -n "$address" ] || address=$(address_of_name)
# An unanswered start may have succeeded. A definite refusal leaves the next start free.
if [ "$address" != none ] || [ -z "$refused" ]; then
  # OpenCode has no Claude name to wait for.
  if [ -n "$opencode" ]; then record_start ""; else record_start "$name"; fi
fi
# Its line in HQ's schedule, where it has one, is under way from here on, so nothing starts it twice.
on_schedule() {
  printf '%s\n' "${goal%%$'\n'*}" |
    node "$here/job-times.mjs" "$state" start "$name" "$address" "${main##*/}" "${opencode:-$model}" "$effort" "$screen" "$size" "$guess" "$parts" 2>/dev/null ||
    echo "start-worker: couldn't record this timing" >&2
  [ -f "$state/schedule.json" ] || return 0
  local script="$here/schedule.mjs"
  [ -z "$windows" ] || script=$(cygpath -m "$script")
  node "$script" started "$name" --if-there </dev/null >&2 || echo "start-worker: $name runs, but its line in the schedule couldn't be marked" >&2
}
unsent=""
[ -z "$session" ] || unsent=", and its brief wasn't sent to session $session"
if [ "$address" = none ] && [ -n "$refused" ]; then
  undo
  stop "hc refused to start $name$unsent$left${why:+: $why}"
fi
[ -n "$address" ] && [ "$address" != none ] ||
  stop "hc didn't say whether it started$unsent. Look for $name with hc ls --all before trying again. Kept $folder and $doc.${why:+ $why}" 4

if [ -n "$opencode" ]; then
  unknown_start() {
    stop "$1 Check $name with hc get $address and look in session $session before another start. Kept $folder and $doc." 4
  }
  # Bound each read as well as the whole wait. A recycled address or a
  # different session with this name isn't the Mini we opened.
  node "$here/mini-ready.mjs" "$address" "$name" "$session" "$BASH" "$(command -v hc)" </dev/null ||
    unknown_start "Couldn't verify OpenCode's window. No brief sent."
  text=$(printf '<hc from="hq">\n%s\n</hc>' "$message")
  body=$(asis jq -nc --arg t "$text" '{text: $t}') || unknown_start "Couldn't prepare the brief."
  asis opencode api session.prompt --param "sessionID=$session" -d "$body" >/dev/null 2>&1 </dev/null ||
    unknown_start "The brief may have arrived."
  # So a build or a test it runs gives way to the window Tommy is using. Its server runs them, not the window.
  [ -z "$windows" ] || powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$(cygpath -w "$here/lower-opencode.ps1")" </dev/null >/dev/null 2>&1 ||
    echo "start-worker: $address runs, but its priority couldn't be lowered" >&2
  echo "start-worker: its OpenCode session is $session" >&2
  on_schedule
  echo "$address"
  exit 0
fi

# So a build or a test it runs gives way to the window Tommy is using. On a full PC that halved the slowest step of dragging it (2027-01-02).
pid=$(hc get "$address" --json 2>/dev/null </dev/null | jq -r '.pid // empty' | tr -d '\r')
if [ -n "$windows" ]; then
  powershell.exe -NoProfile -NonInteractive -Command "(Get-Process -Id $pid -ErrorAction Stop).PriorityClass = 'BelowNormal'" </dev/null >/dev/null 2>&1
else
  renice -n 5 -p "$pid" </dev/null >/dev/null 2>&1
fi || echo "start-worker: $address runs, but its priority couldn't be lowered" >&2
# A repo's own servers wait for a yes in each new worktree, since the yes is kept
# in the checkout it was given in.
asks=$(cat "$folder/.claude/settings.json" "$folder/.claude/settings.local.json" "$HOME/.claude/settings.json" "$HOME/.claude/settings.local.json" 2>/dev/null |
  jq -rs --slurpfile servers "$folder/.mcp.json" 'if any(.[]; .enableAllProjectMcpServers == true) then empty
    else [($servers[0].mcpServers // {} | keys[])] - [.[] | (.enabledMcpjsonServers, .disabledMcpjsonServers) // [] | .[]] | select(length > 0) | join(", ") end' 2>/dev/null | tr -d '\r')
if [ -n "$asks" ]; then
  where="$(node "$here/side.mjs" open "$address" 2>&1 </dev/null)" || where="It couldn't be opened on their right ($where), so tell them to open $name from the agents list."
  echo "start-worker: $address waits at a prompt about its repo's own servers ($asks), which only Tommy can answer. $where" >&2
fi
on_schedule
echo "$address"
