import { test } from "node:test";
import assert from "node:assert/strict";
import { cpuMs } from "../test/cpu-ms.mjs";
import { findAll, host, loadMod, style, theme } from "../test/fake-host.mjs";

const { linkTips, runsOf, spotsOf } = await loadMod("../shared/link-spots.js");

// Every letter 10 wide and every line 20 high, in `wide` letters to a line, with a bullet 2 letters wide before the words. The space
// after a word has to fit too, as in Herdr (seen in 0.1.21's window, 2026-12-26). An item of a list stands 4 under the one over it, and one in another 3 letters further in.
const bare = (words) => words.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\*\*|`/g, "");
const lined = (words, wide) => {
  const all = words.split(" "),
    lines = [""];
  for (const [i, word] of all.entries()) {
    const longer = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
    if (longer.length + (i < all.length - 1 ? 1 : 0) <= wide) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
};
const listed = (ask, wide) => {
  let widest = 0,
    high = 0;
  for (const [i, line] of ask.words.split("\n").entries()) {
    const [, room, words] = /^( *)- (.*)$/.exec(line),
      inset = 2 + (room ? 3 : 0),
      lines = lined(bare(words), ask.wide ? Infinity : wide - inset);
    widest = Math.max(widest, inset + Math.max(...lines.map((line) => line.length)));
    high += 20 * lines.length + (i ? 4 : 0);
  }
  return { width: 10 * widest, height: high };
};
const layer = (wide) => async (list) =>
  list.map((ask) => {
    if (/^ *- /.test(ask.words)) return listed(ask, wide);
    const inset = /^- /.test(ask.words) ? 2 : 0,
      lines = lined(bare(ask.words.replace(/^- /, "")), ask.wide ? Infinity : wide - inset);
    return { width: 10 * (inset + Math.max(...lines.map((line) => line.length))), height: 20 * lines.length };
  });
const spots = async (source, wide = 20) =>
  (await spotsOf(source, layer(wide))).map(({ url, x, y, width }) => [url, x, y, width]);

test("a link's box is where its words are, with one for each line it's on", async () => {
  assert.deepEqual(await spots("See [the plan](a.md) now."), [["a.md", 40, 0, 80]]);
  // "Some words before a" / "long link here."
  assert.deepEqual(await spots("Some words before a [long link](a.md) here."), [["a.md", 0, 20, 90]]);
  // "Some words that go" / "before a link."
  assert.deepEqual(await spots("Some words that go before [a link](a.md)."), [["a.md", 70, 20, 60]]);
  // "One two [three" / "four five six] end."
  assert.deepEqual(await spots("One two [three four five six](a.md) end.", 14), [
    ["a.md", 80, 0, 50],
    ["a.md", 0, 20, 130],
  ]);
});

test("a bullet moves its words over, and marks around or in a link take no room", async () => {
  assert.deepEqual(await spots("- In [a doc](a.md)."), [["a.md", 50, 0, 50]]);
  assert.deepEqual(await spots("**Bold and [a `b` c](a.md)** too", 40), [["a.md", 90, 0, 50]]);
  assert.deepEqual(await spots("At https://a.b/c, and on", 40), [["https://a.b/c", 30, 0, 130]]);
});

test("what can't be laid out in pieces has no boxes, and neither does code that only looks like a link", async () => {
  for (const source of [
    "![a picture](a.png)",
    "[named][one]",
    "> [a](b.md)",
    "- a\n  - ![a picture](a.png) and [a](b.md)",
    "- a\n\n  ```\n  - x\n  ```\n  - [a](b.md)",
    "`[a](b.md)`",
  ])
    assert.deepEqual(await spots(source), [], source);
  assert.equal(runsOf("one\n\ntwo"), null);
});

test("a list in a list has each link where its own item is", async () => {
  assert.deepEqual(await spots("- One [a](a.md)\n  - Two [b](b.md)\n- Three [c](c.md)", 40), [
    ["a.md", 60, 0, 10],
    ["b.md", 90, 24, 10],
    ["c.md", 80, 48, 10],
  ]);
  // "One two three" / "four" and under it "Go on to a" / "link"
  assert.deepEqual(await spots("- One two three four\n  - Go on to [a link](b.md)", 16), [
    ["b.md", 140, 44, 10],
    ["b.md", 50, 64, 40],
  ]);
});

test("a link at the end of a long list doesn't have the list laid out for each of its words", async () => {
  const list = `${"- Some words of an item in a long list\n  - and one under it\n".repeat(100)}- And [a link](b.md) at the end`;
  let most = 0;
  const lay = layer(60);
  const found = await spotsOf(list, async (asks) => {
    most = Math.max(
      most,
      asks.reduce((sum, { words }) => sum + words.length, 0),
    );
    return lay(asks);
  });
  assert.deepEqual(
    found.map(({ x, y, width }) => [x, y, width]),
    [[60, 200 * 24, 60]],
  );
  assert.ok(most < 14_000, `${most} letters in one draw`);
});

test("a list of contents, with a link in each line, is never laid out many times over in one draw", async () => {
  const count = 60,
    list = `- [Contents](#contents)${Array.from({ length: count }, (_, i) => `\n  - [Heading ${i}](#heading-${i})`).join("")}`,
    lay = layer(60);
  let most = 0;
  const found = await spotsOf(list, async (asks) => {
    most = Math.max(
      most,
      asks.reduce((sum, { words }) => sum + words.length, 0),
    );
    return lay(asks);
  });
  assert.equal(found.length, count + 1);
  assert.deepEqual([found.at(-1).x, found.at(-1).y], [50, count * 24]);
  assert.ok(most < 9000, `${most} letters in one draw`);
});

test("a list is read once, however many links are in it", async () => {
  const list = `- Top${Array.from({ length: 24000 }, (_, i) => `\n  - ${i % 100 ? "a" : "[b](#b)"}`).join("")}`,
    from = cpuMs();
  await spotsOf(list, async (asks) => asks.map(() => ({ width: 10, height: 24 })));
  const took = cpuMs() - from;
  assert.ok(took < 1200, `${Math.round(took)}ms`);
});

test("a paragraph that is very long up to its last link is left alone", async () => {
  assert.deepEqual(await spots(`${"word ".repeat(400)}[a](b.md)`), []);
});

// A page with one paragraph, drawn and rested on in a window that answers each timer at once.
async function rested({ sizes = () => true, words = "See [the plan](a.md) now.", notify = () => {} } = {}) {
  host.reset({ shared: {}, settings: { zoom: 1 } });
  const { Motion } = await import("./motion.js"),
    { div } = await import("../test/fake-modules/gpui-kit.mjs"),
    t = { ...theme(), motion: new Motion() },
    asked = [];
  const cx = {
    notify,
    timer: { after: (_ms, then) => then(cx) },
    spawn: (run) => void run(cx),
    new: (_view, { own }) => ({ own, release() {} }),
    sleep: async () => {
      for (const ask of sizes() ? (t.motion.links.views.get("p")?.asks ?? []) : [])
        ask.size ??= { width: 10, height: 20 };
    },
  };
  const draw = () => linkTips(t, "p", words, () => ({ title: "It", hue: "muted", color: "old" }))(div()),
    rest = async () => {
      const el = draw();
      el.handlers.on_mouse_move({ bounds: { x: 0, y: 0, width: 300, height: 20 } }, cx);
      const own = t.motion.links.views.get("p");
      if (own?.asks.length) asked.push(own.draw(t));
      for (let i = 0; i < 50; i++) {
        for (const ask of sizes() ? (own?.asks ?? []) : []) ask.size ??= { width: 10, height: 20 };
        await new Promise((done) => setImmediate(done));
      }
    };
  draw();
  return { rest, asked, own: () => t.motion.links.views.get("p"), el: draw, cx };
}

test("the words laid out unseen are nowhere near the pointer, since a press on them would go to the system", async () => {
  const { rest, asked } = await rested();
  await rest();
  const copies = findAll(asked[0], (n) => style(n, "opacity") === 0);
  assert.ok(copies.length > 0);
  for (const copy of copies) assert.ok(style(copy, "left") <= -10_000, `at ${style(copy, "left")}`);
});

test("words with two prices are laid out unseen the way they're drawn", async () => {
  const { rest, asked } = await rested({ words: "Costs **$5** or $6, see [the plan](a.md)." });
  await rest();
  const laid = findAll(asked[0], (n) => (n.arg?.text ?? "").includes("the")).map((n) => n.arg.text);
  assert.ok(laid.length > 0);
  for (const words of laid) assert.ok(words.startsWith("Costs **\\$5** or \\$6") || !words.includes("$"), words);
});

test("a new font or zoom has its links found again", async () => {
  const { rest, asked } = await rested();
  await rest();
  await rest();
  assert.equal(asked.length, 1, "the same words are laid out once");
  host.state.fonts = ["Segoe UI"];
  host.state.settings = { ui_font_family: "Segoe UI" };
  await rest();
  assert.equal(asked.length, 2, "a new interface font changes Sans");
  const { setReadingFont } = await loadMod("../shared/reading-font.js");
  setReadingFont({ font: "libron", serif: "literata" });
  await rest();
  assert.equal(asked.length, 3);
  setReadingFont({ font: "libron", serif: "roboto" });
  await rest();
  assert.equal(asked.length, 4, "another pick before either was saved");
  host.state.settings = { zoom: 1.25 };
  await rest();
  assert.equal(asked.length, 5);
});

test("a tooltip's icon has the color of the theme it's drawn in, not of the one it was found in", async () => {
  const { rest, own } = await rested();
  await rest();
  const { inTheme } = await loadMod("../shared/link-spots.js");
  assert.equal(inTheme({ muted: "new" }, own().says.get("a.md")).color, "new");
});

test("a paragraph whose sizes never came is tried again when the pointer moves on it", async (t) => {
  t.mock.method(console, "log", () => {});
  let come = false;
  const { rest, own } = await rested({ sizes: () => come });
  await rest();
  assert.equal(own().spots, null);
  come = true;
  await rest();
  assert.equal(own().spots?.length, 1);
});

test("a press puts away a tooltip that's still on its way", async () => {
  let spot = null; // On the link, once it has a place.
  globalThis.window = {
    mouse_position: () => {
      const { x, y, width, height } = spot?.()?.spots?.[0] ?? { x: 0, y: 0, width: 90, height: 20 };
      return { x: x + width / 2, y: y + height / 2 };
    },
  };
  try {
    for (const presses of [false, true]) {
      const { rest, own, el, cx } = await rested(),
        came = [];
      spot = own;
      const done = rest();
      own().motion = { letGo() {}, tips: { move: (id) => came.push(id) } };
      if (presses) el().handlers.on_mouse_down({}, cx);
      await done;
      assert.equal(came.length > 0, !presses);
    }
  } finally {
    delete globalThis.window;
  }
});

test("a page that closes while its links are being found ends that without an error", async (t) => {
  t.mock.method(console, "log", () => {});
  const failed = [],
    hears = (e) => failed.push(e.message);
  process.on("unhandledRejection", hears);
  t.after(() => process.off("unhandledRejection", hears));
  const { rest } = await rested({
    // As Herdr has it: it takes no view that went with its page.
    notify: (view) => {
      if (view) throw new Error("cx.notify(entity) expects a live Entity");
    },
  });
  await rest();
  assert.deepEqual(failed, []);
});
