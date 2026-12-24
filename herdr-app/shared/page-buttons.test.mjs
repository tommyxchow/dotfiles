import { test } from "node:test";
import assert from "node:assert/strict";
import { find, host, loadMod, style, theme } from "../test/fake-host.mjs";
import { hush, hushed } from "./quiet.js";

const { pageRow } = await loadMod("../shared/page-buttons.js"),
  { Motion } = await loadMod("../shared/motion.js"),
  { PAGES, sayPage } = await loadMod("../shared/pages.js");

test("the button of the page you go to is filled in the first draw, where it is, and no other is", () => {
  host.reset({
    spaces: [{ id: "s", active: true, tabs: [{ id: "t", name: "Home", active: true }] }],
    panes: [{ pane: "p", tab: "t", mod: "tc-docs" }],
    focused: { tab: "t", pane: "p" },
  });
  const motion = new Motion(),
    cx = { notify() {}, spawn() {}, timer: { after() {}, every() {} } },
    filled = () => {
      const row = pageRow(motion.on(theme(), cx), 430);
      return PAGES.map(({ id }) => id).filter((id) => style(find(row, `page-${id}`), "bg"));
    };
  for (const page of ["home", "docs", "agents"]) {
    sayPage("p", page);
    hush(0);
    assert.deepEqual(filled(), [page]);
    assert.equal(hushed() > 0, page !== "home", "what can wait does while a page comes in where another was");
  }
  host.state.focused = { tab: "other", pane: "q" };
  assert.deepEqual(filled(), []);
});
