# The program pipe-guard.sh runs on the hook's input. It prints the first test,
# lint, or type check piped into another command whose exit code the next step
# then acts on, or nothing. A pipe gives back its last command's code, so a failed
# check there reads as passed. The next step acts on it after && or ||, or when it
# prints $?.
#
# A pipe that only trims what is read is left alone, since the result is still on
# screen: over three days it was nearly 800 of the 6,000 such pipes that a wider
# rule stopped, and the sample read was all harmless (2026-12-22). A grep whose own
# answer is the point, like grep -q, is left alone too.

include "shell-words";

def past_flags: until(length == 0 or (.[0] | startswith("-") | not); .[1:]);

# A script named for the tests it is or runs, like photos.test.sh or run-tests.sh.
def test_script: test("(^|[./\\\\_-])tests?\\.sh$");

# Whether a command is a test run, a lint, or a type check, and not a question
# about the tool, like --version.
def is_check:
  (command_name) as $name | .[1:] as $args | ($args | map(select(startswith("-") | not) | unquote)) as $words
  | ($words[0] // "") as $first
  | if any($args[]; IN("--help", "-h", "--version", "--list", "--listTests", "--showConfig", "--collect-only", "--co", "--print-config", "--init", "-list"))
      or ($name | IN("tsc", "eslint")) and any($args[]; . == "-v") or $name == "vitest" and $first == "list" then false
    elif $name == "node" then any($args[]; . == "--test")
    elif $name | shell_name then $first | test_script
    elif $name | test_script then true
    elif $name | IN("vitest", "jest", "pytest", "mocha", "tsc", "eslint", "oxlint") then true
    elif $name == "biome" then $first | IN("check", "lint", "ci")
    elif $name == "prettier" then any($args[]; IN("--check", "-c"))
    elif $name == "playwright" then $first == "test"
    elif $name | IN("cargo", "go", "flutter", "dart") then $first | IN("test", "clippy", "vet", "analyze", "check")
    elif $name | IN("npm", "pnpm", "yarn", "bun") then
      ($args | past_flags | if .[0] // "" | IN("run", "exec", "dlx", "x") then .[1:] | past_flags else . end)
      | (.[0] // "" | unquote | test("^(test|tests|lint|typecheck|type-check|check|format:check)(:|$)")) or (length > 0 and is_check)
        or ($name == "bun" and .[0] == "fmt" and any(.[]; IN("--check", "-c")))
    elif $name | IN("npx", "pnpx", "pnx", "bunx") then $args | past_flags | length > 0 and is_check
    else false end;

# Whether the last command's own exit code is the point: grep -q, a search for
# anything but the summary, which is there whether the check passed or not, or a
# jq or awk that sets its code. "not ok", "fail 0", "all cases pass" and a path say
# one thing only, so they aren't the summary.
def answers:
  (command_name) as $name | .[1:] as $args
  | if $name | IN("grep", "egrep", "rg") then
      any($args[]; test("^(-[A-Za-z]*q|--quiet$|--silent$)")) or ($args | join(" ") | gsub("not ok|(ℹ )?fail 0|all [a-z -]*pass(ed)?|[^\\s|()]*/[^\\s|()]*"; ""; "i")
        | test("\\b(pass(ed|ing)?|ok)\\b|ℹ|(^| )-[a-zA-Z]*v"; "i") | not)
    elif $name == "jq" then any($args[]; test("^(-[A-Za-z]*e|--exit-status$)"))
    elif $name | IN("awk", "gawk") then any($args[]; test("\\bexit\\b"))
    else false end;

# The script takes an answer without the line `end` as cut off.
(select(.tool_name == "Bash")
| .tool_input.command // "" | select(test("pipefail|PIPESTATUS") | not)
| join_lines | strip_heredocs
| [items[] | select(.cmd) | {w: (.cmd | unwrap(infinite) | .w), raw: (.cmd | join(" ")), end}] as $all
| [range(0; $all | length) as $i
   | $all[$i] | select((.end | IN("|", "|&")) and (.w | length > 0 and is_check))
   | .raw as $check
   | first(range($i + 1; $all | length) | select($all[.].end | IN("|", "|&") | not)) as $last
   | $all[$last] as $end | $all[$last + 1] as $next
   | select($next != null and ($end.w | answers | not))
   | select(if $end.end | IN("&&", "||") then $next.w[0] // "" | IN("true", ":") | not
            else ($end.end | IN(";", "\n")) and ($next.raw | test("\\$\\?|\\$\\{\\?\\}")) end)
   | $check | .[0:120]]
| first // empty), "end"
