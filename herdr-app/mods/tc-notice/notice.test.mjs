import { test } from "node:test";
import assert from "node:assert/strict";
import { find, host, loadMod, text } from "../../test/fake-host.mjs";

const { addNotice, cardIsUp, notices, dropNotice, openCard } = await loadMod("../shared/notices.js"),
  { default: Notice } = await loadMod("tc-notice/main.js"),
  { sayAway } = await loadMod("../shared/tell-outside.js");

// What one toast of Herdr's comes to: what the row of tabs has to say, and what the system was asked to.
function open(props, state = {}) {
  for (const { id } of notices()) dropNotice(id);
  const ran = [];
  host.reset({
    props: { overlay: "o1", ...props },
    exec: async (...args) => {
      ran.push(args);
      return { code: 0, stdout: "", stderr: "" };
    },
    ...state,
  });
  new Notice().init();
  assert.equal(host.state.closed, "o1", "nothing is left in the corner");
  return { says: notices().map(({ title }) => title), ran };
}
const agent = (level) => ({ title: "nav needs you", level, action: { name: "agent.focus", args: { terminal: "k1" } } }),
  terminals = [{ address: "k1", report: { msg: 'approve Bash: git push "it\'s"' } }],
  away = (platform) => ({ terminals, window: { platform, active: false } });

test("what an agent does isn't said in the window, and anything else is", () => {
  assert.deepEqual(open(agent("error"), { terminals }), { says: [], ran: [] });
  assert.deepEqual(
    open(agent("info"), away("windows")),
    { says: [], ran: [] },
    "one that finished needs nothing of you",
  );
  assert.deepEqual(open({ title: "Couldn't send", level: "error" }, away("windows")).says, ["Couldn't send"]);
  assert.deepEqual(open({ title: "Saved", body: null }).says, ["Saved"]);
});

test("with another app in front the system says an agent needs you, and no quote in its words ends the script early", () => {
  const [[mac, macArgs]] = open(agent("error"), away("macos")).ran;
  assert.equal(mac, "osascript");
  assert.deepEqual(macArgs.slice(-2), ["nav needs you", 'Approve Bash: git push "it\'s"']);
  const [[windows, args]] = open(agent("error"), away("windows")).ran;
  assert.equal(windows, "powershell");
  assert.doesNotMatch(args.at(-1), /git push|it's/);
  const [[, bare]] = open(agent("error"), { window: { platform: "windows", active: false } }).ran;
  assert.match(bare.at(-1), /Escape\(''\)/, "one that says nothing");
  sayAway(true);
  assert.deepEqual(open(agent("error"), away("windows")).ran, [], "nobody is there while HQ is on autopilot");
  sayAway(false);
  // A name that starts like an option is still only a word.
  const [[, dashed]] = open({ ...agent("error"), title: "-e do shell script" }, away("macos")).ran;
  assert.deepEqual(dashed.slice(2, 4), ["herdr", "-e do shell script"]);
});

test("it says what the agent asks now, which no other panel has heard of yet", (t) => {
  const was = globalThis.tcLists.lender;
  t.after(() => (globalThis.tcLists.lender = was));
  globalThis.tcLists.lender = { list: [{ address: "k1", report: { msg: "Running the tests" } }], at: Infinity };
  const [[, args]] = open(agent("error"), away("macos")).ran;
  assert.equal(args.at(-1), 'Approve Bash: git push "it\'s"');
});

test("a card says its notice whole, goes back into the row by itself, and its × puts the notice away", () => {
  const LOOKS = 8000 / 100 + 5,
    up = (lit) => {
      for (const { id } of notices()) dropNotice(id);
      host.reset();
      addNotice({ title: "Couldn't send to nav", body: "What you sent is back in its box.", level: "error" });
      const [one] = notices();
      openCard(one, { end: 100, top: 50 }, lit);
      host.state.props = { overlay: `overlay-${host.ran.length}`, card: one.id };
      const view = new Notice(),
        looks = [],
        cx = {
          notify() {},
          spawn() {},
          stop_propagation() {},
          timer: { every: (_ms, look) => looks.push(look), after() {} },
        };
      view.init(null, cx);
      const pass = (times) => {
        for (let i = 0; i < times; i++) looks[0](cx);
      };
      return { one, view, cx, pass, draw: () => view.render(cx) };
    };
  const at = up(true);
  at.pass(2);
  assert.ok(find(at.draw(), `notice-flare-${at.one.id}`), "news lights up");
  assert.match(text(at.draw()), /Couldn't send to nav.*What you sent is back in its box\./s);
  host.state.window.active = false;
  at.pass(LOOKS);
  assert.ok(cardIsUp(at.one.id), "nobody has seen it behind another app");
  host.state.window.active = true;
  at.pass(LOOKS);
  assert.ok(!cardIsUp(at.one.id));
  assert.equal(notices().length, 1, "it's still in the row");
  // Herdr closes it with a change of layout, and says so, and our panels can start over under one that's open.
  const shut = up(true);
  shut.view.close();
  assert.ok(!cardIsUp(shut.one.id));
  shut.pass(3);
  assert.match(host.state.closed, /^overlay-/, "one nobody knows of goes");
  const long = up();
  dropNotice(long.one.id);
  addNotice({ title: "Couldn't send", body: "word ".repeat(300), level: "error" });
  openCard(notices()[0], { end: 0, top: 0 });
  host.state.props = { overlay: "o1", card: notices()[0].id };
  const cut = new Notice();
  cut.init(null, long.cx);
  assert.match(text(cut.render(long.cx)), /word…/, "a very long one says it was cut");
  dropNotice(notices()[0].id);
  addNotice({ title: "Couldn't push", body: Array(40).fill("a line").join("\n"), level: "error" });
  host.state.props = { overlay: "o1", card: notices()[0].id };
  const many = new Notice();
  many.init(null, long.cx);
  const lines = text(many.render(long.cx)).split("\n");
  assert.ok(lines.length <= 10 && lines.at(-1).endsWith("…"), "and so does one of many short lines");
  const again = up();
  again.pass(2);
  assert.ok(!find(again.draw(), `notice-flare-${again.one.id}`), "one you open yourself doesn't");
  find(again.draw(), "notice-close").handlers.on_click({}, again.cx);
  assert.ok(!cardIsUp(again.one.id));
  assert.equal(notices().length, 0);
});
