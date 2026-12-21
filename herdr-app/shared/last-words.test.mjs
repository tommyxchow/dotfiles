import { test } from "node:test";
import assert from "node:assert/strict";
import { lastWords } from "./last-words.js";

test("the last thing an agent said is read whole, past its tool calls and the input box", () => {
  const screen = ["● The nav waits for the", "  session now.", "", "● Bash(git status)", "  ⎿  clean", "", "● Two things are left: the **card** and", "  the `bar`.", "", "✻ Thinking… (12s)", "╭──────╮", "│ >    │", "╰──────╯", "  Opus 5.5 · 47%"].join("\r\n");
  assert.equal(lastWords(screen), "Two things are left: the card and the bar.");
  assert.equal(lastWords(screen.replace("● Two things are left: the **card** and\r\n  the `bar`.", "● Read 3 files")), "The nav waits for the session now.");
});

test("a long one ends at a word, and a screen with none says nothing", () => {
  const long = lastWords(`● ${"word ".repeat(200)}`, 50);
  assert.match(long, /word…$/);
  assert.ok(long.length <= 51);
  for (const none of ["", null, "PS C:\\> ", "● Bash(ls)"]) assert.equal(lastWords(none), "");
});

test("a Mac's mark reads the same, and only a whole tool line is passed over", () => {
  assert.equal(lastWords("⏺ It's live."), "It's live.");
  assert.equal(lastWords("● Old.\n\n● Updated the parser and added 3 tests."), "Updated the parser and added 3 tests.");
  for (const words of ["Updated 3 files: the parser and its tests.", "Read 3 files and found the bug in the parser."]) assert.equal(lastWords(`● Old.\n\n● ${words}`), words);
  for (const tool of ["Read 3 files (ctrl+o to expand)", "Searched for 2 patterns, read 1 file", "Reading 2 files…", "Ran 4 shell commands", "claude-in-chrome - navigate (MCP)(url: \"https://a.b\")", "Bash(ls)", "Web Search(\"x\")", 'Background command "Push" completed (exit code 0)', 'Agent "Review" finished'])
    assert.equal(lastWords(`● What it said.\n\n● ${tool}`), "What it said.", tool);
});
