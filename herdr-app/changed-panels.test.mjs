// Tests for changed-panels.mjs. Run: node --test herdr-app/changed-panels.test.mjs
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { changedPages, changedPanels, layoutVersion } from "./changed-panels.mjs";
import { tempFolder } from "./test/temp-folder.mjs";

test("a change reaches the panels that draw with it, through shared files too, and only the pages it's about", () => {
  const root = tempFolder("panels"),
    put = (file, text) => {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), text);
    };
  for (const mod of ["a", "b"]) put(`mods/${mod}/mod.json`, "{}");
  put("mods/a/main.js", 'import "./home-page.js";\nimport "./pen.js";\nimport "./shared/one.js";\n');
  put("mods/a/home-page.js", 'import "./shared/two.js";\nimport "./figures.js";\n');
  put("mods/a/figures.js", "");
  put("mods/a/pen.js", 'import "./shared/two.js";\n');
  put("mods/b/main.js", 'import "./shared/one.js";\n');
  put("shared/one.js", 'import "./deep.js";\n');
  for (const file of ["shared/deep.js", "shared/two.js", "shared/unused.js"]) put(file, "");
  assert.deepEqual(changedPanels(["shared/deep.js"], root), ["a", "b"]);
  assert.deepEqual(changedPanels(["shared/two.js"], root), ["a"]);
  assert.deepEqual(changedPanels(["shared/unused.js", "mods/b/main.test.mjs", "try.sh"], root), []);
  put("make-layout.mjs", 'import { LINE } from "./shared/two.js";\n');
  assert.deepEqual(
    [["make-layout.mjs"], ["shared/two.js"], ["shared/one.js", "make-layout.test.mjs"]].map((files) =>
      Boolean(layoutVersion(files, root)),
    ),
    [true, true, false],
    "the layout goes by what makes it",
  );
  const version = () => layoutVersion(["make-layout.mjs"], root),
    first = version();
  put("make-layout.mjs", 'import { LINE } from "./shared/two.js";\nexport const gap = 8;');
  const second = version();
  assert.notEqual(second, first, "a second edit to the layout alone reaches an open window");
  put("shared/two.js", "export const LINE = 2;");
  assert.notEqual(version(), second, "so does a change to a layout input");
  assert.equal(layoutVersion([], root), null, "reverting the layout restores the installed one");
  const pages = { home: /\/home-/, marks: /\/pen\./ },
    about = (...files) => changedPages("a", files, pages, root);
  assert.deepEqual(about("mods/a/figures.js"), ["home"], "drawn only through that page's own file");
  assert.deepEqual(about("shared/one.js"), ["home", "marks", "rest"]);
  assert.deepEqual(about("shared/unused.js"), []);
});
