// The Kitchen sink's page: what makes a section out of date, and what the page says after a drawing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { isLightCopy } from "./shared/markdown.js";
import { decodePng, encodePng } from "./settle.mjs";
import { inWindows, touched } from "./kitchen-sink.mjs";
import {
  alike,
  isSaid,
  pageIn,
  pageText,
  placesIn,
  redrawn,
  savePage,
  sectionHashes,
  staleIn,
  framed,
} from "./kitchen-page.mjs";
import { tempFolder } from "./test/temp-folder.mjs";
import { PATIENCE } from "./test/patience.mjs";

const room = (t) => {
  const dir = tempFolder("kitchen-page-");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const app = (dir, files) => {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, "app", name)), { recursive: true });
    writeFileSync(join(dir, "app", name), text);
  }
  return join(dir, "app");
};
const section = (name, id, uses) => `const ${name} = {\n  id: "${id}",\n  parts: [${uses}],\n};\n`;
const APP = {
  "parts/tc-parts/sections.js": `import { button } from "./shared/buttons.js";\nimport Files from "./files/main.js";\n${section("A", "buttons", "button")}${section("B", "files", "Files")}`,
  "parts/tc-parts/pages.js": `import Files from "./files/main.js";
import Tabs from "./tabs/main.js";
const page = (Panel) => [Panel];
const tall = 1,
  files = () => page(Files);
// A row of them.
const { tabs } = { tabs: () => page(Tabs) };
${section("C", "files-page", "files()")}${section("D", "tabs-page", "tabs()")}`,
  "mods/tc-tabs/main.js": "",
  "shared/buttons.js": `import { look } from "./look.js";\n`,
  "shared/look.js": "export const look = 1;\n",
  "mods/tc-files/main.js": `import { tree } from "./tree.js";\n`,
  "mods/tc-files/tree.js": `import { look } from "./shared/look.js";\n`,
  "themes/ink.json": "{}\n",
};

test("with none asked for it draws what the branch's changes touch, saved or not, and Git's silence means all", (t) => {
  const root = room(t),
    kept = join(root, "kept.json"),
    git = (...args) => spawnSync("git", ["-C", root, "-c", "user.name=a", "-c", "user.email=a@b.c", ...args]),
    write = (name, text) => writeFileSync(join(root, "herdr-app", name), text);
  cpSync(app(root, APP), join(root, "herdr-app"), { recursive: true });
  mkdirSync(join(root, "fonts"));
  writeFileSync(join(root, "fonts/a.txt"), "");
  assert.equal(touched(root, kept), null);
  for (const args of [
    ["init", "-q"],
    ["add", "herdr-app", "fonts"],
    ["commit", "-qm", "a"],
    ["update-ref", "refs/remotes/origin/main", "HEAD"],
  ])
    git(...args);
  assert.deepEqual(touched(root, kept), []);
  write("mods/tc-files/tree.js", "export const tree = 2;\n");
  assert.deepEqual(touched(root, kept).sort(), ["files", "files-page"]);
  git("commit", "-qam", "b");
  assert.deepEqual(touched(root, kept).sort(), ["files", "files-page"]);
});

test("only the sections that draw with a changed file are out of date", (t) => {
  const at = app(room(t), APP),
    was = sectionHashes(at),
    after = (file, text) => {
      app(dirname(at), { [file]: text });
      const now = staleIn({ sections: was }, sectionHashes(at));
      app(dirname(at), { [file]: APP[file] });
      return now.sort();
    };
  assert.deepEqual(Object.keys(was).sort(), ["buttons", "files", "files-page", "tabs-page"]);
  assert.deepEqual(staleIn({ sections: was }, sectionHashes(at)), []);
  assert.deepEqual(
    after("mods/tc-files/tree.js", "export const tree = 2;\n"),
    ["files", "files-page"],
    "two files away",
  );
  assert.deepEqual(after("shared/buttons.js", "export const button = 2;\n"), ["buttons"]);
  assert.deepEqual(after("shared/look.js", "export const look = 2;\n"), ["buttons", "files", "files-page"]);
  assert.deepEqual(after("themes/ink.json", '{ "a": 1 }'), ["buttons", "files", "files-page", "tabs-page"]);
  const windows = Object.fromEntries(Object.entries(APP).map(([file, text]) => [file, text.replaceAll("\n", "\r\n")]));
  assert.deepEqual(sectionHashes(app(room(t), windows)), was, "another checkout, with Windows line ends");
  assert.deepEqual(after("mods/tc-tabs/main.js", "1;\n"), ["tabs-page"], "one that only another's helper takes");
  const pages = APP["parts/tc-parts/pages.js"];
  assert.deepEqual(after("parts/tc-parts/pages.js", pages.replace("page(Tabs)", "page(Tabs, 2)")), ["tabs-page"]);
  assert.deepEqual(after("parts/tc-parts/pages.js", pages.replace("[Panel]", "[Panel, 2]")), [
    "files-page",
    "tabs-page",
  ]);
  const own = APP["parts/tc-parts/sections.js"].replace("[button]", "[button, 2]");
  assert.deepEqual(after("parts/tc-parts/sections.js", own), ["buttons"], "its own words");
});

test("every section of the real one has a hash of its own", () => {
  const all = Object.values(sectionHashes(import.meta.dirname));
  assert.ok(all.length > 15);
  assert.equal(new Set(all).size, all.length);
});

test("what makes a thing look pointed at counts for every section, and so do this computer's fonts", (t) => {
  const real = room(t);
  for (const name of ["parts", "shared", "mods", "themes", "mock", "stand-ins.mjs", "kitchen-sink.mjs"])
    cpSync(join(import.meta.dirname, name), join(real, name), {
      recursive: true,
      filter: (path) => !path.endsWith(".test.mjs"),
    });
  const was = { sections: sectionHashes(real, "Allo") },
    every = Object.keys(was.sections);
  assert.deepEqual(staleIn(was, sectionHashes(real, "Allo")), []);
  assert.deepEqual(staleIn(was, sectionHashes(real, "Inter")), every);
  writeFileSync(join(real, "parts/probe.js"), "// Nothing looks pointed at.\n");
  assert.deepEqual(staleIn(was, sectionHashes(real, "Allo")), every);
  rmSync(join(real, "shared/motion.js"));
  assert.throws(() => sectionHashes(real), /takes something from .*motion\.js, which isn't there/);
});

const png = (shade) => encodePng({ width: 2, height: 2, data: Buffer.alloc(16, shade) }),
  part = (id, shade, more) => ({
    id,
    name: id.split(": ")[1],
    section: "Buttons",
    not: {},
    dark: png(shade),
    light: png(shade + 1),
    ...more,
  });
const drawing = (drawn, order, at) => ({
  drawn,
  order,
  at,
  hashes: { buttons: String(at) },
  sections: ["buttons"],
  commit: "cf6ea96bd0000",
  repo: "https://github.com/example/shop",
});

test("the page shows what changed first, before and after, and keeps the rest", (t) => {
  const dir = room(t),
    places = placesIn(dir, join(dir, "state")),
    draw = (...given) => {
      const next = redrawn(pageIn(places), drawing(...given), places.folder);
      savePage(next, places);
      return readFileSync(places.doc, "utf8");
    };
  const [a, b] = ["buttons: Icon button", "buttons: Link"],
    noon = new Date(2026, 11, 24, 12, 5).getTime();
  const first = draw(
    [part(a, 10, { not: { over: "it never is", down: "it never is", off: "it can't be" } }), part(b, 20)],
    [a, b],
    noon,
  );
  assert.doesNotMatch(first, /What changed/, "nothing to compare with yet");
  assert.match(
    first,
    /Drawn 12\/24 at 12:05pm, from \[`cf6ea96bd`\]\(https:\/\/github.com\/example\/shop\/commit\/cf6ea96bd0000\)/,
  );
  assert.match(first, /Left out: pointed at and pressed, since it never is; switched off, since it can't be\./);
  const old = pageIn(places).parts[a].picture;

  const second = draw([part(a, 90), part(b, 20)], [a, b], noon + 60_000);
  const now = pageIn(places).parts[a].picture;
  assert.deepEqual(pageIn(places).changed, [{ id: a, was: old }]);
  assert.ok(second.indexOf("## What changed") < second.indexOf("## Buttons"));
  assert.ok(
    second.includes(`![Before](${places.folder}/${old}.png)`) &&
      second.includes(`![After](${places.folder}/${now}.png)`),
  );
  for (const name of [old, now])
    assert.ok(isLightCopy(readFileSync(join(places.folder, `${name}-light.png`))), "Docs finds its light copy");

  assert.equal(pageIn(places).sections.buttons, String(noon + 60_000));
  const third = draw([part(a, 92), part(b, 20)], [a, b], noon + 120_000);
  assert.match(third, /## What changed/, "the last change stays up");
  assert.equal(pageIn(places).parts[a].picture, now, "a shade off is no change");
  draw([part(b, 140)], [b], noon + 180_000);
  assert.ok(!existsSync(join(places.folder, `${old}.png`)), "a picture nothing shows goes");
  assert.doesNotMatch(readFileSync(places.doc, "utf8"), /Icon button/, "and so does a part that's gone");
  assert.equal(readdirSync(places.folder).filter((file) => file.endsWith(".png")).length, 4);
});

test("a long list of changes names the ones past what it draws", () => {
  const ids = Array.from({ length: 14 }, (_, i) => `buttons: Part ${i + 1}`);
  const text = pageText(
    {
      at: 0,
      order: ids,
      past: { at: 0 },
      parts: Object.fromEntries(ids.map((id) => [id, { name: id.slice(9), section: "Buttons", picture: "p" }])),
      changed: ids.map((id) => ({ id, was: "o" })),
    },
    "C:/pictures",
  );
  assert.match(text, /^14 parts look different/m);
  assert.equal(text.match(/!\[Before\]/g).length, 12);
  assert.match(text, /Also changed: Part 13 in Buttons, Part 14 in Buttons\./);
});

test("what's different is in a frame, unless that's most of it", () => {
  const plain = () => ({ width: 100, height: 60, data: Buffer.alloc(100 * 60 * 4, 250) }),
    was = plain(),
    now = plain();
  for (let y = 24; y < 32; y++) now.data.fill(20, (y * 100 + 40) * 4, (y * 100 + 48) * 4);
  const [a, b] = [was, now].map(encodePng),
    at = ({ data }, x, y) => data[(y * 100 + x) * 4 + 2],
    out = decodePng(framed(a, b, "light"));
  assert.deepEqual([at(out, 37, 28), at(out, 50, 28), at(out, 44, 21), at(out, 44, 34)], [0xa6, 0xa6, 0xa6, 0xa6]);
  assert.deepEqual([at(out, 44, 28), at(out, 70, 28), at(out, 34, 28)], [20, 250, 250], "nothing else is touched");
  assert.equal(framed(a, a, "light"), null);
  const faint = plain();
  faint.data.fill(240, 0, 16);
  assert.equal(at(decodePng(framed(a, encodePng(faint), "light")), 9, 4), 0xa6, "a faint one alone is framed");
  for (let x = 0; x < 4; x++) now.data.fill(240, x * 4, x * 4 + 4);
  assert.equal(at(decodePng(framed(a, encodePng(now), "light")), 9, 4), 250, "and left out beside a clear one");
  assert.equal(framed(a, encodePng({ ...plain(), data: Buffer.alloc(100 * 60 * 4, 9) }), "light"), null);
  assert.equal(framed(a, encodePng({ width: 50, height: 60, data: Buffer.alloc(50 * 60 * 4, 9) }), "light"), null);
});

test("a picture that's gone is drawn again, and a page with none yet says why", (t) => {
  const dir = room(t),
    places = placesIn(join(dir, "home"), join(dir, "state")),
    hashes = { buttons: "1", rows: "1" },
    one = (id, shade) => ({ id, name: id, section: id, dark: png(shade), light: png(shade + 1) }),
    order = ["buttons: One", "rows: Two"],
    drawn = [one(order[0], 1), one(order[1], 90)],
    page = redrawn(pageIn(places), { drawn, order, hashes, sections: ["buttons", "rows"], at: 0 }, places.folder);
  savePage(page, places);
  assert.deepEqual(staleIn(page, hashes, places), []);
  rmSync(join(places.folder, `${page.parts[order[1]].picture}-light.png`));
  assert.deepEqual(staleIn(page, hashes, places), ["rows"]);
  rmSync(places.folder, { recursive: true });
  assert.deepEqual(staleIn(page, hashes, places), ["buttons", "rows"]);
  const again = redrawn(page, { drawn: [one(order[1], 95)], order, hashes, sections: ["rows"], at: 1 }, places.folder);
  assert.deepEqual(again.changed, [], "with the old one gone nothing says it's different");
  assert.ok(existsSync(join(places.folder, `${again.parts[order[1]].picture}.png`)));
  const none = pageText(pageIn(places), places.folder, { busy: "A newer one couldn't be drawn: no window." });
  assert.match(none, /^A newer one couldn't be drawn: no window\.$/m);
  assert.doesNotMatch(none, /Drawn|undefined|NaN/);
});

test("a picture counts as changed for one clear dot, and not for the shade an edge comes out in", () => {
  const one = (dots, off) => {
      const data = Buffer.alloc(100 * 60 * 4, 200);
      for (let i = 0; i < dots * 4; i++) data[i] += off;
      return encodePng({ width: 100, height: 60, data });
    },
    was = one(0, 0),
    same = (dots, off) => alike(was, one(dots, off));
  assert.deepEqual([same(6000, 3), same(213, 12), same(150, 40)], [true, true, true]);
  assert.deepEqual([same(1, 50), same(213, 40), same(1200, 12)], [false, false, false]);
});

test("a drawing leaves what a session wrote under Details, and a line about a failed one goes with it", (t) => {
  const dir = room(t),
    places = placesIn(join(dir, "home"), join(dir, "state")),
    page = { ...pageIn(places), at: 0 },
    text = () => readFileSync(places.doc, "utf8");
  savePage(page, places);
  assert.ok(isSaid(page, places));
  writeFileSync(places.doc, `${text()}\n## Details\n\n### How it works\n\nBy itself.\n`);
  assert.ok(isSaid(page, places));
  savePage(page, places, { busy: "A newer one couldn't be drawn: no window." });
  assert.match(text(), /no window\.\n\n## Details\n\n### How it works\n\nBy itself\.\n$/);
  assert.ok(!isSaid(page, places));
  savePage(page, places);
  assert.doesNotMatch(text(), /no window/);
  assert.equal(text().match(/By itself\./g).length, 1);
  assert.ok(isSaid(page, places));
});

test("what someone wrote by hand is never lost, whatever its heading and wherever it is", (t) => {
  const dir = room(t),
    places = placesIn(join(dir, "home"), join(dir, "state")),
    page = { ...pageIn(places), at: 0 },
    text = () => readFileSync(places.doc, "utf8"),
    save = () => (savePage(page, places), text());
  mkdirSync(dirname(places.doc), { recursive: true });
  const theirs = "# The board\n\nVerdict: needs you: pick one\n\n## 12. Which red?\n\n- **a. This.**\n- **b. That.**\n";
  writeFileSync(places.doc, theirs);
  const first = save();
  assert.ok(first.startsWith("# Kitchen sink\n") && first.endsWith(`## Details\n\n### Kept from above\n\n${theirs}`));
  assert.equal(save(), first, "and only once");
  for (const heading of ["## Details ", "## details", "##  Details"]) {
    writeFileSync(places.doc, first.replace("## Details", heading));
    assert.ok(save().includes(`${heading}\n\n### Kept from above`), JSON.stringify(heading));
  }
  writeFileSync(places.doc, first.replace("## Details", "## More"));
  assert.match(save(), /## Details\n\n### Kept from above\n\n## More\n\n### Kept from above\n\n# The board/);
  writeFileSync(places.doc, first.replace("## Where it stands", "**What changed:** The tabs.\n\n## Where it stands"));
  const last = save();
  assert.ok(last.indexOf("**What changed:** The tabs.") > last.indexOf("## Details"));
  assert.ok(last.includes("- **b. That.**"));
});

test("a page that can't tell what's new says so in the doc, since Docs shows nothing a script prints", (t) => {
  const dir = room(t),
    env = {
      ...process.env,
      HOME: dir,
      USERPROFILE: dir,
      XDG_STATE_HOME: join(dir, "state"),
      TRY_SOURCE_HOME: join(dir, "herdr"),
    };
  mkdirSync(env.TRY_SOURCE_HOME);
  writeFileSync(join(env.TRY_SOURCE_HOME, "settings.json"), "{ half");
  const { status } = spawnSync(process.execPath, [join(import.meta.dirname, "kitchen-sink.mjs"), "--page"], {
    env,
    timeout: PATIENCE,
  });
  assert.equal(status, 1);
  assert.match(readFileSync(placesIn(dir, env.XDG_STATE_HOME).doc, "utf8"), /^A newer one couldn't be drawn: .*JSON/m);
});

test("a run draws the big pages in windows of their own, as GitHub's computers have them", () => {
  assert.deepEqual(inWindows(["sidebar", "home-page", "docs-page", "buttons", "colors"]), [
    ["sidebar"],
    ["home-page"],
    ["docs-page"],
    ["buttons", "colors"],
  ]);
  const flow = readFileSync(join(import.meta.dirname, "../.github/workflows/empty-room.yml"), "utf8"),
    onGitHub = [...flow.matchAll(/sections: ([\w -]+) \}/g)].map(([, its]) => its.split(" "));
  assert.ok(onGitHub.length > 5);
  for (const its of onGitHub) assert.deepEqual(inWindows(its), [its]);
});
