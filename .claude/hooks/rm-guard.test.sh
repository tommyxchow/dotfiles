#!/usr/bin/env bash
# Tests for rm-guard.sh. Run: bash .claude/hooks/rm-guard.test.sh
# Every delete here was run through Claude Code's own check in a scratch folder
# on 2026-12-22 or 12-25, and this guard has to answer the same. This file is written with
# a file tool, since a heredoc that holds these deletes is stopped too.
. "$(dirname "$0")/../../.github/no-runaway.sh" watch "$@" || exit 1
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
  # For rm-guard.ask.mjs, which asks Claude Code itself.
  [ -z "$RM_GUARD_LIST" ] || { printf 'asks %s\0' "$2"; return; }
  out=$(run "$2")
  case "$out" in *Blocked*"$1"*exit=2) ;; *) echo "FAIL  should stop and say \"$1\": $2 -- got: $out"; failed=1 ;; esac
}
# passes <command> [tool]
passes() {
  local out
  [ -z "$RM_GUARD_LIST" ] || { [ -n "$2" ] || printf 'runs %s\0' "$1"; return; }
  out=$(run "$1" "$2")
  [ "$out" = exit=0 ] || { echo "FAIL  should run: $1 -- got: $out"; failed=1; }
}

# Claude Code stopped each of these at a prompt.
stops '`"$S"/*`' 'rm -rf "$S"/*'
stops '`$S/*.txt`' 'rm -f $S/*.txt'
stops '`"$S"/[ab].txt`' 'rm -f "$S"/[ab].txt'
stops '`$S/?`' 'rm -f $S/?'
stops '`"$S/$(echo a)"`' 'rm -rf "$S/$(echo a)"'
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
stops '`$S/*.txt`' "bash -c 'rm -f \$S/*.txt'"

# It had lost track of a variable set to a plain path in each of these.
stops '`$S/*.txt`' 'echo hi; S=/tmp/x; rm -f $S/*.txt'
stops '`$S/*.txt`' 'S=/tmp/x; ls $S | head; rm -f $S/*.txt'
stops '`$S/*.txt`' 'S=/tmp/x; rm -f $S/*.txt; echo "$?"'
stops '`$S/*.txt`' 'S=/tmp/x; rm -f $S/*.txt; node x.mjs > $S/o.txt 2>&1'
stops '`$S/*.txt`' 'S=/tmp/x; for f in a b; do echo $f; done; rm -f $S/*.txt'
stops '`$S/*.txt`' 'S=/tmp/x; (rm -f $S/*.txt)'
stops '`$S/*.txt`' 'S=/tmp/x; echo "$(date)"; rm -f $S/*.txt'
stops '`$S/*.txt`' 'S=$(mktemp -d); rm -f $S/*.txt'
stops '`$S/*.txt`' 'S=~/x; rm -f $S/*.txt'
stops '`$S/*.txt`' 'S=/tmp/x; S=$X; rm -f $S/*.txt'
stops '`$S/{a,b}.txt`' 'S=/tmp/x; rm -f $S/{a,b}.txt'
stops '`$S/$f`' 'S=/tmp/x; rm -f $S/$f'
stops '`$W/*.x`' 's(){ W=$1; rm -f $W/*.x; }; s a'

# It can't tell which folder these are in.
stops 'which folder `old/*`' 'cd /tmp/x; mkdir -p old; rm -rf old/*'
stops 'which folder `old/*`' 'cd $S && rm -f old/*'
stops 'which folder `old/*`' 'cd x && rm -f old/*'
stops 'which folder `old/*`' 'echo a && cd /tmp/x && rm -f old/*'
stops 'which folder `old/*`' '(cd /tmp/x && rm -f old/*)'
stops 'which folder `./*`' 'rm -f ./*'
stops 'which folder `a/*/`' 'rm -rf a/*/'
stops 'the `..` in `C:/tmp/x/../y`' 'rm -f C:/tmp/x/../y'
stops 'the `..` in `"/c/tmp/x/../y"`' 'rm -f "/c/tmp/x/../y"'

# It stopped a delete between two shell scripts too, though its path is plain.
stops 'command of its own' 'S=/tmp/x; bash -c ". $S/env.sh; \"\$REPO/try.sh\" down" && rm -f /tmp/x/plan.md; bash -c ". $S/env.sh; \"\$REPO/try.sh\" down"'
stops 'command of its own' 'S=/tmp/x; bash -c "echo hi" && rm -f /tmp/x/plan.md; bash -c ". $S/env.sh; \"\$REPO/try.sh\" down"'
stops 'command of its own' 'S=/tmp/x; bash -c ". $S/env.sh; \$REPO/try.sh down" && rm -f /tmp/x/plan.md; bash -c ". $S/env.sh; \$REPO/try.sh down"'
stops 'command of its own' 'S=/tmp/x
(timeout 40 bash -c ". $S/env.sh; \"\$REPO/try.sh\" down \$D | tail -1") && rm -f "$(cygpath /tmp)/x/plan.md"
timeout 40 bash -c ". $S/env.sh; \"\$REPO/try.sh\" down \$D | tail -1"'

# It took a shell and a -c flag in one function for a script it can't read.
stops 'outside it' 'f(){ git -c a=b status; bash b.sh $1; rm -f /tmp/x/a; }; f a'
stops 'outside it' 'f(){ rm -f /tmp/x/a; timeout 5 /bin/bash b.sh | grep -cE a; }; f a'
stops 'outside it' 'case a in a) bash b.sh;; b) grep -c a b; rm -f /tmp/x/a;; esac'
stops 'outside it' 'for f in a; do (bash b.sh; head -c 9 a; rm -f /tmp/x/a); done'
passes 'f(){ bash b.sh; grep --count a b; rm -f /tmp/x/a; }; f a'
passes 'f(){ bash b.sh; echo "a -c b"; rm -f /tmp/x/a; }; f a'
passes 'g(){ bash b.sh; }; f(){ grep -c a b; rm -f /tmp/x/a; }; f a'
passes 'f(){ bash b.sh; grep -c a b; git rm a; }; f a; rm -f /tmp/x/a'
passes 'case a in a) grep -c a b; rm -f /tmp/x/a;; esac; bash b.sh'
passes 'bash b.sh; grep -c a b; rm -f /tmp/x/a'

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
passes 'rm -f $S/a*.txt "$S"/try/{a,b}.mjs $S/try/* $S/a{b,c}'
passes 'D=$(mktemp -d); rm -rf "$D"'
passes 'cd $S/try && rm -f *.txt'
passes 'rm -rf /tmp/x/*'
passes 'S="/tmp/x"; rm -rf "$S"/*'
passes 'S=/tmp/x; O=$S/t; rm -f $O/*.txt'
passes 'S=/tmp/x; ls; rm -f $S/*.txt; echo a | cat'
passes 'S=/tmp/x; f=a; rm -f $S/$f'
passes 'export S="$HOME/x"; if [ -d $S ]; then rm -f $S/*.txt; fi'
passes "S=/tmp/x; cat > a <<'E'
hi
E
rm -f \$S/*.txt"
passes 's(){ rm -rf "$W/$1"; }; s a'
passes 'case a in a) rm -f $W/*.x;; esac'
passes 'for w in a b; do (rm -rf "$T/$w") & done'
passes 'cd /tmp/x && mkdir -p old && rm -f old/*'
passes 'cd "C:/tmp/x" && rm -f old/* && echo a'
passes 'mkdir -p old; rm -rf old/*'
# Quoted or escaped text is no code, and a variable can come from another.
passes "S=/tmp/x; rm -f \$S/*.txt; awk '{print \$(NF)}' f; echo \"a \\\`b\\\`\""
passes "S=/tmp/x; git commit -m 'use \`x\`'; rm -f \$S/*.txt # it's > \$S"
passes 'S=/tmp/x; bash -c "rm -f $S/*.txt"'
passes "S=/tmp/x bash -c 'rm -f \$S/*.txt'"
passes "bash <<'E'
rm -f \$S/*.txt
E"
passes 'S=/tmp/x; T=$S-y; rm -f $T/*.txt'
passes 'export S=/tmp/x T=/tmp/y; rm -f $S/*.txt'
passes 'S=/tmp/x; for f in a; do ls; done; rm -f $S/*.txt'
passes 'S=/tmp/x; read a < f; unset T; rm -f $S/*.txt'
passes 'f() ( rm -f $W/*.x ); f'
passes 'cd $S; rm -f old/*.txt'
passes 'cd $S; rm -f ../a'
passes 'cd x; git rm -f old/*'
passes "S=/tmp/x; sed 's/rm -f \$S\\/*/a/' f; cd x; echo 'rm -f a/*'"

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

# It read these, and ran them. The first is too long for it to look.
passes "echo 'a \$\${n} b' | sed s/a/c/
# $(printf '%*s' 10000 '')"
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
[ -z "$RM_GUARD_LIST" ] || exit 0
printf 'rm -rf $S/* but not json' | bash "$guard" 2>/dev/null
[ $? = 1 ] || { echo "FAIL  input it can't read exits 1, which guards.sh blocks on"; failed=1; }

# Every command waits for this, so a huge one has to be quick too. It took over a
# minute once, and takes about a second.
big='f(){ bash b.sh; '
for i in $(seq 400); do big="$big rm -f /tmp/x/$i;"; done
[ -n "$RM_GUARD_LIST" ] || {
  SECONDS=0
  passes "$big }; f"
  [ "$SECONDS" -lt 15 ] || { echo "FAIL  400 deletes in one function took ${SECONDS}s"; failed=1; }
}

[ "$failed" = 0 ] && echo "rm-guard: all cases pass"
exit "$failed"
