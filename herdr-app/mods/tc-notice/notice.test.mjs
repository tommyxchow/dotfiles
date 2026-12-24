import { test } from "node:test";
import assert from "node:assert/strict";
import { find, host, loadMod, text } from "../../test/fake-host.mjs";

async function show(props) {
  host.reset({ props: { overlay: "o1", ...props } });
  const { default: Notice } = await loadMod("tc-notice/main.js"),
    notice = new Notice(),
    copied = [],
    soon = [];
  notice.init();
  const cx = {
    notify() {},
    stop_propagation() {},
    spawn() {},
    write_to_clipboard: (words) => copied.push(words),
    timer: { after: (_ms, then) => soon.push(then), every() {} },
  };
  const draw = () => notice.render(cx);
  return {
    draw,
    copied,
    press: (id) => find(draw(), id).handlers.on_click({}, cx),
    over: (on) => notice.motion.over[on ? "add" : "delete"]("notice"),
    later: () => soon.splice(0).forEach((then) => then(cx)),
  };
}
const ACTION = { name: "tab.select", args: { id: "t1" } };

test("a press runs its action and puts it away, and its × only puts it away", async () => {
  const at = await show({ title: "nav needs you", body: "Push it?", action: ACTION });
  at.press("notice");
  assert.deepEqual([host.ran, host.state.closed], [[["tab.select", { id: "t1" }]], "o1"]);
  const other = await show({ title: "nav needs you", action: ACTION });
  other.press("notice-close");
  assert.deepEqual([host.ran, host.state.closed], [[], "o1"]);
});

test("one with no words for a part of it still draws", async () => {
  assert.match(text((await show({ title: "Saved", body: null })).draw()), /Saved/);
  assert.match(text((await show({ title: null, body: "It worked" })).draw()), /It worked/);
});

test("a permission an agent waits on starts with a capital, as in the sidebar", async () => {
  const at = await show({ title: "nav", level: "error", action: { name: "agent.focus", args: { terminal: "k1" } } });
  host.state.terminals = [{ address: "k1", report: { msg: "approve Bash: git push" } }];
  host.state.panes = [];
  assert.match(text(at.draw()), /Approve Bash: git push/);
  const limited = await show({
    title: "nav",
    level: "error",
    action: { name: "agent.focus", args: { terminal: "k1" } },
  });
  const msg = "You've hit your 5-hour limit · resets 7pm (America/Los_Angeles)";
  host.state.terminals = [{ address: "k1", status: "error", report: { state: "error", msg } }];
  host.state.panes = [];
  assert.match(text(limited.draw()), /Resets 7pm/);
});

test("one that needs you goes once its session has moved on, and stays under the pointer", async () => {
  const about = (level) => ({ title: "nav", level, action: { name: "agent.focus", args: { terminal: "k1" } } }),
    is = (status) => {
      host.state.terminals = status ? [{ address: "k1", status, report: { msg: "Which color?" } }] : [];
      host.state.panes = [];
    };
  const goes = async (level, first, then, hovered) => {
    const at = await show(about(level));
    is(first);
    at.draw();
    if (hovered) at.over(true);
    is(then);
    at.draw();
    at.later();
    return host.state.closed ?? null;
  };
  assert.equal(await goes("error", "blocked", "blocked"), null);
  assert.equal(await goes("error", "blocked", "working"), "o1", "you answered");
  assert.equal(await goes("error", "blocked", null), "o1", "it ended");
  assert.equal(await goes("error", null, "blocked"), null, "one Herdr hasn't told of yet");
  assert.equal(await goes("error", "working", "blocked"), null, "nor one it tells of a moment later");
  assert.equal(await goes("error", "blocked", "working", true), null, "you're reading or about to press it");
  assert.equal(await goes("info", "done", "working"), null, "that it finished is still so");
});

test("a computer that needs a login has a button that copies the command", async () => {
  const at = await show({ title: "studio", body: "studio needs login; run hc machine login studio", level: "warning" });
  assert.match(text(at.draw()), /studio needs a login.*hc machine login studio.*Copy/);
  at.press("notice-copy");
  assert.deepEqual(
    [at.copied, text(at.draw()).includes("Copied"), host.state.closed],
    [["hc machine login studio"], true, undefined],
  );
});
