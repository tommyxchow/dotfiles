# The two programs merge-guard.sh runs, picked by $mode. Both read raw text.
#
# parse: the hook's input. Prints the session's folder, then the folder a
# leading `cd` names (or an empty line), then one line per `gh pr merge` in the
# command: the PR it names, a tab, and its --repo. The PR is empty for the
# current branch's PR, and ? when it is a variable.
#
# scan: a PR body. Prints up to three lines that mark a step someone has to do
# around the merge: a heading that starts with Migration, Release, Data load,
# or Risk and rollback (the section `pr` writes only for a risky change), at
# any level and in any case, a line that is only such a label in bold, or a
# line starting with "Release steps". Code fences are skipped.

include "shell-words";

# Each `gh pr merge` as {args, repo}, where repo comes from a GH_REPO= in front
# of it or exported earlier in the command, since gh reads that variable too.
# A bare GH_REPO=x; isn't exported, so gh never sees it.
def merges($repo):
  reduce (items[] | select(.cmd) | .cmd) as $cmd ({repo: $repo, out: []};
    ([$cmd[] | select(startswith("GH_REPO=")) | .[8:] | unquote] | last) as $set
    | ($cmd | unwrap(infinite) | .w) as $w
    | if $w[0] == "export" then (if $set != null then .repo = $set else . end)
      elif ($w | command_name) == "gh" then
        if $w[1] == "pr" and $w[2] == "merge" then .out += [{args: $w[3:], repo: ($set // .repo)}] else . end
      elif ($w | command_name | shell_name) then
        ($set // .repo) as $inner
        | .out += [$w | shell_script | select(. != null) | join_lines | strip_heredocs | merges($inner)[]]
      else . end)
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

def leading_cd:
  capture("^\\s*cd\\s+(\"(?<quoted>[^\"]+)\"|(?<bare>[^\\s;&|\"]+))\\s*(&&|;)")? | .quoted // .bare;

def marks:
  "^\\s{0,3}#{1,6}\\s*(migration|release|data load|risk and rollback)",
  "^\\s*\\*\\*\\s*(migration|release|data load|risk and rollback)[^*]*\\*\\*:?\\s*$",
  "^\\s*release steps";

if $mode == "parse" then
  fromjson
  | (.cwd // ""), (.tool_input.command // "" | leading_cd // ""),
    (.tool_input.command // "" | join_lines | strip_heredocs | merges("")[] | target | select(. != null) | "\(.pr)\t\(.repo)")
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
