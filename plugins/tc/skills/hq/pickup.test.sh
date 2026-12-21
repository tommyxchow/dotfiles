#!/usr/bin/env bash
# Tests for pickup.sh's "Failed pushes to main" section: the pushes CI failed,
# from the Activity log, today and yesterday. Run: bash plugins/tc/skills/hq/pickup.test.sh
# pickup.sh runs from a temp copy, with fake hc, gh, and activity commands that
# answer from files, so the real activity log is never read.
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0

hq="$tmp/hq"
stub="$tmp/stub"
mkdir -p "$hq" "$stub/bin" "$tmp/home"
cp "$here/pickup.sh" "$here/hq-waits.sh" "$hq/"

cat >"$stub/bin/hc" <<'EOF'
#!/usr/bin/env bash
case "$1" in
  get) echo '{"labels":{"tc.agent":"hq"}}' ;;
  ls) echo '{"terminals":[]}' ;;
esac
EOF
cat >"$stub/bin/gh" <<'EOF'
#!/usr/bin/env bash
exit 0
EOF
cat >"$stub/bin/activity" <<'EOF'
#!/usr/bin/env bash
# activity --json prints today's entries, and activity --json <day> that day's.
if [ -n "$2" ]; then cat "$STUB/yesterday.jsonl"; else cat "$STUB/today.jsonl"; fi
EOF
chmod +x "$stub/bin/"*

sha1=abcdef1234567890abcdef1234567890abcdef12
sha2=0123456789abcdef0123456789abcdef01234567
sha3=fedcba9876543210fedcba9876543210fedcba98
cat >"$stub/today.jsonl" <<EOF
{"id":"push-abcdef123456","push":"failed","sha":"$sha1","repo":"dotfiles","branch":"main","title":"fix the nav flicker","at":"2026-12-20T20:00:00.000Z"}
{"id":"push-fedcba987654","push":"passed","sha":"$sha3","repo":"dotfiles","branch":"main","title":"add the panel","at":"2026-12-20T21:00:00.000Z"}
{"id":"note-1","kind":"decided","title":"use pickup for red runs","at":"2026-12-20T22:00:00.000Z"}
EOF
cat >"$stub/yesterday.jsonl" <<EOF
{"id":"push-012345678901","push":"failed","sha":"$sha2","repo":"herdr","branch":"main","title":"older fix","at":"2026-12-19T10:00:00.000Z"}
EOF

run() {
  (cd "$tmp" && HOME="$tmp/home" STUB="$stub" HC_TERMINAL_ID=t1 PATH="$stub/bin:$PATH" bash "$hq/pickup.sh" 2>&1)
}
# The lines between the section's heading and the next heading.
section() { printf '%s\n' "$out" | awk '/^== Failed pushes/ { on = 1; next } /^== / { on = 0 } on'; }

out=$(run)
section | grep -qxF "dotfiles abcdef1 failed at 2026-12-20T20:00:00.000Z, fix the nav flicker" ||
  { echo "FAIL  today's failed push to main is listed, got: $(section)"; failed=1; }
section | grep -qxF "herdr 0123456 failed at 2026-12-19T10:00:00.000Z, older fix" ||
  { echo "FAIL  yesterday's failed push to main is listed, got: $(section)"; failed=1; }
section | grep -q "add the panel" && { echo "FAIL  a passed push is not listed, got: $(section)"; failed=1; }
section | grep -q "use pickup for red runs" && { echo "FAIL  a note that isn't a push is not listed, got: $(section)"; failed=1; }

: >"$stub/today.jsonl"
: >"$stub/yesterday.jsonl"
out=$(run)
section | grep -qxF "none" || { echo "FAIL  no failed pushes prints none, got: $(section)"; failed=1; }

[ "$failed" = 0 ] && echo "All pickup tests pass."
exit "$failed"
