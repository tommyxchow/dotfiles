// The doc called Today in Docs: its pin, its place, and what its page does. Run: node --test herdr-app/mods/tc-docs/today-page.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, nested, find, findAll, text } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

const settle = () => new Promise((resolve) => setImmediate(resolve));
const HOME = "/fake/home",
  TODAY = "~/docs/today/plan.md";
const today = (verdict = "a question or a request waits for you.") =>
  `# Today, Friday, December 25\n\nVerdict: ${verdict}\n\n**TL;DR**\n\n- Every invoice exports now.\n- The menu is next.\n`;
const FILES = {
  "today/plan.md": today(),
  "nav/plan.md":
    "# Nav\n\nVerdict: needs you: 1.\n\n## 1. Which?\n\n- **a. This.** Recommended: it fits.\n- **b. That.** It lasts.\n",
  "tax/plan.md": "# Tax\n\nVerdict: good, nothing for you\n\nWords.\n",
};
const DAYS = Array.from({ length: 10 }, (_, i) => ({ day: `2026-12-${24 - i}`, title: `December ${24 - i}` }));

async function open({ files = FILES, terminals = [], days = DAYS } = {}) {
  const asked = [],
    at = Date.now() - 1000;
  host.reset({
    appHome: tempFolder("docs-today-"),
    window: { platform: "windows", visible: true },
    terminals,
    exec: async (program, args) => {
      if (args[1] === "today") {
        asked.push(args.slice(2));
        const out = args[2] === "--days" ? JSON.stringify(days) : `${HOME}/.local/state/today/${args[3]}.md`;
        return { code: 0, stdout: out, stderr: "" };
      }
      return {
        code: 0,
        stdout: Object.entries(files)
          .map(([name, body]) => `${at} ${body.length} ${HOME}/docs/${name}`)
          .join("\n"),
        stderr: "",
      };
    },
    readTextFile: async (path) => files[path.slice(`${HOME}/docs/`.length)] ?? null,
    hc: async () => ({ code: 0, stdout: "", stderr: "" }),
  });
  const cx = {
    new: (View, props) => nested(View, props, cx),
    bind_keys() {},
    notify() {},
    theme: () => ({ typography: { mono: "Nordwand Mono", mono_md: { size: 13 } } }),
    stop_propagation() {},
    sleep: settle,
    write_to_clipboard() {},
    focus_handle: () => ({ focus() {}, is_focused: () => true }),
    timer: { every() {}, after() {} },
  };
  cx.spawn = (fn) => {
    fn(cx);
  };
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    docs = new Docs();
  docs.init(null, cx);
  docs.born = Infinity;
  docs.pieces.ahead = Infinity;
  for (let i = 0; i < 60 && docs.docs?.length !== Object.keys(files).length; i++) await settle();
  Object.assign(docs, { width: 1400, height: 2000 });
  docs.onScreen = () => true;
  docs.newDay(cx);
  const draw = () => docs.render(cx);
  return {
    docs,
    cx,
    asked,
    draw,
    tabs: () => docs.bar().docs.map(({ name, kept }) => `${name}${kept ? " pinned" : ""}`),
    rows: () => {
      docs.show(null, cx);
      const keys = findAll(draw(), (el) => /^doc-~.*\.md$/.test(el.elementId ?? "")).map((el) => el.elementId);
      return [...new Set(keys)];
    },
    click: async (id) => {
      find(draw(), id).handlers.on_click({}, cx);
      for (let i = 0; i < 5; i++) await settle();
    },
  };
}

test("Today pins itself once: the first tab, and the first row, over what needs you", async () => {
  const p = await open();
  assert.deepEqual(p.tabs(), ["Today pinned"]);
  assert.equal(p.rows()[0], `doc-${TODAY}`);
  assert.equal(p.rows().filter((id) => id.includes(TODAY)).length, 1, "and nowhere else in the list");
  const row = text(find(p.draw(), `doc-${TODAY}`));
  assert.match(row, /^Today/);
  assert.match(row, /Every invoice exports now/);
  assert.doesNotMatch(row, /December|Note|Plan/);
  p.docs.putInOrder();
  assert.deepEqual(p.docs.order.parts[0], ["Today", [TODAY]], "the arrows go through it first as well");
  // Another doc pinned later never comes before it, and it's never tidied away.
  p.docs.pin("~/docs/tax/plan.md", true);
  p.docs.show("~/docs/tax/plan.md", p.cx);
  p.docs.tidy(p.cx);
  p.docs.closeStale(p.cx);
  assert.deepEqual(p.tabs(), ["Today pinned", "Tax pinned"]);
});

test("once unpinned it stays unpinned, and is a doc like the others", async () => {
  const p = await open();
  p.docs.pin(TODAY, false);
  p.docs.newDay(p.cx);
  assert.deepEqual(p.tabs(), ["Today"]);
  assert.equal(p.rows()[0], "doc-~/docs/nav/plan.md");
  assert.ok(p.rows().includes(`doc-${TODAY}`));
  p.docs.pin("~/docs/tax/plan.md", true);
  p.docs.pin(TODAY, true);
  assert.deepEqual(
    JSON.parse(localStorage.getItem("tabs.kept")),
    [TODAY, "~/docs/tax/plan.md"],
    "pinned again it's first",
  );
});

test("it's never unread, however often it's written, and with HQ running it's HQ's", async () => {
  const p = await open(),
    { statusOf, isUnopened } = await loadMod("tc-docs/docs.js"),
    { state } = await loadMod("tc-docs/store.js"),
    { sessionFinder } = await loadMod("../shared/doc-session.js"),
    doc = p.docs.doc(TODAY);
  assert.deepEqual([statusOf(doc, state()), isUnopened(doc, state())], ["read", false]);
  assert.equal(sessionFinder().of(doc, "today"), null, "with none it's nobody's");
  host.state.terminals = [
    { address: "k9", name: "hq", state: "live", program: { agent: true }, labels: { "tc.agent": "hq" } },
  ];
  assert.deepEqual(sessionFinder().of(doc, "today"), { name: "hq", address: "k9" });
});

test("the page has it written again when what it's made of changed, and not otherwise", async () => {
  const p = await open(),
    look = async () => {
      p.docs.todayPage.keep(p.cx);
      for (let i = 0; i < 5; i++) await settle();
    };
  for (let i = 0; i < 20; i++) await settle();
  await look();
  await look();
  assert.deepEqual(p.asked, [[], ["--days"]]);
  host.state.shared["tc.docs.needs"] = [{ path: "/x.md" }];
  await look();
  assert.equal(p.asked.length, 4);
});

test("the days before it are at its foot, a week of them first, and one opens from the history", async () => {
  const p = await open(),
    { request } = await loadMod("../shared/pages.js");
  p.docs.show(TODAY, p.cx);
  assert.equal(find(p.draw(), "today-earlier"), null, "with none there's no button that does nothing");
  p.docs.todayPage.keep(p.cx);
  for (let i = 0; i < 5; i++) await settle();
  assert.equal(find(p.draw(), "today-2026-12-24"), null);
  await p.click("today-earlier");
  const days = () =>
    new Set(findAll(p.draw(), (el) => /^today-2026-..-..$/.test(el.elementId ?? "")).map((el) => el.elementId)).size;
  assert.equal(days(), 7);
  await p.click("today-all");
  assert.equal(days(), 10);
  await p.click("today-2026-12-23");
  assert.deepEqual(p.asked.at(-1), ["--day", "2026-12-23"]);
  const path = `${HOME}/.local/state/today/2026-12-23.md`;
  assert.equal(request().path, path);
  // The day it opened has the others at its foot too, and says what it is, not where its file is.
  const shown = p.docs.visitors;
  shown.set("~/.local/state/today/2026-12-23.md", {
    ...p.docs.doc(TODAY),
    key: "~/.local/state/today/2026-12-23.md",
    path,
    visits: true,
  });
  p.docs.show("~/.local/state/today/2026-12-23.md", p.cx);
  assert.equal(days(), 10);
  assert.match(text(p.draw()), /As Today was at the end of that day/);
  p.docs.show("~/docs/tax/plan.md", p.cx);
  assert.equal(find(p.draw(), "today-earlier"), null);
});
