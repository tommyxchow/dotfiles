import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, host, loadMod, text } from "../../test/fake-host.mjs";

async function show(props) {
  host.reset({ props: { overlay: "o1", ...props } });
  const { default: Notice } = await loadMod("tc-notice/main.js"), notice = new Notice(), copied = []; notice.init();
  const cx = { notify() {}, stop_propagation() {}, spawn() {}, write_to_clipboard: (words) => copied.push(words), timer: { after() {}, every() {} } };
  const draw = () => notice.render(cx);
  return { draw, copied, press: (id) => find(draw(), id).handlers.on_click({}, cx) };
}
const icons = (node) => findAll(node, (el) => /svg$/.test(el.arg)).map((el) => el.arg.split("/").at(-1)).filter((name) => name !== "x.svg");
const ACTION = { name: "tab.select", args: { id: "t1" } };

test("a press runs its action and puts it away, and its × only puts it away", async () => {
  const at = await show({ title: "nav needs you", body: "Push it?", action: ACTION });
  at.press("notice");
  assert.deepEqual([host.ran, host.state.closed], [[["tab.select", { id: "t1" }]], "o1"]);
  const other = await show({ title: "nav needs you", action: ACTION }); other.press("notice-close");
  assert.deepEqual([host.ran, host.state.closed], [[], "o1"]);
});

test("one about an agent says what it said, with its mark, and keeps both when it moves on", async () => {
  const go = { name: "agent.focus", args: { terminal: "t6" } }, says = (msg) => { host.state.terminals = [{ address: "t6", report: msg && { msg } }]; };
  const at = await show({ title: "nav needs you", body: "shop / 5", level: "error", action: go });
  says("Push it to main?");
  assert.match(text(at.draw()), /nav needs you.*Push it to main\?/);
  assert.doesNotMatch(text(at.draw()), /shop/);
  assert.deepEqual(icons(at.draw()), []); // A dot, where an error has a triangle.
  says("Pushing it");
  assert.match(text(at.draw()), /Push it to main\?/);
  const quiet = await show({ title: "nav finished", body: "shop / 5", level: "info", action: go }); says(null);
  assert.match(text(quiet.draw()), /shop \/ 5/);
  assert.deepEqual(icons(quiet.draw()), ["check.svg"]);
  assert.deepEqual(icons((await show({ title: "Couldn't copy it", level: "error" })).draw()), ["triangle-alert.svg"]);
});

test("words that don't fit are whole in its tooltip, and ones that do have none", async () => {
  const body = "Its path is copied instead, so you can paste that into a message, which goes on for a while.\nAnd a second line.";
  const tip = (at) => find(at.draw(), "notice").tip, long = await show({ title: "Couldn't copy it", body, level: "error" });
  assert.match(text(long.draw()), /…/);
  assert.equal(tip(long), `Couldn't copy it\n${body}`);
  assert.equal(tip(await show({ title: "Copied", body: "It's on the clipboard." })), undefined);
});

test("one with no words for a part of it still draws", async () => {
  assert.match(text((await show({ title: "Saved", body: null })).draw()), /Saved/);
  assert.match(text((await show({ title: null, body: "It worked" })).draw()), /It worked/);
});

test("a computer that needs a login has a button that copies the command", async () => {
  const at = await show({ title: "studio", body: "studio needs login; run hc machine login studio", level: "warning" });
  assert.match(text(at.draw()), /studio needs a login.*hc machine login studio.*Copy/);
  at.press("notice-copy");
  assert.deepEqual([at.copied, text(at.draw()).includes("Copied"), host.state.closed], [["hc machine login studio"], true, undefined]);
});
