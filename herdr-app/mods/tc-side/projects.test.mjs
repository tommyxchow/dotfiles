// Which project a session, a row and a doc are from, and what the switch over the pages leaves out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../../test/fake-host.mjs";

const { projectsIn } = await loadMod("tc-side/projects.js");
const {
  ONLY,
  PROJECTS,
  askIn,
  elsewhere,
  here,
  inRepo,
  isMany,
  lanes,
  leftOut,
  only,
  placeOf,
  projectIn,
  projectOf,
  usualIn,
  withProject,
} = await loadMod("../shared/projects.js");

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

test("a cloud session is in the repo it was started in, before its first push", () => {
  const clouds = [
    { name: "Export", repo: { host: "github.com", owner: "me", repo: "Billing" } },
    { name: "elsewhere", repo: null },
    { name: "nav", repo: { repo: "billing" } },
  ];
  const { names } = projectsIn(
    { ...base, clouds, agents: [agent("nav", tree("shop", "nav")), agent("old", tree("billing", "export"))] },
    NOW,
  );
  assert.deepEqual(names, { nav: "shop", old: "billing", export: "billing" });
});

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

test("a name or a doc's folder that's used again is in the project of the newest that was asked for", () => {
  const asks = ["shop", "blog"].map((project, i) => ({
      number: i + 1,
      project,
      by: "nav",
      links: ["/home/docs/menu/plan.md"],
    })),
    { names } = projectsIn({ ...base, agents: [], entries: [], asks }, NOW);
  assert.deepEqual([names.nav, names.menu], ["blog", "blog"]);
});

const sharing = (active, only = null, more = {}) =>
  host.reset({
    shared: {
      [PROJECTS]: { active, of: { t1: "billing" }, names: { rss: "blog" }, spaces: {}, ...more },
      [ONLY]: only,
    },
  });
const rows = [{ project: "shop" }, { project: "billing" }, { project: "blog" }, { project: "blog" }, { project: null }],
  of = (row) => row.project;

test("a row says its project only while there's more than one in what shows", () => {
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

test("one project shows its own rows, a lane those of its projects, and each counts the rest", () => {
  const all = ["shop", "billing", "blog", "dotfiles"],
    bare = ["Everyday"],
    show = (only) => (sharing(all, only, { bare }), here([...rows, { project: "dotfiles" }], of).map(of));
  assert.deepEqual(show("shop"), ["shop"]);
  assert.equal(elsewhere(rows, of), "4 more in 3 other places");
  assert.equal(elsewhere(rows.slice(0, 4), of), "3 more in billing and blog");
  assert.equal(elsewhere(rows.slice(1, 4), of), "3 in billing and blog", "with nothing else listed");
  assert.deepEqual(show("Projects"), ["shop", "billing", "blog", "blog"]);
  assert.equal(elsewhere(rows, of), "1 more in Everyday");
  assert.equal(
    elsewhere([...rows, { project: "dotfiles" }], of),
    "2 more in Everyday and Setup",
    "another lane's by the lane",
  );
  assert.deepEqual(show("Everyday"), [null]);
  assert.deepEqual(show("Setup"), ["dotfiles"]);
  assert.deepEqual([show("dotfiles"), only()], [["dotfiles"], "Setup"], "a lane's only project goes by the lane");
  assert.equal(show(null).length, 6);
  assert.equal(elsewhere(rows, of), null);
});

test("a lane of several says which project a row is from, and what has none says Everyday where it's mixed in", () => {
  const all = ["shop", "billing", "dotfiles"],
    bare = ["Everyday"];
  sharing(all, "Projects", { bare });
  assert.equal(withProject("nav", "shop"), "nav in shop");
  sharing(all, "Setup", { bare });
  assert.equal(withProject("theme", "dotfiles"), "theme");
  assert.equal(placeOf("dotfiles", true), "in dotfiles", "in a list the switch leaves whole");
  sharing(all, "Everyday", { bare });
  assert.deepEqual([placeOf(null), leftOut(null, false, "shop")], ["", ""]);
  sharing(all, null, { bare });
  assert.equal(placeOf(null), "in Everyday");
  assert.equal(leftOut(null, false, "shop"), "in Everyday", "for resting on it, or it'd pass for one in shop");
});

test("the lanes are those with something in them, by this computer's own lists too", () => {
  sharing(["shop", "ledger", "dotfiles"], "Work", { own: { Work: ["ledger"] } });
  assert.deepEqual(
    lanes().map(({ name, projects, inside }) => [name, projects, inside]),
    [
      ["Setup", ["dotfiles"], []],
      ["Projects", ["shop"], ["shop"]],
      ["Work", ["ledger"], ["ledger"]], // The lane alone wouldn't say which.
    ],
  );
  assert.deepEqual(here([{ project: "shop" }, { project: "ledger" }], of).map(of), ["ledger"]);
  sharing(["shop"], "Everyday", { bare: ["Everyday"] });
  assert.deepEqual([isMany(), only()], [true, "Everyday"]);
  sharing(["shop"], "Everyday");
  assert.deepEqual([isMany(), only()], [false, null], "with nothing in it any more it's let go of");
});

test("what's on the go also has what was asked for, and Everyday has what's in no project", () => {
  const found = (more) => {
      const { active, bare } = projectsIn({ ...base, agents: [agent("nav", tree("shop", "nav"))], ...more }, NOW);
      return [active, bare];
    },
    ask = (more) => ({ stands: "next", at: NOW, went: null, links: [], by: "", ...more }),
    one = [["shop"], []];
  assert.deepEqual(found({}), one);
  assert.deepEqual(found({ asks: [ask({ project: "blog" })] }), [["shop", "blog"], []]);
  assert.deepEqual(found({ asks: [ask({ by: "nav" })] }), one);
  assert.deepEqual(found({ asks: [ask({})] }), [["shop"], ["Everyday"]]);
  assert.deepEqual(found({ asks: [ask({ project: "Projects" })] }), [["shop"], ["Projects"]]);
  const went = (hours) => ask({ stands: "done", went: NOW - hours * HOURS });
  assert.deepEqual(found({ asks: [went(1)] }), [["shop"], ["Everyday"]]);
  assert.deepEqual(found({ asks: [went(30)] }), one, "but not for one that was over yesterday");
  const entry = (by, repo = null) => ({ by, repo, at: NOW });
  assert.deepEqual(found({ entries: [entry("old")] }), [["shop"], ["Everyday"]]);
  assert.deepEqual(
    found({ entries: [entry("nav"), entry("hq")] }),
    one,
    "a session known elsewhere, and HQ, say nothing",
  );
  assert.deepEqual(found({ entries: [entry("rss"), entry("rss", "blog")] }), [["shop", "blog"], []]);
  assert.deepEqual(found({ agents: [agent("usb", "C:/Users/me")] }), [[], ["Everyday"]]);
});

test("a link counts only to a repo that's known here, so someone else's is no project of yours", () => {
  const to = (repo) => ({ stands: "next", went: null, by: "hq", links: [`https://github.com/x/${repo}/issues/1`] }),
    at = (repo, more = {}) => {
      const found = projectsIn(
        { ...base, agents: [agent("nav", tree("shop", "nav"))], asks: [to(repo)], ...more },
        NOW,
      );
      host.reset({ shared: { [PROJECTS]: found } });
      return [found.active, found.bare, askIn(to(repo))];
    };
  assert.deepEqual(at("table"), [["shop"], ["Everyday"], null]);
  assert.deepEqual(at("Shop"), [["shop"], [], "shop"]);
  const old = [{ by: "hq", repo: "blog", at: NOW - 90 * HOURS }];
  assert.deepEqual(at("blog", { entries: old }), [["shop", "blog"], [], "blog"]);
  assert.deepEqual(at("ledger", { own: { Work: ["ledger"] } }), [["shop", "ledger"], [], "ledger"]);
});

test("what's in no project is said as Everyday beside a project that was put there", () => {
  sharing(["notes", "shop"], "notes", { own: { Everyday: ["notes"] }, bare: ["Everyday"] });
  const each = (project) => project;
  assert.equal(elsewhere(["notes", null], each), "1 more in Everyday");
  assert.equal(elsewhere([null, "shop"], each), "2 in Everyday and Projects");
});

test("a session can be called anything", () => {
  for (const by of ["constructor", "__proto__", "toString"]) {
    const asks = [{ stands: "next", went: null, links: [], by }];
    const { bare } = projectsIn({ ...base, agents: [], asks }, NOW);
    assert.deepEqual(bare, ["Everyday"], by);
    sharing(["shop"]);
    assert.equal(projectOf({ name: by }), null);
  }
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

test("one that has pushed nothing is in the project of what it was asked for, and so is the doc written for that", () => {
  const link = (folder) => `C:/Users/me/docs/${folder}/plan.md`,
    asks = [
      { project: "shop", by: "Cart", links: [`${link("cart-look")}#colors`], stands: "working" },
      { project: "billing", by: "hq", links: [link("nav")], stands: "working" },
      { project: "Projects", by: "idea", links: [link("idea")], stands: "working" },
    ];
  const { names } = projectsIn({ ...base, asks, agents: [agent("nav", tree("shop", "nav"))] }, NOW);
  assert.deepEqual(names, { nav: "shop", cart: "shop", "cart-look": "shop" });
});
