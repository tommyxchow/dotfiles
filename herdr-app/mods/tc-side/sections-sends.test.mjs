import { test } from "node:test";
import { paste } from "../../test/paste.mjs";
import { asWritten } from "../../test/doc-page.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";
import { MOVES } from "../../parts/moves.js";
import {
  host,
  loadMod,
  find,
  findAll,
  icons,
  kids,
  seen as visible,
  style,
  text as drawn,
  theme,
  focus_handle,
  nested,
  saidNow,
} from "../../test/fake-host.mjs";
import { keepRows } from "../../test/kept-rows.mjs";
import { decidedLog } from "../../test/decided-log.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { pressEach, spaced } from "../../test/spacing.mjs";
import { until } from "../../test/patience.mjs";
import {
  BOARD,
  DOC_ID,
  EMPTY,
  FONT,
  GONE,
  HOME,
  LOOK,
  MENU,
  MENU_LINE,
  NEXT,
  NINE,
  NOW,
  NO_FILL,
  OUT_GONE,
  OWN_ANSWERS,
  PICKED,
  PICKS,
  ROW,
  RUNS,
  TEN,
  UNDER,
  answerHQ,
  answered,
  answers,
  asked,
  asking,
  atNoon,
  atNoonNow,
  board,
  boardSaid,
  both,
  checked,
  claude,
  click,
  commentOn,
  docQ,
  docWith,
  docsHas,
  enter,
  heardOf,
  held,
  hq,
  inbox,
  latest,
  lines,
  logged,
  menuIn,
  missed,
  moving,
  nameOfAsked,
  needs,
  next,
  nextAt,
  oneCopy,
  only,
  open,
  overRow,
  ownBox,
  panel,
  pickIn,
  plain,
  pointed,
  redraw,
  reopen,
  rested,
  says,
  saysOn,
  seen,
  settle,
  shared,
  short,
  sidebar,
  spin,
  stillDown,
  tap,
  text,
  turn,
  type,
  unfold,
  unsentIn,
  went,
  worded,
  writeDown,
  wrote,
} from "./sections.fixture.mjs";

// As when another question is opened, which leaves a change of this one waiting for its Send.
const leaveOpen = () => (latest.inbox.answering.opened = null);
// As if the sidebar that was sending has said nothing for so long, in shared state or in the memory it had.
function quietFor(kept, ms) {
  kept.sending = Object.fromEntries(Object.keys(kept.sending).map((id) => [id, Date.now() - ms]));
  globalThis.tcBeats?.clear();
}
test("a Send on Home while Docs sends something else of that doc is never dropped without a word", async () => {
  const { tell } = await loadMod("../shared/tell.js"),
    { HOME_ANSWERS } = await loadMod("../shared/home-data.js"),
    doc = asking(),
    page = await slowly("## Needs you\n", [doc]),
    { inbox } = page.sections,
    turns = () => (redraw(inbox, page.cx), inbox.turned?.(), inbox.fromHome(page.cx), settle());
  page.press(`recommend-all`);
  await turns();
  const { id, answer } = inbox.forHome().items[0],
    { name } = answer.options.find(({ letter }) => letter === answer.picked);
  host.state.shared["tc.docs.answers"] = {
    ...host.state.shared["tc.docs.answers"],
    [doc.key]: {
      ...host.state.shared["tc.docs.answers"][doc.key],
      sending: Date.now(),
      sendId: "docs-1",
      goes: { k9: 1 },
    },
  };
  tell(HOME_ANSWERS, [{ id, letter: answer.picked, name, note: "", ways: [], send: true, at: Date.now(), late: true }]);
  await turns();
  await turns();
  assert.deepEqual(page.went, []);
  const [group] = inbox.answers().groups;
  assert.match(
    inbox.answering.failure(group, group.asks[0]) ?? "",
    /another answer was on its way\. Your answer is still here/,
  );
});
test("an answer for another chat isn't put in one message with the one before it, and one from Home is for who was there at its press", async (t) => {
  const { sendBoth } = await loadMod("../shared/deliver.js"),
    { tell } = await loadMod("../shared/tell.js"),
    { HOME_ANSWERS } = await loadMod("../shared/home-data.js");
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const went = [],
    { row, cx, sections } = await open({
      terminals: [hq],
      files: { [BOARD]: THREE, [PICKS]: "# Picks" },
      hc: async (args) => (args[0] === "send" && went.push(args[2]), { code: 0, stdout: "", stderr: "" }),
    }),
    soon = async () => {
      for (let i = 0; i < 40; i++) await settle();
    },
    at = (id) => {
      host.state.chats = () => ({ pid: 10, id });
    };
  let box = "draft";
  host.state.boxes = () => box;
  cx.sleep = () => settle();
  at("one");
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
  await soon();
  at("two");
  for (const id of ["question-row-9", "choice-9-a", "send-9"]) click(row(id), cx);
  await soon();
  at("one");
  await sendBoth(hq.address, 1, cx);
  await soon();
  assert.equal(went.length, 1);
  assert.match(went[0], /^10b\n/);
  assert.doesNotMatch(went[0], /9a/);
  const { answering } = sections.inbox,
    why = (id) => {
      const { group, ask } = asked(id);
      return answering.failure(group, ask) ?? "";
    };
  box = "empty";
  await soon();
  assert.match(why("9"), /the chat it was for isn't in that terminal any more/);

  // The sidebar gets to a press on Home only a while after it.
  pickIn(sections.inbox, "8", { pick: "a" });
  const pressed = async (chat) => {
    const press = { id: "question 8|hq||Rename it|ayes", name: "Yes", letter: "a", note: "", send: true };
    tell(HOME_ANSWERS, [{ ...press, at: Date.now(), chat }]);
    sections.inbox.fromHome(cx);
    for (const then of cx.after.splice(0)) then(cx);
    await soon();
    t.mock.timers.tick(5000);
  };
  await pressed(Promise.resolve("10 two"));
  assert.equal(went.length, 1);
  assert.match(why("8"), /the chat it was for isn't in that terminal any more/);
  await pressed(new Promise(() => {})); // Home reloaded in the middle of its look.
  assert.equal(went.length, 1);
  assert.match(why("8"), /nothing here can tell which chat is in that terminal/);
});
test("of two that wait behind one on its way, each goes only to the chat its own Send was for", async () => {
  const went = [],
    { row, cx, sections } = await open({
      terminals: [hq],
      files: { [BOARD]: THREE, [PICKS]: "# Picks" },
      hc: async (args) => (args[0] === "send" && went.push(args[2]), { code: 0, stdout: "", stderr: "" }),
    }),
    soon = async () => {
      for (let i = 0; i < 40; i++) await settle();
    };
  let box = "draft";
  host.state.boxes = () => box;
  cx.sleep = () => settle();
  for (const [chat, id, letter] of [
    ["one", "10", "b"],
    ["one", "8", "a"],
    ["two", "9", "a"],
  ]) {
    host.state.chats = () => ({ pid: 10, id: chat });
    for (const at of [`question-row-${id}`, `choice-${id}-${letter}`, `send-${id}`]) click(row(at), cx);
    await soon();
  }
  host.state.chats = () => ({ pid: 10, id: "one" });
  box = "empty";
  await soon();
  assert.deepEqual(went.map((words) => words.split("\n")[0]).join(), "10b,8a");
  const { group, ask } = asked("9");
  assert.match(
    sections.inbox.answering.failure(group, ask) ?? "",
    /the chat it was for isn't in that terminal any more\. Your answer is still here/,
  );
});
test("one for the chat that's there goes, though the one before it was for a chat that left", async () => {
  const went = [],
    { row, cx, sections } = await open({
      terminals: [hq],
      hc: async (args) => (args[0] === "send" && went.push(args[2]), { code: 0, stdout: "", stderr: "" }),
    }),
    soon = async () => {
      for (let i = 0; i < 40; i++) await settle();
    };
  let box = "draft";
  host.state.boxes = () => box;
  cx.sleep = () => settle();
  for (const [chat, id, letter] of [
    ["one", "10", "b"],
    ["two", "9", "a"],
  ]) {
    host.state.chats = () => ({ pid: 10, id: chat });
    for (const at of [`question-row-${id}`, `choice-${id}-${letter}`, `send-${id}`]) click(row(at), cx);
    await soon();
  }
  box = "empty";
  await soon();
  assert.deepEqual(
    went.map((words) => words.split("\n")[0]),
    ["9a"],
  );
  const { group, ask } = asked("10");
  assert.match(
    sections.inbox.answering.failure(group, ask) ?? "",
    /the chat it was for isn't in that terminal any more/,
  );
});
test("where nothing can tell whether both arrived, neither is marked as sent and nothing goes again", async (t) => {
  const { sendBoth } = await loadMod("../shared/deliver.js");
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const went = [],
    { row, cx, sections } = await open({
      terminals: [hq],
      hc: async (args) => {
        if (args[0] !== "send") return { code: 0, stdout: "", stderr: "" };
        went.push(args[2]);
        t.mock.timers.tick(41_000);
        throw new Error("timed out");
      },
    }),
    soon = async () => {
      for (let i = 0; i < 40; i++) await settle();
    };
  host.state.boxes = () => "draft";
  host.state.arrived = () => "unknown";
  cx.sleep = () => settle();
  for (const id of ["question-row-10", "choice-10-b", "send-10", "question-row-9", "choice-9-a", "send-9"])
    click(row(id), cx);
  await soon();
  await sendBoth(hq.address, 1, cx);
  await soon();
  assert.equal(went.length, 1);
  const { answering } = sections.inbox,
    says = (id) => {
      const { group, ask } = asked(id);
      return answering.failure(group, ask) ?? "";
    };
  for (const id of ["9", "10"]) assert.ok(!asked(id).answer.sent, `${id} isn't taken for sent`);
  assert.match(
    says("9") + says("10"),
    /^HQ may have .+ already: sending took too long, and nothing here can tell whether it arrived\. Look there before you send again\.$/,
  );
  assert.deepEqual([answering.outgoing.size, answering.queued.size], [0, 0]);
});
// A press on Send both now where the message hangs and nothing can tell whether it arrived.
async function hangs(t, page) {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const { sendBoth } = await loadMod("../shared/deliver.js"),
    went = [],
    soon = async () => {
      for (let i = 0; i < 40; i++) await settle();
    };
  let during = () => {};
  const opened = await page({
    hc: async (args) => {
      if (args[0] !== "send") return { code: 0, stdout: "", stderr: "" };
      went.push(args[2]);
      during();
      t.mock.timers.tick(41_000);
      throw new Error("timed out");
    },
  });
  host.state.boxes = () => "draft";
  host.state.arrived = () => "unknown";
  opened.cx.sleep = () => settle();
  return {
    ...opened,
    went,
    soon,
    press: async (then) => {
      if (then) during = then;
      await soon();
      const says = await sendBoth(hq.address, 1, opened.cx).catch((e) => e.message);
      await soon();
      return says;
    },
  };
}
for (const when of ["before the press", "while it's sent"])
  test(`a send another window took over ${when} loses no answer and leaves nothing on its way`, async (t) => {
    const { row, cx, sections, press, soon, went } = await hangs(t, (with_) => open({ terminals: [hq], ...with_ }));
    for (const id of ["question-row-10", "choice-10-b", "send-10", "question-row-9", "choice-9-a", "send-9"])
      click(row(id), cx);
    await soon();
    if (when === "before the press") OUT_GONE();
    await press(when === "before the press" ? null : OUT_GONE);
    const { answering } = sections.inbox;
    for (const id of ["9", "10"]) assert.ok(!asked(id).answer.sent, `${id} isn't taken for sent`);
    assert.deepEqual([answering.outgoing.size, answering.queued.size], [0, 0]);
    assert.equal(went.length, when === "before the press" ? 0 : 1);
  });
// The computer stood still for so long that another window took the send over, and then this one goes on.
for (const [how, stays, isPressed] of [
  ["Send both now is pressed here", false, true],
  ["you send the draft yourself", false, false],
  ["the draft stays until the other one stops looking", true, false],
])
  test(`answers go once when another window took them over and ${how}`, async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
    const { sendBoth } = await loadMod("../shared/deliver.js"),
      went = [],
      soon = async (n = 60) => {
        for (let i = 0; i < n; i++) await settle();
      };
    let box = "draft";
    const { row, cx, sections } = await open({
      terminals: [hq],
      hc: async (args) => {
        if (args[0] === "send") {
          went.push(args[2]);
          box = "empty";
        }
        return { code: 0, stdout: "", stderr: "" };
      },
    });
    host.state.boxes = () => box;
    host.state.arrived = (_at, _since, words) => (went.some((one) => one.includes(words)) ? "yes" : "no");
    cx.sleep = () => settle();
    for (const id of ["question-row-10", "choice-10-b", "send-10", "question-row-9", "choice-9-a", "send-9"])
      click(row(id), cx);
    await soon();
    const two = await panel(cx, true);
    await two.load(cx);
    t.mock.timers.tick(40_000);
    for (let i = 0; i < 2; i++) two.answering.resume(cx);
    assert.equal(two.answering.outgoing.size, 1);
    await soon();
    if (stays) {
      t.mock.timers.tick(40_000);
      await soon();
    }
    if (isPressed) await sendBoth(hq.address, 1, cx); // It says that it's being looked up.
    assert.deepEqual(went, []);
    box = "empty";
    await soon(120);
    t.mock.timers.tick(40_000);
    await soon(200);
    const all = went.join("\n");
    for (const words of ["10b", "9a"])
      assert.equal(all.split(words).length, 2, `${words} once in ${JSON.stringify(went)}`);
    for (const { answering } of [sections, two])
      assert.deepEqual([answering.outgoing.size, answering.queued.size], [0, 0]);
    for (const id of ["9", "10"]) assert.ok(asked(id).answer.sent);
    assert.deepEqual(host.state.shared[OWN_ANSWERS].out, {});
    assert.deepEqual(host.state.shared[OWN_ANSWERS].sending, {});
  });
// Two windows, your draft and a slow `hc`, in an order drawn from the run's number: windows that stand still and go on, or close and open again,
// presses in either, and messages that hang, whether they arrived or not. Each answer goes once at most, and is never said to be sent when it isn't.
test("whatever two windows do, and however `hc` hangs, an answer never goes twice, to another chat, or counts as sent when it didn't", async (t) => {
  oneCopy(t);
  t.mock.timers.enable({ apis: ["Date"], now: 1_800_000_000_000 });
  const { sendBoth } = await loadMod("../shared/deliver.js"),
    only = Number(process.env.RUN ?? 0);
  // In 87 both windows took turns at a send with one waiting behind it, which then neither went nor said why.
  // In 1599 one that waited went to the chat of the one before it, after a reload.
  // In 1728 one pressed again went by its first press all the same.
  // In 554 one slept through another window taking its send over and starting the next, and then an answer that waited there came back with no reason.
  // In 12628 Send both now was stuck for minutes, and put back behind nothing what had been given up on.
  for (const run of only
    ? [only]
    : [...Array(Number(process.env.RUNS ?? 40)).keys(), 86, 553, 1598, 1727, 12_627].map((n) => n + 1)) {
    const from = (seed) => () => {
        seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) | 0;
        return ((seed ^ (seed >>> 13)) >>> 0) / 2 ** 32;
      },
      random = from(run * 7919 + 3),
      chance = from(run * 104729 + 5), // For which chat is there, so the runs that once failed stay as they were.
      one = (list) => list[Math.floor(random() * list.length)],
      went = [],
      did = [],
      pressed = new Set(),
      naps = [],
      pressedFor = new Map(),
      strays = [],
      told = new Set(); // Those that a window said why of before it was opened again, which keeps the answer and not the reason.
    let chat = 1,
      pressing = null,
      runs = null, // The window whose turn it is, which a look is for: one that's cut off or closed never hears how it ended.
      box = "draft",
      isCalm = false;
    const nap = (ms, owner = null) => new Promise((wake) => naps.push({ at: Date.now() + ms, wake, owner })),
      turns = async (n = 12) => {
        for (let i = 0; i < n; i++) await settle();
      },
      hc = async (args, how = {}) => {
        if (args[0] !== "send") return { code: 0, stdout: "", stderr: "" };
        for (const id of ["9", "10"])
          if (args[2].includes(`${id}${PICKED[id]}`) && pressedFor.get(id) !== chat) strays.push(id);
        const limit = how.timeout ?? 40_000,
          [arrives, says] = isCalm
            ? [true, 100]
            : one([
                [true, 100],
                [true, 100],
                [true, 9000],
                [true, limit],
                [false, limit],
              ]);
        await nap(50);
        if (random() < 0.5) host.state.terminals[0].turn = (host.state.terminals[0].turn ?? 0) + 1; // Its turn says nothing about yours.
        if (arrives) {
          went.push(args[2]);
          box = "empty";
        }
        await nap(says);
        if (says === limit) throw new Error("timed out");
        return { code: 0, stdout: "", stderr: "" };
      },
      { cx: base } = await open({ terminals: [hq], hc });
    host.state.boxes = () => box;
    host.state.chats = () => ({ pid: 1, id: `chat-${chat}` });
    // A look takes a while, more so on a busy computer, and says who's there as it ends.
    host.state.looks = async () => {
      const id = pressing,
        took = isCalm ? 50 : [50, 50, 120, 300, 900, 9000, run % 2 ? 100_000 : 200_000][Math.floor(chance() * 7)];
      await nap(took, runs);
      if (id) pressedFor.set(id, chat);
      const code = !isCalm && chance() < 0.05 ? 1 : 0;
      return { code, stdout: JSON.stringify({ state: "live", foreground: { pid: 1 } }), stderr: "" };
    };
    host.state.arrived = (_at, _since, words) =>
      !isCalm && random() < 0.1 ? "unknown" : went.some((one) => one.includes(words)) ? "yes" : "no";
    globalThis.tcSendWaits.clear();
    globalThis.tcSendHolds.clear();
    const start = async () => {
        const w = { isAsleep: false, isClosed: false };
        w.cx = Object.assign(Object.create(base), {
          sleep: (ms) => nap(ms, w),
          spawn: (fn) => fn(w.cx),
          timer: { every() {}, after: (ms, fn) => void nap(ms, w).then(() => fn(w.cx)) },
        });
        w.page = await panel(w.cx, true);
        await w.page.load(w.cx);
        return w;
      },
      windows = [await start(), await start()],
      pass = async (ms) => {
        for (const end = Date.now() + ms; ;) {
          const next = naps.filter(({ owner }) => !owner?.isAsleep && !owner?.isClosed).sort((a, b) => a.at - b.at)[0];
          if (!next || next.at > end) {
            t.mock.timers.tick(Math.max(0, end - Date.now()));
            return turns();
          }
          naps.splice(naps.indexOf(next), 1);
          t.mock.timers.tick(Math.max(0, next.at - Date.now()));
          runs = next.owner;
          next.wake();
          await turns(4);
        }
      },
      // As the sidebar's own timers do, each second or so.
      live = async (ms) => {
        for (let left = ms; left > 0; left -= 2000) {
          for (const w of windows) {
            const { page, cx, isAsleep } = w;
            if (!isAsleep) {
              runs = w;
              page.answering.renew(cx);
              page.answering.resume(cx);
            }
          }
          await pass(Math.min(left, 2000));
        }
      },
      its = ({ page }, id) => {
        page.inbox.rows(theme(), 362);
        const group = page.inbox.answers().groups.find((group) => group.asks.some((ask) => ask.id === id));
        return { group, ask: group?.asks.find((ask) => ask.id === id) };
      },
      isMaybe = (id) =>
        (host.state.shared[OWN_ANSWERS].lost ?? []).some((was) => was.maybe && was.asks.some((ask) => ask.id === id)),
      PICKED = { 9: "a", 10: "b" },
      steps = {
        send: (w) => {
          const id = one(["9", "10"]),
            { group, ask } = its(w, id),
            { answering } = w.page;
          if (!ask || isMaybe(id) || answering.answer(ask).sent || answering.holds(group, ask)) return;
          if (!answering.answer(ask).pick) answering.pick(group, ask, PICKED[id]);
          pressed.add(id);
          pressing = id;
          pressedFor.set(id, chat); // Until its look says so.
          told.delete(id);
          void answering.send(group, w.cx, [`${group.id}|${ask.boardKey ?? ask.key}`]);
          pressing = null;
        },
        both: (w) => void sendBoth(hq.address, 1, w.cx),
        // Herdr cuts off all that this window is in the middle of, and its timers go on.
        isCutOff: (w) => naps.splice(0, naps.length, ...naps.filter(({ owner }) => owner !== w)),
        standsStill: (w) => (w.isAsleep = true),
        goesOn: (w) => (w.isAsleep = false),
        opensAgain: async (w) => {
          for (const id of ["9", "10"]) {
            const { group, ask } = its(w, id);
            if (ask && w.page.answering.failure(group, ask)) told.add(id);
          }
          w.isClosed = true;
          windows[windows.indexOf(w)] = await start();
        },
        draft: () => (box = "draft"),
        noDraft: () => (box = "empty"),
        soon: () => live(1000),
        later: () => live(15_000),
        muchLater: () => live(50_000),
      };
    for (let i = 0; i < 16; i++) {
      const name = i
          ? one(["send", "send", "both", "soon", "standsStill", "muchLater", "muchLater", ...Object.keys(steps)])
          : "send",
        w = one(windows);
      if (w.isAsleep && ["send", "both"].includes(name)) continue;
      if (chance() < 0.15) did.push(`chat ${(chat = 1 + Math.floor(chance() * 3))}`);
      did.push(`${name} ${windows.indexOf(w)}`);
      runs = w;
      await steps[name](w);
      await turns();
    }
    isCalm = true;
    for (const w of windows) w.isAsleep = false;
    box = "empty";
    await live(600_000);
    const at = `run ${run}: ${did.join(", ")}: ${JSON.stringify(went)}`;
    for (const id of ["9", "10"]) {
      const times = went.join("\n").split(`${id}${PICKED[id]}`).length - 1,
        { group, ask } = its(windows[0], id),
        answer = windows[0].page.answering.answer(ask),
        // Two that went in one message say so once, under the first.
        why = windows
          .flatMap(({ page }) => group.asks.map((one) => ({ one, says: page.answering.failure(group, one) })))
          .find(
            ({ one, says }) =>
              says && (isMaybe(id) ? says.includes("may have") : one === ask || says.includes("Your answers")),
          );
      assert.ok(!strays.includes(id), `${id} went to another chat, ${at}`);
      assert.ok(times <= 1, `${id} went ${times} times, ${at}`);
      if (answer.sent) assert.equal(times, 1, `${id} says it was sent, ${at}`);
      else if (times) assert.ok(isMaybe(id), `${id} went and nothing says so, ${at}`);
      else if (pressed.has(id))
        assert.ok(answer.pick && (why || told.has(id)), `${id} never went and nothing says why, ${at}`);
    }
    for (const { page } of windows)
      assert.deepEqual([page.answering.outgoing.size, page.answering.queued.size], [0, 0], at);
    assert.deepEqual(
      [host.state.shared[OWN_ANSWERS]?.out ?? {}, host.state.shared[OWN_ANSWERS]?.sending ?? {}],
      [{}, {}],
      at,
    );
  }
});
test("words sent from a row that's no longer asked, which may have arrived, still say so after a reload", async (t) => {
  const files = { [BOARD]: plain },
    { row, cx, sections, press } = await hangs(t, (with_) => answerHQ({ files, ...with_ }));
  unfold(row, "10", cx);
  type("Two lists", cx);
  unfold(row, "10", cx);
  files[BOARD] = "## Needs you\n- 9. hq: save the rule (pick a: yes).\n";
  await sections.load(cx);
  void sections.answering.sendLeft(sections.inbox.answers().left[0], { name: "hq", address: hq.address }, cx);
  await press();
  for (const reloaded of [false, true]) {
    if (reloaded) sections.answering.leaving.clear(); // Only in memory.
    await sections.load(cx);
    sections.inbox.part(theme(), false, 480, cx);
    const says = text(row("left-over-0"));
    assert.match(says, /may have this already: sending took too long/);
    assert.doesNotMatch(says, /never sent|Send to HQ/);
  }
});
test("words that may have arrived are never called unsent once their question has left the board", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const { sendBoth } = await loadMod("../shared/deliver.js"),
    files = { [BOARD]: plain },
    { row, cx, sections } = await answerHQ({
      files,
      hc: async (args) => {
        if (args[0] !== "send") return { code: 0, stdout: "", stderr: "" };
        t.mock.timers.tick(41_000);
        throw new Error("timed out");
      },
    }),
    soon = async () => {
      for (let i = 0; i < 40; i++) await settle();
    };
  host.state.boxes = () => "draft";
  host.state.arrived = () => "unknown";
  cx.sleep = () => settle();
  unfold(row, "10", cx);
  type("Two lists", cx);
  click(row("send-10"), cx);
  await soon();
  await sendBoth(hq.address, 1, cx);
  await soon();
  files[BOARD] = "## Needs you\n- 9. hq: save the rule (pick a: yes).\n";
  await sections.load(cx);
  sections.inbox.part(theme(), false, 480, cx);
  const says = text(row("left-over-0"));
  assert.match(says, /may have this already: sending took too long/);
  assert.doesNotMatch(says, /never sent|Send to HQ/);
});
test("Send both now takes the answer in line along in the same message, once, and where that fails both still wait", async () => {
  const { sendBoth } = await loadMod("../shared/deliver.js");
  for (const fails of [false, true]) {
    const went = [];
    let box = "draft",
      code = fails ? 1 : 0;
    const { row, cx, sections } = await open({
      terminals: [hq],
      hc: async (args) => {
        if (args[0] === "send") went.push(args[2]);
        return { code: args[0] === "send" ? code : 0, stdout: "", stderr: '{"error":{"message":"it broke"}}' };
      },
    });
    host.state.boxes = () => box;
    cx.sleep = () => settle();
    for (const id of ["question-row-10", "choice-10-b", "send-10", "question-row-9", "choice-9-a", "send-9"])
      click(row(id), cx);
    for (let i = 0; i < 20; i++) await settle();
    assert.deepEqual(went, [], "both wait for the draft");
    await sendBoth(hq.address, 1, cx);
    for (let i = 0; i < 20; i++) await settle();
    assert.equal(went.length, 1);
    assert.match(went[0], /^10b\n[\s\S]*\n\n9a\n/);
    const { answering } = sections.inbox;
    if (fails) {
      code = 0;
      box = "empty";
      for (let i = 0; i < 200 && went.length < 3; i++) await settle();
      assert.deepEqual(
        went.slice(1).map((words) => words.slice(0, 3).trim()),
        ["10b", "9a"],
        "each goes by itself once the draft has gone",
      );
    }
    for (let i = 0; i < 20; i++) await settle();
    assert.equal(answering.outgoing.size, 0);
    assert.equal(answering.onWay(), false);
    assert.equal(asked("10")?.answer.sent > 0 && asked("9")?.answer.sent > 0, true, "both say they went");
    assert.equal(went.length, fails ? 3 : 1, "and neither goes again");
  }
});
test("one that waited its turn doesn't go once its line on the board is another question", async () => {
  const waits = [],
    went = [],
    files = { [BOARD]: `## Needs you\n- 9. hq: save the rule (pick a: yes).\n${MENU}\n`, [PICKS]: "# Picks" };
  const { row, cx, sections } = await open({
    files,
    hc: (args) => {
      went.push(args[2]);
      return new Promise((resolve) => waits.push(() => resolve({ code: 0, stdout: "", stderr: "" })));
    },
  });
  menuIn();
  for (const id of ["recommend-all", "send-9", "send-10"]) click(row(id), cx);
  files[BOARD] = `## Needs you\n- 9. hq: save the rule (pick a: yes).\n${FONT}\n`;
  await sections.load(cx);
  assert.match(text(row("question-row-10")), /which font/i);
  waits.shift()();
  await settle();
  await settle();
  assert.equal(went.length, 1);
  assert.match(went[0], /^9a\n/);
});
const THREE =
  "## Needs you\n- 8. hq: rename it (pick a: yes).\n- 9. hq: save the rule (pick a: yes).\n- 10. nav-menu: menu look (a, pick: three sections / b: one list).\n";
// The Inbox with sends that wait for `lands(code)`, the oldest first, and `board` to change what HQ's board says.
async function slowly(words = THREE, questions = null) {
  const waits = [],
    went = [],
    files = { [BOARD]: words, [PICKS]: "# Picks" },
    page = await open({
      files,
      ...(questions && { shared: { "tc.docs.needs": [], "tc.docs.questions": questions } }),
      hc: (args) => {
        went.push(args[2].split("\n")[0]);
        return new Promise((resolve) => waits.push((code) => resolve({ code, stdout: "", stderr: "down" })));
      },
    });
  return {
    ...page,
    went,
    press: (...ids) =>
      ids.forEach((id) => {
        const el = page.row(id);
        if (el?.handlers.on_click) click(el, page.cx);
      }),
    lands: async (code = 0) => {
      await settle();
      waits.shift()(code);
      await settle();
      await settle();
    },
    board: async (words) => {
      files[BOARD] = words;
      await page.sections.load(page.cx);
    },
    failed: () => ["8", "9", "10"].filter((id) => page.row(`send-failed-${id}`)),
    why: (id) => text(page.row(`send-failed-${id}`)),
  };
}
// The sidebar as it comes back from a reload while 10a was on its way and 9a waited, with `screen` what the session's terminal shows.
async function reloaded(quiet) {
  const page = await slowly();
  host.state.boxes = () => "empty";
  page.press("recommend-all", "send-10", "send-9");
  await settle(); // It's known by then which chat they're for.
  const { BOARD_ANSWERS } = await import("../../shared/doc-answers.js"),
    kept = structuredClone(host.state.shared[BOARD_ANSWERS]),
    ran = [];
  quietFor(kept, quiet);
  const again = async () => {
      const next = await open({
        files: { [BOARD]: THREE, [PICKS]: "# Picks" },
        shared: { ...host.state.shared, [BOARD_ANSWERS]: shared() },
        hc: async (args) => {
          ran.push(args[2]);
          return { code: 0, stdout: "", stderr: "" };
        },
      });
      next.row("send-10");
      return {
        ...next,
        looks: () => next.sections.answering.resume(next.cx),
        failed: (id) => {
          const el = next.row(`send-failed-${id}`);
          return el && text(el);
        },
      };
    },
    shared = () => structuredClone(host.state.shared[BOARD_ANSWERS]);
  host.state.shared[BOARD_ANSWERS] = kept;
  return {
    ...(await again()),
    ran,
    again,
    shared,
    keep: (change) => {
      host.state.shared[BOARD_ANSWERS] = { ...shared(), ...change };
    },
  };
}
test("an answer on its way when the sidebar reloads says it may have gone where nothing can tell, in every window and after another reload, until it's sent again", async () => {
  const page = await reloaded(61_000);
  assert.deepEqual(
    [page.row("question-10"), page.failed("10")],
    [null, null],
    "on its way until something is known, however long that takes",
  );
  page.looks();
  assert.equal(page.failed("10"), null, "a window that just woke gets a moment to say it's still sending");
  page.looks();
  await settle();
  const says =
    /HQ may have this already: the sidebar reloaded while it was sending\. Look there before you send again\./;
  assert.match(page.failed("10"), says);
  assert.match(
    page.failed("9"),
    /the sidebar reloaded before its turn came\. Your answer is still here/,
    "one behind it never left",
  );
  assert.equal(went("10"), "", "never marked as sent");
  assert.deepEqual(page.ran, [], "and never sent by itself");
  const next = await page.again();
  assert.match(next.failed("10"), says);
  click(next.row("send-10"), next.cx);
  await settle();
  assert.deepEqual([next.failed("10"), page.ran.length, page.shared().lost.length], [null, 1, 1]);
  assert.match(went("10"), /Sent 10A/);
  click(next.row("choice-9-a") ?? next.row("question-row-9"), next.cx);
  click(next.row("choice-9-a"), next.cx);
  assert.deepEqual([next.failed("9"), page.shared().lost], [null, []], "one you change is yours again");
});
for (const [has, sent] of [
  ["yes", []],
  ["no", ["10a", "9a"]],
])
  test(`an answer on its way when the sidebar reloads is finished by itself, where the session says ${has} to having it`, async () => {
    const page = await reloaded(66_000),
      asked = [];
    host.state.arrived = (address, since, words) => {
      asked.push([address, Number(since) > 0, words.split("\n")[0]]);
      return has;
    };
    page.ran.length = 0;
    page.looks();
    page.looks();
    assert.equal(page.row("question-10"), null, "it still looks sent meanwhile");
    page.looks();
    for (let i = 0; i < 8; i++) await settle();
    assert.deepEqual(asked, [["t1", true, "10a"]], "looked once");
    assert.deepEqual(
      page.ran.map((words) => words.split("\n")[0]),
      [...sent, ...(has === "yes" ? ["9a"] : [])],
      "what waited goes behind it, and nothing twice",
    );
    assert.match(went("10"), /Sent 10A/);
    assert.match(went("9"), /Sent 9A/);
    const { out, lost, sending } = page.shared();
    assert.deepEqual([out, lost, sending], [{}, [], {}]);
  });
test("what a reload cut off doesn't go to another agent that started in that terminal, and says so", async () => {
  const page = await reloaded(66_000);
  host.state.arrived = () => "no";
  host.state.chats = () => ({ pid: 11, id: "billing" });
  page.ran.length = 0;
  for (let i = 0; i < 3; i++) page.looks();
  for (let i = 0; i < 8; i++) await settle();
  assert.deepEqual(page.ran, []);
  for (const id of ["10", "9"])
    assert.match(
      page.failed(id),
      /^Couldn't send to HQ: the chat it was for isn't in that terminal any more\. Your answer is still here\./,
    );
  assert.equal(went("10"), "");
});
test("a message that isn't there yet is waited for as long as it can still arrive", async () => {
  const page = await reloaded(45_000);
  let looked = 0;
  host.state.arrived = () => (looked++, "no");
  page.looks();
  page.looks();
  for (let i = 0; i < 8; i++) await settle();
  assert.ok(looked > 0);
  assert.deepEqual([page.ran, page.failed("10"), page.row("question-10")], [[], null, null]);
});
test("a send another window is still at is left to it", async () => {
  const page = await reloaded(1000);
  page.looks();
  page.looks();
  assert.equal(page.failed("10"), null);
  const woke = await reloaded(61_000);
  woke.looks();
  woke.keep({ sending: { hq: Date.now() } });
  woke.looks();
  woke.keep({ sending: { hq: Date.now() - 61_000 } });
  woke.looks();
  assert.equal(woke.failed("10"), null, "it was heard of in between");
});
test("a send that takes minutes draws the window again for it only every 20 seconds, and still says it's on its way", async (t) => {
  const page = await slowly();
  page.press("recommend-all", "send-10");
  await settle();
  const { answering } = page.sections,
    { writes } = await import("../../shared/one-read.js"),
    stamp = () => host.state.shared["tc.side.answers"].sending.hq;
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const before = writes();
  let oldest = 0;
  for (let i = 0; i < 24; i++) {
    now += 5000;
    answering.renew();
    oldest = Math.max(oldest, now - stamp());
  }
  assert.ok(writes() - before <= 6 * 2, `${writes() - before} writes in two minutes`);
  assert.ok(oldest <= 25_000, `${oldest} ms without a word`);
});
test("a doc that loses its mark during a send, as one that's moved onto its path takes, has it back at the next look", async (t) => {
  const page = await slowly(),
    { sendUnderWay, ANSWERS } = await import("../../shared/doc-answers.js"),
    { answering } = page.sections,
    doc = { key: "~/.claude/plans/picks.md" };
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const ask = { id: "1", boardKey: "1|x", title: "look", options: [], board: [], path: PICKS },
    going = {
      group: { id: "hq", to: { address: "t1", name: "HQ" }, asks: [ask] },
      id: "side-1-1",
      asks: [ask],
      comments: [],
    };
  answering.outgoing.set("hq", going);
  answering.remember("hq", { id: going.id, to: "HQ", at: "t1", asks: [ask], next: [], words: "1a" });
  answering.markSending(going, now);
  assert.equal(sendUnderWay(doc), true);
  for (const lost of [{}, { [doc.key]: { from: null, said: {} } }]) {
    host.state.shared[ANSWERS] = lost;
    assert.equal(sendUnderWay(doc), false);
    now += 5000;
    answering.renew();
    assert.equal(sendUnderWay(doc), true, "Docs could send the same answer meanwhile");
  }
  // One Docs is sending from that doc is left alone, and it's held again as soon as that is over.
  host.state.shared[ANSWERS] = { [doc.key]: { from: null, said: {}, sending: now, sendId: "page-1" } };
  now += 5000;
  answering.renew();
  assert.equal(host.state.shared[ANSWERS][doc.key].sendId, "page-1");
  host.state.shared[ANSWERS] = { [doc.key]: { from: null, said: {}, sending: null, sendId: null } };
  now += 5000;
  answering.renew();
  assert.equal(sendUnderWay(doc), true);
});
test("a clock that's set back during a send doesn't keep a sidebar that reloads from taking it over", async (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const page = await slowly();
  host.state.boxes = () => "empty";
  page.press("recommend-all", "send-10");
  await settle();
  now -= 3_600_000;
  for (let i = 0; i < 6; i++) {
    now += 5000;
    page.sections.answering.renew();
  }
  const next = await open({
    files: { [BOARD]: THREE, [PICKS]: "# Picks" },
    shared: { ...host.state.shared },
    hc: async () => ({ code: 0, stdout: "", stderr: "" }),
  });
  host.state.arrived = () => "yes";
  let quiet = 0;
  while (quiet < 120 && !next.sections.answering.outgoing.has("hq")) {
    quiet += 5;
    now += 5000;
    next.sections.answering.resume(next.cx);
  }
  assert.ok(quiet <= 60, `${quiet} s`);
});
test("a sidebar that reloads takes a send over once the one that sent it is quiet, and never while another is at it", async (t) => {
  const page = await reloaded(0),
    { out } = page.shared(),
    beats = globalThis.tcBeats;
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const isLeft = (stamp, beat) => {
    page.keep({ sending: { hq: now - stamp } });
    beats.clear();
    if (beat !== null) beats.set(out.hq.id, now - beat);
    page.sections.answering.quiet.clear();
    page.looks();
    page.looks();
    return !page.sections.answering.outgoing.has("hq");
  };
  assert.equal(isLeft(24_000, 4000), true, "the last sidebar was there a moment ago");
  assert.equal(isLeft(24_000, null), true, "one in another engine says so only every 25 seconds");
  assert.equal(isLeft(24_000, 60_000), true, "one in another engine took it over since");
  assert.equal(isLeft(24_000, 13_000), false, "the last sidebar is gone");
});
test("a question HQ words another way while its answer is on the way isn't sent twice, and counts as sent", async () => {
  const { press, went: sent, lands, board, row } = await slowly();
  press("recommend-all", "send-10");
  await board(THREE.replace("menu look (", "the menu look ("));
  assert.equal(row("question-10"), null);
  await lands();
  assert.deepEqual(sent, ["10a"]);
  assert.match(went("10"), /Sent 10A/);
});
test("one that waits its turn still goes when HQ words its question another way", async () => {
  const { press, went: sent, lands, board } = await slowly();
  press("recommend-all", "send-9", "send-10");
  await board(THREE.replace("menu look (", "the menu look ("));
  await lands();
  await lands();
  assert.deepEqual(sent, ["9a", "10a"]);
  assert.match(went("10"), /Sent/);
});
for (const change of ["nothing", "another choice", "a new comment", "an edited comment"])
  test(`after a reload a waiting Home Send checks what changed: ${change}`, async () => {
    const { Pressed } = await loadMod("tc-docs/answer-rows.js"),
      doc = asking();
    doc.questions.push({ ...structuredClone(doc.questions[0]), key: "k2", id: "2", title: "Which view?" });
    const page = await slowly("## Needs you\n", [doc]),
      { inbox } = page.sections;
    page.press("recommend-all", `send-${PICKS}-k1`);
    const says = { c1: "Was there.", c2: "Changes." };
    if (change === "an edited comment") saysOn(doc, says);
    const { id, answer } = inbox.forHome().items.find(({ number }) => number === "2");
    new Pressed().press(id, answer, "a", true, page.cx);
    inbox.fromHome(page.cx);
    page.cx.frames();
    await settle();
    const shared = structuredClone(host.state.shared),
      kept = shared[OWN_ANSWERS];
    assert.equal(kept.out[PICKS].next.length, 1);
    quietFor(kept, 66_000);
    shared["tc.docs.questions"] = [structuredClone(doc)];
    if (change === "nothing") {
      // Reading the saved object can put its properties in a different order.
      const options = kept.out[PICKS].next[0].options;
      options[0] = Object.fromEntries(Object.entries(options[0]).reverse());
    }
    if (change === "another choice") {
      shared["tc.docs.questions"][0].questions[1].options[0].label = "Delete account";
      assert.equal(kept.out[PICKS].next[0].options[0].label, "The page you came from");
    }
    if (/comment/.test(change)) {
      shared["tc.docs.commented"] = [doc];
      const now = change === "a new comment" ? [["c1", "Not confirmed."]] : Object.entries({ ...says, c2: "Changed." });
      shared["tc.docs.comments"] = {
        [doc.key]: { list: now.map(([id, words]) => commentOn(id, words)), drafts: [], gone: [] },
      };
    }
    const { sections, sent, cx } = await answerHQ({ files: { [BOARD]: "## Needs you\n" }, shared });
    host.state.arrived = () => "yes";
    sections.answering.resume(cx);
    sections.answering.resume(cx);
    await spin();
    assert.deepEqual(
      sent.map((args) => args[2].split("\n")[0]),
      change === "another choice" ? [] : ["2a"],
    );
    assert.equal(/Was there\./.test(sent[0]?.[2]), change === "an edited comment");
    assert.doesNotMatch(sent[0]?.[2] ?? "", /Not confirmed|Change/);
    if (change === "another choice")
      assert.equal(sections.inbox.forHome().items.find((item) => item.id === id).answer.picked, "a");
  });
for (const reword of [false, true])
  test(`Home's Send waiting behind an Inbox answer ${reword ? "stops on new wording" : "still goes"}`, async () => {
    const { Pressed } = await loadMod("tc-docs/answer-rows.js"),
      { press, sections, cx, went, lands, board } = await slowly(),
      { inbox } = sections;
    press("recommend-all", "send-9");
    const { id, answer } = inbox.forHome().items.find(({ number }) => number === "10");
    new Pressed().press(id, answer, "a", true, cx);
    inbox.fromHome(cx);
    cx.frames();
    await settle();
    assert.equal(inbox.answering.queued.get("hq")?.length, 1);
    if (reword) await board(THREE.replace("menu look (", "the menu look ("));
    await lands();
    assert.deepEqual(went, reword ? ["9a"] : ["9a", "10a"]);
    if (!reword) await lands();
  });
test("an answer that waits behind another goes when its session gets another name or its doc another comment", async () => {
  const { Pressed } = await loadMod("tc-docs/answer-rows.js"),
    doc = asking();
  doc.questions.push({ ...structuredClone(doc.questions[0]), key: "k2", id: "2", title: "Which view?" });
  const { press, sections, cx, went, lands } = await slowly("## Needs you\n", [doc]),
    { inbox } = sections;
  press("recommend-all", `send-${PICKS}-k1`);
  const { id, answer } = inbox.forHome().items.find(({ number }) => number === "2");
  new Pressed().press(id, answer, "a", true, cx);
  inbox.fromHome(cx);
  cx.frames();
  await settle();
  host.state.shared["tc.docs.questions"] = [{ ...doc, to: { ...doc.to, name: "sign-in-2" } }];
  saysOn(doc, { c1: "Typed since." });
  await lands();
  assert.deepEqual(went, ["1a", "2a"]);
  await lands();
  assert.deepEqual(unsentIn(doc), ["Typed since."]);
});
test("every answer that didn't go is told of, whatever became of the first", async () => {
  const each = await slowly();
  each.press("recommend-all", "send-8", "send-9", "send-10");
  await each.lands(1);
  assert.deepEqual(each.failed(), ["8", "9", "10"], "three presses");
  const all = await slowly();
  all.press("recommend-all", "send-all");
  await all.board(THREE.replace(/- 8.*\n/, ""));
  await all.lands(1);
  assert.deepEqual(all.failed(), ["9"], "one press, so once, under the first that's still asked");
  assert.match(text(all.row("send-failed-9")), /Your answers are still here/);
});
test("an answer counts as sent when HQ adds the doc to its line, or Docs reads it, while it's on the way or waits", async () => {
  const bare = "- 10. nav-menu: menu look (a, pick: three sections / b: one list).",
    one = await slowly(`## Needs you\n${bare}\n`);
  one.press("recommend-all", "send-10");
  menuIn();
  await one.board(`## Needs you\n${MENU}\n`);
  await one.lands();
  assert.match(went("10"), /Sent 10A/);
  one.press("send-10");
  await settle();
  assert.deepEqual(one.went, ["10a"]);
  const two = await slowly(`## Needs you\n- 9. hq: save the rule (pick a: yes).\n${MENU}\n`);
  two.press("recommend-all", "send-9", "send-10");
  menuIn();
  await two.lands();
  await two.lands();
  assert.deepEqual(two.went, ["9a", "10a"], "its choices are only capitalized there");
});
test("one that waits its turn and can't go says why", async () => {
  const gone = await slowly();
  gone.press("recommend-all", "send-9", "send-10");
  host.state.terminals = [];
  await gone.lands();
  host.state.terminals = [{ ...hq, address: "t2" }];
  await gone.sections.load(gone.cx);
  assert.deepEqual(
    [gone.went, gone.why("10")],
    [["9a"], "Couldn't send to HQ: it wasn't there when this one's turn came. Your answer is still here."],
  );

  const q = (key, id, title) => ({
    key,
    id,
    title,
    options: [
      { letter: "a", label: "Three sections", why: "", recommended: true },
      { letter: "b", label: "One list", why: "" },
    ],
  });
  const taken = await slowly("## Needs you\n", [
    asking({ questions: [q("k1", "1", "Where to?"), q("k10", "10", "Menu look")] }),
  ]);
  taken.press("recommend-all", `send-${PICKS}-k1`, `send-${PICKS}-k10`);
  await taken.board(`## Needs you\n${MENU}\n`);
  await taken.lands();
  assert.deepEqual(
    [taken.went, taken.why("10")],
    [["1a"], "Couldn't send to Fix sign in: HQ asks this now. Your answer is still here."],
  );

  const busy = await slowly();
  busy.press("recommend-all", "send-9", "send-10");
  host.state.shared["tc.docs.answers"] = {
    "~/.claude/plans/picks.md": { said: {}, sending: Date.now(), sendId: "page-1" },
  };
  await busy.board(`${THREE}- 11. x: which font? (a, pick: Inter / b: Geist). In ~/.claude/plans/picks.md.\n`);
  await busy.lands();
  assert.deepEqual([busy.went, busy.why("10")], [["9a", "10a"], ""], "a doc's own send holds only what that doc asks");
  const same = await slowly();
  same.press("recommend-all", "send-9", "send-10");
  host.state.shared["tc.docs.answers"] = {
    "~/.claude/plans/picks.md": { said: {}, sending: Date.now(), sendId: "page-1" },
  };
  await same.board(THREE.replace("one list).", "one list). In ~/.claude/plans/picks.md."));
  await same.lands();
  assert.deepEqual(
    [same.went, same.why("10")],
    [["9a"], "Couldn't send to HQ: another answer was on its way. Your answer is still here."],
  );

  const other = await slowly();
  other.press("recommend-all", "send-9", "send-10");
  const { inbox } = latest,
    ask = () => inbox.answers().groups[0].asks[2];
  inbox.answering.keep(ask(), { ...inbox.answering.answer(ask()), pick: "b" });
  await other.lands(); // As another window would.
  assert.deepEqual(
    [other.went, other.why("10")],
    [["9a"], "Couldn't send to HQ: it changed while it waited. Your answer is still here."],
  );
});
// The menu question's doc with its choices in longer words than the board's.
const LONGER = [
  { letter: "a", label: "Three sections, one per kind of thing", why: "", recommended: true },
  { letter: "b", label: "One list of everything", why: "" },
];
const longerIn = (more = {}) => {
  host.state.shared["tc.docs.questions"] = [
    asking({ questions: [{ key: "k10", id: "10", title: "Menu look", options: LONGER }], ...more }),
  ];
};
test("an answer counts as sent when HQ adds a doc that words its choices another way while it's on its way", async () => {
  const bare = "- 10. nav-menu: menu look (a, pick: three sections / b: one list).",
    page = await slowly(`## Needs you\n${bare}\n`);
  page.press("recommend-all", "send-10");
  longerIn();
  await page.board(`## Needs you\n${MENU}\n`);
  await page.lands();
  const [doc] = host.state.shared["tc.docs.questions"],
    { answersTo } = await import("../../shared/doc-answers.js"),
    { sent, pick, words } = answersTo(doc).said.k10;
  assert.deepEqual(
    [Boolean(sent), pick, words],
    [true, null, "three sections"],
    "in HQ's words, since the doc's A says something else",
  );
  assert.equal(page.row("recommend-all"), null);
  page.press("send-10");
  await settle();
  assert.deepEqual(page.went, ["10a"]);
});
const LINE_9 = "- 9. hq: save the rule (pick a: yes).",
  LINE_10 = "- 10. nav-menu: menu look (a, pick: three sections / b: one list).",
  boardOf = (...lines) => `## Needs you\n${lines.join("\n")}\n`;
const CHANGED =
  "Your 10A for \u201cMenu look\u201d didn't go to HQ: the question changed or went away while it waited.";
test("an answer that waited and lost its pick says so over the list, with the question it was for", async () => {
  const now = (page) => [page.went, page.failed(), missed(page)];
  const read = await slowly(boardOf(LINE_9, MENU));
  read.press("recommend-all", "send-9", "send-10");
  longerIn();
  await read.lands();
  assert.deepEqual(now(read), [["9a"], [], [CHANGED]], "Docs read its doc, which has other words for its choices");
  read.press("question-row-10", "choice-10-b");
  assert.deepEqual(missed(read), [], "gone once there's a new pick");

  const board = await slowly();
  board.press("recommend-all", "send-9", "send-10");
  await board.board(THREE.replace("b: one list", "b: a single list"));
  await board.lands();
  assert.deepEqual(now(board), [["9a"], [], [CHANGED]], "HQ wrote a choice another way");
  board.press("dismiss-0");
  assert.deepEqual(missed(board), []);

  const failed = await slowly();
  failed.press("recommend-all", "send-10");
  await failed.board(THREE.replace("b: one list", "b: a single list"));
  await failed.lands(1);
  assert.deepEqual(
    now(failed),
    [["10a"], [], ["Your 10A for \u201cMenu look\u201d didn't go to HQ: down."]],
    "so does one that failed on its way",
  );
});
test("an answer whose question leaves the board and comes back is never dropped without a word", async () => {
  const waits = await slowly();
  waits.press("recommend-all", "send-9", "send-10");
  await waits.board(boardOf(LINE_9));
  await waits.board(THREE);
  await waits.lands();
  assert.deepEqual([waits.went, missed(waits)], [["9a"], [CHANGED]], "it waited");
  const going = await slowly();
  going.press("recommend-all", "send-10");
  await going.board(boardOf(LINE_9));
  await going.board(THREE);
  await going.lands(1);
  assert.equal(missed(going).length, 1, "it was on its way");
  const later = await slowly();
  later.press("recommend-all", "send-9", "send-10");
  await later.board(boardOf(LINE_9));
  await later.lands();
  assert.deepEqual(missed(later), [CHANGED], "while it's gone");
  await later.board(THREE);
  assert.deepEqual(missed(later), [CHANGED], "and once it's back");
});
test("HQ rewording the line of a question its doc has too doesn't lose the answer on its way", async () => {
  const start = async () => {
      const page = await slowly(boardOf(LINE_9, MENU));
      menuIn();
      page.press("recommend-all");
      page.tick();
      return page;
    },
    more = boardOf(LINE_9, MENU.replace("one list", "one list / c: neither"));
  const waits = await start();
  waits.press("send-9", "send-10");
  await waits.board(more);
  await waits.lands();
  await waits.lands();
  assert.deepEqual(waits.went, ["9a", "10a"], "it still goes at its turn");
  const fails = await start();
  fails.press("send-10");
  await fails.board(more);
  await fails.lands(1);
  assert.equal(fails.why("10"), "Couldn't send to HQ: down. Your answer is still here.");
  const twice = await start();
  twice.press("send-10");
  await twice.board(more);
  twice.row("send-10");
  twice.press("send-10");
  await twice.lands();
  await settle();
  assert.deepEqual(
    [twice.went, twice.failed(), missed(twice)],
    [["10a"], [], []],
    "a second press while it goes sends nothing, and it isn't said to have failed",
  );
});
test("a lost answer is never told of under another question with its number", async () => {
  const page = await slowly();
  page.press("recommend-all", "send-9");
  await page.lands(1);
  await page.board(boardOf(LINE_10));
  await page.board(boardOf("- 9. hq: buy the domain (pick a: yes / b: no).", LINE_10));
  assert.deepEqual(
    [page.failed(), missed(page)],
    [[], ["Your 9A for \u201cSave the rule\u201d didn't go to HQ: down."]],
  );
});
test("a doc's question its session rewrote while the answer waited says so too, numbered or not", async () => {
  const q = (key, id, title) => ({ ...asking().questions[0], key, id, title });
  for (const [id, name] of [
    ["2", "2A"],
    [null, "A"],
  ]) {
    const doc = asking({ questions: [q("k1", id && "1", "Where to?"), q("k2", id, "And then?")] }),
      page = await slowly("## Needs you\n", [doc]);
    page.press("recommend-all", `send-${PICKS}-k1`, `send-${PICKS}-k2`);
    host.state.shared["tc.docs.questions"] = [
      { ...doc, questions: [doc.questions[0], q("k3", id && "3", "Who pays for it?")] },
    ];
    await page.lands();
    assert.equal(page.went.length, 1);
    assert.equal(missed(page).length, 1);
    assert.match(missed(page)[0], new RegExp(`^Your ${name} for \u201cAnd then\\?\u201d didn't go to Fix sign in: `));
  }
});
const hears = (one) => latest.answering.hear([one], latest.inbox.answers().groups);
test("an answer typed in chat is never said not to have gone, whatever its own send did", async () => {
  const doc = asking({ questions: [docQ("k1", "1", "Where to?"), docQ("k2", "2", "And then?")] }),
    chat = (id) =>
      hears({
        id,
        key: `k${id}`,
        title: id === "1" ? "Where to?" : "And then?",
        pick: "a",
        says: "One list",
        note: "",
        doc: PICKS,
        to: "t5",
        typed: "t5",
        at: Date.now(),
      });
  const waits = await slowly("## Needs you\n", [doc]);
  waits.press("recommend-all", `send-${PICKS}-k1`, `send-${PICKS}-k2`);
  chat("2");
  docsHas({ ...doc, questions: [doc.questions[0]] });
  await waits.lands();
  assert.deepEqual([waits.went, missed(waits)], [["1a"], []], "it waited");
  const goes = await slowly("## Needs you\n", [doc]);
  goes.press("recommend-all", `send-${PICKS}-k1`);
  chat("1");
  docsHas({ ...doc, questions: [doc.questions[1]] });
  await goes.lands(1);
  assert.deepEqual(missed(goes), [], "it was on its way");
  const board = await slowly();
  board.press("recommend-all", "send-9", "send-10");
  hears(typedAt(Date.now(), { pick: "a", says: "three sections" }));
  hears(typedAt(Date.now(), { id: "9", key: "board-9", title: "Save the rule", pick: "a", says: "yes" }));
  await board.board(boardOf("- 8. hq: rename it (pick a: yes)."));
  await board.lands(1);
  assert.deepEqual(missed(board), [], "on HQ's board, both");
});
test("what didn't go follows its doc to another folder, and ends once it went from there", async () => {
  const doc = asking({ questions: [docQ("k1", "1", "Where to?")] }),
    to = { ...doc, key: "/moved/picks.md", path: "/moved/picks.md" },
    page = await slowly("## Needs you\n", [doc]);
  const move = (...docs) => {
    const { [doc.key]: kept, ...rest } = host.state.shared["tc.docs.answers"];
    host.state.shared["tc.docs.answers"] = { ...rest, [to.key]: kept };
    docsHas(...docs);
  };
  page.press("recommend-all", `send-${PICKS}-k1`);
  await page.lands(1);
  move(to);
  assert.deepEqual(
    [missed(page), text(page.row("send-failed-/moved/picks.md-k1"))],
    [[], "Couldn't send to Fix sign in: down. Your answer is still here."],
  );
  page.press("send-/moved/picks.md-k1");
  await page.lands();
  assert.deepEqual([page.went, missed(page)], [["1a", "1a"], []]);

  const { say } = await import("../../shared/doc-answers.js"),
    inDocsToo = await slowly("## Needs you\n", [doc]);
  inDocsToo.press("recommend-all", `send-${PICKS}-k1`);
  await inDocsToo.lands(1);
  docsHas();
  assert.equal(missed(inDocsToo).length, 1);
  say(doc, doc.questions[0], { sent: Date.now() });
  assert.deepEqual(missed(inDocsToo), [], "sent from Docs");
  move();
  assert.deepEqual(missed(inDocsToo), [], "and still once the doc moves");
});
test("each answer that was lost has a line with its own question, and a double click dismisses one", async () => {
  const page = await slowly();
  page.press("recommend-all", "send-all");
  await page.lands(1);
  await page.board(
    boardOf("- 9. hq: buy the domain (pick a: yes / b: no).", "- 10. hq: delete the backups (pick a: yes / b: no)."),
  );
  assert.deepEqual(
    missed(page).map((says) => says.match(/\u201c(.*)\u201d/)[1]),
    ["Rename it", "Save the rule", "Menu look"],
  );
  for (const click_count of [1, 2]) page.row("dismiss-0").handlers.on_click({ click_count }, page.cx);
  assert.equal(missed(page).length, 2);
});
test("answers to a doc whose session closed on them say so over the list", async () => {
  const needs = [{ key: asking().key, path: PICKS, title: "Picks", ask: "Two picks.", at: Date.now() }],
    q = (key, id, title) => ({ ...asking().questions[0], key, id, title }),
    doc = asking({ questions: [q("k1", "1", "Where to?"), q("k2", "2", "And then?")] });
  const page = await slowly("## Needs you\n", [doc]);
  host.state.terminals = host.state.terminals.filter((k) => k.address !== hq.address);
  page.press("recommend-all", `send-${PICKS}-k1`, `send-${PICKS}-k2`);
  host.state.shared["tc.docs.questions"] = [{ ...doc, to: { address: null, name: "fix-sign-in" } }];
  host.state.shared["tc.docs.needs"] = needs;
  await page.lands(1);
  assert.deepEqual(
    [page.went, missed(page)],
    [
      ["1a"],
      [
        "Your 1A for \u201cWhere to?\u201d didn't go to Fix sign in: down. It's still in the doc.",
        "Your 2A for \u201cAnd then?\u201d didn't go to Fix sign in: down. It's still in the doc.",
      ],
    ],
  );
});
test("one that waits its turn never goes to another session than its Send named", async () => {
  const q = (key, id, title) => ({ ...asking().questions[0], key, id, title }),
    doc = asking({ questions: [q("k1", "1", "Where to?"), q("k2", "2", "And then?")] });
  const page = await slowly("## Needs you\n", [doc]);
  page.press("recommend-all", `send-${PICKS}-k1`, `send-${PICKS}-k2`);
  host.state.shared["tc.docs.questions"] = [{ ...doc, to: { address: hq.address, name: "hq" } }];
  await page.lands();
  assert.deepEqual(
    [page.went, text(page.row(`send-failed-${PICKS}-k2`))],
    [["1a"], "Couldn't send to Fix sign in: HQ asks this now. Your answer is still here."],
  );
  page.press(`send-${PICKS}-k2`);
  await page.lands();
  assert.deepEqual(page.went, ["1a", "2a"], "and goes there on a new press");

  const again = await slowly();
  again.press("recommend-all", "send-9", "send-10");
  host.state.terminals = host.state.terminals.map((k) => (k.address === hq.address ? { ...k, address: "t99" } : k));
  await again.lands();
  assert.deepEqual(
    [again.went, again.why("10")],
    [["9a"], "Couldn't send to HQ: it started again while this one waited. Your answer is still here."],
  );
});
test("a doc's question that waits its turn still goes once its session words it another way", async () => {
  const opts = [
      { letter: "a", label: "Three sections", why: "", recommended: true },
      { letter: "b", label: "One list", why: "" },
    ],
    doc = (key, title) =>
      asking({
        questions: [
          { key: "k1", id: "1", title: "Where to?", options: opts },
          { key, id: "10", title, options: opts },
        ],
      });
  const page = await slowly("## Needs you\n", [doc("k10", "Menu look")]),
    { say, answersTo } = await import("../../shared/doc-answers.js"),
    after = doc("k11", "The menu look");
  page.press("recommend-all", `send-${PICKS}-k1`, `send-${PICKS}-k10`);
  host.state.shared["tc.docs.questions"] = [after];
  say(after, { key: "k11" }, answersTo(after).said.k10); // As Docs does.
  await page.lands();
  await page.lands();
  assert.deepEqual(page.went, ["1a", "10a"]);
});
const OTHER = () => asking({ key: "~/other.md", path: "/other.md", to: { address: "t7", name: "other" } }),
  OTHERS = "/other.md-k1";
test("each send that fails says so under its own question, until that one is answered or sent again", async () => {
  const { row, cx } = await open({
      shared: { "tc.docs.needs": [], "tc.docs.questions": [OTHER()] },
      hc: async () => ({ code: 1, stdout: "", stderr: "down" }),
    }),
    failed = () => ["9", OTHERS].map((id) => Boolean(row(`send-failed-${id}`)));
  click(row("recommend-all"), cx);
  click(row("send-all"), cx);
  await settle();
  await settle();
  assert.deepEqual(failed(), [true, true]);
  for (const id of ["question-row-9", "choice-9-a"]) click(row(id), cx);
  assert.deepEqual(failed(), [false, true]);
});
test("another session's failed send doesn't hold back the one waiting for HQ", async () => {
  const waits = [],
    went = [],
    { row, cx } = await open({
      shared: { "tc.docs.needs": [], "tc.docs.questions": [OTHER()] },
      hc: (args) => {
        went.push(args[1]);
        return new Promise((resolve) => waits.push((code) => resolve({ code, stdout: "", stderr: "" })));
      },
    });
  click(row("recommend-all"), cx);
  for (const id of ["send-10", "send-9", `send-${OTHERS}`]) click(row(id), cx);
  await settle();
  assert.equal(went.length, 2);
  waits[1](1);
  await settle();
  waits[0](0);
  await settle();
  await settle();
  assert.deepEqual(
    went.map((to) => to === "t7"),
    [false, true, false],
    "HQ's second goes after its first",
  );
});
test("two questions under one number each go by their own Send", async () => {
  const {
    row,
    rows,
    cx,
    sections: { inbox },
  } = await answerHQ({
    files: {
      [BOARD]:
        "## Needs you\n- 10. hq: save the rule (pick a: yes / b: no).\n- 10. nav-menu: menu look (a, pick: three sections / b: one list).\n",
    },
  });
  click(row("recommend-all"), cx);
  click(findAll({ children: rows() }, (el) => el.elementId === "send-10")[0], cx);
  await settle();
  assert.deepEqual(
    inbox.answers().groups[0].asks.map((ask) => Boolean(inbox.answering.answer(ask).sent)),
    [true, false],
  );
});
test("a note with no pick has its Send beside it", async () => {
  const doc = asking(),
    { row, cx, sent } = await answerHQ({
      terminals: [],
      shared: {
        "tc.docs.needs": [],
        "tc.docs.questions": [doc],
        "tc.docs.answers": { [doc.key]: { said: { k1: { note: "neither, ask again" } } } },
      },
    }),
    id = `${PICKS}-k1`;
  click(row(`question-row-${id}`), cx);
  assert.ok(find(row(`own-${id}`), DOC_ID));
  latest.inbox.write(cx);
  click(row(DOC_ID), cx);
  await settle();
  assert.match(sent[0][2], /neither, ask again/);
});
// Each draw compares every question with all that's on its way. With the choices of both spelled out each time, twenty answers behind a draft
// had Herdr cut every draw off, and picks no longer showed.
test("a long line of answers waiting for your draft costs a draw nothing much", async () => {
  const many = Array.from({ length: 41 }, (_, i) => i + 1),
    files = {
      [BOARD]: `## Needs you\n${many.map((n) => `- ${n}. hq: which year does footer ${n} show? (a, pick: the first / b: this year / c: none).`).join("\n")}\n`,
    },
    { row, rows, cx } = await answerHQ({ files, hc: () => new Promise(() => {}) }),
    // What spells a choice out, counted on the way through, since a time would depend on the computer.
    spelledIn = (work) => {
      const real = String.prototype.toLowerCase;
      let times = 0;
      String.prototype.toLowerCase = function () {
        times++;
        return real.call(this);
      };
      try {
        work();
      } finally {
        String.prototype.toLowerCase = real;
      }
      return times;
    };
  rows();
  const before = spelledIn(rows);
  for (const n of many.slice(0, 20)) {
    unfold(row, String(n), cx);
    click(row(`choice-${n}-a`), cx);
    click(row(`send-${n}`), cx);
    await settle();
  }
  assert.ok(row("question-41"));
  const after = spelledIn(rows);
  assert.ok(after < before + 2000, `${after} words spelled out in a draw, and ${before} with none waiting`);
});
// Send comes up on the choice that was just clicked, where a press right after counts as the second of a double click.
const quick = (el, n, cx) => {
  el.handlers.on_click({ click_count: n }, cx);
  cx.frames();
};
const unheeded = (row, name) => text(row(`unheeded-${name}`) ?? { children: [] });
for (const [where, pick, send, opens] of [
  ["the open row", "choice-10-b", "send-10", (page) => click(page.row("question-row-10"), page.cx)],
  ["the card over a row", "choice-10-b", "send-10-card", (page) => (page.to("10"), page.onto("10"))],
  ["the heading, for all of them", "recommend-all", "send-all", () => {}],
])
  test(`a Send that comes up under the pointer on ${where} goes at the first press once it was there to see, and once only`, async (t) => {
    const page = where.startsWith("the card") ? await overRow() : await answerHQ(),
      { row, cx, sent } = page;
    t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
    opens(page);
    quick(row(pick), 1, cx);
    assert.ok(row(send));
    t.mock.timers.tick(350);
    for (const n of [2, 3, 4]) {
      if (row(send)) quick(row(send), n, cx);
      await settle();
    }
    assert.equal(sent.length, 1);
  });
test("a double or triple click on a choice picks it, sends nothing and says so, and a press after a look sends it", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const { row, cx, sent } = await answerHQ();
  click(row("question-row-10"), cx);
  quick(row("choice-10-b"), 1, cx);
  for (const n of [2, 3]) {
    row("send-10");
    t.mock.timers.tick(110);
    quick(row("send-10"), n, cx);
    await settle();
    assert.deepEqual([sent, unheeded(row, "10")], [[], "That counted as a double click. Press Send again."]);
  }
  // Right under the choices, where it's in sight, and once.
  assert.match(text(row("question-10")), /That counted as a double click\. Press Send again\..*Add a note/s);
  assert.equal(text(row("question-10")).split("double click").length, 2);
  t.mock.timers.tick(200);
  quick(row("send-10"), 4, cx);
  await settle();
  assert.deepEqual([sent.length, unheeded(row, "10")], [1, ""]);
});
// What the button said is held against what would go, and a press on a button that was drawn before something was read is no less a press.
for (const [what, change, goes] of [
  ["the box has taken the question since it was drawn", ({ inbox }) => inbox.write(), "10b"],
  [
    "its line has only small words changed",
    ({ says }) => says("menu look? (a, pick: three sections / b: one list)"),
    "10b",
  ],
  [
    "its line asks something else",
    ({ says }) => says("delete the menu? (a, pick: three sections / b: one list)"),
    null,
  ],
  ["its line has other choices", ({ says }) => says("menu look (a, pick: three sections / b: no list)"), null],
  ["another answer was picked in another window", ({ picks }) => picks("a"), null],
  ["it has a note from its doc", ({ picks }) => picks("b", "Not on phones"), null],
])
  test(`a press on Send ${goes ? "still sends" : "stops, says so, and the next one sends what's there"} when ${what}`, async () => {
    const files = { [BOARD]: board, [PICKS]: "# Picks" },
      { row, cx, sections, sent } = await answerHQ({ files }),
      { inbox } = sections;
    click(row("question-row-10"), cx);
    click(row("choice-10-b"), cx);
    const button = row("send-10");
    await change({
      inbox: { write: () => inbox.write(cx) },
      says: async (line) => {
        files[BOARD] = board.replace(/menu look [^.]*/, line);
        await sections.load(cx);
      },
      picks: (letter, note = "") => {
        const [{ ask }] = inbox
          .answers()
          .groups.flatMap(({ asks }) => asks.filter(({ id }) => id === "10").map((ask) => ({ ask })));
        inbox.answering.keep(ask, { ...inbox.answering.kept(ask), pick: letter, note });
      },
    });
    click(button, cx);
    await settle();
    if (goes) {
      assert.match(sent[0][2], new RegExp(`^${goes}`));
      return;
    }
    assert.deepEqual(sent, []);
    assert.match(unheeded(row, "10"), /^This changed just now, so nothing was sent\./);
    if (!row("send-10")) click(row("choice-10-b"), cx);
    click(row("send-10"), cx);
    await settle();
    assert.equal(sent.length, 1);
  });
for (const [what, change] of [
  ["the answer", ({ inbox }) => pickIn(inbox, "10", { pick: "a", note: "and delete the old one" })],
  [
    "the question",
    async ({ files, sections, cx }) => {
      files[BOARD] = board.replace(/menu look [^.]*/, "delete the menu? (a, pick: three sections / b: one list)");
      await sections.load(cx);
    },
  ],
])
  test(`a double click on a Send whose words were ${what}'s before it changed sends nothing, and one after a look sends what it says`, async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
    const files = { [BOARD]: board, [PICKS]: "# Picks" },
      { row, cx, sections, sent } = await answerHQ({ files });
    click(row("question-row-10"), cx);
    click(row("choice-10-b"), cx);
    const button = row("send-10");
    t.mock.timers.tick(3000);
    await change({ files, sections, cx, inbox: sections.inbox });
    quick(button, 1, cx);
    await settle();
    for (const n of [2, 3]) {
      row("send-10");
      t.mock.timers.tick(120);
      quick(row("send-10"), n, cx);
      await settle();
      assert.deepEqual(sent, []);
    }
    t.mock.timers.tick(300);
    quick(row("send-10"), 4, cx);
    await settle();
    assert.equal(sent.length, 1);
  });
test("a few quick presses on one row's Send never send the next one's", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const { row, cx, sent } = await answerHQ();
  for (const id of ["9", "10"]) {
    click(row(`question-row-${id}`), cx);
    click(row(`choice-${id}-a`), cx);
    click(row(`question-row-${id}`), cx);
  }
  assert.ok(row("send-10"));
  t.mock.timers.tick(3000);
  quick(row("send-9"), 1, cx);
  for (const n of [2, 3, 4]) {
    await settle();
    row("send-10");
    t.mock.timers.tick(150);
    quick(row("send-10"), n, cx);
  }
  await settle();
  assert.deepEqual(
    sent.map((args) => args[2].slice(0, 2)),
    ["9a"],
  );
});
test("what you type never goes to a question worded anew since its Send was drawn", async () => {
  const files = { [BOARD]: board, [PICKS]: "# Picks" },
    { row, cx, sections, sent } = await answerHQ({ files }),
    { inbox } = sections;
  unfold(row, "10", cx);
  type("yes do it", cx);
  const button = row("send-10");
  files[BOARD] = board.replace(/menu look [^.]*/, "delete the menu? (a, pick: three sections / b: one list)");
  await sections.load(cx);
  type("yes do it now", cx);
  quick(button, 1, cx);
  await settle();
  assert.deepEqual(
    [sent, inbox.unheeded.says],
    [[], "This changed just now, so nothing was sent. Look again, then press Send."],
  );
});
// A row in a view of its own draws itself again, as the pointer comes over it, with the words the list gave it.
test("a row's Send only sends what the row says, also once the row was drawn again by itself", async () => {
  const { row, cx, sections, sent } = await answerHQ({ files: { [BOARD]: board, [PICKS]: "# Picks" } }),
    { inbox } = sections,
    { apart } = inbox,
    draws = {};
  unfold(row, "10", cx);
  type("yes do it", cx);
  unfold(row, "10", cx);
  await settle();
  inbox.apart = function (t, id, draw, looks) {
    draws[id] = draw;
    return apart.call(this, t, id, draw, looks);
  };
  row("send-10");
  delete inbox.apart;
  const again = () => draws["question-10"](theme());
  assert.match(text(again()), /yes do it/);
  const [{ ask }] = inbox
    .answers()
    .groups.flatMap((group) => group.asks.map((ask) => ({ ask })))
    .filter(({ ask }) => ask.id === "10");
  sections.answering.keep(ask, { ...sections.answering.answer(ask), note: "yes do it now" }); // On Home.
  const el = again();
  assert.doesNotMatch(text(el), /do it now/);
  quick(find(el, "send-10"), 1, cx);
  await settle();
  assert.deepEqual(
    [sent, inbox.unheeded?.says],
    [[], "This changed just now, so nothing was sent. Look again, then press Send."],
  );
  click(row("send-10"), cx);
  await settle();
  assert.equal(sent.length, 1);
  assert.match(sent[0][2], /yes do it now/);
});
// The heading is drawn with the list, and each row a moment after it.
test("Send all only sends what the rows say, also before one of them has drawn what's new", async (t) => {
  const sent = [],
    { row, side, cx, later } = await moving(t, {
      hc: async (args) => (sent.push(args[2]), { code: 0, stdout: "", stderr: "" }),
    }),
    { inbox } = side,
    all = () => inbox.answers().groups.flatMap((group) => group.asks.map((ask) => ({ group, ask })));
  inbox.answering.press(
    all().map((one) => ({ ...one, letter: "a" })),
    cx,
  );
  inbox.answering.keepAll();
  for (let i = 0; i < 2; i++) (row("question-row-10"), later(100));
  const { ask } = all().find(({ ask }) => ask.id === "10"),
    screen = () => text(inbox.parts.views.get("question-10").entity.view.render(cx));
  screen();
  inbox.answering.keep(ask, { ...inbox.answering.answer(ask), note: "but not on Fridays" }); // On Home.
  const button = row("send-all");
  click(button, cx);
  await settle();
  assert.deepEqual(
    [sent, inbox.unheeded?.says],
    [[], "An answer changed just now, so nothing was sent. Look again, then press Send."],
  );
  row("send-all");
  assert.match(screen(), /Fridays/);
  later(3000);
  click(row("send-all"), cx);
  for (let i = 0; i < 6; i++) await settle();
  assert.match(sent.join(), /but not on Fridays/);
});
test("an answered question set aside while the pointer keeps its row is no part of Send all, and holds up no other", async (t) => {
  const { setAside } = await loadMod("../shared/at-rest.js"),
    sent = [],
    { row, side, cx, later } = await moving(t, {
      hc: async (args) => (sent.push(args[2]), { code: 0, stdout: "", stderr: "" }),
    }),
    { inbox } = side,
    all = () => inbox.answers().groups.flatMap((group) => group.asks.map((ask) => ({ group, ask }))),
    draws = () => {
      for (let i = 0; i < 3; i++) {
        row("inbox-list");
        later(400);
        for (const [id, own] of inbox.parts.views) if (id.startsWith("question-")) own.entity.view.render(cx);
      }
    };
  host.state.window = { visible: true, active: true };
  inbox.answering.press(
    all().map((one) => ({ ...one, letter: "a" })),
    cx,
  );
  inbox.answering.keepAll();
  draws();
  row("sheet-inbox-part").handlers.on_hover(true, cx);
  setAside(`question ${all().find(({ ask }) => ask.id === "10").ask.boardKey}`, "hq");
  draws();
  assert.ok(row("question-10"), "its row keeps its place");
  assert.equal(row("send-all"), null, "with one left, its own Send is all there is");
  click(row("send-9"), cx);
  for (let i = 0; i < 6; i++) await settle();
  assert.match(sent.join(), /^9a\b/);
  assert.doesNotMatch(sent.join(), /10a/);
});
test("a Send held up by another answer to its doc says so", async () => {
  const [one] = asking().questions,
    doc = asking({ questions: [one, { ...one, key: "k2", id: "2", title: "And out?" }] }),
    { row, cx, sections, sent } = await answerHQ({
      terminals: [],
      shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] },
    });
  click(row(`question-row-${PICKS}-k1`), cx);
  click(row(`choice-${PICKS}-k1-a`), cx);
  const button = row(DOC_ID),
    all = host.state.shared["tc.docs.answers"];
  host.state.shared["tc.docs.answers"] = {
    ...all,
    [doc.key]: {
      ...all?.[doc.key],
      sending: Date.now(),
      sendId: "page-1",
      goes: { k2: Date.now() },
      goesTo: { address: "t5", name: "x" },
    },
  };
  quick(button, 1, cx);
  await settle();
  assert.deepEqual(sent, []);
  assert.match(sections.inbox.unheeded.says, /^Another answer to this doc is still going out/);
});
// Herdr stops what runs too long, which on a busy computer is anywhere, with nothing after it run: like a write that throws here.
test("a pick outlives a save that Herdr cuts off, shows meanwhile, and goes with Send", async (t) => {
  t.after(() => (host.refuseShared = null));
  for (const from of [0, 1, 2]) {
    const { row, cx, sections, sent } = await answerHQ(),
      { inbox } = sections;
    click(row("question-row-10"), cx);
    row("choice-10-b").handlers.on_click({ click_count: 1 }, cx);
    let writes = 0;
    host.refuseShared = (key) => {
      if (key === "tc.side.answers" && writes++ === from) throw new Error("interrupted");
    };
    try {
      inbox.answering.catchUp();
    } catch {}
    host.refuseShared = null;
    assert.ok(row("send-10"), `still picked, cut off at write ${from}`);
    inbox.answering.catchUp();
    click(row("send-10"), cx);
    await settle();
    assert.equal(sent.length, 1, `cut off at write ${from}`);
    assert.match(sent[0][2], /^10b/);
  }
});
test("a word corrected after a pick goes out once, as it reads", async () => {
  const { row, cx, sent } = await answerHQ();
  unfold(row, "10", cx);
  type("please chekc it", cx);
  row("choice-10-b").handlers.on_click({ click_count: 1 }, cx);
  cx.frames();
  type("please check it", cx);
  click(row("send-10"), cx);
  await settle();
  assert.equal(sent.length, 1);
  assert.match(sent[0][2], /please check it/);
  assert.doesNotMatch(sent[0][2], /chekc/);
});
test("typed words that Herdr cuts off as they're kept are there once, however they go on", async (t) => {
  t.after(() => (host.refuseShared = null));
  for (const from of [0, 1])
    for (const then of [null, "please check it"]) {
      const { row, cx, sections } = await answerHQ(),
        { inbox } = sections;
      unfold(row, "10", cx);
      type("please chekc it", cx);
      let writes = 0;
      host.refuseShared = (key) => {
        if (key === "tc.side.answers" && writes++ === from) throw new Error("interrupted");
      };
      try {
        inbox.own.keep();
      } catch {}
      host.refuseShared = null;
      if (then) type(then, cx);
      inbox.write(cx);
      inbox.own.keep();
      const ask = inbox
          .answers()
          .groups.flatMap(({ asks }) => asks)
          .find(({ id }) => id === "10"),
        words = then ?? "please chekc it";
      assert.deepEqual([inbox.answering.answer(ask).note, ownBox(inbox).value()], [words, words], `cut at ${from}`);
      assert.deepEqual(
        host.state.shared["tc.side.answers"].wrote.map(({ note }) => note),
        [words],
      );
    }
});
test("a second pick shows and is kept while the save of the one before it is cut off again and again", async () => {
  const { row, cx, sections } = await answerHQ(),
    { answering } = sections.inbox,
    keep = answering.keep.bind(answering),
    pickOf = () =>
      answering.answer(
        sections.inbox
          .answers()
          .groups.flatMap(({ asks }) => asks)
          .find(({ id }) => id === "10"),
      ).pick;
  click(row("question-row-10"), cx);
  answering.keep = () => {
    throw new Error("interrupted");
  };
  const press = (letter) => {
    try {
      row(`choice-10-${letter}`).handlers.on_click({ click_count: 1 }, cx);
      cx.frames();
    } catch {}
  };
  press("b");
  assert.equal(pickOf(), "b");
  press("a");
  assert.equal(pickOf(), "a");
  answering.keep = keep;
  answering.catchUp();
  assert.equal(pickOf(), "a", "and it's the one that's kept");
});
test("a pick outlives its doc's page starting to send another answer before it's kept", async () => {
  const [one] = asking().questions,
    doc = asking({ questions: [one, { ...one, key: "k2", id: "2", title: "And out?" }] }),
    { row, cx, sections } = await answerHQ({
      terminals: [],
      shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] },
    }),
    KEPT = "tc.docs.answers";
  click(row(`question-row-${PICKS}-k1`), cx);
  row(`choice-${PICKS}-k1-a`).handlers.on_click({ click_count: 1 }, cx);
  host.state.shared[KEPT] = {
    [doc.key]: { said: {}, sending: Date.now(), sendId: "page-1", goes: { k2: Date.now() } },
  };
  sections.inbox.answering.catchUp();
  assert.ok(row(DOC_ID), "it still shows as picked");
  host.state.shared[KEPT] = { [doc.key]: { said: {} } };
  sections.inbox.answering.catchUp();
  assert.equal(host.state.shared[KEPT][doc.key].said.k1.pick, "a");
});
test("a board with a doc the Docs page doesn't have isn't read twice", async () => {
  const files = { [BOARD]: board.replace("~/.claude/plans/picks.md", "~/notes/x.md"), [PICKS]: "# Picks" },
    { sections } = await answerHQ({ files });
  assert.notEqual(files[BOARD], board);
  assert.equal(sections.inbox.lacksAny(files[BOARD]), false);
});
test("a pick in a card shows in the card's own draw, before the list's and before it's kept", async (t) => {
  const { row, side, cx, later } = await moving(t),
    { inbox } = side,
    waits = [];
  inbox.onList = (press) => waits.push(press);
  row("question-row-10");
  const own = () => inbox.parts.views.get("question-10");
  inbox.cards.on = "question-10";
  inbox.cards.warm = true;
  row("question-row-10");
  const kept = () => JSON.stringify(host.state.shared["tc.side.answers"] ?? null),
    was = kept(),
    card = () => own().entity.view.render(cx);
  find(card(), "choice-10-b").handlers.on_click({ click_count: 1 }, cx);
  assert.ok(find(card(), "send-10-card"), "with nothing of the list run or drawn");
  assert.equal(kept(), was);
  for (const press of waits.splice(0)) press(cx);
  later(NEXT);
  assert.notEqual(kept(), was);
});
test("a pick outlives a board that's read halfway through a save", async () => {
  const cut = board.slice(0, board.indexOf("menu look") + 9); // The line is there, without its choices.
  for (const half of ["", cut, "## Needs you\n- 9. hq: save the rule (pick a: yes).\n", null]) {
    const files = { [BOARD]: board, [PICKS]: "# Picks" },
      reads = [],
      { row, cx, sections, sent } = await answerHQ({
        files,
        readTextFile: async (path) => (path === BOARD && reads.length ? reads.shift() : (files[path] ?? null)),
      });
    click(row("question-row-10"), cx);
    click(row("choice-10-b"), cx);
    reads.push(half);
    await sections.load(cx);
    click(row("send-10"), cx);
    await settle();
    assert.equal(sent.length, 1, JSON.stringify(half));
    files[BOARD] = GONE;
    await sections.load(cx);
    assert.equal(asked("10"), undefined, "one that's really gone goes");
  }
});
// Presses at any pace, mixed with HQ writing its board, answers from elsewhere and draws that come late: what a Send said is what goes, once, and
// one that sends nothing says why.
test("whatever is written meanwhile, a press on Send sends what it said, once, or says why not", async (t) => {
  oneCopy(t);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  for (let run = 1; run <= 60; run++) {
    let seed = run * 7919;
    const next = () => {
        seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) | 0;
        return ((seed ^ (seed >>> 13)) >>> 0) / 2 ** 32;
      },
      any = (all) => all[Math.floor(next() * all.length)];
    let step = 0,
      line = "menu look (a, pick: three sections / b: one list)";
    const files = {},
      write = () => {
        files[BOARD] =
          `## Needs you\n- 9. hq: save the rule (pick a: yes).\n- 10. nav-menu: ${line}.\n\n## Working\n- step ${++step}\n`;
      };
    write();
    const { row, cx, sections, sent } = await answerHQ({ files }),
      { inbox } = sections,
      ten = () =>
        inbox
          .answers()
          .groups.flatMap(({ asks }) => asks)
          .find(({ id }) => id === "10"),
      answer = () => inbox.answering.answer(ten());
    click(row("question-row-10"), cx);
    const log = [];
    let count = 0,
      at = -Infinity,
      drawn = null,
      said = null,
      seen = 0; // Since when the Send on screen says that.
    const look = () => {
        drawn = { a: row("choice-10-a"), b: row("choice-10-b"), send: row("send-10") };
        const says = drawn.send ? `${inbox.answering.answer(ten()).pick} ${ten().title}` : null;
        if (says !== said?.says) {
          said = { says, pick: answer().pick };
          seen = Date.now();
        }
      },
      // As Windows counts them, all at one spot.
      press = () => {
        count = Date.now() - at < 500 ? count + 1 : 1;
        at = Date.now();
        return { click_count: count };
      };
    const does = {
      pick: async () => {
        const letter = any(["a", "b"]);
        const pressed = press();
        drawn[letter].handlers.on_click(pressed, cx);
        if (pressed.click_count > 1) return;
        said = null; // Whatever it was before, it's new to you from here.
        look();
      },
      send: async () => {
        if (!drawn.send) return;
        const was = sent.length,
          before = inbox.turnedDown ?? 0,
          gone = Boolean(answer().sent) || inbox.answering.holds(inbox.answers().groups[0], ten());
        const pressed = press(),
          saw = Date.now() - seen,
          { pick } = said;
        drawn.send.handlers.on_click(pressed, cx);
        cx.frames();
        await settle();
        await settle();
        const went = sent.slice(was).map((args) => args[2].slice(0, 3));
        if (gone) assert.deepEqual(went, [], `${run}: sent twice after ${log.join(" ")}`);
        else if ((inbox.turnedDown ?? 0) > before) assert.deepEqual(went, [], `${run}: ${log.join(" ")}`);
        else {
          assert.deepEqual(went, [`10${pick}`], `${run}: neither sent nor said after ${log.join(" ")}`);
          if (pressed.click_count > 1)
            assert.ok(saw >= 280, `${run}: sent after ${saw} ms on screen, ${log.join(" ")}`);
        }
      },
      wait: async () => {
        t.mock.timers.tick(any([20, 120, 300, 700]));
      },
      write: async () => {
        write();
        await sections.load(cx);
      },
      reword: async () => {
        line = any([
          "menu look (a, pick: three sections / b: one list)",
          "menu look? (a, pick: three sections / b: one list)",
          "which menu (a, pick: three sections / b: one list)",
        ]);
        write();
        await sections.load(cx);
      },
      elsewhere: async () => {
        const { answering } = inbox,
          kept = answering.kept(ten());
        if (!kept.sent) answering.keep(ten(), { ...kept, pick: any(["a", "b"]) });
      },
      draw: async () => look(),
      frames: async () => cx.frames(),
    };
    look();
    for (let i = 0; i < 25 && ten() && !sent.length; i++) {
      const what = any([
        "pick",
        "pick",
        "send",
        "send",
        "send",
        "wait",
        "wait",
        "write",
        "reword",
        "elsewhere",
        "draw",
        "draw",
        "frames",
      ]);
      log.push(what);
      await does[what]();
      if (!sent.length && !inbox.answering.opened && row("question-row-10")) click(row("question-row-10"), cx);
    }
    for (let i = 0; i < 2 && drawn.send; i++) if (ten()) await does.send();
    assert.ok(sent.length <= 1, `${run}: ${log.join(" ")}`);
  }
});
async function partAt(part, width, on, zoom = 1, more = {}) {
  host.reset({
    ...more,
    props: { part },
    window: on,
    settings: { font_size: 14, zoom },
    layout: { id: "root", traffic_lights: [15, 19], children: [{ id: "sidebar", size: { px: width } }] },
  });
  const { default: SheetSide } = await loadMod("tc-side/main.js"),
    side = new SheetSide(),
    cx = {
      new: (View, props) => nested(View, props, cx),
      focus_handle,
      timer: { every() {}, after() {} },
      notify() {},
      spawn() {},
    };
  side.init(null, cx);
  return side.render(cx);
}
const WINDOWS = { platform: "windows", titlebar: "none", fullscreen: false, visible: true };
const PAGE_BUTTONS = ["home", "agents", "docs", "activity"].map((page) => `page-${page}`);
test("Tab stops at each of the four pages, where its button is, and Enter or Space opens it", async () => {
  const top = await partAt("top", 392, WINDOWS),
    cx = { stop_propagation() {}, notify() {} },
    stops = PAGE_BUTTONS.map((id) => find(top, `${id}-stop`));
  assert.deepEqual(
    stops.map((el) => [style(el, "tab_index"), style(el, "left"), style(el, "w")]),
    PAGE_BUTTONS.map((id) => [0, style(find(top, id), "left"), style(find(top, id), "w")]),
  );
  const pressed = (key, more = {}) => {
    saidNow["tc.docs.open"] = null;
    stops[1].handlers.on_key_down({ key, ...more }, cx);
    return saidNow["tc.docs.open"]?.page ?? null;
  };
  // No press of the mouse on a button gets to the stop under it, which would take the keyboard from a terminal.
  for (const button of ["left", "right", "middle"]) {
    let held = 0;
    find(top, "page-docs").handlers.on_mouse_down(button, {
      stop_propagation() {
        held++;
      },
    });
    assert.equal(held, 1, button);
  }
  const docs = find(await partAt("top", 392, WINDOWS, 1, { shared: { "tc.docs.unread": 3 } }), "page-docs-stop");
  assert.equal(style(docs, "accessibility_label"), "Docs, 3 unread docs");
  assert.deepEqual(
    [pressed("enter"), pressed("space"), pressed("a"), pressed("enter", { is_held: true })],
    ["agents", "agents", null, null],
  );
});
test("with nothing to answer, one line says so, in green only when nothing anywhere needs you", async () => {
  const none = {
      terminals: [],
      agents: [],
      shared: {},
      files: {},
      localStorage: { pipeline: JSON.stringify({ folders: {}, repos: {} }) },
    },
    check = (el) => findAll(el, (n) => n.kind === "svg").map((n) => [n.arg, style(n, "text_color")]);
  const { ids, row, cx } = await open(none);
  assert.equal(cx.redraws, 2, "drawn again once that's known, and once the log is read");
  assert.deepEqual(ids(), EMPTY);
  // A heading as every other has one, with the check at its end and what that means on resting there.
  assert.equal(text(row("section-answer")), "Inbox");
  assert.deepEqual(check(row("section-answer")), [
    ["mods/tc-side/tray.svg", theme().foreground],
    ["mods/tc-side/check-bold.svg", theme().finished],
  ]);
  assert.ok(find(row("section-answer"), "inbox-clear"));
  assert.equal(row("section-answer").handlers.on_click, undefined, "there is nothing to fold");

  const { row: starting } = await open({ ...none, machines: [{ name: null, layout: "loading" }] });
  assert.deepEqual(
    [text(starting("section-answer")), check(starting("section-answer"))],
    ["Inbox", [["mods/tc-side/tray.svg", theme().foreground]]],
  );
});
test("with nothing to answer and an agent stopped on you, Inbox says which, beside a red dot, and a click goes to it", async () => {
  const agent = (address, name) => ({
    address,
    name,
    status: "blocked",
    program: claude,
    state: "live",
    pane: `p-${address}`,
  });
  const at = (...agents) => open({ terminals: agents, agents, shared: {}, files: {} });
  const dots = (el) => findAll(el, (n) => style(n, "bg") === theme().needs && style(n, "size") === 8).length;
  const one = await at(agent("t9", "nav-menu"));
  assert.equal(text(one.row("section-answer")), "InboxNav menu needs you");
  assert.equal(dots(one.row("section-answer")), 1);
  click(one.row("section-answer"), one.cx);
  assert.deepEqual(host.ran.at(-1), ["pane.focus", { pane: "p-t9" }]);

  const asks = await at({ ...agent("t9", "nav-menu"), report: { msg: "Push it to main?" } });
  assert.equal(
    text(asks.row("section-answer")),
    "InboxNav menu: Push it to main?",
    "and what it wants, once it has said",
  );
  assert.equal(asks.sections.inbox.forHome().items[0].command, undefined);
  const command = 'node reports.mjs "a  b"';
  const approval = await at({ ...agent("t9", "nav-menu"), report: { msg: `approve Bash: ${command}` } });
  assert.equal(approval.sections.inbox.forHome().items[0].command, command);

  // More than one have a row each, as everything else in Inbox does.
  const two = await at(
    { ...agent("t8", "csv"), program: { ...claude, icon: "claude.svg" }, report: { msg: "Which name?" } },
    agent("t9", "nav-menu"),
  );
  assert.equal(text(two.row("section-answer")), "Inbox2");
  assert.deepEqual([text(two.row("stopped-t8")), text(two.row("stopped-t9"))], ["CSVWhich name?", "Nav menuNeeds you"]);
  // Its own icon stands before both lines, so its name starts where what it says does.
  const [mark, words] = kids(two.row("stopped-t8"));
  assert.ok(find(mark, "app-stopped-t8"));
  assert.equal(find(words, "app-stopped-t8"), null);
  assert.ok(
    findAll(two.row("stopped-t8"), (el) => text(el) === "Which name?" && style(el, "text_color") === theme().muted)
      .length,
    "in ordinary words",
  );
  assert.deepEqual(
    ["section-answer", "stopped-t8", "stopped-t9"].map((id) => dots(two.row(id))),
    [1, 0, 0],
    "one dot says it for all of them",
  );
  click(two.row("stopped-t8"), two.cx);
  assert.deepEqual(host.ran.at(-1), ["pane.focus", { pane: "p-t8" }]);

  // Not known to be clear otherwise, and still true.
  const unread = await open({
    terminals: [hq, agent("t9", "nav-menu")],
    agents: [agent("t9", "nav-menu")],
    shared: {},
    files: {},
  });
  assert.equal(text(unread.row("section-answer")), "InboxNav menu needs you");
});
test("a click on a section's heading folds it to its count, and the choice is kept", async () => {
  const { ids, row, cx } = await open();

  click(row("section-answer"), cx);

  assert.deepEqual(ids(), ["section-answer"]);
  assert.equal(text(row("section-answer")), "Inbox3Save the rule", "with what has waited at the top");
  assert.equal((await panel(cx, false)).rows(theme(), 362).length, 1);
});
// The Inbox looks once it has read the log of the day, which on a busy computer can come after all that a test does.
const looks = (inbox, cx) => {
  inbox.today ??= [];
  inbox.lookAtPicks(cx);
};
test("a folded Inbox opens again only for something that wasn't in it when you folded it", async () => {
  const { ids, row, cx, sections } = await open(),
    { inbox } = sections,
    needs = () => host.state.shared["tc.docs.needs"],
    isShut = () => ids().length === 1,
    look = () => looks(inbox, cx);
  look();
  click(row("section-answer"), cx);
  look();
  assert.ok(isShut(), "what was in it is no news");
  const was = needs();
  host.state.shared["tc.docs.needs"] = was.slice(1);
  look();
  assert.ok(isShut(), "nor is one that has gone");

  host.state.shared["tc.docs.needs"] = [
    { ...was[0], path: `${was[0].path}.new.md`, title: "Another one" },
    ...was.slice(1),
  ];
  // The pointer is on it.
  inbox.split.still.over.add("inbox");
  look();
  assert.ok(isShut(), "not under the pointer");
  inbox.split.still.over.clear();
  look();
  assert.ok(!isShut());
});
test("a folded Inbox opens again for each new question of a doc, whatever its number, with HQ open or closed", async () => {
  const [one] = asking().questions,
    round = (...questions) =>
      (host.state.shared["tc.docs.questions"] = [
        asking({ key: "~/other.md", path: "/other.md", to: { address: "t7", name: "other" }, questions }),
      ]);
  for (const [why, before, after] of [
    [
      "a second one with no number",
      [{ ...one, id: null }],
      [
        { ...one, id: null },
        { ...one, id: null, key: "k2" },
      ],
    ],
    ["the next round, under the same number", [one], [{ ...one, key: "k2" }]],
  ])
    for (const state of [{}, { terminals: [] }]) {
      const { ids, row, cx, sections } = await open({ ...state, shared: { "tc.docs.needs": [] } }),
        look = () => looks(sections.inbox, cx);
      round(...before);
      look();
      click(row("section-answer"), cx);
      look();
      assert.equal(ids().length, 1, "what was in it is no news");
      round(...after);
      look();
      assert.ok(ids().length > 1, `${why}, ${state.terminals ? "without" : "with"} HQ`);
    }
});
test("a folded Inbox stays shut when HQ takes up a question a doc already asked, and when HQ lets go of it again", async () => {
  const files = { [BOARD]: "## Needs you\n", [PICKS]: "# Picks" },
    round = asking({ questions: [{ ...asking().questions[0], id: "10", title: "Menu look" }] }),
    page = await open({ files, shared: { "tc.docs.needs": [], "tc.docs.questions": [round] } }),
    { ids, row, cx, sections } = page,
    look = () => looks(sections.inbox, cx),
    ofHq = () => sections.inbox.answers().waiting.map(({ boardKey }) => Boolean(boardKey));
  look();
  assert.deepEqual(ofHq(), [false]);
  click(row("section-answer"), cx);
  for (const asks of [true, false, true]) {
    await turn(page, files, asks ? lines(`10. ${MENU_LINE}. In ~/.claude/plans/picks.md`) : "## Needs you\n");
    assert.deepEqual(ofHq(), [asks]);
    look();
    assert.equal(ids().length, 1, asks ? "HQ has it" : "only the doc asks");
  }
  await turn(
    page,
    files,
    lines(`10. ${MENU_LINE}. In ~/.claude/plans/picks.md.`, "11. hq: save the rule (pick a: yes)."),
  );
  look();
  assert.ok(ids().length > 1, "a new one beside it still opens it");
});
// A whole part of the sidebar, as the layout draws it, at a width.
// Which way each arrow in `el` points.
const arrowsOf = (el) => icons(el).filter((icon) => icon.startsWith("chevron"));
async function inboxChange(width) {
  const page = await sidebar(width, { window: { visible: true, active: true } }, "inbox");
  host.state.shared["tc.changed"] = {
    inbox: [{ key: `1-${Date.now()}`, number: 1, title: "Send is instant", more: "Undo stays for seven seconds." }],
  };
  return { ...page, at: (id) => find(page.draw(), id) };
}
test("the folded Inbox change sits in the cell's corner with the count's fill", async () => {
  const { at } = await inboxChange(48);
  const ring = kids(at("changed-inbox-rail"))[0];
  assert.equal(style(ring, "bg"), style(at("answer-count"), "bg"));
  assert.ok(style(at("changed-inbox-rail"), "w") <= 12, "the count keeps the middle of the cell");
});
for (const pinned of [false, true])
  test(`the Inbox rail dot stays usable after resting on the ${pinned ? "pinned" : "pointed-at"} list`, async () => {
    const { side, cx, at } = await inboxChange(48);
    if (pinned) at("answer-count").handlers.on_click({}, cx);
    else {
      at("row-answer-peek").handlers.on_hover(true, cx);
      side.inbox.peeks.warm = side.inbox.peeks.up = true;
    }
    assert.ok(at("answer-card-inside"));
    const dot = at("changed-inbox-rail-popover");
    assert.equal(at("changed-inbox"), null);
    dot.handlers.on_open_change(true, cx);
    assert.match(text(at("changed-card")), /Undo stays/);
    assert.ok(at("changed-card"), "still open on the next draw");
    at("changed-inbox-rail-popover").handlers.on_open_change(false, cx);
    assert.equal(at("changed-card"), null);
    if (pinned) {
      at("answer-card").handlers.on_open_change(false, cx);
      assert.equal(at("answer-card-inside"), null);
    }
  });
test("the Spaces rail dot keeps its card across draws and dismisses it", async () => {
  const { side, cx, draw } = await sidebar(
    48,
    {
      spaces: [
        { id: "s1", name: "app", tabs: [] },
        { id: "s2", name: "shop", tabs: [] },
      ],
    },
    "spaces",
  );
  host.state.shared["tc.changed"] = { spaces: [{ key: "s", number: 2, title: "Space names" }] };
  const at = (id) => find(draw(), id);
  assert.ok(at("changed-spaces-rail"));
  for (const inbox of [0, 33]) {
    side.split.inbox = inbox;
    const sheet = at("sheet-spaces-part"),
      corner = kids(sheet).find((el) => find(el, "changed-spaces-rail")),
      hit = find(corner, "changed-spaces-rail");
    assert.ok(
      style(corner, inbox ? "top" : "bottom") + (style(hit, "h") ?? style(hit, "size")) <=
        style(sheet, inbox ? "pt" : "pb"),
      "the whole target stays in the gap, whichever tile is scrolled there",
    );
  }
  at("changed-spaces-rail-popover").handlers.on_open_change(true, cx);
  assert.match(text(at("changed-card")), /Space names/);
  assert.ok(at("changed-card"));
  at("changed-spaces-rail-popover").handlers.on_open_change(false, cx);
  assert.equal(at("changed-card"), null);
});
test("folding with a change open leaves the next Inbox list free of its card", async () => {
  const { side, cx, draw, at } = await inboxChange(480);
  at("changed-inbox-popover").handlers.on_open_change(true, cx);
  host.state.sidebarWidth = 48;
  draw();
  at("row-answer-peek").handlers.on_hover(true, cx);
  side.inbox.peeks.warm = side.inbox.peeks.up = true;
  assert.ok(at("changed-inbox-rail"));
  assert.equal(at("changed-inbox"), null);
  assert.equal(Boolean(at("changed-card")), false);
});
test("folded, the sidebar keeps the count of what waits on you, and a screen reader hears the first few", async () => {
  const { draw } = await sidebar(44, {}, "inbox");

  const count = find(draw(), "answer-count");
  assert.equal(text(count), "3");
  assert.equal(style(count, "accessibility_label"), "Inbox: Save the rule, Menu look, Audit");
  assert.equal(find(draw(), "answer-clear"), null);
});
test("a decision in another project alone leaves the folded check free to unfold", async () => {
  const { draw } = await sidebar(
    48,
    {
      files: { [BOARD]: "## Needs you\n- **2.** nav (live now): nav look? a (pick) one / b two.\n" },
      shared: {
        "tc.projects": { active: ["app", "shop"], of: {}, names: { nav: "app" }, spaces: {} },
        "tc.projects.only": "shop",
      },
    },
    "inbox",
  );
  assert.ok(find(draw(), "answer-clear"));
  assert.equal(Boolean(find(draw(), "row-answer-peek")), false);
  host.state.shared["tc.projects.only"] = "app";
  assert.ok(find(draw(), "row-answer-peek"));
});
test("folding keeps the Inbox's warning, never a check or silence", async () => {
  for (const state of [
    { files: {}, shared: {} },
    { files: { [BOARD]: "## Needs you\n" }, shared: { "tc.marks": { t1: "wrong" } } },
    { terminals: [], shared: {} },
  ]) {
    const { draw } = await sidebar(480, state, "inbox");
    const heading = text(find(draw(), "section-answer"));
    host.state.sidebarWidth = 48;
    assert.equal(find(draw(), "answer-clear"), null);
    assert.equal(find(draw(), "rail-inbox")?.tip, heading.slice("Inbox".length), heading);
  }
});
test("the folded count opens what waits on you beside it, at the first question left, to answer there", async () => {
  const sent = [],
    { cx, draw } = await sidebar(
      48,
      {
        hc: async (args) => {
          sent.push(args);
          return { code: 0, stdout: "", stderr: "" };
        },
        localStorage: { "answer.folded": "true" },
      },
      "inbox",
    ),
    at = (id) => find(draw(), id);
  assert.equal(at("question-9"), null);
  at("answer-count").handlers.on_click({}, cx);
  assert.ok(at("choice-9-a"), "the first is open");
  assert.equal(at("choice-10-a"), null);
  click(at("choice-9-a"), cx);
  click(at("send-9"), cx);
  await settle();
  assert.equal(sent.length, 1);
  assert.equal(text(at("answer-count")), "2");

  // What goes to a doc leaves nothing over it.
  click(at(`needs-${needs[1].path}`), cx);
  assert.equal(host.ran.at(-1)[0], `tc-docs.read=${needs[1].path}`);
  assert.equal(at("answer-card-inside"), null);
  assert.equal(style(at("answer-count"), "accessibility_label"), "Inbox: Menu look, Audit");
});
test("folded, pointing at the count opens the same list without the keyboard, and each row there has its card", async () => {
  const { side, cx, tick, draw } = await sidebar(48, {}, "inbox"),
    { inbox } = side,
    at = (id) => find(draw(), id);
  let focused = 0;
  inbox.card.handle.focus = () => focused++;
  inbox.card.handle.is_focused = () => false;
  at("row-answer-peek").handlers.on_hover(true, cx);
  assert.equal(at("answer-card-inside"), null, "nothing is built before it's up");
  inbox.peeks.warm = inbox.peeks.up = true;
  assert.ok(at("answer-card-inside"));
  assert.equal(at("choice-9-a"), null, "no question is opened for you");
  tick();
  tick();
  assert.ok(at("answer-card-inside"));
  assert.equal(focused, 0);
  const id = `needs-${needs[1].path}`;
  at(`row-${id}`).handlers.on_hover(true, cx);
  inbox.cards.warm = true;
  assert.ok(at(`${id}-inside`));
  assert.equal(inbox.cards.holder, inbox.peeks);
  // A press has it stay, with the keyboard in it.
  at("answer-count").handlers.on_click({}, cx);
  assert.ok(at("answer-card-inside"));
  assert.deepEqual([inbox.card.peek, inbox.peeks.on, inbox.cards.holder], [false, null, null]);
  at("answer-card").handlers.on_open_change(false, cx);
  assert.equal(at("answer-card-inside"), null);
});
// The Inbox pressed open with the pointer on the card of one of its rows, or only pointed at.
async function boxed(pressed, state = {}) {
  const page = await sidebar(48, state, "inbox"),
    { inbox } = page.side,
    at = (id) => find(page.draw(), id),
    had = { focused: false, times: 0 };
  Object.assign(inbox.card.handle, {
    focus: () => {
      had.focused = true;
      had.times++;
    },
    is_focused: () => had.focused,
  });
  at("row-answer-peek").handlers.on_hover(true, page.cx);
  inbox.peeks.warm = inbox.peeks.up = true;
  page.draw();
  if (pressed) at("answer-count").handlers.on_click({}, page.cx);
  return { ...page, inbox, at, had };
}
for (const pressed of [false, true])
  test(`folded Inbox keeps its preview while ${pressed ? "Escape is pressed on its trigger" : "moving onto it from a hover"}`, async () => {
    const { at, cx, draw, had, inbox, tick } = await boxed(pressed);
    had.focused = true;
    const waits = [];
    let now = 0;
    const context = {
      ...cx,
      timer: {
        ...cx.timer,
        after(ms, fn) {
          waits.push({ at: now + ms, fn });
          return { cancel() {} };
        },
      },
    };
    const pass = (ms) => {
      const until = now + ms;
      while (waits.length) {
        waits.sort((a, b) => a.at - b.at);
        if (waits[0].at > until) break;
        const event = waits.shift();
        now = event.at;
        event.fn(context);
        draw();
      }
      now = until;
    };
    at("answer-card-inside").handlers.on_hover(true, context);
    if (!pressed) at("row-answer-peek").handlers.on_hover(false, context);
    const button = () => at("recommend-all")?.tipLayer;
    button().handlers.on_mouse_move(
      { position: { x: 10, y: 10 }, bounds: { x: 0, y: 0, width: 80, height: 20 } },
      context,
    );
    pass(700);
    const preview = () => find(button(), "recommend-all-tip-over");
    assert.ok(preview());
    if (pressed) {
      at("answer-card").handlers.on_open_change(false, context);
      pass(50);
      assert.ok(inbox.card.open);
      assert.ok(!preview());
    } else {
      preview().handlers.on_hover(true, context);
      button().handlers.on_hover(false, context);
      at("answer-card-inside").handlers.on_hover(false, context);
      preview().handlers["on_mouse_down left"]({}, context);
      pass(1000);
      tick();
      assert.ok(at("answer-card-inside"));
      assert.ok(preview());
    }
  });
test("pressing a preview directly over folded Inbox keeps it open and returns focus", async () => {
  const { cx, tick, inbox, at, had, side } = await boxed(true);
  had.focused = true;
  tick();
  const tips = side.motion.tips;
  const { div } = await import("gpui-kit");
  tips.prepare();
  tips.group.shows = tips;
  const face = tips.preview.preview("recommend-all", null, div(), tips);
  face.handlers.on_hover(true, cx);
  const waits = [],
    context = { ...cx, timer: { after: (_ms, fn) => waits.push(fn) } };
  at("answer-card").handlers.on_open_change(false, context);
  face.handlers["on_mouse_down left"]({}, cx);
  waits.shift()(cx);
  face.handlers["on_mouse_up left"]({}, cx);
  assert.ok(tips.activePreview);
  assert.ok(inbox.card.open);
  had.focused = false;
  had.times = 0;
  tick();
  assert.equal(had.times, 1);
  at("answer-card").handlers.on_open_change(false, context);
  waits.shift()(cx);
  assert.equal(tips.activePreview, null, "Escape after the press dismisses only the preview");
  assert.ok(inbox.card.open);
});
test("the open Inbox gets the keyboard back once after a press in a row's card, and closes once something else has it", async () => {
  const { cx, tick, inbox, at, had } = await boxed(true),
    id = `needs-${needs[1].path}`;
  had.focused = true;
  tick();
  at(`row-${id}`).handlers.on_hover(true, cx);
  inbox.cards.warm = true;
  at(`${id}-inside`).handlers.on_hover(true, cx);
  inbox.cards.took = true; // As a press there does.
  had.focused = false;
  had.times = 0;
  tick();
  assert.equal(had.times, 1);
  had.focused = false; // Another tab has it now, with the pointer where it was.
  for (let i = 0; i < 3; i++) tick();
  assert.equal(had.times, 1);
  assert.equal(at("answer-card-inside"), null);
});
test("unfolding with the Inbox pointed at leaves nothing of that behind", async () => {
  const { draw, inbox } = await boxed(false);
  assert.equal(inbox.cards.holder, inbox.peeks);
  host.state.sidebarWidth = 362;
  draw();
  assert.deepEqual([inbox.peeks.on, inbox.peeks.warm, inbox.cards.holder], [null, false, null]);
});
test("a press in the Inbox that's only pointed at leaves the keyboard where it was", async () => {
  const { at, inbox } = await boxed(false);
  assert.equal(style(at("answer-card-inside"), "track_focus"), undefined);
  inbox.showCard(true, { notify() {}, timer: { after() {} } });
  assert.equal(style(at("answer-card-inside"), "track_focus"), inbox.card.handle);
});
test("an idea in the log never counts in the Inbox", () =>
  atNoon(async () => {
    const { side } = await sidebar(
      420,
      {
        terminals: [],
        agents: [],
        shared: {},
        ...logged([
          { id: "idea-1", kind: undefined, idea: "open", title: "Sort the shelves", more: "One trip" },
          {
            id: "ask-1",
            kind: undefined,
            ask: "needs-you",
            asked: new Date(NOW - 60000).toISOString(),
            title: "Pick the paint",
            more: "Blue or green?",
          },
        ]),
      },
      "inbox",
    );
    // Its own look at the log comes a few turns after the board. Until then it has what the page before it had saved, if that was in time.
    for (let i = 0; i < 1000 && !side.inbox.knows; i++) await new Promise((done) => setImmediate(done));
    assert.ok(side.inbox.knows, "the log was read");
    const { open, requests } = side.inbox.answers();
    assert.deepEqual([open, requests.map(({ title }) => title)], [0, ["Pick the paint"]]);
  }));
test("a line parts each section from the one over it, and never the groups inside one", async () => {
  const drawn = (draw) => findAll(draw(), (el) => style(el, "h") === 1 && style(el, "bg") === theme().border).length;
  const { draw } = await sidebar(480, UNDER),
    sections = kids(find(draw(), "sheet-agents")).filter((el) => /^section-/.test(el.elementId ?? ""));
  assert.equal(sections.length, 2);
  assert.equal(drawn(draw), 2);
  // With no gaps the Inbox has one over it too, which goes on from the pane beside it.
  for (const gaps of [true, false]) {
    const page = await sidebar(480, UNDER, "inbox");
    host.state.layoutOptions = { pane_gaps: gaps };
    assert.equal(drawn(page.draw), gaps ? 1 : 2, gaps ? "gaps" : "no gaps");
  }
});
test("the held heading keeps the line of the section that's coming in, right to where the strip ends", async () => {
  const { headingAt, TOP } = await loadMod("tc-side/top-heading.js"),
    spots = [
      { id: "agents", at: 0 },
      { id: "cloud", at: 300 },
    ],
    line = (y) => headingAt(spots, y).line;
  assert.deepEqual(
    [line(0), line(200), line(300 - TOP), line(290), line(300), line(400)],
    [false, false, true, true, false, false],
  );
});
test("a press on what the held heading covers opens no row", async () => {
  const { lay } = await short(300),
    press = (y, at) => {
      let stopped = false;
      find(lay({ y }), "sheet-agents-top-cover").handlers.on_mouse_down(
        { local_position: { x: 40, y: at } },
        {
          stop_propagation() {
            stopped = true;
          },
        },
      );
      return stopped;
    };
  assert.deepEqual([press(0, 1), press(3, 1), press(3, 5), press(60, 5)], [false, true, false, true]);
});
test("a list that goes on over its held heading fades there, also where the light over a short Inbox reaches it", async () => {
  const { side, draw } = await sidebar(480, UNDER);
  Object.assign(side.scroll, {
    viewport_size: () => ({ width: 480, height: 400 }),
    content_size: () => ({ width: 480, height: 900 }),
    offset: () => ({ x: 0, y: 40 }),
  });
  for (const light of [0, 96]) {
    Object.assign(side.split, { light, inbox: 46, spaces: 0 });
    const [more] = findAll(draw(), (el) => el.arg?.id === "sheet-agents-more");
    assert.ok(
      findAll(more, (el) => style(el, "top") === 0 && style(el, "h")).length,
      `with the light ${light} px down`,
    );
  }
});
test("a heading over the list can still be drawn once the last of its rows is gone", async () => {
  const at = Date.now(),
    push = {
      sha: "abc",
      branch: "x",
      state: "failed",
      title: "T",
      url: "https://ci/1",
      at: at - 1000,
      pushed: at - 2000,
    },
    folder = {
      checkout: "/code/nav",
      repo: "/code/.git",
      branch: "main",
      added: null,
      removed: null,
      ahead: 0,
      made: [],
    };
  const { side, lay } = await short(300, {
    ...only("activity"),
    localStorage: {
      pipeline: JSON.stringify({
        folders: { "/code/nav": folder },
        repos: { "/code/.git": { pushes: [push], prs: [], merged: [] } },
      }),
    },
  });
  lay();
  const draw = () => text(side.sections.faces.get("pushes").draw(false, theme())),
    was = draw(),
    real = Date.now;
  assert.match(was, /^Failed1$/);
  try {
    Date.now = () => at + 1000 * HOUR * 60_000;
    side.agents.tabMarks();
    assert.equal(side.sections.groups().length, 0);
    assert.equal(draw(), was);
  } finally {
    Date.now = real;
  }
});
test("as Agents opens the footer keeps headings before the next height arrives", async () => {
  const { side, lay, below } = await short(300, { ...UNDER, above: 80 });
  assert.deepEqual(below(lay()), []);
  side.motion.folds.set("agents", { open: true, up: true, tall: 300 });
  const opening = lay();
  assert.ok(below(opening).includes("section-folder"), "the first heading stays visible");
  assert.ok(style(find(find(opening, "sheet-agents"), "section-folder"), "invisible"), "only one copy shows");
  const hidden = (drawn) =>
    findAll(find(drawn, "sheet-agents"), (el) => style(el, "invisible") && el.elementId).map((el) => el.elementId);
  assert.ok(
    hidden(opening).every((id) => id.startsWith("section-")),
    `the rows still slide: ${hidden(opening)}`,
  );
  const other = await short(300, UNDER);
  other.side.motion.folds.set("agents", { open: false, up: false, tall: 0 });
  const closing = other.lay();
  assert.ok(other.below(closing).includes("section-folder"));
  assert.ok(hidden(closing).includes("section-folder"), "only one copy as it closes too");
  side.motion.folds.set("agents", { open: true, up: true, tall: 60 });
  assert.deepEqual(below(lay()), [], "a short list leaves room for both");
});
test("as Decided takes room from Agents, the pinned headings move by a row without jumping", async (t) => {
  const { lay, below, side, cx } = await short(300),
    { setStill, isStill, HELD } = await import("../../shared/motion.js"),
    was = isStill();
  t.after(() => setStill(was));
  const at = (room, y = 0) => {
    const root = lay({ y, room });
    return { headings: below(root).filter(Boolean), foot: find(root, "sections-below") };
  };
  side.motion.back = 0;
  const full = at(300);
  assert.deepEqual(at(300, 92).headings, ["section-activity"]);
  assert.deepEqual(style(at(300).foot, "transition"), ["height", HELD], "a scroll is immediate");
  assert.deepEqual(at(220).headings, full.headings, "don't drop a heading on the way through");
  at(300);
  cx.after.splice(0).forEach((fn) => fn(cx));
  assert.deepEqual(at(300).headings, full.headings, "a quick second press leaves the footer still");
  at(220);
  cx.after.splice(0).forEach((fn) => fn(cx));
  const shortList = at(220);
  assert.deepEqual(full.headings, ["section-folder", "section-activity"]);
  assert.deepEqual(shortList.headings, ["section-folder"]);
  assert.equal(style(full.foot, "h") - style(shortList.foot, "h"), ROW + 2); // With what it has under it.
  for (const { foot } of [shortList, at(300)]) {
    const [what, how] = style(foot, "transition");
    assert.equal(what, "height");
    assert.ok(how.duration > 1);
  }
  setStill(true);
  assert.deepEqual(style(at(220).foot, "transition"), ["height", HELD]);
});
test("a heading kept at the bottom has its icon while its section is open, and the arrow while it's folded", async () => {
  const seen = async (folded) => {
    const { lay } = await short(300, {
      ...UNDER,
      localStorage: { ...UNDER.localStorage, "activity.folded": String(folded) },
    });
    const at = find(find(lay(), "sections-below"), "section-activity"),
      arrow = find(at, "arrow-activity-kept-arrow");
    return [icons(at), arrow.hoverStyle && style(arrow.hoverStyle, "text_color") !== NO_FILL];
  };
  assert.deepEqual(await seen(false), [["history.svg"], true]);
  assert.deepEqual(await seen(true), [["chevron-right.svg"], null]);
});
test("a failure nobody has is told by one mark over its rows out of sight: Failed's own icon, or one after the count", async () => {
  const at = Date.now(),
    push = { sha: "abc", branch: "x", state: "failed", title: "T", url: "https://ci/1", at, pushed: at };
  const folder = { checkout: "/code/nav", repo: "/code/.git", branch: "main", ahead: 0, made: [] };
  const { side, lay } = await short(300, {
    ...only("activity"),
    localStorage: {
      pipeline: JSON.stringify({
        folders: { "/code/nav": folder },
        repos: { "/code/.git": { pushes: [push], prs: [], merged: [] } },
      }),
    },
  });
  lay();
  const marks = (folded) =>
    icons(side.sections.heading(theme(), "pushes", 1, true, () => {}, "-kept", true, undefined, folded));
  assert.deepEqual([marks(false), marks(true)], [["circle-x.svg"], ["chevron-right.svg", "circle-x.svg"]]);
});
test("a click on a heading kept at the bottom opens its section and scrolls there", async () => {
  const { side, cx, lay, draw } = await short(300, { ...UNDER, localStorage: { "activity.folded": "true" } });
  click(find(find(lay(), "sections-below"), "section-activity"), cx);
  const list = kids(find(draw(), "sheet-agents")),
    went = () => side.scroll.scrolledTo.map((at) => list[at].elementId ?? kids(list[at])[0].elementId);
  assert.deepEqual(went(), ["rows-activity-fold"], "to its end, and open again");
  cx.after.forEach((fn) => fn(cx));
  draw();
  assert.equal(side.scroll.scrolledTo.length, 1, "once, so the list can be scrolled after");
});
test("a board saved before its folder could be watched, or while it's watched, shows without a click", async () => {
  const files = {},
    saves = [];
  const { sections, rows } = await open({
    shared: {},
    files,
    watchFolder: () => {
      if (!files[BOARD]) return Promise.reject(new Error("no folder"));
      return new Promise((resolve) => saves.push(resolve));
    },
  });
  const naps = [],
    cx = { notify() {}, sleep: () => new Promise((resolve) => naps.push(resolve)) };
  // One that lacks a question is read twice, with a nap between.
  const nap = async () => {
    while (naps.length) {
      naps.shift()();
      await settle();
    }
  };
  sections.inbox.watch(cx);
  await settle();
  assert.equal(rows().length, EMPTY.length);

  files[BOARD] = "## Needs you\n- 1. hq: first (pick a: yes)\n";
  await nap();
  assert.equal(text(rows()[1]), "1FirstHQRecommended 1A: yes");

  files[BOARD] = "## Needs you\n- 2. hq: second (pick a: yes)\n";
  saves.at(-1)();
  await settle();
  await nap();
  assert.equal(text(rows()[1]), "2SecondHQRecommended 2A: yes");
  assert.equal(naps.length, 0, "then it waits for the next save instead of reading again");

  files[BOARD] = "## Needs you\n- 3. hq: third (pick a: yes)\n";
  saves.at(-1)();
  await settle();
  await nap();
  assert.equal(text(rows()[1]), "3ThirdHQRecommended 3A: yes", "and every save after it");
});
test("a read of the board that Herdr cut off leaves the Inbox hearing of the next one, and is done over", async () => {
  const files = { [BOARD]: "## Needs you\n- 1. hq: first (pick a: yes)\n" },
    saves = [];
  const { sections, rows } = await open({
      shared: {},
      files,
      watchFolder: () => new Promise((resolve) => saves.push(resolve)),
    }),
    { inbox } = sections,
    late = [],
    cx = { notify() {}, sleep: () => settle(), timer: { after: (_, fn) => void late.push(fn) } },
    soon = async () => {
      for (let i = 0; i < 8; i++) await settle();
    };
  // As Herdr ends it: nothing after that runs, and whoever waits for it never hears.
  const forget = inbox.answering.forget.bind(inbox.answering),
    load = inbox.load.bind(inbox);
  let cuts = false;
  inbox.answering.forget = (...of) => {
    if (cuts) throw new Error("cut");
    return forget(...of);
  };
  inbox.load = (cx) => load(cx).catch(() => new Promise(() => {}));
  inbox.watch(cx);
  await soon();
  assert.match(text(rows()[1]), /First/);
  cuts = true;
  files[BOARD] = "## Needs you\n- 2. hq: second (pick a: yes)\n";
  saves.at(-1)();
  await soon();
  assert.equal(inbox.isHalf, true);
  cuts = false;
  late.at(-1)();
  await soon();
  assert.equal(inbox.isHalf, false, "the rest of it is done, though the board says the same");
  files[BOARD] = "## Needs you\n- 3. hq: third (pick a: yes)\n";
  saves.at(-1)();
  await soon();
  assert.match(text(rows()[1]), /Third/);
});
test("while answers are on their way nothing can change or repeat them, here or in Docs, and one changed there anyway still waits", async () => {
  const doc = asking(),
    key = doc.key,
    real = Date.now,
    sent = [];
  let finish;
  const page = await open({
    terminals: [],
    shared: { "tc.docs.needs": [needs[0]], "tc.docs.questions": [doc] },
    hc: (args) => {
      sent.push(args);
      return new Promise((resolve) => {
        finish = resolve;
      });
    },
  });
  const { answering } = page.sections,
    group = () => page.sections.inbox.answers().groups[0],
    kept = () => host.state.shared["tc.docs.answers"][key];
  answering.pick(group(), group().asks[0], "a");
  const going = answering.send(group(), page.cx);

  answering.pick(group(), group().asks[0], "b");
  await answering.send(group(), page.cx);
  assert.equal(kept().said.k1.pick, "a");
  await settle();
  assert.equal(sent.length, 1);
  assert.ok(real() - kept().sending < 1000, "Docs holds its own send");
  try {
    Date.now = () => real() + 50_000;
    page.tick();
    Date.now = () => real() + 100_000;
    assert.ok(Date.now() - kept().sending < 60_000, "and still does once a minute has passed");
  } finally {
    Date.now = real;
  }

  host.state.shared["tc.docs.answers"] = { [key]: { ...kept(), said: { k1: { pick: "a", note: "but later" } } } };
  finish({ code: 0, stdout: "", stderr: "" });
  await going;
  assert.equal(kept().said.k1.sent, undefined, "the note wasn't in the message");
  assert.equal(kept().sending, null);
});
test("answers Docs is sending can't be sent from here too", async () => {
  const doc = asking(),
    state = {
      "tc.docs.needs": [needs[0]],
      "tc.docs.questions": [doc],
      "tc.docs.answers": { [doc.key]: { sending: Date.now(), said: { k1: { pick: "a" } } } },
    };
  const { row } = await open({ terminals: [], shared: state });
  assert.equal(style(row(DOC_ID), "opacity"), 0.6);
});
test("an answer changed after it was sent stays to be sent, and taking the change back leaves what was sent", async () => {
  // A plain doc that has stopped asking, sent well over a minute ago.
  const doc = asking({ needs: false }),
    long = Date.now() - 3600_000,
    kept = () => host.state.shared["tc.docs.answers"][doc.key].said.k1;
  const page = await answerHQ({
    terminals: [],
    shared: {
      "tc.docs.needs": [],
      "tc.docs.questions": [doc],
      "tc.docs.answers": { [doc.key]: { said: { k1: { pick: "a", sent: Date.now() } } } },
    },
  });
  const { answering } = page.sections,
    [group] = page.sections.inbox.answers().groups,
    [ask] = group.asks;
  host.state.shared["tc.docs.answers"] = { [doc.key]: { said: { k1: { pick: "a", sent: long } } } };
  assert.deepEqual(page.ids(), EMPTY, "a minute after it went, it's gone");

  answering.pick(group, ask, "b");
  assert.equal(page.row(DOC_ID).tip, "To Fix sign in");
  answering.pick(group, ask, "b");
  assert.deepEqual([kept().pick, kept().sent], ["a", long], "a second click takes the change back");
  answering.pick(group, ask, "b");
  answering.pick(group, ask, "a");
  assert.equal(kept().sent, long, "so does picking what was sent");
  answering.pick(group, ask, "b");
  await answering.send(group, page.cx);
  assert.equal(page.sent.length, 1);
  assert.deepEqual([kept().pick, kept().was], ["b", null]);
});
test("a board question answered on the Docs page, or changed since, still says so once the doc drops it", async () => {
  const { row, cx, tick } = await answerHQ({ shared: both({ k1: { pick: "b", sent: Date.now() } }) });
  tick();
  const shared = host.state.shared["tc.docs.questions"];
  host.state.shared["tc.docs.questions"] = [];
  assert.match(went("10"), /lookNav menuSent 10B: Home/, "the doc's words, which the letter was picked by");

  host.state.shared["tc.docs.questions"] = shared;
  reopen("10", cx);
  click(row("choice-10-a"), cx);
  host.state.shared["tc.docs.questions"] = [];
  leaveOpen();
  assert.match(text(row("question-row-10")), /Your pick 10A: The page you came ?from/);
  assert.equal(row("send-10").tip, "To HQ");
});
test("a pick doesn't move to a choice HQ reworded, and a question sent isn't sent for the new ones", async () => {
  const files = { [BOARD]: board },
    { row, cx, sections } = await open({ files });
  for (const id of ["question-row-10", "choice-10-a"]) click(row(id), cx);
  files[BOARD] = board.replace("a, pick: three sections / b: one list", "a, pick: one list / b: three sections");
  await sections.load(cx);
  const [ask] = sections.inbox.answers().groups[0].asks.filter(({ id }) => id === "10");
  assert.equal(sections.answering.answer(ask).pick ?? null, null);
  assert.equal(row("send-10"), null);
});
test("a doc the board names keeps its row while it asks something the board doesn't", async () => {
  const { ids } = await open({ shared: both({}) });
  assert.ok(ids().includes(`row-needs-${PICKS}`));
  host.state.shared["tc.docs.answers"] = { [asking().key]: { said: { k2: { pick: "a", sent: 1 } } } };
  assert.ok(!ids().includes(`row-needs-${PICKS}`));
});
test("two questions with one number don't share a row, and a finished send leaves another session's open", async () => {
  const doc = asking({ questions: [{ ...asking().questions[0], id: "9" }] });
  let finish;
  const { row, cx, rows } = await open({
    shared: { "tc.docs.needs": [], "tc.docs.questions": [{ ...doc, key: "~/other.md", path: "/other.md" }] },
    hc: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  const named = () => findAll({ children: rows() }, (n) => n.elementId).map((n) => n.elementId);
  assert.equal(new Set(named()).size, named().length);

  for (const id of ["question-row-9", "choice-9-a", "send-9", "question-row-/other.md-k1"]) click(row(id), cx);
  await settle();
  finish({ code: 0, stdout: "", stderr: "" });
  await settle();
  assert.match(went("9"), /Sent 9A/);
  assert.ok(row("choice-/other.md-k1-a"));
});
const docsAnswer = (key = "k1") => host.state.shared["tc.docs.answers"][asking().key].said[key];
test("a board question's answer is the one Docs keeps, whichever place changed it last", async () => {
  const { row, cx, tick } = await answerHQ({ shared: both({}) }),
    asks = host.state.shared["tc.docs.questions"];
  for (const id of ["question-row-10", "choice-10-a", "send-10"]) click(row(id), cx);
  await settle();
  host.state.shared["tc.docs.questions"] = [];
  reopen("10", cx);
  click(row("choice-10-b"), cx);
  assert.equal(docsAnswer().pick, "b", "changed here after the doc stopped asking");
  click(row("send-10"), cx);
  await settle();
  host.state.shared["tc.docs.questions"] = asks;
  tick();
  assert.match(went("10"), /Sent 10B/);

  host.state.shared["tc.docs.answers"] = {
    [asking().key]: { said: { k1: { pick: null, note: null, sent: null, was: { pick: "b", sent: 1 } } } },
  };
  assert.match(text(row("question-row-10")), /Nav menuPicks$/, "taken back on the Docs page");
});
test("a pick made before Docs had read the doc is asked again where its letter is another choice there", async () => {
  for (const labels of [
    ["One list", "Three sections"],
    ["Left", "Right"],
    ["One list of sections", "One list of names"],
  ]) {
    const { row, cx, tick } = await open({ shared: { "tc.docs.needs": [] } });
    for (const id of ["question-row-10", "choice-10-b"]) click(row(id), cx);
    Object.assign(host.state.shared, worded(...labels));
    tick();
    assert.equal(docsAnswer().pick, null, labels.join());
    assert.equal(row("send-10"), null);
  }
});
test("where the doc's letter is another choice than the board's, the answer says which in words", async () => {
  const apart = await answerHQ({ shared: worded("One list", "Three sections") });
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(apart.row(id), apart.cx);
  await settle();
  assert.match(apart.sent[0][2], /^10b \(Three sections\)\n/);
  const alike = await answerHQ({ shared: worded("Three sections", "One list") });
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(alike.row(id), alike.cx);
  await settle();
  assert.match(alike.sent[0][2], /^10b\n/);
});
test("taking a change back keeps a note written since, which still has to go", async () => {
  const doc = asking(),
    { sections, row } = await open({
      terminals: [],
      shared: {
        "tc.docs.needs": [],
        "tc.docs.questions": [doc],
        "tc.docs.answers": {
          [doc.key]: { said: { k1: { pick: "b", note: "after lunch", was: { pick: "a", sent: 1 } } } },
        },
      },
    });
  const [group] = sections.inbox.answers().groups;
  sections.answering.pick(group, group.asks[0], "b");
  assert.deepEqual([docsAnswer().pick, docsAnswer().note, docsAnswer().sent], ["a", "after lunch", null]);
  assert.ok(row(DOC_ID));
});
test("a question already answered stays answered when the session rewords it in the doc, during the send or after", async () => {
  let finish;
  const { row, cx, tick, ids, sections } = await open({
      shared: both({ k2: { pick: "a", sent: 1 } }),
      hc: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    }),
    [doc] = host.state.shared["tc.docs.questions"];
  const reword = (key) => {
    host.state.shared["tc.docs.questions"] = [
      {
        ...doc,
        questions: [
          { ...doc.questions[0], key, title: `Where does sign-in go${key === "k8" ? "" : " \u2014"}` },
          doc.questions[1],
        ],
      },
    ];
    tick();
  };
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
  reword("k8");
  await settle();
  finish({ code: 0, stdout: "", stderr: "" });
  await settle();
  assert.match(went("10"), /Sent 10B/);
  reword("k9");
  assert.match(went("10"), /Sent 10B/);
  assert.ok(!ids().includes(`row-needs-${PICKS}`), "its new words aren't a second question");
  const [group] = sections.inbox.answers().groups,
    other = { ...group.asks.find((ask) => ask.id === "10"), id: "11", key: "k2" };
  assert.equal(
    sections.answering.asksMore(PICKS, [{ ...group, asks: [...group.asks, other] }]),
    false,
    "nor with the doc's other question on the board too",
  );
});
// Docs' own reading of question 10's doc, whose b says `b`, as its row does each second.
async function docsReads(b, more = "", id = "10", key = asking().key) {
  const { parseDoc } = await loadMod("tc-docs/docs.js"),
    { publishQuestions } = await loadMod("tc-docs/answers.js");
  const doc = {
    ...parseDoc(
      "picks.md",
      `# Picks\n\nVerdict: needs you: pick.\n\n## ${id}. Menu look?\n\n- **a. Three sections.** Ok.\n- **b. ${b}.** Ok.\n${more}`,
      2026,
    ),
    path: PICKS,
    key,
    at: Date.now(),
  };
  publishQuestions([doc]);
  const [q] = (await loadMod("tc-docs/questions.js")).questionsIn(doc);
  return { key: q.key, answer: () => host.state.shared["tc.docs.answers"][key].said[q.key] };
}
test("an answer HQ got before Docs had read the doc is there as soon as Docs reads it, whatever HQ has done since", async () => {
  const files = { [BOARD]: board, [PICKS]: "# Picks" },
    waits = [];
  const { row, cx, sections } = await open({
    files,
    shared: { "tc.docs.needs": [] },
    hc: () => new Promise((resolve) => waits.push(() => resolve({ code: 0, stdout: "", stderr: "" }))),
  });
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
  await settle();
  waits.shift()();
  await settle();
  assert.equal(row("send-10"), null, "nothing here still says it's sending");
  for (const id of ["question-row-9", "choice-9-a", "send-9"]) click(row(id), cx); // A second send, still under way.
  files[BOARD] = board.replace(/- 10.*\n/, "");
  await sections.load(cx); // HQ takes the question off its board.
  host.ran.length = 0;
  const { answer } = await docsReads("One list");
  assert.deepEqual([answer().pick, Boolean(answer().sent)], ["b", true]);
  assert.ok(
    host.ran.some(([name]) => name === `tc-docs.changed=${asking().key}`),
    "and the doc can stop asking",
  );
});
// Question 10 answered b and sent, with each send waiting for its turn in `arrive`.
async function sentEarly() {
  const waits = [],
    page = await open({
      shared: { "tc.docs.needs": [] },
      hc: () => new Promise((resolve) => waits.push(() => resolve({ code: 0, stdout: "", stderr: "" }))),
    });
  const picks = (letter, ...more) => {
    reopen("10", page.cx);
    for (const id of [`choice-10-${letter}`, ...more]) click(page.row(id), page.cx);
  };
  const arrive = async () => {
    await settle();
    waits.shift()();
    await settle();
  };
  picks("b", "send-10");
  return { ...page, picks, arrive };
}
test("a note written in Docs while HQ's answer is on its way is kept, and still has to go", async () => {
  const { arrive, tick } = await sentEarly(),
    { answer, key } = await docsReads("One list"),
    { say } = await loadMod("../shared/doc-answers.js");
  say({ key: asking().key }, { key }, { note: "keep the old one for a week" });
  await arrive();
  for (const step of [() => docsReads("One list"), tick]) {
    await step();
    assert.deepEqual([answer().pick, answer().note, answer().sent], ["b", "keep the old one for a week", null]);
  }
});
test("an answer changed and sent again is the one that stands, though Docs took the first during the second", async () => {
  const { arrive, tick, picks, row } = await sentEarly();
  await arrive();
  picks("a", "send-10");
  const { answer } = await docsReads("One list");
  assert.equal(answer().pick, "b");
  await arrive();
  await docsReads("One list");
  tick();
  assert.deepEqual([answer().pick, Boolean(answer().sent)], ["a", true]);
  assert.match(went("10"), /Sent 10A/);
});
test("an answer changed here before Docs read the doc opens the doc again there", async () => {
  const { arrive, tick, picks } = await sentEarly();
  await arrive();
  picks("a");
  const { answer } = await docsReads("One list");
  host.ran.length = 0;
  tick();
  assert.deepEqual([answer().pick, answer().sent], ["a", null]);
  assert.ok(host.ran.some(([name]) => name === `tc-docs.changed=${PICKS}`));
});
test("an answer waits for its question when Docs first reads a copy without it, and follows a doc moved meanwhile", async () => {
  const { arrive } = await sentEarly(),
    kept = host.state.shared["tc.docs.answers"],
    moved = "~/.claude/plans/moved.md";
  host.state.shared["tc.docs.answers"] = { ...kept, [moved]: kept[asking().key] };
  await arrive();
  await docsReads("One list", "", "11");
  assert.ok((await docsReads("One list")).answer().sent);
  assert.ok((await docsReads("One list", "", "10", moved)).answer().sent);
});
test("merging the two answers to one question keeps the newest that went, and never loses a note or calls it sent", async () => {
  const { merged } = await loadMod("../shared/doc-answers.js"),
    one = (list) => list[Math.floor(Math.random() * list.length)];
  const some = () => {
    const sent = one([null, 1, 2, 3]),
      answer = { pick: one([null, "a", "b"]), note: one([null, "", "x", "y"]), sent };
    return sent || Math.random() < 0.5
      ? answer
      : { ...answer, was: { pick: one(["a", "b"]), note: null, sent: one([1, 2, 3]) } };
  };
  const went = (answer) => answer?.sent || answer?.was?.sent || 0;
  for (let i = 0; i < 5000; i++) {
    const there = some(),
      early = some(),
      result = merged(there, early),
      says = JSON.stringify({ there, early, result });
    assert.equal(went(result), Math.max(went(there), went(early)), says);
    if (there.note && !there.sent && went(there) < went(early))
      assert.ok(result.note === there.note && (!result.sent || early.note === there.note), says);
    assert.deepEqual(merged(result, early), result, `the second to merge changes nothing: ${says}`);
  }
});
test("an answer left for a doc is dropped after ten minutes, when its number may be another question's", async () => {
  const { row, cx } = await answerHQ({ shared: { "tc.docs.needs": [] } }),
    real = Date.now;
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
  await settle();
  Date.now = () => real() + 11 * 60000;
  try {
    assert.equal((await docsReads("One list")).answer(), undefined);
  } finally {
    Date.now = real;
  }
});
test("an answer sent before Docs had read the doc never becomes the doc's choice with that letter when it says something else", async () => {
  const { row, cx, tick, sent } = await answerHQ({
    files: { [BOARD]: board.replace("one list", "do not publish"), [PICKS]: "# Picks" },
    shared: { "tc.docs.needs": [] },
  });
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
  await settle();
  const { answer } = await docsReads("Publish now");
  tick();
  assert.deepEqual([answer().pick, answer().words, Boolean(answer().sent)], [null, "do not publish", true]);
  assert.match(went("10"), /Sent do not publish/);
  reopen("10", cx);
  for (const id of ["choice-10-b", "send-10"]) click(row(id), cx);
  await settle();
  assert.match(sent[1][2], /^10b \(Publish now\)\n\nAnswered/, "changed since, it says only the new choice");
});
test("an answer sent before Docs had read the doc stays on HQ's row when the doc asks something else under that number", async () => {
  const line = (words) => ({
    [BOARD]: board.replace("menu look (a, pick: three sections / b: one list)", `${words} (a, pick: yes / b: no)`),
    [PICKS]: "# Picks",
  });
  for (const [words, title, moves] of [
    ["enable public sharing", "Disable public sharing?", false],
    ["enable public sharing", "Enable public sharing?", true],
  ]) {
    for (const sends of [true, false]) {
      const { row, cx, tick, ids, sections } = await answerHQ({
        files: line(words),
        shared: { "tc.docs.needs": [needs[0]] },
      });
      for (const id of ["question-row-10", "choice-10-a", ...(sends ? ["send-10"] : [])]) click(row(id), cx);
      await settle();
      const { parseDoc } = await loadMod("tc-docs/docs.js"),
        { publishQuestions, settle: finish } = await loadMod("tc-docs/answers.js"),
        { questionsIn } = await loadMod("tc-docs/questions.js");
      const doc = {
        ...parseDoc(
          "picks.md",
          `# Picks\n\nVerdict: needs you: answer question 10.\n\n## 10. ${title}\n\n- **a. Yes.** Ok.\n- **b. No.** Ok.\n`,
          2026,
        ),
        path: PICKS,
        key: asking().key,
        at: Date.now(),
      };
      publishQuestions([doc]);
      finish(doc);
      tick();
      const [q] = questionsIn(doc),
        there = host.state.shared["tc.docs.answers"]?.[doc.key]?.said?.[q.key] ?? {},
        name = `${title} ${sends}`;
      assert.deepEqual([there.pick ?? null, Boolean(there.sent)], moves ? ["a", sends] : [null, false], name);
      assert.equal(
        Boolean(host.state.shared["tc.docs"]?.done?.[doc.key]),
        moves && sends,
        "the doc asks on unless its own question was answered",
      );
      const answer = sections.answering.answer(sections.inbox.answers().groups[0].asks[1]);
      assert.deepEqual([answer.pick, Boolean(answer.sent)], ["a", sends], "and what you said stays where you said it");
      if (sends)
        assert.equal(ids().includes(`row-needs-${PICKS}`), !moves, "with the doc's question in a row of its own");
      assert.deepEqual(sections.answering.failed, []);
    }
  }
});
test("one answer sent to HQ is never left for another doc's question, though both are on its board", async () => {
  const OTHER = `${HOME}/.claude/plans/other.md`,
    files = {
      [BOARD]:
        "## Needs you\n- 20. one: keep the tabs (a, pick: yes / b: no). In ~/.claude/plans/picks.md.\n- 21. two: ship it (a, pick: yes / b: no). In ~/.claude/plans/other.md.\n",
      [PICKS]: "# Picks",
      [OTHER]: "# Other",
    };
  const { row, cx } = await answerHQ({ files, shared: { "tc.docs.needs": [] } });
  for (const id of ["question-row-20", "choice-20-a", "send-20"]) click(row(id), cx);
  await settle();
  const kept = host.state.shared["tc.docs.answers"];
  assert.deepEqual(Object.keys(kept[asking().key].early), ["20"]);
  assert.equal(kept["~/.claude/plans/other.md"]?.early, undefined);
  assert.equal(kept["~/.claude/plans/other.md"]?.sending ?? null, null, "and it's free again too");
});
test("a line HQ hands to another worker, or to another doc, is asked again, word for word the same or not", async () => {
  const OTHER = `${HOME}/.claude/plans/other.md`,
    line = (who, doc) =>
      `## Needs you\n- 20. ${who}: deploy now (a, pick: yes / b: no).${doc ? ` In ~/.claude/plans/${doc}.md.` : ""}\n`;
  for (const [from, to, stays] of [
    [["one", "picks"], ["two", "other"], false],
    [["one", "picks"], ["one", "other"], false],
    [["one", null], ["two", null], false],
    [["one", null], ["one", "picks"], true],
    [["one", "picks"], ["one", null], true],
  ]) {
    for (const how of ["sent", "typed", "picked"]) {
      const files = { [BOARD]: line(...from), [PICKS]: "# Picks", [OTHER]: "# Other" },
        { sections, row, cx, tick } = await answerHQ({ files, shared: { "tc.docs.needs": [] } });
      const name = `${from} to ${to}, ${how}`,
        said = {
          id: "20",
          key: "board-20",
          title: "Deploy now",
          pick: "a",
          says: "yes",
          note: "",
          doc: from[1] ? `${HOME}/.claude/plans/${from[1]}.md` : "",
          who: from[0],
          to: "",
          typed: "t1",
          at: Date.now(),
        };
      if (how === "typed") {
        files[BOARD] = line(...to);
        await sections.load(cx);
        sections.answering.hear([said], sections.inbox.answers().groups);
      } else {
        for (const id of ["question-row-20", "choice-20-a", ...(how === "sent" ? ["send-20"] : [])]) click(row(id), cx);
        await settle();
        files[BOARD] = line(...to);
        await sections.load(cx);
      }
      tick();
      const [ask] = sections.inbox.answers().groups[0].asks;
      assert.equal(sections.answering.answer(ask).pick ?? null, stays ? "a" : null, name);
      assert.equal(sections.answering.answer(ask).asked?.who ?? to[0], to[0], name);
    }
  }
});
test("an answer kept before a board line's worker and doc were known stays with its question", async () => {
  const files = { [BOARD]: board, [PICKS]: "# Picks" },
    { sections, row, cx } = await answerHQ({ files });
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
  await settle();
  const { said, ...rest } = host.state.shared["tc.side.answers"],
    [
      {
        asked: { path: _path, ...asked },
        ...answer
      },
    ] = Object.values(said);
  host.state.shared["tc.side.answers"] = {
    ...rest,
    said: { "10|Menu look|athree sections|bone list": { ...answer, asked } },
  };
  files[BOARD] = board.replace("save the rule", "save it");
  await sections.load(cx);
  assert.match(went("10"), /Sent 10B/);
});
test("a doc's choice with no name goes to HQ in the words it has", async () => {
  const state = worded("", ""),
    [doc] = state["tc.docs.questions"];
  doc.questions[0].options[1].why = "Keep it in chat.";
  const page = await answerHQ({ shared: state });
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(page.row(id), page.cx);
  await settle();
  assert.match(page.sent[0][2], /^10b \(Keep it in chat\.\)\n/);
});
test("answers that went aren't called unsent when Docs can't be told", async () => {
  const { row, cx, sections } = await answerHQ({ shared: both({}) }),
    ran = host.ran;
  for (const id of ["question-row-10", "choice-10-b"]) click(row(id), cx);
  host.ran = {
    push([name]) {
      if (name.startsWith("tc-docs.")) throw new Error("no page listening");
    },
  };
  try {
    click(row("send-10"), cx);
    await settle();
  } finally {
    host.ran = ran;
  }
  assert.deepEqual(sections.answering.failed, []);
  assert.ok(docsAnswer().sent);
});
test("answers copied in Docs, with nobody there to get them, still wait to go to HQ", async () => {
  const { row, cx, sent } = await answerHQ({ shared: both({ k1: { pick: "b", sent: Date.now(), copied: true } }) });
  click(row("question-row-10"), cx);
  assert.ok(row("send-10"));
  assert.doesNotMatch(text(row("question-row-10")), /Sent/);
  click(row("send-10"), cx);
  await settle();
  assert.match(sent[0][2], /^10b \(Home\)\n/);
  assert.deepEqual(
    [Boolean(docsAnswer().sent), docsAnswer().copied],
    [true, null],
    "and once they have, they count as sent",
  );
});
test("a send to HQ under way before Docs reads its doc holds the doc too, so Docs can't send the same pick", async () => {
  let finish;
  const { row, cx } = await open({
    shared: { "tc.docs.needs": [] },
    hc: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
  const { sendUnderWay } = await loadMod("../shared/doc-answers.js");
  assert.ok(sendUnderWay({ key: asking().key }), "Docs sees the send under way");
  await settle(); // It looks up whose chat it is first.
  finish({ code: 1, stdout: "", stderr: "no such terminal" });
  await settle();
  assert.ok(!sendUnderWay({ key: asking().key }), "and lets go of the doc when it fails");
});
test("a doc with questions Inbox couldn't read keeps its row once the ones it could are answered", async () => {
  const doc = asking({ whole: false, questions: [{ ...asking().questions[0], id: "10" }] });
  const { ids } = await open({
    shared: {
      "tc.docs.needs": [needs[0]],
      "tc.docs.questions": [doc],
      "tc.docs.answers": { [doc.key]: { said: { k1: { pick: "a", sent: 1 } } } },
    },
  });
  assert.ok(ids().includes(`row-needs-${PICKS}`));
});
test("changing a doc's answer here after it went tells Docs, so it asks again there, and taking it back tells Docs too", async () => {
  const doc = asking({ needs: false });
  const page = await open({
    terminals: [],
    shared: {
      "tc.docs.needs": [],
      "tc.docs.questions": [doc],
      "tc.docs.answers": { [doc.key]: { said: { k1: { pick: "a", sent: Date.now() } } } },
    },
  });
  const { answering } = page.sections,
    [group] = page.sections.inbox.answers().groups;
  host.ran.length = 0;
  answering.pick(group, group.asks[0], "b");
  assert.deepEqual(host.ran, [[`tc-docs.changed=${PICKS}`, undefined]]);
  answering.pick(group, group.asks[0], "b");
  assert.deepEqual(host.ran.at(-1), [`tc-docs.changed=${PICKS}`, undefined]);
});
test("docs that asked before yesterday are one quiet line the count leaves out, and it opens the Docs list", async () => {
  const old = (n) => ({
    path: `${HOME}/docs/old-${n}.md`,
    title: `Old ${n}`,
    ask: "Choose.",
    at: Date.now() - n * 86400000,
  });
  const { row, ids } = await open({ shared: { "tc.docs.needs": [...needs, old(3), old(9)] } });
  assert.equal(text(row("older-docs")), "2 older waiting");
  assert.equal(text(row("section-answer")), "Inbox3Use all recommended");
  click(row("older-docs"));
  assert.equal(saidNow["tc.docs.open"].path, null);
  assert.equal(host.ran.at(-1)[0], "tab.new");

  // One whose doc asks more than the board does is still counted.
  host.state.shared["tc.docs.needs"] = [{ ...old(3), path: PICKS }];
  const two = asking(),
    q = two.questions[0];
  host.state.shared["tc.docs.questions"] = [
    {
      ...two,
      at: old(3).at,
      questions: [
        { ...q, id: "10" },
        { ...q, key: "k2", id: "11" },
      ],
    },
  ];
  assert.ok(ids().includes("older-docs"));
  host.state.shared["tc.docs.questions"] = [];
  // One a board question already asks isn't counted again.
  host.state.shared["tc.docs.needs"] = [{ ...old(3), path: PICKS }];
  assert.ok(!ids().includes("older-docs"));

  // With nothing newer, the line is still there, under a heading with no count.
  const alone = await open({ terminals: [], files: {}, shared: { "tc.docs.needs": [old(3)] } });
  assert.deepEqual(alone.ids(), ["section-answer", "older-docs"]);
  assert.equal(text(alone.row("section-answer")), "Inbox");
  for (const id of ["answer-count", "answer-clear"]) assert.equal(find(alone.sections.inbox.rail(theme()), id), null);
  const { draw, cx } = await sidebar(48, { terminals: [], files: {}, shared: { "tc.docs.needs": [old(3)] } }, "inbox");
  assert.ok(find(draw(), "rail-inbox"), "older docs still have a way in");
  click(find(draw(), "rail-inbox"), cx);
  assert.ok(find(draw(), "older-docs"));
});
test("an answer changed after it was sent stays with its question when the doc is reworded", async () => {
  const q = {
    key: "k1",
    id: "10",
    title: "Menu look",
    options: [
      { letter: "a", label: "three sections", why: "", recommended: true },
      { letter: "b", label: "one list", why: "", recommended: false },
    ],
  };
  const { row, cx } = await answerHQ({
    shared: { "tc.docs.needs": needs, "tc.docs.questions": [asking({ questions: [q] })] },
  });
  for (const id of ["question-row-10", "choice-10-a", "send-10"]) click(row(id), cx);
  await settle();
  reopen("10", cx);
  click(row("choice-10-b"), cx);
  host.state.shared["tc.docs.questions"] = [asking({ questions: [{ ...q, key: "k9", title: "Menu look, reworded" }] })];
  leaveOpen();
  assert.match(text(row("question-row-10")), /10B: one listSend$/);
  assert.ok(row("send-10"));
});
const HOUR = 60;
const activity = (entries, { width = 362, ...state } = {}) =>
  atNoon(async () => {
    const page = await sidebar(width, { terminals: [], agents: [], shared: {}, ...logged(entries), ...state });
    const row = (id) => atNoonNow(() => find(page.draw(), id));
    // The card that resting on a row opens, whose words are only there while the pointer is.
    const rest = (id) => {
      row(`row-${id}`).handlers.on_hover(true, page.cx);
      rested(page.side.inbox, page.side.sections);
      return row(`${id}-inside`);
    };
    return {
      ...page,
      rest,
      row,
      ids: () =>
        atNoonNow(() =>
          kids(find(page.draw(), "sheet-agents"))
            .slice(2)
            .map((el) => (el.elementId ? el : kids(el)[0]))
            .flatMap((el) => (el.elementId === "rows-activity-fold" ? kids(kids(el)[0]) : [el]))
            .map((el) => el.elementId),
        ),
    }; // The last row is inside the 6px it holds.
  });
test("folded, a section says what failed in it, else what came last, and nothing once it's open", async () => {
  const { Sections } = await loadMod("tc-side/sections.js"),
    worth = (id, rows) => Sections.prototype.worth.call({}, id, { rows });
  const rows = [
    { name: "nav", state: "open", at: 1 },
    { name: "shop", state: "lines", changed: 5, at: 2 },
  ];
  assert.deepEqual(
    worth("folder", rows).map(({ says, at, wrong }) => [says, at, wrong]),
    [
      ["nav", 1, false],
      [["5 files changed in shop", "shop"], 2, false],
    ],
  );
  const { side } = await short(300, only("activity")),
    pr = (name, state, failure, at = 1) => ({
      id: name,
      name,
      state,
      number: 1,
      url: name,
      by: [],
      also: [],
      at,
      failure,
    }),
    fail = (more) => ({ url: "u", runs: ["u"], by: [], from: [], state: "failed", branch: "main", ...more }),
    seenTo = pr("Being tested", "failed", fail({ testing: true })),
    t = theme(),
    says = (...rows) => {
      const el = Sections.prototype.endOf.call(side.sections, t, "prs", { name: "Your PRs", rows }, rows.length, {
        open: false,
        copy: "",
        marked: rows.some(({ name }) => name === "Nobody's"),
      });
      return [text(el), findAll(el, (n) => n.kind === "svg").map((n) => n.arg.split("/").at(-1))].flat();
    };
  side.sections.width = 400;
  assert.deepEqual(says(seenTo), ["Being tested"], "one somebody has isn't news");
  assert.deepEqual(says(seenTo, pr("Nobody's", "failed", fail())), ["Nobody's"], "the one its heading's mark is about");
  assert.deepEqual(says(pr("Open", "open", null, 9), pr("Changes", "changes", null)), [
    "Changes",
    "git-pull-request.svg",
  ]);
  const reviews = ["Tax", "Dates"].map((name, i) => ({ name, asked: i + 1 }));
  assert.deepEqual(
    worth("reviews", reviews).map(({ at }) => at),
    [0, 0],
    "the first is the one to do first",
  );
});
test("folded, Activity says what went wrong today, else what's newest, and nothing on a day with nothing", async () => {
  const folded = { localStorage: { "activity.folded": "true" } },
    says = async (entries) => text((await activity(entries, folded)).row("section-activity"));
  const done = [
    { id: "a", title: "The nav is steady", minutes: 9 },
    { id: "b", title: "Invoices export", minutes: 4 },
  ];
  assert.match(await says(done), /^ActivityInvoices export$/);
  assert.match(
    await says([...done, { id: "c", title: "The totals are off", kind: "wrong", minutes: 7 }]),
    /^ActivityThe totals are off$/,
  );
  assert.equal(await says([{ id: "a", title: "The nav is steady", minutes: 60 * 30 }]), "Activity");
  // "See all" comes where the words were.
  const page = await activity(done, folded);
  click(page.row("section-activity"), page.cx);
  assert.equal(find(page.row("section-activity"), "says-activity"), null);
});
test("the look of a folded heading over the list takes no handlers, or Herdr draws the whole strip blank", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  const { side, lay } = await short(300, {
    ...UNDER,
    localStorage: { ...UNDER.localStorage, "activity.folded": "true" },
  });
  lay({ y: 0, room: 300 });
  const look = side.sections.heading(theme(), "activity", 3, true, () => {}, "-look", false);
  assert.ok(find(look, "says-activity-look"));
  assert.deepEqual(
    findAll(find(look, "says-activity-look"), (n) => Object.keys(n.handlers ?? {}).length > 0),
    [],
  );
});
test("with nothing in the log there is no section, and its first entry brings one without a click", async () => {
  const home = tempFolder("side-test-"),
    naps = [],
    saves = [];
  let there = false;
  const { row } = await activity([], {
    ...logged([], home),
    watchFolder: () => (there ? new Promise((resolve) => saves.push(resolve)) : Promise.reject(new Error("no folder"))),
  });
  assert.equal(row("section-activity"), null);

  const { ActivityLog } = await loadMod("../shared/activity-view.js"),
    log = new ActivityLog(7);
  // A pause while the log is worked out is over at once.
  log.watch({
    notify() {},
    sleep: (ms) => new Promise((resolve) => (ms > 100 ? naps.push([ms, resolve]) : setImmediate(resolve))),
  });
  await until(() => naps.length);
  assert.ok(naps[0][0] <= 5000, "a first entry shows within about five seconds");
  there = true;
  logged([{ id: "a" }], home);
  naps.shift()[1]();
  await until(() => log.entries.length);
  assert.deepEqual(
    log.entries.map((entry) => entry.id),
    ["a"],
  );
  logged(
    [
      { id: "b", minutes: 0 },
      { id: "a", title: "More of it", minutes: 0 },
    ],
    home,
  );
  saves.at(-1)();
  await until(() => naps.length);
  naps.shift()[1]();
  await until(() => log.entries.length > 1);
  assert.deepEqual(log.entries.map((entry) => entry.title).sort(), ["More of it", "Work b"], "and every one after it");
});
test("a question sent back settles its request in the Inbox too, once the log says so", async () => {
  const home = tempFolder("side-test-"),
    asked = new Date(NOW - 9 * 60_000).toISOString(),
    saves = [];
  const state = {
    terminals: [],
    agents: [],
    shared: {},
    ...logged(
      [{ id: "ask-1", kind: undefined, ask: "needs-you", asked, title: "Pick a menu", questions: ["140"], minutes: 9 }],
      home,
    ),
    watchFolder: () => new Promise((resolve) => saves.push(resolve)),
  };
  const { side, cx } = await atNoon(() => sidebar(362, state, "inbox"));
  cx.sleep = () => new Promise((resolve) => setImmediate(resolve));
  await until(() => side.inbox.asks.length);
  const needing = () => atNoonNow(() => side.inbox.requested.in(side.inbox.asks, side.inbox.given, []));
  assert.deepEqual(
    needing().map(({ stands }) => stands),
    ["needs-you"],
  );
  logged([{ id: "d", kind: "decided", answers: [{ id: "140", note: "Show me both", back: true }] }], home);
  for (const saved of saves.splice(0)) saved();
  await until(() => side.inbox.given.length);
  assert.deepEqual(
    needing().map(({ stands }) => stands),
    ["working"],
  );
});
test("as tall from the start of the next one as it ended, with the row that shows the rest", async () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ id: `m${i}`, title: `Built part ${i}`, minutes: i + 1 })),
    { ids } = await activity(many),
    rows = ids().filter((id) => /^(activity-row-|activity-more)/.test(id));
  assert.ok(rows.length < many.length);
  assert.equal(globalThis.localStorage.getItem("activity.rows"), String(rows.length), `${ids()}`);
});
test("while the log is still being read, the folded strip has Activity's icon where the last start had rows", async () => {
  const cells = async (rows) => {
    const { side } = await activity([], { localStorage: { "activity.rows": rows } });
    side.sections.log = { ready: false, failed: false, entries: [] };
    return side.sections.cells().map(({ id }) => id);
  };
  assert.deepEqual(await cells("3"), ["activity"]);
  assert.deepEqual(await cells("0"), []);
});
test("the Activity card opens its entry in Activity, including after unfolding the section", async () => {
  for (const folded of [false, true]) {
    const { row, rest, cx } = await activity([{ id: "a", by: "nav", report: "2026-12-19-a.md" }], {
      localStorage: { "activity.folded": String(folded) },
    });
    if (folded) click(row("section-activity"), cx);
    const link = find(rest("activity-a"), "card-a-report");
    assert.equal(text(link), "Open in Activity");
    click(link, cx);
    assert.deepEqual(host.ran.at(-1), ["tc-docs.activity=a", undefined]);
  }
});
test("a click opens the entry on the Docs page, its card's name goes to its session while it's live, and See all opens the page", async () => {
  const sessions = [
    { address: "t2", state: "live", program: claude, name: "nav", created_ms: 1 },
    { address: "t3", state: "live", program: claude, name: "nav", created_ms: 2 },
  ];
  const { row, rest, cx } = await activity(
    [
      { id: "a", by: "nav" },
      { id: "b", by: "gone" },
      { id: "c", repo: "app" },
    ],
    { terminals: sessions, agents: [{ address: "t3", pane: "p3" }] },
  );
  for (const el of [row("activity-a"), find(rest("activity-a"), "card-a-by"), row("activity-all")]) click(el, cx);
  assert.deepEqual(host.ran, [
    ["tc-docs.activity=a", undefined],
    ["pane.focus", { pane: "p3" }],
    ["tc-docs.activity=all", undefined],
  ]);
  assert.equal(
    find(rest("activity-b"), "card-b-by").handlers?.on_click,
    undefined,
    "a session that has closed has nowhere to go",
  );
  assert.match(
    text(find(rest("activity-c"), "card-c-by")),
    /in app$/,
    "with no session known, the repo says whose it is",
  );
});
test("a card's links are over what's earlier, and at its foot once it scrolls, one time either way", async () => {
  const { side, rest } = await activity(
    [
      { id: "a", by: "nav", minutes: 1 },
      { id: "b", by: "nav", minutes: 5 },
    ],
    {
      terminals: [{ address: "t3", state: "live", program: claude, name: "nav", created_ms: 2 }],
      agents: [{ address: "t3", pane: "p3" }],
    },
  );
  for (const [content, scrolled] of [
    [0, 1],
    [900, 0],
  ]) {
    rest("activity-a");
    side.sections.cards.scroll.content = content;
    const inside = rest("activity-a"),
      links = (el) => findAll(el, (n) => /-session$/.test(n.elementId ?? "")).length;
    assert.match(text(inside), /1 more/);
    assert.deepEqual([links(inside), links(find(inside, "activity-a-says"))], [1, scrolled]);
  }
});
test("a doc moved while its answers go from here is marked sent where it went", async () => {
  let finish;
  const doc = asking(),
    moved = "~/.claude/plans/moved.md";
  const { cx, sections } = await open({
    terminals: [],
    shared: { "tc.docs.needs": [needs[0]], "tc.docs.questions": [doc] },
    hc: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  const { answering } = sections,
    group = () => sections.inbox.answers().groups[0];
  answering.pick(group(), group().asks[0], "a");
  const going = answering.send(group(), cx),
    answers = host.state.shared["tc.docs.answers"];
  // What the Docs page does when it finds a doc at a new path.
  host.state.shared["tc.docs.answers"] = { ...answers, [moved]: answers[doc.key] };
  await settle();
  finish({ code: 0, stdout: "", stderr: "" });
  await going;
  const kept = host.state.shared["tc.docs.answers"][moved];
  assert.ok(kept.said.k1.sent, "so Docs can't send it again from there");
  assert.equal(kept.sending, null);
});
test("a doc whose session was found only by its name is left to the Docs page, which says who would get the answers", async () => {
  const doc = asking({ to: { address: "t5", name: "fix-sign-in", guessed: true } });
  const { ids, row } = await open({
    terminals: [],
    shared: { "tc.docs.needs": [needs[0]], "tc.docs.questions": [doc] },
  });
  assert.deepEqual(ids(), [...EMPTY, `row-needs-${PICKS}`]);
  assert.match(text(row(`row-needs-${PICKS}`)), /Answer in the doc, since it may not be theirs/);
});
// ---- answers typed in chat, and questions sent back

const typedAt = (at, more) => ({
  id: "10",
  key: "board-10",
  title: "Menu look",
  pick: "b",
  says: "one list",
  note: "",
  back: false,
  doc: "",
  to: "",
  typed: "t1",
  at,
  ...more,
});
test("an answer typed in chat to HQ's board shows as sent and stops counting, and is taken once", async () => {
  const { sections, row, cx } = await answerHQ(),
    hear = (list) => sections.answering.hear(list, sections.inbox.answers().groups),
    open = sections.inbox.answers().open;
  hear([typedAt(5000)]);
  assert.match(went("10"), /Sent 10B: one list/);
  assert.equal(sections.inbox.answers().open, open - 1);
  // Changed here since, so reading the log again must not undo that.
  reopen("10", cx);
  click(row("choice-10-a"), cx);
  leaveOpen();
  hear([typedAt(5000)]);
  assert.match(text(row("question-row-10")), /10A: three sections/);
});
test("an answer typed in the session that asked is kept where Docs keeps it, and Docs is told", async () => {
  const doc = asking(),
    { sections, ids } = await answerHQ({
      terminals: [],
      shared: { "tc.docs.needs": [needs[0]], "tc.docs.questions": [doc] },
    });
  sections.answering.hear(
    [typedAt(Date.now(), { id: "1", key: "k1", pick: "a", doc: PICKS, to: "t5", typed: "t5" })],
    [],
  );
  const { pick, sent, asked } = host.state.shared["tc.docs.answers"][doc.key].said.k1;
  assert.deepEqual([pick, Boolean(sent), asked.to], ["a", true, "t5"]);
  assert.deepEqual(host.ran, [[`tc-docs.answered=${PICKS}`, undefined]]);
  assert.ok(!ids().includes(`row-needs-${PICKS}`));
});
test("a letter typed to HQ is kept as the choice it named, when the doc has another choice there", async () => {
  const wait = board.replace("a, pick: three sections / b: one list", "a, pick: wait / b: deploy"),
    at = Date.now();
  const { sections } = await answerHQ({
    files: { [BOARD]: wait, [PICKS]: "# Picks" },
    shared: worded("Deploy", "Wait"),
  });
  sections.answering.hear(
    [typedAt(at, { pick: "a", title: "Menu look", says: "wait" })],
    sections.inbox.answers().groups,
  );
  assert.deepEqual([docsAnswer().pick, docsAnswer().words, docsAnswer().sent], [null, "wait", at]);
  const same = await answerHQ({ files: { [BOARD]: wait, [PICKS]: "# Picks" }, shared: worded("Wait", "Deploy") });
  same.sections.answering.hear(
    [typedAt(at, { pick: "a", title: "Menu look", says: "wait" })],
    same.sections.inbox.answers().groups,
  );
  assert.equal(docsAnswer().pick, "a");
});
test("an answer reaches the doc though HQ took the line off its board first", async () => {
  const at = Date.now(),
    start = async (words, id = "10") => {
      const shared = worded("Three sections", "One list", words);
      shared["tc.docs.questions"][0].questions[0].id = id;
      const page = await answerHQ({ files: { [BOARD]: "## Needs you\n", [PICKS]: "# Picks" }, shared });
      return (more) => {
        page.sections.answering.hear([typedAt(at, { doc: PICKS, ...more })], page.sections.inbox.answers().groups);
        return host.state.shared["tc.docs.answers"][asking().key]?.said.k1;
      };
    };
  assert.deepEqual([(await start("Menu look"))().pick, docsAnswer().sent], ["b", at]);
  assert.equal((await start("How should the menu look?"))().pick, "b", "HQ worded it another way");
  assert.equal((await start("Menu look", null))().pick, "b", "the doc gives it no number");
  assert.equal((await start("Menu look", "4"))().pick, "b", "or another one");
  // What can't be told stays asked.
  assert.equal((await start("Delete the menu?"))({ says: "delete it" }), undefined, "another question by now");
  assert.equal((await start("Delete the menu?"))({ pick: "", says: "", note: "Later" }), undefined);
  assert.equal((await start("How should the menu look?", "4"))(), undefined);
  const other = async (labels, title, doc = {}) => {
    const shared = worded(...labels, title);
    Object.assign(shared["tc.docs.questions"][0], doc);
    const page = await answerHQ({ files: { [BOARD]: "## Needs you\n", [PICKS]: "# Picks" }, shared });
    return (more) => {
      page.sections.answering.hear([typedAt(at, { doc: PICKS, ...more })], page.sections.inbox.answers().groups);
      return host.state.shared["tc.docs.answers"][asking().key]?.said.k1;
    };
  };
  const yes = { title: "Push it to main?", pick: "a", says: "Yes" };
  assert.equal((await other(["Yes", "No"], "Delete the old files?"))(yes), undefined, "a yes to something else");
  const after = { at: at + 60_000 },
    before = { at: at - 60_000 };
  assert.equal((await other(["Two lists", "A grid"], "Menu look", after))(), undefined, "asked again with new choices");
  assert.ok(
    (await other(["Two lists", "A grid"], "Menu look", before))().sent,
    "HQ only called its choices something else",
  );
  const words = { pick: "", says: "", note: "More", who: "nav-menu" };
  assert.equal(
    (await other(["Two lists", "A grid"], "Menu look", after))(words),
    undefined,
    "a note isn't for the next",
  );
  const note = (await other(["Three sections", "One list"], "Menu look", before))(words);
  assert.deepEqual(
    [note.note, note.asked.who, note.asked.via],
    ["More", "nav-menu", true],
    "and it's still that session's",
  );
});
test("a question on HQ's board is its doc's, though the doc has it under another number", async () => {
  const shared = worded("Three sections", "One list", "Menu look");
  shared["tc.docs.questions"][0].questions[0].id = null;
  const { sections } = await answerHQ({ shared }),
    asks = sections.inbox.answers().groups.flatMap((group) => group.asks);
  assert.equal(asks.filter(({ title }) => /^menu look$/i.test(title)).length, 1, "asked once");
  sections.answering.link(sections.inbox.answers().groups);
  sections.answering.hear([typedAt(Date.now())], sections.inbox.answers().groups);
  assert.equal(docsAnswer().pick, "b");
  const waits = (inbox) => inbox.answers().waiting.map(({ id }) => id);
  assert.deepEqual(waits(sections.inbox), ["9"], "and it stays answered");

  // What was answered before HQ asked it again under another number is open again.
  const again = worded("Three sections", "One list", "Menu look");
  again["tc.docs.questions"][0].questions[0].id = "4";
  again["tc.docs.answers"] = { [asking().key]: { said: { k1: { pick: "a", note: "", sent: Date.now() - 60_000 } } } };
  const next = await answerHQ({ shared: again });
  next.sections.answering.link(next.sections.inbox.answers().groups);
  assert.deepEqual(waits(next.sections.inbox), ["9", "10"]);
  assert.equal(docsAnswer().pick, "a");
});
test("a letter typed before HQ changed its question's choices isn't taken for the new choice", async () => {
  const { sections, row } = await answerHQ(),
    hear = (more) =>
      sections.answering.hear([typedAt(5000, { title: "Menu look", ...more })], sections.inbox.answers().groups);
  hear({ pick: "a", says: "one list" });
  assert.match(text(row("question-row-10")), /Nav menuPicks$/, "still open");
  hear({ pick: "a", says: "Three sections.", at: 6000 });
  assert.match(went("10"), /Sent 10A: three sections/);
});
test("an answer typed for the question that had this number before leaves the new one open", async () => {
  const { sections } = await answerHQ(),
    open = sections.inbox.answers().open;
  sections.answering.hear(
    [typedAt(5000, { title: "Delete the menu", says: "one list" })],
    sections.inbox.answers().groups,
  );
  assert.equal(sections.inbox.answers().open, open);
});
test("an answer typed while HQ isn't there is taken once it is, and only once", async () => {
  const { sections, row, cx, tick } = await answerHQ({ terminals: [] }),
    list = [
      typedAt(5000, { title: "Menu look", says: "one list" }),
      typedAt(5000, { id: "9", key: "board-9", pick: "a", title: "Save the rule", says: "yes" }),
    ];
  sections.inbox.heard = list;
  sections.inbox.hear();
  sections.inbox.hear();
  host.state.terminals = [hq];
  tick();
  assert.match(went("10"), /Sent 10B: one list/);
  assert.match(went("9"), /Sent 9A/);
  reopen("10", cx);
  click(row("choice-10-a"), cx);
  leaveOpen();
  tick();
  sections.inbox.hear();
  assert.match(text(row("question-row-10")), /10A: three sections/, "changed here since");
});
test("an answer that waited for its question gives way to a newer one", async () => {
  const { sections, row, tick } = await answerHQ({ terminals: [] });
  sections.inbox.heard = [typedAt(5000, { title: "Menu look", says: "one list" })];
  sections.inbox.hear();
  sections.inbox.heard = [
    ...sections.inbox.heard,
    typedAt(6000, { pick: "a", title: "Menu look", says: "three sections" }),
  ];
  sections.inbox.hear();
  host.state.terminals = [hq];
  tick();
  tick();
  assert.match(went("10"), /Sent 10A: three sections/);
});
test("an answer typed as HQ writes its question is taken once the board is read, and one to a question long gone never is", async () => {
  const said = (at) => typedAt(at, { title: "Menu look", says: "one list" }),
    gone = board.replace(/- 10.*\n/, "");
  for (const [ago, takes] of [
    [1000, true],
    [300_000, false],
  ]) {
    const files = { [BOARD]: gone, [PICKS]: "# Picks" },
      { sections, row, cx, tick } = await answerHQ({ files });
    sections.inbox.heard = [said(Date.now() - ago)];
    sections.inbox.hear();
    files[BOARD] = board;
    await sections.load(cx);
    tick();
    assert.equal(/Sent 10B/.test(went("10")), takes, `${ago}`);
  }
});
test("an answer the log took late is heard, once, and never over one given after it", async () => {
  const { sections, tick } = await answerHQ({ terminals: [], shared: { "tc.docs.questions": [asking()] } }),
    said = () => host.state.shared["tc.docs.answers"]?.[asking().key]?.said ?? {};
  const now = Date.now(),
    one = (at, key, more) =>
      typedAt(now + at, {
        id: key.slice(1),
        key,
        pick: "a",
        says: "",
        title: "Q",
        doc: PICKS,
        to: "t5",
        typed: "t5",
        ...more,
      });
  const hear = (...list) => {
    sections.inbox.heard = list;
    sections.inbox.hear();
  };
  hear(one(2000, "k2"));
  hear(one(2000, "k2"), one(1000, "k1"), one(1500, "k2", { pick: "b" }));
  assert.deepEqual([said().k1?.pick, said().k2.pick, said().k2.sent], ["a", "a", now + 2000]);
  host.state.shared["tc.docs.answers"] = {}; // Asked afresh.
  hear(one(2000, "k2"));
  hear(one(2000, "k2"), one(1000, "k1"), one(1500, "k2", { pick: "b" }));
  tick();
  assert.deepEqual(said(), {}, "none is heard again, though the log was read in part once");
});
test("what was heard before the names were kept isn't heard again", async () => {
  const { sections } = await answerHQ({
    terminals: [],
    shared: { "tc.docs.questions": [asking()], "tc.side.heard": 2000 },
  });
  sections.inbox.heard = [
    typedAt(1000, { id: "1", key: "k1", pick: "a", title: "Q", doc: PICKS, to: "t5", typed: "t5" }),
  ];
  sections.inbox.hear();
  assert.deepEqual(host.state.shared["tc.docs.answers"] ?? {}, {});
});
test("the newest answer stands here too: one sent from Docs for the question in new words, and one read late", async () => {
  const start = async () => {
    const page = await answerHQ({ shared: worded("three sections", "one list") });
    for (const id of ["question-row-10", "choice-10-a", "send-10"]) click(page.row(id), page.cx);
    await settle();
    page.tick();
    return [
      page,
      host.state.shared["tc.docs.answers"][asking().key].said.k1,
      host.state.shared["tc.docs.questions"][0],
    ];
  };
  let [page, was, doc] = await start();
  host.state.shared["tc.docs.questions"] = [
    { ...doc, questions: [{ ...doc.questions[0], key: "k9", title: "The menu look?" }] },
  ];
  host.state.shared["tc.docs.answers"] = {
    [doc.key]: { said: { k1: was, k9: { ...was, pick: "b", sent: was.sent + 500 } } },
  };
  page.tick();
  page.tick();
  assert.match(went("10"), /Sent 10B/);

  [page, was, doc] = await start();
  host.state.shared["tc.docs.answers"] = {
    [doc.key]: { said: { k1: { pick: "b", note: "", corrects: { sent: was.sent, note: "" }, asked: was.asked } } },
  };
  page.sections.answering.hear(
    [typedAt(was.sent - 5000, { pick: "a", title: "Menu look", says: "three sections" })],
    page.sections.inbox.answers().groups,
  );
  const now = host.state.shared["tc.docs.answers"][doc.key].said.k1;
  assert.deepEqual([now.pick, now.sent ?? null], ["b", null], "a correction begun in Docs since");
});
test("an answer waiting for HQ outlives a read of the log that misses it, and an old one is never heard twice", async () => {
  const files = { [BOARD]: "## Needs you\n", [PICKS]: "# Picks" },
    page = await answerHQ({ files }),
    { sections } = page,
    now = Date.now(),
    hear = (...list) => {
      sections.inbox.heard = list;
      sections.inbox.hear();
    };
  const other = typedAt(now - 9000, { id: "7", key: "k7", doc: "/x.md" });
  hear(other, typedAt(now - 1000));
  hear(other); // Another window's, a moment older.
  files[BOARD] = board;
  await sections.load(page.cx);
  hear(other, typedAt(now - 1000));
  assert.match(went("10"), /Sent 10B/);

  const old = typedAt(now - 5 * 86_400_000, {
    id: "1",
    key: "k1",
    pick: "a",
    title: "Q",
    doc: PICKS,
    to: "t5",
    typed: "t5",
  });
  hear(old);
  hear();
  host.state.shared["tc.docs.answers"] = {}; // Asked afresh.
  hear(old);
  assert.equal(host.state.shared["tc.docs.answers"][asking().key], undefined);
});
test("a note HQ got with an answer counts as gone, though another was typed in chat meanwhile", async () => {
  let finish;
  const page = await answerHQ({
      shared: worded("three sections", "one list"),
      hc: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    }),
    ask = () => page.sections.inbox.answers().groups[0].asks.find((one) => one.id === "10"),
    { answering } = page.sections;
  click(page.row("question-row-10"), page.cx);
  click(page.row("choice-10-a"), page.cx);
  answering.keep(ask(), { ...answering.answer(ask()), note: "Until March" });
  click(page.row("send-10"), page.cx);
  answering.hear([typedAt(Date.now() + 5, { title: "Menu look" })], page.sections.inbox.answers().groups);
  await settle();
  finish({ code: 0, stdout: "", stderr: "" });
  await settle();
  assert.deepEqual([docsAnswer().pick, docsAnswer().note, Boolean(docsAnswer().sent)], ["b", "Until March", true]);
});
test("what went to HQ stands over an answer typed before it and heard while it was going", async () => {
  let finish;
  const page = await answerHQ({
    shared: worded("three sections", "one list"),
    hc: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  for (const id of ["question-row-10", "choice-10-a", "send-10"]) click(page.row(id), page.cx);
  page.sections.answering.hear(
    [typedAt(Date.now() - 60_000, { title: "Menu look" })],
    page.sections.inbox.answers().groups,
  );
  assert.equal(docsAnswer().pick, "b");
  await settle();
  finish({ code: 0, stdout: "", stderr: "" });
  await settle();
  assert.deepEqual([docsAnswer().pick, Boolean(docsAnswer().sent)], ["a", true]);
});
test("an answer that waited for HQ leaves a newer one alone, though that was changed since", async () => {
  const { sections, row, tick } = await answerHQ({ terminals: [] });
  sections.inbox.heard = [
    typedAt(5000),
    typedAt(6000, {
      id: "1",
      key: "k1",
      pick: "a",
      says: "",
      title: "Where does sign-in go?",
      doc: PICKS,
      to: "t5",
      typed: "t5",
    }),
  ];
  sections.inbox.hear();
  host.state.terminals = [hq];
  const ask = sections.inbox.answers().groups[0].asks.find((one) => one.id === "10");
  sections.answering.keep(ask, { pick: "a", note: "", sent: null, was: { pick: "b", sent: 5500 } });
  tick();
  assert.match(text(row("question-row-10")), /Your pick 10A/);
  assert.equal(host.state.shared["tc.side.heard"], 6000, "what came after it isn't heard again");
  assert.deepEqual(host.state.shared["tc.side.unheard"], []);
  host.state.shared["tc.side.unheard"] = ["1 board-9"];
  sections.inbox.hear();
  assert.deepEqual(host.state.shared["tc.side.unheard"], [], "one that's no longer in the log is let go");
});
test("an answer that waited for HQ keeps a note written meanwhile, which still has to go", async () => {
  const { sections, tick } = await answerHQ({ terminals: [], shared: worded("Three sections", "One list") });
  sections.inbox.heard = [typedAt(5000)];
  sections.inbox.hear();
  host.state.shared["tc.docs.answers"] = { [asking().key]: { said: { k1: { pick: null, note: "only on weekdays" } } } };
  host.state.terminals = [hq];
  tick();
  assert.deepEqual(
    [docsAnswer().pick, docsAnswer().note, docsAnswer().sent, docsAnswer().was.sent],
    ["b", "only on weekdays", null, 5000],
  );
});
test("an answer typed in chat leaves a note still to send in Docs, unless it says the same or that note went before", async () => {
  const doc = asking(),
    hear = async (kept, more = {}) => {
      const { sections } = await answerHQ({
        terminals: [],
        shared: {
          "tc.docs.needs": [needs[0]],
          "tc.docs.questions": [doc],
          "tc.docs.answers": { [doc.key]: { said: { k1: kept } } },
        },
      });
      sections.answering.hear(
        [typedAt(9000, { id: "1", key: "k1", pick: "a", doc: PICKS, to: "t5", typed: "t5", ...more })],
        [],
      );
      const { pick, note, sent, was } = host.state.shared["tc.docs.answers"][doc.key].said.k1;
      return [pick, note, sent, was?.sent ?? null];
    };
  assert.deepEqual(
    await hear({ pick: null, note: "Keep until March" }),
    ["a", "Keep until March", null, 9000],
    "the pick went, and the note still has to",
  );
  assert.deepEqual(await hear({ pick: "b", note: "" }), ["a", "", 9000, null], "a pick gives way to the later one");
  assert.deepEqual(await hear({ pick: null, note: "Keep until March" }, { note: "Keep until March" }), [
    "a",
    "Keep until March",
    9000,
    null,
  ]);
  assert.deepEqual(
    await hear({ pick: "b", note: "Until March", was: { pick: "a", note: "Until March", sent: 5000 } }, { pick: "b" }),
    ["b", "", 9000, null],
    "told already, with the answer it corrects",
  );
  assert.deepEqual(
    await hear({ pick: "b", note: "Until March", corrects: { sent: 5000, note: "Until March" } }, { pick: "b" }),
    ["b", "", 9000, null],
    "or with the one opened again in Docs",
  );
});
test("a second answer typed in chat leaves no words of the first beside it", async () => {
  const wait = board.replace("a, pick: three sections / b: one list", "a, pick: wait / b: deploy"),
    { sections } = await answerHQ({ files: { [BOARD]: wait, [PICKS]: "# Picks" }, shared: worded("Hold", "Deploy") });
  const hear = (...said) => sections.answering.hear(said, sections.inbox.answers().groups);
  hear(typedAt(5000, { pick: "a", says: "wait" }));
  assert.equal(docsAnswer().words, "wait");
  hear(typedAt(6000, { pick: "b", says: "deploy" }));
  assert.deepEqual([docsAnswer().pick, docsAnswer().words], ["b", null]);
});
test("a question of only common words is answered from chat too", async () => {
  const { sections, row } = await answerHQ({
    files: { [BOARD]: board.replace("menu look", "should we go?"), [PICKS]: "# Picks" },
  });
  sections.answering.hear([typedAt(5000, { title: "Should we go?" })], sections.inbox.answers().groups);
  assert.match(went("10"), /Sent 10B/);
});
test("answers sent from Docs or here aren't taken a second time from the log", async () => {
  const { sections } = await answerHQ({ terminals: [], shared: { "tc.docs.questions": [asking()] } });
  sections.answering.hear([typedAt(Date.now(), { key: "k1", doc: PICKS, typed: "" })], []);
  assert.equal(host.state.shared["tc.docs.answers"], undefined);
});
test("a question sent back to HQ is off the count, on its worker's row, where it stays once that worker rests, and back once both have closed", async () => {
  const at = Date.now(),
    real = Date.now,
    menu = {
      address: "t2",
      state: "live",
      name: "nav-menu",
      parent: "t1",
      program: claude,
      status: "working",
      report: { msg: "Drawing three more" },
    };
  const { sections, row } = await answerHQ({
      terminals: [{ ...hq, status: "working" }, menu],
      agents: [{ address: "t1", pane: "p1", status: "working", program: claude }],
      localStorage: { "idle.open": "true" },
    }),
    groups = () => sections.inbox.answers().groups,
    open = sections.inbox.answers().open;
  sections.answering.hear([typedAt(at, { pick: "", note: "Show more", back: true })], groups());
  assert.equal(sections.inbox.answers().open, open - 1);
  const { AgentList } = await loadMod("tc-side/agents.js"),
    list = new AgentList({ timer: { every() {} } }, false),
    status = () => text(find({ children: list.rows(theme()) }, "status-t2"));
  assert.equal(status(), "Reworking question 10: Drawing three more");
  try {
    // HQ waits as long as any worker does, so it's the worker's own rest that counts.
    const look = (minutes) => {
      Date.now = () => at + minutes * 60_000;
      sections.answering.follow(groups());
    };
    look(1);
    host.state.terminals = [
      { ...hq, status: "working" },
      { ...menu, status: "idle" },
    ];
    look(2);
    look(3);
    assert.equal(sections.inbox.answers().open, open - 1);
    assert.equal(status(), "Drawing three more", "it rests, so it isn't on it now");
    const [ask] = groups()
        .flatMap(({ asks }) => asks)
        .filter(({ id }) => id === "10"),
      back = () => Boolean(sections.answering.answer(ask).returned),
      there = host.state.terminals;
    assert.equal(back(), false);
    // The groups as they were, since the ones to ask go with HQ.
    const asked = [{ asks: [ask] }];
    host.state.terminals = [{ ...menu, address: "t9", name: "other" }];
    for (const minutes of [20, 21]) {
      Date.now = () => at + minutes * 60_000;
      sections.answering.follow(asked);
    }
    assert.equal(back(), true);
    host.state.terminals = there;
    sections.answering.follow(asked);
    assert.equal(back(), false, "and with it again once HQ is back");
  } finally {
    Date.now = real;
  }
  assert.equal(sections.inbox.answers().open, open - 1);
});
test("a question HQ words another way keeps what was sent, and one with other choices is asked again", async () => {
  const files = { [BOARD]: board, [PICKS]: "# Picks" },
    { sections, row, cx } = await answerHQ({ files });
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
  await settle();
  files[BOARD] = board.replace("menu look", "the *menu* look");
  await sections.load(cx);
  assert.match(went("10"), /The \*menu\* look.*Sent 10B/);
  files[BOARD] = files[BOARD].replace("one list", "two lists");
  await sections.load(cx);
  assert.doesNotMatch(text(row("question-row-10")), /Sent/);
});
test("a question HQ turns into its opposite is asked again, on its board alone or with a doc that still has the old one", async () => {
  const says = (words) =>
    board.replace("menu look (a, pick: three sections / b: one list)", `${words} (a, pick: yes / b: no)`);
  for (const shared of [{ "tc.docs.needs": [] }, worded("yes", "no")]) {
    const files = { [BOARD]: says("enable public file sharing"), [PICKS]: "# Picks" },
      { sections, row, cx } = await answerHQ({ files, shared });
    for (const id of ["question-row-10", "choice-10-a", "send-10"]) click(row(id), cx);
    await settle();
    sections.answering.link(sections.inbox.answers().groups);
    files[BOARD] = says("enable the public file sharing");
    await sections.load(cx);
    assert.match(went("10"), /Sent 10A/, "the same question");
    sections.answering.link(sections.inbox.answers().groups);
    files[BOARD] = says("disable public file sharing");
    await sections.load(cx);
    assert.doesNotMatch(text(row("question-row-10")), /Sent/);
    assert.ok(sections.inbox.answers().waiting.some((ask) => ask.id === "10"));
    const kept = () => host.state.shared["tc.docs.answers"]?.[asking().key],
      old = shared["tc.docs.questions"] && docsAnswer();
    for (const id of ["question-row-10", "choice-10-b", "send-10"])
      if (id !== "question-row-10" || !row("choice-10-b")) click(row(id), cx);
    await settle();
    assert.match(went("10"), /Sent 10B/);
    if (old)
      assert.deepEqual([docsAnswer(), kept().early], [old, undefined], "the doc's old question keeps its own answer");
  }
});
test("a question HQ turned around stays asked, whatever HQ or the doc does to it next, until it's answered", async () => {
  const line = (words, choices = "a, pick: yes / b: no") =>
    board.replace("menu look (a, pick: three sections / b: one list)", `${words} (${choices})`);
  const start = async (shared = worded("yes", "no", asking().questions[0].title)) => {
    const files = { [BOARD]: line("enable public file sharing"), [PICKS]: "# Picks" },
      page = await answerHQ({ files, shared });
    for (const id of ["question-row-10", "choice-10-a", "send-10"]) click(page.row(id), page.cx);
    await settle();
    page.tick();
    const save = async (words) => {
      files[BOARD] = words;
      await page.sections.load(page.cx);
      page.tick();
      return page.row("question-row-10") ? /Sent/.test(text(page.row("question-row-10"))) : Boolean(went("10"));
    };
    return { ...page, save };
  };
  const edited = await start();
  assert.equal(await edited.save(line("disable public file sharing")), false);
  assert.equal(await edited.save(line("disable the public file sharing")), false, "one more small edit");
  assert.equal(await edited.save(line("disable the public file sharing", "a, pick: yes, today / b: no")), false);

  assert.equal(
    await (await start()).save(line("enable public file sharing", "a, pick: no / b: yes")),
    false,
    "its choices swapped",
  );

  const older = await start(),
    { links } = host.state.shared["tc.side.answers"];
  for (const key of Object.keys(links))
    links[key] = { doc: links[key].doc, key: links[key].key, options: links[key].options };
  older.tick();
  assert.equal(
    await older.save(line("disable public file sharing")),
    false,
    "answered before links kept what was asked",
  );

  const doc = await start(),
    title = asking().questions[0].title;
  assert.equal(await doc.save(line("disable public file sharing")), false);
  const {
    "tc.docs.questions": [read],
    "tc.docs.answers": answers,
  } = host.state.shared;
  answers[read.key].said.k9 = answers[read.key].said.k1;
  host.state.shared["tc.docs.questions"] = [
    { ...read, questions: [{ ...read.questions[0], key: "k9", title: `**${title}**` }] },
  ];
  assert.equal(
    await doc.save(line("disable public file sharing ")),
    false,
    "the doc only writes its old one another way",
  );

  delete answers[read.key].said.k1.asked;
  host.state.shared["tc.docs.questions"] = [read];
  assert.equal(
    await doc.save(line("disable all public file sharing")),
    false,
    "nor when nothing says what its answer was to",
  );

  const links10 = () =>
      Object.values(host.state.shared["tc.side.answers"].links).filter((link) => link.id === "10").length,
    gone = await start();
  await gone.save(board.replace(/- 10.*\n/, ""));
  assert.deepEqual(
    [host.state.shared["tc.side.answers"].open, links10()],
    [["9"], 1],
    "Docs is told which are still on the board",
  );
  assert.equal(await gone.save(line("disable public file sharing")), false, "off the board for a while");
  assert.equal(links10(), 1, "only the line that's there now has the number");
  const old = await start();
  docsAnswer().sent -= 2 * 86400_000;
  await old.save(board.replace(/- 10.*\n/, ""));
  assert.equal(links10(), 0, "and it's let go after a day");
  const same = await start();
  await same.save(board.replace(/- 10.*\n/, ""));
  assert.equal(await same.save(line("enable public file sharing")), true, "and the same question comes back answered");
});
test("a doc's question that says something else since its answer went to HQ gets a row of its own", async () => {
  const { row, cx, tick, ids } = await answerHQ({
      shared: { ...worded("three sections", "one list", "Where does sign-in go?"), "tc.docs.needs": [needs[0]] },
    }),
    [doc] = host.state.shared["tc.docs.questions"];
  for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
  await settle();
  const says = (title) => {
    host.state.shared["tc.docs.questions"] = [{ ...doc, questions: [{ ...doc.questions[0], key: "k9", title }] }];
    tick();
    return ids().includes(`row-needs-${PICKS}`);
  };
  assert.equal(says("**Where** does sign-in go"), false, "the same question");
  assert.equal(says("Where does sign-out go?"), true);
  reopen("10", cx);
  click(row("choice-10-a"), cx);
  assert.equal(says("Where does sign-out go?"), true, "nor is a change to the old answer about it");
});
test("a correction started on the Docs page shows here, though the doc has worded its question another way since", async () => {
  const { row, cx, tick } = await answerHQ({ shared: worded("three sections", "one list") }),
    [doc] = host.state.shared["tc.docs.questions"];
  for (const id of ["question-row-10", "choice-10-a", "send-10"]) click(row(id), cx);
  await settle();
  tick();
  const was = docsAnswer();
  host.state.shared["tc.docs.questions"] = [
    { ...doc, questions: [{ ...doc.questions[0], key: "k9", title: "The menu look?" }] },
  ];
  const now = (more) => {
    host.state.shared["tc.docs.answers"] = {
      [doc.key]: { said: { k1: was, k9: { pick: "b", note: "", asked: was.asked, ...more } } },
    };
    tick();
    return went("10") || text(row("question-row-10"));
  };
  assert.match(
    now({ corrects: { sent: was.sent - 1 } }),
    /Sent 10A/,
    "one from before that answer is no correction of it",
  );
  assert.match(now({ corrects: { sent: was.sent } }), /Your pick 10B/);
});
test("a pick on a question that was sent back, taken back, leaves it sent back", async () => {
  const at = Date.now(),
    { sections, row, cx } = await answerHQ(),
    groups = () => sections.inbox.answers().groups,
    ten = () => sections.answering.answer(groups()[0].asks.find((ask) => ask.id === "10"));
  sections.answering.hear([typedAt(at, { pick: "", note: "Show more", back: true })], groups());
  const before = ten();
  reopen("10", cx);
  click(row("choice-10-a"), cx);
  assert.deepEqual([ten().pick, ten().note, ten().told.text], ["a", "", "Show more"], "the old note went already");
  click(row("choice-10-a"), cx);
  assert.deepEqual([ten().back, ten().sent, ten().note, ten().asked], [true, at, "Show more", before.asked]);
});
test("a pick not sent yet stays when HQ writes its question another way", async () => {
  const files = { [BOARD]: board, [PICKS]: "# Picks" },
    { sections, row, cx } = await answerHQ({ files }),
    ten = () => sections.answering.answer(sections.inbox.answers().groups[0].asks.find((ask) => ask.id === "10"));
  click(row("question-row-10"), cx);
  click(row("choice-10-b"), cx);
  assert.equal(ten().pick, "b");
  files[BOARD] = board.replace("one list", "One list.");
  await sections.load(cx);
  assert.equal(ten().pick, "b");
  files[BOARD] = board.replace("one list", "two lists");
  await sections.load(cx);
  assert.equal(ten().pick ?? null, null, "b is another choice now");
});
test("a note that was sent back isn't offered to send again, and shows as sent", async () => {
  const at = Date.now() - 60_000,
    said = {
      k1: { pick: null, note: "", sent: null, returned: true, told: { text: "Show more", at }, asked: { id: "1" } },
    };
  const { ids, row, cx } = await answerHQ({
    terminals: [],
    shared: {
      "tc.docs.needs": needs,
      "tc.docs.questions": [asking()],
      "tc.docs.answers": { [asking().key]: { said } },
    },
  });
  assert.ok(!ids().includes(DOC_ID), "nothing is left to send");
  click(row(`question-row-${PICKS}-k1`), cx);
  assert.match(text(row(`told-${PICKS}-k1`)), /^Your last note, sent .*: Show more$/);
  for (const id of [`choice-${PICKS}-k1-a`, DOC_ID]) click(row(id), cx);
  await settle();
  const { pick, sent, told } = host.state.shared["tc.docs.answers"][asking().key].said.k1;
  assert.deepEqual([pick, Boolean(sent), told], ["a", true, null], "answered, so that round is over");
});
test("a doc whose questions are all answered but asks for something else has its own row", async () => {
  const { ids, rest } = await answerHQ({
    terminals: [],
    shared: {
      "tc.docs.needs": [{ ...needs[0], points: ["Six failed."] }],
      "tc.docs.questions": [asking()],
      "tc.docs.answers": { [asking().key]: { said: { k1: { pick: "a", sent: Date.now() - 3600_000 } } } },
    },
  });
  assert.deepEqual(ids(), [...EMPTY, `row-needs-${PICKS}`]);
  assert.match(text(rest(`needs-${PICKS}`)), /In shortSix failed\.$/, "the answered question isn't asked again");
});
test("a note HQ hasn't passed on yet is with HQ, however long the one it's for rests", async () => {
  const at = Date.now(),
    real = Date.now,
    menu = { address: "t2", state: "live", name: "nav-menu", parent: "t1", program: claude, status: "idle" };
  const { sections } = await answerHQ({ terminals: [{ ...hq, status: "working" }, menu] }),
    groups = () => sections.inbox.answers().groups,
    open = sections.inbox.answers().open;
  sections.answering.hear([typedAt(at, { pick: "", note: "Show more", back: true })], groups());
  try {
    const look = (minutes) => {
      Date.now = () => at + minutes * 60_000;
      sections.answering.follow(groups());
      return sections.inbox.answers().open;
    };
    assert.deepEqual([look(1), look(5)], [open - 1, open - 1]);
    look(11);
    assert.equal(look(12), open - 1);
  } finally {
    Date.now = real;
  }
});
const OPENED = { opened: true };
test("Decided folds and opens again in the Inbox's card with nothing waiting on you", async () => {
  const { side, cx, row } = await checked(),
    { card } = side.inbox;
  assert.ok(row("answer-clear") && row("answer-card-inside"));
  for (const look of [true, false, true]) {
    assert.ok(row("answer-card-inside"));
    assert.equal(card.look, look);
    click(row("section-decided"), cx);
  }
  // Pointing at it another time starts over.
  side.inbox.peeks.reset();
  row("answer-clear");
  assert.equal(card.open, false);
});
test("the Inbox's check says what it is, also with something decided lately", async () => {
  const { row } = await checked();
  assert.equal(style(row("answer-clear"), "accessibility_label"), "Inbox: nothing needs you");
});
test("in the Inbox's card a long answer has no tooltip that would keep its own card back", async () => {
  const long = "word ".repeat(60).trim(),
    [entry] = [{ id: "e", kind: "decided", minutes: 5, ...answered("7", "a", "blue", "b, red", null) }];
  entry.answers[0].title = long;
  const { row } = await checked({ entries: () => [entry] }),
    its = row("decided-#7");
  assert.ok(its);
  assert.deepEqual(
    findAll(its, (el) => /^decided-#7-(?!lit)/.test(el.elementId ?? "")).map((el) => el.elementId),
    [],
  );
});
test("the Decided film presses the same heading to open and close without moving the Inbox above it", async () => {
  const { row, rows, cx, side } = await inbox(),
    { open, close = open } = MOVES.find(({ name }) => name === "inbox-decided"),
    above = () => [
      style(row("inbox-room"), "max_h"),
      style(row("section-decided"), "mt"),
      side.inbox.scroll.offset().y,
    ];
  side.inbox.missed = (t) => [side.inbox.lay("tall", side.inbox.quietRow(t, "tall", "Tall", null))];
  side.inbox.sizes.set("tall", 2000);
  side.inbox.scroll.y = 80;
  const before = above();
  for (const [steps, shown] of [
    [open, true],
    [close, false],
  ]) {
    const [[id]] = steps;
    const target = row(id);
    assert.ok(target, `the Inbox has no row named ${id}`);
    assert.equal(target.elementId, "section-decided");
    click(target, cx);
    assert.deepEqual(above(), before);
    cx.after.splice(0).forEach((fn) => fn(cx));
    assert.equal(rows().length > 0, shown);
    assert.deepEqual(above(), before);
  }
});
test("Decided opens what you last answered, with every choice on its own line and what you picked checked", async () => {
  const { doc, row, rows, cx } = await inbox(),
    arrows = () => (row("section-decided"), arrowsOf(row("section-decided"))),
    over = () => cx.after.splice(0).forEach((fn) => fn(cx));
  assert.deepEqual([rows(), arrows()], [[], ["chevron-right.svg"]], "closed until you ask");
  click(row("section-decided"), cx);
  // Herdr says nothing of a pointer that rests, so the one it just opened under keeps its arrow until it leaves.
  const layer = () => find(row("section-decided"), "arrow-decided-arrow");
  assert.deepEqual(arrows(), ["chevron-down.svg"]);
  layer().handlers.on_hover(true, cx);
  assert.deepEqual(arrows(), ["chevron-down.svg"]);
  layer().handlers.on_hover(false, cx);
  assert.deepEqual(arrows(), [], "its icon is back in the arrow's place");
  assert.notEqual(style(find(row("section-decided"), "arrow-decided-arrow").hoverStyle, "text_color"), NO_FILL);
  assert.deepEqual(rows(), [`${doc}#10`, `${doc}#11`, "#7"]);
  const ten = row(`decided-${doc}#10`);
  assert.match(
    text(ten),
    /^10Question 10\d+:\d\d[ap]mAThreeYou picked BOne listCNone$/,
    "in the order they were asked",
  );
  assert.equal(findAll(ten, (el) => el.kind === "svg" && el.arg === "mods/tc-docs/check.svg").length, 1);
  assert.equal(
    text(row(`decided-${doc}#11`)),
    "11Question 11You picked ABlueBRed",
    "sent along with the one above, which has the time for both",
  );
  assert.match(text(row("decided-#7")), /^7Question 7\d+:\d\d[ap]m/);
  click(row("section-decided"), cx);
  assert.equal(rows().length, 3, "still there while it closes");
  over();
  assert.deepEqual([rows(), host.ran], [[], []]);
});
const READS = ["looks", "export", "nav"].map((task) => ({
  path: `/home/docs/${task}/plan.md`,
  title: `About ${task}`,
  says: "One page wins.",
  minutes: 4,
  pictures: task === "looks" ? 3 : 0,
  why: "",
  at: NOW,
  points: [],
}));
test("what's under the Inbox is drawn again once the Inbox is another height over the light, or its fades would be where they were", async () => {
  const { side, cx } = await inbox({ entries: () => [], none: true, shared: { "tc.docs.reads": READS } }),
    { inbox: own } = side;
  let told = 0;
  own.told = () => told++;
  const after = (light) => {
    Object.assign(own.split, { light, inbox: own.need() + 96, dragged: 100 });
    own.fits = JSON.stringify(own.most());
    told = 0;
    cx.after.length = 0;
    own.fitSoon(cx);
    cx.after.splice(0).forEach((fn) => fn(cx));
    return told;
  };
  assert.deepEqual([after(0), after(187)], [0, 1]);
  // Past where the light ends, nothing under it is in the light however tall it is, and a draw of them all takes about 30ms.
  assert.equal(after(own.need()), 0);
  assert.equal(after(own.need() + 1), 1);
});
test("Reads stays as you left it, opens a doc, and isn't there while something waits on you", async () => {
  const page = await inbox({ entries: () => [], none: true, shared: { "tc.docs.reads": READS } }),
    { row, cx, side } = page,
    shown = () => READS.filter(({ path }) => row(`read-${path}`)).map(({ title }) => title);
  assert.deepEqual(
    [text(row("section-reads")), shown()],
    ["Reads2", []],
    "closed until you open it, with how many there are, as Decided has it",
  );
  assert.equal(side.inbox.answers().open, 0);
  click(row("section-reads"), cx);
  cx.after.splice(0).forEach((fn) => fn(cx));
  assert.deepEqual(shown(), ["About looks", "About export"]);
  assert.equal(localStorage.getItem("reads.open"), "true");
  const pictures = (at) =>
    findAll(row(`read-${READS[at].path}`), (el) => el.kind === "svg" && /image\.svg$/.test(el.arg)).length;
  assert.match(text(row(`read-${READS[0].path}`)), /4 min readOne page wins\.$/);
  // As tall as the Inbox's other rows of two lines.
  const [why] = findAll(row(`read-${READS[0].path}`), (el) => text(el) === "One page wins." && style(el, "mt"));
  assert.deepEqual([style(why, "mt"), style(row(`read-${READS[0].path}`), "py")], [4, 6]);
  assert.deepEqual([pictures(0), pictures(1)], [1, 0]);
  click(row(`read-${READS[0].path}`), cx);
  assert.deepEqual(host.ran.at(-1)[0], `tc-docs.read-worth=${READS[0].path}`);

  host.state.shared["tc.docs.needs"] = [{ path: "/home/docs/a.md", title: "A", ask: "Choose.", at: Date.now() }];
  assert.equal(
    atNoonNow(() => row("section-reads")),
    null,
  );
  host.state.shared["tc.docs.needs"] = [];
  assert.deepEqual(shown(), ["About looks", "About export"], "and open again after");
  const { board } = side.inbox;
  side.inbox.board = { ...board, unreadable: true };
  assert.equal(row("section-reads"), null, "a board nobody can read may be asking");
  side.inbox.board = { ...board, found: true };
  side.inbox.questions = [{ id: "9", title: "Save the rule", options: [] }];
  assert.equal(row("section-reads"), null, "HQ closed with a question open");
  Object.assign(side.inbox, { board, questions: [] });
  assert.ok(row("section-reads"));
  host.state.shared["tc.docs.reads"] = [];
  assert.equal(row("section-reads"), null, "nothing worth reading");
});
// The sidebar's two distances, and that no section has one of its own (Tommy, 12/28). A heading stands as far from what's over it open as
// folded, so a press on one never moves it.
const HEADS =
  /^(section-(?!answer|.*(-lit|-top|-look|-kept)$)|agent-section-(?!arrow)|picks-(on|waiting|settled)$|set-aside$)/;
test("every heading has the same room over it, and every open section's last row the same under it", async (t) => {
  const { setStill, isStill } = await import("../../shared/motion.js"),
    was = isStill();
  t.after(() => setStill(was));
  setStill(true); // Each press is over at once.
  const named = { one: "working", two: "blocked", three: "idle", four: "idle" };
  const page = await sidebar(430, {
    ...UNDER,
    terminals: [
      ...UNDER.terminals,
      ...Object.entries(named).map(([name, status]) => ({
        address: name,
        state: "live",
        program: claude,
        name,
        status,
      })),
    ],
    agents: Object.entries(named).map(([name, status], seq) => ({
      address: name,
      status,
      seq,
      pane: `p-${name}`,
      tab: `tab-${name}`,
      tab_name: "1",
      space: "s1",
      space_name: "app",
      title: "",
      program: claude,
      pinned: name === "four",
      focused: false,
    })),
    spaces: [{ id: "s1", name: "app", tabs: Object.keys(named).map((name) => ({ id: `tab-${name}`, name: "1" })) }],
    shared: { "agents.sort": "priority" },
  });
  const agents = pressEach({
    root: () => find(page.draw(), "sheet-agents"),
    cx: page.cx,
    heads: HEADS,
    rows: /^(agent-(?!section)|work-|activity-)/,
  });
  assert.deepEqual(agents, [
    "agent-section-pinned",
    "agent-section-status-blocked",
    "agent-section-status-working",
    "agent-section-status-idle",
    "section-folder",
    "section-activity",
  ]);

  const reads = await inbox({ shared: { "tc.docs.reads": READS } });
  const { inbox: list } = reads.side,
    pick = (row, state) => ({ row, title: `Question ${row}`, words: "Blue", path: null, at: Date.now(), ...state });
  list.pickRows = () => [
    pick("1", { turns: true }),
    pick("2", { turns: true }),
    pick("3", { is: "done" }),
    pick("4", { is: "done" }),
  ];
  const its = pressEach({
    root: () => find(reads.draw(), "sheet-inbox-part"),
    cx: reads.cx,
    heads: HEADS,
    rows: /^(read-|decided-row-|pick-)/,
  });
  assert.deepEqual(its, ["picks-on", "picks-waiting", "section-decided", "section-reads"]);
});
test("Reads is there in the first draw of a new copy with a project picked, and its rows are as tall as the open list's after the card", async () => {
  const { row, side } = await inbox({
      entries: () => [],
      none: true,
      shared: {
        "tc.docs.reads": READS,
        "tc.projects": { active: ["shop", "billing"], of: {}, names: {}, spaces: {} },
        "tc.projects.only": "shop",
      },
      localStorage: { "reads.open": "true" },
    }),
    { inbox: own } = side;
  own.sessions = undefined; // As it starts, and here nothing has been drawn yet.
  assert.ok(row("sheet-inbox-part"));
  const page = await inbox({
      entries: () => [],
      none: true,
      shared: { "tc.docs.reads": READS },
      localStorage: { "reads.open": "true" },
    }),
    card = new Map();
  page.row("reads-part");
  page.side.inbox.sizes.delete("reads-end");
  page.side.inbox.heights = card; // Since the card was open.
  assert.ok(page.row("reads-part"));
  assert.deepEqual([card.has("reads-end"), page.side.inbox.sizes.has("reads-end")], [false, true]);
});
test("Reads stays on the next line throughout both folds, and only its rows change the Inbox's height", async (t) => {
  const { setStill, isStill } = await import("../../shared/motion.js"),
    was = isStill();
  t.after(() => setStill(was));
  for (const lately of [[], [{ row: "#3", id: "3", at: Date.now() }]]) {
    const { row, cx, side } = await inbox({ entries: () => [], none: true, shared: { "tc.docs.reads": READS } }),
      { inbox: own } = side,
      look = () => {
        own.lately = lately;
        const [first] = kids(row("reads-part"));
        assert.equal(first.elementId, "section-reads");
        assert.equal(style(first, "mt"), undefined);
        return own.need() - own.tall(own.reads.laid);
      };
    const closed = look();
    assert.equal(Boolean(row("section-decided")), lately.length > 0);
    for (const still of [false, true]) {
      setStill(still);
      for (const open of [true, false]) {
        tap(row("section-reads"), cx);
        assert.equal(look(), closed);
        assert.equal(own.reads.folding, !still);
        cx.frames();
        assert.equal(look(), closed);
        cx.after.splice(0).forEach((fn) => fn(cx));
        assert.equal(look(), closed);
        assert.equal(Boolean(row("reads-fold")), open);
      }
    }
  }
});
test("under a full Inbox, Reads opens to a whole doc without shrinking the list above", async () => {
  const { row, cx, side } = await inbox({
      room: 800,
      entries: () => [],
      none: true,
      shared: { "tc.docs.reads": READS },
    }),
    { inbox: own } = side;
  own.missed = (t) => [own.lay("tall", own.quietRow(t, "tall", "Tall", null))];
  own.sizes.set("tall", 2000);
  for (const { path } of READS) own.sizes.set(`read-${path}`, 50);
  const room = () => style(row("inbox-room"), "max_h"),
    closed = room(),
    seen = [];
  for (let press = 0; press < 2; press++) {
    tap(row("section-reads"), cx);
    for (let i = 0; i < 3; i++) {
      seen.push(room());
      cx.after.splice(0).forEach((fn) => fn(cx));
    }
    seen.push(room());
    const available = style(row("reads-part"), "max_h") - own.reads.least();
    if (press) assert.equal(available, 0);
    else assert.ok(available >= 50, `only ${available}px for a doc`);
  }
  assert.ok(closed > 0 && closed < 2000);
  assert.deepEqual([...new Set(seen)], [closed]);
});
test("a right click on a doc under Reads puts its row out, and one waved off from that menu keeps its place with Undo", async () => {
  const { row, cx, side } = await inbox({ entries: () => [], none: true, shared: { "tc.docs.reads": READS } }),
    id = `read-${READS[0].path}`,
    lit = () => side.inbox.motion.over.has(id);
  click(row("section-reads"), cx);
  cx.after.splice(0).forEach((fn) => fn(cx));
  find(row(id), `${id}-lit`).handlers.on_hover(true, cx);
  assert.ok(lit());
  row(id).handlers["on_mouse_down right"]({ position: { x: 90, y: 400 } }, cx);
  assert.equal(lit(), false, "or it stays lit, with its button there, once the menu has closed");
  const [did, { props }] = host.ran.at(-1);
  assert.deepEqual([did, props.tab, props.target], ["openOverlay", "read", { path: READS[0].path }]);
  // As the menu does it (tc-menu/items.js), and Docs then says what's left.
  const wave = (ago) => {
      host.state.shared["tc.docs.reads"] = READS;
      Object.assign(side.inbox.reads, { stays: 0 });
      row(id);
      host.state.shared["tc.reads.waved"] = { path: READS[0].path, at: atNoonNow(() => Date.now()) - ago };
      host.state.shared["tc.docs.reads"] = READS.slice(1);
      cx.after.length = 0;
      assert.match(text(row(id)), /Won't show here again/);
    },
    ending = () => cx.after.filter(({ ms }) => ms > 6900 && ms <= 7000);
  wave(20);
  click(row(`${id}-undo`), cx);
  assert.deepEqual(host.ran.at(-1)[0], `tc-docs.wave-back=${READS[0].path}`);
  wave(10);
  assert.equal(ending().length, 1, "it's drawn again when its time is up, however quiet the window is");
  // A question that comes in meanwhile takes all of Reads away, as ever, and the rest is back once it's dealt with.
  host.state.shared["tc.docs.needs"] = [{ path: "/home/docs/a.md", title: "A", ask: "Choose.", at: Date.now() }];
  assert.equal(row("section-reads"), null);
  host.state.shared["tc.docs.needs"] = [];
  assert.equal(row(id), null);
  assert.ok(row(`read-${READS[1].path}`));
  // By the keyboard, with the pointer elsewhere.
  host.state.shared["tc.docs.reads"] = READS;
  cx.after.length = 0;
  const stop = row(`${id}-off-stop`);
  atNoonNow(() => stop.handlers.on_key_down({ key: "enter" }, cx)); // By the clock the rows are drawn by, or this fails before noon.
  host.state.shared["tc.docs.reads"] = READS.slice(1);
  assert.match(text(row(id)), /Won't show here again/);
  assert.equal(ending().length, 1);
});
test("a doc waved off keeps its place with an Undo until the pointer has left the list", async () => {
  const { row, cx, side } = await inbox({
      entries: () => [],
      none: true,
      shared: { "tc.docs.reads": READS },
      localStorage: { "reads.open": "true" },
    }),
    [first, , third] = READS.map(({ path }) => `read-${path}`);
  row(first);
  side.inbox.pointed(true, cx);
  click(row(`${first}-off`), cx);
  assert.deepEqual(host.ran.at(-1)[0], `tc-docs.wave-off=${READS[0].path}`);
  host.state.shared["tc.docs.reads"] = READS.slice(1);
  assert.deepEqual([Boolean(row(`${first}-undo`)), row(third)], [true, null], "nothing comes in under the pointer");
  click(row(`${first}-undo`), cx);
  assert.deepEqual(host.ran.at(-1)[0], `tc-docs.wave-back=${READS[0].path}`);
  assert.ok(row(`${first}-off`));
  side.inbox.split.still.free();
  assert.deepEqual([row(first), Boolean(row(third))], [null, true]);
});
test("a decided question the board still asks in no doc opens again in the list, to change what was sent", async () => {
  const board = "## Needs you\n- 7. gone: question 7 (a, pick: keep it / b: drop it).\n",
    page = await inbox({ ...OPENED, board, terminals: [hq], agents: [{ address: "t1", pane: "p1" }] }),
    { row, rows, cx, side } = page;
  await until(() => side.inbox.questions.length);
  const [group] = side.inbox.answers().groups;
  side.inbox.answering.keep(group.asks[0], { pick: "a", sent: Date.now() });
  assert.deepEqual([rows().includes("#7"), row("question-row-7")], [true, null]);
  click(row("decided-#7"), cx);
  assert.ok(row("choice-7-b"));
  assert.ok(!rows().includes("#7"), "it isn't there twice");
});
test("a decided question that's in no doc any more opens in Activity among what you decided", async () => {
  const { row, cx } = await inbox({
    ...OPENED,
    entries: () => [{ id: "e", kind: "decided", minutes: 5, ...answered("7", "a", "blue", "b, red", null) }],
  });
  click(row("decided-#7"), cx);
  await until(() => host.ran.length);
  assert.deepEqual(host.ran, [["tc-docs.activity=decided/e", undefined]]);
});
test("a doc's new question under an old number isn't the one you answered", async () => {
  for (const [title, again] of [
    ["Which payment provider?", false],
    ["Question 7", true],
  ]) {
    const page = await inbox({
      entries: (doc) => [{ id: "e", kind: "decided", minutes: 5, ...answered("7", "a", "blue", "b, red", doc) }],
    });
    host.state.shared["tc.docs.questions"] = [
      asking({ path: page.doc, key: "~/plan.md", questions: [{ ...asking().questions[0], id: "7", title }] }),
    ];
    host.state.shared["tc.docs.needs"] = [{ path: page.doc, title: "Checkout", ask: "Choose.", at: Date.now() }];
    assert.equal(/Asked again after you picked 7A/.test(text(page.row("inbox-list"))), again, title);
    assert.equal(Boolean(page.row("section-decided")), !again, "and Decided keeps the old one");
  }
});
test("a doc's new question under an old number isn't the one you answered when HQ asks it too, however HQ words it", async () => {
  for (const [title, line, again] of [
    ["Which payment provider?", "which provider", false],
    ["Question 7", "blue or red for it", true],
  ]) {
    const entries = (doc) => [{ id: "e", kind: "decided", minutes: 5, ...answered("7", "a", "blue", "b, red", doc) }],
      terminals = [hq],
      agents = [{ address: "t1", pane: "p1" }];
    const page = await inbox({
      entries,
      terminals,
      agents,
      board: `## Needs you\n- 7. gone: ${line} (a, pick: blue / b: red). In ~/docs/checkout/plan.md.\n`,
    });
    await until(() => page.side.inbox.questions.length);
    host.state.shared["tc.docs.questions"] = [
      asking({ path: page.doc, key: "~/plan.md", questions: [{ ...asking().questions[0], id: "7", title }] }),
    ];
    host.state.shared["tc.docs.needs"] = [{ path: page.doc, title: "Checkout", ask: "Choose.", at: Date.now() }];
    const [ask] = page.side.inbox.answers().groups.flatMap((group) => group.asks);
    assert.deepEqual([Boolean(ask.boardKey), ask.path, ask.inDoc], [true, page.doc, title]);
    assert.equal(/Asked again after you picked 7A/.test(text(page.row("inbox-list"))), again, title);
    assert.equal(Boolean(page.row("section-decided")), !again);
  }
});
test("a question with no number, or choices with no words, opens and shows whole like any other", async () => {
  const one = (doc) => ({
    id: "e",
    kind: "decided",
    more: "Which? Picked a. Over b; c.",
    answers: [{ key: "k1", title: "Which?", pick: "a", note: "", back: false, doc, to: "t1" }],
  });
  const { doc, row, rest, cx } = await inbox({ ...OPENED, entries: (doc) => [one(doc)] }),
    id = `decided-${doc}#k1`;
  assert.match(text(rest(id)), /^\?Which\?.*You picked AOver B and C$/);
  click(row(id), cx);
  await until(() => host.ran.length);
  assert.deepEqual(host.ran, [[`tc-docs.read=${doc}#k1`, undefined]]);
});
test("a session with no name yet doesn't take the Inbox down", async () => {
  const { row } = await answerHQ({
    terminals: [hq, { address: "t8", state: "live", title: "\u2733 Claude Code", program: claude }],
  });
  assert.ok(row("question-10"));
});
test("what the switch holds back is there at the press that asks for it, with the pointer still on the list", async (t) => {
  const { row, press, side, cx } = await pointed(t);
  host.state.shared["tc.projects"] = {
    active: ["shop", "billing"],
    of: {},
    names: { hq: "billing", "nav-menu": "shop" },
    spaces: {},
  };
  side.split.still.free(cx);
  host.state.shared["tc.projects.only"] = "shop";
  side.inbox.answering.opened = null;
  side.inbox.showCard(true, cx);
  assert.match(side.inbox.answering.opened, /10/, "the card opens with a question that's shown");
  side.inbox.showCard(false, cx);
  assert.equal(text(row("inbox-elsewhere")), "2 more in billing and Everyday");
  side.split.still.rests("lists", true, cx);
  row("inbox-list");
  press("inbox-elsewhere");
  assert.ok(row("question-row-9"));
  assert.equal(row("inbox-elsewhere"), null);
});
test("Decided's count is Home's, whatever the log wrote twice, sent back or has no question for", async () => {
  const { entries, count } = decidedLog(NOW),
    of = entries.map(({ at, ...entry }) => ({ ...entry, minutes: (NOW - at) / 60_000 }));
  const { row } = await inbox({ entries: () => of });
  assert.equal(text(row("section-decided")), `Decided${count}`);
});
test("Decided has the shown project's last answers, though a busier one has seven later", async () => {
  const many = (doc) => Array.from({ length: 8 }, (_, i) => answered(String(20 + i), "a", "blue", "b, red", doc)),
    shared = {
      "tc.projects": {
        active: ["shop", "billing"],
        of: {},
        names: { "nav-menu": "billing", gone: "shop" },
        spaces: {},
      },
    };
  const entries = (doc) => [
    {
      id: "e2",
      kind: "decided",
      minutes: 5,
      by: "nav-menu",
      more: many(doc)
        .map((one) => one.more)
        .join("\n"),
      answers: many(doc).flatMap((one) => one.answers),
    },
    answers(doc)[1],
  ];
  const { rows } = await inbox({ ...OPENED, entries, shared });
  assert.equal(rows().length, 7);
  host.state.shared["tc.projects.only"] = "shop";
  assert.equal(rows().length, 1);
});
test("Decided has what was decided in the lane shown, and in none of its projects under Everyday", async () => {
  const entries = () => [
      { id: "e1", kind: "decided", minutes: 5, by: "gone", ...answered("7", "a", "keep it", "b, drop it", null) },
    ],
    shared = {
      "tc.projects": { active: ["shop", "billing"], of: {}, names: {}, spaces: {}, bare: ["Everyday"] },
      "tc.projects.only": "Projects",
    };
  const { row } = await inbox({ ...OPENED, entries, shared }),
    says = () => text(row("section-decided"));
  assert.doesNotMatch(says(), /Decided1/);
  host.state.shared["tc.projects.only"] = "Everyday";
  assert.match(says(), /Decided1/);
});
test("each session at rest hears what's open for it, from HQ's board or its own doc, until it's answered", async () => {
  const nav = { address: "t7", state: "live", program: claude, name: "nav" },
    fix = { address: "t5", state: "live", program: claude, name: "fix-sign-in" },
    board = (needs, workers = "") => `## Needs you\n${needs}\n## Workers\n${workers}`;
  const of = async (text, terminals = [hq, nav], shared = {}) =>
    (await answerHQ({ files: { [BOARD]: text }, terminals, shared })).sections.inbox.forYou();
  const TYPE = '- 197. nav: how do we go on (a, pick: Type "yes, go" here / b: leave it)\n',
    LOOK_AT = "- 10. nav: menu look (a, pick: x one / b: y one)\n";
  assert.deepEqual((await of(board(TYPE))).t7, { says: 'Type "yes, go" in the session', path: null, question: null });
  assert.equal((await of(board(LOOK_AT))).t7.says, "Answer 10: Menu look");
  const onHome = async (text) => {
    const { sections } = await answerHQ({ files: { [BOARD]: text }, terminals: [hq, nav] });
    return sections.inbox
      .forHome()
      .items.filter(({ kind }) => kind === "question")
      .map(({ address, there, answer }) => [address, there, answer?.to]);
  };
  assert.deepEqual(
    await onHome(board(TYPE)),
    [["t7", true, undefined]],
    "what's to be typed there is one press from Home, with no answers to press",
  );
  assert.deepEqual(await onHome(board(LOOK_AT)), [[undefined, undefined, "HQ"]]);
  assert.deepEqual(await of(board(LOOK_AT), [nav]), {}, "with no HQ its board is old");
  assert.deepEqual(await of(board(LOOK_AT), [hq, nav, { ...nav, address: "t8" }]), {}, "two have the name");
  assert.deepEqual(
    await of(board("- 9. hq: save the rule (a, pick: yes / b: no)\n")),
    {},
    "HQ's own row says it another way",
  );

  const waits = "- nav (t7): round two is in, waits on 201 · me\n",
    asks201 = "- 201. hq: which drawing (a, pick: 1 / b: 2)\n";
  assert.equal((await of(board(asks201, waits))).t7.says, "Answer 201: Which drawing");
  assert.deepEqual(await of(board("", waits)), {}, "201 was answered, so the line is behind");
  const rests = { ...nav, status: "idle" },
    { sections } = await answerHQ({ files: { [BOARD]: board(asks201, waits) }, terminals: [hq, rests] });
  assert.deepEqual(sections.inbox.forLeave().stops, [{ name: "nav", number: null }], "HQ's question holds it up");
  assert.equal(
    (await of(board("", "- nav (t7): PR 6 is up, for you: try it on your phone · me\n"))).t7.says,
    "Try it on your phone",
  );
  assert.equal((await of(board("", "- nav (t7): PR 6 is up · me\n"))).t7.says, "Waits on you");

  // With no question of its own it's a card in the Inbox, and with one the question is.
  const counted = async (text) => {
    const agents = [{ address: "t7", pane: "p7", status: "idle" }],
      { sections } = await answerHQ({ files: { [BOARD]: text }, agents, terminals: [hq, nav] });
    host.state.shared["tc.yours"] = sections.inbox.forYou();
    return sections.inbox.answers().stopped.map(({ address, says }) => [address, says]);
  };
  const phone = "- nav (t7): PR 6 is up, for you: try it on your phone · me\n";
  assert.deepEqual(await counted(board("", phone)), [["t7", "Try it on your phone"]]);
  assert.deepEqual(await counted(board(LOOK_AT, phone)), []);

  const doc = asking(),
    inDoc = { "tc.docs.needs": [needs[0]], "tc.docs.questions": [doc] };
  assert.match((await of(null, [fix], inDoc)).t5.says, /^Answer 1: /, "and without HQ, one in its own doc");
  const guessed = { ...inDoc, "tc.docs.questions": [{ ...doc, to: { ...doc.to, guessed: true } }] };
  assert.deepEqual(await of(null, [fix], guessed), {}, "a guess says nothing");

  const page = await answerHQ({ files: { [BOARD]: board(LOOK_AT) }, terminals: [hq, nav] }),
    { inbox } = page.sections;
  const { tell } = await import("../../shared/tell.js");
  tell("tc.side.show", { question: inbox.forYou().t7.question, at: Date.now() });
  inbox.tick(page.cx);
  assert.match(page.sections.answering.opened, /^hq\|10\|nav/, "a press on its words opens the question");
  redraw(inbox, page.cx);
  click(page.row("choice-10-a"), page.cx);
  click(page.row("send-10"), page.cx);
  for (let i = 0; i < 4; i++) await settle();
  assert.deepEqual(inbox.forYou(), {}, "gone as soon as it's answered");

  // HQ rewrites its line after you answer, so until then the line is behind.
  for (const line of [
    "PR 6 is up · me",
    "waits on 10; for you: pick the drawing · me",
    "for you: pick the drawing · me",
  ]) {
    const page = await answerHQ({
        files: { [BOARD]: board(LOOK_AT, `- nav (t7): ${line}\n`) },
        terminals: [hq, nav],
      }),
      { inbox } = page.sections;
    const { says, question } = inbox.forYou().t7;
    assert.equal(says, "Answer 10: Menu look");
    tell("tc.side.show", { question, at: Date.now() });
    inbox.tick(page.cx);
    redraw(inbox, page.cx);
    click(page.row("choice-10-a"), page.cx);
    click(page.row("send-10"), page.cx);
    for (let i = 0; i < 4; i++) await settle();
    assert.deepEqual(inbox.forYou(), {}, line);
  }

  // With the projects' switch on another one, its question is out of the list.
  const away = await answerHQ({
    files: { [BOARD]: board(LOOK_AT) },
    terminals: [hq, nav],
    shared: {
      "tc.projects": { active: ["app", "shop"], of: { t7: "app" }, names: {}, spaces: {} },
      "tc.projects.only": "shop",
    },
  });
  tell("tc.side.show", { question: away.sections.inbox.forYou().t7.question, at: Date.now() });
  away.sections.inbox.tick(away.cx);
  redraw(away.sections.inbox, away.cx);
  assert.ok(away.row("choice-10-a"), "a press on its words brings it back");

  // An answered doc leaves the list a minute later, and its line on the board is still behind, through a reload too.
  const files = { [BOARD]: board("", "- fix-sign-in (t5): Plan approval · me\n") },
    plan = await answerHQ({ files, terminals: [hq, fix], shared: inDoc }),
    own = plan.sections.inbox;
  assert.match(own.forYou().t5.says, /^Answer 1: /);
  const { shown } = own.answering,
    kept = () => ({ localStorage: { "inbox.behind": localStorage.getItem("inbox.behind") } });
  own.answering.shown = (...of) => ({ ...shown.apply(own.answering, of), sent: true });
  assert.deepEqual(own.forYou(), {}, "answered");
  const behind = localStorage.getItem("inbox.behind");
  const after = async (text, more = kept()) =>
    (await answerHQ({ files: { [BOARD]: text }, terminals: [hq, fix], ...more })).sections.inbox.forYou();
  assert.deepEqual(await after(files[BOARD]), {});
  assert.deepEqual(await after(board("", "- fix-sign-in (t5): building · worker\n")), {});
  assert.equal((await after(files[BOARD])).t5.says, "Waits on you", "the same words, for a second round");

  // The first read of the board after a reload can fail, which says nothing of what's behind.
  await after(board("", "- fix-sign-in (t5): Plan approval · me\n"), {});
  localStorage.setItem("inbox.behind", behind);
  const unread = (await answerHQ({ files, terminals: [hq, fix], ...kept() })).sections.inbox,
    { held } = unread;
  Object.assign(unread, { board: null, held: undefined, questions: [] });
  assert.equal(unread.forYou(), null, "it can't be told yet");
  Object.assign(unread, { board: { found: true }, held });
  assert.deepEqual(unread.forYou(), {}, "and what you answered stays answered");

  // HQ can write what's next while the question you answered is still on the board, and a second window reads the same.
  const phoneNext = "- nav (t7): built, for you: try it on your phone · me\n",
    { heldOn } = await loadMod("tc-side/asks.js"),
    first = await answerHQ({
      files: { [BOARD]: board(LOOK_AT, "- nav (t7): PR 6 is up · me\n") },
      terminals: [hq, nav],
    }),
    { answering, inbox: one } = first.sections,
    { shown: whole } = answering;
  answering.shown = (...of) => ({ ...whole.apply(answering, of), sent: true });
  assert.deepEqual(one.forYou(), {});
  const other = localStorage.getItem("inbox.behind");
  one.held = heldOn(board(LOOK_AT, phoneNext));
  assert.equal(one.forYou().t7.says, "Try it on your phone", "what's new isn't behind");
  one.held = heldOn(board("", "- nav (t7): PR 6 is up · me\n"));
  localStorage.setItem("inbox.behind", other);
  assert.deepEqual(one.forYou(), {}, "read again, as another window left it");

  const TRY = "- 10. nav: menu look (a, pick: Try it on a throwaway branch / b: y one)\n";
  assert.equal(
    (await of(board(TRY))).t7.says,
    "Answer 10: Menu look",
    "an answer that only sounds like something to do",
  );
  const two = await answerHQ({ files: { [BOARD]: board(TYPE) }, terminals: [hq, nav, { ...nav, address: "t8" }] });
  assert.deepEqual(two.sections.inbox.answeredAt(two.sections.inbox.questions[0]), {}, "two have the name");
});
// Tommy, 12/24: it goes under Needs you with that question as its line, and leaves once it's answered.
test("a session whose turn ended on a question in its chat waits on you, unless HQ reads it or its question is in the Inbox already", async () => {
  const nav = { address: "t7", state: "live", program: claude, name: "nav", status: "done", turn: 3 },
    asks = "Want me to push it?",
    entry = { says: asks, path: null, question: null, alone: true, turn: 3 };
  const of = async (terminals, { says = { t7: asks }, text = null, shared = {} } = {}) => {
    const { inbox } = (await answerHQ({ files: { [BOARD]: text }, terminals, shared })).sections;
    inbox.split.asks = (k) => says[k.address];
    return inbox.forYou();
  };
  for (const status of ["done", "idle"]) assert.deepEqual(await of([{ ...nav, status }]), { t7: entry }, status);
  for (const status of ["working", "blocked", "error"]) assert.deepEqual(await of([{ ...nav, status }]), {}, status);
  assert.deepEqual(await of([nav], { says: { t7: null } }), {}, "it asked nothing");

  const board = "## Needs you\n\n## Workers\n",
    helper = { ...nav, address: "t8", name: "helper", parent: "t7" };
  assert.deepEqual(await of([hq, nav], { text: board }), { t7: entry }, "one of your own beside HQ");
  const says = { t7: asks, t8: asks, [hq.address]: asks };
  assert.deepEqual(await of([hq, { ...nav, parent: hq.address }, helper], { text: board, says }), {}, "HQ's own");

  const ten = "## Needs you\n- 10. nav: menu look (a, pick: x one / b: y one)\n## Workers\n";
  assert.equal((await of([hq, nav], { text: ten })).t7.says, "Answer 10: Menu look");
  const fix = { ...nav, address: "t5", name: "fix-sign-in" },
    doc = asking(),
    inDoc = (to = doc.to) => ({ "tc.docs.needs": [needs[0]], "tc.docs.questions": [{ ...doc, to }] });
  assert.match((await of([fix], { says: { t5: asks }, shared: inDoc() })).t5.says, /^Answer 1: /);

  const kept = { "tc.yours": { t7: entry } };
  assert.deepEqual(await of([nav], { says: {}, shared: kept }), { t7: entry }, "after a reload, until it's read again");
  assert.deepEqual(await of([{ ...nav, turn: 4 }], { says: {}, shared: kept }), {}, "and not for the next turn");
});
// Comments made in Docs, which the Inbox sends too. The picks' doc is one of HQ's questions, and the report asks nothing.
const REPORT = `${HOME}/docs/report/plan.md`;
async function commented(t, { picks, report, ...more } = {}) {
  const sent = [],
    whole = [], // With what each says on how to reply.
    files = { [BOARD]: board, [PICKS]: "# Picks" },
    keyOf = (path) => path.replace(HOME, "~");
  const page = await moving(t, {
    readTextFile: async (path) => files[path] ?? null,
    hc: async ([verb, to, message]) => {
      sent.push([verb, to, asWritten(message)]);
      whole.push(message);
      return { code: 0, stdout: "", stderr: "" };
    },
    terminals: [hq, { address: "t2", state: "live", program: claude, name: "report", labels: {} }],
    shared: {
      "tc.docs.needs": [],
      "tc.docs.commented": [
        ...(picks ? [{ key: keyOf(PICKS), path: PICKS, title: "Picks", to: { address: "t1", name: "HQ" } }] : []),
        ...(report
          ? [{ key: keyOf(REPORT), path: REPORT, title: "Report", to: { address: "t2", name: "report" } }]
          : []),
      ],
      "tc.docs.comments": {
        ...(picks && { [keyOf(PICKS)]: { list: [], drafts: [], gone: [], ...picks } }),
        ...(report && { [keyOf(REPORT)]: { list: [], drafts: [], gone: [], ...report } }),
      },
    },
    ...more,
  });
  const go = async (...ids) => {
    page.press(...ids);
    page.later(20);
    await settle();
    await settle();
  };
  return { ...page, sent, whole, go, kept: (path) => host.state.shared["tc.docs.comments"][keyOf(path)] };
}
test("Inbox Send keeps a long comment that couldn't be prepared and sends the other comments and answers", async (t) => {
  const both = { list: [commentOn("c1", "X".repeat(35000)), commentOn("c2", "Still going.")] };
  const { press, go, sent, kept, side } = await commented(t, {
    picks: both,
    report: { list: [commentOn("c3", "Y".repeat(36000)), commentOn("c4", "Other doc.")] },
  });
  host.state.writeTextFile = async () => {
    throw new Error("full");
  };
  const hc = host.state.hc;
  host.state.hc = async (args) => {
    if (args[2]?.length > 32000) throw new Error("too long for Windows");
    return hc(args);
  };
  press("question-row-10", "choice-10-b", "question-row-10");
  await go("send-all");
  assert.equal(sent.length, 2);
  assert.match(sent.find(([, to]) => to === "t1")[2], /^10b[^]*Still going/);
  assert.match(sent.find(([, to]) => to === "t2")[2], /Other doc/);
  for (const path of [PICKS, REPORT]) {
    const { list } = kept(path);
    assert.deepEqual(
      list.map((c) => Boolean(c.sent)),
      [false, true],
    );
    assert.match(side.inbox.answering.commentsFailed({ key: path.replace(HOME, "~"), list }), /long comment/i);
  }
});
test("Send for all takes the comments on those docs in the same message, and on one with no question too", async (t) => {
  const { row, press, go, sent, whole, kept } = await commented(t, {
    picks: { list: [commentOn("c1", "More room, please."), commentOn("c0", "Old news.", { sent: 5 })] },
    report: { list: [commentOn("c2", "Say when.")] },
  });
  press("question-row-10", "choice-10-b", "question-row-10");
  assert.equal(text(row("send-all")), "Send 1 and 2 comments");
  await go("send-all");
  const [toHq, toReport] = sent.toSorted(([, one], [, other]) => one.localeCompare(other));
  assert.equal(sent.length, 2, "one message for each session");
  assert.equal(toHq[1], "t1");
  assert.match(
    toHq[2],
    /^10b[^]*\n\nAnswered in the sidebar\.\n\nApart from those answers, my comments on "Picks" \([^\n]*picks\.md\):\n\nComment 1: on the paragraph in "Looks"\n {3}> The rows are tight\.\n {3}More room, please\.$/,
  );
  const [hqs, reports] = whole.toSorted();
  assert.match(reports, /Comment 1 \(c2\)[^]*'tc-docs\.reply=<id>@t2 /, "and says how to answer under it");
  assert.match(hqs, /Comment 1 \(c1\)[^]*'tc-docs\.reply=<id>@<terminal> /);
  assert.equal(toReport[1], "t2");
  assert.match(toReport[2], /^My comments on "Report", from Docs \([^\n]*\):\n\nComment 1:[^]*Say when\.$/);
  assert.ok(
    kept(PICKS).list.find(({ id }) => id === "c1").sent > 5 &&
      kept(PICKS).list.find(({ id }) => id === "c0").sent === 5,
  );
  assert.ok(kept(REPORT).list[0].sent);
  assert.equal(row("send-all"), null, "nothing is left to send twice");
});
test("Send for all, pressed as its one answer had just gone another way, sends the comments that are left", async (t) => {
  const { row, press, go, sent, cx, later } = await commented(t, {
    report: { list: [commentOn("c2", "Say when.")] },
  });
  press("question-row-10", "choice-10-b", "question-row-10");
  const all = row("send-all");
  await go("send-10");
  assert.equal(sent.length, 1);
  all.handlers.on_click({ click_count: 1 }, cx);
  later(20);
  await settle();
  await settle();
  assert.equal(sent.length, 2);
  assert.match(sent[1][2], /Say when\.$/);
});
test("one question's own Send takes the comments on its doc, and its card on Home does", async (t) => {
  const { row, press, go, sent, kept, side } = await commented(t, { picks: { list: [commentOn("c1", "More room.")] } });
  press("question-row-10", "choice-10-b", "question-row-10");
  assert.equal(side.inbox.forHome().items.find(({ number }) => number === "10").answer.comments, 1);
  assert.equal(text(row("send-all")), "Send 1 and 1 comment", "one answer and a comment are more than one thing");
  await go("send-10");
  assert.equal(sent.length, 1);
  assert.match(sent[0][2], /^10b[^]*More room\.$/);
  assert.ok(kept(PICKS).list[0].sent);
});
test("a doc's comments have a row in the Inbox, which sends just them and isn't in the red count", async (t) => {
  const { row, go, sent, kept, side } = await commented(t, { report: { list: [commentOn("c2", "Say when.")] } });
  assert.equal(side.inbox.answers().open, 2, "the two questions");
  assert.match(text(row(`comments-${REPORT}`)), /Report.*1 comment not sent/s);
  assert.equal(row("send-all"), null, "it has its own Send");
  await go(`send-comments-${REPORT}`);
  assert.equal(sent.length, 1);
  assert.equal(sent[0][1], "t2");
  assert.ok(kept(REPORT).list[0].sent);
  assert.equal(side.inbox.answers().comments.length, 0);
});
test("a comment whose box you closed goes with its doc's Send, beside one that's still open", async (t) => {
  const { row, go, sent, kept } = await commented(t, {
    picks: { drafts: [{ ...commentOn("c1", "More room."), shut: true }, commentOn("c3", "Half a")] },
  });
  assert.match(text(row(`comments-${PICKS}`)), /1 comment/);
  await go(`send-comments-${PICKS}`);
  assert.equal(sent.length, 1);
  assert.match(sent[0][2], /More room\.$/);
  assert.deepEqual(
    [kept(PICKS).list.map(({ text, sent }) => [text, Boolean(sent)]), kept(PICKS).drafts.map(({ text }) => text)],
    [[["More room.", true]], ["Half a"]],
  );
});
// What can become of comments between the press and the moment they go, as [what's there then, what's in an open box, what may go].
const SINCE = [
  ["one is added", { c1: "More room.", c2: "Same.", c3: "New." }, {}, ["More room.", "Same."]],
  ["one says something else", { c1: "Less room.", c2: "Same." }, {}, ["Same."]],
  ["one is taken away", { c2: "Same." }, {}, ["Same."]],
  ["one is open and has other words", { c1: "More room.", c2: "Same." }, { c1: "More room, or" }, ["Same."]],
  ["all of them change", { c1: "Less room.", c2: "Other." }, {}, []],
];
for (const [what, now, open, goes] of SINCE)
  for (const by of ["send-10", "send-all", `send-comments-${PICKS}`])
    for (const behind of [false, true])
      test(`${by.replace(/-\/.*/, "")}: ${what} after the press${behind ? ", behind a draft in the session" : ""}, and only what was pressed goes`, async (t) => {
        const { row, press, go, sent, kept, cx } = await commented(t, {
            picks: { list: [commentOn("c1", "More room."), commentOn("c2", "Same.")] },
          }),
          doc = { key: PICKS.replace(HOME, "~"), path: PICKS, title: "Picks", to: { address: "t1", name: "HQ" } },
          isAlone = by.startsWith("send-comments");
        let box = behind ? "draft" : "empty";
        host.state.boxes = () => box;
        cx.sleep = () => settle();
        if (!isAlone) press("question-row-10", "choice-10-b", "question-row-10");
        if (behind) {
          await go(by);
          for (let i = 0; i < 40; i++) await settle();
          assert.deepEqual(sent, []);
          saysOn(doc, now, open);
          box = "empty";
          for (let i = 0; i < 40; i++) await settle();
        } else {
          tap(row(by), cx);
          saysOn(doc, now, open);
          await go();
          for (let i = 0; i < 10; i++) await settle();
        }
        assert.equal(sent.length, isAlone && !goes.length ? 0 : 1);
        const [[, to, words] = ["", "t1", ""]] = sent;
        assert.equal(to, "t1");
        if (!isAlone) assert.match(words, /^10b\n/);
        assert.deepEqual(
          ["More room.", "Less room.", "Same.", "Other.", "New."].filter((one) => words.includes(`   ${one}`)),
          goes,
        );
        assert.deepEqual(
          unsentIn(doc),
          Object.values(now).filter((one) => !goes.includes(one)),
        );
        if (Object.keys(open).length) assert.equal(kept(PICKS).drafts[0].text, open.c1);
        else if (goes.length < Object.keys(now).length) {
          assert.ok(row(`comments-${PICKS}`), "what stayed is still there to send");
          await go(`send-comments-${PICKS}`);
          for (let i = 0; i < 10; i++) await settle();
          assert.deepEqual(unsentIn(doc), []);
        }
      });
for (const [what, change, says] of [
  ["another session has the name", () => (host.state.shared["tc.docs.commented"][0].to.address = "t9"), true],
  ["another chat began there", () => (host.state.chats = () => ({ pid: 1, id: "two" })), true],
  ["the session has another name", () => (host.state.shared["tc.docs.commented"][0].to.name = "audit"), false],
])
  test(`a doc's comments whose Send was just pressed ${says ? "stay" : "go"} when ${what}`, async (t) => {
    const { row, go, sent, kept, cx } = await commented(t, { report: { list: [commentOn("c2", "Say when.")] } });
    host.state.chats = () => ({ pid: 1, id: "one" });
    tap(row(`send-comments-${REPORT}`), cx);
    await settle(); // It's known by then which chat is there.
    host.state.shared["tc.docs.commented"] = structuredClone(host.state.shared["tc.docs.commented"]);
    change();
    await go();
    for (let i = 0; i < 10; i++) await settle();
    assert.deepEqual(
      sent.map(([, to]) => to),
      says ? [] : ["t2"],
    );
    assert.equal(kept(REPORT).list.filter(({ sent }) => !sent).length, says ? 1 : 0);
  });
test("an answer a reload cut off keeps its comment, where a newer comment's Send on that doc waits for it", async () => {
  const doc = asking(),
    { press, sections, cx, sent = [], later } = await slowly("## Needs you\n", [doc]),
    { answering } = sections;
  host.state.hc = async (args) => (sent.push(asWritten(args[2])), { code: 0, stdout: "", stderr: "" });
  host.state.boxes = () => "draft";
  saysOn(doc, { c1: "More room." });
  press("recommend-all", `send-${PICKS}-k1`);
  await spin();
  assert.deepEqual(sent, []);
  answering.outgoing.clear(); // As a new sidebar has it.
  quietFor(host.state.shared[OWN_ANSWERS], 66_000);
  saysOn(doc, { c1: "More room.", c2: "Typed since." });
  host.state.boxes = () => "empty";
  cx.sleep = () => settle();
  void answering.sendComments({ ...doc, list: [commentOn("c2", "Typed since.")] }, cx);
  for (let i = 0; i < 2; i++) answering.resume(cx);
  for (let i = 0; i < 6; i++) await spin();
  assert.deepEqual(
    sent.map((words) => [/^1a/.test(words), /More room/.test(words), /Typed since/.test(words)]),
    [
      [true, true, false],
      [false, false, true],
    ],
  );
  assert.deepEqual(unsentIn(doc), []);
});
// The comment was confirmed and left alone, so it goes whatever happened to the answer it was with, or says why it didn't.
const GOES_ALONE = [
    [true, false, false],
    [false, false, true],
  ],
  takenBack = (answer) => ({ ...answer, pick: null }),
  another = (answer) => ({ ...answer, pick: "b" });
for (const [what, { isReloaded = false, change, isLost, isUnsure, isRefused, went = GOES_ALONE, why = null }] of [
  ["was taken back", { change: takenBack }],
  ["has another pick", { change: another }],
  ["was taken back, after a reload", { change: takenBack, isReloaded: true }],
  ["has another pick, after a reload", { change: another, isReloaded: true }],
  ["may have arrived from Docs since", { isReloaded: true, isLost: true }],
  [
    "waits for a press, as the one before it may have arrived",
    { isReloaded: true, isUnsure: true, went: [], why: "the sidebar reloaded before its turn came" },
  ],
  ["comes back, as the one before it was refused", { isRefused: true, went: [[true, false, false]], why: "no" }],
])
  test(`a comment goes or says why where the answer it waited with ${what}`, async () => {
    const [one] = asking().questions,
      doc = asking({ questions: [one, { ...one, key: "k2", id: "2", title: "And sign-out?" }] }),
      { press, sections, cx } = await slowly("## Needs you\n", [doc]),
      { answering } = sections.inbox,
      sent = [];
    host.state.hc = async (args) => (
      sent.push(asWritten(args[2])),
      { code: isRefused ? 1 : 0, stdout: "", stderr: "no" }
    );
    host.state.boxes = () => "draft";
    if (!isReloaded) cx.sleep = () => settle();
    saysOn(doc, {});
    press("recommend-all", `send-${PICKS}-k1`);
    await spin();
    saysOn(doc, { c1: "More room." });
    press(`send-${PICKS}-k2`);
    await spin();
    assert.deepEqual(sent, []);
    if (isReloaded) {
      for (const all of [answering.outgoing, answering.queued]) all.clear(); // As a new sidebar has it.
      quietFor(host.state.shared[OWN_ANSWERS], 66_000);
    }
    const ask = answering
      .now()
      .flatMap(({ asks }) => asks)
      .find(({ key }) => key === "k2");
    if (isLost) {
      const { [doc.key]: its, ...others } = host.state.shared["tc.docs.answers"];
      host.state.shared["tc.docs.answers"] = {
        ...others,
        [doc.key]: { ...its, lost: { k2: { to: "nav", maybe: true, at: Date.now() + 1 } } },
      };
    }
    if (change) answering.keep(ask, change(answering.kept(ask)));
    host.state.arrived = () => (isUnsure ? "unknown" : "no");
    host.state.boxes = () => "empty";
    cx.sleep = () => settle(); // What ran before the reload is still asleep.
    for (let i = 0; i < 2 && isReloaded; i++) answering.resume(cx);
    for (let i = 0; i < 12; i++) await spin();
    assert.deepEqual(
      sent.map((words) => [/^1a/.test(words), /\b2[ab]\b/.test(words), /More room/.test(words)]),
      went,
    );
    assert.deepEqual(unsentIn(doc), why ? ["More room."] : []);
    assert.equal(
      answering.commentsFailed({ key: doc.key, list: [commentOn("c1", "More room.")] }),
      why && `Couldn't send to Fix sign in: ${why}. It's still here.`,
    );
  });
for (const [what, marked, goes] of [
  ["comments that go on their own never overtake the next answer of their doc", ["k1"], "2a,More room,Same"],
  ["a comment that may have arrived with its answer waits for a press of its own", ["k1", "More room."], "2a,Same"],
  ["nor does one that waited behind it go again", ["k1", "k2", "More room.", "Same."], ""],
])
  test(what, async () => {
    const { wayOf } = await loadMod("../shared/doc-comments.js");
    const [one] = asking().questions,
      doc = asking({ questions: [one, { ...one, key: "k2", id: "2", title: "And sign-out?" }] }),
      { press, sections, cx } = await slowly("## Needs you\n", [doc]),
      { answering } = sections.inbox,
      sent = [];
    host.state.hc = async (args) => (sent.push(asWritten(args[2])), { code: 0, stdout: "", stderr: "" });
    host.state.boxes = () => "draft";
    saysOn(doc, { c1: "More room." });
    press("recommend-all", `send-${PICKS}-k1`);
    await spin();
    saysOn(doc, { c1: "More room.", c2: "Same." });
    press(`send-${PICKS}-k2`);
    await spin();
    for (const all of [answering.outgoing, answering.queued]) all.clear(); // As a new sidebar has it.
    quietFor(host.state.shared[OWN_ANSWERS], 66_000);
    // Docs says meanwhile that these may have arrived, so they don't go.
    const { [doc.key]: its, ...others } = host.state.shared["tc.docs.answers"],
      keyOf = (one) => {
        const c = host.state.shared["tc.docs.comments"][doc.key].list.find(({ text }) => text === one);
        return c ? wayOf(c) : one;
      };
    host.state.shared["tc.docs.answers"] = {
      ...others,
      [doc.key]: {
        ...its,
        lost: Object.fromEntries(marked.map((one) => [keyOf(one), { to: "nav", maybe: true, at: Date.now() + 1 }])),
      },
    };
    await new Promise((done) => setTimeout(done, 5)); // What's asked after this isn't when they were pressed.
    host.state.arrived = () => "no";
    host.state.boxes = () => "empty";
    cx.sleep = () => settle();
    for (let i = 0; i < 2; i++) answering.resume(cx);
    for (let i = 0; i < 12; i++) await spin();
    const has = (words) => ["1a", "2a", "More room", "Same"].filter((one) => words.includes(one));
    assert.equal(sent.flatMap(has).toSorted().join(), goes, "each once");
    if (goes) assert.ok(has(sent[0]).includes("2a"));
    assert.deepEqual(
      unsentIn(doc),
      marked.filter((one) => one.endsWith(".")),
    );
  });
for (const isDocs of [true, false])
  test(`a comment that went along with an answer you take back right after its Send ${isDocs ? "goes" : "says why it doesn't, where its doc is for another session"}`, async (t) => {
    const { side, press, sent, later, kept, cx } = await commented(t, {
        picks: { list: [commentOn("c1", "More room.")] },
      }),
      { answering } = side.inbox,
      [doc] = host.state.shared["tc.docs.commented"];
    if (!isDocs) doc.to = { address: "t2", name: "report" };
    const { begins } = answering;
    // As from another window, before the press is more than drawn.
    answering.begins = (press) => {
      const ask = answering
        .now()
        .flatMap(({ asks }) => asks)
        .find(({ id }) => id === "10");
      answering.keep(ask, { ...answering.kept(ask), pick: null });
      return begins.call(answering, press);
    };
    press("question-row-10", "choice-10-b", "question-row-10", "send-all");
    for (let i = 0; i < 10; i++) {
      later(1000);
      answering.resume(cx);
      await settle();
    }
    assert.deepEqual(
      sent.map(([, to, words]) => [to, /10b/.test(words), /More room/.test(words)]),
      isDocs ? [["t1", false, true]] : [],
    );
    assert.equal(Boolean(kept(PICKS).list[0].sent), isDocs);
    assert.equal(
      answering.commentsFailed({ key: doc.key, list: kept(PICKS).list }),
      isDocs ? null : "Couldn't send to HQ: the answer it was with was taken back. It's still here.",
    );
  });
test("a Send that an update of the sidebar cut off before it began says so, and the next press sends it once", async (t) => {
  const { side, press, sent, later, kept, cx } = await commented(t, {
      picks: { list: [commentOn("c1", "More room.")] },
      report: { list: [commentOn("c2", "Say when.")] },
    }),
    { answering: before } = side.inbox,
    { Answering } = await loadMod("tc-side/answering.js"),
    [after, other] = [new Answering(before.now), new Answering(before.now)], // Two windows, which look in turn.
    { begins } = before;
  press("question-row-10", "choice-10-b", "question-row-10");
  before.begins = () => false; // Its timer went with it.
  press("send-all");
  await settle();
  const says = () => {
    const [group] = after.now(),
      doc = host.state.shared["tc.docs.commented"].find(({ title }) => title === "Report");
    return [
      after.failure(
        group,
        group.asks.find(({ id }) => id === "10"),
      ),
      after.commentsFailed({ key: doc.key, list: kept(REPORT).list }),
    ];
  };
  for (const one of [after, other]) one.resume(cx);
  assert.deepEqual(says(), [null, null], "it could still begin");
  after.resume(cx);
  assert.deepEqual(says(), [
    "Couldn't send to HQ: the sidebar was updated right then. Your answer and comment are still here.",
    "Couldn't send to Report: the sidebar was updated right then. It's still here.",
  ]);
  assert.deepEqual(sent, []);
  Object.assign(before, { begins });
  for (const looksSent of [before.pressing, before.along, before.talking]) looksSent.clear(); // As a new sidebar has it.
  cx.notify();
  press("send-all");
  for (let i = 0; i < 10; i++) {
    later(1000);
    after.resume(cx);
    await settle();
  }
  assert.deepEqual(
    sent.map(([, to, words]) => [to, /^10b/.test(words), /More room/.test(words), /Say when/.test(words)]).sort(),
    [
      ["t1", true, true, false],
      ["t2", false, false, true],
    ],
  );
  assert.ok(kept(PICKS).list[0].sent && kept(REPORT).list[0].sent);
});
for (const how of [
  "after a reload",
  "with a second window beside it",
  "after a second window took them over from one that froze",
])
  test(`a doc's comments that wait for their turn go once, ${how}`, async (t) => {
    const { side, sent, kept, later, cx } = await commented(t, { report: { list: [commentOn("c2", "Say when.")] } }),
      { answering } = side.inbox,
      { Answering } = await loadMod("tc-side/answering.js"),
      doc = host.state.shared["tc.docs.commented"][0],
      waits = (on) => {
        const all = host.state.shared["tc.docs.answers"] ?? {};
        host.state.shared["tc.docs.answers"] = { ...all, [doc.key]: { said: {}, ...(on && busy()) } };
      },
      // Something else of that doc's on its way, which says so all along.
      busy = () => ({ sending: Date.now(), sendId: "other", goes: {}, goesTo: { address: "t2", name: "report" } }),
      passes = async (ms) => {
        for (let gone = 0; gone < ms; gone += 2000) {
          waits(true);
          later(2000);
          await settle();
          globalThis.tcBeats?.clear(); // Another window hears of it only by shared state.
          other?.resume(cx);
          await settle();
        }
      };
    const isBeside = how.startsWith("with");
    let other = null,
      isAsleep = false;
    const wakes = Promise.withResolvers();
    cx.sleep = () => (isAsleep ? wakes.promise : settle());
    waits(true);
    isAsleep = !isBeside;
    void answering.sendComments({ ...doc, list: kept(REPORT).list }, cx);
    await settle();
    assert.equal(Object.keys(host.state.shared[OWN_ANSWERS].talks).length, 1, how);
    isAsleep = false;
    other = new Answering();
    await passes(60_000);
    assert.equal(other.talking.size, isBeside ? 0 : 1, how);
    if (how.endsWith("froze")) wakes.resolve();
    for (let i = 0; i < 8; i++) await settle();
    assert.deepEqual(sent, [], "it isn't their turn yet");
    waits(false);
    for (let i = 0; i < 40; i++) {
      later(100);
      await settle();
    }
    assert.deepEqual(
      sent.map(([, to]) => to),
      ["t2"],
      how,
    );
    assert.deepEqual(host.state.shared[OWN_ANSWERS].talks, {}, how);
    assert.ok(kept(REPORT).list[0].sent, how);
  });
test("a doc's comments go to who they were for at the press, where Docs has lost that by their turn", async (t) => {
  const { row, go, sent, cx } = await commented(t, { report: { list: [commentOn("c2", "Say when.")] } });
  tap(row(`send-comments-${REPORT}`), cx);
  host.state.shared["tc.docs.commented"] = host.state.shared["tc.docs.commented"].map((doc) => ({
    ...doc,
    to: { address: null, name: "report" },
  }));
  await go();
  await spin();
  assert.deepEqual(
    sent.map(([, to]) => to),
    ["t2"],
  );
});
test("Send both now leaves an answer with a comment for its own message, which has both", async (t) => {
  const { sendBoth } = await loadMod("../shared/deliver.js"),
    { press, go, sent, cx } = await commented(t, { picks: { list: [commentOn("c1", "More room.")] } });
  let box = "draft";
  host.state.boxes = () => box;
  cx.sleep = () => settle();
  press("question-row-9", "choice-9-a");
  await go("send-9");
  press("question-row-10", "choice-10-b");
  await go("send-10");
  await sendBoth(hq.address, 1, cx);
  for (let i = 0; i < 20; i++) await settle();
  box = "empty";
  for (let i = 0; i < 40; i++) await settle();
  assert.deepEqual(
    sent.map(([, , words]) => [words.split("\n")[0], /More room/.test(words)]),
    [
      ["9a", false],
      ["10b", true],
    ],
  );
});
test("what's kept for a reload is what goes, also after a Send both now that failed and a comment that changed meanwhile", async (t) => {
  const { sendBoth } = await loadMod("../shared/deliver.js"),
    list = [commentOn("c1", "More room."), commentOn("c2", "Same.")],
    keptWords = () => asWritten(host.state.shared[OWN_ANSWERS].out.hq?.words ?? ""),
    kept = [],
    sent = [],
    { press, go, cx } = await commented(t, {
      picks: { list },
      hc: async ([verb, , words]) => {
        if (verb !== "send") return { code: 0, stdout: "", stderr: "" };
        sent.push(asWritten(words));
        kept.push(keptWords());
        return { code: sent.length > 1 ? 0 : 1, stdout: "", stderr: "no" };
      },
    });
  let box = "draft";
  host.state.boxes = () => box;
  cx.sleep = () => settle();
  press("question-row-10", "choice-10-b");
  await go("send-10");
  press("question-row-9", "choice-9-a");
  await go("send-9");
  const { "tc.docs.comments": all } = host.state.shared,
    [key] = Object.keys(all);
  host.state.looks = async () => {
    if (host.state.shared[OWN_ANSWERS].out.hq?.asks.length === 2) {
      host.state.looks = null; // What waits behind has been taken along.
      host.state.shared["tc.docs.comments"] = {
        ...all,
        [key]: { ...all[key], list: [commentOn("c1", "Less room."), list[1]] },
      };
    }
    return { code: 0, stdout: JSON.stringify({ state: "live", foreground: { pid: 90001 } }), stderr: "" };
  };
  await sendBoth(hq.address, 1, cx);
  box = "empty";
  for (let i = 0; i < 60; i++) await settle();
  assert.equal(host.state.looks, null, "it changed");
  assert.equal(sent.length, 3, "both at once, which failed, and then each by itself");
  assert.deepEqual(kept, sent);
  assert.doesNotMatch(sent.join(), /More room/);
});
test("a comment still being written stays, and its row says so", async (t) => {
  const { row, press, go, sent, kept } = await commented(t, {
    picks: { list: [commentOn("c1", "Old words.")], drafts: [commentOn("c1", "New wor"), commentOn("c3", "Half a")] },
  });
  assert.match(text(row(`comments-${PICKS}`)), /2 comments not saved yet/);
  assert.equal(row(`send-comments-${PICKS}`), null);
  press("question-row-10", "choice-10-b", "question-row-10");
  await go("send-10");
  assert.doesNotMatch(sent[0][2], /Old words|New wor|Half a/);
  assert.equal(kept(PICKS).drafts.length, 2);
  assert.ok(!kept(PICKS).list[0].sent);
});
test("a send that fails keeps the answers and the comments, says so, and the next one takes both", async (t) => {
  let fails = true;
  const sent = [],
    { row, press, go, kept } = await commented(t, {
      picks: { list: [commentOn("c1", "More room.")] },
      report: { list: [commentOn("c2", "Say when.")] },
      hc: async (args) => (
        sent.push(args),
        fails ? { code: 1, stdout: "", stderr: "no" } : { code: 0, stdout: "", stderr: "" }
      ),
    });
  press("question-row-10", "choice-10-b", "question-row-10");
  await go("send-all");
  assert.match(text(row("question-10")), /Couldn't send to HQ: .*Your answer and comment are still here\./);
  assert.match(text(row(`comments-${REPORT}`)), /Couldn't send to Report: .*It's still here\./);
  assert.ok(!kept(PICKS).list[0].sent && !kept(REPORT).list[0].sent);
  assert.equal(text(row("send-all")), "Send 1 and 2 comments");
  fails = false;
  sent.length = 0;
  await go("send-all");
  assert.equal(sent.length, 2);
  assert.match(sent.find(([, to]) => to === "t1")[2], /More room\./);
  assert.ok(kept(PICKS).list[0].sent && kept(REPORT).list[0].sent);
});
test("a comment on its way isn't sent again, and one edited meanwhile goes again as it is now", async (t) => {
  const ends = [],
    { row, press, go, kept } = await commented(t, {
      picks: { list: [commentOn("c1", "More room.")] },
      hc: () => new Promise((end) => ends.push(end)),
    });
  press("question-row-10", "choice-10-b", "question-row-10");
  await go("send-10");
  assert.equal(row(`send-comments-${PICKS}`), null, "it looks sent from the press");
  const key = PICKS.replace(HOME, "~"),
    { shared } = host.state;
  assert.ok(shared["tc.docs.answers"][key].sending, "its doc knows too, and holds its own Send");
  shared["tc.docs.comments"] = {
    [key]: { ...kept(PICKS), list: [{ ...kept(PICKS).list[0], text: "Much more room." }] },
  };
  ends.forEach((end) => end({ code: 0, stdout: "", stderr: "" }));
  await settle();
  await settle();
  assert.ok(!kept(PICKS).list[0].sent && kept(PICKS).list[0].was);
  assert.match(text(row(`comments-${PICKS}`)), /1 comment not sent/);
});
test("comments whose session isn't known are sent from their doc, which their row says", async (t) => {
  const { row, press } = await commented(t, {
    report: { list: [commentOn("c2", "Say when.")] },
  });
  host.state.shared["tc.docs.commented"] = [
    {
      key: REPORT.replace(HOME, "~"),
      path: REPORT,
      title: "Report",
      to: { address: "t2", name: "report", guessed: true },
    },
  ];
  assert.match(text(row(`comments-${REPORT}`)), /1 comment to send from its doc/);
  assert.equal(row(`send-comments-${REPORT}`), null);
  press("question-row-10", "choice-10-b", "question-row-10");
  assert.equal(row("send-all"), null);
});
test("the comments look sent in the draw of the press, with the answers they go with", async (t) => {
  const { row, press, later } = await commented(t, {
    picks: { list: [commentOn("c1", "More room.")] },
    hc: () => new Promise(() => {}),
  });
  press("question-row-9", "choice-9-a", "question-row-9", "question-row-10", "choice-10-b", "question-row-10");
  assert.equal(text(row("send-all")), "Send 2 and 1 comment");
  press("send-all");
  assert.equal(row("send-all"), null);
  assert.equal(row(`send-comments-${PICKS}`), null);
  later(20);
  await settle();
  assert.equal(row(`send-comments-${PICKS}`), null);
});
test("a sidebar that reloads while it sends says the comments may have gone where nothing can tell, and sends them again only with a press", async (t) => {
  const { side, cx, row, press, go, later } = await commented(t, {
    report: { list: [commentOn("c2", "Say when.")] },
    hc: () => new Promise(() => {}),
  });
  await go(`send-comments-${REPORT}`);
  const { answering } = side.inbox;
  answering.outgoing.clear(); // As a new sidebar has it.
  later(20_000);
  answering.resume(cx);
  answering.resume(cx);
  await settle();
  assert.match(
    text(row(`comments-${REPORT}`)),
    /Report may have this already: the sidebar reloaded while it was sending\./,
  );
  assert.ok(row(`send-comments-${REPORT}`));
  assert.deepEqual(host.state.shared["tc.side.answers"].lost, []);
  press("question-row-9");
});
for (const [what, next] of [
  ["written", [commentOn("c2", "Say when."), commentOn("c3", "And who.")]],
  ["changed", [commentOn("c2", "Say when, please.")]],
])
  test(`a second Send while a doc's comment is on its way takes what was ${what} since, once`, async (t) => {
    const ends = [],
      sent = [],
      { go, kept, row, later } = await commented(t, {
        report: { list: [commentOn("c2", "Say when.")] },
        hc: (args) => new Promise((end) => (sent.push(asWritten(args[2])), ends.push(end))),
      });
    await go(`send-comments-${REPORT}`);
    host.state.shared["tc.docs.comments"] = { [REPORT.replace(HOME, "~")]: { ...kept(REPORT), list: next } };
    later(20);
    await go(`send-comments-${REPORT}`);
    assert.equal(sent.length, 1, "it waits for the first");
    assert.equal(row(`send-comments-${REPORT}`), null, "and looks sent");
    ends.shift()({ code: 0, stdout: "", stderr: "" });
    for (let i = 0; i < 6; i++) {
      later(100);
      await settle();
    }
    assert.equal(sent.length, 2);
    assert.match(sent[1], new RegExp(`${next.at(-1).text}$`));
    ends.shift()({ code: 0, stdout: "", stderr: "" });
    for (let i = 0; i < 6; i++) {
      later(100);
      await settle();
    }
    assert.equal(sent.length, 2);
    assert.ok(kept(REPORT).list.every((c) => c.sent));
    assert.doesNotMatch(text(row(`comments-${REPORT}`) ?? ""), /not sent/, "at most its way out");
  });
test("a comment Docs was sending as it closed isn't sent again with one you send from here meanwhile", async (t) => {
  const key = REPORT.replace(HOME, "~"),
    first = commentOn("c1", "More room."),
    { go, sent, kept, later } = await commented(t, { report: { list: [first, commentOn("c2", "Say when.")] } }),
    said = (now) => {
      host.state.shared["tc.docs.answers"] = { [key]: { said: {}, ...now } };
    };
  said({
    sending: Date.now(),
    sendId: "page-1-0@p9",
    goes: { "c1 More room.": Date.now() },
    goesTo: { address: "t2", name: "report" },
    words: "My comments",
    went: {},
  });
  await go(`send-comments-${REPORT}`);
  later(62_000);
  await settle();
  assert.deepEqual(sent, [], "the row first finds out whether it arrived");
  said({ lost: { "c1 More room.": { to: "report", maybe: true } } }); // As it says where nothing can tell.
  for (let i = 0; i < 6; i++) {
    later(100);
    await settle();
  }
  assert.equal(sent.length, 1);
  assert.match(sent[0][2], /Say when\.$/);
  assert.doesNotMatch(sent[0][2], /More room/);
  assert.deepEqual(
    kept(REPORT).list.map((c) => Boolean(c.sent)),
    [false, true],
  );
});
test("a comment that waits for your draft says so, with the button to send both", async (t) => {
  const { go, row, later, side } = await commented(t, {
    report: { list: [commentOn("c2", "Say when.")] },
    hc: () => new Promise(() => {}),
  });
  await go(`send-comments-${REPORT}`);
  host.state.shared["tc.send.drafts"] = { t2: Date.now() + 5000 };
  later(5000);
  const line = `late-comments ${REPORT.replace(HOME, "~")}`;
  assert.match(text(row(line)), /Your comment waits for your draft in Report/);
  assert.ok(row(`${line}-both`));
  assert.equal(side.inbox.answers().open, 2);
});
test("a pinned comment sent from the sidebar names its picture, though no close-up could be cut", async (t) => {
  const spot = { src: "shots/rows.png", file: "c.png", x: 5, y: 6, of: [100, 80] },
    { go, sent } = await commented(t, {
      report: {
        list: [commentOn("c2", "Too tight.", { on: { kind: "image", key: "k", index: 3, section: "Looks", spot } })],
      },
    });
  await go(`send-comments-${REPORT}`);
  for (let i = 0; i < 4; i++) await settle();
  assert.match(sent[0][2], /Picture: [^\n]*shots\/rows\.png/);
});
test("why a comment didn't go is gone once it went from its doc, and isn't said of the next one", async (t) => {
  const { go, row, kept, later } = await commented(t, {
    report: { list: [commentOn("c2", "Say when.")] },
    hc: async () => ({ code: 1, stdout: "", stderr: "it is busy" }),
  });
  await go(`send-comments-${REPORT}`);
  assert.match(text(row(`comments-${REPORT}`)), /Couldn't send to Report/);
  host.state.shared["tc.docs.comments"] = {
    [REPORT.replace(HOME, "~")]: {
      ...kept(REPORT),
      list: [{ ...kept(REPORT).list[0], sent: Date.now(), to: "t2" }, commentOn("c3", "And who.")],
    },
  };
  later(20);
  assert.match(text(row(`comments-${REPORT}`)), /1 comment not sent/);
  assert.doesNotMatch(text(row(`comments-${REPORT}`)), /Couldn't/);
});
test("comments that are slow to arrive are said among what you decided, as comments", async (t) => {
  const { go, press, later, side } = await commented(t, {
    report: { list: [commentOn("c2", "Say when.")] },
    hc: () => new Promise(() => {}),
  });
  const says = () => {
    side.inbox.past = { ...side.inbox.past, going: side.inbox.answers().going };
    return side.inbox.goingSays()[0];
  };
  await go(`send-comments-${REPORT}`);
  later(5000);
  assert.equal(says(), "Your comment is on its way to Report");
  press("question-row-10", "choice-10-b", "question-row-10");
  await go("send-10");
  later(5000);
  assert.equal(says(), "2 are on their way");
});
test("an answer that was on its way in the version before, with no words to look for, asks", async () => {
  const page = await reloaded(66_000),
    { out } = page.shared();
  let looks = 0;
  host.state.arrived = () => (looks++, "yes");
  page.keep({ out: Object.fromEntries(Object.entries(out).map(([id, { words: _words, ...one }]) => [id, one])) });
  page.ran.length = 0;
  page.looks();
  page.looks();
  await spin();
  assert.deepEqual([looks, page.ran], [0, []]);
  assert.match(page.failed("10"), /may have this already/);
});
test("a Send pressed while it looks for one that was cut off goes after it, however that ends", async () => {
  for (const [has, goes] of [
    ["yes", ["9a", "8a"]],
    ["no", ["10a", "8a 9a"]],
    ["unknown", ["8a"]],
  ]) {
    const page = await reloaded(66_000);
    host.state.arrived = () => has;
    page.ran.length = 0;
    page.looks();
    page.looks();
    click(page.row("send-8"), page.cx);
    await spin();
    assert.deepEqual(
      page.ran.map((words) => words.split("\n")[0]),
      goes,
      has,
    );
    assert.equal(page.sections.answering.queued.size, 0);
  }
});
test("an answer that arrived is over once HQ has taken its question off, note and all, with others left or none", async () => {
  const NAV = "- 10. nav-menu: menu look (a, pick: three sections / b: one list).\n",
    LEFT = "- 8. hq: rename it (pick a: yes).\n";
  for (const others of [LEFT, ""]) {
    const page = await slowly(`## Needs you\n${others}${NAV}`),
      { answering } = page.sections;
    host.state.boxes = () => "empty";
    page.press("question-row-10", "choice-10-b");
    const group = answering.now()[0],
      ask = group.asks.find(({ id }) => String(id) === "10");
    answering.keep(ask, { ...answering.answer(ask), pick: "b", note: "but smaller" });
    answering.send(group, page.cx, [`${group.id}|${ask.boardKey}`]);
    await settle();
    const kept = structuredClone(host.state.shared["tc.side.answers"]),
      ran = [];
    quietFor(kept, 66_000);
    const next = await open({
        files: { [BOARD]: `## Needs you\n${others}`, [PICKS]: "# Picks" },
        shared: { ...host.state.shared, "tc.side.answers": kept },
        hc: async (args) => {
          ran.push(args[2]);
          return { code: 0, stdout: "", stderr: "" };
        },
      }),
      again = next.sections.answering;
    host.state.arrived = () => "yes";
    next.rows();
    again.resume(next.cx);
    again.resume(next.cx);
    await spin();
    await next.sections.load(next.cx);
    const { wrote, lost, out } = host.state.shared["tc.side.answers"];
    assert.deepEqual([ran, wrote, lost, out], [[], [], [], {}], others ? "others left" : "none left");
    assert.deepEqual(again.left(again.now(), { hq: true, board: true, docs: true }), []);
  }
});
test("comments cut off go again as they were sent, without one written since", async (t) => {
  const sent = [],
    { side, cx, go, later, kept } = await commented(t, {
      report: { list: [commentOn("c2", "Say when.")] },
      hc: (args) => {
        sent.push(args[2]);
        return sent.length > 1 ? Promise.resolve({ code: 0, stdout: "", stderr: "" }) : new Promise(() => {});
      },
    }),
    { answering } = side.inbox;
  await go(`send-comments-${REPORT}`);
  answering.outgoing.clear();
  host.state.arrived = () => "no";
  later(660_000);
  const [[key, had]] = Object.entries(host.state.shared["tc.docs.comments"]);
  host.state.shared["tc.docs.comments"] = {
    [key]: { ...had, list: [...had.list, commentOn("c3", "Not pressed yet.")] },
  };
  answering.resume(cx);
  answering.resume(cx);
  await spin();
  await spin();
  assert.equal(sent.length, 2);
  assert.doesNotMatch(sent[1], /Not pressed yet/);
  assert.deepEqual(
    kept(REPORT).list.map(({ text, sent }) => [text, Boolean(sent)]),
    [
      ["Say when.", true],
      ["Not pressed yet.", false],
    ],
  );
});
// What Docs does once it finds a doc in another folder: its comments and what's being sent are there too, and stay where it was.
function movesDoc(from, to) {
  const { shared } = host.state;
  for (const key of ["tc.docs.comments", "tc.docs.answers"])
    if (shared[key]?.[from]) shared[key] = { ...shared[key], [to]: shared[key][from] };
  shared["tc.docs.moved"] = { [from]: to };
}
for (const reloads of [false, true])
  test(`comments whose doc moved while they were on their way are sent in both places${reloads ? ", also where a reload cut that off" : ""}`, async (t) => {
    const { unsentOn } = await loadMod("../shared/doc-comments.js"),
      key = REPORT.replace(HOME, "~"),
      moved = "~/docs/elsewhere/plan.md";
    let ends;
    const { side, cx, go, later, kept } = await commented(t, {
        report: { list: [commentOn("c2", "Say when.")] },
        hc: () => new Promise((end) => (ends = end)),
      }),
      { answering } = side.inbox;
    await go(`send-comments-${REPORT}`);
    movesDoc(key, moved);
    assert.deepEqual([unsentOn({ key }), unsentOn({ key: moved })], [[], []], "on its way from both");
    if (reloads) {
      answering.outgoing.clear();
      host.state.arrived = () => "yes";
      later(20_000);
      answering.resume(cx);
      answering.resume(cx);
    } else ends({ code: 0, stdout: "", stderr: "" });
    await spin();
    await spin();
    const all = host.state.shared["tc.docs.comments"];
    assert.ok(kept(REPORT).list[0].sent);
    assert.ok(all[moved].list[0].sent);
    assert.ok(!host.state.shared["tc.docs.answers"][moved].sending);
  });
test("a note on its own that a reload cut off is over by itself, whether its session has it or not", async () => {
  for (const has of ["yes", "no"]) {
    const page = await slowly("## Needs you\n- 10. nav-menu: menu look (a, pick: three sections / b: one list).\n"),
      { answering } = page.sections;
    host.state.boxes = () => "empty";
    const [group] = answering.now(),
      [ask] = group.asks;
    answering.keep(ask, { note: "make it blue" });
    answering.send(group, page.cx, [`${group.id}|${ask.boardKey}`]);
    await settle();
    const kept = structuredClone(host.state.shared["tc.side.answers"]),
      ran = [];
    assert.equal(Object.keys(kept.out).length, 1);
    quietFor(kept, 66_000);
    const next = await open({
        files: { [BOARD]: "## Needs you\n- 10. nav-menu: menu look (a, pick: three sections / b: one list).\n" },
        shared: { ...host.state.shared, "tc.side.answers": kept },
        hc: async (args) => {
          ran.push(args[2]);
          return { code: 0, stdout: "", stderr: "" };
        },
      }),
      again = next.sections.answering;
    host.state.arrived = () => has;
    next.rows();
    again.resume(next.cx);
    again.resume(next.cx);
    await spin();
    const { said, lost } = host.state.shared["tc.side.answers"];
    assert.equal(ran.length, has === "no" ? 1 : 0, has);
    assert.deepEqual([lost, Object.values(said).map(({ sent }) => Boolean(sent))], [[], [true]], has);
  }
});
// ---- every question, for going on from a doc

test("Docs hears every question the Inbox has with its answer", async (t) => {
  const { side, press } = await commented(t, {});
  press("question-row-10", "choice-10-b", "question-row-10");
  const { 10: ten } = Object.fromEntries(side.inbox.forDocs().asks.map((one) => [one.number, one]));
  assert.deepEqual(
    [ten.pick, ten.answered, ten.sent, ten.to.address, ten.doc, ten.path],
    ["b", true, false, "t1", null, PICKS],
  );
});
test("a long dictation into the box under a question ends with its last words in sight", async () => {
  const { row, cx } = await answerHQ();
  unfold(row, "10", cx);
  assert.ok(paste(ownBox(), "word ".repeat(700), cx) > 0);
  assert.ok(paste(ownBox(), "word ".repeat(700), cx, "focus") > 0);
});
test("a row under the agents is drawn again only when it says something else, and is never behind", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  const home = tempFolder("side-test-"),
    some = [
      { id: "a", minutes: 5, title: "The menu opens at once", by: "nav", repo: "web" },
      { id: "b", minutes: 5, title: "Totals add up again", by: "totals", repo: "web" },
      { id: "c", minutes: 60, title: "Prices load", by: "prices", repo: "web", kind: "wrong" },
    ],
    { side, cx } = await sidebar(420, { ...UNDER, ...logged(some, home), window: { visible: true, active: true } }),
    { state } = host,
    { views, log, cards } = side.sections,
    told = [],
    { notify } = cx;
  cx.notify = (one) => {
    if (one) told.push([...views.views].find(([, own]) => own.entity === one)?.[0]);
    return notify?.call(cx, one);
  };
  const draw = () => {
      side.render(cx);
      for (const fn of cx.after.filter(({ ms }) => ms === 0)) {
        cx.after.splice(cx.after.indexOf(fn), 1);
        fn(cx);
      }
    },
    stale = keepRows(cx, views, draw),
    rows = () => [...views.views.keys()].filter((id) => /^(activity|work)-/.test(id));
  assert.deepEqual(stale(), []);
  assert.equal(rows().length, 4, rows().join(", "));
  told.length = 0;
  draw();
  draw();
  assert.deepEqual(
    told.filter((id) => rows().includes(id)),
    [],
    "nothing changed",
  );
  t.mock.timers.tick(60_000);
  side.sections.lookAgain(cx, true);
  assert.deepEqual(told.filter((id) => id?.startsWith("activity-")).sort(), ["activity-a", "activity-b"]);
  assert.match(text(views.views.get("activity-b").entity), /6m$/);
  assert.deepEqual(stale(), [], "a minute passed while the list stood still");

  const more = async (...entries) => {
      logged(entries, home);
      await log.load(cx);
    },
    folder = (now) => {
      const { folders } = side.sections.pipeline;
      Object.assign(folders["/code/nav"], now);
    },
    changes = {
      "its session did something else": () =>
        more({ id: "d", minutes: 2, title: "The menu closes too", by: "nav", repo: "web" }),
      "what it's called": () => more({ id: "b", minutes: 5, title: "Totals add up, with tax" }),
      "its session is back": () =>
        (state.terminals = [...state.terminals, { address: "t9", state: "live", name: "totals", program: claude }]),
      "more lines": () => folder({ added: "+40" }),
      "the sidebar gets narrower": () => (state.sidebarWidth = 260),
      "and wider": () => (state.sidebarWidth = 520),
      "it was something else": () => more({ id: "b", minutes: 5, kind: "decided" }),
      "only its mark is another": () => more({ id: "c", minutes: 60, title: "Prices load", kind: "read" }),
      "two more go live": () =>
        more({ id: "d", minutes: 2 }, { id: "e", minutes: 1, title: "Fields line up", by: "fields", repo: "web" }),
      "one comes under the last": () =>
        more({ id: "f", minutes: 90, title: "Dates in full", by: "dates", repo: "web", kind: "wrong" }),
      "its card is open": () => {
        cards.over.add("activity-d");
        Object.assign(cards, { on: "activity-d", warm: true, up: true });
      },
      "what the open card tells of the day": () => more({ id: "a", minutes: 5, title: "The menu opens on hover" }),
      "and its other words": () => more({ id: "d", minutes: 2, more: "It waits for nothing now." }),
      "the pointer leaves": () => {
        cards.over.clear();
        Object.assign(cards, { on: null, warm: false, up: false });
      },
      "projects have names": () =>
        (state.shared["tc.projects"] = { active: ["web", "shop"], of: {}, names: {}, spaces: {} }),
      "a day goes by": () => t.mock.timers.tick(86_400_000),
    };
  for (const [what, make] of Object.entries(changes)) {
    await make();
    assert.deepEqual(stale(), [], what);
  }

  // Work of every kind, in one list of its own.
  const [{ rows: loose, ...group }] = side.sections.groups(),
    [lines] = loose,
    pr = { ...lines, id: "pr-web-7", name: "Menu", state: "open", number: 7, url: "https://example.com/7", also: [] },
    review = { ...pr, id: "review-web-8", number: 8, asked: Date.now() - 3_600_000, mine: true },
    failure = {
      url: "https://example.com/9",
      runs: ["https://example.com/9"],
      by: ["nav"],
      from: [],
      state: "failed",
      branch: "main",
    },
    failed = { ...pr, id: "push-web-main-9", number: 9, failure };
  let list = [pr, review, failed];
  side.sections.groups = () => [{ ...group, rows: list }];
  const change = (id, now) => (list = list.map((row) => (row.id === id ? { ...row, ...now } : row))),
    stands = {
      "they're there": () => {},
      "it's called something else": () => change("pr-web-7", { name: "The menu" }),
      "CI failed it": () => change("pr-web-7", { state: "failed" }),
      "it's approved": () => change("pr-web-7", { state: "approved" }),
      "it has no page": () => change("pr-web-7", { url: null }),
      "a review waited longer": () => {
        t.mock.timers.tick(5 * 3_600_000);
        for (const fn of cx.after.splice(0)) fn(cx); // A name that turned back from red is one again.
      },
      "a review is the whole team's": () => change("review-web-8", { mine: false }),
      "a press on one says so": () => (side.sections.clicks.last = { id: "pr-web-7", words: "Opening…" }),
      "and stops": () => (side.sections.clicks.last = null),
      "there's no room for how they stand": () => (state.sidebarWidth = 200),
      "a session is on the failed one": () =>
        (state.shared["tc.failures"] = {
          "https://example.com/9": { at: Date.now(), state: "gone", to: { address: "t2", name: "nav" } },
        }),
      "a card is open": () => {
        cards.over.add("work-pr-web-7");
        Object.assign(cards, { on: "work-pr-web-7", warm: true, up: true });
      },
      "with more in it": () => change("pr-web-7", { also: [{ ...lines, id: "more", added: "+9" }] }),
    };
  for (const [what, make] of Object.entries(stands)) {
    make();
    assert.deepEqual(stale(), [], what);
    assert.ok(views.views.has("work-pr-web-7") && views.views.has("work-push-web-main-9"), what);
  }
});
// ---- what came to Activity since you looked, and titles that fit

const lookedAt = (minutes) => {
  const at = NOW - minutes * 60_000;
  if (globalThis.tcSince) globalThis.tcSince.state = null; // One Herdr's, which each start here is.
  return { "activity.since": JSON.stringify({ seen: at, visit: at, line: at }) };
};
test("one line stands between what came since you looked and what you've seen, and a choice of yours is no news", async () => {
  const some = [
      { id: "a", minutes: 5 },
      { id: "b", minutes: 10 },
      { id: "c", minutes: 60 },
    ],
    { ids, row } = await activity(some, { localStorage: lookedAt(30) });
  const at = ids().indexOf("since-line");
  assert.ok(at > 0, ids().join(", "));
  assert.deepEqual([ids()[at - 1], ids()[at + 1]], ["activity-row-b", "activity-row-c"]);
  assert.match(text(row("since-line")), /^New since \d+:\d\d[ap]m$/);

  const mine = await activity(
    some.map((entry) => ({ ...entry, kind: "decided" })),
    { localStorage: lookedAt(30) },
  );
  assert.equal(mine.ids().includes("since-line"), false);
  assert.equal(
    mine.row("section-activity"),
    null,
    "with only those there's nothing under the heading, so it isn't there",
  );
  assert.deepEqual(mine.side.sections.cells(), []);
  globalThis.tcSince.state = null;
});
test("New since separates visible rows, never the last row from Show more", async () => {
  const entries = Array.from({ length: 49 }, (_, i) => ({ id: `m${i}`, minutes: i + 1 }));
  const { row, side, cx } = await activity(entries, { localStorage: lookedAt(30) });
  side.sections.fits = { activity: 22 };
  assert.equal(row("since-line"), null);
  assert.equal(text(row("activity-more")), "Show 27 more");
  side.sections.fits.activity = 30;
  assert.equal(row("since-line"), null);
  assert.equal(row("activity-row-m29"), null, "the first older row waits until the divider fits with it");
  assert.equal(text(row("activity-more")), "Show 20 more");
  side.sections.fits.activity = 31;
  assert.ok(row("since-line"));
  assert.ok(row("activity-row-m29"));
  side.sections.fits.activity = 22;
  atNoonNow(() => click(row("activity-more"), cx));
  assert.ok(row("since-line"));
  assert.ok(row("activity-row-m29"), "the first entry already seen is below the line");
  assert.equal(text(row("activity-more")), "Show fewer");
  const fresh = await activity(entries.slice(0, 4), { localStorage: lookedAt(30) });
  assert.equal(fresh.row("since-line"), null);
  assert.equal(fresh.row("activity-more"), null);
  globalThis.tcSince.state = null;
});
test("Activity dates every row, even the same minute twice and in a narrow sidebar", async () => {
  const entries = [0, 4, 4, 59, 60, 120].map((minutes, i) => ({ id: `item${i}`, minutes }));
  for (const width of [430, 210]) {
    const { row, rest } = await activity(entries, { width });
    assert.deepEqual(
      entries.map(({ id }) => text(row(`activity-row-${id}`)).replace(`Work ${id}`, "")),
      ["now", "4m", "4m", "59m", "1h", "2h"],
    );
    assert.match(text(rest("activity-item2")), /11:56am/);
  }
  const yesterday = new Date(NOW - 24 * HOUR * 60_000),
    date = yesterday.toLocaleString("en-US", { month: "short", day: "numeric" }),
    { row, rest } = await activity([{ id: "older", minutes: 24 * HOUR }]);
  assert.ok(text(row("activity-row-older")).endsWith(date));
  const clock = yesterday
    .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    .replace(/\s/g, "")
    .toLowerCase();
  assert.ok(text(rest("activity-older")).includes(clock));
});
test("a full Activity list catches up while idle, even when a row leaves before its turn", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  const entries = Array.from({ length: 21 }, (_, i) => ({ id: `m${i}`, minutes: 59 })),
    { side, cx, draw } = await activity(entries),
    { sections, views } = side;
  sections.fits = { activity: entries.length };
  const stale = keepRows(cx, views, () => {
    draw();
    views.settle(cx);
  });
  assert.deepEqual(stale(), []);
  const times = () =>
    [...views.views.values()].filter(({ id }) => id.startsWith("activity-")).map(({ entity }) => text(entity));
  assert.equal(times().length, entries.length);
  t.mock.timers.tick(60_000);
  for (let i = 0; i < 8; i++) sections.lookAgain(cx, true);
  assert.ok(
    times().every((s) => s.endsWith("1h")),
    times().join(", "),
  );
  t.mock.timers.tick(60 * 60_000);
  sections.lookAgain(cx, true);
  sections.fits.activity = 7;
  draw();
  views.settle(cx);
  assert.equal(times().length, 7);
  for (let i = 0; i < 8; i++) sections.lookAgain(cx, true);
  assert.deepEqual(stale(), []);
});
test("a title too long for its row is a short one that ends whole, and its card has every word", async () => {
  const title =
    "The build stops at the first failed step, so the page everyone has open keeps working for the rest of that day";
  const { row, rest } = await activity([{ id: "a", title }]);
  assert.match(text(row("activity-row-a")), /The build stops at the first failed step(?!,)/);
  assert.doesNotMatch(text(row("activity-row-a")), /…/);
  assert.match(text(rest("activity-a")), /rest of that day/);
});
test("a project and change count leave room for the work and its time in a narrow sidebar", async () => {
  const entries = [1, 2].map((minutes) => ({
    id: `nav${minutes}`,
    title: `The menu opens on the first press ${minutes}`,
    by: "nav",
    repo: "shop-checkout",
    minutes,
  }));
  const { row, rest } = await activity(entries, {
    width: 190,
    shared: { "tc.projects": { active: ["web", "shop-checkout"], of: {}, names: {}, spaces: {} } },
  });
  assert.match(text(row("activity-row-nav1")), /^The menu.*1m$/);
  assert.match(text(rest("activity-nav1")), /shop-checkout/);
});
test("Activity's rows are pieces of work, each titled with what came of it, and what you decided isn't among them", async () => {
  const pick = (n, minutes, more) => ({
      ...{ id: `d${n}`, kind: "decided", title: `${n}a: Yes. Question ${n}?`, by: "hq", minutes },
      answers: [{ id: String(n), key: `k${n}`, title: `Question ${n}?`, pick: "a", says: "yes" }],
      ...more,
    }),
    asked = new Date(NOW - 50 * 60_000).toISOString(),
    { row, rest, ids } = await activity([
      { id: "ask-1", kind: undefined, title: "Edges go back", by: "nav", ask: "live", asked, more: "Edges go back" },
      { id: "s1", title: "The button is the same as the rest", by: "nav", minutes: 2 },
      { id: "s2", title: "The menu closes", by: "nav", minutes: 3 },
      { id: "h1", title: "The PC sleeps at night", by: "hq", minutes: 4 },
      { id: "h2", title: "The fan is quiet", by: "hq", minutes: 5 },
      pick(1, 6),
      pick(2, 7, { by: "nav" }),
      pick(2, 8),
      pick(3, 9),
    ]);
  assert.deepEqual(
    ids()
      .filter((id) => /^activity-row/.test(id))
      .map((id) => text(row(id))),
    ["Edges go back2 changes2m", "The PC sleeps at night4m", "The fan is quiet5m"],
  );
  assert.equal(text(row("section-activity")), "ActivitySee all", "the rows are the count");
  const card = text(rest("activity-s1"));
  for (const words of ["Edges go back", "The button is the same as the rest", "The menu closes"])
    assert.ok(card.includes(words), `${words} in ${card}`);
});
test("a row under Unpushed says in words what it is, as many as fit whole, and its card has the lines and why", async () => {
  const state = only("pipeline"),
    kept = JSON.parse(state.localStorage.pipeline);
  Object.assign(kept.folders["/code/nav"], { files: ["settings.json"], changed: 1, loose: true });
  const says = async (width) => {
    const page = await sidebar(width, {
        ...state,
        localStorage: { pipeline: JSON.stringify(kept) },
        window: { platform: "windows", visible: true, active: true },
      }),
      row = find(page.draw(), "work-lines-/code/nav");
    return { ...page, says: text(row) };
  };
  assert.equal((await says(399)).says, "settings.json changed in nav");
  assert.equal((await says(230)).says, "settings.json changed");
  const { side } = await says(399),
    group = side.sections.groups().find(({ id }) => id === "folder"),
    [row] = group.rows,
    { top, body } = side.sections.workCard(theme(), row, null),
    card = text({ children: [top, body].flat() });
  assert.deepEqual([group.name, group.says], ["Unpushed", "Only on this PC, not on GitHub yet"]);
  assert.match(card, /\+3not committed/);
  assert.match(card, /It isn't in a commit yet, so a push leaves it out and this PC has the only copy\./);
  // One that's what the heading's own icon says has another, so the column is never empty.
  const marks = (state) => icons(side.sections.loosely(theme(), { ...row, state }, true, 399));
  assert.deepEqual(
    [marks(row.state), marks("push")],
    [
      ["square-pen.svg", "terminal.svg"],
      ["git-commit.svg", "terminal.svg"],
    ],
  );
});
test("looking is kept about once a minute, and what comes while you're away has its line for as long as you're back", async () => {
  globalThis.tcSince ??= { state: null, spot: "", moved: 0 };
  globalThis.tcSince.state = null;
  const { side, cx } = await activity([{ id: "a", minutes: 1 }], {
      window: { platform: "windows", visible: true, active: true },
    }),
    { sections } = side,
    kept = [],
    set = localStorage.setItem;
  sections.inView = () => true;
  localStorage.setItem = (key, value) => {
    if (key === "activity.since") kept.push(JSON.parse(value));
    return set.call(localStorage, key, value);
  };
  const stays = (from, seconds) => {
    for (let s = 0; s <= seconds; s += 2) {
      globalThis.tcSince.moved = from + s * 1000; // The pointer moves now and then.
      sections.lookAgain(cx, true, from + s * 1000);
    }
  };
  try {
    stays(NOW, 120);
    assert.ok(kept.length >= 2 && kept.length <= 3, `${kept.length} times in two minutes`);
    assert.equal(kept.at(-1).line, null, "the first time there's nothing to compare with");

    const left = NOW + 120_000,
      back = left + 20 * 60_000;
    assert.equal(sections.hasNews(), false);
    sections.log.entries = [{ id: "n", kind: "shipped", title: "New", at: left + 60_000 }, ...sections.log.entries];
    assert.equal(sections.hasNews(), true, "for the dot on Activity's button");
    stays(back, 0);
    assert.equal(sections.hasNews(), false, "which goes as you look");
    assert.equal(kept.at(-1).line, left, "saved at once, so a restart has it too");
    sections.log.entries = [{ id: "m", kind: "shipped", title: "Newer", at: back + 500 }, ...sections.log.entries];
    sections.lookAgain(cx, true, back + 500);
    assert.equal(sections.hasNews(), false, "nor does what comes while you look give it one");
    stays(back, 40 * 60);
    assert.equal(globalThis.tcSince.state.line, left, "it stands for as long as you're there");

    const again = back + 80 * 60_000;
    sections.log.entries = [{ id: "o", kind: "shipped", title: "Newest", at: again - 60_000 }, ...sections.log.entries];
    sections.cards.over.add("activity-n");
    stays(again, 10);
    assert.equal(globalThis.tcSince.state.line, left, "nothing moves under the pointer");
    sections.cards.over.clear();
    stays(again + 12_000, 0);
    assert.equal(globalThis.tcSince.state.line, back + 40 * 60_000, "and off it, it's where you left this time");
  } finally {
    localStorage.setItem = set;
    globalThis.tcSince.state = null;
  }
});
test("an agent that gets nowhere says so on its row, in place of its time", async () => {
  const k = {
    address: "t1",
    state: "live",
    status: "working",
    program: claude,
    cwd: "C:/repos/shop",
    turn: 1,
    report: { app: "claude-code", state: "working", msg: "Running the tests" },
    labels: { ctx: "40% 161K/400K" },
  };
  const { side, draw } = await sidebar(455, {
    terminals: [k],
    agents: [
      {
        address: "t1",
        status: "working",
        pane: "p1",
        tab: "a",
        space: "s1",
        space_name: "shop",
        tab_name: "1",
        title: "Totals",
        program: claude,
        seq: 1,
      },
    ],
  });
  assert.doesNotMatch(text(draw()), /Quiet/);
  side.agents.progress.known.set("t1", { done: "", at: Date.now() - 22 * 60_000 });
  const [says] = findAll(draw(), (el) => text(el) === "Quiet 22m" && style(el, "text_color"));
  assert.equal(style(says, "text_color"), theme().foreground, "brighter than the times and counts of the others");
  side.agents.progress.known.clear();
});
test("opening the ones you set aside shows them at once under the pointer, and closing it or Bring back moves only them", async (t) => {
  const { setAside } = await loadMod("../shared/at-rest.js"),
    { row, press, side, over, later, cx } = await pointed(t);
  over(false);
  const ask = side.inbox
    .answers()
    .groups.flatMap(({ asks }) => asks)
    .find(({ id }) => id === "10");
  setAside(`question ${ask.boardKey}`, "nav-menu");
  for (let i = 0; i < 4; i++) {
    later(1000);
    row("inbox-list");
    cx.frames?.();
  }
  over(true);
  const at = () => text(row("inbox-list"));
  assert.match(at(), /Set aside1$/);
  press("set-aside");
  assert.match(at(), /Set aside110.*Bring back/);
  const { counted, laid } = side.inbox,
    { open, requests } = side.inbox.answers();
  assert.equal(counted.size, open + requests.length, "what's said to be under the end is what the heading counts");
  assert.ok(laid.length > counted.size && laid.every(({ id, rests }) => !rests || !counted.has(id)));
  assert.equal(style(row("question-10"), "mb"), 2, "and its last row has the same room under it as any over a line");
  press("set-aside");
  for (let i = 0; i < 4; i++) {
    later(500);
    at();
    cx.frames?.();
  }
  assert.match(at(), /Set aside1$/, "none of it stays as a question no longer asked");
  press("set-aside", "aside-back-10");
  assert.doesNotMatch(at(), /Set aside|Bring back|No longer asked/);
  assert.match(at(), /10.*Nav menu/, "back among the rest");
});
const LIVE = [14, 15].map((n) => `- **${n}.** fonts (live now): font ${n}? a (pick) serif / b sans.`);
test("a choice that's a plain sentence is named by it, and a question without who asked it and when, in the Inbox and on Today", async (t) => {
  localStorage.removeItem("inbox.decided");
  const { row, write, press, side, over, later, cx } = await pointed(t),
    { madeOn } = await loadMod("../shared/made-for-you.js");
  over(false);
  side.inbox.knows = true;
  host.state.shared["tc.side.made"] = { all: {}, yours: 0, day: 0 };
  await write(
    "- **487.** today-page, 12/28 (live now): where does the headline go on Home? a (pick) over the chart, at the right / b across the top.",
  );
  for (let i = 0; i < 4; i++) {
    later(1000);
    row("inbox-list");
    cx.frames?.();
  }
  press("section-decided");
  const [ask] = side.inbox.answers().groups.flatMap(({ asks }) => asks);
  assert.equal(ask.title, "Where does the headline go on Home?");
  // As its doc has it: only its letter is in bold there.
  for (const option of ask.options)
    Object.assign(option, { why: `Over the chart, at the right, ${option.letter}. It stays quiet.`, label: "" });
  side.inbox.sayRests();
  assert.match(text(row("question-row-487")), /A: Over the chart, at the right, a(?!\.)/);
  assert.deepEqual(
    madeOn().made.map(({ title, says, over }) => [title, says, over]),
    [
      [
        "Where does the headline go on Home?",
        "A: Over the chart, at the right, a",
        ["B: Over the chart, at the right, b"],
      ],
    ],
  );
});
test("Decided has only its count by its name, and at its end how many were for you while it's folded, which goes before the count", async (t) => {
  localStorage.removeItem("inbox.decided");
  const { inbox } = (await pointed(t)).side,
    says = (width) => text(inbox.pastHeading(theme(), width));
  inbox.past.made = 3;
  inbox.allDecided = Array.from({ length: 28 }, (_, i) => ({ id: String(i + 100), at: Date.now() }));
  const tail = find(inbox.pastHeading(theme(), 362), "decided-tail");
  assert.equal(text(tail), "3 for you");
  assert.deepEqual([says(362), says(150)], ["Decided313 for you", "Decided31"]);
  inbox.opensDecided(true);
  assert.deepEqual([says(362), says(150)], ["Decided31See all", "Decided31"]);
  inbox.opensDecided(false);
  inbox.past.made = 0;
  assert.equal(says(362), "Decided28");
});
test("what was decided for you is in Decided, first and counted, which starts closed, opens by a press and stays as you left it", async (t) => {
  localStorage.removeItem("inbox.decided");
  const page = await pointed(t),
    { row, press, write, over, later, side, cx } = page,
    list = () => text(row("decided-part") ?? row("inbox-list"));
  const rest = () => {
      over(false);
      goes();
    },
    goes = () => {
      for (let i = 0; i < 4; i++) {
        later(1000);
        list();
        cx.frames?.();
      }
    };
  rest();
  assert.equal(row("section-decided"), null, "nothing decided, no section");
  await write(NINE, LIVE[0]);
  rest();
  assert.match(list(), /^Decided1for you$/);
  await write(NINE, ...LIVE);
  rest();
  assert.match(list(), /^Decided2all for you$/, "a new one only changes the count");
  press("section-decided");
  assert.match(list(), /^Decided2See all.*15.*14/);
  assert.equal(localStorage.getItem("inbox.decided"), "true", "for the next start");
  assert.match(text(row("question-row-14")), /Decided for you/, "each says it was made for you");
  assert.doesNotMatch(text(row("question-row-9")), /Decided for you/, "and one that needs you doesn't");
  press("section-answer");
  goes();
  assert.equal(row("question-row-9"), null);
  assert.ok(row("question-row-14"), "folding the Inbox leaves Decided as it was");
  press("section-answer");
  goes();
  const was = /Decided for you.*A(?=\b)/.exec(text(row("question-row-14")))?.[0];
  assert.ok(was);
  press("question-row-14");
  assert.ok(row("choice-14-b"));
  assert.ok(text(row("question-row-14")).includes(was), "and open it still says what was picked");
  press("section-decided");
  goes();
  assert.match(list(), /^Decided2all for you$/, "the open one closes with them");
  assert.equal(localStorage.getItem("inbox.decided"), "false");
  press("section-decided");
  press("question-row-14");
  press("choice-14-b");
  press("section-decided");
  goes();
  assert.match(list(), /^Decided2all for you14/, "but one with an answer that hasn't gone stays in sight");
  assert.doesNotMatch(list(), /Font 15/);
  assert.equal(side.inbox.takes().length, 1);
});
test("Decided folds on both sides of an unsent answer and never folds the answer into a reopening list", async (t) => {
  localStorage.removeItem("inbox.decided");
  const { row, over, write, later, cx, side, press } = await pointed(t),
    { inbox } = side,
    flip = () => tap(row("section-decided"), cx),
    list = () => row("decided-list"),
    settle = () => {
      for (let i = 0; i < 4; i++) {
        later(700);
        list();
      }
    };
  over(false);
  await write(NINE, ...LIVE, LIVE[0].replaceAll("14", "16"));
  settle();
  flip();
  row("decided-folded").handlers.on_size_change({ height: 162 }, cx);
  settle();
  flip();
  assert.equal(style(row("decided-fold"), "h"), 162, "use the whole measurement until rows report their sizes");
  flip();
  settle();
  unfold(row, "15", cx, inbox);
  press("choice-15-b");
  type("keep both fonts", cx, inbox);
  inbox.write(cx);
  settle();
  inbox.write(cx);
  press("question-row-15");
  settle();
  const heights = [48, 54, 60];
  kids(list()).forEach((el, i) => el.handlers.on_size_change({ height: heights[i] }, cx));
  const parts = () => {
    const rows = kids(list());
    assert.deepEqual(
      rows.map((el) => findAll(el, (q) => /^question-row-\d+$/.test(q.elementId)).map((q) => q.elementId)),
      [["question-row-16"], ["question-row-15"], ["question-row-14"]],
    );
    assert.ok(find(rows[1], "send-15"));
    return rows.map((el) => style(el, "h"));
  };
  flip();
  assert.deepEqual(parts(), [48, undefined, 60]);
  cx.frames();
  assert.deepEqual(parts(), [0, undefined, 0]);
  flip();
  assert.deepEqual(parts(), [48, undefined, 60], "turning back keeps both sides");
  flip();
  settle();
  assert.equal(kids(list()).length, 1);
  assert.ok(find(list(), "send-15"));
  flip();
  assert.deepEqual(parts(), [0, undefined, 0]);
  cx.frames();
  assert.deepEqual(parts(), [48, undefined, 60]);
  settle();
  assert.deepEqual(boardSaid(), [["b", "keep both fonts", false]]);
  const room = inbox.most().past - inbox.pastLeast();
  kids(list())[2].handlers.on_size_change({ height: room }, cx);
  flip();
  assert.deepEqual(parts(), [48, undefined, room - 48 - 54], "the draft takes its share of the available room");
  settle();
  flip();
  settle();
  unfold(row, "15", cx, inbox);
  type("", cx, inbox);
  press("choice-15-b", "question-row-15");
  settle();
  assert.equal(row("send-15"), null);
  kids(list())[2].handlers.on_size_change({ height: 68 }, cx);
  flip();
  assert.equal(style(row("decided-fold"), "h"), 48 + 54 + 68, "the first whole fold uses the current row heights");
  cx.frames();
  flip();
  assert.equal(style(row("decided-fold"), "h"), 48 + 54 + 68, "turning back before the box was measured");
});
test("Decided opens to the room there is and no further, so what's under it never jumps", async (t) => {
  localStorage.removeItem("inbox.decided");
  const many = Array.from(
      { length: 30 },
      (_, i) => `- **${20 + i}.** fonts (live now): font ${i}? a (pick) serif / b sans.`,
    ),
    { row, press, write, over, later, cx } = await pointed(t);
  over(false);
  await write(NINE, ...many);
  for (let i = 0; i < 4; i++) {
    later(1000);
    row("inbox-list");
  }
  press("section-decided");
  row("decided-part");
  const box = row("decided-fold");
  kids(box)[0].handlers.on_size_change({ height: 1500 }, cx); // All its rows, as they're measured.
  const most = style(row("decided-part"), "max_h"),
    tall = style(row("decided-fold"), "h");
  assert.ok(tall > 0 && tall < most, `${tall} of ${most}`);
  const [what, how] = style(row("decided-fold"), "transition");
  assert.equal(what, "height");
  assert.equal(how.easing, "ease-in-out", "a long list starts slowly even when the first frame comes late");
  t.mock.timers.tick(140);
  press("section-decided");
  const back = row("decided-fold");
  assert.equal(style(back, "h"), 0, "pressing again halfway turns the list back at once");
  assert.equal(style(back, "transition")[1].delay ?? 0, 0, "nothing has faded in yet");
  assert.deepEqual(style(back, "transition"), ["height", how], "a late first frame on the way back is just as small");
});
test("nothing in the Inbox moves sideways as a part of it opens or closes, or as a question is answered", async (t) => {
  localStorage.removeItem("inbox.decided");
  const { setAside } = await loadMod("../shared/at-rest.js"),
    { row, press, write, over, later, side, cx } = await pointed(t);
  // How wide each row's place for its number or icon is, which its words come after.
  const mark = (el) =>
      kids(el)
        .map((kid) => kid?.elementId)
        .find((id) => String(id).startsWith("start-")),
    starts = () => {
      const list = row("sheet-inbox-part");
      return new Map([
        ...findAll(list, mark).map((el) => [mark(el), style(el, "w")]),
        ...["set-aside", "section-decided"]
          .filter((id) => find(list, id))
          .map((id) => [id, style(kids(find(list, id))[0], "w")]),
      ]);
    },
    goes = () => {
      for (let i = 0; i < 4; i++) {
        later(1000);
        row("inbox-list");
        cx.frames?.();
      }
    },
    holds = (says, act) => {
      const was = starts();
      act();
      const now = starts(),
        stayed = [...was.keys()].filter((id) => now.has(id));
      assert.ok(stayed.length > 1, `${says}: rows to compare`);
      for (const id of stayed) assert.equal(now.get(id), was.get(id), `${says}: ${id}`);
      return now;
    };
  over(false);
  await write(NINE, LIVE[0].replaceAll("14", "938"), "- 1042. nav: menu look (a, pick: three / b: one).");
  const aside = side.inbox
    .answers()
    .groups.flatMap(({ asks }) => asks)
    .find(({ id }) => id === "1042");
  setAside(`question ${aside.boardKey}`, "nav");
  goes();
  assert.ok(starts().has("start-9"));
  // The lines that fold start where the headings do, however wide the rows' numbers are, and are as heavy.
  side.inbox.lately = [{ row: "#947", id: "947", at: Date.now() }];
  goes();
  const wordsAt = (el) => {
      const mark = kids(el).find((kid) => style(kid, "w") || style(kid, "size"));
      return (style(mark, "w") ?? style(mark, "size")) + (style(mark, "mr") ?? 0) + style(el, "gap");
    },
    HEADS = ["section-answer", "picks-on", "set-aside", "section-decided"];
  const pick = { title: "Which color?", words: "Red", state: "working", turns: true, says: "" };
  side.inbox.picks.shown = ["#41", "#42"].map((row) => ({ ...pick, row }));
  for (const id of HEADS) {
    assert.equal(wordsAt(row(id)), wordsAt(row("section-decided")), `${id} starts where Decided does`);
    const labels = findAll(row(id), (el) => style(el, "font_semibold")).map(drawn);
    assert.equal(labels.length, 1, `${id} has one semibold heading`);
    assert.doesNotMatch(labels[0], /\d/, `${id} leaves the count out of the heading weight`);
    assert.equal(style(row(id), "font_normal"), true, `${id} leaves counts regular`);
  }
  side.inbox.picks.shown = [];
  side.inbox.lately = [];
  for (const [line, opened] of [
    ["section-decided", "start-938"],
    ["set-aside", "start-1042"],
  ]) {
    assert.ok(holds(`${line} opens`, () => press(line)).has(opened));
    holds(`${line} closes`, () => {
      press(line);
      goes();
    });
  }
  // One answered is among what you decided next, where its number still counts.
  await write(NINE);
  side.inbox.lately = [{ row: "#947", id: "947", at: Date.now() }];
  goes();
  const wide = starts().get("start-9");
  await write(NINE, "- 947. nav: menu look (a, pick: three / b: one).");
  goes();
  assert.equal(starts().get("start-947"), wide, "a question that comes finds its room there");
  side.inbox.lately = [];
  over(true);
  row("inbox-list");
  await write(NINE);
  row("inbox-list");
  assert.equal(
    side.inbox.widest(side.inbox.answers()),
    wide,
    "one taken back under the pointer keeps its room, also over the list",
  );
  over(false);
  goes();
  assert.ok(starts().get("start-9") < wide, "with no such number anywhere, no room is kept for one");
});
test("Decided comes and goes with what was decided for you only while the pointer is off the list", async (t) => {
  localStorage.removeItem("inbox.decided");
  const { row, press, write, over, later, cx } = await pointed(t),
    draws = () => {
      for (let i = 0; i < 4; i++) {
        later(1000);
        row("inbox-list");
        cx.frames?.();
      }
    };
  row("inbox-list");
  await write(NINE, TEN, LIVE[0]);
  row("inbox-list");
  assert.equal(row("section-decided"), null, "one that comes under it waits");
  over(false);
  draws();
  assert.equal(text(row("section-decided")), "Decided1for you");
  over(true);
  row("inbox-list");
  press("section-decided");
  assert.ok(row("question-row-14"), "your own press opens them at once");
  await write(NINE, TEN, ...LIVE);
  assert.equal(text(row("section-decided")), "Decided2See all");
  assert.equal(row("question-row-15"), null, "and a second one is only counted till then");
  press("section-decided");
  await write(NINE, TEN);
  assert.ok(row("section-decided"), "the last one that goes leaves its line under it");
  over(false);
  draws();
  assert.equal(row("section-decided"), null);
});
test("a link to one that was decided for you opens them first, and the folded sidebar's card opens none of them by itself", async (t) => {
  localStorage.removeItem("inbox.decided");
  const { row, write, over, side, cx } = await pointed(t);
  over(false);
  await write(LIVE[0], LIVE[1]);
  row("inbox-list");
  const { inbox } = side;
  inbox.narrow = true;
  inbox.showCard(true, cx);
  assert.equal(inbox.answering.opened, null);
  inbox.showCard(false, cx);
  inbox.narrow = false;
  const [found] = inbox
    .answers()
    .groups.flatMap((group) => group.asks.map((ask) => ({ group, ask })))
    .filter(({ ask }) => ask.id === "15");
  inbox.openAsk(found, cx);
  assert.match(text(row("decided-part")), /Decided2See all.*15.*14/);
  assert.ok(row("choice-15-b"));
});
test("one you answered is yours for Today also where its doc words it another way, and yours no more once it's sent back", async (t) => {
  const { write, side } = await pointed(t),
    { inbox } = side,
    { madeOn } = await loadMod("../shared/made-for-you.js"),
    ids = () => madeOn()?.made.map(({ id }) => id);
  inbox.knows = true;
  host.state.shared["tc.side.made"] = { all: {}, yours: 0, day: 0 };
  await write(LIVE[0], LIVE[1]);
  inbox.sayRests();
  assert.deepEqual(ids(), ["15", "14"]);
  const kept = host.state.shared["tc.side.made"].all,
    one = Object.values(kept).find(({ id }) => id === "14");
  one.inDoc = "What its doc asks?";
  const answer = { id: "14", key: "14", title: "What its doc asks?", pick: "b", row: "d1", at: Date.now() };
  await write(LIVE[1]);
  inbox.allDecided = [answer];
  inbox.sayRests();
  assert.deepEqual(ids(), ["15"]);
  inbox.allDecided = [{ ...answer, back: true }];
  inbox.sayRests();
  assert.deepEqual(ids(), ["15", "14"]);
});
// One of those on the board, by its number.
const askedOn = (inbox, id) =>
  inbox
    .answers()
    .groups.flatMap((group) => group.asks.map((ask) => ({ group, ask })))
    .find(({ ask }) => ask.id === id);
for (const waits of [[NINE], []])
  test(`a link to one that was decided for you opens it in the folded sidebar's card too, with ${waits.length} that wait`, async (t) => {
    localStorage.removeItem("inbox.decided");
    const { row, write, over, side, cx } = await pointed(t),
      { inbox } = side;
    over(false);
    await write(...waits, ...LIVE);
    row("inbox-list");
    inbox.narrow = true;
    const found = askedOn(inbox, "15");
    inbox.openAsk(found, cx);
    inbox.showCard(true, cx);
    assert.equal(inbox.card.look, true);
    assert.match(inbox.answering.opened, /15/);
    const rows = { children: inbox.rows(theme(), 362, true, cx) };
    assert.ok(find(rows, "choice-15-b"));
    inbox.showCard(false, cx);
    inbox.narrow = false;
  });
test("a pick that hasn't gone on what was decided for you can be reached in the folded sidebar with nothing else there", async (t) => {
  localStorage.removeItem("inbox.decided");
  const { row, press, write, over, later, side, cx } = await pointed(t, 362, { shared: { "tc.docs.needs": [] } }),
    { inbox } = side;
  over(false);
  await write(LIVE[0]);
  for (let i = 0; i < 4; i++) {
    later(1000);
    row("inbox-list");
  }
  for (const id of ["section-decided", "question-row-14", "choice-14-b"]) press(id);
  inbox.lately = [];
  inbox.narrow = true;
  inbox.rail(theme(), cx);
  inbox.showCard(true, cx);
  inbox.rail(theme(), cx);
  assert.equal(inbox.card.open, true, "it stays open");
  assert.ok(find({ children: inbox.rows(theme(), 362, true, cx) }, "send-14"));
  inbox.showCard(false, cx);
  inbox.narrow = false;
});
test("with the Inbox folded, one that's decided for you meanwhile waits until the pointer is off Decided", async (t) => {
  localStorage.removeItem("inbox.decided");
  const { row, press, write, over, later, cx } = await pointed(t),
    goes = () => {
      for (let i = 0; i < 4; i++) {
        later(1000);
        row("section-decided");
        cx.frames?.();
      }
    },
    are = () =>
      findAll(row("decided-part"), ({ elementId = "" }) => /^question-row-\d+$/.test(elementId)).map(
        ({ elementId }) => elementId,
      );
  over(false);
  await write(NINE, ...LIVE);
  goes();
  press("section-decided");
  press("section-answer");
  goes();
  assert.deepEqual(are(), ["question-row-15", "question-row-14"]);
  over(true);
  row("section-decided");
  await write(NINE, ...LIVE, LIVE[1].replaceAll("15", "16"));
  assert.deepEqual(are(), ["question-row-15", "question-row-14"], "or a click on the first lands on another");
  over(false);
  goes();
  assert.deepEqual(are(), ["question-row-16", "question-row-15", "question-row-14"]);
  press("section-answer");
  goes();
});
test("one you change among those decided for you is counted once while it shows its check", async (t) => {
  localStorage.removeItem("inbox.decided");
  const { row, press, write, over, later, side } = await pointed(t),
    { inbox } = side;
  over(false);
  await write(NINE, ...LIVE);
  for (let i = 0; i < 4; i++) {
    later(1000);
    row("inbox-list");
  }
  for (const id of ["section-decided", "question-row-14", "choice-14-b", "send-14"]) press(id);
  await settle();
  row("inbox-list");
  const { ask } = askedOn(inbox, "14") ?? {};
  await write(NINE, LIVE[1]);
  row("inbox-list");
  inbox.allDecided = [{ id: "14", key: "board-14", title: ask?.title, at: Date.now(), by: "fonts" }];
  row("inbox-list");
  assert.match(text(row("section-decided")), /^Decided2/);
});
test("unfolding the Inbox with the pointer on it shows what's in it at the press", async (t) => {
  localStorage.removeItem("inbox.decided");
  const { row, press, write, over, later, side, cx } = await pointed(t),
    goes = () => {
      for (let i = 0; i < 4; i++) {
        later(1000);
        row("section-answer");
        cx.frames?.();
      }
    };
  over(false);
  await write(NINE, ...LIVE);
  goes();
  press("section-answer");
  goes();
  assert.equal(row("question-row-9"), null);
  over(true);
  row("sheet-inbox-part").handlers.on_mouse_move({}, cx);
  goes();
  press("section-answer");
  assert.ok(row("question-row-9"), "at once");
  goes();
  assert.ok(row("question-row-9"), "and it stays");
  assert.equal(side.inbox.folded(), false);
});
test("the folded sidebar's card opens on what waits, whatever was left open in Decided", async (t) => {
  localStorage.removeItem("inbox.decided");
  const { row, press, write, over, later, side, cx } = await pointed(t),
    { inbox } = side;
  over(false);
  await write(NINE, ...LIVE);
  for (let i = 0; i < 4; i++) {
    later(1000);
    row("inbox-list");
  }
  for (const id of ["section-decided", "question-row-14"]) press(id);
  row("inbox-list");
  inbox.reveal = null; // It has been scrolled to.
  inbox.narrow = true;
  inbox.showCard(true, cx);
  assert.match(inbox.answering.opened, /9/);
  inbox.showCard(false, cx);
  inbox.narrow = false;
});
test("the line you type in one that was decided for you stays in sight as its box grows", async (t) => {
  localStorage.removeItem("inbox.decided");
  const { row, press, write, over, later, side } = await pointed(t),
    { inbox } = side;
  over(false);
  await write(NINE, ...LIVE);
  for (let i = 0; i < 4; i++) {
    later(1000);
    row("inbox-list");
  }
  for (const id of ["section-decided", "question-row-14"]) press(id);
  row("own-14");
  const went = [],
    { group, ask } = askedOn(inbox, "14");
  inbox.past.scroll = { scroll_to_item: (at) => went.push(at) };
  Object.defineProperties(inbox.own, {
    focused: { value: true, configurable: true },
    at: { value: { group, ask }, configurable: true, writable: true },
  });
  const at = inbox.past.laid.findIndex(({ id }) => id.includes("14") && id.startsWith("question"));
  inbox.keepUp(inbox.past.laid[at]?.id);
  assert.deepEqual(went, [at]);
});
test("one you answer among those set aside is still counted while its check shows, with no Bring back", async (t) => {
  const { setAside } = await loadMod("../shared/at-rest.js"),
    { row, press, side, over, later, cx } = await pointed(t);
  const ten = () =>
    side.inbox
      .answers()
      .groups.flatMap((group) => group.asks.map((ask) => ({ group, ask })))
      .find(({ ask }) => ask.id === "10");
  over(false);
  setAside(`question ${ten().ask.boardKey}`, "nav-menu");
  for (let i = 0; i < 4; i++) {
    later(1000);
    row("inbox-list");
    cx.frames?.();
  }
  over(true);
  press("set-aside");
  const { group, ask } = ten();
  side.inbox.answering.pick(group, ask, "a");
  assert.match(text(row("inbox-list")), /Set aside110.*Bring back|Set aside110.*Send/);
  side.inbox.letGo([[group, [ask]]], cx);
  later(300);
  const says = text(row("inbox-list"));
  assert.match(says, /Set aside110.*Sent 10A/);
  assert.doesNotMatch(says, /Bring back/);
});
test("HQ's own question still has its dragon once HQ has closed, and another's has nothing on", async () => {
  await open({ terminals: [] });
  const { inbox } = latest;
  inbox.sessions = [];
  inbox.apps = {
    names: new Map([
      ["hq", claude],
      ["nav", claude],
    ]),
  };
  const app = (who) => inbox.ownerNow(PICKS, who, null).app;
  assert.deepEqual(app("hq"), { ...claude, animal: "dragon" });
  assert.deepEqual(app("nav"), claude);
});
// Which doc is up is told and not written, since a write draws every panel as the page turns.
test("a comment you're still writing has its row once its doc isn't up, and a turn to another doc draws the Inbox no more", async (t) => {
  const { sayDoc } = await loadMod("../shared/doc-tab.js"),
    page = await commented(t, { picks: { drafts: [commentOn("c1", "More ro")] } }),
    { side, cx, row } = page,
    up = async (path) => {
      let asked = 0;
      const { notify } = cx;
      cx.notify = (one) => (asked++, notify(one));
      sayDoc("p1", { path, title: "One" });
      await settle();
      cx.notify = notify;
      return asked;
    };
  Object.assign(host.state, {
    panes: [{ pane: "p1", tab: "t1", mod: "tc-docs" }],
    spaces: [{ id: "s1", active: true, tabs: [{ id: "t1", active: true }] }],
    focused: { tab: "t1", pane: "p1" },
  });
  for (let i = 0; i < 5; i++) await settle(); // What it reads as it starts asks for a draw of its own.
  text(row("inbox-list"));
  const shown = () => side.inbox.answers().comments.length;
  assert.equal(shown(), 1);
  assert.equal(await up(PICKS), 1);
  assert.equal(shown(), 0);
  text(row("inbox-list"));
  assert.equal(await up(REPORT), 1);
  text(row("inbox-list"));
  assert.equal(shown(), 1);
  assert.equal(await up(`${HOME}/docs/another/plan.md`), 0);
});
for (const how of ["Enter", "Send"])
  test(`a correction typed on an answer that went goes at the first ${how}, however soon after the last key`, async () => {
    const { row, cx, sent } = await answerHQ();
    for (const id of ["question-row-10", "choice-10-b", "send-10"]) click(row(id), cx);
    cx.frames();
    for (let i = 0; i < 3; i++) await settle();
    assert.equal(sent.length, 1);
    reopen("10", cx);
    latest.inbox.write(cx);
    row("own-10");
    type("not on phones", cx);
    if (how === "Enter") enter(cx);
    else click(row("send-10"), cx);
    cx.frames();
    for (let i = 0; i < 3; i++) await settle();
    assert.equal(sent.length, 2);
    assert.match(sent[1][2], /not on phones/);
  });
// A question of a doc's, k1, open in the Inbox, with what Docs keeps of its answers: `set` has Docs change that.
const withDocs = async () => {
  const [one] = asking().questions,
    doc = asking({
      questions: [
        { ...one, options: [...one.options, { letter: "z", label: "Neither" }] },
        { ...one, key: "k2", id: "2", title: "And out?" },
      ],
    }),
    page = await answerHQ({ terminals: [], shared: { "tc.docs.needs": [], "tc.docs.questions": [doc] } }),
    KEPT = "tc.docs.answers",
    all = () => host.state.shared[KEPT]?.[doc.key] ?? {},
    set = (more) =>
      (host.state.shared[KEPT] = { ...host.state.shared[KEPT], [doc.key]: { said: {}, ...all(), ...more } });
  click(page.row(`question-row-${PICKS}-k1`), page.cx);
  page.sections.inbox.write(page.cx);
  return {
    ...page,
    inbox: page.sections.inbox,
    all,
    set,
    letters: doc.questions[0].options.map((o) => o.letter),
    holds: (on) =>
      set(
        on
          ? { sending: Date.now(), sendId: "page-1", goes: { k2: Date.now() } }
          : { sending: null, sendId: null, goes: null },
      ),
  };
};
test("while a pick waits for another answer to its doc to go, what you type with it stays, and a newer pick in Docs stands", async () => {
  const { row, cx, inbox, all, set, holds } = await withDocs();
  row(`choice-${PICKS}-k1-a`).handlers.on_click({ click_count: 1 }, cx);
  holds(true);
  cx.frames();
  type("not on phones", cx);
  ownBox(inbox).listeners.blur({}, cx);
  inbox.write(cx);
  assert.equal(ownBox(inbox).value(), "not on phones");
  type("not on phones, please", cx);
  inbox.own.keep();
  holds(false);
  inbox.answering.catchUp();
  inbox.write(cx);
  assert.deepEqual([all().said.k1.pick, all().said.k1.note], ["a", "not on phones, please"]);
  row(`choice-${PICKS}-k1-z`).handlers.on_click({ click_count: 1 }, cx);
  holds(true);
  cx.frames();
  set({ said: { ...all().said, k1: { ...all().said.k1, pick: "b" } } });
  holds(false);
  inbox.answering.catchUp();
  assert.deepEqual([all().said.k1.pick, all().said.k1.note], ["b", "not on phones, please"]);
});
test("two quick picks that wait for another answer to go still give way to a newer one in Docs", async () => {
  const { row, cx, inbox, all, set, holds } = await withDocs(),
    press = (letter) => row(`choice-${PICKS}-k1-${letter}`).handlers.on_click({ click_count: 1 }, cx);
  press("b");
  cx.frames();
  assert.equal(all().said.k1.pick, "b");
  press("a");
  press("z");
  holds(true);
  cx.frames();
  set({ said: { ...all().said, k1: { ...all().said.k1, pick: "a" } } });
  holds(false);
  inbox.answering.catchUp();
  assert.equal(all().said.k1.pick, "a");
});
test("a pick whose save is cut off every time still shows, and goes with Send", async () => {
  const { row, cx, sent, sections } = await answerHQ(),
    { answering } = sections.inbox,
    keep = answering.keep.bind(answering);
  click(row("question-row-10"), cx);
  row("choice-10-b").handlers.on_click({ click_count: 1 }, cx);
  answering.keep = () => {
    throw new Error("cut off");
  };
  for (let i = 0; i < 25; i++)
    try {
      answering.catchUp();
    } catch {}
  answering.keep = keep;
  assert.equal(asked("10").answer.pick, "b");
  click(row("send-10"), cx);
  for (let i = 0; i < 3; i++) await settle();
  assert.deepEqual([sent.length, sent[0]?.[2].slice(0, 3)], [1, "10b"]);
  assert.equal(asked("10")?.answer.sent > 0, true);
});
test("a pick whose save failed for long is changed, taken back and dropped as any other", async () => {
  const page = await answerHQ(),
    { row, cx, sent, sections } = page,
    { answering } = sections.inbox,
    keep = answering.keep.bind(answering),
    its = () => asked("10"),
    shown = () => answering.answer(its().ask).pick ?? null,
    press = (letter) => {
      const { inbox, group, ask } = its();
      find(inbox.question(theme(), group, ask, 308), `choice-10-${letter}`).handlers.on_click({ click_count: 1 }, cx);
      cx.frames();
    },
    fails = () => {
      answering.keep = () => {
        throw new Error("a bug");
      };
    },
    later = () => {
      for (let i = 0; i < 25; i++) answering.catchUp();
      answering.keep = keep;
      answering.catchUp();
    };
  click(row("question-row-10"), cx);
  fails();
  press("b");
  press("b");
  assert.equal(shown(), null);
  later();
  assert.equal(shown(), null, "taken back stays taken back");
  fails();
  press("b");
  press("a");
  later();
  assert.equal(shown(), "a", "the last one stands");
  press("b");
  assert.equal(shown(), "b");
  click(row("send-10"), cx);
  cx.frames();
  for (let i = 0; i < 3; i++) await settle();
  assert.deepEqual([sent.length, sent[0]?.[2].slice(0, 3)], [1, "10b"]);
  reopen("10", cx);
  fails();
  press("a");
  for (let i = 0; i < 25; i++) answering.catchUp();
  answering.keep = keep;
  const { inbox, group, ask } = its();
  inbox.keepAsItIs(group, ask, cx);
  answering.catchUp();
  assert.deepEqual([shown(), answering.waiting(group).length], ["b", 0], "and keeping it as it is drops the change");
});
test("Keep it as it is drops a change that waits for another answer to its doc", async () => {
  const { row, cx, inbox, all, set, holds } = await withDocs(),
    { answering } = inbox,
    its = () => {
      const group = inbox.answers().groups.find((one) => one.asks.some((ask) => ask.key === "k1"));
      return { group, ask: group.asks.find((ask) => ask.key === "k1") };
    };
  row(`choice-${PICKS}-k1-a`).handlers.on_click({ click_count: 1 }, cx);
  cx.frames();
  set({ said: { k1: { ...all().said.k1, pick: "a", sent: Date.now() - 5000 } } });
  const { group, ask } = its();
  answering.opened = null;
  inbox.openAsk({ group, ask }, cx);
  row(`choice-${PICKS}-k1-z`).handlers.on_click({ click_count: 1 }, cx);
  holds(true);
  cx.frames();
  assert.equal(answering.answer(its().ask).pick, "z");
  inbox.keepAsItIs(group, ask, cx);
  holds(false);
  answering.catchUp();
  assert.deepEqual([answering.answer(its().ask).pick, answering.waiting(its().group).length], ["a", 0]);
});
for (const where of ["here", "on Home"])
  test(`Keep it as it is drops words typed ${where} while another answer to its doc is on its way`, async () => {
    const { row, cx, inbox, all, set, holds } = await withDocs(),
      { answering } = inbox,
      its = () => {
        const group = inbox.answers().groups.find((one) => one.asks.some((ask) => ask.key === "k1"));
        return { group, ask: group.asks.find((ask) => ask.key === "k1") };
      };
    row(`choice-${PICKS}-k1-a`).handlers.on_click({ click_count: 1 }, cx);
    cx.frames();
    set({ said: { k1: { ...all().said.k1, pick: "a", sent: Date.now() - 5000 } } });
    const { group, ask } = its();
    answering.opened = null;
    inbox.openAsk({ group, ask }, cx);
    inbox.write(cx);
    holds(true);
    if (where === "here") type("no, wait", cx);
    else writeDown({ box: "home k1", id: nameOfAsked(ask), words: "no, wait", had: "", read: null, ask, at: nextAt() });
    inbox.fromHome(cx);
    inbox.keepAsItIs(its().group, its().ask, cx);
    holds(false);
    answering.catchUp();
    inbox.fromHome(cx);
    inbox.write(cx);
    const now = answering.answer(its().ask);
    assert.deepEqual([now.pick, now.note ?? "", answering.waiting(its().group).length], ["a", "", 0]);
    assert.equal(answering.shelvedOf(its().ask), "no, wait", "and they're there to put back");
  });
test("a note its doc gets as you write yours is shown first, and a quick second press doesn't send it unseen", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const { row, cx, inbox, all, set, sent } = await withDocs(),
    press = (n) => row(DOC_ID).handlers.on_click({ click_count: n }, cx);
  row(`choice-${PICKS}-k1-a`).handlers.on_click({ click_count: 1 }, cx);
  cx.frames();
  type("not on phones", cx);
  row(DOC_ID);
  t.mock.timers.tick(100);
  set({ said: { ...all().said, k1: { ...all().said.k1, note: "ask Ann" } } });
  row(DOC_ID);
  t.mock.timers.tick(300);
  press(1);
  assert.match(inbox.unheeded?.says ?? "", /^This changed just now/);
  inbox.write(cx);
  row(DOC_ID);
  t.mock.timers.tick(120);
  press(2);
  cx.frames();
  for (let i = 0; i < 5; i++) await settle();
  assert.equal(sent.length, 0);
  t.mock.timers.tick(900);
  press(1);
  cx.frames();
  for (let i = 0; i < 5; i++) await settle();
  assert.equal(sent.length, 1);
  assert.match(sent[0][2], /ask Ann[\s\S]*not on phones/);
});
test("Use recommended leaves a pick made since its button was drawn", async () => {
  const { row, cx, sections } = await answerHQ(),
    { answering } = sections.inbox;
  click(row("question-row-10"), cx);
  const all = row("recommend-all");
  row("choice-10-a").handlers.on_click({ click_count: 1 }, cx);
  all.handlers.on_click({ click_count: 1 }, cx);
  cx.frames();
  assert.deepEqual([answering.answer(asked("10").ask).pick, answering.answer(asked("9").ask).pick], ["a", "a"]);
});
test("whatever comes between a pick and its save, the last pick and the last words are what shows and what's kept", async (t) => {
  oneCopy(t);
  for (let run = 0; run < 60; run++) {
    let seed = run * 7919 + 1;
    const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n,
      { row, cx, inbox, all, set, letters, holds } = await withDocs(),
      { answering } = inbox,
      did = [],
      real = answering.keep.bind(answering),
      track = answering.track.bind(answering);
    let pick = null,
      words = "",
      cut = 0,
      held = false;
    // Herdr stops what it does in the middle, before a save or after it.
    answering.keep = (...of) => {
      if (cut === 1) throw ((cut = 0), new Error("cut off"));
      return real(...of);
    };
    answering.track = (...of) => {
      if (cut === 2) throw ((cut = 0), new Error("cut off"));
      return track(...of);
    };
    const tries = (work) => {
      try {
        work();
      } catch (e) {
        if (e.message !== "cut off") throw e;
      }
    };
    const steps = {
      pick() {
        if (held) return;
        const letter = letters[rnd(letters.length)];
        did.push(letter);
        pick = pick === letter ? null : letter;
        row(`choice-${PICKS}-k1-${letter}`).handlers.on_click({ click_count: 1 }, cx);
      },
      type() {
        words = `${words} w${rnd(90)}`.trim();
        did.push(words);
        type(words, cx);
      },
      fix() {
        words = words.split(" ").slice(1).join(" ");
        did.push(`fix ${words}`);
        type(words, cx);
      },
      rests: () => tries(() => inbox.own.keep()),
      frames: () => tries(() => cx.frames()),
      write: () => tries(() => inbox.write(cx)),
      saves: () => tries(() => answering.catchUp()),
      cut: () => void (cut = 1 + rnd(2)),
      hold: () => holds((held = !held)),
      docs() {
        // Read by the Inbox before anything else, as a change there is.
        tries(() => answering.catchUp());
        const now = all().said?.k1,
          other = letters.find((letter) => letter !== pick && letter !== (now?.pick ?? null));
        if (!now?.asked) return;
        set({ said: { ...all().said, k1: { ...now, pick: other } } });
        pick = other;
      },
    };
    for (let i = 0; i < 14; i++) {
      const name = Object.keys(steps)[rnd(10)];
      did.push(name);
      steps[name]();
      const now = answering.answer(asked(`${PICKS}-k1`).ask),
        at = `run ${run}: ${did.join(", ")}`;
      assert.equal(now.pick ?? null, pick, `the pick shown, ${at}`);
      assert.equal((now.note ?? "").trim(), words, `the words that would go, ${at}`);
      assert.equal(ownBox(inbox).value().trim(), words, `the words in the box, ${at}`);
    }
    cut = 0;
    holds(false);
    inbox.own.keep();
    answering.catchUp();
    const { said } = all(),
      at = `run ${run}: ${did.join(", ")}`;
    assert.deepEqual([said?.k1?.pick ?? null, (said?.k1?.note ?? "").trim()], [pick, words], `kept, ${at}`);
  }
});
// Says that comment `c1` on `path`, or the answer or comment with the key `way`, may have arrived already, as Docs does.
const mayHave = (path, more = {}, way = "c1 More room.", to = "HQ") => {
  const key = path.replace(HOME, "~"),
    all = host.state.shared["tc.docs.answers"] ?? {};
  host.state.shared["tc.docs.answers"] = {
    ...all,
    [key]: { said: {}, ...all[key], lost: { [way]: { to, maybe: true, at: Date.now() } }, ...more },
  };
};
// What HQ gets, with the first message on its way until `lands`.
const firstWaits = () => {
  const got = [],
    { promise, resolve } = Promise.withResolvers(),
    done = { code: 0, stdout: "", stderr: "" };
  return {
    got,
    lands: () => resolve(done),
    hc: (args) => {
      if (args[0] !== "send") return Promise.resolve(done);
      return got.push(args[2]) === 1 ? promise : Promise.resolve(done);
    },
  };
};
test("a comment you send again after you were told it may have arrived goes, also in one message with an older answer", async (t) => {
  const { got, lands, hc } = firstWaits(),
    { press, go, later, kept } = await commented(t, {
      picks: { list: [commentOn("c1", "More room.")] },
      readTextFile: async (path) =>
        ({ [BOARD]: `${THREE.trimEnd()} In ~/.claude/plans/picks.md.\n`, [PICKS]: "# Picks" })[path] ?? null,
      hc,
    });
  const sends = async (id) => {
    press(`question-row-${id}`, `choice-${id}-a`, `question-row-${id}`);
    await go(`send-${id}`);
    later(1000);
  };
  await sends("9");
  await sends("8");
  mayHave(PICKS);
  later(1000);
  await sends("10");
  lands();
  for (let i = 0; i < 20; i++) {
    later(100);
    await settle();
  }
  assert.equal(got.filter((words) => words.includes("More room.")).length, 1);
  assert.ok(kept(PICKS).list[0].sent);
});
test("a send the sidebar finishes after a reload leaves out a comment that may have arrived since", async (t) => {
  const { got, hc } = firstWaits(),
    { side, cx, press, go, later } = await commented(t, { picks: { list: [commentOn("c1", "More room.")] }, hc });
  press("question-row-10", "choice-10-a", "question-row-10");
  await go("send-10");
  const { answering } = side.inbox;
  answering.outgoing.clear();
  host.state.arrived = () => "no";
  later(300_000);
  mayHave(PICKS, { sending: null, sendId: null, goes: null }); // Docs sent it meanwhile, and that took too long.
  later(300_000);
  answering.resume(cx);
  answering.resume(cx);
  await spin();
  await spin();
  assert.deepEqual(
    got.map((words) => words.includes("More room.")),
    [true, false],
  );
});
test("a send the sidebar finishes after a reload leaves out an answer that may have arrived since", async (t) => {
  const page = await slowly("## Needs you\n", [asking()]),
    { answering } = page.sections,
    [group] = answering.now();
  answering.pick(group, group.asks[0], "a", page.cx);
  void answering.send(answering.now()[0], page.cx);
  await spin();
  assert.equal(page.went.length, 1);
  const { BOARD_ANSWERS } = await import("../../shared/doc-answers.js"),
    kept = structuredClone(host.state.shared[BOARD_ANSWERS]);
  quietFor(kept, 300_000);
  host.state.shared[BOARD_ANSWERS] = kept;
  answering.outgoing.clear();
  await new Promise((r) => setTimeout(r, 5));
  mayHave(PICKS, { sending: null, sendId: null, goes: null }, "k1");
  host.state.arrived = () => "no";
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 900_000 });
  answering.resume(page.cx);
  answering.resume(page.cx);
  await spin();
  await spin();
  assert.equal(page.went.length, 1);
  void answering.send(answering.now()[0], page.cx);
  await spin();
  assert.equal(page.went.length, 2, "and it goes with your next press");
});
for (const [what, goes] of [
  ["the same answer", "k1"],
  ["a comment", "c1 More room."],
])
  test(`an answer the sidebar can't finish, since Docs is sending ${what}, goes with your next press`, async (t) => {
    const page = await slowly("## Needs you\n", [asking()]),
      { answering } = page.sections,
      now = () => answering.now()[0];
    answering.pick(now(), now().asks[0], "a", page.cx);
    void answering.send(now(), page.cx);
    await spin();
    const { BOARD_ANSWERS } = await import("../../shared/doc-answers.js"),
      kept = structuredClone(host.state.shared[BOARD_ANSWERS]);
    quietFor(kept, 300_000);
    host.state.shared[BOARD_ANSWERS] = kept;
    answering.outgoing.clear();
    host.state.arrived = () => "no";
    t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 900_000 });
    const at = Date.now();
    mayHave(PICKS, { sending: at, sendId: `page-${at}-0@p1`, goes: { [goes]: at }, lost: null });
    answering.resume(page.cx);
    answering.resume(page.cx);
    await spin();
    await spin();
    assert.equal(page.went.length, 1);
    const isSame = goes === "k1";
    t.mock.timers.tick(1000);
    if (isSame) mayHave(PICKS, { sending: null, sendId: null, goes: null }, "k1");
    else mayHave(PICKS, { sending: null, sendId: null, goes: null, lost: null });
    assert.match(
      answering.failure(now(), now().asks[0]),
      isSame
        ? /^HQ may have this already: [^.]+\. Look there before you send again\.$/
        : /another answer was on its way/,
    );
    t.mock.timers.tick(1000);
    const held = answering.hold([[now(), now().asks]]);
    answering.release(held, page.cx);
    await spin();
    assert.equal(page.went.length, 2);
  });
test("the Inbox says which comments may have arrived before anything else that went wrong", async (t) => {
  const { row, go } = await commented(t, {
    report: { list: [commentOn("c1", "More room."), commentOn("c2", "Say when.")] },
    hc: async () => ({ code: 1, stdout: "", stderr: "it is busy" }),
  });
  const says = () => text(row(`comments-${REPORT}`)),
    maybe = "Report may have this already: Docs closed while it was sending. Look there before you send again.";
  const lost = {
    "c1 More room.": { to: "Report", maybe: false, at: 1 },
    "c2 Say when.": { to: "Report", maybe: true, at: 1 },
  };
  mayHave(REPORT, { lost });
  assert.ok(says().includes(maybe), says());
  await go(`send-comments-${REPORT}`);
  await settle();
  assert.ok(says().includes(`${maybe} Couldn't send to Report: it is busy.`), says());
});
// ---- where Herdr stops a save, or an entry is still written down (shared/written-down.js)

const notesUp = (inbox) => inbox.answers().left.map(({ note }) => note);
test("words you dismiss before the sidebar has taken them off the list don't come back with the next look", async () => {
  const files = { [BOARD]: plain },
    { row, cx, sections } = await answerHQ({ files }),
    { inbox } = sections,
    { id, answer } = inbox.forHome().items.find(({ number }) => number === "10");
  files[BOARD] = GONE;
  await sections.load(cx);
  const at = nextAt() + 60_000;
  writeDown({ box: "home 10", id, words: "Two lists", had: "", read: null, ask: answer.ask, at });
  host.refuseShared = (key) => {
    if (key !== "tc.words.typed") return;
    delete host.refuseShared;
    throw new Error("stopped");
  };
  assert.throws(() => inbox.fromHome(cx), /stopped/);
  assert.match(text(row("left-over-0")), /Two lists/);
  click(row("put-away-0"), cx);
  inbox.fromHome(cx);
  redraw(inbox, cx);
  assert.deepEqual([notesUp(inbox), stillDown()], [[], []]);
  assert.ok(inbox.keptUpTo >= at, "Home hears that they went");
});
test("a Dismiss leaves words on the list that say more than its row did", async () => {
  const files = { [BOARD]: plain },
    { row, cx, sections } = await answerHQ({ files }),
    { inbox } = sections,
    { id, answer } = inbox.forHome().items.find(({ number }) => number === "10");
  unfold(row, "10", cx);
  type("Two", cx);
  inbox.own.keep();
  files[BOARD] = GONE;
  await sections.load(cx);
  redraw(inbox, cx);
  writeDown({ box: "home 10", id, words: "Two lists", had: "Two", read: null, ask: answer.ask, at: nextAt() });
  click(row("put-away-0"), cx);
  inbox.fromHome(cx);
  redraw(inbox, cx);
  assert.deepEqual(notesUp(inbox), ["Two lists"]);
});
test("words you dismiss don't come back with HQ's line, where their question got its doc while an answer was on its way", async () => {
  const files = { [BOARD]: board, [PICKS]: "# Picks" },
    { row, cx, sections } = await answerHQ({
      files,
      hc: () => new Promise(() => {}),
      shared: { "tc.docs.needs": [], "tc.docs.questions": [] },
    }),
    { inbox } = sections,
    { answering } = inbox;
  unfold(row, "10", cx);
  type("Two lists", cx);
  inbox.own.keep();
  unfold(row, "10", cx);
  unfold(row, "9", cx);
  click(row("choice-9-a"), cx);
  click(row("send-9"), cx);
  await settle();
  host.state.shared["tc.docs.questions"] = docWith([LOOK]);
  inbox.asOf = null;
  redraw(inbox, cx);
  answering.bringBack(inbox.answers().groups);
  const { terminals } = host.state;
  host.state.terminals = terminals.filter(({ address }) => address === "t9");
  host.state.shared["tc.docs.questions"] = [];
  redraw(inbox, cx);
  answering.putAway(inbox.answers().left.find(({ note }) => note === "Two lists"));
  host.state.terminals = terminals;
  redraw(inbox, cx);
  const { groups } = inbox.answers();
  assert.deepEqual(
    groups.flatMap(({ asks }) => asks.map((ask) => answering.answer(ask).note ?? "")).filter(Boolean),
    [],
  );
});
test("Home hears of words that Keep it as it is dropped while they waited", async () => {
  const { row, cx, inbox, all, set, holds } = await withDocs(),
    its = () => {
      const group = inbox.answers().groups.find((one) => one.asks.some((ask) => ask.key === "k1"));
      return { group, ask: group.asks.find((ask) => ask.key === "k1") };
    };
  row(`choice-${PICKS}-k1-a`).handlers.on_click({ click_count: 1 }, cx);
  cx.frames();
  set({ said: { k1: { ...all().said.k1, pick: "a", sent: Date.now() - 5000 } } });
  inbox.answering.opened = null;
  inbox.openAsk(its(), cx);
  holds(true);
  const at = nextAt() + 60_000,
    id = nameOfAsked(its().ask);
  writeDown({ box: "home k1", id, words: "no, wait", had: "", read: null, ask: its().ask, at });
  inbox.fromHome(cx);
  assert.equal(heardOf(inbox.forHome(), id), at - 1, "they wait");
  inbox.keepAsItIs(its().group, its().ask, cx);
  assert.deepEqual([stillDown(), all().said.k1.note ?? null], [[], null]);
  assert.ok(heardOf(inbox.forHome(), id) >= at);
});
test("words you replaced aren't up as unsent, where Herdr stopped the save after their doc had the new ones", async (t) => {
  t.after(() => delete host.afterShared);
  const { cx, inbox, all } = await withDocs(),
    wrote = () => host.state.shared["tc.side.answers"].wrote.map(({ note }) => note);
  type("Ship", cx);
  inbox.own.keep();
  assert.deepEqual(wrote(), ["Ship"]);
  type("other", cx);
  host.afterShared = (key) => {
    if (key !== "tc.docs.answers") return;
    delete host.afterShared;
    throw new Error("stopped");
  };
  assert.throws(() => inbox.own.keep(), /stopped/);
  inbox.own.keep();
  assert.deepEqual([all().said.k1.note, wrote()], ["other", ["other"]]);
});
// Herdr stops the next `times` saves of that, right before each or right after.
const stopsNext = (key, when = "afterShared", times = 1) => {
  let left = times;
  host[when] = (its) => {
    if (its !== key) return;
    if (!--left) delete host[when];
    throw new Error("stopped");
  };
};
// As after a restart, when what this Inbox wrote down is another's.
const startsAnew = (inbox, cx) => {
  inbox.answering.box = "side after a restart";
  inbox.fromHome(cx);
};
test("words that waited for another answer aren't on the list for good, where Herdr stopped the save that wrote them down", async (t) => {
  t.after(() => delete host.afterShared);
  const { cx, inbox, all, holds } = await withDocs();
  holds(true);
  type("Ship", cx);
  stopsNext("tc.words.typed");
  assert.throws(() => inbox.own.keep(false), /stopped/);
  holds(false);
  inbox.own.keep(false);
  assert.deepEqual([all().said.k1.note, stillDown()], ["Ship", []]);
  type("other", cx);
  inbox.own.keep();
  startsAnew(inbox, cx);
  assert.equal(all().said.k1.note, "other");
});
test("words you replaced don't come back where Herdr stopped their save, and what replaced them had to wait", async (t) => {
  t.after(() => delete host.afterShared);
  const { cx, inbox, all, holds } = await withDocs();
  type("Ship", cx);
  inbox.own.keep();
  type("old words", cx);
  stopsNext("tc.docs.answers");
  assert.throws(() => inbox.own.keep(false), /stopped/);
  holds(true);
  type("other", cx);
  inbox.own.keep(false);
  holds(false);
  startsAnew(inbox, cx);
  assert.equal(all().said.k1.note, "other");
});
for (const [words, then, whatNow] of [
  ["Shi", "Ship to", "are there once"],
  ["Ship", "", "stay taken back"],
])
  test(`words gone on with on Home while the ones before are kept and still on the list ${whatNow}`, async (t) => {
    t.after(() => delete host.refuseShared);
    const { cx, sections } = await answerHQ({ files: { [BOARD]: plain } }),
      { inbox } = sections,
      { id, answer } = inbox.forHome().items.find(({ number }) => number === "10"),
      one = { box: "home 10", id, read: null, ask: answer.ask },
      at = writeDown({ ...one, words, had: "", at: nextAt() });
    stopsNext("tc.words.typed", "refuseShared", 2);
    for (const _ of [1, 2]) assert.throws(() => inbox.fromHome(cx), /stopped/);
    writeDown({ ...one, words: then, had: words, at: nextAt() }, at);
    inbox.fromHome(cx);
    const kept = inbox.answers().groups.flatMap(({ asks }) => asks.map((ask) => inbox.answering.answer(ask).note));
    assert.deepEqual(kept.filter(Boolean), then ? [then] : []);
  });
// What was typed while an answer was on its way is kept, and Herdr stops it before it's off the list. Then it's replaced, mostly as a next answer goes.
for (const [what, wants, does] of [
  [
    "in the Inbox, after they had been changed once more",
    "other",
    ({ inbox, cx }) => {
      type("old words", cx);
      stopsNext("tc.words.typed", "refuseShared");
      assert.throws(() => inbox.own.keep(false), /stopped/);
    },
  ],
  [
    "in the Inbox, with words from elsewhere",
    "K\nother",
    ({ inbox, all, set }) => {
      set({ said: { ...all().said, k1: { ...all().said.k1, note: "K" } } });
      stopsNext("tc.words.typed", "refuseShared", 2);
      for (const _ of [1, 2]) assert.throws(() => inbox.own.keep(false), /stopped/);
    },
  ],
  ["here, as the other window kept them", "other", ({ others }) => others()],
  ["here, as the other window kept them and nothing more goes", "other", ({ others }) => others(), false],
].map(([what, wants, does, goesOn = true]) => [what, wants, (page) => (does(page), goesOn)]))
  test(`words that waited don't come back once you replaced them ${what}`, async (t) => {
    t.after(() => delete host.refuseShared);
    const page = await withDocs(),
      { cx, inbox, all, holds } = page,
      { answering } = inbox;
    holds(true);
    type("Ship", cx);
    inbox.own.keep(false);
    holds(false);
    const others = () => {
        const { box } = answering;
        answering.box = "the other window's";
        stopsNext("tc.words.typed", "refuseShared");
        assert.throws(() => inbox.fromHome(cx), /stopped/);
        answering.box = box;
      },
      goesOn = does({ ...page, others });
    assert.equal(stillDown().length, 1);
    if (goesOn) holds(true);
    type("other", cx);
    inbox.own.keep(false);
    holds(false);
    startsAnew(inbox, cx);
    assert.deepEqual([all().said.k1.note, stillDown()], [wants, []]);
  });
// What went wrong, a late answer and what's set aside, in every mix of them.
test("Set aside stays where it's pressed, whatever stands over it", async (t) => {
  const { setStill, isStill } = await import("../../shared/motion.js"),
    { setAside } = await loadMod("../shared/at-rest.js"),
    was = isStill();
  t.after(() => setStill(was));
  setStill(true);
  const either = [false, true];
  for (const late of either)
    for (const missed of either)
      for (const picks of either)
        for (const asks of either) {
          const { row, press, side, later } = await moving(t, {
              shared: { "tc.docs.needs": [] },
              files: { [BOARD]: board.replace(/ In ~.*/, "").replace(asks ? /$^/ : /- 9.*\n/, "") },
            }),
            { inbox: own } = side;
          const ask = own
            .answers()
            .groups.flatMap(({ asks }) => asks)
            .find(({ id }) => id === "10");
          setAside(`question ${ask.boardKey}`, "nav-menu");
          if (picks)
            own.pickRows = () =>
              ["1", "2"].map((one) => ({
                row: one,
                title: `Q ${one}`,
                words: "Blue",
                path: null,
                at: Date.now(),
                turns: true,
              }));
          if (missed) own.missed = (t) => [own.lay("missed-0", own.quietRow(t, "missed-0", "Not sent", null))];
          const answers = own.answers.bind(own);
          if (late)
            own.answers = (...of) => {
              const all = answers(...of),
                group = all.groups[0] ?? { id: "hq", to: { name: "HQ", address: "t1" } },
                asks = [{ id: "77", key: "77", boardKey: "77" }];
              return { ...all, late: [{ group, asks, since: Date.now(), comments: 0 }] };
            };
          for (let i = 0; i < 4; i++) {
            later(1000);
            row("inbox-list");
          }
          own.asides = false;
          const look = () =>
              spaced(row("inbox-list"), (id) =>
                /^(set-aside|picks-on|question-(9|10|11)|late-|missed-|pick-)/.test(id),
              ),
            over = (id) => look().find((one) => one.id === id)?.over,
            says = JSON.stringify({ late, missed, picks, asks }),
            shut = over("set-aside");
          if (missed && !asks && picks) assert.equal(over("picks-on"), 16, `${says}, the line of picks`);
          if (asks || (missed && !picks)) assert.ok(shut >= 2, `${says} has room over it, not ${shut}`);
          press("set-aside");
          assert.equal(over("set-aside"), shut, says);
          const after = look().find(({ id }) => id?.startsWith("late-"));
          if (after) assert.ok(after.over >= 16, `${says}: a late answer isn't one of those set aside`);
          localStorage.clear?.();
          t.mock.timers.reset();
        }
});
test("in the folded sidebar's list Reads has its number, and the room over it under an open line", async (t) => {
  const { setStill, isStill } = await import("../../shared/motion.js"),
    was = isStill();
  t.after(() => setStill(was));
  setStill(true);
  const page = await inbox({ entries: () => [], none: true, shared: { "tc.docs.reads": READS } }),
    { inbox: own, motion } = page.side;
  own.pickRows = () =>
    ["1", "2"].map((row) => ({ row, title: `Q ${row}`, words: "Blue", path: null, at: Date.now(), turns: true }));
  page.draw();
  own.picks.open.add("picks-on");
  const rows = own.rows(motion?.on ? motion.on(theme(), page.cx) : theme(), 340, true, page.cx);
  const reads = rows.map((row) => find(row, "section-reads")).find(Boolean);
  assert.equal(text(reads), text(page.row("section-reads")));
  const all = rows.flatMap((row) => spaced(row, (id) => /^(section-reads|pick-\d)$/.test(id)));
  // Each row is looked at by itself, so the room under one is said by its own end.
  const at = all.findIndex(({ id }) => id === "pick-2");
  assert.equal(all[at + 1].over, 16);
});
test("Decided stays where it's pressed under what went wrong, with only those decided for you in it", async (t) => {
  const page = await pointed(t, 362, { shared: { "tc.docs.needs": [] } }),
    { inbox: own } = page.side;
  await page.write(...LIVE);
  own.lately = [];
  own.missed = (t) => [own.lay("missed-0", own.quietRow(t, "missed-0", "Not sent", null))];
  page.over(false);
  const over = () => {
    for (let i = 0; i < 6; i++) {
      page.later(2000);
      page.row("inbox-list");
    }
    const all = spaced(page.row("sheet-inbox-part"), (id) => /^(section-decided|missed-0)$/.test(id));
    return all.find(({ id }) => id === "section-decided").over;
  };
  const shut = over();
  assert.equal(shut, 16);
  own.opensDecided(true);
  assert.equal(over(), shut);
});
test("what went wrong stands as far from the Inbox's line closed, whatever the fold hides", async (t) => {
  const page = await pointed(t, 362, { shared: { "tc.docs.needs": [] }, files: {} }),
    { inbox: own } = page.side;
  own.lately = [];
  own.missed = (t) => [own.lay("missed-0", own.quietRow(t, "missed-0", "Not sent", null))];
  localStorage.setItem("answer.folded", "true");
  const answers = own.answers.bind(own),
    under = (older) => {
      own.answers = (...of) => ({ ...answers(...of), older });
      page.row("inbox-list");
      return own.heights.get("top-end");
    };
  assert.deepEqual([under(0), under(3)], [2, 2]);
});
