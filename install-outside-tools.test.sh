#!/usr/bin/env bash
# Tests for install-outside-tools.sh. Run: bash install-outside-tools.test.sh
# Plays a home computer and a work one, each a small clone with a made-up list, and looks at what the installer's steps say there.
. "$(dirname "$0")/.github/no-runaway.sh" watch "$@" || exit 1
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
unset CLAUDE_CODE_REMOTE
failed=0
fail() { echo "FAIL  $1"; printf '%s\n' "$2" | sed 's/^/        /'; failed=1; }

HOME="$tmp/home"
DOTFILES="$tmp/repo"
mkdir -p "$HOME" "$DOTFILES" "$tmp/bin"
export GIT_CONFIG_GLOBAL="$tmp/gitconfig" GIT_CONFIG_SYSTEM="$tmp/none"
: > "$GIT_CONFIG_GLOBAL" && : > "$GIT_CONFIG_SYSTEM"
git init -q "$DOTFILES"
. "$here/install-outside-tools.sh"
. "$here/machine-tools.sh"
. "$here/install-claude-config.sh"

public=https://github.com/tommyxchow/dotfiles.git
at() { git -C "$DOTFILES" remote remove origin 2>/dev/null; [ -z "$1" ] || git -C "$DOTFILES" remote add origin "$1"; }

# Which computer it is.
for url in "$public" https://github.com/tommyxchow/dotfiles git@github.com:tommyxchow/dotfiles.git ssh://git@ssh.github.com:443/tommyxchow/dotfiles.git https://GitHub.com/TommyXChow/dotfiles/; do
  at "$url"
  ! is_work_copy || fail "a clone of the public repo is home" "$url"
done
for url in "" https://github.com/someone-corp/dotfiles.git https://git.example.com/tommyxchow/dotfiles.git git@work:tommyxchow/dotfiles.git \
  https://github.com.example.com/tommyxchow/dotfiles.git https://example.com/github.com/tommyxchow/dotfiles.git https://github.com/tommyxchow/dotfiles-work.git; do
  at "$url"
  is_work_copy || fail "anything else is a work copy" "${url:-no origin}"
done
at "$public"
git -C "$DOTFILES" remote set-url --add origin https://git.example.com/tommyxchow/dotfiles.git
is_work_copy || fail "a second address elsewhere makes it a work copy" ""
at "$public"
git -C "$DOTFILES" remote set-url --push origin https://git.example.com/tommyxchow/dotfiles.git
is_work_copy || fail "a push address elsewhere makes it a work copy" ""
at "$public"
git -C "$DOTFILES" remote add corp https://git.example.com/someone/dotfiles.git
is_work_copy || fail "a second remote elsewhere makes it a work copy" ""
CLAUDE_CODE_REMOTE=true
is_work_copy || fail "in a cloud session too" ""
unset CLAUDE_CODE_REMOTE
git -C "$DOTFILES" remote remove corp
git config --global url.https://git.example.com/.pushInsteadOf https://github.com/
is_work_copy || fail "a rule that sends pushes elsewhere makes it a work copy" ""
: > "$GIT_CONFIG_GLOBAL"
! is_work_copy || fail "and it's home again without them" ""
git config --global url.https://mirror.example.com/.insteadOf https://github.com/
is_work_copy || fail "a company's mirror of GitHub makes it a work copy" ""
CLAUDE_CODE_REMOTE=true
! is_work_copy || fail "in a cloud session, whose own proxy stands in for GitHub, the address as written counts" ""
unset CLAUDE_CODE_REMOTE
: > "$GIT_CONFIG_GLOBAL"
mkdir -p "$HOME/.config/leak-check" && : > "$HOME/.config/leak-check/denylist.txt"
is_work_copy || fail "the list of work names makes it a work copy, whatever the origin" ""
rm "$HOME/.config/leak-check/denylist.txt"
: > "$DOTFILES/work-tools.txt"
is_work_copy || fail "picks for work in the repo make it a work copy" ""
rm "$DOTFILES/work-tools.txt"

# What the installer suggests on each. None of the tools is on PATH.
MACHINE_TOOLS='
grabber|optional|winget install --id Made.Grabber -e|brew install grabber|clips stay where they are
steady|needed|winget install --id Made.Steady -e|brew install steady|nothing runs
stranger|optional|winget install --id Made.Stranger -e|brew install stranger|nobody wrote a row for it
'
printf '%s\n' '# made up' 'grabber|personal|what you grab|winget:made.grabber' 'steady|open|nothing|brew:steady' 'parallel|personal|what you search for|mcp:parallel' > "$DOTFILES/outside-tools.txt"
tools() { (PATH="$tmp/bin:$(dirname "$(command -v git)"):/usr/bin:/bin"; check_tools windows); }
at "$public"
out="$(tools)"
for name in grabber steady stranger; do
  case "$out" in *"$name is missing"*"run winget install"*) ;; *) fail "at home every missing tool is suggested, $name too" "$out" ;; esac
done
at https://github.com/someone-corp/dotfiles.git
out="$(tools)"
case "$out" in *"steady is missing"*) ;; *) fail "at work a tool that isn't personal is still suggested" "$out" ;; esac
case "$out" in *Made.Grabber* | *Made.Stranger*) fail "at work no personal tool is suggested, nor one that isn't on the list" "$out" ;; esac

# His own picks at work decide, for the row he saw.
picks() { printf '%s\n' "$@" > "$DOTFILES/work-tools.txt"; }
picks 'fine|grabber|personal|what you grab|winget:made.grabber' 'out|steady|open|nothing|brew:steady'
out="$(tools)"
case "$out" in *"grabber is missing"*) ;; *) fail "one he said is fine at work is suggested" "$out" ;; esac
case "$out" in *"steady is missing"*) fail "one he said no to isn't" "$out" ;; esac
picks 'fine|grabber|personal|less than it sends now|winget:made.grabber'
out="$(tools)"
case "$out" in *"grabber is missing"*) fail "a yes to an older row doesn't count" "$out" ;; esac
rm "$DOTFILES/work-tools.txt"

# Parallel in a cloud session.
cloud() { rm -f "$HOME/.claude.json"; CLAUDE_CODE_REMOTE=true set_claude_cloud_config; cat "$HOME/.claude.json" 2>/dev/null; }
out="$(cloud)"
[ -z "$out" ] || fail "a work copy's cloud session doesn't get Parallel" "$out"
at "$public"
out="$(cloud)"
case "$out" in *mcp.parallel.ai*) ;; *) fail "his own does" "$out" ;; esac

# What's already on a work computer. It says so, and takes nothing away.
cp "$here/outside-tools.txt" "$DOTFILES/"
mkdir -p "$DOTFILES/bin" && cp "$here"/bin/work-tools*.mjs "$DOTFILES/bin/"
printf '{"mcpServers":{"parallel":{"type":"http","url":"https://mcp.parallel.ai/mcp","headers":{"x-api-key":"FAKE-not-a-real-key"}}}}\n' > "$HOME/.claude.json"
cp "$HOME/.claude.json" "$tmp/before.json"
found() { USERPROFILE="$(cygpath -w "$HOME" 2>/dev/null || printf '%s' "$HOME")" check_work_tools 2>&1; }
out="$(found)"
[ -z "$out" ] || fail "at home nothing is said about it" "$out"
at https://github.com/someone-corp/dotfiles.git
out="$(found)"
case "$out" in *"NOTE  parallel is here (~/.claude.json)"*) ;; *) fail "at work a personal tool that's already there is named" "$out" ;; esac
case "$out" in *FAKE*) fail "a server's key is never printed" "$out" ;; esac
picks "out|$(grep '^parallel|' "$here/outside-tools.txt")"
out="$(found)"
case "$out" in *"WARN  parallel is here"*) ;; *) fail "one he said no to is a WARN while it's still there" "$out" ;; esac
cmp -s "$HOME/.claude.json" "$tmp/before.json" || fail "the look changes nothing" "$(cat "$HOME/.claude.json")"
picks 'no idea what this is'
out="$(found)"
case "$out" in *"WARN  the look for personal-only tools"*) ;; *) fail "picks it can't read are a WARN" "$out" ;; esac

[ "$failed" = 0 ] && echo "PASS  install-outside-tools"
exit "$failed"
