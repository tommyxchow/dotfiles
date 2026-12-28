# The program window-guard.sh runs on the hook's input. It prints the first
# `herdr-app do` command that would reach the person's own window, or nothing. A
# private window is one HERDR_APP_HOME names, in front of the command, exported
# before it, or in the session's own environment. A command it can't read, like
# one in a variable, or one after another script was sourced, gets through.

include "shell-words";

# The commands a worker has a reason to run there: they list a doc, mark one, or
# open the one the person asked to see, or put a reply on a comment there.
def allowed: test("^tc-docs\\.(wait|read|open|mark-read|mark-done|reply)(=|$)");

# The script takes an answer without the line `end` as cut off.
((.tool_name as $tool | .tool_input.command // ""
  | if $tool == "PowerShell" then gsub("\\\\"; "/") else . end
  | join_lines | strip_heredocs)
| select(($ENV.HERDR_APP_HOME // "") == "")
| [commands({cd: "", lost: false, env: [], vars: {}})[]]
| (map(.w[0] // "" | IN(".", "source", "eval")) | index(true) // length) as $known
| .[:$known]
| map(select((.w[:1] | map(unquote) | command_name) == "herdr-app" and .w[1] == "do" and (.w | index("--help") | not))
    | select(any(.env[]; test("^HERDR_APP_HOME=.")) or (.vars | has("HERDR_APP_HOME")) | not)
    | .w[2] // "" | unquote
    | select(test("^[a-z]") and (allowed | not)))
| first // empty), "end"
