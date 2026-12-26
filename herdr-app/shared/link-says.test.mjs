import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { cpuMs } from "../test/cpu-ms.mjs";
import { host, loadMod } from "../test/fake-host.mjs";
import { LINKS, linkKey, linksByDay } from "./links.js";
import { linesIn, partsOf, toEnd } from "./activity.js";
import { DOC_LIST, NEEDS_DOCS } from "./docs-page.js";

const { tell } = await import("./tell.js");
// A tooltip says "9:01am" only on the same day, so midnight doesn't come between a push and what's said of it.
mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 24, 14, 0) });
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
  const day = partsOf(linesIn([lines.join("\n")]));
  tell(LINKS, toEnd(linksByDay([day])).links);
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

test("a long log's links are read in steps, and come out the same", () => {
  const lines = linesIn([Array.from({ length: 1000 }, (_, i) => (i % 2 ? passed : failed)).join("\n")]);
  let steps = 0;
  const all = linksByDay([partsOf(lines)]);
  for (;;) {
    const { done, value } = all.next();
    if (!done) steps++;
    else {
      assert.deepEqual(value.links, toEnd(linksByDay([partsOf(lines)])).links);
      break;
    }
  }
  assert.ok(steps >= 5, `${steps}`);
});

test("a link that only looks like one to GitHub says nothing of ours, and a company's own GitHub is told apart", async () => {
  const linkSays = await says([failed]);
  for (const site of ["evil.test", "github.com.evil.test", "github.com@evil.test", "github.com:8443"])
    for (const page of ["commit/bbbbbbb", "actions/runs/71"]) {
      const said = linkSays(`https://${site}/me/app/${page}`);
      assert.doesNotMatch(JSON.stringify(said), /passed|failed|a gap|two things/i, site);
    }
  const theirs = failed.replaceAll("github.com", "git.quillmark.test"),
    says2 = await says([theirs]);
  assert.match(says2("https://git.quillmark.test/me/app/commit/bbbbbbb").under, /CI failed/);
  assert.match(says2("https://git.quillmark.test/me/app/actions/runs/71").under, /failed/);
  assert.doesNotMatch(JSON.stringify(says2(`${REPO}/commit/bbbbbbb`)), /A gap/);
  // A deploy's own page can come first, and a check with no page of its own has the commit's.
  const at = "https://git.quillmark.test/me/app",
    one = { ...JSON.parse(theirs), links: ["https://deploys.test/1", `${at}/commit/bbbbbbb`] };
  assert.match((await says([JSON.stringify(one)]))(`${at}/commit/bbbbbbb`).under, /CI failed/);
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

test("only a push made after a failed one puts it right, whichever CI ended first", async () => {
  const push = (id, went, began, ended, more = {}) =>
      line({
        ...{
          id: `push-${id}`,
          at: at(ended),
          since: at(began),
          push: went,
          sha: `${id}`.repeat(10),
          title: `fix: ${id}`,
        },
        ...{ links: [`${REPO}/actions/runs/${ended}`], ...more },
      }),
    under = async (id, ...lines) => (await says(lines))(`${REPO}/commit/${`${id}`.repeat(10)}`).under;
  const older = push("a", "passed", 1, 20),
    red = push("b", "failed", 5, 10);
  assert.equal(
    await under("b", red, older),
    "Commit on GitHub, CI failed at 9:10am",
    "an older push says nothing of it",
  );
  assert.equal(
    await under("a", push("b", "passed", 5, 10), push("a", "failed", 1, 20)),
    "Commit on GitHub, CI failed then passed",
    "one that failed late was put right before",
  );
  // Watched again, it's still the push it was, and a look that saw only GitHub's own runs doesn't settle a deploy that failed.
  assert.equal(await under("b", older, red, push("a", "passed", 18, 21)), "Commit on GitHub, CI failed at 9:10am");
  const again = await says([red, push("b", "passed", 5, 12)]);
  assert.equal(
    again(`${REPO}/actions/runs/10`).under,
    "CI run on GitHub, failed then passed",
    "the same one tried again",
  );
  assert.equal(
    await under("b", push("b", "passed", 5, 10), push("b", "failed", 5, 12)),
    "Commit on GitHub, CI failed at 9:12am",
    "one of its runs ended after the look that said it passed",
  );
  assert.equal(
    await under("b", red, push("c", "passed", 8, 15), older),
    "Commit on GitHub, CI failed then passed",
    "an older push passing last takes nothing back",
  );
  const deploy = push("b", "failed", 5, 10, { links: ["https://deploys.test/1"] });
  assert.equal(await under("b", deploy, push("b", "passed", 5, 12)), "Commit on GitHub, CI failed at 9:10am");
});

const shown = ({ title, under }) => [title, under];
test("a page nothing is known of is its address, cut in the middle where it's long", async () => {
  const linkSays = await says([failed]);
  assert.deepEqual(shown(linkSays("https://www.example.com/a/")), ["example.com/a", "Opens in your browser"]);
  const long = linkSays(`https://example.com/${"part/".repeat(40)}the-end`);
  assert.match(long.title, /^example\.com\/….*the-end$/);
  const deep = linkSays(`/private/tmp/${"part/".repeat(40)}the-end.html`).title;
  assert.match(deep, /^\/private\/….*the-end\.html$/);
  assert.ok(deep.length < 80, deep);
  assert.equal(linkSays("#steps"), null, "a page nobody has read");
});

test("a doc says its title and where it stands, from a link as docs write them", async () => {
  const path = "C:/Users/me/docs/one/plan.md",
    from = "C:/Users/me/docs/two/plan.md",
    all = [{ path, title: "One", at: Date.parse(at(7)), says: "Nothing needs you" }];
  let linkSays = await says([], { all });
  for (const link of ["../one/plan.md", "~/docs/one/plan.md", "file:///C:/Users/me/docs/one/plan.md"])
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
    ["~/app/", "~/app", "Opens in its own window"],
    ["~/app", "~/app", "Opens the file or folder"],
    ["../one/plan.md#l2-cache", "~/docs/one/plan.md", "Opens in Docs"],
  ])
    assert.deepEqual(linkSays(link, from), { title, under });
  assert.deepEqual(shown(linkSays("src/nav.js:4")), ["src/nav.js", "Copies the path"], "where that is, nobody says");
  assert.equal(linkSays("//host/share/x.md", from).under, "Copies the path", "a share's host isn't asked");
  assert.deepEqual(shown(linkSays("mailto:some%20one@example.com?subject=Hi", from)), [
    "some one@example.com",
    "Copies the address",
  ]);
  assert.equal(linkSays("mailto:someone@example.com", from, { inFiles: true }), "someone@example.com");
});

test("a link to a line of a file beside the doc says where it opens", async () => {
  const linkSays = await says([]);
  assert.equal(linkSays("code.js:3", "C:/work/readme.md").under, "Opens in Files at line 3");
});

test("in Files a doc opens in Files, and in Changes only one of its own folder does", async () => {
  const linkSays = await says([]),
    from = "C:/work/readme.md";
  assert.equal(linkSays("notes.md", from).under, "Opens in Docs");
  assert.equal(linkSays("notes.md:3", from, { inFiles: true }).under, "Opens in Files at line 3");
  assert.equal(linkSays("notes.md", from, { inFiles: "C:/work/" }).under, "Opens in Files");
  assert.equal(linkSays("../notes.md", from, { inFiles: "C:/work/" }).under, "Opens in Docs");
});

test("a link to a heading says it, on the same page and in another doc", async () => {
  const path = "C:/Users/me/docs/one/plan.md",
    linkSays = await says([], { all: [{ path, title: "One", at: Date.parse(at(7)), says: "Nothing needs you" }] });
  const page = {
    title: "A plan",
    tldr: { at: 0 },
    blocks: [
      { kind: "text", text: "TL;DR" },
      { kind: "h2", text: "**Pressing**" },
    ],
  };
  const here = (link) => linkSays(link, path, { page });
  assert.deepEqual(here("#pressing"), { title: "Pressing", under: "On this page" });
  assert.equal(here("#tldr").title, "The top");
  assert.equal(here("#top").title, "The top");
  assert.equal(here("#gone"), "There's no section by that name");
  const marked = {
    title: "A plan",
    blocks: [
      { kind: "text", text: '<a name="setup"></a>' },
      { kind: "text", text: 'Then <a id="run"></a>**run** it' },
    ],
  };
  const there = (link) => linkSays(link, path, { page: marked }).title;
  assert.deepEqual([there("#setup"), there("#run")], ["Then run it", "Then run it"]);
  assert.deepEqual(shown(linkSays("../one/plan.md#what-a-press-does", path)), ["One", "Opens at “what a press does”"]);
});

test("a GitHub link the log doesn't know says what it is at once, from its address alone", async () => {
  const linkSays = await says([]);
  for (const [link, title, under] of [
    ["/pull/12/files", "Pull request #12", "In me/app on GitHub"],
    ["/issues/5#issuecomment-1", "Issue #5", "In me/app on GitHub"],
    ["/commit/abcdef1234567", "Commit abcdef1", "In me/app on GitHub"],
    ["/actions/runs/71", "CI run", "In me/app on GitHub"],
    ["/releases/tag/v1.2", "Release v1.2", "In me/app on GitHub"],
    ["/blob/main/src/nav.js#L7", "src/nav.js", "Line 7 in me/app on GitHub"],
    ["", "me/app", "Repo on GitHub"],
  ])
    assert.deepEqual(shown(linkSays(REPO + link)), [title, under]);
  assert.equal(linkSays("https://git.example.org/me/app/pull/12").under, "In me/app on git.example.org");
});

// A rest on a link in a window whose scripts answer with `answers`.
async function rest(link, answers, { still = () => true } = {}) {
  globalThis.tcLinkLooks?.clear();
  const linkSays = await says([]),
    asked = [];
  let drawn = 0;
  host.state.exec = async (command, args) => {
    asked.push([command, ...args].join(" "));
    return answers();
  };
  const cx = { notify: () => drawn++, spawn: (task) => (cx.done = task(cx)), sleep: async () => {} };
  const again = async () => {
    linkSays(link).looks?.(cx, still);
    await cx.done;
  };
  const before = linkSays(link);
  assert.equal(asked.length, 0, "nothing is asked for a link that's only drawn");
  await again();
  return { linkSays, before, asked, again, drawn: () => drawn };
}
const answer = (says) => () => ({ code: 0, stdout: JSON.stringify(says), stderr: "" });

test("a page's title takes its address's place once you rest on it, and is asked for once", async () => {
  const link = "https://example.org/a#part",
    { linkSays, before, asked, again, drawn } = await rest(link, answer({ title: "A page | Example" }));
  assert.equal(before.title, "example.org/a#part");
  assert.deepEqual(shown(linkSays(link)), ["A page | Example", "example.org"]);
  assert.equal(linkSays(link).looks, undefined);
  assert.equal(drawn(), 1);
  await again();
  assert.equal(asked.length, 1);
  assert.match(asked[0], /link-title\.mjs https:\/\/example\.org\/a$/, "what's after the # isn't handed on");
});

test("with no answer, or a script that fails, the address stays and nothing is said", async () => {
  for (const answers of [
    answer({}),
    () => ({ code: 1, stdout: "", stderr: "no" }),
    () => ({ code: 0, stdout: "not JSON", stderr: "" }),
    () => {
      throw new Error("no node");
    },
  ]) {
    const { linkSays } = await rest("https://example.org/a", answers);
    assert.deepEqual(shown(linkSays("https://example.org/a")), ["example.org/a", "Opens in your browser"]);
  }
});

test("a link that may not be asked for has nothing that would", async () => {
  const linkSays = await says([]);
  for (const link of [
    "http://example.org/",
    "https://localhost/",
    "https://example.org/unsubscribe",
    `${REPO}/blob/main/a.js`,
  ])
    assert.equal(linkSays(link).looks, undefined, link);
});

test("what's on GitHub says where it stands", async () => {
  const pull = `${REPO}/pull/12`,
    found = { kind: "pull", title: "Links say more", stands: "merged", at: Date.parse(at(7)) };
  const { linkSays } = await rest(pull, answer(found));
  const { title, under, hue } = linkSays(pull);
  assert.deepEqual([title, under, hue], ["Links say more", "Pull request #12, merged at 9:07am", "finished"]);
  const of = async (link, found) => shown((await rest(link, answer(found))).linkSays(link));
  assert.deepEqual(await of(`${REPO}/issues/5`, { kind: "issue", title: "It breaks", stands: "open" }), [
    "It breaks",
    "Issue #5 on GitHub, open",
  ]);
  assert.deepEqual(
    await of(`${REPO}/commit/abcdef1`, {
      kind: "commit",
      title: "fix(nav): a gap",
      stands: "made",
      at: Date.parse(at(7)),
    }),
    ["A gap", "Commit on GitHub, made at 9:07am"],
  );
  assert.deepEqual(await of(pull, { kind: "pull", title: "Links" }), ["Links", "Pull request #12 in me/app"]);
  assert.deepEqual(await of(REPO, { kind: "repo", title: "me/app", about: "An app" }), ["me/app", "An app"]);
});

test("nobody left on the link means nothing is drawn for it", async () => {
  const { drawn } = await rest("https://example.org/a", answer({ title: "A page" }), { still: () => false });
  assert.equal(drawn(), 0);
});

test("on another computer nothing of this one's is said", async () => {
  const from = "/home/me/app/readme.md",
    linkSays = await says([], { all: [{ path: "/home/me/app/plan.md", title: "Mine", at: 1 }] });
  const files = (link) => shown(linkSays(link, from, { inFiles: true, away: true }));
  assert.deepEqual(files("plan.md:3"), ["/home/me/app/plan.md", "Opens in Files at line 3"]);
  assert.deepEqual(files("shot.png"), ["/home/me/app/shot.png", "Opens in Files"]);
  const changes = (link) => shown(linkSays(link, from, { inFiles: "/home/me/app/", away: true }));
  assert.deepEqual(changes("shot.png"), ["/home/me/app/shot.png", "Opens in Files"]);
  assert.deepEqual(changes("../other.md"), ["/home/me/other.md", "On another computer"]);
});

test("a page is asked for again after a day, and what stands on GitHub after five minutes", async () => {
  const { isDue } = await import("./link-looks.js");
  const minutes = (n) => Date.now() + n * 60_000;
  for (const [link, says, still, due] of [
    ["https://example.org/a", { title: "A page" }, 23 * 60, 25 * 60],
    ["https://example.org/a", {}, 4, 6],
    [`${REPO}/pull/12`, { kind: "pull", title: "Links", stands: "open" }, 4, 6],
  ]) {
    await rest(link, answer(says));
    assert.deepEqual([isDue(link, minutes(still)), isDue(link, minutes(due))], [false, true], link);
  }
});

test("a second rest waits for the first one's answer and asks nothing itself", async () => {
  globalThis.tcLinkLooks?.clear();
  const linkSays = await says([]),
    link = "https://example.org/slow";
  let asked = 0,
    drawn = 0,
    tell;
  host.state.exec = () => (asked++, new Promise((done) => (tell = () => done(answer({ title: "Slow" })()))));
  const tasks = [],
    waits = Promise.withResolvers(),
    cx = {
      notify: () => drawn++,
      spawn: (task) => void tasks.push(task(cx)),
      sleep: () => (waits.resolve(), new Promise(setImmediate)),
    };
  for (let i = 0; i < 2; i++) linkSays(link).looks(cx, () => true);
  await waits.promise;
  assert.deepEqual([asked, drawn], [1, 0]);
  tell();
  await Promise.all(tasks);
  assert.deepEqual([asked, drawn, linkSays(link).title], [1, 2, "Slow"]);
});

test("a very long address is cut without measuring it letter by letter", async () => {
  const linkSays = await says([]),
    from = cpuMs();
  for (let i = 0; i < 20; i++) linkSays(`http://example.org/${i}${"abcdefgh/".repeat(400)}`);
  assert.ok(cpuMs() - from < 200, `${Math.round(cpuMs() - from)} ms`);
});
