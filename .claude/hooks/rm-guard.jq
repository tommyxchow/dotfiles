# The program rm-guard.sh runs on the hook's input. It prints each delete target
# Claude Code stops at a permission prompt, even in auto mode, one per line. Each
# form was tried against that check (Claude Code 2.1.356, 2026-12-22):
# - an unguarded variable with nothing after its slash, or only a *, a {list}, or
#   another variable, like $DIR/, "$DIR"/*, $DIR/{a,b} and $DIR/$name
# - a bare *
# What passes there passes here: $DIR/name, $DIR/*.txt, $DIR/a/$name, and any of
# the above with each variable guarded, like "${DIR:?}/${name:?}".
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

# Claude Code reads past the text only in single quotes or a quoted heredoc, and
# only beside plain commands like these, with no backslash, assignment, loop, glob,
# $? or $(...) anywhere outside the single quotes. Another command it may know is
# stopped here too, which costs a rewrite and never a prompt. A double-quoted
# string it can't read past becomes a parenthesis, which stops below.
def unreadable:
  test("\\$\\$[{(]") and (
    gsub("<<-?[ \t]*(?<q>['\"])(?<tag>[A-Za-z_][A-Za-z0-9_]*)\\k<q>(?<rest>[^\n]*)\n([^\n]*\n)*?[ \t]*\\k<tag>(?=\n|$)"; .rest)
    | gsub("'[^']*'|\"([^\"\\\\`$]|\\$\\{[A-Za-z_][A-Za-z0-9_]*\\}|\\$(?![({$?]))*\"|(?<open>\"([^\"\\\\]|\\\\.)*\")"; if .open then "(" else "Q" end)
    | gsub("[12]?>&[12]"; "")
    | test("\\$\\$[{(]|\\$Q|<<|[\\\\`(){}*?\\[]") or
      any(splits("[;&|\n]+") | select(test("\\S"));
        test("^\\s*(cat|cd|cp|echo|grep|head|jq|ls|mkdir|node|pwd|python3?|tail|touch|true|wc)(\\s|$)") | not));

def between:
  "(^|[\\s/;&|(])(ba|z|da|k)?sh(\\.exe)?\\s+(-\\S+\\s+)*-[A-Za-z]*c\\s+" as $script
  | test($script + "[\"'][\\s\\S]*[;&|(\n]\\s*rm(dir)?\\s[\\s\\S]*" + $script + "\"(([^\"\\\\]|\\\\.)*[;&|(\n])?\\s*(\\\\\")?\\\\\\$");

select(.tool_name == "Bash")
| .tool_input.command // ""
| if unreadable then "$$" else
  join_lines | strip_heredocs
| if between then "between" else
  commands({cd: "", lost: false, env: [], vars: {}})[]
| select(.w | command_name | IN("rm", "rmdir"))
| .w[1:][]
| select(startswith("-") or startswith("'") | not)
| select(gsub("\""; "")
    | . == "*" or test("^(\\$[A-Za-z_][A-Za-z0-9_]*|\\$\\{[A-Za-z_][A-Za-z0-9_]*\\})/+($|\\*/*$|\\{|\\$[A-Za-z_{])"))
  end end
