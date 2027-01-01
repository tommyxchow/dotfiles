#!/usr/bin/env bash
# Tests for window-guard.sh. Run: bash .claude/hooks/window-guard.test.sh
# A stand-in hc, first on PATH, says which terminal is an hq worker's.
. "$(dirname "$0")/../../.github/no-runaway.sh" watch "$@" || exit 1
guard="$(cd "$(dirname "$0")" && pwd)/window-guard.sh"
tmp="$(mktemp -d)" && tmp="$(cd "$tmp" && pwd)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0
cat >"$tmp/hc" <<'EOF'
#!/bin/bash
[ "$1" = ls ] || exit 1
case "$3" in
  tc.agent=hq) echo '{"terminals": [{"address": "t-hq"}]}' ;;
  tc.agent=hq-retired) echo '{"terminals": []}' ;;
  *) echo '{"terminals": [{"address": "t-worker", "parent": "t-hq"}, {"address": "t-hq"}, {"address": "t-mine"}]}' ;;
esac
EOF
chmod +x "$tmp/hc"
export PATH="$tmp:$PATH" HC_TERMINAL_ID=t-worker
unset HERDR_APP_HOME
[ "$(command -v hc)" = "$tmp/hc" ] || { echo "FAIL  the fake hc isn't the one found, so nothing ran"; exit 1; }

# run <command> [tool]: the guard's stderr, and its exit code last.
run() {
  jq -n --arg tool "${2:-Bash}" --arg command "$1" '{tool_name: $tool, cwd: "/", tool_input: {command: $command}}' |
    bash "$guard" 2>&1
  echo "exit=$?"
}
# stops <words it says> <command>
stops() {
  local out
  out=$(run "$2")
  case "$out" in *Blocked*"$1"*exit=2) ;; *) echo "FAIL  should stop and say \"$1\": $2 -- got: $out"; failed=1 ;; esac
}
# passes <command> [tool]
passes() {
  local out
  out=$(run "$1" "$2")
  [ "$out" = exit=0 ] || { echo "FAIL  should run: $1 -- got: $out"; failed=1; }
}

stops '`herdr-app do tab.close`' 'herdr-app do tab.close --id tb1; sleep 1; herdr-app ls'
stops '`herdr-app do tab.close`' '"/c/Program Files/Herdr/herdr-app.exe" do tab.close; herdr-app  do  sidebar.toggle'
stops '`herdr-app do sidebar.toggle`' 'herdr-app  do  sidebar.toggle'
stops '`herdr-app do sidebar.toggle`' 'cd herdr-app && herdr-app do "sidebar.toggle" >/dev/null 2>&1'
stops '`herdr-app do tc-docs.page=home`' 'herdr-app do tc-docs.page=home'
stops '`herdr-app do app.theme`' 'HERDR_APP_HOME=/tmp/try/home herdr-app do tc-docs.home; herdr-app do app.theme --name x'
stops 'HERDR_APP_HOME' 'herdr-app do tc-docs.wait=a.md; herdr-app do layout.show --id panel'

# A private window, named in any of these ways.
passes 'HERDR_APP_HOME=/tmp/try/home herdr-app do tab.close --id tb1'
passes 'export HERDR_APP_HOME="$S/try/home"; herdr-app do sidebar.toggle'
passes 'H=/tmp; export HERDR_APP_HOME=$H/home
for p in a b; do herdr-app do tc-docs.page=$p; done'
out=$(HERDR_APP_HOME=/tmp/try/home run 'herdr-app do sidebar.toggle')
[ "$out" = exit=0 ] || { echo "FAIL  the session's own HERDR_APP_HOME counts: $out"; failed=1; }
passes '$env:HERDR_APP_HOME = "C:\try\home"; herdr-app do sidebar.toggle' PowerShell
passes '. $S/env.sh; herdr-app do sidebar.toggle'
# What a worker may do in the real one.
passes 'herdr-app do "tc-docs.wait=C:/Users/me/docs/a b/plan.md from $HC_TERMINAL_ID"'
passes 'herdr-app do "tc-docs.read=/docs/a.md" && herdr-app do "tc-docs.open=/docs/a.md"'
passes 'herdr-app do "tc-docs.mark-read=/a.md|/b.md"; herdr-app do tc-docs.mark-done=/a.md'
passes "herdr-app do 'tc-docs.reply=mb1-x2@t12 Cut it; the table says so.
It'\\''s one line now.'"
passes 'herdr-app do --help; herdr-app do layout.resize --help; herdr-app status'
passes 'd() { herdr-app do "$@"; }'
passes 'git commit -m "herdr-app do sidebar.toggle works"'
# HQ, the user's own sessions, and a terminal outside Herdr are never stopped.
for who in t-hq t-mine t-unknown ""; do
  out=$(HC_TERMINAL_ID=$who run 'herdr-app do tab.close --id tb1')
  [ "$out" = exit=0 ] || { echo "FAIL  ${who:-no terminal} is stopped: $out"; failed=1; }
done

[ "$failed" = 0 ] && echo "window-guard: all cases pass"
exit "$failed"
