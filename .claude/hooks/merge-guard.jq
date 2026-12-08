# The two programs merge-guard.sh runs, picked by $mode. Both read raw text.
#
# parse: the hook's input. Prints the session's folder, then one line per
# `gh pr merge` in the command, its fields split by \u001f: the folder the
# `cd`s before it lead to (empty for the session's), the PR it names, its
# --repo, and the env words gh gets, split by \u001e. The PR is empty for the
# current branch's PR, and ? when it is a variable.
#
# scan: a PR body. Prints up to three lines that mark a step someone has to do
# around the merge: a heading that starts with Migration, Release, Data load,
# or Risk and rollback (the section `pr` writes only for a risky change), at
# any level and in any case, a line that is only such a label in bold, or a
# line starting with "Release steps". Code fences are skipped.

include "shell-words";

# An env word whose value is known, NAME=value with no variable or
# substitution in it, with its quotes taken off.
def env_word:
  capture("^(?<name>[A-Za-z_][A-Za-z0-9_]*)=(?<value>.*)$")
  | select(.value | test("[$`]") | not)
  | "\(.name)=\(.value | unquote)";

# Env words added on top of a list, a later NAME= replacing an earlier one.
def with_env($words):
  reduce $words[] as $e (.; ($e | sub("=.*$"; "")) as $n | map(select(sub("=.*$"; "") != $n)) + [$e]);

# Each `gh pr merge` as {args, repo, cd, env}. The repo comes from a GH_REPO=
# in front of it or exported earlier in the command, since gh reads that
# variable too; a bare GH_REPO=x; isn't exported, so gh never sees it. env is
# every known env word in front of it or exported before it, like GH_HOST.
# cd follows the `cd`s and `pushd`s before it: one inside a subshell ends with
# it, `popd` undoes `pushd`, and a folder in a variable keeps the last known.
def merges($start):
  reduce (items(true)[] | select(.cmd or .paren)) as $it ($start + {saved: [], pushed: [], out: []};
    if $it.paren == "(" then .saved += [{cd, env, repo}]
    elif $it.paren == ")" then (if (.saved | length) > 0 then . + .saved[-1] | .saved |= .[:-1] else . end)
    else
      $it.cmd as $cmd
      | ($cmd | unwrap(infinite) | .w) as $w
      | [$cmd[0:(($cmd | length) - ($w | length))][] | env_word] as $prefix
      | ([$cmd[] | select(startswith("GH_REPO=")) | .[8:] | unquote] | last) as $set
      | ($w | command_name) as $name
      | ($w[1:] | map(select(. == "-" or (startswith("-") | not))) | .[0] // "~" | unquote) as $to
      | .cd as $here
      | (if ($to | test("[$`]")) or $to == "-" then $here else $to | onto($here) end) as $next
      | if $name == "cd" then .cd = $next
        elif $name == "pushd" then .pushed += [.cd] | .cd = $next
        elif $name == "popd" then (if (.pushed | length) > 0 then .cd = .pushed[-1] | .pushed |= .[:-1] else . end)
        elif $name == "export" then
          (if $set != null then .repo = $set else . end)
          | .env |= with_env([$w[1:][] | env_word])
        elif $name == "gh" then
          if $w[1] == "pr" and $w[2] == "merge" then
            .out += [{args: $w[3:], repo: ($set // .repo), cd, env: (.env | with_env($prefix))}]
          else . end
        elif $name | shell_name then
          {repo: ($set // .repo), cd, env: (.env | with_env($prefix))} as $inner
          | .out += [$w | shell_script | select(. != null) | join_lines | strip_heredocs | merges($inner)[]]
        else . end
    end)
  | .out;

# The PR a `gh pr merge` names and its repo, or null for --disable-auto,
# which turns auto-merge off rather than merging.
def target:
  .repo as $repo
  | reduce .args[] as $w ({pr: null, repo: $repo, next: null, off: false};
    if .next == "repo" then .repo = ($w | unquote) | .next = null
    elif .next == "skip" then .next = null
    elif $w | IN("-R", "--repo") then .next = "repo"
    elif $w | startswith("--repo=") then .repo = ($w[7:] | unquote)
    elif ($w | startswith("-R")) and ($w | length) > 2 then .repo = ($w[2:] | unquote)
    elif $w | IN("-b", "--body", "-F", "--body-file", "-t", "--subject", "-A", "--author-email", "--match-head-commit") then .next = "skip"
    elif $w == "--disable-auto" then .off = true
    elif $w | startswith("-") then .
    elif .pr == null then .pr = $w
    else . end)
  | if .off then null
    else .pr |= (if . == null then "" elif test("[$`]") then "?" else unquote end) end;

def marks:
  "^\\s{0,3}#{1,6}\\s*(migration|release|data load|risk and rollback)",
  "^\\s*\\*\\*\\s*(migration|release|data load|risk and rollback)[^*]*\\*\\*:?\\s*$",
  "^\\s*release steps";

if $mode == "parse" then
  fromjson
  | (.cwd // ""),
    (.tool_input.command // "" | join_lines | strip_heredocs | merges({repo: "", cd: "", env: []})[]
     | . as $merge | target | select(. != null)
     | "\($merge.cd)\u001f\(.pr)\u001f\(.repo)\u001f\($merge.env | join("\u001e"))")
else
  split("\n")
  | reduce (.[] | sub("\r$"; "")) as $line ({fence: null, hits: []};
      (($line | capture("^\\s{0,3}(?<f>```|~~~)")? | .f) // null) as $f
      | if .fence != null then (if $f == .fence then .fence = null else . end)
        elif $f != null then .fence = $f
        elif any(marks; . as $mark | $line | test($mark; "i")) then .hits += [$line | sub("^\\s+"; "") | .[0:80]]
        else . end)
  | .hits[0:3][]
end
