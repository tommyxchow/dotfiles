// The dot on a part that changed because you asked: who gets one, what it says, and that seen once it's gone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { find, host, loadMod, style, text } from "../test/fake-host.mjs";
import { PARTS, changesIn } from "./changed-parts.js";

const { CHANGED, ChangeCards, SEEN, changedDot } = await loadMod("../shared/changed.js");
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

test("a live ask that names its part gets a dot there, the newest three, for two days", () => {
  const at = (asks, seen) => Object.entries(changesIn(asks, seen, NOW)).map(([part, one]) => `${part} ${one.title}`);
  assert.deepEqual(
    at([
      ask(1, "inbox"),
      ask(2, undefined),
      ask(3, "gone-part"),
      ask(4, "docs", { stands: "working" }),
      ask(49, "home"),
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
  const [{ key }] = Object.values(changesIn([ask(1, "inbox")], [], NOW));
  assert.deepEqual(at([ask(1, "inbox")], [key]), []);
  assert.deepEqual(at([ask(1, "inbox", { went: NOW })], [key]), ["inbox Ask 1"], "changed again, it's new again");
  assert.deepEqual(
    at([ask(1, "inbox"), ask(2, "inbox"), ask(3, "docs")], [key]),
    ["docs Ask 3"],
    "an older one there doesn't bring back a dot you cleared",
  );
  assert.equal(
    changesIn([ask(1, "inbox", { links: ["/d/plan.md", "/d/two.png"] })], [], NOW).inbox.picture,
    "/d/two.png",
  );
  assert.equal(
    changesIn([ask(1, "inbox", { links: ["https://example.com/two.png"] })], [], NOW).inbox.picture,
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

test("its card says what you asked and since when, and once that's gone the dot is too, everywhere", () => {
  host.reset({
    shared: { [CHANGED]: { inbox: { key: "7-1", title: "Make Send instant", at: Date.now(), picture: "/d/two.png" } } },
  });
  const waits = [],
    cx = { notify() {}, timer: { after: (ms, fn) => waits.push({ ms, fn }) } },
    look = () => ({
      background: "#000",
      muted: "#999",
      dim: "#777",
      border: "#333",
      hover: "#222",
      secondary: "#222",
      accent: "#4af",
      unread: "#4af",
      popover: "#111",
      foreground: "#fff",
      motion: { changed: new ChangeCards() },
    });
  const t = look(),
    draw = () => changedDot(t, "inbox"),
    pass = () => {
      while (waits.length)
        waits
          .sort((a, b) => a.ms - b.ms)
          .shift()
          .fn(cx);
    };
  assert.equal(changedDot(t, "docs"), null);
  assert.ok(find(draw(), "changed-inbox"));
  assert.equal(changedDot(t, "inbox", true).handlers.on_click, undefined, "a heading's copy has only its look");
  // The margin that keeps it as narrow as the dot is on what hears the pointer, or a press beside the dot would open a card that never goes.
  assert.deepEqual([style(draw(), "mx"), style(find(draw(), "changed-inbox"), "mx")], [-8, undefined]);
  let stopped = 0;
  find(changedDot(look(), "inbox"), "changed-inbox").handlers.on_click(
    {},
    {
      ...cx,
      stop_propagation: () => {
        stopped += 1;
      },
    },
  );
  assert.equal(stopped, 1, "the heading under it doesn't fold or go anywhere");
  waits.length = 0;
  draw().handlers.on_hover(true, cx);
  pass();
  assert.match(text(draw()), /You asked.*Make Send instant.*Live since \d+:\d\d[ap]m.*See before/s);
  assert.ok(changedDot(look(), "inbox"), "it stays while you read it");
  draw().handlers.on_hover(false, cx);
  pass();
  assert.deepEqual(host.state.shared[SEEN], ["7-1"]);
  assert.equal(draw(), null);
  assert.equal(changedDot(look(), "inbox"), null, "on another panel too");
});
