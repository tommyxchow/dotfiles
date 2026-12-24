// doc-projects.mjs against real repos, docs and a log made here.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { projectsOf } from "./doc-projects.mjs";

const home = realpathSync.native(mkdtempSync(join(tmpdir(), "doc-projects-")));
after(() => rmSync(home, { recursive: true, force: true }));
const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
const git = (folder, ...args) =>
  execFileSync("git", ["-C", folder, "-c", "user.email=me@example.test", "-c", "user.name=x", ...args], {
    env,
    stdio: ["ignore", "pipe", "ignore"],
  });
const write = (path, text) => {
  const file = join(home, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};
function repo(name, message) {
  const folder = join(home, "code", name);
  mkdirSync(folder, { recursive: true });
  git(folder, "init", "-q", "-b", "main");
  git(folder, "remote", "add", "origin", `https://github.com/me/${name}.git`);
  git(folder, "commit", "-q", "--allow-empty", "-m", message);
  return folder;
}

test("a doc's project comes from the log, a worker's name, a commit or its own links, and never from its title", async () => {
  const shop = repo("shop", "feat: nav\n\nPlan: ~/docs/planned/plan.md"),
    billing = repo("billing", "feat: export"),
    old = repo("shop-old", "chore: end");
  write(
    ".local/state/activity/2026-10-01.jsonl",
    [
      { id: "a", title: "One", repo: "billing", links: ["~/docs/linked/plan.md"], by: "x" },
      { id: "b", title: "Two", by: "Worker" }, // Its repo comes in a later line.
      { id: "b", repo: "shop" },
      { id: "c", title: "Three", repo: "shop", commits: [{ sha: "1", title: "t", session: "landed" }] },
      { id: "d", title: "Four", repo: "shop", by: "both" },
      { id: "e", title: "Five", repo: "billing", by: "both" },
    ]
      .map((line) => JSON.stringify(line))
      .join("\n") + '\n{"id": "cut',
  );
  const docs = {
    linked: "# Shop\n\nhttps://github.com/me/shop", // What the log says goes before its words.
    worker: "# Text",
    landed: "# Text",
    both: "# Text",
    planned: "# Text",
    web: "See [it](https://github.com/me/billing/pull/3).",
    path: "In `~/code/billing/src/a.js`.",
    tree: "In `C:\\Users\\me\\.herdr\\worktrees\\shop\\me-nav\\a.js`.",
    longer: "In ~/code/shop-old/a.js.",
    two: "https://github.com/me/shop and ~/code/billing/a.js",
    foreign: "https://github.com/them/shop",
    titled: "# The shop's plan, and billing",
  };
  for (const [name, text] of Object.entries(docs)) write(`docs/${name}/plan.md`, text);
  write("code/shop/docs/guide.md", "# Guide");
  const found = await projectsOf([join(home, "docs"), join(shop, "docs"), join(home, "gone")], {
    home,
    folders: [shop, billing, old, join(home, "nowhere")],
  });
  const root = `${home.replaceAll("\\", "/").toLowerCase()}/`;
  assert.deepEqual(Object.fromEntries(Object.entries(found).map(([path, name]) => [path.slice(root.length), name])), {
    "docs/linked/plan.md": "billing",
    "docs/worker/plan.md": "shop",
    "docs/landed/plan.md": "shop",
    "docs/planned/plan.md": "shop",
    "docs/web/plan.md": "billing",
    "docs/path/plan.md": "billing",
    "docs/tree/plan.md": "shop",
    "docs/longer/plan.md": "shop-old",
    "code/shop/docs/guide.md": "shop",
  });
});
