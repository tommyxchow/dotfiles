import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find, theme } from "../test/fake-host.mjs";

const { checkoutsIn, placesOf } = await loadMod("../shared/pull-address.js");
const { CHECKOUTS, isInFront, isPullShown, openPull, staysHere } = await loadMod("../shared/open-pull.js"),
  { isOut, openOut } = await loadMod("../shared/outward.js"),
  { tellKept } = await loadMod("../shared/tell.js"),
  { closeChange, shownChange } = await loadMod("../shared/open-changes.js"),
  { Clicks } = await loadMod("../shared/work-rows.js"),
  { handleLink } = await loadMod("tc-docs/link.js");

const PULL = "https://github.com/ada/shop/pull/12",
  FAR = "https://github.com/ada/other/pull/3";
function at(checkouts = { "github.com/ada/shop": { folder: "/code/shop", on: null } }) {
  host.reset({
    layout: { children: [{ id: "panel", hidden: false, children: [{ id: "panel-body", active: "changes" }] }] },
    spaces: [{ id: "s1", active: true, tabs: [] }],
    focused: { tab: "tb1", terminal: "t1" },
    panes: [
      { pane: "p1", tab: "tb1", terminal: "t1" },
      { pane: "p2", tab: "tb2", terminal: "t2" },
    ],
  });
  tellKept(CHECKOUTS, checkouts);
  const opened = [];
  return { opened, cx: { open_url: (url) => opened.push(url), notify() {}, timer: { after() {} } } };
}

test("a pull request in text leaves for GitHub even with a checkout, and its Changes link opens here", () => {
  const { opened, cx } = at();
  openOut(PULL, cx);
  assert.deepEqual(opened, [PULL]);
  assert.ok(isOut(PULL));
  openOut(`${PULL}#herdr=changes`, cx);
  assert.deepEqual([shownChange().pull, shownChange().compare, shownChange().folder], [PULL, "pull", "/code/shop"]);
  assert.ok(isPullShown(`${PULL}/files`));
  openOut(`${PULL}#herdr=changes`, cx);
  assert.equal(shownChange(), null, "the same press again closes it");
  for (const link of [FAR, `${PULL}/#pullrequestreview-5`, "https://github.com/ada/shop/issues/12"]) {
    assert.ok(isOut(link), link);
    openOut(link, cx);
  }
  assert.equal(opened.length, 4);
  assert.equal(shownChange(), null);
});

test("a pasted pull address has both destinations and copies as written, without changing checks or code", async () => {
  const { pullLinks } = await loadMod("../shared/open-pull.js");
  at();
  const source = `See ${PULL}. Leave ${PULL}/checks and \`${PULL}\` alone.`,
    links = pullLinks(source);
  assert.equal(
    links.text,
    `See [${PULL} ↗](${PULL}) [Changes](${PULL}#herdr=changes). Leave ${PULL}/checks and \`${PULL}\` alone.`,
  );
  assert.equal(
    links.selection({
      text: `${PULL} ↗ Changes`,
      range: { start: links.text.indexOf(PULL), end: links.text.indexOf(". Leave") },
    }).text,
    PULL,
  );
});

test("Docs keeps PR destinations in emphasis, quotes, autolinks and titled Markdown links", async () => {
  const { pullLinks } = await loadMod("../shared/open-pull.js");
  at();
  const changes = ` [Changes](${PULL}#herdr=changes)`,
    both = `[${PULL} ↗](${PULL})${changes}`;
  for (const [left, right] of [
    ["(", ")"],
    ["**", "**"],
    ["_", "_"],
    ['"', '"'],
    ["'", "'"],
  ])
    assert.equal(pullLinks(`${left}${PULL}${right}.`)?.text, `${left}${both}${right}.`);
  const angle = pullLinks(`See <${PULL}> now`);
  assert.equal(angle?.text, `See ${both} now`);
  assert.equal(angle.to(6 + PULL.length), angle.text.indexOf(" now"));
  for (const dest of [PULL, `<${PULL}>`, `${PULL} 'title'`]) {
    const link = pullLinks(`[Fix [WIP] nav](${dest})`);
    assert.equal(link?.text, `[Fix [WIP] nav ↗](${dest})${changes}`);
    assert.equal(
      link.selection({ text: "Fix [WIP] nav ↗ Changes", range: { start: 0, end: link.text.length } }).text,
      "Fix [WIP] nav",
    );
  }
  for (const raw of [`[see ${PULL} here](https://example.com)`, `[a]: ${PULL}`, `![img](${PULL})`])
    assert.equal(pullLinks(raw), null);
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

test("the second link says where it opens, and without a checkout shows the files on GitHub", async () => {
  const { linkSays } = await loadMod("../shared/link-says.js"),
    { opened, cx } = at();
  assert.equal(linkSays(`${PULL}#herdr=changes`).under, "Open in Changes");
  openOut(`${FAR}#herdr=changes`, cx);
  assert.deepEqual(opened, [`${FAR}/files`]);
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
