#!/usr/bin/env bash
# Tests for rm-guard.sh. Run: bash .claude/hooks/rm-guard.test.sh
# Every delete here was run through Claude Code's own check in a scratch folder
# on 2026-12-22, and this guard has to answer the same. This file is written with
# a file tool, since a heredoc that holds these deletes is stopped too.
guard="$(cd "$(dirname "$0")" && pwd)/rm-guard.sh"
failed=0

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

# Claude Code stopped each of these at a prompt.
stops '`"$S"/*`' 'S="/tmp/x"; rm -rf "$S"/*'
stops '`$S/{a,b}`' 'rm -rf $S/{a,b}'
stops '`"$S"/{a,b}.mjs`' 'rm -f "$S"/{a,b}.mjs'
stops '`"$S/"`' 'rm -rf "$S/"'
stops '`"$S"/*/`' 'rm -rf "$S"/*/'
stops '`$S/$f`' 'for f in a b; do rm -rf $S/$f; done'
stops '`$S/$f/x`' 'for f in a b; do rm -rf $S/$f/x; done'
stops '`"$S/${f:?}"`' 'for f in a b; do rm -f "$S/${f:?}"; done'
stops '`$S/$b`' 'rm -f $S/a.txt $S/$b'
stops '`"${S}/$n.md"`' 'cd /tmp && rm -f "${S}/$n.md"'
stops '`*`' 'cd /tmp/x && rm -rf *'
stops '`"$S/"`' 'rmdir "$S/"'
stops 'guard every variable' 'echo hi
rm -rf "$S"/*'

# It stopped a delete between two shell scripts too, though its path is plain.
stops 'command of its own' 'S=/tmp/x; bash -c ". $S/env.sh; \"\$REPO/try.sh\" down" && rm -f /tmp/x/plan.md; bash -c ". $S/env.sh; \"\$REPO/try.sh\" down"'
stops 'command of its own' 'S=/tmp/x; bash -c "echo hi" && rm -f /tmp/x/plan.md; bash -c ". $S/env.sh; \"\$REPO/try.sh\" down"'
stops 'command of its own' 'S=/tmp/x; bash -c ". $S/env.sh; \$REPO/try.sh down" && rm -f /tmp/x/plan.md; bash -c ". $S/env.sh; \$REPO/try.sh down"'
stops 'command of its own' 'S=/tmp/x
(timeout 40 bash -c ". $S/env.sh; \"\$REPO/try.sh\" down \$D | tail -1") && rm -f "$(cygpath /tmp)/x/plan.md"
timeout 40 bash -c ". $S/env.sh; \"\$REPO/try.sh\" down \$D | tail -1"'

# It ran each of these.
passes 'S=/tmp/x; (timeout 40 bash -c ". $S/env.sh; \"\$REPO/try.sh\" down \$D | tail -1") && rm -f "$(cygpath /tmp)/x/plan.md"'
passes 'rm -f /tmp/x/plan.md; S=/tmp/x; bash -c ". $S/env.sh; \"\$REPO/try.sh\" down"; bash -c ". $S/env.sh; \"\$REPO/try.sh\" down"'
passes 'S=/tmp/x; bash -c ". $S/env.sh; \"\$REPO/try.sh\" down" && rm -f /tmp/x/plan.md; bash -c "echo hi"'
passes 'bash -c "echo \"\$D\" a" && rm -f /tmp/x/plan.md; bash -c "echo \"\$D\" a"'
passes 'S="/tmp/x"; rm -rf $S/try/x'
passes 'rm -r "${S:?}/try/x"'
passes 'rm -rf "${S:?}"/*'
passes 'rm -rf "${S:?}"/{a,b}'
passes 'for f in a b; do rm -rf "${S:?}/${f:?}"; done'
passes 'for f in a b; do rm -rf "${S:?}/$f"; done'
passes 'for f in a b; do rm -rf $S/try/$f; done'
passes 'rm -f $S/*.txt "$S"/try/{a,b}.mjs $S/try/*'
passes 'rm -rf "$S/$(echo a)"'
passes 'D=$(mktemp -d); rm -rf "$D"'
passes 'cd $S/try && rm -f *.txt'
passes 'rm -rf /tmp/x/*'

# Claude Code couldn't read each of these, so it stopped them too.
stops "can't read" 'echo "a $${HOME} b"'
stops "can't read" 'echo "a $$(printf 1) b"'
stops "can't read" 'echo "a \$${n} b"'
stops "can't read" 'echo "$$((1 + 2))"'
stops "can't read" 'echo a$${n}'
stops "can't read" "printf 'a \$\${n} b'"
stops "can't read" "echo 'a \$\${n} b' | sed s/a/c/"
stops "can't read" "echo 'a \$\${n} b' \"c\\\"d\""
stops "can't read" "S=x; echo 'a \$\${n} b'"
stops "can't read" "for f in a b; do echo 'a \$\${n} b'; done"
stops "can't read" "X=\$(echo 'a \$\${n} b')"
stops "can't read" "echo 'a \$\${n} b' *.txt"
stops "can't read" 'echo "it'"'"'s $${HOME}, isn'"'"'t it"'
stops "can't read" "echo 'a \$\${n} b' \"\$(date)\""
stops "can't read" "echo 'a \$\${n} b'; echo \"exit=\$?\""
stops "can't read" "echo 'a \$\${n} b' &> m.txt"
stops "can't read" "echo \$'a \$\${n} b'"
stops "can't read" "cat <<<'a \$\${n} b'"
stops "can't read" "cat <<'EOF' | sed s/a/c/
a \$\${n} b
EOF"
stops "can't read" "cat > m.txt <<'EOF'
a \$\${n} b
EOF
printf 'x\\n'
cat > k.txt <<'EOF'
plain
EOF"
stops "can't read" 'cat <<EOF
a $${n} b
EOF'
stops "can't read" "cat > m.txt <<'EOF'
a \$\${n} b
EOF
printf 'done\\n'"

# It read these, and ran them.
passes "echo 'a \$\${n.toFixed(2)} b' > m.txt"
passes "cd /tmp && echo 'a \$\${n} and \$\$(k)' \"it's; (c) | *\" 2>&1 | wc -l"
passes "echo 'a \$\${n} b' \"\${HOME}\" >&2 | tail -1"
passes "node -e 'console.log(\"\$\${n}\")'"
passes "cat > m.mjs <<'EOF'
const n = 2; // it's \\n \"odd
console.log(\`\$\${(n / 3).toFixed(2)} each\`);
EOF
node m.mjs"
passes 'cat > "$HOME/m.txt" <<"EOF"
a $${n} b
EOF'
passes 'echo "pid $$ in ${HOME}"'
passes 'echo "a \$\${n} b"'
passes 'echo "a $${HOME} b"' PowerShell

# A delete that is only written about, or another tool's.
passes 'git commit -m "never rm -rf $S/*"'
passes "echo 'rm -rf \$S/*'"
passes 'cat > notes.md <<EOF
rm -rf $S/*
EOF'
passes 'npm *'
passes 'rm -rf $S/*' PowerShell
printf 'rm -rf $S/* but not json' | bash "$guard" 2>/dev/null || { echo "FAIL  input that isn't JSON runs"; failed=1; }

[ "$failed" = 0 ] && echo "rm-guard: all cases pass"
exit "$failed"
