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
const { PICTURE } = await loadMod("tc-docs/home-style.js");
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
  const opened = (name) => { cards.on = `home-${name}`; cards.live = () => true; return findAll(page.draw(), (n) => n.kind === "hover_card").find((n) => n.card && find(n.card, `card-head-${name}`))?.card; };
  // The next look, and what it found.
  const looked = async (ms = 0) => { let ran; const real = page.cx.spawn; page.cx.spawn = (fn) => { const job = fn(page.cx); if (!ran) ran = job; }; await later(ms, () => { pictures.at = 0; pictures.tick(page.cx); }); page.cx.spawn = real; await ran; };
  page.draw(); // Which asks for the first time.
  return { ...page, pictures, opened, looked };
}
const px = (el) => [style(el, "w"), style(el, "h")];
const imageIn = (el) => findAll(el, (n) => n.kind === "image")[0];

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
