import { test } from "node:test";
import assert from "node:assert/strict";
import { find, host, loadMod, style } from "../test/fake-host.mjs";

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
  const button = () => find(agentCard(dress(motion.on(theme(), cx)), FACTS), "card-said-t1-copy"),
    label = () => style(button(), "accessibility_label");
  assert.equal(label(), "Copy");
  button().handlers.on_click({}, cx);
  assert.deepEqual(
    [said, label()],
    [["Fixed `a_b` in *one* place\n\nFrom nav_fix (t1), the last thing it said"], "Copied"],
  );
  waits.splice(0).forEach((then) => then(cx));
  assert.equal(label(), "Copy");
});
test("the arrow beside it is there while the session runs, and puts the same words in its box with a line of its own for yours", async () => {
  const motion = new Motion(),
    clip = [];
  const cx = {
    notify() {},
    stop_propagation() {},
    sleep: async () => {},
    spawn: (fn) => {
      cx.going = fn(cx);
    },
    write_to_clipboard: (it) => clip.push(it),
    read_from_clipboard: () => "mine",
    timer: { after() {} },
  };
  const button = () => find(agentCard(dress(motion.on(theme(), cx)), FACTS), "card-said-t1-reply");
  host.reset({ terminals: [] });
  assert.equal(button(), null);
  host.reset({
    terminals: [{ address: "t1", name: "nav_fix", state: "live", agent: "claude-code", status: "idle" }],
    focused: { terminal: "t1" },
  });
  assert.equal(style(button(), "accessibility_label"), "Reply to nav_fix");
  button().handlers.on_click({}, cx);
  await cx.going;
  assert.equal(clip[0], "Fixed `a_b` in *one* place\n\nFrom nav_fix (t1), the last thing it said\n\n");
  assert.ok(host.ran.some(([name]) => name === "terminal.paste"));
});
