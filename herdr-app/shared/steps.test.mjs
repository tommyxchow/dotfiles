import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findAll, loadMod, style, text, theme } from "../test/fake-host.mjs";
import { STEPS, labelled, laterOf, stepsOf, whereOf } from "./steps.js";

const { stateColor } = await loadMod("../shared/work-states.js");
const MARK = { done: "✓", now: "●", next: "○", skipped: "–" };
const drawn = (work) => stepsOf(work).map(({ at }) => MARK[at]).join("");

test("there are always six, and one nothing speaks for is skipped, never done", () => {
  assert.equal(drawn({ now: "plan" }), "●○○––○");
  assert.equal(drawn({ now: "ci", done: ["build"] }), "–✓●––○", "no plan file");
  assert.equal(drawn({ now: "review", done: ["plan", "build", "ci"], expected: ["review"] }), "✓✓✓●–○");
  assert.equal(drawn({ now: "ci", done: ["build"], expected: ["review"] }), "–✓●○–○");
  assert.equal(drawn({ now: null, done: ["build", "ci"] }), "–✓✓––✓", "live, and nobody reviewed it");
  assert.equal(drawn({ now: null }), "–––––✓", "all that's known is that it's live");
});

test("each skipped one behind says why, and one still ahead says nothing", () => {
  const why = (work) => stepsOf(work).filter((step) => step.why).map((step) => `${step.name}: ${step.why}`);
  assert.equal(new Set(why({ now: null })).size, 5);
  assert.deepEqual(why({ now: "ci", done: ["build"] }), ["Plan: no plan file"], "a review may still come");
});

test("a session's label says where it is, with the steps behind it, and ignores what isn't a step", () => {
  assert.deepEqual(labelled("review"), { now: "review", done: [] });
  assert.deepEqual(labelled("Plan, build,review"), { now: "review", done: ["plan", "build"] });
  for (const value of ["", undefined, "merge", "ship it"]) assert.equal(labelled(value), null);
  assert.deepEqual([laterOf("build", "review"), laterOf("review", "build")], ["review", "review"]);
});

test("the × and the check are in the middle of their circle, to the whole pixel", async () => {
  const { stepLine } = await loadMod("../shared/steps-view.js"), { dress } = await loadMod("../shared/look.js"), t = dress(theme());
  const icons = (large) => findAll(stepLine(t, "nav", stepsOf({ now: "ci", done: ["build"] }), "wrong", 300, { large }), (n) => n.elementId === "step-nav-build" || n.elementId?.startsWith("now-"))
    .map((mark) => { const [icon] = findAll(mark, (n) => n.kind === "svg"); return icon && (style(mark, "size") - style(icon, "size")) / 2; }).filter((gap) => gap !== undefined);
  assert.deepEqual([icons(true), icons(false)], [[2, 2], [-3]]);
  // How far the lines of a drawing are from the middle of its 24, across and down.
  const off = (name) => {
    const at = [];
    for (const [, path] of readFileSync(new URL(`../mods/tc-side/${name}.svg`, import.meta.url), "utf8").matchAll(/ d="([^"]+)"/g)) {
      const all = path.match(/-?[\d.]+/g).map(Number); // Its first point, then a step from there to each next one, or on "M x y x y" the point itself.
      let x = 0, y = 0;
      const steps = path.search(/l/);
      const plain = steps < 0 && !path.startsWith("m") ? all.length : steps < 0 ? 2 : path.slice(0, steps).match(/-?[\d.]+/g).length;
      for (let i = 0; i < all.length; i += 2) { [x, y] = i < plain ? [all[i], all[i + 1]] : [x + all[i], y + all[i + 1]]; at.push([x, y]); }
    }
    return [0, 1].map((side) => { const all = at.map((point) => point[side]); return (Math.min(...all) + Math.max(...all)) / 2 - 12; });
  };
  assert.deepEqual([off("check-bold"), off("x-bold")], [[0, 0], [0, 0]]);
});

test("HQ's status names the same six", () => {
  const status = readFileSync(new URL("../../plugins/tc/skills/hq/references/status.md", import.meta.url), "utf8");
  assert.match(status, new RegExp(`${STEPS.map(({ name }) => name).join("\\s+")}\\s+who has it`));
  assert.ok(status.includes("✓ done  ● now  ✗ failed  ○ not yet  – skipped"));
});

// The marks of a drawing by step, each as { left, wide, color }, and the pieces of its line as [from, to, color].
// Real colors, since the grays of a made-up theme all mix to the same one.
function realTheme(name) {
  const { ansi, colors } = JSON.parse(readFileSync(new URL(`../themes/${name}.json`, import.meta.url), "utf8"));
  return new Proxy({ ...Object.fromEntries(ansi.map((color, i) => [`ansi${i}`, color])), ...colors }, { get: (all, key) => (key === "look" ? undefined : all[key] ?? "#808080") });
}

async function drawing(work, now, room = 120, options) {
  const { stepLine } = await loadMod("../shared/steps-view.js"), { dress } = await loadMod("../shared/look.js"), t = dress(realTheme("flexoki-dark"));
  const line = stepLine(t, "nav", stepsOf(work), now, room, options), under = (id) => findAll(line, (n) => n.elementId?.startsWith(id));
  const marks = Object.fromEntries(under("step-nav-").map((n) => { const held = under("now-").find((one) => findAll(one, (inner) => inner.elementId === n.elementId).length) ?? n; return [n.elementId.slice(9), { left: style(held, "left"), wide: style(held, "size"), color: style(n, "bg") ?? style(n, "border_color"), icon: findAll(n, (one) => one.kind === "svg")[0]?.arg ?? null }]; }));
  const pieces = [...under("fill-"), ...under("ahead-")].map((n) => { const from = style(n, "left"), right = style(n, "right"); return [from, right === undefined ? from + style(n, "w") : room - right, style(n, "bg")]; });
  return { t, line, marks, pieces };
}

test("the line is filled up to the step it's at and faint past it, and reaches every mark without crossing a ring or a hollow one", async () => {
  const { t, marks, pieces } = await drawing({ now: "ci", done: ["build"], expected: ["review", "uat"] }, "working"), { done, plain, next, ahead, skipped } = t.look.steps, at = ["plan", "build", "ci", "review", "uat", "shipped"].map((id) => marks[id]);
  assert.deepEqual(at.map(({ color }) => color), [skipped, done, stateColor(t, "working"), next, next, next]);
  assert.deepEqual(at.map(({ left, wide }) => left + wide / 2), [5, 27, 49, 71, 93, 115], "whole px, or the small ones blur");
  assert.deepEqual(pieces, [[8, 27, plain], [27, 44, done], [54, 115, ahead]], "from the hollow one's edge to the ring's, then from the ring's to the last dot");
});

test("a hollow step breaks the line around it, wherever it is", async () => {
  const { t, pieces } = await drawing({ now: "uat", done: ["plan", "ci"] }, "working"), { done, plain, ahead } = t.look.steps;
  assert.deepEqual(pieces, [[5, 24, done], [30, 49, plain], [49, 68, done], [74, 88, plain], [93, 93, done], [98, 115, ahead]], "and the line out of it is gray, since nothing says that one is done");
});

test("CI only its session says passed is a gray dot, and so is the line out of it, whether or not the work shipped", async () => {
  const work = { done: ["plan", "build", "ci", "review", "uat"], claimed: ["ci"] }, { t, marks, pieces } = await drawing({ now: "uat", ...work }, "working"), { done, plain, ahead } = t.look.steps;
  assert.deepEqual(["build", "ci", "review"].map((id) => marks[id].color), [done, plain, done]);
  assert.deepEqual(pieces, [[5, 49, done], [49, 71, plain], [71, 88, done], [98, 115, ahead]]);
  assert.equal(new Set([done, plain, ahead, t.ansi2]).size, 4);
  const shipped = await drawing({ now: null, ...work }, null);
  assert.deepEqual(["review", "ci"].map((id) => shipped.marks[id].color), [t.ansi2, plain]);
  for (const made of [work, { done: ["build", "review"] }]) assert.deepEqual([...new Set((await drawing({ now: null, ...made }, null)).pieces.map(([, , color]) => color))], [t.ansi2], "its line is one full green");
});

test("each kind of step has a shape of its own, so it reads without color", async () => {
  const shapes = async (now, options) => Object.fromEntries(Object.entries((await drawing({ now: "ci", done: ["build"] }, now, 271, options)).marks).map(([id, { wide, icon }]) => [id, [wide, icon?.split("/").at(-1) ?? null]]));
  assert.deepEqual(await shapes("working"), { plan: [6, null], build: [6, null], review: [4, null], uat: [4, null], shipped: [4, null], ci: [10, null] }, "a review nobody asked for is a step ahead like the rest");
  assert.deepEqual((await shapes("wrong")).ci, [10, "x-bold.svg"]);
  const large = await shapes("wrong", { large: true });
  assert.deepEqual([large.plan, large.build, large.ci, large.shipped], [[16, "circle-slash.svg"], [16, "check-bold.svg"], [16, "x-bold.svg"], [6, null]], "a skipped one is as large as the rest, with a slash");
  const { pieces } = await drawing({ now: "review", done: ["build"] }, "working", 316, { large: true });
  assert.deepEqual(pieces.filter(([from, to]) => to > from).map(([from, to]) => [from, to]), [[16, 68], [68, 120], [136, 180], [196, 308]], "the line stops at its edge on both sides");
  assert.deepEqual((await shapes("blocked", { large: true })).ci, [16, null], "a ring");
});

test("a card's names sit under their marks, clear of each other and of its edges, however wide it is", async () => {
  const { namedSteps } = await loadMod("../shared/steps-view.js"), { CARD_ROOM } = await loadMod("../shared/hover-card.js"), { dress } = await loadMod("../shared/look.js"), { textPx } = await loadMod("../shared/lines.js"), t = dress(theme());
  for (const room of [270, CARD_ROOM]) {
    const card = namedSteps(t, "nav", stepsOf({ now: "ci", done: ["build"] }), "working", room), marks = findAll(card, (n) => /^(step-nav|now)-/.test(n.elementId ?? "") && style(n, "left") !== undefined);
    const inset = style(findAll(card, (n) => style(n, "pl") !== undefined)[0], "pl"), middles = marks.map((n) => inset + style(n, "left") + style(n, "size") / 2).sort((a, b) => a - b);
    const names = STEPS.map(({ id, name }) => { const el = findAll(card, (n) => n.elementId === `name-nav-${id}`)[0], mid = style(el, "left") + style(el, "w") / 2, wide = textPx(name, 12); return { mid, from: mid - wide / 2, to: mid + wide / 2 }; });
    assert.deepEqual(names.map(({ mid }) => mid), middles, `${room}`);
    assert.ok(names[0].from >= -1 && names.at(-1).to <= room + 1, `${room}: ${names[0].from} to ${names.at(-1).to}`);
    for (const [i, { from }] of names.slice(1).entries()) assert.ok(from - names[i].to >= 4, `${room}: ${from - names[i].to}px before ${STEPS[i + 1].name}`);
  }
});

test("a table's names sit over their marks", async () => {
  const { columnNames, stepColumns } = await loadMod("../shared/steps-view.js"), { dress } = await loadMod("../shared/look.js"), t = dress(theme());
  const marks = findAll(stepColumns(t, "nav", stepsOf({ now: "ci", done: ["build"] }), "working", 64), (n) => /^(step-nav|now)-/.test(n.elementId ?? "") && style(n, "left") !== undefined);
  const names = findAll(columnNames(STEPS, 64), (n) => style(n, "left") !== undefined);
  assert.deepEqual(names.map((n) => style(n, "left") + style(n, "w") / 2), marks.map((n) => style(n, "left") + style(n, "size") / 2).sort((a, b) => a - b));
  assert.deepEqual(names.map(text), STEPS.map(({ name }) => name));
});

test("a card's last step says To ship until the work is live, as the sidebar does", async () => {
  const { namedSteps } = await loadMod("../shared/steps-view.js"), { dress } = await loadMod("../shared/look.js"), t = dress(theme());
  const last = (steps) => text(findAll(namedSteps(t, "nav", stepsOf(steps), "waiting", 300), (n) => n.elementId === "name-nav-shipped")[0]);
  assert.deepEqual([{ now: "ci" }, { now: "shipped", done: ["build"] }, { now: null, done: ["build"] }].map(last), ["Shipped", "To ship", "Shipped"]);
});

test("an agent at rest has a fainter step's name, since its own name is quieter too", async () => {
  const { statusWords } = await loadMod("../shared/steps-view.js"), { dress, lookOf } = await loadMod("../shared/look.js"), t = dress(theme());
  const color = (state) => style(findAll(statusWords(t, "nav", { state, steps: stepsOf({ now: "review" }) }), (n) => style(n, "truncate"))[0], "text_color");
  assert.deepEqual(["working", "idle", "shipped"].map(color), [t.muted, lookOf(t).faint, lookOf(t).faint]);
});

test("shipped work is one green line with nothing on the way, and work at its first step has none filled", async () => {
  const { t, marks, pieces } = await drawing({ now: null, done: ["plan", "build", "ci", "review", "uat"] }, null);
  assert.deepEqual([...new Set(Object.values(marks).map(({ color }) => color))], [t.finished]);
  assert.deepEqual(pieces, [[5, 115, t.finished]]);
  assert.deepEqual((await drawing({ now: "plan" }, "working")).pieces, [[5, 5, t.look.steps.done], [10, 115, t.look.steps.ahead]]);
});

test("work that shipped and then went back a step shows where it is now, not a finished green line", async () => {
  const { t, marks, pieces } = await drawing({ now: "review", done: ["build", "shipped"] }, "working");
  assert.equal(marks.review.color, stateColor(t, "working"));
  assert.notEqual(marks.build.color, t.finished);
  assert.equal(pieces.at(-1)[2], t.look.steps.ahead);
});

test("only a step that changes moves: the ring slides and the line fills, and a new width or animation off doesn't", async () => {
  const { setStill } = await import("./motion.js"), moving = (line) => findAll(line, (n) => n.calls.some(([name]) => name === "transition")).map((n) => n.elementId);
  const one = moving((await drawing({ now: "ci", done: ["plan", "build"] }, "working")).line), next = moving((await drawing({ now: "review", done: ["plan", "build", "ci"] }, "working")).line), wider = moving((await drawing({ now: "ci", done: ["plan", "build"] }, "working", 200)).line);
  assert.deepEqual(one.map((id) => id.split("-")[0]), ["fill", "ahead", "now"]);
  const first = moving((await drawing({ now: "plan" }, "working")).line);
  assert.deepEqual([first, next], [one, one], "the same parts at any step, which is what lets them move");
  assert.ok(wider.every((id) => !one.includes(id)), "other parts, so nothing slides as a panel is resized");
  for (const [from, to] of [[{ now: "build" }, { now: "ci", done: ["build"] }], [{ now: "review", done: ["plan", "build", "ci"], claimed: ["ci"] }, { now: "uat", done: ["plan", "build", "ci", "review"], claimed: ["ci"] }]]) { const before = moving((await drawing(from, "working")).line); assert.deepEqual(moving((await drawing(to, "working")).line).filter((id) => !before.includes(id)), [], "past a hollow or a gray one too"); }
  setStill(true);
  try { assert.deepEqual(moving((await drawing({ now: "ci", done: ["plan", "build"] }, "working")).line), []); } finally { setStill(false); }
});

test("where the work is says the step and which of the six it is, and live work has no count", () => {
  assert.deepEqual(whereOf(stepsOf({ now: "review", done: ["build"] })), { name: "Review", count: "4 of 6" }, "a skipped step still counts, as its piece does");
  assert.deepEqual(whereOf(stepsOf({ now: "plan" })), { name: "Plan", count: "1 of 6" });
  assert.deepEqual(whereOf(stepsOf({ now: "shipped", done: ["build"] })), { name: "To ship", count: "" }, "not live yet, so nothing says all six are done");
  assert.deepEqual(whereOf(stepsOf({ now: null })), { name: "Shipped", count: "" });
});

test("a status reads without color: the step and its count, or the state's name where no step is known", async () => {
  const { statusWords } = await loadMod("../shared/steps-view.js"), { dress } = await loadMod("../shared/look.js"), t = dress(theme());
  const says = (state, steps = null) => text(statusWords(t, "nav", { state, steps })), marks = (state) => findAll(statusWords(t, "nav", { state, steps: null }), (n) => n.kind === "svg").length;
  assert.equal(says("blocked", stepsOf({ now: "review" })), "Review4 of 6");
  assert.deepEqual(["blocked", "wrong", "working", "waiting", "done", "shipped", "idle"].map((state) => says(state)), ["Needs you", "Went wrong", "Working", "Waiting", "Finished", "Shipped", "Idle"]);
  assert.deepEqual([marks("wrong"), marks("idle")], [1, 0]);
  const live = stepsOf({ done: ["build", "shipped"] });
  assert.deepEqual(["working", "blocked", "waiting", "shipped"].map((state) => says(state, live)), ["Working", "Needs you", "Waiting", "Shipped"], "one at it again after it shipped");
});

test("a status fits the room it asks for, whichever words it has", async () => {
  const { STATUS_PX } = await loadMod("../shared/steps-view.js"), { textPx } = await loadMod("../shared/lines.js"), { figuresPx } = await loadMod("../shared/figures.js"), { stateName } = await loadMod("../shared/work-states.js");
  for (const { id } of STEPS) { const { name, count } = whereOf(stepsOf({ now: id })); assert.ok(14 + 4 + textPx(name, 13) + 4 + figuresPx(count, 13) <= STATUS_PX, `${name} ${count}`); }
  const { statusWords } = await loadMod("../shared/steps-view.js"), { dress } = await loadMod("../shared/look.js"), t = dress(theme()), at = Date.now(), lasting = (minutes) => text(statusWords(t, "nav", { state: "working", steps: null, since: at - minutes * 60_000 }, { now: at }));
  assert.deepEqual([0, 12, 60, 168, 6000].map(lasting), ["Working", "Working12m", "Working1h", "Working2h", "Working4d"], "how long it's been at it, in one unit, since two don't fit");
  for (const id of ["blocked", "wrong", "working", "waiting", "done", "idle"]) assert.ok(14 + 4 + textPx(stateName(id), 13) <= STATUS_PX, id);
});
