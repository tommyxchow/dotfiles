import assert from "node:assert/strict";
import { test } from "node:test";
import { host } from "../../test/fake-host.mjs";
import {
  URL_OF,
  home,
  shas,
  git,
  put,
  arms,
  facts,
  open,
  ABOVE,
  go,
  listed,
  type,
  armsPull,
  pick,
  typeOn,
  setup,
  lineOn,
  saidOn,
  cardsOn,
  pushed,
  compared,
} from "../../test/focus-view.fixture.mjs";

setup({ withArms: true });

test("a comment half typed waits on its lines while others are looked at", async () => {
  for (const others of [
    [{ pull: ABOVE }],
    [
      { compare: "uncommitted", pull: null },
      { pull: ABOVE, compare: "pull" },
    ],
  ]) {
    const it = await open(),
      { panel } = it,
      on = await type(it, "why the newest?");
    for (const other of others) {
      await go(it, other);
      await listed(it);
      assert.deepEqual([panel.draft, panel.sel], ["", null], "not on another's lines, though they read the same");
    }
    await go(it, { pull: URL_OF, compare: "pull" });
    await listed(it);
    assert.equal(panel.draft, "why the newest?");
    assert.deepEqual(panel.draftLines(panel.sel), on);
  }
});

test("a comment on a line that reads like many others is on that line after a new commit, whatever was on screen as it came", async () => {
  const pull = armsPull(),
    it = await open({ pull });
  await pick(it, "src/arms.ts");
  typeOn(it, 15, "why null?");
  it.panel.addComment(it.cx);
  await pick(it, "a.txt");
  await pushed(it, pull, shas.lower);
  await pick(it, "src/arms.ts");
  assert.deepEqual([saidOn(it), cardsOn(it)], [[["15", shas.arms]], [18]], "it keeps the numbers of its commit");
});

test("a comment on a line that a new commit took out keeps the commit it was counted in, and goes back with it", async () => {
  const pull = armsPull(),
    it = await open({ pull });
  await pick(it, "src/arms.ts");
  typeOn(it, 15, "why null?");
  it.panel.addComment(it.cx);
  const was = it.panel.pending();
  for (const sha of [shas.fewer, shas.arms]) {
    pull.head = { ...pull.head, sha };
    it.panel.context.branchBase.pull.at = 0;
    it.panel.refresh(it.cx, true);
    await it.settle();
    it.draw();
    assert.deepEqual(it.panel.pending(), was);
  }
});

test("a pull request in a tab is still the one up once words typed in it outlast a reload", async () => {
  const from = { compare: "pull", pull: URL_OF },
    was = await open({ from });
  await listed(was);
  await type(was, "half a thought");
  const { lent, staysOn, options } = was.panel;
  assert.ok(lent && staysOn && options.pull === URL_OF);
  const again = await open({ from: {} });
  again.panel.comeBack({ ...again.panel, lent: options, staysOn });
  assert.equal(again.panel.options.pull, URL_OF);
  assert.deepEqual(again.panel.staysOn, staysOn);
});

test("words half typed on such a line come back to it, and wait for the next box once the line is gone", async () => {
  const pull = armsPull(),
    it = await open({ pull });
  await pick(it, "src/arms.ts");
  typeOn(it, 15, "half a thought");
  await go(it, { pull: ABOVE });
  pull.head = { ...pull.head, sha: shas.lower };
  await go(it, { pull: URL_OF });
  await pick(it, "src/arms.ts");
  assert.deepEqual([it.panel.draft, lineOn(it)], ["half a thought", [18]]);
  await go(it, { pull: ABOVE });
  pull.head = { ...pull.head, sha: shas.head }; // Rewritten without that file.
  await go(it, { pull: URL_OF });
  await listed(it);
  assert.deepEqual([it.panel.draft, lineOn(it)], ["half a thought", []]);
});

test("another comparison counts such a line exactly, or leaves it in the numbers it had", async () => {
  await git("switch", "-q", "-c", "work", shas.arms);
  put({ "src/arms.ts": arms("// One.\n// Two.\n// Three.\n") });
  try {
    for (const [from, to, line, want, card] of [
      ["unpushed", "branch", 15, ["15", shas.arms], 18],
      ["branch", "unpushed", 18, ["15", shas.arms], 15],
    ]) {
      const it = await open({ isUp: false }),
        { panel, cx } = it;
      panel.setOption("compare", from, cx);
      await it.settle();
      await pick(it, "src/arms.ts");
      typeOn(it, line, "why null?");
      panel.addComment(cx);
      await pick(it, "a.txt");
      panel.setOption("compare", to, cx);
      await it.settle();
      await pick(it, "src/arms.ts");
      assert.deepEqual([saidOn(it), cardsOn(it)], [[want], [card]], `${from} to ${to}`);
    }
  } finally {
    await git("checkout", "-q", "--", ".");
    await git("switch", "-q", "main");
    await git("branch", "-qD", "work");
  }
});

test("with its line gone from the newer commit, a comment has no card there, and a box still says which line it's about", async () => {
  const pull = armsPull(),
    it = await open({ pull });
  await pick(it, "src/arms.ts");
  typeOn(it, 15, "why null?");
  it.panel.addComment(it.cx);
  assert.deepEqual(cardsOn(it), [15]);
  typeOn(it, 15, "half a thought");
  it.panel.keepDraft();
  await pushed(it, pull, shas.fewer);
  assert.deepEqual(saidOn(it), [["15", shas.arms]]);
  assert.equal(cardsOn(it).length, 1, "only the box that's typed in, which would take the keyboard with it");
  it.panel.addComment(it.cx);
  assert.deepEqual(saidOn(it), [
    ["15", shas.arms],
    ["15", shas.arms],
  ]);
});

test("a comment on a line taken out is on that one still, once the change is counted from another commit", async () => {
  await git("switch", "-q", "-C", "taken", "main");
  put({ "src/arms.ts": arms("// One.\n// Two.\n// Three.\n") });
  await git("add", "-A");
  await git("commit", "-qm", "base");
  await git("update-ref", "refs/remotes/origin/main", "HEAD");
  put({ "src/arms.ts": arms() });
  await git("commit", "-qam", "pushed");
  await git("update-ref", "refs/remotes/origin/taken", "HEAD");
  await git("config", "branch.taken.remote", "origin");
  await git("config", "branch.taken.merge", "refs/heads/taken");
  put({ "src/arms.ts": arms().replace(/(kind === 4.*\n) {4}return null;\n/, "$1") });
  await git("commit", "-qam", "not pushed");
  try {
    const it = await open({ isUp: false });
    await compared(it, "unpushed");
    const { panel } = it,
      row = panel.rows.findIndex(({ kind }) => kind === "-");
    panel.sel = { path: panel.open, a: row, b: row };
    panel.setDraft("why gone?");
    panel.typedAt = Date.now();
    panel.addComment(it.cx);
    const was = panel.pending();
    await compared(it, "branch");
    assert.deepEqual(
      [panel.pending(), cardsOn(it)],
      [was, [18]],
      "the file it was taken out of has three more lines on top",
    );
    const { linesNow } = await import("./line-now.js"),
      [sent] = await linesNow(was, panel.gitIn(), { base: panel.oldAt });
    assert.equal(sent.lines, `15 (removed lines, old numbering in commit ${was[0].from.slice(0, 7)})`);
    await compared(it, "unpushed");
    assert.deepEqual([panel.pending(), cardsOn(it)], [was, [15]]);
    assert.deepEqual(await linesNow(was, panel.gitIn(), { base: panel.oldAt }), was);
  } finally {
    await git("update-ref", "refs/remotes/origin/main", shas.base);
    await git("switch", "-q", "main");
  }
});

test("a comment, and words half typed, are on their line through a rename", async () => {
  const { linesNow } = await import("./line-now.js"),
    top = "// 0.\n",
    more = "// One.\n// Two.\n// Three.\n";
  await git("switch", "-q", "-C", "renamed", "main");
  const at = async (files) => {
    put(files);
    await git("add", "-A");
    await git("commit", "-qm", "more");
    return git("rev-parse", "HEAD");
  };
  const base = await at({ "src/old.ts": arms() }),
    first = await at({ "src/old.ts": arms(top) });
  await git("mv", "src/old.ts", "src/new.ts");
  const second = await at({ "src/new.ts": arms(`${top}${more}`) });
  await at({ "src/new.ts": arms(`// a\n// b\n${top}${more}`) });
  await git("update-ref", "refs/pull/214/head", second);
  try {
    for (const isDone of [true, false]) {
      const pull = facts({
        base: { sha: base, ref: "renamed", repo: { full_name: "ada/shop-chat", default_branch: "main" } },
      });
      pull.head = { ...pull.head, sha: first };
      const it = await open({ pull });
      await pick(it, "src/old.ts");
      it.panel.setOption("wholeFile", true, it.cx);
      await it.settle();
      const row = it.panel.rows.findIndex(({ number, kind }) => number === 16 && kind !== "-");
      it.panel.sel = { path: it.panel.open, a: row, b: row };
      it.panel.setDraft("why four?");
      it.panel.typedAt = Date.now();
      if (isDone) it.panel.addComment(it.cx);
      await pushed(it, pull, second);
      if (it.panel.open !== "src/new.ts") await pick(it, "src/new.ts");
      if (!isDone) {
        assert.deepEqual(lineOn(it), [19]);
        continue;
      }
      const { panel } = it,
        list = panel.pending();
      assert.deepEqual([list[0].at, cardsOn(it)], [first, [19]]);
      const [c] = await linesNow(list, panel.gitIn(), { nameOf: panel.namesNow() });
      assert.deepEqual([c.path, c.lines], ["src/new.ts", "21"]);
    }
  } finally {
    await git("update-ref", "refs/pull/214/head", shas.head);
    await git("switch", "-q", "main");
  }
});

test("two copies on two comparisons leave each other's box open", async () => {
  await git("switch", "-q", "-C", "twice", shas.arms);
  try {
    const it = await open({ isUp: false });
    await compared(it, "unpushed");
    typeOn(it, 15, "half a thought");
    it.panel.keepDraft();
    it.panel.followDraft();
    const other = { ...it, panel: await it.second({ ...it.panel.options, compare: "branch" }) };
    other.draw = () => other.panel.render(it.cx);
    await pick(other, "src/arms.ts");
    while (other.panel.loading) await it.settle();
    const ticks = () => {
      for (let i = 0; i < 4; i++) for (const one of [it, other]) one.panel.followDraft();
    };
    ticks();
    assert.deepEqual([lineOn(it), lineOn(other), other.panel.draft], [[15], [15], "half a thought"]);
    it.panel.setDraft("half a thought more");
    it.panel.typedAt = Date.now() - 5000;
    ticks();
    assert.deepEqual([lineOn(it), lineOn(other), other.panel.draft], [[15], [15], "half a thought more"]);
  } finally {
    await git("switch", "-q", "main");
  }
});

test("a comment on a commit's line stays put while another copy shows the files, and has its own card there", async () => {
  await git("switch", "-q", "-C", "both", shas.arms);
  put({ "src/arms.ts": arms("// One.\n// Two.\n// Three.\n") });
  try {
    const it = await open({ isUp: false });
    await compared(it, "unpushed");
    typeOn(it, 15, "why null?");
    it.panel.addComment(it.cx);
    const was = it.panel.pending(),
      other = { ...it, panel: await it.second({ ...it.panel.options, compare: "branch" }) };
    other.draw = () => other.panel.render(it.cx);
    await pick(other, "src/arms.ts");
    while (other.panel.loading) await it.settle();
    it.panel.refresh(it.cx, true);
    await it.settle();
    assert.deepEqual([cardsOn(it), cardsOn(other), it.panel.pending()], [[15], [18], was]);
    typeOn(it, 27, "another");
    it.panel.addComment(it.cx);
    other.draw();
    while (other.panel.isSeeking) await new Promise((done) => setTimeout(done, 2));
    assert.deepEqual(cardsOn(other), [18, 30], "one added since is looked for, with nothing to load");
  } finally {
    await git("checkout", "-q", "--", ".");
    await git("switch", "-q", "main");
  }
});

test("a comment on a new line that another copy shows as an old one is still followed by its line", async () => {
  await git("switch", "-q", "-C", "kinds", shas.arms);
  try {
    const it = await open({ isUp: false });
    await compared(it, "branch");
    typeOn(it, 15, "why null?");
    it.panel.addComment(it.cx);
    put({ "src/arms.ts": arms().replace("kind === 4", "kind === 44") });
    const other = { ...it, panel: await it.second({ ...it.panel.options, compare: "uncommitted" }) };
    other.draw = () => other.panel.render(it.cx);
    await pick(other, "src/arms.ts");
    while (other.panel.loading) await it.settle();
    assert.deepEqual(it.panel.pending()[0].marks, [" 15"], "as the other one has it");
    await pick(it, "a.txt");
    put({ "src/arms.ts": arms("// One.\n// Two.\n// Three.\n") });
    await pick(it, "src/arms.ts");
    assert.deepEqual([saidOn(it), cardsOn(it)], [[["18", undefined]], [18]]);
  } finally {
    await git("checkout", "-q", "--", ".");
    await git("switch", "-q", "main");
  }
});

test("words half typed are on their own line after another session was looked at, though the file was saved meanwhile", async () => {
  await git("switch", "-q", "-C", "away", shas.arms);
  try {
    const it = await open({ isUp: false });
    await compared(it, "branch");
    typeOn(it, 15, "half a thought");
    host.state.terminals.push({ ...host.state.terminals[0], address: "t2", cwd: home });
    it.panel.pin("t2", it.cx);
    it.draw();
    await it.settle();
    put({ "src/arms.ts": arms("// One.\n// Two.\n// Three.\n") });
    it.panel.pin("t1", it.cx);
    it.draw();
    await it.settle();
    await pick(it, "src/arms.ts");
    assert.deepEqual([it.panel.draft, lineOn(it)], ["half a thought", [18]]);
  } finally {
    await git("checkout", "-q", "--", ".");
    await git("switch", "-q", "main");
  }
});
