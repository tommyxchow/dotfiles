import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { find, loadMod, style } from "../test/fake-host.mjs";

// Where the links are words in a sentence, which have no arrow of their own.
const PROSE = ["mods/tc-docs/main.js"];

test("what opens an address does it through outward.js, and draws its arrow", () => {
  const cwd = fileURLToPath(new URL("..", import.meta.url));
  for (const file of globSync(["mods/*/*.js", "shared/*.js"], { cwd }).map((path) => path.replace(/\\/g, "/"))) {
    if (["shared/outward.js", "shared/row-views.js"].includes(file)) continue;
    const code = readFileSync(`${cwd}/${file}`, "utf8");
    assert.doesNotMatch(code, /\.open_url\(/, `${file} opens an address itself: use openOut from outward.js`);
    if (/\bopenOut\(/.test(code) && !PROSE.includes(file) && file !== "shared/work-rows.js")
      assert.match(code, /outArrow\(t|out: /, `${file} leaves the app with no arrow: use outArrow from outward.js`);
  }
});

test("the web, a folder and a file only its program shows are out, and a path that's only copied isn't", async () => {
  const { isOut } = await loadMod("../shared/outward.js");
  for (const link of ["https://a.b/c", "C:/a/b/", "~/a.pdf#page=3", "/a/film.mp4"]) assert.ok(isOut(link), link);
  for (const link of ["C:/a/b.md", "~/run.ps1", "src/", "a.pdf", null]) assert.ok(!isOut(link), String(link));
});

test("in a row, what leaves the app stands at the far end, and a kind that's alone stays where it is", async () => {
  const { outAtEnd } = await loadMod("../shared/outward.js"),
    { div } = await import("gpui-kit");
  const one = (id) => div().id(id);
  const row = outAtEnd([one("report"), one("reply")], [one("commit")], 14);
  assert.equal(row.length, 3);
  assert.ok(style(row[2], "ml_auto") !== undefined && find(row[2], "commit"), "the commit is pushed to the end");
  // Three issues and a commit are wider than a card, so they go on under each other and never past its edge.
  assert.equal(style(row[2], "flex_none"), undefined, "it can shrink");
  assert.ok(style(row[2], "flex_wrap") !== undefined && style(row[2], "justify_end") !== undefined);
  const alone = one("commit");
  assert.deepEqual(outAtEnd([], [alone], 14), [alone]);
  assert.deepEqual(outAtEnd([alone], [], 14), [alone]);
});
