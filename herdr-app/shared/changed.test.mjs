// The dot on a part that changed because you asked: who gets one, what it says and opens, and that only a press or time takes it off.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { find, host, loadMod, style, text, saidNow } from "../test/fake-host.mjs";
import { PARTS, changesIn } from "./changed-parts.js";

const { CHANGED, SEEN, changedDot } = await loadMod("../shared/changed.js");
const NOW = 1_800_000_000_000,
  HOUR = 3_600_000;
const ask = (number, on, more = {}) => ({
  number,
  on,
  stands: "live",
  title: `Ask ${number}`,
  links: [],
  went: NOW - number * HOUR,
  ...more,
});

test("a live ask that names its part gets a dot there, the newest three, for seven days", () => {
  const at = (asks, seen) =>
    Object.entries(changesIn(asks, seen, [], NOW)).map(([part, one]) => `${part} ${one.title}`);
  assert.deepEqual(
    at([
      ask(1, "inbox"),
      ask(2, undefined),
      ask(3, "gone-part"),
      ask(4, "docs", { stands: "working" }),
      ask(169, "home"),
    ]),
    ["inbox Ask 1"],
  );
  assert.deepEqual(at([ask(5, "home"), ask(2, "docs"), ask(3, "inbox"), ask(1, "spaces")]), [
    "spaces Ask 1",
    "docs Ask 2",
    "inbox Ask 3",
  ]);
  assert.deepEqual(
    at([ask(2, "inbox"), ask(1, "inbox")]),
    ["inbox Ask 1"],
    "one dot a part, for the last thing that changed there",
  );
  const [{ key }] = Object.values(changesIn([ask(1, "inbox")], [], [], NOW));
  assert.deepEqual(at([ask(1, "inbox")], [key]), []);
  assert.deepEqual(at([ask(1, "inbox", { went: NOW })], [key]), ["inbox Ask 1"], "changed again, it's new again");
  assert.deepEqual(
    at([ask(1, "inbox"), ask(2, "inbox"), ask(3, "docs")], [key]),
    ["docs Ask 3"],
    "an older one there doesn't bring back a dot you cleared",
  );
  assert.equal(
    changesIn([ask(1, "inbox", { links: ["/d/plan.md", "/d/two.png"] })], [], [], NOW).inbox.picture,
    "/d/two.png",
  );
  const both = ["/d/nav-before.png", "/d/nav-after.png"];
  assert.equal(changesIn([ask(1, "inbox", { links: both })], [], [], NOW).inbox.picture, both[1], "never how it was");
  assert.equal(
    changesIn([ask(1, "inbox", { links: ["https://example.com/two.png"] })], [], [], NOW).inbox.picture,
    null,
    "one on the web opens in no page",
  );
});

// A name in the list whose part was taken out or renamed would take an --on and never show a dot.
test("every part that can be named is drawn somewhere", () => {
  const dir = new URL("../mods/tc-docs/", import.meta.url),
    home = readdirSync(dir)
      .filter((name) => /^home-.*\.js$/.test(name))
      .map((name) => readFileSync(new URL(name, dir), "utf8"))
      .join("\n");
  const pages = readFileSync(new URL("./pages.js", import.meta.url), "utf8"),
    side = readFileSync(new URL("../mods/tc-side/main.js", import.meta.url), "utf8");
  for (const part of Object.keys(PARTS)) {
    const section = /^home-(.+)$/.exec(part)?.[1],
      page = part === "agents-page" ? "agents" : part;
    assert.ok(
      section
        ? new RegExp(`heading\\(\\s*t,\\s*"${section}"`).test(home)
        : part === "inbox" || pages.includes(`id: "${page}"`) || side.includes(`this.part === "${part}"`),
      part,
    );
  }
});

test("with no picture it opens what its session shipped nearest to then, and Activity itself when nothing is known", () => {
  const entry = (id, by, hours, kind = "shipped") => ({ id, by, kind, at: NOW - hours * HOUR }),
    entries = [
      entry("late", "nav", 0),
      entry("near", "nav", 2.1),
      entry("read", "nav", 2, "read"),
      entry("other", "hq", 2),
    ];
  const opens = (by) => changesIn([ask(2, "inbox", { by })], [], entries, NOW).inbox.entry;
  assert.deepEqual([opens("nav"), opens("gone"), opens("")], ["near", null, null]);
  const picks = (...entries) => changesIn([ask(2, "inbox", { by: "nav" })], [], entries, NOW).inbox.entry;
  assert.equal(picks(entry("old", "nav", 72)), null, "its own may still be waiting on CI, and this is other work");
  assert.equal(
    picks(entry("other", "nav", 3), { ...entry("own", "nav", 0), took: { live: { at: NOW - 2 * HOUR } } }),
    "own",
    "a later close moves an entry's time, never when it went live",
  );
});

test("resting on a dot says what changed and leaves it, and a press opens the change and takes the dot off everywhere", () => {
  const change = { key: "7-1", title: "Make Send instant", at: NOW, picture: null, entry: "close-7" };
  const t = { unread: "#4af" };
  for (const [more, opens] of [
    [{ picture: "/d/two.png" }, ({ picture }) => picture === "/d/two.png"],
    [{}, ({ activity }) => activity?.id === "close-8"],
  ]) {
    host.reset({ shared: { [CHANGED]: { inbox: { ...change, ...more } } } });
    assert.equal(changedDot(t, "docs"), null);
    assert.equal(changedDot(t, "inbox", true).handlers.on_click, undefined, "a heading's copy has only its look");
    const dot = find(changedDot(t, "inbox"), "changed-inbox");
    assert.equal(dot.tip, "Make Send instant");
    dot.handlers.on_hover?.(true, { notify() {} });
    dot.handlers.on_hover?.(false, { notify() {} });
    assert.ok(changedDot(t, "inbox"), "the pointer passing over it takes nothing away");
    let stopped = 0;
    if (!more.picture) host.state.shared[CHANGED] = { inbox: { ...change, entry: "close-8" } }; // Known since it was drawn.
    dot.handlers.on_click({}, { stop_propagation: () => (stopped += 1) });
    assert.equal(stopped, 1, "the heading under it doesn't fold or go anywhere");
    assert.deepEqual(host.state.shared[SEEN], ["7-1"]);
    assert.equal(changedDot(t, "inbox"), null);
    assert.ok(opens(saidNow["tc.docs.open"]), JSON.stringify(more));
  }
});
