// The slim line at the top of Home, once its headline is scrolled by.
import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, style, text } from "../../test/fake-host.mjs";
import { PAGE, homePage } from "../../test/home-pages.mjs";

const { NEEDS, WORK } = await import("../../shared/home-data.js");
const HQ = {
    address: "boss",
    name: "hq",
    state: "live",
    status: "working",
    labels: { "tc.agent": "hq" },
    program: { agent: true },
  },
  asks = (open) => ({
    at: Date.now() + 1000,
    open,
    older: 0,
    quiet: open ? null : { kind: "clear", says: "Nothing needs you" },
    items: Array.from({ length: open }, (_, i) => ({
      id: `q${i}`,
      kind: "agent",
      title: `Nav ${i}`,
      address: `a${i}`,
    })),
  }),
  home = (open, { stops = [], ...more } = {}) =>
    homePage({
      panes: [PAGE],
      terminals: [HQ],
      shared: {
        [NEEDS]: asks(open),
        [WORK]: { at: Date.now() + 1000, agents: [], loose: [], cloud: [] },
        "tc.side.leave": { fact: null, clear: !open, stops },
      },
      ...more,
    });
const at = (page, y) => {
  page.it.scrolls.get("home").y = y;
  return find(page.draw(), "home-top-line");
};

test("once the headline is scrolled by, its words stay at the top with who's stuck, and a press goes back up", async () => {
  const stops = ["nav", "totals", "mail"].map((name) => ({ name, number: null })),
    page = await home(7, { stops });
  assert.equal(at(page, 0), null);
  const line = at(page, 900);
  assert.match(text(line), /^7 agents need you\s*Nav and 2 more are stuck until you answer$/);
  assert.ok(style(line, "bg"), "on a ground of its own, so no row shows through");
  const scroll = page.it.scrolls.get("home");
  scroll.scrolledTo = [];
  let isHeld = false;
  const over = findAll(page.draw(), (n) => find(n, "home-top-line") && n.handlers?.on_mouse_down).at(-1);
  over?.handlers.on_mouse_down({}, { stop_propagation: () => (isHeld = true) });
  assert.ok(isHeld, "a press on it isn't one on the card that's under it");
  page.click("home-top-line");
  assert.deepEqual(scroll.scrolledTo, [0]);
});

test("with nothing that needs you there's no line, and it's there once something does", async () => {
  const page = await home(0);
  assert.equal(at(page, 900), null);
  const { host } = await import("../../test/fake-host.mjs");
  host.state.shared[NEEDS] = asks(1);
  assert.match(text(at(page, 900)), /^1 .*needs you/);
});

test("where there's little room it says only what needs you, and nothing is cut off", async () => {
  const stops = [{ name: "A very long name for a session that goes on and on", number: null }],
    page = await home(2, { stops, width: 300 });
  assert.match(text(at(page, 900)), /^2 [^.…]*need you$/);
});

test("scrolling draws only the line again, and only as it comes or goes", async () => {
  const page = await home(3),
    scroll = page.it.scrolls.get("home"),
    told = [],
    cx = { notify: (view) => told.push(view) },
    to = (y) => {
      scroll.y = y;
      page.it.followTop(cx);
    };
  page.draw();
  for (const y of [4, 20]) to(y);
  assert.deepEqual(told, []);
  for (const y of [500, 900, 1400]) to(y);
  assert.equal(told.length, 1);
  assert.ok(told[0], "a view of its own, not the page");
  to(0);
  assert.equal(told.length, 2);
});
