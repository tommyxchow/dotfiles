import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { drawTown, listIn, locked, onBattery } from "./draw-town.mjs";
import { DRAWING, townOf } from "./town.js";
import { tempFolder } from "../../test/temp-folder.mjs";

const now = new Date(2026, 11, 22, 15).getTime(),
  rows = [
    { id: "a", at: now - 60_000, app: "claude" },
    { id: "b", at: now - 7_200_000, app: "opencode" },
  ];
// The script with a browser that hands back made-up pictures, and what it was asked to draw.
function drawer(more = {}) {
  const asked = [],
    closed = [],
    picture = (words) => Buffer.from(words).toString("base64");
  return {
    asked,
    closed,
    memory: async () => 60,
    battery: async () => false,
    launch: async () => ({
      newPage: async () => ({
        cdp: {
          evaluate: async (script) => {
            asked.push(JSON.parse(script.slice(script.lastIndexOf(")({") + 2, -1)));
            return {
              shots: [
                picture("lit"),
                ...(asked.at(-1).twice ? [picture("unlit")] : []),
                ...(asked.at(-1).cut ? [picture("front")] : []),
              ],
              rounds: 64,
              shade: 0.5,
            };
          },
        },
      }),
      close: async () => closed.push(true),
    }),
    ...more,
  };
}
// What it drew for the card, without the sidebar's, which has no words in its sky.
const forCard = ({ asked }) => asked.filter(({ told }) => told.says);
const PETS = `pets-${DRAWING}-dark-day-0.webp`;
const ask = (folder, more = {}) => ({
  folder,
  key: "one",
  theme: "dark",
  now,
  beats: false,
  most: false,
  rows,
  ...more,
});

test("a drawing is kept with what it shows, and once it's there nobody draws it again", async () => {
  const folder = join(tempFolder("town-"), "town"),
    how = drawer();
  assert.equal((await drawTown(ask(folder, { fresh: ["a"] }), how)).drawn, "one");
  const [picture] = listIn(folder);
  assert.deepEqual(
    [
      picture.drawing,
      picture.rows,
      picture.fresh,
      readFileSync(join(folder, picture.file), "utf8"),
      readFileSync(join(folder, picture.before), "utf8"),
    ],
    [DRAWING, rows, ["a"], "lit", "unlit"],
  );
  assert.equal((await drawTown(ask(folder), how)).drawn, "one");
  assert.deepEqual([forCard(how).length, how.closed.length], [1, 1], "and its browser is closed");
  assert.deepEqual(
    readdirSync(folder).sort(),
    ["one-before.webp", "one-front.webp", "one-strip.webp", "one.webp", PETS, "town.json"],
    "with nothing left behind",
  );
});

test("a rocket that flies, or a launch you haven't seen, also gets the town before it and the rocket alone, and the best day's line of light has no rocket", async () => {
  const folder = join(tempFolder("town-"), "town");
  for (const [key, more, parts] of [
    ["up", { beats: true }, ["before", "ready", "rocket"]],
    ["line", { beats: true, most: true }, ["before", "ready"]],
    ["seen", { beats: true, launches: false }, ["before"]],
    ["seen, and it flies", { beats: true, launches: false, flies: true }, ["before", "ready", "rocket"]],
    ["the line was seen", { beats: true, most: true, launches: false, flies: true }, ["before"]],
    ["none", {}, ["before"]],
    ["passed over", { beats: true, fresh: [] }, ["before", "ready", "rocket"]],
  ]) {
    const how = drawer();
    await drawTown(ask(folder, { key, fresh: ["a"], launches: true, ...more }), how);
    const picture = listIn(folder)[0];
    assert.deepEqual(
      ["before", "ready", "rocket"].filter((part) => picture[part] && existsSync(join(folder, picture[part]))),
      parts,
      key,
    );
    assert.equal(readFileSync(join(folder, picture.front), "utf8"), "front");
    // What flies goes behind that, so it's the one without the rocket.
    assert.deepEqual(
      forCard(how)
        .filter(({ cut }) => cut)
        .map(({ told }) => told.burns),
      [more.beats && !parts.includes("rocket") ? 1 : 0],
    );
    if (!picture.ready) continue;
    assert.equal(readFileSync(join(folder, picture.before), "utf8"), "unlit");
    assert.ok(
      forCard(how)
        .slice(1)
        .every(({ shaded }) => shaded === 0.5),
      "all as dark behind the words as the picture",
    );
    assert.deepEqual(
      forCard(how).map(({ told }) => [told.burns, told.alone]),
      [
        [1, 0],
        [0, 0],
        [1, 1],
      ].slice(0, forCard(how).length),
    );
  }
});

test("the sidebar's small town comes with each picture, by itself on a day with nothing yet, and who stands in it is drawn once", async () => {
  const folder = join(tempFolder("town-"), "town"),
    how = drawer();
  assert.equal((await drawTown(ask(folder, { key: "none", rows: [] }), how)).drawn, "none");
  const [empty] = listIn(folder);
  assert.deepEqual([empty.file, empty.strip, empty.pets], [null, "none-strip.webp", PETS]);
  assert.ok(empty.stripHigh > 30);
  assert.equal(how.asked.length, 2);
  await drawTown(ask(folder), how);
  const [picture] = listIn(folder);
  assert.deepEqual([picture.file, picture.strip, picture.pets], ["one.webp", "one-strip.webp", PETS]);
  const { rows, now } = ask(folder);
  assert.equal(picture.stripSpans, townOf({ rows, now, isStrip: true }).spans, "what a narrow sidebar goes by");
  assert.equal(how.asked.length, 4, "the card's and the sidebar's, with the ones who stand there kept from before");
  assert.deepEqual(
    how.asked.filter(({ told }) => !told.says).map(({ told }) => [told.alone, told.melts > 0]),
    [
      [1, false],
      [0, true],
      [0, true],
    ],
    "who stands there is cut out, and the town's own sky ends in the sidebar",
  );
  // Its light goes by the hour in both themes.
  await drawTown(ask(folder, { key: "light", theme: "light", now: now + 7 * 3_600_000 }), how);
  assert.equal(listIn(folder)[0].pets, PETS.replace("dark-day", "light-night"));
  const beams = how.asked.filter(({ told }) => told.alone).map(({ told }) => told.beam[0] > 1);
  assert.deepEqual(beams, [true, false], "by day in the dark theme, and at night in the light one");
});

test("the last empty town is kept however many are drawn after it, for the next morning's first minutes", async () => {
  const folder = join(tempFolder("town-"), "town"),
    how = drawer();
  await drawTown(ask(folder, { key: "none", rows: [] }), how);
  for (const key of ["one", "two", "three", "four", "five", "six"]) await drawTown(ask(folder, { key }), how);
  assert.deepEqual(
    listIn(folder).map(({ key }) => key),
    ["six", "five", "four", "three", "none"],
  );
  assert.ok(existsSync(join(folder, "none-strip.webp")));
});

test("a small town that can't be drawn leaves the card's as it is, and on a day with nothing else it's tried again", async () => {
  const folder = join(tempFolder("town-"), "town");
  for (const [key, its, more] of [
    ["day", rows, { drawn: "day" }],
    ["none", [], { drawn: undefined }],
  ]) {
    const how = drawer(),
      { launch } = how;
    how.launch = async () => {
      const page = await (await launch()).newPage(),
        { evaluate } = page.cdp;
      page.cdp.evaluate = async (script) => {
        const drawn = await evaluate(script);
        return how.asked.at(-1).told.says ? drawn : { fails: "the card was lost" };
      };
      return { newPage: async () => page, close: async () => {} };
    };
    const said = await drawTown(ask(folder, { key, rows: its }), how);
    assert.equal(said.drawn, more.drawn);
    assert.equal(said.lacks ?? said.fails, "the card was lost");
  }
  const kept = listIn(folder);
  assert.deepEqual(
    kept.map(({ key, file, strip, pets }) => [key, file, strip, pets]),
    [["day", "day.webp", null, null]],
  );
});

test("a town whose launch can't be drawn, or takes too long, is kept without one", async () => {
  const folder = join(tempFolder("town-"), "town");
  for (const [key, third] of [
    ["fails", async () => ({ fails: "the card was lost" })],
    ["hangs", () => new Promise(() => {})],
  ]) {
    const how = drawer({ launchMs: 30, stripMs: 30 }),
      { launch } = how;
    how.launch = async () => {
      const page = await (await launch()).newPage(),
        { evaluate } = page.cdp;
      page.cdp.evaluate = (script) => (how.asked.length < 2 ? evaluate(script) : third());
      return { newPage: async () => page, close: async () => {} };
    };
    const said = await drawTown(ask(folder, { key, beats: true, fresh: ["a"], launches: true }), how);
    assert.equal(said.drawn, key);
    assert.ok(said.lacks);
    const [picture] = listIn(folder);
    assert.deepEqual(
      [picture.key, picture.before, picture.ready, picture.rocket, picture.front],
      [key, null, null, null, null],
    );
    assert.equal(readFileSync(join(folder, picture.file), "utf8"), "lit");
  }
});

test("it stays out of the way on battery, while memory is short, and while another window draws", async () => {
  const folder = join(tempFolder("town-"), "town");
  mkdirSync(folder);
  const waits = async (more) => {
    const how = drawer(more),
      said = await drawTown(ask(folder), how);
    assert.equal(how.asked.length, 0);
    return said.waits;
  };
  assert.equal(await waits({ battery: async () => true }), "on battery");
  assert.equal(await waits({ memory: async () => 90 }), "memory is short");
  const done = locked(folder);
  assert.equal(await waits({}), "another window draws it");
  // One that was stopped midway doesn't keep the rest out for good.
  const old = new Date(Date.now() - 10 * 60_000);
  utimesSync(join(folder, "drawing"), old, old);
  assert.equal((await drawTown(ask(folder), drawer())).drawn, "one");
  // And that one, once it goes on after all, leaves the next one's lock alone.
  writeFileSync(join(folder, "drawing"), "another");
  done();
  assert.ok(existsSync(join(folder, "drawing")));
});

test("only the last few pictures stay, and one that goes wrong takes none of them away", async () => {
  const folder = join(tempFolder("town-"), "town");
  for (let i = 0; i < 6; i++) await drawTown(ask(folder, { key: `n${i}`, fresh: ["a"] }), drawer());
  writeFileSync(join(folder, "yours.txt"), "not a picture of its own");
  const kept = listIn(folder).map(({ key }) => key);
  assert.deepEqual(kept, ["n5", "n4", "n3", "n2"]);
  assert.deepEqual([existsSync(join(folder, "n1.webp")), existsSync(join(folder, "n1-before.webp"))], [false, false]);
  const broken = await drawTown(
    ask(folder, { key: "n6" }),
    drawer({ launch: () => Promise.reject(new Error("No Chrome found.")) }),
  );
  assert.equal(broken.fails, "No Chrome found.");
  assert.deepEqual(
    listIn(folder).map(({ key }) => key),
    kept,
  );
  assert.equal((await drawTown(ask(folder, { key: "n6" }), drawer())).drawn, "n6", "and the next one gets its turn");
  assert.ok(existsSync(join(folder, "yours.txt")));
  // A list that broke knows none of the pictures there, and one that was stopped leaves half a file.
  writeFileSync(join(folder, "town.json"), '{"pictures": [');
  writeFileSync(join(folder, "n7.webp.4242"), "half");
  await drawTown(ask(folder, { key: "n8" }), drawer());
  assert.deepEqual(readdirSync(folder).sort(), [
    "n8-front.webp",
    "n8-strip.webp",
    "n8.webp",
    PETS,
    "town.json",
    "yours.txt",
  ]);
});

test("a browser that never answers is closed, and says so", async () => {
  const folder = join(tempFolder("town-"), "town"),
    how = drawer({ deadline: 30 }),
    { launch } = how;
  how.launch = async () => ({ ...(await launch()), newPage: () => new Promise(() => {}) });
  assert.equal((await drawTown(ask(folder), how)).fails, "it took too long");
  assert.deepEqual([how.closed.length, readdirSync(folder)], [1, []]);
});

test("it asks each system for the battery its own way, and one that can't say counts as plugged in", async () => {
  const says = (stdout) => async () => ({ stdout });
  assert.equal(await onBattery("win32", says("Offline\r\n")), true);
  assert.equal(await onBattery("win32", says("Online\r\n")), false);
  assert.equal(await onBattery("darwin", says("Now drawing from 'Battery Power'\n")), true);
  assert.equal(await onBattery("darwin", says("Now drawing from 'AC Power'\n")), false);
  assert.equal(await onBattery("darwin", () => Promise.reject(new Error("no pmset"))), false);
  assert.equal(await onBattery("linux", says("Offline")), false);
});
