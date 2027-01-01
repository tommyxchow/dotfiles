#!/usr/bin/env bash
# Tests for machine-tools.sh. Run: bash machine-tools.test.sh
# Each case runs check_tools with PATH set to a folder holding stub tools, so
# what counts as present is exactly the stubs, and checks the lines it prints.
. "$(dirname "$0")/.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
. "$here/machine-tools.sh"
left_out() { return 1; } # As at home. install-outside-tools.test.sh has the work computer.
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0

# Every tool on the list except ffmpeg (optional) and jq (needed).
mkdir -p "$tmp/bin"
for tool in node gh bun curl typescript-language-server chrome-devtools uv zsh; do
  printf '#!/bin/sh\n' > "$tmp/bin/$tool"
  chmod +x "$tmp/bin/$tool"
done

# `expect` and `refute` read it all, since a `grep -q` that stops early has GitHub print "Broken pipe".
run() { (PATH="$tmp/bin" check_tools "$1"); }

# expect <platform> <exact line> <what the case shows>
expect() {
  if [ -z "$(run "$1" | grep -xF -- "$2")" ]; then
    echo "FAIL  $3: no line \`$2\` on $1; got:"
    run "$1" | sed 's/^/        /'
    failed=1
  fi
}

# refute <platform> <text> <what the case shows>
refute() {
  if [ -n "$(run "$1" | grep -F -- "$2")" ]; then
    echo "FAIL  $3: \`$2\` printed on $1"
    failed=1
  fi
}

expect windows "  WARN  jq is missing (needed): the guard hooks block every command they check, merge-guard asks on every merge, and the statusline and hq scripts break; run winget install --id jqlang.jq -e" \
  "a missing needed tool gives its winget line on Windows"
expect macos "  WARN  jq is missing (needed): the guard hooks block every command they check, merge-guard asks on every merge, and the statusline and hq scripts break; run brew install jq" \
  "a missing needed tool gives its Homebrew line on macOS"
expect windows "  NOTE  ffmpeg is missing (optional): uat walkthrough videos come out bigger and skip the black and frozen frame checks, and sessions get no pictures from a video; run winget install --id Gyan.FFmpeg -e" \
  "a missing optional tool is a NOTE on Windows"
expect macos "  NOTE  ffmpeg is missing (optional): uat walkthrough videos come out bigger and skip the black and frozen frame checks, and sessions get no pictures from a video; run brew install ffmpeg" \
  "a missing optional tool is a NOTE on macOS"
expect windows "  NOTE  yt-dlp is missing (optional): sessions cannot watch most videos from a link, and an old version is the usual reason YouTube fails; run winget install --id yt-dlp.yt-dlp -e --skip-dependencies" \
  "yt-dlp is installed without the second ffmpeg winget would bring"
expect other "  NOTE  ffmpeg is missing (optional): uat walkthrough videos come out bigger and skip the black and frozen frame checks, and sessions get no pictures from a video; run install ffmpeg" \
  "another platform gets a plain install line"

expect windows "  OK    node, gh, bun, curl, typescript-language-server, chrome-devtools, uv on PATH" \
  "present tools share one OK line on Windows, without zsh, which Windows doesn't check"
expect macos "  OK    node, gh, bun, curl, typescript-language-server, chrome-devtools, uv, zsh on PATH" \
  "present tools share one OK line on macOS"
refute windows "node is missing" "a present tool prints no WARN on Windows"
refute macos "node is missing" "a present tool prints no WARN on macOS"

rm "$tmp/bin/typescript-language-server"
expect other "  WARN  typescript-language-server is missing (needed): the typescript-lsp plugin fails without a message; run bun add -g typescript-language-server" \
  "another platform gets the shared line when Windows and macOS match"
printf '#!/bin/sh\n' > "$tmp/bin/typescript-language-server"
chmod +x "$tmp/bin/typescript-language-server"

rm "$tmp/bin/zsh"
refute windows "zsh" "a tool with no Windows line is never checked on Windows"
expect macos "  NOTE  zsh is missing (optional): shell-parse-guard cannot check a command before it runs; run brew install zsh" \
  "the same tool is checked on macOS"

for tool in jq ffmpeg yt-dlp deno zsh; do
  printf '#!/bin/sh\n' > "$tmp/bin/$tool"
  chmod +x "$tmp/bin/$tool"
done
refute windows "missing" "nothing missing means no WARN or NOTE on Windows"
refute macos "missing" "nothing missing means no WARN or NOTE on macOS"

# Every line on the list has five fields, a known need, and a reason.
while IFS='|' read -r name need win mac loss extra; do
  [ -n "$name" ] || continue
  if [ -z "$loss" ] || [ -n "$extra" ] || { [ "$need" != needed ] && [ "$need" != optional ]; }; then
    echo "FAIL  the line for $name is malformed"
    failed=1
  fi
done <<EOF
$MACHINE_TOOLS
EOF

# docs/stack.md names every tool, plugin, and outside skill this repo sets up, and none it dropped.
# same <the row's name on the page> <what the repo sets up, one a line>
same() {
  local page repo
  page=$(grep -F "| **$1** |" "$here/docs/stack.md" | cut -d'|' -f3 | grep -oE '`[^`]+`' | tr -d '`' | sort)
  repo=$(sort <<<"$2")
  if [ -z "$repo" ] || [ "$page" != "$repo" ]; then
    echo "FAIL  the $1 row in docs/stack.md differs from the repo (< only on the page, > only in the repo):"
    diff <(echo "$page") <(echo "$repo") | grep '^[<>]' | sed 's/^/        /'
    failed=1
  fi
}
same "Command-line tools" "$(cut -d'|' -f1 <<<"$MACHINE_TOOLS" | grep .)"
same "Claude Code plugins" "$(jq -r '.enabledPlugins | to_entries[] | select(.value) | .key | sub("@.*"; "")' "$here/.claude/settings.json" | tr -d '\r')"
same "Other people's skills" "$(sed -n -e 's/^gh skill install [^ ]* \([^ ]*\) .*/\1/p' -e 's/^hex_skills="\(.*\)"$/\1/p' "$here/docs/resync.md" | tr ' ' '\n' | sed 's|.*/||')"

[ "$failed" = 0 ] && echo "machine-tools: all cases pass"
exit "$failed"
