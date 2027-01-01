import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, host, loadMod, style, text } from "../../test/fake-host.mjs";

const { LOOKS_MS, StripNotice } = await loadMod("tc-tabs/strip-notice.js"),
  { addNotice, cardIsUp, closeCard, dropNotice, notices } = await loadMod("../shared/notices.js"),
  // The very one the strip checks for, or it would draw no light to hear the pointer with.
  { Motion } = await import("../../shared/motion.js"),
  { theme } = await import("../../test/fake-host.mjs");

function start(...said) {
  closeCard();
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

test("a failure is whole while it's read, then narrows to its title once, and not under the pointer or behind another app", (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  const at = start({ ...failed, action: { name: "tab.select", args: { id: "t1" } } }),
    [{ id }] = notices(),
    wide = () => style(find(at.draw(), `notice-${id}`), "w"),
    whole = wide();
  host.state.window.active = false;
  at.pass(60_000);
  host.state.window.active = true;
  at.pass(6000);
  at.over(true);
  at.pass(60_000);
  assert.deepEqual([wide(), at.says()], [whole, "Couldn't sendIt's back in its doc."]);
  at.over(false);
  at.pass(2000);
  t.mock.timers.tick(1000);
  at.pass(LOOKS_MS);
  assert.ok(wide() < whole && wide() <= 232);
  assert.equal(at.strip.takes, whole, "its × stays put, since it keeps the room it had");
  assert.equal(at.says(), "Couldn't send");
  const words = findAll(at.draw(), (n) => text(n) === "Couldn't send").at(-1);
  assert.ok(
    words.calls.some(([name]) => name === "flex_1"),
    "it takes the room that's left, or the × would move over to it",
  );
  assert.match(find(at.draw(), `notice-${id}`).tip, /back in its doc/);
  const again = new StripNotice(new Motion());
  assert.equal(text(again.draw(theme(), 600)), "Couldn't send", "an install doesn't open it again");
  at.press(`notice-${id}`);
  assert.deepEqual(host.ran, [["tab.select", { id: "t1" }]]);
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

test("a quiet save reminder stays through activity and leaves once the panel catches up", (t) => {
  const leave = gone(t);
  const title = "Open Docs so Herdr can finish saving what you typed.";
  const engine = globalThis.tcEngine;
  t.after(() => delete engine.reminder);
  engine.reminder = title;
  const at = start({ ...info, title });
  at.pass(30_000);
  assert.equal(find(at.draw(), `notice-flare-${notices()[0].id}`), null);
  leave(at);
  assert.equal(at.says(), title);
  delete engine.reminder;
  at.pass(6000);
  leave(at);
  assert.equal(at.says(), null);
});

test("a press runs what it's about, and a sign-in's button copies its command", () => {
  const at = start({ ...info, action: { name: "tab.select", args: { id: "t1" } } });
  at.press("notice-" + notices()[0].id);
  assert.deepEqual(host.ran, [["tab.select", { id: "t1" }]]);
  const login = start({ title: "studio", body: "studio needs login; run hc machine login studio", level: "warning" });
  login.press("notice-copy");
  assert.deepEqual(login.copied, ["hc machine login studio"]);
});

test("started over by an install, the row has what was in it, with no second light or card", () => {
  const first = start(failed);
  for (let i = 0; i < 5; i++) {
    first.draw(60);
    first.strip.look({ notify() {} });
  }
  closeCard();
  const one = notices()[0].id,
    again = new StripNotice(new Motion()),
    t = again.motion.on(theme(), { notify() {}, spawn() {} });
  for (let i = 0; i < 5; i++) {
    const drawn = again.draw(t, 60);
    assert.equal(style(find(drawn, `notice-flare-${one}`), "opacity"), 0);
    again.look({ notify() {} });
  }
  assert.ok(!cardIsUp(one));
});

test("in a tight row a sign-in's button is in its card, so the × stays in the notice", () => {
  const login = { title: "", body: "scout needs login; run hc machine login scout", level: "warning" },
    at = start(login);
  assert.ok(find(at.draw(400), "notice-copy"));
  assert.ok(!find(at.draw(165), "notice-copy"));
  assert.ok(find(at.draw(165), "notice-close"));
});

test("a failure the row has no room for opens in a card under it, once, and a press on it there opens it again", () => {
  const at = start(failed);
  at.pass(5 * LOOKS_MS);
  assert.ok(!cardIsUp(notices()[0].id), "its words fit");
  const tight = start(failed);
  for (let i = 0; i < 5; i++) {
    tight.draw(60);
    tight.strip.look({ notify() {} });
  }
  const one = notices()[0].id,
    press = () => find(tight.draw(60), `notice-${one}`).handlers.on_click({}, { notify() {}, stop_propagation() {} });
  assert.ok(cardIsUp(one));
  assert.equal(text(tight.draw(60)).trim(), "", "the row has its mark");
  press();
  assert.ok(!cardIsUp(one));
  for (let i = 0; i < 5; i++) tight.strip.look({ notify() {} });
  assert.ok(!cardIsUp(one), "it doesn't come back by itself");
  press();
  assert.ok(cardIsUp(one));
  const drawn = find(tight.draw(60), `notice-${one}`).handlers;
  closeCard();
  drawn.on_click({}, { notify() {}, stop_propagation() {} });
  assert.ok(cardIsUp(one), "a press opens it again too when it went by itself, which draws no row");
  assert.equal(notices().length, 1, "and it isn't put away by any of that");
  tight.strip.close(notices()[0], { notify() {} });
  assert.ok(!cardIsUp(one), "its card goes with it");
});

test("passing news opens no card, and a failure's light waits until the window is in front", () => {
  const at = start(info);
  for (let i = 0; i < 5; i++) {
    at.draw(60);
    at.strip.look({ notify() {} });
  }
  assert.ok(!cardIsUp(notices()[0].id));
  assert.ok(!find(at.draw(), `notice-flare-${notices()[0].id}`));
  const failure = start(failed),
    light = () => style(find(failure.draw(), `notice-flare-${notices()[0].id}`), "opacity");
  host.state.window.active = false;
  failure.pass(5000);
  assert.equal(light(), 1);
  host.state.window.active = true;
  failure.pass(2 * LOOKS_MS);
  assert.equal(light(), 0);
  // One that was under a newer one comes back lit no more, and opens no card again.
  const [{ id }] = notices();
  addNotice({ ...failed, title: "Couldn't save" });
  for (let i = 0; i < 5; i++) {
    failure.draw(60);
    failure.strip.look({ notify() {} });
  }
  closeCard();
  dropNotice(notices()[1].id);
  for (let i = 0; i < 5; i++) {
    failure.draw(60);
    failure.strip.look({ notify() {} });
  }
  assert.ok(!cardIsUp(id));
  assert.equal(light(), 0);
});

test("a press on it stays its own: the × runs nothing, and the bare row under it doesn't move the window", () => {
  const at = start({ ...info, action: { name: "tab.select", args: { id: "t1" } } }),
    id = "notice-" + notices()[0].id;
  let stopped = 0;
  const cx = { notify() {}, stop_propagation: () => stopped++ };
  find(at.draw(400), id).handlers["on_mouse_down left"]({}, cx);
  assert.equal(stopped, 1);
  find(at.draw(400), "notice-close").handlers.on_click({}, cx);
  assert.equal(stopped, 2);
  assert.deepEqual(host.ran, []);
});

test("what's said when an update comes stands there through it, and stays only the time it had left", () => {
  globalThis.TC_CARRIES_ON = true;
  try {
    const was = start(info);
    was.pass(4000);
    const next = new StripNotice(new Motion());
    assert.equal(next.up, notices()[0].id, "and doesn't come in again");
    next.motion.on(theme(), { notify() {}, spawn() {} });
    for (let at = 0; at < 2000; at += LOOKS_MS) next.look({ notify() {} });
    assert.ok(next.closing.has(notices()[0].id));
  } finally {
    delete globalThis.TC_CARRIES_ON;
    delete globalThis.tcCarriesOn;
  }
});
