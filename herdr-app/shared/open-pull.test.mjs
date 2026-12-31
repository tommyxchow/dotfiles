import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find, theme } from "../test/fake-host.mjs";

const { checkoutsIn, placesOf } = await loadMod("../shared/pull-address.js");
const { CHECKOUTS, isInFront, isPullShown, openPull, pressPull, staysHere } = await loadMod("../shared/open-pull.js"),
  { openOut } = await loadMod("../shared/outward.js"),
  { tellKept } = await loadMod("../shared/tell.js"),
  { closeChange, shownChange } = await loadMod("../shared/open-changes.js"),
  { Clicks } = await loadMod("../shared/work-rows.js"),
  { handleLink } = await loadMod("tc-docs/link.js");

const PULL = "https://github.com/ada/shop/pull/12",
  FAR = "https://github.com/ada/other/pull/3";
function at(checkouts = { "github.com/ada/shop": { folder: "/code/shop", on: null } }) {
  host.reset({
    layout: { children: [{ id: "panel", hidden: false, children: [{ id: "panel-body", active: "changes" }] }] },
    spaces: [{ id: "s1", active: true, tabs: [{ id: "tb1", active: true }] }],
    focused: { tab: "tb1", pane: "p1", terminal: "t1" },
    panes: [
      { pane: "p1", tab: "tb1", terminal: "t1" },
      { pane: "p2", tab: "tb2", terminal: "t2" },
    ],
  });
  tellKept(CHECKOUTS, checkouts);
  const opened = [];
  return { opened, cx: { open_url: (url) => opened.push(url), notify() {}, timer: { after() {} } } };
}

const menus = () => host.ran.filter(([name]) => name === "openOverlay").map(([, spec]) => spec);

test("a press on a pull request's link asks where, clear of the line it's on, also at the window's edges", () => {
  const { opened, cx } = at(),
    shade = (menu) => menu.props.shade;
  globalThis.window = { viewport_size: () => ({ width: 1000, height: 700 }), mouse_position: () => spot };
  let spot = null;
  try {
    for (const [x, y] of [
      [400, 300],
      [990, 300],
      [400, 690],
      [990, 690],
      [2, 2],
    ]) {
      spot = { x, y };
      host.ran.length = 0;
      assert.ok(pressPull(`${PULL}/files`));
      const [menu] = menus(),
        { left, top, right, bottom } = shade(menu),
        box = { x: menu.at.x + left, y: menu.at.y + top, w: menu.width - left - right, h: menu.height - top - bottom };
      assert.deepEqual(
        [menu.mod, menu.props.tab, menu.props.target],
        ["tc-menu", "pull-link", { url: `${PULL}/files` }],
      );
      assert.ok(box.x >= 0 && box.x + box.w <= 1000 && box.y >= 0 && box.y + box.h <= 700, `${x},${y} is inside`);
      assert.ok(box.y > y || box.y + box.h < y, `${x},${y} is clear of the link`);
    }
  } finally {
    delete globalThis.window;
  }
  assert.deepEqual([opened, shownChange()], [[], null]);
});

test("a link that can only go to GitHub is left to go there, and a chat's second link opens Changes", () => {
  const { opened, cx } = at();
  for (const link of [FAR, `${PULL}/#pullrequestreview-5`, "https://github.com/ada/shop/issues/12", "plan.md"])
    assert.equal(pressPull(link), false, link);
  assert.deepEqual(menus(), []);
  openOut(PULL, cx);
  assert.deepEqual(opened, [PULL]);
  openOut(`${PULL}#herdr=changes`, cx);
  assert.deepEqual([shownChange().pull, shownChange().compare, shownChange().folder], [PULL, "pull", "/code/shop"]);
  assert.ok(isPullShown(`${PULL}/files`));
  openOut(`${PULL}#herdr=changes`, cx);
  assert.equal(shownChange(), null, "the same press again closes it");
  openOut(`${FAR}#herdr=changes`, cx);
  assert.deepEqual(opened, [PULL, `${FAR}/files`]);
});

test("a server that no repo here is on is never taken for one behind an SSH alias", () => {
  at({ "work/ada/shop": { folder: "/code/shop", on: null } });
  assert.ok(staysHere(PULL));
  assert.ok(!staysHere("https://evil.example/ada/shop/pull/12"));
  at({ "work/ada/shop": { folder: "/a", on: null }, "ghe.example.com/x/y": { folder: "/b", on: null } });
  assert.ok(staysHere("https://ghe.example.com/ada/shop/pull/12"));
});

test("a row of one stays pressed while it's open, says no word, and its comments go to its session", () => {
  const { opened, cx } = at(),
    clicks = new Clicks();
  clicks.press({ id: "row", url: PULL, number: 12, address: "t2", name: "Shop" }, cx, () => assert.fail("no session"));
  assert.equal(shownChange().target, "t2");
  assert.equal(clicks.says("row"), null);
  closeChange();
  clicks.press({ id: "far", url: FAR, number: 3, name: "Other" }, cx, () => assert.fail("no session"));
  assert.deepEqual([opened, clicks.says("far")], [[FAR], "Opening…"]);
});

test("the PR in an agent card opens Changes and its own arrow opens GitHub without pressing the row", async () => {
  const { agentCard } = await loadMod("../shared/agent-card.js"),
    { opened, cx } = at(),
    card = agentCard(theme(), {
      id: "t2",
      name: "Shop",
      work: [{ id: "pr", url: PULL, says: "Review #12", icon: "pr.svg", color: "#666666" }],
    }).whole(),
    row = find(card, "fact-t2-pr");
  let stopped = false;
  find(row, "github-fact-t2-pr").handlers.on_click(
    {},
    {
      ...cx,
      stop_propagation() {
        stopped = true;
      },
    },
  );
  assert.ok(stopped);
  assert.deepEqual(opened, [PULL]);
  assert.equal(shownChange(), null);
  row.handlers.on_click({}, cx);
  assert.equal(shownChange().pull, PULL);
  assert.equal(shownChange().target, "t2");
});

test("which session is in front goes by the tab you're in", () => {
  at();
  assert.deepEqual([isInFront("t1"), isInFront("t2"), isInFront("t9")], [true, false, false]);
});

test("one pressed in a terminal goes the same way, and every other page is left to Herdr", async () => {
  at();
  assert.equal(await handleLink({ link: { kind: "url", raw: PULL, url: `${PULL}/files` } }), "handled");
  assert.equal(host.ran[0][0], `tc-docs.link=${PULL}/files`);
  assert.equal(await handleLink({ link: { kind: "url", raw: PULL, url: `${PULL}/changes` } }), "handled");
  assert.equal(await handleLink({ link: { kind: "url", raw: `${PULL}#herdr=changes` } }), "handled");
  assert.equal(host.ran.at(-1)[0], `tc-docs.link=${PULL}#herdr=changes`);
  assert.equal(await handleLink({ link: { kind: "url", raw: "x", url: `${PULL}/checks` } }), "pass");
});

test("a repo's folder is the checkout its worktrees are from, one here before one on another computer", () => {
  const said = `upstream\t${"git@github.com:ada/shop.git"} (fetch)\nupstream\tx (push)\norigin\thttps://github.com/Me/Shop (fetch)\n`;
  assert.deepEqual(placesOf(said), ["github.com/me/shop", "github.com/ada/shop"]);
  assert.deepEqual(placesOf("origin\t/srv/shop.git (fetch)\n"), []);
  // A partial clone's has what it leaves out after it.
  assert.deepEqual(placesOf("origin\thttps://github.com/ada/shop (fetch) [blob:none]\n"), ["github.com/ada/shop"]);
  const places = ["github.com/ada/shop"];
  assert.deepEqual(
    checkoutsIn([
      { repo: '["box","/srv/shop/.git"]', places },
      { repo: '[null,"/code/fork/.git"]', places: ["github.com/me/shop", ...places] },
      { repo: '[null,"/code/shop/.git"]', places },
      { repo: '[null,"/code/none/.git"]' },
      { repo: '[null,"/code/app/.bare"]', top: "/code/app/main", places: ["github.com/ada/app"] },
    ]),
    {
      "github.com/ada/app": { folder: "/code/app/main", on: null },
      "github.com/ada/shop": { folder: "/code/shop", on: null },
      "github.com/me/shop": { folder: "/code/fork", on: null },
    },
  );
});
