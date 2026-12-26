// Tests for figure.js. Run: node --test herdr-app/shared/figure.test.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { findAll, loadMod, style, theme } from "../test/fake-host.mjs";

const { CHARACTERS, TOOLS, asleep, bodyOf, inHand, reaches, signAt, toolOf } = await import("./figure.js"),
  { HOLIDAYS } = await import("./holidays.js"),
  { STEPS } = await import("./steps.js"),
  { HQ_WEARS, THINGS } = await import("./worn.js"),
  { Motion } = await import("./motion.js"),
  { appIcon } = await import("./app-icon.js"),
  { character } = await loadMod("tc-docs/characters.js"),
  { figure, poseOf } = await loadMod("tc-side/town-crew.js");
const read = (name) => readFileSync(new URL(`../mods/tc-docs/${name}.svg`, import.meta.url), "utf8");
const filesOf = (el) =>
  findAll({ children: [el] }, (n) => n.arg)
    .map(({ arg }) => /([\w-]+)\.svg$/.exec(arg)?.[1])
    .filter(Boolean);

test("on Home and on the hills an agent is the same figure, in the same clothes and hat, with the same tool, on any day", (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  const days = [new Date(2026, 5, 9, 12), ...HOLIDAYS.map(({ name }) => dayOf(name))];
  let compared = 0;
  for (const day of days) {
    t.mock.timers.setTime(day.getTime());
    for (const icon of [...Object.keys(CHARACTERS), "icons/agent.svg", null])
      for (const wears of icon in CHARACTERS ? [null, ...THINGS] : THINGS)
        for (const { id } of STEPS)
          for (const state of ["working", "waiting", "done", "idle"]) {
            const agent = {
              address: "a",
              name: "nav",
              app: icon && { icon },
              state,
              wears,
              steps: STEPS.map((step) => ({ id: step.id, at: step.id === id ? "now" : "todo" })),
              since: day.getTime() - 60 * 60_000,
            };
            const th = new Motion().on(theme(), null),
              home = character(th, agent, () => appIcon(agent.app, 30, th), {
                size: 30,
                id: "w",
                card: "c",
                turn: 0,
                entries: [],
                tool: toolOf(agent),
              }),
              pose = poseOf(agent, day.getTime()),
              hills = figure(th, agent, pose, pose.does === "works" ? [0, 0] : null);
            // What it works on is only on the hills, where its tool lies on that, and so is a tool's dark edge: that tool four times more.
            const there = filesOf(hills)
              .filter((name) => !name.startsWith("bench-"))
              .map((name) => name.replace(/^uses-/, "tool-"))
              .filter((name, i, all) => !(name.startsWith("tool-") && name === all[i - 1]));
            assert.deepEqual(there, filesOf(home), `${icon} ${wears} ${id} ${state} on ${day.toDateString()}`);
            compared++;
          }
  }
  assert.ok(compared > 1000);
});
test("HQ is the same on both too, with its cap on, also over a ghost's sheet, and the day's hat on top of that", (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  for (const day of [new Date(2026, 5, 9, 12), ...HOLIDAYS.map(({ name }) => dayOf(name))])
    for (const icon of Object.keys(CHARACTERS)) {
      t.mock.timers.setTime(day.getTime());
      const hq = { address: "a", name: "hq", app: { icon }, state: "working", hq: true, wears: HQ_WEARS },
        th = new Motion().on(theme(), null),
        how = { size: 36, id: "hq", card: "c", turn: 0, entries: [], tool: toolOf(hq) },
        home = character(th, hq, () => appIcon(hq.app, 36, th), how),
        at = `${icon} on ${day.toDateString()}`;
      // Its clipboard has a dark edge on the hills, which is that drawing four times more.
      const hills = filesOf(figure(th, hq, poseOf(hq))).filter((name, i, all) => name !== all[i - 1]);
      assert.deepEqual(hills, filesOf(home), at);
      assert.ok(filesOf(home).includes("claude-wears-cap"), at);
      // What's over it is clear of the badge, which is 15 to 21 across and 3 to 8 down on the 36 the cap is drawn on.
      const { wears = [] } = HOLIDAYS.find((one) => one.on(day)) ?? {},
        { left = 0, top = 0 } = CHARACTERS[icon].things?.[HQ_WEARS] ?? {},
        boxes = findAll({ children: [home] }, (n) => n.kind === "div");
      for (const { art } of wears.filter(({ behind }) => !behind)) {
        const its = boxes.findLast((n) => filesOf(n).includes(art)),
          px = 36 / 24;
        for (const [x, y, w, h] of SOLID[art])
          assert.ok(
            style(its, "left") + (x + w) * px <= 15 + left * 1.2 ||
              style(its, "left") + x * px >= 21 + left * 1.2 ||
              style(its, "top") + (y + h) * px <= 3 + top * 1.2 ||
              style(its, "top") + y * px >= 8 + top * 1.2,
            `${art} on ${at}`,
          );
      }
    }
});
// What of each is drawn, on its own drawing: { left, top, wide, tall }, the lantern as its pole, its paper and its tassel.
const SOLID = {
  "party-hat": [[9.8, 0, 10.4, 17]],
  lantern: [
    [0.7, 0.4, 1.6, 22.6],
    [5.2, 0.4, 11.6, 12.5],
    [10.1, 12.5, 1.8, 3.3],
  ],
  "green-hat": [[1, 0, 16, 11.6]],
  "star-hat": [[1, 0, 16, 12.5]],
  beak: [[0, 0, 6, 5]],
  "santa-hat": [[0.6, 1, 15, 11.2]],
};
const dayOf = (name) =>
  Array.from({ length: 366 }, (_, i) => new Date(2027, 0, 1 + i, 12)).find((d) =>
    HOLIDAYS.find((one) => one.name === name).on(d),
  );

test("a tool that's used is the drawing of the one in its hand, only turned", () => {
  const shapes = (name) => read(name).match(/<(?!svg|g|\/)[^>]+>/g);
  const used = readdirSync(new URL("../mods/tc-docs/", import.meta.url)).filter((name) => name.startsWith("uses-"));
  assert.equal(used.length, 4);
  for (const file of used) {
    const tool = file.slice(5, -4);
    assert.ok(Object.values(TOOLS).includes(tool), tool);
    assert.deepEqual(shapes(`uses-${tool}`), shapes(`tool-${tool}`), tool);
  }
});

test("it has the tool of the step its work is at, and none before the first, past the last or with no steps known", () => {
  assert.equal(
    toolOf({
      steps: [
        { id: "plan", at: "done" },
        { id: "build", at: "now" },
      ],
    }),
    "build",
  );
  assert.equal(toolOf({ steps: [{ id: "plan", at: "done" }] }), null);
  assert.equal(toolOf({ steps: null }), null);
  assert.equal(toolOf({ hq: true }), "hq");
  assert.equal(asleep({ state: "idle" }), false);
});

test("the sign of one that needs you is clear of an animal's tail, and of an arm that waves", () => {
  const LEFT = -3, // Where an animal's drawing starts in its square,
    MARK = 12, // how wide the sign is,
    ROWS = [10, 22]; // and which of the drawing's px it stands beside.
  for (const wears of THINGS) {
    const boxes = [...read(`animal-${wears}-calls`).matchAll(/<path fill="#\w+" d="([^"]+)"/g)].flatMap(([, d]) =>
        [...d.matchAll(/M(\d+) (\d+)H\d+V(\d+)/g)].map((one) => one.slice(1).map(Number)),
      ),
      starts = Math.min(...boxes.filter(([, top, foot]) => foot > ROWS[0] && top < ROWS[1]).map(([x]) => x)),
      gap = LEFT + starts - (signAt(bodyOf({ wears })) + MARK);
    // One that lies low has it no further in than this, or it would stand over its back.
    assert.ok(gap === 3 || (starts > 6 && gap > 3), `${wears}: ${gap}`);
  }
  const plain = bodyOf({ app: { icon: "icons/claude.svg" } });
  assert.ok(signAt(plain, true) < signAt(plain));
});

test("an animal's box stands before its paws, not over them", () => {
  const who = bodyOf({ wears: "giraffe" }),
    at = (step) => inHand(step, who, 30).left;
  assert.ok(at("shipped") + 5.8 * 1.25 >= 27, `${at("shipped")}`);
  assert.ok(at("shipped") > at("build"));
});
