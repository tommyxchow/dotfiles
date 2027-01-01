#!/usr/bin/env bash
# Starts one session in the cloud, and nothing else here does. What the cloud is
# on this computer, Claude's, off or another system, is its owner's to say in
# ~/.config/cloud-sessions.json (docs/cloud.md), and with no file it's off.
# Claude's is noted, so Herdr's sidebar lists it and HQ's wait hears when it
# waits on Tommy (bin/cloud-sessions.mjs). It works from any chat inside Herdr,
# with or without HQ. Portable to Git Bash on Windows and bash 3.2 on macOS.
#
#   start-cloud.sh [options] <name> <brief file> "<goal>"
#
#   --repo <folder>    the repo it works on, else the one this is run in
#   --branch <branch>  the branch it pushes, whose last push the sidebar shows, else <GitHub user>/<name>
#   --model <alias>    else opus
#   --effort <level>   else high
#
# Prints its id and its page, and where it runs if the cloud has a name here.
# Exit 1 means nothing was started, and 4 that its id never showed, so it may
# run: its terminal is left to look at.
usage() { sed -n '/^#   start-cloud/,/^#   --effort/p' "$0" | sed 's/^# \{0,3\}//' >&2; exit 2; }
stop() { echo "start-cloud: $1" >&2; exit "${2:-1}"; }

repo=. branch="" model=opus effort=high
while :; do
  case "$1" in
    --repo | --branch | --model | --effort) [ $# -gt 1 ] && [ -n "$2" ] || usage ;;
  esac
  case "$1" in
    --repo) repo=$2; shift 2 ;;
    --branch) branch=$2; shift 2 ;;
    --model) model=$2; shift 2 ;;
    --effort) effort=$2; shift 2 ;;
    -*) usage ;;
    *) break ;;
  esac
done
[ $# = 3 ] || usage
command -v cloud-sessions >/dev/null || stop "cloud-sessions isn't on PATH, so run ./install.sh in the dotfiles repo"
# It says itself why there's none, and what to do instead.
cloud=$(cloud-sessions which </dev/null | tr -d '\r')
# Its name on this computer, where it has one, is on a second line. It's only ever printed.
place=""
case "$cloud" in *$'\n'*) place=${cloud#*$'\n'} cloud=${cloud%%$'\n'*} ;; esac
says_where() { [ -z "$place" ] || printf 'It runs in %s.\n' "$place"; }
case "$cloud" in claude | another) ;; *) exit 1 ;; esac
# Claude's cloud needs GitHub and an environment set up on each account, and only the main one has them (docs/accounts.md).
[ "$cloud" = another ] || [ -z "$CLAUDE_CONFIG_DIR" ] || stop "Claude's cloud is only set up on the main account, and this session is on another, so do this task here"
name=$1 brief=$2 goal=$3
printf '%s' "$name" | grep -qE '^[a-z0-9][a-z0-9-]{0,27}$' || stop "\"$name\" has to be a lowercase slug of at most 28 characters"
[ -n "$goal" ] || stop "the goal is empty"
message=$(cat "$brief" 2>/dev/null) && [ -n "$message" ] || stop "the brief $brief is empty or can't be read"
repo=$(git -C "$repo" rev-parse --show-toplevel 2>/dev/null) || stop "that isn't in a git repo"

if [ -z "$branch" ]; then
  user=$(gh config get -h github.com user 2>/dev/null </dev/null | tr -d '\r')
  case "$user" in "" | *[!A-Za-z0-9_-]*) stop "GitHub didn't say who you are; name the branch with --branch" ;; esac
  branch="$user/$name"
fi
git check-ref-format --branch "$branch" >/dev/null 2>&1 || stop "\"$branch\" can't be a branch's name"

# What every cloud brief needs, whoever wrote it. Each of Claude's tools here stops and waits for Tommy's yes, which nobody sees (12/24 and 12/25).
never=""
[ "$cloud" != claude ] ||
  never=" Never call list_repos, add_repo, search_sessions, list_sessions, list_events, create_environment or update_environment: each stops for a yes that nobody sees."
# It says itself how it stands, for its row in the sidebar, where the repo has what does that. The leak check goes over each note.
note=""
if [ "$cloud" = claude ] && [ -f "$repo/bin/cloud-sessions.mjs" ] && [ -f "$repo/bin/leak-check.mjs" ]; then
  case "$branch" in
    *[!A-Za-z0-9._/-]*) ;;
    *) note=" As each step starts, as you wait for a run or a review (--waits), and as your part is done (shipped), run: node bin/cloud-sessions.mjs note $branch <plan|build|review|uat|shipped> [--waits] \"<what you're doing, in a few plain words that anyone on the internet may read, with no name of a person, a company or another repo, no password or code, and no file or link>\"." ;;
  esac
fi
message="$message

You run in the cloud, on this one repo. Push your work to the branch $branch and to no other.$never Read another public repo with a plain git clone.$note When a site is blocked, say which in your last message and go on with the rest."

# By its path as Windows has it, since with nothing rewritten node couldn't find it.
sessions=$(command -v cloud-sessions)
! command -v cygpath >/dev/null || sessions=$(cygpath -m "$sessions")
# The installed checker goes first, even for a repo with no check of its own.
# A checkout can have stricter checks. Never print its raw refusal.
check=$(node -e 'console.log(require("path").join(require("path").dirname(require("fs").realpathSync(process.argv[1])), "leak-check.mjs"))' "$sessions") ||
  stop "couldn't find the installed leak check"
payload() { printf '%s\n' "$message" "$name" "$goal" "$repo" "$branch" "$model" "$effort"; }
found=$(payload | node "$check" cloud "$repo") || stop "the brief can't go to this repo: $found"
# hand-over reports its own warnings. Keep stdout for the id and page.
if [ "$cloud" = claude ]; then
  sed -n '/^leak-check: check /p' <<<"$found" >&2
fi
if [ -f "$repo/bin/leak-check.mjs" ] && [ ! "$repo/bin/leak-check.mjs" -ef "$check" ]; then
  payload | node "$repo/bin/leak-check.mjs" >/dev/null 2>&1 || stop "the brief can't go to this repo: its own leak check refused it"
fi
if [ "$cloud" = another ]; then
  printf '%s' "$message" |
    MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' node "$sessions" hand-over "$name" "$goal" "$repo" "$branch" "$model" "$effort" || exit
  says_where
  exit 0
fi

# A first word like "- fix" would be read as a flag.
case "$message" in -*) message="Your task:
$message" ;; esac
# Git Bash otherwise rewrites what looks like a Unix path, in the brief too.
errors=$(mktemp)
started=$(MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' hc run --bg --json --no-notify --name "$name" --cwd "$repo" \
  claude --name "$name" --model "$model" --effort "$effort" --permission-mode auto --cloud "$message" 2>"$errors" </dev/null)
address=$(printf '%s' "$started" | jq -r '.address // empty' 2>/dev/null | tr -d '\r')
started="$started $(cat "$errors")"
rm -f "$errors"
[ -n "$address" ] || stop "hc didn't start it: $started"

# It prints the id once the cloud has it, mostly within ten seconds.
id="" screen=""
for _ in $(seq "${START_CLOUD_TRIES:-90}"); do
  screen=$(hc read "$address" --lines 60 2>/dev/null </dev/null | tr -d '\r')
  id=$(printf '%s\n' "$screen" | sed -nE 's#^ *View: .*claude\.ai/code/((session|cse)_[A-Za-z0-9]+).*$#\1#p' | head -n 1)
  [ -z "$id" ] || break
  sleep 1
done
[ -n "$id" ] || stop "its id never showed, so look at $address" 4
title=$(printf '%s\n' "$screen" | sed -n 's/^ *Created cloud session: *//p' | head -n 1)

MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' node "$sessions" add "$id" "$name" "$title" "$goal" "$repo" "$branch" ||
  echo "start-cloud: it runs, but the sidebar won't show it" >&2
# Its terminal only started it, and nothing more comes there.
hc kill "$address" >/dev/null 2>&1 </dev/null
hc rm "$address" >/dev/null 2>&1 </dev/null
echo "$id"
echo "https://claude.ai/code/$id"
says_where
