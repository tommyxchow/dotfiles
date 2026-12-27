import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

import { noteIn } from "../../../../herdr-app/mods/tc-docs/close-up.mjs";
import { isLightCopy } from "../../../../herdr-app/shared/markdown.js";
import { decodePng } from "../../../../herdr-app/settle.mjs";
import { PAGE, cardRefused, cardSays, drawPicture as drawAlone, spotOf } from "./picture.mjs";
import { launchChrome } from "./walk.mjs";
import { wholeSpot } from "./whole-spot.mjs";
import { ownTemp } from "../../../../herdr-app/test/temp-folder.mjs";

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

test("a picture is written at twice its size, dark and light, each with a check copy at half that", async () => {
  const out = path.join(dir, "plain.png");
  const { light, checks, width, height, warnings } = await drawAlone(await spec("plain"), out);
  assert.deepEqual(warnings, []);
  for (const file of [out, light]) assert.deepEqual(await pngSize(file), [width * 2, height * 2]);
  for (const file of checks) assert.deepEqual(await pngSize(file), [width, height]);
  await clear(checks);
});

test("--check lists only unstamped and missing local pictures with their doc lines", async () => {
  const doc = path.join(dir, "plan.md");
  const check = async (text) => {
    await writeFile(doc, text);
    const script = fileURLToPath(new URL("./picture.mjs", import.meta.url));
    const result = spawnSync(process.execPath, [script, "--check", doc], { encoding: "utf8" });
    assert.equal(result.stderr, "");
    return [result.status, result.stdout.trim()];
  };
  assert.deepEqual(
    await check("![clip](a.mp4) ![](https://example.org/a.png)\n```\n![](example.jpg)\n```\n`![](sample.png)`"),
    [0, ""],
  );
  const out = path.join(dir, "drawn.png");
  const { light, checks } = await drawPicture(await spec("drawn"), out);
  const drawn = [out, light, ...checks].map((file) => `![](${path.relative(dir, file)})`).join("\n");
  assert.deepEqual(await check(drawn), [0, ""]);
  const png = await readFile(out);
  const start = png.indexOf("tEXt") - 4;
  assert.ok(start > 0);
  const raw = Buffer.concat([png.subarray(0, start), png.subarray(start + 12 + png.readUInt32BE(start))]);
  assert.deepEqual(decodePng(raw), decodePng(png));
  await writeFile(path.join(dir, "raw.png"), raw);
  const [status, listed] = await check(`# Report\n\n![](raw.png) ![](lost.JPG)\n${drawn}`);
  assert.equal(status, 1);
  assert.deepEqual(listed.split(/\r?\n/), ["3: raw.png (no stamp)", "3: lost.JPG (missing)"]);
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

test("a photo and a mock-up look the same in both copies, and a light photo that’s there under the light copy’s name is left alone", async () => {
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
      [0x10, 0x0f, 0x0f],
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
