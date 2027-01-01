# What the save-close*.test.sh suites share: a fake hc and the helpers that run the hook. It's split so the parts can run side by side.
#   save-close.test.sh         what it saves, and for whom
#   save-close-writes.test.sh  how it writes: interrupted, slow, locked or at the same time
here="$(cd "$(dirname "$0")" && pwd)"
# In the shell's own form, since the colon of a C:/ path would split PATH.
tmp="$(mktemp -d)" && tmp="$(cd "$tmp" && pwd)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0

stub="$tmp/stub"
mkdir -p "$stub/bin" "$tmp/home/.local/state/hq"
cat >"$stub/bin/hc" <<'EOF'
#!/bin/bash
[ "$1" = get ] && cat "$STUB/me.json"
EOF
chmod +x "$stub/bin/hc"
export STUB="$stub" PATH="$stub/bin:$PATH" HOME="$tmp/home" HC_TERMINAL_ID=t2
[ "$(command -v hc)" = "$stub/bin/hc" ] || { echo "FAIL  the fake hc isn't the one found, so nothing ran" >&2; exit 1; }
closes="$HOME/.local/state/hq/closes"

# started <name>: a worker hq started, which carries an hc name.
started() { jq -n --arg n "$1" '{address: "t2", name: $n, labels: {}}' >"$stub/me.json"; }
# picked_up <label>: a session hq picked up, with only a tc.agent label.
picked_up() { jq -n --arg l "$1" '{address: "t2", name: null, labels: {"tc.agent": $l}}' >"$stub/me.json"; }

# stop <message>: runs the hook on that Stop payload and leaves its stdout in $out.
stop() {
  out=$(jq -n --arg m "$1" '{hook_event_name: "Stop", last_assistant_message: $m}' | bash "$here/save-close.sh" 2>"$tmp/err")
  code=$?
}

pass() { echo "ok   - $1"; }
fail() {
  echo "FAIL - $1"
  failed=1
}
# expect <case> <file> <expected file text, or "none">: the hook exited 0 and
# printed nothing, since any output from a Stop hook reaches the worker.
expect() {
  local what="$1" file="$closes/$2.md" text="$3"
  if [ "$code" != 0 ]; then
    fail "$what: exit $code ($(cat "$tmp/err"))"
  elif [ -n "$out" ]; then
    fail "$what: wanted no output, got '$out'"
  elif [ "$text" = none ]; then
    [ -e "$file" ] && fail "$what: wanted no close saved, found $(cat "$file")" || pass "$what"
  elif [ ! -f "$file" ]; then
    fail "$what: missing $2.md ($(cat "$tmp/err"))"
    for pending in "$closes/$2"-pending-*.md; do
      [ -f "$pending" ] && echo "pending ${pending##*/}: '$(cat "$pending")'"
    done
  elif [ "$(cat "$file" 2>/dev/null)" != "$text" ]; then
    fail "$what: saved close is '$(cat "$file" 2>/dev/null)', wanted '$text'"
  else
    pass "$what"
  fi
}
reset() { rm -rf "$closes"; }

close_plain=$'Built the settings page.\n\nChecks: local check ran, pass ran.'
no_checks=$'Here is the research summary.\n\nThree sources agree on the limit.'
