// The picture an agent saved, on its card and on the one that opens, through the whole Home page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { find, findAll, loadMod, style, text } from "../../test/fake-host.mjs";
import { PAGE, homePage, later } from "../../test/home-pages.mjs";
import { CARD } from "../../../plugins/tc/skills/uat/picture.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

const { NEEDS, WORK } = await loadMod("../shared/home-data.js");
const { stepsOf } = await loadMod("../shared/steps.js");
const { AGENT_HIGH, PICTURE, SAVED } = await loadMod("tc-docs/home-style.js");
const agent = (name, more = {}) => ({ address: name, name, app: { icon: "icons/claude.svg", tint: false }, state: "working", since: 1, born: 1000, says: "Moving the menu", task: "A calmer menu", steps: stepsOf({ now: "build", done: ["plan"] }), wrong: false, folder: `/code/${name}`, model: "Opus", work: [], did: [], context: null, finished: null, run: null, ...more });

const base = tempFolder("card-pictures-").replace(/\\/g, "/");
// Saves a picture the way picture.mjs does.
function save(folder, { at = 5000, light = false, big = [796, 600], small = [384, 304] } = {}) {
  const to = join(base, "docs", folder, "card");
  mkdirSync(to, { recursive: true });
  for (const theme of light ? ["dark", "light"] : ["dark"]) for (const size of ["big", "small"]) writeFileSync(join(to, `${theme}-${size}.png`), `${folder} ${theme} ${size} ${at}`);
  writeFileSync(join(to, "card.json"), JSON.stringify({ at, light, big, small }));
}
// Waits on the disk for as long as it takes, and gives up well before a test would hang.
async function until(check) { for (let i = 0; i < 400; i++) { const it = check(); if (it) return it; await new Promise((done) => setTimeout(done, 5)); } assert.fail("it never came"); }

async function home(agents, { width = 1490, ...state } = {}) {
  const page = await homePage({
    width, home: base, appHome: `${base}/app`, panes: [PAGE], agents: [], terminals: [],
    shared: { [NEEDS]: { at: Date.now() + 1000, open: 0, older: 0, quiet: { kind: "clear", says: "Nothing needs you" }, items: [] }, [WORK]: { at: Date.now() + 1000, agents, loose: [] } },
    exec: async () => ({ code: 0, stdout: "{}", stderr: "" }), hc: async () => ({ code: 0, stdout: "", stderr: "" }), ...state,
  });
  const { cards, pictures } = page.it;
  const opened = (name) => { cards.on = `home-${name}`; cards.warm = true; cards.had.clear(); cards.live = () => true; return find(page.draw(), `home-${name}-inside`); };
  // The next look, and what it found.
  const looked = async (ms = 0) => { let ran; const real = page.cx.spawn; page.cx.spawn = (fn) => { const job = fn(page.cx); if (!ran) ran = job; }; await later(ms, () => { pictures.at = 0; pictures.tick(page.cx); }); page.cx.spawn = real; await ran; };
  page.draw(); // Which asks for the first time.
  return { ...page, pictures, opened, looked };
}
const px = (el) => [style(el, "w"), style(el, "h")];
const imageIn = (el) => findAll(el, (n) => n.kind === "image")[0];

test("every saved picture is one size in one place, on cards of one height with or without one", async () => {
  save("pic-nav"); save("pic-flat", { big: [796, 60] }); save("pic-thin", { big: [200, 600] });
  const names = ["pic-nav", "pic-flat", "pic-thin"], page = await home([...names, "pic-none"].map((name) => agent(name)));
  page.show("agents");
  await until(() => names.every((name) => page.at(`picture-${name}`)));
  for (const name of names) {
    const it = page.at(`picture-${name}`);
    assert.deepEqual([...px(it), style(it, "right"), style(it, "top")], [PICTURE.wide, PICTURE.high, 6, 6], name);
    assert.ok(style(it, "rounded"), "a card doesn't cut what's in it");
  }
  assert.equal(page.at("picture-pic-none"), null);
  assert.deepEqual([...names, "pic-none"].map((name) => style(page.at(`face-${name}`), "h")), [AGENT_HIGH, AGENT_HIGH, AGENT_HIGH, AGENT_HIGH]);
  const half = await home([agent("pic-nav"), agent("beside")], { width: 740 });
  await until(() => half.pictures.of(agent("pic-nav"), "small", true));
  assert.equal(half.at("picture-pic-nav"), null, "too narrow for one");
});

test("the most a card has to say leaves its steps where every other card's are", async () => {
  const { AGENT_HIGH, AGENT_Y, WALK_ROOM } = await loadMod("tc-docs/home-style.js");
  assert.ok(2 * AGENT_Y + 5 * 20 + 6 + WALK_ROOM <= AGENT_HIGH, "its first line, four under it, and the walk");
});

test("what picture.mjs saves for a card at rest is the shape that's drawn, with pixels for a sharp screen", () => {
  assert.deepEqual(SAVED, CARD.small);
  assert.ok(Math.abs(SAVED[0] / SAVED[1] - PICTURE.wide / PICTURE.high) < 0.01 && SAVED[0] >= 2 * PICTURE.wide);
});

test("every card has its steps the same way in the same place, whatever its words, picture or step, and one with none keeps their room", async () => {
  save("pic-steps");
  const done = ["plan", "build", "ci", "review", "uat", "shipped"], long = "Full Node tests and a second review of every file it touched, then the push to main and its install on this PC";
  const all = [agent("few", { says: null, task: null }), agent("many", { says: long, task: long, finished: { title: long, at: 5 } }), agent("pic-steps"), agent("live", { state: "shipped", steps: stepsOf({ done }) }), agent("unknown", { steps: null })];
  for (const width of [1490, 740, 300]) {
    const page = await home(all, { width });
    page.show("agents");
    if (width === 1490) await until(() => page.at("picture-pic-steps"));
    const [first, ...rest] = all.map(({ name }) => {
      const face = page.at(`face-${name}`), band = findAll(face, (n) => findAll(n, (it) => it.elementId?.startsWith("walker-")).length && style(n, "bottom") != null)[0], room = findAll(band, (n) => style(n, "h") != null)[0];
      const steps = page.at(`steps-${name}`);
      return { high: style(face, "h"), left: style(band, "left"), bottom: style(band, "bottom"), room: px(room), steps: steps && px(steps), named: Boolean(page.at(`named-${name}`)) };
    });
    for (const it of rest) assert.deepEqual({ ...it, steps: it.steps ?? first.steps }, first, `${width}`);
    assert.ok(first.steps && !first.named);
  }
});

// Each line of an element as it's drawn.
const drawnLines = (el) => findAll(el, (n) => style(n, "truncate")).map(text);
const linesOf = (page, name) => ({ title: drawnLines(page.at(`title-${name}`)), said: drawnLines(page.at(`lines-${name}`)) });

test("beside a picture what it does now gets two lines before what it's for gets a third, and both before what it finished", async () => {
  const task = "Code blocks get a header row, with no column for buttons beside it", finished = { title: "Earlier work", at: 5 };
  for (const name of ["pic-long", "pic-brief", "pic-three"]) save(name);
  const page = await home([agent("pic-long", { task, says: "Full Node tests and a second review of every file, then the push and its install", finished }), agent("pic-brief", { task, says: "On it", finished }), agent("pic-three", { says: "On it", finished })], { width: 1400 });
  await until(() => page.at("picture-pic-long") && page.at("picture-pic-brief") && page.at("picture-pic-three"));
  const long = linesOf(page, "pic-long"), brief = linesOf(page, "pic-brief");
  assert.deepEqual([long.title.length, long.said.length], [2, 2]);
  assert.match(long.title[1], /…$/); assert.match(long.said.join(" "), /^Full Node tests and .*…$/);
  assert.equal(brief.title.join(" "), task);
  assert.deepEqual([brief.title.length, brief.said], [3, ["On it"]]);
  assert.deepEqual(linesOf(page, "pic-three").said, ["On it", "Earlier work"], "with room for it");
});

test("on a card of words what it does now goes on over the free lines, and a line too long for them is cut", async () => {
  const says = "Full Node tests and a second review of every file it touched, then the push to main and its install on this PC, and a last look at the window once both of the checks have passed";
  const page = await home([agent("words-long", { says }), agent("words-both", { says, finished: { title: "Earlier work", at: new Date().setHours(0, 5) } })], { width: 740 });
  const [long, both] = ["words-long", "words-both"].map((name) => linesOf(page, name).said);
  assert.equal(long.length, 3); assert.match(long[2], /…$/);
  assert.equal(both.length, 3); assert.deepEqual([both[1].endsWith("…"), both[2]], [true, "Earlier work"]);
});

test("beside a picture one that ended has its time by its state, once, and on a card of words by what it finished", async () => {
  const at = new Date().setHours(0, 5), ended = { finished: { title: "The menu is live", at }, since: at + 60_000, says: null }, later = { ...ended, since: at + 3_600_000, says: "Answered a question about the menu and what comes after it" };
  for (const name of ["pic-shipped", "pic-done", "pic-later"]) save(name);
  const all = [agent("pic-shipped", { state: "shipped", ...ended }), agent("pic-done", { state: "done", ...ended }), agent("pic-later", { state: "shipped", ...later })];
  const page = await home(all, { width: 1400 }), says = (page, name) => text(page.at(`face-${name}`));
  await until(() => all.every(({ name }) => page.at(`picture-${name}`)));
  assert.match(says(page, "pic-shipped"), /^pic-shippedShipped12:05amA calmer menu/);
  for (const { name } of all) assert.equal(says(page, name).split("12:05am").length, 2, name);
  const narrow = await home(all, { width: 600 });
  await until(() => narrow.pictures.of(all[0], "small", true));
  assert.match(says(narrow, "pic-shipped"), /The menu is live12:05am/);
  assert.equal(says(narrow, "pic-shipped").split("12:05am").length, 2);
});
test("a load after this one draws the picture it had at once, and never on another agent that has its address now, and a lost copy is made again", async () => {
  save("pic-kept");
  const page = await home([agent("pic-kept")]);
  await page.looked(40_000);
  const had = page.pictures.of(agent("pic-kept"), "small", true).image, { Pictures } = await loadMod("tc-docs/home-pictures.js"), next = new Pictures();
  assert.equal(next.of(agent("pic-kept"), "small", true)?.image, had);
  assert.equal(next.of(agent("pic-kept", { born: 2000 }), "small", true), null);
  rmSync(join(base, "app", had));
  await next.find(agent("pic-kept"), { sleep: () => new Promise(() => {}) });
  assert.ok(existsSync(join(base, "app", next.of(agent("pic-kept"), "small", true).image)), "a copy that's gone is made again");
});

test("each theme has its own picture where there's one, and the dark one does for both where there isn't", async () => {
  save("pic-both", { light: true }); save("pic-dark");
  const page = await home([agent("pic-both"), agent("pic-dark")]), of = (name, dark) => page.pictures.of(agent(name), "small", dark)?.image;
  await until(() => of("pic-both", true) && of("pic-dark", true));
  assert.notEqual(of("pic-both", true), of("pic-both", false));
  assert.equal(of("pic-dark", true), of("pic-dark", false));
  assert.ok(existsSync(join(base, "app", of("pic-both", false))), "in Herdr's own folder, the only one it draws from");
});

test("a newer picture takes the last one's place, one taken away goes, and an earlier session's isn't shown", async () => {
  save("pic-again");
  const page = await home([agent("pic-again")]), of = () => page.pictures.of(agent("pic-again"), "small", true)?.image ?? null;
  const first = await until(of);
  save("pic-again", { at: 9000 }); await page.looked();
  assert.notEqual(of(), first);
  rmSync(join(base, "docs", "pic-again", "card", "card.json")); await page.looked();
  assert.equal(of(), null);
  save("pic-old", { at: 500 });
  const old = await home([agent("pic-old")]); await old.looked();
  assert.equal(old.pictures.of(agent("pic-old"), "small", true), null, "saved before it began");
});

test("a card.json that's half written or odd, or a picture that isn't there, leaves words and stops nothing", async () => {
  const page = await home([agent("pic-odd"), agent("pic-fine")]), to = join(base, "docs", "pic-odd", "card"), of = (name) => page.pictures.of(agent(name), "small", true);
  save("pic-fine");
  for (const bad of ['{"at": 5000, "bi', "null", '{"at":5000,"big":[0,1],"small":[1,1]}', '{"at":5000,"big":"wide","small":[1,1]}', '{"at":5000,"big":[796,600],"small":[384,146]}', '{"at":5000,"big":[796,600],"small":[384,304]}']) {
    mkdirSync(to, { recursive: true }); writeFileSync(join(to, "card.json"), bad);
    await page.looked();
    assert.equal(of("pic-odd"), null, bad);
  }
  assert.ok(of("pic-fine"));
});

test("pictures are asked for twice a minute and only with cards on the page, never for another computer's agents", async () => {
  const page = await home([agent("there/pic-far"), agent("pic-near")]), asked = [];
  page.pictures.find = async ({ address }) => { asked.push(address); };
  await later(10_000, page.tick); assert.deepEqual(asked, []);
  await later(31_000, page.tick); assert.deepEqual(asked, ["pic-near"]);
  await later(45_000, page.tick); assert.equal(asked.length, 1);
  page.show("docs"); await later(90_000, page.tick); assert.equal(asked.length, 1);
});

test("the card that opens has the picture across its top, at any width, and the agent's words under it", async () => {
  save("open-nav"); save("open-flat", { big: [796, 398] }); save("open-thin", { big: [200, 600] }); save("open-tiny", { big: [120, 80] });
  const names = ["open-nav", "open-flat", "open-thin", "open-tiny"], page = await home([...names, "open-none"].map((name) => agent(name)), { width: 740 });
  page.show("agents");
  await until(() => names.every((name) => page.pictures.of(agent(name), "big", true)));
  assert.deepEqual(names.map((name) => px(find(page.opened(name), `opened-${name}`))), [[398, 300], [398, 199], [398, 300], [398, 120]]);
  assert.match(text(page.opened("open-nav")), /A calmer menu/);
  assert.equal(find(page.opened("open-none"), "opened-open-none"), null);
});

test("a picture a little narrower than the card that opens is as round as its corners, so none pokes out", async () => {
  save("open-near", { big: [780, 520] }); save("open-far", { big: [600, 600] });
  const page = await home([agent("open-near"), agent("open-far")]), round = (name) => Boolean(style(imageIn(find(page.opened(name), `opened-${name}`)), "rounded_t"));
  await until(() => ["open-near", "open-far"].every((name) => page.pictures.of(agent(name), "big", true)));
  assert.deepEqual([round("open-near"), round("open-far")], [true, false]);
});

test("under a picture the card leaves out the agent's change, and keeps the CI run it waits on", async () => {
  save("open-change");
  const page = await home([agent("open-change")]), { looks } = page.it;
  await until(() => page.pictures.of(agent("open-change"), "big", true));
  looks.of = () => ({ kind: "change", name: "nav.js", lines: [["+", "new"]], added: 1, removed: 0 });
  assert.equal(find(page.opened("open-change"), "look-open-change"), null);
  looks.of = () => ({ kind: "run", name: "CI on main", jobs: [{ name: "windows", state: "running", from: 1000, to: null }] });
  assert.match(text(find(page.opened("open-change"), "look-open-change")), /windows/);
});
