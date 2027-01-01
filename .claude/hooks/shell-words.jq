# Shell parsing shared by the Bash guards, read with `include "shell-words"`
# and jq's -L pointed at this folder. It turns a command into simple commands
# (word lists) and the keywords between them. Quoted text stays inside its
# word, a heredoc body is dropped unless a shell reads it, and comments and
# redirections go, so text that only mentions a command never runs as one.

def join_lines: gsub("\\\\\r?\n"; " ");

def duration:
  if test("^([0-9]+(\\.[0-9]*)?|\\.[0-9]+)[smhd]?$") then
    capture("^(?<n>[0-9.]+)(?<u>[smhd]?)$")
    | (.n | tonumber) * {"": 1, "s": 1, "m": 60, "h": 3600, "d": 86400}[.u]
  elif . == "infinity" or . == "inf" then infinite
  else null end;

def unquote:
  if test("^'[^']*'$") then .[1:-1]
  elif test("^\"([^\"\\\\]|\\\\.)*\"$") then .[1:-1] | gsub("\\\\(?<c>[\"\\\\$`])"; .c)
  else gsub("['\"]"; "") | gsub("\\\\(?<c>.)"; .c) end;

def shell_name: test("(^|[/\\\\])(ba|z|da|k)?sh(\\.exe)?$");

# The first command word of the last command in a stretch of text, past any
# VAR=value and wrappers like timeout, to tell whether a shell reads a heredoc.
def last_command_word:
  [splits("[;&|(`\n]")] | last // "" | [splits("\\s+") | select(length > 0)]
  | until(length == 0 or (.[0] | test("^[A-Za-z_][A-Za-z0-9_]*=|^(g?timeout|env|command|exec|nohup|time|sudo)$|^-|^[0-9.]+[smhd]?$") | not); .[1:])
  | .[0] // "";

# A heredoc body is data unless a shell reads it. The body a shell reads comes
# back as one word, __HD__ and the body in base64, which that shell then runs.
def strip_heredocs:
  (first(match("(?<!<)<<-?[ \t]*\\\\?(?<q>['\"]?)(?<tag>[A-Za-z_][A-Za-z0-9_]*)\\k<q>(?<rest>[^\n]*)\n(?<body>([^\n]*\n)*?)[ \t]*\\k<tag>(?=[\\s);&|]|$)")) // null) as $m
  | if $m == null then .
    else .[0:$m.offset] as $before
      | ($m.captures | map(select(.name != null) | {key: .name, value: .string}) | from_entries) as $c
      | $before
        + (if ($before | last_command_word | shell_name) then " __HD__" + ($c.body | @base64) + " " else " " end)
        + $c.rest + (if $c.rest | test("\\|\\s*(\\S*/)?(ba|z|da)?sh(\\s+-\\S+)*\\s*$") then " __HD__" + ($c.body | @base64) else "" end) + "\n" + (.[$m.offset + $m.length:] | strip_heredocs)
    end;

def tokens:
  [match("(?<comment>#[^\n]*)|(?<arith>\\(\\(([^()]|\\(([^()]|\\([^()]*\\))*\\))*\\)\\))|(?<redir>[0-9]*(<<<|<<-?|&>>|&>|>>|>&|<&|>\\||<>|>|<))|(?<op>&&|\\|\\||;;&?|;&|\\|&|[;&|()\n])|(?<word>([^\\s;&|()<>'\"`\\\\$]|\\\\.|'[^']*'|\"([^\"\\\\$`]|\\\\.|\\$\\(([^()]|\\(([^()]|\\([^()]*\\))*\\))*\\)|`([^`\\\\]|\\\\.)*`|\\$)*\"|\\$\\{[^}]*\\}|\\$\\(([^()]|\\(([^()]|\\([^()]*\\))*\\))*\\)|`[^`]*`|\\$)+)"; "g")
   | .captures | map(select(.name != null and .string != null)) | first
   | {k: .name, v: .string}];

# Simple commands with the operator that ended each, and the loop keywords.
# items(true) also marks where each subshell opens and closes, as
# {paren: "("} and {paren: ")"}, so a `cd` inside one can be scoped to it.
def items($parens):
  reduce (tokens[]) as $t ({out: [], cmd: [], skip: false};
    if $t.k == "comment" then .
    elif $t.k == "redir" then .skip = true
    elif $t.k == "op" then
      .skip = false
      | if (.cmd | length) > 0 then .out += [{cmd: .cmd, end: $t.v}] | .cmd = []
        elif $t.v == "&" then .out += [{bg: true}]
        else . end
      | if $parens and ($t.v == "(" or $t.v == ")") then .out += [{paren: $t.v}] else . end
    elif .skip then .skip = false
    elif $t.k == "arith" and (.cmd | length) == 0 and (.out[-1].kw == "for") then .out += [{forarith: $t.v}]
    elif (.cmd | length) == 0 and ($t.v | IN("for", "while", "until", "do", "done", "if", "then", "else", "elif", "fi", "{", "}", "!", "time", "esac", "select")) then .out += [{kw: $t.v}]
    else .cmd += [$t.v] end)
  | if (.cmd | length) > 0 then .out + [{cmd: .cmd, end: ""}] else .out end;

def items: items(false);

# A command's words past any VAR=value and wrappers like env or nohup, with
# the smallest `timeout` around it as {cap} in seconds.
def unwrap($cap):
  if length == 0 then {w: ., cap: $cap}
  elif .[0] | test("^[A-Za-z_][A-Za-z0-9_]*(\\[[^]]*\\])?\\+?=") then .[1:] | unwrap($cap)
  elif .[0] | test("^g?timeout$") then
    .[1:] | until(length == 0 or (.[0] | test("^-") | not); if .[0] | IN("-s", "-k", "--signal", "--kill-after") then .[2:] else .[1:] end)
    | ((.[0] // "") | unquote | duration) as $d
    | .[1:] | unwrap(if $d != null and $d > 0 then [$cap, $d] | min else $cap end)
  # `command -v npm` only asks whether npm is there.
  elif .[0] == "command" and (.[1] // "" | test("^-p?[vV]")) then {w: ., cap: $cap}
  elif .[0] | IN("env", "command", "exec", "nohup", "time", "builtin", "sudo") then
    .[1:] | until(length == 0 or (.[0] | test("^-") | not); if .[0] | IN("-u", "--unset") then .[2:] else .[1:] end) | unwrap($cap)
  else {w: ., cap: $cap} end;

def command_name: .[0] // "" | sub("^.*[/\\\\]"; "") | sub("\\.exe$"; "");

# The script a shell command runs from `-c` or a heredoc, or null.
def shell_script:
  . as $w
  | ([range(1; length) | select($w[.] | test("^-[A-Za-z]*c[A-Za-z]*$"))] | first) as $i
  | if $i != null then ($w[$i + 1] // "" | unquote)
    else [.[] | select(startswith("__HD__"))] | first | if . == null then null else .[6:] | @base64d end end;

# A folder read on top of $base, the way cd and git -C read a relative one.
def onto($base): if $base == "" or test("^(/|~|[A-Za-z]:)") then . else $base + "/" + . end;

# An env word, NAME=value, with its quotes taken off. A value the guard can't
# know still holds its $ or backtick.
def env_word:
  capture("^(?<name>[A-Za-z_][A-Za-z0-9_]*)=(?<value>.*)$") | "\(.name)=\(.value | unquote)";

# Env words added on top of a list, a later NAME= replacing an earlier one.
def with_env($words):
  reduce $words[] as $e (.; ($e | sub("=.*$"; "")) as $n | map(select(sub("=.*$"; "") != $n)) + [$e]);

# A word with the variables whose values are known filled in, from the ones the
# command set, then the session's environment, like $HOME. $env:NAME is
# PowerShell's way to write one. Its names ignore case, so one that matches only
# that way is used last. The rest stay as written.
def expand($vars):
  gsub("\\$(?:\\{(?<a>[A-Za-z_][A-Za-z0-9_]*)\\}|[Ee][Nn][Vv]:(?<b>[A-Za-z_][A-Za-z0-9_]*)|(?<c>[A-Za-z_][A-Za-z0-9_]*))";
    (.a // .b // .c) as $n
    | $vars[$n] // ($ENV[$n] // (.b | values | $ENV[ascii_upcase]) | values | gsub("\\\\"; "/"))
      // first($vars | to_entries[] | select((.key | ascii_downcase) == ($n | ascii_downcase)) | .value) // "$" + $n);

# The variables a command has set, with these NAME=value words on top. A value
# that can't be known stays written with its $, so it never reads as a folder.
def set_vars($words):
  reduce $words[] as $e (.; . as $vars | ($e | capture("^(?<n>\\w+)=(?<v>.*)$")) as $c | .[$c.n] = ($c.v | expand($vars)));

# Every simple command in a script as {w, cd, lost, env, vars}: its words past any
# env words and wrappers, the folder the `cd`s before it lead to (empty for the
# session's), whether one of those went somewhere the guard can't read, like an
# unknown variable or `cd -`, the env words in front of it or exported before
# it, and the variables set before it.
# A `cd` or export inside a subshell ends with it, and `popd` undoes `pushd`. A
# shell's `-c` script or a heredoc a shell reads is walked the same way.
# $start is {cd, lost, env, vars}. A guard can read a folder or exported
# variable more strictly than just taking the last assignment.
def commands($start; read_target):
  reduce (items(true)[] | select(.cmd or .paren)) as $it ($start + {saved: [], pushed: [], out: []};
    if $it.paren == "(" then .saved += [{cd, lost, env, vars}]
    elif $it.paren == ")" then (if (.saved | length) > 0 then . + .saved[-1] | .saved |= .[:-1] else . end)
    else
      $it.cmd as $cmd
      | ($cmd | unwrap(infinite) | .w) as $w
      | .vars as $vars
      | [$cmd[0:(($cmd | length) - ($w | length))][] | env_word] as $set
      | (.env | with_env($set)) as $env
      | ($w | command_name) as $name
      | ($w[1:] | map(select(. == "-" or (startswith("-") | not))) | .[0] // "~") as $word
      | ({word: $word, vars: $vars} | read_target) as $to
      | {cd, lost} as $here
      | (if ($to | test("[$`]")) or $to == "-" then {cd, lost: true}
         else {cd: ($to | onto($here.cd)), lost: (.lost and ($to | test("^(/|~|[A-Za-z]:)") | not))} end) as $next
      | ($name | ascii_downcase) as $move
      | if $move | IN("cd", "set-location", "sl", "chdir") then . + $next
        elif $move | IN("pushd", "push-location") then .pushed += [$here] | . + $next
        elif $move | IN("popd", "pop-location") then (if (.pushed | length) > 0 then . + .pushed[-1] | .pushed |= .[:-1] else . end)
        elif $name == "export" then
          [$w[1:][] | env_word] as $new
          | [$w[1:][] | unquote | select(test("^[A-Za-z_][A-Za-z0-9_]*$") and $vars[.] != null)
             | . + "=" + ({word: ("$" + .), vars: $vars} | read_target)] as $exported
          | .env |= with_env($exported + $new) | .vars |= set_vars($new)
        elif ($w | length) == 0 then .vars |= set_vars($set)
        # PowerShell's `$env:GH_REPO = "o/r"`, then its `$repo = "C:/x"`.
        elif $w[0] | test("^\\$env:[A-Za-z_][A-Za-z0-9_]*(=|$)"; "i") then
          [$w | join(" ") | capture("^\\$env:(?<n>\\w+)\\s*=\\s*(?<v>.*)$"; "i") | "\(.n | ascii_upcase)=\(.v | unquote | sub("^\\$null$"; ""; "i") | expand($vars))"] as $new
          | .env |= with_env($new) | .vars |= set_vars($new)
        elif $w[0] | test("^\\$[A-Za-z_][A-Za-z0-9_]*(=|$)") then
          .vars |= set_vars([$w | join(" ") | capture("^\\$(?<n>\\w+)\\s*=\\s*(?<v>.*)$") | "\(.n)=\(.v | unquote)"])
        elif $name | shell_name then
          {cd, lost, env: $env, vars: .vars} as $inner
          | .out += [$w | shell_script | select(. != null) | join_lines | strip_heredocs | commands($inner; read_target)[]]
        else .out += [{w: $w, cd, lost, env: $env, vars: .vars}] end
    end)
  | .out;

def commands($start): commands($start; .vars as $vars | .word | unquote | expand($vars));
