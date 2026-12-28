import { test } from "node:test";
import assert from "node:assert/strict";
import { host, changeShown, loadMod, find, findAll, style, text, theme, focus_handle } from "../../test/fake-host.mjs";
import { pressEach } from "../../test/spacing.mjs";

// Runs each task a list spawns, so a test can wait for git and the badge script.
// The fake host answers at once, so a task still pending once the event loop turns
// is a folder watch waiting for a change, which never comes in a test.
function context() {
  const tasks = [];
  const cx = {
    focus_handle,
    timer: { every() {}, after() {} },
    notify() {},
    stop_propagation() {},
    spawn: (fn) => tasks.push(fn(cx)),
  };
  const turn = () => new Promise((resolve) => setImmediate(resolve));
  return {
    cx,
    settle: async () => {
      while (tasks.length) await Promise.race([tasks.shift(), turn()]);
    },
  };
}

const FOLDER = "C:/repos/api",
  OTHER = { id: "s2", name: "other", folder: null, tabs: [] }; // With only one there's no row.
// git's and the badge script's answers for a checkout on a feature branch, two
// commits ahead and one behind, with an approved PR and uncommitted lines.
function checkout({ badge = { pr: "#12 approved ✓", added: "+12", removed: "−2" } } = {}) {
  return async (command, args) => {
    if (command === "node") return { code: 0, stdout: JSON.stringify(badge), stderr: "" };
    const ask = args.join(" ");
    if (ask.includes("--show-toplevel")) return { code: 0, stdout: `${FOLDER}\n`, stderr: "" };
    if (ask.includes("--git-common-dir")) return { code: 0, stdout: `${FOLDER}/.git\n`, stderr: "" };
    if (ask.includes("symbolic-ref")) return { code: 0, stdout: "refs/heads/search-endpoint\n", stderr: "" };
    // Five its own remote branch lacks, of which another has three.
    if (ask.includes("rev-list")) return { code: 0, stdout: ask.includes("--remotes") ? "2\n" : "5\t1\n", stderr: "" };
    return { code: 1, stdout: "", stderr: "not in this test" };
  };
}

async function spaceRow({ width = 268, badge, name = "api", folded = false } = {}) {
  host.reset({
    spaces: [{ id: "s1", name, folder: FOLDER, active: true, tabs: [] }, OTHER],
    exec: checkout({ badge }),
  });
  const { SpaceList } = await loadMod("tc-side/spaces.js");
  const { cx, settle } = context();
  const list = new SpaceList(cx, false);
  list.refreshGit([JSON.stringify([null, FOLDER])], cx);
  await settle();
  list.width = width;
  const rows = list.rows(theme(), folded, host.state.spaces);
  return rows.map((row) => find(row, "space-s1")).find(Boolean);
}

test("a space row shows its branch, ahead and behind, PR badge and uncommitted lines, each explained on hover", async () => {
  // Wide enough for all of them; narrower, the branch and then the marks give way (tests below).
  const row = await spaceRow({ width: 420 });

  assert.equal(text(find(row, "where-s1")), "search-endpoint");
  assert.equal(
    style(findAll(find(row, "where-s1"), (n) => text(n) === "search-endpoint").at(-1), "text_ellipsis_start"),
    true,
    "branches sharing a long prefix keep the end that differs",
  );
  assert.ok(!find(row, "where-s1").tip, "it's all there already");
  assert.equal(
    find(await spaceRow({ width: 380 }), "where-s1").tip,
    "search-endpoint",
    "and cut, resting on it says it whole",
  );
  assert.equal(find(row, "ahead-s1").tip, "2 commits to push");
  assert.equal(find(row, "behind-s1").tip, "1 commit to pull");
  assert.equal(text(find(row, "badge-s1")), "#12 approved ✓");
  assert.equal(find(row, "badge-s1").tip, "Pull request #12\nReview approved\nCI passed");
  assert.equal(text(find(row, "lines-s1")), "+12−2");
  assert.equal(find(row, "lines-s1").tip, "Not committed yet");
  // A press on a count shows what it counts, and doesn't go to the space as the rest of the row does.
  host.state.layout = {
    id: "root",
    children: [{ id: "panel", hidden: true, children: [{ id: "panel-body", active: "files" }] }],
  };
  for (const [part, compare] of [
    ["lines", "uncommitted"],
    ["ahead", "unpushed"],
  ]) {
    let stopped = false;
    find(row, `${part}-s1`).handlers.on_click({}, { stop_propagation: () => (stopped = true), notify() {} });
    const shown = changeShown();
    assert.deepEqual([shown.id, shown.compare, Boolean(shown.folder), stopped], [`${part}-s1`, compare, true, true]);
  }
  const many = await spaceRow({ width: 400, badge: { added: "+12K", removed: "−2", lines: [12345, 2] } });
  assert.equal(find(many, "lines-s1").tip, "Not committed yet +12,345 −2", "and in full where the row has them short");
});

test("folded, a space's letter says in its tooltip what its row does unfolded", async () => {
  const [name, ...lines] = (await spaceRow({ folded: true, name: "Shop" })).tip.split("\n");
  assert.match(name, /^Shop/);
  assert.deepEqual(lines, [
    "search-endpoint",
    "api",
    "To push 2 commits",
    "To pull 1 commit",
    "Not committed +12 −2",
    "Pull request #12 approved",
    "CI passed",
  ]);
  const plain = (await spaceRow({ folded: true, name: "search-endpoint", badge: {} })).tip.split("\n");
  assert.deepEqual(plain.slice(1), ["api", "To push 2 commits", "To pull 1 commit"], "and not its name again");
});

test("a space not named for its repo says the repo before the branch, and the branch has the room alone where both don't fit", async () => {
  const where = (row) => find(row, "where-s1"),
    wide = await spaceRow({ width: 500, name: "work" }),
    tight = await spaceRow({ width: 420, name: "work" });

  assert.equal(text(where(wide)), "api \u00b7\u00a0search-endpoint");
  assert.ok(!where(wide).tip, "it's all there already");
  assert.equal(text(where(tight)), "search-endpoint");
  assert.equal(
    text(where(await spaceRow({ width: 380, name: "work" }))),
    "\u2026-endpoint",
    "cut at a dash, never inside a word",
  );
  assert.equal(where(tight).tip, "api\nsearch-endpoint", "resting on it says the repo too");
});

test("a commit in a repo with twelve spaces runs three badge scripts at a time, and every space still gets its badge", async () => {
  const folders = Array.from({ length: 12 }, (_, i) => `C:/repos/api-${i}`),
    answer = checkout();
  const waiting = [];
  let running = 0,
    most = 0;
  host.reset({
    spaces: folders.map((folder, i) => ({ id: `s${i}`, name: `api-${i}`, folder, tabs: [] })),
    exec: async (command, args) => {
      if (command !== "node") return answer(command, args);
      most = Math.max(most, ++running);
      await new Promise((resolve) => waiting.push(resolve));
      running--;
      // One that can't run gives its place to the next as well.
      if (args[1] === folders[0]) throw new Error("no such folder");
      return answer(command, args);
    },
  });
  const { SpaceList } = await loadMod("tc-side/spaces.js");
  const { cx, settle } = context();
  const list = new SpaceList(cx, false),
    keys = folders.map((folder) => JSON.stringify([null, folder]));
  list.refreshGit(keys, cx);
  await settle();
  assert.equal(keys.filter((key) => list.git[key]).length, 12, "the branches don't wait for the badges");
  for (let turns = 0; waiting.length && turns < 50; turns++) {
    waiting.shift()();
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.equal(most, 3);
  assert.deepEqual(
    keys.filter((key) => !list.badge[key]),
    keys.slice(0, 1),
  );
});

test("a change in one worktree is looked at there alone, and one that could be any of them's everywhere", async () => {
  const repo = "C:/repos/api/.git",
    at = { main: "C:/repos/api", one: "C:/trees/one", two: "C:/trees/two" },
    key = (name) => JSON.stringify([null, at[name]]);
  let asked = [],
    change;
  host.reset({
    spaces: Object.entries(at).map(([name, folder]) => ({ id: name, name, folder, tabs: [] })),
    exec: async (command, args, { cwd } = {}) => {
      const name = Object.keys(at).find((each) => at[each] === cwd),
        ask = args.join(" "),
        said = (stdout) => ({ code: 0, stdout, stderr: "" });
      if (command === "node") return said("{}");
      if (ask.includes("--show-toplevel")) return said(`${cwd}\n`);
      if (ask.includes("--git-common-dir")) {
        asked.push(name);
        return said(`${repo}\n${name === "main" ? repo : `${repo}/worktrees/${name}`}\n`);
      }
      if (ask.includes("symbolic-ref")) return said(`refs/heads/${name === "main" ? "main" : `Tommy/${name}`}\n`);
      return said("0\t0\n");
    },
    watchFolder: () => {
      const pending = new Promise((resolve) => {
        change = resolve;
      });
      return Object.assign(pending, { cancel() {} });
    },
  });
  const { SpaceList } = await loadMod("tc-side/spaces.js");
  const { cx, settle } = context(),
    list = new SpaceList(cx, false);
  list.refreshGit(Object.keys(at).map(key), cx);
  await settle();
  assert.deepEqual(list.git[key("one")].repo, list.git[key("main")].repo);
  assert.deepEqual([list.git[key("main")].linked, list.git[key("one")].linked], [false, true]);
  const after = async (...paths) => {
    asked = [];
    // As Windows tells them.
    change(paths.map((path) => `//?/${path === "." ? repo : `${repo}/${path}`}`.replaceAll("/", "\\")));
    await settle();
    return asked.sort();
  };

  const all = ["main", "one", "two"];
  assert.deepEqual(await after("objects/ab", "worktrees/one/index.lock", "refs/heads/tommy/one", "logs/HEAD"), ["one"]);
  assert.deepEqual(await after("refs/heads/Tommy/two"), ["two"], "its branch was moved from somewhere else");
  assert.deepEqual(await after("index"), ["main"]);
  assert.deepEqual(await after("COMMIT_EDITMSG", "worktrees/two/HEAD"), ["main", "two"]);
  assert.deepEqual(await after("objects/ab/cd"), []);
  assert.deepEqual(
    await after("worktrees/one/index", "refs/remotes/origin/main"),
    all,
    "a fetch moves what each is behind",
  );
  assert.deepEqual(await after("packed-refs"), all);
  assert.deepEqual(await after("."), all, "the watch lost count");
  list.git[key("two")].own = null;
  assert.deepEqual(await after("worktrees/one/index"), ["one", "two"], "kept from before its own folder was asked for");
});

// The Spaces part of a column `total` px high, with every row `row` px high once `lay` has measured them.
async function spacesPart({
  spaces = 1,
  total = 900,
  row = 30,
  zoom = 1,
  fit,
  inbox = 48,
  folded = false,
  width,
} = {}) {
  const list = Array.from({ length: spaces }, (_, i) => ({
    id: `s${i + 1}`,
    name: `space-${i + 1}`,
    folder: `${FOLDER}-${i}`,
    active: !i,
    tabs: [],
  }));
  host.reset({
    props: { part: "spaces" },
    settings: { zoom },
    ...(width && { sidebarWidth: width }),
    spaces: list,
    localStorage: { "spaces.folded": String(folded) },
    shared: { layout: "tc", ...(fit && { [FIT]: fit }) },
  });
  const { default: SheetSide } = await loadMod("tc-side/main.js"),
    side = new SheetSide(),
    after = [];
  const cx = {
    focus_handle,
    told: 0,
    timer: { every() {}, after: (_ms, fn) => after.push(fn) },
    spawn() {},
    notify() {},
    stop_propagation() {},
  };
  side.init({ part: "spaces" }, cx);
  side.told = () => {
    cx.told++;
  };
  Object.assign(side.split, { total, inbox, alone: false });
  for (const { id } of list) side.spaces.shown.add(id); // as it is once git answers
  const draw = () => side.render(cx),
    rows = () => findAll(draw(), (node) => node.elementId?.startsWith("space-fit-"));
  const lay = () => {
    for (const one of rows())
      one.handlers.on_size_change({ width: 252, height: (row + (style(one, "pb") ?? 0)) * zoom }, cx);
  };
  const part = () => find(draw(), "sheet-spaces-part"),
    press = () => find(draw(), "section-spaces").handlers.on_click({}, cx);
  return {
    side,
    cx,
    draw,
    rows,
    lay,
    part,
    press,
    over: () => after.splice(0).forEach((fn) => fn(cx)),
    most: () => style(part(), "max_h"),
  };
}
const FIT = JSON.stringify(["spaces.fit", "tc"]),
  saved = () => host.state.shared[FIT];

test("Spaces stays where you'd scrolled it through an update, though the space you're in is further up", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
  const was = await spacesPart({ spaces: 30 });
  was.draw();
  Object.assign(was.side.scroll, { y: 480, viewport: 300, content: 900 });
  const { side, cx, draw } = await spacesPart({ spaces: 30 });
  side.scroll.viewport = 0;
  const list = find(draw(), "sheet-spaces");
  assert.equal(style(find(list, "stays-down"), "top"), 480);
  const asked = [...side.scroll.scrolledTo];
  list.handlers.on_size_change({ width: 252, height: 300 }, cx);
  assert.deepEqual(side.scroll.scrolledTo, asked, "its size, said first now, doesn't take it to the space you're in");
  Object.assign(side.scroll, { y: 480, viewport: 300, content: 900 });
  assert.equal(side.scroll.offset().y, 480); // It has landed, and then you go to the top.
  side.scroll.y = 0;
  const top = await spacesPart({ spaces: 30 });
  top.draw();
  assert.deepEqual(top.side.scroll.scrolledTo ?? [], [], "nor from its very top");
});

test("the line under Spaces drags it taller or shorter, saved once it's let go", async () => {
  const { draw, lay, most, cx, press, over } = await spacesPart({ spaces: 6, zoom: 2 }),
    grip = () => find(draw(), "spaces-grip");
  lay();
  const move = (y, pressed_button = "left") =>
    find(draw(), "sheet-spaces-part").handlers.on_window_mouse_move({ position: { x: 0, y }, pressed_button }, cx);
  grip().handlers.on_mouse_down({ position: { x: 0, y: 500 } }, cx);
  move(400);
  assert.equal(most(), 225 - 50, "where the pointer is, in the layout's px");
  assert.equal(saved(), undefined, "saving draws every panel, so not on each step");
  move(-900);
  assert.equal(most(), 63, "never up to its heading, which would look folded");
  move(440);
  find(draw(), "sheet-spaces-part").handlers.on_window_mouse_up({}, cx);
  assert.deepEqual(saved(), { cap: 195 });
  move(100);
  assert.equal(most(), 195, "let go");
  press();
  over();
  assert.equal(grip(), null, "folded there is nothing to give room to");
});

test("open, Spaces has a line under it where the dragged one lies, and folded away it has none", async () => {
  const lines = async (more) => {
    const { draw } = await spacesPart({ spaces: 3, ...more });
    return findAll(draw(), (el) => style(el, "h") === 1 && style(el, "bg") === theme().border).map((el) =>
      style(el, "bottom"),
    );
  };
  assert.deepEqual(await lines({}), [0]);
  assert.deepEqual(await lines({ width: 48 }), []);
});

test("a double click on the line under Spaces gives it its rows' height again, and one held on to is still a drag", async () => {
  const { side, draw, lay, most, cx } = await spacesPart({ spaces: 6, fit: { cap: 70 } }),
    press = (click_count) =>
      find(draw(), "spaces-grip").handlers.on_mouse_down({ position: { x: 0, y: 500 }, click_count }, cx),
    letGo = () => find(draw(), "sheet-spaces-part").handlers.on_window_mouse_up({}, cx);
  lay();
  assert.equal(most(), 70);
  press(1);
  letGo();
  assert.deepEqual(saved(), { cap: 70 }, "one click changes nothing");
  press(2);
  find(draw(), "sheet-spaces-part").handlers.on_window_mouse_move(
    { position: { x: 0, y: 530 }, pressed_button: "left" },
    cx,
  );
  letGo();
  assert.deepEqual(saved(), { cap: 100 });
  side.gripped.last = null; // Long after.
  press(1);
  letGo();
  press(2);
  find(draw(), "sheet-spaces-part").handlers.on_window_mouse_move(
    { position: { x: 0, y: 506 }, pressed_button: "left" },
    cx,
  );
  letGo();
  assert.deepEqual(saved(), { cap: null }, "though the hand moved 6px");
  assert.ok(most() > 100, "up to its room again");
});

test("folded, the letters have the same gap over and under them, and give way before the counts do", async () => {
  const rail = async (more) => {
    const { side, part } = await spacesPart({ spaces: 2, width: 48, inbox: 33, fit: { cap: 63 }, ...more });
    part();
    side.split.counts = 5 * 33;
    return [style(part(), "pt"), style(part(), "pb"), style(part(), "max_h")];
  };
  assert.deepEqual(await rail(), [17, 17, 900 - 33 - 165], "a drag of the open list doesn't count");
  assert.deepEqual(await rail({ inbox: 0 }), [0, 17, 900 - 165], "with no Inbox cell the gap over them is the pages'");
  assert.deepEqual(await rail({ total: 240 }), [17, 17, 32 + 2 * 18], "one letter stays in sight");
});

test("a click on the Spaces heading folds its rows, remembered, and a second one halfway turns it around", async () => {
  const { side, cx, draw, lay, press, over, rows } = await spacesPart({ spaces: 3 }),
    fold = () => find(draw(), "spaces-fold");
  lay();
  const below = side.split.below();
  assert.equal(fold(), null, "at rest its rows are the list's own, so it can scroll to one");
  press();
  assert.equal(style(fold(), "h"), 90, "from the height they have");
  assert.equal(find(draw(), "space-s1") !== null, true);
  press();
  assert.equal(style(fold(), "h"), 90);
  assert.equal(localStorage.getItem("spaces.folded"), "false");
  over();
  assert.deepEqual([fold(), rows().length], [null, 3]);
  press();
  over();
  assert.equal(find(draw(), "space-s1"), null);
  assert.equal(text(find(draw(), "section-spaces")), "Spaces3space-1", "with the one you're in");
  assert.deepEqual(findAll(find(draw(), "section-spaces"), (n) => style(n, "font_semibold")).map(text), ["Spaces"]);
  assert.ok(find(draw(), "sheet-new-space"), "a new space is still a click away");
  assert.equal(side.split.below(), below, "Agents takes its room, and Inbox holds still");
  press();
  assert.deepEqual([style(fold(), "h"), rows().length], [0, 3], "and opens from nothing");
});

test("the only space has no part of its own, open or folded, until there's a second one or another computer", async () => {
  for (const more of [{}, { folded: true }, { width: 48 }]) {
    const { side, part, draw } = await spacesPart({ spaces: 1, ...more });
    assert.equal(part(), null);
    assert.equal(find(draw(), "section-spaces"), null);
    assert.equal(side.spacesTall(), 0);
    host.state.spaces = [...host.state.spaces, { ...OTHER, id: "s9" }];
    side.spaces.shown.add("s9");
    assert.ok(part(), "with two it's back");
    assert.ok(side.spacesTall() > 0);
  }
  const far = await spacesPart({ spaces: 1 });
  far.side.spaces.machines = [{ name: "studio", state: "connected" }];
  assert.match(text(far.part()), /studio/);
});

test("Spaces and each computer in it have the sidebar's one room under their last row, and no heading moves as it's pressed", async (t) => {
  const { setStill, isStill } = await import("../../shared/motion.js"),
    was = isStill();
  t.after(() => setStill(was));
  setStill(true);
  const rows = /^(space-s\d+|machine-(new|loading)-\w+)$/;
  const one = await spacesPart({ spaces: 3, width: 400 });
  assert.deepEqual(pressEach({ root: one.part, cx: one.cx, heads: /^section-spaces$/, rows }), ["section-spaces"]);
  const two = await spacesPart({ spaces: 3, width: 400 });
  two.side.spaces.machines = [{ name: "studio", state: "connected" }];
  assert.deepEqual(pressEach({ root: two.part, cx: two.cx, heads: /^machine-(local|studio)$/, rows }), [
    "machine-local",
    "machine-studio",
  ]);
});

test("a computer's folded spaces say which one needs you, else which you're in, and nothing while they're open", async () => {
  const { side, draw } = await spacesPart({ spaces: 3, width: 400 }),
    says = () => find(draw(), "says-machine-local"),
    { spaces: list } = side;
  list.machines = [{ name: "studio", state: "connected" }];
  assert.equal(says(), null);
  list.folded.add(null);
  assert.equal(text(says()), "space-1");
  assert.equal(find(draw(), "says-machine-studio"), null, "it has none");
  const drawn = { name: "Claude Code", icon: { svg: "claude.svg", mono: false } },
    ids = host.state.spaces.map(({ id }) => id);
  assert.deepEqual(
    Object.assign(Object.create(list), {
      agents: () => [...ids, "elsewhere"].map((space) => ({ address: `in-${space}`, program: drawn, space })),
    })
      .worth(host.state.spaces)
      .map(({ who }) => who.address),
    ids.map((id) => `in-${id}`),
    "with agents in them it's those, whatever they're at",
  );
  const [asks] = host.state.spaces.slice(-1);
  assert.deepEqual(
    Object.assign(Object.create(list), { asking: () => new Set([asks.id]) })
      .worth(host.state.spaces)
      .filter(({ needs }) => needs)
      .map(({ says }) => says),
    [asks.name],
  );
});

test("a look at git, the badges or the computers that finds nothing new draws nothing", async () => {
  host.reset({
    spaces: [{ id: "s1", name: "api", folder: FOLDER, active: true, tabs: [] }, OTHER],
    exec: checkout(),
    window: { visible: true, active: true },
  });
  const { SpaceList } = await loadMod("tc-side/spaces.js");
  const { cx, settle } = context();
  const list = new SpaceList(cx, false),
    key = JSON.stringify([null, FOLDER]);
  await settle();
  let drawn = 0;
  cx.notify = () => drawn++;
  const look = async () => {
    list.badgeAt = {};
    list.refreshGit([key], cx);
    list.refreshMachines(cx);
    await settle();
    return drawn;
  };
  assert.ok(await look(), "the first says something");
  const first = drawn;
  assert.equal(await look(), first);
  host.state.exec = checkout({ badge: { pr: "#12 merged", added: "", removed: "" } });
  assert.equal(await look(), first + 1, "and only the badge is new here");
});

test("a pull request of a repo with a space here opens beside you, since its folder is known from git", async () => {
  const { staysHere } = await loadMod("../shared/open-pull.js"),
    answers = checkout();
  let asked = 0;
  host.reset({
    spaces: [{ id: "s1", name: "api", folder: FOLDER, active: true, tabs: [] }, OTHER],
    exec: async (command, args) => {
      if (args.join(" ") !== "remote -v") return answers(command, args);
      asked++;
      return { code: 0, stdout: `origin\t${"git@github.com:ada/api.git"} (fetch)\n`, stderr: "" };
    },
  });
  const { SpaceList } = await loadMod("tc-side/spaces.js"),
    { cx, settle } = context(),
    list = new SpaceList(cx, true),
    look = async () => {
      list.refreshGit([JSON.stringify([null, FOLDER])], cx);
      await settle();
    };
  assert.ok(!staysHere("https://github.com/ada/api/pull/12"));
  await look();
  assert.ok(staysHere("https://github.com/ada/api/pull/12"));
  assert.ok(!staysHere("https://github.com/ada/web/pull/12"));
  await look();
  assert.equal(asked, 1, "its remotes seldom change, so they're asked for now and then");
});
