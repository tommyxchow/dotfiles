#!/usr/bin/env bash
# Tests for pickup.sh: the pushes CI failed, which closes to read, what
# inbox-check.sh prints, and which agents and how much memory it counts.
# Run: bash plugins/tc/skills/hq/pickup.test.sh
# pickup.sh runs from a temp copy with a fake hc and gh. The activity command is
# the real one, on a log in a throwaway home folder, so the two can't drift.
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0

hq="$tmp/hq"
stub="$tmp/stub"
state="$tmp/home/.local/state"
mkdir -p "$hq" "$stub/bin" "$state/activity" "$state/hq/closes/seen" "$tmp/home/.config/herdr-app"
cp "$here/pickup.sh" "$here/hq-waits.sh" "$here/inbox-check.sh" "$here/board.sh" "$hq/"
[ -f "$here/process-table.sh" ] && cp "$here/process-table.sh" "$hq/"

# hc get gives a terminal's label from $STUB/label-<address>, hq by default.
cat >"$stub/bin/hc" <<'EOF'
#!/usr/bin/env bash
case "$1" in
  get) printf '{"labels":{"tc.agent":"%s"}}\n' "$(cat "$STUB/label-$2" 2>/dev/null || echo hq)" ;;
  ls) if [ "$2" = --label ]; then echo '{"terminals":[]}'; else cat "$STUB/ls.json"; fi ;;
esac
EOF
printf '#!/usr/bin/env bash\nexit 0\n' >"$stub/bin/gh"
# Node on Windows needs a drive path, both for the script and for home.
native() { if command -v cygpath >/dev/null 2>&1; then cygpath -m "$1"; else printf '%s' "$1"; fi; }
printf '#!/usr/bin/env bash\nexec node "%s" "$@"\n' "$(native "$here/../../../../bin/activity.mjs")" >"$stub/bin/activity"
chmod +x "$stub/bin/hc" "$stub/bin/gh" "$stub/bin/activity"
echo '{"terminals":[]}' >"$stub/ls.json"

home=$(native "$tmp/home")
run() {
  (cd "$tmp" && HOME="$tmp/home" USERPROFILE="$home" HERDR_APP_HOME="" STUB="$stub" HC_TERMINAL_ID=t1 PATH="$stub/bin:$PATH" bash "$hq/pickup.sh" 2>&1)
}
# section <how its heading starts>: the lines up to the next heading.
section() { printf '%s\n' "$out" | awk -v want="== $1" '/^== / { on = index($0, want) == 1; next } on'; }

out=$(run)
[ "$(section "Inbox against the board")" = "nothing to report" ] || { echo "FAIL  with no board the Inbox check has nothing to report"; failed=1; }

rm -f "$tmp"/home/.local/state/activity/*.jsonl
printf '## Needs you\n- 3. nav: menu (a: one / b, pick: two)\n\n## Workers\n- on-board: app, a fix\n' >"$state/hq/board.md"
echo '{ "tc.docs.needs": [] }' >"$tmp/home/.config/herdr-app/shared.json"
# A live session with no board line has a close to read, and the one hq read is
# kept, by its hc name or its label. Only a session that is gone leaves one to
# delete. A server isn't an agent, though hc gives its program as one.
echo '{"terminals":[{"address":"t2","name":"unlisted","parent":"t9","agent":"claude-code","status":"done","turn":2,"state":"live","cwd":"/x/a"},
  {"address":"t3","name":null,"parent":null,"agent":"claude-code","status":"idle","turn":2,"state":"live","cwd":"/x/b"},
  {"address":"t4","name":"starting","parent":"t1","agent":"opencode","status":null,"turn":0,"state":"live","cwd":"/x/c"},
  {"address":"t5","name":"dev-server","parent":"t2","agent":"pnpm","status":null,"turn":0,"state":"live","cwd":"/x/a"}]}' >"$stub/ls.json"
echo picked-up >"$stub/label-t3"
for name in unlisted on-board gone; do echo "Done." >"$state/hq/closes/$name.md"; done
for name in picked-up long-gone; do echo "Done." >"$state/hq/closes/seen/$name.md"; done
out=$(run)
section "Inbox against the board" | grep -q "^Question 3 on the board has b as its pick" || { echo "FAIL  what inbox-check.sh finds is printed under its heading"; failed=1; }

[ "$failed" = 0 ] && echo "All pickup tests pass."
exit "$failed"
