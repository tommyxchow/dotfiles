import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { dayOf } from "../herdr-app/shared/activity.js";
import { SCRIPT, temp, time, clocked, setting, cli, DONE, ended, project, PULL } from "./activity.fixture.mjs";
import { patience } from "../herdr-app/test/patience.mjs";

// A session that closed on two branches, the second on top of the first when `stacked`, with nothing out yet.
function twoBranches(stacked = false) {
  const all = project(),
    { git, commit, close } = all;
  const sha = Object.fromEntries(
    ["nav", "search"].map((name) => {
      git("checkout", "-q", "-b", name, ...(stacked ? [] : ["main"]));
      const at = commit(`feat: ${name}`);
      close(`The ${name} is built.\n\nChecks: ran.`);
      return [name, at];
    }),
  );
  return { ...all, sha };
}

test("two branches pushed to main are two entries, in either order, whether the session says so or not", () => {
  const plain = twoBranches();
  for (const name of ["nav", "search"]) {
    plain.git("checkout", "-q", name);
    plain.push();
    plain.pushed("passed", "--branch", "main", "--commit", plain.sha[name], "--by", "");
  }
  assert.deepEqual(plain.list().sort(), ["shipped: The nav is built", "shipped: The search is built"]);
  for (const order of [
    ["nav", "search"],
    ["search", "nav"],
  ]) {
    const { squash, pushed, close, list } = twoBranches();
    for (const name of order) {
      squash(name);
      pushed("passed", "--branch", "main");
      close(`The ${name} is live.\n\nChecks: ran.`);
    }
    close("All clean.\n\nChecks: ran.");
    assert.deepEqual(
      list().sort(),
      ["shipped: The nav is live", "shipped: The search is live"]
        .map((one) => one.replace(`The ${order[1]} is live`, "All clean"))
        .sort(),
      order.join(),
    );
  }
});

test("a second pull request never takes the first one's entry, told of before or after its session speaks", () => {
  // The second is on top of the first, or the next from its branch, and began before the first merged, after, or before a fetch.
  for (const [next, began] of [
    ["search", "before"],
    ["search", "after"],
    ["nav", "after"],
    ["nav", "unfetched"],
  ]) {
    const { git, commit, close, squash, merge, pushed, links } = project(),
      first = () => {
        if (began !== "unfetched") squash("nav");
        merge("nav", 12);
      };
    git("checkout", "-q", "-b", "nav");
    commit("feat: nav");
    close("The nav is built.\n\nChecks: ran.");
    if (began !== "before") first();
    git("checkout", "-q", "nav");
    if (next !== "nav") git("checkout", "-q", "-b", next);
    commit("feat: search");
    close("The search is built.\n\nChecks: ran.");
    if (began === "before") first();
    squash(next);
    close("The search is merged.\n\nChecks: ran.");
    pushed("passed", "--branch", "main", "--by", "");
    const nav = ["The nav is built", `${PULL}12`];
    assert.deepEqual(links(), [nav, ["The search is merged"]], `${next}, ${began}`);
    merge(next, 13);
    assert.deepEqual(links(), [nav, ["The search is built", `${PULL}13`]], `${next}, ${began}`);
  }
});

test("a session still on its branch goes on with its entry, after another commit and after the merge", () => {
  const { git, commit, close, squash, merge, said, links } = project();
  git("checkout", "-q", "-b", "nav");
  commit("feat: nav");
  close("The nav is built.\n\nChecks: ran.");
  commit("feat: shorter nav");
  close("The nav is shorter.\n\nChecks: ran.");
  squash("nav");
  merge("nav", 12);
  git("checkout", "-q", "nav");
  close("It's merged.\n\nChecks: ran.");
  assert.equal(new Set(said().map((one) => one.id)).size, 1);
  assert.deepEqual(links(), [["It's merged", `${PULL}12`]]);
});

test("work that moves to another branch, like main, stays one entry", () => {
  const { git, close, commit, push, pushed, list } = project();
  git("checkout", "-q", "-b", "nav");
  commit("feat: nav");
  close("The nav is built.\n\nChecks: ran.");
  git("checkout", "-q", "-b", "renamed");
  close("The nav's branch has a better name.\n\nChecks: ran.");
  git("checkout", "-q", "main");
  git("merge", "-q", "--ff-only", "nav");
  close("The nav is on main. Push it?\n\nChecks: ran.");
  push();
  pushed("passed", "--branch", "main", "--by", "");
  assert.deepEqual(list(), ["shipped: The nav is on main"]);
});

test("the same words on the next day are a new entry, and the first day keeps its own", () => {
  const { home, folder, env, close, said } = project();
  time.ahead -= 86_400_000;
  ended(home, DONE, { cwd: folder }, env);
  time.ahead += 86_400_000;
  close(DONE);
  assert.equal(new Set(said().map((one) => dayOf(one.at))).size, 2);
  assert.equal(new Set(said().map((one) => one.id)).size, 2);
});

test("new work after a push keeps what shipped, and waits for its own", () => {
  const { pushed, close, commit, push, list } = project();
  commit("feat: nav");
  close("The nav is built. Want me to push it?\n\nChecks: ran.");
  assert.deepEqual(list(), []);
  push();
  pushed("passed", "--branch", "main");
  assert.deepEqual(list(), ["shipped: The nav is built"]);
  commit("feat: search");
  close("Search is built on a branch. It isn't pushed.\n\nChecks: ran.");
  assert.deepEqual(list(), ["shipped: The nav is built"]);
});

test("a doc is there to read when no commit waits, and work in a worktree is its repo's", () => {
  const { home, close, commit, list, said, git } = project(),
    message = `The plan is at \`${join(home, "docs", "nav", "plan.md")}\`.\n\nChecks: none.`;
  close(message);
  assert.equal(list().length, 1);
  assert.match(list()[0], /^read: The plan is at/);
  commit("feat: nav");
  close(message);
  assert.equal(said().at(-1).doc, false);
  const tree = join(temp(), "nav-tree");
  git("worktree", "add", "-q", tree);
  close(DONE, tree);
  assert.equal(said().at(-1).repo, "app");
});

test("OpenCode's add-on writes down a finished task, and not a question or a stopped turn", async () => {
  const { home, folder, env, said } = project(),
    bin = join(home, ".local/bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(
    join(bin, "activity"),
    `require("node:child_process").spawnSync(process.execPath, [${JSON.stringify(SCRIPT)}, ...process.argv.slice(2)], { stdio: "inherit" });`,
  );
  // The add-on asks its own program for a session's last reply with \`api\`, which here is Node and this file.
  const replies = { asks: "Which one?", stopped: "It was stopped.\n\nChecks: ran.", done: DONE, second: DONE };
  writeFileSync(
    join(folder, "api"),
    `const of = process.argv.find((arg) => arg.startsWith("sessionID="))?.slice(10);
    console.log(JSON.stringify({ data: process.argv[2] === "session.message.list" ? [{ type: "assistant", content: [{ type: "reasoning", text: "hidden" }, { type: "text", text: ${JSON.stringify(replies)}[of] ?? "" }] }] : [] }));`,
  );
  const drive = `const { default: plugin } = await import(${JSON.stringify(new URL("../opencode/tc-context/tui.js", import.meta.url).href)});
    let shown;
    const listeners = [], tell = (said) => listeners.forEach((fn) => fn(said));
    plugin.setup({ ui: { router: { current: () => ({ type: "session", sessionID: shown }) } }, data: { listen: (fn) => { listeners.push(fn); return () => {}; }, session: { get: () => undefined } } });
    for (const [sessionID, how] of [["asks", "succeeded"], ["stopped", "interrupted"], ["done", "succeeded"], ["second", "succeeded"]]) { shown = sessionID; tell({ details: { type: "session.execution." + how, data: { sessionID } } }); }`;
  // Without hc, so it can't reach a Herdr that runs on this machine.
  const PATH = process.env.PATH.split(delimiter)
    .filter((dir) => !["hc", "hc.exe", "hc.cmd"].some((name) => existsSync(join(dir, name))))
    .join(delimiter);
  const tui = spawn(process.execPath, ["--input-type=module", "-e", drive], {
    cwd: folder,
    stdio: ["ignore", "ignore", "inherit"],
    env: {
      ...setting(home, env),
      ...clocked(),
      PATH,
      CLAUDE_CODE_SESSION_ID: "",
      HC_TERMINAL_ID: "t1",
    },
  });
  try {
    for (const waits = patience(); said().length < 2 && waits();)
      await new Promise((resolve) => setTimeout(resolve, 50));
  } finally {
    tui.kill();
  }
  // Each session is its own, though both ran in one window, and its push is found by the id OpenCode gives its commands.
  assert.deepEqual(
    said()
      .map((one) => [one.title, one.session, one.repo])
      .sort(),
    [
      ["The nav no longer flickers", "done", "app"],
      ["The nav no longer flickers", "second", "app"],
    ],
  );
  assert.equal(new Set(said().map((one) => one.id)).size, 2);
  cli(["pushed", "passed", "--branch", "main"], {
    home,
    cwd: folder,
    env: { ...env, CLAUDE_CODE_SESSION_ID: "", HC_TERMINAL_ID: "", OPENCODE_SESSION_ID: "done" },
  });
  assert.equal(said().at(-1).session, "done");
});
