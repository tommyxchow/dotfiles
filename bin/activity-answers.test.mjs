import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { append, entriesOn } from "./activity.mjs";
import {
  answersIn,
  askLine,
  asksOf,
  begunIn,
  mayWaitFor,
  heardIn,
  waitsFor,
  isSettledBy,
  uncarded,
  dayOf,
  entriesIn,
  linesIn,
} from "../herdr-app/shared/activity.js";
import {
  SCRIPT,
  temp,
  at,
  realNow,
  time,
  clocked,
  setting,
  logIn,
  program,
  cli,
  inHerdr,
  written,
  questionAt,
  asked,
  answersOf,
  type,
  brief,
} from "./activity.fixture.mjs";
import { PATIENCE } from "../herdr-app/test/patience.mjs";

test("a typed answer uses the chat that submitted it, and a marked one the session on the terminal", () => {
  const where = asked([questionAt("/d/a.md", "20"), questionAt("/d/b.md", "21"), questionAt("/d/c.md", "22")], {
    me: { address: "t7", name: "nav", labels: { "tc.session": "after-clear" } },
  });
  type(where, "20a", { session_id: "before-clear" });
  assert.equal(cli(["answer", "21b"], where).status, 0);
  assert.equal(cli(["add", "decided", "22a: One"], where).status, 0);
  assert.deepEqual(
    answersOf(where).map((a) => a.asker),
    ["before-clear", "after-clear", "after-clear"],
  );
});

test("HQ's own unmarked board questions keep its chat for typed and marked answers", () => {
  const where = asked([], {
    board: "## Needs you\n- 30. hq: menu look (a, pick: one / b: two)\n- 31. hq: font (a, pick: one / b: two)\n",
    me: { address: "t4", labels: { "tc.agent": "hq", "tc.session": "current" } },
  });
  type(where, "30b", { session_id: "typed" });
  assert.equal(cli(["answer", "31a"], where).status, 0);
  assert.deepEqual(
    answersOf(where).map((a) => a.asker),
    ["typed", "current"],
  );
});

test("a word in brackets leaves the answer with HQ or the worker whose address follows it", () => {
  const where = asked([], {
    board:
      "## Needs you\n- 30. hq (today): menu look (a, pick: one / b: two)\n- 31. nav (tomorrow) (vps/t3): font (a, pick: one / b: two)\n",
    me: { address: "t4", labels: { "tc.agent": "hq", "tc.session": "boss" } },
    others: [{ address: "vps/t3", status: "idle", labels: { "tc.session": "worker" } }],
  });
  assert.equal(cli(["answer", "30a", "31b"], where).status, 0);
  assert.deepEqual(
    answersOf(where).map((a) => a.asker),
    ["boss", "worker"],
  );
});

test("a board answer can't give a closed worker's question to the only nav left", () => {
  const where = asked([], {
    board:
      "## Needs you\n- 30. nav: menu look (a, pick: one / b: two)\n- 31. nav (t2cv): font (a, pick: one / b: two)\n",
    me: { address: "t4", labels: { "tc.agent": "hq", "tc.session": "boss" } },
    others: [{ name: "nav", address: "t8", status: "working", labels: { "tc.session": "new" } }],
  });
  type(where, "30b 31a", { session_id: "boss" });
  assert.deepEqual(
    answersOf(where).map((a) => [a.who, a.asker]),
    [
      ["nav", undefined],
      ["nav", undefined],
    ],
  );
});

test("a worker HQ picked up has its name only as a label, which can outlive the session", () => {
  const where = asked([], {
    board:
      "## Needs you\n- 30. nav (t9): menu look (a, pick: one / b: two)\n- 31. nav (t8): font (a, pick: one / b: two)\n",
    me: { address: "t4", labels: { "tc.agent": "hq", "tc.session": "boss" } },
    others: [
      { address: "t8", status: null, labels: { "tc.agent": "nav", "tc.session": "gone" } },
      { address: "t9", status: "idle", labels: { "tc.agent": "nav", "tc.session": "worker" } },
    ],
  });
  assert.equal(cli(["answer", "30a", "31b"], where).status, 0);
  assert.deepEqual(
    answersOf(where).map((a) => a.asker),
    ["worker", undefined],
  );
});

test("a pick typed to the session that asked is written down once, with its question", () => {
  const where = asked([questionAt("/d/a.md", "20"), questionAt("/d/b.md", "21", "t9")]);
  type(where, "20b but smaller, 21a");
  type(where, "20b but smaller, 21a");
  assert.deepEqual(
    brief(answersOf(where)),
    [["20", "b", "but smaller, 21a", false, "t7", "t7"]],
    "21 is another session's",
  );
  const [entry] = entriesOn(dayOf(Date.now()), join(where.home, ".local/state/activity"));
  assert.deepEqual([entry.kind, entry.title, entry.by], ["decided", "20b: Two. Question 20?", "nav"]);
  type(where, "20: neither");
  assert.deepEqual(brief(answersOf(where)).at(-1), ["20", "", "neither", true, "t7", "t7"]);
});

// Claude Code hands its hook a session's first prompt from the command line as if a person had typed it (2026-12-25).
test("a brief a session was started with answers nothing, and what the person types there after it does", () => {
  const notes = `Build R1 and R3, each as its option a. Leave R2 alone: it's question 378 and waits on Tommy.

Notes per pick:
- R1: reword dispatch.md:9 and trim at least as many bytes from the same file.
- R3: inside the existing hq-wait.sh, 45 minutes, once per silence, no new script.`,
    asks = ["R1", "R2", "R3"].map((id) => questionAt(`/d/${id}.md`, id)),
    startedWith = (said, more = {}) =>
      asked(asks, { me: { address: "t7", name: "nav", argv: ["claude", "--name", "nav", said], ...more } });
  for (const said of [notes, `${notes}\n- R2: a`, "R2: a"]) {
    const where = startedWith(said);
    type(where, said);
    type(where, `${said.replaceAll("\n", "\r\n")}\n`);
    assert.deepEqual(answersOf(where), [], said);
    type(where, "R2: b");
    assert.deepEqual(brief(answersOf(where)), [["R2", "b", "", false, "t7", "t7"]]);
  }
  // One started in a shell, whose own command says nothing of it.
  const inShell = startedWith("-l", { foreground: { argv: ["claude", notes] } });
  type(inShell, notes);
  assert.deepEqual(answersOf(inShell), []);
});

test("what the transcript says no person typed answers nothing, and what one typed does, also when it isn't there yet", () => {
  const said = (text, more) => ({ type: "user", message: { role: "user", content: text }, ...more }),
    person = { origin: { kind: "human" }, promptSource: "typed" },
    told = (lines, prompt = "20a") => {
      const where = asked([questionAt("/d/a.md", "20")]),
        file = join(where.home, "transcript.jsonl");
      writeFileSync(file, lines.map((line) => `${JSON.stringify(line)}\n`).join(""));
      type(where, prompt, { transcript_path: file });
      return answersOf(where).map((one) => one.pick);
    };
  const reminder = said("20a", { isMeta: true, promptSource: "system" }),
    peer = said("20a", { isMeta: true, promptSource: "system", origin: { kind: "peer", name: "hq" } });
  assert.deepEqual(told([reminder]), [], "a reminder a session set for itself");
  assert.deepEqual(told([peer]), [], "another session's");
  assert.deepEqual(told([said("20a", person)]), ["a"]);
  assert.deepEqual(told([reminder, said("20a", person)]), ["a"], "the person says the same after it");
  assert.deepEqual(told([said([{ type: "text", text: "20a" }], person)]), ["a"], "with a picture beside it");
  assert.deepEqual(told([said("thanks", person)]), ["a"], "not written yet");
  assert.deepEqual(told([said("20a", { promptSource: "sdk" })]), [], "a `claude -p` that a session runs");
  // Real lines say when, and one typed while a turn runs is kept in another shape.
  const ago = (ms) => ({ timestamp: new Date(Date.now() - ms).toISOString() }),
    midTurn = (prompt, kind) => ({
      type: "attachment",
      attachment: { type: "queued_command", prompt, origin: { kind } },
    });
  assert.deepEqual(told([{ ...reminder, ...ago(3_600_000) }]), ["a"], "an old reminder's words, typed now");
  assert.deepEqual(told([{ ...reminder, ...ago(2000) }]), []);
  assert.deepEqual(
    told([
      { ...said("20a", person), ...ago(3_600_000) },
      { ...reminder, ...ago(0) },
    ]),
    [],
  );
  assert.deepEqual(told([{ ...reminder, ...ago(9000) }, midTurn("20a", "human")]), ["a"]);
  assert.deepEqual(told([midTurn([{ type: "text", text: "20a" }], "human")]), ["a"]);
  assert.deepEqual(told([midTurn("20a", "peer")]), []);
  assert.deepEqual(told([], '<cross-session-message from="x" from-name="hq">\n20a\n</cross-session-message>'), []);
  assert.deepEqual(
    told([], 'Another Claude session sent a message:\n<agent-message from="x">\n20a\n</agent-message>'),
    [],
  );
});

test("HQ hears an answer to any agent's question and to its board's, and a plain message writes nothing", () => {
  const where = asked([questionAt("/d/a.md", "20")], {
    board: "## Needs you\n\n- 30. nav (t7): menu look (a, pick: one / b: two)\n",
    me: { address: "t4", labels: { "tc.agent": "hq", "tc.session": "boss" } },
    others: [{ address: "t7", name: "nav", status: "idle", labels: { "tc.session": "worker" } }],
  });
  type(where, "why is 20 still open?");
  assert.deepEqual(answersOf(where), []);
  type(where, "20a 30b", { session_id: "boss" });
  assert.deepEqual(
    answersOf(where).map((a) => a.asker),
    ["worker", "worker"],
  );
  assert.deepEqual(brief(answersOf(where)), [
    ["20", "a", "", false, "t7", "t4"],
    ["30", "b", "", false, "", "t4"],
  ]);
  assert.deepEqual(
    answersOf(where).map((one) => one.who),
    [undefined, "nav"],
    "whose line it was, since HQ can give the number to another",
  );
});

test("a letter typed to HQ for a question a doc has too is the choice on HQ's board", () => {
  const HQ = { address: "t4", labels: { "tc.agent": "hq" } },
    docIn = ({ home }) => `${home.replaceAll("\\", "/")}/docs/a.md`;
  const ask = (more, me = HQ) => {
    const where = asked([], {
      board: `## Needs you\n\n- 20. nav: question 20 (${more} / b: Two). In ~/docs/a.md\n`,
      me,
    });
    writeFileSync(
      join(where.home, ".config/herdr-app/shared.json"),
      JSON.stringify({ "tc.docs.questions": [questionAt(docIn(where), "20")] }),
    );
    return where;
  };
  const told = (where) => answersOf(where).map((one) => [one.key, one.pick, one.says, one.doc === docIn(where)]),
    other = ask("a, pick: wait");
  type(other, "20a");
  assert.deepEqual(told(other), [["board-20", "a", "wait", true]], "its words, where the doc's a is another choice");
  // Their own words with the pick are the answer, whatever a session marks after it, but not another pick.
  const theirs = ask("a, pick: wait");
  type(theirs, "20b but blue");
  cli(["answer", "20b"], theirs);
  assert.deepEqual(
    answersOf(theirs).map((one) => [one.pick, one.marked ?? false]),
    [["b", false]],
  );
  cli(["answer", "20a"], theirs);
  assert.deepEqual(
    answersOf(theirs).map((one) => [one.pick, one.marked ?? false]),
    [
      ["b", false],
      ["a", true],
    ],
  );
  const marked = ask("a, pick: wait");
  assert.match(cli(["answer", "20a"], marked).stdout, /Marked 20/);
  assert.deepEqual(told(marked), [["board-20", "a", "wait", true]]);
  for (const words of ["a, pick: **One**", "a, pick"]) {
    const same = ask(words);
    type(same, "20a");
    assert.deepEqual(told(same), [["k20", "a", "One", true]], "the doc's own, where the board says nothing else");
  }

  const nobodys = ask("a, pick: wait", { address: "t7", name: "nav" }),
    file = join(nobodys.home, ".config/herdr-app/shared.json"),
    shared = JSON.parse(readFileSync(file, "utf8"));
  shared["tc.docs.questions"][0].to = { address: null, name: null };
  writeFileSync(file, JSON.stringify(shared));
  assert.match(
    cli(["answer", "20a"], nobodys).stdout,
    /Marked 20/,
    "a doc's whose session isn't known, by any session",
  );

  const own = ask("a, pick: wait", { address: "t7", name: "nav" });
  type(own, "20a");
  assert.deepEqual(told(own), [["k20", "a", "One", true]], "typed to the session that asked, it's the doc's");
});

test("a question that came back as it was can be answered in the same words again", () => {
  const where = asked([questionAt("/d/a.md", "20")]),
    file = join(where.home, ".config/herdr-app/shared.json");
  type(where, "20: show more");
  const state = JSON.parse(readFileSync(file, "utf8"));
  writeFileSync(
    file,
    JSON.stringify({
      ...state,
      "tc.docs.answers": { "/d/a.md": { said: { k20: { note: "show more", returned: true } } } },
    }),
  );
  type(where, "20: show more");
  assert.equal(answersOf(where).length, 2);
  // Asked afresh, with nothing kept, a while after.
  const day = join(
    where.home,
    ".local/state/activity",
    readdirSync(join(where.home, ".local/state/activity")).find((name) => name.endsWith(".jsonl")),
  );
  writeFileSync(
    day,
    readFileSync(day, "utf8").replace(
      /"at":"([^"]+)"/g,
      (_, at) => `"at":"${new Date(Date.parse(at) - 120_000).toISOString()}"`,
    ),
  );
  writeFileSync(file, JSON.stringify(state));
  type(where, "20: show more");
  assert.equal(answersOf(where).length, 3);
});

test("the same letter for a question that took over the number is an answer of its own", () => {
  const ask = (title, a) => `## Needs you\n\n- 20. nav: ${title} (a, pick: ${a} / b: no)\n`,
    where = asked([], { board: ask("the release", "wait"), me: { address: "t4", labels: { "tc.agent": "hq" } } });
  const now = (title, a) => writeFileSync(join(where.home, ".local/state/hq/board.md"), ask(title, a)),
    says = () => answersOf(where).map((one) => `${one.title}: ${one.says}`);
  type(where, "20a");
  type(where, "20a");
  assert.equal(says().length, 1, "the same one twice is one");
  now("the release", "deploy");
  type(where, "20a");
  assert.equal(says().length, 2, "its choices changed");
  now("the [menu](x.md)", "**deploy**");
  type(where, "20a");
  type(where, "20a");
  assert.equal(says().length, 3, "it asks something else");
});

test("a line on HQ's board with only letters is answered in its doc's words when it asks the same, and as itself when it asks something else or has a letter the doc lacks", () => {
  const typed = (line, said) => {
    const where = asked([], {
        board: `## Needs you\n\n- 20. nav: ${line}. In ~/docs/a.md\n`,
        me: { address: "t4", labels: { "tc.agent": "hq" } },
      }),
      doc = `${where.home.replaceAll("\\", "/")}/docs/a.md`;
    writeFileSync(
      join(where.home, ".config/herdr-app/shared.json"),
      JSON.stringify({ "tc.docs.questions": [questionAt(doc, "20")] }),
    );
    type(where, said);
    return answersOf(where).map((one) => [one.title, one.pick, one.says]);
  };
  assert.deepEqual(typed("question 20 (pick b)", "20b"), [["Question 20?", "b", "Two"]]);
  assert.deepEqual(
    typed("approve the merge (pick a)", "20a").map(([title, pick, says]) => [title, pick, says || ""]),
    [["Approve the merge", "a", ""]],
  );
  assert.deepEqual(
    typed("question 20 (a / b / c, pick c)", "20c").map(([, pick]) => pick),
    ["c"],
  );
});

test("a decision logged with the capital the app shows answers its question as the small letter does", () => {
  for (const tag of ["20b", "20B"]) {
    const where = asked([questionAt("/d/a.md", "20")]);
    cli(["add", "decided", `${tag}: Two`], where);
    assert.deepEqual(
      answersOf(where).map((one) => one.pick),
      ["b"],
      tag,
    );
  }
});

test("HQ's line that asks something else than its doc is answered as the line, and a line given to another worker again", () => {
  const board = (who, title) => `## Needs you\n\n- 20. ${who}: ${title} (a, pick: One / b: Two). In ~/docs/a.md\n`,
    where = asked([], { board: board("one", "enable sharing"), me: { address: "t4", labels: { "tc.agent": "hq" } } });
  const doc = `${where.home.replaceAll("\\", "/")}/docs/a.md`,
    open = {
      "tc.docs.questions": [
        { ...questionAt(doc, "20"), questions: [{ ...questionAt(doc, "20").questions[0], title: "Disable sharing?" }] },
      ],
    },
    file = join(where.home, ".config/herdr-app/shared.json");
  writeFileSync(file, JSON.stringify(open));
  type(where, "20a");
  type(where, "20a");
  assert.deepEqual(
    answersOf(where).map((one) => [one.key, one.title]),
    [["board-20", "Enable sharing"]],
  );
  writeFileSync(join(where.home, ".local/state/hq/board.md"), board("two", "enable sharing"));
  type(where, "20a");
  assert.deepEqual(
    answersOf(where).map((one) => one.who),
    ["one", "two"],
  );

  const own = asked([questionAt("/d/a.md", "20")]);
  writeFileSync(
    join(own.home, ".config/herdr-app/shared.json"),
    JSON.stringify({
      "tc.docs.questions": [questionAt("/d/a.md", "20")],
      "tc.docs.answers": { "/d/a.md": { said: { k20: { pick: null, note: "", corrects: { sent: 5, note: "" } } } } },
    }),
  );
  cli(["add", "decided", "20a: One"], own);
  assert.deepEqual(answersOf(own), [], "one being changed is still to be answered by hand");
});

test("a message read late doesn't undo what was answered after it was typed", () => {
  const where = asked([questionAt("/d/a.md", "20")]);
  type(where, "20b");
  type(where, "20a", { typed_at: Date.now() - 60_000 });
  assert.deepEqual(
    answersOf(where).map((one) => one.pick),
    ["b"],
  );
  type(where, "20a", { typed_at: Date.now() });
  assert.deepEqual(
    answersOf(where).map((one) => one.pick),
    ["b", "a"],
  );
});

test("a decision a session logs itself answers the open questions its title names, and no others", () => {
  const docs = () => [
      questionAt("/d/a.md", "20"),
      questionAt("/d/b.md", "21", "t9"),
      questionAt("/d/c.md", "22", null),
    ],
    decide = (where, title, more = []) => cli(["add", "decided", title, ...more], where);
  const picks = (where) => brief(answersOf(where)).map(([id, pick]) => id + pick);
  const own = asked(docs());
  assert.equal(decide(own, "20b, 21a and 22a: Two; One").status, 0);
  assert.deepEqual(
    brief(answersOf(own)),
    [
      ["20", "b", "", false, "t7", "t7"],
      ["22", "a", "", false, "", "t7"],
    ],
    "21 is another session's, and nobody is known to have asked 22",
  );
  assert.equal(entriesOn(dayOf(Date.now()), join(own.home, ".local/state/activity")).length, 1, "in the one entry");
  const other = asked(docs());
  decide(other, "22a: Something else entirely");
  assert.deepEqual(picks(other), [], "a doc nobody is known to have asked takes the choice's own words");
  const hq = asked(docs(), {
    board: "## Needs you\n\n- 30. nav: menu look (a, pick: one / b: two)\n",
    me: { address: "t4", labels: { "tc.agent": "hq" } },
  });
  decide(hq, "21b: Two");
  decide(hq, "30a: One");
  assert.deepEqual(picks(hq), ["21b", "30a"]);
  for (const title of [
    "Usage rule goes in the global file (2 of 3 checks ran)",
    "20z: One",
    "20: One",
    "We kept 20b out of it",
    "Shipped (20a, maybe)",
    "Dropped the wide list (20b)",
    "20a and 20b: Both looks were weak",
    "20b: Dropped, it was two wide",
    "20b: Twofold wins",
    "20b: Not two",
  ])
    decide(hq, title);
  assert.equal(answersOf(hq).length, 2, "words that only mention one");
  assert.equal(
    decide({ ...own, env: { ...own.env, HC_TERMINAL_ID: "" } }, "20a: One").status,
    0,
    "and outside Herdr it's still logged",
  );
});

test("a decision's title never replaces an answer the person gave", () => {
  const where = asked([questionAt("/d/a.md", "20")]);
  type(where, "20b but blue");
  assert.equal(cli(["add", "decided", "20b: Two, in blue"], where).status, 0);
  assert.deepEqual(
    brief(answersOf(where)).map((one) => one.slice(0, 3)),
    [["20", "b", "but blue"]],
  );
  const sent = asked([questionAt("/d/a.md", "20")]),
    file = join(sent.home, ".config/herdr-app/shared.json"),
    shared = JSON.parse(readFileSync(file, "utf8"));
  const [doc] = shared["tc.docs.questions"];
  writeFileSync(
    file,
    JSON.stringify({
      ...shared,
      "tc.docs.answers": { [doc.key]: { said: { [doc.questions[0].key]: { pick: "b", note: "blue", sent: 5 } } } },
    }),
  );
  cli(["add", "decided", "20a: One"], sent);
  assert.deepEqual(answersOf(sent), []);
  writeFileSync(
    file,
    JSON.stringify({
      ...shared,
      "tc.docs.answers": { [doc.key]: { said: { [doc.questions[0].key]: { pick: null, note: "a long draft" } } } },
    }),
  );
  cli(["add", "decided", "20a: One"], sent);
  assert.deepEqual(answersOf(sent), [], "nor a note being written");
  for (const pick of ["b", "a"]) {
    writeFileSync(
      file,
      JSON.stringify({
        ...shared,
        "tc.docs.answers": { [doc.key]: { said: { [doc.questions[0].key]: { pick, note: "" } } } },
      }),
    );
    cli(["add", "decided", "20a: One"], sent);
    assert.deepEqual(answersOf(sent), [], `nor a pick still to send, ${pick}`);
  }
});

test("an answer a session marks itself says so, and one the person typed doesn't", () => {
  const marks = (where) => answersOf(where).map((one) => [one.pick, one.marked ?? false]);
  const byItself = asked([questionAt("/d/a.md", "20")]);
  cli(["answer", "20a"], byItself);
  assert.deepEqual(marks(byItself), [["a", true]]);
  const logged = asked([questionAt("/d/a.md", "20")]);
  cli(["add", "decided", "20a: One"], logged);
  assert.deepEqual(marks(logged), [["a", true]]);
  const typed = asked([questionAt("/d/a.md", "20")]);
  type(typed, "20a");
  assert.deepEqual(marks(typed), [["a", false]]);
  cli(["answer", "20a"], typed);
  assert.deepEqual(marks(typed), [["a", false]], "marking it again changes nothing");
  // The person's own word is written down even where the session had already said the same.
  type(byItself, "20a");
  assert.deepEqual(marks(byItself), [
    ["a", true],
    ["a", false],
  ]);
});

test("a session's own question comes before one with its number in a doc whose session has closed", () => {
  const where = asked([questionAt("/d/a.md", "20"), questionAt("/d/old.md", "20", null)]);
  assert.equal(cli(["answer", "20b"], where).status, 0);
  assert.deepEqual(
    answersOf(where).map((one) => one.doc),
    ["/d/a.md"],
  );
  // Its own is off the list once it's answered, and the number still means that one.
  const file = join(where.home, ".config/herdr-app/shared.json"),
    shared = JSON.parse(readFileSync(file, "utf8"));
  writeFileSync(
    file,
    JSON.stringify({
      ...shared,
      "tc.docs.questions": shared["tc.docs.questions"].map((doc) => ({ ...doc, needs: doc.path === "/d/old.md" })),
    }),
  );
  assert.match(cli(["answer", "20b"], where).stderr, /question 20 was just answered in another doc, .* --doc <path>/);
  cli(["add", "decided", "20b: Two"], where);
  assert.equal(answersOf(where).length, 1);
  assert.equal(cli(["answer", "20b", "--doc", "/d/a.md"], where).status, 64, "that one isn't open");
  const old = questionAt(join(where.home, "old.md").replaceAll("\\", "/"), "20", null);
  writeFileSync(file, JSON.stringify({ ...shared, "tc.docs.questions": [old] }));
  assert.equal(cli(["answer", "20b", "--doc", old.path], where).stdout, "Marked 20 answered.\n");
});

test("HQ hears every agent's answers, so it says which doc when two questions share a number", () => {
  const me = { address: "t4", labels: { "tc.agent": "hq" } },
    docs = (to) => [questionAt("/d/a.md", "20", to), questionAt("/d/b.md", "20", null)];
  const where = asked(docs("t1"), { me });
  assert.match(cli(["answer", "20a"], where).stderr, /two open questions are number 20, so say which with --doc/);
  cli(["add", "decided", "20a: One"], where);
  assert.deepEqual(answersOf(where), []);
  assert.equal(
    cli(
      ["answer", "20a", "--doc", resolve("/d/b.md")],
      asked([questionAt(resolve("/d/b.md").replaceAll("\\", "/"), "20", null), questionAt("/d/a.md", "20", "t1")], {
        me,
      }),
    ).stdout,
    "Marked 20 answered.\n",
  );
  // Its own still comes before a doc's nobody is known to have asked.
  const own = asked(docs("t4"), { me });
  assert.equal(cli(["answer", "20a"], own).status, 0);
  assert.deepEqual(
    answersOf(own).map((one) => one.doc),
    ["/d/a.md"],
  );
  // The one it just heard is off the list, and the number still means that one.
  const heard = asked(docs("t1"), { me }),
    file = join(heard.home, ".config/herdr-app/shared.json"),
    shared = JSON.parse(readFileSync(file, "utf8")),
    show = (doc) => writeFileSync(file, JSON.stringify({ ...shared, "tc.docs.questions": [doc] }));
  show(shared["tc.docs.questions"][0]);
  type(heard, "20a");
  show(shared["tc.docs.questions"][1]);
  assert.match(cli(["answer", "20a"], heard).stderr, /question 20 was just answered in another doc/);
});

test("a second thought typed to HQ isn't taken for another agent's question with the same number", () => {
  const me = { address: "t4", labels: { "tc.agent": "hq" } },
    b = resolve("/d/b.md").replaceAll("\\", "/");
  const where = asked([questionAt("/d/a.md", "20", "t1"), questionAt(b, "20", "t2")], { me }),
    file = join(where.home, ".config/herdr-app/shared.json"),
    shared = JSON.parse(readFileSync(file, "utf8"));
  const show = (i) =>
      writeFileSync(file, JSON.stringify({ ...shared, "tc.docs.questions": [shared["tc.docs.questions"][i]] })),
    docs = () => answersOf(where).map((one) => `${one.doc} ${one.pick}`);
  show(0);
  type(where, "20a");
  show(1);
  type(where, "20b");
  assert.deepEqual(docs(), ["/d/a.md a"]);
  assert.match(cli(["answer", "20b"], where).stderr, /question 20 was just answered in another doc/);
  assert.equal(cli(["answer", "20b", "--doc", b], where).status, 0);
  type(where, "20a");
  assert.deepEqual(docs(), ["/d/a.md a", `${b} b`, `${b} a`], "once that one is answered, the number means it");
});

test("an answer typed to HQ is written down when the same number was answered elsewhere long before", () => {
  const me = { address: "t4", labels: { "tc.agent": "hq" } },
    heard = (doc, hours) => ({
      at: Date.now() - hours * 3_600_000,
      answer: { id: "20", key: "k", title: "Which?", pick: "a", doc, to: "t1", typed: "t4" },
    });
  for (const to of [null, "t2"])
    for (const earlier of [[heard("/d/a.md", 20)], [heard("/d/a.md", 0.7), heard("/d/b.md", 0.5)]]) {
      const where = asked([questionAt("/d/b.md", "20", to)], { me });
      for (const { at, answer } of earlier)
        append(
          { id: `e${at}`, kind: "decided", title: "20a: One", answers: [answer] },
          at,
          join(where.home, ".local/state/activity"),
        );
      type(where, "20b");
      assert.equal(answersOf(where).filter((one) => one.doc === "/d/b.md" && one.pick === "b").length, 1);
    }
});

test("a correction typed before the first answer was read still counts, and one read out of order doesn't", () => {
  const where = asked([questionAt("/d/a.md", "20")]),
    at = Date.now() - 60_000;
  type(where, "20a", { typed_at: at });
  type(where, "20b", { typed_at: at + 1000 });
  assert.deepEqual(
    answersOf(where).map((one) => one.pick),
    ["a", "b"],
  );
  type(where, "20a", { typed_at: at + 500 });
  assert.deepEqual(
    answersOf(where).map((one) => one.pick),
    ["a", "b"],
  );
});

test("a message typed while the open questions can't be read isn't taken as read, and what was decided is still logged", () => {
  const where = asked([questionAt("/d/a.md", "20")]),
    file = join(where.home, ".config/herdr-app/shared.json"),
    whole = readFileSync(file, "utf8"),
    input = JSON.stringify({ prompt: "20a", typed_at: Date.now() });
  writeFileSync(file, whole.slice(0, -20));
  const missed = cli(["said"], { ...where, input });
  assert.equal(missed.status, 1);
  assert.match(missed.stderr, /open questions couldn't be read/);
  assert.equal(cli(["add", "decided", "20a: One"], where).status, 0);
  assert.deepEqual(answersOf(where), []);
  assert.equal(entriesOn(dayOf(Date.now()), join(where.home, ".local/state/activity")).length, 1);
  writeFileSync(file, whole);
  type(where, "20a", { typed_at: JSON.parse(input).typed_at });
  assert.deepEqual(
    answersOf(where).map((one) => [one.id, one.pick]),
    [["20", "a"]],
    "told again, it's taken",
  );
  rmSync(file);
  type(where, "20a");
});

test("a message whose session can't be told isn't taken as read", () => {
  const where = asked([questionAt("/d/a.md", "20")]);
  writeFileSync(join(where.home, "get"), "process.exit(1)");
  const r = program(["said"], { ...where, input: JSON.stringify({ prompt: "20a" }) });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /hc didn't say which terminal/);
});

test("a session can mark what was answered in words, and is told when there's no such question", () => {
  const where = asked([questionAt("/d/a.md", "20")]);
  assert.equal(cli(["answer", "20", "--note", "the second one, but blue"], where).stdout, "Marked 20 answered.\n");
  assert.deepEqual(brief(answersOf(where)), [["20", "", "the second one, but blue", true, "t7", "t7"]]);
  for (const [args, says] of [
    [["answer", "22a"], /22a isn't an open question here, those are 20/],
    [["answer", "20z"], /20 has no choice z/],
    [["answer", "20"], /needs a letter/],
    [["answer"], /which question/],
  ]) {
    const r = cli(args, where);
    assert.equal(r.status, 64);
    assert.match(r.stderr, says);
  }
});

test("an ask can name the part of Herdr it changes, which stays with it as it goes live", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    dir = join(home, ".local/state/activity"),
    now = () =>
      asksOf(
        linesIn(
          readdirSync(dir)
            .filter((name) => name.endsWith(".jsonl"))
            .map((name) => readFileSync(join(dir, name), "utf8")),
        ),
      )[0];
  const wrong = ask("Make Send instant", "working", "--on", "outbox");
  assert.equal(wrong.status, 64);
  assert.match(wrong.stderr, /"outbox" isn't a part.*inbox \(the Inbox\)/);
  ask("Make Send instant", "working", "--on", "inbox");
  const { asked, went } = now();
  ask("1", "live", "It goes at once");
  ask("1", "--link", "https://a.test/b.png");
  assert.equal(now().on, "inbox");
  assert.ok(
    now().went >= went && now().went <= now().at && now().asked === asked,
    "it went live when it was said to, not at a later change",
  );
  ask("1", "--on", "none");
  assert.equal(now().on, "none");
});

test("one with steps goes to its session once they did their part, and comes back with all of it when something's missing", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    dir = join(home, ".local/state/activity"),
    texts = () =>
      readdirSync(dir).map((name) => (name.endsWith(".jsonl") ? readFileSync(join(dir, name), "utf8") : "")),
    now = () => asksOf(linesIn(texts()))[0];
  assert.equal(ask("Allow the sites", "needs-you", "Add them", "--by", "nav", "--step", "Open Settings").status, 0);
  ask("1", "--copy", "a.test", "--link", "https://claude.ai", "--step", "Open Settings", "--step", "Paste under Sites");
  assert.deepEqual(now().steps, ["Open Settings", "Paste under Sites"]);
  assert.match(ask("1", "live", "--did").stderr, /goes with that one's number and `working`/);

  assert.equal(ask("1", "working", "--did", "--own").status, 0);
  const { stands, did, at, copy, steps, more, before } = now();
  assert.deepEqual([stands, did, copy, steps.length], ["working", at, "a.test", 2]);
  assert.equal(more, "You did your part, and nav checks it");
  assert.equal(before.stands, "needs-you", "so an Undo can take it back");
  assert.equal(asksOf(linesIn([`${JSON.stringify(askLine(now()))}\n`]))[0].did, did, "also on the next day");

  assert.equal(ask("1", "needs-you", "Two of the five sites are missing").status, 0);
  assert.deepEqual((({ copy, steps, missed, did, links }) => [copy, steps.length, missed, did, links])(now()), [
    "a.test",
    2,
    true,
    undefined,
    ["https://claude.ai"],
  ]);
  ask("1", "working", "--did", "--own");
  assert.equal(now().missed, undefined);
  ask("1", "live", "All five work");
  assert.deepEqual([now().copy, now().steps, now().did], [undefined, undefined, undefined]);
  assert.match(ask("1", "needs-you", "x", ...Array(9).fill(["--step", "a"]).flat()).stderr, /8 steps are the most/);
});

test("what they typed along with a press on a request stays with it word for word, and goes as that is taken back", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    dir = join(home, ".local/state/activity"),
    texts = () =>
      readdirSync(dir).map((name) => (name.endsWith(".jsonl") ? readFileSync(join(dir, name), "utf8") : "")),
    now = () => asksOf(linesIn(texts()), true)[0],
    words = 'I said "later".\n`all` of it\n- and a dash';
  ask("Allow the sites", "needs-you", "Do it", "--by", "nav", "--step", "Open Settings");
  assert.match(ask("1", "working", "--did", "--note", "x").stderr, /which writes it down itself/, "not a session's");
  const stood = now();

  assert.equal(ask("1", "dropped", "--own", `--note=${words}`).status, 0);
  assert.deepEqual([now().note.as, now().note.words], ["dropped", words]);
  ask("1", "back");
  assert.deepEqual(now(), stood);
  assert.match(
    ask("1", "--own", `--note=${words}`).stderr,
    /is for a press/,
    "what goes with Not now is only in Herdr",
  );
  assert.deepEqual(now(), stood);

  ask("1", "working", "--did", "--own", "--note=--two");
  const { note, did } = now();
  assert.deepEqual(note, { as: "did", words: "--two", at: did });
  assert.deepEqual(asksOf(linesIn([`${JSON.stringify(askLine(now()))}\n`]))[0].note, note, "also on the next day");
  ask("1", "live", "It works");
  assert.deepEqual(now().note, note, "it stays beside it once that's done");
  ask("1", "needs-you", "Once more", "--step", "Open Settings");
  ask("1", "working", "--did", "--own");
  ask("1", "back");
  ask("1", "dropped", "--own", "--note=Not mine");
  assert.deepEqual([now().stands, now().note.as, now().note.words], ["dropped", "dropped", "Not mine"]);
  ask("1", "back");
  assert.deepEqual(now().note, note);
});

test("a press that Herdr saves again is in the log once, also after a session has gone on with it", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    dir = join(home, ".local/state/activity"),
    texts = () =>
      readdirSync(dir).map((name) => (name.endsWith(".jsonl") ? readFileSync(join(dir, name), "utf8") : "")),
    did = () => ask("1", "working", "--did", "--own", "--note=All five", "--press=17-ab");
  ask("Allow the sites", "needs-you", "Do it", "--by", "nav");
  assert.match(ask("1", "working", "--did", "--press=17-ab").stderr, /which writes it down itself/, "not a session's");
  assert.equal(did().status, 0);
  const once = texts();
  assert.deepEqual([did().status, texts()], [0, once]);
  ask("1", "live", "It works");
  const after = texts();
  assert.deepEqual([did().status, texts()], [0, after], "nor does it undo what came after");
});

test("a press is only saved over the request as they saw it", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    dir = join(home, ".local/state/activity"),
    texts = () =>
      readdirSync(dir).map((name) => (name.endsWith(".jsonl") ? readFileSync(join(dir, name), "utf8") : "")),
    now = () => asksOf(linesIn(texts()), true)[0],
    press = (seen, id) => ask("1", "dropped", "--own", `--press=${id}`, `--seen=${seen}`);
  ask("Allow the sites", "needs-you", "Do it", "--by", "nav");
  const { at } = now();
  assert.match(ask("1", "dropped", `--seen=${at}`).stderr, /which writes it down itself/, "not a session's");
  time.ahead += 1000;
  ask("1", "needs-you", "Now paste the second key");
  const stood = now(),
    refused = press(at, "17-ab");
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /has changed since they pressed/);
  assert.deepEqual(now(), stood);
  ask("1", "--words", "Allow all the sites"); // Said in better words, it's the same one.
  assert.equal(press(stood.at, "17-cd").status, 0);
  assert.equal(now().stands, "dropped");
  assert.equal(press(at, "17-cd").status, 0, "one that's there already");
});

test("a check that failed comes back for one with only steps, and a close doesn't settle what they say they did", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    close = join(home, "close.md");
  ask("Allow the sites", "needs-you", "Do it", "--by", "hq", "--step", "Open the settings");
  ask("1", "working", "--did", "--own");
  assert.equal(ask("1", "needs-you", "It's still off").status, 0);
  assert.match(ask().stdout, /1 {2}needs-you .*It's still off/);
  ask("1", "working", "--did", "--own");
  writeFileSync(close, "It works.\n");
  utimesSync(close, new Date(), new Date(Date.now() + 5000));
  assert.match(
    cli(["ended", "hq", "live", "--close", close], { home }).stdout,
    /ask 1 still says working, since they did their part/,
  );
});

test("an ask that needs them takes something to press, and one they let go stays gone until it's brought back as it stood", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    dir = join(home, ".local/state/activity"),
    now = () =>
      asksOf(
        linesIn(readdirSync(dir).map((name) => (name.endsWith(".jsonl") ? readFileSync(join(dir, name), "utf8") : ""))),
      ),
    nothing = ask("Save my taste", "needs-you", "On your clipboard", "--by", "hq");
  assert.equal(nothing.status, 64);
  assert.match(nothing.stderr, /something they can press on Home: --link/);
  for (const [i, given] of [
    ["--link", "https://a.test"],
    ["--copy", "Plain words.\nNo filler."],
    ["--by", "nav"],
  ].entries())
    assert.equal(ask(`Ask ${i}`, "needs-you", "Look", ...given).stdout, `${i + 1}\n`);
  assert.equal(ask("1", "needs-you", "Look again").status, 0, "its link still stands");
  assert.equal(ask("2", "working").status, 0);
  assert.equal(ask("2", "needs-you", "Paste it").status, 64, "what there was to paste went with where it stood");
  assert.equal(ask("2", "needs-you", "Paste it", "--copy", "Plain words.").status, 0);

  const [, was] = now();
  assert.equal(was.copy, "Plain words.");
  assert.equal(ask("Pick a mood", "needs-you", "Pick 41", "--question", "41", "--question", "q2").stdout, "4\n");
  assert.deepEqual(now()[3].questions, ["41", "q2"]);
  assert.match(ask("4", "--question", "41 to 43").stderr, /a question's number, like 227, not "41 to 43"/);
  ask("4", "working");
  assert.equal(now()[3].questions, undefined, "it goes with where it stood");
  ask("4", "dropped");
  ask("2", "dropped", "--own");
  assert.deepEqual(
    now().map(({ number }) => number),
    [1, 3],
  );
  assert.match(ask().stdout, /They let these go on Home today, so leave them:\n +2 +Ask 1\n/);
  const again = ask("2", "needs-you", "Paste it now");
  assert.equal(again.status, 64);
  assert.match(again.stderr, /they let ask 2 go on Home/);
  assert.match(ask("Ask 1", "working").stderr, /they let ask 2 go on Home/, "nor by its words");
  assert.equal(ask("2", "back").stdout, "2\n");
  assert.deepEqual(now()[1], was);
  assert.equal(ask("2", "back").status, 64, "there's nothing more to take back");
  ask("2", "done", "--own");
  ask("2", "back");
  assert.deepEqual(now()[1], was);
  ask("3", "dropped");
  assert.equal(ask("3", "back").status, 64, "only what they did themselves");
});

test("a request they've answered stays answered once the day of the answer is read no more", () => {
  const dir = join(temp(), "activity"),
    at = Date.parse("2026-12-01T18:00:00Z"),
    asked = new Date(at).toISOString(),
    write = (line, when) => append({ id: `w${when}`, ...line }, when, dir),
    last = () =>
      asksOf(
        linesIn([
          readFileSync(
            join(
              dir,
              readdirSync(dir)
                .filter((name) => name.endsWith(".jsonl"))
                .sort()
                .at(-1),
            ),
            "utf8",
          ),
        ]),
      );
  write({ id: "ask-1", asked, ask: "needs-you", title: "Pick a mood", more: "Pick 41", questions: ["41"] }, at);
  write({ kind: "shipped", title: "Nothing to do with it" }, at + 86_400_000);
  assert.equal(last()[0].stands, "needs-you");
  assert.deepEqual(last()[0].questions, ["41"]);
  write({ kind: "decided", title: "41a", answers: [{ id: "41", title: "Which?", pick: "a" }] }, at + 90_000_000);
  write({ kind: "shipped", title: "Nor has this" }, at + 2 * 86_400_000);
  assert.equal(last()[0].stands, "working");
});

test("a request that only links a doc is carried to a new day as answered once that doc asks no more", () => {
  const dir = temp(),
    home = temp(),
    at = Date.parse("2026-12-01T12:00:00"),
    doc = "C:/docs/nav/plan.md",
    needs = (...paths) =>
      writeFileSync(join(home, "shared.json"), JSON.stringify({ "tc.docs.needs": paths.map((path) => ({ path })) })),
    was = process.env.HERDR_APP_HOME;
  process.env.HERDR_APP_HOME = home;
  try {
    const last = () => {
      const day = readdirSync(dir)
        .filter((name) => name.endsWith(".jsonl"))
        .sort()
        .at(-1);
      return asksOf(linesIn([readFileSync(join(dir, day), "utf8")]))[0].stands;
    };
    needs(doc);
    const asked = new Date(at).toISOString();
    append({ id: "ask-1", asked, ask: "needs-you", title: "Read the nav plan", links: [doc] }, at, dir);
    append(
      { id: "d1", kind: "decided", title: "1a", answers: [{ id: "1", title: "Which?", pick: "a", doc }] },
      at + 60_000,
      dir,
    );
    append({ kind: "shipped", title: "x" }, at + 86_400_000, dir);
    assert.equal(last(), "needs-you", "it asks more");
    needs();
    append({ kind: "shipped", title: "y" }, at + 2 * 86_400_000, dir);
    assert.equal(last(), "working");
  } finally {
    if (was === undefined) delete process.env.HERDR_APP_HOME;
    else process.env.HERDR_APP_HOME = was;
  }
});

test("a request is answered once all it asks of them is, and a question's card stands for the request that names it", () => {
  const ask = (title, ...links) => ({ id: "ask-1", at: 10, stands: "needs-you", title, more: "", by: "hq", links }),
    gave = (id, doc = null) => ({ id, doc, at: 20 }),
    isHeard = (one, answers, needing) => heardIn([one], answers, needing)[0].stands === "working";
  const on = (one, ...questions) => ({ ...one, questions });
  assert.ok(isHeard(on(ask("Pick a mood"), "227"), [gave("227")]));
  assert.ok(!isHeard(on(ask("Pick a mood"), "227", "228"), [gave("227")]));
  assert.ok(isHeard(on(ask("Pick a mood"), "227", "228"), [gave("228"), gave("227")]));
  assert.ok(!isHeard(ask("Pick 227"), [gave("227")]), "a number in words can be a count");
  assert.ok(!isHeard({ ...on(ask("Pick a mood"), "227"), at: 30 }, [gave("227")]), "it was asked after that");

  const [nav, cards] = ["C:/docs/nav/plan.md", "C:/docs/cards/plan.md"];
  // Reworded or given a link after that, it still asks the same. One that needs you anew counts from then.
  const edited = { ...on(ask("Pick a mood, by Friday"), "227"), at: 30, went: 10 };
  assert.ok(isHeard(edited, [gave("227")]));
  assert.ok(!isHeard({ ...edited, went: 30 }, [gave("227")]));
  assert.ok(!isHeard({ ...edited, questions: ["228"] }, [gave("227")]), "or asks something else");
  const said = (...lines) => asksOf(lines.map((line, i) => ({ id: "ask-1", asked: 1, at: 10 * (i + 1), ...line })))[0];
  const first = { ask: "needs-you", title: "Pick a mood", questions: ["227"] };
  assert.ok(isHeard(said(first, {}, { title: "Pick a mood, by Friday" }), [gave("227")]));
  assert.ok(!isHeard(said(first, {}, { ask: "needs-you", more: "Round two is in" }), [gave("227")]), "put back to you");
  // One you sent back has no answer yet: it's off your list only while its session has it, and nothing is done with it.
  const back = (id, doc = null, at = 20) => ({ ...gave(id, doc), at, back: true }),
    pick = on(ask("Pick a mood"), "227"),
    isWith = (one, answers, needing, items) => heardIn([one], answers, needing, { items })[0].stands === "working";
  assert.ok(!isHeard(pick, [back("227")]), "for the log");
  assert.ok(!isHeard(pick, [gave("227"), back("227", null, 25)]), "nor once it was answered before");
  assert.ok(isHeard(pick, [back("227"), { ...gave("227"), at: 25 }]), "but it does after");
  assert.ok(isWith(pick, [back("227")], [], []), "on screen it's with its session");
  assert.ok(
    !isWith(pick, [back("227")], [], [{ kind: "question", number: "227", onBoard: true }]),
    "until it's asked again",
  );
  const two = on(ask("Pick a menu", nav), "2");
  assert.ok(isWith(two, [back("2", nav)], [{ path: cards }], []));
  assert.ok(!isWith(two, [back("2", nav)], [{ path: nav }], []), "in its doc too");
  const linked = ask("Pick what you like in the nav plan", nav);
  assert.ok(!isHeard(linked, [gave("1", nav), back("2", nav)], []), "one of a doc's is enough");
  assert.ok(isWith(linked, [gave("1", nav), back("2", nav)], [], []));
  assert.ok(isHeard(linked, [back("2", nav), { ...gave("3", nav), at: 30 }], []), "asked again under another number");
  assert.ok(!isHeard(on(ask("Pick a menu", nav), "2"), [gave("2", cards)]), "each doc counts its own from 1");
  assert.ok(isHeard(on(ask("Pick a menu", nav), "2"), [gave("2", nav)]));
  // One that links no doc says whose it is only by who asked, which the log has with each answer.
  const logged = (by) =>
      answersIn([
        JSON.stringify({ id: "d", at: new Date(20).toISOString(), by, answers: [{ id: "4", pick: "a", doc: cards }] }),
      ]),
    four = on({ ...ask("Pick a mood"), by: "nav" }, "4");
  assert.ok(!isHeard(four, logged("cards")), "question 4 of another session's doc");
  assert.ok(isHeard(four, logged("nav")));
  assert.ok(!isHeard(on(ask("Pick a mood"), "4"), logged("cards")), "nor HQ's own 4");
  // A line on HQ's board has HQ's own number, whoever asked for it and whatever doc it names.
  const onBoard = (who) =>
    answersIn([
      JSON.stringify({ id: "d", at: new Date(20).toISOString(), answers: [{ id: "41", pick: "a", doc: cards, who }] }),
    ]);
  for (const by of ["", "nav"])
    assert.ok(isHeard({ ...on(ask("Push it"), "41"), by }, onBoard("cards")), `HQ's 41, for "${by}"`);
  assert.ok(!isHeard(on(ask("Pick a menu", nav), "41"), onBoard("cards")), "but not where it links another doc");
  const read = ask("Pick what you like in the nav plan", `${nav}#2`);
  assert.ok(!isHeard(read, [gave("1", nav)], [{ path: nav }]), "it asks more");
  assert.ok(!isHeard(read, [gave("1", nav)]), "or may, before that's known");
  assert.ok(isHeard(read, [gave("1", nav)], [{ path: cards }]));
  assert.ok(!isHeard(read, [], []), "with no answer at all it's something else it needs");
  assert.ok(!isHeard({ ...read, copy: "Plain words." }, [gave("1", nav)], []), "it still has to be pasted");
  assert.ok(!isHeard({ ...read, links: [nav, "https://a.test"] }, [gave("1", nav)], []), "nor is the page opened");
  assert.ok(isHeard(ask("Audit the setup, 140 picks", nav), [gave("1", nav)], []));

  const card = (number, path = null) => ({ kind: "question", number, path }),
    counts = (one, ...cards) => uncarded([one], cards).length;
  assert.equal(counts(on(ask("Pick a mood"), "227"), card("227")), 0);
  assert.equal(counts(on(ask("Pick a mood"), "228"), card("227")), 1);
  for (const words of [
    "Pick 227",
    "227: stop a service",
    "Questions 226, 227 & 228",
    "Question #227a",
    "Say yes to 227.",
  ])
    assert.equal(counts(ask(words), card("227")), 0, words);
  for (const words of ["Pick 228", "The 227px card", "Ready at 2:27pm", "Use 2.227"])
    assert.equal(counts(ask(words), card("227")), 1, words);
  assert.equal(counts(ask("Pick 227", nav), { kind: "doc", path: nav }), 0, "a doc's card has no number");
  assert.equal(counts(ask("Audit the setup, 140 picks", nav), { kind: "doc", path: nav }), 0);
  assert.equal(counts(ask("Answer question 2", nav), card("2", cards)), 1);
  assert.equal(counts(ask("Answer question 2", nav), card("2", nav)), 0);
  assert.equal(counts(four, { ...card("4", cards), from: "cards" }), 1, "another session's card doesn't stand for it");
  assert.equal(counts(four, { ...card("4", cards), from: "nav" }), 0);
});

test("a request that only links docs is settled by the answers on their way once none of its docs asks anything else", () => {
  const [one, two] = ["C:/docs/one/plan.md", "C:/docs/two/plan.md"],
    ask = (more) => ({
      title: "Pick both",
      more: "",
      links: [one, two],
      copy: "",
      by: "nav",
      stands: "needs-you",
      at: 10,
      ...more,
    }),
    going = (path, number = "1") => ({ number, path, from: "nav" }),
    settled = (it, items, needing = [], answers = []) => isSettledBy(it, items, { answers, needing });
  assert.equal(settled(ask(), [going(one)], [{ path: one }, { path: two }]), false, "the other still asks");
  assert.equal(settled(ask(), [going(one), going(two)], [{ path: one }, { path: two }]), true);
  assert.equal(settled(ask(), [going(one)], [{ path: one }]), true, "the other asks nothing any more");
  assert.equal(settled(ask({ links: [one, "https://a.test"] }), [going(one)]), false);
  assert.equal(settled(ask({ links: [] }), [going(one)]), false);
  assert.equal(settled(ask({ questions: ["1", "2"] }), [going(one)]), false);
  assert.equal(settled(ask({ questions: ["1", "2"] }), [going(one), going(one, "2")]), true);
});

test("what was asked for is kept with where it stands, and a change names only what's new", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    list = () =>
      ask()
        .stdout.trim()
        .split("\n")
        .map((row) => row.trim());
  writeFileSync(join(home, "a.png"), "");
  writeFileSync(join(home, "b.md"), "");
  assert.equal(ask().stdout.trim(), "Nothing asked is kept.");
  assert.equal(ask("One bar everywhere", "working", "Two looks in a picture", "--by", "bar").stdout, "1\n");
  assert.equal(ask("one bar everywhere", "live").stdout, "1\n", "the same words are the same ask");
  assert.deepEqual(
    list(),
    ["1  live       One bar everywhere (bar)"],
    "what was said of it before it was live is gone",
  );
  ask("1", "live", "There's one bar now", "--link", join(home, "a.png"), "--link", join(home, "b.md"));
  ask("1", "--words", "One bar in every panel");
  assert.deepEqual(list(), [
    `1  live       One bar in every panel (bar) | There's one bar now | ${join(home, "a.png").replaceAll("\\", "/")} | ${join(home, "b.md").replaceAll("\\", "/")}`,
  ]);
  ask("1", "--link", "https://a.test/c");
  assert.match(list()[0], / now \| https:\/\/a\.test\/c$/, "new links take the place of the ones before");
  assert.deepEqual(
    entriesIn([
      readFileSync(
        join(
          home,
          ".local/state/activity",
          readdirSync(join(home, ".local/state/activity")).find((name) => name.endsWith(".jsonl")),
        ),
        "utf8",
      ),
    ]),
    [],
    "and none of it is an entry of the day",
  );
});

test("an ask keeps their own words beside its line, as they said them, from its first day to the next", () => {
  const home = temp(),
    dir = join(home, ".local/state/activity"),
    texts = () =>
      readdirSync(dir)
        .filter((name) => name.endsWith(".jsonl"))
        .sort()
        .map((name) => readFileSync(join(dir, name), "utf8")),
    asks = () => asksOf(linesIn(texts())),
    long = `${"It's the " + '"blue" one, not $HOME or `that`. '.repeat(40)}`.trim();
  assert.equal(
    cli(["ask", "Make the button blue?", "--said", "could it be blue, i keep missing it"], { home }).stdout,
    "1\n",
  );
  assert.equal(asks()[0].said, "could it be blue, i keep missing it");
  const { at } = asks()[0];
  cli(["ask", "1", "working", "It's being painted", "--by", "paint"], { home });
  const begun = asks()[0];
  assert.ok(begun.at >= at);
  assert.equal(cli(["ask", "1", "--said", "-"], { home, input: `${long}\r\nAnd a second line.\n` }).status, 0);
  assert.equal(asks()[0].said, `${long}\nAnd a second line.`, "from stdin nothing of it is lost");
  cli(["ask", "1", "--words", "Can the button be blue? I keep missing it"], { home });
  const now = asks()[0];
  assert.deepEqual(
    [now.title, now.more, now.stands, now.at, now.went],
    ["Can the button be blue? I keep missing it", "It's being painted", "working", begun.at, begun.went],
    "better words for it aren't news",
  );
  assert.equal(asksOf(linesIn([JSON.stringify(askLine(now))]))[0].said, now.said, "and a new day has them");
  assert.ok(
    !(
      "said" in
      asksOf(
        linesIn([
          JSON.stringify({
            id: "ask-2",
            at: "2026-12-20T10:00:00Z",
            asked: "2026-12-20T10:00:00Z",
            ask: "next",
            title: "An older one",
          }),
        ]),
      )[0]
    ),
  );
  const before = texts().join("");
  for (const [args, why] of [
    [["ask", "1", "--said", " "], /--said is empty/],
    [["ask", "1", "--said", "x".repeat(4001)], /4000 is the most/],
  ]) {
    const r = cli(args, { home });
    assert.equal(r.status, 64);
    assert.match(r.stderr, why);
  }
  assert.equal(texts().join(""), before, "and nothing is written");
});

test("closing a session marks only its own asks that still said working, and not one changed since its close", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    close = join(home, "close.md");
  ask("Fix the menu", "working", "Looking into it", "--by", "nav");
  ask("Fix the tabs", "working", "--by", "tabs");
  ask("Fix the bar", "next", "--by", "nav");
  ask("Which font?", "answered", "Inter", "--by", "nav");
  writeFileSync(close, "The menu stays open now. It closed too early.\n\nChecks: all ran.\n");
  utimesSync(close, new Date(), new Date(Date.now() + 5000));
  assert.equal(
    cli(["ended", "nav", "live", "--close", close], { home }).stdout,
    "ask 1 is live now: Fix the menu\nask 3 still says next, since nav had more than one: say where it stands: Fix the bar\n",
  );
  assert.deepEqual(
    ask()
      .stdout.trim()
      .split("\n")
      .map((row) => row.trim()),
    [
      "1  live       Fix the menu (nav) | The menu stays open now",
      "2  working    Fix the tabs (tabs)",
      "3  next       Fix the bar (nav)",
      "4  answered   Which font? (nav) | Inter",
    ],
  );
  utimesSync(close, new Date(), new Date(Date.now() - 60_000));
  assert.match(
    cli(["ended", "tabs", "live", "--close", close], { home }).stdout,
    /^ask 2 still says working, since it changed after that close/,
  );
  assert.match(ask().stdout, /2 {2}working/);
  assert.equal(cli(["ended", "tabs", "done", "--close", close], { home }).status, 64, "no program can tell that");
  assert.equal(cli(["ended", "tabs", "next", "--close", close], { home }).status, 64);

  // Nobody marked it as begun, and it's all the session was for.
  ask("Fix the clock", "next", "--by", "clock");
  assert.match(
    cli(["ended", "clock", "live", "--close", close], { home }).stdout,
    /^ask 5 still says next, since it changed/,
  );
  utimesSync(close, new Date(), new Date(Date.now() + 5000));
  assert.equal(
    cli(["ended", "clock", "live", "--close", close], { home }).stdout,
    "ask 5 is live now: Fix the clock\n",
  );
});

test("a session that made no commit marks none of its asks, and names each one to look at", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    close = join(home, "close.md");
  ask("Fix the menu", "working", "--by", "nav");
  ask("Fix the bar", "next", "--by", "nav");
  ask("Which font?", "answered", "Inter", "--by", "nav");
  ask("Fix the tabs", "working", "--by", "tabs");
  const before = ask().stdout;
  writeFileSync(close, "The menu still closes too early. The next session takes it from here.\n\nChecks: all ran.\n");
  utimesSync(close, new Date(), new Date(Date.now() + 5000));
  assert.equal(
    cli(["ended", "nav", "unsure", "--close", close], { home }).stdout,
    "ask 1 still says working, since nav made no commit: say where this stands: Fix the menu\nask 2 still says next, since nav made no commit: say where this stands: Fix the bar\n",
  );
  assert.equal(ask().stdout, before);
});

test("a request left open by a session with no commit says what it really waits for, and only what's stuck is to settle", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args, "--by", "nav"], { home }),
    close = join(home, "close.md"),
    says = (stands, ...more) =>
      cli(["ended", "nav", stands, "--close", close, ...more], { home })
        .stdout.trim()
        .split("\n"),
    soon = new Date(Date.now() + 7 * 86_400_000);
  ask("Fix the menu", "working");
  ask("Count the clicks", "next", `On ${soon.getMonth() + 1}/${soon.getDate()}`);
  ask("Paint the bar", "next", "--question", "141");
  ask("Paint the tabs", "working", "--question", "142");
  ask("Show next week too", "working");
  ask("Try it again next week", "next");
  ask("Fix the clock", "next");
  writeFileSync(close, "The report is saved.\n\nChecks: all ran.\n");
  utimesSync(close, new Date(), new Date(Date.now() + 5000));
  const waits = [
    "ask 2 still says next, since it waits for a day: Count the clicks",
    "ask 3 still says next, since it waits for their answer to 141: Paint the bar",
  ];
  assert.deepEqual(says("unsure"), [
    "ask 1 still says working, since nav made no commit: say where this stands: Fix the menu",
    ...waits,
    "ask 4 still says working, since it waits for their answer to 142: Paint the tabs",
    "ask 5 still says working, since nav made no commit: say where this stands: Show next week too",
    "ask 6 still says next, since it waits for a day: say where it stands: Try it again next week",
    "ask 7 still says next, since nav made no commit: say where this stands: Fix the clock",
  ]);
  const old = says("unsure", "--since", String(Date.now() + 5 * 86_400_000));
  assert.deepEqual(old.slice(1, 3), waits);
  assert.equal(old[6], "ask 7 still says next, since it's older than this nav: say where it stands: Fix the clock");

  utimesSync(close, new Date(), new Date(Date.now() - 60_000));
  const changed = says("unsure");
  assert.equal(changed[0], "ask 1 still says working, since it changed after that close: Fix the menu");
  assert.deepEqual(changed.slice(1, 3), waits);
  assert.equal(changed[6], "ask 7 still says next, since it changed after that close: Fix the clock");
  // And as one whose work landed ends.
  assert.deepEqual(
    says("live").filter((row) => /^ask [23] /.test(row)),
    waits,
  );
});

test("a close says when the day has no headline, until HQ writes one", () => {
  const home = temp(),
    close = join(home, "close.md");
  writeFileSync(close, "The menu stays open now.\n");
  for (const n of [1, 2, 3, 4]) cli(["add", "shipped", `Fix number ${n}`, "--by", `s${n}`], { home });
  const ended = () => cli(["ended", "nav", "live", "--close", close], { home }).stdout;
  assert.equal(ended(), "", "a quiet day needs none");
  cli(["add", "shipped", "Fix number 5", "--by", "s5"], { home });
  assert.match(
    ended(),
    /^Today has no headline in Activity yet\. Write Today with activity today -, which gives it one\.\n$/,
  );
  // Before 5am what HQ writes is still for the day before.
  const noon = time.ahead;
  time.ahead = at(20, 1) - realNow();
  for (const n of [6, 7, 8, 9, 10]) cli(["add", "shipped", `Fix number ${n}`, "--by", `s${n}`], { home });
  assert.equal(ended(), "");
  time.ahead = noon;
  cli(["summary", "The menus are calm."], { home });
  assert.equal(ended(), "");
});

test("a request the session may not have been about keeps where it stands as that closes", () => {
  const left = (asks, more = []) => {
    const home = temp(),
      close = join(home, "close.md");
    for (const [title, ...rest] of asks) cli(["ask", title, ...rest, "--by", "nav"], { home });
    writeFileSync(close, "The menu stays open now.\n\nChecks: all ran.\n");
    utimesSync(close, new Date(), new Date(Date.now() + 5000));
    return cli(["ended", "nav", "live", "--close", close, ...more], { home }).stdout;
  };
  const day = new Date(Date.now() + 7 * 86_400_000),
    soon = `${day.getMonth() + 1}/${day.getDate()}`;
  assert.match(
    left([["Count clicks", "next", `After a week of counting, on ${soon}`]]),
    /still says next, since it waits for a day/,
  );
  const year = day.getFullYear(),
    iso = `${year}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`,
    month = day.toLocaleDateString("en-US", { month: "long", day: "numeric" });
  for (const when of [
    `on ${soon}/${year}`,
    `on ${iso}`,
    `(${soon})`,
    `on ${month}`,
    "on Friday",
    "tomorrow",
    `not before ${soon}`,
    `after ${month}th`,
    `after ${soon}/${String(year).slice(2)}`,
    "next week",
    "after a week of counting",
  ])
    assert.match(left([[`Count the clicks again ${when}`, "next"]]), /since it waits for a day/, when);
  assert.match(left([[`Count the clicks by ${soon}`, "next"]]), /^ask 1 is live now/, "a day it has to be done by");
  const more = /^ask 2 still says next, since nav had more than one/;
  assert.match(
    left([
      ["Fix it", "live"],
      ["Then redo it", "next"],
    ]),
    more,
    "the one that's done was it",
  );
  assert.match(
    left([
      ["Look at it", "needs-you", "Is it right?"],
      ["Then redo it", "next"],
    ]),
    more,
  );
  assert.match(
    left([["Fix it", "next", "--question", "41"]]),
    /^ask 1 still says next, since it waits for their answer to 41/,
    "whatever else the session did",
  );
  assert.match(left([["Fix it on 2/3 of the screens", "next"]]), /^ask 1 is live now/);
  const later = ["--since", String(Date.now() + 5 * 86_400_000)];
  assert.match(left([["Fix it", "next"]], later), /^ask 1 still says next, since it's older than this nav/);
  assert.match(left([["Fix it", "next"]], ["--since", String(Date.now())]), /^ask 1 is live now/);
  assert.match(
    left([
      ["Which font?", "answered", "Inter"],
      ["Fix it", "next"],
    ]),
    /^ask 2 is live now/,
    "a question isn't work",
  );
});

test("a request is being worked on while the session it's for runs, and one that waits for a day says so till then", () => {
  const at = new Date(2026, 11, 24, 12).getTime(),
    ask = (more, by = "Nav", stands = "next") => ({
      id: "ask-1",
      at,
      went: at,
      stands,
      title: "Fix it",
      more,
      by,
      links: [],
    }),
    runs = (...names) => new Map(names.map((name) => [name, at + 5])),
    stands = (one, ...names) => begunIn([one], runs(...names))[0].stands;
  assert.equal(stands(ask(""), "nav"), "working");
  assert.equal(begunIn([ask("")], runs("nav"))[0].went, at + 5);
  assert.equal(stands(ask(""), "tabs"), "next");
  assert.equal(stands(ask("", "")), "next", "nobody has it");
  assert.equal(begunIn([ask("On 12/31")], runs("nav"), [], at)[0].stands, "next", "it waits for its day");
  const days = 86_400_000;
  assert.equal(begunIn([{ ...ask(""), at: at - 5 * days }], runs("nav"), [], at)[0].stands, "next", "another nav's");
  for (const other of ["live", "needs-you", "not-doing"]) assert.equal(stands(ask("", "nav", other), "nav"), other);
  // One that comes after a question waits until that has its answer, and one you only sent back has none.
  const after = { ...ask(""), questions: ["41"] },
    gave = { id: "41", doc: null, at: at + 1 },
    given = (...answers) => begunIn([after], runs("nav"), answers, at)[0].stands;
  assert.deepEqual(
    [given(), given({ ...gave, id: "42" }), given({ ...gave, back: true }), given(gave)],
    ["next", "next", "next", "working"],
  );
  assert.equal(given(gave, { ...gave, at: at + 2, back: true }), "next", "it was asked again");

  const day = (m, d, y = 2026) => new Date(y, m - 1, d).getTime();
  assert.equal(waitsFor(ask("After a week of counting, on 12/31"), at), day(12, 31));
  assert.equal(waitsFor(ask("After 1/3"), at), day(1, 3, 2027));
  assert.equal(waitsFor(ask("On 12/31"), day(12, 31)), null, "that day it can be begun");
  assert.equal(waitsFor(ask("You asked on 12/20"), at), null);
  assert.equal(waitsFor(ask("Due by 12/31"), at), null);
  assert.equal(waitsFor(ask("You asked for it on 6/20"), at), null, "that was this year's");
  assert.equal(waitsFor(ask("Down from 3/4 to 1/2"), at), null);
  assert.equal(waitsFor(ask("After 20/30 runs"), at), null);
  // In January, December is the one that was, unless the words can only be about one to come.
  const january = (more) => waitsFor({ ...ask(more), at: day(1, 5, 2027) }, day(1, 5, 2027));
  assert.deepEqual(["The flicker you saw on 12/20", "From 11/30"].map(january), [null, null]);
  assert.deepEqual(["Wait until 12/20", "Wait until after 12/20", "On 3/1", "On 7/1"].map(january), [
    day(12, 20, 2027),
    day(12, 20, 2027),
    day(3, 1, 2027),
    day(7, 1, 2027),
  ]);
  const mayWait = (more) => mayWaitFor({ ...ask(more), at: day(1, 5, 2027) }, day(1, 5, 2027));
  assert.deepEqual(
    ["Wait until 12/20", "Ship it 12/20", "Fix it"].map(mayWait),
    [true, true, false],
    "rather one too many",
  );
  for (const words of ["It draws on 2/3 of the screens", "On 2/3rds of them", "It fails on 9/10 times"])
    assert.equal(waitsFor(ask(words), at), null, words);
  assert.equal(waitsFor({ ...ask(""), title: "Count again on Dec 31" }, at), day(12, 31), "said in its title");
  assert.equal(waitsFor(ask("After 1/5/2027"), at), day(1, 5, 2027));
  assert.equal(waitsFor(ask("Starts 2026-12-31"), at), day(12, 31));
  assert.equal(waitsFor(ask("After 4/1"), at), day(4, 1, 2027));
  assert.equal(waitsFor(ask("On 12/31", "nav", "working"), at), null);

  // A weekday can as well be the one before, so it takes a word that only what's to come has. This is a Thursday.
  for (const words of [
    "the flicker I saw on Monday",
    "The one from Monday",
    "It broke after Friday's push",
    "Show tomorrow's docs",
  ])
    assert.equal(waitsFor({ ...ask(""), title: words }, at), null, words);
  assert.equal(stands({ ...ask(""), title: "Fix the flicker I saw on Monday" }, "nav"), "working");
  for (const words of [
    "Wait for Monday",
    "Not before Monday",
    "Starts on Monday",
    "Begin on Monday",
    "It waits until after Monday",
  ])
    assert.equal(waitsFor(ask(words), at), day(12, 28), words);
  assert.equal(waitsFor(ask("Do it tomorrow"), at), day(12, 25));
  assert.equal(waitsFor(ask("After tomorrow's reset"), at), day(12, 25));
});

test("closing a session marks what they've answered since, which Home has as being worked on, and leaves what still waits", () => {
  const home = temp(),
    app = join(home, "app"),
    env = { HERDR_APP_HOME: app },
    close = join(home, "close.md"),
    [mood, menu] = ["mood", "menu"].map((name) => join(home, `docs/${name}/plan.md`).replaceAll("\\", "/"));
  for (const doc of [mood, menu]) {
    mkdirSync(dirname(doc), { recursive: true });
    writeFileSync(doc, "# Plan\n");
  }
  mkdirSync(app);
  writeFileSync(join(app, "shared.json"), JSON.stringify({ "tc.docs.needs": [{ path: menu }] }));
  const run = (...args) => cli(args, { home, env });
  run("ask", "Pick a font", "needs-you", "Answer 227", "--by", "nav", "--question", "227");
  run("ask", "Pick a color", "needs-you", "Answer 228", "--by", "nav", "--question", "228");
  run("ask", "Read the mood plan", "needs-you", "Answer it there", "--by", "nav", "--link", mood);
  run("ask", "Read the menu plan", "needs-you", "Answer it there", "--by", "nav", "--link", menu);
  const answers = [
    { id: "227", title: "Which font?", pick: "a" },
    ...[mood, menu].map((doc) => ({ id: "1", title: "Which?", pick: "a", doc })),
  ];
  assert.equal(run("add", "decided", "227a", "--by", "nav", "--answers", JSON.stringify(answers)).status, 0);
  // The list says so before anything is closed.
  assert.deepEqual(
    run("ask")
      .stdout.trim()
      .split("\n")
      .map((row) => /^ *(\d) +(\S+)/.exec(row).slice(1).join(" "))
      .sort(),
    ["1 working", "2 needs-you", "3 working", "4 needs-you"],
  );
  writeFileSync(close, "The font is in.\n\nChecks: all ran.\n");
  utimesSync(close, new Date(), new Date(Date.now() - 60_000));
  assert.match(
    run("ended", "nav", "live", "--close", close).stdout,
    /^ask 1 still says working/,
    "answered after that close",
  );
  utimesSync(close, new Date(), new Date(Date.now() + 5000));
  assert.equal(
    run("ended", "nav", "live", "--close", close).stdout,
    "ask 1 is live now: Pick a font\nask 3 is live now: Read the mood plan\n",
  );
});

test("an ask a session writes down is its own, HQ says whose it is, and a change by another keeps that", () => {
  const inIt = (it) => ({ ...it, cwd: it.home }),
    nav = inIt(inHerdr({ name: "nav", address: "t1" })),
    hq = inIt(inHerdr({ name: "hq", address: "t1", labels: { "tc.agent": "hq" } })),
    list = (home) => cli(["ask"], { home }).stdout.trim();
  cli(["ask", "Fix the menu", "working"], nav);
  assert.match(list(nav.home), /Fix the menu \(nav\)$/);
  cli(["ask", "1", "live"], { ...hq, home: nav.home });
  assert.match(list(nav.home), /live +Fix the menu \(nav\)$/);
  cli(["ask", "Fix the menu"], hq);
  assert.match(list(hq.home), /Fix the menu$/);
  cli(["ask", "1", "working", "--by", "nav"], hq);
  assert.match(list(hq.home), /Fix the menu \(nav\)$/);
});

test("a newer ask takes an older one's place, and a number is never used again", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home, cwd: home }),
    list = () =>
      ask()
        .stdout.trim()
        .split("\n")
        .map((row) => row.trim());
  ask("Fix the tabs");
  ask("A second thing");
  assert.equal(ask("Tabs that never hang", "working", "--replaces", "1").stdout, "3\n");
  ask("3", "dropped");
  assert.equal(ask("A fourth").stdout, "4\n");
  assert.deepEqual(list(), ["2  next       A second thing", "4  next       A fourth"]);
});

test("an ask can say it's an old one back, which is no news of it, and can take that back", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    log = join(home, ".local/state/activity"),
    all = () =>
      asksOf(
        linesIn([
          readFileSync(
            join(
              log,
              readdirSync(log).find((name) => name.endsWith(".jsonl")),
            ),
            "utf8",
          ),
        ]),
      );
  ask("The menu stays open");
  ask("1", "live");
  assert.equal(ask("The menu closes by itself again", "working", "--again", "1").stdout, "2\n");
  assert.equal(all()[1].again, 1);
  assert.equal(all()[0].stands, "live", "the old one is as it was");
  assert.equal(asksOf(linesIn([JSON.stringify(askLine(all()[1]))]))[0].again, 1, "also on the next day");
  ask("A third thing");
  ask("3", "live");
  const { at, went } = all()[2];
  ask("3", "--again", "1");
  assert.deepEqual([all()[2].again, all()[2].at, all()[2].went], [1, at, went]);
  ask("3", "--again", "none");
  assert.equal(all()[2].again, undefined);
});

test("an ask that can't be told apart, or says too little, is refused and nothing is written", () => {
  const home = temp(),
    ask = (...args) => cli(["ask", ...args], { home }),
    log = join(home, ".local/state/activity");
  ask("Fix the tabs");
  const [file] = readdirSync(log).filter((name) => name.endsWith(".jsonl")),
    before = readFileSync(join(log, file), "utf8");
  for (const [args, says] of [
    [["9", "live"], "no ask is number 9"],
    [["1", "shipped"], "isn't where an ask can stand"],
    [["1", "needs-you"], "what they have to do"],
    [["1", "answered"], "the answer"],
    [["1", "not-doing"], "why not"],
    [["Fix the tabs"], "that is ask 1 already"],
    [["1"], "that is ask 1 already"],
    [["1", "live", "a", "b"], "one pair of quotes"],
    [["1", "--replaces", "1"], "can't replace itself"],
    [["New", "--replaces", "7"], "no ask is number 7"],
    [["1", "--again", "1"], "comes after the one it brings back"],
    [["New", "--again", "7"], "no ask is number 7"],
    [["  "], "is empty"],
    [["1", "--words", " "], "is empty"],
    [["New", "--words", "Newer"], "takes the number"],
    [["--by", "nav"], "which ask?"],
    [["x".repeat(141)], "141 characters"],
    [["1", "live", "--link", "no-such.png"], "neither a web address nor a file"],
    [["1", "live", ...[1, 2, 3, 4, 5].flatMap((n) => ["--link", `https://a.test/${n}`])], "4 links are the most"],
  ]) {
    const r = ask(...args);
    assert.equal(r.status, 64, args.join(" "));
    assert.ok(r.stderr.includes(says), `${args.join(" ")}: ${r.stderr.split("\n")[0]}`);
  }
  assert.equal(readFileSync(join(log, file), "utf8"), before);
});

test("an open ask comes along to each new day as it was, and a finished one stays where it is", () => {
  const dir = temp(),
    ask = (number, stands, day, title = `Ask ${number}`) =>
      append(
        {
          id: `ask-${number}`,
          ask: stands,
          asked: new Date(at(10, 9, number)).toISOString(),
          title,
          by: "nav",
          links: ["https://a.test"],
        },
        at(day, 10),
        dir,
      ),
    on = (day) => asksOf(linesIn([readFileSync(join(dir, `2026-12-${day}.jsonl`), "utf8")]));
  mkdirSync(dir, { recursive: true });
  ask(1, "working", 10);
  ask(2, "live", 10);
  ask(3, "next", 10);
  const [first] = on(10);
  append({ id: "a", kind: "shipped", title: "A" }, at(12, 9), dir);
  assert.deepEqual(
    on(12).map((one) => one.number),
    [1, 3],
  );
  assert.deepEqual(on(12)[0], first, "with its own time, so it isn't news");
  ask(1, "done", 12);
  append({ id: "b", kind: "shipped", title: "B" }, at(13, 9), dir);
  assert.deepEqual(
    on(13).map((one) => one.number),
    [3],
  );
});

test("two asks that took one number at once both stay, and a clock that goes back hides no change", () => {
  const line = (title, asked, when, ask = "working") => ({ id: "ask-1", ask, title, asked, at: when });
  assert.deepEqual(
    asksOf([line("Mine", 1, 1), line("Theirs", 2, 2)]).map((one) => one.title),
    ["Mine"],
  );
  assert.deepEqual(
    asksOf([line("Mine", 1, 9), line("Mine", 1, 5, "live")]).map((one) => one.stands),
    ["live"],
  );
  assert.deepEqual(
    asksOf([line("Mine", 1, 9), line("Mine", 1, 9, "live"), { ...line("Mine", 1, 9), kept: true }]).map(
      (one) => one.stands,
    ),
    ["live"],
    "one written into a new day changes nothing that's known",
  );
});

test("a finished ask brought up again weeks later is there for a reader of the last days only", () => {
  const home = temp(),
    log = join(home, ".local/state/activity"),
    ask = (...args) => cli(["ask", ...args], { home }),
    DAY = 86_400_000,
    name = (ago) => join(log, `${dayOf(Date.now() - ago * DAY)}.jsonl`);
  mkdirSync(log, { recursive: true });
  const asked = new Date(Date.now() - 20 * DAY).toISOString();
  writeFileSync(
    name(20),
    `${JSON.stringify({ id: "ask-1", ask: "live", asked, title: "Fix the menu", more: "Out", by: "nav", links: ["https://a.test"], at: asked })}\n`,
  );
  const lately = () =>
    asksOf(linesIn([readFileSync(name(0), "utf8")])).map(({ stands, title, more, by, links }) => [
      stands,
      title,
      more,
      by,
      links.length,
    ]);
  ask("1", "live", "Now on the Mac too");
  assert.deepEqual(lately(), [["live", "Fix the menu", "Now on the Mac too", "nav", 1]]);
  ask("Fix the menu", "working", "It broke again");
  assert.deepEqual(lately(), [["working", "Fix the menu", "It broke again", "nav", 1]]);
  assert.match(ask().stdout, /1 {2}working +Fix the menu \(nav\) \| It broke again/);
});

test("a request waiting for words on stdin leaves other requests free to save", async (t) => {
  const home = temp(),
    words = "Keep the menu open.\nEven after a resize.";
  // Signal the exact point the command starts waiting for the pipe.
  const signal = `
    import fs from "node:fs";
    const { readFileSync } = fs;
    fs.readFileSync = (file, ...args) => {
      if (file === 0) fs.writeSync(1, "reading");
      return readFileSync(file, ...args);
    };`;
  const child = spawn(
    process.execPath,
    ["--import", `data:text/javascript,${encodeURIComponent(signal)}`, SCRIPT, "ask", "Fix the menu", "--said", "-"],
    { env: { ...setting(home), ...clocked() }, cwd: home, timeout: PATIENCE },
  );
  t.after(() => child.kill());
  const closed = once(child, "close");
  const [ready] = await Promise.race([once(child.stdout, "data"), closed]);
  assert.equal(String(ready), "reading");
  const other = program(["ask", "Fix the button"], { home, cwd: home });
  child.stdin.end(words);
  assert.equal((await closed)[0], 0);
  assert.equal(other.status, 0, other.stderr);
  const asks = asksOf(written(logIn(home)));
  assert.deepEqual(
    asks.map(({ title, said }) => [title, said]),
    [
      ["Fix the button", undefined],
      ["Fix the menu", words],
    ],
  );
});

test("two changes to one ask at the same moment both count", async () => {
  const home = temp(),
    run = (...args) =>
      new Promise((done) =>
        spawn(process.execPath, [SCRIPT, "ask", ...args], {
          env: { ...setting(home), ...clocked() },
        }).on("close", done),
      );
  cli(["ask", "Fix the menu", "working"], { home, cwd: home });
  for (let n = 1; n <= 6; n++) {
    await Promise.all([
      run("1", "live", `Out ${n}`),
      run("1", "--link", `https://a.test/${n}`),
      run("1", "--words", `Fix the menu ${n}`),
    ]);
    assert.equal(
      cli(["ask"], { home }).stdout.trim(),
      `1  live       Fix the menu ${n} | Out ${n} | https://a.test/${n}`,
    );
  }
});

test("many asks written at once each get their own number", async () => {
  const home = temp(),
    all = await Promise.all(
      Array.from(
        { length: 8 },
        (_, i) =>
          new Promise((done) => {
            const child = spawn(process.execPath, [SCRIPT, "ask", `Ask ${"abcdefgh"[i]}`], {
              env: { ...setting(home), ...clocked() },
            });
            let out = "",
              error = "";
            child.stdout.on("data", (data) => (out += data));
            child.stderr.on("data", (data) => (error += data));
            child.on("close", (code) => done(code === 0 ? out.trim() : error.trim()));
          }),
      ),
    );
  assert.deepEqual(all.sort(), ["1", "2", "3", "4", "5", "6", "7", "8"]);
  assert.equal(cli(["ask"], { home }).stdout.trim().split("\n").length, 8);
});

// ---- what shipped is told by the whole of the work
