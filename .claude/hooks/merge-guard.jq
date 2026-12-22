# The two programs merge-guard.sh runs, picked by $mode. Both read raw text.
#
# parse: the hook's input. Prints the session's folder, then one line per
# `gh pr merge`, or merge through `gh api`, in the command, its fields split by \u001f: the folder the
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

# The arguments of a `gh pr merge`, from the words after gh, or nothing for
# another command. gh takes a --repo between `pr` and `merge` too.
def pr_merge:
  select(.[0] == "pr")
  | {flags: [], rest: .[1:]}
  | until(.rest[0] // "" | startswith("-") | not;
      (if .rest[0] | IN("-R", "--repo") then 2 else 1 end) as $n
      | .flags += .rest[:$n] | .rest = .rest[$n:])
  | select(.rest[0] == "merge") | .flags + .rest[1:];

# The same for a merge through GitHub's API, like
# `gh api -X PUT repos/o/r/pulls/7/merge`. A GET there only asks whether the PR
# is merged. {owner}/{repo} is the repo gh runs in, as with no --repo.
def api_merge:
  select(.[0] == "api")
  | map(unquote) as $w
  | select(any(range(1; $w | length); ($w[. - 1:. + 1] | join("=")) | test("^(-X|--method)=PUT$"; "i")) or any($w[]; test("^(-X=?|--method=)PUT$"; "i")))
  | first($w[] | capture("^(https?://[^/]+/(api/v3/)?|/)?repos/(?<repo>.+)/pulls/(?<pr>[^/]+)/merge$"))
  | [(if .repo | test("[$`]") then .repo else .pr end)]
    + (if .repo | IN("{owner}/{repo}", ":owner/:repo") then [] else ["--repo", .repo] end)
    + ($w | map(select(IN("-h", "--help"))));

# Each merge as {args, repo, cd, env}. The repo comes from a GH_REPO=
# in front of it or exported earlier in the command, since gh reads that
# variable too; a bare GH_REPO=x; isn't exported, so gh never sees it. env is
# every env word gh gets whose value is known, like GH_HOST. PATH stays out, since
# a Windows one would hide gh from the guard itself.
def merges:
  commands({cd: "", lost: false, env: [], vars: {}})[]
  | select((.w | command_name) == "gh")
  | .vars as $vars
  | (.w[1:] | map(expand($vars))) as $w
  | ($w | map(unquote) | join(" ") | capture("(^| )--hostname[= ](?<host>\\S+)") // null) as $at
  | {args: ($w | pr_merge, api_merge), cd,
     repo: ([.env[] | select(startswith("GH_REPO=")) | .[8:]] | last // ""),
     env: (.env | with_env([$at | values | "GH_HOST=" + .host]) | map(select((test("[$`]") or startswith("PATH=")) | not)))};

# The PR a merge names and its repo, or null for --disable-auto, which turns
# auto-merge off, and --help, which merge nothing.
def target:
  .repo as $repo
  | reduce .args[] as $w ({pr: null, repo: $repo, next: null, off: false};
    if .next == "repo" then .repo = ($w | unquote) | .next = null
    elif .next == "skip" then .next = null
    elif $w | IN("-R", "--repo") then .next = "repo"
    elif $w | startswith("--repo=") then .repo = ($w[7:] | unquote)
    elif ($w | startswith("-R")) and ($w | length) > 2 then .repo = ($w[2:] | unquote)
    elif $w | IN("-b", "--body", "-F", "--body-file", "-t", "--subject", "-A", "--author-email", "--match-head-commit") then .next = "skip"
    elif $w | IN("--disable-auto", "--help", "-h") then .off = true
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
  # PowerShell escapes with a backtick, so a backslash there is a path
  # separator, which the bash parsing would read as an escape.
  fromjson
  | (.cwd // ""),
    (.tool_name as $tool | .tool_input.command // ""
     | if $tool == "PowerShell" then gsub("\\\\"; "/") else . end
     | join_lines | strip_heredocs | merges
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
