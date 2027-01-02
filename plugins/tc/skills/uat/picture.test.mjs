import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import { noteIn } from "../../../../herdr-app/mods/tc-docs/close-up.mjs";
import { isLightCopy } from "../../../../herdr-app/shared/markdown.js";
import { decodePng } from "../../../../herdr-app/settle.mjs";
import { PAGE, cardRefused, cardSays, drawPicture as drawAlone, pageHtml, spotOf } from "./picture.mjs";
import { launchChrome } from "./walk.mjs";
import { wholeSpot } from "./whole-spot.mjs";
import { ownTemp } from "../../../../herdr-app/test/temp-folder.mjs";
import { photo, shades } from "../../../../bin/docs-pictures.fixture.mjs";
import { main } from "../../../../herdr-app/test/herdr-layout.mjs";
import { pageTheme } from "../../../../herdr-app/pick-theme.mjs";

// These open a real headless Chrome, which both CI runners have.
let dir, opened;
before(async () => {
  dir = ownTemp("picture-test-");
  opened = await launchChrome({ width: PAGE, height: 2000 });
});
after(async () => {
  await opened?.close();
});
// In one Chrome for them all, since each start of its own takes about a second. The first test starts its own, as the command does.
const drawPicture = (file, out) => drawAlone(file, out, { opened });

const box = (more = {}) => ({ html: "<p>Rough idea</p>", w: 300, h: 100, cap: "A box", ...more });
async function spec(name, value) {
  const file = path.join(dir, `${name}.mjs`);
  await writeFile(file, `export default ${JSON.stringify({ title: "A picture", rows: [[box()]], ...value })};`);
  return file;
}
const done = (img) => ({ rows: [[{ img, cap: "After" }]] });
const clear = (checks) => Promise.all(checks.map((file) => rm(file)));
const pngSize = async (file) => {
  const png = await readFile(file);
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
};

test("the standalone tc plugin checks local images and draws a diagram without Herdr", async () => {
  const copy = path.join(dir, "standalone", "plugins", "tc");
  await cp(new URL("../../", import.meta.url), copy, { recursive: true });
  const script = path.join(copy, "skills", "uat", "picture.mjs");
  const doc = path.join(dir, "alone.md");
  const check = () => spawnSync(process.execPath, [script, "--check", doc], { encoding: "utf8" });
  await writeFile(doc, "# Alone\n\n```\n![](example.jpg)\n```\n`![](sample.png)` ![](https://example.org/a.png)");
  const first = check();
  assert.equal(first.status, 0, first.stderr);
  const { drawPicture } = await import(pathToFileURL(script).href);
  const draw = { boxes: { one: { at: [0, 0], name: "Test" } } };
  const out = path.join(dir, "alone.png");
  const { warnings } = await drawPicture(await spec("alone", { rows: [[{ draw }], [box()]] }), out, { opened });
  assert.ok(warnings.some((line) => line.includes("system font")));
  await writeFile(doc, "# Alone\n\n![](alone.png)\n![](missing.png)");
  const result = check();
  assert.equal(result.status, 1);
  assert.equal(result.stdout.trim(), "4: missing.png (missing)");
});

test("a change of theme and UI font reaches the layout, drawings and phone pages", async (t) => {
  const copy = path.join(dir, "another look"),
    at = (name) => path.join(copy, name),
    load = (name) => import(pathToFileURL(at(name)).href);
  for (const name of [
    "fonts",
    "herdr-app/shared",
    "herdr-app/themes",
    "herdr-app/make-layout.mjs",
    "herdr-app/pick-theme.mjs",
    "herdr-app/mods/tc-docs/clip-size.js",
    "herdr-app/parts/same.mjs",
    "herdr-app/settle.mjs",
    "herdr-app/test/temp-folder.mjs",
    "plugins/tc/skills/uat",
    "bin/phone-doc.mjs",
    "bin/phone-fonts.mjs",
    "bin/phone-picks.mjs",
    "bin/phone-picks.html",
  ])
    await cp(new URL(`../../../../${name}`, import.meta.url), at(name), { recursive: true });
  const look = at("herdr-app/shared/look.js");
  const home = process.env.HERDR_APP_HOME;
  process.env.HERDR_APP_HOME = copy;
  t.after(() => {
    if (home === undefined) delete process.env.HERDR_APP_HOME;
    else process.env.HERDR_APP_HOME = home;
  });
  await writeFile(look, (await readFile(look, "utf8")).replace('UI_FONT = "Allo TT"', 'UI_FONT = "Figtree"'));
  for (const side of ["dark", "light"]) {
    const file = at(`herdr-app/themes/tidy-${side}.json`),
      theme = JSON.parse(await readFile(file, "utf8"));
    theme.colors.foreground = side === "dark" ? "#eaddcc" : "#102030";
    await writeFile(file, JSON.stringify(theme));
  }
  const { tcLayout } = await load("herdr-app/make-layout.mjs"),
    layout = tcLayout(main(), "0.1.20"),
    { pageHtml, fontCss } = await load("plugins/tc/skills/uat/picture.mjs"),
    { pageFor } = await load("bin/phone-doc.mjs"),
    { htmlFor, picksIn } = await load("bin/phone-picks.mjs"),
    { pageOf } = await load("herdr-app/parts/same.mjs");
  const words = "# Test\n\n## 1. Where?\n\n- **a. Home.** Here.\n- **b. Docs.** There.";
  await writeFile(at("page.md"), words);
  const pages = {
    picture: [
      pageHtml(
        {
          title: "Test",
          rows: [
            [box()],
            [{ chart: { kind: "bar", names: ["Mon", "Tue"], parts: [{ name: "Time", values: [2, 1080] }] }, w: 320 }],
          ],
        },
        { fonts: fontCss() },
      ),
      ["h1", ".made p", ".chart .value", ".diagram .ink"],
    ],
    pdf: [pageFor(at("page.md"), { fonts: fontCss() }).html, ["h1"]],
    picks: [htmlFor(picksIn(words)), ["h1", ".head"]],
    parts: [pageOf({ boxes: {}, sizes: {} }), ["h1"]],
  };
  const { cdp, id } = await opened.newPage();
  try {
    await cdp.send("Page.enable");
    for (const [page, [html, selectors]] of Object.entries(pages)) {
      const file = at(`${page}.html`);
      await writeFile(file, html);
      const loaded = cdp.once("Page.loadEventFired");
      await cdp.send("Page.navigate", { url: pathToFileURL(file).href });
      await loaded;
      if (page === "picture")
        await cdp.evaluate(`document.body.insertAdjacentHTML("beforeend",
          drawDiagram({boxes:{one:{at:[0,0],name:"Test"}}}, () => 32).svg)`);
      for (const side of ["dark", "light"]) {
        const styles = await cdp.evaluate(`(async () => {
          document.documentElement.dataset.theme = "${side}";
          await document.fonts.ready;
          // With animations off, as on GitHub's Windows, colors still fade to the new theme.
          for (const fade of document.getAnimations()) fade.finish();
          return ${JSON.stringify(selectors)}.map(selector => {
            const element = document.querySelector(selector), style = getComputedStyle(element);
            return [element instanceof SVGElement ? style.fill : style.color, style.fontFamily.split(",")[0].replaceAll('"', ''), [...document.fonts].some(f => f.family.replaceAll('"', '') === "Figtree" && f.status === "loaded")];
          });
        })()`);
        for (const [i, style] of styles.entries())
          assert.deepEqual(
            style,
            [side === "dark" ? "rgb(234, 221, 204)" : "rgb(16, 32, 48)", "Figtree", true],
            `${page} ${selectors[i]} ${side}`,
          );
      }
    }
  } finally {
    cdp.close();
    await opened.closePage(id);
  }
  assert.equal(layout.ui_font, undefined, "the layout lets Settings choose the family");
  assert.ok(layout.tc_fonts.includes("Figtree-Regular.ttf"));
  const { serveOutput } = await load("plugins/tc/skills/uat/walk.mjs");
  const server = await serveOutput(copy);
  try {
    const html = await (await fetch(server.url)).text();
    assert.ok(html.includes("Figtree") && html.includes("#eaddcc"), "the contact sheet uses the same font and ink");
  } finally {
    server.close();
  }
});

const pair = (role) => `light-dark(${pageTheme("light")[role]},${pageTheme("dark")[role]})`;
test("the six lines in a drawing use the same series colors as Docs", () => {
  const roles = ["decided", "changed", "waiting", "finished", "link", "foreground"];
  const parts = roles.map((name, i) => ({ name, values: [i, i + 1] }));
  const chart = { kind: "line", names: ["Mon", "Tue"], parts };
  const html = pageHtml({ rows: [[{ chart, w: 640 }]] });
  assert.deepEqual(
    [...html.matchAll(/style="stroke:([^"]+)"/g)].map((match) => match[1]),
    roles.map(pair),
  );
});

test("a drawn series keeps the unit with its name and only accents a bar named by the author", () => {
  const chart = { kind: "bar", unit: "ms", names: ["Mon", "Tue"], parts: [{ name: "Waiting", values: [320, 1080] }] };
  const plot = (extra) =>
    pageHtml({ rows: [[{ chart: { ...chart, ...extra }, w: 640 }]] })
      .split('<div class="chart"')
      .at(-1);
  const plain = plot({});
  assert.match(plain, /Waiting, ms/);
  assert.equal(plain.match(/<g style="fill:/g)?.length, 1);
  assert.ok(plain.includes(`<g style="fill:${pair("decided")}">`));
  assert.ok(plot({ mark: "Mon" }).includes(`<g style="fill:${pair("decided")}">`));
  assert.equal(plot({ mark: "Mon" }).match(/<g style="fill:/g)?.length, 2);
  assert.throws(() => plot({ mark: "Wed" }), /mark/);
});

test("the picture of a chart keeps gaps, signs and precision and drops the scale only with direct labels", () => {
  const chart = {
    kind: "bar",
    names: ["A", "B", "C", "D"],
    parts: [{ name: "Time", values: [1234.5, null, -4, 0], cells: ["1234.50", "", "-4", "0"] }],
  };
  const plot = (w, kind = "bar") =>
    pageHtml({ title: "Test", rows: [[{ chart: { ...chart, kind }, w }]] })
      .split('<div class="chart"')
      .at(-1);
  const wide = plot(640);
  assert.ok(wide.includes("1,234.50") && wide.includes("−4"));
  assert.equal(wide.match(/class="value"/g)?.length, 3);
  assert.ok(!wide.includes("1,500"));
  assert.ok(!wide.includes("fill:var(--grid)"));
  assert.ok(plot(160).includes("1,500"));
  assert.ok(plot(640, "line").includes("1,500"));
  assert.throws(() => plot(640, "unknown"), /A chart needs/);
});

test("a line chart keeps the event above an empty row and the dashed limit from Docs", () => {
  const chart = {
    kind: "line",
    names: ["Start", "Middle", "End"],
    event: { at: 1, words: "Room opened" },
    parts: [
      { name: "Inside", values: [10, null, 30] },
      { name: "Capacity", values: [50, 50, 50], limit: true },
    ],
  };
  const html = pageHtml({ rows: [[{ chart }]] });
  assert.match(html, /Room opened/);
  assert.match(html, /stroke-dasharray/);
  chart.event.at = 3;
  assert.throws(() => pageHtml({ rows: [[{ chart }]] }), /event/);
  chart.event.at = 1;
  chart.parts[1].values[2] = 40;
  assert.throws(() => pageHtml({ rows: [[{ chart }]] }), /limit/);
});

test("a picture is written at twice its size, dark and light, each with a check copy at half that", async () => {
  const out = path.join(dir, "plain.png");
  const { light, checks, width, height, warnings } = await drawAlone(await spec("plain"), out);
  assert.deepEqual(warnings, []);
  for (const file of [out, light]) assert.deepEqual(await pngSize(file), [width * 2, height * 2]);
  for (const file of checks) assert.deepEqual(await pngSize(file), [width, height]);
  await clear(checks);
});

test("--check lists only missing local pictures with their doc lines, never one drawn another way", async () => {
  const doc = path.join(dir, "plan.md");
  const check = async (text) => {
    await writeFile(doc, text);
    const script = fileURLToPath(new URL("./picture.mjs", import.meta.url));
    const result = spawnSync(process.execPath, [script, "--check", doc], { encoding: "utf8" });
    assert.equal(result.stderr, "");
    return [result.status, result.stdout.trim()];
  };
  assert.deepEqual(
    await check(
      "# Clips\n\n![clip](a.mp4) ![](https://example.org/a.png)\n```\n![](example.jpg)\n```\n`![](sample.png)`",
    ),
    [0, ""],
  );
  const out = path.join(dir, "drawn.png");
  const { light, checks } = await drawPicture(await spec("drawn"), out);
  const drawn = [out, light, ...checks].map((file) => `![](${path.relative(dir, file)})`).join("\n");
  assert.deepEqual(await check(`# Drawn\n\n${drawn}`), [0, ""]);
  await writeFile(path.join(dir, "raw.png"), photo(24, 16, shades));
  assert.deepEqual(await check(`# Raw ones\n\n![Before and after](raw.png) ![](lost.JPG)\n${drawn}`), [
    1,
    "3: lost.JPG (missing)",
  ]);
  await clear(checks);
});

test("a card line saves its spot whole in both sizes and themes, and touches nothing else there", async () => {
  const photo = await drawPicture(await spec("shot"), path.join(dir, "shot.png"));
  const own = path.join(dir, "own");
  await mkdir(path.join(own, "card"), { recursive: true });
  await writeFile(path.join(own, "card", "mine.txt"), "kept");
  const card = { img: "shot.png", light: "shot.png", crop: [10, 10, 400, 200] };
  const { checks, card: saved } = await drawPicture(
    await spec("card", { card, ...done("shot.png") }),
    path.join(own, "out.png"),
  );
  assert.deepEqual(saved, { folder: path.join(own, "card"), saved: true, before: false, why: null });
  const facts = JSON.parse(await readFile(path.join(own, "card", "card.json"), "utf8"));
  assert.deepEqual([Object.keys(facts.ground), /^#[0-9a-f]{6}$/.test(facts.ground.dark)], [["dark", "light"], true]);
  assert.deepEqual([facts.after, facts.light, facts.big, facts.small], [true, true, [796, 398], [304, 152]]);
  for (const theme of ["dark", "light"])
    for (const size of ["big", "small"])
      assert.deepEqual(await pngSize(path.join(own, "card", `${theme}-${size}.png`)), facts[size]);
  // Saved again with no light photo: the old light one is gone.
  const again = await drawPicture(
    await spec("card-dark", { card: { ...card, light: undefined }, ...done("shot.png") }),
    path.join(own, "out.png"),
  );
  assert.equal(again.card.before, true);
  assert.deepEqual((await readdir(path.join(own, "card"))).sort(), [
    "card.json",
    "dark-big.png",
    "dark-small.png",
    "mine.txt",
  ]);
  await clear(photo.checks);
  await clear(checks);
});

// A page of one color, drawn once for the tests below, so anything else on a saved picture is a row the spot didn't fill.
let paper;
async function paperPhoto() {
  paper ??= drawPicture(
    await spec("paper", {
      rows: [[box({ html: '<div style="width:600px;height:500px;background:#fffcf0"></div>', w: 600, h: 500 })]],
    }),
    path.join(dir, "paper.png"),
  ).then(({ checks }) => clear(checks));
  await paper;
  return "paper.png";
}

test("a card.json from something else stops it before anything is written, and only with a card line", async () => {
  const img = await paperPhoto(),
    own = path.join(dir, "taken"),
    file = path.join(own, "card", "card.json");
  await mkdir(path.join(own, "card"), { recursive: true });
  for (const words of ['{"name":"Visa","at":5}', '{"at": 50', '{"at":5,"light":false,"big":"wide","small":[1,1]}']) {
    await writeFile(file, words);
    await assert.rejects(
      drawPicture(await spec("taken", { card: { img } }), path.join(own, "out.png")),
      /card\.json isn't a card this script saved/,
    );
    assert.equal(await readFile(file, "utf8"), words);
  }
  assert.deepEqual(await readdir(own), ["card"]);
  const plain = await drawPicture(await spec("taken-plain"), path.join(own, "out.png"));
  assert.deepEqual([plain.card.saved, plain.card.before], [false, false]);
  await clear(plain.checks);
});

test("a card's picture is of the finished work and never an option, how it was, or a strip", () => {
  const spot = [0, 0, 400, 200],
    says = (rows, of = spot) => cardRefused({ rows }, { img: "a.png" }, of),
    photo = (cap) => [[{ img: "a.png", cap }]];
  for (const cap of ["After", "After: it stays put", "Now, in light", "New"]) assert.equal(says(photo(cap)), null, cap);
  for (const cap of ["Before", "Today", "250a. Beside it", "Newer", undefined])
    assert.match(says(photo(cap)), /isn't the one of a panel here/, String(cap));
  assert.equal(says(["After", ...photo(undefined)]), null, "its row's heading says so");
  assert.match(says(["After", ...photo("Before")]), /isn't the one/);
  assert.match(says([[{ img: "b.png", cap: "After" }]]), /isn't the one/);
  assert.equal(says([[{ img: "./a.png", cap: "After" }]]), null, "one file, written two ways");
  assert.match(says([...photo("Now"), [{ img: "b.png", cap: "183a. Counts" }]]), /isn't the one/, "beside options");
  const both = [
    [
      { img: "a.png", crop: [0, 0, 400, 220], cap: "Before" },
      { img: "a.png", crop: [0, 150, 400, 280], cap: "After" },
    ],
  ];
  assert.match(says(both), /an option or how it was/, "one photo that holds both");
  assert.equal(says(both, [0, 220, 400, 200]), null);
  assert.match(says(both, [0, 0, 400, 430]), /an option or how it was/, "both halves of it");
  for (const cap of ["1a: Left", "a, sidebar at 268px", "250a.", "4b light"])
    assert.match(says([...photo("Now"), [{ img: "b.png", cap }]]), /isn't the one/, cap);
  assert.equal(says([...photo("Now"), [{ img: "b.png", cap: "A doc, open" }]]), null);
  const pair = [
    [
      { img: "b.png", cap: "Before" },
      { img: "a.png", cap: "Now" },
    ],
    "What else it could be",
    [{ img: "c.png", cap: "250a. Beside it" }],
  ];
  assert.equal(says(pair), null, "Now in one row with a Before is the finished one");
  assert.equal(says([[{ img: "a.png", crop: [0, 0, 300, 200], cap: "After" }]], [400, 0, 400, 200]), null);
  assert.match(
    cardRefused(
      { rows: [...photo("After"), [{ img: "l.png", cap: "Before" }]] },
      { img: "a.png", light: "l.png" },
      spot,
    ),
    /light photo/,
  );
  assert.match(says(photo("After"), [0, 0, 736, 60]), /more above and below/);
  assert.match(says(photo("After"), [0, 0, 160, 600]), /more on both sides/);
  assert.equal(says(photo("After"), [0, 0, 440, 540]), null);
});

test("a card photo Chrome cannot read is named, and what was there stays, until a good one replaces it", async () => {
  const img = await paperPhoto(),
    own = path.join(dir, "keeps"),
    out = path.join(own, "out.png"),
    at = path.join(own, "card", "dark-big.png");
  await mkdir(path.join(own, "card"), { recursive: true });
  await writeFile(path.join(dir, "torn.png"), "not a picture");
  // A save that stopped halfway leaves pictures and no card.json.
  await writeFile(at, "half");
  for (const [name, card] of Object.entries({ dark: { img: "torn.png" }, light: { img, light: "torn.png" } })) {
    await assert.rejects(
      drawPicture(await spec(`torn-${name}`, { card }), out),
      (error) => error.message === `Chrome couldn't read ${path.join(dir, "torn.png")}`,
    );
    assert.equal(await readFile(at, "utf8"), "half");
    assert.equal(existsSync(out), false);
  }
  const { checks } = await drawPicture(await spec("good", { card: { img }, ...done(img) }), out);
  assert.ok((await pngSize(at))[0] > 0);
  await clear(checks);
});

test("a spot that runs past either photo stops it, and names the photo and its size", () => {
  const dark = { file: "d.png", size: [1200, 800] },
    light = { file: "l.png", size: [1200, 600] };
  assert.deepEqual(spotOf([700, 400, 500, 400], [dark]), [700, 400, 500, 400], "up to its edges");
  assert.deepEqual(spotOf(undefined, [dark]), [0, 0, 1200, 800]);
  for (const crop of [
    [701, 0, 500, 400],
    [0, 401, 500, 400],
    [-1, 0, 9, 9],
    [0, -1, 9, 9],
  ])
    assert.throws(() => spotOf(crop, [dark]), /runs past d\.png, which is 1200x800$/);
  assert.throws(() => spotOf(undefined, [dark, light]), /runs past l\.png, which is 1200x600$/);
  assert.throws(() => spotOf([0, 0, 0, 9], [dark]), /needs a width and a height/);
});

test("a missing photo stops it, names the photo, and writes nothing", async () => {
  const out = path.join(dir, "gone.png");
  const file = await spec("gone", { rows: [[{ img: "nowhere.png", crop: [0, 0, 10, 10] }]] });
  await assert.rejects(drawPicture(file, out), (error) => error.message.includes(path.join(dir, "nowhere.png")));
  assert.equal(existsSync(out), false);
});

test("it says when a mark has nothing in it or no box, and when a photo is too small to read with no close-up", async () => {
  const words = '<p style="position:absolute;left:20px;top:20px">Send</p>';
  const photo = await drawPicture(
    await spec("far", { rows: [[box({ html: words, w: 700, h: 300 })]] }),
    path.join(dir, "far.png"),
  );
  const say = async (name, value) => {
    const { checks, warnings } = await drawPicture(await spec(name, value), path.join(dir, `${name}.png`));
    await clear(checks);
    return warnings;
  };
  const drawing = (marks) => ({ rows: [[box({ html: words, marks })]] });
  assert.deepEqual(await say("on", drawing([[1, 20, 20, 40, 24]])), []);
  assert.match(
    (
      await say(
        "blank",
        drawing([
          [1, 20, 20, 40, 24],
          [2, 200, 60, 40, 24],
        ]),
      )
    ).join(),
    /^Mark 2 is around blank space/,
  );
  assert.match((await say("point", drawing([[1, 40, 30]]))).join(), /^Mark 1 has no box/);
  assert.match(
    (
      await say(
        "off",
        drawing([
          [1, 20, 20, 40, 24],
          [2, 900, 20, 40, 24],
        ]),
      )
    ).join(),
    /^Mark 2 is outside the crop/,
  );
  assert.deepEqual(
    await say("swatch", {
      rows: [
        [
          box({
            html: '<div style="position:absolute;left:20px;top:20px;width:60px;height:40px;background:#d0a215"></div>',
            marks: [[1, 20, 20, 60, 40]],
          }),
        ],
      ],
    }),
    [],
  );
  const pair = [
    { img: "far.png", cap: "Before" },
    { img: "far.png", cap: "After: whole" },
  ];
  const [small] = await say("small", { rows: [pair] });
  assert.match(small, /^"Before", "After Whole" are drawn at \d+% of real size/);
  assert.doesNotMatch(small, /full width/, "a sheet is for comparing");
  assert.match(
    (await say("rooms", { rows: [["Kitchen", "Hall"].map((cap) => ({ img: "far.png", cap }))] })).join(),
    /To look at each for itself, put it in the doc on its own, at full width\.$/,
  );
  const close = await say("close", { rows: [pair, [{ img: "far.png", crop: [80, 200, 400, 100] }]] });
  assert.equal(close.length, 1);
  assert.match(close[0], /mark/i);
  const sized = [pair[0], { ...pair[1], measure: [["down", 50, 20, 8]] }];
  assert.ok(!(await say("sized", { rows: [sized] })).some((one) => /no marks/.test(one)), "a size drawn says it too");
  await clear(photo.checks);
});

// How many pixels of the marks' violet are in a box of a saved picture, [x, y, width, height].
const violetIn = ({ width, height, data }, [left, top, wide, high]) => {
  let n = 0;
  for (let y = Math.max(0, top); y < Math.min(height, top + high); y++)
    for (let x = Math.max(0, left); x < Math.min(width, left + wide); x++) {
      const i = (y * width + x) * 4;
      if (data[i] === 0xa2 && data[i + 1] === 0x59 && data[i + 2] === 0xff) n++;
    }
  return n;
};
// Two blocks with 8px between them, full of stripes so no spot in the panel is blank.
const striped =
  '<div style="height:100%;background:linear-gradient(#111,#111) 0 20px/100% 8px no-repeat,repeating-linear-gradient(90deg,#999 0 3px,#333 3px 6px)"></div>';
const measured = async (name, rows, more = {}) => {
  const out = path.join(dir, `${name}.png`),
    { checks, warnings } = await drawPicture(await spec(name, { rows, ...more }), out);
  await clear(checks);
  const png = await readFile(out);
  return { warnings, note: noteIn(png), picture: decodePng(png) };
};

test("a size runs from edge to edge, is said in the screen’s own pixels, and is off a panel with no blank spot", async () => {
  const { warnings, note, picture } = await measured("size", [
    [box({ html: striped, w: 100, h: 60, dpr: 2, measure: [["down", 50, 20, 8]] })],
  ]);
  assert.deepEqual(warnings, []);
  const [
      {
        box: [px, py, pw, ph],
      },
    ] = note.panels,
    [
      {
        box: [x, y, w, h],
        ...said
      },
    ] = note.marks,
    scale = ph / 60;
  assert.deepEqual(said, { n: "", says: "4px" }, "a photo taken at 2x has two pixels for each of the screen’s");
  assert.deepEqual([(y - py) / scale, h / scale], [20, 8]);
  assert.equal(
    violetIn(picture, [px, py, pw, y - py]) + violetIn(picture, [px, y + h, pw, py + ph - y - h]),
    0,
    "neither edge is covered, and nor is anything else",
  );
  assert.ok(violetIn(picture, [px + pw + 2, py, 200, ph]) > 500, "its number is beside the panel");
});

test("it says when a size is outside the crop, ends at no edge, or meets a ring, and stops at one it can’t read", async () => {
  const photo = await measured("block", [
      [box({ html: '<div style="height:100%;background:#ccc"></div>', w: 40, h: 20 })],
    ]),
    [x, y, w, h] = photo.note.panels[0].box;
  const close = async (name, measure, more) =>
    (
      await measured(name, [[{ img: "block.png", crop: [x - 20, y - 20, w + 40, h + 40], zoom: 4, measure, ...more }]])
    ).warnings.join();
  assert.equal(await close("exact", [["down", x + w / 2, y, h]]), "");
  assert.match(
    await close("short", [["down", x + w / 2, y, h - 5]]),
    /^The \d+px line doesn't start and end at an edge/,
  );
  assert.match(await close("outside", [["down", x + w / 2, 0, 9]]), /^The 9px line runs past the crop/);
  assert.match(
    await close("ringed", [["across", x - 10, y + h / 2, 10]], { marks: [[1, x, y, w, h]] }),
    /runs into a ring/,
  );
  await assert.rejects(
    measured("wrong", [[box({ measure: [["left", 0, 0, 4]] })]]),
    /A size is \['down' or 'across', x, y, how long\]: \["left",0,0,4\]/,
  );
});

test("a diagram names its boxes for Docs, is on a dark page and a light one, and one that can’t be drawn writes nothing", async () => {
  const draw = {
    boxes: { a: { at: [0, 0], name: "Inbox", icon: "app" }, b: { at: [1, 0], name: "HQ", icon: "claude" } },
    lines: [["a", "b", "your pick"]],
  };
  const out = path.join(dir, "diagram.png"),
    ringed = { draw, marks: [[1, 0, 0, 108, 46]] },
    file = await spec("diagram", { rows: [[{ draw }], [ringed]], legend: ["The ring's words"] });
  const { light, checks, warnings } = await drawPicture(file, out);
  await clear(checks);
  assert.deepEqual(warnings, []);
  const png = await readFile(out),
    { marks } = noteIn(png);
  assert.deepEqual(
    marks.map(({ says }) => says),
    ["The ring's words", "Inbox", "HQ", "HQ"], // In the second, the ring stands for the box it's round.
  );
  assert.ok(marks[1].box[0] + marks[1].box[2] < marks[2].box[0]);
  const corner = (bytes) => [...decodePng(bytes).data.subarray(0, 3)],
    other = await readFile(light);
  assert.deepEqual(
    [corner(png), corner(other)],
    [
      [0x10, 0x0f, 0x0f],
      [0xfa, 0xf9, 0xf7],
    ],
  );
  assert.deepEqual(noteIn(other).marks, marks, "each part is on the same spot in both");
  assert.deepEqual([isLightCopy(other), isLightCopy(png)], [true, false], "Docs tells them apart");
  const never = path.join(dir, "never.png");
  await assert.rejects(
    drawPicture(await spec("misdrawn", { rows: [[{ draw: { ...draw, lines: [["a", "z"]] } }]] }), never),
    /a box that isn't there: z/,
  );
  assert.equal(existsSync(never), false);
});

test("a mock-up follows the page and a photo under the light copy’s name is left alone", async () => {
  const out = path.join(dir, "kept.png"),
    file = await spec("kept", { title: "", rows: [[box({ html: "<p>Rough</p>", w: 200, h: 100, cap: "" })]] });
  const { light, checks } = await drawPicture(file, out);
  await clear(checks);
  const inside = async (name) => {
    const { data, width } = decodePng(await readFile(name));
    return [...data.subarray((width * 200 + 200) * 4, (width * 200 + 200) * 4 + 3)];
  };
  assert.deepEqual(
    [await inside(out), await inside(light)],
    [
      [0x10, 0x0f, 0x0f],
      [0xfa, 0xf9, 0xf7],
    ],
  );
  await writeFile(light, "a photo");
  const again = await drawPicture(file, out);
  await clear(again.checks);
  assert.deepEqual([again.light, await readFile(light, "utf8")], [null, "a photo"]);
  assert.match(again.warnings.join(), /isn't a copy this script made/);
});

test("a card's spot that runs through a row is moved to where the row is whole, and one with nothing whole near it isn't saved and says which side", async () => {
  const own = path.join(dir, "whole");
  await mkdir(own, { recursive: true });
  // Five rows of words 24px apart, and a line of them that goes on past the right.
  const rows = [1, 2, 3, 4, 5].map((n) => `<p style="margin:0;height:24px;white-space:nowrap">Row ${n} says this</p>`),
    html = `<div style="font:15px/24px sans-serif;width:900px">${rows.join("")}<p style="margin:0;font-size:10px;white-space:nowrap">${"It goes on and on. ".repeat(10)}</p></div>`,
    photo = await drawPicture(
      await spec("rows", { title: "", rows: [[box({ html, w: 900, h: 200, cap: "" })]] }),
      path.join(dir, "rows.png"),
    ),
    size = await pngSize(path.join(dir, "rows.png"));
  const { data } = decodePng(await readFile(path.join(dir, "rows.png"))),
    page = { data, width: size[0], height: size[1] };
  // Where the first row's words start and end, found by the ink itself.
  const ground = data[4 * (4 * size[0] + 4)],
    inked = (y) => {
      for (let x = 80; x < 500; x++) if (Math.abs(data[4 * (y * size[0] + x)] - ground) > 60) return true;
      return false;
    };
  const lines = [];
  for (let y = 1; y < size[1]; y++) if (inked(y) !== inked(y - 1)) lines.push(y);
  assert.ok(lines.length >= 10, "the rows are there");
  const through = Math.round((lines[2] + lines[3]) / 2),
    moved = wholeSpot(page, [40, 4, 460, through - 4]);
  assert.deepEqual(moved.cut, []);
  const end = moved.spot[1] + moved.spot[3];
  assert.ok(!inked(end - 1) || !inked(end), `ends at ${end}, off the row at ${lines[2]} to ${lines[3]}`);
  const right = wholeSpot(page, [40, 4, 700, size[1] - 8]);
  assert.deepEqual(right.cut, ["right"]);
  const { card } = await drawPicture(
    await spec("cut", { card: { img: "rows.png", crop: [40, 4, 700, size[1] - 8] } }),
    path.join(own, "out.png"),
  );
  assert.deepEqual([card.saved, existsSync(path.join(own, "card"))], [false, false]);
  assert.match(
    cardSays(card),
    /^WARN No picture saved for your card on Home: its spot runs through words at its right, /,
  );
  assert.match(
    cardSays({ ...card, before: true }),
    /^WARN No new picture saved.* Home still shows the one saved earlier/,
  );
  await clear(photo.checks);
});

// Each panel, mark and label of a picture as it's kept in the file, in the picture's own pixels.
const placesIn = async (file) => noteIn(await readFile(file));
const overlaps = ([l, t, w, h], [l2, t2, w2, h2]) => l < l2 + w2 && l2 < l + w && t < t2 + h2 && t2 < t + h;

test("labels pinned to a render stand apart inside it, and one outside the crop is named", async () => {
  const out = path.join(dir, "labels.png"),
    drawn = box({ cap: "", w: 900, h: 500, html: '<div style="height:100%;background:#456"></div>' });
  const words = ["Lantern", "Rail", "Red band", "Keeper's house", "Door", "28 m"],
    labels = words.map((says, i) => [says, 440 + (i % 3) * 14, 240 + Math.floor(i / 3) * 12]);
  const { warnings, checks } = await drawPicture(
    await spec("labels", { rows: [[{ ...drawn, labels: [...labels, ["Away", 2000, 10]] }]] }),
    out,
  );
  await clear(checks);
  const { panels, marks } = await placesIn(out),
    its = words.map((says) => marks.find((mark) => mark.says === says));
  assert.ok(its.every(Boolean), "each is kept for Docs, so a click on one says its words");
  its.forEach(({ box }, i) => {
    assert.ok(box[0] >= panels[0].box[0] && box[0] + box[2] <= panels[0].box[0] + panels[0].box[2]);
    assert.ok(box[3] < 60, `${words[i]} is on one line`);
    for (const other of its.slice(i + 1)) assert.ok(!overlaps(box, other.box));
  });
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /"Away" points outside the crop/);
});

test("a row takes as many on a line as it asks for, and a large picture stays large over small ones of its size", async () => {
  const photo = path.join(dir, "view.png"),
    out = path.join(dir, "grid.png");
  await clear((await drawPicture(await spec("view", {}), photo)).checks);
  const one = (cap) => ({ img: photo, cap });
  const grid = {
    rows: [
      { across: 1, panels: [one("Finished")] },
      { across: 3, panels: ["Gray", "Wireframe", "Close-up"].map(one) },
      { across: 6, panels: Array.from({ length: 12 }, (_, i) => one(`${i * 30}°`)) },
    ],
  };
  const { warnings, checks } = await drawPicture(await spec("grid", grid), out);
  await clear(checks);
  const { panels } = await placesIn(out),
    wide = (i) => panels[i].box[2] / 2;
  assert.deepEqual(warnings, []);
  assert.equal(wide(0), PAGE - 80);
  assert.ok(wide(1) > 300 && wide(1) < 340);
  assert.equal(new Set(panels.slice(4).map(({ box }) => box[1])).size, 2, "twelve are two lines of six");
  for (const [i, { box }] of panels.entries())
    assert.ok(Math.abs(box[2] / box[3] - panels[0].box[2] / panels[0].box[3]) < 0.02, `${i} keeps its shape`);
  // On a phone's page as many as still have room for their names.
  const phone = await drawAlone(path.join(dir, "grid.mjs"), out, { opened, page: 560 });
  await clear([...phone.checks]);
  const narrow = (await placesIn(out)).panels.slice(4);
  assert.ok(narrow.every(({ box }) => box[2] / 2 >= 96));
});

test("a page of your own fills the width, is as tall as it needs, and finds pictures beside the spec", async () => {
  await clear((await drawPicture(await spec("beside", {}), path.join(dir, "beside.png"))).checks);
  const out = path.join(dir, "free.png"),
    html =
      '<div style="display:grid;grid-template-columns:2fr 1fr"><img src="beside.png" style="width:100%"><p>Look here</p></div>';
  const { warnings, checks } = await drawPicture(await spec("free", { rows: [[{ html }]] }), out);
  await clear(checks);
  assert.deepEqual(warnings, []);
  const [
      {
        box: [, , wide, high],
      },
    ] = (await placesIn(out)).panels,
    [w, h] = await pngSize(path.join(dir, "beside.png"));
  assert.equal(wide, 2 * (PAGE - 80));
  assert.ok(Math.abs(high - ((wide * 2) / 3) * (h / w)) < 20);
  await assert.rejects(
    drawPicture(await spec("lost", { rows: [[{ html: '<img src="nowhere.png">' }]] }), path.join(dir, "lost.png")),
    /nowhere\.png/,
  );
});

test("two charts of one unit share a scale, so 12 ms is never as tall as 31, and a distance has its own words", async () => {
  const chart = (most) => ({
      w: 320,
      chart: { kind: "bar", unit: "ms", names: ["Mon", "Tue"], parts: [{ name: "Frame", values: [most, most] }] },
    }),
    tall = (html) =>
      [...html.matchAll(/<rect x="[^"]*" y="[^"]*" width="[^"]*" height="([\d.]+)" rx/g)].map(([, n]) => Number(n));
  const [before, , after] = tall(pageHtml({ title: "T", rows: [[chart(30), chart(12)]] }));
  assert.ok(Math.abs(after / before - 0.4) < 0.03, `${after} of ${before}`);
  const own = chart(12);
  own.chart.scale = { low: 0, high: 12 };
  const [, , alone] = tall(pageHtml({ title: "T", rows: [[chart(30), own]] }));
  assert.ok(alone > 0.9 * before, "one with its own scale keeps it");
  const bare = [30, 3000].map(chart);
  for (const one of bare) delete one.chart.unit;
  const [low, , high] = tall(pageHtml({ title: "T", rows: [bare] }));
  assert.ok(low / high > 0.8, "with no unit they may count different things");
  assert.match(pageHtml({ title: "T", rows: [[box({ measure: [["across", 1, 1, 50, "120 m"]] })]] }), /120 m/);
});

test("on a phone a wide chart is laid out for the page, and a map's own labels are words enough", async () => {
  const wide = { w: 1040, chart: { kind: "bar", names: ["Mon", "Tue"], parts: [{ name: "Frame", values: [3, 4] }] } },
    at = (page) =>
      Number(/class="view[^>]*style="width:(\d+)px/.exec(pageHtml({ title: "T", rows: [[wide]] }, { page }))[1]);
  assert.deepEqual([at(PAGE), at(560)], [1040, 480]);
  const big = await drawPicture(
    await spec("big", { rows: [[{ html: "<p>Map</p>", w: 1000, h: 300 }]] }),
    path.join(dir, "big.png"),
  );
  await clear(big.checks);
  const map = (more) => ({ rows: [[{ img: "big.png", cap: "From above", ...more }]] }),
    said = async (name, more) => {
      const { warnings, checks } = await drawPicture(await spec(name, map(more)), path.join(dir, `${name}.png`));
      await clear(checks);
      return warnings.some((one) => one.includes("can't be read"));
    };
  assert.deepEqual([await said("bare", {}), await said("named", { labels: [["Well", 900, 300]] })], [true, false]);
});
