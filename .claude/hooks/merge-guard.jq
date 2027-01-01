# The two programs merge-guard.sh runs, picked by $mode. Both read raw text.
#
# parse: the hook's input. Prints the session's folder, then one line per
# `gh pr merge`, or merge through `gh api`, in the command, its fields split by \u001f: the folder the
# `cd`s before it lead to (empty for the session's), the PR it names, its
# --repo, and the env words gh gets, split by \u001e. The PR is empty for the
# current branch's PR, and ? when it is a variable.
#
# scan: the JSON from gh pr view. Prints the counts when the list is short,
# "record" for a standard or decision,
# then up to three steps around the merge: a heading that starts with Migration, Release, Data load,
# or Risk and rollback (the section `pr` writes only for a risky change), at
# any level and in any case, a line that is only such a label in bold, or a
# line starting with "Release steps". Code fences are skipped.
#
# Both end with a line `end`, which shows merge-guard.sh it got everything.

include "shell-words";

# The arguments of a `gh pr merge`, from the words after gh, or nothing for
# another command. gh takes a --repo before `pr` and between it and `merge` too.
def pr_merge:
  (until(length == 0 or (.[0] | startswith("-") | not); .[(if .[0] | IN("-R", "--repo") then 2 else 1 end):])) as $w
  | select($w[0] == "pr")
  | {flags: .[:length - ($w | length)], rest: $w[1:]}
  | until(.rest[0] // "" | startswith("-") | not;
      (if .rest[0] | IN("-R", "--repo") then 2 else 1 end) as $n
      | .flags += .rest[:$n] | .rest = .rest[$n:])
  | select(.rest[0] == "merge") | .flags + .rest[1:];

# The same for a merge through GitHub's API, like
# `gh api -X PUT repos/o/r/pulls/7/merge`. A GET there only asks whether the PR
# is merged. {owner}/{repo} is the repo gh runs in, as with no --repo. A host in
# a variable, or a word that could be a --hostname, makes the PR unknown, since
# the same number on another host is another PR.
def api_merge:
  select(.[0] == "api")
  | map(unquote) as $w
  | select(any(range(1; $w | length); ($w[. - 1:. + 1] | join("=")) | test("^(-X|--method)=PUT$"; "i")) or any($w[]; test("^(-X=?|--method=)PUT$"; "i")))
  | first($w[] | capture("^(https?://[^/]+/(api/v3/)?|/)?repos/(?<repo>.+)/pulls/(?<pr>[^/]+)/merge$"))
  | [(if .repo | test("[$`]") then .repo
      elif any(range(1; $w | length); . as $i
        | ($w[$i] | test("^--hostname=.*[$`]")) or ($w[$i - 1] == "--hostname" and ($w[$i] | test("[$`]")))
          or (($w[$i] | test("^[$`]")) and ($w[$i - 1] | test("^(-[HfFqtXp]|--(header|raw-field|field|jq|template|method|preview|input|cache))$") | not)))
      then "$" else .pr end)]
    + (if .repo | IN("{owner}/{repo}", ":owner/:repo") then [] else ["--repo", .repo] end)
    + ($w | map(select(IN("-h", "--help"))));

# Each name a command gives a value, once for a plain NAME=value and twice for
# what can give it several, like a loop, `read`, adding to it, or a value taken
# from another variable, which can be a loop's.
def given:
  def twice: ., .;
  def names: scan("[A-Za-z_][A-Za-z0-9_]*");
  items as $all
  # `$((pr++))` and `$((pr += 1))`, wherever they are.
  | ($all[] | .cmd[]? | scan("\\$\\(\\(.*?\\)\\)") | scan("([A-Za-z_][A-Za-z0-9_]*) *(?:\\+\\+|--|[-+*/%]?=(?!=))|(?:\\+\\+|--)([A-Za-z_][A-Za-z0-9_]*)")[] | values | twice),
  # One set after a `{`, as in PowerShell's `1, 3 | % { $pr = $_; ... }` or a function.
  ($all[] | .cmd | values | . as $cmd | range(1; length) | select($cmd[. - 1] == "{") | $cmd[.:. + 2] | join(" ")
    | capture("^\\$?([Ee][Nn][Vv]:)?(?<n>[A-Za-z_][A-Za-z0-9_]*) ?[-+*/%]?=") | .n | twice),
  (range($all | length) as $i
  | $all[$i]
  | if .forarith then .forarith | names | twice
    elif .cmd | not then empty
    elif $i > 0 and ($all[$i - 1].kw | IN("for", "select")) then .cmd[0] | twice
    else
      .cmd as $cmd
      | ($cmd | unwrap(infinite) | .w) as $w
      | ($w | command_name) as $name
      | if ($w | length) == 0 or ($name | IN("export", "local", "declare", "typeset", "readonly")) then
          (if ($w | length) == 0 then $cmd else $w[1:] | map(unquote) end)[]
          | select($name != "export" or contains("="))
          | capture("^(?<n>[A-Za-z_][A-Za-z0-9_]*)(?<plain>=[^$]*$)?") | if .plain then .n else .n | twice end
        elif $w[0] | startswith("((") then $w[0] | names | twice
        elif $name == "let" then $w[1:][] | names | twice
        elif $name | IN("read", "mapfile", "readarray", "getopts", "unset", "printf") then
          $w[1:][] | select(test("^[A-Za-z_][A-Za-z0-9_]*$")) | twice
        # PowerShell's `$pr = 7`, and its `$pr += 1`, `$pr++` and `foreach ($pr in 1, 3)`.
        elif $w[0] | test("^\\$[A-Za-z_]") then
          ($w | join(" ") | capture("^\\$([Ee][Nn][Vv]:)?(?<n>[A-Za-z_][A-Za-z0-9_]*)(?<plain> ?= ?[^$ ][^$]*$)?"))
          | if .plain then .n else .n | twice end
        # `pr=1 bash -c '...'` sets it for that script alone.
        elif $name | shell_name then
          ($cmd[:($cmd | length) - ($w | length)][] | capture("^(?<n>[A-Za-z_][A-Za-z0-9_]*)=") | .n | twice),
          ($w | shell_script | select(. != null) | join_lines | strip_heredocs | given)
        else empty end
    end);

# $vars with each name that $given has more than once as a variable the
# guard can't know, since it reads a command once from top to bottom and a loop
# doesn't run that way. So is one that isn't in $vars yet, or the session's own
# would be read for it. PowerShell's names ignore case.
def known($given; $vars):
  def unknown: map({key: ., value: ("$" + .)}) | from_entries;
  $given | unknown + $vars + (group_by(ascii_downcase) | map(select(length > 1)[]) | unknown);

# A wrapper can supply the PR, host or repo at run time. Do not run it, or
# guess which PR to look up. A GraphQL node ID isn't a PR number either.
def merge_mutation: test("mergePullRequest|enablePullRequestAutoMerge");

def indirect($name; $words; $mutation):
  if $name == "gh" then
    # A mutation elsewhere in the pipeline matters only for an external body.
    $mutation and any($words[]; . == "api") and any($words[]; . == "graphql")
    and any($words[]; merge_mutation or test("^--input(=|$)|query=[@$]"))
  elif $name | IN("echo", "printf", "grep", "rg") then false
  elif $name == "xargs" and all($words[1:][];
      ([.] | command_name | . == "gh" or shell_name or startswith("$")) | not) then false
  elif $name | IN("eval", "alias", "cmd", "xargs") then
    ($words | join(" ")) as $text
    | ($text | merge_mutation or test("\\bpr\\s+(?:(?:-R|--repo)\\s+\\S+\\s+|-\\S+\\s+)*merge\\b")
       or (test("/pulls/[^/ ]+/merge\\b") and test("(-X|--method)[= ]?PUT\\b"; "i")))
  else any($words[1:] | pr_merge, api_merge; true) end;

def calls($given):
  commands({cd: "", lost: false, env: [], vars: {}};
    # Moving to the root keeps the same repo, even when that repo is unknown.
    if .word == "\"$(git rev-parse --show-toplevel)\"" then "."
    else (if .word | contains("$") then known($given; .vars) else .vars end) as $vars
    | .word | unquote | expand($vars) end)[],
  # commands treats a bare $name as a PowerShell assignment. Also check
  # it as a possible command, without expanding or running its value.
  (select(contains("$")) | items[] | .cmd // empty | unwrap(infinite)
   | select(.w[0] // "" | test("^\\$(env:)?[a-z_][a-z0-9_]*$"; "i")));

# Each merge as {args, repo, cd, lost, env}. The repo comes from a GH_REPO=
# in front of it or exported earlier in the command, since gh reads that
# variable too; a bare GH_REPO=x; isn't exported, so gh never sees it. env is
# every env word gh gets whose value is known, like GH_HOST. PATH stays out, since
# a Windows one would hide gh from the guard itself.
#
# A merge is one with its variables read either way, since one that can change
# may hold the word merge or the address. Read only from the last value given,
# its PR is unknown.
def merges($mutation):
  (if contains("$") or contains("export") then [given] else [] end) as $given
  | calls($given)
  | if (.w[:3] | map(unquote | ascii_downcase)) == ["cmd", "/c", "gh"] then .w = .w[2:] else . end
  | (.w | map(unquote)) as $words
  | ($words | command_name | ascii_downcase) as $name
  | if indirect($name; $words; $mutation) then {indirect: true}
    else select($name == "gh" or (.w | command_name) == "gh")
  | .vars as $set
  | (if any(.w[], .env[]; contains("$")) then known($given; $set) else $set end) as $vars
  | (.w[1:] | map(expand($vars))) as $w
  | (.w[1:] | map(expand($set))) as $last
  | ($w | map(unquote) | join(" ") | capture("(^| )--hostname[= ](?<host>\\S+)") // null) as $at
  | .env |= map(if test("^GH_(REPO|HOST)=") then expand($vars) else . end)
  | {args: first(($w | pr_merge, api_merge), ($last | pr_merge, api_merge | ["$"] + map(select(IN("-h", "--help", "--disable-auto")))),
                 ($w | map(unquote) | pr_merge, api_merge)), cd, lost,
     repo: ([.env[] | select(startswith("GH_REPO=")) | .[8:]] | last // ""),
     env: (.env | with_env([$at | values | "GH_HOST=" + .host]))} end;

# The PR a merge names and its repo, or null for --disable-auto, which turns
# auto-merge off, and --help, which merge nothing. A spare word that is still a
# variable can be a --repo, so then the PR is unknown.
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
    elif .pr == null or ($w | test("[$`]")) then .pr = $w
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
  fromjson | if type == "object" then . else error("no input") end
  | (.cwd // ""),
    (.tool_name as $tool | .tool_input.command // ""
     | if $tool == "PowerShell" then gsub("\\\\"; "/") else . end
     | merge_mutation as $mutation
     | join_lines | strip_heredocs | merges($mutation)
     | if .indirect then "indirect" else
       . as $merge | target | select(. != null)
     | if (.repo | test("[$`]")) or any($merge.env[]; test("^GH_HOST=.*[$`]"))
           or ($merge.lost and (.repo == "" or .pr == "") and (.pr | test("^https?://[^/]+/[^/]+/[^/]+/pull/[0-9]+") | not)) then "unknown-repo"
       else ($merge.env | map(select((test("[$`]") or startswith("PATH=")) | not))) as $env
       | "\($merge.cd)\u001f\(.pr)\u001f\(.repo)\u001f\($env | join("\u001e"))" end end),
    "end"
else
  fromjson
  | if (.files | type) != "array" or (.changedFiles | type) != "number" or
       .changedFiles != (.changedFiles | floor) or (.files | length) > .changedFiles or
       any(.files[]; (.path | type) != "string" or .path == "") then error("invalid files") else . end
  | (if (.files | length) < .changedFiles then "short \(.files | length) of \(.changedFiles) files" else empty end),
  (if any(.files[].path; test("(^|/)(decisions|standards)(/|\\.md$)"; "i") and
      (test("(^|/)README(\\.md)?$"; "i") | not)) then "record" else empty end),
  (.body | split("\n")
  | reduce (.[] | sub("\r$"; "")) as $line ({fence: null, hits: []};
      (($line | capture("^\\s{0,3}(?<f>```|~~~)")? | .f) // null) as $f
      | if .fence != null then (if $f == .fence then .fence = null else . end)
        elif $f != null then .fence = $f
        elif any(marks; . as $mark | $line | test($mark; "i")) then
          .release = ($mode == "report" and ($line | test("^\\s*(#{1,6}|\\*\\*)?\\s*release";"i")))
          | .hits += [$line | sub("^\\s+"; "") | .[0:80]]
        elif .release and ($line | test("^\\s*(#{1,6}\\s|\\*\\*)")) then .release = false
        elif .release and ($line | test("\\S")) then .hits += [$line | sub("^\\s+"; "")]
        else . end)
  | (if $mode == "report" then .hits else .hits[0:3] end)[], "end")
end
