#!/usr/bin/env bash
# Tests for start-worker.sh: OpenCode workers (brief-words.md), HQ's schedule line, and the options dispatch.md names.
# Run: bash plugins/tc/skills/hq/start-worker-opencode.test.sh
# start-worker.fixture.sh has what the suites share.
. "$(dirname "$0")/start-worker.fixture.sh" || exit 1

# An OpenCode worker, only where this computer's own notes say there is one.
fake opencode <<'EOF'
#!/bin/bash
case "$2" in
  session.create)
    printf '%s\n' "$4" >"$FAKE/oc.create"
    if [ -f "$FAKE/oc.refused" ]; then
      echo '{"_tag":"InvalidRequestError","message":"invalid model","kind":"Body"}'
      echo 'HTTP 400 Bad Request' >&2
      exit 1
    fi
    [ ! -f "$FAKE/oc.fails" ] || { printf 'lost response %0500d end-of-error\n' 0 >&2; exit 1; }
    echo '{"data": {"id": "ses_1"}}' ;;
  session.prompt)
    printf '%s\n' "$6" >>"$FAKE/oc.prompt"
    if [ -f "$FAKE/lost" ]; then
      echo work >"$HOME/.herdr/worktrees/app/me-lost/file"
      echo updated >"$HOME/docs/lost/plan.md"
      exit 1
    fi ;;
  session.remove) echo "$4" >>"$FAKE/oc.removed" ;;
esac
EOF
rm -f "$HOME/.local/state/hq/builders.md" "$tmp/oc.create"
start --in "$tmp/app" --opencode maker/model-x mini "$tmp/brief.md" medium "g"
[ "$code" = 1 ] && [ -z "$ran" ] && [ ! -e "$tmp/oc.create" ] || fail "without builders.md there is no OpenCode worker: $code $said"
: >"$HOME/.local/state/hq/builders.md"
start --report-only --in "$tmp/app" --opencode maker/model-x findings "$tmp/brief.md" medium g
text=$(jq -r .text "$tmp/oc.prompt")
[[ "$code" = 0 && "$text" = *"Report only"*'note.mjs" findings <kind>'* ]] || fail "an OpenCode report can still reach HQ: $said"
[[ "$text" = *"git worktree add --detach"*"never a clone"*"undo your edits"* ]] || fail "an OpenCode report gets the scratch worktree instructions"
case "${text//<commit>/}" in *"Build what"* | *"commit"* | *"push"*) fail "OpenCode gets no instruction to ship a report" ;; esac
rm -f "$tmp/oc.prompt" "$tmp/oc.create"
start --in "$tmp/app" --opencode model-x mini "$tmp/brief.md" medium "g"
[ "$code" = 1 ] && [ -z "$ran" ] || fail "a model is named with its provider: $code $said"
touch "$tmp/delayed"
start --opencode maker/model-x mini "$tmp/brief.md" medium "The menu opens"
[ "$code" = 0 ] && [ "$(printf '%s\n' "$said" | tail -1)" = t9 ] || fail "an OpenCode worker starts: $code $said"
[[ "$said" = *ses_1* ]] || fail "HQ is told the session id: $said"
jq -e '.model == {providerID: "maker", id: "model-x", variant: "medium"} and (.location.directory | endswith("me-mini"))' "$tmp/oc.create" >/dev/null || fail "its session: $(cat "$tmp/oc.create")"
text=$(jq -r .text "$tmp/oc.prompt")
[[ "$text" = '<hc from="hq">'*'Goal: do "it" for $5.'*"/usr/bin stays"*"</hc>" ]] || fail "its brief is HQ's words, as typed: $text"
[[ "$text" = *"commit and stop without a review or push"*"Once HQ says it's reviewed and its findings are fixed, this prompt is your authority"* ]] || fail "it stops for the review, and pushes after: $text"
told=$(sed -n 's/.*`node "\([^"]*\)" mini <kind> "<note>"`.*/\1/p' <<<"$text")
[ -f "$told" ] || fail "it's given the script that takes its notes, by a path that's there: $text"
case "$text" in *"Push each"* | *"final review"* | *"never type into HQ"*) fail "nothing tells OpenCode to push before the review, or not to report: $text" ;; esac
case "$text" in *'wait-for --job'* | *"Question and plan tools"*) fail "it gets OpenCode's words, not Claude's: $text" ;; esac
[[ "$ran" = *mini*-s*ses_1* && "$ran" = *'OPENCODE_CLI_CONFIG_CONTENT={"mini":{"tools":"show"}}'* ]] || fail "it opens in Mini with tool calls shown: $ran"
case "$(uname -s)" in
  MINGW* | MSYS*) grep -q "opencode" "$tmp/priority" 2>/dev/null || fail "on Windows OpenCode gives way to Tommy's window: $(cat "$tmp/priority" 2>/dev/null)" ;;
esac
: >"$tmp/oc.fails"
start --opencode maker/model-x nope "$tmp/brief.md" medium "g"
[ "$code" = 4 ] && [ -z "$ran" ] && [ -d "$worktrees/me-nope" ] && [ -f "$HOME/docs/nope/plan.md" ] || fail "a lost session creation reply leaves the checkout alone: $code $said"
[[ $said = *"lost response"* && $said != *end-of-error* ]] || fail "session creation shows only the start of the error: $said"
rm "$tmp/oc.fails"
touch "$tmp/oc.refused"
start --opencode maker/model-x invalid "$tmp/brief.md" medium g
[[ $code = 1 && -z $ran && $said = *"invalid model"* ]] && [ ! -e "$worktrees/me-invalid" ] && ! git -C "$tmp/app" show-ref -q --verify refs/heads/me/invalid && [ ! -e "$HOME/docs/invalid" ] || fail "a refused creation cleans up this launch: $code $said"
rm "$tmp/oc.refused"
# Once the launch is uncertain, leave the worker and everything it could have touched.
for how in gone unreadable reused lost; do
  rm -f "$tmp/oc.prompt" "$tmp/ended" "$tmp/oc.removed"
  : >"$tmp/$how"
  start --opencode maker/model-x "$how" "$tmp/brief.md" medium "g"
  [[ $code = 4 && $said = *t9*ses_1* ]] && [ -d "$worktrees/me-$how" ] && git -C "$tmp/app" show-ref -q --verify "refs/heads/me/$how" && [ -f "$HOME/docs/$how/plan.md" ] && [ ! -e "$tmp/ended" ] && [ ! -e "$tmp/oc.removed" ] || fail "$how keeps the worker and names it: $code $said"
  if [ "$how" = lost ]; then
    [ "$(wc -l <"$tmp/oc.prompt")" -eq 1 ] && [ -f "$worktrees/me-lost/file" ] && grep -qx updated "$HOME/docs/lost/plan.md" || fail "lost receipt keeps both edits and never repeats the brief"
  else
    [ ! -e "$tmp/oc.prompt" ] || fail "$how doesn't send a brief"
  fi
  rm "$tmp/$how"
done
# A branch that brings OpenCode plugins would run them as it starts.
git -C "$tmp/app" checkout -q -b brings-plugin origin/trunk && mkdir -p "$tmp/app/.opencode/plugins" && echo 1 >"$tmp/app/.opencode/plugins/x.js" &&
  git -C "$tmp/app" add .opencode && git -C "$tmp/app" commit -q -m plugin && git -C "$tmp/app" checkout -q -
start --from brings-plugin --opencode maker/model-x nope "$tmp/brief.md" medium "g"
[ "$code" = 1 ] && [[ "$said" = *.opencode/plugins/x.js*--hooks* ]] || fail "a branch with OpenCode plugins waits for --hooks and names them: $code $said"
# A busy processor alone holds no OpenCode worker, and short memory still does.
echo "95 60" >"$tmp/load"
start --opencode maker/model-x busy-pc "$tmp/brief.md" medium "g"
[ "$code" = 0 ] || fail "a busy processor alone starts an OpenCode worker: $code $said"
echo "95 10" >"$tmp/load"
start --opencode maker/model-x full-pc "$tmp/brief.md" medium "g"
[ "$code" = 3 ] || fail "short memory holds it: $code $said"
echo "20 60" >"$tmp/load"
# Its line in HQ's schedule is under way once it runs, and a start that fails leaves it as it was.
planned='{"lines":[{"name":"planned","says":"g","part":"today"},{"name":"other","says":"h","part":"today"}],"done":[]}'
echo "$planned" >"$HOME/.local/state/hq/schedule.json"
begun() { jq -r '[.lines[] | select(.started) | .name] | join(" ")' "$HOME/.local/state/hq/schedule.json" | tr -d '\r'; }
touch "$tmp/run.fails"
start --in "$tmp/app" planned "$tmp/brief.md" medium "g"
rm -f "$tmp/run.fails"
[ "$code" != 0 ] && [ -z "$(begun)" ] || fail "a failed start leaves the schedule alone: $code $(begun) $said"
start --in "$tmp/app" planned "$tmp/brief.md" medium "g"
[ "$code" = 0 ] && [ "$(begun)" = planned ] && [ "$said" = "${said%%$'\n'*}" ] || fail "a start marks its own line, and says no more than before: $code $(begun) $said"
rm -f "$HOME/.local/state/hq/schedule.json"
# An option for the other kind of worker is refused, not dropped.
start --in "$tmp/app" --plan planned "$tmp/brief.md" high g
[ "$code" != 0 ] && [ -z "$ran" ] || fail "--plan needs --opencode: $code $said"
for option in "--model sonnet" --workflow "--cache 1h" --chrome --continue --shorten; do
  start --in "$tmp/app" --opencode maker/model-x $option mixed "$tmp/brief.md" medium "g"
  [ "$code" != 0 ] && [ -z "$ran" ] || fail "OpenCode takes no $option: $code $said"
done

# dispatch.md gives HQ this script's own options, and leaves the trust prompt to Tommy.
for option in $(grep -oE -- '`--[a-z-]+' "$here/references/dispatch.md" | tr -d '`' | sort -u); do
  grep -qE -- "(^| )$option( [a-z|-]+)*\)( |$)" "$script" || grep -qE -- "^    $option \|.*\) |\| $option( \||\) )" "$script" || fail "dispatch.md names $option, which this script doesn't take"
done
grep 'hc keys' "$here/references/dispatch.md" | grep -qi trust && fail "dispatch.md answers a trust prompt with hc keys"

[ "$failed" = 0 ] && echo "start-worker-opencode: all cases pass"
exit "$failed"
