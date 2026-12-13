# Three jobs for screen-checks.sh, picked with --arg mode, each on raw input
# read whole (jq -Rs).
#
# mode "shot": the input is transcript lines from this turn. Prints "shot" when
# the turn edited a file and took a screenshot of what it built: a Claude in
# Chrome screenshot, or any MCP tool named for screenshots, of a local page or
# after a front-end edit; a private Herdr window's frame
# (`herdr-app/try.sh shot`, or `herdr-app shot` with HERDR_APP_HOME set); a
# browser script's `.screenshot(` that a command runs; or a screenshot CLI. A
# plain `herdr-app shot` of the main window counts only when the turn edited
# something under herdr-app/, since herdr.md has every session take one to
# check where a terminal landed.
#
# mode "earlier": the input is transcript lines. Prints the text of each
# assistant message with a Checks: line, the session's earlier closes.
#
# mode "close": the input is the close, after those earlier closes. Prints
# each screen check none of them names as run or gives a reason for skipping,
# one per line.

def tool_calls:
  split("\n")[] | fromjson? | select(.type == "assistant") |
  .message.content[]? | select(.type == "tool_use");

def command: if .name == "Bash" or .name == "PowerShell" then .input.command // "" else "" end;
def edited_path: if .name == "Edit" or .name == "Write" or .name == "NotebookEdit" then .input.file_path // .input.notebook_path // "" else "" end;
# A scratch script, like a drive that takes the screenshots, isn't the work,
# and neither is a memory note or a plan.
def scratch: test("scratchpad|[/\\\\](Temp|tmp|T)[/\\\\]|/var/folders/|\\.claude[/\\\\](projects|plans)[/\\\\]"; "i");
# A Chrome screenshot is of the work only when the turn opened a local page or
# edited a front-end file, not when it looked at a CI run or a docs page.
def front_end: test("\\.(tsx|jsx|vue|svelte|css|scss|sass|less|html|astro|dart)$"; "i");
def local_page: test("localhost|127\\.0\\.0\\.1|\\[::1\\]|file:///"; "i");

# A command word at the start of a command, maybe after VAR=value words or a
# timeout, not a mention inside a quoted pattern or a sentence.
def at_command(word): test("(^|[\\n;&|{]|\\$\\(|\\bthen\\b|\\bdo\\b)\\s*(([A-Za-z_][A-Za-z0-9_]*=(\"[^\"]*\"|'[^']*'|\\S*)|timeout\\s+\\S+)\\s+)*" + word);
def herdr_shot: at_command("(\\S*[/\\\\])?herdr-app(\\.exe)?\\s+shot\\b");
def private_herdr_shot: at_command("((ba)?sh\\s+)?(\\S*[/\\\\])?try\\.sh\\s+shot\\b") or (herdr_shot and test("HERDR_APP_HOME="));
def runs_script: test("\\b(node|python3?|deno|bun|tsx|pnpm|pnx|npx|uv)\\b");
def browser_script: test("\\.screenshot\\(");
def browser_cli: at_command("(playwright|agent-browser)(\\.cmd)?\\s+screenshot\\b") or (test("--screenshot\\b") and test("chrom|msedge|headless"; "i"));

def took_screenshot($calls; $herdr_edit; $front_end_edit):
  ($calls | map(command) | join("\n")) as $commands |
  ($front_end_edit or any($calls[]; .input | tostring | local_page)) as $browser_work |
  any($calls[];
    ($browser_work and (.name | test("^mcp__claude-in-chrome__")) and (.input | tostring | test("\"action\":\"screenshot\"")))
    or ($browser_work and (.name | test("^mcp__")) and (.name | test("screenshot"; "i")))
    or (command | private_herdr_shot or browser_cli or (browser_script and runs_script))
    or (command | herdr_shot and $herdr_edit)
    # A script written with Write and run by a command in the same turn.
    or ((.name == "Write") and (.input.content // "" | browser_script) and
      ((.input.file_path // "" | split("/") | last | split("\\") | last) as $file |
        $file != "" and ($commands | split("\n") | any(index($file) != null and runs_script)))));

# A part says a check was skipped...
def skipped:
  test("\\bskipped\\b|\\bnot (yet )?(shot|re-?shot|checked|taken|run|re-?run|tried|done|captured|started|covered|looked at)\\b|\\b(didn't|did not|wasn't|was not|haven't|have not|never) (run|re-?run|shoot|re-?shoot|check|take|start|get to|look)|\\bunchecked\\b|\\bno (critic|screen ?checks?|size checks?|screenshots?)\\b|\\buntested\\b"; "i");
# ...and why, with a reason word, a repo route, a nothing-changed note, or a
# colon, dash, or bracket right after the skip that opens one.
def explained:
  test("\\b(since|because|per|under|due to|given|as (the|it|this|that|nothing|there|no))\\b|lighter route|no visible|nothing (visible|on screen|on-screen)|not a (web|screen)|n/a|not applicable|does(n't| not) apply|(skipped|shot|checked|taken|run|tried|done)\\s*[:(—–]"; "i");
# A check reported as done counts even beside a skip of something else, like
# "the critic found 5 issues and I skipped 2".
def done: test("(?<!not )(?<!n't )(?<!yet )\\b(ran|checked|shot|found|fixed|tested|measured|taken)\\b"; "i");
def status: test("\\b(ran|run|checked|shot|skipped|passed|done|fixed|found|tested|measured|taken|green|not)\\b"; "i");
# A skip that covers every screen check at once.
def blanket_skip: test("screen ?checks?|ui checks?|visual checks?|lighter route"; "i") and skipped and explained;
def nothing_changed: test("no visible (change|difference)|nothing (visible|on screen|on-screen) changed|no (screen|ui) change"; "i");
def sizes_named: test("\\bsizes\\b"; "i") and (test("\\b(font|text|icon|image|file|bundle|batch|page|step|chunk|buffer|type) sizes\\b"; "i") | not);

def checks: [
  {name: "the critic", pattern: "\\bcritic(s|'s)?\\b|\\bcritique\\b|\\bdesign (check|review)", sizes: false},
  {name: "the 1920 by 2160 size", pattern: "2160|\\bhalf\\b", sizes: true},
  {name: "the 1920 by 1080 size", pattern: "1080|\\bquarter\\b", sizes: true}
];
def names(check): test(check.pattern; "i") or (check.sizes and sizes_named);
def names_any: . as $text | any(checks[]; . as $check | $text | names($check));

if $mode == "shot" then
  [tool_calls] as $calls |
  ($calls | map(edited_path | select(. != "" and (scratch | not)))) as $edits |
  if ($edits | length) > 0 and
    took_screenshot($calls; $edits | any(test("herdr-app[/\\\\]")); $edits | any(front_end))
  then "shot" else empty end
elif $mode == "earlier" then
  split("\n")[] | fromjson? | select(.type == "assistant") |
  [.message.content[]? | select(.type == "text") | .text] | join("\n") |
  select(test("(^|\\n)[^[:alnum:]\\n]*Checks[*_`]*:")) | ., ""
else
  # A skip is judged in the comma-separated part that names the check, so a
  # skipped phone width doesn't count against the sizes beside it. A skip that
  # ends its part opens a reason in the next part, unless that part names a
  # check or a status of its own, as in "1920x2160 not shot, critic ran".
  (gsub("\r"; "") | [splits("[;\\n]|[.!?](\\s+|$)")] | map(select(test("\\S")))) as $sentences |
  [$sentences[] | [splits(",")] | map(select(test("\\S"))) | . as $p |
    range(0; length) | {text: $p[.], next: $p[. + 1]}] as $parts |
  checks[] | . as $check |
  select((any($parts[];
      (.text | names($check)) and
      ((.text | done or (skipped | not) or explained) or
        (.next != null and (.next | (names_any | not) and (status | not)))))
    or any($sentences[]; blanket_skip or nothing_changed)) | not) |
  .name
end
