import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { find, findAll, loadMod, style, text, theme } from "../test/fake-host.mjs";
import { tempFolder } from "../test/temp-folder.mjs";

const { DeadLinks, deadLines, deadPlaces, fileOf } = await loadMod("../shared/dead-links.js"),
  { missingOf } = await loadMod("../shared/open-file.js"),
  { saysIn } = await loadMod("../shared/link-says.js"),
  { splitBlocks } = await loadMod("../shared/markdown.js"),
  { dress } = await loadMod("../shared/look.js"),
  { div } = await import("gpui-kit"),
  { Motion } = await import("./motion.js");

const root = tempFolder("dead-links").replaceAll("\\", "/");
mkdirSync(`${root}/task`);
for (const name of ["plan.md", "caf\u00e9.csv"]) writeFileSync(`${root}/task/${name}`, "x");
const docOf = (words) => ({ path: `${root}/task/plan.md`, title: "A plan", tldr: null, blocks: splitBlocks(words) });
// What a page's draws lead to: each look is run to its end.
const page = () => {
  const going = [];
  let drawn = 0;
  const cx = {
    notify: () => drawn++,
    sleep: async () => {},
    spawn: (task) => going.push(task(cx)),
  };
  return {
    cx,
    looks: () => going.length,
    drawn: () => drawn,
    settled: () => Promise.all(going),
  };
};

test("a link to a file that isn't there and to a section the doc doesn't have leads nowhere, and every other one is left alone", async () => {
  const doc = docOf(
      [
        "## Steps",
        "See [the plan](plan.md), [its steps](plan.md#steps), [here](#steps) and [the top](#a-plan).",
        "Not [gone](gone.md:12) or [far](nowhere/near.png), nor [no part](#nothing).",
        "- [web](https://example.com/x) and [mail](mailto:a@example.com)\n- [share](//host/share/x.md), [accent](cafe\u0301.csv)",
        "```\n[code](also-gone.md)\n```",
      ].join("\n\n"),
    ),
    dead = new DeadLinks(),
    { cx, looks, drawn, settled } = page();
  assert.equal(dead.of(doc).size, 0, "nothing is said before it's known");
  for (let i = 0; i < 3; i++) dead.look(doc, cx);
  assert.equal(looks(), 1, "one look, however often it's drawn");
  await settled();
  assert.deepEqual([...dead.of(doc)].sort(), ["#nothing", "gone.md:12", "nowhere/near.png"]);
  assert.equal(drawn(), 1);

  // The tooltip has the reason, and one that's there says where it goes.
  const says = saysIn(dress(theme()), doc, { dead: dead.of(doc) });
  assert.equal(says("gone.md:12").under, "There's nothing there");
  assert.equal(says("#nothing"), "There's no section by that name");
  assert.match(says("plan.md").under, /Docs/);
});

test("a doc whose links all lead somewhere is looked at once and never drawn again for it, and a missing file is looked for again", async (t) => {
  const dead = new DeadLinks(),
    { cx, looks, drawn, settled } = page(),
    fine = docOf("See [the plan](plan.md)."),
    gone = docOf("See [the report](late.md).");
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  dead.look(fine, cx);
  await settled();
  t.mock.timers.tick(3_600_000);
  dead.look(fine, cx);
  assert.deepEqual([looks(), drawn()], [1, 0]);

  dead.look(gone, cx);
  await settled();
  dead.look(gone, cx);
  assert.deepEqual([looks(), dead.of(gone).size], [2, 1]);
  writeFileSync(`${root}/task/late.md`, "x");
  t.mock.timers.tick(60_000);
  dead.look(gone, cx);
  await settled();
  assert.deepEqual([looks(), dead.of(gone).size, drawn()], [3, 0, 2], "it was written since");
});

test("a folder that can't be read says nothing of what's in it, and one that's missing has nothing", async () => {
  assert.deepEqual(
    [...(await missingOf([`${root}/no/a.md`, `${root}/task/plan.md`, `${root}/task/`, "C:/"]))],
    [`${root}/no/a.md`],
  );
  assert.equal(fileOf("a.md", null), null, "from a doc nobody says the place of");
});

test("the line is under the link's own words, with bold in them too, and in the item of a list it's in", () => {
  const source = "- One [fine](a.md).\n- Two [is **not** here](b.md), or [this](b.md).",
    under = deadPlaces(source, new Set(["b.md"])).map(([from, to]) => source.slice(from, to));
  assert.deepEqual(under, ["is **not** here", "this"]);
});

test("the words in a doc's top card are looked through too", async () => {
  const dead = new DeadLinks(),
    { cx, settled } = page(),
    doc = {
      ...docOf("Nothing here."),
      verdict: { kind: "good", label: "Good", text: "it's [in here](gone-a.md)" },
      why: "you asked in [this](gone-b.md)",
      news: "[the plan](plan.md) and [a part](#none)",
    };
  dead.look(doc, cx);
  await settled();
  assert.deepEqual([...dead.of(doc)].sort(), ["#none", "gone-a.md", "gone-b.md"]);
});

test("a dead link has the wavy line once it's known where it is, and a paragraph with none has nothing more", () => {
  const t = { ...dress(theme()), motion: new Motion() },
    source = "See [the report](late.md).",
    draw = (dead) => div().map(deadLines(t, "a", source, new Set(dead), { size: 16, line: 1.6, font: (el) => el }));
  assert.equal(find(draw([]), "a-dead"), null);
  find(draw(["late.md"]), "a-dead").handlers.on_size_change({ width: 500 }, { notify() {} });
  assert.equal(findAll(draw(["late.md"]), (el) => style(el, "text_color") === t.error).length, 0);
  const [[key]] = [...t.motion.marks.wants].slice(-1);
  t.motion.marks.keep(key, [{ ref: { i: 0 }, x: 30, y: 0, width: 70, height: 26, first: true, last: true }]);
  const [wave] = findAll(draw(["late.md"]), (el) => style(el, "text_color") === t.error);
  assert.deepEqual([style(wave, "left"), style(wave, "w"), text(wave).trim()], [30, 70, ""]);
});

test("on a Mac a folder it asks you about is looked in only for a doc that is in it", async () => {
  const { isAskedFor } = await loadMod("../shared/open-file.js"),
    home = "/Users/me";
  const asks = (path, from, platform = "macos") => isAskedFor(path, from, { home, platform });
  assert.ok(asks(`${home}/Downloads/a.pdf`, `${home}/docs/x/plan.md`));
  assert.ok(asks(`${home}/desktop/deep/a.png`, `${home}/docs/x/plan.md`));
  assert.ok(!asks(`${home}/Documents/x/a.md`, `${home}/Documents/x/plan.md`), "it's open from there already");
  assert.ok(asks(`${home}/Downloads/a.pdf`, `${home}/Documents/x/plan.md`), "but that says nothing of another");
  assert.ok(!asks(`${home}/Downloader/a.pdf`, `${home}/docs/x/plan.md`));
  assert.ok(!asks(`${home}/Downloads/a.pdf`, `${home}/docs/x/plan.md`, "windows"));
});
