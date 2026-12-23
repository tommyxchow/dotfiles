# The program rm-guard.sh runs on the hook's input. It prints each delete target
# Claude Code stops at a permission prompt, even in auto mode, one per line. Each
# form was tried against that check (Claude Code 2.1.356, 2026-12-22):
# - an unguarded variable with nothing after its slash, or only a *, a {list}, or
#   another variable, like $DIR/, "$DIR"/*, $DIR/{a,b} and $DIR/$name
# - a bare *
# What passes there passes here: $DIR/name, $DIR/*.txt, $DIR/a/$name, and any of
# the above with each variable guarded, like "${DIR:?}/${name:?}".

include "shell-words";

select(.tool_name == "Bash")
| .tool_input.command // "" | join_lines | strip_heredocs
| commands({cd: "", lost: false, env: [], vars: {}})[]
| select(.w | command_name | IN("rm", "rmdir"))
| .w[1:][]
| select(startswith("-") or startswith("'") | not)
| select(gsub("\""; "")
    | . == "*" or test("^(\\$[A-Za-z_][A-Za-z0-9_]*|\\$\\{[A-Za-z_][A-Za-z0-9_]*\\})/+($|\\*/*$|\\{|\\$[A-Za-z_{])"))
