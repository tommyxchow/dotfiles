import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../../test/fake-host.mjs";

host.reset();
const { nextOf } = await loadMod("tc-docs/next.js"),
  { parseDoc } = await loadMod("tc-docs/docs.js"),
  { questionsIn } = await loadMod("tc-docs/questions.js");
const NAV = { name: "nav", address: "t7" },
  STATE = { since: 0, seen: {}, done: {} };
const ONE = "## 20. Which?\n\n- **a. The list.** Recommended: quicker.\n- **b. The grid.** Nicer.\n",
  TWO = "\n## 21. When?\n\n- **a. Now.** Recommended: ready.\n- **b. Later.**\n";

function next(body, { running = [NAV], own = null, to = NAV, left, isDone } = {}) {
  const doc = {
    key: "~/docs/t/plan.md",
    path: "/docs/t/plan.md",
    at: 1,
    ...parseDoc("t.md", `# T\n\nVerdict: needs you: do it.\n\n${body}\n`, 2026),
  };
  return nextOf(doc, STATE, {
    sessions: { named: (name) => running.find((k) => k.name === name) ?? null },
    own,
    to,
    left: left ?? questionsIn(doc),
    isDone,
  });
}

test("words for a running session are typed there, and copied once it has closed", () => {
  assert.equal(next("Type `yes` in the `nav` session.").does, "Types “yes” in nav, unsent");
  assert.deepEqual(next("Type `yes` in the `nav` session.", { running: [] }), {
    kind: "copy",
    words: "yes",
    does: "Copies “yes”, since nav has closed",
    closed: "nav",
  });
  assert.equal(next("Type `yes` in this session.", { own: NAV }).to, NAV);
  assert.equal(
    next("Type `the whole long prompt with every word in it` in `nav`.").does,
    "Types “the whole long prompt with every word in it” in nav, unsent",
  );
});

test("a folder or file a line names isn't a session that has closed", () => {
  const code = "\n\n```\npnpm dev\n```";
  for (const line of ["Run this in `~/app`:", "Paste this into `settings.json`:", "Run this with `sudo`:"])
    assert.deepEqual([next(line + code).kind, next(line + code).closed], ["copy", undefined], line);
  assert.equal(next(`Tell \`nav\`:${code}`).to, NAV);
});

test("a command is copied", () => {
  assert.deepEqual(next("Run `pnpm dev`."), { kind: "copy", words: "pnpm dev", does: "Copies “pnpm dev”" });
});

test("one question sends its recommended answer, several fill theirs in, and a step comes before both", () => {
  assert.deepEqual([next(ONE).kind, next(ONE).does], ["send", "Sends nav “A. The list”"]);
  assert.deepEqual([next(ONE + TWO).kind, next(ONE + TWO).does], ["fill", "Picks both recommended answers, unsent"]);
  const left = [{}],
    third = TWO.replace("21", "22").replace("ready", "it can't be undone");
  assert.deepEqual(
    [next(ONE + third, { left }).label, next(ONE + third, { left }).does],
    ["Use 1 recommended", "Picks 1 recommended answer, unsent. 22 can't be undone, so it needs its own answer"],
  );
  assert.equal(
    next(ONE + third, { left, isDone: ({ id }) => id === "22" }).does,
    "Picks 1 recommended answer, unsent",
    "you've answered 22 already",
  );
  assert.equal(next(`Type \`20a\` in the \`nav\` session.\n\n${ONE}`).kind, "type");
});

test("there's no button to answer with when nothing would get it, or a choice isn't recommended or can't be undone", () => {
  assert.equal(next(ONE, { to: null }), null);
  assert.equal(
    next(ONE, { to: { ...NAV, guessed: true } }),
    null,
    "a session found only by its name isn't sent to from the list",
  );
  assert.equal(next(ONE, { left: [] }), null, "it's answered already");
  assert.equal(next(ONE.replace("Recommended: ", "")), null);
  for (const why of [
    "it can't be undone",
    "it can't be\n  undone",
    "it **can't** be undone",
    "it can't easily be undone",
    "there's no undo",
    "deleting is permanent",
    "it is impossible to undo",
    "it destroys all data",
    "it purges the archive",
    "it overwrites the old file",
  ])
    assert.equal(next(ONE.replace("quicker", `quicker, but ${why}`)), null, why);
  for (const why of [
    "isn't reversible",
    "can never be undone",
    "can't be rolled back",
    "has no going back",
    "can't get the data back",
    "deletes the branch for good",
    "is gone forever",
    "is final",
    "cannot be reverted",
    "can't be taken back",
    "is unrecoverable",
    "is non-reversible",
    "is a one way door",
    "means we lose the old data",
    "is not something you can easily and safely undo",
  ])
    assert.equal(next(ONE.replace("Which?\n", `Which?\n\nThis ${why}.\n`)), null, `the line above says it ${why}`);
  assert.equal(next(ONE.replace("quicker", "quicker, and you can undo it")).kind, "send");
  for (const why of [
    "the old rows are deleted",
    "it wiped the disk",
    "it drops the table",
    "it removes every backup",
    "this is a one-way change",
    "you can't change it later",
    "it publishes the package to npm",
  ])
    assert.equal(next(ONE.replace("quicker", `quicker, but ${why}`)), null, why);
  assert.equal(
    next(`We removed the old page and published the notes.\n\n${ONE}`).kind,
    "send",
    "common words count only in the question itself",
  );
});
