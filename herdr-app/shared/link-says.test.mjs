import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";
import { LINKS, linkKey, linksIn } from "./links.js";
import { linesIn } from "./activity.js";
import { DOC_LIST, NEEDS_DOCS } from "./docs-page.js";

const { tell } = await import("./tell.js");
const REPO = "https://github.com/me/app",
  now = new Date(),
  at = (minutes) => new Date(now.setHours(9, minutes, 0, 0)).toISOString();
const line = (said) => JSON.stringify({ repo: "app", branch: "main", ...said });
const failed = line({
    id: "push-1",
    at: at(1),
    push: "failed",
    sha: "aaaaaaa1111",
    title: "feat(docs): two things",
    links: [`${REPO}/actions/runs/71`],
    commits: [
      { sha: "aaaaaaa1111", title: "feat(docs): links say more" },
      { sha: "bbbbbbb2222", title: "fix: a gap" },
    ],
  }),
  passed = line({
    id: "push-2",
    at: at(5),
    push: "passed",
    sha: "ccccccc3333",
    title: "fix: main",
    links: [`${REPO}/actions/runs/72`],
  });
async function says(lines, docs = {}) {
  host.reset({ home: "C:/Users/me", shared: { [DOC_LIST]: docs.all ?? [], [NEEDS_DOCS]: docs.needs ?? [] } });
  tell(LINKS, linksIn(linesIn([lines.join("\n")])));
  return (await loadMod("../shared/link-says.js")).linkSays;
}

test("a commit, a run and a pull request are the same however their address is written", () => {
  assert.equal(linkKey(`${REPO}/commit/AAAAAAA1111`), linkKey(`${REPO}/commit/aaaaaaa`));
  assert.equal(linkKey(`${REPO}/pull/12/files`), linkKey(`${REPO}/pull/12#issuecomment-1`));
  assert.equal(linkKey(`${REPO}/actions/runs/71/job/5`), linkKey(`${REPO}/actions/runs/71`));
  assert.notEqual(linkKey(`${REPO}/pull/12`), linkKey(`${REPO}/pull/1`));
  for (const other of [`${REPO}/issues/12`, `${REPO}/commits/main`, `${REPO}/commit/aaa`, "a.md", null])
    assert.equal(linkKey(other), null);
});

test("a commit and a run say how their push went, each by its own title", async () => {
  const linkSays = await says([failed]);
  const commit = linkSays(`${REPO}/commit/bbbbbbb`);
  assert.deepEqual(
    [commit.title, commit.under, commit.hue],
    ["A gap", "Commit on GitHub, CI failed at 9:01am", "wrong"],
  );
  assert.equal(linkSays(`${REPO}/actions/runs/71`).under, "CI run on GitHub, failed at 9:01am");
});

test("a failure that's been put right since no longer says it failed alone", async () => {
  const linkSays = await says([failed, passed]);
  const fixed = linkSays(`${REPO}/commit/aaaaaaa`);
  assert.equal(fixed.under, "Commit on GitHub, CI failed then passed");
  assert.match(fixed.icon, /check/, "a cross says it's still wrong");
  assert.equal(linkSays(`${REPO}/commit/ccccccc`).under, "Commit on GitHub, CI passed at 9:05am");
});

test("a link nothing is known of is its address, cut in the middle where it's long", async () => {
  const linkSays = await says([failed]);
  assert.equal(linkSays("https://www.example.com/a/"), "example.com/a");
  const long = linkSays(`https://example.com/${"part/".repeat(40)}the-end`);
  assert.match(long, /^example\.com\/….*the-end$/);
  const deep = linkSays(`/private/tmp/${"part/".repeat(40)}the-end.html`).title;
  assert.match(deep, /^\/private\/….*the-end\.html$/);
  assert.ok(deep.length < 80, deep);
  assert.equal(linkSays("#steps"), null);
});

test("a doc says its title and where it stands, from a link as docs write them", async () => {
  const path = "C:/Users/me/docs/one/plan.md",
    from = "C:/Users/me/docs/two/plan.md",
    all = [{ path, title: "One", at: Date.parse(at(7)), says: "Nothing needs you" }];
  let linkSays = await says([], { all });
  for (const link of [
    "../one/plan.md",
    "../one/plan.md#part",
    "~/docs/one/plan.md",
    "file:///C:/Users/me/docs/one/plan.md",
  ])
    assert.deepEqual(
      [linkSays(link, from).title, linkSays(link, from).under],
      ["One", "Nothing needs you, updated at 9:07am"],
    );
  assert.equal(linkSays("C:\\Users\\me\\docs\\one\\plan.md").title, "One");
  linkSays = await says([], { all, needs: [{ path }] });
  assert.equal(linkSays("../one/plan.md", from).under, "Needs you, updated at 9:07am");
});

test("a link to any other file says where a press takes you, as the press has it", async () => {
  const linkSays = await says([]),
    from = "C:/Users/me/docs/two/plan.md";
  for (const [link, title, under] of [
    ["../gone/plan.md", "~/docs/gone/plan.md", "Opens in Docs"],
    ["~/app/CLAUDE.md:12", "~/app/CLAUDE.md", "Opens in Docs at line 12"],
    ["~/app/main.js#L7", "~/app/main.js", "Opens in Files at line 7"],
    ["shot.png", "~/docs/two/shot.png", "Opens the picture"],
    ["D:/a/film.mp4", "D:/a/film.mp4", "Opens in its usual app"],
    ["~/app/setup.exe", "~/app/setup.exe", "Opens in Files"],
    ["~/app/", "~/app", "Opens the folder"],
    ["~/app", "~/app", "Opens the file or folder"],
    ["../one/plan.md#l2-cache", "~/docs/one/plan.md", "Opens in Docs"],
  ])
    assert.deepEqual(linkSays(link, from), { title, under });
  assert.equal(linkSays("src/nav.js"), "Copies the path", "where that is, nobody says");
  assert.equal(linkSays("//host/share/x.md", from), "Copies the path", "a share's host isn't asked");
  assert.equal(linkSays("mailto:someone@example.com", from), "Copies the address");
});

test("a link to a line of a file beside the doc says where it opens", async () => {
  const linkSays = await says([]);
  assert.equal(linkSays("code.js:3", "C:/work/readme.md").under, "Opens in Files at line 3");
});
