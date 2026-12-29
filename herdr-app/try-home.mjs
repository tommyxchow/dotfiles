// For try.sh: writes what keeps a private window's links and copies from the person's browser and clipboard into the home
// folder it's given. One program for every file, since on Windows a jq or two for each was a third of opening a window.
//
//   node try-home.mjs <home>
import fs from "node:fs";
import path from "node:path";

const [home] = process.argv.slice(2);
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

// A file that isn't there counts as {}, and one that ends up as it was isn't written, since the window reads a saved one again.
function edit(file, change) {
  let was = {};
  if (fs.existsSync(file))
    try {
      was = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
      if (!isObject(was)) throw new Error("not an object");
    } catch {
      console.error(`try.sh: ${file} is not JSON`);
      process.exit(1);
    }
  const now = change(was);
  if (JSON.stringify(now) === JSON.stringify(was)) return was;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(now, null, 2)}\n`);
  return now;
}

const SAFE = "try-safe";
const first = process.env.TRY_FIRST && JSON.parse(process.env.TRY_FIRST);
const layouts = path.join(home, "layouts");
// Every layout, since a check can switch to another, and photos.sh builds one from main.json.
for (const name of fs.existsSync(layouts) ? fs.readdirSync(layouts) : [])
  if (name.endsWith(".json"))
    edit(path.join(layouts, name), (layout) => {
      const children = layout.children ?? [];
      return {
        ...layout,
        children: first
          ? [
              { id: SAFE, type: "block", size: { px: 0 }, content: { mod: SAFE, props: { hold: first.hold } } },
              ...children.filter((child) => child?.id !== SAFE),
            ]
          : children.some((child) => child?.id === SAFE)
            ? children
            : [...children, { id: SAFE, type: "block", size: { px: 0 }, content: { mod: SAFE } }],
        link_handlers: [...(layout.link_handlers ?? []).filter((one) => one !== SAFE), SAFE],
      };
    });

// Herdr puts its own layouts back as it opens. While it knows how they were, it says "Your edits are in main-edited" over
// the page, which a photo then shows.
edit(path.join(home, "installed.json"), (was) =>
  Object.fromEntries(Object.entries(was).filter(([name]) => !name.startsWith("layout:"))),
);

const settings = edit(path.join(home, "settings.json"), (settings) => ({
  ...settings,
  copy_on_select: false,
  clipboard_write: false,
  ...(first && { appearance: first.theme }),
}));
if (first) {
  // As with the sidebar button, fit the page buttons and the foot in the same frame as the width.
  const { blocksTall, railFor, DEFAULT_SIDEBAR_WIDTH } = await import("./shared/folded.js");
  const height = Number(process.env.TRY_SIZE?.split("x")[1]) || Infinity;
  const sizes = {
    sidebar: first.folded ? railFor(process.platform === "darwin") : DEFAULT_SIDEBAR_WIDTH,
    ...blocksTall(first.folded, height / (settings.zoom ?? 1), Boolean(settings.layouts?.tc?.pane_gaps)),
  };
  edit(path.join(layouts, ".state/tc.json"), (state) => {
    const nodes = { ...state.nodes };
    for (const [id, px] of Object.entries(sizes)) nodes[id] = { ...nodes[id], size: { px } };
    return { ...state, nodes };
  });
  // Reopen with yesterday's demo summaries. Layout measurements have no expiry.
  if (first.yesterday)
    edit(path.join(home, "shared.json"), (state) => {
      const next = { ...state };
      const aged = ["tc.home.needs", "tc.home.work"].filter((name) => state[name]?.at);
      for (const name of aged) next[name] = { ...state[name], at: Date.now() - 86_400_000 };
      console.log(`Aged demo summaries: ${aged.join(", ") || "none"}`);
      return next;
    });
}

const copies = (key) => (isObject(key) ? key.command : key) === "terminal.copy";
edit(path.join(home, "keys.json"), (keys) =>
  Object.fromEntries(
    Object.entries(keys).map(([where, held]) => [
      where,
      isObject(held) ? Object.fromEntries(Object.entries(held).filter(([, key]) => !copies(key))) : held,
    ]),
  ),
);
