#!/usr/bin/env bash
# For hq: lists its done or idle workers, one line each, with a hint on whether
# the worker can end. On its own it only reads. With --apply it then ends each
# worker marked end or pause whose status and turn haven't moved since the
# listing: it stops the worker's child terminals and any server left in its
# worktree, then what it started outside hc there (orphans.sh --end, or in a
# shared checkout --end-shared, which stops only what its agent started), ends it
# with quit.sh (/exit, with hc kill as the fallback) and hc rm, and moves its
# close to closes-archive/, with a copy as report-<name>.md in its ticket's docs
# folder when it finished and no doc there holds its result. Its asks on Home
# that still say working are marked too, when judge_asks can prove where they
# stand. When another live session works in the worker's own
# worktree, like the one it handed off to, only the session ends and everything
# in the folder stays. --apply also writes why it left each other worker open to
# ~/.local/state/hq/kept, which wait-guard.sh reads. Either run ends by listing
# what workers left running outside hc (orphans.sh), which it never stops. It
# never deletes a worktree or branch, edits the board, or fetches. It must stay
# portable to Git Bash on Windows and bash 3.2 on macOS.
#
#   end    finished, hq has read its close (it sits in closes/seen/), no PR of
#          its is open, the board's Needs you doesn't name it, its close asks
#          nothing and leaves nothing running for Tommy, and nothing of its
#          own is unpushed, or the session landing several branches together
#          noted in ~/.local/state/hq/joined that it took its last commit
#   keep   its close is unread, a PR of its is open, Needs you names it, its
#          close asks something or leaves a still-running server up to try,
#          or its board line says a message is queued, or that it is a
#          repo's standing edit worker
#   pause  would be end but for an open PR: its close is read, its board
#          line's last " · <who>" waits on someone other than the worker,
#          nobody, or HQ, Needs you names neither it
#          nor its line's ticket or PR, and nothing is uncommitted, even in a
#          shared checkout. --apply ends it like end, and hq restarts it from
#          its archived close when the wait ends.
#   check  anything this script can't judge, like a worker that hasn't
#          finished a turn, background work still running, no close or one
#          older than its last turn, a failed lookup, or unpushed work. With
#          another live session in its worktree, loose work there is that
#          session's, but a board line that waits on me, or something the
#          worker started that still runs, is a check
#
# Finished means hc shows it done with no background work still running.
# OpenCode reports idle and never done, so an idle OpenCode worker with a
# close counts as finished too. A close hq hasn't read yet is closes/<name>.md;
# once read, hq moves it to closes/seen/<name>.md.
#
# hq ends a worker marked end without asking, so every doubt comes out as check.
# A worker's PRs are the ones on its checkout's branch, on any GitHub host, and
# for a worker in a shared checkout, on the branch of a worktree its close names.
# Any other open PR its close links doesn't hold it when someone else opened it,
# since a later round starts a fresh worker from the close, and is yours to check
# when you did.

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

here="$(cd "$(dirname "$0")" && pwd)"
state="$HOME/.local/state/hq"
closes="$state/closes"
board="$state/board.md"
kept="$state/kept"
. "$here/board.sh"
pr_fields='.[] | "\(.state) \(.number) \(.url)"'
# Whether a terminal works in the folder $c or below it, in jq. hc gives one
# terminal's folder as C:\Users\... and another's as C:/Users/... (seen
# 2026-12-20), so both sides compare with forward slashes, no trailing one, and
# a Windows drive path in lower case, as Windows itself compares them.
inside='def norm: gsub("\\\\"; "/") | sub("/+$"; "") | if test("^[A-Za-z]:/") then ascii_downcase else . end;
  def inside($c): (.cwd // "" | norm) as $at | ($c | norm) as $d | $at == $d or ($at | startswith($d + "/"));'
# An agent and one at work, in jq. An agent has no status for its first seconds,
# as a server never has, and hc 0.1.23 names a server's program, like node or
# pnpm, as its agent, so a starting one is told by name, as in busy.jq. It counts
# as at work.
agents='def is_agent: .status != null
    or ((.state // "live") == "live" and (.turn // 0) == 0 and (.agent // "" | test("^(claude|opencode|codex)")));
  def at_work: is_agent and .status != "done" and .status != "idle";'

# A worker is a child of this terminal that runs an agent, which leaves out the
# dev servers a worker or hq started. hc gives a server its program's name as
# its agent, like pnpm, and no status, so status is what tells them apart.
terminals=$(hc ls --json) || exit 1
# The folder turns to forward slashes before @tsv, which would double each
# backslash.
workers=$(printf '%s' "$terminals" | jq -r --arg me "$HC_TERMINAL_ID" '
  .terminals[]
  | select(.parent == $me and .agent != null and (.status == "done" or .status == "idle"))
  | [.address, (.name // .address), (.cwd | gsub("\\\\"; "/")), .agent, .status, (.turn | tostring)] | @tsv') || exit 1
workers=$(printf '%s' "$workers" | tr -d '\r')

if [ -z "$workers" ]; then
  [ -n "$apply" ] && rm -f "$kept"
  echo "No done or idle workers."
  bash "$here/orphans.sh"
  exit 0
fi

# The Workers bullet that $1 opens, like "- nav-flicker: ..." or
# "- nav-flicker (t4): ...", so another worker's line that mentions it
# doesn't count as its own.
own_line() {
  awk -v name="$1" 'index($0, "- " name) == 1 {
    after = substr($0, length(name) + 3, 1)
    if (after !~ /[A-Za-z0-9_-]/) { print; exit }
  }'
}

needs_you=$(section "Needs you")
worker_lines=$(section "Workers")

# Whether a close asks me something: a Next block anywhere, an option a marked
# recommended, which is how a worker gives a choice without a number or a Next
# header, a pick it gives as "my pick" or "I'd take b", or a question or an ask
# in its last paragraph, or in the one before a note save-close.sh put below it.
# A lettered list of picks to veto marks none, so it asks nothing, and neither
# does a status report that only names another worker as blocked.
close_asks() {
  local last
  grep -qE '^[*_ ]*Next[*_]*( \(|:|[*_ ]*$)' "$1" && return 0
  grep -qiE '(^|[[:space:]])[*_`]*a[.)][*_`]*[[:space:]].*recommended' "$1" && return 0
  grep -qiE "(^|[^[:alnum:]])(my pick|I('|’)d (pick|take|go with))([^[:alnum:]]|$)" "$1" && return 0
  last=$(tr -d '\r' <"$1" | awk 'BEGIN { RS = "" } $0 == "## After that" { print last } { last = $0 } END { print last }')
  printf '%s\n' "$last" |
    grep -qiE "\?([[:space:]\"')*_]|$)|(^|[^[:alnum:]])(tell me|let me know|still open|want me to|should I|do you want|shall I)([^[:alnum:]]|$)"
}

# Whether what its close asks is settled though the worker got no new turn:
# Needs you named it at this turn, as --apply or wait-guard.sh noted, and the
# caller has found it no longer does, or hq has read a later close from another
# session in its worktree. Never while its board line waits on me.
question_settled() {
  local other
  waits_on_me && return 1
  # With no Needs you section, its silence says nothing.
  [ "$was_named" = 1 ] && [ -n "$needs_you" ] && return 0
  [ -n "$own" ] || return 1
  for other in $(printf '%s' "$terminals" | jq -r --arg w "$address" --arg cwd "$cwd" "$inside"'.terminals[]
    | select(.status != null and .address != $w and .name != null)
    | select(inside($cwd)) | .name' | tr -d '\r'); do
    [ "$closes/seen/$other.md" -nt "$close" ] && ! is_stop_notice "$closes/seen/$other.md" && return 0
  done
  return 1
}
close_still_asks() { close_asks "$close" && ! question_settled; }

# Whether a close leaves something running for me, like a dev server to try or
# an upload, which the global rules keep up past the close: it gives an address
# with a port, or one on this machine or its network, or names one of
# $server_list, or says in words that something still runs, which
# still-running.mjs reads. Anything but its "nothing" counts as a yes, since a wrong
# keep only leaves a terminal open. The worker's last full close counts beside a
# later note, like "CI passed".
close_leaves_running() {
  local file t
  for file in "$1" "$closes/reports/$name-$address.md"; do
    [ -f "$file" ] || continue
    grep -qiE "localhost:[0-9]+|https?://(localhost|[0-9]+(\.[0-9]+){3}|[^/[:space:]]+:[0-9]+)|[0-9]+(\.[0-9]+){3}:[0-9]+|(^|[^[:alpha:]])ports? [0-9]+" "$file" && return 0
    for t in $server_list; do
      [ -n "$(lines_naming "$t" <"$file")" ] && return 0
    done
    [ "$(node "$here/still-running.mjs" <"$file" 2>/dev/null | tr -d '\r')" = nothing ] || return 0
  done
  return 1
}

# How many other agents are at work in the worktree $1, in the hc ls answer on
# stdin, like the session a worker handed off to.
sharers_in() {
  jq --arg w "$address" --arg cwd "$1" "$inside$agents"'
    [.terminals[] | select(at_work and .address != $w)
      | select(inside($cwd))]
    | length' | tr -d '\r'
}

# The agents $address started, itself or through another, that are at work, in
# the hc ls answer on stdin, since its end would take them along.
busy_children() {
  jq -r --arg w "$address" "$agents"'.terminals as $all
    | def under($p): $all[] | select(.parent == $p) | ., under(.address);
    [under($w) | select(at_work) | .name // .address]
    | join(", ")' | tr -d '\r'
}

# The first of $address and the agents it started whose input holds words
# someone left unsent, or can't be read, which their end would send or lose.
unsent_words() {
  local t
  for t in "$address" $(printf '%s' "$terminals" | jq -r --arg w "$address" "$agents"'
    .terminals[] | select(.parent == $w and is_agent) | .address' | tr -d '\r'); do
    bash "$here/quit.sh" --look "$t" >/dev/null || { echo "$t"; return; }
  done
}

# How many background jobs hc still lists as working in the hc get answer on
# stdin, like a CI watch a worker left running after its turn ended. Only hc
# get carries them, and hc get also marks the worker's news seen, which would
# take a finish hq's wait hasn't reported yet. So it runs only on a worker
# whose close is already in closes/seen/, whose news has reached hq.
background_jobs() {
  jq '[(.records // {})[] | select(.state == "working")] | length' | tr -d '\r'
}

# Whether the worker's board line, past its name, says a message waits for its
# next run, as a whole word so a task or worker named queued-jobs doesn't count.
board_says_waiting() { printf '%s' "${line#*:}" | grep -qiw queued; }

# Whether the board line marks the worker as a repo's standing edit worker,
# which stays up between one-line instruction edits even when finished.
# The word must start after a space or comma, so a task like "long-standing
# bug" doesn't count.
board_says_standing() { printf '%s' "${line#*:}" | grep -qiE '(^|[ ,])standing([[:space:].,;]|$)'; }

# Sets $who to whom the worker's board line says it waits on, from its last
# " · <who>", and succeeds when that is someone other than the worker, nobody,
# or hq, like me, CI, or a reviewer.
waits_on_someone_else() {
  case "$line" in *" · "*) ;; *) return 1 ;; esac
  who=$(printf '%s' "${line##* · }" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:].]*$//')
  case "$(printf '%s' "$who" | tr 'A-Z' 'a-z')" in
    "" | nobody | none | worker | "the worker" | hq | "$name") return 1 ;;
  esac
}

# Whether the board line's last " · <who>" is me.
waits_on_me() {
  case "$line" in *" · "*) ;; *) return 1 ;; esac
  printf '%s' "${line##* · }" | grep -qiE '^[[:space:]]*(me|tommy)([^[:alnum:]]|$)'
}

# What the worker started that still runs in the worktree it shares with a
# live session, as a few words, or nothing. On Windows a session's end stops
# its programs, detached ones too, so it can't end by itself then. Only what
# it had Windows itself start goes on, like the shared Chrome helper (tried
# 2026-12-24). One thing is missed: a server whose parent has ended and that isn't a
# dev tool orphans.sh knows, since that could be anyone's daemon. A lookup
# that fails counts as something running.
still_holds() {
  local child saved out
  child=$(printf '%s' "$terminals" | jq -r --arg w "$address" \
    '[.terminals[] | select(.parent == $w and (.state // "live") == "live") | .address] | join(", ")' | tr -d '\r')
  [ -n "$child" ] && { echo "its terminal $child"; return; }
  saved=$(stat -c %Y "$close" 2>/dev/null || stat -f %m "$close" 2>/dev/null)
  out=$(bash "$here/orphans.sh" --started "$cwd" "${pid:-0}" $(($(date +%s) - ${saved:-0})) 2>/dev/null) ||
    { echo "something this script couldn't look up"; return; }
  printf '%s\n' "$out" | grep '^would stop ' |
    sed -e 's/^would stop //' -e 's/ in .*//' | head -n 1
}

# Whether Needs you names the worker, or a ticket or PR that its board line or
# its open PRs name, like ABC-123, #41, or a PR link.
needs_you_names_its_work() {
  local ref
  [ -n "$(printf '%s\n' "$needs_you" | lines_naming "$name")" ] && return 0
  for ref in $({
    printf '%s\n' "${line#*:}"
    printf '%s\n' "$prs" | awk '$1 == "OPEN" { print "#" $2; print $3 }'
  } | grep -oE '[A-Z][A-Z0-9]+-[0-9]+|#[0-9]+|https://[^[:space:])]+/pull/[0-9]+' | sort -u); do
    [ -n "$(printf '%s\n' "$needs_you" | lines_naming "$ref")" ] && return 0
  done
  return 1
}

# Whether the checkout at $1 has uncommitted changes. --no-optional-locks keeps
# status from taking the index lock, which could fail a commit another session
# is making. Finder's .DS_Store isn't work.
has_uncommitted() {
  [ -n "$(git --no-optional-locks -C "$1" status --porcelain 2>/dev/null |
    grep -vE '^\?\? (.*/)?\.DS_Store$' | head -n 1)" ]
}

# Whether a finished worker that only an open PR keeps can end for now, as the
# pause hint above says. The loop has already kept one whose close is unread.
can_pause() {
  waits_on_someone_else || return 1
  needs_you_names_its_work && return 1
  close_still_asks && return 1
  [ "${servers:-0}" != 0 ] && close_leaves_running "$close" && return 1
  [ "${sharers:-0}" = 0 ] && [ -z "$lookup_failed" ] && [ -z "$unpushed$joined" ] || return 1
  ! has_uncommitted "$cwd"
}

# The numbers of this worker's PRs in one state, like "#41, #44".
numbers() { [ -z "$prs" ] || printf '%s\n' "$prs" | awk -v state="$1" '$1 == state { printf "%s#%s", sep, $2; sep = ", " }'; }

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
  dirs=$(git -C "$1" rev-parse --path-format=absolute --git-dir --git-common-dir 2>/dev/null) || return 1
  dirs=${dirs//$'\r'/}
  [ "${dirs%%$'\n'*}" != "${dirs#*$'\n'}" ]
}

# joined_into <checkout>: the branch that took this checkout's last commit, from
# the "<full sha> <branch>" line the session landing it adds to
# ~/.local/state/hq/joined. Comparing patches can't tell, since a conflict
# changes them. A commit made after the one it took, or a branch that is gone,
# finds nothing, so the worker is left open.
joined_into() {
  local head into
  [ -f "$state/joined" ] || return 0
  head=$(git -C "$1" rev-parse --verify --quiet HEAD | tr -d '\r')
  [ -n "$head" ] || return 0
  into=$(tr -d '\r' <"$state/joined" | awk -v h="$head" '$1 == h { b = $2 } END { print b }')
  [ -n "$into" ] && [ "$into" != "$(git -C "$1" branch --show-current)" ] &&
    git -C "$1" rev-parse --verify --quiet "refs/heads/$into" >/dev/null && printf '%s\n' "$into"
  return 0
}

# Sets $unpushed when the checkout at $1 holds work of this worker's that no
# remote has, or $joined when that work waits in another session's branch. $2 is
# set for a path only the close names.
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
    if has_uncommitted "$path"; then
      unpushed="uncommitted changes in $path"
    elif [ "$(git -C "$path" rev-list --count HEAD --not --remotes 2>/dev/null || echo 1)" -gt 0 ]; then
      joined=$(joined_into "$path")
      [ -n "$joined" ] || unpushed="commits in $path that no remote has"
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

# forget <address...>: notes terminals as ended on purpose just before hc kill,
# so hq-wait.sh doesn't wake HQ for their exit. Entries past the day the wait
# reads are dropped here, so the file stays short.
forget() {
  local t now
  now=$(date +%s)
  if [ -f "$state/ended" ]; then
    awk -v now="$now" '$2 ~ /^[0-9]+$/ && now - $2 < 86400' "$state/ended" >"$state/ended.$$" &&
      mv -f "$state/ended.$$" "$state/ended"
  fi
  for t in "$@"; do printf '%s %s\n' "$t" "$(date +%s)" >>"$state/ended"; done
}

# remember <address>: takes that note back for one left running after all, so
# its own exit later still reaches HQ.
remember() {
  [ -f "$state/ended" ] || return 0
  awk -v a="$1" '$1 != a' "$state/ended" >"$state/ended.$$" && mv -f "$state/ended.$$" "$state/ended"
}

# look_closer: what the loop below needs of a worker from hc get, in one read:
# its background jobs, its agent's pid, and its last status change.
look_closer() {
  read -r busy pid changed <<<"$(hc get "$address" --json | jq -r '
    "\([(.records // {})[] | select(.state == "working")] | length) \(.pid // "-") \(.status_ms // "-")"' | tr -d '\r')"
  pid=${pid#-} changed=${changed#-}
}

# close_predates_turn: whether the close is more than a minute older than the
# worker's last status change, which hc get gives as status_ms. A turn that
# ends on a usage limit or another API error runs no Stop hook, so the close
# left in place is from an earlier turn and can't say the work is finished.
close_predates_turn() {
  local saved
  [ -n "$changed" ] || return 1
  saved=$(stat -c %Y "$close" 2>/dev/null || stat -f %m "$close" 2>/dev/null) || return 1
  [ $((changed / 1000 - saved)) -gt 60 ]
}

# is_stop_notice <file>: whether a close is the one-line notice save-close.sh,
# or tc-context for OpenCode, writes for such a turn, matching its notice_line,
# so it says what stopped the worker and never that the work is finished. A note
# from a worker that waits on its own background work says so the same way.
is_stop_notice() {
  head -n 1 "$1" | grep -qE '^Turn (stopped on [a-z_]+|interrupted \([a-z_]+, [a-z_]+\)|waits on background work), with no close'
}

# The folder in ~/docs that holds the worker's task, from its tc.plan label
# ($1), however the label writes the home folder, else its branch's short
# phrase. Nothing when it has neither, like a worker on the default branch
# with no plan.
task_folder() {
  local docs plan base rest
  docs="$HOME/docs"
  command -v cygpath >/dev/null && docs=$(cygpath -m "$docs")
  plan=$(printf '%s' "$1" | tr '\\' '/')
  for base in "$docs" "$HOME/docs" '~/docs'; do
    rest=${plan#"$base"/}
    [ "$rest" != "$plan" ] && [ "$rest" != "${rest#*/}" ] || continue
    # A folder named only with dots, like the .. in ~/docs/../other/plan.md, or
    # not at all is no task's, and would put the report outside ~/docs/<task>.
    case "${rest%%/*}" in *[!.\ ]*) ;; *) continue ;; esac
    printf '%s\n' "$docs/${rest%%/*}"
    return
  done
  if [ -n "$branch" ] && [ "origin/$branch" != "$(default_ref "$cwd")" ]; then
    printf '%s\n' "$docs/${branch##*/}"
  fi
}

# Copies the archived close ($2) into a ticket's folder ($1) as a doc with a
# title, unless a doc is there, since the worker puts its result in that one. A
# task with neither gets no doc: Activity has a copy of its own of any close with
# a Checks: line, and closes-archive/ has the rest. When that close is only a note after the real one, like "CI passed",
# the last full one save-close.sh kept leads, with the note under it. A copy
# that fails says so, and leaves both the archived close and any report already there.
file_report() {
  local doc part="$1/.report-$name.$$" full="$closes/reports/$name-$address.md"
  printf '%s\n' "${1##*/}" | grep -qE '^[A-Z][A-Z0-9]*-[0-9]+$' || return
  for doc in "$1"/*.md; do
    case "${doc##*/}" in report-*) ;; *) [ ! -f "$doc" ] || return ;; esac
  done
  if grep -qiE '^[*_ ]*checks:' "$2" 2>/dev/null || [ ! -s "$full" ]; then full=""; fi
  if mkdir -p "$1" 2>/dev/null &&
    { printf '# Report: %s\n\n' "$name" && { [ -z "$full" ] || { cat "$full" && printf '\n\n## After that\n\n'; }; } && cat "$2"; } 2>/dev/null >"$part" &&
    mv -f "$part" "$1/report-$name.md" 2>/dev/null; then
    echo "        its report is $1/report-$name.md"
  else
    rm -f "$part" 2>/dev/null
    echo "        its report couldn't be saved in $1"
    return
  fi
  rm -f "$closes/reports/$name-$address.md"
}

# Whether the commit $2 of the checkout at $1 holds work that isn't on the
# default branch, by commit or, for one rebased on its way, by what it changes.
# What can't be read counts as waiting.
waits_at() {
  local into new
  into=$(default_ref "$1")
  [ -n "$into" ] && new=$(git -C "$1" cherry "$into" "$2" 2>/dev/null) || return 0
  printf '%s\n' "$new" | grep '^+' >/dev/null
}

# Whether the worktree at $1 has work waiting, on what it has now or on a branch
# it was on before. $2 is set when a merged PR took what it has now.
worktree_waits() {
  local on into now
  into=$(default_ref "$1")
  now=$(git -C "$1" branch --show-current 2>/dev/null)
  [ -n "$2" ] || ! waits_at "$1" HEAD || return 0
  while IFS= read -r on; do
    case "$on" in "" | "$now" | "${into#origin/}") continue ;; esac
    waits_at "$1" "$on" && return 0
  done <<<"$(git -C "$1" reflog show HEAD --format=%gs 2>/dev/null | sed -n 's/^checkout: moving from \([^ ]*\) to .*/\1/p' | sort -u)"
  return 1
}

# Whether the merged PR whose last commit is $1 took all of the work in $cwd,
# which a squash merge leaves on the default branch under another commit.
took_all() {
  [ -n "$1" ] && is_own_worktree "$cwd" && git -C "$cwd" merge-base --is-ancestor HEAD "$1" 2>/dev/null
}

# Sets $asks_stand to where an ended worker's asks stand now: live once all its
# work is on the default branch or in its own merged PR, done when its own
# worktree never got a commit and its result was read. It stays empty while work
# waits somewhere, like in the branch of a session that lands several, which
# marks them itself. In a shared checkout only commits its close names, all on
# the default branch, prove anything, since who did the rest can't be told. Read
# before the end moves $close.
judge_asks() {
  local path sha into landed=""
  asks_stand=""
  [ "$hint" = end ] && [ -z "$joined" ] && [ "${sharers:-0}" = 0 ] || return 0
  while IFS= read -r path; do
    [ -n "$path" ] && [ ! "$path" -ef "$cwd" ] || continue
    is_own_worktree "$path" && ! worktree_waits "$path" || return 0
  done <<<"$named"
  if [ -n "$own" ]; then
    worktree_waits "$cwd" "$own_merged" && return 0
    asks_stand=done
    git -C "$cwd" reflog show HEAD --format=%gs 2>/dev/null |
      grep -E '^(commit|cherry-pick|revert)' >/dev/null && asks_stand=live
    return 0
  fi
  into=$(default_ref "$cwd")
  for sha in $(tr -d '\r' <"$close" | grep -owE '[0-9a-f]{7,40}' | sort -u); do
    git -C "$cwd" cat-file -e "$sha^{commit}" 2>/dev/null || continue
    [ -n "$into" ] && git -C "$cwd" merge-base --is-ancestor "$sha" "$into" 2>/dev/null || return 0
    landed=1
  done
  [ -z "$landed" ] || asks_stand=live
}

# Marks them on Home, by the closing message at $1, and says which. The last
# full close save-close.sh kept says more than a later note, like "CI passed".
mark_asks() {
  local from=$1 full="$closes/reports/$name-$address.md" said
  [ -n "$asks_stand" ] && command -v activity >/dev/null || return 0
  if ! grep -qiE '^[*_ ]*checks:' "$1" 2>/dev/null && [ -s "$full" ]; then from=$full; fi
  if said=$(activity ended "$name" "$asks_stand" --close "$from" 2>&1); then
    [ -z "$said" ] || printf '%s\n' "$said" | sed 's/^/        /'
  else
    echo "        its asks on Home couldn't be marked"
  fi
}

# What runs on this machine, read once into $table for every worker the listing
# looks at, since reading it takes a second or two on Windows. Nothing is
# stopped by it: orphans.sh --end reads its own. One that couldn't be read is
# never kept, since it would say no worker has a server up.
table=""
trap 'forget_table; rm -f "$kept.$$"' EXIT
read_table() {
  [ -z "$table" ] || return
  table=$(mktemp) && bash "$here/process-table.sh" --full >"$table" 2>/dev/null
  [ -s "$table" ] || forget_table
}
forget_table() {
  [ -z "$table" ] || rm -f "$table"
  table=""
}

# How long quit.sh waits for a session to exit on /exit, which took a second
# or two when tried. The startup hook runs --apply under a 60-second limit, so
# a stuck session can't hold it for quit.sh's own 15.
quit_seconds=5

# --apply: end the worker at $address unless it moved since the listing.
end_worker() {
  local fresh now info pid extra t child busy archive how plan asks_stand ended="" swept=""
  # The listing's PR lookups take seconds, so everything the end depends on is
  # read again here, together, before anything stops. hc ls first, so a worker
  # that moved keeps its news for hq's wait.
  fresh=$(hc ls --json) || fresh=""
  now=$(printf '%s' "$fresh" | jq -r --arg t "$address" '.terminals[] | select(.address == $t)
    | "\(.status // "") \(.turn)"' | tr -d '\r') || now=""
  if [ "$now" != "$status $turn" ]; then
    echo "      not ended: $name is ${now%% *} at turn ${now##* } now, not $status at turn $turn"
    return
  fi
  if [ -n "$own" ] && [ "${sharers:-0}" = 0 ] && [ "$(printf '%s' "$fresh" | sharers_in "$cwd")" != 0 ]; then
    echo "      not ended: another agent started in $name's worktree since the listing"
    return
  fi
  busy=$(printf '%s' "$fresh" | busy_children)
  if [ -n "$busy" ]; then
    echo "      not ended: $busy, which it started, is at work"
    return
  fi
  info=$(hc get "$address" --json) || info=""
  # Once more from hc get, which can't take news now, since the sweep below
  # adds a second or so before hc kill.
  now=$(printf '%s' "$info" | jq -r '"\(.status.state // "") \(.turn)"' | tr -d '\r') || now=""
  if [ "$now" != "$status $turn" ]; then
    echo "      not ended: $name is ${now%% *} at turn ${now##* } now, not $status at turn $turn"
    return
  fi
  if [ "$(printf '%s' "$info" | background_jobs)" != 0 ]; then
    echo "      not ended: $name started background work since the listing"
    return
  fi
  pid=$(printf '%s' "$info" | jq -r '.pid // empty' | tr -d '\r')
  plan=$(printf '%s' "$info" | jq -r '.labels["tc.plan"] // empty' | tr -d '\r')
  # Its children, like a dev server it started, and any server still running
  # in its own worktree. A shared checkout's servers may be someone else's.
  # With another session at work there, all of it stays.
  # Each comes as <address>:<turn>, with no turn for a server.
  [ "${sharers:-0}" != 0 ] || extra=$(printf '%s' "$fresh" | jq -r --arg w "$address" --arg me "$HC_TERMINAL_ID" --arg cwd "$cwd" --arg own "$own" "$inside$agents"'
    .terminals[]
    | select(.parent == $w
        or ($own == "1" and (is_agent | not) and (.parent == $me or .parent == $w) and inside($cwd)))
    | "\(.address):\(if is_agent then .turn else "" end)"' | tr -d '\r')
  for child in $extra; do
    t=${child%%:*} child=${child#*:}
    forget "$t"
    if ! bash "$here/quit.sh" ${child:+--unless-moved "$child"} "$t" "$quit_seconds" >/dev/null; then
      remember "$t"
      echo "      not ended: $t, which it started, took a new turn or has words unsent in its input${ended:+; stopped its terminals$ended}"
      return
    fi
    hc rm "$t" >/dev/null 2>&1 && ended="$ended $t"
  done
  extra=$(printf '%s\n' "$extra" | cut -d: -f1)
  # Those take seconds, and what a turn begun meanwhile runs isn't left over.
  now=$(hc get "$address" --json | jq -r '"\(.status.state // "") \(.turn)"' | tr -d '\r') || now=""
  if [ "$now" != "$status $turn" ]; then
    echo "      not ended: $name took a new turn, or couldn't be read, while its terminals were being stopped${ended:+; stopped$ended}"
    return
  fi
  # What it started outside hc, like a dev server, a test run holding a lock,
  # or a headless browser from a background shell, while its agent process is
  # still there to trace them to. In a shared checkout only what its agent
  # started counts, since other sessions run there too. orphans.sh says what
  # it stopped.
  if [ "${sharers:-0}" != 0 ]; then
    :
  elif [ -n "$own" ]; then
    swept=$(bash "$here/orphans.sh" --end "$cwd" "${pid:-0}" "$address" $extra)
  else
    swept=$(bash "$here/orphans.sh" --end-shared "$cwd" "${pid:-0}" "$address" $extra)
  fi
  forget "$address"
  # /exit first, so a Claude Code worker archives its Remote Control session.
  if ! how=$(bash "$here/quit.sh" --unless-moved "$turn" "$address" "$quit_seconds"); then
    remember "$address"
    [ "$how" = typed ] && how="has words unsent in its input" || how="took a new turn, or couldn't be read,"
    echo "      not ended: $name $how while its leftovers were being stopped${ended:+; stopped its terminals$ended too}"
    [ -n "$swept" ] && printf '%s\n' "$swept" | sed 's/^/        /'
    return
  fi
  if ! hc rm "$address" >/dev/null 2>&1; then
    echo "      not ended: hc rm $address failed, so $name may still be running"
    [ -n "$swept" ] && printf '%s\n' "$swept" | sed 's/^/        /'
    return
  fi
  judge_asks
  archive="$state/closes-archive/$name-$(date +%Y-%m-%d-%H%M%S).md"
  mkdir -p "$state/closes-archive" && mv -f "$close" "$archive"
  if [ "$hint" = pause ]; then
    echo "      paused $name ($address)${ended:+, and its terminals$ended}; keep its board line, and when the wait on $who ends, start it fresh from its close at $archive"
  else
    echo "      ended $name ($address)${ended:+, and its terminals$ended}; its close is in closes-archive/"
  fi
  [ -n "$swept" ] && printf '%s\n' "$swept" | sed 's/^/        /'
  mark_asks "$archive"
  [ "$hint" = pause ] || file_report "$(task_folder "$plan")" "$archive"
  if [ "$agent" = claude-code ] && [ "$how" = killed ]; then
    echo "        it didn't quit on /exit, so it was killed; if it was on the claude.ai session list, a helper tries to take it off, and unlist.log says how that went"
  fi
}

# What --apply last wrote on each worker, for question_settled.
last_kept=$(cat "$kept" 2>/dev/null)
# The new list takes its place once it's whole, since the sidebar's Close
# finished reads this one meanwhile, and would close a worker missing from it.
[ -n "$apply" ] && mkdir -p "$state" && : >"$kept.$$"
# Full closes that weren't filed in a ticket's folder.
[ -n "$apply" ] && find "$closes/reports" -name '*.md' -mtime +30 -exec rm -f {} + 2>/dev/null

# The list comes in on its own descriptor so no command in the loop can read it.
while IFS=$'\t' read -r address name cwd agent status turn <&3; do
  # An unread close wins over a seen one, since it is from a newer turn.
  close="$closes/$name.md"
  unread=""
  if [ -f "$close" ]; then unread=1; else close="$closes/seen/$name.md"; fi
  prs=""
  named=""
  lookup_failed=""
  own_merged=""
  line=$(printf '%s\n' "$worker_lines" | own_line "$name")
  named_now=""
  case "$needs_you" in *"$name"*) named_now=$(printf '%s\n' "$needs_you" | lines_naming "$name") ;; esac
  was_named=$(printf '%s\n' "$last_kept" | awk -F'\t' -v a="$address" -v t="$turn" '$1 == a && $2 == t { print $3 }')

  finished=""
  busy=""
  unseen=""
  pid=""
  stale=""
  if [ "$status" = done ] && { [ -n "$unread" ] || [ ! -f "$close" ]; }; then
    # Its news hasn't reached hq, so it isn't read through hc get.
    unseen=1
  elif [ "$status" = done ]; then
    look_closer
    if close_predates_turn; then
      stale=1
    elif is_stop_notice "$close"; then
      stale=notice
    elif [ "$busy" = 0 ]; then
      finished=1
    fi
  elif [ "$agent" = opencode ] && [ -f "$close" ] && ! board_says_waiting; then
    finished=1
    # A failed or interrupted turn reads idle too, and leaves a notice, or with
    # an older tc-context the close of an earlier turn. One hq hasn't read isn't
    # read through hc get, as above.
    if [ -z "$unread" ]; then
      look_closer
      if close_predates_turn; then finished="" stale=1; fi
      if is_stop_notice "$close"; then finished="" stale=notice; fi
    fi
  fi

  # The default branch is skipped, since a fork's PR can also come from a
  # branch called main and would be counted as this worker's.
  branch=$(git -C "$cwd" branch --show-current 2>/dev/null)
  if [ -n "$finished" ] && [ -n "$branch" ] && [ "origin/$branch" != "$(default_ref "$cwd")" ]; then
    said=$(cd "$cwd" && gh pr list --head "$branch" --state all \
      --json number,state,url,headRefOid) || lookup_failed=1
    prs=$(printf '%s' "$said" | jq -r "$pr_fields") || lookup_failed=1
    for oid in $(printf '%s' "$said" | jq -r '.[] | select(.state == "MERGED") | .headRefOid // empty' | tr -d '\r'); do
      took_all "$oid" && own_merged=1
    done
  fi

  if [ -n "$finished" ] && [ -f "$close" ]; then
    # Worktree paths the close names, in either slash style, with the markup
    # and punctuation around them trimmed off.
    named=$(tr '\\' '/' <"$close" |
      grep -oE "[^[:space:]\`'\"()]*\.herdr/worktrees/[^[:space:]\`'\"()/]+/[^[:space:]\`'\"()/]+" |
      sed -e 's|^[^A-Za-z~/]*||' -e "s|^~|$HOME|" -e 's|[^A-Za-z0-9_-]*$||' | grep . | sort -u)
    # A branch it was on before the one it has now is its own too, where the checkout is.
    branches=$branch
    is_own_worktree "$cwd" && branches="$branches $(git -C "$cwd" reflog show HEAD --format=%gs 2>/dev/null | sed -n 's/^checkout: moving from \([^ ]*\) to .*/\1/p' | sort -u | tr '\n' ' ')"
    while IFS= read -r path; do
      [ -z "$path" ] || branches="$branches $(git -C "$path" branch --show-current 2>/dev/null)"
    done <<<"$named"
    for url in $(grep -oE 'https://[A-Za-z0-9.-]+/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/pull/[0-9]+' "$close" | sort -u); do
      said=$(gh pr view "$url" --json number,state,url,headRefName,headRefOid,author) || lookup_failed=1
      head=$(printf '%s' "$said" | jq -r '.headRefName // ""' | tr -d '\r')
      whose=OPEN
      case " $branches " in *" $head "*) ;; *) [ -z "$head" ] || whose=OTHER ;; esac
      # Pushed under another name, like `git push origin HEAD:ABC-123`, it's still its own when its last
      # commit was made here. A worktree made to review that PR holds the commit too, but only fetched it.
      oid=$(printf '%s' "$said" | jq -r '.headRefOid // ""' | tr -d '\r')
      [ $whose = OTHER ] && [ -n "$oid" ] && is_own_worktree "$cwd" &&
        git -C "$cwd" reflog show HEAD --format='%H %gs' 2>/dev/null |
        grep -E "^$oid (commit|cherry-pick|revert|am|rebase|merge .*: Merge made|pull .*(pick|finish|Merge made))" >/dev/null && whose=OPEN
      [ $whose = OPEN ] && [ "$(printf '%s' "$said" | jq -r .state | tr -d '\r')" = MERGED ] && took_all "$oid" && own_merged=1
      # One you opened may still be this worker's, from a worktree since removed or another repo, so only
      # someone else's PR is surely one it reviewed.
      if [ $whose = OTHER ]; then
        # Every account gh knows on that host, since work and home can each have one.
        host=${url#https://} host=${host%%/*}
        my_logins=$(gh auth status --hostname "$host" 2>&1 | sed -n 's/.* account \([^ ]*\).*/\1/p' | tr '\r\n' '  ')
        author=$(printf '%s' "$said" | jq -r '.author.login // ""' | tr -d '\r')
        [ -n "${my_logins// /}" ] && [ -n "$author" ] || whose=UNPLACED
        case " $my_logins " in *" $author "*) whose=UNPLACED ;; esac
      fi
      found=$(printf '%s' "$said" | jq -r --arg whose $whose "if .state == \"OPEN\" then .state = \$whose else . end | [.] | $pr_fields") || lookup_failed=1
      prs=$(printf '%s\n%s' "$prs" "$found")
    done
  fi
  [ -z "$prs" ] || prs=$(printf '%s\n' "$prs" | tr -d '\r' | grep . | sort -u)

  unpushed=""
  joined=""
  own=""
  sharers=0
  holds=""
  if [ -n "$finished" ]; then
    is_own_worktree "$cwd" && own=1
    # Another agent still at work in its worktree, like the session it
    # handed off to, owns the loose work there and may use what runs there.
    [ -n "$own" ] && sharers=$(printf '%s' "$terminals" | sharers_in "$cwd")
    [ "${sharers:-0}" = 0 ] && unpushed_in "$cwd"
    # Servers --apply would stop with it: its children, and in its own
    # worktree any server hq started there.
    server_list=$(printf '%s' "$terminals" | jq -r --arg w "$address" --arg me "$HC_TERMINAL_ID" --arg cwd "$cwd" --arg own "$own" "$inside$agents"'
      .terminals[] | select(is_agent | not)
        | select(.parent == $w or ($own == "1" and .parent == $me and inside($cwd)))
      | .address' | tr -d '\r')
    servers=$(printf '%s\n' "$server_list" | grep -c .)
    # And what it started outside hc, which matters only when its close leaves
    # something running. That is all its agent runs, whatever program and
    # wherever, like an upload, since on Windows the end takes it along, and in
    # its own worktree a dev tool whose parent has ended. A failed look counts.
    if [ -z "$unread" ] && close_leaves_running "$close"; then
      [ -n "$pid" ] || pid=$(hc get "$address" --json | jq -r '.pid // empty' | tr -d '\r')
      up_for=0
      [ -n "$own" ] || up_for=9999999999
      read_table
      if outside=$(ORPHANS_TABLE=$table ORPHANS_ANYWHERE=1 bash "$here/orphans.sh" --started "$cwd" "${pid:-0}" "$up_for" 2>/dev/null); then
        outside=$(printf '%s\n' "$outside" | grep -c '^would stop ')
      else
        outside=1
      fi
      servers=$((servers + outside))
    fi
    while IFS= read -r path; do
      [ -z "$unpushed" ] || break
      [ "${sharers:-0}" != 0 ] && [ "$path" -ef "$cwd" ] && continue
      [ -z "$path" ] || unpushed_in "$path" named
    done <<EOF
$named
EOF
    if [ "${sharers:-0}" != 0 ] && [ -z "$unread" ]; then
      [ -n "$pid" ] || pid=$(hc get "$address" --json | jq -r '.pid // empty' | tr -d '\r')
      holds=$(still_holds)
    fi
  fi

  open=$(numbers OPEN)
  merged=$(numbers MERGED)
  unplaced=$(numbers UNPLACED)

  # $quiet is 1 for a reason that is no cause for wait-guard.sh to speak up,
  # since the worker isn't finished or what it waits on shows elsewhere. It is
  # "until" for one the guard can see has passed: a close since read, or a
  # Needs you line since removed.
  quiet=1
  if board_says_standing; then
    hint=keep why="its board line says it is the standing edit worker"
  elif [ -z "$finished" ] && board_says_waiting; then
    hint=keep why="its board line says a message waits for its next run"
  elif [ -n "$unseen" ] && [ -n "$unread" ]; then
    quiet=until hint=keep why="its close is unread: read it, then move it to closes/seen/"
  elif [ -n "$unseen" ]; then
    hint=check why="no close file, so its result can't be judged"
  elif [ "$stale" = notice ]; then
    hint=check why="its last turn left a notice, not a close: $(head -n 1 "$close" | sed 's/, with no close.*//')"
  elif [ -n "$stale" ]; then
    hint=check why="its last turn left no close, like one that failed or a usage limit stopped, so its close is from an earlier turn"
  elif [ -z "$finished" ] && [ "$status" = done ]; then
    hint=check why="its turn is over, but ${busy:-some} background job(s) still run"
  elif [ -z "$finished" ] && [ "$agent" = opencode ]; then
    quiet=0 hint=check why="idle with no close, so it may not have finished"
  elif [ -z "$finished" ]; then
    quiet=0 hint=check why="idle without finishing a turn"
  elif [ ! -f "$close" ]; then
    hint=check why="no close file, so its result can't be judged"
  elif [ -n "$unread" ]; then
    quiet=until hint=keep why="its close is unread: read it, then move it to closes/seen/"
  elif [ -n "$open" ] && can_pause; then
    hint=pause why="done and waiting on $who with PR $open open, and nothing is uncommitted or unpushed"
  elif [ -n "$open" ]; then
    hint=keep why="PR $open is still open"
  elif [ -n "$named_now" ]; then
    quiet=until hint=keep why="Needs you on the board still names it"
  elif close_still_asks; then
    quiet=0 hint=keep why="its close asks you something"
  elif [ "${servers:-0}" != 0 ] && close_leaves_running "$close"; then
    quiet=0 hint=keep why="its close leaves a server up for you to try"
  elif [ "${sharers:-0}" != 0 ] && waits_on_me; then
    quiet=0 hint=check why="its board line waits on you"
  elif [ -n "$holds" ]; then
    quiet=0 hint=check why="another agent works in its worktree, and ending this one could stop $holds there"
  elif [ -n "$lookup_failed" ]; then
    quiet=0 hint=check why="a PR lookup failed, so its PRs are unknown"
  elif [ -n "$unplaced" ]; then
    quiet=0 hint=check why="its close links PR $unplaced, still open, and nothing says whether it's its own"
  elif [ -n "$unpushed" ]; then
    quiet=0 hint=check why="$unpushed"
  elif [ "${sharers:-0}" != 0 ]; then
    hint=end why="done with its close read; another agent works in its worktree, so only the session ends and what runs there stays"
  elif [ -n "$joined" ]; then
    hint=end why="done with its close read and its commits joined in $joined, so its worktree and branch stay until that is on the default branch"
  else
    hint=end why="done with its close read, no open PR of its own, and nothing unpushed${merged:+ (PR $merged merged)}"
  fi

  # Only --apply looks, since it takes a second and only matters to an end.
  case "$apply$hint" in
    1end | 1pause)
      words=$(unsent_words)
      [ -z "$words" ] || quiet=0 hint=keep why="words wait unsent in the input of $words, or it can't be read" ;;
  esac
  printf '%-5s %s (%s): %s\n' "$hint" "$name" "$address" "$why"
  [ -n "$apply" ] || continue
  case "$hint" in
    end | pause) end_worker; forget_table ;;
    *)
      [ -n "$named_now" ] && was_named=1
      printf '%s\t%s\t%s\t%s\t%s\n' "$address" "$turn" "${was_named:-0}" "$quiet" "$why" >>"$kept.$$" ;;
  esac
done 3<<EOF
$workers
EOF
[ -n "$apply" ] && mv -f "$kept.$$" "$kept"

# What workers started outside hc and left running, across every worktree
# and the temp folder. It only lists; --apply stopped an ended worker's own.
ORPHANS_TABLE=$table bash "$here/orphans.sh"
