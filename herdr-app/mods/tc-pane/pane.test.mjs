import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find } from "../../test/fake-host.mjs";

test("the × over a terminal asks first while its session works, and closes it at once when it's at rest", async () => {
  for (const [status, want] of [["working", "openOverlay"], ["done", "pane.close"]]) {
    host.reset({ props: { pane: "p" }, panes: [{ pane: "p", tab: "t", terminal: "k", cwd: "/code", status }, { pane: "q", tab: "t", terminal: "j" }] });
    const { default: Pane } = await loadMod("tc-pane/main.js"), pane = new Pane();
    pane.init(); pane.hovered = true;
    find(pane.render(), "ph-x-p").handlers.on_click({}, { stop_propagation() {} });
    assert.deepEqual(host.ran.map(([what]) => what), [want]);
  }
});
