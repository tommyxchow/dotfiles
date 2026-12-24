import { test } from "node:test";
import assert from "node:assert/strict";
import { find, host, loadMod, style, text } from "../../test/fake-host.mjs";

const { LOOKS_MS, StripNotice } = await loadMod("tc-tabs/strip-notice.js"),
  { addNotice, dropNotice, notices } = await loadMod("../shared/notices.js"),
  // The very one the strip checks for, or it would draw no light to hear the pointer with.
  { Motion } = await import("../../shared/motion.js"),
  { theme } = await import("../../test/fake-host.mjs");

function start(...said) {
  for (const { id } of notices()) dropNotice(id);
  host.reset();
  const motion = new Motion(),
    strip = new StripNotice(motion),
    copied = [],
    cx = { notify() {}, spawn() {}, stop_propagation() {}, write_to_clipboard: (words) => copied.push(words) };
  for (const one of said) addNotice(one);
  const t = motion.on(theme(), cx),
    draw = (room = 600) => strip.draw(t, room);
  return {
    strip,
    copied,
    over: (on) => find(draw(), "notice-lit").handlers.on_hover(on, cx),
    draw,
    says: () => (notices().length ? text(draw()) : null),
    press: (id) => find(draw(), id).handlers.on_click({}, cx),
    pass: (ms) => {
      for (let at = 0; at < ms; at += LOOKS_MS) {
        draw();
        strip.look(cx);
      }
    },
  };
}
const info = { title: "Saved", body: "", level: "info" },
  failed = { title: "Couldn't send", body: "It's back in its doc.", level: "error" };
// How long one takes to leave is by the clock.
const gone = (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  return (at) => {
    at.pass(LOOKS_MS);
    t.mock.timers.tick(1000);
    at.pass(2 * LOOKS_MS);
  };
};

test("news goes by itself, but not under the pointer or behind another app, and a failure stays until it's closed", (t) => {
  const leave = gone(t),
    news = start(info);
  news.pass(4000);
  news.over(true);
  news.pass(60_000);
  news.over(false);
  host.state.window.active = false;
  news.pass(60_000);
  assert.match(news.says(), /Saved/);
  host.state.window.active = true;
  news.pass(2000);
  leave(news);
  assert.equal(news.says(), null);
  const failure = start(failed);
  failure.pass(600_000);
  assert.match(failure.says(), /Couldn't send/);
  failure.press("notice-close");
  leave(failure);
  assert.equal(failure.says(), null);
});

test("a failure is back once newer news has gone, and older news isn't", (t) => {
  const leave = gone(t),
    at = start(failed, info, { ...info, title: "Sent" });
  at.pass(LOOKS_MS);
  assert.match(at.says(), /Sent.*\+1/);
  at.pass(6000);
  leave(at);
  assert.match(at.says(), /Couldn't send/);
  assert.equal(notices().length, 1);
});

test("said again it's still one notice", () => {
  start(failed, failed);
  assert.equal(notices().length, 1);
});

test("a press runs what it's about, and a sign-in's button copies its command", () => {
  const at = start({ ...info, action: { name: "tab.select", args: { id: "t1" } } });
  at.press("notice-" + notices()[0].id);
  assert.deepEqual(host.ran, [["tab.select", { id: "t1" }]]);
  const login = start({ title: "studio", body: "studio needs login; run hc machine login studio", level: "warning" });
  login.press("notice-copy");
  assert.deepEqual(login.copied, ["hc machine login studio"]);
});

test("in a full row it's only its mark, and a press on that shows its words, with their ×", (t) => {
  const leave = gone(t),
    at = start(failed);
  assert.equal(text(at.draw(60)).trim(), "");
  find(at.draw(60), "notice-" + notices()[0].id).handlers.on_click({}, { notify() {} });
  assert.ok(at.strip.isOver(60));
  assert.match(text(at.draw(300)), /Couldn't send/);
  assert.ok(find(at.draw(300), "notice-close"));
  assert.equal(notices().length, 1);
  // As wide as its room, or its start runs off the row.
  const id = "notice-" + notices()[0].id;
  const widest = style(find(at.draw(300), id), "max_w");
  assert.equal(widest, 300);
  // With no room even over the tabs, one more press puts it away.
  find(at.draw(60), id).handlers.on_click({}, { notify() {}, stop_propagation() {} });
  leave(at);
  assert.equal(notices().length, 0);
});

test("a press on it stays its own: the × runs nothing, and no tab under it hears it", () => {
  const at = start({ ...info, action: { name: "tab.select", args: { id: "t1" } } }),
    id = "notice-" + notices()[0].id;
  let stopped = 0;
  const cx = { notify() {}, stop_propagation: () => stopped++ };
  for (const button of ["left", "middle", "right"]) find(at.draw(400), id).handlers[`on_mouse_down ${button}`]({}, cx);
  assert.equal(stopped, 3);
  find(at.draw(400), "notice-close").handlers.on_click({}, cx);
  assert.equal(stopped, 4);
  assert.deepEqual(host.ran, []);
});
