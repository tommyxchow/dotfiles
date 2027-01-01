#!/usr/bin/env bash
# Tests for package-guard.sh. Run: bash .claude/hooks/package-guard.test.sh
# Each case feeds the guard the JSON Claude Code sends a PreToolUse hook and
# checks its exit code: 2 blocks the command, 0 lets it run.
. "$(dirname "$0")/../../.github/no-runaway.sh" watch "$@" || exit 1
guard="$(cd "$(dirname "$0")" && pwd)/package-guard.sh"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
failed=0

mkdir -p "$tmp/pnpm-app/src" "$tmp/npm-app" "$tmp/yarn-app" "$tmp/pnpm-app/vendored-npm" "$tmp/bare" \
  "$tmp/bun-app/src" "$tmp/old-bun-app" "$tmp/moving" "$tmp/npm-and-bun"
touch "$tmp/pnpm-app/pnpm-lock.yaml" "$tmp/npm-app/package-lock.json" "$tmp/yarn-app/yarn.lock" \
  "$tmp/pnpm-app/vendored-npm/package-lock.json" "$tmp/bun-app/bun.lock" "$tmp/old-bun-app/bun.lockb" \
  "$tmp/moving/pnpm-lock.yaml" "$tmp/moving/bun.lock" "$tmp/npm-and-bun/package-lock.json" "$tmp/npm-and-bun/bun.lock"

# expect <exit code> <folder> <command> <what the case shows>
expect() {
  local want="$1" dir="$2" command="$3" name="$4" got
  jq -n --arg cwd "$dir" --arg command "$command" \
    '{tool_name: "Bash", cwd: $cwd, tool_input: {command: $command}}' |
    bash "$guard" 2>/dev/null
  got=$?
  if [ "$got" != "$want" ]; then
    echo "FAIL  $name: \`$command\` exited $got, expected $want"
    failed=1
  fi
}

expect 2 "$tmp/pnpm-app"     'npm install left-pad'           "npm is blocked in a pnpm project"
expect 2 "$tmp/pnpm-app/src" 'npx prettier --check .'         "npx is blocked from a subfolder of a pnpm project"
expect 2 "$tmp/pnpm-app"     'yarn add left-pad'              "yarn is blocked in a pnpm project"
expect 2 "$tmp/pnpm-app"     'git pull && npm ci'             "npm after another command is blocked"
expect 2 "$tmp/pnpm-app"     'CI=1 npm test'                  "npm behind an env assignment is blocked"
expect 0 "$tmp/pnpm-app"     'npm view left-pad version'      "npm view is allowed in a pnpm project"
expect 0 "$tmp/pnpm-app"     'pnpm install && pnpm dlx tsx x' "pnpm itself runs"
expect 0 "$tmp/pnpm-app"     'git commit -m "swap npm install for pnpm"' "npm inside a quoted message is not a command"
expect 0 "$tmp/pnpm-app"     'grep -r npm docs'               "npm as an argument is not a command"
expect 0 "$tmp/npm-app"      'npm install'                    "npm runs in an npm project"
expect 0 "$tmp/pnpm-app/vendored-npm" 'npm install'           "the nearest lockfile decides"
expect 0 "$tmp/bare"         'npx create-next-app'            "a folder with no lockfile is left alone"

for command in 'npm install' 'npx tsc' 'yarn add left-pad' 'pnpm install' 'pnpm dlx tsx x' 'pnpx tsx x' 'pnx tsx x'; do
  expect 2 "$tmp/bun-app"    "$command"                       "another manager is blocked in a Bun project"
done
expect 2 "$tmp/bun-app/src"  'git pull && pnpm test'          "and from a subfolder of one"
expect 2 "$tmp/old-bun-app"  'pnpm install'                   "Bun's older lockfile counts too"
expect 0 "$tmp/bun-app"      'bun install && bunx --no-install tsc && npm view left-pad' "Bun itself and npm view run"
expect 0 "$tmp/bun-app"      'cat pnpm-lock.yaml; git commit -m "drop pnpm"' "pnpm as an argument is not a command"
expect 0 "$tmp/pnpm-app"     'pnpx tsx x && pnx tsx x && pnpm view left-pad' "all of pnpm's commands run in a pnpm project"
expect 0 "$tmp/pnpm-app"     'bun install'                    "Bun runs in a pnpm project, which is how one moves to it"
expect 0 "$tmp/moving"       'pnpm install'                   "a project with both lockfiles keeps pnpm"
expect 2 "$tmp/moving"       'npm install'                    "but npm is no part of it"
expect 0 "$tmp/npm-and-bun"  'npm ci'                         "and one with npm's lockfile and Bun's keeps npm"
expect 0 "$tmp/yarn-app"     'yarn install'                   "yarn runs in a yarn project"
expect 0 "$tmp/npm-app"      'pnpm --version'                 "an npm project is left alone"

expect 2 "$tmp/pnpm-app"     'if true; then npm install; fi'  "npm after a shell keyword is blocked"
expect 2 "$tmp/bare"         "cd $tmp/pnpm-app && npm install" "a leading cd into a pnpm project is blocked"
expect 0 "$tmp/pnpm-app"     "cd $tmp/npm-app && npm ci"      "a leading cd into an npm project runs"
expect 0 "$tmp/pnpm-app"     "git status; cd $tmp/npm-app && npm ci" "a cd that isn't typed first counts too"
expect 2 "$tmp/npm-app"      "git status; cd $tmp/pnpm-app && npm ci" "and so does one into a pnpm project"
expect 0 "$tmp/pnpm-app"     "app=$tmp/npm-app; cd \"\$app\" && npm ci" "a cd to a folder in a variable is followed"
expect 0 "$tmp/pnpm-app"     'cd "$(pick-one)" && npm ci'     "a folder the guard can't know is left alone"
expect 2 "$tmp/pnpm-app"     "(cd $tmp/npm-app && npm ci); npm ci" "a cd in a subshell ends with it"
expect 2 "$tmp/pnpm-app"     "npm view x; npx tsc"            "a command after an allowed one is still blocked"
expect 2 "$tmp/pnpm-app/vendored-npm" 'cd .. && npm ci'       "a relative cd is read from the session's folder"
expect 0 "$tmp/pnpm-app"     'cd .. && npm ci'                "a cd out of the project leaves its lockfile behind"
expect 0 "$tmp/pnpm-app"     'if command -v npm; then echo yes; fi' "asking whether npm is installed isn't running it"
expect 2 "$tmp/pnpm-app"     'command npm ci'                 "npm run through command is blocked"
expect 0 "$tmp/pnpm-app"     'npm-check-updates -u'           "a tool whose name starts with npm runs"
expect 0 "$tmp/pnpm-app"     'npm_config_registry=https://r.example pnpm install' "an npm_ variable in front of pnpm runs"
expect 0 "$tmp/pnpm-app"     'rm -f package-lock.json \
  yarn.lock'                                                  "an argument on a continued line is not a command"
expect 0 "$tmp/pnpm-app"     'cat > NOTES.md <<EOF
npm install -g pnpm
a 27" monitor
EOF'                                                          "a heredoc body is not a command"

printf 'not json, but it says npm install' | bash "$guard" 2>/dev/null
if [ $? != 1 ]; then echo "FAIL  input it can't read exits 1, which guards.sh blocks on"; failed=1; fi
jq -n '{tool_input: {command: "npm install"}}' | bash "$guard" 2>/dev/null
if [ $? != 0 ]; then echo "FAIL  input with no folder is let through"; failed=1; fi

# says <folder> <what the message has to hold>
says() {
  local got
  got=$(jq -n --arg cwd "$1" '{cwd: $cwd, tool_input: {command: "npm install"}}' | bash "$guard" 2>&1 >/dev/null)
  case "$got" in
    *"$2"*) ;;
    *) echo "FAIL  a blocked command names what to use, \`$2\`, got: $got"; failed=1 ;;
  esac
}
says "$tmp/pnpm-app" 'pnpm add'
says "$tmp/bun-app" 'bun add'

[ "$failed" = 0 ] && echo "package-guard: all cases pass"
exit "$failed"
