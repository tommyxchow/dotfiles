import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { SERIFS } from "./shared/serifs.js";
import { tcLayout } from "./make-layout.mjs";

// The shape of Herdr 0.1.20's layouts/main.json, trimmed to the nodes the script
// touches and the ones around them.
function main() {
  return {
    id: "root",
    type: "row",
    options: { space_marks: { kind: "choice", default: "dot" } },
    background: "sidebar",
    children: [
      {
        id: "sidebar",
        type: "column",
        size: 268,
        children: [
          { id: "sidebar-top", content: { mod: "sheet-side", props: { part: "top" } } },
          {
            id: "sidebar-lists",
            type: "column",
            children: [
              { id: "spaces", content: { mod: "sheet-side", props: { part: "spaces" } } },
              { id: "agents", content: { mod: "sheet-side", props: { part: "agents" } } },
            ],
          },
          { id: "sidebar-footer", content: { mod: "sheet-side", props: { part: "foot" } } },
        ],
      },
      {
        id: "work",
        type: "column",
        children: [
          { id: "tabs", content: { mod: "sheet-tabs" } },
          { id: "main", content: { kind: "workspace" } },
          {
            id: "panel-body",
            type: "stack",
            children: [
              { id: "files", content: { mod: "files", props: { bare: true } } },
              { id: "changes", content: { mod: "changes", props: { bare: true } } },
            ],
          },
        ],
      },
    ],
  };
}

const at = (layout, ...path) => path.reduce((node, i) => node.children[i], layout);

test("the sidebar's top, spaces and agents parts move to tc-side, and its foot stays on Herdr's", () => {
  const tc = tcLayout(main(), "0.1.20");

  assert.deepEqual(at(tc, 0, 0).content, { mod: "tc-side", props: { part: "top" } });
  assert.deepEqual(at(tc, 0, 3, 0).content, { mod: "tc-side", props: { part: "spaces" } });
  assert.deepEqual(at(tc, 0, 3, 1).content, { mod: "tc-side", props: { part: "agents" } });
  assert.deepEqual(at(tc, 0, 4).content, { mod: "sheet-side", props: { part: "foot" } });
});

test("macOS's own window buttons start in line with the headings under them, on the line of the search box", () => {
  const tc = tcLayout({ ...main(), traffic_lights: [12, 16] }, "0.1.20");
  const [x, y] = tc.traffic_lights;
  assert.deepEqual([x + 1, y + 16 / 2], [16, 28.5], "drawn 1 in, and 16 tall");
});

test("the strip over each terminal is ours, and the rest of what shows a tab stays", () => {
  const from = main();
  at(from, 1, 1).content = { kind: "workspace", pane: { gap: 1, header: { size: 30, content: { mod: "sheet-pane" } } } };
  assert.deepEqual(at(tcLayout(from, "0.1.20"), 1, 1).content, { kind: "workspace", pane: { gap: 1, header: { size: 30, content: { mod: "tc-pane" } } } });
});

test("a right-click in a terminal opens our menu", () => {
  assert.equal(tcLayout(main(), "0.1.20").terminal_menu, "tc-menu");
});

test("Spaces can shrink to its heading, and Agents keeps Herdr's own floor", () => {
  const from = main();
  for (const part of from.children[0].children[1].children) part.min = 90;
  const tc = tcLayout(from, "0.1.20");

  assert.equal(at(tc, 0, 3, 0).min, 42);
  assert.equal(at(tc, 0, 3, 1).min, 90);
});

test("the line of pages sits right under the sidebar's search box, then Inbox, each once", () => {
  const tc = tcLayout(main(), "0.1.20");

  assert.deepEqual(at(tc, 0).children.map((n) => n.id), ["sidebar-top", "pages", "inbox", "sidebar-lists", "sidebar-footer"]);
  assert.deepEqual(at(tc, 0, 1).content, { mod: "tc-docs", props: { part: "row" } });
  assert.deepEqual(at(tc, 0, 2).content, { mod: "tc-side", props: { part: "inbox" } });
});

test("where the pages open is a choice in Settings > Look, a tab of its own at first", () => {
  const { docs_open: open } = tcLayout(main(), "0.1.20").options;

  assert.equal(open.default, "tab");
  assert.deepEqual(open.choices.map((c) => c.value), ["tab", "below", "beside"]);
});

test("what a doc is set in is Sans or Serif in Settings > Look, Sans at first, with the files and licences there", () => {
  const { docs_font: font } = tcLayout(main(), "0.1.20").options;

  assert.equal(font.default, "allo");
  assert.deepEqual(font.choices, [{ value: "allo", label: "Sans" }, { value: "libron", label: "Serif" }], "the values are the ones people have saved");
  const allo = readdirSync(new URL("../fonts/allo-tt/", import.meta.url));
  for (const name of ["Regular", "Medium", "SemiBold", "Bold", "Italic", "BoldItalic"]) assert.ok(allo.includes(`AlloTT-${name}.ttf`), name);
  assert.ok(allo.includes("OFL.txt"));
});

test("which serif Serif means is a second choice under it, Libron at first, and each one ships in four styles with its license", () => {
  const { options } = tcLayout(main(), "0.1.20"), { docs_serif: serif } = options, names = Object.keys(options);

  assert.equal(names.indexOf("docs_serif"), names.indexOf("docs_font") + 1);
  assert.equal(serif.default, "libron", "so nothing changes until another is picked");
  assert.deepEqual(serif.choices, SERIFS.map(({ value, label }) => ({ value, label })));
  assert.ok(serif.choices.length >= 2 && serif.choices.length <= 6, "as many as Herdr's Settings takes");
  for (const { family, folder } of SERIFS) {
    const dir = new URL(`../fonts/${folder}/`, import.meta.url), files = readdirSync(dir);
    for (const style of ["Regular", "Bold", "Italic", "BoldItalic"]) {
      const file = files.find((name) => name.endsWith(`-${style}.ttf`));
      assert.ok(file, `${folder} ${style}`);
      // Windows' names in a font are UTF-16 with the big end first.
      assert.ok(readFileSync(new URL(file, dir)).includes(Buffer.from(family, "utf16le").swap16()), `${file} is named ${family}`);
    }
    assert.ok(files.includes("OFL.txt"), folder);
  }
});

test("a doc's path clicked in a terminal goes to tc-docs first, then to whatever main listed", () => {
  assert.deepEqual(tcLayout(main(), "0.1.20").link_handlers, ["tc-docs"]);
  assert.deepEqual(tcLayout({ ...main(), link_handlers: ["viewer"] }, "0.1.20").link_handlers, ["tc-docs", "viewer"]);
});

test("the panels move to tc-files and tc-changes and stay bare", () => {
  const tc = tcLayout(main(), "0.1.20");

  assert.deepEqual(at(tc, 1, 2, 0).content, { mod: "tc-files", props: { bare: true } });
  assert.deepEqual(at(tc, 1, 2, 1).content, { mod: "tc-changes", props: { bare: true } });
});

test("the row of tabs moves to tc-tabs", () => {
  assert.deepEqual(at(tcLayout(main(), "0.1.20"), 1, 0), { id: "tabs", content: { mod: "tc-tabs" } });
});

test("everything else is main's own, so saved sizes and Look choices keep applying", () => {
  const tc = tcLayout(main(), "0.1.20");

  assert.equal(tc.id, "root");
  assert.equal(at(tc, 0).size, 268);
  assert.deepEqual(tc.options.space_marks, { kind: "choice", default: "dot" });
  assert.deepEqual(at(tc, 1, 1).content, { kind: "workspace" });
  assert.deepEqual(tc.cloned_from, { name: "main", version: "0.1.20" });
});

test("Herdr's interface is set in Allo, the font the installer copies into the home's fonts/", () => {
  const tc = tcLayout(main(), "0.1.20");

  assert.equal(tc.ui_font, "Allo TT");
  assert.equal(tc.font, undefined, "the terminals keep settings.json's font");
  assert.ok(readdirSync(new URL("../fonts/allo-tt/", import.meta.url)).includes("AlloTT-Regular.ttf"));
});

test("the layout names every font file the installer copies, so adding one changes it and an open window loads it", () => {
  const files = ["allo-tt", ...SERIFS.map((serif) => serif.folder)].flatMap((family) => readdirSync(new URL(`../fonts/${family}/`, import.meta.url))).filter((name) => /\.(ttf|otf)$/.test(name));

  assert.deepEqual([...tcLayout(main(), "0.1.20").tc_fonts].sort(), files.sort());
  assert.ok(files.includes("AlloTTTabular-Regular.ttf"));
});

test("building again from the same main gives the same layout, so a rerun writes nothing", () => {
  assert.deepEqual(tcLayout(main(), "0.1.20"), tcLayout(main(), "0.1.20"));
});
