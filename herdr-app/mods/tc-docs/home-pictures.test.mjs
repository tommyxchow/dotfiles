// The picture an agent saved, on its card and on the one that opens, through the whole Home page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { find, loadMod } from "../../test/fake-host.mjs";
import { PAGE, homePage, later } from "../../test/home-pages.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

const { NEEDS, WORK } = await loadMod("../shared/home-data.js");
const { stepsOf } = await loadMod("../shared/steps.js");
const agent = (name, more = {}) => ({
  address: name,
  name,
  app: { icon: "icons/claude.svg", tint: false },
  state: "working",
  since: 1,
  born: 1000,
  says: "Moving the menu",
  task: "A calmer menu",
  steps: stepsOf({ now: "build", done: ["plan"] }),
  wrong: false,
  folder: `/code/${name}`,
  model: "Opus",
  work: [],
  did: [],
  context: null,
  finished: null,
  run: null,
  ...more,
});

const base = tempFolder("card-pictures-").replace(/\\/g, "/");
// Saves a picture the way picture.mjs does.
function save(folder, { at = 5000, light = false, of, big = [796, 600], small = [200, 152] } = {}) {
  const to = join(base, "docs", folder, "card");
  mkdirSync(to, { recursive: true });
  for (const theme of light ? ["dark", "light"] : ["dark"])
    for (const size of ["big", "small"])
      writeFileSync(join(to, `${theme}-${size}.png`), `${folder} ${theme} ${size} ${at}`);
  writeFileSync(join(to, "card.json"), JSON.stringify({ at, light, of, big, small }));
}
// Waits on the disk for as long as it takes, and gives up well before a test would hang.
async function until(check) {
  for (let i = 0; i < 400; i++) {
    const it = check();
    if (it) return it;
    await new Promise((done) => setTimeout(done, 5));
  }
  assert.fail("it never came");
}

async function home(agents, { width = 1490, ...state } = {}) {
  const page = await homePage({
    width,
    home: base,
    appHome: `${base}/app`,
    panes: [PAGE],
    agents: [],
    terminals: [],
    shared: {
      [NEEDS]: {
        at: Date.now() + 1000,
        open: 0,
        older: 0,
        quiet: { kind: "clear", says: "Nothing needs you" },
        items: [],
      },
      [WORK]: { at: Date.now() + 1000, agents, loose: [] },
    },
    exec: async () => ({ code: 0, stdout: "{}", stderr: "" }),
    hc: async () => ({ code: 0, stdout: "", stderr: "" }),
    ...state,
  });
  const { cards, pictures } = page.it;
  const opened = (name) => {
    cards.on = `home-${name}`;
    cards.warm = true;
    cards.had.clear();
    cards.live = () => true;
    return find(page.draw(), `home-${name}-inside`);
  };
  // The next look, and what it found.
  const looked = async (ms = 0) => {
    let ran;
    const real = page.cx.spawn;
    page.cx.spawn = (fn) => {
      const job = fn(page.cx);
      if (!ran) ran = job;
    };
    await later(ms, () => {
      pictures.at = 0;
      pictures.tick(page.cx);
    });
    page.cx.spawn = real;
    await ran;
  };
  page.draw(); // Which asks for the first time.
  return { ...page, pictures, opened, looked };
}

test("a load after this one draws the picture it had at once, and never on another agent that has its address now, and a lost copy is made again", async () => {
  save("pic-kept");
  const page = await home([agent("pic-kept")]);
  await page.looked(40_000);
  const had = page.pictures.of(agent("pic-kept"), "small", true).image,
    { Pictures } = await loadMod("tc-docs/home-pictures.js"),
    next = new Pictures();
  assert.equal(next.of(agent("pic-kept"), "small", true)?.image, had);
  assert.equal(next.of(agent("pic-kept", { born: 2000 }), "small", true), null);
  rmSync(join(base, "app", had));
  await next.find(agent("pic-kept"), { sleep: () => new Promise(() => {}) });
  assert.ok(
    existsSync(join(base, "app", next.of(agent("pic-kept"), "small", true).image)),
    "a copy that's gone is made again",
  );
});

test("a press on the picture opens the one it was saved with, big, and the card goes, and only a plain name is taken", async () => {
  const page = await home([agent("pic-press"), agent("pic-old-kind"), agent("pic-sly")]);
  save("pic-press", { of: "before-after.png" });
  save("pic-old-kind");
  save("pic-sly", { of: "../../secret.png" });
  await page.looked();
  const { bigPicture } = await loadMod("../shared/ask-picture.js"),
    press = (name) => {
      find(page.opened(name), `opened-${name}`).handlers.on_click({}, { ...page.cx, stop_propagation() {} });
      return bigPicture();
    };
  assert.equal(press("pic-press"), `${base}/docs/pic-press/before-after.png`);
  assert.equal(page.it.cards.on, null);
  for (const name of ["pic-old-kind", "pic-sly"])
    assert.match(press(name), /^card-images\//, `${name} opens what the card has`);
});

test("a card at rest has the whole picture beside its words, and none for one from before that or a sliver", async () => {
  const page = await home([agent("pic-whole"), agent("pic-cropped"), agent("pic-flat"), agent("pic-tall")]);
  save("pic-whole", { small: [344, 150] });
  save("pic-cropped", { small: [384, 304] });
  save("pic-flat", { big: [796, 64], small: [344, 26] });
  save("pic-tall", { big: [160, 600], small: [40, 152] });
  await page.looked();
  const page2 = page.draw(),
    has = (name) => Boolean(find(page2, `picture-${name}`));
  assert.deepEqual(
    [has("pic-whole"), has("pic-cropped"), has("pic-flat"), has("pic-tall")],
    [true, false, false, false],
  );
  assert.ok(find(page.opened("pic-flat"), "opened-pic-flat"), "it's on the card that opens");
});

test("a newer picture takes the last one's place, one taken away goes, and an earlier session's isn't shown", async () => {
  save("pic-again");
  const page = await home([agent("pic-again")]),
    of = () => page.pictures.of(agent("pic-again"), "small", true)?.image ?? null;
  const first = await until(of);
  save("pic-again", { at: 9000 });
  await page.looked();
  assert.notEqual(of(), first);
  rmSync(join(base, "docs", "pic-again", "card", "card.json"));
  await page.looked();
  assert.equal(of(), null);
  save("pic-old", { at: 500 });
  const old = await home([agent("pic-old")]);
  await old.looked();
  assert.equal(old.pictures.of(agent("pic-old"), "small", true), null, "saved before it began");
});

test("a card.json that's half written or odd, or a picture that isn't there, leaves words and stops nothing", async () => {
  const page = await home([agent("pic-odd"), agent("pic-fine")]),
    to = join(base, "docs", "pic-odd", "card"),
    of = (name) => page.pictures.of(agent(name), "small", true);
  save("pic-fine");
  for (const bad of [
    '{"at": 5000, "bi',
    "null",
    '{"at":5000,"big":[0,1],"small":[1,1]}',
    '{"at":5000,"big":"wide","small":[1,1]}',
    '{"at":5000,"big":[796,600],"small":[200,152]}',
  ]) {
    mkdirSync(to, { recursive: true });
    writeFileSync(join(to, "card.json"), bad);
    await page.looked();
    assert.equal(of("pic-odd"), null, bad);
  }
  assert.ok(of("pic-fine"));
});
