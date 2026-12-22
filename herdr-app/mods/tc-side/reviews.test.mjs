// The pull requests that wait for your review: the script that asks GitHub, and the list in the sidebar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { host, loadMod, find, findAll, style, text, theme, focus_handle, nested } from "../../test/fake-host.mjs";
import { nodeAs } from "../../test/node-as.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { hostsIn, reviewOf } from "./reviews.mjs";

const { stateColor } = await loadMod("../shared/work-states.js");
const HOUR = 3_600_000, DAY = 24 * HOUR, ME = "U_me";

// ---- what GitHub says

const event = (id, createdAt) => ({ createdAt, requestedReviewer: id && { id } });
const pr = (more = {}) => ({ number: 7, title: "feat: seven", url: "https://git.example.com/a/shop/pull/7", createdAt: "2026-12-01T10:00:00Z", additions: 310, deletions: 41, changedFiles: 12, author: { login: "ada", name: "Ada Lovelace" }, repository: { name: "shop" }, statusCheckRollup: { state: "SUCCESS" },
  reviewRequests: { nodes: [{ requestedReviewer: { id: ME } }] }, timelineItems: { nodes: [event(ME, "2026-12-02T10:00:00Z"), event("U_other", "2026-12-03T10:00:00Z")] }, ...more });

test("a pull request is in the few words a row and its card need", () => {
  assert.deepEqual(reviewOf(pr(), ME), { number: 7, title: "feat: seven", url: "https://git.example.com/a/shop/pull/7", repo: "shop", by: "Ada Lovelace", added: 310, removed: 41, files: 12, ci: "passed", mine: true, team: null, asked: Date.parse("2026-12-02T10:00:00Z") });
});

test("the wait counts from when you were last asked, or your team was, and from its start when that can't be told", () => {
  const asked = (more) => new Date(reviewOf(pr(more), ME).asked).toISOString().slice(0, 10);
  assert.equal(asked({ timelineItems: { nodes: [event(ME, "2026-12-02T10:00:00Z"), event(ME, "2026-12-05T10:00:00Z")] } }), "2026-12-05", "asked again");
  const team = { reviewRequests: { nodes: [{ requestedReviewer: { id: "T_web", name: "Web" } }, { requestedReviewer: { id: "U_other" } }] } };
  assert.equal(asked({ ...team, timelineItems: { nodes: [event("T_web", "2026-12-04T10:00:00Z"), event("U_other", "2026-12-06T10:00:00Z")] } }), "2026-12-04");
  assert.equal(asked({ timelineItems: { nodes: [event(null, "2026-12-06T10:00:00Z")] } }), "2026-12-06", "a team it may not name");
  assert.equal(asked({ timelineItems: null }), "2026-12-01");
});

test("a team is named when only one is asked and you aren't, and what GitHub leaves out is left out", () => {
  const whose = (...reviewers) => { const { mine, team } = reviewOf(pr({ reviewRequests: { nodes: reviewers.map((one) => ({ requestedReviewer: one })) } }), ME); return [mine, team]; };
  const web = { id: "T_web", name: "Web" }, ops = { id: "T_ops", name: "Ops" };
  assert.deepEqual([whose(web), whose(web, ops), whose(web, { id: ME }), whose(null)], [[false, "Web"], [false, null], [true, null], [false, null]]);
  const { by, ci } = reviewOf(pr({ author: null, statusCheckRollup: null }), ME);
  assert.deepEqual([by, ci], [null, null], "someone who deleted their account, and a repo with no CI");
  assert.equal(reviewOf(pr({ author: { login: "dependabot" } }), ME).by, "dependabot");
  assert.deepEqual(["FAILURE", "ERROR", "PENDING", "EXPECTED"].map((state) => reviewOf(pr({ statusCheckRollup: { state } }), ME).ci), ["failed", "failed", "running", "running"]);
});

test("the servers are the ones gh is signed in to, and nothing else in its file is read as one", () => {
  const file = "github.com:\r\n    git_protocol: https\r\n    users:\r\n        me:\r\n    oauth_token: abc\r\n# old.example.com:\r\n\"git.example.com:8443\":\n    user: me\n";
  assert.deepEqual(hostsIn(file), ["github.com", "git.example.com:8443"]);
  assert.deepEqual(hostsIn("", { GH_TOKEN: "x" }), ["github.com"]);
  assert.deepEqual(hostsIn(file, { GH_HOST: "git.example.org", GITHUB_TOKEN: "x" }), ["git.example.org", "github.com", "git.example.com:8443"]);
  assert.deepEqual(hostsIn(""), []);
});

// Runs the script with a `gh` that is node under another name. `answers` is { stdout, stderr, code } for each server, with
// `fewer` as what it says when it's asked again for a smaller number.
function run(answers) {
  const root = tempFolder("reviews-"), log = join(root, "log"), fake = join(root, "fake.cjs");
  mkdirSync(join(root, "gh"));
  writeFileSync(join(root, "gh/hosts.yml"), Object.keys(answers).map((name) => `${name}:\n    user: me\n`).join(""));
  mkdirSync(join(root, "bin"));
  nodeAs(join(root, "bin/gh"));
  writeFileSync(log, "");
  writeFileSync(fake, `if (/(^|[\\\\/])gh(\\.exe)?$/.test(process.argv0)) {
    const args = process.execArgv.concat(process.argv.slice(1)), all = ${JSON.stringify(answers)}[args[args.indexOf("--hostname") + 1]], it = args.includes("most=10") ? all.fewer : all;
    require("fs").appendFileSync(${JSON.stringify(log)}, JSON.stringify(args) + "\\n");
    process.stdout.write(it.stdout ?? ""); process.stderr.write(it.stderr ?? "");
    process.exit(it.code ?? 0);
  }`);
  const env = { ...process.env, PATH: `${join(root, "bin")}${delimiter}${process.env.PATH}`, GH_CONFIG_DIR: join(root, "gh"), NODE_OPTIONS: `--require=${JSON.stringify(fake.replaceAll("\\", "/"))}` };
  for (const name of ["Path", "GH_HOST", "GH_TOKEN", "GITHUB_TOKEN"]) delete env[name];
  const out = execFileSync(process.execPath, [fileURLToPath(new URL("./reviews.mjs", import.meta.url))], { encoding: "utf8", env });
  return { ...JSON.parse(out), asked: readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line)) };
}

const found = (nodes, named = []) => JSON.stringify({ data: { viewer: { id: ME }, named: { nodes: named }, all: { issueCount: nodes.length, nodes } } });

test("each server is asked once, only to read, and one that gives no answer doesn't take the others with it", () => {
  const { hosts, asked } = run({
    "github.com": { stdout: found([pr()], [pr()]) },
    "git.example.com": { stderr: "error connecting to git.example.com\ncheck your internet connection", code: 1 },
    // One organization wants another sign-in: gh fails and still prints the rest.
    "git.example.org": { stdout: found([null, {}, pr({ number: 8 })]), stderr: "Resource protected by organization SAML enforcement", code: 1 },
  });
  assert.deepEqual([hosts["github.com"].reviews.length, hosts["git.example.org"].reviews.map((one) => one.number)], [1, [8]]);
  assert.equal(hosts["git.example.com"].error, "gh api graphql on git.example.com: error connecting to git.example.com");
  assert.equal(asked.length, 3);
  for (const args of asked) {
    assert.deepEqual([basename(args[0]), args[1]], ["api", "graphql"]);
    assert.match(args.join(" "), /named=user-review-requested:@me is:open is:pr draft:false archived:false .* all=review-requested:@me is:open is:pr draft:false archived:false /);
    assert.doesNotMatch(args.join(" "), /mutation|--method|-X\b/);
  }
  assert.deepEqual(run({}).hosts, {}, "signed in to nothing");
});

test("one that wants you by name is there however many a team has, and a server that gives up is asked for fewer", () => {
  const old = Array.from({ length: 3 }, (_, i) => pr({ number: i, url: `https://git.example.com/a/shop/pull/${i}` }));
  const { hosts, asked } = run({
    "github.com": { stdout: found(old, [pr({ number: 99, url: "https://git.example.com/a/shop/pull/99" })]) },
    "git.example.com": { stderr: "gh: HTTP 502", code: 1, fewer: { stdout: found([pr()]) } },
    "git.example.org": { stderr: "invalid character '<' looking for beginning of value", code: 1, fewer: { stderr: "gh: HTTP 502", code: 1 } },
  });
  assert.deepEqual(hosts["github.com"].reviews.map((one) => one.number).sort((a, b) => a - b), [0, 1, 2, 99]);
  assert.equal(hosts["git.example.com"].reviews.length, 1);
  assert.equal(hosts["git.example.org"].error, "gh api graphql on git.example.org: gh: HTTP 502", "and only once more");
  assert.equal(asked.length, 5);
});

// ---- the sidebar

const review = (number, hours, more = {}) => ({ number, title: `feat(shop): add part ${number}`, url: `https://x/pull/${number}`, repo: "shop", by: "Ada Lovelace", added: 310, removed: 41, files: 12, ci: "passed", mine: true, team: null, asked: Date.now() - hours * HOUR - 1000, ...more });
const answer = (reviews, total = reviews.length) => ({ total, reviews });
const claude = { name: "Claude Code", key: "claude", agent: true };

// The Agents part, with `kept` as what was last said and `says()` what the script answers next.
async function sidebar({ kept = null, says = () => null, width = 362, asked = Date.now(), storage = {}, agents = true, ...state } = {}) {
  const tasks = [], ticks = [], after = [], opened = [], asks = [];
  host.reset({
    props: { part: "agents" }, sidebarWidth: width, spaces: [{ id: "s1", name: "app", tabs: [{ id: "t1", name: "1" }] }],
    terminals: agents ? [{ address: "nav", name: "nav", state: "live", status: "working", program: claude, cwd: "/code/nav", created_ms: 1 }] : [],
    agents: agents ? [{ address: "nav", status: "working", pane: "p1", tab: "t1", space: "s1", space_name: "app", tab_name: "1", title: "", program: claude, seq: 1, pinned: false, focused: false }] : [],
    localStorage: { ...(kept && { reviews: JSON.stringify({ asked, hosts: { "github.com": { at: Date.now(), ...kept } } }) }), ...storage },
    exec: async (_node, args) => { if (!args[0].endsWith("reviews.mjs")) return new Promise(() => {}); asks.push(args); const said = says(); return said?.code ? said : { code: 0, stdout: JSON.stringify({ hosts: said }), stderr: "" }; }, ...state,
  });
  const cx = { new: (View, props) => nested(View, props, cx), focus_handle, redraws: 0, timer: { every: (ms, fn) => ticks.push([ms, fn]), after: (_ms, fn) => after.push(fn) }, notify() { cx.redraws++; }, stop_propagation() {}, open_url: (url) => opened.push(url), sleep: () => new Promise(() => {}), spawn: (fn) => { tasks.push(fn(cx)); } };
  const { default: SheetSide } = await loadMod("tc-side/main.js"), side = new SheetSide();
  side.init(null, cx);
  const row = (id) => find(side.render(cx), id), settle = async () => { for (let i = 0; i < 6; i++) await new Promise((resolve) => setImmediate(resolve)); };
  const hover = (id, on) => { side.render(cx); for (const fn of after.splice(0)) fn(cx); row(`row-work-${id}`).handlers.on_hover(on, cx); for (const fn of after.splice(0)) fn(cx); };
  const card = (id) => { hover(id, true); return row(`work-${id}-inside`); };
  await settle();
  // Counts only the redraws this list asks for, since other parts of the sidebar ask for some of their own.
  const its = { ...cx, redraws: 0, notify() { its.redraws++; }, spawn: (fn) => { fn(its); } };
  return { side, cx, its, row, card, hover, settle, opened, asks, tick: async (now) => { side.sections.reviews.tick(its, now); await settle(); }, names: () => findAll(side.render(cx), (n) => /^work-row-review-/.test(n.elementId ?? "")).map((n) => Number(n.elementId.split("/").at(-1))) };
}

test("with none waiting the section isn't there, open or folded", async () => {
  for (const width of [362, 48]) for (const kept of [null, answer([])]) {
    const { side, cx, row } = await sidebar({ kept, width });
    assert.equal(row("section-reviews"), null);
    assert.equal(row("count-reviews"), null);
    assert.doesNotMatch(text(side.render(cx)), /review/i);
  }
});

test("a row says what it is and how long it has waited, over your own pull requests, and a press opens GitHub", async () => {
  const own = { folders: { "/code/nav": { checkout: "/code/nav", repo: "/r", branch: "nav", made: [] } }, repos: { "/r": { pushes: [], prs: [{ number: 9, title: "feat: mine", url: "https://x/pull/9", branch: "old", review: "open", ci: null, at: 1 }] } } };
  const { side, cx, row, opened } = await sidebar({ kept: answer([review(7, 3)]), storage: { pipeline: JSON.stringify(own) } }), id = "review-https://x/pull/7", whole = text(side.render(cx));
  assert.ok(whole.indexOf("Waiting for your review") > 0 && whole.indexOf("Waiting for your review") < whole.indexOf("Your pull requests"));
  assert.equal(text(row("section-reviews")), "Waiting for your review1");
  assert.equal(text(row(`work-${id}`)), "Add part 73 hours");
  row(`work-${id}`).handlers.on_click({}, cx);
  assert.deepEqual(opened, ["https://x/pull/7"]);
  assert.match(text(row(`work-${id}`)), /Opening…/);
  let list = 0; side.sections.cards.redraw = () => { list++; };
  row(`work-${id}`).handlers.on_click({}, cx);
  assert.equal(list, 1, "the row that said it before draws too, not only the one pressed");
});

test("its card says who wrote it, how big it is in the colors of changed lines, its CI, and who was asked", async () => {
  const t = theme(), says = async (more) => { const { card } = await sidebar({ kept: answer([review(7, 50, more)]) }); return card("review-https://x/pull/7"); };
  const whole = await says({}), colored = (words) => findAll(whole, (n) => text(n) === words).map((n) => style(n, "text_color")).findLast(Boolean);
  assert.equal(text(whole), "Add part 7#7 in shop by Ada Lovelace+310−41in 12 filesCI passedAsked you 2 days ago");
  assert.deepEqual([colored("+310"), colored("−41")], [t.added_words, t.removed]);
  assert.match(text(await says({ by: null, ci: null, added: 0, removed: 0, files: 1, mine: false, team: "Web" })), /^Add part 7#7 in shop1 fileAsked Web 2 days ago$/);
  assert.match(text(await says({ added: 12_345, removed: 0, mine: false })), /\+12,345in 12 files.*Asked your team 2 days ago$/);
  const failed = await says({ ci: "failed" }), mark = findAll(failed, (n) => n.arg === "mods/tc-side/circle-x.svg")[0];
  assert.equal(style(mark, "text_color"), stateColor(t, "wrong"));
});

test("yours by name come before a team's, each the longest wait first, from every server", async () => {
  const { names, row } = await sidebar({ storage: { reviews: JSON.stringify({ asked: Date.now(), hosts: { "github.com": answer([review(1, 2), review(2, 90, { mine: false })]), "git.example.com": answer([review(3, 40), review(4, 5, { mine: false })]) } }) } });
  assert.deepEqual(names(), [3, 1, 2, 4]);
  assert.equal(text(row("work-review-https://x/pull/2")), "Add part 2your team, 3 days");
});

test("past six the rest are a press away, and that press is kept", async () => {
  const six = await sidebar({ kept: answer(Array.from({ length: 6 }, (_, i) => review(i, 9 - i))) });
  assert.equal(six.names().length, 6, "never just one behind the button");
  assert.equal(six.row("reviews-more"), null);
  const { names, row, cx } = await sidebar({ kept: answer(Array.from({ length: 50 }, (_, i) => review(i, 99 - i)), 74) });
  assert.deepEqual([names().length, text(row("reviews-more")), text(row("section-reviews"))], [5, "Show 45 more", "Waiting for your review50"]);
  assert.match(row("section-reviews").tip ?? "", /Showing 50 of 74\./);
  row("reviews-more").handlers.on_click({}, cx);
  assert.deepEqual([names().length, text(row("reviews-more"))], [50, "Show fewer"]);
});

test("folded, the sidebar counts them under the agents, and with no agents too", async () => {
  for (const agents of [true, false]) {
    const { row } = await sidebar({ width: 48, agents, kept: answer([review(7, 3), review(8, 3)]) });
    assert.equal(text(row("count-reviews")), "2");
  }
  const { side, row } = await sidebar({ width: 48, kept: answer(Array.from({ length: 50 }, (_, i) => review(i, 99 - i))) }), t = theme();
  assert.equal(text(row("count-reviews")), "50");
  const listed = side.sections.loose(t, 340);
  assert.equal(listed.filter((n) => /^work-row-/.test(n.elementId ?? "")).length, 5, "its card holds back what the open sidebar does");
  assert.equal(text(listed.at(-1)), "Show 45 more");
  assert.equal(listed[0].elementId, "rule-reviews");
  assert.match(text(side.sections.loose(t, 340, true)[0]), /^Waiting for your review/, "no line over it with no agents there");
});

test("GitHub is asked every two minutes while the window shows, not again by a new copy of the sidebar, and only a change draws", async () => {
  let said = { "github.com": answer([]) };
  const { side, its, asks, tick, names } = await sidebar({ kept: answer([]), says: () => said }), now = Date.now();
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

test("without an answer what was there stays, and the heading says since when once that's a while", async () => {
  const now = Date.now(), logged = console.log, lines = [];
  console.log = (line) => lines.push(line);
  try {
    for (const says of [() => ({ "github.com": { error: "offline" } }), () => ({ code: 1, stdout: "", stderr: "no gh" }), () => { throw new Error("no node"); }]) {
      const { row, tick, names } = await sidebar({ kept: answer([review(7, 3)]), says });
      await tick(now + 121_000);
      await tick(now + 242_000);
      assert.deepEqual(names(), [7]);
      assert.doesNotMatch(row("section-reviews").tip ?? "", /last answered/);
    }
    assert.equal(lines.filter((line) => /offline/.test(line)).length, 1, "each reason once in the log");
  } finally { console.log = logged; }
  const { row } = await sidebar({ storage: { reviews: JSON.stringify({ asked: now, hosts: { "github.com": { ...answer([review(7, 3)]), at: now - 3 * DAY } } }) } });
  assert.match(row("section-reviews").tip ?? "", /GitHub last answered \w+ \d+:\d\d[ap]m\./);
});

test("a server you signed out of takes its rows with it", async () => {
  const { tick, names } = await sidebar({ kept: answer([review(7, 3)]), says: () => ({}) });
  await tick(Date.now() + 121_000);
  assert.deepEqual(names(), []);
});

test("no row moves while the pointer is on one", async () => {
  const { tick, names, hover } = await sidebar({ kept: answer([review(7, 3)]), says: () => ({ "github.com": answer([review(6, 9), review(7, 3)]) }) }), now = Date.now();
  hover("review-https://x/pull/7", true);
  await tick(now + 121_000);
  assert.deepEqual(names(), [7]);
  hover("review-https://x/pull/7", false);
  await tick(now + 126_000);
  assert.deepEqual(names(), [6, 7]);

  const many = (from) => answer(Array.from({ length: 9 }, (_, i) => review(from + i, 99 - i))), long = await sidebar({ kept: many(1), says: () => ({ "github.com": many(21) }) });
  long.row("reviews-more-lit").handlers.on_hover(true, long.cx);
  await long.tick(now + 121_000);
  assert.deepEqual(long.names(), [1, 2, 3, 4, 5], "nor one over the button under them");
});
