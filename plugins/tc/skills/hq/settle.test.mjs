import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs, { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { nodeAs } from "../../../../herdr-app/test/node-as.mjs";
import { tempFolder } from "../../../../herdr-app/test/temp-folder.mjs";
import { Refused, settle } from "./settle.mjs";

const NOW = Date.parse("2027-01-02T20:00:00Z"),
  at = (minutes, from = NOW) => new Date(from + minutes * 60_000).toISOString();
const BOARD = `# Board
## Needs you
- **86.** final-pass: may the window close once today? a (pick) close it once, since the fixes wait; drops an open window / b leave it open. See ~/docs/final/plan.md
- **87.** nav: which color? a (pick) blue, it fits / b red. See ~/docs/final/plan.md
- **88.** cleanup: delete the old repo? It can't be undone. a (pick) delete it, nothing uses it / b keep it
Last question this session: 88
## Workers
- final-pass: herdr, installs after 86 · me
`;
const DOC = `# The final pass

Verdict: needs you: two questions

## Where it stands

It's faster.

## 86. May the window close once today?

Two fixes wait for it.

![The window](window.png)

- **a. Close it once.** Recommended: the fixes wait.
- **b. Leave it open.**

## 87. Which color?

- **a. Blue.** Recommended: it fits.
- **b. Red.**

## For the next session

Notes stay.
`;
const SAYS = "The Herdr window may close and reopen once today.";

// A home with this board and doc, and what was typed in HQ's chat as [minutes from now, words]. 86 was asked an hour ago.
function home(typed, { board = BOARD, doc = DOC, from = NOW } = {}) {
  const at_ = tempFolder("settle"),
    put = (name, text) => {
      mkdirSync(join(at_, name, ".."), { recursive: true });
      writeFileSync(join(at_, name), text);
    };
  put(".local/state/hq/board.md", board);
  put(".local/state/hq/session-id", "s1\n");
  put(".local/state/hq/notes/settled.md", "- 81a (1/2): yes\n");
  put("docs/final/plan.md", doc);
  const asked = {
    type: "assistant",
    timestamp: at(-60, from),
    message: { content: [{ type: "text", text: "- **86.** May it close? **87.** Color? **88.** Delete?" }] },
  };
  const rows = typed.map(([minutes, content]) => ({
    type: "user",
    origin: { kind: "human" },
    timestamp: at(minutes, from),
    message: { content },
  }));
  put(
    ".claude/projects/C--me/s1.jsonl",
    [...rows.filter((_, i) => typed[i][0] < -60), asked, ...rows.filter((_, i) => typed[i][0] >= -60)]
      .map((row) => JSON.stringify(row))
      .join("\n"),
  );
  return at_;
}
const FILES = [".local/state/hq/board.md", ".local/state/hq/notes/settled.md", "docs/final/plan.md"],
  all = (at_) => FILES.map((name) => readFileSync(join(at_, name), "utf8"));
function run(at_, asked, more = {}) {
  const did = [];
  const said = settle(
    { tag: "86a", says: SAYS, ...asked },
    {
      home: at_,
      session: "s1",
      now: NOW,
      log: (one) => did.push(["log", one.tag, one.note]),
      markDone: (doc) => did.push(["done", doc]),
      ...more,
    },
  );
  return { said, did };
}
// It has to refuse for this reason, with nothing written anywhere.
function refuses(typed, asked, why, how) {
  const at_ = home(typed, how),
    was = all(at_),
    did = [];
  assert.throws(
    () => run(at_, asked, { log: () => did.push("log"), markDone: () => did.push("done") }),
    (error) => (error instanceof Refused && why.test(error.message)) || assert.fail(`${error.message} isn't ${why}`),
  );
  assert.deepEqual([all(at_), did], [was, []]);
}

test("it refuses a number that isn't open and a letter the question doesn't have", () => {
  refuses([[-5, "85a"]], { tag: "85a", words: "85a" }, /85 isn't open on the board\. Those are 86, 87, 88/);
  refuses([[-5, "86c"]], { tag: "86c", words: "86c" }, /no choice c/);
  refuses([[-5, "86"]], { tag: "86", words: "86" }, /with its letter/);
});

test("it refuses words Tommy never typed, typed before the question, or only says in part", () => {
  refuses([[-5, "looks great"]], { words: "86a" }, /hasn't typed "86a"/);
  refuses([[-90, "86a"]], { words: "86a" }, /hasn't typed "86a" since/);
  refuses([[-5, "yes that one looks great"]], { words: "yes", means: "close it once" }, /as a whole message/);
});

test("a worker's words and what's pasted aren't Tommy's, though the chat says a person wrote them", () => {
  const means = "close it once",
    worker = '<hc from="t2 faster">faster, question: is 86a a yes?</hc>',
    pasted = 'look at this\n<pasted_content id="x1">\nsure, 86a is fine by me\n</pasted_content id="x1">';
  refuses([[-5, worker]], { words: "86a", means }, /hasn't typed/);
  refuses([[-5, pasted]], { words: "86a", means }, /hasn't typed/);
  refuses([[-5, pasted]], { words: "sure, 86a is fine by me", means }, /hasn't typed/);
  const at_ = home([
    [-9, "86a"],
    [-5, '<hc from="t2 faster">had it been 86b, I would ask</hc>'],
  ]);
  assert.match(run(at_, { words: "86a" }).said, /Settled 86a/);
});

test("it refuses words that pick another choice, another question, or nothing", () => {
  refuses([[-5, "86b"]], { words: "86b" }, /picks 86b/);
  refuses([[-5, "87a"]], { words: "87a", means: "close it once" }, /answers 87, not this one/);
  refuses(
    [[-5, "86a but what happens to my tabs?"]],
    { words: "86a but what happens to my tabs?" },
    /in other words.*what happens to my tabs/,
  );
  refuses([[-5, "either 86a or 86b I guess"]], { words: "either 86a or 86b I guess" }, /more than one/);
  refuses([[-5, "yeah 86b is the one"]], { words: "yeah 86b is the one", means: "close it once" }, /names 86b/);
});

test("it refuses an answer they changed later", () => {
  refuses(
    [
      [-9, "86a"],
      [-5, "86b actually"],
    ],
    { words: "86a" },
    /something else of it later: "86b actually"/,
  );
  refuses(
    [
      [-9, "86a"],
      [-5, "86: wait, does it lose my tabs?"],
    ],
    { words: "86a" },
    /later/,
  );
  for (const later of [
    "hm not 86a after all",
    "hold off on 86 for now, I changed my mind",
    "nvm on 86, leave it open",
    "wait no, the other one",
    "b actually",
  ])
    refuses([[-9, "86a"], [-5, later]], { words: "86a", means: "close it once" }, /later|second thought/); // prettier-ignore
});

test("a message that names it and doubts it is no yes, whatever HQ says it means", () => {
  for (const words of [
    "what does 86a do to my tabs?",
    "I don't want 86a",
    "86a not yet",
    "86a: no",
    "86a, actually no",
    "86a, wait no",
    "86a, not sure yet",
    "86a, leave it open",
    "86a\nnvm",
    "86a 87b\nactually hold off on 86 though",
    "skip 86a",
    "leave 86 open",
    "drop 86",
    "86a is a bad idea",
    "please hold off on 86/87 till tonight",
  ])
    refuses([[-5, words]], { words, means: "close it once" }, /86/);
});

test("more than the pick has to be quoted whole", () => {
  const words = "86a and make the cards blue";
  refuses([[-5, words]], { words: "86a" }, /says more.*make the cards blue/);
  assert.match(run(home([[-5, words]]), { words }).said, /Settled 86a/);
  assert.match(run(home([[-5, "yes 86a please"]]), { words: "86a" }).said, /Settled 86a/);
});

test("what they said after an answer is quoted when it's about it, and shown in any case", () => {
  const two = (...later) => home([[-9, "86a"], ...later.map((said, i) => [-5 + i, said])]);
  for (const later of ["g", "the docs page looks great", "what's 87 about again?", "it's 1/2 already"])
    assert.match(
      run(two(later), { words: "86a" }).said,
      new RegExp(`They typed since: "${later.replace("?", "\\?")}"`),
    );
  for (const later of [
    "86: only while I'm away",
    "86: does it lose my tabs?",
    "is 86 live yet?",
    "actually make the cards blue",
    "give me 86 minutes",
  ]) {
    assert.throws(() => run(two(later), { words: "86a" }), /said this later.*--read/);
    assert.match(run(two(later), { words: "86a", read: ["another one", later] }).said, /Settled 86a/);
  }
  const note = "86: only while I'm away";
  assert.match(run(two(note), { words: "86a", read: [note] }).said, /"86a \/ 86: only while I'm away"/);
  // No quote gets past a doubt of it, or another choice's words.
  for (const later of ["86: leave it open", "86: the other one, not that", "put 85/86 on hold", "86: not yet"])
    assert.throws(() => run(two(later), { words: "86a", read: [later] }), /something else of it later/);
  for (const later of ["nope", "don't", "hm wait", "nope, leave it open"])
    assert.throws(() => run(two(later), { words: "86a" }), /said this later/);
  // Not the next one, but in the other choice's words.
  assert.throws(() => run(two("looks good", "leave it open after all"), { words: "86a" }), /"leave it open after all"/);
  assert.match(run(two(..."qwertyui"), { words: "86a", read: ["q"] }).said, /"q", "w", "e", "r", "t", and 3 more/);
});

test("a pick put right, or with something else in the message, can be filed", () => {
  for (const words of ["86b actually", "no, 86b", "actually 86b", "86b instead"])
    assert.match(run(home([[-9, "86a"], [-5, words]]), { tag: "86b", words }).said, /Settled 86b/); // prettier-ignore
  for (const words of [
    "86a, and don't show it on Home",
    "86a, no need to ask again",
    "86a. The cards should be blue",
    "86a\n\nAlso why is the docs page slow?",
    "87b 86a and how about a darker nav",
  ])
    assert.match(run(home([[-5, words]]), { words }).said, /Settled 86a/);
});

test("a no with no comma after it is no pick, and one with a remark is filed once it's quoted whole", () => {
  refuses([[-5, "no 88a"]], { tag: "88a", words: "no 88a", means: "delete it" }, /clearly say yes/);
  refuses([[-5, "no 88a"]], { tag: "88a", words: "88a" }, /clearly say yes/);
  refuses([[-9, "86a"], [-5, "no 86a"]], { words: "86a", read: ["no 86a"] }, /something else of it later/); // prettier-ignore
  refuses([[-5, "no, 86b"]], { tag: "86b", words: "86b" }, /says more/);
  const means = { a: "close it once", b: "leave it open" };
  for (const [letter, words] of [
    ["b", "no, 86b please"],
    ["b", "no, go with 86b"],
    ["b", "actually no, let's go with 86b"],
    ["b", "no, 86b and 87a"],
    ["b", "changed my mind, 86b"],
    ["b", "nvm, 86b"],
    ["b", "86b after all"],
    ["a", "86a, no border though"],
    ["a", "86a, skip the animation"],
    ["a", "86a and there should be no sound"],
    ["a", "86a, the color is wrong though"],
    ["a", "87b and 86a, no shadows"],
    ["a", "86a, why not show it on Home too?"],
  ])
    assert.match(
      run(home([[-5, words]]), { tag: `86${letter}`, words, means: means[letter] }).said,
      new RegExp(`Settled 86${letter}`),
      words,
    );
});

test("another choice of one word is seen later, and a part of a longer word isn't a choice", () => {
  for (const later of ["red", "red instead", "make it red", "go red please"])
    refuses([[-9, "87a"], [-5, later]], { tag: "87a", words: "87a" }, /said this later/); // prettier-ignore
  const board = BOARD.replace(
      "a (pick) close it once, since the fixes wait; drops an open window",
      "a (pick) no, it waits",
    ),
    doc = DOC.replace("a. Close it once.", "a. No.");
  for (const later of ["86: not yet", "86: nope"])
    assert.throws(
      () => run(home([[-9, "86a"], [-5, later]], { board, doc }), { words: "86a", read: [later] }), // prettier-ignore
      /something else of it later/,
    );
});

test("an earlier HQ's question with the same number is another one", () => {
  const at_ = home([]),
    chat = (id, rows) =>
      writeFileSync(
        join(at_, `.claude/projects/C--me/${id}.jsonl`),
        rows
          .map(([minutes, type, content]) =>
            JSON.stringify({ type, origin: { kind: "human" }, timestamp: at(minutes), message: { content } }),
          )
          .join("\n"),
      ),
    now = [-20, "assistant", [{ type: "text", text: "- **86.** May the window close once today?" }]];
  writeFileSync(join(at_, ".local/state/hq/session-ids"), "s0\ns1\n");
  chat("s0", [[-60, "assistant", [{ type: "text", text: "**86.** Delete the cache?" }]], [-50, "user", "86a"]]); // prettier-ignore
  chat("s1", [now]);
  assert.throws(() => run(at_, { words: "86a" }), /hasn't typed/);
  // The same one counts.
  chat("s0", [[-60, ...now.slice(1)], [-50, "user", "86a"]]); // prettier-ignore
  assert.match(run(at_, { words: "86a" }).said, /Settled 86a/);
});

test("one message can pick one question and answer another in words", () => {
  const words = "87b and yes close the window once";
  assert.match(run(home([[-5, words]]), { words, means: "close it once" }).said, /Settled 86a/);
  refuses([[-5, words]], { words }, /in other words.*--means "close it once"/);
});

test("other words need the choice as the board has it", () => {
  const words = "sure, close my window whenever you need";
  refuses([[-5, words]], { words }, /--means "close it once"/);
  refuses([[-5, words]], { words, means: "leave it open" }, /choice a on the board is "close it once"/);
  assert.deepEqual(run(home([[-5, words]]), { words, means: "Close it once" }).did[0], ["log", "86a", words]);
});

test("a plain g takes the recommended choice, and never what can't be undone", () => {
  assert.match(run(home([[-5, "g"]]), { words: "g" }).said, /Settled 86a/);
  refuses([[-5, "g"]], { tag: "86b", words: "g" }, /picks 86a/);
  refuses([[-5, "g"]], { tag: "88a", words: "g" }, /can't be undone/);
  for (const words of ["ok go", "g 87b", "yes do everything"])
    refuses([[-5, words]], { tag: "88a", words, means: "delete it" }, /can't be undone|not this one|number and letter/);
  assert.match(run(home([[-5, "88a"], [-3, "g"]]), { tag: "88a", words: "88a" }).said, /Settled 88a/); // prettier-ignore
  for (const words of ["yes delete the old repo", "yes keep going"])
    refuses([[-5, words]], { tag: "88a", words, means: "delete it" }, /number and letter/);
  refuses([[-9, "88a"], [-5, "88: keep it"]], { tag: "88a", words: "88a" }, /something else of it later/); // prettier-ignore
  // Only its doc says so.
  const doc = DOC.replace("Two fixes wait for it.", "Two fixes wait for it. This can't be undone.");
  refuses([[-5, "g"]], { words: "g" }, /can't be undone/, { doc });
  refuses([[-5, "g"]], { words: "g" }, /can't be undone/, { doc: doc.replace("## 86. ", "## ") });
});

test("it refuses when the doc asks something else under that letter", () => {
  refuses([[-5, "86a"]], { words: "86a" }, /choice a is b in its doc/, {
    doc: DOC.replace(
      "**a. Close it once.** Recommended: the fixes wait.",
      "**a. Leave it open.** Recommended: no.",
    ).replace("**b. Leave it open.**", "**b. Close it once.**"),
  });
  const other = { doc: DOC.replace("Close it once.", "Restart the whole PC.") };
  refuses([[-5, "86a"]], { words: "86a" }, /"Restart the whole PC\." in its doc.*--doc-choice/, other);
  refuses(
    [[-5, "sure, close my window then"]],
    { words: "sure, close my window then", means: "close it once" },
    /--doc-choice/,
    other,
  );
  assert.match(
    run(home([[-5, "86a"]], other), { words: "86a", "doc-choice": "Restart the whole PC." }).said,
    /Settled/,
  );
  // One that goes on from the board's words says the same.
  const more = { doc: DOC.replace("a. Close it once.", "a. Close it once, and only while you're away.") };
  assert.match(
    run(home([[-5, "86a"]], more), { words: "86a" }).said,
    /in its doc: Close it once, and only while you're away/,
  );
});

test("an answer typed to the HQ before this one counts, and so does one to a question this chat never asked", () => {
  const before = home([[-5, "86a"]]);
  writeFileSync(join(before, ".local/state/hq/session-ids"), "s1\ns2\n");
  assert.match(run(before, { words: "86a" }, { session: "s2" }).said, /Settled 86a/);
  const at_ = home([
      [-9, "g"],
      [-5, "86a"],
    ]),
    chat = join(at_, ".claude/projects/C--me/s1.jsonl");
  writeFileSync(chat, readFileSync(chat, "utf8").replace("**86.**", "86"));
  assert.throws(() => run(at_, { words: "g" }), /hasn't typed "g"/);
  assert.match(run(at_, { words: "86a" }).said, /Settled 86a/);
});

test("an answer sent back from Docs, or changed in another session, speaks against one typed here", () => {
  for (const more of [
    { pick: null, note: "wait, does it lose my tabs?", back: true },
    { pick: "b", typed: "t2" },
    { pick: "b", marked: true },
  ]) {
    const at_ = home([[-9, "86a"]]),
      log = join(at_, ".local/state/activity");
    mkdirSync(log);
    writeFileSync(
      join(log, "2027-01-02.jsonl"),
      `${JSON.stringify({ id: "x", at: at(-5), kind: "decided", title: "86", answers: [{ key: "k", id: "86", title: "May the window close once today?", pick: "a", note: "", doc: `${at_.replaceAll("\\", "/")}/docs/final/plan.md`, ...more }] })}\n`,
    );
    assert.throws(() => run(at_, { words: "86a" }), /something else of it later/, JSON.stringify(more));
  }
});

test("a second thought right after the answer counts, and the log's copy of it doesn't", () => {
  const logged = (typed, ...answers) => {
    const at_ = home(typed),
      log = join(at_, ".local/state/activity");
    mkdirSync(log);
    writeFileSync(
      join(log, "2027-01-02.jsonl"),
      answers
        .map(([minutes, more]) =>
          JSON.stringify({
            id: `x${minutes}`,
            at: at(minutes),
            kind: "decided",
            title: "86",
            answers: [
              {
                key: "k",
                id: "86",
                title: "May the window close once today?",
                pick: null,
                note: "",
                doc: `${at_.replaceAll("\\", "/")}/docs/final/plan.md`,
                ...more,
              },
            ],
          }),
        )
        .join("\n"),
    );
    return at_;
  };
  const back = logged([[-9, "86a"]], [-7.5, { note: "wait, don't close it yet", back: true }]);
  assert.throws(() => run(back, { words: "86a" }), /wait, don't close it yet/);
  assert.throws(() => run(logged([[-9, "86a"]], [-7.5, { pick: "b", typed: "t2" }]), { words: "86a" }), /86b/);
  const words = "86a and make the cards blue";
  const copy = logged([[-9, words]], [-8.9, { pick: "a", note: "make the cards blue", typed: "t2" }], [-4, { pick: "a", note: words, marked: true }]); // prettier-ignore
  assert.match(run(copy, { words }).said, /Settled 86a/);
});

test("a heading that only says options goes with its question", () => {
  const doc = DOC.replace("- **a. Close it once.**", "### Options\n\n- **a. Close it once.**");
  assert.match(run(home([[-5, "86a"]], { doc }), { words: "86a" }).said, /the question is out/);
});

test("a doc that doesn't ask it is left alone", () => {
  const doc = DOC.replace("## 86. ", "## "),
    at_ = home([[-5, "86a"]], { doc });
  assert.match(run(at_, { words: "86a" }).said, /doesn't ask 86 in a way the Inbox reads, so it was left/);
  assert.equal(all(at_)[2], doc);
  assert.doesNotMatch(all(at_)[0], /\*\*86\./);
});

test("nothing else goes from the doc without a word", () => {
  const under = (text) => ({ doc: DOC.replace("- **b. Leave it open.**\n", `- **b. Leave it open.**\n\n${text}\n`) });
  for (const text of ["### What was measured\n\nA lot.", "**What is the repo called?**"])
    refuses([[-5, "86a"]], { words: "86a" }, /part of its own under that question/, under(text));
  assert.match(
    run(home([[-5, "86a"]], under("It took a day.")), { words: "86a" }).said,
    /Went with it.*"It took a day\."/,
  );
  refuses([[-5, "86a"]], { words: "86a" }, /part of its own/, {
    doc: DOC.replace("![The window]", "**What was measured?**\n\nA lot.\n\n![The window]"),
  });
  for (const verdict of ["86, try the drag on your phone", "86 & the drag", "86. Try the drag"])
    refuses([[-5, "86a"]], { words: "86a" }, /--verdict/, { doc: DOC.replace("two questions", verdict) });
  const two = { doc: DOC.replace("two questions", "86, and try the new drag on your phone") };
  refuses([[-5, "86a"]], { words: "86a" }, /--verdict/, two);
  const at_ = home([[-5, "86a"]], two);
  run(at_, { words: "86a", verdict: "needs you: 87, and try the new drag on your phone" });
  assert.match(all(at_)[2], /Verdict: needs you: 87, and try the new drag/);
});

test("an undo goes on past a file it can't read, and names it", () => {
  const at_ = home([[-5, "86a"]]),
    was = all(at_),
    board = join(at_, FILES[0]),
    real = fs.readFileSync;
  let isBusy = false;
  fs.readFileSync = (file, ...rest) => {
    if (isBusy && String(file).endsWith("board.md")) throw Object.assign(new Error("busy"), { code: "EBUSY" });
    return real(file, ...rest);
  };
  try {
    const replace = (file, text) => {
      if (file.endsWith("board.md")) {
        isBusy = true;
        throw new Error("full");
      }
      writeFileSync(file, text);
    };
    assert.throws(
      () => run(at_, { words: "86a" }, { save: { replace } }),
      (error) => error.stuck?.length === 1 && error.stuck[0].endsWith("board.md"),
    );
  } finally {
    fs.readFileSync = real;
  }
  assert.ok(existsSync(board));
  assert.deepEqual(all(at_), was);
});

test("an answer goes in the doc, settled.md and the board, and the other questions stay", () => {
  const at_ = home([[-5, "86a 87b"]]),
    { said, did } = run(at_, { words: "86a 87b" }),
    [board, settled, doc] = all(at_);
  assert.equal(board, BOARD.replace(/- \*\*86\..*\n/, ""));
  assert.match(
    settled,
    /^- 81a \(1\/2\): yes\n- 86a \(1\/2 .*, chat, "86a 87b"\): The Herdr window may close and reopen once today\.\n$/,
  );
  assert.equal(
    doc,
    DOC.replace(/## 86\.[\s\S]*?(?=## 87\.)/, `**Settled January 2 (86a):** ${SAYS}\n\n`).replace(
      "two questions",
      "question 87",
    ),
  );
  // 87 still waits there, so the doc isn't done.
  assert.deepEqual(did, [["log", "86a", ""]]);
  assert.match(said, /Still asked there: 87/);
  assert.match(said, /still names 86: - final-pass: herdr, installs after 86/);
  // The sentence goes over the questions, not under the first one's choices.
  run(at_, { tag: "87b", words: "86a 87b", says: "The color is red from now on." });
  assert.match(
    all(at_)[2],
    /good, nothing for you: with HQ[\s\S]*It's faster\.\n\n\*\*Settled January 2 \(86a\)[^\n]*\n\n\*\*Settled January 2 \(87b\)[^\n]*\n\n## For the next/,
  );
});

test("a doc of Windows line ends keeps them", () => {
  const at_ = home([[-5, "86a"]], { doc: DOC.replaceAll("\n", "\r\n") });
  run(at_, { words: "86a" });
  assert.doesNotMatch(all(at_)[2], /[^\r]\n/);
});

test("when any step fails, everything written before it goes back", () => {
  for (const [i, name] of ["docs/final/plan.md", "settled.md", "board.md"].entries()) {
    const at_ = home([[-5, "86a"]]),
      was = all(at_);
    let tries = 0;
    const replace = (file, text) => {
      if (tries++ === i) {
        // Cut off halfway, which is the worst a disk can do.
        if (i) writeFileSync(file, text.slice(0, 20));
        throw Object.assign(new Error("full"), { code: "ENOSPC" });
      }
      writeFileSync(file, text);
    };
    assert.throws(
      () => run(at_, { words: "86a" }, { save: { replace } }),
      (error) => {
        // One left cut off isn't what it wrote, so it's named rather than guessed at.
        assert.deepEqual(error.stuck?.length ?? 0, i ? 1 : 0, name);
        return true;
      },
    );
    const now = all(at_),
      cut = { 1: 1, 2: 0 }[i];
    assert.deepEqual(
      now.filter((_, n) => n !== cut),
      was.filter((_, n) => n !== cut),
      name,
    );
  }
  const at_ = home([[-5, "86a"]]),
    was = all(at_);
  assert.throws(
    () =>
      run(
        at_,
        { words: "86a" },
        {
          log: () => {
            throw new Refused("no log");
          },
        },
      ),
    /no log/,
  );
  assert.deepEqual(all(at_), was);
});

test("a doc someone saved meanwhile is left alone, and so is the rest", () => {
  const at_ = home([[-5, "86a"]]),
    was = all(at_),
    doc = join(at_, FILES[2]);
  assert.throws(
    () => run(at_, { words: "86a" }, { log: () => writeFileSync(doc, `${DOC}More.\n`) }),
    /plan\.md was changed just now/,
  );
  assert.deepEqual(all(at_), [was[0], was[1], `${DOC}More.\n`]);
});

test("an answer sent from Docs counts, and one a session marked itself doesn't", () => {
  const sent = (more) => {
    const at_ = home([]),
      log = join(at_, ".local/state/activity");
    mkdirSync(log);
    writeFileSync(
      join(log, "2027-01-02.jsonl"),
      `${JSON.stringify({ id: "x", at: at(-5), kind: "decided", title: "86a: Close it once", answers: [{ key: "k", id: "86", title: "May the window close once today?", pick: "a", note: "", doc: `${at_.replaceAll("\\", "/")}/docs/final/plan.md`, ...more }] })}\n`,
    );
    return at_;
  };
  assert.match(run(sent({}), { words: "86a" }).said, /in Docs or the sidebar: "86a"/);
  assert.throws(() => run(sent({ marked: true }), { words: "86a" }), /hasn't typed/);
  assert.throws(() => run(sent({ pick: "b" }), { words: "86b" }), /picks 86b/);
});

test("the command itself files an answer with the real log, and leaves it all when Herdr says no", () => {
  const from = Date.now(),
    at_ = home([[-5, "86a"]], { from }),
    bin = join(at_, "bin"),
    me = { address: "t1", labels: { "tc.agent": "hq", "tc.session": "s1" } };
  mkdirSync(bin);
  mkdirSync(join(at_, ".config/herdr-app"), { recursive: true });
  writeFileSync(join(at_, ".config/herdr-app/shared.json"), "{}");
  nodeAs(join(bin, "hc"));
  const command = (...args) =>
    spawnSync(process.execPath, [fileURLToPath(new URL("settle.mjs", import.meta.url)), ...args], {
      encoding: "utf8",
      cwd: at_,
      env: {
        ...process.env,
        HOME: at_,
        USERPROFILE: at_,
        HERDR_APP_HOME: "",
        HC_SESSION: "",
        HC_TERMINAL_ID: "t1",
        PATH: `${bin}${delimiter}${process.env.PATH}`,
      },
    });
  const was = all(at_);
  writeFileSync(join(at_, "get"), "process.exit(1)");
  const no = command("86a", SAYS, "--words", "86a");
  assert.equal(no.status, 1, no.stdout);
  assert.match(no.stderr, /^Nothing was settled: the activity log didn't take it/);
  assert.deepEqual(all(at_), was);
  writeFileSync(join(at_, "get"), `console.log(${JSON.stringify(JSON.stringify(me))})`);
  const yes = command("86a", SAYS, "--words", "86a");
  assert.equal(yes.status, 0, yes.stderr);
  assert.doesNotMatch(all(at_)[0], /\*\*86\./);
  const log = join(at_, ".local/state/activity");
  assert.match(
    fs
      .readdirSync(log)
      .filter((name) => name.endsWith(".jsonl"))
      .map((name) => readFileSync(join(log, name), "utf8"))
      .join(""),
    /"marked":true/,
  );
  assert.equal(command("86a", SAYS, "--words", "86a").status, 1);
  assert.equal(command("86a").status, 64);
  assert.ok(!existsSync(`${join(at_, FILES[0])}.new`));
});
