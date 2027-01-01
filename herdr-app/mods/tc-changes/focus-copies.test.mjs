import assert from "node:assert/strict";
import { test } from "node:test";
import { host } from "../../test/fake-host.mjs";
import {
  setup,
  shas,
  git,
  put,
  arms,
  open,
  pick,
  typeOn,
  lineOn,
  saidOn,
  cardsOn,
  compared,
} from "../../test/focus-view.fixture.mjs";

setup({ withArms: true });

// Two copies side by side on one file, and what each does by itself. The file's saved with lines more on top, `lines` in all.
const beside = async (job) => {
  await git("switch", "-q", "-C", "beside", shas.arms);
  try {
    const it = await open({ isUp: false });
    await compared(it, "branch");
    const other = { ...it, panel: await it.second({ ...it.panel.options, compare: "branch" }) };
    other.draw = () => other.panel.render(it.cx);
    await pick(other, "src/arms.ts");
    const quiet = async ({ panel }) => {
      while (panel.loading || panel.isSeeking) await new Promise((done) => setTimeout(done, 2));
      await it.settle();
    };
    await quiet(other);
    await job({
      it,
      other,
      save: (lines) => put({ "src/arms.ts": arms("// More.\n".repeat(lines)) }),
      looks: async (one) => {
        one.panel.refresh(it.cx, true);
        await quiet(one);
        one.draw();
        await quiet(one);
      },
      draws: async (one) => {
        one.panel.followDraft();
        one.draw();
        await quiet(one);
      },
    });
  } finally {
    await git("checkout", "-q", "--", ".");
    await git("switch", "-q", "main");
  }
};

test("a comment stays on its line while another copy still shows the file from before a save", () =>
  beside(async ({ it, other, save, looks, draws }) => {
    save(3);
    await looks(it);
    typeOn(it, 18, "why null?");
    it.panel.addComment(it.cx);
    await draws(other);
    assert.deepEqual([cardsOn(it), cardsOn(other)], [[18], [15]], "each has it on its line, as each shows the file");
    assert.equal(it.panel.pending()[0].lines, "18");
    await looks(other);
    await draws(it);
    assert.deepEqual([it.panel.pending()[0].lines, cardsOn(it), cardsOn(other)], ["18", [18], [18]]);
  }));

test("a comment made on the file from before a save is on its line in a copy that has the save", () =>
  beside(async ({ it, other, save, looks, draws }) => {
    save(3);
    await looks(other);
    typeOn(it, 15, "why null?");
    it.panel.addComment(it.cx);
    await draws(other);
    assert.deepEqual([cardsOn(it), cardsOn(other)], [[15], [18]]);
    await looks(it);
    save(5);
    await looks(other);
    await looks(it);
    assert.deepEqual([it.panel.pending()[0].lines, cardsOn(it), cardsOn(other)], ["20", [20], [20]]);
  }));

test("a copy that opens the file only after a save moves a comment by its line, not by its words", () =>
  beside(async ({ it, other, save, looks }) => {
    typeOn(it, 15, "why null?");
    it.panel.addComment(it.cx);
    await pick(it, "a.txt");
    await pick(other, "a.txt");
    save(2);
    await pick(other, "src/arms.ts");
    assert.equal(it.panel.pending()[0].lines, "17");
    await pick(it, "src/arms.ts");
    await looks(it);
    assert.deepEqual([it.panel.pending()[0].lines, cardsOn(it)], ["17", [17]]);
  }));

test("a comment on a commit's line has its card on that line in a copy that still shows the file from before a save", () =>
  beside(async ({ it, other, save, looks, draws }) => {
    await compared(it, "unpushed");
    save(3);
    typeOn(it, 15, "why null?");
    it.panel.addComment(it.cx);
    await draws(other);
    assert.deepEqual(cardsOn(other), [15]);
    await looks(other);
    assert.deepEqual([cardsOn(it), cardsOn(other), it.panel.pending()[0].lines], [[15], [18], "15"]);
  }));

test("a comment on a new line has its card in a copy where that line isn't new", () =>
  beside(async ({ it, other, looks, draws }) => {
    put({ "src/arms.ts": arms().replace("kind === 1", "kind === 11") });
    other.panel.setOption("compare", "uncommitted", it.cx);
    await looks(other);
    await pick(other, "src/arms.ts");
    await looks(it);
    typeOn(it, 6, "why null?");
    it.panel.addComment(it.cx);
    await draws(other);
    assert.deepEqual([cardsOn(it), cardsOn(other)], [[6], [6]]);
  }));

test("a box stays on its line while another copy shows the file from before a save, or after one", () =>
  beside(async ({ it, other, save, looks, draws }) => {
    save(3);
    await looks(it);
    typeOn(it, 18, "half a thought");
    it.panel.keepDraft();
    other.panel.restoreTyped();
    for (let i = 0; i < 3; i++) for (const one of [other, it]) await draws(one);
    assert.deepEqual([lineOn(it), lineOn(other)], [[18], [15]]);
    await looks(other);
    for (let i = 0; i < 3; i++) for (const one of [other, it]) await draws(one);
    assert.deepEqual([lineOn(it), lineOn(other)], [[18], [18]]);
    save(6);
    for (const one of [other, it, other, it]) await looks(one);
    assert.deepEqual([lineOn(it), lineOn(other), it.panel.draft], [[21], [21], "half a thought"]);
  }));

test("a comment whose line was then taken out says which file its number is from", async () => {
  await git("switch", "-q", "-C", "rewritten", shas.arms);
  try {
    const it = await open({ isUp: false });
    put({ "src/arms.ts": arms("// One.\n") });
    await compared(it, "branch");
    typeOn(it, 16, "why null?");
    it.panel.addComment(it.cx);
    await compared(it, "uncommitted");
    put({ "src/arms.ts": arms("// One.\n").split("\n").toSpliced(15, 1).join("\n") });
    it.panel.refresh(it.cx, true);
    await it.settle();
    const [c] = it.panel.pending(),
      { marks, from } = c;
    assert.deepEqual([marks, from], [["-15"], `${shas.arms}:src/arms.ts`]);
    await compared(it, "unpushed");
    assert.deepEqual(it.panel.pending(), [c]);
  } finally {
    await git("checkout", "-q", "--", ".");
    await git("switch", "-q", "main");
  }
});

test("a save while a comment's place in a commit is looked up gives it no other line's number", async () => {
  await git("switch", "-q", "-C", "between", shas.arms);
  try {
    const it = await open({ isUp: false }),
      { exec } = host.state,
      more = "// One.\n// Two.\n// Three.\n";
    await compared(it, "branch");
    typeOn(it, 15, "why null?");
    it.panel.addComment(it.cx);
    let asked = 0;
    host.state.exec = async (cmd, args, options) => {
      const isLookup = args.includes("--patience"),
        said = await exec(cmd, args, options);
      if (isLookup && asked++ === 0) put({ "src/arms.ts": arms(more) });
      return said;
    };
    await compared(it, "unpushed");
    assert.ok(asked, "the save fell in between");
    await compared(it, "branch");
    assert.deepEqual([saidOn(it), cardsOn(it)], [[["18", undefined]], [18]]);
  } finally {
    await git("checkout", "-q", "--", ".");
    await git("switch", "-q", "main");
  }
});

test("a file whose lines all changed places can't hold up the panel", async () => {
  const { moverIn } = await import("./line-now.js"),
    lines = Array.from({ length: 10_000 }, (_, i) => [`p${i + 2}`, `p${i + 1}`]).flat(),
    from = performance.now(),
    move = moverIn(lines.join("\n"), `x\n${lines.join("\n")}`);
  assert.ok(performance.now() - from < 1000);
  for (let n = 1; n <= lines.length; n++) assert.ok([null, n + 1].includes(move(n)), `line ${n} is unknown at worst`);
});
