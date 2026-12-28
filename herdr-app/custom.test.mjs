import { test } from "node:test";
import assert from "node:assert/strict";
import { HIDES, given, source, understood } from "./custom.mjs";
import { tcLayout } from "./make-layout.mjs";
import { CUSTOM } from "./shared/custom.js";
import { loadMod } from "./test/fake-host.mjs";
import { main } from "./test/herdr-layout.mjs";

const NOTHING = { kinds: [], hide: { sidebar: [], home: [] }, panels: [] };
const read = (it) => understood(it, (mod) => mod === "my-queue");
// Looks at a mod's file as a copy with this custom.js has it.
async function withCustom(custom, path, look) {
  const was = { ...CUSTOM };
  Object.assign(CUSTOM, custom);
  try {
    await look(await loadMod(path));
  } finally {
    Object.assign(CUSTOM, was);
  }
}

test("here nothing is changed, and an empty custom.js changes nothing either", async () => {
  assert.deepEqual(CUSTOM, NOTHING);
  assert.deepEqual(read({}), { custom: NOTHING, problems: [] });
});

test("a kind is found before ours, stands before Note, and takes only docs that match", async () => {
  const { custom, problems } = read({ kinds: [{ name: "Runbook", when: /runbook|post-mortem|on call/gi }] });
  assert.deepEqual(problems, []);
  // As the installer writes it and the panel reads it back.
  const { CUSTOM: back } = await import(`data:text/javascript,${encodeURIComponent(source(custom))}`);
  assert.deepEqual(back, custom);
  const { parseDoc } = await loadMod("tc-docs/docs.js");
  await withCustom(back, "tc-docs/about.js", ({ aboutOf, KINDS }) => {
    const kind = (task, title) => {
      const file = "plan.md";
      return aboutOf({
        ...parseDoc(file, `# ${title}\n\nText.`, 2026),
        path: `/home/docs/${task}/${file}`,
        key: `~/docs/${task}/${file}`,
        task,
        at: 100,
      }).kind.one;
    };
    assert.deepEqual(
      KINDS.slice(-2).map(({ many }) => many),
      ["Runbooks", "Notes"],
    );
    assert.deepEqual(
      [
        kind("restart-runbook", "Restart it"),
        kind("nav", "The nav runbook"),
        kind("post-mortem", "Restart it"),
        kind("on-call", "Restart it"),
        kind("nav", "A shorter menu"),
      ],
      ["Runbook", "Runbook", "Runbook", "Runbook", "Plan"],
    );
  });
});

test("the names it can hide are the ones the sidebar and Home have", async () => {
  const { grouped } = await loadMod("../shared/work-rows.js"),
    work = [{ url: "u", number: 1 }, { url: "u" }, {}];
  assert.deepEqual(HIDES.sidebar, ["reviews", ...grouped(work).map(({ id }) => id), "activity"]);
  const { SECTIONS } = await loadMod("tc-docs/home-page.js"),
    names = [
      ...new Set(
        Object.values(SECTIONS)
          .flat(2)
          .map((part) => part.name),
      ),
    ];
  assert.deepEqual(
    HIDES.home.toSorted(),
    names.filter((name) => !["needs", "agents", "dayLine"].includes(name)).sort(),
  ); // The last goes with "today".
});

test("a section Home hides is in none of its layouts", async () => {
  await withCustom({ hide: { sidebar: [], home: ["usage", "asked"] } }, "tc-docs/home-page.js", ({ SECTIONS }) => {
    const names = Object.values(SECTIONS)
      .flat(2)
      .map((part) => part.name);
    assert.ok(!names.includes("usage") && !names.includes("asked") && names.includes("commits"));
  });
  await withCustom({ hide: { sidebar: [], home: ["today"] } }, "tc-docs/home-page.js", ({ SECTIONS }) =>
    assert.ok(
      !Object.values(SECTIONS)
        .flat(2)
        .some(({ name }) => ["today", "dayLine"].includes(name)),
    ),
  );
});

test("a panel gets a block of its own over or under the sidebar's lists", () => {
  const ids = (custom) => tcLayout(main(), "0.1.20", custom).children[0].children.map(({ id }) => id);
  const panel = { mod: "my-queue", at: "bottom", height: 90 };
  assert.deepEqual(ids({ panels: [panel] }), [
    "sidebar-top",
    "pages",
    "sidebar-lists",
    "panel-my-queue",
    "sidebar-footer",
  ]);
  assert.deepEqual(ids({ panels: [{ ...panel, at: "top" }] }), [
    "sidebar-top",
    "pages",
    "panel-my-queue",
    "sidebar-lists",
    "sidebar-footer",
  ]);
  assert.deepEqual(tcLayout(main(), "0.1.20", { panels: [panel] }).children[0].children[3], {
    id: "panel-my-queue",
    type: "block",
    size: { px: 90 },
    min: 0,
    background: "chrome",
    content: { mod: "my-queue" },
  });
});

test("with a panel over them the sidebar's lists still know where in the window they start", async () => {
  const { listsAt } = await loadMod("../shared/sidebar.js"),
    at = (panels) => listsAt(tcLayout(main(), "0.1.20", { panels }).children[0]),
    own = at([]);
  assert.ok(own > 0);
  assert.equal(at([{ mod: "my-queue", at: "top", height: 90 }]), own + 90);
  assert.equal(at([{ mod: "my-queue", at: "bottom", height: 90 }]), own);
  assert.equal(listsAt(null), 0, "as in Herdr's own check, which has no layout");
  // With gaps the top row is taller, and Herdr still says how tall it is with none: the lists start level with the panes.
  const { host } = await import("./test/fake-host.mjs"),
    { panesAt, startOf } = await loadMod("../shared/sidebar.js");
  host.state.layoutOptions = { pane_gaps: true };
  const sidebar = {
    children: [{ id: "sidebar-top", size: { px: 44 } }, { id: "pages", size: { px: 1 } }, { id: "sidebar-lists" }],
  };
  assert.deepEqual([startOf(sidebar, "pages"), listsAt(sidebar), panesAt()], [53, 54, 54]);
  host.state.layoutOptions = {};
});

test("a mistake is named, and the rest of the file still counts", () => {
  const { custom, problems } = read({
    kind: [],
    kinds: [
      { name: "Spec", when: "spec" },
      { name: "Memo", color: "red", when: /memo/ },
      { name: "Runbook", when: /runbook/i },
    ],
    hide: { sidebar: ["activty", "activity"], home: "usage" },
    panels: [{ mod: "gone" }, { mod: "../up" }, { mod: "my-queue", at: "left" }, { mod: "my-queue" }],
  });
  assert.deepEqual(
    [custom.kinds.map(({ one }) => one), custom.hide, custom.panels],
    [["Runbook"], { sidebar: ["activity"], home: [] }, [{ mod: "my-queue", at: "bottom", height: 160 }]],
  );
  assert.deepEqual(problems, [
    'custom.js has no "kind"; it takes kinds, hide, panels',
    "Spec needs a when, like /runbook/i",
    'Memo can\'t be "red"; the colors are lime, green, yellow, purple, teal, gray',
    'hide.sidebar has no "activty"; it takes reviews, prs, pushes, folder, activity',
    "hide.home has to be a list, in [ ]",
    "gone has no herdr-app/mods/gone/mod.json",
    'panels, number 2 needs a mod, the name of its folder, like "my-queue"',
    'my-queue can be at "top" or "bottom", not "left"',
  ]);
});

test("a file with no default export, or one that can't be read, says so in a line", async () => {
  assert.deepEqual(read(await given("const a = 1;")), {
    custom: NOTHING,
    problems: ["it has to start with: export default {"],
  });
  await assert.rejects(given("export default {\n  kinds: [\n};\n"), /^Error: line 3: Unexpected token '}'$/);
  await assert.rejects(given("export default nope;"), /^Error: nope is not defined$/);
});
