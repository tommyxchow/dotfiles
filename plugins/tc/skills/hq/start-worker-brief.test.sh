#!/usr/bin/env bash
# Tests for start-worker.sh: a worker on the second account, and the words added to a brief (brief-words.md),
# the word to push among them.
# Run: bash plugins/tc/skills/hq/start-worker-brief.test.sh
# start-worker.fixture.sh has what the suites share.
. "$(dirname "$0")/start-worker.fixture.sh" || exit 1

# The blog's remote, which a case below adds to the app.
git init -q --bare -b main "$tmp/blog.git"

# From a session on another account the worker is on that one too, through hc's API, and it's that account's trust that counts.
rm -f "$tmp/run.odd" "$tmp/asked"
fake hc-connect <<'EOF'
#!/usr/bin/env node
require("readline").createInterface({ input: process.stdin }).on("line", (line) => {
  require("fs").writeFileSync(require("path").join(__dirname, "../asked"), line);
  console.log(JSON.stringify({ jsonrpc: "2.0", id: 0, method: "a note" }));
  console.log(JSON.stringify({ jsonrpc: "2.0", id: JSON.parse(line).id, result: { address: "t9" } }));
});
EOF
# Node starts only a real program on Windows, so the stand-in is put in its place there.
export NODE_OPTIONS="--require=$(cygpath -m "$tmp/hc.cjs" 2>/dev/null || echo "$tmp/hc.cjs")"
cat >"$tmp/hc.cjs" <<'EOF'
const child = require("child_process"), real = child.spawn;
child.spawn = (name, words, options) => name === "hc" && words[0] === "connect" ? real(process.execPath, [require("path").join(__dirname, "bin/hc-connect")], options) : real(name, words, options);
require("module").syncBuiltinESMExports();
EOF
mkdir "$HOME/.claude2"
export CLAUDE_CONFIG_DIR="$HOME/.claude2"
jq '.projects[].hasTrustDialogAccepted = false' "$HOME/.claude.json" >"$HOME/.claude2/.claude.json"
start second "$tmp/brief.md" high "It runs on that account"
[ "$code" = 1 ] && [ ! -e "$tmp/asked" ] && [ ! -e "$tmp/run" ] || fail "a repo only the main account trusts isn't started on another: $code $said"
cp "$HOME/.claude.json" "$HOME/.claude2/.claude.json"
start second "$tmp/brief.md" high "It runs on that account"
[ "$code" = 0 ] && [ "$(printf '%s\n' "$said" | tail -1)" = t9 ] && [ ! -e "$tmp/run" ] || fail "a worker starts on another account: $code $said"
jq -e '.params | (.env.CLAUDE_CONFIG_DIR | endswith(".claude2")) and .name == "second" and .outlive_parent and .no_notify and .labels["tc.goal"] == "It runs on that account"
  and .argv[:3] == ["claude", "--name", "second"] and (.argv[-1] | contains("do \"it\" for $5.\n\n/usr/bin stays"))' "$tmp/asked" >/dev/null 2>&1 || fail "it gets the account and the same words: $(cat "$tmp/asked" 2>/dev/null)"
case "$(jq -r '.params.argv[-1]' "$tmp/asked")" in
  *"long output"*"file"*"your own scratchpad"*"read"*"under 20,000 characters"*"run the command again in parts"*"never open that file with a command"*"close"*"memory note"*) ;;
  *) fail "the second account needs both the output and memory warnings" ;;
esac
[[ "$(jq -r '.params.argv[-1]' "$tmp/asked")" == *"~/.claude/references/testing.md"* ]] || fail "the second account gets the testing rules too"
[[ "$(jq -r '.params.argv[-1]' "$tmp/asked")" == *"git worktree add --detach"*"undo your edits"* ]] || fail "the second account gets the scratch worktree instructions too"
unset CLAUDE_CONFIG_DIR NODE_OPTIONS

# Each worker says whether it's screen work, and a brief holds only the task: the standing words are added.

start --unsaid --in "$tmp/app" unsaid "$tmp/brief.md" high g
[ "$code" = 2 ] && [ -z "$ran" ] || fail "neither --screen nor --no-screen starts nothing: $code $said"
start --in "$tmp/app" --screen looks "$tmp/brief.md" high g
[[ "$(last)" = *"references/ui.md"*"Mobbin"* ]] || fail "--screen adds the screen words: $(last)"
start --in "$tmp/app" plain "$tmp/brief.md" high g
[[ "$(last)" != *"references/ui.md"* && "$(last)" = *"Build what was asked"*"HQ reads your last message"* ]] || fail "--no-screen leaves them out and keeps the rest: $(last)"
case "$(last)" in *"{when}"* | *"{doc}"* | *"{about}"* | *"{others}"* | *"{hq}"*) fail "a blank was left unfilled: $(last)" ;; esac

# A repo of mine gets the word to push, and another's doesn't.
[[ "$(last)" = *"A red run is yours"*"this prompt is your authority to push"* ]] || fail "a repo of mine gets the push authority: $(last)"
start --report-only --in "$tmp/app" survey "$tmp/brief.md" high g
[[ "$code" = 0 && "$(last)" = *"Report only"*"HQ reads your last message"* && "$said" != *"what it may push"* ]] || fail "a report in my repo gets the task and reporting instructions: $said"
[[ "$(last)" = *"git worktree add --detach"*"never a clone"*"undo your edits"* ]] || fail "a report reproduces bugs in a scratch worktree"
case "$(last)" in *"Build what"* | *"push"* | *"careful lane"*) fail "a report gets no build or push instructions" ;; esac
git -C "$tmp/app" remote add upstream "$tmp/blog.git"
start --in "$tmp/app" forked "$tmp/brief.md" high g
[[ "$(last)" != *"authority to push"* && "$said" = *"say in the brief what it may push"* ]] || fail "a fork gets none, and HQ is told: $said"
git -C "$tmp/app" remote remove upstream
git -C "$tmp/app" remote set-url origin https://github.com/someone-else/app.git
start --in "$tmp/app" theirs "$tmp/brief.md" high g
[[ "$(last)" != *"authority to push"* ]] || fail "someone else's repo gets no push authority"
git -C "$tmp/app" remote set-url origin git@github.com:Me/app.git
start --in "$tmp/app" ours "$tmp/brief.md" high g
[[ "$(last)" = *"authority to push"* ]] || fail "my own repo on GitHub gets it, however the name is cased"
theirs() { start --in "$tmp/app" "$1" "$tmp/brief.md" high g; [[ "$code" = 0 && "$(last)" != *"authority to push"* && "$(last)" != *"Push each"* && "$(last)" != *"a push lands"* ]] || fail "$2 gets no word to push: $code $(last)"; }
git -C "$tmp/app" remote set-url origin work:someone-else/app.git
theirs aliased "an address it can't read"
git -C "$tmp/app" remote set-url origin git@ghe.example.com:me/app.git
theirs elsewhere "my name on another host"
git -C "$tmp/app" remote set-url origin "$tmp/app.git"
git -C "$tmp/app" remote add company https://github.com/someone-else/app.git
theirs company-remote "another remote that is someone else's"
git -C "$tmp/app" remote remove company
cp "$main/.git/config" "$tmp/config.was"
printf '[remote "company"]\n\turl=https://github.com/someone-else/app.git\n' >>"$main/.git/config"
theirs unspaced "a url written without spaces"
cp "$tmp/config.was" "$main/.git/config"
echo "me/forked yes" >"$HOME/.local/state/hq/mine-repos"
git -C "$tmp/app" remote set-url origin https://github.com/me/forked.git
echo true >"$tmp/fork"
theirs a-fork "a fork under my name"
echo '{"message":"Not Found"}' >"$tmp/fork"
git -C "$tmp/app" remote set-url origin https://github.com/me/unsure.git
theirs unsure "a repo GitHub can't vouch for"
rm "$tmp/fork" "$tmp/asked-gh"
git -C "$tmp/app" remote set-url origin https://github.com/me/own.git
start --in "$tmp/app" first-look "$tmp/brief.md" high g
LOGIN_AS=someone-else theirs switched "a different login after a successful lookup"
touch "$tmp/gh.old" "$tmp/gh.full"
theirs unknown-login "a missing login after a successful lookup"
[[ "$said" = *"GitHub didn't say who you are"* ]] || fail "HQ can tell a missing sign-in from someone else's repo"
rm "$tmp/gh.old" "$tmp/gh.full"
start --in "$tmp/app" second-look "$tmp/brief.md" high g
[[ "$(last)" = *"Push each"*"authority to push"* ]] && [ "$(wc -l <"$tmp/asked-gh")" -eq 1 ] || fail "GitHub is asked once for a repo of mine: $(cat "$tmp/asked-gh")"
git -C "$tmp/app" remote set-url origin https://github.com/me/another.git
LOGIN_AS=someone-else theirs first-other "a different login before the first lookup"
start --in "$tmp/app" back-again "$tmp/brief.md" high g
[[ "$(last)" = *"authority to push"* ]] || fail "switching back proves ownership again"
touch "$tmp/gh.old"
GH_HOST=other.example LOGIN_AS=someone-else theirs other-host-user "the login on another server"
rm "$tmp/gh.old"
git -C "$tmp/app" remote set-url origin https://github.com/me/another-fork.git
echo true >"$tmp/fork"
GH_HOST=other.example theirs other-host-fork "a fork that only the other server says is original"
rm "$tmp/fork"
git -C "$tmp/app" remote set-url origin "$tmp/app.git"

# Nothing unproven carries the word to push: a plain folder can hold other people's clones, and git may not answer.
mkdir -p "$tmp/parent" && git init -q "$tmp/parent/theirs" && git -C "$tmp/parent/theirs" remote add origin https://github.com/someone-else/app.git
trust_both() { jq -n --arg a "$main" --arg b "$(cd "$tmp/parent" && { pwd -W 2>/dev/null || pwd; })" '{projects: {($a): {hasTrustDialogAccepted: true}, ($b): {hasTrustDialogAccepted: true}}}' >"$HOME/.claude.json"; }
trust_both
unproven() { [[ "$code" = 0 && "$(last)" != *"authority to push"* && "$said" = *"say in the brief what it may push"* ]] || fail "$1 gets no word to push: $code $said"; }
start --in "$tmp/parent" plainly "$tmp/brief.md" high g
unproven "a folder outside git"
real_git=$(command -v git)
printf '#!/bin/bash\ncase "$*" in *"config --get-regexp"*) [ ! -f "$FAKE/git.fails" ] || exit 3 ;; esac\nexec "%s" "$@"\n' "$real_git" >"$tmp/bin/git" && chmod +x "$tmp/bin/git"
: >"$tmp/git.fails"
start --in "$tmp/app" unanswered "$tmp/brief.md" high g
unproven "a repo whose remotes git won't list"
rm "$tmp/git.fails" "$tmp/bin/git"
trust "$main" true

[ "$failed" = 0 ] && echo "start-worker-brief: all cases pass"
exit "$failed"
