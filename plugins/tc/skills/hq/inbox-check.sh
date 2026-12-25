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
# reads: the board, what Docs shares in Herdr's shared.json, and the docs. hq-wait.sh
# and pickup.sh run it, and HQ runs it on a status. Portable to Git Bash on Windows and bash 3.2
# on macOS.
here="$(cd "$(dirname "$0")" && pwd)"
. "$here/board.sh" || exit 0
board="$HOME/.local/state/hq/board.md"
shared="${HERDR_APP_HOME:-$HOME/.config/herdr-app}/shared.json"
[ -f "$board" ] && [ -f "$shared" ] || exit 0

# Docs shares what was just written a few seconds later, so with a fresh board or doc a finding is looked at once more.
if [ -z "${INBOX_CHECK_AGAIN:-}" ] && [ -n "$(find "$board" "$HOME/docs" -name '*.md' -mmin -1 2>/dev/null | head -1)" ]; then
  [ -n "$(INBOX_CHECK_AGAIN=1 bash "$0")" ] || exit 0
  sleep "${INBOX_CHECK_WAIT:-5}"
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
      | (select(any($asking[]; . as $path | $line | contains($path)) | not)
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
