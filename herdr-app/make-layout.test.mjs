import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { tcLayout } from "./make-layout.mjs";

// The shape of Herdr 0.1.20's layouts/main.json, trimmed to the nodes the script
// touches and the ones around them.
function main() {
  return {
    id: "root",
    type: "row",
    options: [{ id: "space_marks", kind: "choice", default: "dot" }],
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

test("the sidebar's spaces and agents parts move to tc-side, top and foot stay on Herdr's", () => {
  const tc = tcLayout(main(), "0.1.20");

  assert.deepEqual(at(tc, 0, 0).content, { mod: "sheet-side", props: { part: "top" } });
  assert.deepEqual(at(tc, 0, 1, 0).content, { mod: "tc-side", props: { part: "spaces" } });
  assert.deepEqual(at(tc, 0, 1, 1).content, { mod: "tc-side", props: { part: "agents" } });
  assert.deepEqual(at(tc, 0, 2).content, { mod: "sheet-side", props: { part: "foot" } });
});

test("the panels move to tc-files and tc-changes and stay bare", () => {
  const tc = tcLayout(main(), "0.1.20");

  assert.deepEqual(at(tc, 1, 2, 0).content, { mod: "tc-files", props: { bare: true } });
  assert.deepEqual(at(tc, 1, 2, 1).content, { mod: "tc-changes", props: { bare: true } });
});

test("everything else is main's own, so saved sizes and Look choices keep applying", () => {
  const tc = tcLayout(main(), "0.1.20");

  assert.equal(tc.id, "root");
  assert.equal(at(tc, 0).size, 268);
  assert.deepEqual(tc.options, [{ id: "space_marks", kind: "choice", default: "dot" }]);
  assert.deepEqual(at(tc, 1, 0).content, { mod: "sheet-tabs" });
  assert.deepEqual(at(tc, 1, 1).content, { kind: "workspace" });
  assert.deepEqual(tc.cloned_from, { name: "main", version: "0.1.20" });
});

test("the mods draw in Allo, the font the installer copies into the home's fonts/", () => {
  const tc = tcLayout(main(), "0.1.20");

  assert.equal(tc.ui_font, "Allo");
  assert.equal(tc.font, undefined, "the terminals keep settings.json's font");
  assert.ok(readdirSync(new URL("../fonts/allo/", import.meta.url)).includes("Allo-Regular.otf"));
});

test("building again from the same main gives the same layout, so a rerun writes nothing", () => {
  assert.deepEqual(tcLayout(main(), "0.1.20"), tcLayout(main(), "0.1.20"));
});
