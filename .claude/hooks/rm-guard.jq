# The program rm-guard.sh runs on the hook's input. It prints each delete target
# Claude Code stops at a permission prompt, even in auto mode, one per line. Each
# form was tried against that check, and so were the 3,500 commands of a week that
# hold a delete (Claude Code 2.1.358 on Windows, 2026-12-25). rm-guard.ask.mjs
# tries them on the installed version. It asks about:
# - an unguarded variable with nothing after its slash, or a *, ?, [, {, $(...) or
#   another variable right after it, like $DIR/, "$DIR"/*.txt and $DIR/$name
# - a bare * or */, and a/*/
# - a/* in a command with a cd, unless the command is one && chain that starts
#   with a cd to a full path
# - a full Windows path with .. in it
# It doesn't read a function's body, unless the function sets the variable, nor
# into a case. What runs there passes here: $DIR/name, $DIR/a*, $DIR/a/$name, a
# guarded variable like "${DIR:?}"/*, and a variable it can follow. It follows one
# set to a plain path in the command's first statements, until something it can't
# read, like a pipe, a subshell, $(...) or a loop, comes before the delete.
#
# It prints only `body` for a delete in a function's body, a case, or a subshell in a
# loop that also starts a shell and has a flag with a c in it, like
# f() { bash x.sh; grep -c a b; rm x; }. Claude Code can't read those, so it takes
# the two for a shell -c script (2.1.358, 70 forms, 2026-12-25).
#
# It prints only $$ when the command holds $${ or $$( where Claude Code can't tell
# how a shell reads it, and so asks in case it hides a delete. 2.1.357 still needs
# this (about 130 forms tried on Windows, 2026-12-22). When a newer version runs
# `echo "a $${HOME}"` in auto mode without asking, take out `unreadable`, its lines
# in rm-guard.sh and its gate in guards.sh.

# It prints only `between` for a delete, whatever its path, with one shell -c script
# before it and another after it that runs a program named by a variable, like
# bash -c "echo hi" && rm -f /tmp/x; bash -c "\"\$REPO/try.sh\" down". Claude Code
# can't read that script, looks for a delete by its text, and takes this one for a
# part of it. With the delete first or last, or in a command of its own, it runs
# (2.1.357, 35 forms, 2026-12-22).

include "shell-words";

def assignment: capture("^(?<n>[A-Za-z_][A-Za-z0-9_]*)=(?<v>.*)$"; "s");

# A word without what a shell takes as plain text: '...' and an escaped character.
def live: gsub("\\\\.|'[^']*'"; ""; "s");

# The variables whose values Claude Code follows: the ones the first statements set,
# one each or several after export, to plain text, $HOME or one of these.
def followed:
  reduce .[] as $it ({known: {}, on: true};
    if .on | not then . else
      ($it.cmd // []) as $cmd
      | ($cmd[0] // "" | IN("export", "declare", "readonly")) as $export
      | [$cmd[(if $export then 1 else 0 end):][] | (assignment // null)] as $sets
      | if ($sets | length) == 0 or any($sets[]; . == null) or ($export | not) and ($sets | length) > 1 or ($it.end | IN("|", "|&", "&"))
        then .on = false
        else reduce $sets[] as $one (.;
          (.known + {HOME: true}) as $from
          | ($one.v | gsub("[\"']"; "") | gsub("\\$(?<n>[A-Za-z_][A-Za-z0-9_]*)"; if $from[.n] then "x" else "$" end)
              | . != "" and (test("^~|[$`]") | not)) as $plain
          | .known[$one.n] = $plain | if $plain then . else .on = false end) end end)
  | .known;

# What each statement is inside of: "fn" or "sub" for a function's body in { or (,
# "{", "(", "for", "while" or "case". And the variables its function set before it.
def places:
  [foreach .[] as $it ({in: [], loop: "for", last: null, empty: false, set: []};
    .was = {in, set}
    | (.last == ")" and .empty) as $def
    | (if $it.paren == "(" then .in += [if $def then "sub" else "(" end]
       elif $it.paren == ")" then (if .in[-1] | IN("(", "sub") then .in |= .[:-1] else . end)
       elif $it.kw == "{" then .in += [if $def then "fn" else "{" end]
       elif $it.kw == "do" then .in += [.loop]
       elif $it.kw | IN("for", "while", "until", "select") then .loop = (if $it.kw == "for" then "for" else "while" end)
       elif $it.kw | IN("}", "done", "esac") then .in |= .[:-1]
       elif $it.cmd[0]? == "case" then .in += ["case"]
       else .set += [$it.cmd // [] | .[] | assignment | .n] end)
    | (if $def and ($it.paren == "(" or $it.kw == "{") then .set = [] else . end)
    | .empty = ($it.paren == ")" and .last == "(") | .last = $it.paren;
    .was + {next: .in})];

def in_fn: index("fn") or index("sub");
# A case, or a subshell in a loop, which it doesn't read.
def unseen: index("case") or (index("(") and (index("for") or index("while")));

# Where it loses track of the variables: before a delete that comes after `first`, and
# before any that comes ahead of `last`. A `for` counts only when its variable is used.
def losses:
  def unread: .cmd // [] | any(.[]; (test("^[A-Za-z_][A-Za-z0-9_]*=") | not) and (live | test("\\$\\((?!\\()|`|\\$\\{[A-Za-z_][A-Za-z0-9_]*[%#/^,]|\\$\\?")));
  . as $all
  | ([range(length) | select($all[.].kw == "for") | $all[. + 1].cmd[0]? // empty]) as $loops
  | (($loops | length) == 0 or any($all[] | .cmd // [] | .[] | live | match("\\$\\{?([A-Za-z_][A-Za-z0-9_]*)"; "g").captures[0].string; . as $n | $loops | index($n))) as $used
  | {first: (first(range(length) | select($all[.] | .paren or unread or (.end // "" | IN("|", "|&", "&")) or (.kw // "" | IN("{", "esac")) or (.kw == "done" and $used))) // infinite),
     last: (last(range(length) | select($all[.] | .paren or unread)) // -1)};

# Whether the body the delete at $i is in also starts a shell and has a -c flag.
# $at is what `places` says.
def shell_and_c($at; $i):
  def read: in_fn or unseen | not;
  . as $all
  | (last(range($i) | select(($at[.].in | read) and ($at[.].next | read | not))) // 0) as $from
  | ($at[$from].next | length) as $depth
  | (first(range($i; $all | length) | select(($at[.].next | length) < $depth)) // ($all | length)) as $to
  | [$all[$from:$to][] | .cmd // [] | .[] | unquote] as $words
  | any($words[]; shell_name) and any($words[]; test("^-[A-Za-z]*c[A-Za-z]*$"));

# One && chain that starts with a cd to a full path, which it follows.
def one_chain:
  all(.[]; .cmd and (.end | IN("&&", "")))
  and (.[0].cmd | length == 2 and .[0] == "cd" and (.[1] | test("^[\"']?([A-Za-z]:/|/(?![A-Za-z]/))[^$`]*$")));

# Git Bash resolves RM to rm. Match only the program word, including quoted
# paths. Help and version requests do nothing. After -- they are filenames.
def deletion_exe:
  (.[0] // "" | test("^(?<q>['\"]?)(.*[/\\\\])?rm(dir)?(\\.exe)?\\k<q>\\z"; "i"))
  and ((first(.[1:][] | unquote | select(IN("--", "--help", "--version"))) // "--") == "--");

# The targets it asks about in a script, and in a shell's -c script. $outer names the
# variables set around it. It doesn't look into a heredoc a shell reads.
def asked($outer; $executables):
  # command_name only drops a path and .exe. Also look for mixed-case executables.
  # A -c argument, even on a non-shell, can gain one through unquote.
  # Heredoc markers are excluded below. Check each script after joining
  # lines and stripping heredocs, and only after unreadable and between.
  ($executables and test("rm"; "i")) as $has_exe
  | select($has_exe or contains("rm") or test("-[A-Za-z]*c"))
  | . as $text
  | items(true) as $all
  | [range($all | length) as $i
     | ($all[$i].cmd // empty | unwrap(infinite).w) as $w
     | if $ARGS.named.mode != "exe" and ($w | command_name | IN("rm", "rmdir")) then {i: $i, w: $w}
       else
         (select($has_exe and ($w | deletion_exe)) | {i: $i, w: $w, exe: true}),
         # Keep the old -c checks. Only extend them to new spellings in a
         # real shell script, never a pattern such as grep -c 'rm.exe *'.
         ($w | select(any(.[]; startswith("__HD__")) | not) | shell_script | select(. != null)
          | {script: ., exe: ($executables and ($w[0] // "" | unquote | ascii_downcase | shell_name))}
          | select($ARGS.named.mode != "exe" or .exe))
       end] as $found
  | select($found | length > 0)
  | ($all | followed) as $known
  | ($all | places) as $places
  | ($all | losses) as $losses
  | [$all[] | .cmd // [] | .[] | assignment | .n] as $set
  | [$all[] | .cmd // [] | .[] | unquote] as $words
  # Only then can a body hold both, and most commands don't.
  | (any($words[]; shell_name) and any($words[]; test("^-[A-Za-z]*c[A-Za-z]*$"))) as $both
  | any($all[]; .cmd // [] | unwrap(infinite).w | command_name | IN("cd", "pushd")) as $moves
  | ($all | one_chain) as $chain
  # A file named by a bare variable, as in `ls > $DIR/list`.
  | ($text | gsub("\\\\.|'[^']*'|\"([^\"\\\\]|\\\\.)*\"|(?<a>^|\\s)#[^\n]*"; " "; "s") | test(">\\s*\\$[A-Za-z_{]")) as $writes
  # One answer for each body is enough.
  | (if $both then first($found[] | select(.w) | .i as $i | select($places[$i].in | in_fn or unseen) | select($all | shell_and_c($places; $i)) | "body") else empty end),
    ($found[]
      | .exe as $exe
      | if .script then .script | join_lines | strip_heredocs | asked($outer + $set; $exe)
        else
          .i as $i
          | $places[$i] as $at
          | select($at.in | unseen | not)
          | ($at.in | in_fn) as $fn
          | ($writes or $losses.first < $i or $losses.last > $i) as $lost
          | .w[1:][] | select(startswith("-") or startswith("'") | not)
          | select($exe and test("^\"[^\"$]*\\*[^\"$]*\"$") | not)
          | . as $target | gsub("\""; "")
          | ([capture("^\\$\\{?(?<n>[A-Za-z_][A-Za-z0-9_]*)\\}?/+(?<next>$|[*?\\[{]|\\$)(\\{?(?<then>[A-Za-z_][A-Za-z0-9_]*))?")] | first) as $var
          | select(
              if $var then
                if $outer | index($var.n) then false
                elif $fn then $at.set | index($var.n)
                elif $known[$var.n] and ($lost or any($all[:$i][]; .cmd // [] | (.[0] // "" | IN("read", "unset")) and index($var.n)) | not) then
                  $var.next == "{" or ($var.next == "$" and $var.then != null and ($set | index($var.then) | not))
                else true end
              else
                test("^(\\./+)*\\*/*$")
                or test("^[A-Za-z0-9_.-][A-Za-z0-9_./-]*/\\*/+$")
                or test("^([A-Za-z]:|/[A-Za-z])/(.*/)?\\.\\.(/|$)")
                or ($moves and ($fn | not) and ($at.in | index("for") | not) and ($text | length) <= 9000
                    and test("^[A-Za-z0-9_.-][A-Za-z0-9_./-]*/\\*$") and ($chain | not))
              end)
          | $target end);

# Claude Code reads past the text only in single quotes or a quoted heredoc, and
# only beside plain commands like these, with no backslash, assignment, loop, glob,
# $? or $(...) anywhere outside the single quotes. Another command it may know is
# stopped here too, which costs a rewrite and never a prompt. A double-quoted
# string it can't read past becomes a parenthesis, which stops below. Past 10,000
# characters it doesn't look for the text at all.
def unreadable:
  length <= 10000 and test("\\$\\$[{(]") and (
    gsub("<<-?[ \t]*(?<q>['\"])(?<tag>[A-Za-z_][A-Za-z0-9_]*)\\k<q>(?<rest>[^\n]*)\n([^\n]*\n)*?[ \t]*\\k<tag>(?=\n|$)"; .rest)
    | gsub("'[^']*'|\"([^\"\\\\`$]|\\$\\{[A-Za-z_][A-Za-z0-9_]*\\}|\\$(?![({$?]))*\"|(?<open>\"([^\"\\\\]|\\\\.)*\")"; if .open then "(" else "Q" end)
    | gsub("[12]?>&[12]"; "")
    | test("\\$\\$[{(]|\\$Q|<<|[\\\\`(){}*?\\[]") or
      any(splits("[;&|\n]+") | select(test("\\S"));
        test("^\\s*(cat|cd|cp|echo|grep|head|jq|ls|mkdir|node|pwd|python3?|tail|touch|true|wc)(\\s|$)") | not));

def between:
  "(^|[\\s/;&|(])(ba|z|da|k)?sh(\\.exe)?\\s+(-\\S+\\s+)*-[A-Za-z]*c\\s+" as $script
  | ($script + "[\"'][\\s\\S]*[;&|(\n]\\s*") as $before
  | ("\\s[\\s\\S]*" + $script + "\"(([^\"\\\\]|\\\\.)*[;&|(\n])?\\s*(\\\\\")?\\\\\\$") as $after
  # Keep the old text check. For new spellings, rule out an example in a message.
  | test($before + "(?i:rm(dir)?(\\.exe)?)" + $after)
    and (test($before + "rm(dir)?" + $after) or any(items[].cmd // empty | unwrap(infinite).w; deletion_exe));

# The script takes an answer without the line `end` as cut off.
(select(.tool_name == "Bash")
| .tool_input.command // ""
| if unreadable then "$$" else
  join_lines | strip_heredocs
| if between then "between" else
  asked([]; true)
  end end), "end"
