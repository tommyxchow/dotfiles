# The program foreground-wait-guard.sh runs on the hook's input. It prints the
# reason to block, or nothing.

include "shell-words";

def seqcount:
  [splits("\\s+") | select(length > 0)]
  | until(length == 0 or (.[0] | test("^-") | not); if .[0] | IN("-s", "-f") then .[2:] else .[1:] end)
  | map(tonumber? // null)
  | if any(. == null) or length == 0 then 1
    elif length == 1 then .[0] | floor
    elif length == 2 then .[1] - .[0] + 1 | floor
    elif .[1] == 0 then 1
    else (.[2] - .[0]) / .[1] + 1 | floor end
  | if . < 0 then 0 else . end;

def wordcount:
  if test("^(\\$\\(|`)\\s*seq\\s") then capture("seq\\s+(?<a>[^)`]*)") | .a | seqcount
  elif test("^['\"]") then 1
  else reduce (match("\\{(-?[0-9]+)\\.\\.(-?[0-9]+)(\\.\\.-?[0-9]+)?\\}|\\{([a-zA-Z])\\.\\.([a-zA-Z])\\}|\\{[^{}$]*,[^{}$]*\\}"; "g")
      | (.captures | map(.string)) as $c
      | if $c[0] != null then
          ([($c[2] // "..1")[2:] | tonumber | fabs, 1] | max) as $step
          | (($c[1] | tonumber) - ($c[0] | tonumber) | fabs) / $step + 1 | floor
        elif $c[3] != null then (($c[4] | explode[0]) - ($c[3] | explode[0]) | fabs) + 1
        else [.string | scan(",")] | length + 1 end) as $size (1; . * $size)
  end;

def forcount:
  if length < 2 or .[1] != "in" then 1
  else [.[2:][] | wordcount] | add // 0 end;

def arithcount:
  .[2:-2] | [splits(";")] as $p
  | if ($p | length) != 3 then 1
    elif ($p[1] | test("^\\s*$")) then infinite
    else ($p[0] | capture("(?<v>[A-Za-z_][A-Za-z0-9_]*)\\s*=\\s*(?<a>-?[0-9]+)")? // null) as $init
      | ($p[1] | capture("(?<v>[A-Za-z_][A-Za-z0-9_]*)\\s*(?<op><=|<|>=|>)\\s*(?<b>-?[0-9]+)")? // null) as $cond
      | ($p[2] | if test("\\+\\+|--") then 1 else (capture("[-+]=\\s*(?<s>[0-9]+)")? // {s: "0"}) | .s | tonumber end) as $step
      | if $init == null or $cond == null or $step == 0 then 1
        else ($init.a | tonumber) as $a | ($cond.b | tonumber) as $b
          | (if $cond.op == "<" or $cond.op == ">" then 0 else 1 end) as $inclusive
          | ((($b - $a) | fabs) - 1 + $inclusive) / $step + 1 | floor | if . < 0 then 0 else . end
        end
    end;

# gh's words past the command name with the repo flag and its value taken out,
# since gh reads `-R o/r` before, between, or after the subcommands.
def without_repo:
  reduce .[1:][] as $w ({out: [], value: false};
    if .value then .value = false
    elif $w | IN("-R", "--repo") then .value = true
    elif ($w | startswith("--repo=")) or (($w | startswith("-R")) and ($w | length) > 2) then .
    else .out += [$w] end)
  | .out;

def gh_watch:
  without_repo
  | ((.[0] == "run" and .[1] == "watch")
     or (.[0] == "pr" and .[1] == "checks" and any(.[]; . == "--watch" or startswith("--watch="))))
    and all(.[]; . != "--help" and . != "-h");

# The script file in a shell's arguments and what follows it, past options like
# -x or -eo pipefail, or null when -n only checks it or -c runs a string.
def shell_file:
  if length == 0 or (.[0] | test("^-[A-Za-z]*[nc]")) then null
  elif .[0] | test("^[-+][A-Za-z]*[oO]$") then .[2:] | shell_file
  elif .[0] | test("^[-+]") then .[1:] | shell_file
  else . end;

# The arguments of a `push-watch`, run by name or handed to a shell as a file,
# or null for any other command and for its help.
def push_watch_args:
  def named: length > 0 and (.[:1] | map(unquote) | command_name | test("^push-watch(\\.cmd)?$"));
  (if named then .
   elif command_name | shell_name then .[1:] | shell_file | if . != null and named then . else null end
   else null end)
  | if . == null or any(.[]; . == "--help" or . == "-h") then null else .[1:] end;

# The parser splits at parentheses, so an array, a later `case` pattern, and a
# function's name read as commands. Drop a push-watch that is only named there.
def drop_named_push_watch:
  . as $items
  | [range(0; length) as $i
     | (if $i > 0 then $items[$i - 1] else {} end) as $prev
     | $items[$i]
     | if .cmd and (.cmd | push_watch_args) != null
         and (.end == "(" or (.end == ")" and $prev.end == ";;")
              or ($prev.end == "(" and ($prev.cmd[-1] | test("^[A-Za-z_][A-Za-z0-9_]*\\+?=$"))))
       then .cmd = [":"] else . end];

# `command -v push-watch` only asks where it is. unwrap drops the `command -v`.
def looks_up:
  . as $w | any(range(0; length); $w[.] == "command" and ($w[. + 1] // "" | IN("-v", "-V")));

def none: {v: 0, s: false, worst: 0, watch: null, chunk: 0};
def plus($b): {v: (.v + $b.v), s: (.s or $b.s), worst: ([.worst, $b.worst] | max), watch: (.watch // $b.watch), chunk: ([.chunk, $b.chunk] | max)};

# The longest a script runs ({v}, with s true when a sleep is in it), its
# longest loop, what it calls an uncapped CI watch it runs, if any, and the timeout of a
# chunked wait (an `until` loop with `sleep` and no bound of its own, under a
# timeout of 30 seconds or more), all under a timeout of $cap seconds.
def analyze($cap):
  # The command substitutions bash runs in a word. Single-quoted stretches and
  # escaped characters are text, so they are matched only to be skipped;
  # inside double quotes, only $(...) and backticks run.
  def substs:
    def body: .captures | map(select(.name != null and .string != null)) | first;
    def in_double_quotes:
      match("\\\\.|\\$\\((?!\\()(?<s>([^()]|\\(([^()]|\\([^()]*\\))*\\))*)\\)|`(?<b>([^`\\\\]|\\\\.)*)`"; "g")
      | body | select(. != null) | .string;
    [.[] | select(test("\\$\\(|`"))
     | match("'[^']*'|\"(?<dq>([^\"\\\\$`]|\\\\.|\\$\\(([^()]|\\(([^()]|\\([^()]*\\))*\\))*\\)|`([^`\\\\]|\\\\.)*`|\\$)*)\"|\\\\.|\\$\\((?!\\()(?<s>([^()]|\\(([^()]|\\([^()]*\\))*\\))*)\\)|`(?<b>([^`\\\\]|\\\\.)*)`"; "g")
     | body | select(. != null)
     | if .name == "dq" then .string | in_double_quotes else .string end]
    | map(analyze($cap)) | reduce .[] as $r (none; plus($r));

  # Substitutions are read from every word, VAR=value included, so
  # `out=$(gh run watch 1)` counts.
  def cmdcost:
    . as $words | unwrap($cap) as $u | $u.w as $w | $u.cap as $c
    | ($w | command_name) as $name
    | (if $name == "sleep" then
         ($w[1:] | map(select(. != "--") | unquote | duration)) as $ds
         | if ($ds | length) == 0 then none
           elif any($ds[]; . == null) then none | .s = true
           else ([($ds | add), $c] | min) as $v | none | .v = $v | .s = ($v > 0) end
       elif $name == "gh" and ($w | gh_watch) then
         none | .v = $c | .s = true | .watch = (if $c > 60 then "an uncapped `gh run watch` or `gh pr checks --watch`" else null end)
       elif ($w | push_watch_args) != null and ($words | looks_up | not) then
         # Its own deadline, a bare number, caps it like a timeout.
         ([($w | push_watch_args)[] | unquote | select(test("^[0-9]+$")) | tonumber] | first // 1500) as $deadline
         | ([$deadline, $c] | min) as $v
         | none | .v = $v | .s = true
         | .watch = (if $v > 60 then "`push-watch`, which can take \($v) seconds to get the CI result" else null end)
       elif ($name | shell_name) then
         ($w | shell_script) as $script
         | if $script == null then none
           else $script | analyze($c) | .cost + {worst, watch, chunk} end
       else none end)
    | plus($words | substs);

  def finish($f):
    (if $f.s and $f.n > 0 then (if $f.n == infinite then infinite else $f.n * $f.per end) else 0 end) as $v
    | {v: $v, s: $f.s,
       chunk: (if $f.until and $f.n == infinite and $f.s and $cap >= 30 and $cap != infinite then $cap else 0 end)};

  # A loop ended with `&` is never committed, so neither its cost nor its
  # chunk counts.
  def commit($r):
    .stack[-1].per += $r.v | .stack[-1].s = (.stack[-1].s or $r.s) | .worst = ([.worst, $r.v] | max)
    | .chunk = ([.chunk, $r.chunk // 0] | max);

  strip_heredocs | items | drop_named_push_watch as $items
  | reduce ($items[], {eof: true}) as $it (
      {stack: [{kind: "top", n: 1, per: 0, s: false}], worst: 0, watch: null, chunk: 0, pending: null};
      (if .pending != null then (if $it.bg then . else commit(.pending) end) | .pending = null else . end)
      | if $it.kw == "for" then .stack += [{kind: "for", n: null, per: 0, s: false}]
        elif $it.kw == "while" or $it.kw == "until" then .stack += [{kind: "while", until: ($it.kw == "until"), n: null, per: 0, s: false}]
        elif $it.forarith then .stack[-1].n = ($it.forarith | arithcount)
        elif $it.kw == "do" then (if .stack[-1].n == null then .stack[-1].n = (if .stack[-1].kind == "for" then 1 else infinite end) else . end)
        elif $it.kw == "done" then
          if (.stack | length) > 1 then .stack[-1] as $f | .stack |= .[:-1] | .pending = finish($f) else . end
        elif $it.cmd then
          if .stack[-1].kind == "for" and .stack[-1].n == null then .stack[-1].n = ($it.cmd | forcount)
          else
            (if .stack[-1].kind == "while" and .stack[-1].n == null then
               .stack[-1].n = (if ($it.cmd | unwrap(infinite) | .w[0]) == "read" then 1 else infinite end)
             else . end)
            | ($it.cmd | cmdcost) as $r
            | if $it.end == "&" then .
              else .stack[-1].per += $r.v | .stack[-1].s = (.stack[-1].s or $r.s)
                | .worst = ([.worst, $r.worst] | max) | .watch = (.watch // $r.watch)
                | .chunk = ([.chunk, $r.chunk] | max) end
          end
        elif $it.eof then
          until((.stack | length) == 1; .stack[-1] as $f | .stack |= .[:-1] | commit(finish($f | .n //= 1)))
        else . end)
  | {cost: {v: ([.stack[0].per, $cap] | min), s: .stack[0].s}, worst: ([.worst, $cap] | min), watch, chunk};

def reason:
  join_lines | analyze(infinite)
  | if .watch then .watch
    elif .worst > 60 then
      if .worst == infinite then "a polling loop with `sleep` and no bound"
      else "a polling loop with `sleep` that can run for \(.worst | floor) seconds" end
    # The .sh file gives this one its own message, since capping it at 60
    # seconds is what it already does.
    elif .chunk > 0 then "chunk:\(.chunk | floor)"
    else empty end;

# `--arg mode replay` takes an array of commands and prints each one it would
# block, for the test file's replay over real transcripts.
if $ARGS.named.mode == "replay" then
  .[] | . as $command | first(reason) | {reason: ., command: $command}
# A Monitor script always runs in the background, so it is let through. A hook
# group matched only as "Bash" gets a Monitor call renamed to Bash with
# timeout_ms dropped, which looks like a foreground loop, so settings.json runs
# this guard under "Bash|Monitor" to see the real name.
elif .tool_input.run_in_background == true or (.tool_name // "Bash") != "Bash" then empty
# A polling loop that calls curl or wget on a URL gets a `url:` mark, so the
# .sh file can point it at `wait-for` instead of a background rerun alone. The
# two parts are matched apart so a URL kept in a variable still counts; a mark
# on a loop that doesn't poll the URL costs nothing, since the line says "For
# a URL" and then "Otherwise".
else .tool_input.command // "" | . as $command | reason
  | if startswith("a polling loop") and ($command | test("\\b(curl|wget)\\b") and test("://|localhost|127\\.0\\.0\\.1"))
    then "url:" + . else . end
end
