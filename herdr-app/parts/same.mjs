// The same thing as each of our screens draws it: what `photos.sh parts` photographs and lines up.
//
//   node same.mjs scenes <set> [name]...               the scenes, for photos.sh: a name, how to arrange it, a command
//   node same.mjs ask <scene> act|mark|rest <work> <home>   what the probe in the window should do for one
//   node same.mjs draw <set> <photos>                  writes index.html beside the photos, and boxes.json for `parts`
//
// To add one, put its place, scene and id in SAME. `{shop}` is the demo's folder, `{docs}` its docs, `{nav-flicker}` that
// session's address, and an id that ends in * is the first that starts so. For a scene's ids, write {"n":1,"ids":true}
// into the window's probe.json and read app.log.

import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { fontCss, pageCss } from "../pick-theme.mjs";
import { decodePng } from "../settle.mjs";

// What a real pointer or press would do there: [id, its handler, the event]. A held card is named by the row under it.
const over = (id) => ({ act: [[`row-${id}`, "on_hover", true]], rest: [[`row-${id}`, "on_hover", false]] });
const opened = (id) => ({ act: [[id, "on_open_change", true]], rest: [[id, "on_open_change", false]] });
// Headings whose "See all" shows only under the pointer.
const headings = (...ids) => ({
  act: ids.map((id) => [id, "on_hover", true]),
  rest: ids.map((id) => [id, "on_hover", false]),
});
const asked = (id) => ({
  act: [
    [
      id,
      "on_right",
      { button: "right", position: { x: 200, y: 200 }, bounds: { x: 100, y: 180, width: 200, height: 28 } },
    ],
  ],
});
const PLAN = "{docs}/nav-flicker/plan.md",
  KEY = "~/docs/nav-flicker/plan.md",
  LONG_DOC = "~/docs/checkout/plan-one-page-checkout-with-saved-cards-and-a-guest-path.md";

// Each scene: how photos.sh arranges it, a command to give then, and what to press.
export const SCENES = {
  home: ["open-home", "", headings("section-activity-lit", "agents-heading", "wrong-heading")],
  rail: ["rail-home"],
  "card-agent": ["open", "", over("agent-{nav-flicker}")],
  "card-stopped": ["open", "", over("stopped-{nav-flicker}")],
  "card-question": ["open", "", over("question-41")],
  "card-doc": ["open", "", over(`needs-${PLAN}`)],
  "card-activity": ["open", "", over("activity-p2")],
  "card-shipped": ["open", "", over("activity-p1")],
  "card-count": ["open", "", over("hq-shipped")],
  "card-group": ["open", "", over("agent-section-status-idle")],
  question: ["open-home", "", { act: [["needs-question 41*-card", "on_click", {}]] }],
  "card-home": ["open-home", "", over("crew-{nav-flicker}")],
  "menu-tab": ["open", "", asked("tab-adopt:tb:{nav-flicker}")],
  "menu-space": ["open", "", asked("space-try")],
  agents: ["page", "tc-docs.page=agents tc-docs.agents=cards"],
  steps: ["page", "tc-docs.page=agents tc-docs.agents=steps"],
  activity: ["page", "tc-docs.page=activity"],
  analytics: ["page", "tc-docs.page=analytics"],
  docs: ["docs"],
  ...Object.fromEntries(
    Object.entries({
      new: "morning",
      "first-hour": "morning",
      one: "day",
      working: "day",
      full: "day",
      past: "past",
      tuesday: "morning",
      monday: "morning",
      return: "morning",
      midday: "day",
      evening: "night",
      workday: "day",
      sixty: "day",
      slow: "day",
      begun: "morning",
    }).map(([scene, phase]) => [
      `today-${scene}`,
      ["page", `tc-docs.open=~/docs/today/plan.md tc-docs.today=${phase}`],
    ]),
  ),
  "docs-none": ["docs", "tc-docs.search=zebra"],
  "menu-place": ["docs", "", opened("page-menu")],
  doc: ["doc"],
  "card-tab": ["doc", "", over(`tab-${KEY}`)],
  "doc-find": ["doc", "tc-docs.find=nav"],
  changes: ["changes", "tc-changes.view-reader"],
  "changes-list": ["changes", "tc-changes.view-list"],
  "changes-find": ["changes", "tc-changes.view-list tc-changes.find=links"],
  "menu-view": ["changes", "", opened("view-menu")],
  "menu-session": ["changes", "", opened("session-menu")],
  files: ["files"],
  "files-none": ["files", "tc-files.search=zebra"],
  "menu-files": ["files", "tc-files.show-files", opened("view-menu")],
  search: ["search"],
  "search-none": [
    "search",
    "",
    {
      call: [
        ["input.set_value", "zebra"],
        ["asks", "zebra"],
      ],
    },
  ],
  // `few` only: its one session has ended, so nothing comes after it.
  none: ["none"],
};

// The ones worth seeing with far too much in them, and with next to nothing.
const CROWDED = [
  "home",
  "rail",
  "agents",
  "steps",
  "activity",
  "analytics",
  "docs",
  "doc",
  "changes",
  "changes-list",
  "files",
  "search",
  "card-question",
  "card-stopped",
  "card-count",
  "menu-session",
];

// What to line up: [where it is, the scene, the id, how much of it from its top when not all].
export const SAME = [
  [
    "An agent that needs you",
    [
      ["Sidebar, in Inbox", "home", "stopped-{nav-flicker}"],
      ["Sidebar, in Agents", "home", "agent-{nav-flicker}"],
      ["Home, on top", "home", "needs-agent {nav-flicker}-card"],
      ["Home, in Agents", "home", "crew-{nav-flicker}-face"],
      ["Agents, as cards", "agents", "agent-{nav-flicker}-card"],
      ["Agents, as steps", "steps", "work-{nav-flicker}"],
      ["Search", "search", "search-agent:{nav-flicker}"],
      ["Its tab", "home", "tab-adopt:tb:{nav-flicker}"],
    ],
  ],
  [
    "An agent at work",
    [
      ["Sidebar", "home", "agent-{export-retry}"],
      ["Home", "home", "crew-{export-retry}-face"],
      ["Agents, as steps", "steps", "work-{export-retry}"],
      ["Search", "search", "search-agent:{export-retry}"],
      ["Its tab", "home", "tab-adopt:tb:{export-retry}"],
      ["Changes and Files", "changes", "session-menu-button"],
    ],
  ],
  [
    "A question for you",
    [
      ["Sidebar", "home", "question-row-41"],
      ["Home", "home", "needs-question 41*-card"],
      ["Sidebar, from a doc", "home", `needs-${PLAN}`],
      ["Home, from a doc", "home", `needs-doc ${PLAN}-card`],
      ["Docs list", "docs", `card-${KEY}-lift`],
      ["In its doc", "doc", "top-card"],
    ],
  ],
  [
    "A doc",
    [
      ["Docs list", "docs", `row-doc-${LONG_DOC}`],
      ["Docs list, short", "docs", "row-doc-~/docs/invoice-export/report-failed-invoices.md"],
      ["Search", "search", "search-doc:{docs}/invoice-export/report-failed-invoices.md"],
      ["Its tab in Docs", "doc", `tab-${KEY}`],
    ],
  ],
  [
    "Something that happened",
    [
      ["Sidebar", "home", "activity-p2"],
      ["Activity", "activity", "entry-p2-box"],
    ],
  ],
  [
    "A heading over a list",
    [
      ["Sidebar, a section", "home", "section-answer"],
      ["Sidebar, Agents", "home", "tc-side/section-agents", 36],
      ["Sidebar, a group", "home", "agent-section-status-working"],
      ["Sidebar, Activity", "home", "section-activity"],
      ["Home", "home", "tc-docs/section-agents", 30],
      ["Home, your requests", "home", "section-asked", 30],
      ["Activity", "activity", "tc-docs/docs", 300],
      ["Search", "search", "search", 90],
      ["Agents, as steps", "steps", "section-steps", 90],
      ["Docs list", "docs", "day:Today-fold"],
    ],
  ],
  [
    "The five steps",
    [
      ["Sidebar", "home", "tc-side/steps-{nav-flicker}"],
      ["Agents, as steps", "steps", "tc-docs/steps-{nav-flicker}"],
    ],
  ],
  [
    "The mark for its state",
    [
      ["Sidebar", "home", "tc-side/steps-{nav-flicker}"],
      ["Its tab", "home", "mark-adopt:tb:{nav-flicker}"],
      ["Docs list", "docs", `mark-${KEY}`],
      ["Sidebar, at work", "home", "tc-side/steps-{export-retry}"],
      ["Its tab, at work", "home", "mark-adopt:tb:{export-retry}"],
    ],
  ],
  [
    "A row that's selected",
    [
      ["Sidebar, a page", "doc", "page-docs"],
      ["Sidebar, a space", "home", "space-try"],
      ["Sidebar, HQ", "home", "agent-{hq}"],
      ["Search", "search", "search-page:home"],
      ["A tab", "home", "tab-adopt:tb:{hq}"],
      ["Docs, a tab", "doc", `tab-${KEY}`],
      ["A panel's button", "changes", "panel-changes"],
    ],
  ],
  [
    "A box to type in",
    [
      ["Files", "files", "quick-open"],
      ["Search", "search", "search-field"],
      ["Find in a doc", "doc-find", "find-text"],
      ["Find in Changes", "changes-find", "find-text"],
      ["A note on a question", "doc", "note-1137ohu"],
    ],
  ],
  [
    "A switch between views",
    [
      ["Agents", "agents", "agents-view-cards"],
      ["Docs list", "docs", "view-day"],
      ["Changes", "changes", "compare-branch"],
      ["Changes, the view", "changes", "view-reader"],
      ["Files", "files", "view-files"],
      ["Activity's filter", "activity", "activity-kind-all"],
    ],
  ],
  [
    "A button",
    [
      ["Home, answer it", "home", "needs-question 41*-go"],
      ["Home, go to it", "home", "needs-agent {nav-flicker}-go"],
      ["Docs list, answer it", "docs", `act-${KEY}`],
      ["In a doc, send", "doc", "answers-send"],
      ["Sidebar, all at once", "home", "recommend-all"],
      ["In a doc, all at once", "doc", "recommend"],
    ],
  ],
  [
    "A quiet link beside a heading",
    [
      ["Sidebar, Inbox", "home", "recommend-all"],
      ["Sidebar, Activity", "home", "activity-all"],
      ["Home, Agents", "home", "agents-more"],
      ["Home, Went wrong", "home", "wrong-more"],
    ],
  ],
  [
    "A list with nothing in it",
    [
      ["Docs list", "docs-none", "tc-docs/docs", 420],
      ["Files", "files-none", "list-column", 110],
      ["Search", "search-none", "search"],
    ],
  ],
  [
    "What resting the pointer opens",
    [
      ["An agent", "card-agent", "agent-{nav-flicker}-inside"],
      ["The same one, in Inbox", "card-stopped", "stopped-{nav-flicker}-inside"],
      ["The same one, on Home", "card-home", "crew-{nav-flicker}-inside"],
      ["A question", "card-question", "question-41-inside"],
      ["A doc", "card-doc", `needs-${PLAN}-inside`],
      ["Something that happened", "card-activity", "activity-p2-inside"],
      ["A group", "card-group", "agent-section-status-idle-inside"],
    ],
  ],
  [
    "A menu",
    [
      ["Changes", "menu-view", "view-menu-list"],
      ["Files", "menu-files", "view-menu-list"],
      ["Docs, its place", "menu-place", "place-list"],
      ["A tab, right-clicked", "menu-tab", "tc-menu"],
      ["A space, right-clicked", "menu-space", "tc-menu"],
    ],
  ],
  [
    "The bar over a page",
    [
      ["Docs", "doc", "page-bar"],
      ["Changes", "changes", "changes-header"],
      ["Files", "files", "files-header"],
    ],
  ],
  [
    "A changed file",
    [
      ["Changes, as a page", "changes", "line-src/nav.js"],
      ["Changes, over its code", "changes", "band-src/nav.js"],
      ["Changes, as a list", "changes-list", "file-src/nav.js"],
    ],
  ],
];

const LOOKS = ["dark", "light"],
  PAD = 6;
// Magentas, which nothing here is drawn in.
export const colorOf = (i) => `#ff${(8 + i * 5).toString(16).padStart(2, "0")}ff`;
const idsOf = (scene) => [
  ...new Set(SAME.flatMap(([, places]) => places.filter(([, at]) => at === scene).map(([, , id]) => id))),
];

// The demo's own names in an id. ls.json is what `herdr-app ls` said.
export function filled(value, { work, ls }) {
  const sessions = Object.fromEntries(
    (ls?.spaces ?? []).flatMap((space) =>
      space.tabs.flatMap((tab) => tab.terminals.map((one) => [one.name, one.terminal])),
    ),
  );
  return JSON.parse(
    JSON.stringify(value)
      .replaceAll("{docs}", `${work}/home/docs`)
      .replaceAll("{shop}", `${work}/home/Developer/shop`)
      .replace(/\{([\w-]+)\}/g, (all, name) => sessions[name] ?? all),
  );
}

// Where each color is in a photo: the smallest box that holds all of it, or null where it isn't.
export function boxesIn({ width, height, data }, colors) {
  const found = new Map(colors.map((color) => [parseInt(color.slice(1), 16), null]));
  for (let y = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++, i += 4) {
      if (data[i] !== 255 || data[i + 2] !== 255) continue;
      const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
      if (!found.has(key)) continue;
      const box = found.get(key);
      if (!box) found.set(key, [x, y, x, y]);
      else {
        box[0] = Math.min(box[0], x);
        box[2] = Math.max(box[2], x);
        box[3] = y;
      }
    }
  return colors.map((color) => {
    const box = found.get(parseInt(color.slice(1), 16));
    return box && [box[0], box[1], box[2] - box[0] + 1, box[3] - box[1] + 1];
  });
}

const text = (words) => String(words).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
function crop(scene, look, [left, top, wide, high], size, most = high) {
  const box = [left, top, wide, Math.min(high, most)];
  const x = Math.max(0, box[0] - PAD),
    y = Math.max(0, box[1] - PAD),
    w = Math.min(size.width, box[0] + box[2] + PAD) - x,
    h = Math.min(size.height, box[1] + box[3] + PAD) - y;
  return `<i class="${look}" style="width:${w}px;height:${h}px;background:url(${scene}-${look}.png) -${x}px -${y}px"></i>`;
}
const STYLE = `body{margin:24px;background:var(--page);color:var(--ink);font:var(--lead) var(--font)}h1,h2{margin:32px 0 12px}h1{font-size:var(--shortTitle)}h2{font-size:var(--intro)}.same{display:flex;flex-wrap:wrap;gap:20px;align-items:start}
figure{margin:0;display:flex;flex-direction:column;gap:6px}figcaption{font-size:var(--small)}i{display:block;border-radius:var(--chip)}img{max-width:48%;margin-right:8px;vertical-align:top}b{color:var(--gone)}`;
// A set can be of dark alone (photos.sh --dark).
const looksOf = (photos, scene) => LOOKS.filter((look) => existsSync(join(photos, `${scene}-${look}.png`)));
const whole = (name, looks) =>
  `<h2>${name}</h2>${looks.map((look) => `<a href="${name}-${look}.png"><img src="${name}-${look}.png" loading="lazy"></a>`).join("")}`;
const page = (body) =>
  `<!doctype html><meta charset="utf-8"><title>Every part of our screens</title><style>${fontCss()}${pageCss()}${STYLE}</style>\n${body}`;
export function pageOf({ boxes, sizes, looks = {} }) {
  const lined = SAME.map(
    ([what, places]) =>
      `<h2>${text(what)}</h2><div class="same">${places
        .map(([where, scene, id, most]) => {
          const box = boxes[scene]?.[id];
          return `<figure><figcaption>${text(where)}</figcaption>${box ? (looks[scene] ?? LOOKS).map((look) => crop(scene, look, box, sizes[scene], most)).join("") : "<b>Not found</b>"}</figure>`;
        })
        .join("")}</div>`,
  );
  return page(`<h1>The same thing, side by side</h1>${lined.join("\n")}`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const [, , mode, ...rest] = process.argv;
  if (mode === "scenes") {
    const [set, ...names] = rest,
      all =
        set === "parts"
          ? Object.keys(SCENES).filter((name) => name !== "none" && !name.startsWith("today-"))
          : [...CROWDED, ...(set === "few" ? ["none"] : [])],
      unknown = names.filter((name) => !SCENES[name]);
    if (unknown.length) {
      console.error(`no scene called ${unknown.join(", ")} (${Object.keys(SCENES).join(", ")})`);
      process.exit(2);
    }
    for (const name of names.length ? names : all) console.log([name, ...SCENES[name].slice(0, 2)].join(" ").trim());
  } else if (mode === "ask") {
    const [scene, what, work, home] = rest,
      at = { work, ls: JSON.parse(readFileSync(join(work, "ls.json"), "utf8")) },
      how = filled(SCENES[scene][2] ?? {}, at);
    const file = join(home, "probe.json");
    let n = 0;
    try {
      n = JSON.parse(readFileSync(file, "utf8")).n;
    } catch {
      /* The first one. */
    }
    const mark = Object.fromEntries(idsOf(scene).map((id, i) => [filled(id, at), colorOf(i)]));
    writeFileSync(
      file,
      JSON.stringify({
        n: n + 1,
        ...(what === "act" ? { act: how.act, call: how.call } : what === "mark" ? { mark } : { act: how.rest }),
      }),
    );
  } else if (mode === "draw") {
    const [set, photos] = rest,
      scenes = readdirSync(photos)
        .filter((name) => name.endsWith("-dark.png"))
        .map((name) => name.slice(0, -9)),
      boxes = {},
      sizes = {},
      looks = {};
    if (set !== "parts") {
      writeFileSync(
        join(photos, "index.html"),
        page(
          Object.keys(SCENES)
            .filter((name) => scenes.includes(name))
            .map((name) => whole(name, looksOf(photos, name)))
            .join("\n"),
        ),
      );
      process.exit();
    }
    for (const scene of scenes) {
      const ids = idsOf(scene),
        photo = decodePng(readFileSync(join(photos, `${scene}-marks.png`))),
        found = boxesIn(
          photo,
          ids.map((_, i) => colorOf(i)),
        );
      looks[scene] = looksOf(photos, scene);
      sizes[scene] = { width: photo.width, height: photo.height };
      boxes[scene] = Object.fromEntries(ids.map((id, i) => [id, found[i]]));
      for (const [i, id] of ids.entries()) if (!found[i]) console.log(`not found in ${scene}: ${id}`);
    }
    writeFileSync(join(photos, "boxes.json"), JSON.stringify(boxes, null, 1));
    writeFileSync(join(photos, "index.html"), pageOf({ boxes, sizes, looks }));
  } else {
    console.error("usage: node same.mjs scenes | ask <scene> act|mark|rest <work> <home> | draw <work> <photos>");
    process.exitCode = 2;
  }
}
