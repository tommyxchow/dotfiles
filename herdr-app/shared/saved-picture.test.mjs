// Tests for saved-picture.js, which finds the picture an entry's card has on top. Run: node --test herdr-app/shared/saved-picture.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../test/fake-host.mjs";
import { under } from "../test/under.mjs";

const { picturesOf } = await loadMod("../shared/saved-picture.js"),
  first = (report) => picturesOf(report)[0] ?? null;

test("the picture is the first one the report names, by its path or in its Markdown", () => {
  assert.equal(
    first("It's live. Look at `C:/Users/me/docs/my nav/before-after.png` first, then ~/docs/nav/b.png."),
    "C:/Users/me/docs/my nav/before-after.png",
  );
  assert.equal(first("It's live.\n\n![After](~/docs/nav/after.webp)"), "~/docs/nav/after.webp");
  assert.equal(first("It's live. See C:/a/b.png and C:/c/d.png."), "C:/a/b.png");
  assert.equal(first("See ~/docs/my nav/before.png and ~/docs/my nav/after.png."), "~/docs/my nav/before.png");
  assert.equal(first("It's live. See https://a.test/x.png."), null, "one on the web isn't a file here");
  for (const far of [
    "//host/share/a.png",
    "\\\\host\\share\\a.png",
    "![x](//host/share/a.png)",
    "![x](file://host/a.png)",
  ])
    assert.equal(first(`It's live. See ${far} now.`), null, `${far} would sign in to another machine`);
  for (const words of ["/a b".repeat(5000), "![".repeat(5000), "/a".repeat(5000)])
    under(250, () => first(words), words.slice(0, 20));
});
