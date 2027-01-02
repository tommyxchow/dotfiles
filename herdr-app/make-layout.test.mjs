import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { tcLayout } from "./make-layout.mjs";
import { main } from "./test/herdr-layout.mjs";
import { tempFolder } from "./test/temp-folder.mjs";

const at = (layout, ...path) => path.reduce((node, i) => node.children[i], layout);

test("the native edge stops at the folded width and keeps the layout's maximum", () => {
  const layout = main();
  Object.assign(at(layout, 0), { min: 44, max: 480 });
  const sidebar = at(tcLayout(layout, "0.1.20"), 0);
  assert.equal(sidebar.min, process.platform === "darwin" ? 84 : 48);
  assert.equal(sidebar.max, 480);
});

test("the sidebar's top and its lists move to tc-side, the lists as one block, and so does its foot", () => {
  const tc = tcLayout(main(), "0.1.20");

  assert.deepEqual(at(tc, 0, 0).content, { mod: "tc-side", props: { part: "top" } });
  assert.deepEqual(
    [at(tc, 0, 2).content, at(tc, 0, 2).children, at(tc, 0, 2).divider],
    [{ mod: "tc-side", props: { part: "lists" } }, undefined, undefined],
  );
  assert.deepEqual(at(tc, 0, 3).content, { mod: "tc-side", props: { part: "foot" } });
});

test("the Inbox starts at the top edge of the pane beside it, however tall Herdr's rows are", () => {
  for (const [side, tabs] of [
    [46, 46],
    [46, 40],
  ]) {
    const from = main();
    at(from, 0, 0).size = { px: side };
    at(from, 1, 0).size = { px: tabs };
    const tc = tcLayout(from, "0.1.20");
    const [top, pages] = at(tc, 0).children;
    assert.deepEqual([top.id, pages.id], ["sidebar-top", "pages"]);
    assert.equal(top.size.px + pages.size.px, at(tc, 1, 0).size.px);
  }
});

test("the sheet, side panel and panes are cards in the frame even with no gap preset", () => {
  const from = main(),
    look = (id, node = tcLayout(from, "0.1.20")) =>
      node.id === id ? node : (node.children ?? []).map((child) => look(id, child)).find(Boolean);
  at(from, 1).children.push(
    { id: "sheet", corners: { radii: [11, 11, 11, 11], outside: "chrome" } },
    { id: "sheet-right-margin", size: { px: 8 } },
    { id: "work-bottom", size: { px: 8 } },
  );
  at(from, 1).children.push({ id: "panel" });
  delete from.options;
  assert.equal(tcLayout(from, "0.1.20").divider, null);
  assert.deepEqual(
    [
      look("sheet").corners,
      look("sheet").gap,
      look("sheet").divider,
      look("sheet-right-margin").hidden,
      look("work-bottom").hidden,
    ],
    [null, 8, null, false, false],
  );
  assert.equal(look("main").background, "canvas");
  assert.deepEqual(look("panel").corners, { radii: [0, 0, 13, 13], outside: "canvas" });
});

test("the terminal strip keeps its content and the pane has the theme's edge", () => {
  const from = main();
  at(from, 1, 1).content = {
    kind: "workspace",
    pane: { gap: 1, focus: { width: 1, color: "accent" }, header: { size: 30, content: { mod: "sheet-pane" } } },
  };
  assert.deepEqual(at(tcLayout(from, "0.1.20"), 1, 1).content, {
    kind: "workspace",
    pane: {
      gap: 8,
      corners: { radii: [0, 0, 13, 13], outside: "canvas" },
      border: { width: 1, color: "pane_edge" },
      focus: { width: 1, color: "pane_edge" },
      veil: 0.12,
      lone: false,
      header: { size: 30, height: 32, content: { mod: "tc-pane" } },
    },
  });
});

test("a session alone in its tab has only the tab over it, though Herdr's own layout has a strip there too", () => {
  const from = main();
  at(from, 1, 1).content = { kind: "workspace", pane: { lone: true, header: { content: { mod: "sheet-pane" } } } };
  assert.equal(at(tcLayout(from, "0.1.20"), 1, 1).content.pane.lone, false);
});

test("a right-click in a terminal opens our menu", () => {
  assert.equal(tcLayout(main(), "0.1.20").terminal_menu, "tc-menu");
  assert.deepEqual(
    tcLayout({ ...main(), terminal_padding: [6, 18] }, "0.1.20").terminal_padding,
    [16, 18],
    "a terminal's words start on the page's line, and as far from the top as Herdr has them",
  );
  assert.equal(tcLayout(main(), "0.1.20").toast, "tc-notice");
});

test("a doc's path clicked in a terminal goes to tc-docs first, then to whatever main listed", () => {
  assert.deepEqual(tcLayout(main(), "0.1.20").link_handlers, ["tc-docs"]);
  assert.deepEqual(tcLayout({ ...main(), link_handlers: ["viewer"] }, "0.1.20").link_handlers, ["tc-docs", "viewer"]);
});

test("Settings lists the same reading fonts as Docs without a panel switch", async () => {
  const { SERIFS } = await import("./shared/serifs.js");
  const tc = tcLayout(main(), "0.1.20");

  assert.equal(tc.id, "root");
  assert.deepEqual(at(tc, 0).size, { px: 480 }, "wide, unlike main's");
  assert.deepEqual(Object.keys(tc.options), ["reading_font"]);
  assert.deepEqual(tc.options.reading_font.choices, [
    { value: "allo", label: "Sans" },
    ...SERIFS.map(({ value, label }) => ({ value, label })),
  ]);
  assert.equal(tc.options.reading_font.default, "literata");
  for (const { folder } of SERIFS) {
    for (const file of readdirSync(new URL(`../fonts/${folder}/`, import.meta.url))) {
      if (file.endsWith(".ttf")) assert.ok(tc.tc_fonts.includes(file), file);
    }
  }
  assert.deepEqual({ ...at(tc, 1, 1).content, pane: null }, { kind: "workspace", pane: null });
  assert.deepEqual(tc.cloned_from, { name: "main", version: "0.1.20" });
});

test("a computer that has our layout keeps the sidebar's width in it, since a new one there would beat the one you dragged", () => {
  const home = tempFolder("layouts-"),
    from = join(home, "main.json"),
    made = () =>
      execFileSync(process.execPath, [fileURLToPath(new URL("./make-layout.mjs", import.meta.url)), from, "0.1.20"], {
        encoding: "utf8",
      });
  try {
    writeFileSync(from, JSON.stringify(main()));
    const fresh = JSON.parse(made());
    assert.deepEqual(at(fresh, 0).size, { px: 480 });
    at(fresh, 0).size = { px: 268 };
    writeFileSync(join(home, "tc.json"), JSON.stringify(fresh));
    assert.deepEqual(JSON.parse(made()), fresh);
    writeFileSync(join(home, "tc.json"), "{");
    assert.deepEqual(at(JSON.parse(made()), 0).size, at(main(), 0).size, "one that can't be read is made again");
  } finally {
    rmSync(home, { recursive: true });
  }
});

test("an empty serif list leaves Sans and no redundant reading choice in Settings", async () => {
  const { SERIFS } = await import("./shared/serifs.js"),
    all = SERIFS.splice(0);
  try {
    const layout = tcLayout(main(), "0.1.20");
    assert.equal(layout.options.reading_font, undefined);
    assert.ok(layout.tc_fonts.length);
    assert.ok(layout.tc_fonts.every((name) => /^(AlloTT|DepartureMono)/.test(name)));
  } finally {
    SERIFS.push(...all);
  }
});

test("Settings > Look controls both interface and terminal fonts, even if the source layout named them", () => {
  const tc = tcLayout({ ...main(), ui_font: "Old Sans", font: "Old Mono" }, "0.1.20"),
    look =
      "ui_font font font_size font_weight font_weight_bold font_ligatures terminal_line_height terminal_cell_width terminal_scroll_speed minimum_contrast appearance colors";
  assert.deepEqual(
    look.split(" ").filter((key) => key in tc),
    [],
  );
});

test("a part Herdr renamed stops the build and says which panel lost its place", () => {
  const renamed = (from, to) => JSON.parse(JSON.stringify(main()).replaceAll(`"${from}"`, `"${to}"`));
  for (const [from, to, lost] of [
    ["sidebar-top", "sidebar-head", /tc-side \(sidebar-top\), tc-docs \(pages\)\./],
    ["sheet-side", "sheet-bar", /tc-side \(sidebar-top\)/],
    ["sidebar-lists", "lists", /: tc-side \(sidebar-lists\)\./],
    ["foot", "bottom", /: tc-side \(sidebar-footer\)\./],
    ["sheet-tabs", "sheet-strip", /: tc-tabs\./],
    ["changes", "review", /: tc-changes\./],
  ])
    assert.throws(() => tcLayout(renamed(from, to), "9.9.9"), lost, from);
});

test("a previous layout with the old switch keeps the chosen width but cannot restore the switch", () => {
  const before = main();
  at(before, 0).size = { px: 361 };
  const next = tcLayout(main(), "0.1.20", undefined, before);
  assert.deepEqual(at(next, 0).size, { px: 361 });
  assert.equal(next.options.pane_gaps, undefined);
  assert.equal(at(next, 1, 1).content.pane.gap, 8);
});
