// Which project a session, a row and a doc are from, and what the switch over the pages leaves out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../../test/fake-host.mjs";

const { projectsIn } = await loadMod("tc-side/projects.js");
const { ONLY, PROJECTS, askIn, elsewhere, here, inRepo, only, projectIn, projectOf, usualIn, withProject } =
  await loadMod("../shared/projects.js");

const NOW = new Date(2026, 11, 23, 13).getTime(),
  HOURS = 3_600_000;
const main = (repo) => `C:/Users/me/Developer/${repo}`,
  tree = (repo, slug) => `C:/Users/me/.herdr/worktrees/${repo}/${slug}`;
const folders = {
  [main("shop")]: { main: main("shop"), checkout: main("shop") },
  [tree("shop", "nav")]: { main: main("shop"), checkout: tree("shop", "nav") },
  [tree("billing", "export")]: { main: main("billing"), checkout: tree("billing", "export") },
};
const agent = (name, folder, more = {}) => ({ address: `t-${name}`, name, folder, isHq: false, ...more });
const space = (id, ...tabs) => ({ id, tabs: tabs.map((tab) => ({ id: tab })) });
const base = {
  folders,
  entries: [],
  spaces: [space("s1", "a"), space("s2", "b")],
  panes: [
    { tab: "a", cwd: main("shop") },
    { tab: "b", cwd: "C:\\Users\\me\\Developer\\billing\\src" },
  ],
};

test("a worker with no tab is in its repo's project, wherever its worktree is, and HQ is in none", () => {
  const found = projectsIn(
    {
      ...base,
      agents: [
        agent("hq", main("shop"), { isHq: true }),
        agent("nav", tree("shop", "nav")),
        agent("export", tree("billing", "export")),
      ],
    },
    NOW,
  );
  assert.deepEqual(found.active, ["shop", "billing"]);
  assert.deepEqual(found.of, { "t-nav": "shop", "t-export": "billing" });
});

test("something HQ did in a repo doesn't put all it did there", () => {
  const entries = [
      { by: "hq", repo: "shop", at: NOW },
      { by: "nav", repo: "shop", at: NOW },
    ],
    { names } = projectsIn({ ...base, agents: [], entries }, NOW);
  assert.deepEqual([names.hq, names.nav], [undefined, "shop"]);
});

test("HQ alone in a repo doesn't put that one on the go beside the one its worker is in", () => {
  const found = projectsIn(
    { ...base, agents: [agent("hq", main("shop"), { isHq: true }), agent("export", tree("billing", "export"))] },
    NOW,
  );
  assert.deepEqual(found.active, ["billing"]);
});

test("each project goes to the space with a tab in its repo, a plain shell's too, and none to a repo that only starts alike", () => {
  const agents = [agent("nav", tree("shop", "nav")), agent("export", tree("billing", "export"))];
  assert.deepEqual(projectsIn({ ...base, agents }, NOW).spaces, { shop: "s1", billing: "s2" });
  assert.deepEqual(projectsIn({ ...base, agents, panes: [{ tab: "a", cwd: main("shop-old") }] }, NOW).spaces, {});
});

test("a project whose session closed today is still on the go, and yesterday's isn't, though its session's name is known", () => {
  const entries = [
    { repo: "blog", by: "rss", at: NOW - HOURS },
    { repo: "site", by: "Nav-menu", at: NOW - 30 * HOURS },
  ];
  const found = projectsIn({ ...base, entries, agents: [agent("nav", tree("shop", "nav"))] }, NOW);
  assert.deepEqual(found.active, ["shop", "blog"]);
  assert.deepEqual([found.names.rss, found.names["nav-menu"]], ["blog", "site"]);
});

const sharing = (active, only = null) =>
  host.reset({
    shared: { [PROJECTS]: { active, of: { t1: "billing" }, names: { rss: "blog" }, spaces: {} }, [ONLY]: only },
  });
const rows = [{ project: "shop" }, { project: "billing" }, { project: "blog" }, { project: "blog" }, { project: null }],
  of = (row) => row.project;

test("a row says its project only while there's more than one and all of them show", () => {
  sharing(["shop"]);
  assert.equal(withProject("nav", "shop"), "nav");
  sharing(["shop", "billing"]);
  assert.equal(withProject("nav", "shop"), "nav in shop");
  assert.equal(withProject(null, "shop"), "in shop");
  assert.equal(inRepo({ repo: "shop", title: "CI failed on a push to main in shop" }), "");
  sharing(["shop", "billing"], "shop");
  assert.equal(withProject("nav", "shop"), "nav");
  assert.equal(withProject("nav", "shop", true), "nav in shop", "in a list the switch leaves whole");
  sharing(["shop", "customer-email-verification-service"]);
  assert.equal(withProject("resend", "customer-email-verification-service"), "resend in customer…service");
});

test("one project shows its own rows and those of no known project, and counts the rest", () => {
  sharing(["shop", "billing", "blog"], "shop");
  assert.deepEqual(here(rows, of).map(of), ["shop", null]);
  assert.equal(elsewhere(rows, of), "3 more in billing and blog");
  assert.equal(elsewhere(rows.slice(1, 4), of), "3 in billing and blog", "with nothing else listed");
  sharing(["shop", "billing", "blog"]);
  assert.equal(here(rows, of).length, 5);
  assert.equal(elsewhere(rows, of), null);
});

test("one that's no longer on the go is let go of, so nothing stays hidden with no switch to bring it back", () => {
  sharing(["shop", "billing"], "blog");
  assert.equal(only(), null);
  sharing(["blog"], "blog");
  assert.equal(only(), null);
});

test("a session is known by its address, and by its name once it has closed", () => {
  sharing(["shop", "billing"]);
  assert.deepEqual(
    [projectOf({ address: "t1" }), projectOf({ name: "RSS" }), projectOf({ address: "t9" })],
    ["billing", "blog", null],
  );
});

test("a project whose sessions have all closed still goes to its space, and so does the one HQ runs in", () => {
  const entries = [{ repo: "Billing", by: "export", at: NOW }],
    found = projectsIn({ ...base, entries, agents: [agent("nav", tree("shop", "nav"))] }, NOW);
  assert.equal(found.spaces.Billing, "s2");
  const shop = projectsIn(
    { ...base, entries: [{ repo: "shop", by: "nav", at: NOW }], agents: [agent("hq", main("shop"), { isHq: true })] },
    NOW,
  );
  assert.deepEqual([shop.active, shop.spaces.shop], [["shop"], "s1"]);
  const docs = projectsIn(
    {
      ...base,
      entries: [{ repo: "docs", by: "old", at: NOW }],
      agents: [agent("nav", tree("shop", "nav"))],
      panes: [{ tab: "a", cwd: `${main("shop")}/docs` }],
    },
    NOW,
  );
  assert.equal(docs.spaces.docs, undefined, "but not to another project's for a folder called that");
});

test("the log's name in another letter case is the same project", () => {
  const found = projectsIn(
    { ...base, entries: [{ repo: "Shop", by: "old", at: NOW }], agents: [agent("nav", tree("shop", "nav"))] },
    NOW,
  );
  assert.deepEqual([found.active, found.names.old], [["shop"], "shop"]);
});

test("a long list goes through the switch in one reading, also at a click", (t) => {
  // One reading lasts 40ms at most (one-read.js), and a busy machine can hold a test up for longer.
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  sharing(["shop", "billing"], "shop");
  let reads = 0;
  const its = host.state.shared[PROJECTS];
  Object.defineProperty(host.state.shared, PROJECTS, {
    configurable: true,
    enumerable: true,
    get: () => {
      reads += 1;
      return its;
    },
  });
  assert.equal(
    here(
      Array.from({ length: 300 }, (_, i) => ({ repo: i % 2 ? "shop" : "billing" })),
      projectIn,
    ).length,
    150,
  );
  assert.equal(reads, 1);
});

const many = (shop, billing = 0, blog = 0) => [
  ...Array(shop).fill("shop"),
  ...Array(billing).fill("billing"),
  ...Array(blog).fill("blog"),
];
test("a list leaves out the project two thirds of its rows share, and a few rows or an even mix each say their own", () => {
  sharing(["shop", "billing", "blog"]);
  const fresh = (projects) => usualIn({}, "rows", projects);
  assert.equal(fresh(many(11, 1)), "shop");
  assert.equal(fresh([...many(4), null, null, null]), "shop", "what has none counts for neither side");
  assert.equal(fresh(many(3)), null);
  assert.equal(fresh(many(5, 4)), null);
  assert.equal(fresh(many(3, 2, 2)), null);
  assert.equal(fresh([]), null);
  assert.equal(withProject("nav", "shop", false, "shop"), "nav");
  assert.equal(withProject("nav", "billing", false, "shop"), "nav in billing");
  assert.equal(inRepo({ repo: "shop" }, false, "shop"), "");
  sharing(["shop"]);
  assert.equal(fresh(many(11, 1)), null, "with one project nothing says it anyway");
});

test("one session more or less doesn't change which project a list leaves out, and a clear change does", () => {
  sharing(["shop", "billing"]);
  const page = {},
    at = (shop, billing) => usualIn(page, "agents", many(shop, billing));
  const seen = [at(3, 1), at(3, 2), at(4, 2), at(3, 2), at(3, 3), at(2, 1), at(4, 2)];
  assert.deepEqual(seen, ["shop", "shop", "shop", "shop", "shop", "shop", "shop"]);
  assert.deepEqual([at(2, 3), at(3, 3), at(2, 4), at(3, 4)], [null, null, "billing", "billing"]);
  assert.equal(at(1, 1), null, "with next to nothing left each says its own");
  assert.equal(usualIn(page, "activity", many(1, 5)), "billing", "each list has its own");
});

test("a request is in the project it says, else in its session's, else where its links go", () => {
  sharing(["shop", "billing"]);
  const to = (repo) => [`https://github.com/me/${repo}/commit/1a2b3c`];
  assert.equal(askIn({ by: "rss", project: "Shop", links: [] }), "shop", "as the switch has its name");
  assert.equal(askIn({ by: "rss", links: to("shop") }), "blog");
  assert.equal(askIn({ by: "hq", links: to("shop") }), "shop");
  assert.equal(askIn({ by: "rss", project: "Everyday", links: to("shop") }), null, "one put in Everyday is in none");
  assert.equal(askIn({ by: "", links: [] }), null);
});
