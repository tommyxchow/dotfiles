# The outside command-line tools this repo's hooks, scripts, and skills call,
# and the line that installs each one. install.sh sources this file and calls
# check_tools; nothing here installs anything, so a missing tool prints the
# line to run. The list is single-quoted, so no apostrophes in it.
#
# One tool per line: name|needed or optional|Windows line|macOS line|what
# breaks without it. An empty Windows or macOS line means the tool isn't
# checked on that platform. Elsewhere the line is the shared one when both
# match, or a plain "install <tool>". Package ids were checked with
# `winget show --id` and formulae.brew.sh on 2026-12-07, and Bun's with bun.com on 2026-12-23.
MACHINE_TOOLS='
jq|needed|winget install --id jqlang.jq -e|brew install jq|the guard hooks let commands through, merge-guard asks on every merge, and the statusline and hq scripts break
node|needed|winget install --id OpenJS.NodeJS.LTS -e|brew install node|pushes to the dotfiles repo stop, and the uat, retro, and hq scripts and the Herdr layout cannot run
gh|needed|winget install --id GitHub.cli -e|brew install gh|PR and CI steps and merge-guard cannot reach GitHub
pnpm|needed|winget install --id pnpm.pnpm -e|brew install pnpm|JS installs cannot run, including the one for typescript-language-server
curl|needed|winget install --id cURL.cURL -e|brew install curl|wait-for cannot tell when a server is up
typescript-language-server|needed|pnpm add -g typescript-language-server typescript|pnpm add -g typescript-language-server typescript|the typescript-lsp plugin fails without a message
chrome-devtools|optional|pnpm add -g chrome-devtools-mcp|pnpm add -g chrome-devtools-mcp|sessions cannot test a page in a clean browser or debug one in your own Chrome
bun|optional|winget install --id Oven-sh.Bun -e|brew install oven-sh/bun/bun|formatting this repo takes a second longer, since pnpm fetches the version in .bun-version
ffmpeg|optional|winget install --id Gyan.FFmpeg -e|brew install ffmpeg|uat walkthrough videos come out bigger and skip the black and frozen frame checks
uv|optional|winget install --id astral-sh.uv -e|brew install uv|resync cannot scan updates to outside skills
zsh|optional||brew install zsh|shell-parse-guard cannot check a command before it runs
'

# check_tools <windows|macos|other>: a WARN per missing needed tool, a NOTE
# per missing optional one, then one OK line naming the tools on PATH. An
# optional miss is a NOTE so that "a WARN is a failing check" stays true for
# the installer gate, retro, and upstream sync.
check_tools() {
  local platform=$1 name need win mac loss line label present=""
  while IFS='|' read -r name need win mac loss; do
    [ -n "$name" ] || continue
    case "$platform" in
      windows) line=$win ;;
      macos) line=$mac ;;
      *) if [ "$win" = "$mac" ]; then line=$win; else line="install $name"; fi ;;
    esac
    [ -n "$line" ] || continue
    if command -v "$name" >/dev/null 2>&1; then
      present="${present:+$present, }$name"
    else
      label=WARN
      [ "$need" = optional ] && label=NOTE
      printf "  %s  %s is missing (%s): %s; run %s\n" "$label" "$name" "$need" "$loss" "$line"
    fi
  done <<EOF
$MACHINE_TOOLS
EOF
  if [ -n "$present" ]; then
    printf "  OK    %s on PATH\n" "$present"
  fi
}
