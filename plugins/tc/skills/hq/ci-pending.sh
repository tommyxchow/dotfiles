#!/usr/bin/env bash
# Usage: ci-pending.sh <worker name> <close file> <worker's folder>
# Records each commit a worker's close names after "CI pending", so
# hq-wait.sh watches its CI run instead of the worker. A worker hq started
# closes at its push with that line, as the global CI rule says, and
# save-close.sh runs this for it; hq runs it by hand for an OpenCode worker,
# whose plugin has no such hook.
#
# Each commit becomes ~/.local/state/hq/ci/<full sha>.pending, holding
# "<name>\t<folder>\t<unix time recorded>". hq-wait.sh removes it when the run
# is green or the repo has no CI, and renames it to .red when the run fails,
# which keeps the worker from being ended until its fix is pushed. A worker's
# newer CI pending line replaces its older entries, a red one included, since
# that push is the fix. A sha that isn't a commit in the folder is skipped, so
# a typo can't leave an entry nothing resolves. When the close says CI is
# pending but nothing could be recorded, it exits 3, so save-close.sh asks the
# worker to name the commit or watch the run itself. Portable to Git Bash and
# bash 3.2 on macOS.
name="$1"
close="$2"
cwd="$3"
[ -n "$name" ] && [ -f "$close" ] || exit 0
dir="$HOME/.local/state/hq/ci"

# The words after "CI pending" on its line, wherever it sits, since a close
# may fold it into its Checks: line. Only a sha that is a commit in the
# worker's folder counts, so prose that happens to say it records nothing.
mentions=$(tr -d '\r' <"$close" | grep -i 'CI pending')
[ -n "$mentions" ] || exit 0
shas=$(printf '%s\n' "$mentions" | sed 's/.*[Cc][Ii] [Pp]ending//' | grep -owE '[0-9a-f]{7,40}' | sort -u)
# The mentions that say a run is pending, leaving out "CI pending: none" and
# "nothing is CI pending", which say there is nothing to watch, and the
# rule's own "CI pending: <sha>" quoted in a close.
pending=$(printf '%s\n' "$mentions" |
  grep -viE '(^|[^[:alnum:]])(no|not|nothing( is)?|none)[[:space:]]+[*_`]*CI pending' |
  grep -viE 'CI pending[*_`]*[[:space:]]*:?[[:space:]]*[*_`]*(none|n/a|no|nothing|-)([^[:alnum:]/]|$)' |
  grep -viE 'CI pending[*_`]*[[:space:]]*:?[[:space:]]*[*_`]*<')
# unwatched: exits 3 when a mention says a run is pending, so save-close.sh
# asks the worker, and quietly otherwise.
unwatched() { [ -n "$pending" ] && exit 3; exit 0; }

full=""
[ -n "$cwd" ] || unwatched
for sha in $shas; do
  commit=$(git -C "$cwd" rev-parse --verify --quiet "$sha^{commit}" 2>/dev/null | tr -d '\r')
  [ -n "$commit" ] && full="$full $commit"
done
[ -n "$full" ] || unwatched

mkdir -p "$dir" || exit 1
for entry in "$dir"/*.pending "$dir"/*.red; do
  [ -f "$entry" ] || continue
  [ "$(cut -f1 "$entry" | tr -d '\r')" = "$name" ] && rm -f "$entry"
done
for commit in $full; do
  # Written beside its final name and renamed, so hq-wait.sh never reads half
  # an entry.
  printf '%s\t%s\t%s\n' "$name" "$cwd" "$(date +%s)" >"$dir/.$commit.$$" &&
    mv -f "$dir/.$commit.$$" "$dir/$commit.pending"
done
exit 0
