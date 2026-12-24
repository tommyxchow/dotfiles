import { test } from "node:test";
import assert from "node:assert/strict";
import { lastAsk, lastWords, wholeSentences } from "./last-words.js";

test("the last thing an agent said is read whole, past its tool calls and the input box", () => {
  const screen = [
    "● The nav waits for the",
    "  session now.",
    "",
    "● Bash(git status)",
    "  ⎿  clean",
    "",
    "● Two things are left: the **card** and",
    "  the `bar`.",
    "",
    "✻ Thinking… (12s)",
    "╭──────╮",
    "│ >    │",
    "╰──────╯",
    "  Opus 5.5 · 47%",
  ].join("\r\n");
  assert.equal(lastWords(screen), "Two things are left: the card and the bar.");
  assert.equal(
    lastWords(screen.replace("● Two things are left: the **card** and\r\n  the `bar`.", "● Read 3 files")),
    "The nav waits for the session now.",
  );
});

test("a Mac's mark reads the same, and only a whole tool line is passed over", () => {
  assert.equal(lastWords("⏺ It's live."), "It's live.");
  assert.equal(lastWords("● Old.\n\n● Updated the parser and added 3 tests."), "Updated the parser and added 3 tests.");
  for (const words of ["Updated 3 files: the parser and its tests.", "Read 3 files and found the bug in the parser."])
    assert.equal(lastWords(`● Old.\n\n● ${words}`), words);
  for (const tool of [
    "Read 3 files (ctrl+o to expand)",
    "Searched for 2 patterns, read 1 file",
    "Reading 2 files…",
    "Ran 4 shell commands",
    'claude-in-chrome - navigate (MCP)(url: "https://a.b")',
    "Bash(ls)",
    'Web Search("x")',
    'Background command "Push" completed (exit code 0)',
    'Agent "Review" finished',
  ])
    assert.equal(lastWords(`● What it said.\n\n● ${tool}`), "What it said.", tool);
});

// Claude Code's own rows under the input box, as its terminal has them while subagents run.
const under = (
  rows,
  {
    words = [
      "● The window wasn't up yet, so that run got nothing. I'll wait for its own \"ready\" signal",
      "  this time.",
    ],
  } = {},
) =>
  [
    ...words,
    "",
    "● Running 1 shell command…",
    "  ⎿  $ sleep 1; cat out.txt",
    "     (ctrl+b to run in background)",
    "",
    "✢ Gallivanting… (38m 15s · ↓ 37.3k tokens)",
    "",
    `${"─".repeat(60)} comment-box ─`,
    "❯ ",
    "─".repeat(74),
    "  Opus 5.6 1M high | 73% 294K/400K | 5h 42% · 7d 49%",
    "  ⏵⏵ auto mode on · 2 background tasks · esc to interrupt · ↓ to manage",
    "",
    ...rows,
  ].join("\n");
const REVIEWER =
  "  ◯ reviewer  Reading panel.test.mjs test cases                                   3m 5s · ↓ 216.6k tokens";

test("the list of an agent's running subagents is never what it said", () => {
  const said = "The window wasn't up yet, so that run got nothing. I'll wait for its own \"ready\" signal this time.";
  assert.equal(lastWords(under(["  ● main", REVIEWER])), said);
  assert.equal(
    lastWords(
      under([
        "  ● main",
        REVIEWER,
        "  ◯ critic    Measuring tab-row gaps and × spacing        1m 10s · ↓ 108.9k tokens",
      ]),
    ),
    said,
    "several",
  );
  assert.equal(lastWords(under(["  ◯ main", REVIEWER.replace("◯", "●")])), said, "with one of them on screen");
  assert.equal(lastWords(under(["  ⏺ main", REVIEWER])), said, "on a Mac");
  assert.equal(
    lastWords(under(["  ● main", REVIEWER], { words: [] })),
    "",
    "and with nothing said, nothing is made up",
  );
  assert.equal(
    lastWords(["● Done.", "", "  ● main", REVIEWER].join("\n")),
    "Done.",
    "with a question open where the input box was",
  );
});

test("a tool call told in a sentence is not what it said, and what's typed in the box isn't either", () => {
  assert.equal(
    lastWords(
      "● Both are in.\n\n● End the card drawing worker now that its close is read\n  ⎿  $ mv a b\n\n● reviewer(Final review, round 2)\n  ⎿  Backgrounded agent",
    ),
    "Both are in.",
  );
  assert.equal(
    lastWords(`● Both are in.\n\n${"─".repeat(40)}\n❯ look at this\n  ● one more\n${"─".repeat(40)}`),
    "Both are in.",
  );
  assert.equal(lastWords("❯ a question I asked\n\n● The answer."), "The answer.", "an earlier message is no input box");
});

test("words that led straight to a message for another session are still what it said", () => {
  const said = "● It came in with upstream-note's commits, so I'll pass it on there.";
  assert.equal(
    lastWords(
      `● The installer reports one warning.\n\n${said}\n  ⎿  “hq SKILL.md is over its byte budget” → sent to upstream-note — another Claude session`,
    ),
    said.slice(2),
  );
  assert.equal(
    lastWords(`● Old.\n\n${said}\n  ⎿  “Starting” → uds:\\\\.\\pipe\\LOCAL\\cc-msg-1\n  ⎿  Allowed by auto mode`),
    said.slice(2),
  );
  assert.equal(
    lastWords("● Old.\n\n● Now I'll move the\n  ⎿  Interrupted · What should Claude do instead?"),
    "Now I'll move the",
  );
});

test("Claude Code's own notices are not what it said", () => {
  for (const notice of [
    "Monitor event: today 18:20:48 [] · photo runs: each finished look, or a failure",
    "Running 2 agents…\n   ├─ reviewer · 3 tool uses",
    "How is Claude doing this session? (optional)",
    "API Error: 529 Overloaded",
    'Task "Review, round 2" still running in background\n● Task "Review, round 3" still running in background\n  ⎿  Skills restored (search)',
    "Reading C:/docs/steps.png\n  ╭────╮\n  │    │\n  ╰────╯\n  ⎿  C:/docs/steps.png",
    "Reading ~/docs/a picture.webp",
    "Reading C:/docs/a folder with a long name/and a\n  picture.png\n  ╭────╮\n  ╰────╯\n  ⎿  C:/docs/steps.png",
  ])
    assert.equal(lastWords(`● What it said.\n\n● ${notice}`), "What it said.", notice);
  assert.equal(lastWords("● Reading C:/docs/a.png\n  shows the cause."), "Reading C:/docs/a.png shows the cause.");
  assert.equal(lastWords("● Reading /etc/hosts shows the cause."), "Reading /etc/hosts shows the cause.");
  assert.equal(
    lastWords("● Checking the last part, then finishing part 3. · summary"),
    "Checking the last part, then finishing part 3.",
  );
});

test("an answer that opens by quoting the question is read from its own first words", () => {
  assert.equal(
    lastWords("● Old.\n\n● ▎ should i switch back now\n  ▎ or wait\n\n  Wait until the reset.\n\n  More."),
    "Wait until the reset.",
  );
  assert.equal(lastWords("● Old.\n\n● ▎ only a quote"), "Old.");
});

test("a drawing in an answer is neither the list of subagents nor the input box", () => {
  assert.equal(
    lastWords("● Old.\n\n● The steps are drawn like this:\n  ○ ahead\n  ● now"),
    "The steps are drawn like this: ○ ahead ● now",
  );
  assert.equal(
    lastWords(
      `● The box looks like this:\n\n  ${"─".repeat(20)}\n  ❯ hello\n  ${"─".repeat(20)}\n\n● Next is the test.\n\n${"─".repeat(40)}\n Do you want to proceed?\n ❯ 1. Yes`,
    ),
    "Next is the test.",
  );
});

// A close as Claude Code draws it: its words, how long it took, and the box to type in.
const closed = (words, typed = []) =>
  [
    "❯ Fix the nav",
    "",
    ...words,
    "",
    "✻ Baked for 11s · done 12:47 AM",
    "",
    ...typed,
    "─".repeat(40),
    "❯ ",
    "─".repeat(40),
    "  Opus 5.6",
  ].join("\n");

test("a turn that ends by asking you something gives that question, whatever stands under it", () => {
  const asks = "Want me to push these two commits to main?";
  for (const [what, words] of [
    ["alone", [`● ${asks}`]],
    [
      "after more in the same paragraph",
      ["● Both are committed and the tests pass. Want me to push these", "  two commits to main?"],
    ],
    ["over a link", ["● It's ready.", "", `  ${asks}`, "", "  Pull request 12"]],
    ["over a command", ["● It's ready.", "", `  **${asks}**`, "", "  git push origin main"]],
    [
      "over its choices",
      [`● ${asks}`, "", "  - a. Yes, both (recommended). They only touch the docs.", "  - b. Only the first."],
    ],
    ["over numbered choices", [`● ${asks}`, "", "  1. Push it now", "  2. Wait for CI"]],
    [
      "over lettered ones of other kinds",
      [`● ${asks}`, "", "  - (a) Push it now.", "  - B. Wait for CI.", "  - Option C: Neither."],
    ],
    [
      "over what was checked",
      [`● ${asks}`, "", "  Checks: the local check ran. The final review is skipped, since it's docs only."],
    ],
    ["as the last of a list", ["● Two things are left:", "", "  1. The nav is done.", `  2. ${asks}`]],
    [
      "beside the pet's bubble",
      [
        "● It's ready.",
        "",
        `  ${asks}          ╭──────────╮`,
        "                                                      │ Ship it. │",
      ],
    ],
    ["before a tool that ran with no words after it", [`● ${asks}`, "", "● Bash(git status)", "  ⎿  clean"]],
    ["under the top of a long message", ["  the end of a line above the screen.", "", `  ${asks}`]],
  ])
    assert.equal(
      lastAsk(what.includes("long") ? closed(words).split("\n").slice(2).join("\n") : closed(words)),
      asks,
      what,
    );
  assert.equal(
    lastAsk(closed(["● Which one did you mean? A or B?"])),
    "Which one did you mean? A or B?",
    "too short alone",
  );
});

test("a turn that goes on after its question, or that you've answered, asks nothing", () => {
  for (const [what, words, typed] of [
    ["no question", ["● Both are pushed."]],
    ["it goes on talking", ["● Want me to push it? I'd wait for CI first, since main is red."]],
    ["in a paragraph of its own", ["● Want me to push it?", "", "  I'd wait for CI first."]],
    ["you wrote since", ["● Want me to push it?"], ["❯ yes", ""]],
    ["an older message asked", ["● Want me to push it?", "", "● Pushed. CI is green."]],
    [
      "its last list isn't choices",
      ["● Why did it fail?", "", "  - The cache was stale.", "  - The key had no folder in it."],
    ],
  ])
    assert.equal(lastAsk(closed(words, typed)), null, what);
  assert.equal(lastAsk(""), null);
  assert.equal(lastAsk(undefined), null);
});

test("a card has whole sentences, as many as fit, and never part of one", () => {
  const long = `Word ${"word ".repeat(30)}end.`;
  assert.equal(
    wholeSentences("My mistake: I left out an import. So that run is worthless."),
    "My mistake: I left out an import. So that run is worthless.",
  );
  assert.equal(wholeSentences(`It's live. ${long} ${long}`), `It's live. ${long}`);
  assert.equal(wholeSentences("It's in v2.1 now. The rest of it is cut off at…"), "It's in v2.1 now.");
  assert.equal(
    wholeSentences(`${long.slice(0, -1).repeat(2)}.`),
    `${long.slice(0, -1).repeat(2)}.`,
    "a first one that's long is still whole",
  );
  assert.equal(wholeSentences(""), "");
  const endless = `${"The footer and the badge ".repeat(16)}moved.`;
  assert.equal(wholeSentences(lastWords(`● ${endless} Then more.`)), endless, "nor of one longer than what's read");
  const machines = `It runs on fewer now, e.g. Windows and the Mac, vs. 12 before, i.e. ${"most of them ".repeat(12)}in all.`;
  assert.equal(wholeSentences(`${machines} It's live.`), machines, "a short form's dot ends nothing");
});
