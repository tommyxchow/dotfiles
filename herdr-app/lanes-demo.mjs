// A made-up busy day over three lanes, for the drawings on the branch life-lanes only. It never lands.
//
//   TRY_DEMO=lanes-demo.mjs herdr-app/cloud.sh node herdr-app/win.mjs --demo "do tc-docs.page=home" …
//
// Four repos and a folder that is none, five agents under one HQ, sixteen requests and a week of numbers. Nobody in it is real.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url)),
  home = process.argv[2],
  MIN = 60_000,
  now = Date.now(),
  ago = (minutes) => new Date(now - minutes * MIN).toISOString();
execFileSync(process.execPath, [join(here, "photos-demo.mjs"), home], { stdio: "inherit" });
for (const gone of ["docs", ".local/state/activity", ".local/state/hq", "Developer"])
  rmSync(join(home, gone), { recursive: true, force: true });
const put = (name, text) => {
  mkdirSync(dirname(join(home, name)), { recursive: true });
  writeFileSync(join(home, name), text);
};
const doc = (name) => `${home.replaceAll("\\", "/")}/docs/${name}`;

const git = (repo, ...args) =>
  execFileSync(
    "git",
    [
      "-C",
      join(home, "Developer", repo),
      "-c",
      "user.name=Demo",
      "-c",
      "user.email=demo@example.com",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { stdio: "ignore" },
  );
const repo = (name) => {
  put(`Developer/${name}/README.md`, `# ${name}\n`);
  git(name, "init", "-b", "main");
  git(name, "add", ".");
  git(name, "commit", "-m", "chore: start");
  git(name, "remote", "add", "origin", `https://example.com/${name}.git`);
  git(name, "update-ref", "refs/remotes/origin/main", "HEAD");
};
for (const name of ["dotfiles", "recipe-box", "pixel-garden"]) repo(name);
const tree = (name, from) => {
  git(from, "worktree", "add", "-b", name, join(home, "Developer", name));
  put(`Developer/${name}/work.js`, "export const begun = true;\n");
};
tree("quick-docs", "dotfiles");
tree("folded-limits", "dotfiles");
tree("bigger-batches", "recipe-box");
tree("night-flowers", "pixel-garden");
git("night-flowers", "add", ".");
git("night-flowers", "commit", "-m", "feat(garden): flowers close at night");
mkdirSync(join(home, "Developer/errands"));

// The one question of the day, and the plans behind the work.
put(
  "docs/folded-limits/plan.md",
  `# The folded sidebar says how much is left

Verdict: needs you: question 12

**TL;DR**

- **Folded, the sidebar hides the limits.** You find out only once an agent stops.

## 12. What does the folded sidebar show?

- **12a. A ring for each limit** (recommended), as the open one has, so it's the same thing in less room.
- **12b. Only the one that runs out first.** Calmer, and the others are a press away.
`,
);
const plan = (title, stands) =>
  `# ${title}\n\nVerdict: good, nothing for you: with HQ\n\n## Where it stands\n\n${stands}\n`;
put("docs/quick-docs/plan.md", plan("A long doc opens at once", "The first screen is drawn first now."));
put("docs/bigger-batches/plan.md", plan("A recipe scales to any number of people", "Spoons and cups are left."));
put("docs/night-flowers/plan.md", plan("Flowers close at night", "Built, and waiting for your word to push."));
put(
  ".local/state/hq/board.md",
  "# Board\n\n## Needs you\n\n- 12. folded-limits: what does the folded sidebar show? (a, pick: a ring for each limit / b: only the one that runs out first). See ~/docs/folded-limits/plan.md.\n",
);

const midnight = new Date(now).setHours(0, 0, 0, 0);
// Never before today, or a picture taken early in the day would have half of it under Yesterday.
const today = (minutes) => new Date(Math.max(midnight + MIN, now - minutes * MIN)).toISOString();
const write = (entries) => {
  const days = Map.groupBy(entries, ({ at }) => {
    const d = new Date(at),
      two = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  });
  for (const [day, list] of days)
    put(
      `.local/state/activity/${day}.jsonl`,
      `${list
        .sort((a, b) => a.at.localeCompare(b.at))
        .map((one) => JSON.stringify(one))
        .join("\n")}\n`,
    );
};
let n = 0;
const ask = (stands, minutes, title, more = "", rest = {}) => ({
  id: `ask-${++n}`,
  at: today(minutes),
  ask: stands,
  asked: ago(minutes + 95),
  title,
  more,
  ...rest,
});
const ships = (id, minutes, title, more, by, where) => ({
  id,
  at: today(minutes),
  kind: "shipped",
  title,
  more,
  by,
  repo: where,
  links: [`https://example.com/${where}/commit/7f417ed50ab30c${id}`],
});
write([
  // Setup.
  ask("working", 41, "A long doc opens at once", "The first screen is drawn first; the rest comes after", {
    by: "quick-docs",
    links: [doc("quick-docs/plan.md")],
  }),
  ask("live", 63, "Mute one agent's sounds", "It's in the agent's menu, and it lasts until you turn it off.", {
    by: "quiet-agents",
  }),
  ask("live", 170, "Renaming a tab keeps its place", "It holds still while you type.", { by: "tab-names" }),
  // Projects.
  ask("working", 25, "A recipe scales to any number of people", "Spoons and cups are left", {
    by: "bigger-batches",
    links: [doc("bigger-batches/plan.md")],
  }),
  ask("working", 33, "Flowers close at night", "Built, and it waits for your word", {
    by: "night-flowers",
    links: [doc("night-flowers/plan.md")],
  }),
  ask("live", 112, "Photos don't upload twice on a slow connection", "They wait for the first press to finish.", {
    by: "photo-uploads",
  }),
  ask("live", 205, "The garden saves itself", "It keeps every change, so closing the page loses nothing.", {
    by: "garden-saves",
  }),
  ask("next", 220, "A winter palette for the garden", "", { by: "garden-saves" }),
  ask("next", 236, "Share a recipe as a picture", "", { by: "photo-uploads" }),
  // Everyday, and one small question about the setup.
  ask("working", 12, "Compare three phone plans", "", { by: "phone-plans" }),
  ask("done", 55, "Make the USB drive work in the car", "It's FAT32 now, which the car reads.", { by: "usb-drive" }),
  ask("done", 88, "Free up some disk space", "41 GB is free again. Old downloads took most of it.", {
    by: "disk-space",
  }),
  ask("answered", 131, "Can oat milk be frozen?", "Yes, for up to six months. Shake it once it thaws.", {
    by: "oat-milk",
  }),
  ask("answered", 149, "Which key opens the search?", "Ctrl+K, from any page.", { by: "search-key" }),
  // What was pushed for each.
  ships("a1", 63, "Mute one agent's sounds", "It's in the agent's menu.", "quiet-agents", "dotfiles"),
  ships("a2", 170, "Renaming a tab keeps its place", "The row holds still while you type.", "tab-names", "dotfiles"),
  ships(
    "a3",
    112,
    "Photos don't upload twice on a slow connection",
    "A second press waits for the first.",
    "photo-uploads",
    "recipe-box",
  ),
  ships("a4", 205, "The garden saves itself", "Every change is kept.", "garden-saves", "pixel-garden"),
  {
    id: "d1",
    at: today(118),
    kind: "decided",
    title: "9a: Wait for the first one. What does a second press on Upload do?",
    more: "9. What does a second press on Upload do? Picked a, wait for the first one. Over b, start again.",
    by: "photo-uploads",
    repo: "recipe-box",
    answers: [
      {
        id: "9",
        key: "9",
        title: "What does a second press on Upload do?",
        pick: "a",
        says: "wait for the first one",
      },
    ],
  },
  {
    id: "s1",
    at: new Date(midnight - 80 * 60 * MIN).toISOString(),
    kind: "shipped",
    title: "The search finds a setting too",
    more: "",
    by: "search-key",
    repo: "dotfiles",
    links: ["https://example.com/dotfiles/commit/7f417ed50ab30"],
  },
  {
    id: "y1",
    at: new Date(midnight - 6 * 60 * MIN).toISOString(),
    kind: "shipped",
    title: "A recipe prints on one page",
    more: "Long ones go in two columns.",
    by: "print-page",
    repo: "recipe-box",
    links: ["https://example.com/recipe-box/commit/50ab30c7f417ed"],
  },
]);

// A week with last week beside it. The last project has no name, which is every session in no repo.
const SPLIT = [
  ["dotfiles", 0.56, 0.19, 404],
  ["recipe-box", 0.21, 0.36, 122],
  ["pixel-garden", 0.14, 0.27, 86],
  ["", 0.09, 0.18, 0],
];
const SESSIONS = ["hq", "quick-docs", "bigger-batches", "folded-limits", "night-flowers"];
for (const span of ["week", "month"]) {
  const file = `.local/state/analytics/${span}.json`,
    it = JSON.parse(readFileSync(join(home, file), "utf8")),
    byDay = it.days.map((_, i) => it.usage.parts.reduce((sum, { values }) => sum + values[i], 0)),
    all = byDay.reduce((sum, one) => sum + one, 0);
  it.usage.projects = SPLIT.map(([name, share, , shipped], k) => ({
    name,
    values: byDay.map((one, i) => one * Math.max(0.01, share + [0.06, -0.05, 0.03, -0.04][k] * Math.sin(i * 2))),
    ...(name && { shipped }),
  }));
  it.usage.effort = {
    projects: SPLIT.map(([name, share, was, shipped]) => ({
      name,
      dollars: all * 0.84 * share,
      before: all * 0.87 * 0.84 * was,
      shipped,
    })),
    hq: { dollars: all * 0.16, before: all * 0.87 * 0.16 },
  };
  it.usage.sessions = it.usage.sessions.map((one, i) => ({ ...one, name: SESSIONS[i] ?? one.name }));
  put(file, JSON.stringify(it));
}
