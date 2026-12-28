# The program package-guard.sh runs on the hook's input. It prints one line per npm,
# npx, pnpm, pnpx, pnx, or yarn command that isn't `npm view`: its name and the folder it runs
# in, split by the unit separator (0x1f). One after a `cd` the parser can't
# read is left out, since it could be in any project.

include "shell-words";

# The script takes a list without the line `end` as cut off.
((.cwd // "" | gsub("\\\\"; "/")) as $cwd
| select($cwd != "")
| (.tool_name as $tool | .tool_input.command // ""
   # PowerShell escapes with a backtick, so a backslash there is a path separator.
   | if $tool == "PowerShell" then gsub("\\\\"; "/") else . end
   | join_lines | strip_heredocs)
| commands({cd: "", lost: false, env: [], vars: {}})[]
| (.w | command_name) as $name
| select(($name | IN("npm", "npx", "pnpm", "pnpx", "pnx", "yarn")) and (.lost | not) and ($name != "npm" or .w[1] != "view"))
| $name + "\u001f" + (if .cd == "" then $cwd else .cd | onto($cwd) end)), "end"
