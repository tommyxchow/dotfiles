// The pull requests that wait for your review: the script that asks GitHub, and the list in the sidebar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { host, loadMod, find, findAll, icons, text, focus_handle, nested, changeShown } from "../../test/fake-host.mjs";
import { nodeAs } from "../../test/node-as.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { hostsIn, reviewOf } from "./reviews.mjs";

const HOUR = 3_600_000,
  DAY = 24 * HOUR,
  ME = "U_me";

// ---- what GitHub says

const event = (id, createdAt) => ({ createdAt, requestedReviewer: id && { id } });
const pr = (more = {}) => ({
  number: 7,
  title: "feat: seven",
  url: "https://git.example.com/a/shop/pull/7",
  createdAt: "2026-12-01T10:00:00Z",
  additions: 310,
  deletions: 41,
  changedFiles: 12,
  author: { login: "ada", name: "Ada Lovelace" },
  repository: { name: "shop" },
  statusCheckRollup: { state: "SUCCESS" },
  reviewRequests: { nodes: [{ requestedReviewer: { id: ME } }] },
  timelineItems: { nodes: [event(ME, "2026-12-02T10:00:00Z"), event("U_other", "2026-12-03T10:00:00Z")] },
  ...more,
});

test("the wait counts from when you were last asked, or your team was, and from its start when that can't be told", () => {
  const asked = (more) => new Date(reviewOf(pr(more), ME).asked).toISOString().slice(0, 10);
  assert.equal(
    asked({ timelineItems: { nodes: [event(ME, "2026-12-02T10:00:00Z"), event(ME, "2026-12-05T10:00:00Z")] } }),
    "2026-12-05",
    "asked again",
  );
  const team = {
    reviewRequests: {
      nodes: [{ requestedReviewer: { id: "T_web", name: "Web" } }, { requestedReviewer: { id: "U_other" } }],
    },
  };
  assert.equal(
    asked({
      ...team,
      timelineItems: { nodes: [event("T_web", "2026-12-04T10:00:00Z"), event("U_other", "2026-12-06T10:00:00Z")] },
    }),
    "2026-12-04",
  );
  assert.equal(
    asked({ timelineItems: { nodes: [event(null, "2026-12-06T10:00:00Z")] } }),
    "2026-12-06",
    "a team it may not name",
  );
  assert.equal(asked({ timelineItems: null }), "2026-12-01");
});

test("the servers are the ones gh is signed in to, and nothing else in its file is read as one", () => {
  const file =
    'github.com:\r\n    git_protocol: https\r\n    users:\r\n        me:\r\n    oauth_token: abc\r\n# old.example.com:\r\n"git.example.com:8443":\n    user: me\n';
  assert.deepEqual(hostsIn(file), ["github.com", "git.example.com:8443"]);
  assert.deepEqual(hostsIn("", { GH_TOKEN: "x" }), ["github.com"]);
  assert.deepEqual(hostsIn(file, { GH_HOST: "git.example.org", GITHUB_TOKEN: "x" }), [
    "git.example.org",
    "github.com",
    "git.example.com:8443",
  ]);
  assert.deepEqual(hostsIn(""), []);
});

// Runs the script with a `gh` that is node under another name. `answers` is { stdout, stderr, code } for each server, with
// `fewer` as what it says when it's asked again for a smaller number.
function run(answers, settings, added) {
  const root = tempFolder("reviews-"),
    log = join(root, "log"),
    fake = join(root, "fake.cjs");
  mkdirSync(join(root, "gh"));
  if (settings !== undefined) {
    mkdirSync(join(root, ".config/tc"), { recursive: true });
    writeFileSync(join(root, ".config/tc/reviews.json"), JSON.stringify(settings));
    if (added !== undefined) writeFileSync(join(root, ".config/tc/chat.json"), added);
  }
  writeFileSync(
    join(root, "gh/hosts.yml"),
    Object.keys(answers)
      .map((name) => `${name}:\n    user: me\n`)
      .join(""),
  );
  mkdirSync(join(root, "bin"));
  nodeAs(join(root, "bin/gh"));
  writeFileSync(log, "");
  writeFileSync(
    fake,
    `if (/(^|[\\\\/])gh(\\.exe)?$/.test(process.argv0)) {
    const args = process.execArgv.concat(process.argv.slice(1)), all = ${JSON.stringify(answers)}[args[args.indexOf("--hostname") + 1]], it = args.includes("after=second") ? all.second : args.includes("most=10") ? all.fewer : all;
    require("fs").appendFileSync(${JSON.stringify(log)}, JSON.stringify(args) + "\\n");
    process.stdout.write(it.stdout ?? ""); process.stderr.write(it.stderr ?? "");
    process.exit(it.code ?? 0);
  }`,
  );
  const env = {
    ...process.env,
    HOME: root,
    USERPROFILE: root,
    PATH: `${join(root, "bin")}${delimiter}${process.env.PATH}`,
    GH_CONFIG_DIR: join(root, "gh"),
    NODE_OPTIONS: `--require=${JSON.stringify(fake.replaceAll("\\", "/"))}`,
  };
  for (const name of ["Path", "GH_HOST", "GH_TOKEN", "GITHUB_TOKEN"]) delete env[name];
  const out = execFileSync(process.execPath, [fileURLToPath(new URL("./reviews.mjs", import.meta.url))], {
    encoding: "utf8",
    env,
  });
  return {
    ...JSON.parse(out),
    asked: readFileSync(log, "utf8")
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line)),
  };
}

const found = (nodes, named = [], own = []) =>
  JSON.stringify({
    data: {
      viewer: { id: ME, pullRequests: { nodes: own } },
      named: { nodes: named },
      all: { issueCount: nodes.length, nodes },
    },
  });

test("To review puts the most recent request first, including team requests", async () => {
  const { names } = await sidebar({ kept: answer([review(1, 4), review(2, 1, { mine: false }), review(3, 2)]) });
  assert.deepEqual(names(), [2, 3, 1]);
});

test("both limited searches ask for the newest, and optional filters leave Your PRs alone", () => {
  const older = pr({ reviewRequests: { nodes: [{ asCodeOwner: true, requestedReviewer: { id: ME } }] } }),
    byHand = pr({ number: 8, url: older.url.replace("/7", "/8") }),
    other = pr({ number: 9, url: older.url.replace("shop", "books") }),
    team = pr({
      number: 10,
      url: older.url.replace("/7", "/10"),
      reviewRequests: { nodes: [{ requestedReviewer: { id: "team", name: "Sales" } }] },
    }),
    server = {
      "git.example.com": {
        stdout: found([older, byHand, team, other], [], [{ ...other, repository: { nameWithOwner: "a/books" } }]),
      },
    };
  const plain = run(server);
  assert.equal(plain.hosts["git.example.com"].reviews.length, 4);
  assert.equal(plain.asked[0].filter((arg) => arg.includes("sort:created-desc")).length, 2);
  const { hosts, asked } = run(server, { repos: ["a/shop"], byHand: true });
  assert.ok(asked[0].some((arg) => arg.includes("repo:a/shop")));
  assert.deepEqual(
    hosts["git.example.com"].reviews.map((one) => one.number),
    [8],
  );
  assert.equal(hosts["git.example.com"].own.length, 1);
  const broken = run(server, { repos: "shop" }).hosts["git.example.com"];
  assert.match(broken.warning, /reviews.json/);
  assert.equal(broken.reviews, undefined);
  assert.equal(broken.own.length, 1);
});

const firstTwenty = () => {
  const nodes = Array.from({ length: 20 }, (_, i) =>
    pr({
      number: i + 1,
      url: `https://git.example.com/a/shop/pull/${i + 1}`,
      reviewRequests: { nodes: [{ asCodeOwner: true, requestedReviewer: { id: ME } }] },
    }),
  );
  const { data } = JSON.parse(found(nodes, nodes));
  data.all.issueCount = 32;
  data.named.pageInfo = { hasNextPage: true, endCursor: "second" };
  return JSON.stringify({ data });
};

test("a repo filter still reports 32 requests when only 20 are shown", () => {
  const { hosts, asked } = run({ "git.example.com": { stdout: firstTwenty() } }, { repos: ["a/shop"] });
  assert.equal(hosts["git.example.com"].total, 32);
  assert.equal(asked.length, 1);
});

test("an unassigned repository filter stays local with two hosts", () => {
  const page = { stdout: firstTwenty() };
  const held = run({ "github.com": page, "git.example.com": page }, { repos: ["c/undecided"] });
  assert.doesNotMatch(JSON.stringify(held.asked), /undecided/);
  for (const result of Object.values(held.hosts)) {
    assert.match(result.warning, /host\/owner\/repo/);
    assert.deepEqual(result.reviews, []);
    assert.equal(result.total, 0);
    assert.deepEqual(result.own, []);
  }
});

test("each page uses only that host's filters, and an ambiguous name stays local", () => {
  const page = { stdout: firstTwenty(), second: { stdout: found([], [pr()]) } };
  const servers = { "github.com": page, "git.example.com:8443": page };
  const { hosts, asked } = run(servers, {
    byHand: true,
    repos: ["git.example.com:8443/a/shop", "github.com/" + "b/books", "c/undecided"],
  });
  assert.equal(asked.length, 4);
  for (const args of asked) {
    const host = args[args.indexOf("--hostname") + 1];
    const work = host === "git.example.com:8443";
    assert.match(args.join(" "), work ? /repo:a\/shop/ : /repo:b\/books/);
    assert.doesNotMatch(args.join(" "), work ? /books|undecided/ : /shop|undecided/);
    assert.match(hosts[host].warning, /host\/owner\/repo/);
    assert.doesNotMatch(hosts[host].warning, /undecided/);
  }
});

test("by hand finds a personal request behind twenty automatic ones without fetching Your PRs twice", () => {
  const second = {
    stdout: JSON.stringify({
      data: {
        named: {
          nodes: [pr({ number: 23, url: "https://git.example.com/a/shop/pull/23" })],
          pageInfo: { hasNextPage: false },
        },
      },
    }),
  };
  const ask = (second) =>
    run({ "git.example.com": { stdout: firstTwenty(), second } }, { byHand: true, repos: ["a/shop"] });
  const { hosts, asked } = ask(second);
  assert.deepEqual(
    hosts["git.example.com"].reviews.map((one) => one.number),
    [23],
  );
  assert.equal(hosts["git.example.com"].total, 1);
  assert.equal(asked.length, 2);
  assert.match(asked[1].join(" "), /repo:a\/shop/);
  assert.doesNotMatch(asked[1].join(" "), /pullRequests\(|all: search/);
  const offline = ask({ code: 1 }).hosts["git.example.com"];
  assert.equal(offline.reviews, undefined);
  assert.deepEqual(offline.own, []);
});

test("a chat request goes once closed, merged or reviewed on this commit", () => {
  const added = [{ pr: pr().url, at: "2026-12-03T12:00:00Z", why: "Check totals" }];
  const rows = (state, oid) => {
    const extra = pr({ state, headRefOid: "new", viewerLatestReview: { commit: { oid }, state: "COMMENTED" } });
    const data = { ...JSON.parse(found([])).data, added0: { pullRequest: extra } };
    return run({ "git.example.com": { stdout: JSON.stringify({ data }) } }, { added }).hosts["git.example.com"].reviews;
  };
  assert.deepEqual(
    rows("OPEN", "old").map(({ why, asked }) => [why, asked]),
    [["Check totals", Date.parse(added[0].at)]],
  );
  for (const state of ["CLOSED", "MERGED", "OPEN"]) assert.deepEqual(rows(state, state === "OPEN" ? "new" : "old"), []);
});

test("a missing chat file starts empty, a broken one keeps To review and still updates Your PRs", () => {
  const own = pr({ repository: { nameWithOwner: "a/shop" } }),
    data = { ...JSON.parse(found([pr()], [], [own])).data, added0: { pullRequest: pr({ state: "OPEN" }) } };
  const ask = (text) => run({ "git.example.com": { stdout: JSON.stringify({ data }) } }, { added: "chat.json" }, text);
  assert.equal(
    ask(JSON.stringify([{ pr: pr().url, at: Date.now(), why: "Read the sums" }])).hosts["git.example.com"].reviews[0]
      .why,
    "Read the sums",
  );
  const empty = ask().hosts["git.example.com"];
  assert.equal(empty.reviews.length, 1);
  assert.equal(empty.partial, false);
  const broken = ask("[").hosts["git.example.com"];
  assert.match(broken.warning, /chat.json/);
  assert.equal(broken.partial, true);
  assert.equal(broken.reviews, undefined);
  assert.equal(broken.own.length, 1);
});

test("only NOT_FOUND drops a missing chat request, keeping new reviews and other chat additions", () => {
  const added = [8, 9].map((n) => ({ pr: pr().url.replace("/7", `/${n}`), at: Date.now(), why: "Read the sums" })),
    data = {
      ...JSON.parse(found([pr()])).data,
      added0: null,
      added1: { pullRequest: pr({ number: 9, url: added[1].pr, state: "OPEN" }) },
    },
    ask = (type) =>
      run(
        {
          "git.example.com": {
            code: 1,
            stdout: JSON.stringify({ data, errors: [{ type, path: ["added0", "pullRequest"] }] }),
          },
        },
        { added },
      ).hosts["git.example.com"];
  const ok = ask("NOT_FOUND");
  assert.deepEqual(
    ok.reviews?.map(({ number }) => number),
    [7, 9],
  );
  assert.match(ok.warning, /added0/);
  assert.equal(ok.partial, false);
  assert.equal(ask("INTERNAL").reviews, undefined);
});

test("your pull outside a checkout waits for review only on a newer head without a failed check", () => {
  const one = pr({
    repository: { nameWithOwner: "a/shop" },
    reviewDecision: "CHANGES_REQUESTED",
    headRefOid: "new",
    commits: { nodes: [{ commit: { oid: "new", committedDate: "2026-12-19T10:02:00Z" } }] },
    reviews: { nodes: [{ submittedAt: "2026-12-19T10:01:00Z", commit: { oid: "old" } }] },
  });
  const { hosts, asked } = run({
    "git.example.com": {
      stdout: found(
        [],
        [],
        [
          one,
          { ...one, statusCheckRollup: { state: "FAILURE" } },
          { ...one, reviews: { nodes: [{ submittedAt: "2026-12-19T10:03:00Z" }] } },
        ],
      ),
    },
  });
  assert.deepEqual(
    hosts["git.example.com"].own.map((item) => item.review),
    ["rereview", "changes", "changes"],
  );
  assert.match(asked[0].join(" "), /reviews\(last: 1, states: \[CHANGES_REQUESTED\]\)/);
});

test("a single Enterprise sign-in gets your open PRs and reviews together without a newer search type", () => {
  const one = pr({
    repository: { nameWithOwner: "A/Shop" },
    headRefName: "cart",
    headRefOid: "new",
    reviewDecision: "CHANGES_REQUESTED",
    updatedAt: "2024-10-01T12:00:00Z",
  });
  const { hosts, asked } = run({
    "git.example.com": { stdout: found([pr()], [], [one, { ...one, number: 9, isDraft: true }]) },
  });
  assert.equal(asked.length, 1);
  assert.equal(asked[0][asked[0].indexOf("--hostname") + 1], "git.example.com");
  const query = asked[0].find((arg) => arg.startsWith("query="));
  assert.match(query, /viewer\s*\{[^}]*pullRequests\([^)]*states:\s*\[?OPEN/);
  assert.doesNotMatch(query, /ISSUE_ADVANCED/);
  assert.equal(hosts["git.example.com"].reviews.length, 1);
  assert.equal(hosts["git.example.com"].own[0].sha, "new");
  assert.equal(hosts["git.example.com"].own[0].opened, Date.parse(one.createdAt));
  assert.deepEqual(
    hosts["git.example.com"].own.map(({ repo, review, ci, at }) => [repo, review, ci, at]),
    [
      ["git.example.com/a/shop", "changes", "passed", Date.parse(one.updatedAt)],
      ["git.example.com/a/shop", "draft", "passed", Date.parse(one.updatedAt)],
    ],
  );
});

test("each server is asked once, only to read, and one that gives no answer doesn't take the others with it", () => {
  const { hosts, asked } = run({
    "github.com": { stdout: found([pr()], [pr()]) },
    "git.example.com": { stderr: "error connecting to git.example.com\ncheck your internet connection", code: 1 },
    // One organization wants another sign-in: gh fails and still prints the rest.
    "git.example.org": {
      stdout: found([null, {}, pr({ number: 8 })]),
      stderr: "Resource protected by organization SAML enforcement",
      code: 1,
    },
  });
  assert.deepEqual(
    [hosts["github.com"].reviews.length, hosts["git.example.org"].reviews.map((one) => one.number)],
    [1, [8]],
  );
  assert.ok(!hosts["git.example.org"].partial, "both lists arrived despite gh's error");
  assert.equal(
    hosts["git.example.com"].error,
    "gh api graphql on git.example.com: error connecting to git.example.com",
  );
  assert.equal(asked.length, 3);
  for (const args of asked) {
    assert.deepEqual([basename(args[0]), args[1]], ["api", "graphql"]);
    assert.match(
      args.join(" "),
      /named=user-review-requested:@me is:open is:pr draft:false archived:false .* all=review-requested:@me is:open is:pr draft:false archived:false /,
    );
    assert.doesNotMatch(args.join(" "), /mutation|--method|-X\b/);
  }
  assert.deepEqual(run({}).hosts, {}, "signed in to nothing");
});

test("a partial GraphQL answer updates the list it could read and keeps the other one", async () => {
  const one = pr({ repository: { nameWithOwner: "a/shop" }, updatedAt: "2026-12-20T12:00:00Z" });
  const repo = "git.example.com/a/shop",
    first = JSON.parse(found([], [], [one])),
    second = JSON.parse(found([pr({ number: 9, url: "https://x/pull/9" })]));
  first.data.all = null;
  second.data.viewer.pullRequests = null;
  const partial = (response) => run({ "git.example.com": { stdout: JSON.stringify(response), code: 1 } }).hosts;
  let said = { "git.example.com": answer([review(8, 2)]) };
  const { row, tick, names } = await sidebar({ says: () => said }),
    now = Date.now();
  for (const [i, response, number] of [
    [1, first, 8],
    [2, second, 9],
  ]) {
    said = partial(response);
    await tick(now + i * 121_000);
    assert.deepEqual(names(), [number]);
    assert.ok(row(`work-pr-${repo}-7`));
    assert.equal(row("github-notice"), null, "a brief miss on either list stays quiet");
  }
  await tick(now + 20 * 60_000);
  assert.match(text(row("github-notice")), /Couldn't refresh/, "the other list's successes don't reset the clock");
});

test("one that wants you by name is there however many a team has, and a server that gives up is asked for fewer", () => {
  const old = Array.from({ length: 3 }, (_, i) => pr({ number: i, url: `https://git.example.com/a/shop/pull/${i}` }));
  const { hosts, asked } = run({
    "github.com": { stdout: found(old, [pr({ number: 99, url: "https://git.example.com/a/shop/pull/99" })]) },
    "git.example.com": { stderr: "gh: HTTP 502", code: 1, fewer: { stdout: found([pr()]) } },
    "git.example.org": {
      stderr: "invalid character '<' looking for beginning of value",
      code: 1,
      fewer: { stderr: "gh: HTTP 502", code: 1 },
    },
  });
  assert.deepEqual(
    hosts["github.com"].reviews.map((one) => one.number).sort((a, b) => a - b),
    [0, 1, 2, 99],
  );
  assert.equal(hosts["git.example.com"].reviews.length, 1);
  assert.equal(hosts["git.example.org"].error, "gh api graphql on git.example.org: gh: HTTP 502", "and only once more");
  assert.equal(asked.length, 5);
});

// ---- the sidebar

const review = (number, hours, more = {}) => ({
  number,
  title: `feat(shop): add part ${number}`,
  url: `https://x/pull/${number}`,
  repo: "shop",
  by: "Ada Lovelace",
  added: 310,
  removed: 41,
  files: 12,
  ci: "passed",
  mine: true,
  team: null,
  asked: Date.now() - hours * HOUR - 1000,
  ...more,
});
const answer = (reviews, total = reviews.length) => ({ total, reviews });
const claude = { name: "Claude Code", key: "claude", agent: true };

// The Agents part, with `kept` as what was last said and `says()` what the script answers next.
async function sidebar({
  kept = null,
  says = () => null,
  width = 362,
  asked = Date.now(),
  storage = {},
  agents = true,
  ...state
} = {}) {
  const tasks = [],
    ticks = [],
    after = [],
    opened = [],
    asks = [];
  host.reset({
    props: { part: "agents" },
    sidebarWidth: width,
    spaces: [{ id: "s1", name: "app", tabs: [{ id: "t1", name: "1" }] }],
    terminals: agents
      ? [
          {
            address: "nav",
            name: "nav",
            state: "live",
            status: "working",
            program: claude,
            cwd: "/code/nav",
            created_ms: 1,
          },
        ]
      : [],
    agents: agents
      ? [
          {
            address: "nav",
            status: "working",
            pane: "p1",
            tab: "t1",
            space: "s1",
            space_name: "app",
            tab_name: "1",
            title: "",
            program: claude,
            seq: 1,
            pinned: false,
            focused: false,
          },
        ]
      : [],
    localStorage: {
      ...(kept && { reviews: JSON.stringify({ asked, hosts: { "github.com": { at: Date.now(), ...kept } } }) }),
      ...storage,
    },
    exec: async (_node, args) => {
      if (!args[0].endsWith("reviews.mjs")) return new Promise(() => {});
      asks.push(args);
      const said = says();
      return said?.code ? said : { code: 0, stdout: JSON.stringify({ hosts: said }), stderr: "" };
    },
    ...state,
  });
  const cx = {
    new: (View, props) => nested(View, props, cx),
    focus_handle,
    redraws: 0,
    timer: { every: (ms, fn) => ticks.push([ms, fn]), after: (_ms, fn) => after.push(fn) },
    notify() {
      cx.redraws++;
    },
    stop_propagation() {},
    open_url: (url) => opened.push(url),
    sleep: () => new Promise(() => {}),
    spawn: (fn) => {
      tasks.push(fn(cx));
    },
  };
  const { default: SheetSide } = await loadMod("tc-side/main.js"),
    side = new SheetSide();
  side.init(null, cx);
  const row = (id) => find(side.render(cx), id),
    settle = async () => {
      for (let i = 0; i < 6; i++) await new Promise((resolve) => setImmediate(resolve));
    };
  const hover = (id, on) => {
    side.render(cx);
    for (const fn of after.splice(0)) fn(cx);
    row(`row-work-${id}`).handlers.on_hover(on, cx);
    for (const fn of after.splice(0)) fn(cx);
  };
  const card = (id) => {
    hover(id, true);
    return row(`work-${id}-inside`);
  };
  await settle();
  // Counts only the redraws this list asks for, since other parts of the sidebar ask for some of their own.
  const its = {
    ...cx,
    redraws: 0,
    notify() {
      its.redraws++;
    },
    spawn: (fn) => {
      fn(its);
    },
  };
  return {
    side,
    cx,
    its,
    row,
    card,
    hover,
    settle,
    opened,
    asks,
    tick: async (now) => {
      side.sections.reviews.tick(its, now);
      await settle();
    },
    names: () =>
      findAll(side.render(cx), (n) => /^work-row-review-/.test(n.elementId ?? "")).map((n) =>
        Number(n.elementId.split("/").at(-1)),
      ),
  };
}

test("a review with no change kind keeps its pull request mark distinct from its heading", async () => {
  const { row } = await sidebar({ kept: answer([review(7, 3, { title: "Show the total" })]) });
  const mark = icons(row("work-review-https://x/pull/7"))[0];
  assert.equal(mark, "git-pull-request.svg");
  assert.ok(!icons(row("section-reviews")).includes(mark));
});

test("a sidebar review with a checkout opens Changes and its arrow opens only GitHub", async () => {
  const url = "https://github.com/ada/shop/pull/7",
    { row, opened, cx } = await sidebar({ kept: answer([review(7, 3, { url })]) }),
    { tellKept } = await loadMod("../shared/tell.js");
  tellKept("tc.checkouts", { "github.com/ada/shop": { folder: "/code/shop", on: null } });
  host.state.layout = { id: "root", children: [{ id: "panel", hidden: true }] };
  const reviewRow = row(`work-review-${url}`);
  find(reviewRow, `github-review-${url}`).handlers.on_click({}, cx);
  assert.deepEqual(opened, [url]);
  assert.equal(changeShown(), null);
  reviewRow.handlers.on_click({}, cx);
  assert.equal(changeShown().pull, url);
  assert.deepEqual(opened, [url]);
});

test("a row says what it is and how long it has waited, over your own pull requests, and a press opens GitHub", async () => {
  const own = {
    folders: { "/code/nav": { checkout: "/code/nav", repo: "/r", branch: "nav", made: [] } },
    repos: {
      "/r": {
        pushes: [],
        prs: [
          { number: 9, title: "feat: mine", url: "https://x/pull/9", branch: "old", review: "open", ci: null, at: 1 },
        ],
      },
    },
  };
  const { side, cx, row, opened } = await sidebar({
      kept: answer([review(7, 3)]),
      storage: { pipeline: JSON.stringify(own) },
    }),
    id = "review-https://x/pull/7",
    whole = text(side.render(cx));
  assert.ok(whole.indexOf("To review") > 0 && whole.indexOf("To review") < whole.indexOf("Your PRs"));
  assert.equal(text(row("section-reviews")), "To review1");
  assert.equal(row("section-reviews").tip, "Pull requests waiting for your review");
  assert.equal(text(row(`work-${id}`)), "Add part 73h");
  row(`work-${id}`).handlers.on_click({}, cx);
  assert.deepEqual(opened, ["https://x/pull/7"]);
  assert.match(text(row(`work-${id}`)), /Opening…/);
  let list = 0;
  side.sections.cards.redraw = () => {
    list++;
  };
  row(`work-${id}`).handlers.on_click({}, cx);
  assert.equal(list, 1, "the row that said it before draws too, not only the one pressed");
});

test("GitHub is asked every two minutes while the window shows, not again by a new copy of the sidebar, and only a change draws", async () => {
  let said = { "github.com": answer([]) };
  const { side, its, asks, tick, names } = await sidebar({ kept: answer([]), says: () => said }),
    now = Date.now();
  assert.equal(asks.length, 0, "it was asked just before");
  await tick(now + 60_000);
  assert.equal(asks.length, 0);
  await tick(now + 121_000);
  assert.deepEqual([asks.length, its.redraws], [1, 0], "the same answer");
  said = { "github.com": answer([review(7, 3)]) };
  await tick(now + 242_000);
  assert.deepEqual([asks.length, names()], [2, [7]]);
  assert.equal(its.redraws, 1);
  host.state.window = { visible: false };
  side.sections.reviews.found.asked = 0;
  await tick(now + 900_000);
  assert.equal(asks.length, 2, "hidden");
});

test("more reveals the other authored PRs from the same answer, with no extra read", async () => {
  const repo = "git.example.org/me/shop",
    now = Date.now(),
    own = Array.from({ length: 100 }, (_, i) => ({
      repo,
      number: i + 1,
      title: `Part ${i + 1}`,
      url: `https://${repo}/pull/${i + 1}`,
      review: "open",
      at: now - i,
    }));
  const { row, cx, asks, opened } = await sidebar({
    says: () => ({ "git.example.org": { ...answer([]), own } }),
    agents: false,
  });
  const last = () => row(`work-pr-${repo}-100`);
  assert.equal(text(row("section-prs")), "Your PRs100");
  assert.equal(last(), null);
  row("prs-more").handlers.on_click(null, cx);
  last().handlers.on_click({}, cx);
  assert.deepEqual(opened, [own.at(-1).url]);
  row("prs-more").handlers.on_click(null, cx);
  assert.equal(last(), null);
  assert.equal(asks.length, 1);
});

test("a sign-in gap is visible once, including folded, and a healthy Enterprise-only answer clears it", async () => {
  let said = {};
  const { row, tick, side, cx } = await sidebar({ says: () => said, agents: false });
  const now = Date.now();
  assert.equal(text(side.render(cx)).match(/Sign in with gh/g)?.length, 1);
  assert.ok(side.sections.cells().some(({ id }) => id === "reviews"));
  assert.match(text(row("github-notice")), /reviews and PRs/);
  assert.deepEqual(icons(row("github-notice")), ["info.svg"]);
  said = { "git.example.org": answer([]) };
  await tick(now + 121_000);
  assert.equal(row("github-notice"), null);
  assert.equal(row("section-reviews"), null);
  said = {
    "git.example.org": { error: "gh: Bad credentials (HTTP 401)" },
    "second.example.org": answer([review(8, 1)]),
  };
  await tick(now + 242_000);
  assert.match(text(row("github-notice")), /Sign in/);
  assert.doesNotMatch(text(row("github-notice")), /example|401/);
  assert.ok(row("work-review-https://x/pull/8"));
  said = { "git.example.org": answer([]) };
  for (const look of [3, 4, 5]) {
    await tick(now + look * 121_000);
    assert.match(text(row("github-notice")), /Signed out/, `look ${look}`);
    assert.equal(row("work-review-https://x/pull/8"), null);
  }
  said = { ...said, "second.example.org": { error: "server down" } };
  await tick(now + 6 * 121_000);
  assert.match(text(row("github-notice")), /Signed out/, "the server hasn't answered yet");
  said = { "git.example.org": { ...answer([]), more: true }, "second.example.org": answer([]) };
  await tick(now + 7 * 121_000);
  assert.match(text(row("github-notice")), /100 PRs/);
});

test("you can dismiss a missing server until the next sign-out", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const both = { "git.example.org": answer([]), "second.example.org": answer([]) },
    one = { "git.example.org": answer([]) };
  let said = both;
  const { row, cx, tick } = await sidebar({ says: () => said });
  const refresh = async (hosts) => {
    said = hosts;
    t.mock.timers.tick(121_000);
    await tick(Date.now());
  };
  await refresh(one);
  assert.match(text(row("github-notice")), /Signed out/);
  row("github-notice-dismiss").handlers.on_click({}, cx);
  assert.equal(text(row("github-notice")), "");
  await refresh(one);
  assert.equal(text(row("github-notice")), "");
  await refresh(both);
  await refresh(one);
  assert.match(text(row("github-notice")), /Signed out/);
});

test("dismissing one sign-out doesn't dismiss a new one held back under the pointer", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const said = { "first.example.org": answer([]), "second.example.org": answer([]), "third.example.org": answer([]) };
  const { row, side, cx, tick } = await sidebar({ says: () => said });
  delete said["first.example.org"];
  t.mock.timers.tick(121_000);
  await tick(Date.now());
  const reviews = side.sections.reviews;
  reviews.isHeld = () => true;
  delete said["second.example.org"];
  t.mock.timers.tick(121_000);
  await tick(Date.now());
  assert.ok(reviews.next);
  t.mock.timers.tick(1000);
  row("github-notice-dismiss").handlers.on_click({}, cx);
  assert.equal(text(row("github-notice")), "");
  reviews.isHeld = () => false;
  await tick(Date.now());
  assert.match(text(row("github-notice")), /Signed out/);
  said["second.example.org"] = answer([]);
  t.mock.timers.tick(121_000);
  await tick(Date.now());
  assert.equal(text(row("github-notice")), "", "the first one stays dismissed");
});

test("a first miss after sleep starts its own 15 minutes", async () => {
  const { row, tick } = await sidebar({
    kept: answer([review(7, 3)]),
    says: () => ({ "github.com": { error: "network waking up" } }),
  });
  const wake = Date.now() + DAY;
  await tick(wake);
  assert.equal(text(row("github-notice")), "");
  await tick(wake + 15 * 60_000);
  assert.match(text(row("github-notice")), /Couldn't refresh/);
});

test("a rejected query keeps both lists for that server, shows one notice and accepts later changes to PRs alone", async () => {
  const repo = "git.example.org/a/shop",
    one = { repo, number: 7, url: `https://${repo}/pull/7`, title: "Ship", at: Date.now(), review: "open" };
  const good = { ...answer([review(8, 1)]), own: [one] };
  let said = { "git.example.org": good };
  const { row, tick, names, its, side } = await sidebar({ says: () => said }),
    now = side.sections.reviews.found.asked;
  const has = () => Boolean(row(`work-pr-${repo}-7`));
  assert.ok(has());
  said = { "git.example.org": { error: "Field 'newSearch' doesn't exist on type 'Query'" } };
  await tick(now + 121_000);
  assert.deepEqual([names(), has()], [[8], true]);
  assert.equal(text(row("github-notice")), "", "one missed look isn't news");
  await tick(now + 121_000 + 15 * 60_000 - 1);
  assert.equal(text(row("github-notice")), "");
  await tick(now + 121_000 + 15 * 60_000);
  assert.match(text(row("github-notice")), /Couldn't/);
  assert.doesNotMatch(row("section-reviews").tip, /last answered/);
  said = { "git.example.org": good };
  await tick(now + 20 * 60_000);
  assert.equal(row("github-notice"), null);
  const { redraws } = its;
  said = { "git.example.org": { ...good, own: [] } };
  await tick(now + 23 * 60_000);
  assert.equal(its.redraws, redraws + 1);
  assert.equal(has(), false);
});

test("a missing helper or server keeps cached rows and says so once after 15 minutes", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const now = Date.now(),
    logged = console.log,
    lines = [];
  console.log = (line) => lines.push(line);
  try {
    for (const says of [
      () => ({ "github.com": { error: "offline" } }),
      () => ({ code: 1, stdout: "", stderr: "no gh" }),
      () => {
        throw new Error("no node");
      },
    ]) {
      t.mock.timers.setTime(now);
      const { row, tick, names } = await sidebar({ kept: answer([review(7, 3)]), says });
      await tick(now + 121_000);
      await tick(now + 242_000);
      assert.equal(text(row("github-notice")), "");
      t.mock.timers.setTime(now + 18 * 60_000);
      await tick(Date.now());
      assert.deepEqual(names(), [7]);
      assert.match(text(row("github-notice")), /Couldn't refresh/);
      assert.doesNotMatch(row("section-reviews").tip ?? "", /last answered/);
    }
    assert.equal(lines.filter((line) => /offline/.test(line)).length, 1, "each reason once in the log");
  } finally {
    console.log = logged;
  }
});

test("a missing list takes priority over a full page of PRs only after 15 minutes", async () => {
  const { row, tick, side } = await sidebar({
    says: () => ({ "git.example.org": { ...answer([]), more: true }, "other.example.org": { error: "offline" } }),
  });
  const now = side.sections.reviews.found.asked;
  assert.match(text(row("github-notice")), /100 PRs/);
  await tick(now + 15 * 60_000);
  assert.match(text(row("github-notice")), /Couldn't refresh/);
});

test("on a first failure with no cache the 15 minutes start with that failure", async () => {
  const { row, tick } = await sidebar({ says: () => ({ "git.example.org": { error: "offline" } }) });
  const now = Date.now();
  await tick(now + 14 * 60_000);
  assert.equal(text(row("github-notice")), "");
  await tick(now + 15 * 60_000);
  assert.match(text(row("github-notice")), /Couldn't refresh/);
});

test("an old cache can still say when it was read before the first answer", async () => {
  const now = Date.now();
  const { row } = await sidebar({
    storage: {
      reviews: JSON.stringify({
        asked: now,
        hosts: { "github.com": { ...answer([review(7, 3)]), at: now - 3 * DAY } },
      }),
    },
  });
  assert.match(row("section-reviews").tip ?? "", /GitHub last answered \w+ \d+:\d\d[ap]m\./);
});
