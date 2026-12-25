import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { host, loadMod, saidNow } from "../test/fake-host.mjs";
import { tempFolder } from "../test/temp-folder.mjs";

// A home folder with one of each kind in it, and what a press on a link did.
async function start(platform = "windows") {
  const root = tempFolder("open-file-").replace(/\\/g, "/"),
    files = [
      ".claude/CLAUDE.web.md",
      "docs/nav/plan.md",
      "app/main.js",
      "app/run me.ps1",
      "app/setup.exe",
      "app/Tool.app/x",
      "shot.png",
      "it’s $(here).pdf",
      "clip.mp4",
      "away.mp4",
      "Makefile",
    ];
  for (const file of files) {
    mkdirSync(`${root}/${file.slice(0, file.lastIndexOf("/") + 1)}`, { recursive: true });
    writeFileSync(`${root}/${file}`, "x");
  }
  const ran = [],
    said = [],
    leads = {}; // Where a file is only a link to another, by its path.
  host.reset({
    home: root,
    window: { platform },
    shared: {},
    notify: ({ title }) => said.push(title),
    exec: async (cmd, args) => {
      if (cmd === "readlink") return { code: 0, stdout: `${leads[args.at(-1)] ?? args.at(-1)}\n`, stderr: "" };
      ran.push([cmd, ...args]);
      return {
        code: args.at(-1).includes("clip.mp4") ? 1 : args.at(-1).includes("away.mp4") ? 3 : 0,
        stdout: "",
        stderr: "",
      };
    },
  });
  const { handleLink } = await loadMod("tc-docs/link.js"),
    { openLink, openPassed } = await loadMod("../shared/open-file.js");
  // The row of Docs, which is always there and does what the link passed on (hear in tc-docs/main.js).
  const passed = async () => {
    for (const [command] of host.ran.splice(0)) {
      const [, link] = /^tc-docs\.link=(.+)$/.exec(command) ?? [];
      if (link) await openLink(link);
      else if (command.startsWith("tc-docs.file=")) await openPassed(command.slice(8));
    }
  };
  const press = async (path, more = {}, source = { machine: null }) => {
    ran.length = said.length = 0;
    delete host.state.shared["tc-files.open"];
    delete saidNow["tc.docs.open"];
    host.ran.length = 0;
    const before = JSON.stringify(host.state.shared);
    assert.equal(await handleLink({ link: { raw: path, path, line: null, ...more }, source }), "handled");
    assert.equal(JSON.stringify(host.state.shared), before, "it asks no page itself, since it can't tell which is up");
    await passed();
    const files = host.state.shared["tc-files.open"],
      docs = saidNow["tc.docs.open"];
    return { files, docs, ran: [...ran], said: [...said] };
  };
  return { root, press, leads };
}

test("a file pressed in a terminal opens where Herdr can show it: Markdown in Docs, text in Files at its line, a picture large", async () => {
  const { root, press } = await start();
  const own = await press(`${root}/.claude/CLAUDE.web.md`, { line: 12 });
  assert.deepEqual([own.docs.path, own.docs.line, own.ran, own.said], [`${root}/.claude/CLAUDE.web.md`, 12, [], []]);
  assert.equal((await press(`${root}/docs/nav/plan.md`)).docs.path, `${root}/docs/nav/plan.md`);
  assert.equal((await press(`${root}/shot.png`)).docs.picture, `${root}/shot.png`);
  const code = await press(`${root}/app/main.js`, { line: 7 });
  assert.deepEqual([code.files.root, code.files.path, code.files.line], [`${root}/app`, "main.js", 7]);
  assert.equal((await press(`${root}/Makefile`)).files.path, "Makefile");
});

test("a press never runs a script or a program, on either system", async () => {
  for (const platform of ["windows", "macos"]) {
    const { root, press } = await start(platform);
    for (const name of ["run me.ps1", "setup.exe"]) {
      const { files, ran } = await press(`${root}/app/${name}`);
      assert.deepEqual([files.path, ran], [name, []]);
    }
  }
  const { root, press } = await start("macos");
  assert.deepEqual((await press(`${root}/app/Tool.app`)).ran, [["open", "-R", `${root}/app/Tool.app`]], "only shown");
  assert.deepEqual(
    (await press(`${root}/app`)).ran,
    [["open", "-R", `${root}/app`]],
    "a link to an app needs no ending",
  );
});

test("a Mac opens what a file's name leads to, and only points out one that leads to a script", async () => {
  const { root, press, leads } = await start("macos"),
    pdf = `${root}/it’s $(here).pdf`;
  assert.deepEqual((await press(pdf)).ran, [["open", pdf]]);
  leads[pdf] = "/files/guide.pdf";
  assert.deepEqual((await press(pdf)).ran, [["open", "/files/guide.pdf"]]);
  leads[pdf] = `${root}/setup.command`;
  assert.deepEqual((await press(pdf)).ran, [["open", "-R", pdf]]);
});

test("a folder opens by a name that ends in one backslash, or Windows would run a script beside it called the same", async () => {
  const { root, press } = await start(),
    named = `'${root.replaceAll("/", "\\")}\\app\\'`;
  for (const path of [`${root}/app`, `${root}/app/`]) {
    const { ran } = await press(path);
    assert.ok(ran[0].at(-1).endsWith(`Invoke-Item -LiteralPath ${named}`), ran[0].at(-1));
  }
});

test("a heading in a link is told from a line, and a # in a folder's name from both", async () => {
  await start();
  const { partsOf } = await loadMod("../shared/open-file.js");
  for (const [link, path, line, section] of [
    ["a/b.md#L12", "a/b.md", 12, null],
    ["a/b.md#L5C2-L6C1", "a/b.md", 5, null],
    ["a/b.md#l2-cache", "a/b.md", null, "l2-cache"],
    ["a/b.pdf#page=3", "a/b.pdf", null, "page=3"],
    ["C:/C#/shot.png", "C:/C#/shot.png", null, null],
  ])
    assert.deepEqual(partsOf(link), { path, line, section });
  const { root, press } = await start(),
    { docs } = await press(`${root}/docs/nav/plan.md`, { raw: "plan.md#L12", line: 12 });
  assert.deepEqual([docs.line, docs.question ?? null], [12, null]);
});

test("what Herdr can't show goes to its usual program, by its exact name, and a line says so when none opens it", async () => {
  const { root, press } = await start();
  const { ran, said } = await press(`${root}/it’s $(here).pdf`),
    pdf = `'${root.replaceAll("/", "\\")}\\it’’s $(here).pdf'`;
  assert.equal(
    ran[0].at(-1),
    `$ErrorActionPreference = 'Stop'; if (!(Test-Path -LiteralPath ${pdf})) { exit 3 }; Invoke-Item -LiteralPath ${pdf}`,
    "PowerShell ends a name at a curly quote too, so it's written twice",
  );
  assert.deepEqual(said, []);
  assert.deepEqual((await press(`${root}/clip.mp4`)).said, ["Nothing on this computer opens clip.mp4"]);
  assert.deepEqual((await press(`${root}/away.mp4`)).said, ["Couldn't find away.mp4"], "where a mod can't look for it");
});

test("a file that's gone, or on another computer, says so in a line and opens nothing", async () => {
  const { root, press } = await start();
  const nothing = { files: undefined, docs: undefined, ran: [] };
  assert.deepEqual(await press(`${root}/gone/plan.md`), { ...nothing, said: ["Couldn't find gone/plan.md"] });
  assert.deepEqual(await press("src/nope.js", { path: null }), { ...nothing, said: ["Couldn't find src/nope.js"] });
  assert.deepEqual(await press("//host/share/x.md"), {
    ...nothing,
    said: ["Herdr only opens files on this computer"],
  });
  assert.deepEqual(await press("/srv/x.js", { path: null }, { machine: "mini" }), {
    ...nothing,
    said: ["That file is on another computer"],
  });
});

test("a doc's heading in a link opens the doc there, though Herdr finds no file by that name", async () => {
  const { root, press } = await start(),
    raw = `${root}/docs/nav/plan.md`,
    at = async (link, path = null) => {
      const { docs, said } = await press(link, { path, raw: link });
      assert.deepEqual(said, []);
      return [docs.path, docs.question ?? null, docs.line ?? null];
    };
  assert.deepEqual(await at(`${raw}#cost`), [raw, "cost", null]);
  assert.deepEqual(await at(`file:///${raw.replace(/^\//, "")}#cost`, raw), [raw, "cost", null]);
  assert.deepEqual(await at(`file:///${raw.replace(/^\//, "")}#caf%C3%A9`, raw), [raw, "café", null]);
  if (/^C:/.test(raw)) {
    const small = raw.replace("C:", "c:");
    assert.deepEqual(
      await at(`file:///${small}#cost`, small),
      [raw, "cost", null],
      "one doc, whichever case its drive has",
    );
  }
  assert.deepEqual((await press(`${raw}x#cost`, { path: null })).said, ["Couldn't find plan.mdx"]);
});

test("a link's address opens as a press on it does, and one that can't says so", async () => {
  const { root } = await start(),
    said = [],
    { openLink } = await loadMod("../shared/open-file.js");
  host.state.notify = ({ title }) => said.push(title);
  await openLink(`file:///${root.replace(/^\//, "")}/docs/nav/plan.md#cost`);
  const { path, question } = saidNow["tc.docs.open"];
  assert.deepEqual([path, question], [`${root}/docs/nav/plan.md`, "cost"]);
  await openLink(`${root}/gone/plan.md`);
  await openLink("nav/plan.md");
  assert.deepEqual(said, ["Couldn't find gone/plan.md", "Couldn't find nav/plan.md"]);
});

test("the line a link ends in is told from the path, and a drive's colon isn't one", async () => {
  await start();
  const { lineIn } = await loadMod("../shared/open-file.js");
  for (const [link, path, line] of [
    ["C:/a/b.js:12", "C:/a/b.js", 12],
    ["C:/a/b.js:12:3", "C:/a/b.js", 12],
    ["a/b.js:5-12", "a/b.js", 5],
    ["a/b.js#L9", "a/b.js", 9],
    ["a/b.js#L9-L12", "a/b.js", 9],
    ["C:/a/b.js", "C:/a/b.js", null],
    ["a/b.md#l-two", "a/b.md#l-two", null],
  ])
    assert.deepEqual(lineIn(link), { path, line });
});

test("a file's name with a line after it is no address of another kind, and those that are stay so", async () => {
  const { isOtherAddress } = await loadMod("../shared/open-file.js");
  for (const link of [
    "code.js:3",
    "code.js:3:7",
    "a-b.test.mjs:12",
    "docs/a.md:5",
    "C:/a.js:3",
    "C:/a.js",
    "file:///C:/a.js",
  ])
    assert.ok(!isOtherAddress(link), link);
  for (const link of [
    "mailto:me@example.com",
    "tel:5551234",
    "localhost:3000",
    "vscode://file/C:/a.js:3",
    "javascript:alert.call(1)",
  ])
    assert.ok(isOtherAddress(link), link);
});
