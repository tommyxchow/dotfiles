#!/usr/bin/env bash
# Tests for finished-workers.sh: the asks on Home it marks, and words someone left unsent.
# finished-workers.fixture.sh has the rest of its parts and what they share.
. "$(dirname "$0")/finished-workers.fixture.sh" || exit 1

# One whose commit is rebased onto main below, with no PR, two that made none, which was right for
# one while the other handed its work on, and one that only links a merged PR while its own commit waits on its branch.
worktree landed;    worker t950 landed   "$tmp/wt/landed"    claude-code done
close landed "The menu stays open now."
echo x >"$tmp/wt/landed/menu.txt" && git -C "$tmp/wt/landed" add menu.txt 2>/dev/null && git -C "$tmp/wt/landed" commit -q -m "menu"
git -C "$tmp/main" update-ref refs/remotes/origin/landed landed
git -C "$tmp/main" worktree add -q -b looked "$tmp/wt/looked" 2>/dev/null
worker t951 looked "$tmp/wt/looked" claude-code done
close looked "The report is saved."
git -C "$tmp/main" worktree add -q -b handed-on "$tmp/wt/handed-on" 2>/dev/null
worker t954 handed-on "$tmp/wt/handed-on" claude-code done
close handed-on "The menu still closes too early, so the goal isn't met. A new session takes it from here."
worktree not-yet;   worker t952 not-yet  "$tmp/wt/not-yet"   claude-code done
echo x >"$tmp/wt/not-yet/new.txt" && git -C "$tmp/wt/not-yet" add new.txt 2>/dev/null && git -C "$tmp/wt/not-yet" commit -q -m "waits"
git -C "$tmp/main" update-ref refs/remotes/origin/not-yet not-yet
close not-yet "It follows https://github.com/me/app/pull/72, and waits on its branch."
echo "https://github.com/me/app/pull/72 MERGED 72 someone/base - someone" >>"$stub/prs"
# One that left its branch before it closed, and one in the shared
# checkout that says its work waits.
worktree left-it;   worker t953 left-it  "$tmp/wt/left-it"   claude-code done
echo x >"$tmp/wt/left-it/left.txt" && git -C "$tmp/wt/left-it" add left.txt 2>/dev/null && git -C "$tmp/wt/left-it" commit -q -m "waits"
git -C "$tmp/main" update-ref refs/remotes/origin/left-it left-it
git -C "$tmp/wt/left-it" checkout -q --detach origin/main
close left-it "The fix is on its branch."
worker t955 no-name "$tmp/main" claude-code done
close no-name "The fix is on a branch for now."
gone="$gone t950 t951 t952 t953 t954 t955"

# One that added a rule, took another back before it finished, and dropped one that was there.
echo 'Never post without a yes.' >"$tmp/main/CLAUDE.md" && git -C "$tmp/main" add CLAUDE.md 2>/dev/null &&
  git -C "$tmp/main" commit -q -m "rule" && git -C "$tmp/main" push -q origin HEAD:main 2>/dev/null
worktree ruled; worker t956 ruled "$tmp/wt/ruled" claude-code done
mkdir -p "$tmp/wt/ruled/.claude/references"
echo 'Taken back again.' >"$tmp/wt/ruled/.claude/references/ui.md" && git -C "$tmp/wt/ruled" add .claude 2>/dev/null && git -C "$tmp/wt/ruled" commit -q -m "first try"
printf 'Ask before deleting a menu.\n\n' >"$tmp/wt/ruled/.claude/references/ui.md" && : >"$tmp/wt/ruled/CLAUDE.md" &&
  git -C "$tmp/wt/ruled" add .claude CLAUDE.md 2>/dev/null && git -C "$tmp/wt/ruled" commit -q -m "rules"
git -C "$tmp/main" update-ref refs/remotes/origin/ruled ruled
close ruled "The rules say it now."
gone="$gone t956"

# Someone's unsent words: in a worker's input, in that of an agent it started,
# typed as /exit goes in, and maybe under a menu. Nothing of theirs is sent or
# stopped, the first one's server included, in OpenCode too.
for each in typing:t922 typing-child:t924 joining:t926 menu:t927 put-away:t932 puts-away:t933; do
  name=${each%:*}
  worktree "$name"; worker "${each#*:}" "$name" "$tmp/wt/$name" claude-code done
  close "$name" "Done. Pushed."
done
for each in oc-typing:t930 oc-menu:t931; do
  name=${each%:*}
  worktree "$name"; worker "${each#*:}" "$name" "$tmp/wt/$name" opencode idle
  close "$name" "Done. Pushed."
done
server t923 t922 "$tmp/wt/typing"
terminals=$(jq -c --arg c "$tmp/main" '. + [{address: "t925", name: "asked-by-it", cwd: $c, agent: "claude-code", status: "idle", turn: 1, parent: "t924"}]' <<<"$terminals")
printf 'also fix the nav' >"$stub/box-t922"
printf 'and the footer' >"$stub/box-t925"
printf 'wait, ' >"$stub/joins-t926"
printf 'try it on the phone too' >"$stub/box-t930"
touch "$stub/menu-t927" "$stub/menu-t931"
# This one put its draft away, so its box is empty.
touch "$stub/away-t932"
# And this one while /exit waits to go in.
touch "$stub/aways-t933"
kept="$kept t922 t923 t924 t925 t927 t930 t931 t932 t933"

# The landed worker's commits reach main rebased, the empty one each worktree starts with too.
git -C "$tmp/main" cherry-pick landed >/dev/null 2>&1
git -C "$tmp/main" commit -q --allow-empty -m "landed work"
git -C "$tmp/main" push -q origin HEAD:main 2>/dev/null

cat >"$state/board.md" <<'EOF'
# HQ board

## Needs you

- **7.** Is ABC-49 still wanted?

## Workers
EOF
listing
apply

stopped

# Asks are marked only once the work landed. With no commit nothing says whether it was done or handed on, so they're HQ's to judge.
for want in "landed live The menu stays open now." "looked unsure The report is saved." "handed-on unsure The menu still closes too early"; do
  grep -q "^ended $want" "$stub/asks" || { echo "FAIL  --apply marks the asks as: $want"; failed=1; }
done
grep -qE "^ended (not-yet|left-it|no-name) " "$stub/asks" && { echo "FAIL  --apply leaves the asks of one whose work waits, or that it left open"; failed=1; }
printf '%s\n' "$out" | grep -A2 '^      ended landed (t950)' | grep -q "^        ask 5 is live now: Fix it$" || { echo "FAIL  --apply says which asks it marked"; failed=1; }
for name in looked handed-on; do
  printf '%s\n' "$out" | grep -A2 "^      ended $name (" | grep -q "^        ask 5 still says working: say where this stands: Fix it$" || { echo "FAIL  --apply says which asks of $name to look at"; failed=1; }
done

# A change to a rule or a skill is told to HQ with what it left changed, since nobody else would read it.
told=$(printf '%s\n' "$out" | grep -A8 '^      ended ruled (t956)')
printf '%s\n' "$told" | grep -q "^        it changed a rule or a skill, so read what changed: " &&
  printf '%s\n' "$told" | grep -q "^          + Ask before deleting a menu.$" &&
  printf '%s\n' "$told" | grep -q "^          - Never post without a yes.$" ||
  { echo "FAIL  --apply names what a worker added to a rule and took out of one: $told"; failed=1; }
printf '%s\n' "$out" | grep -qE "Taken back again|^          [+-] *$" && { echo "FAIL  and leaves out what it took back itself, and blank lines"; failed=1; }
[ "$(printf '%s\n' "$out" | grep -c 'it changed a rule or a skill')" = 1 ] || { echo "FAIL  and says it only for the one that did"; failed=1; }

# Unsent words are never sent and never lost.
[ "$(cat "$stub/box-t922" "$stub/box-t925" "$stub/box-t926")" = "also fix the navand the footerwait, /exit" ] && [ ! -e "$stub/sent-t926" ] &&
  [ ! -e "$stub/sent-t933" ] && [ "$(cat "$stub/box-t933")" = /exit ] && ! printf '%s\n' "$log" | grep -qE "^(kill|rm) t9(26|33)$" ||
  { echo "FAIL  words typed before /exit, or as it goes in, are neither sent nor lost"; failed=1; }
for case in "typing|: words wait unsent in the input of t922" "typing-child|: words wait unsent in the input of t925" "joining|not ended: joining has words unsent" "menu|or it can't be read" "put-away|: words wait unsent in the input of t932" "oc-typing|: words wait unsent in the input of t930" "oc-menu|or it can't be read"; do
  printf '%s\n' "$out" | grep -A1 "^[a-z]* *${case%%|*} (" | grep -q "${case#*|}" || { echo "FAIL  --apply says unsent words kept ${case%%|*} open"; failed=1; }
done
grep -q "^t922$(printf '\t')3$(printf '\t')0$(printf '\t')0$(printf '\t')words wait unsent" "$state/kept" || { echo "FAIL  and notes it for wait-guard.sh"; failed=1; }
# By hand, words still keep a session, and a menu keeps only OpenCode's, since it hides what was typed under it.
quit() { bash "$(dirname "$script")/quit.sh" "$@"; }
rm -f "$stub/box-t930"
if QUIT_CREATED=123 quit --unless-moved 3 t930 1 >/dev/null; then
  echo "FAIL  a reused terminal number stays"; failed=1
fi
printf 'try it on the phone too' >"$stub/box-t930"
if quit t923 1 >/dev/null || grep -q '^kill t923' "$stub/log"; then
  echo "FAIL  an unidentified terminal stays"; failed=1
fi
# t927 has a menu open, and then, all over an input that looks empty, an editor and only half a picture.
said=$(quit t922 1)$(quit t930 1)$(quit t931 1)$(quit t927 1)$(quit t932 1)
for way in vim half; do
  rm -f "$stub"/{menu,vim,half}-t927
  touch "$stub/$way-t927"
  said=$said$(quit t927 1)
done
[ "$said" = typedtypedtypedtypedtypedtypedtyped ] && ! grep -qE "^(kill|keys) t9(22|27|30|31|32)" "$stub/log" ||
  { echo "FAIL  quit.sh by hand leaves unsent words, and a session whose input can't be read: $said"; failed=1; }
# Once it got /exit: an editor someone opened since, its question about background work, a plain shell, one where someone started a new
# session and is typing, and one that's still there with nothing in its input, as where words typed right before Enter made it another command.
mkdir -p "$HOME/.claude/sessions"
said=""
for way in vim asks shell again stays; do
  rm -f "$stub"/{menu,vim,half,asks,shell,box,sent}-t927
  sed -i.bak '/ t927/d' "$stub/log"
  echo t927 >>"$stub/stuck"
  echo "$way" >"$stub/after-t927"
  echo '{}' | tee "$HOME/.claude/sessions/1927.json" >"$HOME/.claude/sessions/8927.json"
  said="$said $way:$(QUIT_NO_UNLIST=1 quit t927 1)"
done
[ "$said" = " vim:typed asks:killed shell:typed again:typed stays:stayed" ] ||
  { echo "FAIL  quit.sh after /exit ends one that asks or has quit, and leaves one with an editor open or that got no /exit:$said"; failed=1; }
finish
