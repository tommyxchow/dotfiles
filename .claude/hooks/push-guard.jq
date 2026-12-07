# The program push-guard.sh runs on the hook's input. It prints the session's
# folder, then one line per `git push` that might publish a branch by name,
# its fields split by the unit separator (0x1f), since a tab would collapse:
# the folder a `cd` before it named, its `-C` folder, its remote, and what it
# pushes as a tab-separated list. Each item is a kind and a destination split
# by the record separator (0x1e). The kind is `bare` for a push with no
# refspec, `all` for --all, --branches, --mirror, `:`, or a glob, `head` for
# HEAD or @, or `name:<branch>`; the destination is the branch it lands on, or
# empty when that is the current branch. A push that can't publish a branch
# by name prints nothing: --dry-run, --delete, --tags alone, or one whose
# every source is a sha, a variable, a tag, or empty (a delete).

include "shell-words";

def branch: ltrimstr("refs/heads/");

# What one refspec pushes from and where it lands, or null when its source
# isn't a local branch. A suffix like `main~1` or `main^` still publishes
# that branch's commits.
def source:
  unquote | ltrimstr("+")
  | (if contains(":") then split(":") | [.[0], (.[1:] | join(":"))] else [., null] end) as [$src, $dest]
  | ($src | sub("[~^][0-9~^]*$"; "")) as $from
  | if $src == "" and ($dest // "") == "" then {kind: "all", dest: ""}
    elif $src == "" or ($src | test("[$`]")) or ($from | test("^[0-9a-fA-F]{7,40}$")) or ($src | startswith("refs/tags/")) then null
    elif $src | contains("*") then {kind: "all", dest: ""}
    elif $from == "HEAD" or $from == "@" then {kind: "head", dest: ($dest // "" | branch)}
    else {kind: ("name:" + ($from | branch)), dest: ($dest // $from | branch)} end;

# What one push's arguments publish by name, as {remote, sources}, or null.
def pushed:
  reduce .[] as $w ({skip: false, end: false, remote: null, specs: [], all: false, tags: false, off: false};
    if .skip then .skip = false
    elif .end or ($w | startswith("-") | not) then
      if .remote == null then .remote = ($w | unquote) else .specs += [$w] end
    elif $w == "--" then .end = true
    elif $w | IN("--dry-run", "--delete") then .off = true
    elif $w | IN("--all", "--branches", "--mirror") then .all = true
    elif $w == "--tags" then .tags = true
    elif $w | IN("-o", "--push-option", "--repo", "--receive-pack", "--exec") then .skip = true
    elif $w | test("^-[A-Za-z]+$") then (if $w | test("[nd]") then .off = true else . end)
    else . end)
  | (.remote // "origin") as $remote
  | if .off then null
    elif .all then {remote: $remote, sources: [{kind: "all", dest: ""}]}
    elif (.specs | length) == 0 then (if .tags then null else {remote: $remote, sources: [{kind: "bare", dest: ""}]} end)
    else [.specs[] | source | select(. != null)]
      | if length == 0 then null else {remote: $remote, sources: .} end end;

# git's own options before the subcommand, up to the next -C.
def global_options:
  until(length == 0 or (.[0] | startswith("-") | not) or .[0] == "-C";
    if .[0] | IN("-c", "--git-dir", "--work-tree", "--namespace") then .[2:] else .[1:] end);

# A folder read on top of $base, the way cd and -C read a relative one.
def onto($base): if $base == "" or test("^(/|~|[A-Za-z]:)") then . else $base + "/" + . end;

# Every push in a command, tracking the folder the `cd`s before it lead to.
# A `cd` inside a subshell ends with it, and `popd` undoes `pushd`. A shell's
# `-c` script or a heredoc a shell reads is searched the same way.
def pushes($cd):
  reduce (items(true)[] | select(.cmd or .paren)) as $it ({cd: $cd, saved: [], pushed: [], out: []};
    if $it.paren == "(" then .saved += [.cd]
    elif $it.paren == ")" then (if (.saved | length) > 0 then .cd = .saved[-1] | .saved |= .[:-1] else . end)
    else
      ($it.cmd | unwrap(infinite) | .w) as $w
      | ($w | command_name) as $name
      | ($w[1:] | map(select(startswith("-") | not)) | .[0] // "~" | unquote) as $to
      | if $name | IN("cd", "Set-Location", "sl", "chdir") then .cd as $here | .cd = ($to | onto($here))
        elif $name | IN("pushd", "Push-Location") then .cd as $here | .pushed += [$here] | .cd = ($to | onto($here))
        elif $name | IN("popd", "Pop-Location") then (if (.pushed | length) > 0 then .cd = .pushed[-1] | .pushed |= .[:-1] else . end)
        elif $name == "git" then
          # Each -C applies on top of the one before it, the way git reads them.
          ({dir: "", rest: ($w[1:] | global_options)} | until(.rest[0] != "-C";
              (.rest[1] // "" | unquote) as $d
              | .dir as $before | .dir = ($d | onto($before))
              | .rest = (.rest[2:] | global_options))) as $g
          | if $g.rest[0] == "push" then
              ($g.rest[1:] | pushed) as $p
              | if $p == null then .
                else .out += ["\(.cd)\u001f\($g.dir)\u001f\($p.remote)\u001f\($p.sources | map(.kind + "\u001e" + .dest) | join("\t"))"] end
            else . end
        elif $name | shell_name then
          .cd as $here
          | .out += [$w | shell_script | select(. != null) | join_lines | strip_heredocs | pushes($here)[]]
        else . end
    end)
  | .out;

# PowerShell escapes with a backtick, so a backslash there is a path
# separator, which the bash parsing would read as an escape.
(.cwd // ""),
(.tool_name as $tool | .tool_input.command // ""
  | if $tool == "PowerShell" then gsub("\\\\"; "/") else . end
  | join_lines | strip_heredocs | pushes("")[])
