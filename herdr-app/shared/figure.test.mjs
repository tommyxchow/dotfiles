// Tests for figure.js. Run: node --test herdr-app/shared/figure.test.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { findAll, loadMod, theme } from "../test/fake-host.mjs";

const { CHARACTERS, TOOLS, asleep, toolOf } = await import("./figure.js"),
  { HOLIDAYS } = await import("./holidays.js"),
  { STEPS } = await import("./steps.js"),
  { THINGS } = await import("./worn.js"),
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
    for (const icon of Object.keys(CHARACTERS))
      for (const wears of [null, ...THINGS])
        for (const { id } of STEPS)
          for (const state of ["working", "waiting", "done", "idle"]) {
            const agent = {
              address: "a",
              name: "nav",
              app: { icon },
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
