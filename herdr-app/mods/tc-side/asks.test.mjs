import { test } from "node:test";
import assert from "node:assert/strict";
import { bareOn, notShown, heldOn, questionsOn, unreadable } from "./asks.js";

const HOME = "C:/Users/someone";

// The shapes HQ's board had on 2026-12-19, with made-up work.
const BOARD = `# Board

## Needs you
- 10. nav-menu: menu look (a, pick: B three sections / b: A roomier rows / c: C one list). In the picks doc ~/.claude/plans/Picks 2026-12-19 evening.md; set its verdict to good once answered.
- 9. hq: make \`try.sh\` open its window on a private space (pick a: yes, small worker after the current ones; cause not confirmed).
- 4. docs-looks: serif reading font, on hold. The picture is being redrawn.
- The garden project is parked: 3. is not a question.

## Workers
- 11. nobody: not a question (pick a: no)
`;

test("the board's numbered questions keep its order, the most urgent first, each with who asked, the pick, and the doc it names", () => {
  assert.deepEqual(questionsOn(BOARD, HOME), [
    {
      number: "10",
      who: "nav-menu",
      text: "Menu look",
      pick: "10a, B three sections",
      options: [
        ["a", "B three sections"],
        ["b", "A roomier rows"],
        ["c", "C one list"],
      ].map(([letter, label]) => ({ letter, label, why: "", recommended: letter === "a" })),
      doc: `${HOME}/.claude/plans/Picks 2026-12-19 evening.md`,
    },
    {
      number: "9",
      who: "hq",
      text: "Make try.sh open its window on a private space",
      pick: "9a, yes, small worker after the current ones",
      options: [{ letter: "a", label: "yes, small worker after the current ones", why: "", recommended: true }],
      doc: null,
    },
    {
      number: "4",
      who: "docs-looks",
      text: "Serif reading font, on hold",
      pick: null,
      options: [],
      doc: null,
    },
  ]);
});

test("only a line HQ marks as something to do is one, however the others read", () => {
  const [ask] = questionsOn("## Needs you\n- **9.** note (t2cv) (to do): paste tonight's note.\n", HOME);
  assert.deepEqual([ask.toDo, ask.who, ask.text, ask.terminal], [true, "note", "Paste tonight's note", "t2cv"]);
  assert.equal(unreadable("## Needs you\n- **9.** note (to do): paste tonight's note.\n"), false);
  for (const line of [
    "note: paste tonight's note",
    "note: approve deleting the old backups",
    "note: menu look (a, one list / b, two lists)",
    "note: do we keep the old look",
    "note: is this (to do): paste it",
    "note (to do): menu look (a: one list / b: two lists)",
    "note (to do): menu look? a (pick) one list, as now / b two",
    "note (to do): paste it. Or is Friday better?",
    "note (to do): delete the old backups; this can't be undone",
    "note (to do): paste what's in ~/docs/note/plan.md",
  ]) {
    const [one] = questionsOn(`## Needs you\n- 9. ${line}.\n`, HOME);
    assert.ok(one && !one.toDo, line);
  }
});

test("a word before the colon stays in the question and can't claim the answer", () => {
  for (const word of ["today", "tomorrow", "t0", "t3po", "t1l", "t7/t3", "-bad/t3"]) {
    const [ask] = questionsOn(`## Needs you\n- **7.** agents-list (${word}): which look?`, HOME);
    assert.equal(ask?.terminal, undefined);
    assert.equal(ask?.who, "agents-list");
    assert.equal(ask?.text, `(${word}) which look?`);
  }
});

test("a real terminal after a word identifies the worker, including on another machine", () => {
  for (const terminal of ["t7", "t2cv", "vps/t3", "box-1.a_b/t90z"]) {
    const [ask] = questionsOn(
      `## Needs you\n- **7.** agents-list (today) (${terminal}): which look? a (pick) dry / b none.`,
      HOME,
    );
    assert.equal(ask?.terminal, terminal);
    assert.equal(ask.text, "(today) which look?");
    assert.equal(ask.options.length, 2);
  }
});

test("a worker's terminal on a Needs you line stays out of the question and its choices", () => {
  for (const line of [
    "- **7.** nav (t2cv) (live now): menu look? a (pick) one, easier / b two (t4).",
    "- 8. nav (t2cv): menu look (a, pick: one / b: two). See ~/docs/menu.md.",
    "- **9.** nav (t2cv): still waiting.",
    "- **10.** nav (t2cv) (12/22): which line? a (pick) dry / b none.",
    "- 11. nav, 12/26 (t2cv) (live now): which line? a (pick) dry / b none.",
  ]) {
    const marked = `## Needs you\n${line}\n`,
      original = marked.replace(" (t2cv)", "");
    assert.deepEqual(questionsOn(marked, HOME), [{ ...questionsOn(original, HOME)[0], terminal: "t2cv" }]);
    assert.equal(unreadable(marked), false);
  }
});

test("a worker's line that waits on you can say what to do, or which question it's about", () => {
  const of = (line) => heldOn(`## Workers\n- ${line}\n`).values().next().value;
  assert.deepEqual(of("deps (t1, app): PR 614 is up; for you: try it on your phone. · me"), {
    you: true,
    line: "PR 614 is up; for you: try it on your phone. · me",
    what: "Try it on your phone",
    on: null,
  });
  assert.equal(of("ship-fun (t1pb, Opus high): round two is in, waits on 201; then builds the pick · me").on, "201");
  assert.equal(of("ship-fun (t1pb, Opus high): waits on 201 · worker"), undefined);
});

test("a worker's line says what its push is held for, or that it waits on you, and nothing else on it does", () => {
  const held = (...lines) =>
    Object.fromEntries(
      heldOn(
        `## Needs you\n- 7. nav: held for this? (a: yes)\n\n## Workers\n${lines.join("\n")}\n\n## Parked\n- menu: push held for later\n`,
      ),
    );
  assert.deepEqual(
    held(
      "- nav-flicker: app, fix the flicker (ABC-1), opus high. Built, push held for the invoice export (its picture first) · worker",
    ),
    { "nav-flicker": { says: "Waits for the invoice export" } },
  );
  assert.deepEqual(
    held(
      "- nav: app, the nav. Push held until the export is live · CI",
      "- docs (t7): app, the docs. **Push held for** the 2:30pm picks · me",
    ),
    {
      nav: { says: "Waits until the export is live" },
      docs: { you: true, line: "app, the docs. **Push held for** the 2:30pm picks · me", what: null, on: null },
    },
  );
  assert.deepEqual(
    held("- search: app, a search for the held orders, opus medium · worker", "- list: app, plan approval · me"),
    { list: { you: true, line: "app, plan approval · me", what: null, on: null } },
  );
  assert.deepEqual(
    held(
      "- site: app, push held for example.com's export. Then the rest · worker",
      "- seats: app, keep a seat held for 10 minutes · worker",
      "- api: app, push held until v2.1 is out · worker",
    ),
    { site: { says: "Waits for example.com's export" }, api: { says: "Waits until v2.1 is out" } },
  );
  assert.deepEqual([heldOn(null).size, heldOn("## Needs you\n").size], [0, 0]);
});

test("a board with no Needs you section, or no board, has no questions", () => {
  assert.deepEqual(questionsOn("# Board\n\n## Workers\n- 1. a: b\n", HOME), []);
  assert.deepEqual(questionsOn(null, HOME), []);
});

test("the pick is found wherever the options put it, with its words, and a file it names reads by its name", () => {
  const choices = (says) =>
    questionsOn(`## Needs you\n- 13. fonts: ${says}\n`, HOME)[0].options.map((o) =>
      `${o.letter}${o.recommended ? "*" : ""} ${o.label}`.trim(),
    );
  assert.deepEqual(choices("menu (a, pick: three sections / b: one list). See x"), ["a* three sections", "b one list"]);
  assert.deepEqual(choices("save the rule (a: yes / b: no; pick a)"), ["a* yes", "b no"]);
  assert.deepEqual(choices("save the rule (a / b, pick b)"), ["a", "b*"]);
  assert.deepEqual(choices("the rule (pick a: yes, small worker after; cause not confirmed)"), [
    "a* yes, small worker after",
  ]);
  assert.deepEqual(choices("where (a, pick: in Files / Changes / b: in `Docs` (top))"), [
    "a* in Files / Changes",
    "b in Docs (top)",
  ]);
  assert.deepEqual(choices("a font, on hold"), []);
  // Written by hand with other marks, so a pick isn't logged as a letter alone.
  for (const says of [
    "(a. one list / b. two lists; pick a)",
    "(a = one list / b = two lists, pick a)",
    "(a - one list / b - two lists; pick a)",
    "(a - one list / b - two lists - pick a)",
  ])
    assert.deepEqual(choices(`menu ${says}`), ["a* one list", "b two lists"], says);
  assert.deepEqual(choices("menu (a: one list / b. two lists, pick a)"), ["a* one list", "b two lists"]);
  assert.deepEqual(choices("menu (a. don't ask / b. what's new; pick a)"), ["a* don't ask", "b what's new"]);
  // A line in the usual shape keeps its words, whatever letters they hold.
  for (const says of ["do it, e.g. now", "ship it, b later", "keys j, k and l", "Files / c drive"])
    assert.deepEqual(choices(`menu (a, pick: ${says} / b: wait)`), [`a* ${says}`, "b wait"]);
  // Nothing is made up where a letter may be a word, a choice has no words, or the pick isn't among them.
  for (const [says, letters] of [
    ["(a quick look, a longer one, pick a)", ["a*"]],
    ["(a or b, b is cheaper, pick a)", ["a*"]],
    ["(a and b both work, b costs more, pick a)", ["a*"]],
    ["(a. one list, b. two lists, c, pick a)", ["a*", "c"]],
    ["(a. one list / b. two lists / c, pick)", ["c*"]],
    ["(a. one list, b. two lists, pick c)", ["c*"]],
    ["(a. one list / b. two lists / c three, pick b)", ["b*"]],
    ["(a. one list, b. two lists or c. three; pick b)", ["b*"]],
    ["(a. one list, b. two lists or c three; pick b)", ["b*"]],
  ])
    assert.deepEqual(choices(`menu ${says}`), letters, says);
  const ask = (says) => {
    const [q] = questionsOn(`## Needs you\n- 13. fonts: ${says}\n`, HOME);
    return [q.text, q.pick];
  };
  assert.deepEqual(
    ask(
      "reading font, on the doc ~/.claude/plans/fonts.md (open in a waiting tab; pick a: Libron alone). Two more are drawn.",
    ),
    ["Reading font, on the doc fonts.md", "13a, Libron alone"],
  );
  assert.deepEqual(ask("save the rule (a: yes / b: no; pick a)"), ["Save the rule", "13a, yes"]);
  assert.deepEqual(ask("save the rule (a / b, pick b)"), ["Save the rule", "13b"]);
  assert.deepEqual(ask("merge the rule into `~/.claude/CLAUDE.md` (pick a: yes)"), [
    "Merge the rule into CLAUDE.md",
    "13a, yes",
  ]);
  assert.deepEqual(ask("delete ~/.claude/plans/old.md and ~/.claude/plans/older.md (pick a: yes)"), [
    "Delete old.md and older.md",
    "13a, yes",
  ]);
  assert.deepEqual(ask("the fix (now) (a, pick: use `foo()` here / b: wait)"), [
    "The fix (now)",
    "13a, use foo() here",
  ]);
});

test("a question's number can be bold, and a numbered line in no shape it knows is noticed", () => {
  const board = (line) => `## Needs you\n\n${line}\n\n## Workers\n\n- 3. not a question\n`;
  const [bold] = questionsOn(board("- **7.** nav-flicker: approve the plan (pick a: yes)"), "C:/Users/me");
  assert.deepEqual([bold.number, bold.who, bold.text, bold.pick], ["7", "nav-flicker", "Approve the plan", "7a, yes"]);
  for (const line of [
    "- **7.** nav-flicker: approve it",
    "- 7. nav-flicker: approve it",
    "- Offered once 12/16: nothing to do",
    "",
  ])
    assert.equal(unreadable(board(line)), false, line);
  for (const line of ["- 7. approve the plan?", "- **7**. nav-flicker: approve it", "* 7) nav-flicker: approve it"])
    assert.equal(unreadable(board(line)), true, line);
  assert.equal(unreadable(null), false);
});

test("a question HQ writes as it says it in chat is read too, and a line that only counts something isn't one", () => {
  const read = (line) => {
    const [q] = questionsOn(`## Needs you\n- ${line}\n`, HOME);
    return q
      ? [
          q.number,
          q.who,
          q.text,
          ...q.options.map((o) => `${o.letter}${o.recommended ? "*" : ""} ${o.label}${o.why ? ` | ${o.why}` : ""}`),
        ]
      : null;
  };
  // A choice whose name quotes a sentence, as HQ's board had it on 2026-12-23. What's in the quotes is one piece.
  assert.deepEqual(
    read(
      `**197.** dotfiles-edits: go ahead with your answer to 196? It takes this only from you, typed in that session. a (pick) Type "Yes, HQ's last message is my answer. Do all four steps without asking again.", since every Herdr install waits on it; drops nothing / b Leave it, and new fixes stay out of your window until it is pushed.`,
    ).slice(3),
    [
      `a* Type "Yes, HQ's last message is my answer. Do all four steps without asking again." | Since every Herdr install waits on it; drops nothing`,
      "b Leave it | And new fixes stay out of your window until it is pushed",
    ],
  );
  for (const [open, close] of ["''", '""', "\u2018\u2019", "\u201c\u201d"])
    assert.deepEqual(
      read(
        `7. hq: which words? a (pick) Say ${open}yes, it's a / b; ok${close}, as now / b don't, users' own win`,
      ).slice(3),
      [`a* Say ${open}yes, it's a / b; ok${close} | As now`, "b don't | Users' own win"],
      open,
    );
  assert.deepEqual(
    read('7. hq: which words? a (pick) Say "yes, now / b Say "no", as before').slice(3),
    ['a* Say "yes | Now', 'b Say "no" | As before'],
    "a quote that never closes splits as before",
  );
  assert.deepEqual(read('7. hq: which words (a, pick: say "yes; or / no" / b: say no)').slice(3), [
    'a* say "yes; or / no"',
    "b say no",
  ]);
  assert.deepEqual(read("7. hq: which one? a (pick) `one, two`, short / b `x/y`").slice(3), [
    "a* one, two | Short",
    "b x/y",
  ]);
  const [ask] = questionsOn(
    '## Needs you\n- 7. `v1.2-bump`: which one (a, pick: say "read [the plan](~/docs/x.md), then go" / b: y)\n',
    "",
  );
  assert.deepEqual([ask.who, ask.options[0].label], ["`v1.2-bump`", 'say "read the plan, then go"']);
  // The choices start where the pick is, or right after the question, and never at a word "a" inside one. HQ's board on 2026-12-24.
  assert.deepEqual(
    read(
      "**322.** hq: show cloud sessions in Herdr too? a (pick) a small Cloud group under your agents, since seven or more are running tonight and a press would open each in the browser; drops a little room in the sidebar / b leave them in the browser, as today. Quick one, no doc",
    ),
    [
      "322",
      "hq",
      "Show cloud sessions in Herdr too?",
      "a* a small Cloud group under your agents | Since seven or more are running tonight and a press would open each in the browser; drops a little room in the sidebar",
      "b leave them in the browser | As today",
    ],
  );
  assert.deepEqual(
    read("7. hq: which group? a (pick) one list, as now / b a small Cloud group, under it / c a page").slice(2),
    ["Which group?", "a* one list | As now", "b a small Cloud group | Under it", "c a page"],
  );
  assert.deepEqual(
    read("7. hq: which group? a one list (now) a bit long, as today / b (pick) a small group, since it fits").slice(2),
    ["Which group?", "a one list (now) a bit long | As today", "b* a small group | Since it fits"],
  );
  assert.deepEqual(
    read("7. hq: is it slow? a bit, on Mac. Which fix? a cache, fast / b (pick) none, simple").slice(2),
    ["Is it slow? a bit, on Mac. Which fix?", "a cache | Fast", "b* none | Simple"],
  );
  // The shapes HQ's board had on 2026-12-21, when the Inbox showed none of them and said nothing needs you.
  assert.deepEqual(
    read(
      "83 (for the summary): one hook instead of four before every command? a (pick) yes, it's quicker; all four share 45 seconds / b keep four. New hook, so it waits for you.",
    ),
    [
      "83",
      "hq",
      "One hook instead of four before every command?",
      "a* yes | It's quicker; all four share 45 seconds",
      "b keep four",
    ],
  );
  assert.deepEqual(
    read(
      "84 (for the summary, a deletion): 94 old copies in ~/docs, 37 beside another doc and 57 alone. a (pick) delete the 37 after checking each / b leave all.",
    ),
    [
      "84",
      "hq",
      "94 old copies in ~/docs, 37 beside another doc and 57 alone",
      "a* delete the 37 after checking each",
      "b leave all",
    ],
  );
  assert.deepEqual(
    read(
      "88 (for the summary, changes a daily control): own-dialogs: stop asking before closing a space? a (pick) yes, nothing is lost / b keep asking, as today.",
    ),
    [
      "88",
      "own-dialogs",
      "Stop asking before closing a space?",
      "a* yes | Nothing is lost",
      "b keep asking | As today",
    ],
  );
  assert.deepEqual(
    read(
      '68 the font list (held for the summary): while he\'s testing, a switch "New font" that gives each doc the next font? a build it (pick) / b leave it out. 1b in ~/docs/fonts/drawing.png; the page remembers.',
    ),
    [
      "68",
      "hq",
      'The font list: while he\'s testing, a switch "New font" that gives each doc the next font?',
      "a* build it",
      "b leave it out",
    ],
  );
  assert.deepEqual(
    read(
      "57 page-row, asked 7:42pm, in ~/docs/review/Tonight.md: the four buttons: a icons on the search row (pick) / b names in a shorter row / c as today. LETTERS SWAPPED.",
    ),
    ["57", "page-row", "The four buttons", "a* icons on the search row", "b names in a shorter row", "c as today"],
  );
  assert.equal(
    questionsOn(
      "## Needs you\n- 57 page-row, asked 7:42pm, in ~/docs/review/Tonight.md: the buttons: a yes (pick) / b no.\n",
      HOME,
    )[0].doc,
    `${HOME}/docs/review/Tonight.md`,
  );
  assert.deepEqual(read("**12** nav: which menu (a, pick: one list / b: two)"), [
    "12",
    "nav",
    "Which menu",
    "a* one list",
    "b two",
  ]);
  assert.deepEqual(read("7. nav: which menu? a (pick) one list / b two."), [
    "7",
    "nav",
    "Which menu?",
    "a* one list",
    "b two",
  ]);
  for (const line of [
    "3 pull requests wait for a review",
    "25a DONE 5:30pm: 23,704 folders deleted",
    "His to do: type /steward once",
    "12 nav: a yes / b no",
    "12 nav: a yes (pick) / c no",
    "12 or 13 ways a (pick) could go",
  ])
    assert.equal(read(line), null, line);
  assert.equal(unreadable("## Needs you\n- 7. approve the plan? a (pick) yes / b no.\n"), false);
});

// How HQ wrote 135 to 138 on 2026-12-22, above Needs you, so the Inbox showed none of them and nothing said so.
const OPEN = "- OPEN **138** hq (12/22): the line under Nothing needs you: a (pick): dry lines from your day / b: none";
test("a question that can't be undone is marked as needing its own answer", () => {
  const alone = (line) => questionsOn(`## Needs you\n${line}\n`, "").map((ask) => Boolean(ask.alone));
  assert.deepEqual(
    alone(
      "- **7.** hq: delete the old repo? a (pick) yes, since nothing uses it; this can't be undone / b no, keep it.",
    ),
    [true],
  );
  assert.deepEqual(
    alone("- **8.** hq: remove the two fonts? a (pick) yes, since neither reads as well / b no, keep them."),
    [false],
  );
  for (const words of [
    "It **can't** be undone",
    "it can't be **undone**",
    "It *cannot*  be undone",
    "it `can't` be undone",
  ])
    assert.deepEqual(alone(`- **9.** hq: delete the old repo? ${words}. a (pick) yes / b no.`), [true], words);
});
test("one marked (live now) right after who asks is live, and reads as it does without the mark", () => {
  const read = (line) => questionsOn(`## Needs you\n${line}\n`, HOME)[0],
    says =
      "what stands beside Finished? a (pick) the time, live now, which fills the gap / b nothing. See ~/docs/x/plan.md";
  const { live, ...rest } = read(`- **231.** agents-list (live now): ${says}`);
  assert.equal(live, true);
  assert.deepEqual(rest, read(`- **231.** agents-list: ${says}`)); // The words alone, in a reason, never count.
  assert.equal(rest.live, undefined);
  assert.equal(
    read("- **4.** docs-looks (live now): serif reading font, on hold.").text,
    "Serif reading font, on hold",
  );
  assert.equal(unreadable("## Needs you\n- **4.** docs-looks (live now): serif reading font.\n"), false);
});
test("a line that marks a pick with none of its choices readable is named, for HQ's check", () => {
  const on = (...lines) => bareOn(`## Needs you\n${lines.join("\n")}\n\n## Workers\n- 9. nobody: a (pick) no\n`);
  assert.deepEqual(
    on(
      "- **138.** hq: which line: a (pick): dry lines / b: none",
      "- 139. hq: which line: a, pick: dry / b: none",
      "- **140** which one? a: dry (pick), b: none",
    ),
    ["138", "139", "140"],
  );
  assert.deepEqual(
    on(
      "- **1.** hq: which one? a (pick) dry lines, since they fit / b none",
      "- 2. hq: which one (a, pick: dry / b: none)",
      "- 3. nav: approve the plan (pick a: yes)",
      "- 4. hq: pick a photo for Home",
      "- **6.** hq: look at the four mocks in Docs, pick one for Home",
      "- 7. hq: open Windows Hello, pick Set up PIN",
      "- 5. hq: remove the two fonts",
      "",
    ),
    [],
  );
  assert.deepEqual(bareOn(null), []);
});
test("a question written where the Inbox can't read it is noticed, on the board and from HQ's message", () => {
  const good =
    "- **138.** hq: which line there? a (pick) dry lines, since they come from your day; drops the jokes / b none.";
  const board = (line, before = "") =>
    `# HQ board\n${before}\n## Needs you\n${line}\n\n## Workers\n- 11. nobody: not a question (pick a: no)\n`;
  const says = "It's live.\n\nNext (reply `138a`)\n- **138.** hq: which line there?\n  - **a.** Dry lines.\n";
  assert.equal(unreadable(board(good)), false);
  assert.equal(unreadable(board(OPEN)), true);
  assert.equal(unreadable(board("", OPEN)), true);
  assert.equal(unreadable(board("", good)), true);
  assert.deepEqual(notShown(says, board(good)), { missing: [], bare: [] });
  for (const wrong of [board(OPEN), board("", OPEN), board("", good), "", null])
    assert.deepEqual(notShown(says, wrong), { missing: ["138"], bare: [] });
  assert.deepEqual(notShown(says, board("- 138. hq: which line there? (a, pick: dry lines / b: none)")), {
    missing: [],
    bare: ["138"],
  });
  // Read, but with none of its choices: the line above moved down and given its dot.
  for (const half of ["which line: a (pick): dry lines / b: none", "which line: a, pick: dry / b: none"])
    assert.deepEqual(notShown(says, board(`- **138.** hq: ${half}`)), { missing: [], bare: ["138"] }, half);
  // What waits on purpose, or only names a number, leaves the board readable.
  for (const other of [
    "## Parked\n- **6.** fonts: which? a (pick) Inter, since it reads best / b Geist.",
    "- **138.** is open, and a (pick) is mine",
    "- **135.** answered a, the pick; build it",
    "- PR 45 is up: he has to pick a reviewer",
  ])
    assert.equal(unreadable(board(good, other)), false, other);
  // One with no pick has no reason to miss.
  assert.deepEqual(notShown(says, board("- **138.** hq: remove the two fonts")), { missing: [], bare: [] });
  // Only the Next block asks. A number before it, or a letter to veto, doesn't.
  assert.deepEqual(notShown("- **7.** done\n- **a.** built\n\nNothing needs you.", null), { missing: [], bare: [] });
});
