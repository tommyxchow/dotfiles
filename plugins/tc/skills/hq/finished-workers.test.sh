#!/usr/bin/env bash
# Tests for finished-workers.sh. Run: bash plugins/tc/skills/hq/finished-workers.test.sh
# Fake hc and gh commands answer from files in a temp folder, and each worker
# gets a real git checkout there, so the hints come from real git state.
script="$(cd "$(dirname "$0")" && pwd)/finished-workers.sh"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failed=0

export HOME="$tmp/home" HC_TERMINAL_ID=t1
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com
export GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com
stub="$tmp/stub"
state="$HOME/.local/state/hq"
mkdir -p "$stub/bin" "$state/closes"

# hc: ls and get answer from files, kill and rm are logged. A terminal listed
# in $stub/moved answers get with a later turn, as if it got new work.
cat >"$stub/bin/hc" <<'EOF'
#!/usr/bin/env bash
case "$1" in
  ls) cat "$STUB/ls.json" ;;
  get)
    turn=$(jq -r --arg t "$2" '.terminals[] | select(.address == $t) | .turn' "$STUB/ls.json")
    grep -qx "$2" "$STUB/moved" 2>/dev/null && turn=$((turn + 1))
    jq --arg t "$2" --argjson turn "$turn" \
      '.terminals[] | select(.address == $t) | {address, status: {state: .status}, turn: $turn}' "$STUB/ls.json" ;;
  kill | rm) echo "$1 $2" >>"$STUB/log" ;;
esac
EOF
# gh: pr view answers from $stub/prs ("<url> <state> <number>"); pr list finds
# nothing.
cat >"$stub/bin/gh" <<'EOF'
#!/usr/bin/env bash
case "$1 $2" in
  "pr list") echo '[]' ;;
  "pr view")
    line=$(grep -F "$3 " "$STUB/prs") || exit 1
    set -- $line
    jq -n --arg url "$1" --arg state "$2" --argjson number "$3" '{url: $url, state: $state, number: $number}' ;;
esac
EOF
chmod +x "$stub/bin/hc" "$stub/bin/gh"
export STUB="$stub" PATH="$stub/bin:$PATH"
: >"$stub/prs"

# One remote and its main checkout, which counts as shared.
git init -q --bare "$tmp/remote.git"
git clone -q "$tmp/remote.git" "$tmp/main" 2>/dev/null
git -C "$tmp/main" commit -q --allow-empty -m init
git -C "$tmp/main" push -q origin HEAD:main 2>/dev/null
git -C "$tmp/main" remote set-head origin main 2>/dev/null

# worktree <name>: a linked worktree on its own branch, committed and pushed.
worktree() {
  git -C "$tmp/main" worktree add -q -b "$1" "$tmp/wt/$1" 2>/dev/null
  git -C "$tmp/wt/$1" commit -q --allow-empty -m "$1 work"
  git -C "$tmp/wt/$1" push -q origin "$1" 2>/dev/null
}

terminals="[]"
# worker <address> <name> <cwd> <agent> <status>
worker() {
  terminals=$(jq -c --arg a "$1" --arg n "$2" --arg c "$3" --arg g "$4" --arg s "$5" \
    '. + [{address: $a, name: $n, cwd: $c, agent: $g, status: $s, turn: 3, parent: "t1"}]' <<<"$terminals")
}
# server <address> <parent> <cwd>: a terminal running no agent.
server() {
  terminals=$(jq -c --arg a "$1" --arg p "$2" --arg c "$3" \
    '. + [{address: $a, name: null, cwd: $c, agent: null, status: null, turn: 0, parent: $p}]' <<<"$terminals")
}
close() { printf '%s\n' "$2" >"$state/closes/$1.md"; }

worktree clean;     worker t10 clean     "$tmp/wt/clean"     claude-code done
close clean "Done. Pushed and merged as https://github.com/me/app/pull/7."
echo "https://github.com/me/app/pull/7 MERGED 7" >>"$stub/prs"

worktree ghe;       worker t11 ghe       "$tmp/wt/ghe"       claude-code done
close ghe "Draft is up at https://github.example.com/team/app/pull/12."
echo "https://github.example.com/team/app/pull/12 OPEN 12" >>"$stub/prs"

worktree oc-done;   worker t12 oc-done   "$tmp/wt/oc-done"   opencode idle
close oc-done "Research saved to notes.md."

worktree oc-goal;   worker t13 oc-goal   "$tmp/wt/oc-goal"   opencode idle
close oc-goal "Halfway through the list."

worktree oc-quiet;  worker t14 oc-quiet  "$tmp/wt/oc-quiet"  opencode idle

worktree fresh;     worker t15 fresh     "$tmp/wt/fresh"     claude-code idle

worktree asked;     worker t16 asked     "$tmp/wt/asked"     claude-code done
close asked "All green.

Next (reply 3a or 3b)
- **3.** Push it."

worktree trailing;  worker t17 trailing  "$tmp/wt/trailing"  claude-code done
close trailing "Saved the report.

Want me to start on the second half?"

worktree reporter;  worker t18 reporter  "$tmp/wt/reporter"  claude-code done
close reporter "Report written to report.md.

nav-flicker is still blocked on its review, so I left its branch alone."

worktree waiting;   worker t19 waiting   "$tmp/wt/waiting"   claude-code done
close waiting "Plan written."

worktree junk;      worker t20 junk      "$tmp/wt/junk"      claude-code done
close junk "Done."
touch "$tmp/wt/junk/.DS_Store"

worktree loose;     worker t21 loose     "$tmp/wt/loose"     claude-code done
close loose "Done."
touch "$tmp/wt/loose/notes.txt"

worktree local;     worker t22 local     "$tmp/wt/local"     claude-code done
close local "Done."
git -C "$tmp/wt/local" commit -q --allow-empty -m "never pushed"

worktree noclose;   worker t23 noclose   "$tmp/wt/noclose"   claude-code done

# Two workers in the shared main checkout, which also holds someone else's
# uncommitted file.
touch "$tmp/main/someone-elses.txt"
git -C "$tmp/main" commit -q --allow-empty -m "pushed fix"
git -C "$tmp/main" push -q origin HEAD:main 2>/dev/null
pushed=$(git -C "$tmp/main" rev-parse --short HEAD)
git -C "$tmp/main" commit -q --allow-empty -m "local fix"
unpushed=$(git -C "$tmp/main" rev-parse --short HEAD)
worker t24 shared-ok  "$tmp/main" claude-code done
close shared-ok "Committed $pushed and pushed it to main."
worker t25 shared-bad "$tmp/main" claude-code done
close shared-bad "Committed $unpushed on main."

# The clean worker's dev server, and a server hq left in its worktree.
server t30 t10 "$tmp/wt/clean"
server t31 t1 "$tmp/wt/clean/web"
# A server in the shared checkout, which --apply must leave alone.
server t32 t1 "$tmp/main"

jq -n --argjson t "$terminals" '{terminals: $t}' >"$stub/ls.json"
cat >"$state/board.md" <<'EOF'
# HQ board

## Needs you

- **4.** waiting: plan approval.

## Workers

- oc-goal (t13): app, long sweep, goal on. Waiting on worker.
- waiting (t19): app, plan. Waiting on me.
EOF

out=$(bash "$script")

# expect <hint> <name> <what the case shows>
expect() {
  if ! printf '%s\n' "$out" | grep -qE "^$1 +$2 \("; then
    echo "FAIL  $3: wanted $1 for $2, got: $(printf '%s\n' "$out" | grep -E " $2 \(" || echo nothing)"
    failed=1
  fi
}

expect end   clean      "a pushed worker whose PR merged can end"
expect keep  ghe        "an open PR on a GitHub Enterprise host keeps it"
expect end   oc-done    "an idle OpenCode worker with a close counts as finished"
expect keep  oc-goal    "an OpenCode worker whose board line says goal on stays"
expect check oc-quiet   "an idle OpenCode worker with no close isn't finished"
expect check fresh      "a Claude worker that never finished a turn isn't judged"
expect keep  asked      "a close with a Next block asks"
expect keep  trailing   "a question in the close's last paragraph asks"
expect end   reporter   "naming another worker as blocked isn't a question"
expect keep  waiting    "Needs you naming the worker keeps it"
expect end   junk       "an untracked .DS_Store isn't unpushed work"
expect check loose      "an untracked file is"
expect check local      "a commit no remote has is unpushed"
expect check noclose    "no close file means it can't be judged"
expect end   shared-ok  "a shared checkout is judged by the commits its close names"
expect check shared-bad "a commit the close names that no remote has is unpushed"

if printf '%s\n' "$out" | grep -q ended; then
  echo "FAIL  without --apply nothing is ended"
  failed=1
fi
[ -s "$stub/log" ] && { echo "FAIL  without --apply hc kill or rm ran"; failed=1; }

# --apply, with the junk worker given new work between the listing and its end.
echo t20 >"$stub/moved"
out=$(bash "$script" --apply)
log=$(cat "$stub/log")

for t in t10 t30 t31 t12 t18 t24; do
  printf '%s\n' "$log" | grep -qx "rm $t" || { echo "FAIL  --apply removes $t"; failed=1; }
done
for t in t11 t13 t14 t15 t16 t17 t19 t20 t21 t22 t23 t25 t32; do
  printf '%s\n' "$log" | grep -q " $t\$" && { echo "FAIL  --apply leaves $t alone"; failed=1; }
done
printf '%s\n' "$out" | grep -q "not ended: junk" || { echo "FAIL  --apply says why it skipped a worker that moved"; failed=1; }
ls "$state/closes-archive" 2>/dev/null | grep -q '^clean-.*\.md$' || { echo "FAIL  --apply archives the close"; failed=1; }
[ -f "$state/closes/clean.md" ] && { echo "FAIL  --apply moves the close out of closes/"; failed=1; }
[ -f "$state/closes/junk.md" ] || { echo "FAIL  a skipped worker keeps its close"; failed=1; }

if [ "$failed" = 0 ]; then
  echo "All finished-workers tests pass."
else
  printf '\nOutput of the last run:\n%s\n' "$out"
fi
exit "$failed"
