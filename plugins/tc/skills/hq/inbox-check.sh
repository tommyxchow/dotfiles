#!/usr/bin/env bash
# For hq: prints a line for each place the sidebar's Inbox and the board
# disagree, or nothing. The Inbox shows the board's Needs you lines and every
# doc that asked since yesterday and whose verdict says it needs Tommy, so a choice
# settled in one and left in the other keeps asking. It also names a question
# whose first option or whose pick isn't a, since a is the pick everywhere else,
# and one with a picture its doc doesn't have over the choices, where the Inbox
# takes it from, and one none of its docs has a heading for, with choices under
# it, so there is nothing to pick, and a line that marks a pick whose choices the
# Inbox can't read. It says so when it couldn't compare. It only
# reads: the board, what Docs shares in Herdr's shared.json, and the docs, and says nothing while no window is open to keep that fresh. hq-wait.sh
# and pickup.sh run it, and HQ runs it on a status. With `loose` it looks for
# what nobody has in hand instead, as below. Portable to Git Bash on Windows and bash 3.2
# on macOS.
here="$(cd "$(dirname "$0")" && pwd)"
. "$here/board.sh" || exit 0
board="$HOME/.local/state/hq/board.md"
shared="${HERDR_APP_HOME:-$HOME/.config/herdr-app}/shared.json"
# inbox-check.sh loose [<file>]: what nobody has in hand. Checks run side by side, each on its own, so one that fails or
# takes too long only leaves out its own lines. With a file, which hq-wait.sh gives it about once an hour, each line that
# wasn't told yet goes on the end of it; with none, all of them are printed and nothing is noted.
hq="$HOME/.local/state/hq"
loose_limit="${LOOSE_LIMIT:-300}" # Seconds. A quiet PC needs 30 and a busy one over 60, and nothing waits for it.
day=86400
# How long ago a time in seconds is, in jq.
ago='def ago: (now - .) as $s | if $s < 5400 then "\($s / 60 | round) minutes" elif $s < 172800 then "\($s / 3600 | round) hours" else "\($s / 86400 | round) days" end;'
# Each look prints "<its name> <what says it changed><tab><what to say>", and fails when it couldn't see everything.

# The newest finished run of each workflow on the main branch of each of my repos pushed to lately.
look_red() {
  local repo main missed=0
  gh api 'user/repos?affiliation=owner&sort=pushed&per_page=30' >"$at/repos" 2>/dev/null || return
  jq -r --argjson lately $((14 * day)) '.[] | select((.fork or .archived | not) and (.pushed_at | fromdateiso8601) > now - $lately) | "\(.full_name) \(.default_branch)"' "$at/repos" | tr -d '\r' >"$at/mains"
  while read -r repo main; do
    gh api "repos/$repo/actions/runs?branch=$main&status=completed&per_page=100" >"$at/runs" 2>/dev/null </dev/null || { missed=1; continue; }
    # One that was called off or skipped says nothing, a pull request from a fork's main isn't this one, and a job of Dependabot's own
    # is no check of the code.
    jq -r --arg repo "$repo" --arg main "$main" "$ago"'
      [.workflow_runs[] | select((.event | startswith("pull_request") | not) and (.path | startswith("dynamic/dependabot/") | not) and (.conclusion | IN("success", "failure", "timed_out", "startup_failure")))]
      | group_by(.workflow_id)[] | sort_by(.created_at) | reverse
      | select(.[0].conclusion != "success") | (map(.conclusion == "success") | index(true)) as $green | .[:$green] as $red
      | "red \($repo) \(.[0].workflow_id) \(.[0].id)\t\($repo): \(.[0].name) is red on \($main), for \(if $green then "" else "at least " end)\($red[-1].updated_at | fromdateiso8601 | ago) and \($red | length) finished run\(if ($red | length) == 1 then "" else "s" end): \(.[0].html_url)"' "$at/runs" || missed=1
  done <"$at/mains"
  return "$missed"
}

# What our own setup takes on the disk, once a kind is past its size, and a disk that's nearly full. It reads the last daily count.
look_disk() { ! command -v disk-care >/dev/null || disk-care over 2>/dev/null; }
look_windows() { node "$here/holding.mjs" --windows; }

# who: the names of the sessions open here and in the cloud, and the branches they're on, one a line.
who() {
  local cwd name
  hc ls --json >"$at/terminals" 2>/dev/null && [ -s "$at/terminals" ] || return
  echo '{"sessions":[]}' >"$at/cloud"
  ! command -v cloud-sessions >/dev/null || cloud-sessions list >"$at/cloud" 2>/dev/null || return
  jq -r '.sessions[] | .name, (select(.branch) | if .repo then "\(.repo.owner)/\(.repo.repo) \(.branch)" else .branch end)' "$at/cloud" || return
  # HQ is open all day, so it doesn't count as anybody's session.
  jq -r --arg me "$HC_TERMINAL_ID" '.terminals[] | select((.state // "live") == "live" and .address != $me) | (.name // empty), (.labels["tc.agent"]? // empty), "\t\(.cwd // "")"' "$at/terminals" | tr -d '\r' | sort -u |
    while IFS= read -r name; do
      case "$name" in
        $'\t'?*) cwd=${name#?}; git -C "$cwd" symbolic-ref --quiet --short HEAD 2>/dev/null ;;
        $'\t' | "" | hq | hq-retired) ;;
        *) printf '%s\n' "$name" ;;
      esac
    done
  return 0
}

# on_board <branch>: whether the board names it, by its last part too when that isn't a common word, or the job that lands it.
on_board() {
  [ -z "$(lines_naming "$1" <"$at/board.open")$(lines_naming "land-${1##*/}" <"$at/board.open")" ] || return 0
  case "${1##*/}" in *-*) [ -n "$(lines_naming "${1##*/}" <"$at/board.open")" ] ;; *) false ;; esac
}
# kept_branch <branch>: whether it's on the kept list, a branch a line, by its whole name, with slashes or dashes, or its last part.
kept_branch() { [ -f "$hq/kept-branches" ] && tr -d '\r' <"$hq/kept-branches" | awk -v whole="${1//\//-}" -v last="${1##*/}" '{ gsub(/\//, "-", $1) } $1 == whole || $1 == last { found = 1 } END { exit !found }'; }

# Branches with something main doesn't have, that nobody is on. One with a pull request shows in Herdr's Pipeline, and so does what
# an open one holds of another branch. What was settled of a branch as it stands is printed again with no words, so with a file it's
# asked only once.
look_branches() {
  local repo main branch sha since pushed key missed=0 fields asks names n
  [ -e "$at/who.ok" ] || return
  gh api graphql -f query='{ viewer { repositories(first: 30, ownerAffiliations: OWNER, isFork: false, isArchived: false, orderBy: { field: PUSHED_AT, direction: DESC }) { nodes {
    nameWithOwner defaultBranchRef { name } refs(refPrefix: "refs/heads/", first: 100, orderBy: { field: TAG_COMMIT_DATE, direction: DESC }) { nodes {
      name target { oid ... on Commit { committedDate } } associatedPullRequests(last: 1) { nodes { state headRefOid } } } } } } } }' >"$at/refs" 2>/dev/null || return
  # Each as "<repo> <main> <branch> <commit> <open when it only counts as landed>".
  jq -r --argjson lately $((14 * day)) '.data.viewer.repositories.nodes[] | select(.defaultBranchRef) | . as $repo | .refs.nodes[]
    | select(.name != $repo.defaultBranchRef.name) | . as $ref | (.target.committedDate // "1970-01-01T00:00:00Z" | fromdateiso8601) as $made
    | any(.associatedPullRequests.nodes[]; .state == "OPEN") as $open
    | select($open or ($made > now - $lately and $made < now - 7200 and (any(.associatedPullRequests.nodes[]; .headRefOid == $ref.target.oid) | not)))
    | "\($repo.nameWithOwner) \($repo.defaultBranchRef.name) \(.name) \(.target.oid) \(if $open then "open" else "-" end)"' "$at/refs" | tr -d '\r' >"$at/refs.all"
  while read -r repo main branch sha n; do
    key="branch $repo $branch $sha"
    if [ "$n" = open ]; then echo "$repo $branch" >>"$at/open"
    elif grep -qxF -e "$branch" -e "${branch##*/}" -e "$repo $branch" "$at/who" || kept_branch "$branch" || on_board "$branch"; then :
    elif [ -n "$noted" ] && grep -qxF "$key" "$noted" 2>/dev/null; then printf '%s\t\n' "$key"
    else echo "$repo $main $branch $sha" >>"$at/branches"
    fi
  done <"$at/refs.all"
  [ -s "$at/branches" ] || return 0
  touch "$at/open"
  for repo in $(cut -d ' ' -f1 "$at/branches" | sort -u); do
    # All of a repo's in one question, with their names beside it.
    n=0 names="" asks=""
    fields=(-F owner="${repo%/*}" -F name="${repo#*/}")
    for branch in $({ awk -v repo="$repo" '$1 == repo { print $3 }' "$at/branches"; awk -v repo="$repo" '$1 == repo { print $2 }' "$at/open"; }); do
      fields+=(-f "b$n=$branch")
      names="$names, \$b$n: String!"
      asks="$asks b$n: compare(headRef: \$b$n) { commits(last: 100) { ...its }"
      # GitHub gives a hundred at a time, and one that's open can hold several branches' work.
      ! grep -qxF "$repo $branch" "$at/open" || asks="$asks more: commits(first: 100) { ...its }"
      asks="$asks }"
      echo "$repo b$n $branch" >>"$at/asked"
      n=$((n + 1))
    done
    # One that shares nothing with main comes back as an error beside the others.
    gh api graphql "${fields[@]}" -f query="query(\$owner: String!, \$name: String!$names) { repository(owner: \$owner, name: \$name) { defaultBranchRef { $asks } } } fragment its on ComparisonCommitConnection { nodes { message authoredDate parents { totalCount } } }" >"$at/ahead.one" 2>/dev/null </dev/null
    jq -e '.data.repository.defaultBranchRef' "$at/ahead.one" >/dev/null 2>&1 || { missed=1; continue; }
    jq -r --arg repo "$repo" --rawfile asked "$at/asked" '($asked | split("\n") | map(split(" ") | select(.[0] == $repo) | {key: .[1], value: .[2]}) | from_entries) as $names
      | .data.repository.defaultBranchRef | to_entries[] | select(.value) | .key as $key | (.value.more.nodes // [])[], .value.commits.nodes[] | select(.parents.totalCount < 2)
      | [$repo, $names[$key], .authoredDate, (.message | split("\n")[0])] | @tsv' "$at/ahead.one" | tr -d '\r' >"$at/ahead.its"
    cat "$at/ahead.its" >>"$at/ahead"
    jq -r --arg repo "$repo" --rawfile asked "$at/asked" '.data.repository.defaultBranchRef as $said | $asked | split("\n")[] | split(" ") | select(.[0] == $repo and $said[.[1]] != null) | "\($repo) \(.[2])"' "$at/ahead.one" | tr -d '\r' >>"$at/compared"
    # What landed was put on main after it was written, so main is read only from the oldest on. A squash lists what it holds.
    awk -F '\t' -v repo="$repo" 'FILENAME == ARGV[1] { open[$0] = 1; next } { print (((repo " " $2) in open) ? "open" : "own") "\t" $0 }' "$at/open" "$at/ahead.its" >"$at/ahead.of"
    since=$(awk -F '\t' '$1 == "own" && (since == "" || $4 < since) { since = $4 } END { print since }' "$at/ahead.of")
    awk -F '\t' '$1 == "open" { print $2 "\t" $5 }' "$at/ahead.of" >>"$at/held"
    if [ -z "$since" ]; then :
    elif gh api graphql --paginate -F owner="${repo%/*}" -F name="${repo#*/}" -f since="$since" -f query='query($owner: String!, $name: String!, $since: GitTimestamp!, $endCursor: String) {
      repository(owner: $owner, name: $name) { defaultBranchRef { target { ... on Commit { history(first: 100, since: $since, after: $endCursor) { nodes { message } pageInfo { hasNextPage endCursor } } } } } } }' >"$at/main.one" 2>/dev/null </dev/null; then
      jq -r --arg repo "$repo" '.data.repository.defaultBranchRef.target.history.nodes[].message | split("\n") | .[0], (.[1:][] | select(startswith("* ")) | .[2:]) | [$repo, .] | @tsv' "$at/main.one" | tr -d '\r' >>"$at/landed"
    else missed=1; continue
    fi
    echo "$repo" >>"$at/read"
  done
  touch "$at/landed" "$at/held" "$at/compared" "$at/read" "$at/ahead"
  while read -r repo main branch sha; do
    grep -qxF "$repo" "$at/read" || continue
    # GitHub can leave one out and still answer for the rest.
    grep -qxF "$repo $branch" "$at/compared" || { missed=1; continue; }
    awk -F '\t' -v repo="$repo" -v branch="$branch" 'FILENAME == ARGV[1] { landed[$0] = 1; next } $1 == repo && $2 == branch && !(($1 "\t" $4) in landed) { print $4 }' "$at/landed" "$at/ahead" >"$at/left"
    [ -s "$at/left" ] || { printf 'branch %s %s %s\t\n' "$repo" "$branch" "$sha"; continue; }
    # In hand only for as long as that pull request is open, so it isn't settled.
    awk -F '\t' -v repo="$repo" 'FILENAME == ARGV[1] { held[$0] = 1; next } !((repo "\t" $0) in held)' "$at/held" "$at/left" >"$at/nowhere"
    [ -s "$at/nowhere" ] || continue
    # A commit can be older than its push.
    pushed=$(gh api --method GET "repos/$repo/activity" -f ref="refs/heads/$branch" -F per_page=1 --jq '.[0].timestamp // empty' 2>/dev/null </dev/null | tr -d '\r') && [ -n "$pushed" ] || { missed=1; continue; }
    jq -nr --arg repo "$repo" --arg main "$main" --arg branch "$branch" --arg sha "$sha" --arg pushed "$pushed" --rawfile left "$at/nowhere" "$ago"'
      ($pushed | sub("\\.[0-9]+"; "") | fromdateiso8601) as $pushed | select($pushed < now - 7200) | ($left | rtrimstr("\n") | split("\n")) as $left
      | "branch \($repo) \($branch) \($sha)\t\($repo): nobody is on the branch \($branch), pushed \($pushed | ago) ago, and \($left | length) of its commits \(if ($left | length) == 1 then "isn'"'"'t" else "aren'"'"'t" end) on \($main), the last \"\($left[-1])\""'
  done <"$at/branches"
  return "$missed"
}

# What I asked for that is next or working, with nobody and nothing behind it. A note that says what it waits for holds for a
# week, and for a day when it speaks of now, since "after tonight's sessions" is no reason two days later. A line on the board
# holds for as long as it's there.
look_requests() {
  [ -e "$at/who.ok" ] || return
  node --input-type=module -e '
    import { existsSync, readFileSync, readdirSync } from "node:fs";
    import { pathToFileURL } from "node:url";
    const [shared, log, board, who, receipts] = process.argv.slice(1);
    const { answersOf, asksOf, linesIn, orderOf } = await import(pathToFileURL(`${shared}/activity.js`));
    const HOUR = 3600000,
      days = readdirSync(log).filter((name) => /^\d{4}-\d\d-\d\d\.jsonl$/.test(name)).sort();
    const open = new Set(readFileSync(who, "utf8").toLowerCase().split(/\r?\n/).filter(Boolean)),
      named = new Set();
    // As HQ writes them: "ask 7", "asks 7, 9 and the old 12", "asks 573 to 578".
    for (const [, run] of readFileSync(board, "utf8").matchAll(/\basks?\s+((?:\d+|,|and|to|the|old|\s)+)/gi))
      for (const [, from, to = from] of run.matchAll(/(\d+)(?:\s+to\s+(\d+))?/g))
        for (let n = Number(from); n <= Number(to) && n - from < 100; n++) named.add(n);
    for (const [, one] of readFileSync(board, "utf8").matchAll(/\((\d{2,4})\)/g)) named.add(Number(one));
    // What is being worked on has somebody, so there only plain words for waiting count.
    const paused = /\b(waits? (for|on|until)|waiting|paused|held|on hold|queued|in line|comes \d+)\b/i,
      waits = /\b(waits?|waiting|until|paused|held|queued|after|once|when|in line|(goes|comes) (with|next|on|\d+))\b|^with\b/i,
      passing = /\b(now|today|tonight|session|sessions|morning|evening)\b/i;
    const lines = linesIn(days.map((name) => readFileSync(`${log}/${name}`, "utf8"))),
      asks = asksOf(lines), ready = new Set(orderOf(asks, answersOf(lines))),
      told = new Set(existsSync(receipts) ? readFileSync(receipts, "utf8").split(/\r?\n/).slice(1) : []),
      presses = new Map();
    // The wait reports new presses. Pick up a missed one by its own time, never because another request left the queue.
    for (const line of lines) {
      if (line.kept) continue;
      if (line.forAsk && line.position) presses.set(line.id, line);
      else if (line.ask) {
        if (line.offer && line.ask === "next") presses.set(line.id, line);
        else presses.delete(line.id);
      }
    }
    for (const ask of asks) {
      const { number, stands, title, more, by, at } = ask;
      if (named.has(number) || open.has(by?.toLowerCase())) continue;
      const press = presses.get(ask.id), source = ask.offer ? " (Started from Ideas)" : "";
      if (press && ready.has(ask) && (press.forAsk ?? press.asked) === ask.asked) {
        if (Date.now() - press.at < HOUR) continue;
        if (!told.has(`${ask.id}\t${press.press || new Date(press.at).toISOString()}`)) {
          const what = press.forAsk ? `moved${source}` : "from Ideas awaits pickup";
          console.log(`request ${number} ${press.at}\tHome: request ${number} ${what}. Read activity ask order.`);
          continue;
        }
        // HQ heard the press, but an hour later nobody has the work. Give it the usual reminder below.
      }
      const age = Date.now() - at;
      if (!["next", "working"].includes(stands) || age < HOUR) continue;
      if ((paused.test(more) || (stands === "next" && waits.test(more))) && !/(n.t|not|no longer) wait/i.test(more) && age < (passing.test(more) ? 24 : 7 * 24) * HOUR) continue;
      console.log(`request ${number} ${at}\tRequest ${number} on Home is ${stands} with no session, queued job or board line behind it: "${title}"${source}${more ? `. Its note: ${more}` : ""}`.replace(/\n/g, " "));
    }' "$here/../../../../herdr-app/shared" "$HOME/.local/state/activity" "$at/board" "$at/who" "$hq/answers-told" 2>/dev/null
}

# Closes that sat unread for an hour, and sessions in the cloud whose last words nobody here read.
look_unread() {
  local file name missed=0
  [ -e "$at/who.ok" ] || return
  for file in "$hq/closes"/*.md; do
    [ -n "$(find "$file" -mmin +60 2>/dev/null)" ] || continue
    name=${file##*/} name=${name%.md}
    # While its worker is still at it, it's a progress note.
    ! jq -e --arg name "$name" 'any(.terminals[]; (.state // "live") == "live" and .status == "working" and (.name == $name or .labels["tc.agent"]? == $name))' "$at/terminals" >/dev/null || continue
    printf 'unread %s %s\tNobody has read the close of %s for over an hour: %s\n' "$name" "$(wc -c <"$file" | tr -d ' ')" "$name" "$file"
  done
  ! command -v cloud-sessions >/dev/null || cloud-sessions unread 2>/dev/null | sed 's/^/unread /' || missed=1
  return "$missed"
}

loose() {
  local to="$1" one pids="" end told="$hq/loose-told" noted="" checks="branches requests unread disk windows"
  [ -z "$to" ] || noted=$told
  at=$(mktemp -d) || return
  trap 'rm -rf "${at:?}"' EXIT
  if [ -f "$board" ]; then tr -d '\r' <"$board" >"$at/board"; else : >"$at/board"; fi
  # A line that says its work is done has nobody landing the branch it names.
  grep -vE '^- [A-Za-z0-9_*-]+( \([^)]*\))?:? *DONE' "$at/board" >"$at/board.open"
  end=$((SECONDS + loose_limit))
  set -o pipefail
  # In groups of their own, so one that hangs ends with what it started.
  set -m
  (
    who >"$at/who.new" && tr -d '\r' <"$at/who.new" >"$at/who" && : >"$at/who.ok"
    for one in $checks; do { "look_$one" >"$at/$one.out" && : >"$at/$one.ok"; } & done
    wait
  ) &
  pids="$!"
  { look_red >"$at/red.out" && : >"$at/red.ok"; } &
  pids="$pids $!"
  set +m
  for one in $pids; do
    while kill -0 "$one" 2>/dev/null; do
      [ "$SECONDS" -lt "$end" ] || { kill -KILL -- "-$one"; break; }
      command sleep 0.5
    done
  done
  wait
  for one in red $checks; do tr -d '\r' <"$at/$one.out"; done 2>/dev/null >"$at/all"
  [ -n "$to" ] || { cut -f2- "$at/all" | grep .; return; }
  [ -f "$told" ] || : >"$told"
  awk -F '\t' 'FILENAME == ARGV[1] { told[$0] = 1; next } !($1 in told) && $2 != "" { sub(/^[^\t]*\t/, ""); print }' "$told" "$at/all" >"$at/new"
  # What a look that failed had told stays told.
  for one in red $checks; do
    [ -e "$at/$one.ok" ] || case "$one" in branches) grep '^branch ' "$told" ;; requests) grep '^request ' "$told" ;; *) grep "^$one " "$told" ;; esac
  done >"$at/told"
  cut -f1 "$at/all" >>"$at/told"
  # Handed over first, since told twice is better than never.
  [ ! -s "$at/new" ] || cat "$at/new" >>"$to"
  sort -u "$at/told" >"$told.new" && mv "$told.new" "$told"
}
if [ "${1:-}" = loose ]; then
  here="$(cd "$here" && pwd -P)" # Herdr's own files are found from where this really is.
  loose "${2:-}" 2>/dev/null
  exit 0
fi
[ -f "$board" ] && [ -f "$shared" ] || exit 0
# Only the window writes what follows, so with none open it goes on saying what was true when it closed.
case "$(herdr-app ls 2>&1 >/dev/null)" in *"no Herdr window"*) exit 0 ;; esac

# Docs shares what was just written a few seconds later, so with a fresh board or doc a finding is looked at once more.
if [ -z "${INBOX_CHECK_AGAIN:-}" ] && [ -n "$(find "$board" "$HOME/docs" -name '*.md' -mmin -1 2>/dev/null | head -1)" ]; then
  [ -n "$(INBOX_CHECK_AGAIN=1 bash "$0")" ] || exit 0
  sleep 5
fi

# Docs writes its paths as C:/Users/..., and the board writes ~/docs/...
home="$HOME"
command -v cygpath >/dev/null 2>&1 && home=$(cygpath -m "$HOME")

# A line that starts with a tab names a doc in the Inbox, for the loop below, and
# one that starts with # a question on the board with each doc its line names.
found=$(needs_you=$(section "Needs you" | tr -d '\r') jq -r --arg home "$home" '
  def short: if ascii_downcase | startswith(($home | ascii_downcase) + "/") then "~" + .[($home | length):] else . end;
  # From the start of yesterday on, as asksNow in docs-page.js has it.
  ((now - (now | strflocaltime("%H %M %S") | split(" ") | map(tonumber) | .[0] * 3600 + .[1] * 60 + .[2]) - 86400) * 1000) as $since
  | (env.needs_you | split("\n") | map(select(startswith("- ")))) as $lines
  | if ."tc.docs.needs" == null then "Docs hasn'"'"'t said which docs need Tommy, so the Inbox wasn'"'"'t compared with the board." else
    ."tc.docs.needs" as $docs
  | (."tc.docs.questions" // []) as $questions
  | ($docs | map(.path | short)) as $asking
  # A question that waits on nobody, live already or set aside, keeps its doc out of the needs, though the doc still asks it.
  | [(."tc.side.at-rest" // [])[] | . as $one
      | select(any($questions[]; .needs and .path == $one.path and any(.questions[]; .id == $one.id)))
      | { id, path: (.path | short) }] as $resting
  | ($docs[] | select((.asked // .at) >= $since) | "\t\(.path)\t\(.title)",
      ((.path | short) as $path
      | select(any($lines[]; contains($path)) | not)
      | "\"\(.title)\" asks in the Inbox, but no Needs you line names it. If its choice is settled, run: herdr-app do \("tc-docs.mark-done=\(.path)" | @sh). If it is still open, name \($path) on its line there; if it is another session'"'"'s, leave it.")),
    ($lines[] | . as $line
      | (capture("^- (?:\\*\\*)?(?<number>[0-9]+)(?:\\.|\\*\\*|(?= \\())") // empty).number as $number
      # One marked (live now) right before its first colon is live with HQ'"'"'s pick, so its doc rightly needs nobody.
      | (select(test("^[^:]*\\(live now\\):") | not)
          | select(any($asking[]; . as $path | $line | contains($path)) | not)
          | select(any($resting[]; . as $one | $one.id == $number and ($line | contains($one.path))) | not)
          # A path can hold spaces, so one that began before another file is cut back to the last.
          | (capture("(?<path>~/[^`;()]*?\\.md)") // empty).path | "~/" + (split("~/") | last)
          | "Question \($number) on the board names \(.), whose verdict doesn'"'"'t say it needs Tommy. Drop the line if it is answered, or fix the verdict."),
        ([scan("~/[^`;()]*?\\.md\\b") | "~/" + (split("~/") | last)] | select(. != []) | "#\($number)\t" + join("\t")),
        ((capture("\\b(?<letter>[b-z]), pick\\b") // capture("\\bpick (?<letter>[b-z])\\b") // empty).letter
          | "Question \($number) on the board has \(.) as its pick. Put the pick first, as a."),
        (select(test("\\.(png|jpe?g|gif|webp|svg)\\b"; "i"))
          | select(any($questions[] as $doc | $doc.questions[] | select(($line | contains($doc.path | short)) and .id == $number); .picture) | not)
          | "Question \($number) on the board names a picture, which the Inbox shows only from the question'"'"'s doc. Put it there, right above the choices.")),
    ($questions[] | select(.needs and (.asked // .at) >= $since) | . as $doc | .questions[]
      | select((.options[0].recommended | not) and any(.options[]; .recommended))
      | "\"\($doc.title)\" recommends \(first(.options[] | select(.recommended)).letter) for \"\(.title)\". Put the pick first, as a.")
  end
' "$shared" 2>/dev/null) || { echo "The Inbox couldn't be compared with the board, since $shared couldn't be read."; exit 0; }

# Docs reads letters only in order from a, so a list that starts at another
# one is no question there and has to be found in the doc itself. Only one
# that recommends something asks: a list of what was built, to veto, carries
# on from other letters on purpose.
printf '%s\n' "$found" | tr -d '\r' | while IFS= read -r line; do
  case "$line" in
    "" | "#"*) continue ;;
    $'\t'*) ;;
    *) printf '%s\n' "$line"; continue ;;
  esac
  line="${line#?}"
  path="${line%%$'\t'*}"
  [ -f "$path" ] || continue
  tr -d '\r' <"$path" | awk -v title="${line#*$'\t'}" '
    function told() { if (count > 1 && asks && first != "a") printf "\"%s\" has a question whose first option is %s, under \"%s\", so Docs can'"'"'t offer it as a choice. Put the pick first, as a.\n", title, first, heading; count = asks = 0; first = "" }
    /^(```|~~~)/ { code = !code }
    code { next }
    # A numbered line in bold titles a question too, as in Docs.
    /^#+ / || /^\*\*[A-Z]*[0-9]+[.):]/ { told(); heading = $0; sub(/^#+ +/, "", heading); gsub(/\*\*/, "", heading); number = "" }
    /^[-*+][ \t]+\*\*([A-Z]*[0-9]+)?[a-z][.):]/ {
      label = $0
      sub(/^[-*+][ \t]+\*\*/, "", label)
      own = label
      sub(/^[A-Z]*[0-9]+/, "", label)
      own = substr(own, 1, length(own) - length(label))
      if (own != number) { told(); number = own }
      if (!count++) first = substr(label, 1, 1)
    }
    count && tolower($0) ~ /recommended:|\(recommended\)/ { asks = 1 }
    END { told() }'
done

# Read with the Inbox's own reader. Where the doc has that question, the Inbox has the choices from there.
asks_js="$(cd "$(dirname "$0")" && pwd -P)/../../../../herdr-app/mods/tc-side/asks.js"
if [ -f "$asks_js" ] && section "Needs you" | grep -q pick; then
  node --input-type=module -e '
    import { readFileSync } from "node:fs";
    import { pathToFileURL } from "node:url";
    const { bareOn } = await import(pathToFileURL(process.argv[1]));
    const docs = JSON.parse(readFileSync(process.argv[2], "utf8"))["tc.docs.questions"] ?? [];
    const board = readFileSync(0, "utf8");
    const lines = board.split("\n");
    const inDoc = (number) =>
      docs.some(
        (doc) =>
          doc.questions.some((one) => one.id === number && one.options.length) &&
          lines.some((line) => line.match(/^- (?:\*\*)?(\d+)\b/)?.[1] === number && line.includes("~" + doc.path.slice(process.argv[3].length))),
      );
    for (const number of bareOn(board).filter((one) => !inDoc(one)))
      console.log(`Question ${number} on the board marks a pick, but the Inbox can\u0027t read its choices, so there is nothing to pick. Write them as "a (pick) <choice>, <why> / b <choice>".`);
  ' "$asks_js" "$shared" "$home" <"$board" 2>/dev/null || echo "The choices on the board couldn't be read."
fi

# Read with Docs' own reader, so this finds a question exactly where Docs offers one.
shared_js="$(cd "$(dirname "$0")" && pwd -P)/../../../../herdr-app/shared"
asked=$(printf '%s\n' "$found" | tr -d '\r' | grep '^#') || exit 0
printf '%s\n' "$asked" | node --input-type=module -e '
  import { existsSync, readFileSync } from "node:fs";
  import { pathToFileURL } from "node:url";
  const [folder, home] = process.argv.slice(1);
  const { pageOf } = await import(pathToFileURL(`${folder}/markdown.js`));
  const { questionsIn } = await import(pathToFileURL(`${folder}/questions.js`));
  const numbers = (path) => questionsIn(pageOf(readFileSync(path, "utf8"))).map((question) => question.id);
  for (const line of readFileSync(0, "utf8").split("\n").filter(Boolean)) {
    const [number, ...named] = line.slice(1).split("\t");
    const docs = named.filter((path) => existsSync(home + path.slice(1)));
    if (docs.length && !docs.some((path) => numbers(home + path.slice(1)).includes(number)))
      console.log(`Question ${number} on the board names ${docs.join(" and ")}, which has no heading with that number and choices under it, so there is nothing to pick. Add it there as "## ${number}. <the question>", or drop the line if it is answered.`);
  }' "$shared_js" "$home" 2>/dev/null || echo "The docs the board names couldn't be read for their questions."
exit 0
