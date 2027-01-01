#!/usr/bin/env bash
# Tests for pipe-guard.sh. Run: bash .claude/hooks/pipe-guard.test.sh
# The first five commands are from real sessions of 2026-12-20 to 12-22, cut short.
. "$(dirname "$0")/../../.github/no-runaway.sh" watch "$@" || exit 1
guard="$(cd "$(dirname "$0")" && pwd)/guards.sh"
unset HC_TERMINAL_ID
failed=0

# run <command> [tool]: the guard's stderr, and its exit code last.
run() {
  jq -ncj --arg tool "${2:-Bash}" --arg command "$1" '{tool_name: $tool, cwd: "/", tool_input: {command: $command}}' |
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

stops '`node --test docs.test.mjs`' 'node --test docs.test.mjs 2>&1 | grep -E "^ℹ (pass|fail)" && git commit -qam "wip"'
stops 'set -o pipefail; ' 'node --test mods/*.test.mjs </dev/null 2>&1 | grep -E "✖|ℹ (pass|fail)" && git add mods'
stops '`timeout 110 bash hq/save-close.test.sh`' 'timeout 110 bash hq/save-close.test.sh 2>&1 | tail -8; echo "exit $?"'
stops '`bash photos.test.sh`' "cd x; bash photos.test.sh | grep -v '^ok'; echo \"t=\$?\""
stops '`.github/linux-tests.sh changed`' '.github/linux-tests.sh changed | tail -5 && push-watch main'
stops '`bash .github/run-tests.sh node 1/2`' 'bash .github/run-tests.sh node 1/2 2>&1 | tail -5; echo "exit $?"'
stops '`bash .github/run-tests.sh hooks`' 'bash .github/run-tests.sh hooks | tail && git push'
passes 'set -o pipefail; .github/linux-tests.sh changed | tail && push-watch main'
passes '.github/run-tests.sh hooks | tail'
stops '`./photos.test.sh`' './photos.test.sh | tail -3 && git push'
stops '`node --test --test-name-pattern="$n" a.test.mjs`' 'for n in a b; do node --test --test-name-pattern="$n" a.test.mjs 2>&1 | grep -E "✔|✖|message" | head -8; echo "[$n] $?"; done'
stops '`pnpm run typecheck`' 'pnpm run typecheck | tail -20 && git push origin HEAD'
stops '`pnpm exec tsc --noEmit`' 'pnpm exec tsc --noEmit | head && echo clean'
stops '`pnpm vitest related a.ts`' 'pnpm vitest related a.ts | tail -5 || echo FAILED'
stops '`bun fmt --check`' 'bun fmt --check | tail -5 && git push'
stops '`bun run typecheck`' 'bun run typecheck | tail -5 && git push'
stops '`bunx --no-install tsc --noEmit`' 'bunx --no-install tsc --noEmit | head && echo clean'
passes 'bun fmt | tail -5 && git add -u'
stops '`npx eslint .`' 'npx eslint . |& tail -5 && echo ok'
stops '`pytest -v`' 'pytest -v | tail -5 && git push'

# The code is kept, or is printed for the check itself.
passes 'set -o pipefail; node --test a.test.mjs | tail -5 && git commit -m x'
passes 'set -euo pipefail
pnpm test | tail -5 && echo ok'
passes 'pnpm test | tail -5; echo "exit ${PIPESTATUS[0]}"'
passes '(pnpm test; echo "exit $?") | tail -5'
passes 'pnpm test >log 2>&1; echo "exit $?"; tail -5 log'
# Only reading: the result is on screen and nothing acts on it.
passes 'node --test a.test.mjs 2>&1 | head -40'
passes 'node --test a.test.mjs 2>&1 | grep -E "^ℹ (pass|fail)"; git status --short'
passes 'pnpm lint | tail -5 || true'
passes 'pnpm test | tail -5
git diff --stat && echo "$?"'
# grep's own answer is the point.
passes 'bash a.test.sh | grep -q "all cases pass" && git commit -m x'
passes 'node --test a.test.mjs | grep "^✖" && echo "it fails, as it should"'
passes 'pnpm exec tsc --noEmit | grep "src/hooks" || echo "no type errors in hooks"'
passes 'npx tsc --noEmit 2>&1 | grep -E "webhook|token" || echo clean'
passes 'node --test a.test.mjs 2>&1 | grep "not ok" || echo "none failed"'
passes 'node --test a.test.mjs | grep -c "^not ok" && echo x'
passes 'bash a.test.sh | grep -q FAIL; echo "found: $?"'
passes 'vitest --reporter=json | jq -e .success && git commit -m x'
passes "pnpm test | awk '/fail/{f=1} END{exit f}' && git commit -m x"
passes 'bash a.test.sh | grep --quiet "all cases pass" && git commit -m x'
passes 'bash a.test.sh | grep "all cases pass" && git commit -m x'
passes 'node --test a.test.mjs | grep "^ℹ fail 0" && git commit -m x'
passes 'pnpm exec tsc --noEmit | grep "src/pass/" || echo clean'
# Asking about a tool.
passes 'npx tsc -v | head -1 && node -v'
passes 'vitest list | head && ls'
passes 'tsc --init | head && ls'
passes 'pytest --co | tail -3 && ls'
passes 'eslint --print-config a.js | jq .rules && ls'
passes 'go test -list . ./... | head && ls'
passes 'npx tsc --version | head -1 && npx eslint --version'
passes 'pnpm lint --help | head -30 && cat package.json'
passes 'pnpm exec playwright test --list | tail -5 && ls'
passes 'jest --listTests | wc -l && ls'
# Not a check, or only written about.
passes 'grep -n "x" a.test.mjs | head -5 && git diff'
passes 'node build.mjs | tail -3 && echo done'
passes './latest.sh | tail -3 && echo done'
passes 'bash start-worker.sh --load | tail -3 && echo done'
passes 'git commit -m "pnpm test | tail && push"'
passes 'cat > notes.md <<EOF
pnpm test | tail -5 && git push
EOF'
passes 'pnpm test | tail -5 && echo ok' PowerShell
printf 'bun test | tail && but not json}' | bash "$guard" 2>/dev/null
[ $? = 2 ] || { echo "FAIL  guards.sh should block unreadable input"; failed=1; }

[ "$failed" = 0 ] && echo "pipe-guard: all cases pass"
exit "$failed"
