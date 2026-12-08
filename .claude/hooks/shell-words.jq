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
  (first(match("(?<!<)<<-?[ \t]*(?<q>['\"]?)(?<tag>[A-Za-z_][A-Za-z0-9_]*)\\k<q>(?<rest>[^\n]*)\n(?<body>([^\n]*\n)*?)[ \t]*\\k<tag>(?=[\\s);&|]|$)")) // null) as $m
  | if $m == null then .
    else .[0:$m.offset] as $before
      | ($m.captures | map(select(.name != null) | {key: .name, value: .string}) | from_entries) as $c
      | $before
        + (if ($before | last_command_word | shell_name) then " __HD__" + ($c.body | @base64) + " " else " " end)
        + $c.rest + "\n" + (.[$m.offset + $m.length:] | strip_heredocs)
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
  elif .[0] | IN("env", "command", "exec", "nohup", "time", "builtin", "sudo") then
    .[1:] | until(length == 0 or (.[0] | test("^-") | not); .[1:]) | unwrap($cap)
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
