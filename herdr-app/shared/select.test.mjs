import { test } from "node:test";
import assert from "node:assert/strict";
import { find, loadMod, style } from "../test/fake-host.mjs";

const { agentCard } = await loadMod("../shared/agent-card.js"),
  { dress } = await loadMod("../shared/look.js");
const { Motion } = await import("./motion.js"),
  { literal } = await import("./markdown.js"),
  { theme } = await import("herdr");
const FACTS = {
  id: "t1",
  name: "nav_fix",
  task: "Stop the *flicker*",
  state: "blocked",
  doing: "Push it?",
  said: "Fixed `a_b` in *one* place",
};

test("the button over the last thing an agent said copies all of it with whose it is, and shows a check for a moment", () => {
  const motion = new Motion(),
    said = [],
    waits = [],
    cx = {
      notify() {},
      spawn() {},
      stop_propagation() {},
      write_to_clipboard: (it) => said.push(it),
      timer: { after: (_ms, then) => waits.push(then) },
    };
  const button = () => find(agentCard(dress(motion.on(theme(), cx)), FACTS).whole(), "card-said-t1-copy"),
    label = () => style(button(), "accessibility_label"),
    seen = () => style(find(agentCard(dress(motion.on(theme(), cx)), FACTS).whole(), "card-said-t1-over"), "opacity");
  assert.equal(label(), "Copy");
  assert.equal(seen(), 0, "it waits for the pointer");
  button().handlers.on_click({}, cx);
  assert.deepEqual(
    [said, label()],
    [["Fixed `a_b` in *one* place\n\nFrom nav_fix (t1), the last thing it said"], "Copied"],
  );
  assert.equal(seen(), 1, "and stays while it says so");
  waits.splice(0).forEach((then) => then(cx));
  assert.equal(label(), "Copy");
});
