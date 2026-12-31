import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, readdir, stat, utimes, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

import { ownTemp } from "../../../../herdr-app/test/temp-folder.mjs";
import { measure, projectSays, tell } from "./measure.mjs";
import { launchChrome } from "./walk.mjs";

// A page as people make them, with one place in it for each fault. With none put in, nothing on it is off.
const icon = (y = 0) =>
  `<svg width="16" height="16" viewBox="0 0 16 16"><rect x="2" y="${4 + y}" width="12" height="8" fill="currentColor"/></svg>`;
// Dimmed and thin, so some of its lines are barely there. It's in the middle all the same.
const faint = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" opacity="0.4"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/></svg>`;
// A badge a dev server puts over the page, on that icon's lower half.
const badge = `<nextjs-portal style="position: fixed; left: 155px; top: 44px; width: 60px; height: 30px; background: black"></nextjs-portal>`;
const page = ({
  css = "",
  at = {},
  end = "",
} = {}) => `<!doctype html><meta name="viewport" content="width=device-width">
<style>
  :root { color-scheme: light dark; --page: #fff; --ink: #111; --card: #eee }
  @media (prefers-color-scheme: dark) { :root { --page: #111; --ink: #eee; --card: #222 } }
  * { box-sizing: border-box; margin: 0 }
  body { font: 16px/24px Arial, sans-serif; background: var(--page); color: var(--ink); padding: 24px }
  header { display: flex; align-items: center; gap: 12px; margin-bottom: 32px }
  button { display: inline-flex; align-items: center; gap: 8px; height: 40px; padding: 0 16px; border: 0; border-radius: 8px;
    font: inherit; background: var(--card); color: inherit }
  button:hover { background: #888 } button:focus-visible { outline: 2px solid }
  .ghost { background: none; padding: 0; width: 40px; justify-content: center }
  .card { background: var(--card); border-radius: 12px; padding: 16px; width: 300px; margin-bottom: 24px }
  ul { list-style: none; padding: 0; margin-bottom: 32px } li { margin-bottom: 8px }
  .cut { width: 120px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: 24px }
  .list { height: 90px; width: 300px; overflow: hidden } .list div { height: 90px; overflow-y: auto }
  ${css}
</style>
<header><button id="save">${icon()}<span>Save</span></button><button class="ghost" aria-label="Close">${icon(at.icon)}</button><button class="ghost" aria-label="Picture" disabled>${faint}</button></header>
<h2 id="title">Recent work</h2>
<p id="one">The first line of it.</p>
<p id="two">The second line of it.</p>
<p id="three">The third line of it.</p>
<ul><li>Alpha</li><li>Bravo</li><li id="odd">Charlie</li><li>Delta</li><li>Echo</li></ul>
<div class="card" id="card">Words in a box of their own.</div>
<p class="cut">A name far too long for the room it has</p>
<div class="list"><div>${"<p>A row of a list that scrolls.</p>".repeat(9)}</div></div>
${end}`;

const pages = {
  "/clean": page(),
  // Each of these is one fault a person would see, all on one page.
  "/off": page({
    at: { icon: 3 },
    css: `#two { padding-left: 3px } #odd { margin-bottom: 11px } #card { padding-bottom: 24px } #save span { margin-right: 7px }
      .cut { text-overflow: clip }`,
  }),
  "/wide": page({ end: `<div style="width: 2500px; height: 1px; background: red"></div>` }),
  "/past": page({ css: `body { min-height: calc(100vh + 40px) }` }),
  "/late": page({
    end: `<script>setTimeout(() => document.querySelector("h2").insertAdjacentHTML("beforebegin", "<p style='height: 70px'>News</p>"), 400)</script>`,
  }),
  // All of these are as they should be, and each was once called a fault.
  "/closed": page({
    end: "<details><summary>Can I stop?</summary><p>Yes, on any day, and you keep what you paid for.</p></details>".repeat(
      3,
    ),
  }),
  "/map": page({
    end: `<iframe srcdoc="<p>A map</p>" style="display: block; border: 0; width: 100%; height: 900px"></iframe>`,
  }),
  "/photo": page({
    end: `<img alt="" style="display: block; width: calc(100% + 48px); margin: 0 -24px -24px; height: 900px" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'%3E%3Crect width='9999' height='9999' fill='green'/%3E%3C/svg%3E">`,
  }),
  "/shrinks": page({
    css: `body { min-height: 3000px } header { position: sticky; top: 0; height: 80px } header.small { height: 48px }`,
    end: `<p style="margin-top: 2400px">The end of it.</p>
      <script>addEventListener("scroll", () => document.querySelector("header").classList.add("small"), { once: true })</script>`,
  }),
  "/badge": page({ end: badge }),
  // What comes with a frame, as React puts in what it waited for.
  "/frame": page({
    end: `<script>requestAnimationFrame(() => requestAnimationFrame(() => (document.getElementById("two").style.paddingLeft = "3px")))</script>`,
  }),
};

const SIZES = [
  { name: "phone", width: 390, height: 844, scale: 2, phone: true },
  { name: "half", width: 1920, height: 1080, scale: 1 },
];
let dir, chrome, server, site;
before(async () => {
  dir = ownTemp("measure-test-");
  server = createServer((req, res) => {
    const html = pages[req.url.split("?")[0]];
    res.writeHead(html ? 200 : 404, { "content-type": "text/html" }).end(html ?? "nothing here");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  site = `http://127.0.0.1:${server.address().port}`;
  chrome = await launchChrome({ width: 1920, height: 1080 });
});
after(async () => {
  await chrome?.close();
  server?.close();
});
const look = async (name, more) => {
  const told = await measure([site + name], { chrome, sizes: SIZES, project: { meant: [] }, ...more });
  return { ...told, found: told.pages[0].found };
};
const fixes = (found) => found.filter((one) => one.fix);

test("a page with nothing off has nothing to fix and nothing to look at", async () => {
  const { pages: told, found } = await look("/clean");
  assert.deepEqual(
    found.map((one) => `${one.kind}: ${one.name} ${one.says}`),
    [],
  );
  assert.equal(told[0].looks, 4, "light and dark at both sizes");
});

test("each fault is named by what's wrong with it, and nothing else is", async () => {
  const out = path.join(dir, "off");
  const { found } = await look("/off", { out });
  const wanted = [
    ["edge", /second line.*starts 3px right/],
    ["gap", /Delta.*stands 11px.*8px apart/i],
    ["middle", /Words in a box.*has what's in it .* high/],
    ["room", /Save.*at its left and .* at its right/],
    ["middle", /icon sits 3px low in its button/],
    ["cut", /far too long.*cut off/],
  ];
  const said = fixes(found).map((one) => `${one.kind}|${one.name} ${one.says}`);
  for (const [kind, words] of wanted)
    assert.ok(
      said.some((one) => one.startsWith(`${kind}|`) && words.test(one)),
      `${kind} ${words} in\n${said.join("\n")}`,
    );
  assert.equal(said.length, wanted.length, said.join("\n"));
  assert.ok(
    (await readdir(out)).some((file) => file.endsWith("-phone.png")),
    "with a picture of where",
  );
});

test("two addresses that shorten to the same name have a picture each", async () => {
  const out = path.join(dir, "alike"),
    long = `${site}/off?${"a".repeat(70)}`;
  // Two commands into one folder, as a session does that checks one page and then the next.
  const files = [];
  for (const url of [`${long}1`, `${long}2`]) {
    const { found } = (await measure([url], { chrome, out, sizes: SIZES.slice(0, 1), project: { meant: [] } }))
      .pages[0];
    files.push(found.find((one) => one.file).file);
  }
  assert.notEqual(files[0], files[1]);
  assert.ok(files.every((file) => existsSync(file)));
});

test("a page that scrolls sideways, past its end, or moves as it loads", async () => {
  const says = async (name) => fixes((await look(name)).found).map((one) => `${one.kind}: ${one.says}`);
  const [wide, past, late] = await Promise.all(["/wide", "/past", "/late"].map(says));
  assert.equal(wide.length, 1, wide.join("\n"));
  assert.match(wide[0], /scroll: .*sideways/);
  assert.equal(past.length, 1, past.join("\n"));
  assert.match(past[0], /scroll: scrolls 40px with nothing more to see/);
  assert.ok(
    late.length && late.every((one) => /^moves: moves 7\d(\.5)?px while the page loads$/.test(one)),
    late.join("\n"),
  );
});

test("what a page puts in with a frame is there at every size, though only one tab can be in front", async () => {
  const { found } = await look("/frame");
  assert.deepEqual(
    fixes(found).map((one) => [one.kind, one.where]),
    [["edge", ["phone", "phone dark", "half", "half dark"]]],
  );
});

test("a closed answer, a map or a photo at the end, and a header that shrinks as you scroll aren't faults, nor a dev server's badge", async () => {
  const names = ["/closed", "/map", "/photo", "/shrinks", "/badge"];
  const said = await Promise.all(
    names.map(async (name) =>
      fixes((await look(name)).found).map((one) => `${name} ${one.kind}: ${one.name} ${one.says}`),
    ),
  );
  assert.deepEqual(said.flat(), []);
});

test("a line with a reason lets a fault be, and one that matches nothing is named", async () => {
  const meant = [
    { kind: "edge", at: "second line", why: "it's a quote" },
    { kind: "edge", at: "nobody", why: "gone since" },
  ];
  const told = await look("/frame", { project: { meant } });
  assert.deepEqual(fixes(told.found), []);
  assert.match(tell(told), /1 meant, as measure\.json says/);
  assert.match(tell(told), /nothing here matched measure\.json's edge at "nobody"/);
});

test("the project's file is found from a folder in it, and each line in it needs its reason", async () => {
  const root = path.join(dir, "project"),
    deep = path.join(root, "src", "app");
  await mkdir(deep, { recursive: true });
  await mkdir(path.join(root, ".git"));
  assert.deepEqual(projectSays(deep), { meant: [] });
  const file = path.join(root, "measure.json");
  await writeFile(file, JSON.stringify({ steps: [4, 8], meant: [{ kind: "edge", at: "h1", why: "hangs out" }] }));
  assert.deepEqual(projectSays(deep).steps, [4, 8]);
  await writeFile(file, JSON.stringify({ meant: [{ kind: "edge", at: "h1", why: " " }] }));
  assert.throws(() => projectSays(deep), /needs a kind, an at and a why/);
});

test("the command works with only its own folder, exits by what it found, and deletes nothing", async () => {
  const alone = path.join(dir, "uat");
  await cp(path.dirname(fileURLToPath(import.meta.url)), alone, { recursive: true });
  // Someone's own folder, old and right where the pictures go.
  const own = path.join(dir, "measure-page", "mine");
  await mkdir(own, { recursive: true });
  const long = new Date(Date.now() - 80 * 24 * 3600_000);
  await utimes(own, long, long);
  const command = (...args) =>
    new Promise((resolve) => {
      const child = spawn(process.execPath, [path.join(alone, "measure.mjs"), ...args], { cwd: dir });
      let said = "";
      for (const stream of [child.stdout, child.stderr]) stream.on("data", (data) => (said += data));
      child.on("close", (code) => resolve({ code, said }));
    });
  const [good, bad, gone] = await Promise.all([
    command(`${site}/clean`, "--widths", "390"),
    command(`${site}/frame`, "--widths", "390"),
    command(`${site}/nothing`, "--widths", "390"),
  ]);
  assert.equal(good.code, 0, good.said);
  assert.match(good.said, /nothing off/);
  assert.equal(bad.code, 1, bad.said);
  assert.match(bad.said, /1 to fix/);
  assert.equal(gone.code, 2, gone.said);
  assert.match(gone.said, /answered 404/);
  assert.equal((await command()).code, 2);
  // Its pictures take the place of older ones, and no address takes anything with it.
  const [, spot, name] = bad.said.match(/measure-page[\\/](\d+)[\\/](.+\.png)/);
  assert.ok(Number(spot) < 16);
  assert.equal(name, "1-phone.png");
  for (const address of ["..", "."]) assert.equal((await command(address, "--widths", "390")).code, 2, address);
  // The pictures of the last few runs are still there after as many more.
  const before = (await stat(path.join(dir, "measure-page", spot, name))).mtimeMs;
  const again = await Promise.all([1, 2, 3].map(() => command(`${site}/frame`, "--widths", "390")));
  assert.deepEqual(
    again.map((one) => one.code),
    [1, 1, 1],
  );
  assert.equal((await stat(path.join(dir, "measure-page", spot, name))).mtimeMs, before);
  assert.ok(existsSync(own) && existsSync(alone) && existsSync(path.join(dir, "measure-page", spot, name)));
});
