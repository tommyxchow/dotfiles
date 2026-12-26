// Tests for win.mjs, with no window. Run: node --test herdr-app/win.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { pointerFor } from "./pointer.mjs";
import { tempFolder } from "./test/temp-folder.mjs";
import { cut, goesOn, putIn, stepOf, withLook } from "./win.mjs";

const here = dirname(fileURLToPath(import.meta.url));

test("a step is read whole, and one with something missing or misspelled is refused", () => {
  assert.deepEqual(stepOf("do tc-docs.read=C:/my docs/a plan.md"), {
    name: "do",
    args: ["tc-docs.read=C:/my docs/a plan.md"],
  });
  assert.deepEqual(stepOf("do tab.new --mod tc-docs"), { name: "do", args: ["tab.new", "--mod", "tc-docs"] });
  assert.deepEqual(stepOf("shot C:/my docs/a.png 10,20,300,40"), {
    name: "shot",
    file: "C:/my docs/a.png",
    part: [10, 20, 300, 40],
  });
  assert.deepEqual(stepOf("shot C:/my docs/a.png 10,20,300,40 after 0.5"), {
    name: "shot",
    file: "C:/my docs/a.png",
    part: [10, 20, 300, 40],
    after: 0.5,
  });
  assert.deepEqual(stepOf("shot a.png after 3"), { name: "shot", file: "a.png", after: 3 });
  assert.deepEqual(stepOf("ctrl-move 10,20", "win32"), { name: "ctrl-move", at: [10, 20] });
  assert.match(stepOf("ctrl-click 10,20", "linux").error, /doesn't see Ctrl/, "there it would be a plain click");
  assert.deepEqual(stepOf("hold 3"), { name: "hold", seconds: 3 });
  assert.deepEqual(stepOf("hold 0"), { name: "hold", seconds: 0 });
  assert.deepEqual(stepOf("type Not yet, ask Sam"), { name: "type", words: "Not yet, ask Sam" });
  assert.deepEqual(stepOf("key enter"), { name: "key", key: "enter" });
  assert.deepEqual(stepOf("key ctrl-shift-z"), { name: "key", key: "ctrl-shift-z" });
  for (const key of ["ctrl-v", "ctrl-shift-v", "ctrl-c", "ctrl-x"])
    assert.ok(stepOf(`key ${key}`).error, `${key} reaches the person's own clipboard`);
  assert.ok(stepOf("key f5").error && stepOf("type").error);
  assert.deepEqual(stepOf("double 480,500"), { name: "double", at: [480, 500] });
  assert.deepEqual(stepOf("drag 480,500 400,500"), { name: "drag", at: [480, 500], to: [400, 500] });
  assert.deepEqual(stepOf("theme monokai black"), { name: "theme", pick: "Monokai Black" }, "any of ours by its name");
  assert.match(stepOf("theme blue").error, /Monokai Black/, "and the names are said for one that isn't");
  for (const bad of [
    "drag 480,500",
    "",
    "do",
    "clik 3,4",
    "click 3",
    "theme blue",
    "gaps 8",
    "zoom",
    "zoom 9",
    "size big",
    "shot a",
    "still 900",
    "hold",
    "hold 90",
    "shot a.png after",
    "open tc-nothing",
  ])
    assert.ok(stepOf(bad).error, bad);
});

test("a film has the steps it's of, and one of them that's wrong or can't be filmed refuses it all", () => {
  assert.deepEqual(
    stepOf("film C:/my docs/a.mp4 0,0,440,900 for 2: click 3,4 ; wait 0.5 ; agent new-one working,done", "win32"),
    {
      name: "film",
      file: "C:/my docs/a.mp4",
      part: [0, 0, 440, 900],
      seconds: 2,
      texts: ["click 3,4", "wait 0.5", "agent new-one working,done"],
      acts: [
        { name: "click", at: [3, 4] },
        { name: "wait", seconds: 0.5 },
        { name: "agent", who: "new-one", states: ["working", "done"] },
      ],
    },
  );
  for (const bad of [
    "film a.mp4",
    "film a.mp4: clik 3,4",
    "film a.mp4: shot a.png",
    "wait 90",
    "agent new-one",
    "agent new-one lost",
  ])
    assert.ok(stepOf(bad, "win32").error, bad);
  assert.match(stepOf("film a.mp4: click 3,4", "linux").error, /Windows/);
});

test("Pane gaps, the zoom and the theme change in the window's settings, and nothing else there does", () => {
  const was = { sounds: { enabled: false }, layouts: { main: { helpers: "show" }, tc: { docs_font: "allo" } } };
  assert.deepEqual(withLook(was, stepOf("gaps on")).layouts, {
    main: { helpers: "show" },
    tc: { docs_font: "allo", pane_gaps: true },
  });
  assert.deepEqual(withLook(was, stepOf("zoom 1.25")), { ...was, zoom: 1.25 });
  assert.deepEqual(withLook({}, stepOf("theme light")), { appearance: "light" });
});

test("what was saved since goes into the window, shared files before what draws with them, and the rest is left to try.sh", () => {
  const root = tempFolder("win"),
    home = join(root, "home"),
    put = (file, text) => {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), text);
    },
    has = (file) => (existsSync(join(home, file)) ? readFileSync(join(home, file), "utf8") : null);
  put("mods/a/main.js", 'import "./part.js";');
  put("mods/a/part.js", 'import "./shared/one.js";');
  put("mods/a/look.svg", "old");
  put("mods/a/main.test.mjs", "");
  put("shared/one.js", "1");
  put("shared/two.js", "2");
  put("home/a/look.svg", "old");
  assert.deepEqual(putIn(["a"], home, root), ["a"]);
  assert.deepEqual(putIn(["a"], home, root), []);
  assert.deepEqual(
    [has("a/shared/one.js"), has("a/part.js"), has("a/shared/two.js"), has("a/main.test.mjs")],
    ["1", 'import "./shared/one.js";', null, null],
  );
  put("mods/a/look.svg", "new");
  put("shared/one.js", "11");
  assert.equal(putIn(["a"], home, root), null);
  assert.equal(has("a/shared/one.js"), "1", "and then nothing goes in halfway");
});

test("a refused call takes no window and starts no program", () => {
  const state = tempFolder("win");
  for (const steps of [[], ["clik 3,4"], ["do"], ["hold 3", "shot a.png after 1", "click 3,4"]]) {
    const { status, stderr } = spawnSync(process.execPath, [join(here, "win.mjs"), ...steps], {
      encoding: "utf8",
      env: { ...process.env, XDG_STATE_HOME: state, HERDR_APP: "no-such-program" },
    });
    assert.equal(status, 2, stderr);
    assert.match(stderr, /usage: node herdr-app\/win\.mjs/);
  }
  assert.ok(!existsSync(join(state, "herdr-windows")));
});

test("a part of a photo is cut where it was asked for, and stops at the window's edge", () => {
  const data = Buffer.from(Array.from({ length: 4 * 3 * 4 }, (_, i) => Math.floor(i / 4))),
    part = cut({ width: 4, height: 3, data }, [2, 1, 9, 9]);
  assert.deepEqual([part.width, part.height], [2, 2]);
  assert.deepEqual(
    [0, 4, 8, 12].map((i) => part.data[i]),
    [6, 7, 10, 11],
  );
  assert.throws(() => cut({ width: 4, height: 3, data }, [4, 0, 1, 1]), /outside the window/);
});

test("each system moves the pointer with its own script, and a Mac with none", () => {
  for (const [platform, script] of [
    ["win32", "pointer.ps1"],
    ["linux", "pointer.sh"],
  ]) {
    const [, args] = pointerFor("123", platform);
    assert.ok(args.includes(join(here, script)), `${platform}: ${args}`);
    assert.equal(args.at(-1), "123");
    assert.ok(existsSync(join(here, script)));
  }
  assert.equal(pointerFor("123", "darwin"), null);
});

test("a window on made-up data that has to move from the Linux to Windows stays on made-up data", () => {
  const there = { linux: true, demo: true },
    here = { demo: true },
    real = { demo: false };
  assert.deepEqual(goesOn(there, false, true), { kept: there, demo: true });
  assert.deepEqual(
    goesOn(there, false, false),
    { kept: null, demo: true },
    "or the next picture had the person's own docs",
  );
  assert.deepEqual(goesOn(here, false, false), { kept: here, demo: true });
  assert.deepEqual(goesOn(real, true, false), { kept: null, demo: true });
  assert.deepEqual(goesOn(real, false, true), { kept: real, demo: false });
  assert.deepEqual(goesOn(null, false, true), { kept: null, demo: false });
});
